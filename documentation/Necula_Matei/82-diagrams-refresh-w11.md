# Component and AWS deployment diagrams refreshed (Necula Matei)

**Role:** Member 1, Cloud, Security & Auth
**Date:** 2026-11-30
**Branch / PR:** `docs/aws-resume-w10-w12` (this PR)
**See also:** `32-component-deployment-diagrams.md` (the first version), `74-template-blueprint-report-runbook.md` (the last refresh), `80-origin-verify-header.md`, `69-cloudwatch-alarms-graceful-stop.md`

---

## Part 1: In simple terms

We keep two pictures of the system: one shows the program's parts and who talks to whom, the other shows how the app runs on AWS. Since the last refresh, the team added several features, so the pictures were out of date. No program code changed in this PR, only the pictures.

1. Checked every arrow in the "parts" picture against the real code, one by one.
2. Added what was missing: incidents now tell the reporter by notification when a report is resolved or rejected, incidents look up the reporter's current check-out, the e-mail sender asks the user's e-mail setting, and the login check also looks at the password-change counter.
3. Updated the AWS picture: the secret header CloudFront adds, the alarms that warn us when the server or database has a problem, and the gentler way the old container is stopped on deploy.
4. Drew both pictures again as images and looked at them to make sure they came out right.

Result: the diagrams in the repo match the code and the AWS setup as of 30 Nov 2026. Nothing was removed from them.

---

## Part 2: Technical details

### Files

| File | Change |
|---|---|
| `docs/diagrams/component.puml` | Source of the component diagram, updated (see below) |
| `docs/diagrams/component.png` | Re-rendered |
| `docs/diagrams/deployment-aws.puml` | Source of the AWS diagram, updated (see below) |
| `docs/diagrams/deployment-aws.png` | Re-rendered |

### component.puml

Every cross-module arrow was re-verified against the imports at `2f88be33`.

| Change | Why (PR) |
|---|---|
| New `incident ..> NotificationService` | `IncidentService` notifies the reporter on resolve/reject (#420) |
| `incident ..> ReservationApi` label adds `findCurrentCheckout` | Incident links a report to the reporter's current check-out (#426) |
| `notification ..> UserApi` label adds `wantsEmailNotifications` | `SesNotificationService` honours the e-mail setting (#416) |
| `config ..> UserApi` label adds `findActiveRoleForTokenVersion` | Tokens issued before a password change get 401 (#422) |
| 13 tables / 21 migrations (were 12 / 18) | Counts brought up to date |
| Legend line on `AuthRateLimitFilter` + `X-Origin-Verify` | Rate limit and origin header (#388, #417) |

### deployment-aws.puml

| Change | Why (PR) |
|---|---|
| Secret CloudFront origin header `X-Origin-Verify` (SSM `/campus/ORIGIN_VERIFY_SECRET`); `/etc/campus.env` now 10 variables | #417 |
| New "CloudWatch alarms" node: EC2 status + CPU, RDS storage + CPU, app ERROR metric filter, `treat_missing_data = notBreaching`; arrows Logs, alarms, SNS | #376 |
| `campus-deploy` arrow: graceful `docker stop -t 30`, then `docker run` | #376, #387 |
| Live status date set to 30 Nov 2026 | Status line |

### Links to teammates' modules

The diagram only draws what exists: Liviu's `catalog`/`notification` interfaces, Calin's `reservation.api`, Stefania's `incident` module. Their module owners should shout if an arrow looks wrong.

### How it was rendered and checked

Pinned PlantUML Docker image; `-e HOME=/tmp` avoids a stray `?/.java/fonts` folder in the repo:

```bash
docker run --rm -u $(id -u):$(id -g) -e HOME=/tmp -v "$PWD":/work -w /work \
  plantuml/plantuml:1.2024.8 -tpng docs/diagrams/component.puml docs/diagrams/deployment-aws.puml
```

Both PNGs were opened and checked by eye: no syntax-error image. No code changed, so no Gradle build was needed.

### Problems and fixes

| Problem | Fix |
|---|---|
| PlantUML in Docker created a `?/.java/fonts` folder in the repo | Run with `-e HOME=/tmp` |
