# Demo script: the M2 chain (#405)

**Owner:** Stefania (leads the demo). **AWS:** Matei. **Rehearsals:** Thu 3 Dec on AWS; Sun 6 Dec Matei ran the M2 chain on AWS before the `v0.2.0` tag (`documentation/Necula_Matei/112-aws-rehearsal-6-dec.md`); the second full rehearsal, with the break-it drill, by Fri 11 Dec.
**Length:** ~8 minutes for the chain, then questions.

One story, two browsers, every module on screen: a student books, the equipment breaks while another booking is coming up, the engine moves that booking by itself, the student is told, and the admin can see what happened and why.

> **On `main`:** desk **Report damage** (#415, Matei) · reporter notified on resolve (#420) · report linked to the check-out (#426, Closes #394) · phone photo shrink + **Take photo** (#419) · tab stays logged in after a password change (#425) · My reservations refreshes by itself on a notification (#444, Calin) · move/cancel toasts name the slot, both units and the strategy (#449, Calin) · dead live streams freed at once, so reloads no longer lose toasts (#452, Liviu).

---

## 0. Roles and screens

| Who | Browser | Account | Starts on |
|---|---|---|---|
| **Presenter** (Stefania) | Window A, normal | `student1` (AWS: the demo student from `infra/scripts/demo-data.sh`, #414) | My reservations |
| **Desk** (a teammate, or Stefania switching) | Window B, private (Ctrl+Shift+N) | `admin` | Reservations desk |
| Backup | phone on the same app URL | `student1` | Pickup pass |

Put A on the left half of the projector and B on the right (Win+←, Win+→). Zoom both to 110 %.

**Assets used** (same names and serials locally, from `CatalogSeeder`, and on AWS, from `infra/scripts/demo-data.sh`):
- **Unit 1:** Rigol DS1054Z Digital Oscilloscope 1 (`RIGOL-DS1054Z-001`, A101): it will "break".
- **Unit 2:** Rigol DS1054Z Digital Oscilloscope 2 (`RIGOL-DS1054Z-002`, A101): same model, free, the substitute the engine should pick.
- Also in the same category: Rigol 3 (`-003`, B204) and Keysight DSOX1204G 1 and 2 (A101). They matter only for the "No substitute" variant (§4).

---

## 1. Prepare (15–30 min before, not in front of the audience)

| # | Do | Check |
|---|---|---|
| P1 | AWS: Matei resumes **RDS first, then EC2** (`docs/runbook.md` §3; the other way round Spring Boot fails at startup), deploys the latest `main`, runs `demo-data.sh`. The demo student's e-mail (`DEMO_STUDENT_EMAIL`) must be verified in SES `eu-central-1` (sandbox, runbook §7), or no e-mail arrives. Local: `bootRun` + `npm run dev` on a fresh DB | `/actuator/health` is `UP`; both accounts log in |
| P1b | **Local only:** `ReservationSeeder` already gives `student1` one booking on Unit 1 (next weekday 10:00–12:00) and `student2` one (14:00–16:00). As `student1`, **cancel** the seeded booking in My reservations, or P3 hits the limit of 2 (`RESERVATION_LIMIT_REACHED`). Avoid next weekday 14:00–16:00 on Unit 1 | My reservations is empty |
| P2 | As `student1`, on Unit 1, book **booking A**: the next half-hour slot (e.g. at 14:20 book 14:30–15:30). AWS: `infra/scripts/demo-prep.sh prep` books A and B (P2 + P3) and checks A out when its window is open (P5); `demo-prep.sh check` says READY or what is missing (Matei, runbook §3) — or use the interactive browser cockpit (`node infra/scripts/demo-cockpit.mjs`, or `--local` locally) | My reservations shows it `CONFIRMED` |
| P3 | As `student1`, on Unit 1, book **booking B**: a slot later today or tomorrow (e.g. 16:00–17:00). Leave Unit 2 free at that time | Two upcoming bookings on Unit 1. (Max 2 active bookings per student, so book nothing else) |
| P4 | Optional, for the Equipment health step: report **two LOW** incidents on Unit 1 and resolve both as admin | Equipment health lists Unit 1 as WATCH |
| P5 | From 15 min before the start of booking A, as admin on the Reservations desk (opens on the **To pick up** tab): **Check out** booking A. Or `infra/scripts/demo-prep.sh checkout`, or **Check out now** / **Auto-checkout** in `node infra/scripts/demo-cockpit.mjs` (`--local` locally) | Booking A moves to the **Out now** tab (the window is −15 / +30 min around the start; outside it the button still works but answers "pick-up window closed") |
| P6 | Close every other tab; log both windows in; open the start pages from §0. Open window A once and avoid reloading it right before step 3 (general demo hygiene; since #452 a reload no longer blocks the live stream) | No old toasts on screen |

Booking rules to remember if something is refused: Mon–Fri 08:00–20:00 campus time, half-hour marks, 30 min to 4 h, at most 14 days ahead, at most 2 active bookings.

---

## 2. The chain

| # | Window | Click | What the audience should see | Say (one line) |
|---|---|---|---|---|
| 1 | A | My reservations | Booking A `CHECKED_OUT` on Unit 1, booking B `CONFIRMED` on Unit 1 later | "I have this oscilloscope right now, and I booked it again for this afternoon." |
| 2 | B | Reservations desk → **Out now** tab → row of booking A → **Report damage** | The Report a problem form opens with Unit 1 already chosen | "The student brings it back to the desk: the screen is cracked." |
| 3 | B | Description "Display cracked", severity **High**, **Take photo** / **Choose file** a photo, **Report** | Green notice "Incident #N reported", equipment out of use | "High takes the unit out of use at once. A phone photo is shrunk before upload, so it never hits the 5 MB limit." |
| 4 | — | (nothing, wait ~2 s) | — | "The report is saved first. Only after the commit an event goes out, and the reassignment engine reacts to it: Observer pattern." |
| 5 | A | A toast appears (bottom-right, closes by itself after 8 s, so point to it at once): "Your reservation #B (<day> <start>–<end>) has been moved from Rigol DS1054Z Digital Oscilloscope 1 to Rigol DS1054Z Digital Oscilloscope 2 (same model substitute) due to equipment maintenance." | The student did nothing | "Nobody called me: the engine found a free unit of the same model. That's the Strategy pattern: same model first, then same category, else cancel." |
| 6 | A | My reservations (updates by itself, #444) | Booking B now on **Unit 2**, with the badge "Moved from Rigol … 1" | "Same time, different unit, and the booking stays confirmed." |
| 7 | B | Incident queue → the new incident `#` → Incident details | Description, photo, history, "Booking: Reported during booking #A" | "The report knows which booking it came from." |
| 8 | B | Reservations desk → **Out now** tab → booking A → **Return** | Green banner "Reservation #A returned. The equipment is back at the desk."; the row leaves **Out now** (the desk has no Returned tab) | "The broken unit can still be handed back." |
| 9 | B | Reassignment log | A row: booking B, Unit 1 → Unit 2, incident #N, strategy | "Every automatic move is logged with its reason." |
| 10 | B | Equipment health (`/admin/reliability`) | Unit 1 at the top (INSPECT if P4 was done: 3rd failure) | "Failures per 100 hours of real use, compared with its twins. This one keeps breaking." |
| 11 | B | Incident queue → `#N` → Incident details → **Resolve**, note "Replaced the display" | Incident `RESOLVED`, Unit 1 available again | — |
| 12 | A | Toast: "Your problem report #N was resolved… Admin note: Replaced the display" | | "And the student hears how it ended." (only if the reporter is the student: report from A in a rehearsal variant, see §4) |

Step 12 note: in this script the **admin** reported the damage (desk), and an admin closing their own report is not notified (#420). To show the student toast, use the variant in §4, or say "if the student had reported it, they would get this" and skip.

---

## 3. If something goes wrong

| Symptom | Likely cause | Plan B |
|---|---|---|
| Booking in P2/P3 refused | outside 08–20 / weekend / not on :00 or :30 / limit of 2 | read the error text, pick another slot |
| **Check out** in P5 answers "pick-up window closed" | more than 15 min before the start, or more than 30 min after it | wait, or book a slot that starts sooner |
| No toast in step 5 | live stream dropped (Wi-Fi, CloudFront idle), or the network blipped | reload window A once; on AWS the same message also arrives by **e-mail** (show the inbox); the move itself is in My reservations and the Reassignment log anyway |
| Booking B **cancelled** instead of moved | no free unit of the same model **or** the same category (Oscilloscopes) at that time | show the "Force-cancelled by engine" badge (tooltip "Equipment failure, incident #N"): "no substitute, so the engine cancels and says why"; fix the prep next time |
| Photo upload fails | very large or HEIC file from an old phone | skip the photo: the report works without one |
| 429 on login | rate limit (#388): too many logins from one network | wait one minute; don't log in and out during the demo |
| Page shows "Cannot reach the server" | backend restarting / AWS paused | **Try again** after 30 s; last resort: the local run on the laptop, then the backup video |

Keep the **backup video** of a full run (recorded after the first rehearsal) open in a tab.

---

## 4. Variants for questions

- **The student reports it** (shows #394 and #420 from the student side): in window A, My reservations → booking A → the yellow report button (opens `/incidents?assetId=…`) → High. The incident says "Reported during booking #A". After the admin resolves it, window A gets the "was resolved" toast.
- **Another student reports someone else's item:** log in as `student2` (exists locally; on AWS register it first at `/register`), report Unit 1 → the incident is **not** linked (booking ids of other students stay private).
- **No substitute:** before step 3, as `admin` (not limited to 2 bookings), book **every other oscilloscope** at booking B's time: Rigol 2, Rigol 3, Keysight 1 and Keysight 2. Blocking only Unit 2 is not enough: the engine falls back from the same model to the same category. Booking B is then force-cancelled: the toast and e-mail say "Your reservation #B for Rigol … 1 (<slot>) has been cancelled due to equipment failure (incident #N); no substitute was available.", the badge tooltip says "Equipment failure, incident #N".
- **Dry run:** Maintenance simulator on Unit 1 shows which bookings *would* move, without changing anything (Calin, #58). Its list shows only `AVAILABLE` units, so show it before step 3 or after step 11.

---

## 4b. Reset between runs

- **AWS:** resolve the incident (if step 11 was skipped), return booking A on the desk, cancel the moved booking B in My reservations. Then repeat from P2. Or `infra/scripts/demo-prep.sh reset` (does all three on the 5 demo units only, then checks), then `demo-prep.sh prep` — or click **Reset demo** / **Prepare demo** in `node infra/scripts/demo-cockpit.mjs`.
- **Local:** the same (or `node infra/scripts/demo-cockpit.mjs --local`), or start again from a fresh DB (AGENTS §10, "Reset local DB").

---

## 5. Who answers what

| Topic | Who |
|---|---|
| Incidents, photo, notifications to the reporter, Equipment health, frontend | Stefania |
| Bookings, the reassignment engine, strategies, waitlist, simulator | Calin |
| Catalog, audit log, live notifications (SSE), storage | Liviu |
| Login, security, rate limit, AWS, deploy, e-mails | Matei |

After each rehearsal: write what broke in the table of §3 and fix the prep, not the code, unless it is a real bug (bug fixes may land after the freeze).
