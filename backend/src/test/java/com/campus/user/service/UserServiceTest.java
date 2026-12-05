package com.campus.user.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.description;
import static org.mockito.Mockito.inOrder;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import com.campus.common.audit.AuditService;
import com.campus.common.error.BadRequestException;
import com.campus.common.error.BusinessRuleException;
import com.campus.common.error.NotFoundException;
import com.campus.common.error.UnauthorizedException;
import com.campus.common.security.CurrentUser;
import com.campus.user.api.Role;
import com.campus.user.api.UserSummary;
import com.campus.user.api.UserTokensRevokedEvent;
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
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDateTime;
import java.time.ZoneId;
import java.util.Optional;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InOrder;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.Spy;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.util.ReflectionTestUtils;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

// Plain Mockito test: no Spring context and no database, so it runs in milliseconds.
@ExtendWith(MockitoExtension.class)
class UserServiceTest {

    @Mock
    private UserRepository userRepository;

    // Mocked like any other bean: the test decides who is "logged in", no JWT needed.
    @Mock
    private CurrentUser currentUser;

    @Mock
    private PasswordEncoder passwordEncoder;

    @Mock
    private AuditService auditService;

    // Mocked: the token itself is AuthServiceTest's job; here we only check that changePassword returns it.
    @Mock
    private AuthService authService;

    // A real TransactionTemplate on a mocked manager: it just runs the callback, so the locked part
    // of changePassword runs as in production, without a database.
    @Spy
    private TransactionTemplate transaction = new TransactionTemplate(mock(PlatformTransactionManager.class));

    // Forgot-password links (#430): a password change ends the user's unused ones.
    @Mock
    private PasswordResetTokenRepository resetTokenRepository;

    @Mock
    private ApplicationEventPublisher events;

    // A fixed campus clock: "now" is 1 Dec 2026, 10:00 in Bucharest.
    @Spy
    private Clock clock = Clock.fixed(Instant.parse("2026-12-01T08:00:00Z"), ZoneId.of("Europe/Bucharest"));

    @InjectMocks
    private UserService userService;

    @Test
    void getByIdReturnsSummaryWithoutPassword() {
        User user = new User(
                "Student1@Campus.test",
                "{bcrypt}hash",
                "Student One",
                Role.STUDENT,
                LocalDateTime.of(2026, 11, 2, 9, 0));
        // The database sets the id on insert; here there is no database, so we set it by hand.
        ReflectionTestUtils.setField(user, "id", 5L);
        when(userRepository.findById(5L)).thenReturn(Optional.of(user));

        UserSummary summary = userService.getById(5L);

        assertThat(summary).isEqualTo(new UserSummary(5L, "student1@campus.test", "Student One", Role.STUDENT));
    }

    @Test
    void findActiveRoleGivesTheRoleOfAnEnabledUser() {
        when(userRepository.findActiveRoleById(5L)).thenReturn(Optional.of(Role.ADMIN));

        assertThat(userService.findActiveRole(5L)).contains(Role.ADMIN);
    }

    @Test
    void findActiveRoleIsEmptyForDisabledOrMissingUsers() {
        when(userRepository.findActiveRoleById(5L)).thenReturn(Optional.empty());
        when(userRepository.findActiveRoleById(99L)).thenReturn(Optional.empty());

        assertThat(userService.findActiveRole(5L)).isEmpty();
        assertThat(userService.findActiveRole(99L)).isEmpty();
    }

    @Test
    void getByIdThrowsUserNotFoundForUnknownId() {
        when(userRepository.findById(99L)).thenReturn(Optional.empty());

        assertThatThrownBy(() -> userService.getById(99L))
                .isInstanceOf(NotFoundException.class)
                .extracting("code")
                .isEqualTo("USER_NOT_FOUND");
    }

    @Test
    void existsAsksTheRepository() {
        when(userRepository.existsById(5L)).thenReturn(true);
        when(userRepository.existsById(99L)).thenReturn(false);

        assertThat(userService.exists(5L)).isTrue();
        assertThat(userService.exists(99L)).isFalse();
    }

