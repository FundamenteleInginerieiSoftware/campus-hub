# AWS demo-data script (Necula Matei)

**Role:** Member 1, Cloud, Security & Auth
**Date:** 2026-11-29
**Branch / PR:** `feat/infra-demo-data-script` (#414)
**See also:** `docs/runbook.md` §3, issue #405 (M2 rehearsal), `documentation/Necula_Matei/73-demo-flow-security-jacoco.md`

---

## Part 1: In simple terms

After the AWS database was wiped, the catalog was empty: no equipment to book. Before the rehearsal on Thu 3 Dec (student and admin in two browsers) somebody has to put equipment back. This PR adds one script that does it in a minute, the same way every time.

1. **What it adds:** 6 categories, 3 lab rooms, 35 pieces of equipment and one demo student account.
2. **Safe to repeat:** for each item it first asks the app "do you already have this?" and only creates what is missing. Running it twice is harmless.
3. **Preview:** `--dry-run` only prints what it would send and talks to nobody.
4. **Why several of the same model:** when the admin reports a damaged oscilloscope, the app moves the student's booking to another oscilloscope of the same model. For that there must be a spare. The script creates three Rigol DS1054Z (rooms A101 and B204) and two Keysight scopes as a fallback.
5. **No secrets in the file:** the admin password comes from Terraform, the student's e-mail from you when you run it.

## Part 2: Technical details

### Files

| File | New / changed | What |
|---|---|---|
| `infra/scripts/demo-data.sh` | new | `bash`, `curl` + `jq`, `set -euo pipefail`. Uses only the public API: `POST /auth/login`, `GET/POST /admin/categories`, `GET/POST /admin/lab-rooms`, `GET /assets` (+ `POST /admin/assets`), `POST /auth/register` |
| `docs/runbook.md` | changed | §3 "Demo data" paragraph after the resume steps |

### How it works

| Topic | Choice |
|---|---|
| Settings | `BASE_URL` (default `terraform output app_url`), `ADMIN_EMAIL` (default SSM `/campus/ADMIN_EMAIL`, region `AWS_REGION`, default `eu-central-1`), `ADMIN_PASSWORD` (default `terraform output admin_password`), `DEMO_STUDENT_EMAIL` (required), `DEMO_STUDENT_PASSWORD` (required, 8 to 72 characters; no default, because the repo is public and a default would let anyone log in as the demo student). The `infra/` folder is found from the script's own location |
| Lookup keys | categories by `name`, lab rooms by `code`, assets by `serialNumber` (unique in the database), student by a login attempt (409 on register would also tell) |
| Asset list | `GET /api/v1/assets?size=100&page=N&sort=serialNumber,asc`: 100 is the maximum page size (`PageRequests.DEFAULT_MAX_PAGE_SIZE`) and `serialNumber` is one of the allowed sort fields (`id` is not: it answers 400). Every page is read, retired assets included |
| Secrets | the password and the token are never printed; the token is sent through `curl -H @-` (stdin), so it is not in the process list. Dry run prints `***` |
| Dry run | no `terraform`, no `aws`, no `curl` |
| Substitute for the rehearsal | `RIGOL-DS1054Z-001` (A101) is the one to book and break; `-002` (A101, same model, same room) is the expected substitute, then `-003` (B204), then a Keysight `DSOX1204G` (same category). Printed at the end |

### Bug fixed while testing

Bug fixed: the first version of the asset lookup sorted by `id,asc`; the API only accepts `name, model, serialNumber, status, createdAt, updatedAt`, so the lookup answered 400 and the script stopped. Fix: sort by `serialNumber`.

### How tested

Scratch PostgreSQL 18 on port 5433 and the app on port 8093 (`dev` profile; there is no profile without seeders, `dev` also creates the admin).

| Check | Result |
|---|---|
| `bash -n`, `--dry-run` with no `BASE_URL` | syntax OK; prints 45 would-be creations (6 + 3 + 35 + 1), no network |
| Run against the `dev`-seeded catalog (the dev seeder uses the same serial numbers) | categories 0 created / 6 existed, rooms 0 / 3, assets 0 / 35, student 1 created: idempotent against existing data |
| Catalog emptied (`TRUNCATE assets, categories, lab_rooms ... CASCADE`), run 1 | creates the 6 categories, 3 rooms, 35 assets (35 rows in `assets`), the student |
| Same run again | total created 0, existed 45 |
| Models with several units in the database | DS1054Z 3, DSOX1204G 2, Fluke 115 3, Arduino Uno R3 3, STM32F407G 3, and 9 more models with 2 |
| Password or token in the output | none (searched); `ps` polled every 20 ms during a run: no password, `Bearer` or `eyJ` in any `curl` command line |
| `DEMO_STUDENT_PASSWORD` unset | stops with "set DEMO_STUDENT_PASSWORD (8 to 72 characters)", exit 1 |
| Student exists with another password | login answers 401, register answers 409, the script stops with that message |
| `cd backend && ./gradlew spotlessCheck --no-daemon` | passes (no backend change) |
| `shellcheck` | not installed on this machine, not run |

### Before the rehearsal

1. Resume AWS (`docs/runbook.md` §3), wait for `/actuator/health`.
2. `DEMO_STUDENT_EMAIL=<an inbox you can read> infra/scripts/demo-data.sh --dry-run`, then without `--dry-run`. (SES is in the sandbox: that address must be verified to get the notification mail.)
3. Log in as the student, book `Rigol DS1054Z Digital Oscilloscope 1`, then follow #405.
Locally: `BASE_URL=http://localhost:8080 ADMIN_EMAIL=admin@campus.test ADMIN_PASSWORD=password DEMO_STUDENT_EMAIL=... infra/scripts/demo-data.sh`.
