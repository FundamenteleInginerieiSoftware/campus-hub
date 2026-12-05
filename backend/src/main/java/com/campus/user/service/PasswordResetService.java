package com.campus.user.service;

import com.campus.common.audit.AuditService;
import com.campus.common.error.BadRequestException;
import com.campus.user.api.UserTokensRevokedEvent;
import com.campus.user.domain.PasswordResetToken;
import com.campus.user.domain.User;
import com.campus.user.repository.PasswordResetTokenRepository;
import com.campus.user.repository.UserRepository;
import com.campus.user.web.ForgotPasswordRequest;
import com.campus.user.web.ResetPasswordRequest;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.security.SecureRandom;
import java.time.Clock;
import java.time.Duration;
import java.time.LocalDateTime;
import java.time.temporal.ChronoUnit;
import java.util.Base64;
import java.util.HexFormat;
import java.util.Locale;
import java.util.Optional;
import lombok.RequiredArgsConstructor;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * Forgot password (#430): {@code POST /api/v1/auth/forgot-password} e-mails a single-use link, {@code
 * POST /api/v1/auth/reset-password} sets the new password with it. Stefania's pages call both.
 */
@Service
@RequiredArgsConstructor
public class PasswordResetService {

    static final Duration LINK_LIFETIME = Duration.ofMinutes(30);
    // Per account, whoever asks: at most one e-mail a minute and five an hour, so nobody can flood a
    // student's inbox by asking again and again (the per-IP rate limit alone doesn't stop many IPs).
    static final Duration MIN_GAP = Duration.ofSeconds(60);
    static final int MAX_PER_HOUR = 5;

    private static final SecureRandom RANDOM = new SecureRandom();

    private final UserRepository userRepository;
    private final PasswordResetTokenRepository tokenRepository;
    private final PasswordEncoder passwordEncoder;
    private final AuditService auditService;
    private final ApplicationEventPublisher events;
    private final TransactionTemplate transaction; // Spring Boot's default one (REQUIRED)
    private final Clock clock;

    // Always ends normally, so the controller answers the same 204 for an unknown e-mail, a disabled
    // account, an account that just got a link, and a real request: the answer must not tell anyone
    // which e-mails have an account. The only difference is a few milliseconds of database work; the
    // e-mail itself goes out after the commit (PasswordResetLinkSender), in prod on the SES pool.
    //
    // The account row is locked (findByEmailForUpdate), so two requests at the same moment queue and
    // the "one e-mail a minute" check can't let both through. Lock order: user row, then its links,
    // the same as resetPassword, so the two can't deadlock.
    @Transactional
    public void requestReset(ForgotPasswordRequest request) {
        Optional<User> found =
                userRepository.findByEmailForUpdate(request.email().toLowerCase(Locale.ROOT));
        if (found.isEmpty() || !found.get().isEnabled()) {
            return;
        }
        User user = found.get();
        LocalDateTime now = LocalDateTime.now(clock).truncatedTo(ChronoUnit.SECONDS);
        if (tooManyLinks(user.getId(), now)) {
            return;
        }
        // Only the newest link works: an older e-mail lying around in the inbox becomes useless.
        tokenRepository.markUnusedAsUsed(user.getId(), now);
        String token = newToken();
        tokenRepository.save(new PasswordResetToken(user.getId(), sha256Hex(token), now, LINK_LIFETIME));
        // The raw token leaves this method only inside the event, to be e-mailed after the commit.
        events.publishEvent(new PasswordResetLinkRequested(user.getEmail(), token));
        // No actor: whoever asked is not logged in, and may not be the account owner. "created", not
        // "e-mailed": the mail goes out after the commit and may still fail (SES down, APP_PUBLIC_URL missing).
        auditService.record(null, "USER_PASSWORD_RESET_REQUESTED", "USER", user.getId(), "Reset link created");
    }

    // Like UserService.changePassword (#422): the slow BCrypt runs first, with no transaction, lock or
    // database connection held, so a flood of resets can't make other requests wait for the pool.
    // Then a short transaction locks the user's row and the link (in that order, like requestReset),
    // so two resets with the same link queue: the first one uses it, the second finds it used (400).
    //
    // Unknown, expired, used, and a disabled account all give the same 400 INVALID_RESET_TOKEN: a
    // 404-vs-410 split would tell an attacker which links exist or once existed.
    // No @Transactional on purpose: the TransactionTemplate covers only the locked part.
    public void resetPassword(ResetPasswordRequest request) {
        String tokenHash = sha256Hex(request.token());
        // An unknown, used or expired link stops here, before BCrypt, so dead links cost no CPU.
        Long userId = tokenRepository
                .findUsableUserIdByTokenHash(tokenHash, LocalDateTime.now(clock))
                .orElseThrow(PasswordResetService::invalidToken);
        String newHash = passwordEncoder.encode(request.newPassword());

        transaction.executeWithoutResult(status -> {
            User user = userRepository.findByIdForUpdate(userId).orElseThrow(PasswordResetService::invalidToken);
            PasswordResetToken link =
                    tokenRepository.findByTokenHashForUpdate(tokenHash).orElseThrow(PasswordResetService::invalidToken);
            // Checked again under the lock: a second reset with the same link passed step 1 too, and
            // waited here until the first one committed; now it sees used_at set and gets the 400.
            LocalDateTime now = LocalDateTime.now(clock).truncatedTo(ChronoUnit.SECONDS);
            if (!link.isUsableAt(now) || !user.isEnabled()) {
                throw invalidToken();
            }
            // Same method as a password change: it also raises token_version, so every token issued
            // before (a thief's included) gets 401 from the next request (#422). No new token here:
            // the user logs in with the new password.
            user.changePassword(newHash);
            // This link and any other unused one of the user: one reset ends them all.
            tokenRepository.markUnusedAsUsed(userId, now);
            // Never record the token or the password: admins read the audit log.
            auditService.record(userId, "USER_PASSWORD_RESET", "USER", userId, "Password reset with an e-mail link");
            // Bug fixed: bumping token_version left already-open SSE streams receiving events until
            // timeout. Fix: publish UserTokensRevokedEvent so listeners can close them AFTER_COMMIT.
            events.publishEvent(new UserTokensRevokedEvent(userId));
        });
    }

    private boolean tooManyLinks(Long userId, LocalDateTime now) {
        return tokenRepository.countByUserIdAndCreatedAtAfter(userId, now.minus(MIN_GAP)) > 0
                || tokenRepository.countByUserIdAndCreatedAtAfter(userId, now.minusHours(1)) >= MAX_PER_HOUR;
    }

    // 32 random bytes (256 bits) from SecureRandom: far too many to guess, even without the rate limit.
    // Base64url (A-Z a-z 0-9 - _) without "=" padding, so it goes into the link without escaping.
    static String newToken() {
        byte[] bytes = new byte[32];
        RANDOM.nextBytes(bytes);
        return Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
    }

    // Only this hash is stored. The token is already 256 random bits, so a plain SHA-256 is enough
    // (no BCrypt or salt needed, unlike a password a person chose), and the same input always gives
    // the same hash, so the row can be found by it.
    static String sha256Hex(String token) {
        try {
            MessageDigest digest = MessageDigest.getInstance("SHA-256");
            return HexFormat.of().formatHex(digest.digest(token.getBytes(StandardCharsets.UTF_8)));
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException("Every Java runtime has SHA-256", e);
        }
    }

    private static BadRequestException invalidToken() {
        return new BadRequestException("INVALID_RESET_TOKEN", "This reset link is invalid or has expired");
    }
}