    @Test
    void meReturnsTheTokensUser() {
        User user = new User(
                "student1@campus.test",
                "{bcrypt}hash",
                "Student One",
                Role.STUDENT,
                LocalDateTime.of(2026, 11, 2, 9, 0));
        ReflectionTestUtils.setField(user, "id", 1L);
        when(currentUser.id()).thenReturn(1L);
        when(userRepository.findById(1L)).thenReturn(Optional.of(user));

        UserResponse me = userService.me();

        assertThat(me)
                .isEqualTo(new UserResponse(
                        1L, "student1@campus.test", "Student One", Role.STUDENT, LocalDateTime.of(2026, 11, 2, 9, 0)));
    }

    @Test
    void meThrowsUserNotFoundWhenTheAccountIsGone() {
        when(currentUser.id()).thenReturn(42L);
        when(userRepository.findById(42L)).thenReturn(Optional.empty());

        assertThatThrownBy(() -> userService.me())
                .isInstanceOf(NotFoundException.class)
                .extracting("code")
                .isEqualTo("USER_NOT_FOUND");
    }

    @Test
    void changePasswordEncodesNewPasswordUpdatesHashAndWritesAuditLog() {
        User user = studentWithId(1L, "{bcrypt}old-hash");
        when(currentUser.id()).thenReturn(1L);
        when(userRepository.findPasswordHashById(1L)).thenReturn(Optional.of("{bcrypt}old-hash"));
        when(userRepository.findByIdForUpdate(1L)).thenReturn(Optional.of(user));
        when(passwordEncoder.matches("oldPass123", "{bcrypt}old-hash")).thenReturn(true);
        when(passwordEncoder.encode("newPass123")).thenReturn("{bcrypt}new-hash");

        LoginResponse fresh = new LoginResponse("fresh-token", 28800, UserResponse.from(user));
        when(authService.loginResponse(user)).thenReturn(fresh);

        LoginResponse answer = userService.changePassword(new ChangePasswordRequest("oldPass123", "newPass123"));

        assertThat(user.getPasswordHash())
                .as(
                        "valid password change must replace stored hash; see UserService.changePassword and User.changePassword")
                .isEqualTo("{bcrypt}new-hash");
        verify(passwordEncoder).encode("newPass123");
        verify(auditService).record(1L, "USER_PASSWORD_CHANGED", "USER", 1L, "Password changed");
        verify(events).publishEvent(new UserTokensRevokedEvent(1L));
        assertThat(user.getTokenVersion())
                .as(
                        "a password change must raise the token version (0 -> 1) so older tokens stop working; see User.changePassword")
                .isEqualTo(1);
        assertThat(answer)
                .as("the answer must carry a fresh token so this tab stays logged in; see UserService.changePassword")
                .isSameAs(fresh);
    }

    // Bug fixed (#430 review): a reset link e-mailed before a password change stayed usable afterwards.
    @Test
    void changePasswordEndsTheUsersOpenResetLinks() {
        User user = studentWithId(1L, "{bcrypt}old-hash");
        when(currentUser.id()).thenReturn(1L);
        when(userRepository.findPasswordHashById(1L)).thenReturn(Optional.of("{bcrypt}old-hash"));
        when(userRepository.findByIdForUpdate(1L)).thenReturn(Optional.of(user));
        when(passwordEncoder.matches("oldPass123", "{bcrypt}old-hash")).thenReturn(true);
        when(passwordEncoder.encode("newPass123")).thenReturn("{bcrypt}new-hash");

        userService.changePassword(new ChangePasswordRequest("oldPass123", "newPass123"));

        // Locked row first, then the links: the same order as PasswordResetService.resetPassword.
        InOrder order = inOrder(userRepository, resetTokenRepository);
        order.verify(userRepository).findByIdForUpdate(1L);
        order.verify(resetTokenRepository).markUnusedAsUsed(1L, LocalDateTime.now(clock));
    }

    // ---- findActiveRoleForTokenVersion: tokens issued before a password change ----------------

