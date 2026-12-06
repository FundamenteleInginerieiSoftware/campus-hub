# What's left: per member, until the defense

**As of Sun 6 Dec 2026 night (`main` `3cc10f87`; end of W9, M2 `v0.2.0` tagged on `f79ed8a5`).** This file is the one place for **what is still to do**. What is already done is in [status.md](status.md) (by module and PR) and [PROGRESS.md](../PROGRESS.md) (per member). The detailed plan for W5–W6 is `docs/plan-w4-w6.md`.

**Keep it current (since 4 Dec 2026):** don't edit these tables in your PR. Write what it finishes and leaves open in your status note (`docs/status-notes/README.md`); once a week Matei folds the notes in (`python3 scripts/fold-status.py`), adding your `Left` lines under your section and striking the rows your `Done` lines finish. Notes not folded yet are in `docs/status-notes/`: read them together with this file. If a row is wrong for your module, fix it in a small `docs/` PR.

---

## 1. Milestones

| When | Milestone | Status |
|---|---|---|
| W4 | Prototype demo in Swagger | ✅ runs on `main` since 31 Oct (tag `v0.1.0-prototype`) |
| **Sun 15 Nov (end of W6)** | **M1 `v0.1.0`**: locally, a student registers, logs in, browses, books (conflicts rejected), sees My reservations; an admin adds assets; CI green; Swagger complete | ✅ flow run on a fresh database (API + browser), `v0.1.0` tagged on `b81e400` (11 Nov) |
| **Sun 6 Dec (end of W9)** | **M2 `v0.2.0`**: everything locally **and on AWS**, incl. incident with photo → automatic reassignment → notification | ✅ `v0.2.0` tagged on `f79ed8a5` (6 Dec) after the AWS rehearsal of the whole chain passed on CloudFront (booking, desk Report damage, same-model reassignment, live toast, photo in S3, SES e-mail; #528, doc 112); `ci` and `deploy.yml` green on it; post-tag polish `#529–#546` deployed on CloudFront (`3cc10f87`, health `200`) |
| Mon 7 Dec (W10) | **Feature freeze**: tests, bugs and docs only; teacher demo | Starts tomorrow (recorded in `docs/decisions.md` §6). Post-freeze doc refresh of 6 Dec is on `main` |
| **Fri 11 Dec (W11)** | User manual, 2nd rehearsal with the break-it drill, backup video v3, final diagrams and report chapters | Open: see each member's section |
| W12 (defense, `v1.0.0`) | Q&A prep, defense; `terraform destroy` after grading | Christmas break: finish before it. Real defense date still 🟡 |

## 2. M1 ✅ (11 Nov)

Every M1 part is on `main` (seed data #193, register #107, catalog + inventory pages #196, booking on the asset details #226). Matei ran the full flow on a fresh database on 11 Nov (register, login, browse, book, conflict 409, My reservations, admin adds an asset, Swagger) and tagged **`v0.1.0`** on `b81e400`. Next milestone: **M2 by Sun 6 Dec** (section 1).

## 3. Open PRs right now

As of Sun 6 Dec 2026 night (live list: `gh pr list`): **none open**; everything is merged (incl. `#529–#546`).

**Merged 6 Dec (post-tag `#529–#546`):** #529–#534 (Matei, docs/diagrams/fold), #535, #545, #546 (Matei, `demo-prep.sh`, desk/auth fixes, Pickup pass redesign), #536, #537, #539, #541 (Stefania), #538, #540, #542 (Calin), #543, #544 (Liviu). **Merged 5–6 Dec (pre-tag):** #512, #513, #517, #528 (Matei, docs), #507–#511, #518, #527 (Matei, fixes), #504, #505, #514, #519, #521, #524 (Stefania), #506, #515, #516, #520, #522 (Calin), #523, #525, #526 (Liviu). **Merged 4–5 Dec:** #499 (Matei, weekly fold of 4 Dec), #500 (Stefania, photo upload & user-admin review follow-ups), #501 (Matei, desk-helper Vitest tests, #471 item 10), #502 (Stefania, #500 review nits), #503 (Stefania, `docs/diagrams/use-case.png`, #467 P2-9); earlier on 4 Dec: #480, #481, #484, #485, #486, #487, #488, #497, #498 (Matei), #390, #424, #453, #479, #482, #483 (Liviu), #478, #489, #490, #491, #492, #493 (Stefania), #494, #495, #496 (Calin). Closed issues: #364, #397, #403, #404, #405, #409, #411, #430, #431, #432, #325, #469.

**Open issues (6 Dec night, `gh issue list`, 3 open / `118 / 121` closed):** **#471** (Matei), **#468** (Liviu), **#467** (Stefania) — per-member checklists for W11 (Fri 11 Dec). **#469** (Calin), **#409** (Stefania, "Was it working?" return feedback), and **#411** (Liviu, saved notification inbox) are now **closed**. #468 is 24/25 ticked (only P2-10, dropped); #471 items 3 and 7 are ticked.


---

## 4. Matei Necula: cloud, security, auth

| When | Task | Waits on |
|---|---|---|
| W6 | ~~**Terraform part 1** (`infra/`): S3 state bucket, VPC, 1 public subnet + 2 private DB subnets, no NAT, security groups~~ (✅ #249, applied) | – |
| ~~W6~~ | ~~**Terraform part 2**: photos bucket, ECR, EC2 instance role, SSM parameters `/campus/*`, log group~~ (✅ #250, applied; RDS enabled in #304) | – |
| ~~W6~~ | ~~Dockerfile~~ (✅ #114) · ~~run the image locally with `prod`~~ (✅ smoke test, #129) · ~~push to ECR~~ (✅ 9 Nov, tagged with the commit SHA) | – |
| ~~W6~~ | ~~Swagger check~~ (✅ #184) · ~~run the M1 flow · tag `v0.1.0`~~ (✅ 11 Nov) · ~~status update~~ (✅ 16 Nov) | – |
| ~~W6–W8~~ | ~~**Projects (#140)**: design + plan (✅ #232) · engine: library, search, details endpoints (✅ #236) · 10 projects (✅ #239) · `/projects` pages with RO/EN switch (✅ #238) · `POST /projects/{slug}/reserve` + "Reserve all" (✅ #243, #248) · kit models seeded (✅ #275) · RO/EN stays local to `/projects` (decided 24 Nov)~~ | – |
| ~~W6~~ | ~~End-of-task docs: AGENTS §4 rule + `docs-check` job, required check on `main`~~ (✅ #277, #279, ruleset 10 Nov) | – |
| ~~W6~~ | ~~Login password length~~ (✅ #271) · ~~the other fixes from the code read-through~~ (✅ #272, #273) | – |
| ~~W7–W8~~ | ~~**First AWS deploy**: infrastructure applied on 17 Nov and live (#304: EC2 t3.small + Elastic IP + CloudFront, `db_enabled` true, SES sender, `MAIL_FROM` / `ADMIN_*` in SSM); SES sender verified, app live on CloudFront; live-check bugs fixed (#308: Swagger server URL, `HEAD /` 401); W8 `deploy.yml` proved live 30 Nov (#320, #434)~~ (✅) | – |
| ~~W7~~ | ~~**AWS paused 17 Nov** to save credits (EC2 stopped, then RDS; observed ~$0.6/day paused vs ~$1.2/day running); RDS 7-day auto-restart SNS alert applied & confirmed (#309); resumed 30 Nov (runbook §3 worked as written, `documentation/Necula_Matei/86-w10-ops-results.md`)~~ (✅) | – |
| ~~W8~~ | ~~**`deploy.yml`** with GitHub OIDC (no AWS keys in GitHub) (#320) · `S3StorageService` (#129, #177) · role + repo variables set 22 Nov · first live run 30 Nov after `ecr:BatchGetImage` fix (#434, doc 81); nothing left for `deploy.yml`~~ (✅) | – |
| ~~W9~~ | ~~`SesNotificationService`~~ (✅ #129, #177, live push #332, inbox save #484) · ~~SES sandbox + verified team emails~~ (✅ #304) · ~~all prod secrets in SSM~~ (✅ #250, #304, #417, #438) · ~~M2 flow on AWS (Sun 6 Dec, #471 item 3)~~ (✅ #528, doc 112) · ~~tag `v0.2.0` (#471 item 7)~~ (✅ 6 Dec on `f79ed8a5`) | – |
| ~~W9~~ | ~~Frontend: **admin reservations desk page** (#138, #194) · top-bar kiosk "Scan student pass", `userId` filter and student names (#377, `?userId=` #518, shared dates #527) · badge contrast (#488) · scanner hint contrast (#497) · desk-helper Vitest tests (#501, #471 item 10) · Return button colour, status label fallback & Forgot/ResetPassword inline validation (#545)~~ (✅) | – |
| ~~W9~~ | **Demo data for the M2 rehearsal (#405):** ~~committed idempotent `infra/scripts/demo-data.sh`~~ (written, `documentation/Necula_Matei/76-demo-data-script.md`) · ~~run it against AWS~~ (✅ 30 Nov: run 1 created 45, run 2 created 0, idempotent; #405, doc 86) · ~~Sun 6 Dec AWS rehearsal (#471 item 3; #405 closed)~~ (✅ 6 Dec, #528, doc 112) · ~~`infra/scripts/demo-prep.sh` check/prep/checkout/reset helper for AWS demos~~ (✅ #535) | – |
| W9 (stretch) | SQS bridge + consumer + DLQ, only if M2 is done and there is time | – |
| ~~W7~~ | ~~`UserApi.findActiveRole` reads the row fresh~~ (✅ #312; found in the review of Calin's #310, so a disable is seen by the re-check after the quota lock). Calin fixed the order in his paths (✅ #310) | – |
| ~~W7~~ | ~~`UserDisabledEvent` Javadoc~~ (✅ #335: listener contract corrected, not `@Async` unlike the reassignment listeners, `REQUIRES_NEW` needed after commit; found in the review of Calin's #330, Refs #229) | – |
| ~~W10~~ | ~~Security pass (`SecurityPassIT`, #139) · PIT survivors (#182, #466) · 5 free-tier CloudWatch alarms + `docker stop -t 30` graceful stop + `timeout-per-shutdown-phase: 10s` (#376, #387, applied & verified 30 Nov, doc 86) · load smoke test · RDS snapshot restore drill · cost check~~ (✅ #437) | – |
| ~~W10~~ | ~~**Ops checks on AWS**~~ (✅ 30 Nov, `documentation/Necula_Matei/86-w10-ops-results.md`: load smoke test (0 errors, p95 106/200/92 ms), RDS snapshot restore drill (7 min, runbook §5 fixed), cost check (Nov $3.64 of $20), graceful stop seen on a real deploy, 429 checks of doc 80 steps 4 and 5 passed) | – |
| ~~W10~~ | ~~`DemoFlowIT` to 13 steps (photo, pickup pass, check-out/return), expired-JWT test, incident IDOR test, 70% `service/` JaCoCo gate in `build`~~ (✅ #389; Projects reserve-all left out of the demo test, fixed hardware models) | – |
| ~~W10~~ | ~~**Reject tokens issued before a password change** (#422, doc 78; Stefania's frontend token update ✅ #425) · **Rate limit on login and register** (#388, doc 72; `RATE_LIMIT_EXCEEDED` text ✅ #413/#428) · **Secret CloudFront `X-Origin-Verify` header** (#417, doc 80; applied and forged-header 429 checks PASS 30 Nov doc 86 & 4 Dec #488 doc 97)~~ (✅; token revocation on disable merged in #509) | – |
| W10 | ~~**"Report damage" button on the Reservations desk**~~ (✅ #415, decision of 29 Nov: every row opens Stefania's `ReportIncidentModal` with the asset pre-filled; admins have no open-report limit; `documentation/Necula_Matei/77-desk-report-damage-button.md`) · note: after a HIGH report the reassignment runs a moment later, so the rows may need one click on Refresh | – |
| ~~W10~~ | ~~**E-mail notification setting** (#408: `users.email_notifications`, `GET`/`PATCH /api/v1/users/me/settings`, `SesNotificationService` skips e-mail when off, doc 79; Stefania's toggle ✅ #427, moved to `/account` ✅ #441)~~ (✅) | – |
| ~~W10~~ | ~~**Decision of 30 Nov (#418, `docs/decisions.md` §6):** **#430 forgot password** (backend + pages #438, Stefania routes/link #440, SSM `/campus/APP_PUBLIC_URL` applied & verified on AWS 3 Dec, closed) · **#431 My account** (backend #436, Stefania `/account` #441, closed) · **#432 admin contact** (desk button #455, Liviu `/api/v1` fix #454, Stefania incident-queue button #489, closed) · anonymous swap chat dropped 3 Dec (#418 closed, doc 90)~~ (✅) | – |
| ~~W10~~ | ~~**Account profile backend** (#431: #436 `PATCH /api/v1/users/me` + `createdAt`, doc 84; Stefania's `/account` page ✅ #441)~~ (✅) | – |
| ~~W10~~ | ~~**Frontend accessibility & performance polish on Matei's pages** (#456)~~ (✅ #463, `documentation/Necula_Matei/88-frontend-a11y-and-bundle-polish.md`: lazy `ScanPassPanel` chunk, active-tab count reuse, scrollable project tables, `--app-surface` & `campus` theme tokens, non-color **Short** badge, ARIA labels / live pickup code, and larger phone desk buttons) | – |
| ~~W10~~ | ~~**PIT & backend test hardening across Matei's modules**~~ (✅ #466, `documentation/Necula_Matei/89-matei-pit-and-backend-tests.md`: Matei's PIT kill rate 369/393 = 93.9% → 391/393 = 99.49% with 0 `NO_COVERAGE`, JaCoCo 99.26% lines / 97.66% branches, 1,721 JUnit tests, zero `src/main` changes; added `SesPasswordResetMailerTest`, `PasswordResetControllerTest`, `PasswordResetTokenRepositoryTest`, `ProjectFlowIT`, 3 fixtures, and 17 expanded test classes) | – |
| ~~W6–W10~~ | ~~**Section 7a (agreed 16 Nov):** **pickup pass** (PR 1 backend #283, PR 2 student page + desk Verify dialog #284, PR 3 QR + camera scan #318; Calin's "Show pickup pass" button #328; centered 2-zone Pickup pass redesign with slim countdown, Copy code & Full-screen QR modal #546) · teammate asks: `SecurityConfig` rule for Calin's calendar feed (#295), live push call in `SesNotificationService` for Liviu (#332)~~ (✅) | – |
| W11–W12 | ~~Deployment + component diagrams~~ (✅ #186, #378, #433, re-rendered #534) · ~~security chapter~~ (✅ #185, #378, #532) · ~~AWS & CI/CD report chapter~~ (✅ #378, #532) · ~~runbook~~ (✅ #378, #532) · ~~reusable template blueprint~~ (✅ #378) · ~~Impeccable re-audit Sun 6 Dec (#471 item 8)~~ (dropped, Matei, 6 Dec) · ~~post-freeze docs/diagrams/PROGRESS refresh (#471 item 9)~~ (✅ #517, #529–#534, weekly shared lines in this fold) · demo on AWS + local fallback + video v3 (#471 item 11) · 2nd rehearsal + break-it drill (#471 item 12) · drop `docs-check` old-way branch (Fri 11 Dec) · `terraform destroy` after grading (#471 item 13) | – |
| ~~W8~~ | ~~**Scheduler pool**~~ (✅ #347): `@Scheduled` jobs run on 3 threads (`campus-sched-`) instead of 1, so Liviu's SSE heartbeat is not delayed by Calin's sweeps (CloudFront closes idle streams after 30 s) | – |
| ~~W8~~ | ~~**Platform audit fixes**~~ (✅ #366): dedicated `campus-ses-` mail pool (`AsyncConfig`), whole-second `LiveEvent.at` in `SesNotificationService`, public `GET /api/v1/calendar/*` in `OpenApiConfig`, DST-safe 14-day horizon in `ProjectDetailsPage`, `docker image prune -f` in `user-data.sh.tftpl`, `actions/checkout@v7` in `sync-wiki.yml` | – |
| ~~W8~~ | ~~**Change password endpoint**~~ (✅ #379): `PUT /api/v1/users/me/password` (`ChangePasswordRequest`, `UserService.changePassword`, 72-byte BCrypt & oracle-safe check order, `USER_PASSWORD_CHANGED` audit row, `ChangePasswordIT`; Stefania wired UI in #413/#441) | – |

**From status notes** (folded weekly; strike a line or move it into the table when it is done):

- ~~fold the first notes~~ (done in #481) · drop the old-way branch of `docs-check` after Fri 11 Dec (#480)
- after-defense items from the audit (enum Endpoint in the rate limiter, apiChain rules method, MyAccountService split, ProjectLibrary.readProject rethrow, desk modals into ReservationsDeskParts, shared ItHttp login helper) (#486)
- ~~Waits on: Liviu to close open SSE streams on UserTokensRevokedEvent (#468)~~ (✅ #523, `UserTokensRevokedLiveStreamListener`)
- ~~re-render component.png, deployment-aws.png, and deployment-local.png with PlantUML~~ (done in #534); ~~run terraform apply for /campus/APP_PUBLIC_URL before M2~~ (✅ applied 3 Dec) (#517)
- ~~Waits on: Stefania adds the "Bookings" link on the Users page to /admin/reservations?userId=N (#518)~~ (✅ #524)
- ~~SES e-mail check in the demo inbox~~ (✅ received 6 Dec, Matei confirmed) · ~~two-tab toast check (#468 P2-10)~~ (dropped, Matei, 6 Dec)
- final report section of Matei's part still to be written from doc 117 (W11) (#531)
- ~~re-render `component.png` and `deployment-aws.png` from the edited `.puml` files (no PlantUML on this machine)~~ (done in #534) (#532)
- ~~re-run the refresh after the freeze if the numbers move again (W11 doc PRs)~~ (done in this refresh) (#533)
- W11 demo video v3, 2nd rehearsal + break-it drill, drop docs-check old-way branch (11 Dec); post-defense audit leftovers + terraform destroy (#545, #546)

## 5. Liviu Nedelcu: catalog + shared services

| When | Task | Waits on |
|---|---|---|
| W6 | ~~**`CatalogSeeder`**~~ (✅ #193) · ~~student-kit models seeded for Projects (#140)~~ (✅ #275) | – |
| ~~W6~~ | ~~Catalog, asset details, admin inventory pages~~ (✅ #196) · ~~`docs/modules/common.md`~~ (✅ #197) · ~~Swagger error codes + PIT survivors~~ (✅ #220, closes #187) | – |
| W6 | ~~Audit date filters~~ (✅ #244) · ~~#268 bugs: asset version on edit, retired asset by id, audit diffs, details flicker~~ (✅ #278) · ~~#268 backend cleanup (`PageRequests`, `CatalogPersistence`, `CatalogService.findOrThrow`, Javadoc)~~ (✅ #287) · ~~#268 frontend split (`AdminInventoryPage`, `statusBadgeColor`, isolated modal errors)~~ (✅ #288) · remaining #268 cleanup (optional `category`/`labRoom` version) | – |
| W7 | **Retire flow**: agree with Calin + Stefania (✅ agreed in #245) · publish `AssetRetiredEvent` in `catalog.api` for reassignment flow (✅ #280) | Calin's listener in reassignment |
| ~~W7–W8~~ | ~~`STALE_VERSION` test~~ (✅ #220) · ~~audit log endpoint + page~~ (✅ #217, #221) · ~~class + ER diagrams, report chapter~~ (✅ #222, keep them current) | – |
| W7–W9 (agreed 16 Nov) | **Live notifications (#290)** (`docs/superpowers/*/2026-11-10-live-notifications*`): ~~PR 1 (`LiveStreams`, `LiveStreamController`, `LiveEvent`, `LiveStreamIT`, api-contract)~~ (✅ #317) · ~~PR 2 (frontend `live.ts`, `LiveToasts.tsx`)~~ (✅ #339) · ~~PR 3 (push in `LoggingNotificationService`, `UserDisabledLiveStreamListener`, `LiveStreamIT`)~~ (✅ #340) · review polish (`aria-live`, pure updater, disable-vs-open race check, disable `LiveStreamIT`, #344) · ~~optional: add `PICKUP_PASS_VERIFIED` to the audit page's action filter~~ (✅ #288) | Section 7a (Stefania mounts `<LiveToasts />`) |
| W8 | Help Calin with substitute-query edge cases (none, several, retired excluded) · **#363 audit fixes:** ~~backend PR 1 (`CatalogPersistence` SQLState `23505` + `CatalogConcurrencyIT`, `null` `excludeAssetId` parity, `findAssetsByIds`, true no-op status transitions, `globalErrors`)~~ (✅ #374) · ~~frontend PR 2 (`AssetDetailsPage` strict ID + reset, `AdminAuditLogPage` calendar actions + incident links + date check, modal submit guards)~~ (✅ #375) · ~~#402 client disconnect `DEBUG` handling in `GlobalExceptionHandler`~~ (✅ #423) · ~~#432 admin contacts a student (`POST /api/v1/admin/notifications/users/{userId}`, `ContactUserModal`)~~ (✅ #451) · ~~#439 SSE reload limit & 5 s 409 retry fix~~ (✅ #452) · ~~#411 saved notification inbox (`notifications` table, `NotificationInboxService`, `NotificationController`, `NotificationBell`)~~ (✅ #454) | – |
| W10–W12 | ~~Coverage ≥ 70% (`catalog.service` 97.6%, `common.audit` 100%, `storage` 88.7%, `common.error` 88.9%, `notification` 90%) + PITest survivors hardened (`LiveStreamsTest`, `CatalogPersistenceTest`, `CatalogServiceTest`, `DatabaseAuditServiceTest`, #385)~~ · final class, ER and Asset state diagrams · report section · demo part (admin adds an asset, student filters, audit log) | – |

**From status notes** (folded weekly; strike a line or move it into the table when it is done):

- ~~demo rehearsal check (#468)~~ (✅ #405 closed) · ~~Impeccable a11y + phone audit part 1 (#468)~~ (✅ #479 and the catalog a11y PR)
- Open from #468 Part 2: ~~P2-6 @Version on categories/lab rooms, P2-7 remove the Promise.resolve lint workaround~~ (✅ #483) · P2-10 AWS 2-tab SSE check (dropped, Matei, 6 Dec), ~~P2-11 demo-script check~~ (✅ Matei, 6 Dec), ~~P2-12 close completed issues (#411 still open)~~ (✅ #411 closed 6 Dec) · plain red text in `ContactUserModal.tsx:94` (same swap as #497)
- ~~`parseSseChunk` Vitest tests: Vitest is on `main` since #491, due Fri 11 Dec (#397)~~ (✅ #525)
- ~~Waits on: Stefania's #478 (PagedTable pagination aria-labels) for 100 Lighthouse on /admin/inventory and /admin/audit-log~~ (✅ #478 merged)
- #468 P2-10 AWS 2-tab SSE check (dropped, Matei, 6 Dec), ~~P2-11 demo-script check~~ (✅ done, Matei confirmed 6 Dec), ~~P2-12 close completed issues~~ (✅ #411 closed 6 Dec)
- ~~#468 5 Dec frontend bug-hunt items (#3-#5, #7-#10, #12), 5 Dec design review P1 items, parseSseChunk Vitest tests~~ (✅ #525) · ~~W11 post-freeze docs refresh~~ (✅ #526)
- ~~#468 W11 post-freeze docs refresh (diagrams, module docs, api-contract, report)~~ (✅ #526) · P2-10 AWS 2-tab SSE check (dropped, Matei, 6 Dec) · ~~P2-11 demo-script check~~ (✅ Matei, 6 Dec) · ~~P2-12 close completed issues~~ (✅)
- ~~#468 P2-10 AWS 2-tab SSE check at the second rehearsal~~ (dropped, Matei, 6 Dec), P2-12 ~~close #411~~ (✅ closed 6 Dec) and close #468 once confirmed (#543, #544)

## 6. Calin Murariu: reservations + reassignment

| When | Task | Waits on |
|---|---|---|
| ~~W6~~ | ~~Align `ReservationSeeder` with `CatalogSeeder`~~: ✅ it books asset 1, a DS1054Z with 2 more units of the same model (#193) | – |
| ~~W6~~ | ~~Booking on the asset details page~~ (✅ #226) · ~~Observer doc~~ (✅ #207) · bundle, extend, transfer, hold backends merged (#212–#214, #219) | – |
| ~~W6~~ | ~~Finish #224, #225, #227~~ (✅) · ~~#228 security findings~~ (✅ #234) · ~~#231 offsets~~ (✅ #233) · ~~`bookBundle` for Projects~~ (✅ #235) | – |
| ~~W6~~ | ~~**No new features** until the team agrees~~ → settled on 20 Nov (#321, #323, #322): keep #59 FIFO waitlist (core backend PR 1: `waitlist_entries`, `WaitlistService`, `WaitlistController`, #349; PR 2: `SlotFreedEvent` `AFTER_COMMIT` promotion, `WaitlistPromotionIT`, calendar & My reservations waitlist UI, #350), ~~#58 maintenance impact simulator~~ (✅ `MaintenanceImpactSimulator` + `POST /api/v1/admin/reassignments/simulate`, #351; admin dashboard page `/admin/maintenance-simulator`, #352; #352 review nits follow-up, #373), #61 next free slots (`NextFreeSlotsService` + `GET /api/v1/reservations/next-free-slots`, PR 1, #353; `CalendarBookingView` recommender UI, PR 2, #354) (first PR on `main` by 30 Nov, all done by 7 Dec); #262 idempotency merged | – |
| W6 | ~~Review and merge **#270**~~ (✅ #270: fixes for #267) · ~~**#266**~~ (✅ #266: `cancelUpcomingReservationsForUser` facade + admin endpoint, Refs #229; `UserDisabledReservationListener` wired on `UserDisabledEvent` (#302, #330, Refs #229); disabled-user booking race closed by re-checking `userApi.findActiveRole` after `lockUserQuota` (#310); #310 concurrency follow-ups (`FOR UPDATE` in `cancelUpcomingReservationsForUser`, `findByIdForUpdate` in `acceptTransfer`, `pg_stat_activity` polling in `ReservationConcurrencyIT`, #329, Refs #229, #322)) · ~~`isAssetFree` hold owner exclusion, `CalendarBookingView` week-nav guard, test & ArchUnit hardening~~ (✅ #293, Refs #267) · ~~single hold sweep, repository overlap query simplification, `ReservationHold`/`ReservationService` cleanups~~ (✅ #294, Refs #267) · ~~reservation frontend constants/`useSlotHold`/modals refactor~~ (✅ #292, Refs #267) · extracted `HoldService`, `TransferService`, and `ReservationSlotValidator` and simplified `ReservationService` to one constructor (#296, Refs #267 §2) | Reviews |
| ~~W6~~ | ~~**#262** (idempotency key)~~ (✅ #262 merged: SHA-256 fingerprinting, `IdempotencyServiceIT`, slot-scoped `Idempotency-Key` in `reservations.ts`, doc 31) | – |
| W7 | ~~Listener for `AssetRetiredEvent` + nullable `reassignment_log.incident_id`~~ (✅ #311, Refs #245; #311 review nits: `triggered_by` column + generated IT IDs, #326; concurrent incident/retire source-asset guard, #327 Closes #319; removed self-invoking `default` overloads on `ReservationApi` + `CyclicBarrier` race IT, #333; #329/#333 review nits + PIT survivors: `cancelReservation` `FOR UPDATE`, deterministic accept/reject lock ITs, ArchUnit Rule 15 no-default-in-api, transfer lock-order PIT assertions, docs sync, #336; #336 review nits: `cancelBundle` `findByBundleIdForUpdate` ordered by `id`, `markNoShow` `FOR UPDATE`, deterministic `cancelReservation` & `cancelBundle` race ITs, personal docs 02/11/15 sync, #338; #338/#346 follow-ups: `markNoShow` locked `userId` notification, `checkOut`-vs-`markNoShow` race IT, `Clock` dates in `ReservationRepositoryTest`, generated IDs in `ReservationConcurrencyIT` & `ReassignmentRollbackIT`, #348) · `"Show pickup pass"` button on today's `CONFIRMED` bookings in `MyReservationsPage` (#328, Refs #322) · ~~**ArchUnit strict** after M1~~ (✅ already strict, no frozen violations) · Observer doc with Stefania | – |
| W8 | **#362 live-tested bug fixes:** PR 1 (#370: global lock DAG `Quota -> Reservation -> Asset -> Transfer -> Hold`, disabled-admin check, locked-owner `Optional<Long>` return on `moveToAsset`/`forceCancel`, bounded transient concurrency retry in `ReassignmentBookingProcessor`, `FOR UPDATE` overlapping own-hold confirm; Refs #362); PR 2 (#371: duplicate bundle IDs, disable→re-enable guard, 30-min checkout boundary, `calendar_feeds` upsert, retired-asset 404 on availability, hold/extend/bundle-cancel boundaries, pagination tie-breakers, `checked_out_at` partial index, drop `ReservationHold` `@Setter`; Refs #362); PR 3 (#372: `MyReservationsPage` Extend/Transfer guards + `CancelBundleModal`, `CalendarBookingView` disable Today header after 19:30; Refs #362); recent PRs (#349/#351/#371/#372) non-blocking review nits cleaned up (single "Cancel bundle" button per bundle, simplified `CancelBundleModal`, removed unused `CalendarFeed.replaceToken`, test DisplayName & doc 55 count, #381); ~~migrate `createReservation` onto `apiFetch`~~ (✅ unblocked by #369, #386) · live refresh on `MyReservationsPage` via `subscribeLive` (✅ #444, Closes #398) · "Report a problem…" button on `MaintenanceSimulatorPage` (✅ #445, Closes #400) · proactive pickup (~30m) & return (~15m) reminder job (✅ #446, Closes #406) · "Book again" one-click rebooking on past reservations (✅ #447, Closes #407) · "My usage" student summary card & extended `/me/summary` stats (✅ #448, Closes #410) · clearer move/cancel/cascade notification texts naming slot, both assets & strategy (✅ #449, Closes #399) · `ReservationService` / `WaitlistService` defense walkthrough (✅ #450, Closes #401) · calendar keyboard accessibility, mobile scroll, ARIA & polish fixes (✅ #465, Closes #457) · 3 Dec Impeccable audit fixes & component splits: roving tabindex, `HoldCountdown` memo + screen-reader alerts, busy modal locks, row `aria-label`s, phone full-screen rebook, contrast polish, plus `CalendarBookingView`/`MyReservationsPage` splits (#476, Refs #469) · reservation/reassignment code-quality cleanup + `#446`/`#448` nits (⏳ Refs #469) | – |
| W9 | Full incident → reassignment flow locally (`ReassignmentFullFlowIT` + manual) and on AWS · keep `src/api/reservations.ts` current for Matei's desk page · check times on AWS (container runs in UTC) · `ReservationApi.findById` for Stefania's #409 return feedback (✅ #475, Refs #469, #409) | Matei's deploy |
| Proposed, not agreed | **Calendar feed (#289)** (`docs/superpowers/*/2026-11-10-calendar-feed*`): ~~PR 1 (`calendar_feeds` migration, `CalendarTokenService`, `/me/calendar-feed` settings endpoints, `IcsWriter`)~~ (✅ #299) · ~~PR 2 (`ReservationRepository.findByUserIdOverlappingRange`, `CalendarFeedService`, `GET /api/v1/calendar/{token}.ics` in `CalendarFeedController`)~~ (✅ #300) · ~~PR 3 (frontend `CalendarSyncPage`)~~ (✅ #297) · ~~moved Calendar sync into a button on `MyReservationsPage` and removed the sidebar entry~~ (✅ #315, Closes #314) · ~~for Stefania's reliability page: a read method on `ReservationApi` for the minutes each asset was really in use (`usedMinutesByAsset`)~~ (✅ #298, Refs #289) | – |
| ~~After M1~~ | ~~Decide what to do with drafts #58, #59, #61~~ (✅ settled 20 Nov) · ~~**#286** (#285) same-model substitute suggestions on booking conflict in `checkAvailability` + `CalendarBookingView`~~ (✅ #286 merged) | – |
| W10–W12 | **Test lead**: ~~keep `docs/testing/test-plan.md` current (#101, #199), JaCoCo results, **test report**~~ (✅ 1,674 tests across 149 suites, 97.7% JaCoCo, 97%/98.3% PITest, #384, #464) · ~~full-flow integration tests~~ (✅ `ReassignmentFullFlowIT`: booking → next-free-slots → simulator dry-run vs real incident reassignment → live SSE `#449` + `/me` & `/me/summary` `#448` → cancel → waitlist auto-promotion, #383, #464) · ~~PIT survivors~~ (✅ #201, #316, #382 + 3 Dec pre-freeze check: 98.3% killed, 0 `NO_COVERAGE`, #464) · ~~reservation state diagram~~ (✅ `reservation-lifecycle.mmd` & `database-er.mmd` synced, #384) · ~~booking sequence diagram~~ (✅ #204) · ~~**Strategy pattern doc**~~ (✅ #205) · ~~report section~~ (✅ #203, synced with M2 features, lock DAG & 3 Dec metrics, #384, #464) · demo part (`#429` rehearsal) | – |

**From status notes** (folded weekly; strike a line or move it into the table when it is done):

- ~~#469 P2-7 Vitest tests for bookingRules~~ (✅ #495) · ~~mount `ReturnFeedbackPrompt` on My reservations~~ (✅ #494)
- Open from #469: ~~P2-2 AWS time check~~ (Europe/Bucharest times seen correct on AWS 6 Dec, #528; the remaining Lighthouse check, item 10 / P2-2, dropped, Matei, 6 Dec), ~~manual Narrator pass~~ (✅ #520)
- Post-freeze docs refresh for report, test-plan, and booking sequence diagram (#469; backend bug-hunt items 1-5, 7, 9, 12-14 ✅ in PR #515; docs part ✅ #516)
- Waits on: Matei (`user/`): `UserApi` e-mail lookup if P2P transfer by e-mail is added later (F9) (#469, #506)
- ~~Post-freeze docs refresh in PR #516~~ (✅ #516) and frontend errorMessages entry for BOOKING_OWNER_DISABLED (#469)
- Waits on: Stefania (`frontend/`): `BOOKING_OWNER_DISABLED` entry in `errorMessages.ts` (#469, #515)
- #469 P2-2 AWS live deployment and UTC vs Europe/Bucharest time verification
- Waits on: Matei AWS deployment (#469 P2-2) and Stefania frontend consumer for F40/F41
- #469 P2-2 AWS live deployment and UTC vs Europe/Bucharest time verification
- Waits on: Matei AWS deployment (#469 P2-2) and Stefania frontend consumer for F40/F41

## 7. Stefania: incidents, user admin, frontend lead

| When | Task | Waits on |
|---|---|---|
| ~~W5~~ | ~~ADR-002 ✅~~ (#111) · ~~photo upload + view~~ (#210) · ~~start repair, reject~~ (#108) · ~~`GET /incidents/me`, `GET /incidents/{id}`~~ (#108) · ~~user admin endpoints~~ (#206) · ~~register page~~ (#107) | ✅ |
| ~~W6~~ | ~~Report-incident form + My incidents page~~ (✅ #216) | – |
| W6 | ~~Merge **#263**~~ (✅ #263: only HIGH/CRITICAL take the asset out of use, max 3 open reports, part 1 of #229) · **#229 part 2:** `UserDisabledEvent` published on disable (#302); Calin adds the listener that calls #266 (AFTER_COMMIT + `REQUIRES_NEW`, not `@Async`) · work through #269 (concurrency tests, `ci.yml` guards, small incident fixes) | – |
| W6 | Wire all M1 pages together · run the full M1 flow with the team · workload retro (re-split the frontend if it is behind) | Section 2 |
| Proposed, not agreed | Build **equipment reliability** in your `incident` module (spec + plan `docs/superpowers/*/2026-11-10-equipment-reliability*`): ~~PR 1 `ReliabilityCalculator` + tests~~ (✅ Refs #291) · ~~PR 2 `ReliabilityService` + `GET /api/v1/admin/reliability`~~ (✅ Refs #291, uses Calin's `usedMinutesByAsset`, #298) · ~~PR 3 **Equipment health** page `/admin/reliability`~~ (✅ Refs #291) · ~~mount Liviu's `<LiveToasts />` once in `AppLayout.tsx`~~ (✅ #345, Refs #290) · OK for the routes and menu entries `pickup-pass` (Matei) and `calendar-sync` (Calin) · ~~two QR libraries in `package.json` for Matei's last pickup-pass PR~~ (✅ `qrcode.react` + `@yudiel/react-qr-scanner`, Refs #291; Matei: PR 3 can start) | Section 7a |
| W7 | #269 point 2: ~~`hashFiles` guards in `ci.yml`~~ (✅ removed, Refs #269) · point 1: ~~concurrency ITs for the two race rules~~ (✅ `IncidentResolveConcurrencyIT`, `AdminUserConcurrencyIT`, Refs #269) · point 4: ~~photo deleted on `STATUS_UNKNOWN`~~ (✅ both files kept + warning, Refs #269) · point 5: ~~`hasPhoto` instead of `photoKey`~~ · point 3: ~~manual maintenance rule written down~~ (`docs/modules/incident.md`) · ✅ #269 done | – |
| W7 | ~~**Incident details** page~~ (✅ `/incidents/:id`, linked from My incidents, the queue and the Reassignment log) · ~~admin incident queue~~ (✅ #223) | – |
| W7 | #346: ~~generated IDs in `IncidentQuotaConcurrencyIT`~~ (✅ no committed explicit ids left in the test suite) · ~~close #229~~ (✅ all its PRs merged) | – |
| W8 | ~~**Reassignment log page** (#306)~~ ✅ · ~~**admin users page, mandatory** (#305; the only way to promote an admin or disable an account on AWS; endpoints on `main`, #206)~~ ✅ (both in my Users + Reassignment log PR, 20 Nov) · polish (loading/empty states, error messages by `code`) | – (`/admin/reassignments` on `main`, #96) |
| W8 | #364 (frontend audit): ~~`IncidentDetailsPage` stale incident / hidden 404 on id change~~ · ~~`AdminUsersPage` stuck loading~~ · ~~`AdminReliabilityPage` old error on period change~~ · ~~`apiFetch` extra headers~~ (`createReservation` switches in Calin's #362) · ~~13 missing codes in `errorMessages.ts`~~ · ~~failed auto-login after register → login page~~ (✅ Refs #364) · left: section 3 (optional backend) | – |
| W9 | ~~**Change password** UI (#380)~~ (✅ #413, key button next to Log out → `ChangePasswordModal`; wrong current password stays logged in, `400 INVALID_CURRENT_PASSWORD`; texts for `INVALID_CURRENT_PASSWORD`, `PASSWORD_UNCHANGED`, and `RATE_LIMIT_EXCEEDED` for Login and Register; the rest of #393 still open) | – |
| W9 | ~~#396 phone photos~~ (✅ #419, shrunk to 1600 px JPEG before upload, **Take photo** / **Choose file**, `PhotoPicker`) · ~~#396 (b) one `findAssetsByIds` in `ReliabilityService`~~ (✅, missing asset → warning in the log) | – |
| W9 | ~~#395 notify the reporter on resolve / reject~~ (✅ #420, after commit, through `NotificationService`, not for an admin's own report) · ~~#394 link a report to the current check-out~~ (✅ #426, `reservation_id` filled for the holder or an admin, "Reported during booking #N" on Incident details) | – |
| W9 | ~~#392 query string lost on the login redirect~~ (✅ #421, `RequireAuth` keeps `pathname + search`) | – |
| W9 | ~~Frontend for Matei's #422 (old tokens rejected after a password change)~~ (✅ #425, `changePassword` saves the new token, 204 still accepted; `apiFetch` clears only the token it sent) | – |
| W9 | ~~#393 missing error texts~~ (✅ #428, 17 codes added; every backend `code` and every code in the api-contract table now has a text) | – |
| W9 | ~~"E-mail notifications" switch for Matei's #416~~ (✅ #427, gear button → `AccountSettingsModal`, Closes #408) | – |
| W9 | ~~#430 "Forgot password?" link on Login + `/forgot-password`, `/reset-password` routes for Matei's pages~~ (✅ #440, public routes, `INVALID_RESET_TOKEN` text) | – |
| W9 | ~~#431 My account page~~ (✅ #441, `/account` from the side-menu card: name, e-mail, role, member since, password, e-mail switch; the two windows of #413 and #427 removed) | – |
| W9 | Full flow locally and on AWS · responsive layout · give Matei the prod build command and output folder | Matei's deploy |
| W10–W12 | Coverage ≥ 70% (`incident.service`, user admin) · ~~**manual E2E checklist**~~ (written, `docs/testing/e2e-checklist.md`: 56 browser checks with Local/AWS ticks; run before each rehearsal) · ~~final use case + incident state diagrams~~ (written, `docs/diagrams/use-case.puml`, `incident-lifecycle.mmd`; `.png` of the use case still to render) · **Observer doc** · **user manual** with screenshots · ~~report chapter~~ (written, `docs/report/incidents-and-frontend.md`: incident rules and states, Observer link, photos, notifications, reliability, user admin, frontend foundation and pages, tests) · **demo script** + 2 rehearsals + video backup (you lead the demo) | – |
| W10 | #467 PR A (items 1–6): ~~dimmed-text contrast, `autoContrast` on filled badges, reduced motion, underlined auth links, OS dark mode, self-hosted fonts~~ (✅ #473) · left: PR C (components and pages, items 12–21) | – |
| W10 | #467 PR B (items 7–11): ~~lazy routes (main chunk 823 → 395 kB), one `<h1>` per page, `<main>` on login pages, tab title + focus + skip link, accessible scrollable menu~~ (✅ #474) · left: Liviu's `AssetDetailsPage` and Calin's `CalendarSyncPage` heading lines (posted on #467) | – |

**From status notes** (folded weekly; strike a line or move it into the table when it is done):

- ~~#409 "Was it working?" (next PR)~~ (✅ #490; issue #409 still open for the review)
- ~~#467 item 21, the comment for Liviu, Calin and Matei on #467 (theme changes, their heading lines and plain coloured texts)~~ (✅ posted on #467)
- ~~Waits on: Calin: mount `ReturnFeedbackPrompt`~~ (✅ #494)
- Waits on: Liviu (`parseSseChunk`): helper tests by Fri 11 Dec (#397, #491); ~~Calin (`bookingRules`)~~ (✅ #495); ~~Matei (desk helpers)~~ (✅ #501)
- ~~photo upload outside the DB transaction (#364, #467 P2-6)~~ (✅ #493)
- ~~Waits on: Matei: `DemoFlowIT` failure message~~ (✅ #498)
- user manual, second rehearsal, demo video, break-it drill (#467 P2-11, by Fri 11 Dec)
- the 5 Dec critique fixes on my pages (F1, F6, F8, F12, F16, F17, F23, F25, F27-F29, F37, F38, F40, F41, F44-F46) (#467, #504)
- Waits on: Liviu, Calin, Matei: their findings in `docs/design-review-2026-12-05.md` (#467, #504)
- critique batch 2-4 on my pages (F16, F23, F40, F41; F6, F8, F44, F45; F37, F38) (#467, #505)
- critique batch 4 on Login (F37, F38); F40 / F41 and the Users "Bookings" link after Calin's and Matei's API changes (#467, #514, #519)
- Waits on: Liviu, Matei: switch to `formatDateTime` / `formatDate` and Mantine date pickers on the Audit log and the Reservations desk (F6, their sections of `docs/design-review-2026-12-05.md`) (#467, #514, #519)
- F40 "Affected bookings" on Incident details and F41 Reassignment log columns (after Calin's API change); "Bookings" link on Users (after Matei's `?userId=` on the desk); critique batch 3-4 (F6, F8, F44, F45; F37, F38) (#467, #514)
- Waits on: Calin: `incidentId` / `outcome` filters and `userId` on `GET /api/v1/admin/reassignments` (#469); Matei: `?userId=` on the Reservations desk (#471)
- F37 (Login panel) kept as is for now; AuthLayout panel text `opacity={0.9}` and the filled red "Send" in `ReturnFeedbackPrompt` (5 Dec audit, small) (#467, #518, #520, #524)
- F37 (Login blue panel content), kept as it is for now by my choice; "Bookings" link on Users after Matei's #518
- F37 (Login panel content) kept as it is by my choice; ~~post-freeze refresh of my report chapter and `docs/modules/incident.md`~~ (done in #537) (#536)
- user manual (with screenshots), second rehearsal + break-it drill, backup video (#467 P2-11, by Fri 11 Dec; #536, #537, #539, #541)

## 7a. New features, one per member (agreed 16 Nov)

Matei proposes four more features, **one per member**: each goes to the member who owns the data it reads, so every member has a feature beyond CRUD to defend and the asks between members stay small. Specs and plans: `docs/superpowers/specs/2026-11-10-*` and `docs/superpowers/plans/2026-11-10-*` (written by Matei; each owner reads, changes and writes the code of their own). **Agreed by the team on 16 Nov** (`docs/decisions.md` §6); tracking issues #289 (Calin), #290 (Liviu), #291 (Stefania); Matei's pickup pass backend is on `main` (#283). The four can be built in parallel. All four must be done before the feature freeze (Mon 7 Dec) and must not delay M1 or the W7 deploy. If a teammate part is not on `main` by **30 Nov**, the cut line in the table applies.

| # | Feature | What it is | Owner | Needs from | Cut line |
|---|---|---|---|---|---|
| 1 | Pickup pass | A rotating 6-digit code (and QR) a student shows at the lab desk; the desk page verifies it | **Matei** (`user/`, his desk page) | Stefania: OK for the route and menu entry; later two QR libraries. Liviu: optional audit filter entry | PRs 1 and 2 are the feature; drop the QR PR 3 if the libraries are not in by 30 Nov |
| 2 | Calendar feed | A private link a student subscribes to in Google/Apple/Outlook calendar; bookings, cancels and reassignments show up by themselves | **Calin** (`reservation/`, new table `calendar_feeds`) | Matei: one `SecurityConfig` rule (public feed path). Stefania: OK for the route and menu entry | All three PRs and Matei's rule are needed; Matei's rule lands first |
| 3 | Live notifications | A message on screen the moment a booking is moved | **Liviu** (`notification/`, no event needed) | Stefania: mount `<LiveToasts />` once. Matei: the same push call in `SesNotificationService` (prod), maybe one `SecurityConfig` line | Works locally without Matei's line; on AWS only with it. Dropped from the AWS demo if it is not in by 30 Nov |
| 4 | Equipment reliability | "Which units keep breaking?" admin page | **Stefania** (`incident/`, reads her own incidents) | Calin: a read method on `ReservationApi` (used minutes per asset) | First to drop: if Calin's method is not on `main` by 30 Nov, stop after PR 1 |

---

## 8. Everyone

| What | Who |
|---|---|
| Settle the 🟡/⏳ rows in `docs/decisions.md` at the next meeting: meeting time, real week dates + defense date, milestones, retired asset's future bookings, `Instant` only in event payloads, entity freeze row | Calin leads |
| Reviews within 24h; same day if it blocks someone | All |
| One personal doc per PR / milestone in `documentation/<Surname_Name>/` (feeds your report section) | All |
| Report (`docs/report/`): each member writes their own chapter (Matei: AWS, security, CI/CD; Liviu: catalog + shared services; Calin: reservations, engine, test report; Stefania: incidents, frontend, user manual) | All |
| W11: two full demo rehearsals, local fallback on one laptop, recorded video | All (Stefania leads) |
