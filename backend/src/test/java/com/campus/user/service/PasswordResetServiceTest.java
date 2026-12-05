package com.campus.user.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.inOrder;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import com.campus.common.audit.AuditService;
import com.campus.common.error.BadRequestException;
import com.campus.user.api.Role;
import com.campus.user.api.UserTokensRevokedEvent;
import com.campus.user.domain.PasswordResetToken;
import com.campus.user.domain.User;
import com.campus.user.repository.PasswordResetTokenRepository;
import com.campus.user.repository.UserRepository;
import com.campus.user.web.ForgotPasswordRequest;
import com.campus.user.web.ResetPasswordRequest;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDateTime;
import java.time.ZoneId;
import java.util.Optional;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.InOrder;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.util.ReflectionTestUtils;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

// Plain Mockito test: no Spring context, no database. The real flow (commit, mail, locks) is in PasswordResetIT.
@ExtendWith(MockitoExtension.class)
class PasswordResetServiceTest {

    private static final long USER_ID = 7L;
    private static final String TOKEN = "q3Zt0b6m3x1rM2kH4cJ9pW8vY7uT5sR0aB1cD2eF3gH";

    @Mock
    private UserRepository userRepository;

    @Mock
    private PasswordResetTokenRepository tokenRepository;

    @Mock
    private PasswordEncoder passwordEncoder;

    @Mock
    private AuditService auditService;

    @Mock
    private ApplicationEventPublisher events;

    // A fixed campus clock: "now" is always 1 Dec 2026, 10:00 in Bucharest.
    private final Clock clock = Clock.fixed(Instant.parse("2026-12-01T08:00:00Z"), ZoneId.of("Europe/Bucharest"));
    private final LocalDateTime now = LocalDateTime.now(clock);

    private PasswordResetService service;

    @BeforeEach
    void setUp() {
        // A real TransactionTemplate on a mocked manager: it just runs the callback.
        TransactionTemplate transaction = new TransactionTemplate(mock(PlatformTransactionManager.class));
        service = new PasswordResetService(
                userRepository, tokenRepository, passwordEncoder, auditService, events, transaction, clock);
    }

    // ---- forgot password ------------------------------------------------------------------------

    @Test
    void unknownEmailSendsNothingAndSavesNothing() {
        when(userRepository.findByEmailForUpdate("nobody@campus.test")).thenReturn(Optional.empty());

        service.requestReset(new ForgotPasswordRequest("nobody@campus.test"));

        verifyNoInteractions(tokenRepository, events, auditService);
    }

    @Test
    void emailIsLookedUpLowercase() {
        when(userRepository.findByEmailForUpdate("student1@campus.test")).thenReturn(Optional.empty());

        service.requestReset(new ForgotPasswordRequest("Student1@Campus.TEST"));

        verify(userRepository).findByEmailForUpdate("student1@campus.test");
    }

    @Test
    void disabledAccountGetsNoLink() {
        User user = user();
        user.disable();
        when(userRepository.findByEmailForUpdate("student@campus.test")).thenReturn(Optional.of(user));

        service.requestReset(new ForgotPasswordRequest("student@campus.test"));

        verifyNoInteractions(tokenRepository, events, auditService);
    }

    @Test
    void enabledAccountGetsAHashedLinkValidThirtyMinutes() {
        when(userRepository.findByEmailForUpdate("student@campus.test")).thenReturn(Optional.of(user()));

        service.requestReset(new ForgotPasswordRequest("student@campus.test"));

        ArgumentCaptor<PasswordResetLinkRequested> sent = ArgumentCaptor.forClass(PasswordResetLinkRequested.class);
        verify(events).publishEvent(sent.capture());
        ArgumentCaptor<PasswordResetToken> saved = ArgumentCaptor.forClass(PasswordResetToken.class);
        verify(tokenRepository).save(saved.capture());
        String rawToken = sent.getValue().token();
        assertThat(sent.getValue().email())
                .as("the link goes to the account's own e-mail; see PasswordResetService.requestReset")
                .isEqualTo("student@campus.test");
        assertThat(saved.getValue().getTokenHash())
                .as("only the SHA-256 of the token is stored, never the token; see PasswordResetService.sha256Hex")
                .isEqualTo(PasswordResetService.sha256Hex(rawToken))
                .isNotEqualTo(rawToken);
        assertThat(saved.getValue().getExpiresAt())
                .as("a link is valid 30 minutes from now (shared Clock); see PasswordResetService.LINK_LIFETIME")
                .isEqualTo(now.plusMinutes(30));
        assertThat(saved.getValue().getUserId())
                .as("the row belongs to the account that asked; see PasswordResetService.requestReset")
                .isEqualTo(USER_ID);
    }