    @Test
    void tokenWithTheCurrentVersionKeepsItsRole() {
        when(userRepository.findActiveAccountById(5L)).thenReturn(Optional.of(new ActiveAccount(Role.ADMIN, 2)));

        assertThat(userService.findActiveRoleForTokenVersion(5L, 2))
                .as(
                        "a token whose \"ver\" equals the account's token version must work; see UserService.findActiveRoleForTokenVersion")
                .contains(Role.ADMIN);
    }

    @Test
    void tokenWithAnOlderVersionIsRejected() {
        when(userRepository.findActiveAccountById(5L)).thenReturn(Optional.of(new ActiveAccount(Role.STUDENT, 2)));

        assertThat(userService.findActiveRoleForTokenVersion(5L, 1))
                .as(
                        "a token issued before the last password change (ver 1, account at 2) must be rejected; see UserService.findActiveRoleForTokenVersion")
                .isEmpty();
    }

    // A version from the future can only come from a token signed for an older database (reset) or a bug:
    // "equal", not "at least", so it is refused too.
    @Test
    void tokenWithANewerVersionIsRejected() {
        when(userRepository.findActiveAccountById(5L)).thenReturn(Optional.of(new ActiveAccount(Role.STUDENT, 0)));

        assertThat(userService.findActiveRoleForTokenVersion(5L, 1))
                .as("only the exact current version counts; see UserService.findActiveRoleForTokenVersion")
                .isEmpty();
    }

    @Test
    void disabledOrMissingUserIsRejectedWhateverTheTokenVersion() {
        when(userRepository.findActiveAccountById(99L)).thenReturn(Optional.empty());

        assertThat(userService.findActiveRoleForTokenVersion(99L, 0))
                .as("disabled or deleted users get no role (401); see UserRepository.findActiveAccountById")
                .isEmpty();
    }

    // The row lock in changePassword lets a concurrent admin disable finish first; the re-check after the
    // lock must then refuse, or the disabled account would get a fresh token.
    @Test
    void changePasswordRefusesAnAccountDisabledBeforeTheLock() {
        User user = studentWithId(1L, "{bcrypt}old-hash");
        user.disable();
        int versionAfterDisable = user.getTokenVersion();
        assertThat(versionAfterDisable)
                .as(
                        "disable() must bump tokenVersion so pre-disable JWTs stay invalid after re-enable; see User.disable")
                .isEqualTo(1);
        when(currentUser.id()).thenReturn(1L);
        when(userRepository.findPasswordHashById(1L)).thenReturn(Optional.of("{bcrypt}old-hash"));
        when(passwordEncoder.matches("oldPass123", "{bcrypt}old-hash")).thenReturn(true);
        when(passwordEncoder.encode("newPass123")).thenReturn("{bcrypt}new-hash");
        when(userRepository.findByIdForUpdate(1L)).thenReturn(Optional.of(user));

        assertThatThrownBy(() -> userService.changePassword(new ChangePasswordRequest("oldPass123", "newPass123")))
                .as(
                        "a disabled account must get 401, like its token on the next request; see UserService.changePassword")
                .isInstanceOf(UnauthorizedException.class)
                .extracting("code")
                .isEqualTo("UNAUTHORIZED");
        assertThat(user.getPasswordHash())
                .as("a refused change must keep the old hash; see UserService.changePassword")
                .isEqualTo("{bcrypt}old-hash");
        assertThat(user.getTokenVersion())
                .as("a refused change must not raise the token version further; see UserService.changePassword")
                .isEqualTo(versionAfterDisable);
        verifyNoInteractions(auditService, authService, events);
    }

