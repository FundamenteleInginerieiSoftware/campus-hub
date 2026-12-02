package com.campus.user.service;

import com.campus.common.audit.AuditService;
import com.campus.common.error.BadRequestException;
import com.campus.common.error.BusinessRuleException;
import com.campus.common.error.NotFoundException;
import com.campus.common.error.UnauthorizedException;
import com.campus.common.security.CurrentUser;
import com.campus.user.api.Role;
import com.campus.user.api.UserApi;
import com.campus.user.api.UserSummary;
import com.campus.user.domain.User;
import com.campus.user.repository.ActiveAccount;
import com.campus.user.repository.PasswordResetTokenRepository;
import com.campus.user.repository.UserRepository;
import com.campus.user.web.ChangePasswordRequest;
import com.campus.user.web.LoginResponse;
import com.campus.user.web.UpdateProfileRequest;
import com.campus.user.web.UpdateUserSettingsRequest;
import com.campus.user.web.UserResponse;
import com.campus.user.web.UserSettingsResponse;
import java.nio.charset.StandardCharsets;
import java.time.Clock;
import java.time.LocalDateTime;
import java.time.temporal.ChronoUnit;
import java.util.Optional;
import lombok.RequiredArgsConstructor;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * The real {@link UserApi}. Other modules get this bean when they inject {@code UserApi}: Calin's
 * reservations check the booking's owner, Stefania's incidents the reporter, and notifications look
 * up the e-mail address.
 */
@Service
@RequiredArgsConstructor
public class UserService implements UserApi {

    private final UserRepository userRepository;
    private final CurrentUser currentUser;
    private final PasswordEncoder passwordEncoder;
    private final AuditService auditService;
    private final AuthService authService;
    private final TransactionTemplate transaction; // Spring Boot's default one (REQUIRED)
    private final PasswordResetTokenRepository resetTokenRepository;
    private final Clock clock;

    // The entity is turned into a UserSummary inside the transaction: open-in-view is off, so the
    // User must not be used after this method returns.
    @Override
    @Transactional(readOnly = true)
    public UserSummary getById(Long id) {
        return userRepository
                .findById(id)
                .map(UserService::toSummary)
                .orElseThrow(() -> new NotFoundException("USER_NOT_FOUND", "User " + id + " not found"));
    }

    @Override
    @Transactional(readOnly = true)
    public boolean exists(Long id) {
        return userRepository.existsById(id);
    }

    // A missing user answers false (no e-mail to a deleted account) instead of throwing, so the
    // notification code needs no try/catch just for this question.
    @Override
    @Transactional(readOnly = true)
    public boolean wantsEmailNotifications(Long id) {
        return userRepository.findById(id).map(User::isEmailNotifications).orElse(false);
    }

    // One primary-key lookup per request with a token (see SecurityConfig).
    // Bug fixed: this used findById, which inside the caller's transaction returned the User that was
    // already loaded, so Calin's re-check after the per-user quota lock (ReservationService, HoldService,
    // TransferService) still saw enabled = true for an account disabled in the meantime.
    // Fix: a scalar query reads the row from the database every time, and it is still one
    // primary-key lookup per request.
    @Override
    @Transactional(readOnly = true)
    public Optional<Role> findActiveRole(Long id) {
        return userRepository.findActiveRoleById(id);
    }

    // SecurityConfig's per-request check: one primary-key query for both the role and the token version
    // (no extra query per request). A token from before the last password change carries an older "ver".
    @Override
    @Transactional(readOnly = true)
    public Optional<Role> findActiveRoleForTokenVersion(Long id, int tokenVersion) {
        return userRepository
                .findActiveAccountById(id)
                .filter(account -> account.tokenVersion() == tokenVersion)
                .map(ActiveAccount::role);
    }

