# Forgot password: a single-use reset link by e-mail (Necula Matei)

**Role:** Member 1, Cloud, Security & Auth
**Date:** 2026-11-30
**Branch / PR:** `feat/user-forgot-password` (#438, Refs #430)
**See also:** `78-revoke-tokens-on-password-change.md` (token version, lock order, BCrypt before the lock), `72-auth-rate-limiting.md` and `80-origin-verify-header.md` (the per-IP limit reused here), `70-change-password-endpoint.md` (password rules), `docs/api-contract.md` §2, §3, §5, `docs/report/security.md` §2

---

## Part 1: In simple terms

Until now a student who forgot the password was stuck: only an admin could help, and even an admin can't see or set passwords. This PR adds the usual "Forgot password?" flow.

1. **Ask for a link:** on the "Forgot password" page the student types the university e-mail. The page always answers "If that e-mail has an account, a link is on its way", whether the account exists or not. Otherwise anyone could type e-mails one by one and find out who studies here.
2. **The link is a one-time key:** the server makes a long random code (a secret nobody can guess), puts it in a link and e-mails it. In the database it keeps only a fingerprint of the code (a SHA-256 hash), never the code itself, so someone who reads the table can't use the links.
3. **Short and single use:** the link works for 30 minutes and only once. Asking again makes the older links useless; only the newest one works.
4. **The mail leaves only when everything is saved:** if saving fails, no mail goes out, so nobody gets a link that can't work.
5. **No mail floods:** at most one mail a minute and five an hour per account, and each internet address may ask 20 times in 15 minutes (a whole class can share one campus address) and try 10 resets in 15 minutes.
6. **Set the new password:** the link opens the "Set new password" page. The new password follows the same rules as at register (8 to 72 characters). After the change, every device that was logged in with the old password is logged out (the ticket number from #422 goes up), and the student signs in with the new password.
7. **On my laptop:** no real e-mail is sent; the link shows up in the backend console (`Password reset link for ... : http://localhost:5173/reset-password?token=...`). On AWS the mail goes through Amazon SES (still in the sandbox, so only to verified addresses).

**Stefania:** the two pages are in this PR but not reachable yet: they need two public routes and a "Forgot password?" link on the login page (your files, see "How it connects").

---

## Part 2: Technical details

### Files

| File | New / changed | What |
|---|---|---|
| `backend/src/main/resources/db/migration/V2026_11_30_2025__user_create_password_reset_tokens.sql` | new | `password_reset_tokens`: `user_id` FK (`ON DELETE CASCADE`), `token_hash VARCHAR(64) UNIQUE`, `expires_at`, `used_at`, `created_at`; index `(user_id, created_at)` |
| `backend/src/main/java/com/campus/user/domain/PasswordResetToken.java` | new | Entity; constructor takes `now` + lifetime (whole seconds); `isUsableAt(now)` = not used and `now < expiresAt` |
| `backend/src/main/java/com/campus/user/repository/PasswordResetTokenRepository.java` | new | `findUsableUserIdByTokenHash` (scalar), `findByTokenHashForUpdate` (`PESSIMISTIC_WRITE`), `countByUserIdAndCreatedAtAfter`, `markUnusedAsUsed` (bulk update) |
| `backend/src/main/java/com/campus/user/service/UserService.java` | changed | `changePassword` also ends the user's unused reset links (`markUnusedAsUsed`) under its row lock |
| `backend/src/main/java/com/campus/user/repository/UserRepository.java` | changed | `findByEmailForUpdate` (row lock by lowercase e-mail) |
| `backend/src/main/java/com/campus/user/service/PasswordResetService.java` | new | `requestReset` and `resetPassword`, `newToken` (32 bytes `SecureRandom`, base64url), `sha256Hex` |
| `backend/src/main/java/com/campus/user/service/PasswordResetLinkRequested.java` | new | Event with the e-mail and raw token; `toString` hides the token |
| `backend/src/main/java/com/campus/user/service/PasswordResetLinkSender.java` | new | `@TransactionalEventListener(AFTER_COMMIT)`: builds `<app.public-url>/reset-password?token=...` and calls the mailer; never throws; validates `app.public-url` at startup |
| `backend/src/main/java/com/campus/user/service/PasswordResetMailer.java` | new | Interface `sendResetLink(email, link)` |
| `backend/src/main/java/com/campus/user/service/LoggingPasswordResetMailer.java` | new | `@Profile("!prod")`: logs the link at INFO |
| `backend/src/main/java/com/campus/user/service/SesPasswordResetMailer.java` | new | `@Profile("prod")`: SES plain-text mail from `MAIL_FROM`, `@Async` on the `campus-ses-` pool, logs no link |
| `backend/src/main/java/com/campus/user/web/PasswordResetController.java` | new | `POST /api/v1/auth/forgot-password` and `/reset-password`, both 204, Swagger 204/400/429 |
| `backend/src/main/java/com/campus/user/web/{ForgotPasswordRequest,ResetPasswordRequest}.java` | new | Request records; e-mail trimmed like `RegisterRequest`; new password 8–72 chars + 72-byte `@AssertTrue` like `ChangePasswordRequest`; token `@Size(max = 128)` |
| `backend/src/main/java/com/campus/config/AuthRateLimitFilter.java`, `AuthRateLimiter.java`, `AuthRateLimitProperties.java` | changed | Two more limited endpoints (`tryPasswordReset`), every attempt counts; register now shares `tryEveryAttempt` |
| `backend/src/main/resources/application.yml` | changed | `app.public-url: http://localhost:5173`; limits `max-forgot-password-requests: 20`, `max-reset-password-attempts: 10`, `password-reset-window: 15m` |
| `backend/src/main/resources/application-prod.yml` | changed | `app.public-url: ${APP_PUBLIC_URL:}` |
| `infra/ssm.tf` | changed | `/campus/APP_PUBLIC_URL` = `https://<CloudFront domain>` (not applied) |
| `frontend/src/api/passwordReset.ts` | new | `requestPasswordReset(email)`, `resetPassword(token, newPassword)` through `apiFetch` |
| `frontend/src/pages/ForgotPasswordPage.tsx` | new | E-mail form, then always the same "If that e-mail has an account..." text |
| `frontend/src/pages/ResetPasswordPage.tsx` | new | Reads `?token=`, removes it from the address bar, new password + repeat, shared `passwordProblem`, texts for `INVALID_RESET_TOKEN` and `RATE_LIMIT_EXCEEDED`, success → Sign in |
| Tests | new / changed | `PasswordResetServiceTest`, `PasswordResetLinkSenderTest`, `PasswordResetIT`, additions to `AuthRateLimiterTest`, `AuthRateLimitFilterTest`, `AuthRateLimitIT` (below) |
| `docs/api-contract.md`, `docs/report/security.md`, `docs/whats-left.md`, `AGENTS.md`, this folder | changed | Contract, security subsection, status lines |

### Design choices

| Choice | Why |
|---|---|
| Always `204`, empty body, for any e-mail | No account enumeration. A disabled account, an unknown e-mail, an account that just got a link and a real request look the same. The mail is sent after the commit and, in prod, on the SES pool, so SES's latency never shows in the answer |
| Only the SHA-256 of the token is stored | A database leak (backup, a wrong `SELECT`) gives no working link. The token is 256 random bits, so a fast unsalted hash is enough (BCrypt exists for low-entropy human passwords) and the row can be looked up by the hash |
| 32 bytes `SecureRandom`, base64url without padding | 256 bits can't be guessed even without a rate limit; base64url (`A-Z a-z 0-9 - _`) goes into a URL without escaping |
| One `400 INVALID_RESET_TOKEN` for unknown, expired, used and disabled | `404` vs `410` would tell an attacker which links exist or once existed |
| Mail in an `AFTER_COMMIT` listener (`PasswordResetLinkSender`) | A rollback after the event (e.g. the audit insert fails) never mails a link whose token was not saved. Spring already keeps the `204` if an after-commit listener throws (it logs the error); the listener still catches everything so that ERROR line, which could quote the link, is never written |
| Own `PasswordResetMailer`, not Liviu's `NotificationService` | `NotificationService` skips users who turned e-mails off (#416), who then could never reset, and `notifyUser` also pushes to the user's open live streams, so anyone holding a stolen token would see the link |
| Link base only from `app.public-url` (`APP_PUBLIC_URL`), validated at startup (`https?://host`, no path, no `@`) | Building it from the request's `Host` header is the classic reset-poisoning hole: an attacker asks for the victim's reset with their own host and gets the token when the victim clicks. Missing in prod → no mail and a warning (no link beats a wrong one) |
| Forgot: lock the user row (`findByEmailForUpdate`), then the caps, end old links, insert, publish, audit | Two requests at the same moment queue, so "one mail a minute" holds. Lock order user → links, the same as reset |
| Caps: 1 link per 60 s, 5 per hour, per account | The per-IP limit doesn't stop someone with many addresses from flooding one inbox |
| Reset: scalar lookup of the link's user (only if the link is still unused and unexpired), then BCrypt, then a short `TransactionTemplate` | Like `changePassword` after #422 (doc 78): BCrypt holds no lock and no pool connection. An unknown, used or expired link stops before BCrypt (no CPU for junk or old links, and all three answer equally fast). The scalar lookup loads no entity, so the locked re-read in the transaction really reads the database |
| In the transaction: lock user row, then the link row, re-check `isUsableAt(now)` and `enabled` | Two resets with the same link queue on the user row; the second sees `used_at` set and gets `400`. Same order as forgot (user → links), so the two can't deadlock; `changePassword` and Stefania's admin locks only touch `users` (admins in id order, then the target) |
| `user.changePassword(newHash)` (raises `token_version`), all unused links of the user marked used | Every old login token, a thief's included, gets `401` from the next request (#422); one reset ends every link |
| `204`, no token in the answer | The link proves access to the inbox, not that this browser should be logged in; the user signs in with the new password like after register |
| Audit `USER_PASSWORD_RESET_REQUESTED` (no actor) and `USER_PASSWORD_RESET` (actor = user), fixed details | Admins can see reset activity on an account; never the token or a password |
| Rate limit per IP: forgot 20 / 15 min, reset 10 / 15 min, every attempt counts (also a `204`) | Each forgot may send a mail; each reset runs BCrypt. Same filter, same `X-Forwarded-For` + `X-Origin-Verify` rules as #388/#417 |
| `APP_PUBLIC_URL` not in `compute.tf`'s `depends_on` | The CloudFront distribution needs the server's Elastic IP, which needs the server: making the server wait for a parameter built from the distribution's domain is a cycle. The deploy script re-reads `/campus/*` on every `campus-deploy`, so the next deploy picks it up |
| Reset page removes `?token=` from the address bar on load | The token doesn't stay in the browser history or show on a shared screen; the page keeps it in state for the submit |

### How it connects to teammates' modules

| Who | Link |
|---|---|
| Stefania, frontend router and `LoginPage` (#430) | Needs 3 lines in her files: `<Route path="/forgot-password" element={<ForgotPasswordPage />} />` and `<Route path="/reset-password" element={<ResetPasswordPage />} />` next to `/login` and `/register` in `App.tsx` (public, outside `RequireAuth`), plus a "Forgot password?" `<Anchor component={Link} to="/forgot-password">` on `LoginPage`. Optional texts for `errorMessages.ts`: `INVALID_RESET_TOKEN` (my pages handle it themselves) |
| Stefania, `api/auth.ts` | `ResetPasswordPage` reuses her `passwordProblem`; her file is not changed |
| Liviu, `NotificationService` | Deliberately not used (see Design choices) |
| Liviu, `common.audit`, `common.error` | Two new audit actions; `BadRequestException("INVALID_RESET_TOKEN")` through his `GlobalExceptionHandler` |
| Calin, `common.time` | Expiry and caps use the shared `Clock` |
| Calin / Liviu, `docs/diagrams/database-er.mmd` | Their file: the new table `password_reset_tokens` (and `users ||--o{ password_reset_tokens : "user_id"`) is listed in the PR for them |

### How it was tested

Full `./gradlew spotlessApply build` on PostgreSQL 18: **1637 tests, 0 failures** (147 test classes, after merging `main` `0a364cce`), JaCoCo gate, ArchUnit (28) and `DemoFlowIT` (13) green.

| Test class | Tests | What it proves |
|---|---|---|
| `PasswordResetServiceTest` (Mockito, fixed `Clock`) | 21 | Unknown and disabled e-mails save and send nothing; lowercase lookup; hash stored, not the token; 30 min expiry; older links ended before the new one; caps (2nd within 60 s, 6th within an hour); 43-char base64url token; SHA-256 test vector; event `toString` hides the token; unknown/used/expired link refused before BCrypt; BCrypt before any row lock; link expired or used between the two steps refused under the lock; disabled account refused; success raises `token_version` and ends every unused link |
| `PasswordResetLinkSenderTest` | 4 | Link = public URL + `/reset-password?token=` (trailing slash dropped); empty URL sends nothing; a URL with a path, no scheme, `javascript:` or `user@` stops the startup; a failing mailer never throws |
| `PasswordResetIT` (real app, PostgreSQL, real BCrypt) | 14 | Same empty `204` for unknown, disabled and known e-mails; the mailed link works once; only the hash in the table, no secrets in the audit rows; expired and unknown links get `INVALID_RESET_TOKEN`; an old JWT gets `401` after a reset; a newer link ends the older one; a 2nd request within a minute sends no mail; a disabled account can't reset; register's password rules apply and a rejected password doesn't use up the link; **two concurrent resets with one link: exactly one `204`** (both held on a row lock until PostgreSQL shows them queued); **the mail leaves only after the commit**, and a rolled-back request sends none; **a password change ends an open link** (`400 INVALID_RESET_TOKEN` afterwards) |
| `UserServiceTest` (+1) | 33 | `changePasswordEndsTheUsersOpenResetLinks`: the links are ended after the row lock, with the shared `Clock` |
| `AuthRateLimiterTest` (+1) | 11 | Forgot and reset have their own counts per IP and don't touch login/register |
| `AuthRateLimitFilterTest` (+2) | 20 | A `204` still counts on forgot/reset; `Retry-After` = 900 s; GET isn't counted |
| `AuthRateLimitIT` (+2) | 8 | Real filter chain: 21st forgot and 11th reset from one IP get `429 RATE_LIMIT_EXCEEDED` + `Retry-After`; the earlier rate-limit tests stay green |

Frontend: `npm ci && npm run lint && npm run build` clean (the two pages are type-checked by `tsc -b`, not yet routed).

### Security review

Before the commit, a separate security review (opus `campus-security-reviewer`) checked enumeration and timing, token entropy and storage, replay, the reset races, rate-limit bypass, the after-commit mail, Host-header poisoning, `token_version` and `SecurityConfig`. **No critical or high finding.**

| Finding | Verdict | What I did |
|---|---|---|
| Status, body and headers are the same for unknown, disabled, capped and known e-mails; no BCrypt on any forgot path; SES off the request thread | pass | – |
| A known account costs a few ms more (row lock, inserts, commit flush) | suspected, info | Accepted (Known limits): register's `409 EMAIL_TAKEN` already says which e-mails exist |
| Token: 256 bits, only SHA-256 stored, never logged in prod (no CloudFront access log, no Tomcat access log, `toString` hidden); Referer to Google Fonts carries only the origin | pass | – |
| Two resets with one link, reset vs forgot, vs admin disable, vs password change: lock order user → links, fresh re-read under `FOR UPDATE`, bulk update doesn't fight the managed entity | pass | – |
| Comment said an exception in the after-commit listener would turn the `204` into a `500`; Spring 7 catches and logs it (checked in the spring-tx bytecode) | proved, wrong comment | Comment corrected in `PasswordResetLinkSender`; the catch stays so no ERROR line can quote the link |
| Audit said "Reset link e-mailed" even when no mail can go out (no `APP_PUBLIC_URL`, SES down) | info | Details now "Reset link created" |
| A password change (`UserService.changePassword`) or disable → re-enable doesn't end an open reset link | suspected, low | **Fixed for the password change** (below); disable → re-enable is Stefania's admin path, left as a known limit |
| 5 forgot requests per 15 min per IP is low behind one campus NAT | suspected, low | Raised to **20** per 15 min (`application.yml`, `AuthRateLimitProperties`); inboxes stay capped per account (1 a minute, 5 an hour) |
| Someone who knows an e-mail can ask once a minute and keep ending the owner's newest link (5 an hour) | suspected, low | Kept: "only the newest link works" is the agreed rule; listed in Known limits |
| Rate-limit paths: trailing slash, case, `;`, `%2F`, GET all miss the controller or are rejected; `X-Forwarded-For` rules unchanged | pass | – |
| Link base only from `app.public-url`; prod default empty, never localhost; Terraform has no cycle | pass | – |
| The pages are not routed yet | expected | Stefania's lines are in the PR |

### Problems hit and fixes

| Problem | Fix |
|---|---|
| A used or expired link still ran BCrypt (~100 ms) before the locked check refused it, so an old link from an inbox cost CPU and answered slower than a made-up one | Bug fixed: step 1 (`findUsableUserIdByTokenHash`) now also filters `used_at IS NULL AND expires_at > now`; the locked re-check stays for the race where the link is used or expires between the two steps (`PasswordResetServiceTest.linkUsedBeforeTheLockIsRefused`, `linkExpiredBeforeTheLockIsRefused`) |
| A link e-mailed before a password change stayed usable for the rest of its 30 minutes, so whoever could read that e-mail could still set a password after the owner had chosen a new one | Bug fixed: `UserService.changePassword` calls `markUnusedAsUsed` in its transaction, after the user row lock (the lock a reset also takes first); `UserServiceTest.changePasswordEndsTheUsersOpenResetLinks`, `PasswordResetIT.passwordChangeEndsAnOpenResetLink` |
| 5 forgot requests per 15 min per IP: one student behind a campus NAT could use up the whole class's budget | Raised to 20 per 15 min; the per-account caps (1 a minute, 5 an hour) still stop inbox flooding (`AuthRateLimitIT.blocksTwentyFirstForgotPasswordRequest`) |
| The migration was dated the next morning (`V2026_12_01_0900`); a teammate migration stamped earlier but merged later would have made Flyway refuse to start on databases that already ran this one | Renamed to the real time of writing (`V2026_11_30_2025`) |
| `/campus/APP_PUBLIC_URL` can't be in `compute.tf`'s `depends_on` (CloudFront needs the Elastic IP, which needs the server: a cycle) | The app starts without it and sends no reset mail (warning) until the next `campus-deploy`, which re-reads `/campus/*` |
| The mail must not leave before the commit, but `@TransactionalEventListener` runs on the request thread | SES call is `@Async` on the `campus-ses-` pool, and the listener catches everything, so neither SES latency nor an SES error shows in the `204` |

### Known limits

| Limit | Note |
|---|---|
| Answer timing | An existing account costs a few ms more database work (lock, insert, audit) than an unknown e-mail. Register's `409 EMAIL_TAKEN` already tells anyone whether an e-mail has an account, so this reveals nothing new |
| SES sandbox | On AWS the mail reaches only verified addresses until AWS grants production access |
| Old rows stay | Used and expired links are never deleted (a few rows per reset); a cleanup job is possible later |
| First boot of a new server | Until the next `campus-deploy`, `APP_PUBLIC_URL` may be missing and no reset mail is sent (a warning is logged) |
| Disable → re-enable doesn't end an open reset link | `AdminUserService` is Stefania's; a link sent before a disable works again after a re-enable within its 30 min. (A password change does end it, see Problems) |
| Link griefing | Anyone who knows an e-mail can ask once a minute (5 an hour) and so keep ending the owner's newest link; the owner can still ask again a minute later |
| An open live stream survives a reset | Same as for a password change (doc 78): Liviu's stream is checked when it opens and gets 401 on its next reconnect |

### Manual steps for Matei

| Step | Command / check |
|---|---|
| 1. Apply | `terraform -chdir=infra plan` (checked on this branch: **1 to add, 0 to change, 0 to destroy**, `aws_ssm_parameter.app_public_url`), then `apply` |
| 2. Deploy | `gh workflow run deploy` (or `campus-deploy <sha>`), so `/etc/campus.env` gets `APP_PUBLIC_URL`. Check without printing secrets: `sudo grep '^APP_PUBLIC_URL=' /etc/campus.env` |
| 3. Try it | Verify your own address in SES (sandbox), "Forgot password?" on CloudFront, open the mailed link, set a password, log in |
