# PIT mutation & backend test hardening across Matei's modules (Necula Matei)

**Role:** Member 1, Cloud, Security & Auth
**Date:** 2026-12-03
**Branch / PR:** `test/matei-pit-and-tests` (#466, based on `origin/main` `8ea8c5e9`)
**See also:** `documentation/Necula_Matei/33-mutation-testing.md`, `documentation/Necula_Matei/35-mutation-gaps-tests.md`, `documentation/Necula_Matei/78-revoke-tokens-on-password-change.md`, `documentation/Necula_Matei/80-origin-verify-header.md`, `documentation/Necula_Matei/85-forgot-password.md`, `docs/testing/defense-playbook.md`, `docs/whats-left.md` section 4

---

## Part 1: In simple terms

1. **Mutation testing (PIT)** breaks our code on purpose one small piece at a time (changing `<` to `<=`, removing a check, swapping a return value) and re-runs the test suite. If all tests still pass, that change "survived" — meaning a real bug could slip in unnoticed, or the professor could break a rule at the defense and no test would catch it.
2. **Before the M2 defense, a full PIT and coverage check of my backend modules** (`user/`, `config/`, `project/`, and `S3StorageService`) showed several real gaps:
   - **Forgot-password AWS mailer (`SesPasswordResetMailer`):** had **0 direct tests** (only 23.8% line coverage indirectly via startup), so nothing checked the e-mail format, UTF-8 encoding, dedicated mail pool, error handling, or that the secret reset link is never written to logs.
   - **Forgot-password rate limit & CloudFront header:** nothing checked that forgot-password returns the 15-minute `Retry-After: 900` window instead of login's 60-second bucket, or tested the `X-Origin-Verify` secret gate through the real security filter chain.
   - **JWT `ver` claim bounds:** nothing checked the exact `int` min/max boundaries or wrap-around overflow values when verifying token versions.
   - **S3 photo loading (`S3StorageService.load`):** path-traversal keys like `../other-bucket/secret.png` were tested on `delete()`, not on `load()`, and non-403 S3 errors had no test.
   - **72-byte password boundary:** neither login nor password reset tested a password of **exactly** 72 UTF-8 bytes (BCrypt's limit), where multi-byte Romanian characters like `"ș"` take 2 bytes each.
   - **End-to-end Projects booking:** `project/` had unit and controller slice tests, but no real HTTP + PostgreSQL integration test proving that searching a guide, checking live slot availability, and clicking "Reserve all" actually creates real bundle reservations and blocks a second student.
   - **Concurrency & security edges:** no test proved that renaming your profile (`PATCH /users/me`) at the same moment as changing your password (`PUT /users/me/password`) keeps both changes, that two simultaneous forgot-password clicks send only one e-mail, that the 6th reset request in an hour is silently dropped, or that extra fields like `"role": "ADMIN"` in `PATCH /users/me` are ignored.
3. **The fix is tests only — zero production files under `backend/src/main/` were changed:** I added 4 new test classes, 3 test fixture files, and targeted tests across 17 existing test classes.

**Result:** On my owned backend classes, PIT's kill rate rose from **93.9%** (369 / 393) to **99.49%** (391 / 393) with **0 uncovered (`NO_COVERAGE`) mutants**, and JaCoCo coverage reached **99.26% lines** and **97.66% branches**. The full Gradle build passes with **1,721 JUnit tests** and zero extra Spring contexts or database connection pools.

---

## Part 2: Technical details

**Production code changed:** none (`git diff -- backend/src/main` is empty).

### New test classes and fixtures (4 classes + 3 fixtures)

| File | Scope & what it proves |
|---|---|
| `backend/src/test/java/com/campus/user/service/SesPasswordResetMailerTest.java` | Plain Mockito + `OutputCaptureExtension`: verifies `SesPasswordResetMailer` implements `PasswordResetMailer`, runs on `@Async(AsyncConfig.MAIL_EXECUTOR)`, builds a UTF-8 `SendEmailRequest` with the configured sender, recipient, reset URL and 30-minute expiry, catches `SesV2Exception` without rethrowing, and never logs the reset URL or raw token. |
| `backend/src/test/java/com/campus/user/web/PasswordResetControllerTest.java` | `@WebMvcTest(PasswordResetController.class)` + `@Import(SecurityConfig.class)`: public 204 empty-body responses for `forgot-password` and `reset-password`, trimmed email delegation, stale `Authorization: Bearer` header ignored on both paths, 400 `VALIDATION_FAILED` on blank/malformed email, blank/>128-char token, short/>72-byte password, 204 on exact 72 UTF-8 byte password (`"ș" × 36`), and 400 `INVALID_RESET_TOKEN` propagation. |
| `backend/src/test/java/com/campus/user/repository/PasswordResetTokenRepositoryTest.java` | `@DataJpaTest` against real PostgreSQL (`campus_test`): `findUsableUserIdByTokenHash` boundary (`expiresAt == now` rejected, used/unknown rejected), `markUnusedAsUsed` scoped strictly to target user's unused rows, `countByUserIdAndCreatedAtAfter` strict `>` cutoff, `findByTokenHashForUpdate` (`PESSIMISTIC_WRITE`), and `ON DELETE CASCADE` when the owning user is deleted. |
| `backend/src/test/java/com/campus/project/ProjectFlowIT.java` | `@SpringBootTest` + `MockMvc` + `@Transactional` (reuses the cached default Spring context): unauthenticated 401 on search and reserve, localized RO (`multimetru`) and EN (`multimeter`) search ranking, live slot availability before booking, `POST /api/v1/projects/multimeter-basics/reserve` creating 2 real reservations sharing one `bundleId` visible in `GET /api/v1/reservations/me`, availability dropping to 0 (`reservable: false`), and 409 `PROJECT_COMPONENT_UNAVAILABLE` for a second student. |
| `backend/src/test/resources/projects-valid/unsorted-filenames/{a-second,z-first}.json` | Fixture pair whose filenames sort opposite to their slugs (`a-second.json` → `zeta-project`, `z-first.json` → `alpha-project`) to prove `ProjectLibrary` sorts by slug rather than filename. |
| `backend/src/test/resources/projects-invalid/null-root/null.json` | Fixture containing JSON literal `null` to prove `ProjectLibrary.readProject` rejects non-object root JSON at startup. |

### Expanded test classes (17 files)

| File | Added coverage |
|---|---|
| `config/AuthRateLimitFilterTest.java` | `networkOf(null)` → `"invalid"`; behind CloudFront, missing `X-Forwarded-For` falls back to `remoteAddr`, blank header and null `remoteAddr` map to `"invalid"`; distinct `maxLoginAttempts` so misrouting forgot-password fails; `Retry-After: 900` (15-min `passwordResetWindow`). |
| `config/AuthRateLimitIT.java` | Real filter-chain `X-Origin-Verify` test (reuses cached Spring context by toggling `AuthRateLimitProperties`, restored in `@AfterEach`): 10 forged `X-Forwarded-For` attempts count against the proxy IP → 11th gets 429; valid `X-Origin-Verify` trusts the last `X-Forwarded-For` IP → reaches controller (401). |
| `config/AuthRateLimiterTest.java` | `passwordCheckSucceeded` is a safe no-op when no failed entry exists (untracked or evicted client). |
| `config/PasswordChangeRevokesTokensIT.java` | Deterministic `FOR UPDATE` race between `PATCH /api/v1/users/me` and `PUT /api/v1/users/me/password`: both answer 200, both the renamed `fullName` and `token_version = 1` survive, old JWT and old password get 401, new password gets 200. |
| `config/SecurityConfigTest.java` | JWT `ver` claim checks: matching non-zero `ver=3` accepted (200), mismatched `ver` rejected (401), exact `Integer.MIN_VALUE` and `Integer.MAX_VALUE` accepted when DB matches, wrap-around overflow (`MAX_VALUE + 1`, `MIN_VALUE - 1`, `2^32`) and string `"0"` rejected (401). |
| `config/SecurityPassIT.java` | Mass-assignment test on `PATCH /api/v1/users/me`: extra `role`, `enabled`, `id`, and `tokenVersion` fields in the JSON body are ignored (DB remains `STUDENT` / `enabled = true`, `/api/v1/admin/reservations` returns 403 `FORBIDDEN`). |
| `project/service/ProjectLibraryTest.java` | Slug sorting with out-of-order filenames, root `null` JSON rejection, exact exception text (`must not be null` vs `must not be empty`), all null/blank structural validation branches, and `Keywords.all()` null-list branches. |
| `project/service/ProjectSearchTest.java` | Romanian definite-plural stemming pairs (`senzorii` → `senzorul`, `semnalele` → `semnalul`). |
| `storage/service/S3StorageServiceTest.java` | `load("../other-bucket/secret.png")` throws 404 `PHOTO_NOT_FOUND` without calling S3; non-403 `S3Exception` (500) is rethrown without logging the `s3:ListBucket` hint. |
| `user/repository/UserRepositoryTest.java` | `@DataJpaTest` checks for `findActiveAccountById`, `findActiveRoleById`, `findPasswordHashById`, `findByIdForUpdate`, and `findByEmailForUpdate` across enabled, disabled, missing, and incremented-`tokenVersion` rows. |
| `user/service/AuthServiceTest.java` | `login` accepts a password of exactly 72 UTF-8 bytes (`"ș" × 36`). |
| `user/service/PasswordResetServiceTest.java` | `PasswordResetLinkRequested.toString()` prints email and `<hidden>` without the raw token; `resetPassword` refuses with `INVALID_RESET_TOKEN` if the token row disappears after acquiring the user row lock (no bulk update, no audit). |
| `user/service/UserServiceTest.java` | `changePassword` throws 404 `USER_NOT_FOUND` if the account disappears before `findByIdForUpdate`; `mySettings` throws 404 `USER_NOT_FOUND` when the user row is missing. |
| `user/web/AuthFlowIT.java` | Verifies `USER_PROFILE_UPDATED` audit row persisted in `audit_logs` on `PATCH /users/me`, plus `GET`/`PATCH /users/me/settings` toggle and idempotent repeat writing exactly one `USER_SETTINGS_CHANGED` audit row. |
| `user/web/AuthRequestsTest.java` | `ForgotPasswordRequest` trimming and null-email safety; `ResetPasswordRequest` 128/129-char token bounds, blank/null token, null password, and exact 72 vs 73/74 UTF-8 byte BCrypt limit. |
| `user/web/PasswordResetIT.java` | Deterministic `FOR UPDATE` race of two concurrent `forgot-password` requests for the same email sends 1 mail and inserts 1 token row; per-account hourly DB cap allows the 5th link within an hour and silently suppresses the 6th. |
| `user/web/PickupPassControllerTest.java` | Asserts `qrText` is passed through in the JSON response of `GET /api/v1/users/me/pickup-pass`. |

### Key choices & remaining mutants

| Choice | Why |
|---|---|
| Zero extra Spring contexts / Hikari pools | `ProjectFlowIT` uses the standard `@SpringBootTest` + `@AutoConfigureMockMvc` + `@Transactional` setup (no `@TestPropertySource` or `@MockitoBean`), sharing the cached context with `AuthFlowIT`. `AuthRateLimitIT` mutates `AuthRateLimitProperties` and restores defaults in `@AfterEach`. |
| Deterministic DB lock choreography | The profile-vs-password race (`PasswordChangeRevokesTokensIT`) and concurrent forgot-password test (`PasswordResetIT`) hold a separate JDBC `SELECT ... FOR UPDATE` and wait on `pg_blocking_pids` (`awaitBlocked(2)`) instead of `Thread.sleep`. |
| Two `ProjectLibrary:70` mutants left unkilled | All 20 real business/security rule survivors plus `PasswordResetLinkRequested:13` and `ProjectLibrary:204` are now killed. Only 2 Linux filesystem-order noise mutants remain at `ProjectLibrary:70`, where directory listing order is not a business rule worth contorting production code for. |

### How it connects to teammates' modules

| Teammate & module | Connection tested here |
|---|---|
| **Liviu** (`catalog`, `common/audit`, `common/error`) | `ProjectFlowIT` seeds real categories, lab rooms, and assets through Liviu's admin endpoints and exercises `CatalogApi` availability lookups; `AuthFlowIT` verifies `USER_PROFILE_UPDATED` and `USER_SETTINGS_CHANGED` rows written to Liviu's `audit_logs` table; `PasswordResetControllerTest` and `SecurityPassIT` verify `GlobalExceptionHandler` `ProblemDetail` codes. |
| **Calin** (`reservation`) | `ProjectFlowIT` exercises Calin's `ReservationApi.bookBundle`, `isAssetFree`, and `GET /api/v1/reservations/me` end-to-end on real PostgreSQL 18, verifying both bundle creation and 409 conflict rejection when units are taken. |
| **Stefania** (`common/security`, frontend) | `PasswordResetControllerTest`, `AuthFlowIT`, and `SecurityPassIT` pin the exact backend contracts consumed by Stefania's `/account`, `/forgot-password`, and `/reset-password` pages and `CurrentUser` principal handling. |

### How it was tested (verified before / after)

| Command / metric | Before | After |
|---|---|---|
| `cd backend && ./gradlew spotlessApply build --no-daemon` | — | **BUILD SUCCESSFUL**, **1,721 JUnit tests**, 0 failures, 0 errors, 0 skipped; zero extra Spring contexts / Hikari pools added |
| `cd backend && ./gradlew pitest --no-daemon` (Matei's owned classes) | 369 / 393 killed (**93.9%**), 10 `SURVIVED` + 14 `NO_COVERAGE` | **391 / 393 killed (99.49%)**, **0 `NO_COVERAGE`**, 2 `SURVIVED` (Linux filesystem-order noise at `ProjectLibrary:70`) |
| `cd backend && ./gradlew pitest --no-daemon` (whole repository) | — | **1,930 / 1,968 killed (98%, 99% test strength)** |
| JaCoCo — Matei's owned classes (overall) | — | **943 / 950 lines (99.26%)**, **334 / 342 branches (97.66%)** |
| JaCoCo — `SesPasswordResetMailer` | 23.8% lines | **100.0% lines** |
| JaCoCo — `AuthRateLimitFilter` | — | **100% lines / 100% branches** |
| JaCoCo — `S3StorageService` | — | **100% lines / 100% branches** |
| JaCoCo — `ProjectSearch` | — | **100% lines / 100% branches** |
| JaCoCo — `ProjectLibrary` | — | **98.1% lines / 100% branches** |
