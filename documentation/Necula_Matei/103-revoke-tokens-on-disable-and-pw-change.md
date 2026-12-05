# Revoke tokens and reset links on disable, and signal password changes to live streams (Necula Matei)

**Role:** Member 1, Cloud, Security & Auth
**Date:** 2026-12-05
**Branch:** `fix/user-revoke-tokens-on-disable-and-pw-change`
**See also:** `78-revoke-tokens-on-password-change.md` (token version, #422), `85-forgot-password.md` (reset links, #438), `61-user-disabled-event-javadoc.md` (`UserDisabledEvent`, #335), `docs/report/security.md` §2 and §9

---

## Part 1: In simple terms

Three small security gaps were left open in our earlier password-change (#422) and forgot-password (#438) work:

1. **Old login tickets came back after re-enabling an account:** blocking a user stopped their login tickets while the account was blocked, but did not raise the account's ticket version number. If an admin re-enabled the account within 8 hours (for example after resolving a compromise), any ticket issued before the block started working again.
2. **Old password-reset e-mail links came back after re-enabling an account:** blocking a user did not cancel unused reset links sitting in an inbox. If the account was re-enabled within 30 minutes, someone holding an older reset link could still take over the account.
3. **Live notification tabs stayed connected after a password change or reset:** changing or resetting a password raised the ticket version number so new clicks were rejected, but an already-open live-notification stream (SSE) stayed open for up to 10 minutes until its timeout.

**What this change does:**

- **Blocking an account permanently ends old tickets:** `User.disable()` now raises the account's ticket version number. Even if an admin re-enables the account a minute later, every login ticket from before the block stays invalid; the user logs in fresh with their real password.
- **Blocking an account immediately expires unused reset links:** a small listener inside the `user` module reacts to the disable event in the same database save and marks every unused reset link for that account as used. Re-enabling the account never revives an older reset link.
- **Password changes and resets announce that old tickets were revoked:** both flows now publish a `UserTokensRevokedEvent` for that user so Liviu's notification module can close open live streams as soon as the password change saves.

**Liviu (`notification/`, #468):** `com.campus.user.api.UserTokensRevokedEvent(Long userId)` is now published inside the transaction by both `UserService.changePassword` and `PasswordResetService.resetPassword`. Listening with `@TransactionalEventListener(phase = TransactionPhase.AFTER_COMMIT)` and calling `liveStreams.completeAll(event.userId())` (the same pattern as your `UserDisabledLiveStreamListener`) will close stolen tabs' SSE streams right away.

---

## Part 2: Technical details

### Files

| File | New / changed | What |
|---|---|---|
| `backend/src/main/java/com/campus/user/domain/User.java` | changed | `disable()` now increments `this.tokenVersion++` alongside `this.enabled = false` |
| `backend/src/main/java/com/campus/user/api/UserTokensRevokedEvent.java` | new | Public `user.api` record `(Long userId)` published inside the transaction whenever password change or reset bumps `tokenVersion` |
| `backend/src/main/java/com/campus/user/service/UserDisabledResetTokenListener.java` | new | Package-private `@Component` with synchronous `@EventListener` on `UserDisabledEvent` calling `tokenRepository.markUnusedAsUsed(event.userId(), now)` truncated to whole seconds |
| `backend/src/main/java/com/campus/user/service/UserService.java` | changed | Injects `ApplicationEventPublisher`; `changePassword` publishes `new UserTokensRevokedEvent(id)` inside its `TransactionTemplate` before returning the fresh `LoginResponse` |
| `backend/src/main/java/com/campus/user/service/PasswordResetService.java` | changed | `resetPassword` publishes `new UserTokensRevokedEvent(userId)` inside its `TransactionTemplate` after `markUnusedAsUsed` and `auditService.record` |
| `backend/src/test/java/com/campus/user/service/UserDisabledResetTokenListenerTest.java` | new | Plain Mockito unit test verifying `markUnusedAsUsed` receives the event's `userId` and the `Clock` instant truncated to whole seconds |
| `backend/src/test/java/com/campus/user/service/UserServiceTest.java` | changed | Mocks `ApplicationEventPublisher`; verifies `UserTokensRevokedEvent` on happy path; updates `changePasswordRefusesAnAccountDisabledBeforeTheLock` to assert `disable()` bumped `tokenVersion` to 1, refusal leaves it unchanged, and `events` has no interactions |
| `backend/src/test/java/com/campus/user/service/PasswordResetServiceTest.java` | changed | Verifies `UserTokensRevokedEvent` in `resetEndsEveryUnusedLinkOfTheUserAndIsAudited`; updates `disabledAccountCantReset` to assert `disable()` bumped `tokenVersion` to 1, refusal leaves it unchanged, and `events` has no interactions |
| `backend/src/test/java/com/campus/user/web/PasswordResetIT.java` | changed | New `disablingAndReEnablingKeepsPreDisableJwtAndResetLinkInvalid`: real disable -> enable round-trip proving pre-disable JWT stays 401, pre-disable reset link stays 400 `INVALID_RESET_TOKEN`, and fresh login still succeeds (200) |
| `documentation/Necula_Matei/103-revoke-tokens-on-disable-and-pw-change.md` | new | This note |
| `documentation/Necula_Matei/README.md`, `02-files-explained.md` | changed | Added row 103 and entries for the 3 new files |
| `docs/status-notes/Necula_Matei/fix-user-revoke-tokens-on-disable-and-pw-change.md` | new | Status note for this PR |

### Design choices

| Choice | Why |
|---|---|
| Increment `tokenVersion` inside `User.disable()` | Closes the disable -> re-enable JWT resurrection gap (known limit in doc 78) without modifying Stefania's `AdminUserService.disable()`. `AdminUserService.disable()` already holds `AdminUserRepository.findByIdForUpdate(userId)` and skips disabled users, so `tokenVersion` is bumped once per real disable and persisted atomically with `enabled = false`. Every pre-disable JWT keeps its older `"ver"` claim and fails `UserApi.findActiveRoleForTokenVersion` with `401` even after re-enable. |
| Synchronous `@EventListener` in `UserDisabledResetTokenListener` (not `AFTER_COMMIT`) | Closes the disable -> re-enable reset-link gap (known limit in doc 85) without editing Stefania's `AdminUserService`. `AdminUserService.disable()` publishes `UserDisabledEvent` inside its `@Transactional` method while already holding the `users` row lock (`findByIdForUpdate`). Running `tokenRepository.markUnusedAsUsed(userId, now)` synchronously in that same transaction preserves the exact `users -> password_reset_tokens` lock order used by `PasswordResetService.requestReset` and `PasswordResetService.resetPassword` (so concurrent disable/forgot/reset calls cannot deadlock) and makes link expiry atomic with the disable so an immediate re-enable cannot race an after-commit write. Cross-module listeners (`UserDisabledReservationListener`, `UserDisabledLiveStreamListener`) stay `AFTER_COMMIT` because another module's failure must never roll back the disable; here the listener belongs to `user` itself and executes one indexed `UPDATE` on `user`'s own table. |
| `UserTokensRevokedEvent(Long userId)` in `user.api` | Lives in `user.api` so Liviu's `notification/` module can subscribe without breaking ArchUnit's module-boundary rules (`notification` may import `user.api`, never `user.service`). Published inside the `TransactionTemplate` of both `UserService.changePassword` and `PasswordResetService.resetPassword` so `@TransactionalEventListener(phase = AFTER_COMMIT)` listeners run only when the password change actually commits. Separate from `UserDisabledEvent` because the account stays enabled (and `changePassword` hands the caller a fresh JWT), so bookings must not be cancelled. |
| Whole-second `Clock` truncation in `UserDisabledResetTokenListener` | Uses `LocalDateTime.now(clock).truncatedTo(ChronoUnit.SECONDS)` to match `UserService.changePassword`, `PasswordResetService`, and PostgreSQL timestamp precision across the module. |

### How it connects to teammates' modules

| Who | Link |
|---|---|
| Stefania, `user/admin/AdminUserService` | Untouched. `AdminUserService.disable(Long userId)` locks enabled admins and the target row (`findByIdForUpdate`), calls `user.disable()`, and publishes `UserDisabledEvent(userId, adminId)` inside its `@Transactional` method. Both `tokenVersion++` and `UserDisabledResetTokenListener` run inside that transaction automatically. |
| Liviu, `notification/` (`#468`) | New event `com.campus.user.api.UserTokensRevokedEvent(Long userId)` is ready for a new `@TransactionalEventListener(phase = TransactionPhase.AFTER_COMMIT)` listener (matching `UserDisabledLiveStreamListener`) that calls `liveStreams.completeAll(event.userId())` to close open SSE streams immediately on password change or reset. |
| Calin, `common/time` and `reservation/` | `UserDisabledResetTokenListener` injects the shared `Clock` bean. `UserDisabledReservationListener` is unaffected and continues to cancel upcoming reservations `AFTER_COMMIT` on `UserDisabledEvent`. |

### How it was tested

| Test / command | What it proves |
|---|---|
| `UserServiceTest` | `changePasswordEncodesNewPasswordUpdatesHashAndWritesAuditLog` verifies `UserTokensRevokedEvent(1L)` is published; `changePasswordRefusesAnAccountDisabledBeforeTheLock` asserts `user.disable()` bumps `tokenVersion` to 1, refusal keeps `tokenVersion` at 1, and `events` has no interactions. |
| `PasswordResetServiceTest` | `resetEndsEveryUnusedLinkOfTheUserAndIsAudited` verifies `UserTokensRevokedEvent(USER_ID)` is published; `disabledAccountCantReset` asserts `user.disable()` bumps `tokenVersion` to 1, refusal keeps `tokenVersion` at 1, and `events` has no interactions. |
| `UserDisabledResetTokenListenerTest` | Plain Mockito unit test with a fixed `Clock` (`2026-12-01T08:00:05.789Z`, `Europe/Bucharest`) verifying `onUserDisabled(new UserDisabledEvent(42L, 1L))` calls `tokenRepository.markUnusedAsUsed(42L, expectedNow)` truncated to whole seconds. |
| `PasswordResetIT` | New `disablingAndReEnablingKeepsPreDisableJwtAndResetLinkInvalid`: real PostgreSQL end-to-end test via `POST /api/v1/admin/users/{id}/disable` and `/enable` proving `token_version` increments on disable, pre-disable JWT stays `401` on `/api/v1/users/me` after re-enable, pre-disable reset link stays `400 INVALID_RESET_TOKEN` after re-enable, and fresh login with the real password still succeeds (`200`). |
| Full `cd backend && ./gradlew spotlessApply build` | Formatting (`spotlessCheck`), full unit + integration test suite, ArchUnit module rules, and the 70% `service/` JaCoCo gate. |

### Problems hit and fixes

| Problem | Fix |
|---|---|
| Disabling and re-enabling an account previously left `tokenVersion` unchanged, resurrecting pre-disable JWTs for the rest of their 8-hour lifetime (known limit from doc 78) | `User.disable()` now increments `this.tokenVersion++` (bug-fix Javadoc in `User.disable`). |
| Disabling and re-enabling an account within 30 minutes previously revived any pre-disable password-reset link (known limit from doc 85) | Added `UserDisabledResetTokenListener` (`@EventListener`) inside `user.service` to mark all unused links used atomically inside `AdminUserService.disable`'s transaction, preserving the `users -> password_reset_tokens` lock order. |
| Bumping `token_version` on password change or reset left already-open SSE streams receiving live events until their 10-minute timeout (known limit from docs 78 and 85) | Added `UserTokensRevokedEvent(Long userId)` in `user.api` and published it inside `UserService.changePassword` and `PasswordResetService.resetPassword` so Liviu's `notification/` listener can close open streams `AFTER_COMMIT` (`#468`). |
| Existing unit tests (`UserServiceTest.changePasswordRefusesAnAccountDisabledBeforeTheLock` and `PasswordResetServiceTest.disabledAccountCantReset`) asserted `tokenVersion == 0` after calling `user.disable()` | Updated both tests to assert `user.disable()` bumps `tokenVersion` to 1, assert the refused operation does not bump it further, and verify no `UserTokensRevokedEvent` is published. |