    // BCrypt runs before the lock. If another change committed in between, the password we checked is
    // no longer the current one: 400, so of two concurrent changes only the first wins.
    @Test
    void changePasswordRefusesWhenTheHashChangedBeforeTheLock() {
        User user = studentWithId(1L, "{bcrypt}hash-of-the-other-change");
        when(currentUser.id()).thenReturn(1L);
        when(userRepository.findPasswordHashById(1L)).thenReturn(Optional.of("{bcrypt}old-hash"));
        when(passwordEncoder.matches("oldPass123", "{bcrypt}old-hash")).thenReturn(true);
        when(passwordEncoder.encode("newPass123")).thenReturn("{bcrypt}new-hash");
        when(userRepository.findByIdForUpdate(1L)).thenReturn(Optional.of(user));

        assertThatThrownBy(() -> userService.changePassword(new ChangePasswordRequest("oldPass123", "newPass123")))
                .as(
                        "a hash changed between the check and the lock must give 400 INVALID_CURRENT_PASSWORD; see UserService.changePassword")
                .isInstanceOf(BadRequestException.class)
                .extracting("code")
                .isEqualTo("INVALID_CURRENT_PASSWORD");
        assertThat(user.getPasswordHash())
                .as("the other change's hash must stay; see UserService.changePassword")
                .isEqualTo("{bcrypt}hash-of-the-other-change");
        assertThat(user.getTokenVersion())
                .as("the losing change must not raise the token version; see UserService.changePassword")
                .isZero();
        verifyNoInteractions(auditService, authService);
    }

    @Test
    void changePasswordRejectsWrongCurrentPasswordWithoutChangingHashOrAuditing() {
        User user = studentWithId(1L, "{bcrypt}old-hash");
        when(currentUser.id()).thenReturn(1L);
        when(userRepository.findPasswordHashById(1L)).thenReturn(Optional.of("{bcrypt}old-hash"));
        when(passwordEncoder.matches("wrongPass", "{bcrypt}old-hash")).thenReturn(false);

        assertThatThrownBy(() -> userService.changePassword(new ChangePasswordRequest("wrongPass", "newPass123")))
                .as("wrong current password must throw 400 INVALID_CURRENT_PASSWORD; see UserService.changePassword")
                .isInstanceOf(BadRequestException.class)
                .extracting("code")
                .isEqualTo("INVALID_CURRENT_PASSWORD");
        assertThat(user.getPasswordHash())
                .as("failed password change must leave stored hash untouched; see UserService.changePassword")
                .isEqualTo("{bcrypt}old-hash");
        verify(passwordEncoder, never()).encode(any());
        verify(userRepository, never()).findByIdForUpdate(any());
        verifyNoInteractions(auditService);
    }

    @Test
    void changePasswordRejectsCurrentPasswordOver72Utf8BytesWithoutCallingPasswordEncoder() {
        User user = studentWithId(1L, "{bcrypt}old-hash");
        when(currentUser.id()).thenReturn(1L);
        when(userRepository.findPasswordHashById(1L)).thenReturn(Optional.of("{bcrypt}old-hash"));
        // 37 x "ș" = 74 UTF-8 bytes but only 37 chars; BCrypt would truncate or reject it.
        String overLimit = "ș".repeat(37);

        assertThatThrownBy(() -> userService.changePassword(new ChangePasswordRequest(overLimit, "newPass123")))
                .as(
                        "currentPassword over 72 UTF-8 bytes must fail with 400 INVALID_CURRENT_PASSWORD before calling BCrypt; see UserService.changePassword")
                .isInstanceOf(BadRequestException.class)
                .extracting("code")
                .isEqualTo("INVALID_CURRENT_PASSWORD");
        assertThat(user.getPasswordHash())
                .as(
                        "rejected >72-byte current password must leave stored hash untouched; see UserService.changePassword")
                .isEqualTo("{bcrypt}old-hash");
        verifyNoInteractions(passwordEncoder, auditService);
    }

    @Test
    void changePasswordAllowsCurrentPasswordOfExactly72Utf8Bytes() {
        User user = studentWithId(1L, "{bcrypt}old-hash");
        String exactly72Bytes = "ș".repeat(36);
        when(currentUser.id()).thenReturn(1L);
        when(userRepository.findPasswordHashById(1L)).thenReturn(Optional.of("{bcrypt}old-hash"));
        when(userRepository.findByIdForUpdate(1L)).thenReturn(Optional.of(user));
        when(passwordEncoder.matches(exactly72Bytes, "{bcrypt}old-hash")).thenReturn(true);
        when(passwordEncoder.encode("newPass123")).thenReturn("{bcrypt}new-hash");

        userService.changePassword(new ChangePasswordRequest(exactly72Bytes, "newPass123"));

        assertThat(user.getPasswordHash())
                .as("currentPassword of exactly 72 UTF-8 bytes is within BCrypt limit; see UserService.fitsBcrypt")
                .isEqualTo("{bcrypt}new-hash");
        verify(auditService).record(1L, "USER_PASSWORD_CHANGED", "USER", 1L, "Password changed");
    }

