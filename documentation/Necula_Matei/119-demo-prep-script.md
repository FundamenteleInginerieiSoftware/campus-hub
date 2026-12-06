# Demo prep script (Necula Matei)

**Role:** Member 1, Cloud, Security & Auth
**Date:** 2026-12-06
**Branch / PR:** `feat/infra-demo-prep-script` (#535)
**See also:** `docs/demo-script.md` §1 and §4b, `docs/runbook.md` §3, `documentation/Necula_Matei/76-demo-data-script.md`

---

## Part 1: In simple terms

The teacher demo (Mon 7 Dec) needs the app in an exact state before it starts: the demo student has one oscilloscope checked out right now (booking A) and the same oscilloscope booked again later (booking B), with its twin free at that time so the app can move B there when A breaks. After each run, someone has to clean up. Done by hand in two browsers, this takes 10 minutes and is easy to get wrong.

`infra/scripts/demo-prep.sh` does it with one command each:

| Command | What it does |
|---|---|
| `check` | Looks only. Says **READY for prep** (clean), **READY for the demo** (A out, B booked) or **NOT READY** with the reasons |
| `prep` | Books A (the next half hour, 1 h) and B (16:00-17:00) as the demo student, and checks A out at the desk if it is already close enough to A's start |
| `checkout` | Checks A out at the desk (the desk only allows it from 15 min before A's start to 30 min after) |
| `reset` | Closes the open problem reports on the 5 demo oscilloscopes, takes A back, cancels B, then runs `check` |

It never touches another student's bookings or any other equipment, and `--dry-run` shows what it would do without sending anything.

## Part 2: Technical details

### Files

| File | New / changed | What |
|---|---|---|
| `infra/scripts/demo-prep.sh` | new | `bash`, `curl` + `jq` + GNU `date`, `set -euo pipefail`. Settings block, `api` helper and secret handling copied from `demo-data.sh` (not refactored) |
| `docs/runbook.md` | changed | §3 "Demo prep, check and reset by script" after the demo-data paragraph |
| `docs/demo-script.md` | changed | one sentence in P2, P5 and §4b (AWS lines) pointing to the script |

### API calls (all found in `docs/api-contract.md` and the controllers)

| Step | Call | As | Owner |
|---|---|---|---|
| Health | `GET /actuator/health` → 200 `UP` | nobody | Matei (`SecurityConfig` permits it) |
| Log in | `POST /api/v1/auth/login` → 200 + `accessToken`, `user.role` checked (`ADMIN` / `STUDENT`) | both | Matei (`AuthController`) |
| Find the 5 units | `GET /api/v1/assets?search=<serial>` then exact `serialNumber` match | admin (so a `RETIRED` unit still shows) | Liviu (`AssetController`) |
| Student's bookings | `GET /api/v1/reservations/me?status=CONFIRMED&status=CHECKED_OUT&status=OVERDUE&size=100` | student | Calin (`ReservationController`) |
| Is a unit free | `GET /api/v1/reservations/availability?assetId=&startTime=&endTime=` → `available` (the booking page's own check) | student | Calin |
| Book A / B | `POST /api/v1/reservations {"assetId","startTime","endTime"}` → 201 | student | Calin |
| Desk check-out | `POST /api/v1/admin/reservations/{id}/check-out` → 200, or 409 `CHECKOUT_WINDOW_CLOSED` | admin | Calin (`ReservationDeskService`) |
| Desk return | `POST /api/v1/admin/reservations/{id}/return` → 200 | admin | Calin |
| Cancel | `POST /api/v1/reservations/{id}/cancel` → 200 (409 `CANCELLATION_NOT_ALLOWED` = already closed, skipped) | student before the start; admin after it (a missed pick-up, students can't cancel then) | Calin (`ReservationService.cancelReservation`) |
| Open incidents | `GET /api/v1/admin/incidents?status=OPEN` and `?status=IN_REPAIR`, every page, filtered to the 5 unit ids | admin | Stefania (`AdminIncidentController`) |
| Resolve | `POST /api/v1/admin/incidents/{id}/resolve {"resolutionNotes":"Demo reset"}` → 200 | admin | Stefania |

No `start-repair` before resolve: `IncidentReport.resolve` accepts `OPEN` and `IN_REPAIR`. The task said `IN_PROGRESS`; the real status is `IN_REPAIR`.

### Rules the script follows

| Rule | How |
|---|---|
| Only demo data | units by serial (`RIGOL-DS1054Z-001..003`, `KEYSIGHT-1204G-001..002`), never by id; bookings only from the demo student's own list and only on those 5 units; others are printed as "left alone"; incidents only on those 5 units |
| Booking rules checked locally first | Mon-Fri, 08:00-20:00, same day, :00/:30, 30 min to 4 h, not in the past, at most 14 days ahead (Calin's `ReservationSlotValidator`): a wrong slot is refused with a plain message before any network call, also in `--dry-run` |
| prep refuses a dirty start | any active booking of the demo student → "run reset first" (2 active bookings is the limit, the demo needs both) |
| B is useful | B must have Unit 1 **and** Unit 2 free (step 5 moves B to Unit 2); tries 16:00, 17:00, 18:00, 19:00 after A ends, fails clearly when none fits |
| Booking A | the student's earliest booking on Unit 1. Bug fixed while testing: `checkout` first picked the earliest *CONFIRMED* one, so once A was out a second run took B instead. Now it says "already CHECKED_OUT, nothing to do" |
| Campus time | every time computed and printed in `Europe/Bucharest` (the app's `Clock`); the AWS server runs in UTC |
| Secrets | passwords go to `jq` through its environment (not its command line) and to `curl` on stdin; the token through a `/dev/fd` header file; nothing secret is printed. The dry run prints `***` |
| Idempotent | `reset` twice: the second run finds nothing and says READY |
| Exit code | `check` (and `reset`) exit 1 on NOT READY, so it can gate another script |

### How tested

Scratch PostgreSQL 18 on port 5437, `./gradlew bootRun --no-daemon` (dev profile: `admin@campus.test`, `student1@campus.test`, `CatalogSeeder` units 1-5, `ReservationSeeder` gives student1 Mon 7 Dec 10:00-12:00 and student2 14:00-16:00 on Unit 1). Test day: Sunday 6 Dec.

| Run | Result |
|---|---|
| `--dry-run` for check, prep (`--date 2026-12-07`), checkout, reset | prints every call, no network |
| prep `--dry-run` with `--a 19:30`, `--a 19:00`, `--a 14:15`, `--b 09:00`, `--date 2026-12-31`, `--date 2026-12-04`, `--date 2026-13-01` | outside opening hours / no hour left for B / not a :00-:30 mark / B before A ends / more than 14 days ahead / in the past / bad date |
| `check` (fresh seed) | NOT READY: the seeded booking is not the demo pair |
| `prep --date 2026-12-07` | refused: "already has active bookings: run reset first" |
| `prep` (today, Sunday) | "Sunday 6 Dec is a weekend day: bookings are Monday to Friday only (pick a weekday with --date)" |
| HIGH incident on Unit 1 by hand, `check` | NOT READY: incident open, Unit 1 UNDER_MAINTENANCE (the engine had moved the seeded booking to Unit 2) |
| `reset` | resolved the incident, cancelled the moved booking on Unit 2; READY for prep |
| `prep --date 2026-12-07` | A 10:00-11:00 (#3), B 16:00-17:00 (#4); "check-out opens at 09:45 (until 10:30)" |
| `checkout` | "pick-up window closed (CHECKOUT_WINDOW_CLOSED): ... only from 09:45 to 10:30" |
| A's times moved to now in the scratch DB, `checkout`, `check` | CHECKED_OUT; READY for the demo; a second `checkout` says nothing to do |
| Step 3 of the demo (HIGH on Unit 1), `reset` | resolved it, returned A, cancelled B (moved to Unit 2 by the engine); READY |
| `reset` again | nothing to do, READY |
| No-show (A's start moved 10 min into the past), LOW incident in `IN_REPAIR` on Rigol 3, LOW incident on a non-demo asset, `reset` | A cancelled as admin, B as student, the `IN_REPAIR` one resolved; the non-demo incident and student2's booking untouched (checked in the DB) |
| Student booking on a non-demo asset, `reset` + `check` | "left alone"; NOT READY names it and says to cancel it in My reservations |
| Wrong student password / no app | NOT READY: login answered 401 (INVALID_CREDENTIALS) / no answer from the URL |
| AWS, `check` only (once) | health UP, both logins ok, 5 units AVAILABLE, no bookings, no incidents: READY for prep |
| `shellcheck` | not installed on this machine, not run |
