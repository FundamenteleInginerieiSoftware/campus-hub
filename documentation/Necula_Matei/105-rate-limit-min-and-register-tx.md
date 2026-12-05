# 105 - Rate-limiter minimum entries and `register()` transaction scope (Necula Matei)

**Role:** Member 1, Cloud, Security & Auth
**Date:** 2026-12-06
**Branch / PR:** `fix/auth-rate-limit-and-register-tx`
**See also:** `47-login-hardening.md`, `72-auth-rate-limiting.md`, `78-revoke-tokens-on-password-change.md`, `85-forgot-password.md`

---

## Part 1: In simple terms

Two small reliability fixes in login and security:

1. **Rate-limiter floor:** the rate limiter keeps recent attempts in memory so brute-force guesses get blocked. One client can use up to 7 separate counters (failed logins, all logins, failed password changes, all password changes, sign-ups, forgot-password, reset-password). Previously the configuration allowed setting the memory cap as low as `1`. At `1`, a login check stored two entries and the second immediately threw out the first, quietly turning off login and password-change rate limiting. The minimum allowed value is now `7`, so one client's counters can never push each other out.
2. **Sign-up database connection:** registering a new account used to hold a database connection open while the server spent ~100 ms scrambling the password with BCrypt. Login, password change, and password reset already did the scrambling outside any database transaction; sign-up now does the same and only opens a transaction for the final `INSERT`.

**Result:** misconfiguring the rate-limit cap below 7 fails fast at startup instead of silently disabling protection, and sign-up no longer ties up a database connection during BCrypt hashing.

---

## Part 2: Technical details

### Files changed

| File | Change |
|---|---|
| `backend/src/main/java/com/campus/config/AuthRateLimitProperties.java` | Raised `@Min(1)` to `@Min(7)` on `maxTrackedClients` (default stays `10_000`) with a bug-fix comment |
| `backend/src/main/java/com/campus/user/service/AuthService.java` | Injected `TransactionTemplate`; removed `@Transactional` from `register(RegisterRequest)` and wrapped only `UserResponse.from(userRepository.saveAndFlush(user))` in `transaction.execute(...)` |
| `backend/src/test/java/com/campus/config/AuthRateLimiterTest.java` | Added `maxTrackedClientsMinimumAllowsOneClientsSevenKeysWithoutSelfEviction` checking `@Min >= 7` and verifying rate limiting still trips at the minimum cap |
| `backend/src/test/java/com/campus/user/service/AuthServiceTest.java` | Passed a `TransactionTemplate` to `AuthService` in setup; added `registerHasNoOuterTransactionSoBcryptDoesNotHoldDbConnection` |

### Why these changes

| Change | Why |
|---|---|
| `@Min(7)` on `maxTrackedClients` | `AuthRateLimiter.attempts` is an access-ordered `LinkedHashMap` whose `removeEldestEntry` evicts whenever `size() > maxTrackedClients`. `tryPasswordCheck(endpoint, client)` inserts two keys per request (`"<ep> <ip>"` and `"<ep>-all <ip>"`). With `maxTrackedClients = 1`, the second key evicted the first on every call, so the failed-attempt deque never grew and login/password-change rate limiting silently broke. One client can occupy at most 7 keys (`login`, `login-all`, `password-change`, `password-change-all`, `register`, `forgot-password`, `reset-password`), so `@Min(7)` guarantees one client's keys cannot evict each other. |
| `TransactionTemplate` in `AuthService.register` | With `@Transactional` on `register()`, `userRepository.existsByEmailIgnoreCase(...)` borrowed a HikariCP connection and kept it open across the ~100 ms `passwordEncoder.encode(...)` BCrypt call. Moving the pre-check and BCrypt outside any transaction and wrapping only `saveAndFlush` in `transaction.execute(...)` aligns `register` with `AuthService.login` (#271), `UserService.changePassword` (#422), and `PasswordResetService.resetPassword` (#438). Race safety is unchanged: if two concurrent sign-ups pass `existsByEmailIgnoreCase` for the same email, the `UNIQUE` constraint on `users.email` still throws `DataIntegrityViolationException` inside the `try` and returns `409 EMAIL_TAKEN`. |

### Links to teammates' modules

No changes to teammates' modules, shared facades, REST contract (`docs/api-contract.md`), or Flyway migrations. Both modified production classes live in Matei's `config/` and `user/service/` packages.

### How tested

| Suite / command | What it verifies |
|---|---|
| `AuthRateLimiterTest` | `maxTrackedClientsMinimumAllowsOneClientsSevenKeysWithoutSelfEviction` asserts `@Min` is present and `>= 7`, sets `maxTrackedClients` to that minimum, and verifies the 4th failed login still returns `waitSeconds == 60` |
| `AuthServiceTest` | `registerHasNoOuterTransactionSoBcryptDoesNotHoldDbConnection` asserts `AuthService.register` has no `@Transactional` annotation; existing registration/login unit tests verify hashing, persistence, and duplicate-email `409 EMAIL_TAKEN` |
| `AuthFlowIT` | End-to-end registration, duplicate-email `409`, and login against PostgreSQL (`campus_test`) |
| `cd backend && ./gradlew spotlessApply build` | Full backend format check, unit + integration tests, and JaCoCo coverage gate |
