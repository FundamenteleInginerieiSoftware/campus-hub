# Demo script: the M2 chain (#405)

**Owner:** Stefania (leads the demo). **AWS:** Matei. **Rehearsals:** Thu 3 Dec on AWS, then a second one before the teacher demo (Mon 7 Dec).
**Length:** ~8 minutes for the chain, then questions.

One story, two browsers, every module on screen: a student books, the equipment breaks while another booking is coming up, the engine moves that booking by itself, the student is told, and the admin can see what happened and why.

> **Depends on PRs that are not on `main` yet** (29–30 Nov). Re-check before each rehearsal and drop or adapt the step if its PR did not land:
> desk **Report damage** (#415, Matei) · reporter notified on resolve (#420, Stefania) · report linked to the check-out (#394, Stefania) · phone photo shrink + **Take photo** (#419, Stefania) · My reservations refreshing by itself on a notification (#398, Calin). Until #398 lands, the student presses **F5** in step 6.

---

## 0. Roles and screens

| Who | Browser | Account | Starts on |
|---|---|---|---|
| **Presenter** (Stefania) | Window A, normal | `student1` (AWS: the demo student from `infra/scripts/demo-data.sh`, #414) | My reservations |
| **Desk** (a teammate, or Stefania switching) | Window B, private (Ctrl+Shift+N) | `admin` | Reservations desk |
| Backup | phone on the same app URL | `student1` | Pickup pass |

Put A on the left half of the projector and B on the right (Win+←, Win+→). Zoom both to 110 %.

**Assets used** (local seed names; on AWS use any model with at least two units from the demo-data script):
- **Unit 1:** Rigol DS1054Z Digital Oscilloscope 1 — it will "break".
- **Unit 2:** Rigol DS1054Z Digital Oscilloscope 2 — same model, free: the substitute the engine should pick.

---

## 1. Prepare (15–30 min before, not in front of the audience)

| # | Do | Check |
|---|---|---|
| P1 | AWS: Matei resumes EC2 + RDS, deploys the latest `main`, runs `demo-data.sh`. Local: `bootRun` + `npm run dev` on a fresh DB | `/actuator/health` is `UP`; both accounts log in |
| P2 | As `student1`, on Unit 1, book **booking A**: the next half-hour slot (e.g. at 14:20 book 14:30–15:30) | My reservations shows it `CONFIRMED` |
| P3 | As `student1`, on Unit 1, book **booking B**: a slot later today or tomorrow (e.g. 16:00–17:00). Leave Unit 2 free at that time | Two upcoming bookings on Unit 1. (Max 2 active bookings per student, so book nothing else) |
| P4 | Optional, for the Equipment health step: report **two LOW** incidents on Unit 1 and resolve both as admin | Equipment health lists Unit 1 as WATCH |
| P5 | From 15 min before the start of booking A, as admin on the Reservations desk: **Check out** booking A | Booking A is `CHECKED_OUT` (the window is −15 / +30 min around the start) |
| P6 | Close every other tab; log both windows in; open the start pages from §0 | No old toasts on screen |

Booking rules to remember if something is refused: Mon–Fri 08:00–20:00 campus time, half-hour marks, 30 min to 4 h, at most 14 days ahead, at most 2 active bookings.

---

## 2. The chain

| # | Window | Click | What the audience should see | Say (one line) |
|---|---|---|---|---|
| 1 | A | My reservations | Booking A `CHECKED_OUT` on Unit 1, booking B `CONFIRMED` on Unit 1 later | "I have this oscilloscope right now, and I booked it again for this afternoon." |
| 2 | B | Reservations desk → row of booking A → **Report damage** | The Report a problem form opens with Unit 1 already chosen | "The student brings it back to the desk: the screen is cracked." |
| 3 | B | Description "Display cracked", severity **High**, **Take photo** / **Choose file** a photo, **Report** | Green notice "Incident #N reported", equipment out of use | "High takes the unit out of use at once. A phone photo is shrunk before upload, so it never hits the 5 MB limit." |
| 4 | — | (nothing, wait ~2 s) | — | "The report is saved first. Only after the commit an event goes out, and the reassignment engine reacts to it: Observer pattern." |
| 5 | A | A toast appears: "Your reservation #B has been reassigned to asset Rigol DS1054Z Digital Oscilloscope 2 due to equipment maintenance." | The student did nothing | "Nobody called me: the engine found a free unit of the same model. That's the Strategy pattern: same model first, then same category, else cancel." |
| 6 | A | My reservations (F5 until #398) | Booking B now on **Unit 2**, with the badge "Moved from Rigol … 1" | "Same time, different unit, and the booking stays confirmed." |
| 7 | B | Incident queue → the new incident `#` → Incident details | Description, photo, history, "Booking: Reported during booking #A" | "The report knows which booking it came from." |
| 8 | B | Reservations desk → booking A → **Return** | Booking A `RETURNED` | "The broken unit can still be handed back." |
| 9 | B | Reassignment log | A row: booking B, Unit 1 → Unit 2, incident #N, strategy | "Every automatic move is logged with its reason." |
| 10 | B | Equipment health (`/admin/reliability`) | Unit 1 at the top (INSPECT if P4 was done: 3rd failure) | "Failures per 100 hours of real use, compared with its twins. This one keeps breaking." |
| 11 | B | Incident details → **Resolve**, note "Replaced the display" | Incident `RESOLVED`, Unit 1 available again | — |
| 12 | A | Toast: "Your problem report #N was resolved… Admin note: Replaced the display" | | "And the student hears how it ended." (only if the reporter is the student: report from A in a rehearsal variant, see §4) |

Step 12 note: in this script the **admin** reported the damage (desk), and an admin closing their own report is not notified (#420). To show the student toast, use the variant in §4, or say "if the student had reported it, they would get this" and skip.

---

## 3. If something goes wrong

| Symptom | Likely cause | Plan B |
|---|---|---|
| Booking in P2/P3 refused | outside 08–20 / weekend / not on :00 or :30 / limit of 2 | read the error text, pick another slot |
| **Check out** greyed out in P5 | more than 15 min before the start | wait, or book a slot that starts sooner |
| No toast in step 5 | live stream dropped (Wi-Fi, CloudFront idle) | F5 in window A; the move itself is in My reservations and the Reassignment log anyway |
| Booking B **cancelled** instead of moved | Unit 2 was not free at that time | show the "Force-cancelled by engine" badge: "no substitute, so the engine cancels and says why"; fix the prep next time |
| Photo upload fails | very large or HEIC file from an old phone | skip the photo: the report works without one |
| 429 on login | rate limit (#388): too many logins from one network | wait one minute; don't log in and out during the demo |
| Page shows "Cannot reach the server" | backend restarting / AWS paused | **Try again** after 30 s; last resort: the local run on the laptop, then the backup video |

Keep the **backup video** of a full run (recorded after the first rehearsal) open in a tab.

---

## 4. Variants for questions

- **The student reports it** (shows #394 and #420 from the student side): in window A, My reservations → booking A → the yellow report button (opens `/incidents?assetId=…`) → High. The incident says "Reported during booking #A". After the admin resolves it, window A gets the "was resolved" toast.
- **Another student reports someone else's item:** log in as `student2`, report Unit 1 → the incident is **not** linked (booking ids of other students stay private).
- **No substitute:** book Unit 2 at the same time as booking B before step 3 → booking B is force-cancelled with "cancelled due to equipment failure (incident #N)".
- **Dry run:** Maintenance simulator on Unit 1 shows which bookings *would* move, without changing anything (Calin, #58).

---

## 5. Who answers what

| Topic | Who |
|---|---|
| Incidents, photo, notifications to the reporter, Equipment health, frontend | Stefania |
| Bookings, the reassignment engine, strategies, waitlist, simulator | Calin |
| Catalog, audit log, live notifications (SSE), storage | Liviu |
| Login, security, rate limit, AWS, deploy, e-mails | Matei |

After each rehearsal: write what broke in the table of §3 and fix the prep, not the code, unless it is a real bug (bug fixes may land after the freeze).
