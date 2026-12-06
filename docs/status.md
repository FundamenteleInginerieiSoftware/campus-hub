# Project status: what is on `main`

What each member has already built, by module, with the PR numbers. **What is still to do: [`whats-left.md`](whats-left.md).** Per-member detail and timeline: [`../PROGRESS.md`](../PROGRESS.md).

**Last synced Sun 6 Dec 2026 night, `main` at `3cc10f87` (after `#529–#546`); M2 `v0.2.0` tagged on `f79ed8a5` (6 Dec).** Feature freeze + teacher demo Mon 7 Dec; W11 items due Fri 11 Dec; defense `v1.0.0` in W12.

**How this file is kept current (since 4 Dec 2026, `docs/decisions.md` §1):** PRs don't edit this file. Each PR adds one small note in [`status-notes/`](status-notes/README.md); once a week Matei runs `python3 scripts/fold-status.py`, which copies the notes into "Landed since 4 Dec 2026" below, one line per PR, and deletes them. **So `docs/status-notes/` is almost empty most of the time: that is normal, the status is this file.**

Contents: **1.** Landed since 4 Dec 2026 · **2.** On `main` until 4 Dec, by module (until then this was section 7 of `AGENTS.md`, moved here word for word) · **3.** Tables, AWS, open PRs and issues, milestones, demo, ruleset

---

## Landed since 4 Dec 2026

One line per PR, copied from the status notes by the weekly fold (newest at the bottom of each list).

### Matei Necula