    @Test
    void changePasswordRejectsNewPasswordSameAsCurrent() {
        User user = studentWithId(1L, "{bcrypt}old-hash");
        when(currentUser.id()).thenReturn(1L);
        when(userRepository.findPasswordHashById(1L)).thenReturn(Optional.of("{bcrypt}old-hash"));
        when(passwordEncoder.matches("samePass123", "{bcrypt}old-hash")).thenReturn(true);

        assertThatThrownBy(() -> userService.changePassword(new ChangePasswordRequest("samePass123", "samePass123")))
                .as("reusing the current password must throw 409 PASSWORD_UNCHANGED; see UserService.changePassword")
                .isInstanceOf(BusinessRuleException.class)
                .extracting("code")
                .isEqualTo("PASSWORD_UNCHANGED");
        assertThat(user.getPasswordHash())
                .as("rejected reuse must leave stored hash untouched; see UserService.changePassword")
                .isEqualTo("{bcrypt}old-hash");
        verify(passwordEncoder, never()).encode(any());
        verifyNoInteractions(auditService);
    }

    @Test
    void changePasswordChecksCurrentPasswordBeforeRejectingReuse() {
        User user = studentWithId(1L, "{bcrypt}old-hash");
        when(currentUser.id()).thenReturn(1L);
        when(userRepository.findPasswordHashById(1L)).thenReturn(Optional.of("{bcrypt}old-hash"));
        when(passwordEncoder.matches("wrongPass123", "{bcrypt}old-hash")).thenReturn(false);

        assertThatThrownBy(() -> userService.changePassword(new ChangePasswordRequest("wrongPass123", "wrongPass123")))
                .as(
                        "wrong current password must return 400 INVALID_CURRENT_PASSWORD even when newPassword equals it; see UserService.changePassword")
                .isInstanceOf(BadRequestException.class)
                .extracting("code")
                .isEqualTo("INVALID_CURRENT_PASSWORD");
        verify(passwordEncoder, never()).encode(any());
        verifyNoInteractions(auditService);
    }

    @Test
    void changePasswordThrowsUserNotFoundWhenAccountIsMissing() {
        when(currentUser.id()).thenReturn(42L);
        when(userRepository.findPasswordHashById(42L)).thenReturn(Optional.empty());

        assertThatThrownBy(() -> userService.changePassword(new ChangePasswordRequest("oldPass123", "newPass123")))
                .as("missing user row must throw 404 USER_NOT_FOUND; see UserService.changePassword")
                .isInstanceOf(NotFoundException.class)
                .extracting("code")
                .isEqualTo("USER_NOT_FOUND");
        verifyNoInteractions(passwordEncoder, auditService);
    }

    @Test
    void changePasswordThrowsUserNotFoundWhenAccountDisappearsBeforeTheLock() {
        when(currentUser.id()).thenReturn(1L);
        when(userRepository.findPasswordHashById(1L)).thenReturn(Optional.of("{bcrypt}old-hash"));
        when(passwordEncoder.matches("oldPass123", "{bcrypt}old-hash")).thenReturn(true);
        when(passwordEncoder.encode("newPass123")).thenReturn("{bcrypt}new-hash");
        when(userRepository.findByIdForUpdate(1L)).thenReturn(Optional.empty());

        assertThatThrownBy(() -> userService.changePassword(new ChangePasswordRequest("oldPass123", "newPass123")))
                .as(
                        "user deleted between hash lookup and row lock must throw 404 USER_NOT_FOUND; see UserService.changePassword")
                .isInstanceOf(NotFoundException.class)
                .extracting("code")
                .isEqualTo("USER_NOT_FOUND");
        verifyNoInteractions(auditService, authService, resetTokenRepository);
    }