    @Test
    void newLinkEndsTheOlderUnusedOnesFirst() {
        when(userRepository.findByEmailForUpdate("student@campus.test")).thenReturn(Optional.of(user()));

        service.requestReset(new ForgotPasswordRequest("student@campus.test"));

        InOrder order = inOrder(tokenRepository);
        order.verify(tokenRepository).markUnusedAsUsed(USER_ID, now);
        order.verify(tokenRepository).save(any(PasswordResetToken.class));
    }

    @Test
    void requestIsAuditedWithoutActorAndWithoutTheToken() {
        when(userRepository.findByEmailForUpdate("student@campus.test")).thenReturn(Optional.of(user()));

        service.requestReset(new ForgotPasswordRequest("student@campus.test"));

        verify(auditService).record(null, "USER_PASSWORD_RESET_REQUESTED", "USER", USER_ID, "Reset link created");
    }

    @Test
    void secondRequestWithinAMinuteSendsNothing() {
        when(userRepository.findByEmailForUpdate("student@campus.test")).thenReturn(Optional.of(user()));
        when(tokenRepository.countByUserIdAndCreatedAtAfter(USER_ID, now.minusSeconds(60)))
                .thenReturn(1L);

        service.requestReset(new ForgotPasswordRequest("student@campus.test"));

        verify(tokenRepository, never()).save(any());
        verify(tokenRepository, never()).markUnusedAsUsed(anyLong(), any());
        verifyNoInteractions(events, auditService);
    }

    @Test
    void sixthLinkWithinAnHourSendsNothing() {
        when(userRepository.findByEmailForUpdate("student@campus.test")).thenReturn(Optional.of(user()));
        when(tokenRepository.countByUserIdAndCreatedAtAfter(USER_ID, now.minusSeconds(60)))
                .thenReturn(0L);
        when(tokenRepository.countByUserIdAndCreatedAtAfter(USER_ID, now.minusHours(1)))
                .thenReturn(5L);

        service.requestReset(new ForgotPasswordRequest("student@campus.test"));

        verify(tokenRepository, never()).save(any());
        verifyNoInteractions(events);
    }

    @Test
    void fifthLinkWithinAnHourIsStillSent() {
        when(userRepository.findByEmailForUpdate("student@campus.test")).thenReturn(Optional.of(user()));
        when(tokenRepository.countByUserIdAndCreatedAtAfter(USER_ID, now.minusSeconds(60)))
                .thenReturn(0L);
        when(tokenRepository.countByUserIdAndCreatedAtAfter(USER_ID, now.minusHours(1)))
                .thenReturn(4L);

        service.requestReset(new ForgotPasswordRequest("student@campus.test"));

        verify(events).publishEvent(any(PasswordResetLinkRequested.class));
    }

    @Test
    void tokenIs32RandomBytesInBase64url() {
        String first = PasswordResetService.newToken();
        String second = PasswordResetService.newToken();

        assertThat(first)
                .as(
                        "32 bytes = 43 base64url characters without padding, safe in a URL; see PasswordResetService.newToken")
                .matches("[A-Za-z0-9_-]{43}");
        assertThat(second)
                .as("SecureRandom: two tokens never repeat; see PasswordResetService.newToken")
                .isNotEqualTo(first);
    }