    // GET /api/v1/users/me. The id comes from the token (Stefania's CurrentUser), never from the request,
    // so nobody can ask for someone else's account. The frontend calls it after a page reload to know who
    // is logged in. 404 USER_NOT_FOUND if the token is still valid but the account is gone (database reset).
    @Transactional(readOnly = true)
    public UserResponse me() {
        Long id = currentUser.id();
        return userRepository
                .findById(id)
                .map(UserResponse::from)
                .orElseThrow(() -> new NotFoundException("USER_NOT_FOUND", "User " + id + " not found"));
    }

    // GET /api/v1/users/me/settings. Id from the token only, like me().
    @Transactional(readOnly = true)
    public UserSettingsResponse mySettings() {
        return new UserSettingsResponse(findCurrentUser().isEmailNotifications());
    }

    // PATCH /api/v1/users/me/settings. Audited only when the value really changes, so a client that
    // re-sends the same toggle does not fill the audit log.
    //
    // Bug fixed: this read the row with a plain findById. Hibernate's UPDATE writes every column, not
    // only the changed one, so a password change (changePassword below) or Stefania's admin disable or
    // role change that committed while this request was running was undone by the stale values: the
    // old password hash and token version (old tokens worked again), enabled = true, the old role.
    // Fix: the same row lock as changePassword (findByIdForUpdate, held until commit). Those writers
    // lock the row too, so whoever comes second waits, then reads what the first one committed.
    // A lock rather than @DynamicUpdate (UPDATE only the changed columns): that would also stop this
    // overwrite, but the audit decision would still use a stale read, and the lock keeps one rule for
    // every write to users. We hold only this one row lock, so no deadlock with Stefania's admin locks.
    // No enabled / token-version re-check after the lock (unlike changePassword): a request that got in
    // just before a disable can only flip its own e-mail flag, nothing an attacker gains from.
    @Transactional
    public UserSettingsResponse updateMySettings(UpdateUserSettingsRequest request) {
        Long id = currentUser.id();
        User user = userRepository.findByIdForUpdate(id).orElseThrow(() -> userNotFound(id));
        boolean wanted = request.emailNotifications();
        if (user.isEmailNotifications() != wanted) {
            user.setEmailNotifications(wanted);
            auditService.record(
                    user.getId(), "USER_SETTINGS_CHANGED", "USER", user.getId(), "emailNotifications=" + wanted);
        }
        return new UserSettingsResponse(wanted);
    }

    // PATCH /api/v1/users/me. Id from the token only. Same row lock as updateMySettings, for the same
    // reason (the UPDATE writes every column, so a plain findById could undo a password change or an
    // admin disable that committed meanwhile). Audited only when the name really changes; the old and
    // the new name go in the details because admins read the audit log to see who renamed themselves.
    @Transactional
    public UserResponse updateMyProfile(UpdateProfileRequest request) {
        Long id = currentUser.id();
        User user = userRepository.findByIdForUpdate(id).orElseThrow(() -> userNotFound(id));
        String oldName = user.getFullName();
        if (!oldName.equals(request.fullName())) {
            user.rename(request.fullName());
            auditService.record(
                    user.getId(),
                    "USER_PROFILE_UPDATED",
                    "USER",
                    user.getId(),
                    "fullName: " + oldName + " -> " + user.getFullName());
        }
        return UserResponse.from(user);
    }

    // For reads only: a method that changes the User must load it with findByIdForUpdate (see updateMySettings).
    private User findCurrentUser() {
        Long id = currentUser.id();
        return userRepository.findById(id).orElseThrow(() -> userNotFound(id));
    }

