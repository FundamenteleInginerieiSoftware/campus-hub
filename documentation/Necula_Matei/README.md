# Necula Matei: personal documentation

**Role:** Member 1, Cloud, Security & Auth (`@matei-necula`)

## Part 1: In simple terms

I make sure only the right people get in, and that the app can run on AWS.

- **Login and accounts:** register, log in, the token that proves who you are, and the rule that admin pages are for admins only.
- **Settings and build:** the files that say which libraries we use and how the app is configured.
- **AWS:** the server, the database, photo storage and e-mail in the cloud, and the recipe (Dockerfile) that packs the whole app into one box.
- **One page in the website:** the admin reservations desk.

Each PR I push comes with one numbered note here (`NN-topic.md`). Every note starts with **Part 1: In simple terms**, then **Part 2: Technical details**.

**Where to start:**
- **Not a programmer (or the professor):** read only Part 1 of `01` (how the project was set up), `09` (the AWS plan), `13` (register and login), `19` (the Docker image) and `02` (what every file does).
- **A teammate who needs the login details:** `04` (passwords, tokens, roles), `05` (401/403 errors), `13` (register/login), `17` (`/users/me`), `07` + `11` (`UserApi`), `20` (old tokens), `22` (blocked accounts), `31` (security chapter).
- **A teammate who needs the AWS details:** `09` (architecture + ADRs), `19` (Dockerfile), `18` (first admin on AWS), `23` + `29` (S3 + SES), `32` (deployment diagrams), `44` + `45` (Terraform).

## Part 2: Technical details

**What I own** (AGENTS.md §1): `backend/build.gradle`, `settings.gradle`, `gradle/` (only I edit them), `application*.yml`, `config/` (`SecurityConfig`), `user/` (auth, JWT, password reset, pickup pass, `UserApi`), `project/` (bilingual lab kits, `#140`), `messaging/` (SQS, stretch goal), all of AWS (`infra/`, `Dockerfile`, `deploy.yml`, `S3StorageService`, `SesNotificationService`), `scripts/fold-status.py`, `.github/CODEOWNERS`, `AGENTS.md`. Frontend: Projects, Project Details, Pickup Pass, Forgot/Reset Password, and the admin Reservations Desk page.

`02-files-explained.md` explains every file I added, and is updated in each PR. The PR column says which PR added the note.

