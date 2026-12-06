# 112 - AWS rehearsal of the M2 chain (Sun 6 Dec 2026)

## Part 1: In simple terms

**What was the goal.** Before the teacher demo (Mon 7 Dec) I wanted to see the whole "damaged equipment" story work on the real AWS app, not only on my laptop: a student books a multimeter, an admin reports it broken, the system moves the booking to a twin multimeter, and the student gets a live message. Issue #471, item 3.

**What I did.**
1. Checked that the deployed app was the latest `main` and healthy.
2. Ran an automated two-person session (one student, one admin) in the real web page, using the Fluke 115 multimeters, so the oscilloscopes and other units of the teacher demo were never touched.
3. The student booked a Fluke for Monday 10:00-12:00; a second overlapping booking was refused.
4. The admin reported that Fluke as broken (severity HIGH).
5. The system moved the booking to the second Fluke by itself, and the student's open page showed the "Reservation Reassigned" message live.
6. A second report with a photo checked that photos are stored in S3 and come back identical.
7. Cleaned up so the demo starts from a clean state.

**Result.** Every step passed. One small problem: my cleanup script left one booking behind, so I cancelled it by hand. The SES e-mail was received in the demo inbox (confirmed by me on 6 Dec). One check stays open: the two-tab toast check, which I dropped on 6 Dec (see the end).

## Part 2: Technical details

**Results**

| # | Step | What happened | Owner | Result |
|---|---|---|---|---|
| 1 | Book Fluke 115 #1, Mon 7 Dec 10:00-12:00; overlapping booking | First accepted, overlap rejected with 409 | Calin (reservation) | Pass |
| 2 | Admin desk: Report damage, severity HIGH | Incident #3 created, unit goes out of use | Stefania (incident), Matei (desk page) | Pass |
| 3 | Reassignment | Booking moved to Fluke 115 #2 (same-model strategy), badge "Moved from Fluke 115 Digital Multimeter 1" | Calin (engine), Stefania (`AssetDamagedEvent`) | Pass |
| 4 | Live toast "Reservation Reassigned" | Reached the student's open tab through CloudFront (SSE) | Liviu (live notifications) | Pass |
| 5 | Reassignment log | Row for incident #3 present | Calin | Pass |
| 6 | Photo to S3 (#493) | Student reports LOW incident #4 with a 12,420-byte PNG; `GET /api/v1/incidents/4/photo` returns 200 `image/png`, byte-identical, for student and admin | Stefania (incident), Matei (`S3StorageService`) | Pass |
| 7 | Times | Booking, toast and My reservations all show Mon 7 Dec 10:00-12:00 Europe/Bucharest | Calin (shared `Clock`) | Pass |
| 8 | Cleanup | Incident #3 resolved with `cleanup.mjs`, #4 via API (note "Rehearsal cleanup"); all incidents RESOLVED, all 35 assets AVAILABLE | Matei | Pass, with one workaround (below) |

**How it was run.** The automated two-session run of my local demo-video tool (Playwright, real UI, one student session and one admin session). Credentials come only from environment variables and nothing is printed. Target: the CloudFront app, running `main` at `96b87675` (`deploy.yml` run green, `/actuator/health` UP). Fluke 115 #1 (asset 6) broke and #2 (asset 7) was the substitute. Evidence (screenshots, video) stays local, not committed.

**What it proved per part**

| Part | Proved on AWS |
|---|---|
| Calin: reassignment engine | The `AFTER_COMMIT` listener on Stefania's `AssetDamagedEvent` runs with `app.messaging.sqs.enabled=false` (SQS stays off) and moves the booking with the same-model strategy |
| Stefania: incident | HIGH report takes the unit out of use; LOW does not (only HIGH/CRITICAL do) |
| Liviu: live toasts (SSE) | The toast reaches an open tab through CloudFront. The 30 Nov automated run missed it ("live toast shown: false"); today it showed. Not reproduced and the 30 Nov root cause was not investigated; Liviu's #452 has freed dead streams since |
| Matei: S3 / CloudFront / deploy | Photo upload and download through S3 work (first check on AWS); CloudFront serves page, API and SSE; deployed build is current `main` |
| Time zones | EC2 runs in UTC, yet all times show Bucharest, thanks to the shared `Clock` bean |

**Problem found and workaround.** `cleanup.mjs` (the UI cleanup script) printed "cancelled Fluke bookings: 0" and left the moved booking #6 `CONFIRMED`. Probably it reads only the first page or not the Active tab; not confirmed. Workaround: `POST /api/v1/reservations/6/cancel` (200). Before a run on Mon 7 Dec: check My reservations or cancel by API.

**Not covered**

| Item | Why | Next |
|---|---|---|
| SES e-mail to the demo student | Was not checked during the run | Received in the demo inbox afterwards (confirmed 6 Dec) |
| Two-tab / idle-tab toast check (#468 P2-10) | Not part of this run | Dropped (Matei, 6 Dec) |

**Follow-ups posted.** #471 (results table), #469 (Calin's P2-2: AWS flow and Bucharest times), #468 (P2-10 half done).

**Testing.** This is a manual rehearsal, no code changed in the repo (docs only). Results above are from the run itself.