- status notes instead of shared status lines: one file per PR, weekly fold script, AGENTS.md §7 moved to docs/status.md (#480)
- forged X-Forwarded-For check on AWS passed (doc 80 step 5) and desk badge contrast verified, #471 item 6 (#488)
- DemoFlowIT failure messages name the reservation classes after the #477 split (#485)
- readable status page: notes folder renamed to docs/status-notes/, docs/status.md starts with "Landed since 4 Dec", one bullet per PR, first fold run (#481)
- prod SES notifications now save the bell inbox row first, so the bell works on AWS (#484, Refs #411, closes item 4 of #471)
- readability cleanup of Matei's area from the 3 Dec code-quality audit, no behaviour change: shorter fix comments, `PasswordRules` for the 72-byte password rule (#486)
- dropped the open weekly meeting row from docs/decisions.md, no open decisions left (#487)
- DemoFlowIT step 11 message names IncidentPhotoService after #493 (#498)
- desk scanner "not a pickup pass" hint uses the theme error colour, passes WCAG AA contrast (#497)
- Vitest tests for the desk helpers (#501)
- remove outer @Transactional on ProjectReservationService.reserve so bookBundle reads fresh asset status (#507)
- fix desk tab-count race and post-action double-click, cap projects search to 200 chars, reconcile expired project slots (#508)
- bump tokenVersion and expire unused reset tokens on disable; publish UserTokensRevokedEvent on password change/reset (#509)
- raise AuthRateLimitProperties.maxTrackedClients min to 7 and move AuthService.register BCrypt outside DB transaction (#510)
- split SesEmailSender out of SesNotificationService so slow SES calls cannot delay inbox saves or live toasts (#511)
- post-freeze refresh of Matei's docs (PROGRESS.md + 9 SVGs, README, CONTRIBUTING, PR template, api-contract Matei sections, security/AWS reports, runbook, blueprint, UML sources, decisions, personal docs 02/README/108) to 5 Dec main 64368b95 (#517)
- desk opens filtered by ?userId= (#518)
- desk shows dates in the shared app format (#527)
- AWS rehearsal of the M2 chain written up (#528)
- AGENTS.md synced after M2 v0.2.0: plan status (§7, §8) and §9 contracts checked against main (#529)
- weekly fold of 22 notes, M2 v0.2.0 tag and feature freeze recorded in status, whats-left and decisions (#530)
- my personal docs index completed (PR numbers, doc 112 e-mail result) and report-section summary doc 117 (#531)
- Matei's own docs checked against main after the 5-6 Dec fixes: api-contract rows, security and AWS chapters, runbook, diagrams (#532)
- refreshed PROGRESS.md, the progress SVGs and the README to 6 Dec main f79ed8a5 after the v0.2.0 tag, counts re-measured (#533)
- component and deployment diagrams re-rendered from the updated sources (#534)
- demo-prep.sh check/prep/checkout/reset for the AWS demo (#535)
- fixed Reservations desk Return button colour + status label fallback, and Forgot/ResetPassword inline validation (noValidate) (#545)
- redesigned Pickup pass page with centered 2-zone layout, slim countdown, Copy code, Full-screen QR modal, and helper unit tests (#546)

### Liviu Nedelcu

- W11 sync of catalog report chapter and Mermaid diagrams with main (#390)
- printable QR asset label modal on AssetDetailsPage and InventoryAssetsTab (#424)
- free-in-this-slot filter on CatalogPage reusing checkAvailability and bookingRules (#453)
- #468 P2-6 (@Version optimistic locking + Flyway migration + 409 STALE_VERSION tests + edit modal version on Category & LabRoom) and P2-7 (removed void Promise.resolve().then workarounds across 4 frontend pages) (#483)
- Issue #468 Part 1 accessibility (WCAG 2.2 AA) and 390 px phone polish across CatalogPage, AssetDetailsPage, AdminInventory tabs, AdminAuditLogPage, LiveToasts, NotificationBell, and ContactUserModal (#482)
- GlobalExceptionHandler DEBUG logging + HttpStatus.resolve 500 fallback + common.md SSE limit 8 (#479)
- #468 post-freeze docs refresh (database-er.mmd 16 tables, catalog-and-common-class.mmd, catalog.md, common.md, api-contract.md + Category/LabRoom Swagger, catalog-and-shared-services.md) (#526)
- #468 5 Dec pre-freeze backend bug-hunt fixes #1 (CatalogService.isBookable scalar JPQL bypassing L1 cache), #2 (UserTokensRevokedLiveStreamListener + LiveStreamController tokenVersion guard), #6 (MultipartException -> 400 MALFORMED_REQUEST), and #11 (GlobalExceptionHandler preserves ErrorResponse headers like Allow on 405) (#523)
- #468 5 Dec frontend bug-hunt items (#3-#5, #7-#10, #12), 5 Dec design review P1 items (F3 phone collapsible filters, retired card opacity, bell Popover.Target) + P2 a11y contrast fixes, and 5 Vitest unit tests for parseSseChunk (#468 P2-12b) (#525)
- #468 display polish — shared asset status labels (F7), human-readable audit action labels (F18), shared formatDateTime in NotificationBell and AdminAuditLogPage (F6), Inventory subtitle (F10), and Catalog under-repair Details link (F33) (#543)
- fixed AssetQrLabelModal printing by printing through an isolated hidden iframe built with DOM APIs instead of @media print inside Mantine Modal (#544)

### Calin Murariu

- mounted ReturnFeedbackPrompt on RETURNED rows in MyReservationsPage with answered-id filtering (#494, Refs #409, #469 P2-6)
- added Vitest unit tests for bookingRules, calendarScheduleUtils, and reservationFormatters (#495, Refs #397, #469 P2-7)
- delegated pagination bounds validation in ReassignmentService and ReservationServiceSupport to PageRequests.validatePageBounds (#496, Refs #467)
- 5 Dec design review fixes (F2, F4, F9, F11, F13, F24, F31, F32, F42, F43, colour) + frontend bug-hunt fixes on #469 (items 6 stale-hold recovery, 8 single bookingError, 10 +210 min extend step, 11 transfer disable) (#506)
- Backend pre-freeze bug-hunt fixes on #469 (items 1-5, 7, 9, 12-14: sweep TOCTOU checks, 409 BOOKING_OWNER_DISABLED on desk check-out, transfer waitlist cleanup, retired anti-probing 404, native hold expiry FOR UPDATE SKIP LOCKED, batch/cached feed & simulator queries, extend hold confirmation, fk_reassignment_log_incident, tighter ArchUnit rules, Clock & Swagger/api-contract.md sync) (#515)
- optional incidentId/outcome filters and batch userId on GET /api/v1/admin/reassignments, #506 sticky-bar alert nit, and manual Narrator pass check-off (#520)
- PR #520 review follow-ups (DataJpaTest Specification coverage, single getLogs overload, null/empty + non-empty ReservationApi tests, SubstituteStrategy default PIT coverage, restored docs/api-contract.md, reverted direct whats-left edit); manual Narrator pass already in #520 note (#522)
- Aligned reservation primary/light button colours with campus blue and mapped raw asset status badge in CalendarBookingView (#538)
- Post-freeze docs refresh for reservations/reassignment report chapter, test-plan Vitest counts, and personal docs index (#540, Refs #469)
- Aligned test-plan.md Tier 3 PITest baseline with 4 Dec numbers, added report-section summary (91), and consolidated Romanian defense study notes into defense-study-guide-ro.md with AGENTS §6 doc 90 (#542, Refs #469)

### Stefania

- "Contact" button for the reporter in the admin Incident queue, with Liviu's ContactUserModal (#432), and the notification bell mounted in the top bar (#411) (#489)
- #467 PR C (items 12–20): announced photo errors and AA error red, windows locked while sending, no hover-only text, full-screen phone windows, phone layout of Incident details and Users, named filter and pagination, `PlaceholderPage` removed; axe scan of my pages at 0 violations in light, dark and phone, with 6 more fixes (named window X, darker light-badge text, lighter dark-mode links) (#478)
- "Was it working?" after a return: `return_feedback` table, `POST /api/v1/incidents/return-feedback` + `GET .../me`, `ReturnFeedbackPrompt` component, and "Complaints per 100 h" on Equipment health (#490, Refs #409)
- Vitest for the pure frontend helpers: `npm test`, a "Test frontend" step in `ci`, first tests for `photoProblem` and `errorMessage` (#491, Refs #397)
- Swagger 400/404/409 codes on every user-admin endpoint, and the `enabled` search filter tested; `com.campus.user.admin` at 100% lines (#492, Refs #364, #467 P2-7, P2-8)
- incident photo upload outside the DB transaction: `IncidentPhotoService` checks, stores, then `IncidentService.attachStoredPhoto` saves the key in a short transaction; file cleanup on every failure path (#493, Refs #364, #467 P2-6)
- review follow-ups of #493 and #492: photo rollback cleanup registered before the first query, an IT that fails if the photo is ever stored inside a transaction, 404/missing/query-failure rollback tests, rule messages; user-admin filter test split in two, 400 INVALID_PARAMETER on disable/enable/role in api-contract (#500, Refs #364, #467)
- #500 review nits: rollback test expects the exact error per case (and the 404 code), an unknown case name fails, Javadoc links fixed, boundary IT expects 200 first (#502, Refs #467)
- use case diagram rendered as `docs/diagrams/use-case.png`, with the three use cases added on 4 Dec (contact a student, notification inbox, "Was it working?") (#503, Refs #467 P2-9)
- dark-mode colour rules: navy `dark` palette for every Mantine surface, border and text, tinted status badges and tinted-outline secondary buttons in dark mode (`theme.css`, `theme.ts`), visible gray chips; the seven colour rules in `docs/modules/frontend.md`, and the 5 Dec design review per teammate (#504, Refs #467)
- 5 Dec critique fixes, batch 1: close button + Escape on the phone menu, Status column only on "All" in the incident queue, Equipment health table fits at 1280 px with a `*` for under 10 h of use, own empty-field errors on Login/Register, role-safe page after login, clearer Disable confirmation (#505, Refs #467)
- one shared date format `src/format/dates.ts` (`formatDateTime`, `formatDate`) used on my pages; sentence-case 12 px badges, darker placeholders and readable gray light / outline chips for every page from `theme.ts`; #514 / #519 review nits (stale "newest first" comment in `api/incidents.ts`, separate plain-date test) (#519, Refs #467)
- incident queue most urgent first on Open / In repair (Critical to Low, then oldest), `reporterId` filter on `GET /api/v1/admin/incidents` with a "Reports" link on Users, "Change role" confirm in campus blue and two colour-rule exceptions (#514, Refs #467)
- "Affected bookings" card on Incident details (admins, critique F40), Student column + Outcome filter on the Reassignment log with booking / student links to the Reservations desk (F41), "Bookings" link on Users (F23), on Calin's #520 and Matei's #518 (#524, Refs #467)
- test-account buttons on Login look like buttons, not inputs: light grey, no border, person icon and "Fill" (critique F38) (#521, Refs #467)
- Matei's 5 Dec bug hunt on #467: incident photo read from storage outside the DB transaction, ErrorBoundary around lazy pages, Users steps back from an empty page, token kept in memory when storage is blocked, startup check can't override a fresh login, `NOTIFICATION_NOT_FOUND` text; accessible names match the visible text on the account card and "Read full report" (Calin's Lighthouse note) (#541, Refs #467, #469)
- Login panel text in full white instead of `opacity={0.9}`, and the "Was it working?" Send button in campus blue instead of red (5 Dec audit, colour rules) (#536, Refs #467)
- post-freeze refresh of my report chapter `docs/report/incidents-and-frontend.md` (queue order, reporter filter, photo outside the transaction, "Was it working?", theme and date rules, Affected bookings, log filters, design review, Vitest, test counts of 6 Dec) and `docs/modules/incident.md` (public API, admin queue, how to test); Matei's 5–6 Dec doc notes: full routes table in `docs/modules/frontend.md`, `MALFORMED_REQUEST` / `INVALID_PARAMETER` / disable `token_version` in `docs/api-contract.md`, E2E checks N1–N8, demo-script rehearsal line (#537, Refs #467)
- every coloured text (`c="teal"`, `c="red"`, `c="blue"`… and `c="campus"`) reaches WCAG AA in both themes through `--mantine-color-<name>-text` in `theme.ts`, so Calin's booking panel and waitlist texts pass without code changes (#539, Refs #467, #469)

## On `main` until 4 Dec 2026, by module

**As of 2026-12-04 (W9).** Every line below is the text of `AGENTS.md` §7 on 4 Dec, one bullet per PR or item.

- **On `main`:**
  - `DemoFlowIT` covers M2 steps, expired-JWT and incident-IDOR tests, and the 70% service JaCoCo gate is enabled (#389).
  - Gradle skeleton (Boot 4.1.1, Java 25, Spotless, JaCoCo, Flyway). **Mutation testing** on demand: `./gradlew pitest` (Matei #180).
  - Security:
    - JWT HS256, `/api/v1/admin/**` admin-only, 401/403 as `ProblemDetail`, **register + login** (#54), `GET /api/v1/users/me` (#82), Swagger **Authorize**. Old tokens ignored on `/api/v1/auth/**` (#126)
    - firewall-rejected URLs answer `ProblemDetail` JSON (#127)
    - disabled or deleted users lose access at once, the account is checked on every request with a token (`UserApi.findActiveRole`, #128)
    - a token with a bad subject gets 401, not 500 (#176)
    - register trims the email (#175)
    - `users.created_at` in whole seconds (#135)
    - Security pass as tests: IDOR, admin-only endpoints, error bodies (`SecurityPassIT`, #139)
    - 401/403 and `ProblemDetail` errors documented in Swagger for every endpoint (#184)
    - All security rules listed in `docs/api-contract.md` §2 (#195)
    - Pickup pass backend: rotating 6-digit desk code, `GET /api/v1/users/me/pickup-pass` + `POST /api/v1/admin/pickup-pass/verify` (#283)
    - pickup pass page + desk Verify dialog (#284)
    - QR code + desk camera scan (#318)
    - `GET /api/v1/calendar/*` public + stale-token skip for Calin's calendar feed (#295)
    - Swagger server URL relative and `HEAD` on public pages, for CloudFront (#308)
    - `findActiveRole` reads the row fresh, so a re-check inside a transaction sees a disable (#312)
    - `UserDisabledEvent` Javadoc corrected (listener contract vs the @Async reassignment listeners) (#335)
    - Scheduler pool of 3 threads, so the SSE heartbeat never waits behind the sweeps (#347)
    - Dedicated `campus-ses-` async pool, whole-second prod live timestamps, public calendar feed in OpenAPI, DST-safe Projects 14-day horizon, and deploy image prune (#366)
    - per-IP rate limit on login/register, 429 `RATE_LIMIT_EXCEEDED` + `Retry-After` (#388)
    - idempotent AWS demo-data script `infra/scripts/demo-data.sh` (#414)
    - Secret CloudFront `X-Origin-Verify` header (SSM `/campus/ORIGIN_VERIFY_SECRET`), checked before the rate limit trusts `X-Forwarded-For` (#417)
    - Reservations desk: top-bar kiosk "Scan student pass" (any-student QR / manual ID + code) with `userId` filter banner and cached student names via `fetchAdminUser` (#377)
    - Self-service password change `PUT /api/v1/users/me/password` with 72-byte BCrypt guard, oracle-safe check order, and `USER_PASSWORD_CHANGED` audit row (#379)
    - Reservations desk: "Report damage" button on every row opens the incident form with the asset pre-filled (#415)
    - Per-user e-mail notification setting `GET`/`PATCH /api/v1/users/me/settings` (`users.email_notifications`), honoured by `SesNotificationService` in prod, live toasts unaffected (#416)
    - Tokens issued before a password change get 401 (`users.token_version` vs the token's `ver` claim, same per-request query), `changePassword` BCrypt before a short row lock so a concurrent admin disable sticks, wrong current passwords rate limited like failed logins; `PUT /users/me/password` returns 200 + a fresh token (#422)
    - Decision: forgot password, account page, admin contact in before 6 Dec (#435)
    - `PATCH /api/v1/users/me` (full name) + `createdAt` in `UserResponse` (#436)
    - Forgot password: reset tokens, forgot/reset endpoints, rate limit, reset pages (#438)
    - Reservations desk: "Contact" button on every row opens Liviu's ContactUserModal with a prefilled subject (#455, Refs #432)
    - Frontend accessibility & performance polish on Matei's pages: lazy QR scanner (-146 kB main bundle), scrollable project tables, dark-mode surfaces, non-color shortage badge, ARIA labels, and larger phone desk buttons (#463, Closes #456).
  - Dev accounts `student1`/`student2`/`admin@campus.test` with password `password`, created by `UserSeeder` (#55; ids 1, 2, 3).
  - `common.error` + `GlobalExceptionHandler`, `PageResponse`, `PageRequests` (shared paging/sort helper, #268, #287), Audit/Storage/Notification interfaces + dev versions (Liviu #22)
  - Live notifications SSE stream `GET /api/v1/live/stream` + `LiveStreams` registry (Liviu, #290, #317)
  - `LoggingNotificationService` live push + `UserDisabledLiveStreamListener` (Liviu, #290, #340)
  - live notifications review polish (`aria-live`, pure updater, disable-vs-open race check, disable `LiveStreamIT`, Liviu, #290, #344)
  - MVC errors keep their `code` (#52)
  - Real `AuditService` writing `audit_logs` (Liviu #64)
  - Query-parameter validation errors → 400 `VALIDATION_FAILED` (Liviu #110)
  - Client disconnects handled at `DEBUG` without `ERROR` logs in `GlobalExceptionHandler` (Liviu #402, #423).
  - `Clock` bean (Calin #27). `CurrentUser` bean (Stefania #74).
  - `UserApi` (real). First admin on AWS from `ADMIN_EMAIL` / `ADMIN_PASSWORD`, `prod` profile only (`AdminBootstrap`, #88)
  - **Admin user endpoints** `/api/v1/admin/users`: search, details, enable/disable, change role, with `CANNOT_MODIFY_SELF` / `LAST_ADMIN_REQUIRED` and audit (Stefania #206)
  - Disable publishes `UserDisabledEvent` (`user.api`); listeners run AFTER_COMMIT in their own transaction (`REQUIRES_NEW`), catch their errors and are not `@Async`, so the reservation module cancels the user's upcoming bookings without ever blocking the disable; if that fails, an admin can rerun `POST /api/v1/admin/reservations/users/{userId}/cancel-upcoming` (#302)
  - Audit log search `GET /api/v1/admin/audit-logs` (Liviu #217).
  - **Catalog**
    - entities + real `CatalogApi` with `lockForBooking` (Liviu #24)
    - admin CRUD for categories, lab rooms and assets, asset details, retire (Liviu #66)
    - admin actor from `CurrentUser` (#89)
    - asset search, filters and paging `GET /api/v1/assets` (#92)
    - large page offsets → 400, audit errors no longer hidden as duplicate-name errors (#143)
    - fewer queries, audit times in whole seconds (#192)
    - **`CatalogSeeder`** (dev): 4 categories, 3 lab rooms, 18 assets, several units of the same model (Liviu #193)
    - 18 project hardware units across 8 models for project assistant (#275)
    - Swagger error codes, `STALE_VERSION` test, PIT survivors in catalog/common/storage (#220)
    - Optimistic locking version check on asset update, hide retired assets at getById from students, field-level audit diffs (#278)
    - `AssetRetiredEvent` domain event published on asset retire for W7 reassignment flow (#245, #280)
    - Audit #363 backend fixes: `CatalogPersistence` SQLState `23505` race handling + `CatalogConcurrencyIT`, `null` `excludeAssetId` parity, `CatalogApi.findAssetsByIds`, true no-op `markAvailable`/`markUnderMaintenance`, and `globalErrors` in `GlobalExceptionHandler` (Refs #363, #374).
  - **Local disk storage**
    - with type, size and path-traversal checks; `BadRequestException` (400) and `PayloadTooLargeException` (413) in `common.error` (Liviu #90)
    - **S3 + SES adapters** for `prod`, with timeouts and missing-key handling (Matei #129, #177)
    - SES notifications also pushed live to open tabs (#290, #332)
    - **Admin contact endpoint** `POST /api/v1/admin/notifications/users/{userId}` with `ADMIN_MESSAGE_SENT` audit + after-commit `NotificationService` dispatch (Liviu, #451, Refs #432)
    - **Saved notification inbox** (`notifications` table, `NotificationInboxService` `REQUIRES_NEW`, `/api/v1/notifications/me*`, Liviu, Refs #411).
  - **Docker image** (`Dockerfile` at the repo root): builds the React app and serves it from Spring Boot, one origin (ADR-002 ✅, Stefania #111), non-root, health check (Matei #114).
  - **Reservations:**
    - booking + overlap check + row lock, my reservations, cancel, real `ReservationApi`, seeder (Calin #34–#36)
    - availability (#78)
    - admin search, check-out, return (#80)
    - check-out/return windows + scheduled no-show and overdue jobs (#60)
    - `GET /reservations/me` with several `status` values + `GET /reservations/me/summary` (#87)
    - booking-rule boundary tests (#98)
    - two-thread row-lock test, exactly one booking wins (#97)
    - timestamps in whole seconds (#130)
    - no check-out of an overdue or non-bookable asset (#131)
    - My reservations loader fix (#133)
    - OVERDUE bookings block the asset until returned (#141)
    - per-user booking limit checked under an advisory lock (#173)
    - admin cancel reason + `sortDir` on the admin search (#172)
    - huge page offsets → 400 (#153)
    - sweep/reassignment indexes + admin Swagger docs (#162)
    - Swagger examples (#191)
    - frontend fixes: Today button, 14-day horizon, campus clock (Europe/Bucharest), no cancel after the start (#154, #163, #174)
    - **New, not in the original plan:** multi-asset bundle booking `POST /reservations/bundle` (#212), extend an active booking `POST /reservations/{id}/extend` (#213), transfer a booking to a classmate `/reservations/{id}/transfers` (#214), 1-minute slot hold `/reservations/holds` + expiry sweep (#219)
    - Frontend for them: extend + transfer in My reservations (#224), hold countdown in the calendar view (#225)
    - Remaining PIT survivors in reservation tested (#227)
    - Time-zone offsets rejected on reservation endpoints (#233)
    - bundle, transfer and hold security findings from #228 fixed (#234)
    - `ReservationApi.bookBundle` (1-5 assets, all or nothing) for the Projects feature (#235)
    - Same-model substitute suggestions on slot conflict in availability + `CalendarBookingView` (#286)
    - Optional `Idempotency-Key` header on `POST /reservations` and `/reservations/bundle` (sent automatically for `POST /reservations` from `frontend/src/api/reservations.ts`): a retry replays the first answer, FAILED keys can be retried, IN_PROGRESS keys older than 60 s are taken over (Calin #262)
    - `ReservationApi.cancelUpcomingReservationsForUser` + admin `POST /api/v1/admin/reservations/users/{userId}/cancel-upcoming` to cancel a disabled user's future bookings (#266, Refs #229)
    - `isAssetFree` own-hold exclusion, `CalendarBookingView` week-nav loading guard, and hold/bundle/ArchUnit test hardening (Calin #293, Refs #267)
    - Single hold sweep scheduler, unified active overlap queries, and `ReservationHold`/`ReservationService` cleanups (#294, Refs #267)
    - Calendar feed token settings + `IcsWriter` (#299, Refs #289)
    - Calendar feed `GET /api/v1/calendar/{token}.ics` + `CalendarFeedService` + range query (#300, Refs #289)
    - Extracted `HoldService`, `TransferService`, and `ReservationSlotValidator`, and unified `ReservationService` to a single constructor (#296, Refs #267)
    - `ReservationApi.usedMinutesByAsset(from, to)` real check-out usage minutes per asset for Equipment Reliability (#298, Refs #289)
    - Re-check `userApi.findActiveRole` after `lockUserQuota` in `ReservationService`, `HoldService`, and `TransferService` to close the disabled-user booking race (#310, Refs #229)
    - #310 concurrency follow-ups (`FOR UPDATE` in `cancelUpcomingReservationsForUser`, `findByIdForUpdate` in `acceptTransfer`, `pg_stat_activity` polling in `ReservationConcurrencyIT`, #329, Refs #229, #322)
    - `UserDisabledReservationListener` (`AFTER_COMMIT` + `REQUIRES_NEW`, non-`@Async`) cancels upcoming bookings on `UserDisabledEvent` (#302, #330, Refs #229)
    - `cancelReservation` `FOR UPDATE` + deterministic accept/reject lock ITs + transfer lock-order PIT assertions + docs sync (#336)
    - `cancelBundle` (`findByBundleIdForUpdate` ordered by `id`) and `markNoShow` `FOR UPDATE` + `rejectTransfer`-vs-`cancelReservation` and disable-vs-`cancelBundle` race ITs (#338)
    - #338/#346 follow-ups (`markNoShow` locked `userId` notification, `checkOut`-vs-`markNoShow` race IT, `Clock` dates in `ReservationRepositoryTest`, generated IT IDs, #348)
    - global lock DAG (`Quota -> Reservation -> Asset -> Transfer -> Waitlist -> Hold`, extended with `Waitlist` in #349), disabled-admin check, locked-owner `Optional<Long>` return on `moveToAsset`/`forceCancel`, and `FOR UPDATE` overlapping own-hold confirm (#370, Refs #362)
    - backend integrity & polish fixes (`DUPLICATE_ASSET_IN_BUNDLE`, disable→re-enable guard, 30-min check-out boundary, `calendar_feeds` upsert, retired-asset 404 on availability, hold/extend/bundle-cancel boundaries, pagination tie-breakers, `checked_out_at` partial index, #371, Refs #362)
    - `NextFreeSlotsService` + `GET /api/v1/reservations/next-free-slots` (#61 PR 1, #353)
    - FIFO waitlist core (`waitlist_entries`, `WaitlistService`, `WaitlistController`, #59 PR 1, #349)
    - waitlist `SlotFreedEvent` `AFTER_COMMIT` promotion + UI (#59 PR 2, #350)
    - `@Scheduled` pickup (~30m) and return (~15m) reminders with `pickup_reminded_at`/`return_reminded_at` idempotency (#446, Closes #406)
    - `ReservationApi.findById` for #409 return feedback (#475, Refs #469, #409)
    - reservation/reassignment code-quality cleanup (`sumUsedMinutesByUserId` SQL aggregation, reminder asset fallback, shared quota/room/transfer/clock helpers, dead `findSubstitute` & post-lock check removal, `ReservationQueryService`/`ReservationDeskService`/`ReservationLifecycleTransitionService` split, `processSingleBooking` -> `tryMove`/`forceCancel`, `ReservationServiceTest` `@Nested` sections, #477, Refs #469).
  - **Incidents:**
    - report → asset `UNDER_MAINTENANCE` + `AssetDamagedEvent` (Stefania #40)
    - Triage: start repair, reject, resolve (asset `AVAILABLE` again only when no other open incident is left); `GET /incidents/me`, `GET /incidents/{id}` (#108)
    - Every triage action audited, list indexes (#208)
    - **Photo** upload + view (`/incidents/{id}/photo`, reporter or admin, JPEG/PNG/WebP up to 5 MB, orphan files cleaned up) (#210)
    - Only `HIGH`/`CRITICAL` take the asset out of use at once, `LOW`/`MEDIUM` wait for start repair; max 3 `OPEN` reports per student (#263, #229)
    - Equipment reliability calculator `ReliabilityCalculator` (pure: failures per 100 h of use, compared with the other units of the same model, INSPECT/WATCH levels; Refs #291)
    - admin report `GET /api/v1/admin/reliability?days=` (30–365, default 180) from her incidents, Calin's `usedMinutesByAsset` and the catalog, nothing stored (Refs #291)
    - Photo cleanup keeps both files when the commit outcome is unknown (#368, Refs #269)
    - Responses say `hasPhoto` instead of exposing the storage `photoKey`; manual-maintenance rule written down in `docs/modules/incident.md` (#412, Closes #269)
    - Phone photos shrunk to 1600 px JPEG before upload, **Take photo** / **Choose file** buttons (`PhotoPicker`), reliability report reads the catalog in one `findAssetsByIds` query (Stefania, #419, Closes #396)
    - Resolve and reject notify the reporter after the commit (live toast, e-mail in prod; not when an admin closes their own report) (Stefania, #420, Closes #395)
    - A report is linked to the asset's current check-out (`incident_reports.reservation_id`) when its student or an admin reports it, shown on Incident details (Stefania, #426, Closes #394).
  - **Reassignment engine**
    - v1: same-model, then same-category substitute, else force-cancel; `reassignment_log` (Calin #37)
    - Retired assets excluded, ties broken the same way every time (#99)
    - `GET /api/v1/admin/reassignments` (paged log, #96)
    - One transaction per booking, so one failed move no longer rolls back the others (#132)
    - "Moved" / "force-cancelled" badges in My reservations (#100)
    - Candidate lookup outside the lock transaction, retry with the next substitute (#152)
    - same room first in the preventive cascade (#161)
    - #267 review fixes: concurrency-only retry in the engine, holds respected by moves, reservation-then-asset lock order (#270)
    - W7 retire flow: `LocalAssetRetiredListener` on `AssetRetiredEvent` + nullable `reassignment_log.incident_id` migration (#311, Refs #245)
    - follow-up nits: rename `trigger` column to `triggered_by` + generated IDs in `AssetRetiredReassignmentIT` (#326)
    - source-asset guard on `moveToAsset`/`forceCancel` under row lock (#327, Closes #319; removed self-invoking `default` overloads + `CyclicBarrier` race IT, #333)
    - dry-run `MaintenanceImpactSimulator` + `POST /api/v1/admin/reassignments/simulate` (#58 PR 1, #351)
    - locked-owner notifications after concurrent transfer + bounded transient concurrency retry without falling through to `forceCancel` (#370, Refs #362)
    - clearer move/cancel/preventive-cascade notification texts naming slot, both assets, and strategy (#449, Closes #399).
  - **ArchUnit rules** for module boundaries and coding conventions (Calin #76), plus shared `Clock`, `@Transactional` placement and no ORDINAL enums (#102); method-level `@CrossOrigin`/`@Transactional`, Boot 4 imports, admin prefix (#179); no `default` methods on `..api..` interfaces (#336).
  - **Tests:**
    - `DemoFlowIT` runs the whole demo through the HTTP API and names the broken step and its owner (Matei #181)
    - PIT survivors covered: Matei (#182), Calin (#178, #201, #316, #382 post-waitlist/simulator PIT hardening to 98.4%; 3 Dec pre-freeze check 98.3% with 0 `NO_COVERAGE`, #464), Liviu (#220, #385 W10 `LiveStreams`/`CatalogPersistence`/`CatalogService`/`DatabaseAuditService` PIT hardening)
    - Full-flow M2 HTTP+PG IT: `ReassignmentFullFlowIT` (Calin #383; expanded with live SSE `#449`, `/reservations/me`, and `/me/summary` `#448`, #464)
    - Defense playbook `docs/testing/defense-playbook.md` + test rules in §5 (#183)
    - Team test plan `docs/testing/test-plan.md` with PIT (Calin #101, #199; 3 Dec metrics sync: 1,674 tests / 149 suites, #464)
    - PIT & backend tests hardened across Matei's modules (391/393 killed = 99.49%, 0 NO_COVERAGE, 99.26% JaCoCo lines; added SesPasswordResetMailerTest, PasswordResetControllerTest, PasswordResetTokenRepositoryTest, ProjectFlowIT, and concurrency/boundary tests) (#466).
  - **Docs:**
    - security chapter `docs/report/security.md` + JWT sequence (Matei #185)
    - UML component + deployment diagrams (#186)
    - reservations/reassignment report chapter (Calin #203, synced with M2 features/global lock DAG/29 Nov metrics, #384; 3 Dec metrics refresh, #464), booking sequence diagram (#204), Strategy pattern doc `docs/patterns/strategy-pattern.md` (#205), Observer pattern doc `docs/patterns/observer-pattern.md` (#207), reservation state & ER diagrams synced (#384), `ReservationService`/`WaitlistService` defense walkthrough in `docs/modules/reservation.md` (#450, Closes #401)
    - Liviu: `docs/modules/common.md` (#197), catalog/common class + ER diagrams and report chapter (#222)
    - Matei: refreshed security chapter + UML component/AWS diagrams, new `docs/report/aws-and-cicd.md`, `docs/runbook.md`, and `docs/reusable-template-blueprint.md` (linked in `PROGRESS.md` & `README.md`) (#378)
    - component + AWS deployment diagrams refreshed and re-rendered (#433).
  - **Frontend**
    - (`frontend/`, Stefania #84–#86): Vite + React + TypeScript + Mantine scaffold, API client (token in `localStorage`, 401 → back to login), login page, layout, role-based routes, shared components; lint + build run in `ci`. **Register page** (#107)
    - token kept when the backend is down on startup (#142)
    - `/admin` index route (#145)
    - Calin's My reservations page + calendar booking view (#87)
    - Matei's admin **Reservations desk** page (#138), sorted by start time on the backend (#194)
    - Liviu's **catalog, asset details and admin inventory** pages (#196; split per tab + shared `statusBadgeColor`, #268, #288; #363/#375 strict ID/state reset + modal submit guards), **audit log** page (#221; `PICKUP_PASS_VERIFIED` filter, #288; #363/#375 calendar actions, incident links, date-range check; `ADMIN_MESSAGE_SENT` filter, #451), **live notification** client + toasts (`src/api/live.ts`, `src/live/LiveToasts.tsx`, #290, #339; #439/#452 dead-emitter probe on full user, limit 8, 5 s 409 retry), and shared **`ContactUserModal`** (`src/api/notifications.ts`, `src/components/ContactUserModal.tsx`, #451, Refs #432) + **`NotificationBell`** (`src/live/NotificationBell.tsx`, #454, Refs #411)
    - Stefania's **My incidents** + Report a problem form with photo (#216) and **admin incident queue** (#223)
    - Calin's quick-book modal on the catalog and asset details + report-incident button (#226)
    - Calin's reservation frontend refactor: shared `bookingRules`, `useSlotHold` hook, and extracted modals (#292, Refs #267)
    - Calin's **Calendar sync** page (#297, Refs #289; opened from a header button on My reservations instead of the student sidebar, #315, Closes #314)
    - `"Show pickup pass"` button on today's `CONFIRMED` rows in My reservations (#328, Refs #322)
    - `"Next free slots on this unit"` recommendations in `CalendarBookingView` (#61 PR 2, #354)
    - QR libraries `qrcode.react` + `@yudiel/react-qr-scanner` for Matei's pickup pass PR 3, and `ci.yml` steps no longer skipped by `hashFiles` guards (Stefania, Refs #291, #269)
    - Stefania's **Users** page (`/admin/users`: search, enable/disable, role change) and **Reassignment log** page (`/admin/reassignments`, incident and retired rows) (#331, Closes #305, #306)
    - **Equipment health** page (`/admin/reliability`, admin menu "Equipment": units that keep breaking, 90/180/365 days, INSPECT/WATCH badges, "How is this calculated?" panel; Refs #291)
    - **Incident details** page (`/incidents/:id`, reporter or admin: full description, photo with add/replace while open, history, admin start repair/resolve/reject; the `#` in My incidents, the Incident queue and the Reassignment log links to it). Liviu's `<LiveToasts />` mounted once in `AppLayout.tsx`: live notifications now show on every page after login (Stefania, #345, Refs #290)
    - Calin's **Maintenance simulator** admin dashboard page (`/admin/maintenance-simulator`, #58 PR 2, #352; review nits follow-up, #373)
    - #364 audit fixes: incident details reset per id, computed loading on Users, old error cleared on Equipment health, `apiFetch` extra headers (`options.headers`, merged with `Headers`), 13 more error texts, failed auto-login after register → Login page (Stefania, #369)
    - **Change password** window from the key button next to Log out (`ChangePasswordModal`, `changePassword` in `api/auth.ts`, shared `passwordProblem` check with Register, texts for `INVALID_CURRENT_PASSWORD`, `PASSWORD_UNCHANGED`, `RATE_LIMIT_EXCEEDED`) (Stefania, #413, Closes #380)
    - Login sends you back to the page you asked for with its query string, so `/incidents?assetId=7` survives an expired session (Stefania, #421, Closes #392)
    - Change password keeps this tab logged in once #422 cancels old tokens (`changePassword` saves the returned token, still accepts 204), and a late 401 for an old token no longer clears the new one in `apiFetch` (Stefania, #425, Refs #422)
    - 17 more error texts (waitlist, idempotency, bundle, hold, project, generic MVC codes), so no backend `code` shows its raw English `detail` (Stefania, #428, Closes #393)
    - **Account settings** window (gear next to the key): "E-mail notifications" switch on Matei's `GET`/`PATCH /api/v1/users/me/settings`, saved at once, reverted on error (Stefania, #427, Closes #408)
    - "Forgot password?" link on Login and public `/forgot-password`, `/reset-password` routes for Matei's #438 pages (Stefania, #440, Refs #430)
    - **My account** page `/account` (from the side-menu user card): edit full name on Matei's `PATCH /users/me`, e-mail, role, member since, change password and the e-mail switch as page sections instead of windows (Stefania, #441, Closes #431)
    - Theme accessibility: darker dimmed grey, `autoContrast` on filled badges, reduced motion, underlined auth links, OS dark mode by default, self-hosted fonts (Stefania, #473, Refs #467)
    - Pages load lazily (main chunk 823 → 395 kB), one `<h1>` per page, `<main>` on login pages, tab title + focus on navigation + skip link, accessible scrollable menu (Stefania, #474, Refs #467).
  - **Projects (#140, Matei, new `project` module, not in the original plan):**
    - design + plan (`docs/superpowers/`, #232)
    - projects as JSON files in `resources/projects/` (10 projects, #239), bilingual RO/EN search without diacritics, `GET /api/v1/projects?q=&lang=` and `GET /api/v1/projects/{slug}` with free units per model (#236)
    - Frontend: Projects page + details page (#238), **Reserve all** `POST /api/v1/projects/{slug}/reserve` (#243), confirmation banner in My reservations (#248, Calin #246)
    - ArchUnit rule: `project` may use only `catalog.api` + `reservation.api` (#235).
  - Calin's #362 PR 3 frontend fixes (#372): My Reservations Extend/Transfer guards and Cancel Bundle UI, plus the Calendar Today cutoff; `createReservation` migrated onto `apiFetch` using #369's `options.headers` (#386)
  - Review nits follow-up across #349/#351/#371/#372: one "Cancel bundle" button per bundle, simplified `CancelBundleModal`, removed unused `CalendarFeed.replaceToken`, test DisplayName & doc 55 IT count (#381)
  - Live SSE refresh on `MyReservationsPage` via `subscribeLive` (#444, Closes #398)
  - "Report a problem…" button on `MaintenanceSimulatorPage` reusing `ReportIncidentModal` (#445, Closes #400)
  - "Book again" pre-filled calendar rebooking modal on past rows in `MyReservationsPage` (#447, Closes #407)
  - "My usage" summary card & extended `GET /api/v1/reservations/me/summary` stats (#448, Closes #410)
  - Calendar keyboard accessibility, mobile scroll, ARIA & polish fixes (#465, Closes #457)
  - 3 Dec Impeccable audit fixes (roving tabindex, `HoldCountdown` memo + live announcements, modal busy locks, phone fullScreen rebook, row action labels, contrast polish) and `CalendarBookingView`/`MyReservationsPage` modular splits (#476, Refs #469).

---

## Tables, AWS, open PRs and issues, milestones, demo

- **Tables on `main` (16 tables, 26 Flyway migrations):** `users`, `categories`, `lab_rooms`, `assets`, `reservations`, `incident_reports`, `reassignment_log`, `audit_logs`, `reservation_transfers`, `reservation_holds`, `idempotency_records`, `calendar_feeds`, `waitlist_entries`, `password_reset_tokens`, `notifications`, `return_feedback` (`reservations` also has `bundle_id`).
- **AWS (Matei):**
  - Terraform in `infra/`, applied: state bucket, VPC, public subnet, 2 private DB subnets, security groups (#249)
  - private photo bucket, ECR repo `campus-hub`, log group, EC2 instance role, SSM `/campus/*` parameters (#250)
  - RDS is written but off (`db_enabled=false`) until the W7 deploy. First Docker image pushed to ECR on 9 Nov. EC2 t3.small + Elastic IP + CloudFront, RDS on, SES sender, `MAIL_FROM`/`ADMIN_*` parameters: applied 17 Nov, app live on CloudFront (#304)
  - Paused 17 Nov to save credits; RDS auto-restart email alert (#309)
  - `deploy.yml` with GitHub OIDC (#320): after a green `ci` on `main`, build + push to ECR, SSM `campus-deploy <sha>`, health check; deploy role limited to `main`; not applied yet (role + repo variables pending). 5 free-tier CloudWatch operational alarms (EC2 status/CPU, RDS storage/CPU, app ERROR logs) + `docker stop -t 30` graceful stop in `campus-deploy`, pending `terraform apply` (#376)
  - graceful shutdown fits the deploy stop window (#387)
  - deploy role can read its own ECR images (`ecr:BatchGetImage`), first live `deploy.yml` run green (#434)
  - W10 ops on AWS: load smoke test, 429/origin-header checks, graceful stop, RDS restore drill, cost check, demo data loaded (#437).
- **Open PRs** (6 Dec night): **none** (all `#529–#546` merged on 6 Dec). Live list: `gh pr list`. Closed without merging: Calin's off-plan #255, #256, #258, #260, #265; his drafts #58, #59, #61 came back as new PRs (decided 20 Nov, #321, #323) and are merged.
- **Open issues** (6 Dec night, `118 / 121` closed): **3** — #467 Stefania, #468 Liviu, #471 Matei (W11 checklists; #469 Calin and #409 Stefania now closed). Live list: `gh issue list`.
- **M1 ✅:** the full M1 flow was run on a fresh database (API + browser) and `v0.1.0` is tagged on `b81e400` (11 Nov). **M2 ✅:** `v0.2.0` is tagged on `f79ed8a5` (6 Dec) after the AWS rehearsal of the whole chain passed on CloudFront (doc 112, #528); post-tag polish `#529–#546` is also deployed on AWS CloudFront (`3cc10f87`, health `200`). **Feature freeze + teacher demo: Mon 7 Dec** (tests, bugs and docs only); W11 items due Fri 11 Dec; defense `v1.0.0` in W12. Details per member: `docs/whats-left.md`.
- **Next for Matei:** teacher demo + feature freeze Mon 7 Dec; W11 items due Fri 11 Dec on #471 (demo video v3, 2nd rehearsal + break-it drill, drop the `docs-check` old-way branch); post-defense (`terraform destroy` after grading).
- **Prototype demo:**
  - a Swagger run on a fresh database: login → admin creates assets → book → same slot again 409 → report an incident → asset `UNDER_MAINTENANCE` → booking it 409, and its future bookings move to a substitute. **All of it is on `main`**, checked on every build by `DemoFlowIT` (#181)
  - `POST /incidents` also needs `severity` (e.g. `HIGH`).
- Ruleset `protect-main`: no direct push/force push/deletion, PR + 1 approval from any teammate, stale approvals dismissed, conversations resolved, **required checks `ci` and `docs-check`**, branch must be up to date, squash only. `docs-check` (#279) checks the end-of-task docs of section 4 on every PR; required since 10 Nov 2026 (PRs opened before that get it on their next push or branch update).

