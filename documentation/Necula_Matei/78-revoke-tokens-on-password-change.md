# Old tokens stop working after a password change (Necula Matei)

**Role:** Member 1, Cloud, Security & Auth
**Date:** 2026-11-30 (reworked twice after security reviews)
**Branch / PR:** `feat/auth-revoke-tokens-on-password-change` (#422)
**See also:** `70-change-password-endpoint.md` (the endpoint, #379), `22-token-account-check.md` (account check on every request, #117/#128), `57-active-role-fresh-read.md` (fresh read, #312), `docs/report/security.md` §2 and §9, `docs/api-contract.md` §2, §3

---

## Part 1: In simple terms

When you log in, the app gives your browser an entry ticket (a token) that is valid for 8 hours. Until now, changing your password did not touch the tickets already handed out. If someone had copied your ticket (a shared lab PC, a stolen laptop), it kept working for up to 8 hours after you changed the password, which is exactly the moment you want them out.

1. **A number on every account and every ticket:** each user now has a "ticket version", starting at 0. A ticket carries the version it was printed with.
2. **Changing the password raises the number:** 0 becomes 1, 1 becomes 2, and so on. Every ticket printed before carries the old number.
3. **Checked on every click:** the app already looks the user up on every request (is the account still enabled, what is the role). The same lookup now also reads the number. A ticket with another number gets "401, log in again", like an expired one. No extra database work per request.
4. **Your own tab stays logged in:** your own ticket is old too, so the password change answers with a brand-new ticket (the new number), the same answer as a login. The website stores it and carries on.
5. **No clock involved:** an earlier draft compared times; a ticket printed in the same second as the change slipped through, and summer/winter time needed special care. A number has no such gaps.
6. **Two things that happen at once are now queued:** a password change locks the account row for the short moment it saves. If an admin blocks the account at that moment, one waits for the other, and the block always sticks. Two password changes at once: only one wins; the other is told the current password is wrong (it is: it just changed).
7. **The slow check happens outside the queue:** checking a password on purpose takes about a tenth of a second. It now happens before the row is locked, so someone sending many changes at once can't make the whole app wait.
8. **Saving your e-mail setting no longer undoes a password change:** the e-mail on/off switch (#416) saved the whole account row as it read it a moment before. A password change (or an admin block) that finished in that moment was written over: the old password and the old tickets worked again. The switch now waits in the same queue as the password change.
9. **Guessing is limited:** someone with a stolen ticket could try guess after guess at your current password (to change it and lock you out). Like at login, 10 wrong guesses a minute from one place, then "wait and try again".

**Result:** a stolen ticket stops working the moment the victim changes the password, even a ticket printed a split second before; a login with the old password that slipped in during the change gets a ticket that dies with it; other users are not affected.

**Stefania (frontend):** your change-password window (PR #413, issue #380) calls this endpoint as `apiFetch<void>` and expects 204. After this PR the answer is `200` with the login body. Please store the new token the same way login does: `tokenStorage.set(response.accessToken)` from `frontend/src/api/client.ts` (what `AuthProvider.login` does in `frontend/src/auth/AuthProvider.tsx`). Until then nothing breaks: a `void` caller just ignores the body, and the tab's next request gets 401 and goes back to the login page (log in again with the new password).

---

## Part 2: Technical details

### Files

| File | New / changed | What |
|---|---|---|
| `backend/src/main/resources/db/migration/V2026_11_30_0100__user_add_token_version.sql` | new | `ALTER TABLE users ADD COLUMN token_version INTEGER NOT NULL DEFAULT 0` |
| `backend/src/main/java/com/campus/user/repository/ActiveAccount.java` | new | Record `(Role role, int tokenVersion)`, the result of the per-request query |
| `backend/src/main/java/com/campus/user/repository/UserRepository.java` | changed | `findActiveAccountById` (`select new ...ActiveAccount(u.role, u.tokenVersion) ... where id and enabled = true`); `findPasswordHashById` (`select u.passwordHash`, a plain value); `findByIdForUpdate` (`@Lock(PESSIMISTIC_WRITE)`, PostgreSQL `FOR NO KEY UPDATE`) |
| `backend/src/main/java/com/campus/user/domain/User.java` | changed | Field `tokenVersion`; `changePassword(hash)` also does `tokenVersion++` |
| `backend/src/main/java/com/campus/user/api/UserApi.java` | changed | New `findActiveRoleForTokenVersion(Long id, int tokenVersion)`; `findActiveRole(Long)` unchanged for Calin's and Liviu's callers |
| `backend/src/main/java/com/campus/user/service/UserService.java` | changed | `findActiveRoleForTokenVersion` (role only if the versions are equal); `changePassword` (no `@Transactional`): reads the hash, both BCrypt runs, then a short `TransactionTemplate` that locks the row, re-checks `enabled` (401) and the hash (400), raises the version and returns `authService.loginResponse(user)`; `updateMySettings` (#416) loads the row with the same `findByIdForUpdate` |
| `backend/src/main/java/com/campus/user/service/AuthService.java` | changed | `"ver"` claim in every token; public `loginResponse(User)`, used by `login` and `changePassword` |
| `backend/src/main/java/com/campus/user/web/UserController.java` | changed | `PUT /me/password` returns `LoginResponse` (200) instead of 204; Swagger text |
| `backend/src/main/java/com/campus/config/SecurityConfig.java` | changed | `activeUserFromToken` calls `findActiveRoleForTokenVersion(sub, tokenVersion(jwt))`; `tokenVersion`: missing `"ver"` = 0, an `Integer` or a `Long` in `int` range counts, anything else = 401 |
| `backend/src/main/java/com/campus/config/AuthRateLimitFilter.java`, `AuthRateLimiter.java` | changed | `PUT /api/v1/users/me/password` counted like login (`endpointOf`; a `400` is the wrong-password answer there); `tryLogin`/`loginSucceeded` became `tryPasswordCheck(endpoint, client)`/`passwordCheckSucceeded(endpoint, client, time)` with keys `"<endpoint> <ip>"` and `"<endpoint>-all <ip>"` |
| `backend/src/test/java/com/campus/config/PasswordChangeRevokesTokensIT.java` | new | 11 commit-based tests on the real app (below) |
| `backend/src/test/java/com/campus/config/AuthRateLimitFilterTest.java`, `AuthRateLimitIT.java`, `AuthRateLimiterTest.java` | changed | 2 filter tests (wrong current passwords limited, own count; successful changes only hit the all-attempts cap), 1 IT (11th wrong current password → 429), limiter test moved to the new method names |
| `backend/src/test/java/com/campus/user/service/UserServiceTest.java` | changed | 6 new tests: equal / older / newer version, disabled user, disabled-after-lock refusal, hash changed before the lock (400); wrong passwords never take the lock; a real `TransactionTemplate` on a mocked manager runs the locked part |
| `backend/src/test/java/com/campus/user/service/AuthServiceTest.java` | changed | `"ver"` = 0 in the contract-claims test; new `loginSignsTheTokenVersionOfTheRowItChecked` |
| `backend/src/test/java/com/campus/user/web/UserControllerTest.java`, `ChangePasswordIT.java` | changed | 204 → 200; the body is the `LoginResponse` |

### Design choices

| Choice | Why |
|---|---|
| A version counter per user, not a "valid after" time or a revoked-token list | One `INTEGER` column, no new table, nothing to clean up, no clock. A security review of the first draft (timestamp in campus time vs `iat`) proved two holes: a token from the same second survived, and a login that read the old hash just before the change committed got a token dated after the change. Equality of two integers has neither |
| Checked in the same query as the active-role check | `SecurityConfig` already reads the user row on every request (#117, fresh since #312). Selecting one more column costs nothing; measured: one `select role, token_version ... where id = ? and enabled = true` per request |
| `"ver"` equal, not "at least" | Only the current version counts. A higher one can only come from a token signed for another database (reset) or a bug |
| Missing `"ver"` = 0 | Tokens handed out before this deploy have no claim. They keep working until the user's first change, so the deploy logs nobody out |
| Login signs the version from the same row read that checked the hash | `login` reads the user once (`findByEmailIgnoreCase`). A login racing a change sees either the old row (old hash, old version → its token dies at the commit) or the new one (old password fails). No extra lock on login |
| `changePassword` locks the row (`findByIdForUpdate`) for the write | Fixes a bug from #379, see Problems. `FOR NO KEY UPDATE` does not block inserts that only reference the user (bookings, audit rows) |
| Fix A: BCrypt **before** the lock, hash compared under it | The second review measured that BCrypt behind the lock (one at a time, each holding a pool connection) let one user's flood slow everyone: another user's `GET` went from 36 ms to ~1.26 s with 40 requests in flight, and a constant flood times the pool (10 connections) out. Now only the hash is read (a plain value, no entity), BCrypt runs with no transaction and no connection held (like `AuthService.login`), and a `TransactionTemplate` covers only lock + re-checks + write. If the hash changed in between, a concurrent change won: 400 `INVALID_CURRENT_PASSWORD`, so two concurrent changes still give one 200 and one 400 |
| Fix B: rate limit on wrong current passwords | Fix A frees the pool, but CPU is still spent and, since #379, a stolen token allowed unlimited guesses at the current password (to change it and lock the owner out). Same budget as failed logins (10 per minute, 60 attempts in all), own count. **Per IP, not per user:** a per-user count would let the thief use up the owner's budget and block the one action that throws the thief out. Both fixes are needed: A protects everyone else's requests, B limits guessing and CPU |
| `"ver"` must be an int | `((Number) ver).intValue()` cut a long to 32 bits, so `"ver": 4294967296` matched version 0 (second review, L1). Only `Integer`, or a `Long` in `int` range, counts |
| Disabled after the lock → `401 UNAUTHORIZED` | That is what the same request would get a moment later from `SecurityConfig` for a disabled account, so the frontend sends the user to the login page. Calin's reservation re-check answers 403 `USER_DISABLED`, but there the user is in the middle of a booking; here the session is over |
| No deadlock with Stefania's admin actions | `changePassword` holds exactly one row lock (its own user). `AdminUserService.disable/changeRole` lock the enabled admins in id order, then the target. A cycle needs two transactions each holding a lock the other wants; ours never waits while holding a second lock |
| New `UserApi.findActiveRoleForTokenVersion`, `findActiveRole(Long)` kept | `findActiveRole` is used by Calin's reservation code (quota re-checks, waitlist, transfers, calendar feed) and Liviu's `LiveStreamController`, where there is no token. `config` may only use `user.api`, so the repository stays hidden |
| `loginResponse` public | `AuthService` is a Spring proxy (`@Transactional` on `register`). A non-public method called through the proxy may run on the proxy object, whose fields are null (AGENTS §2 proxy trap) |
| `PUT /users/me/password` answers 200 + `LoginResponse` | The tab that changed the password would otherwise be logged out by its own change. Same body as login. The commit happens before the controller returns, so a failed commit never hands out a token |

### How it connects to teammates' modules

| Who | Link |
|---|---|
| Stefania, frontend (`src/api/auth.ts`, `ChangePasswordModal.tsx`, PR #413 / #380) | Must store `response.accessToken` with `tokenStorage.set(...)` (`src/api/client.ts`), as `AuthProvider.login` does. #413 is on `main` and still expects 204, so until her follow-up the tab that changed the password lands on the login page at its next request; I did not touch her files |
| Stefania, `user/admin/AdminUserService` | Her `findByIdForUpdate` and my new one lock the same row, so a disable during a password change now sticks. Her code is unchanged |
| Calin, `reservation/` | Still calls `UserApi.findActiveRole(Long)`; nothing changes for him |
| Liviu, `LiveStreamController` | Still calls `findActiveRole(Long)` when a stream opens (see Known limits) |
| Liviu, `common.audit` | `USER_PASSWORD_CHANGED` row unchanged, written in the same transaction |

### How it was tested

| Command | Result |
|---|---|
| `SPRING_DATASOURCE_URL=jdbc:postgresql://localhost:5443/campus_test ./gradlew spotlessApply build --no-daemon` | BUILD SUCCESSFUL, 1,569 tests (after merging main with #416 and the settings lock fix), 0 failures, 0 skipped (PostgreSQL 18 scratch instance, `max_connections=200`; includes `DemoFlowIT` and the 70% `service/` JaCoCo gate) |
| Targeted run (`com.campus.user.*`, `com.campus.config.*` + the reviewers' probe files) | all green: `PasswordChangeRevokesTokensIT` 11, `UserServiceTest` 27, `AuthServiceTest` 10, `UserControllerTest` 11, `ChangePasswordIT` 4, `AuthRateLimitFilterTest` 11, `AuthRateLimiterTest` 10, `AuthRateLimitIT` 6 |
| The second reviewer's probe `RevokeProbe2IT` (throwaway, not committed) | Q1: `ver` as string, double, boolean, list, object, -1, 2^32, `Long.MAX_VALUE`, big integer → all 401; int 0 → 200. Q2/Q2b: password change vs role change / disable in both orders, 6 natural races: no lost version, disable or role. Q3: 5 old-password logins around the commit, 0 surviving tokens. **Q4 flood** (40 wrong-password changes in flight, rate limit off as in all tests): another user's `GET /users/me` 7 ms before, **6 ms during** (was ~1.26 s), whole flood 350 ms on 12 CPUs |
| The security reviewer's probe `RevokeProbeIT` (throwaway, not committed), on this code | P1 old token from the same second: 401 (login + change took 176 ms in one second). P2 racing old-password login: its token 401, `token_version` 1. P3 two concurrent changes: 200 + 400, only the winner's password logs in. P4: one SQL query per request for the token check. P5 disable during change: disable 200, change 200, `enabled` false, fresh token 401. Before the fix P1, P2, P3 and P5 failed |

`PasswordChangeRevokesTokensIT` (real register, login, BCrypt, signed tokens and **real commits** on `campus_test`; not `@Transactional`, random e-mails, `@AfterEach` deletes the users and their audit rows). For the races, a separate JDBC connection locks the user's row (`FOR UPDATE`) and the test waits until `pg_stat_activity` / `pg_blocking_pids` shows the competing requests queued before releasing it:

| Test | Checks |
|---|---|
| `versionThatIsNotAnIntIsRefused` | `"ver": 2^32` → 401 (not read as 0), `"ver": "0"` → 401, `"ver": 0` → 200 |
| `loginTokenThatSentTheChangeDiesAtOnce` | The login token that sent the change: 401 `UNAUTHORIZED` right after; the returned token: 200, same user |
| `oldVersionIsRefusedWhateverItsIssueTime` | A `"ver": 0` token with `iat` a minute after the change: 401; `token_version` is 1 |
| `tokenWithoutVersionWorksUntilTheFirstChange` | No `"ver"`: 200 before, 401 after the first change |
| `loginWithTheNewPasswordGivesAWorkingToken` | A new login after the change works |
| `otherUsersTokensAreNotAffected` | A classmate's token still works |
| `loginRacingTheChangeGetsATokenThatDiesWithTheCommit` | (P2) change queued on the lock, login with the old password succeeds meanwhile; after the commit that token is 401 and the old password no longer logs in |
| `twoConcurrentChangesExactlyOneWins` | (P3) both queued on the lock after their BCrypt: one 200, one 400 `INVALID_CURRENT_PASSWORD` (hash changed); only the winner's password logs in; version 1 |
| `adminDisableDuringAChangeSticks` | (P5) change and admin disable both queued: disable 200, `enabled` stays false, and either the change's fresh token is 401 or the change itself is 401 |
| `changeThatWaitedForADisableIsRefused` | The disable commits while the change waits: 401, still disabled, version still 0 |
| `passwordChangeDuringASettingsSaveIsNotReverted` | The settings `PATCH` waits on the row while the password changes (same two columns as `User.changePassword`): `PATCH` 200, version stays 1, old token 401, old password 401, new password 200, `email_notifications` false. Fails without the lock (version back to 0) |

### Problems hit and fixes

| Problem | Fix |
|---|---|
| **Bug since #379:** `changePassword` read the user with a plain `findById`. Hibernate's `UPDATE` writes every column, so an admin disable that committed during the BCrypt checks was undone by the stale `enabled = true`, and the caller got a fresh token (probe P5). Two concurrent changes both answered 200 (P3) | `findByIdForUpdate` + `enabled` and hash re-check after the lock (bug-fix comment at the code) |
| The first version of that fix held the lock during BCrypt: a flood of password changes slowed every other request (second review M1) | BCrypt before the lock (Fix A) + rate limit (Fix B), see Design choices |
| **Found merging #416:** `updateMySettings` read the user with a plain `findById`, so the full-row `UPDATE` wrote back the stale `password_hash`, `token_version`, `enabled` and `role` over a password change, disable or role change that committed meanwhile (old tokens and the old password worked again, a disabled user was re-enabled) | The same `findByIdForUpdate` as `changePassword` (bug-fix comment at the code). A lock rather than `@DynamicUpdate`: every writer of `users` (`changePassword`, Stefania's `AdminUserService`) already locks the row, so the second one now reads what the first committed; one row lock only, so no deadlock. Tests: `updatingSettingsLocksTheRowLikeEveryOtherWrite` + `passwordChangeDuringASettingsSaveIsNotReverted` |
| `"ver": 4294967296` was accepted as version 0 (second review L1) | Only an `int`-range whole number counts (bug-fix comment in `SecurityConfig.tokenVersion`) |
| First draft compared `iat` with a `tokens_valid_after` time: same-second tokens survived (P1), a racing old-password login got a valid token (P2), and the code needed a DST rule and a decoder wrapper (Spring invents a missing `iat` as `exp - 1 s`) | Replaced by the counter; the wrapper and the zone code are gone |

### Known limits

| Limit | Note |
|---|---|
| An open live notification stream (Liviu's SSE, up to 10 min) is not closed on a password change | It is checked only when it opens; it gets 401 on its next reconnect |
| A calendar-feed link made with a stolen token keeps working after the change | Calin's `POST /api/v1/reservations/me/calendar-feed` hands out a secret `.ics` link; the feed checks only `findActiveRole`, not the token version, so the thief's link survives the change |
| Anyone behind the same IP (e.g. a campus NAT) can use up the 60 password-change attempts per minute, even without a token | The limiter runs before the token is checked, so tokenless 401s still count towards the all-attempts cap; the real user may get 429 for up to a minute. Same kind of risk #388 accepted for login (10 bad logins block a NAT); a thief on another IP can never lock the victim out. Possible fix: give back the all-attempts slot on a 401 |
| Possible follow-up for both rows above | A `PasswordChangedEvent` in `user.api` (like `UserDisabledEvent`, #340): Liviu's module closes the user's streams, Calin's revokes the feed token. Needs both of them |
| Disable → re-enable brings old tokens back | Disabling does not raise the version (Stefania's `user/admin`), so a token from before the disable works again after a re-enable, until it expires. Raising the version on disable too would fix it; needs Stefania |
| No "log out everywhere" button | Raising the same counter from such an endpoint would do it; not in scope |
| Frontend must store the new token | Stefania's #413; until then the user logs in again after a change |