    // PUT /api/v1/users/me/password. The id always comes from the token (CurrentUser), never from the
    // request body. Checks the current password before the reuse check so a caller cannot probe
    // guesses against 409 PASSWORD_UNCHANGED instead of 400 INVALID_CURRENT_PASSWORD.
    // Raising the token version ends every token issued before (a thief's included), so the answer
    // carries a fresh token, the same body as login: the tab that changed the password stays logged in.
    //
    // Bug fixed: this read the row with a plain findById. Hibernate's UPDATE writes every column, so
    // an admin disable (Stefania's AdminUserService) that committed during the slow BCrypt checks was
    // undone by the stale enabled = true, and the caller even got a fresh token. Two changes at once
    // both answered 200 (lost update).
    // Fix, in two steps:
    // 1. The slow part (two BCrypt runs, ~0.2 s) happens first, with no transaction, no lock and no
    //    database connection held: only the hash is read, in its own short query. Holding the lock
    //    (and a pool connection) during BCrypt let one user flooding this endpoint slow everyone down.
    // 2. Then a short transaction locks the row (findByIdForUpdate, until commit), so a disable waits
    //    for us or we wait for it, and re-checks: still enabled (else 401), and still the hash we
    //    checked (else a concurrent change won, and our "current password" is no longer current: 400).
    //    We hold only this one row lock; Stefania's methods lock the admins and then the target, so
    //    the two can never wait for each other in a circle.
    // No @Transactional on purpose (like AuthService.login): the TransactionTemplate covers step 2 only.
    public LoginResponse changePassword(ChangePasswordRequest request) {
        Long id = currentUser.id();
        String checkedHash = userRepository.findPasswordHashById(id).orElseThrow(() -> userNotFound(id));

        // Same 72-byte BCrypt guard as AuthService.login: BCrypt ignores everything past 72 UTF-8
        // bytes, so a longer input can never be the real password and must fail without calling it.
        if (!fitsBcrypt(request.currentPassword())
                || !passwordEncoder.matches(request.currentPassword(), checkedHash)) {
            // Bug fixed: this answered 401, and the frontend's apiFetch treats any 401 on a request with a
            // token as an expired session, so a typo logged the user out. Fix: 400, which the form can show.
            throw invalidCurrentPassword();
        }
        if (request.newPassword().equals(request.currentPassword())) {
            throw new BusinessRuleException(
                    "PASSWORD_UNCHANGED", "New password must be different from the current password");
        }
        String newHash = passwordEncoder.encode(request.newPassword());

        return transaction.execute(status -> {
            User user = userRepository.findByIdForUpdate(id).orElseThrow(() -> userNotFound(id));
            if (!user.isEnabled()) {
                // Disabled after the token check let this request in: same 401 as that check now gives,
                // so the frontend sends the user to the login page.
                throw new UnauthorizedException("The account is disabled");
            }
            if (!user.getPasswordHash().equals(checkedHash)) {
                throw invalidCurrentPassword();
            }
            user.changePassword(newHash);
            // Bug fixed (#430 review): a forgot-password link e-mailed before this change stayed usable for
            // the rest of its 30 minutes, so whoever could read that e-mail could still set a password after
            // the owner had chosen a new one. Fix: a password change ends every unused reset link of the
            // user, in this transaction and under the same row lock, the lock a reset takes first too.
            resetTokenRepository.markUnusedAsUsed(id, LocalDateTime.now(clock).truncatedTo(ChronoUnit.SECONDS));
            // Never record passwords or hashes in details: admins can read the audit log.
            auditService.record(id, "USER_PASSWORD_CHANGED", "USER", id, "Password changed");
            // The token carries the raised version. The commit happens when execute returns, before
            // the controller sends the answer, so a failed commit never hands out a token.
            return authService.loginResponse(user);
        });
    }

    private static BadRequestException invalidCurrentPassword() {
        return new BadRequestException("INVALID_CURRENT_PASSWORD", "Current password is incorrect");
    }

    private static NotFoundException userNotFound(Long id) {
        return new NotFoundException("USER_NOT_FOUND", "User " + id + " not found");
    }

    // Same UTF-8 byte limit as RegisterRequest and AuthService.login: "ș" counts as 2 bytes.
    private static boolean fitsBcrypt(String password) {
        return password != null && password.getBytes(StandardCharsets.UTF_8).length <= 72;
    }

    // Copies only what other modules may see: no password hash, no enabled flag.
    private static UserSummary toSummary(User user) {
        return new UserSummary(user.getId(), user.getEmail(), user.getFullName(), user.getRole());
    }
}