| # | File | What it's about | PR |
|---|---|---|---|
| 01 | [01-project-setup-v2.md](01-project-setup-v2.md) | The restart: role split v2, Gradle + Java 25 + PostgreSQL 18, first PRs | #14 |
| 02 | [02-files-explained.md](02-files-explained.md) | What each file does, simple then technical | #14 |
| 03 | [03-user-entity.md](03-user-entity.md) | `users` table, `User` entity and repository | #17 |
| 04 | [04-password-jwt-roles.md](04-password-jwt-roles.md) | Password hashing, JWT signing, admin-only rule, Swagger login | #25 |
| 05 | [05-security-error-json.md](05-security-error-json.md) | 401 and 403 as `ProblemDetail` JSON | #44 |
| 06 | [06-async-scheduling.md](06-async-scheduling.md) | Background work and timers (`@EnableAsync`, `@EnableScheduling`) | #45 |
| 07 | [07-user-api.md](07-user-api.md) | `UserApi` + `UserSummary`: how other modules ask about users | #46 |
| 08 | [08-auth-request-records.md](08-auth-request-records.md) | Register and login request/response records | #47 |
| 09 | [09-aws-architecture.md](09-aws-architecture.md) | AWS account setup, architecture diagram, ADRs 001–005 | #20 |
| 10 | [10-prototype-mockup.md](10-prototype-mockup.md) | Clickable mockup of the app with fake data | #41 |
| 11 | [11-user-service.md](11-user-service.md) | `UserService`: the real `UserApi` | #48 |
| 12 | [12-error-codes-fix.md](12-error-codes-fix.md) | Fix: error `code` was missing on validation and MVC errors | #52 |
| 13 | [13-auth-register-login.md](13-auth-register-login.md) | Register and login with JWT | #54 |
| 14 | [14-user-seeder.md](14-user-seeder.md) | Dev accounts created on startup | #55 |
| 15 | [15-archunit-dependency.md](15-archunit-dependency.md) | ArchUnit library for Calin's architecture tests | #62 |
| 16 | [16-security-probe-paths.md](16-security-probe-paths.md) | Security tests probe paths no controller maps | #70 |
| 17 | [17-users-me.md](17-users-me.md) | "Who am I?": `GET /api/v1/users/me` | #82 |
| 18 | [18-prod-admin-bootstrap.md](18-prod-admin-bootstrap.md) | First admin on AWS from `ADMIN_EMAIL` / `ADMIN_PASSWORD` | #88 |
| 19 | [19-dockerfile.md](19-dockerfile.md) | Dockerfile: Spring Boot serves the React build in one image | #114 |
| 20 | [20-auth-ignores-old-token.md](20-auth-ignores-old-token.md) | Fix: login works even with an old token | #126 |
| 21 | [21-firewall-error-json.md](21-firewall-error-json.md) | Fix: addresses blocked by the firewall get our error format | #127 |
| 22 | [22-token-account-check.md](22-token-account-check.md) | Fix: blocked accounts lose access at once | #128 |
| 23 | [23-s3-ses-adapters.md](23-s3-ses-adapters.md) | Photos in S3, e-mails through SES (prod profile) | #129 |
| 24 | [24-user-created-at-seconds.md](24-user-created-at-seconds.md) | Fix: `users.created_at` stored in whole seconds | #135 |
| 25 | [25-security-pass-tests.md](25-security-pass-tests.md) | Security pass as tests: IDOR, admin-only endpoints, error bodies | #139 |
| 26 | [26-reservations-desk-page.md](26-reservations-desk-page.md) | Reservations desk: the admin's page at the lab counter | #138 |
| 27 | [27-jwt-bad-subject-401.md](27-jwt-bad-subject-401.md) | Fix: a token with a bad user id gets 401, not 500 | #176 |
| 28 | [28-register-trims-email.md](28-register-trims-email.md) | Fix: register accepts spaces around the email | #175 |
| 29 | [29-s3-ses-hardening.md](29-s3-ses-hardening.md) | Fix: missing photos on S3, slow or failing e-mails | #177 |
| 30 | [30-swagger-check.md](30-swagger-check.md) | Swagger check for M1: real security and error format on all 31 endpoints | #184 |
| 31 | [31-security-chapter.md](31-security-chapter.md) | Security chapter of the final report (`docs/report/security.md`) + JWT sequence diagram | #185 |
| 32 | [32-component-deployment-diagrams.md](32-component-deployment-diagrams.md) | UML component diagram + deployment diagrams (laptop/CI and planned AWS) | #186 |
| 33 | [33-mutation-testing.md](33-mutation-testing.md) | Mutation testing (PIT): which rules no test would catch breaking | #180 |
| 34 | [34-demo-flow-test.md](34-demo-flow-test.md) | The whole prototype demo as one test that names the broken step and its owner | #181 |
| 35 | [35-mutation-gaps-tests.md](35-mutation-gaps-tests.md) | Tests for the 5 gaps mutation testing (PIT) found in my code | #182 |
| 36 | [36-desk-sort-ascending.md](36-desk-sort-ascending.md) | Reservations desk: earliest bookings first, on every page | #194 |
| 37 | [37-contract-security-rules.md](37-contract-security-rules.md) | All security rules in the API contract, SSM arrow fixed in the AWS diagram | #195 |
| 38 | [38-project-assistant-design.md](38-project-assistant-design.md) | Projects feature (#140): design and plan, who builds which part | #232 |
| 39 | [39-project-engine.md](39-project-engine.md) | Projects engine (#140): startup loader, bilingual search, live availability endpoints | #236 |
| 40 | [40-project-content.md](40-project-content.md) | Projects content (#140): seven more project guides in Romanian and English | #239 |
| 41 | [41-projects-pages.md](41-projects-pages.md) | Projects pages (#140): search list, project details, slot availability check | #238 |
| 42 | [42-project-reserve-all.md](42-project-reserve-all.md) | Projects "Reserve all" (#140): book every item of a project kit in one go | #243 |
| 43 | [43-project-bundle-banner.md](43-project-bundle-banner.md) | Projects: "Bundle booking confirmed!" banner after Reserve all (passes the bundle id to Calin's #246 banner) | #248 |
| 44 | [44-terraform-network.md](44-terraform-network.md) | Terraform part 1: state bucket, VPC, subnets and firewall (security groups) | #249 |
| 45 | [45-terraform-data.md](45-terraform-data.md) | Terraform part 2: RDS (off until W7), photo bucket, ECR, server role, secrets in SSM | #250 |
| 46 | [46-docker-os-patches.md](46-docker-os-patches.md) | First image in ECR; OS security updates in the Docker image (ECR scan found a critical zlib CVE) | #252 |
| 47 | [47-login-hardening.md](47-login-hardening.md) | Login: passwords over 72 bytes get 401 (BCrypt cut them silently); no transaction held during BCrypt | #271 |
| 48 | [48-project-search-fixes.md](48-project-search-fixes.md) | Projects: search no longer matches words that only share their first 5 letters ("multiplexer" ≠ "multimeter"); `ProjectService` clean-up | #272 |
| 49 | [49-project-details-error-fix.md](49-project-details-error-fix.md) | Project details: error cleared after a good reload, campus clock read when needed | #273 |
| 50 | [50-docs-check.md](50-docs-check.md) | End-of-task docs rule (AGENTS.md §4) + `docs-check` CI job + Gemini/Copilot pointer files | #277, #279 |
| 51 | [51-pickup-pass-backend.md](51-pickup-pass-backend.md) | Pickup pass (backend): a 6-digit code that changes every 30 s, shown by the student and checked by the admin at the desk | #283 |
| 52 | [52-pickup-pass-pages.md](52-pickup-pass-pages.md) | Pickup pass (pages): the student's code page and the Verify dialog on the Reservations desk | #284 |
| 53 | [53-calendar-feed-security-rule.md](53-calendar-feed-security-rule.md) | Calendar feed (`SecurityConfig`): open `GET /api/v1/calendar/*` (`permitAll`) and ignore stale `Authorization` headers on `/api/v1/calendar/**` for Calin's `.ics` feed | #295 |
| 54 | [54-terraform-deploy.md](54-terraform-deploy.md) | Terraform part 3: EC2 t3.small + Elastic IP, CloudFront, RDS on, SES sender, `MAIL_FROM`/`ADMIN_*` parameters, `campus-deploy` script | #304 |
| 55 | [55-swagger-server-head-fix.md](55-swagger-server-head-fix.md) | Swagger "Try it out" uses a relative server URL; `HEAD` allowed on the public pages | #308 |
| 56 | [56-rds-auto-start-alert.md](56-rds-auto-start-alert.md) | AWS paused on 17 Nov (EC2 then RDS stopped); SNS e-mail alert when AWS restarts the stopped database after 7 days; pause/resume commands | #309 |
| 57 | [57-active-role-fresh-read.md](57-active-role-fresh-read.md) | `findActiveRole` returned a cached User inside a transaction, so Calin's re-check after the quota lock missed a disabled account; now a scalar query | #312 |
| 58 | [58-pickup-pass-qr.md](58-pickup-pass-qr.md) | Pickup pass (QR): the pass page draws a QR, the Verify dialog can scan it with the camera; the decoder file is served by us, not by a CDN | #318 |
| 59 | [59-deploy-workflow.md](59-deploy-workflow.md) | W8 `deploy.yml`: after a green `ci` on `main`, build + push to ECR, SSM `campus-deploy <sha>`, health check; GitHub OIDC role limited to `main` (no AWS keys), skips while AWS is paused | #320 |
| 60 | [60-ses-live-push.md](60-ses-live-push.md) | On AWS, `SesNotificationService` first pushes each notification live to the user's open tabs (Liviu's `LiveStreams`, #290), then sends the e-mail; a slow or failed SES can't delay or drop the push | #332 |
| 61 | [61-user-disabled-event-javadoc.md](61-user-disabled-event-javadoc.md) | Fix: `UserDisabledEvent` Javadoc corrected (listener contract vs the `@Async` reassignment listeners) | #335 |
| 62 | [62-scheduler-thread-pool.md](62-scheduler-thread-pool.md) | `@Scheduled` jobs get 3 threads (`campus-sched-`) instead of 1, so Liviu's SSE heartbeat never waits behind Calin's sweeps | #347 |
| 63 | [63-progress-page.md](63-progress-page.md) | Dedicated `PROGRESS.md` page, 3 ownership/work-profile SVG sketches, 2 Mermaid charts, and full PR audit through `fa0002d` | #357 |
| 64 | [64-wiki-sync-and-readme-nav.md](64-wiki-sync-and-readme-nav.md) | Top navigation bar in `README.md` and `.github/workflows/sync-wiki.yml` auto-syncing `PROGRESS.md` to the GitHub Wiki Home page | #358 |
| 65 | [65-progress-engineering-stats.md](65-progress-engineering-stats.md) | Engineering stats in `PROGRESS.md` and 4 SVG sketches: categorized LOC (2.16× test-to-prod), 5-layer testing pyramid, PR/issue health (2.7h median cycle time, 89% closed), REST API chart, and 12-table PostgreSQL 18 data map | #359 |
| 66 | [66-beyond-crud-motivation.md](66-beyond-crud-motivation.md) | "Why This Isn't a Simple CRUD App" motivation in `README.md` and `PROGRESS.md`, 2 SVG sketches (`progress-beyond-crud`, `progress-lock-hierarchy`), `#310`/`#312` race sequence diagram, 6 real bugs caught, and live CLI + browser demos | #360 |
| 67 | [67-sketch-color-semantics.md](67-sketch-color-semantics.md) | Semantic color alignment in `progress-beyond-crud.svg` (strict Red → Emerald polarity + color key) and `progress-lock-hierarchy.svg` (1-to-1 band-to-bug colors, `BAND` badges, and header legend) | #361 |
| 68 | [68-audit-platform-fixes.md](68-audit-platform-fixes.md) | Audit fixes: dedicated `campus-ses-` pool, whole-second prod `LiveEvent.at`, public calendar feed in OpenAPI, `ProjectDetailsPage` DST horizon, `docker image prune -f` in `campus-deploy` | #366 |
| 69 | [69-cloudwatch-alarms-graceful-stop.md](69-cloudwatch-alarms-graceful-stop.md) | 5 free-tier CloudWatch operational alarms (EC2 status/CPU, RDS storage/CPU, app ERROR logs) on `campus-hub-alerts`, plus `docker stop -t 15` graceful shutdown in `campus-deploy` | #376 |
| 70 | [70-change-password-endpoint.md](70-change-password-endpoint.md) | Self-service password change `PUT /api/v1/users/me/password` (`ChangePasswordRequest`, `UserService.changePassword`, 72-byte BCrypt + oracle-safe check order, `USER_PASSWORD_CHANGED` audit row, `ChangePasswordIT`) | #379 |
| 71 | [71-desk-scan-any-pass.md](71-desk-scan-any-pass.md) | Reservations desk: top-bar kiosk "Scan student pass" (any-student QR or ID + code), `userId` filter banner across table and tab counts, and cached student names via Stefania's `fetchAdminUser` | #377 |
| 72 | [72-auth-rate-limiting.md](72-auth-rate-limiting.md) | Per-IP rate limit on login (10/min) and register (5/5 min): in-memory sliding window, 429 `RATE_LIMIT_EXCEEDED` + `Retry-After`, last `X-Forwarded-For` entry behind CloudFront, IPv6 per /64 | #388 |
| 73 | [73-demo-flow-security-jacoco.md](73-demo-flow-security-jacoco.md) | `DemoFlowIT` grows to 13 steps (photo, pickup pass, check-out/return), expired-JWT and incident IDOR tests, 70% line-coverage gate on every `service` package in `build` | #389 |
| 74 | [74-template-blueprint-report-runbook.md](74-template-blueprint-report-runbook.md) | Reusable template blueprint (`docs/reusable-template-blueprint.md`, linked in `PROGRESS.md` & `README.md`), AWS & CI/CD report chapter (`docs/report/aws-and-cicd.md`), operational runbook (`docs/runbook.md`), refreshed `docs/report/security.md` & UML component/AWS diagrams | #378 |
| 75 | [75-graceful-shutdown-timeout.md](75-graceful-shutdown-timeout.md) | `docker stop -t 30` plus `timeout-per-shutdown-phase: 10s` so web phase and mail drain fit the deploy stop window | #387 |
| 76 | [76-demo-data-script.md](76-demo-data-script.md) | `infra/scripts/demo-data.sh`: idempotent demo data (categories, rooms, 35 assets, one student) for the AWS rehearsal, `--dry-run`, works on a local app too | #414 |
| 77 | [77-desk-report-damage-button.md](77-desk-report-damage-button.md) | "Report damage" button on every Reservations desk row: opens Stefania's report form with the equipment pre-selected (pattern of Calin's #226) | #415 |
| 78 | [78-revoke-tokens-on-password-change.md](78-revoke-tokens-on-password-change.md) | Tokens issued before a password change get 401: `users.token_version` counter vs the token's `ver` claim in the same per-request query (`UserApi.findActiveRoleForTokenVersion`), BCrypt before a short row lock in `changePassword` (fixes a lost update against an admin disable), wrong current passwords rate limited like failed logins, `PUT /users/me/password` now 200 + fresh token | #422 |
| 79 | [79-email-notification-settings.md](79-email-notification-settings.md) | Per-user e-mail opt-out: `users.email_notifications`, `GET`/`PATCH /api/v1/users/me/settings`, `UserApi.wantsEmailNotifications`, `SesNotificationService` skips the mail but still pushes live | #416 |
| 80 | [80-origin-verify-header.md](80-origin-verify-header.md) | Secret `X-Origin-Verify` header from our CloudFront distribution (`random_password` → SSM `/campus/ORIGIN_VERIFY_SECRET` → `cdn.tf` `custom_header` → `ORIGIN_VERIFY_SECRET`); `AuthRateLimitFilter` trusts `X-Forwarded-For` only when it matches (constant-time) | #417 |
| 81 | [81-deploy-role-ecr-batchgetimage.md](81-deploy-role-ecr-batchgetimage.md) | Deploy role gets `ecr:BatchGetImage` on the `campus-hub` repo: the runner's newer Docker checks the pushed manifest by digest, ECR answered 403, no image after 22 Nov reached AWS; first live `deploy.yml` run green | #434 |
| 82 | [82-diagrams-refresh-w11.md](82-diagrams-refresh-w11.md) | Component + AWS deployment diagrams re-verified against the code and re-rendered with pinned PlantUML: new arrows (`incident` to `NotificationService`, `findCurrentCheckout`, `wantsEmailNotifications`, `findActiveRoleForTokenVersion`), `X-Origin-Verify` header, CloudWatch alarms, graceful stop | #433 |
| 83 | [83-decision-forgot-password-account-contact.md](83-decision-forgot-password-account-contact.md) | Team decision of 30 Nov (#418): forgot password, My account page and admin contact are in before 6 Dec; who builds what, Matei's parts (#430, #431, #432) | #435 |
| 84 | [84-account-profile-endpoint.md](84-account-profile-endpoint.md) | `PATCH /api/v1/users/me` (full name, trimmed, max 100, audit `USER_PROFILE_UPDATED` only on change) and `createdAt` in `UserResponse` for Stefania's `/account` page (#431) | #436 |
| 85 | [85-forgot-password.md](85-forgot-password.md) | Forgot password: `password_reset_tokens` (SHA-256 only), `POST /api/v1/auth/forgot-password` (always `204`, mail after commit, own SES/log mailer instead of `NotificationService`) and `/reset-password` (single use, 30 min, raises `token_version`), per-IP rate limit, `/campus/APP_PUBLIC_URL`, Forgot + Set new password pages | #438 |
| 86 | [86-w10-ops-results.md](86-w10-ops-results.md) | W10 checks on AWS (30 Nov): load smoke test, 429 and origin-header checks, graceful stop, RDS restore drill, cost check, demo data; runbook §5 fixed | #437 |
| 87 | [87-desk-contact-student-button.md](87-desk-contact-student-button.md) | "Contact" button on every Reservations desk row: opens Liviu's `ContactUserModal` with a prefilled subject (Refs #432); reported missing `/api/v1` prefix in Liviu's `notifications.ts:16` | #455 |
| 88 | [88-frontend-a11y-and-bundle-polish.md](88-frontend-a11y-and-bundle-polish.md) | Frontend accessibility & bundle polish on Matei's pages: lazy QR scanner (-145.64 kB main JS), scrollable project tables, dark-mode surfaces, non-color Short badge, ARIA labels, and larger phone desk buttons (#456) | #463 |
| 89 | [89-matei-pit-and-backend-tests.md](89-matei-pit-and-backend-tests.md) | PIT mutation & backend test hardening across Matei's modules (391/393 killed = 99.49%, 0 `NO_COVERAGE`, 99.26% JaCoCo lines; 4 new test classes + 3 fixtures, 17 expanded test classes, zero `src/main` changes) | #466 |
| 90 | [90-decision-swap-chat-dropped.md](90-decision-swap-chat-dropped.md) | Decision of 3 Dec: the anonymous swap chat (#418 item 4) is dropped; Transfer covers the need | #470 |
| 91 | [91-status-notes-no-conflicts.md](91-status-notes-no-conflicts.md) | Status notes instead of shared status lines: one new file per PR in `docs/status-notes/`, weekly fold `scripts/fold-status.py`, `AGENTS.md` §7 moved to `docs/status.md`, `docs-check` requires the note (old way accepted until 11 Dec) | #480 |
| 92 | [92-status-readable.md](92-status-readable.md) | Status page you can read: notes folder renamed to `docs/status-notes/` (it looked like an empty `docs/status`), `docs/status.md` starts with "Landed since 4 Dec", one bullet per PR, stale lines refreshed, first fold run; Python cache removed from the repo | #481 |
| 93 | [93-ses-inbox-save.md](93-ses-inbox-save.md) | Prod `SesNotificationService` now saves the bell inbox row (Liviu's `NotificationInboxService`) before the live push and the mail, in its own try/catch; opted-out users and failed mails keep the row (#411, #471 item 4) | #484 |
| 94 | [94-demoflow-service-names.md](94-demoflow-service-names.md) | `DemoFlowIT` failure messages name `ReservationQueryService` / `ReservationDeskService` after Calin's #477 split (4 lines, test only) | #485 |
| 95 | [95-code-quality-cleanup.md](95-code-quality-cleanup.md) | Readability cleanup of my area from the 3 Dec audit (#471): long "Bug fixed" comments shortened, the 72-byte password rule in one `PasswordRules` class, `userNotFound` reused, explicit `problemdetails` setting, PIT note; no behaviour change | #486 |
| 96 | [96-decision-drop-meeting-row.md](96-decision-drop-meeting-row.md) | Decision of 4 Dec: the open weekly meeting day/time row is dropped from `docs/decisions.md`; no open decisions left | #487 |
| 97 | [97-forged-header-and-contrast-checks.md](97-forged-header-and-contrast-checks.md) | AWS checks of 4 Dec: forged `X-Forwarded-For` without the secret header is counted as one sender (429 on try 11, PASS); desk status badges pass contrast in light/dark, desktop/phone (#471 item 6) | #488 |
| 98 | [98-scanpass-hint-contrast.md](98-scanpass-hint-contrast.md) | Desk QR scanner "not a pickup pass" hint now uses the theme error colour (5.46:1 light, 6.7:1 dark) instead of Mantine red (3.28:1, below WCAG AA); asked by Stefania in #467 | #497 |
| 99 | [99-demoflow-photo-step-message.md](99-demoflow-photo-step-message.md) | `DemoFlowIT` step 11 failure message now names `IncidentPhotoService.attachPhoto (+ IncidentService.attachStoredPhoto)` after Stefania's #493 moved the photo upload out of the transaction; test text only | #498 |
| 100 | [100-weekly-fold-4-dec.md](100-weekly-fold-4-dec.md) | Weekly fold of 4 Dec: 23 status notes (Matei 8, Liviu 6, Stefania 6, Calin 3) copied into `docs/status.md` and `docs/whats-left.md`, finished rows struck, shared lines refreshed | #499 |
| 101 | [101-desk-helper-vitest.md](101-desk-helper-vitest.md) | Vitest tests for the admin reservations desk helpers (Bucharest "today", `timeOf`/`dayOf`, subject, tab queries, Student ID parsing, camera messages); helpers moved into `reservationsDeskHelpers.ts`, behaviour unchanged (#471 item 10) | #501 |
| 102 | [102-project-reserve-fresh-read.md](102-project-reserve-fresh-read.md) | Fix: remove outer `@Transactional` on `ProjectReservationService.reserve` so Calin's `bookBundle` opens a fresh session and reads current asset status instead of a stale Hibernate L1 cache hit (`ProjectReservationFreshReadIT`) | #507 |
| 103 | [103-revoke-tokens-on-disable-and-pw-change.md](103-revoke-tokens-on-disable-and-pw-change.md) | `User.disable()` bumps `tokenVersion` and `UserDisabledResetTokenListener` expires unused reset links inside the disable transaction (no JWT or reset-link revival on re-enable); password change/reset publish `UserTokensRevokedEvent` for Liviu's SSE streams (#468) | #509 |
| 104 | [104-ses-nonblocking-inbox-and-live.md](104-ses-nonblocking-inbox-and-live.md) | Prod `SesNotificationService` split: `SesEmailSender` holds `@Async(MAIL_EXECUTOR)` for SES on `campus-ses-`, while bell inbox saves and live SSE pushes run immediately (matching `LoggingNotificationService`) even if 8 SES calls hang | #511 |
| 105 | [105-rate-limit-min-and-register-tx.md](105-rate-limit-min-and-register-tx.md) | Raise `AuthRateLimitProperties.maxTrackedClients` `@Min` from 1 to 7 (no self-eviction across one client's keys) and move `AuthService.register` BCrypt outside the DB transaction via `TransactionTemplate` | #510 |
| 106 | [106-desk-and-projects-ux-fixes.md](106-desk-and-projects-ux-fixes.md) | Desk & Projects UX fixes: fetch all 3 desk tab counts + clear stale counts on filter changes, keep Check out / Return disabled while reloading, cap Projects search at 200 chars, reconcile expired 30-min project slots and show notice on rollover | #508 |
| 107 | [107-weekly-fold-5-dec.md](107-weekly-fold-5-dec.md) | Weekly fold of 5 Dec: 4 status notes (`#500`–`#503`) folded into `docs/status.md` and `docs/whats-left.md`, stale table/PR/issue counts and Matei's §4 rows refreshed | #513 |
| 108 | [108-post-freeze-docs-refresh.md](108-post-freeze-docs-refresh.md) | Post-freeze refresh of Matei's docs (`PROGRESS.md` + 9 SVGs, `README.md`, `CONTRIBUTING.md`, PR template, Matei's `api-contract.md` sections, security/AWS reports, runbook, blueprint, diagrams, decisions, `02-files-explained.md`) to `main` `64368b95` (5 Dec 2026) | #517 |
| 109 | [109-agents-post-freeze-sync.md](109-agents-post-freeze-sync.md) | Post-freeze sync of `AGENTS.md` against `origin/main`: §1 ownership (`project/`, `scripts/fold-status.py`), §5 allowed dependencies & error classes, §6 real `docs/` layout, §7–§8 5 Dec pre-M2 status, §9 verified `*/api/` & `common` contracts | #512 |
| 110 | [110-desk-userid-param.md](110-desk-userid-param.md) | Admin reservations desk opens already filtered to one student with `?userId=N` (same filter and banner as "Scan student pass"); invalid ids ignored; the param is removed when the filter is cleared or replaced. For the Users page link (#471, F23) | #518 |
| 111 | [111-desk-shared-date-format.md](111-desk-shared-date-format.md) | Admin reservations desk shows dates in the shared app format ("4 Nov 2026") from Stefania's `format/dates.ts` instead of its own `04.11.2026`; unused `dayOf` and its tests removed. Design review F6 (#467) | #527 |
| 112 | [112-aws-rehearsal-6-dec.md](112-aws-rehearsal-6-dec.md) | Write-up of the 6 Dec AWS rehearsal of the M2 chain on the live app: booking, damage report, same-model reassignment, live toast, reassignment log, photo in S3, Bucharest times; cleanup.mjs problem and workaround; SES e-mail received in the demo inbox (confirmed 6 Dec); two-tab toast check dropped | #528 |
| 113 | [113-status-fold-6-dec.md](113-status-fold-6-dec.md) | Weekly fold of 22 status notes (6 Dec), finished rows struck in `docs/whats-left.md`, shared lines and milestones refreshed; M2 `v0.2.0` tag, feature freeze and the dropped leftovers recorded in `docs/decisions.md` (#471 item 9) | #530 |
| 114 | [114-agents-post-freeze-6-dec.md](114-agents-post-freeze-6-dec.md) | Post-freeze sync of `AGENTS.md` (6 Dec): §7 date line, §8 plan status (M2 `v0.2.0` tagged, freeze Mon 7 Dec), §9 adds `UserTokensRevokedEvent` and `ReservationApi.findOwnerIdsByReservationIds` | #529 |
| 115 | [115-progress-readme-6-dec.md](115-progress-readme-6-dec.md) | Refresh after the M2 tag (6 Dec): `PROGRESS.md` snapshot, milestones and counts re-measured on `f79ed8a5` (389 PRs, 856 reviews, 1,681 JUnit + 80 Vitest tests), 8 progress SVGs, root `README.md` status and new features; wiki syncs from it | #533 |
| 116 | [116-matei-area-post-freeze.md](116-matei-area-post-freeze.md) | Post-freeze check of my own docs against `main` after the 5–6 Dec fixes: api-contract token/rate-limit rows (#509, #510, #507), security and AWS chapters (#509–#511, M2 tag, rehearsal), runbook reset-between-runs note, component/deployment/JWT diagrams | #532 |
| 117 | [117-report-section-summary.md](117-report-section-summary.md) | Summary of my part for the final FIS report section: what I built (auth, security, AWS, deploy, Projects, desk, SES, ops) with files, PRs, docs and tests per area | #531 |
| 118 | [118-diagrams-rerender-6-dec.md](118-diagrams-rerender-6-dec.md) | Component and deployment diagrams re-rendered with PlantUML from the post-freeze `.puml` sources (`UserTokensRevokedEvent`, `SesEmailSender`, 6 Dec live status, 27 migrations) | #534 |
| 119 | [119-demo-prep-script.md](119-demo-prep-script.md) | `infra/scripts/demo-prep.sh`: one command each to check, prepare (book A + B, check out A), check out and reset the AWS teacher demo; only the demo student and the 5 demo oscilloscopes are touched; tested locally end to end | #535 |
| 120 | [120-desk-and-auth-a11y-fixes.md](120-desk-and-auth-a11y-fixes.md) | Reservations desk **Return** button colour + `statusLabel` fallback (`StatusBadge`), and `ForgotPasswordPage` / `ResetPasswordPage` `noValidate` + inline field errors (#471, F12) | #545 |
| 121 | [121-pickup-pass-redesign.md](121-pickup-pass-redesign.md) | Pickup pass page redesign: centered 2-zone layout (pass card + desk guide), student identity from `useAuth()`, slim 30 s countdown bar with 7 s orange warning, Copy code, Full-screen QR modal, My reservations link, and 15 helper Vitest tests | #546 |
| 122 | [122-weekly-fold-progress-wiki-6-dec.md](122-weekly-fold-progress-wiki-6-dec.md) | Nightly fold of 18 status notes (`#529–#546`) into `docs/status.md` and `docs/whats-left.md`, plus calibrated refresh of `PROGRESS.md`, 5 `progress-*.svg` pictures, and `README.md` to `3cc10f87` (407 PRs, 871 reviews, 1,684 JUnit + 100 Vitest tests); auto-syncs the GitHub Wiki | #547 |
| 123 | [123-readme-presentation-frontpage.md](123-readme-presentation-frontpage.md) | Rewrote root `README.md` (300 → 141 lines) into a concise presentation front page deferring Week 1 onboarding to `CONTRIBUTING.md`/`AGENTS.md` and technical deep dives to the GitHub Wiki / `PROGRESS.md` | #548 |
| 124 | [124-demo-cockpit.md](124-demo-cockpit.md) | `infra/scripts/demo-cockpit.mjs`: local web Presenter Cockpit (`http://127.0.0.1:4321`) with auto-loaded AWS/local config, one-click prep/auto-checkout/reset/seed/variants, 12-step live verification, and optional Playwright dual-window driver (64/64 tests) | #551 |
| 125 | [125-demo-cockpit-chrome-dock.md](125-demo-cockpit-chrome-dock.md) | Demo cockpit Chrome & Dock upgrade: real Google Chrome over loopback CDP with isolated temp profiles, single-screen `WorkingArea` tiling (`720×711` A/B + `1440×189` `?dock=1` bottom strip), and `SIGINT`/race/focus hardening (74/74 tests) | #552 |
| 126 | [126-admin-desk-cancel.md](126-admin-desk-cancel.md) | Admin Reservations Desk **Cancel** button + confirmation dialog for `CONFIRMED` bookings, reusing Calin's `POST /api/v1/reservations/{id}/cancel`, with admin-specific `409` handling, stale-row refresh, and 8 helper Vitest tests | #553 |
| 127 | [127-agents-teammate-permission.md](127-agents-teammate-permission.md) | `AGENTS.md` §3 rule updated: allow fixing a specific issue in a teammate's files in a PR when the owner explicitly gives permission (noted in the PR description, with a normal review) | #554 |
| 128 | [128-admin-active-bookings-limit-ui.md](128-admin-active-bookings-limit-ui.md) | Fix (with Calin's permission, `AGENTS.md` §3 #554): exempt admins from the 2-booking cap UI on **My reservations** (`hasReachedActiveBookingLimit`, hide `of 2 max allowed` / `Limit reached (2/2)` badge, keep **Book equipment** button campus-colored and tooltip off, 2 new Vitest tests) | pending |

**Team docs:**
- [PROGRESS.md](../../PROGRESS.md): what each of us has done, ownership map, timeline and contribution visuals
- [docs/whats-left.md](../../docs/whats-left.md): what is still to do, per member
- [docs/decisions.md](../../docs/decisions.md): team decisions with dates
- [docs/adr/](../../docs/adr/): why we chose this AWS setup (ADRs 001–005)
- [docs/api-contract.md](../../docs/api-contract.md): endpoints, JSON examples, error codes