    @Test
    void hashIsHexSha256() {
        assertThat(PasswordResetService.sha256Hex("abc"))
                .as("the standard SHA-256 test vector, 64 hex characters; see PasswordResetService.sha256Hex")
                .isEqualTo("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
    }

    @Test
    void eventNeverPrintsTheToken() {
        assertThat(new PasswordResetLinkRequested("a@campus.test", TOKEN).toString())
                .as(
                        "the event may end up in a log line: show email and <hidden>, never the token; see PasswordResetLinkRequested.toString")
                .doesNotContain(TOKEN)
                .contains("a@campus.test")
                .contains("<hidden>");
    }

    // ---- reset password -------------------------------------------------------------------------

    // Step 1's query also filters out used and expired links (PasswordResetTokenRepository), so all
    // three end here, before BCrypt.
    @Test
    void unknownUsedOrExpiredLinkIsRefusedBeforeBcrypt() {
        when(tokenRepository.findUsableUserIdByTokenHash(PasswordResetService.sha256Hex(TOKEN), now))
                .thenReturn(Optional.empty());

        assertInvalidToken(() -> service.resetPassword(new ResetPasswordRequest(TOKEN, "newpass123")));
        verifyNoInteractions(passwordEncoder);
        verify(userRepository, never()).findByIdForUpdate(anyLong());
    }

    @Test
    void validLinkChangesThePasswordAndRaisesTheTokenVersion() {
        User user = user();
        givenLink(user, link(now.minusMinutes(5)));

        service.resetPassword(new ResetPasswordRequest(TOKEN, "newpass123"));

        assertThat(user.getPasswordHash())
                .as("the new BCrypt hash is stored; see PasswordResetService.resetPassword")
                .isEqualTo("{bcrypt}new");
        assertThat(user.getTokenVersion())
                .as("a reset ends every older login token, like a password change (#422); see User.changePassword")
                .isEqualTo(1);
    }

    @Test
    void resetEndsEveryUnusedLinkOfTheUserAndIsAudited() {
        givenLink(user(), link(now.minusMinutes(5)));

        service.resetPassword(new ResetPasswordRequest(TOKEN, "newpass123"));

        verify(tokenRepository).markUnusedAsUsed(USER_ID, now);
        verify(auditService)
                .record(USER_ID, "USER_PASSWORD_RESET", "USER", USER_ID, "Password reset with an e-mail link");
        verify(events).publishEvent(new UserTokensRevokedEvent(USER_ID));
    }

    @Test
    void bcryptRunsBeforeAnyRowIsLocked() {
        givenLink(user(), link(now.minusMinutes(5)));

        service.resetPassword(new ResetPasswordRequest(TOKEN, "newpass123"));

        // Doc 78: BCrypt while holding a row lock and a pool connection let one flood slow everyone down.
        InOrder order = inOrder(passwordEncoder, userRepository, tokenRepository);
        order.verify(passwordEncoder).encode("newpass123");
        order.verify(userRepository).findByIdForUpdate(USER_ID);
        order.verify(tokenRepository).findByTokenHashForUpdate(PasswordResetService.sha256Hex(TOKEN));
    }

    // Race: usable in step 1, expired by the time the lock is taken. The locked re-check catches it.
    @Test
    void linkExpiredBeforeTheLockIsRefused() {
        User user = user();
        // Created 30 minutes ago: it expires exactly now, and the expiry instant already counts as expired.
        givenLink(user, link(now.minusMinutes(30)));

        assertInvalidToken(() -> service.resetPassword(new ResetPasswordRequest(TOKEN, "newpass123")));
        assertThat(user.getTokenVersion())
                .as("an expired link changes nothing; see PasswordResetToken.isUsableAt")
                .isZero();
        verify(tokenRepository, never()).markUnusedAsUsed(anyLong(), any());
    }

    @Test
    void linkOneSecondBeforeExpiryStillWorks() {
        givenLink(user(), link(now.minusMinutes(30).plusSeconds(1)));

        service.resetPassword(new ResetPasswordRequest(TOKEN, "newpass123"));

        verify(tokenRepository).markUnusedAsUsed(USER_ID, now);
    }

    // Race: usable in step 1, used by a concurrent reset before this one got the lock.
    @Test
    void linkUsedBeforeTheLockIsRefused() {
        User user = user();
        PasswordResetToken link = link(now.minusMinutes(5));
        ReflectionTestUtils.setField(link, "usedAt", now.minusMinutes(1));
        givenLink(user, link);

        assertInvalidToken(() -> service.resetPassword(new ResetPasswordRequest(TOKEN, "newpass123")));
        assertThat(user.getTokenVersion())
                .as("a used link changes nothing; see PasswordResetToken.isUsableAt")
                .isZero();
    }

    @Test
    void disabledAccountCantReset() {
        User user = user();
        user.disable();
        int versionAfterDisable = user.getTokenVersion();
        assertThat(versionAfterDisable)
                .as(
                        "disable() must bump tokenVersion so pre-disable JWTs stay invalid after re-enable; see User.disable")
                .isEqualTo(1);
        givenLink(user, link(now.minusMinutes(5)));

        assertInvalidToken(() -> service.resetPassword(new ResetPasswordRequest(TOKEN, "newpass123")));
        assertThat(user.getTokenVersion())
                .as("a disabled account can't reset; see PasswordResetService.resetPassword (user.isEnabled)")
                .isEqualTo(versionAfterDisable);
        verifyNoInteractions(auditService, events);
    }

    @Test
    void linkGoneAfterTheLockIsRefused() {
        // Found in step 1, but the account row is gone by the time it is locked.
        when(tokenRepository.findUsableUserIdByTokenHash(anyString(), any())).thenReturn(Optional.of(USER_ID));
        when(passwordEncoder.encode("newpass123")).thenReturn("{bcrypt}new");
        when(userRepository.findByIdForUpdate(USER_ID)).thenReturn(Optional.empty());

        assertInvalidToken(() -> service.resetPassword(new ResetPasswordRequest(TOKEN, "newpass123")));
    }

    @Test
    void tokenRowGoneAfterUserLockIsRefused() {
        String hash = PasswordResetService.sha256Hex(TOKEN);
        when(tokenRepository.findUsableUserIdByTokenHash(hash, now)).thenReturn(Optional.of(USER_ID));
        when(passwordEncoder.encode("newpass123")).thenReturn("{bcrypt}new");
        when(userRepository.findByIdForUpdate(USER_ID)).thenReturn(Optional.of(user()));
        when(tokenRepository.findByTokenHashForUpdate(hash)).thenReturn(Optional.empty());

        assertInvalidToken(() -> service.resetPassword(new ResetPasswordRequest(TOKEN, "newpass123")));
        verify(tokenRepository, never()).markUnusedAsUsed(anyLong(), any());
        verifyNoInteractions(auditService);
    }

    // ---- helpers --------------------------------------------------------------------------------

    private User user() {
        User user = new User("student@campus.test", "{bcrypt}old", "Student", Role.STUDENT, now.minusDays(30));
        ReflectionTestUtils.setField(user, "id", USER_ID);
        return user;
    }

    private PasswordResetToken link(LocalDateTime createdAt) {
        return new PasswordResetToken(
                USER_ID, PasswordResetService.sha256Hex(TOKEN), createdAt, PasswordResetService.LINK_LIFETIME);
    }

    private void givenLink(User user, PasswordResetToken link) {
        String hash = PasswordResetService.sha256Hex(TOKEN);
        // Usable in step 1 (no lock); the tests below change it before the locked re-read of step 2.
        when(tokenRepository.findUsableUserIdByTokenHash(hash, now)).thenReturn(Optional.of(USER_ID));
        when(passwordEncoder.encode("newpass123")).thenReturn("{bcrypt}new");
        when(userRepository.findByIdForUpdate(USER_ID)).thenReturn(Optional.of(user));
        when(tokenRepository.findByTokenHashForUpdate(hash)).thenReturn(Optional.of(link));
    }

    private static void assertInvalidToken(org.assertj.core.api.ThrowableAssert.ThrowingCallable call) {
        assertThatThrownBy(call)
                .as(
                        "unknown, expired, used and disabled all give ONE 400 code, so nothing leaks; see PasswordResetService.invalidToken")
                .isInstanceOf(BadRequestException.class)
                .extracting("code")
                .isEqualTo("INVALID_RESET_TOKEN");
    }
}
