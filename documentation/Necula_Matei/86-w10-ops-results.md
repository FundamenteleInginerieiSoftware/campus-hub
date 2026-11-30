# W10 operational checks on AWS (Necula Matei)

**Role:** Member 1, Cloud, Security & Auth
**Date:** 2026-11-30
**Branch / PR:** `docs/w10-ops-results` (#437), docs only, no code change
**See also:** `docs/runbook.md` (§3 resume, §5 restore drill), `72-auth-rate-limiting.md`, `75-graceful-shutdown-timeout.md`, `76-demo-data-script.md`, `80-origin-verify-header.md`, `81-deploy-role-ecr-batchgetimage.md`

---

## Part 1: In simple terms

**What we did.** AWS had been paused to save credits. On 30 Nov we switched it back on and checked that everything we promised still works, before the demo rehearsal.

**What we checked (all passed).**
1. **Switch AWS back on.** The steps in the runbook worked exactly as written. The alert e-mail subscription is confirmed.
2. **Fill the demo data.** The script created the demo equipment once, and a second run created nothing new (it can be run safely twice).
3. **Update without breaking.** When a new version is deployed, the old one is told to stop and finishes cleanly (not killed), and the new one is ready about 25 seconds later.
4. **Too many wrong passwords.** After 10 wrong logins the 11th is refused, also when someone forges the "where I come from" header.
5. **Load test.** Hundreds of requests at once: no errors, fast answers, the server barely noticed (CPU at most 6%).
6. **Backup test.** We restored last night's database backup into a temporary copy, looked inside, and deleted the copy. It works and takes about 7 minutes.
7. **Cost check.** November costs $3.64 of the $20 monthly budget.

**Result.** Everything passed. We also fixed the restore instructions in the runbook, because they did not work as first written. One thing to remember for the demo: after the "too many wrong passwords" test, wait 60 seconds before logging in again from the same computer.

---

## Part 2: Technical details

### Files

| File | Change | Why |
|---|---|---|
| `docs/runbook.md` | changed | §5 restore drill fixed (see below); note about the 60 s wait after 429 checks |
| `documentation/Necula_Matei/72-auth-rate-limiting.md`, `80-origin-verify-header.md` | changed | "Not tried on AWS" is done; 60 s wait note |
| `documentation/Necula_Matei/86-w10-ops-results.md`, `README.md`, `02-files-explained.md` | new / rows | this doc |
| `docs/whats-left.md`, `AGENTS.md` | changed | Matei's rows and §7 lines only |

No account numbers, IPs, instance IDs or secrets are written here. The demo student's credentials are kept outside the repo.

### Results

| Check | Expected | Actual |
|---|---|---|
| Resume (runbook §3: RDS, then EC2) | App healthy through CloudFront | OK, steps worked as written; SNS alert subscription confirmed |
| Demo data (`infra/scripts/demo-data.sh`, #405) | Run 1 creates, run 2 creates nothing | Run 1 created 45 (6 categories, 3 rooms, 35 assets, 1 demo student); run 2 created 0, existed 45. Rehearsal asset `RIGOL-DS1054Z-001` (A101), expected substitutes `-002`, then `-003`, then a Keysight `DSOX1204G` |
| First live `deploy.yml` | Green | Green after #434 (main `2f88be33`), see doc 81 |
| Graceful stop (#376, #387) | SIGTERM handled, not killed | Old container: "Commencing graceful shutdown" then "Graceful shutdown complete" (CloudWatch `/campus-hub/app`), exit 143 (not 137). New container started about 1 s later; app ready about 25 s after the SIGTERM (from log timestamps, not probed). The deploy log itself does not print the stop or exit code, so the evidence is server-side |
| Doc 80 step 4: 12 failed logins through CloudFront, forged `X-Forwarded-For` | 429 from the 11th | `401` x10, `429`, `429`, `Retry-After: 59`. PASS |
| Doc 80 step 5: on the server, `localhost:8080`, no `X-Origin-Verify` | 429 on the 11th | `401` x10, `429`. PASS |
| Load (`ab`, through CloudFront) | No errors | see next table |
| RDS snapshot restore drill (runbook §5) | Restore works, data readable | Snapshot `rds:campus-hub-2026-11-29-13-02` into `campus-hub-restore-drill` (db.t4g.micro) in 428 s; last 5 Flyway migrations success; counts users 1 / assets 0 / reservations 0 (the snapshot predates the demo data); instance deleted with `--skip-final-snapshot`. 4 automated snapshots existed (17, 19, 22, 29 Nov) |
| Cost | Inside the budget | November $3.64 of the $20/month budget `campus-hub-monthly` (forecast $3.86, credits offset it). Running about $1.2/day, paused about $0.6/day (RDS storage, public IPv4 of the Elastic IP, EBS). No orphan volumes, no manual snapshots, ECR 4 images (~615 MB). Cost Explorer's daily numbers did not match the running/paused pattern (estimated data): the Billing console is the source of truth |

### Load smoke test

| Request | n / c | req/s | mean | p50 | p95 | p99 | Errors |
|---|---|---|---|---|---|---|---|
| `GET /actuator/health` | 500 / 10 | 130.4 | 76.7 ms | 69 | 106 | 122 | 0 |
| `GET /api/v1/assets?page=0&size=20` (student token) | 1000 / 20 | 146.0 | 137 ms | 121 | 200 | 341 | 0 |
| `GET /api/v1/reservations/me` (student token) | 300 / 10 | 129.3 | 77.4 ms | 70 | 92 | 110 | 0 |

EC2 CPU max 5.7% (health run) and 1.9% (the other two); RDS CPU max 6.0%; all 5 CloudWatch alarms stayed OK.

### Runbook fixes (`docs/runbook.md` §5)

| Problem | Fix |
|---|---|
| The restore wait was not stated | Says about 7 min (`creating`, then `backing-up`) |
| `$DRILL_HOST` was empty on the server: the runbook spliced it into a single-quoted `bash -c`, and a variable of the laptop's shell does not exist inside the SSM shell | Print the endpoint and paste it, or use `aws ssm send-command --document-name AWS-RunShellScript` with the host inlined |
| The first runbook fix used the CLI shorthand `--parameters commands="..."`; the review ran it and it failed to parse (`Expected: ',', received: '"'`: commas and quotes in the SQL) | JSON built with `jq` (`--parameters "$(jq -n --arg c "$CMD" '{commands:[$c]}')"`), proved on the live server (Flyway rows + counts printed) |
| `source /etc/campus.env` did not export `DB_PASSWORD` to `docker run -e` | `set -a; source /etc/campus.env; set +a` |
| Three separate count queries printed three tables | One row: `SELECT (SELECT count(*) FROM users) AS users, (SELECT count(*) FROM assets) AS assets, (SELECT count(*) FROM reservations) AS reservations;` |
| First run looked stuck | Note: it pulls `postgres:18` (10 to 20 s) |
| No wait after deleting the drill instance | Added `aws rds wait db-instance-deleted ...` |

### Lesson: the 429 window

The limiter counts per client IP, not per e-mail. The failed-login probes put the tester's own IP into a ~60 s 429 window, so a demo login right after a 429 check fails. Wait 60 s. Noted in the runbook (§3) and in docs 72 and 80.

### What is still open

| Item | Who |
|---|---|
| Rehearsal Thu 3 Dec with Stefania (#405) | Matei, Stefania |
| Demo on AWS + local fallback + recorded video | Matei records the video |
| M2 `v0.2.0` by Sun 6 Dec | Matei |
