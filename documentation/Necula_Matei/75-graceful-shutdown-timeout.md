# Graceful shutdown fits the deploy stop window (Necula Matei)

**Role:** Member 1, Cloud, Security & Auth
**Date:** 2026-11-29
**Branch / PR:** `fix/prod-graceful-shutdown-timeout` (#TBD), follow-up to #376 (Stefania's review, point 1)
**See also:** `69-cloudwatch-alarms-graceful-stop.md`, `68-audit-platform-fixes.md`

---

## Part 1: In simple terms

1. When we deploy a new version, the server first asks the old app to stop, and gives it a time limit before switching it off by force.
2. A review of #376 (Stefania) spotted that the limit (15 seconds) was too short. The app first waits for visitors' requests to finish. A browser tab with live notifications open counts as a request that never finishes, so the app waited its full default (30 seconds), and the force switch-off came first. The e-mails still waiting to be sent were lost.
3. Fix: the app now waits at most 10 seconds for requests, then up to 10 seconds to send queued e-mails, and the server gives it 30 seconds in total.

**Result:** a deploy with a tab open no longer cuts off pending e-mails (by calculation: 10 + 10 seconds fit in 30). Not tried on AWS yet, because the server is stopped between demos.

---

## Part 2: Technical details

### Files changed

| File | Change |
|---|---|
| `infra/user-data.sh.tftpl` | `docker stop -t 15` becomes `docker stop -t 30` in `/usr/local/bin/campus-deploy`; comment explains the budget |
| `backend/src/main/resources/application-prod.yml` | `spring.lifecycle.timeout-per-shutdown-phase: 10s` (prod only) |

### Why

| Step on SIGTERM | Time limit |
|---|---|
| Web phase: Spring Boot graceful shutdown waits for in-flight requests. Open SSE streams (`GET /api/v1/live/stream`, Liviu's `LiveStreams`) never finish, so it waits for the whole limit | default 30 s, now 10 s |
| `campus-ses-` mail pool drain (`AsyncConfig`, #366), `awaitTerminationSeconds = 10` | 10 s |
| JVM exit | about 1 s |

Before: web phase 30 s, `docker stop -t 15` sent SIGKILL at 15 s, so the mail drain never ran. Now: 10 + 10 s + exit fits in 30 s.

### Operational note

`user_data_replace_on_change = true` in `infra/compute.tf`: the next `terraform apply` replaces the EC2 instance (the Elastic IP stays). #376's `-t 15` change has the same effect, so one apply covers both.

### How it connects

Liviu's live notifications (`LiveStreams`) are the reason the web phase never ends early. Calin's and Stefania's code is untouched.

### Testing

| Check | Result |
|---|---|
| `terraform validate` + `terraform fmt -check` in `infra/`, `bash -n` on the deploy script | pass |
| Timing on AWS | not tested (EC2 stopped); reasoning only |

### Problems and fixes

| Problem | Fix |
|---|---|
| `-t 15` shorter than web wait (up to 30 s) + mail drain 10 s | Cap the web phase at 10 s and raise `-t` to 30 |
