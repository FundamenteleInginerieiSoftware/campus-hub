# Decisions

Every team decision, with its date. Newest first inside each section. If something here changes, add a new line with the new date instead of rewriting history, and mention the PR.
Where the plan PDFs (team handbook + member guides) disagree with this file, **this file wins**.

**Status:** ✅ decided · 🟡 proposed, confirm at the next meeting · ⏳ open · replaced = a newer dated row above takes over

---

## 1. Team and process

| Date | Decision | Status | Notes |
|---|---|---|---|
| 2026-12-04 | Status notes folder renamed `docs/status/` → **`docs/status-notes/`**; `docs/status.md` now starts with "Landed since 4 Dec" and lists one bullet per PR | ✅ | Matei, same day as the row below: on GitHub the folder `docs/status/` sat next to `docs/status.md` and looked like an empty status page. Same text, only split into bullets |
| 2026-12-04 | **Status notes instead of shared status lines**: in a PR, add one new file `docs/status-notes/<Surname_Name>/<branch-name>.md` (`Done` / `Left` / `Waits on`); don't edit `AGENTS.md` §7 or the `docs/whats-left.md` tables. The old `AGENTS.md` §7 moved word for word to `docs/status.md`. Matei folds the notes weekly with `scripts/fold-status.py` | ✅ | Decided by Matei for the team (row of 2026-11-20). Why: every PR appended to the same long lines (each module's §7 status was one line of up to 5,000 characters), so nearly every PR hit merge conflicts; a new file per PR never conflicts. Same information, same PR, same author. `docs-check` requires the note; until Fri 11 Dec 2026 it also accepts the old way. `AGENTS.md` is ~40% smaller for every AI assistant. Personal docs unchanged |
| 2026-11-20 | **Open decisions are settled by Matei** for the team: the proposed and open rows and which off-plan features stay | ✅ | Agreed by the team; this PR settles the rows that were still open. The open weekly meeting day/time row was dropped on 4 Dec 2026: not needed this late in the project |
| 2026-10-21 | **Role split v2** (final) | ✅ | Matei: auth/security, build files, all AWS, admin reservations desk page. Liviu: catalog + shared services (errors, paging, audit, storage/notification interfaces + local versions). Calin: reservations + reassignment engine, `Clock`, ArchUnit. Stefania: incidents, user admin + `CurrentUser`, frontend lead, CI. Full table in `AGENTS.md` §1 |
| 2026-10-21 | Each member builds the frontend pages of their own module | ✅ | Following Stefania's conventions; she reviews every frontend PR |
| 2026-11-04 | **No more review buddies: anyone can review anyone's PR** | ✅ | Matei. 1 approval from any teammate is enough (ruleset: code owner review off); `.github/CODEOWNERS` requests all four of us on every PR. The 24h rule stays: the first one free picks it up. Code ownership (who writes what) is unchanged |
| 2026-10-08 | ~~Review buddies: Matei ↔ Liviu, Calin ↔ Stefania~~ | ✅ | Replaced on 2026-11-04 (row above) |
| 2026-10-08 | GitHub Flow: branch per issue, PR + 1 approval + green `ci`, **squash merge**, Conventional Commits | ✅ | Ruleset `protect-main` |
| 2026-10-08 | All files removed from `main` (#10) and the project restarted | ✅ | Restart PRs: #12 (repo guides), #13 (Gradle skeleton), #14 (Matei's docs) |

## 2. Stack and build

| Date | Decision | Status | Notes |
|---|---|---|---|
| 2026-10-21 | **Java 25 + Gradle** (Groovy DSL, wrapper) | ✅ | Replaces Maven + Java 21 from the plan. Follows Liviu's #11. Spring Boot 4.1 supports Java 17–25; the foojay plugin downloads JDK 25 if it's missing |
| 2026-10-21 | Backend lives in **`backend/`**, base package **`com.campus`** | ✅ | Liviu's #11 (repo root, `com.campus.incident_hub`) moves into it |
| 2026-10-21 | Spring Boot **4.1.1**, springdoc **3.1.1**, Spotless (palantir-java-format **2.102.0**) checked by `build`, JaCoCo report after tests | ✅ | Only Matei edits `build.gradle` / `settings.gradle` / `gradle/`; request libraries with a `dependency` issue |
| 2026-10-21 | Settings in **YAML** (`application.yml`, `-dev`, `-prod`, test `-test`) | ✅ | One file per profile, `.yml` extension only |
| 2026-10-06 | Frontend: React + Vite + TypeScript, Node 24 LTS | ✅ | Stefania picks the UI kit (Mantine recommended) |

## 3. Database

| Date | Decision | Status | Notes |
|---|---|---|---|
| 2026-11-20 | **No separate entity freeze session**: the tables landed module by module (last frozen table `reassignment_log`, #37). Freeze rule since M1: frozen fields/columns are not renamed or removed without a team vote; adding is fine | ✅ | decided by Matei for the team (the team asked him to settle the open rows). Replaces the open row below |
| 2026-10-21 | **Local PostgreSQL 18 + pgAdmin** on every laptop; no H2 | ✅ | Considered: H2, Docker Compose + Testcontainers, embedded Postgres (zonky), hosted DB per person, RDS per developer, one shared DB. Local install = easiest first day, and real Postgres. Setup: README §1.1 |
| 2026-10-21 | Same version everywhere: **PostgreSQL 18** (laptops, CI service container, RDS) | ✅ | RDS eu-central-1 offers 18.x |
| 2026-10-21 | Dev login `campus` / `campus`, databases `campus` (app) and `campus_test` (tests) | ✅ | Dev-only, fine to commit. Override with `DB_URL` / `DB_USERNAME` / `DB_PASSWORD`; never commit personal passwords |
| 2026-10-08 | Tables only via **Flyway**, Hibernate `ddl-auto: validate` | ✅ | |
| 2026-10-08 | Migration names: `V<YYYY_MM_DD_HHMM>__<module>_<desc>.sql` | ✅ | Rebase before merging; if `main` has a later timestamp, rename yours to the current time |
| – | Entity freeze session (all entities + migrations in one PR) | replaced | After the shared foundations are on `main` (see §6) |

## 4. Architecture

| Date | Decision | Status | Notes |
|---|---|---|---|
| 2026-11-24 | **RO/EN language switch stays local to Projects (`/projects`)**; no whole-app i18n refactor before the feature freeze | ✅ | Decided by Matei for the team (settles #140 §4). Projects already ships bilingual RO/EN search, content and a local RO/EN switch (#236, #238, #239); whole-app translation across every page is out of scope before 7 Dec |
| 2026-11-20 | **Calin's off-plan features, narrowed** (replaces the "back on" row below): **kept**, in this order: 1. FIFO waitlist with promotion on freed slots (#59) · 2. small maintenance impact simulator, dry run of "what if this asset goes down", reusing the engine's strategies (#58, one endpoint + one panel) · 3. "next free slots" for an asset (#61, the recommender part only). **Dropped**: demand heatmap / analytics (#255, #256: Stefania's reliability page #291 covers admin analytics), global optimal planner (#258: single-asset bookings never overlap, so the greedy engine is already optimal), chain-shifting resolver (#260: extra risk in the most demo-critical code), retry with backoff (#265: locks are taken in a fixed order and #270 already retries on concurrency conflicts) | ✅ | Decided by Matei for the team, after a closer look (the drop reasons are Calin's own closing comments on those PRs). Same rules: small PRs (≤ ~400 lines) with tests + personal doc, first PR of each by **30 Nov**, all by the **feature freeze 7 Dec**, otherwise cut; 2 and 3 only after 1 and Calin's #311 / #319. No overlap with #286 |
| 2026-11-20 | **Retired asset: its future bookings are reassigned by Calin's engine** (same Strategy order as for damage), force-cancel when no substitute is free; `reassignment_log.incident_id` nullable + `trigger` (`INCIDENT`/`RETIRED`) | ✅ | decided by Matei for the team (the team asked him to settle the open rows). Replaces the proposed row below; Liviu's `AssetRetiredEvent` (#280), Calin's listener #311 (Closes #245). Double move when an incident and a retire hit the same asset: Calin, #319 |
| 2026-11-20 | **Time types confirmed**: `LocalDateTime` (campus time, Europe/Bucharest) in entities, columns and JSON; `Instant` only in event payloads (`AssetDamagedEvent.occurredAt`) | ✅ | decided by Matei for the team (the team asked him to settle the open rows). Replaces the proposed row below; matches the code on `main` |
| 2026-11-20 | **ArchUnit strict mode now** (M1 is done): no frozen violations left, new ones fail the build | ✅ | decided by Matei for the team (the team asked him to settle the open rows). Calin, small PR by 30 Nov |
| 2026-11-20 | **Calin's off-plan features are back on**, rebuilt on current `main` as small PRs (≤ ~400 lines, normal review, tests + personal doc each), in this order: 1. FIFO waitlist with promotion on freed slots (#59) · 2. next-free-slot recommender (#61; substitute ranking only where it adds to #286) · 3. maintenance impact simulator, dry run of "what if this asset goes down" (#58) · 4. demand heatmap / utilization analytics, one feature (#255 + #256) · 5. retry with backoff in the engine (#265, extends #270) · 6. global reassignment planner (#258) · 7. chain-shifting resolver (#260) | replaced | decided by Matei for the team (the team asked him to settle the open rows). Rules: each feature's first PR on `main` by **30 Nov**, all done by the **feature freeze 7 Dec**, otherwise cut. 6 and 7 behind a config flag, default off, so the current engine stays the default and `DemoFlowIT` stays green. No duplicates of merged work (#286, #270) or of Stefania's reliability page (#291): 4 coordinates with her. Idempotency (#262) stays |
| 2026-10-23 | **AWS: one EC2 instance (Docker) behind CloudFront + RDS PostgreSQL 18**; no ECS, ALB or NAT gateway | ✅ | [ADR-002](adr/002-single-ec2-behind-cloudfront.md), diagram `docs/diagrams/aws-architecture.drawio`. Replaces ECS Fargate + ALB from the plan PDFs. ~$35/month at most, paid by the credits |
| 2026-10-23 | In prod, the Spring Boot app also serves the React build (one Docker image, one origin) | ✅ | ADR-002, confirmed by Stefania on 2026-11-04 (issue #105). Dev is unchanged (Vite proxy); Matei's Dockerfile runs `npm ci && npm run build` and copies `frontend/dist` into the image |
| 2026-10-23 | Prod secrets in **SSM Parameter Store** `SecureString` (`/campus/*`), not Secrets Manager | ✅ | [ADR-003](adr/003-ssm-parameter-store-for-secrets.md). Free; no rotation (documented limitation) |
| 2026-10-23 | **Local-first:** everyone works locally; AWS only for deploys (W7–W9) and the demo, all through Terraform | ✅ | [ADR-001](adr/001-local-first.md) |
| 2026-10-23 | AWS account stays on the **Free plan** ($100 credits until 17 Mar 2027), no AWS Organizations / Identity Center; budget alerts $5 / $20 / $40 | ✅ | [ADR-005](adr/005-aws-account-free-plan.md). Only Matei has AWS access |
| 2026-10-21 | Row timestamps (`created_at`, …): **`LocalDateTime` + `TIMESTAMP`**, campus local time from `LocalDateTime.now(clock)` | ✅ | Replaces the `Instant` idea below for table columns: one time type in entities and JSON, and `ddl-auto: validate` would reject an `Instant` field on a plain `TIMESTAMP` column. First used by `users.created_at`. Liviu: same for the audit table |
| 2026-10-21 | **SQS is a stretch goal**, behind `app.messaging.sqs.enabled` (default `false`) | ✅ | `false`: Calin's local `@TransactionalEventListener(AFTER_COMMIT)` runs the engine, also in prod. `true`: Matei's SQS bridge. Never both |
| 2026-10-06 | Modular monolith: modules talk only through their `api` package or events | ✅ | Enforced by Calin's ArchUnit rules (freeze mode from W4, strict after M1) |
| 2026-10-06 | Asset status is operational only: `AVAILABLE`, `UNDER_MAINTENANCE`, `RETIRED` | ✅ | "Free at a time" is computed from reservations |
| 2026-10-06 | Assets are never hard-deleted, only retired | ✅ | |
| 2026-11-07 | A reassigned reservation stays `CONFIRMED` (+ `original_asset_id`, `reassignment_log`) instead of a new status | ✅ | Implemented by Calin; moves are audited in `reassignment_log` and flagged in the UI |
| – | Retired asset future bookings: automatically reassigned using Calin's engine (Strategy pattern), with fallback to force-cancel | replaced | Agreed by Liviu & Calin in #245 (`AssetRetiredEvent` + nullable `reassignment_log.incident_id`); awaiting Stefania/Matei confirmation at next meeting |
| – | Time types: `LocalDateTime` = campus local time (Europe/Bucharest) for reservation slots, `Instant` for audit/event timestamps | replaced | Superseded for table columns on 2026-10-21 (row above). `Instant` stays only in event payloads (`AssetDamagedEvent.occurredAt`): confirm |

## 5. Business rules (numbers)

**2026-11-20: all values below are ✅ confirmed** (decided by Matei for the team), originally checked against `main` (`328dec4`) and re-verified on 5 Dec 2026 (`64368b95`): all match. Changing a number from now on is a new dated line here plus a PR.

| Rule | Proposed value | Owner |
|---|---|---|
| Max active reservations per student | 2 | Calin |
| Multi-asset bundle quota | Bundle counts as 1 lab session slot towards the max 2 limit (#140, #228) | Calin |
| Max booking horizon | 14 days ahead | Calin |
| Min / max reservation length | 30 min / 4 h | Calin |
| Slot granularity | start/end on :00 or :30 | Calin |
| Lab opening hours | Mon–Fri 08:00–20:00 | Calin |
| Student cancellation | until start time | Calin |
| Checkout window | 15 min before start → 30 min after start | Calin |
| No-show | not checked out 30 min after start → `NO_SHOW` | Calin |
| Admins | bypass the per-student limit, not the conflict check | Calin |
| Photo | optional, max 5 MB, JPEG/PNG/WebP | Stefania |
| Incident severity (#229) | only `HIGH`/`CRITICAL` take the asset out of use at once and start the reassignment engine; `LOW`/`MEDIUM` are tickets, the asset goes out of use only when an admin starts the repair. Agreed by Matei and Calin in #229 | Stefania |
| Open reports per student (#229) | max 3 `OPEN` at a time (409 `TOO_MANY_OPEN_INCIDENTS`); admins have no limit | Stefania |
| Substitute search | same model → same category (same lab room preferred) | Calin |
| Reassignment scope | all future active reservations of the asset | Calin |
| User admin | admins can't disable/demote themselves; the last admin can't be removed | Stefania |
| JWT lifetime | 8 h, no refresh tokens (documented limitation) | Matei |

## 6. Schedule

| Date | Decision | Status | Notes |
|---|---|---|---|
| 2026-12-06 | **Matei dropped three leftovers**: the Impeccable re-audit (#471 item 8), Calin's Lighthouse / P2-2 tick (#469 item 10), and Liviu's two-tab toast check (#468 P2-10). Nobody follows them up; they count as dropped, not done | ✅ | decided by Matei for the team, with the freeze one day away. Recorded as "dropped (Matei, 6 Dec)" in `docs/whats-left.md` |
| 2026-12-06 | **Feature freeze starts Mon 7 Dec** (same day as the teacher demo): from then on only tests, bug fixes and docs; no new features. Remaining dates unchanged: W11 items by Fri 11 Dec (user manual, 2nd rehearsal + break-it drill, video v3), defense `v1.0.0` in W12, `terraform destroy` after grading | ✅ | confirms the 29 Nov and 20 Nov rows below |
| 2026-12-06 | **M2 `v0.2.0` tagged** on `f79ed8a5` after the AWS rehearsal of the whole chain passed on CloudFront (booking, desk Report damage, same-model reassignment, live toast over SSE, photo in S3, Europe/Bucharest times, SES e-mail received) | ✅ | `documentation/Necula_Matei/112-aws-rehearsal-6-dec.md` (#528); `ci` and `deploy.yml` green on the commit |
| 2026-11-30 | **Forgot password, My account page and admin contact are in** (issue #418, before the new-feature cut Sun 6 Dec; the freeze Mon 7 Dec stays). **Forgot password (#430):** **Matei** backend in `user/` + the 2 pages, **Stefania** the "Forgot password?" link on Login + 2 routes. The reset e-mail bypasses `NotificationService` on purpose: the e-mail opt-out (#416) would block it and the live push would leak the link to open tabs. **My account page (#431):** **Matei** `PATCH /api/v1/users/me` + `createdAt` on `GET /users/me`, on `main` by Tue 1 Dec; **Stefania** the `/account` page (builds on her #427 e-mail switch and #413 change password). **Admin contacts a student (#432):** **Liviu** `notification/`: `POST /api/v1/admin/notifications/users/{userId}` + `ContactUserModal`; **Matei** the button on the Reservations desk and **Stefania** the button in the incident queue, both after Liviu's modal is on `main`. **Calin:** nothing new from this list. **Anonymous swap chat (#418 item 4): dropped** (Matei, 3 Dec: not built before the new-feature cut on Sun 6 Dec; #418 closed) | ✅ | Decided by Matei for the team, 30 Nov 2026 (row of 2026-11-20 in §1). One GitHub issue per item (#430, #431, #432), same rule as the 29 Nov row: a small PR each (tests + personal doc), on `main` by Sun 6 Dec or dropped. Liviu: please confirm #432 on the issue. Stefania: please confirm the routes and buttons of #430, #431, #432 |
| 2026-11-29 | **New-feature cut moved: 30 Nov → Sun 6 Dec** (M2 `v0.2.0`, the day before the feature freeze Mon 7 Dec). A new feature must be **on `main` by Sun 6 Dec**, otherwise it is dropped (nothing else slips); each one is a small PR (≤ ~400 lines, tests + personal doc). Planned from the whole-project review of 29 Nov: **Matei** desk "Report damage" button, committed AWS demo-data script, reject tokens issued before a password change · **Stefania** link a report to the reporter's current check-out (`incident_reports.reservation_id`), notify the reporter on resolve/reject, downscale phone photos before upload · **Calin** refresh My reservations on a live notification, clearer move/cancel notification texts, "Take out of service" from a simulator result · **Liviu** printable QR label per asset, "free in this slot" filter on the catalog. Student-side additions: **Calin** pickup/return reminders, "Book again", "My usage" summary · **Stefania** "Was it working?" feedback after a return (new `return_feedback` table) · **Matei** notification settings (e-mails on/off, new `users` column) · **Liviu** saved notification inbox with a bell (new `notifications` table; the biggest one, Matei helps if Liviu wants; start early or it moves to after the defense). Bug fixes and missing error texts are not features and may land after the freeze; Vitest for frontend helpers only after the freeze (tests), through a `dependency` issue to Stefania. New tables only for the items named here (`return_feedback`, `notifications`) plus the `users` columns | ✅ | Decided by Matei for the team (row of 2026-11-20 in §1). Replaces the "off-plan/new-feature cut 30 Nov" in the 2026-11-20 dates row below. One GitHub issue per item, assigned to its owner (#392–#411), each asking the owner whether they want it. Open the PR a few days before 6 Dec so there's time for review. Optional for each owner: an item nobody has time for is simply dropped |
| 2026-11-22 | **Teacher feedback demo moved**: Mon 23 Nov → **Mon 7 Dec** (same day as feature freeze, right after M2 `v0.2.0` on Sun 6 Dec) | ✅ | decided by Matei; updates the demo date in the 20 Nov row below |
| 2026-11-20 | **Dates**: W1 = week of 5 Oct 2026 · M1 `v0.1.0` done 11 Nov · teacher feedback demo Mon 23 Nov · off-plan/new-feature cut 30 Nov · M2 `v0.2.0` Sun 6 Dec (local + AWS) · feature freeze Mon 7 Dec | ✅ | decided by Matei for the team (the team asked him to settle the open rows). Replaces the two proposed rows below. Defense date: still open, it comes from the professor |
| 2026-10-21 | W1 = week of **5 Oct 2026**; we are in **W3** and about one week behind (restart) | replaced | Confirm real dates and the defense date; W11–12 hit the Christmas holidays |
| 2026-10-21 | Shared foundations first: Calin's `Clock` (early W3), Liviu's exceptions + handler + `PageResponse` + stubs (mid-W3), Stefania's `CurrentUser` (mid-W3), Matei's login/JWT (end of W3) | ✅ | Small separate PRs, reviewed the same day |
| – | Milestones: M1 end of W6 (`v0.1.0`), M2 end of W9 (`v0.2.0`), feature freeze start of W10 | replaced | Move by one week if needed after the restart |
| 2026-11-16 | **Four new features, one per member**: pickup pass (Matei), calendar feed (Calin), live notifications (Liviu), equipment reliability (Stefania) | ✅ | Specs + plans in `docs/superpowers/`; issues #289, #290, #291. Done before the feature freeze (7 Dec); cut lines per feature if a teammate's part is not on `main` by 30 Nov (`docs/whats-left.md` §7a) |