    @Test
    void newUsersWantEmailsByDefault() {
        assertThat(studentWithId(1L, "h").isEmailNotifications())
                .as("e-mails are on by default (migration DEFAULT TRUE too); see User constructor")
                .isTrue();
    }

    @Test
    void mySettingsReadsTheTokensUser() {
        User user = studentWithId(7L, "h");
        user.setEmailNotifications(false);
        when(currentUser.id()).thenReturn(7L);
        when(userRepository.findById(7L)).thenReturn(Optional.of(user));

        assertThat(userService.mySettings())
                .as("GET settings returns the stored flag of the token's user; see UserService.mySettings")
                .isEqualTo(new UserSettingsResponse(false));
    }

    @Test
    void mySettingsThrowsUserNotFoundWhenAccountIsMissing() {
        when(currentUser.id()).thenReturn(42L);
        when(userRepository.findById(42L)).thenReturn(Optional.empty());

        assertThatThrownBy(() -> userService.mySettings())
                .as("missing user row on GET settings must throw 404 USER_NOT_FOUND; see UserService.findCurrentUser")
                .isInstanceOf(NotFoundException.class)
                .extracting("code")
                .isEqualTo("USER_NOT_FOUND");
    }

    @Test
    void updatingSettingsChangesTheFlagAndWritesOneAuditRow() {
        User user = studentWithId(7L, "h");
        when(currentUser.id()).thenReturn(7L);
        when(userRepository.findByIdForUpdate(7L)).thenReturn(Optional.of(user));

        UserSettingsResponse result = userService.updateMySettings(new UpdateUserSettingsRequest(false));

        assertThat(result)
                .as("PATCH answers with the new value; see UserService.updateMySettings")
                .isEqualTo(new UserSettingsResponse(false));
        assertThat(user.isEmailNotifications())
                .as("the entity holds the new value; see UserService.updateMySettings")
                .isFalse();
        verify(auditService).record(7L, "USER_SETTINGS_CHANGED", "USER", 7L, "emailNotifications=false");
    }

    // Bug fixed: a plain findById let this save write back a stale password hash, token version,
    // enabled flag and role over a change committed meanwhile (Hibernate's UPDATE writes every column).
    @Test
    void updatingSettingsLocksTheRowLikeEveryOtherWrite() {
        when(currentUser.id()).thenReturn(7L);
        when(userRepository.findByIdForUpdate(7L)).thenReturn(Optional.of(studentWithId(7L, "h")));

        userService.updateMySettings(new UpdateUserSettingsRequest(false));

        // Mockito's description() is the message when a verify fails, like .as() for assertThat.
        verify(userRepository, description("settings save must lock the row; see UserService.updateMySettings"))
                .findByIdForUpdate(7L);
        verify(
                        userRepository,
                        never().description(
                                        "settings save must not use the unlocked findById; see UserService.updateMySettings"))
                .findById(any());
    }

    @Test
    void updatingSettingsToTheSameValueWritesNoAuditRow() {
        User user = studentWithId(7L, "h");
        when(currentUser.id()).thenReturn(7L);
        when(userRepository.findByIdForUpdate(7L)).thenReturn(Optional.of(user));

        userService.updateMySettings(new UpdateUserSettingsRequest(true));

        verifyNoInteractions(auditService);
    }

    @Test
    void updatingSettingsOfAMissingAccountIs404() {
        when(currentUser.id()).thenReturn(42L);
        when(userRepository.findByIdForUpdate(42L)).thenReturn(Optional.empty());

        assertThatThrownBy(() -> userService.updateMySettings(new UpdateUserSettingsRequest(false)))
                .as("missing user row must throw 404 USER_NOT_FOUND; see UserService.updateMySettings")
                .isInstanceOf(NotFoundException.class)
                .extracting("code")
                .isEqualTo("USER_NOT_FOUND");
    }

    @Test
    void meShowsMemberSince() {
        when(currentUser.id()).thenReturn(7L);
        when(userRepository.findById(7L)).thenReturn(Optional.of(studentWithId(7L, "h")));

        assertThat(userService.me().createdAt())
                .as("GET /users/me carries users.created_at (whole seconds); see UserResponse.from")
                .isEqualTo(LocalDateTime.of(2026, 11, 2, 9, 0));
    }

    @Test
    void updatingTheProfileRenamesAndWritesOneAuditRowWithOldAndNewName() {
        User user = studentWithId(7L, "h");
        when(currentUser.id()).thenReturn(7L);
        when(userRepository.findByIdForUpdate(7L)).thenReturn(Optional.of(user));

        UserResponse result = userService.updateMyProfile(new UpdateProfileRequest("  Ana Popescu "));

        assertThat(result.fullName())
                .as("PATCH answers with the trimmed new name; see UserService.updateMyProfile")
                .isEqualTo("Ana Popescu");
        assertThat(user.getFullName())
                .as("the entity holds the trimmed name; see User.rename")
                .isEqualTo("Ana Popescu");
        verify(auditService).record(7L, "USER_PROFILE_UPDATED", "USER", 7L, "fullName: Student One -> Ana Popescu");
    }

    @Test
    void updatingTheProfileToTheSameNameWritesNoAuditRow() {
        when(currentUser.id()).thenReturn(7L);
        when(userRepository.findByIdForUpdate(7L)).thenReturn(Optional.of(studentWithId(7L, "h")));

        UserResponse result = userService.updateMyProfile(new UpdateProfileRequest("Student One"));

        assertThat(result.fullName()).as("same name comes back unchanged").isEqualTo("Student One");
        verifyNoInteractions(auditService);
    }

    // Same rule as the settings save: a plain findById could write back a stale password hash or enabled flag.
    @Test
    void updatingTheProfileLocksTheRowLikeEveryOtherWrite() {
        when(currentUser.id()).thenReturn(7L);
        when(userRepository.findByIdForUpdate(7L)).thenReturn(Optional.of(studentWithId(7L, "h")));

        userService.updateMyProfile(new UpdateProfileRequest("Ana"));

        verify(userRepository, description("profile save must lock the row; see UserService.updateMyProfile"))
                .findByIdForUpdate(7L);
        verify(userRepository, never()).findById(any());
    }

    @Test
    void updatingTheProfileOfAMissingAccountIs404() {
        when(currentUser.id()).thenReturn(7L);
        when(userRepository.findByIdForUpdate(7L)).thenReturn(Optional.empty());

        assertThatThrownBy(() -> userService.updateMyProfile(new UpdateProfileRequest("Ana")))
                .as("missing user row must throw 404 USER_NOT_FOUND; see UserService.updateMyProfile")
                .isInstanceOf(NotFoundException.class)
                .extracting("code")
                .isEqualTo("USER_NOT_FOUND");
        verifyNoInteractions(auditService);
    }

    @Test
    void wantsEmailNotificationsFollowsTheFlagAndIsFalseForAMissingUser() {
        User optedOut = studentWithId(1L, "h");
        optedOut.setEmailNotifications(false);
        when(userRepository.findById(1L)).thenReturn(Optional.of(optedOut));
        when(userRepository.findById(2L)).thenReturn(Optional.of(studentWithId(2L, "h")));
        when(userRepository.findById(3L)).thenReturn(Optional.empty());

        assertThat(userService.wantsEmailNotifications(1L))
                .as("opted-out user: no e-mail; see UserService.wantsEmailNotifications")
                .isFalse();
        assertThat(userService.wantsEmailNotifications(2L))
                .as("default user: e-mail; see UserService.wantsEmailNotifications")
                .isTrue();
        assertThat(userService.wantsEmailNotifications(3L))
                .as("missing user: no e-mail; see UserService.wantsEmailNotifications")
                .isFalse();
    }

    private static User studentWithId(Long id, String passwordHash) {
        User user = new User(
                "student1@campus.test", passwordHash, "Student One", Role.STUDENT, LocalDateTime.of(2026, 11, 2, 9, 0));
        ReflectionTestUtils.setField(user, "id", id);
        return user;
    }
}
