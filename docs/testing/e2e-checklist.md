# Manual end-to-end checklist

**Owner:** Stefania (W10, `docs/whats-left.md` §7). **Run it:** before each demo rehearsal and before the defense, once locally on a fresh database and once on AWS.
**What it adds to the automated tests:** `DemoFlowIT` and the ITs check the API; this list checks what only a person in a browser sees (pages, buttons, toasts, error texts, phone camera).

## How to use it

1. Copy this file's tables into the rehearsal notes (or print it) and tick **Local** / **AWS** as you go.
2. Local: fresh database (AGENTS §10 "Reset local DB"), `bootRun` + `npm run dev`, <http://localhost:5173>. Accounts `student1@campus.test`, `student2@campus.test`, `admin@campus.test`, password `password`.
3. AWS: the CloudFront URL, the demo student from `infra/scripts/demo-data.sh` and the admin from SSM (ask Matei).
4. Something fails: write the ID, the screen and the error text in the **Found** table at the end, then open an issue. Booking rules to remember: Mon–Fri 08:00–20:00 campus time, half-hour marks, 30 min to 4 h, at most 14 days ahead, at most 2 active bookings.

Two browser windows help: **A** normal (student), **B** private (admin).

---

## 1. Account and login

| ID | Steps | Expected | Local | AWS |
|---|---|---|---|---|
| A1 | `/register` with a new e-mail, name, password `short` | "At least 8 characters." under the field, nothing sent | ☐ | ☐ |
| A2 | Register with a valid password | Logged in, lands on Catalog | ☐ | ☐ |
| A3 | Log out, log in with a wrong password | Red error, still on Login | ☐ | ☐ |
| A4 | Open `/incidents?assetId=1` while logged out, then log in | Lands on that address with `?assetId=1` kept (#421) | ☐ | ☐ |
| A5 | Login → **Forgot password?** → your e-mail → Send | "Check your e-mail" message (same message for an unknown e-mail) | ☐ | ☐ |
| A6 | Open the reset link (local: backend log line `Password reset link for ...`; AWS: the e-mail) → new password | Can log in with the new password; the old one fails | ☐ | ☐ |
| A7 | Open the same reset link again | "invalid, expired or already used" | ☐ | ☐ |
| A8 | Click the name card at the bottom of the side menu | My account page: name, e-mail, role, member since (#431) | ☐ | ☐ |
| A9 | My account → change the name → **Save name** | Green notice; side menu shows the new name at once; still there after F5 | ☐ | ☐ |
| A10 | My account → Password: wrong current password | "Your current password is wrong." | ☐ | ☐ |
| A11 | My account → Password: valid change | Green notice, still logged in (#425); a second browser logged in before gets sent to Login on its next click (#422) | ☐ | ☐ |
| A12 | My account → turn **E-mail notifications** off, F5 | Still off; turn it back on | ☐ | ☐ |
| A13 | Theme button in the top bar | Dark / light switch, every page readable | ☐ | ☐ |

## 2. Catalog and booking (student, window A)

| ID | Steps | Expected | Local | AWS |
|---|---|---|---|---|
| B1 | Catalog: search "Rigol", filter by category | List narrows, paging works | ☐ | ☐ |
| B2 | Open an asset → book a free slot | Booking confirmed, shows in My reservations as `CONFIRMED` | ☐ | ☐ |
| B3 | Book the same asset and slot again | Friendly conflict text, no second booking | ☐ | ☐ |
| B4 | Try a third active booking | Limit text (2 active bookings), button disabled with a tooltip | ☐ | ☐ |
| B5 | Book a Saturday, or 07:30, or 15:15 | Refused with the rule in the text | ☐ | ☐ |
| B6 | Taken slot → **Waitlist**, then again | Joined; second time "You are already on the waitlist..." (#428) | ☐ | ☐ |
| B7 | Owner of the slot cancels it | Waitlisted student gets the booking and a toast | ☐ | ☐ |
| B8 | My reservations → **Extend** an active booking | New end time, within the 4 h / 20:00 limits | ☐ | ☐ |
| B9 | My reservations → **Transfer** to `student2`, accept as `student2` | Booking moves to `student2` | ☐ | ☐ |
| B10 | Projects → a project → **Reserve all** | One bundle, banner in My reservations | ☐ | ☐ |
| B11 | Today's `CONFIRMED` booking → **Show pickup pass** | QR code and 6-digit code that changes | ☐ | ☐ |
| B12 | Calendar sync → create link | `.ics` link shown once, can be copied | ☐ | ☐ |

## 3. The M2 chain (both windows; the full script is `docs/demo-script.md`)

| ID | Steps | Expected | Local | AWS |
|---|---|---|---|---|
| C1 | Admin, Reservations desk → **To pick up** → **Check out** booking A (−15/+30 min window) | Booking A in **Out now** | ☐ | ☐ |
| C2 | Admin, desk → **Scan student pass** with the student's QR (phone or code) | Desk filtered to that student | ☐ | ☐ |
| C3 | Desk → booking A → **Report damage** → High, photo | "Incident #N reported", asset out of use | ☐ | ☐ |
| C4 | Window A, without doing anything | Toast "Your reservation #B (<slot>) has been moved from … 1 to … 2 (same model substitute) …" (bottom right, 8 s; #449) | ☐ | ☐ |
| C5 | Window A → My reservations (updates by itself, #444) | Booking B on the twin unit, badge "Moved from ..." | ☐ | ☐ |
| C6 | Admin → Incident queue → `#N` | Incident details: photo, history, "Reported during booking #A" | ☐ | ☐ |
| C7 | Admin → Reassignment log | Row: booking B, Unit 1 → Unit 2, incident #N | ☐ | ☐ |
| C8 | Desk → **Out now** → **Return** booking A | Green "returned" banner, row leaves Out now | ☐ | ☐ |
| C9 | Incident details → **Resolve** with a note | `RESOLVED`; the asset is bookable again | ☐ | ☐ |
| C10 | No substitute: block every other oscilloscope at B's time, then report | Booking B "Force-cancelled by engine", tooltip "Equipment failure, incident #N"; toast "… has been cancelled due to equipment failure (incident #N); no substitute was available." | ☐ | ☐ |
| C11 | AWS only: the student's inbox | E-mails for the move and the resolve (address verified in SES) | – | ☐ |

## 4. Incidents (student side)

| ID | Steps | Expected | Local | AWS |
|---|---|---|---|---|
| D1 | My reservations → yellow report button on a checked-out booking → Low | Incident linked to that booking; asset still bookable (LOW waits for start repair) | ☐ | ☐ |
| D2 | Report with a phone: **Take photo** | Camera opens; photo uploaded (shrunk under 5 MB, #419) | ☐ | ☐ |
| D3 | Report with **Choose file** of a `.txt` | Refused, friendly text | ☐ | ☐ |
| D4 | A 4th OPEN report as the same student | Limit text (3 OPEN reports) | ☐ | ☐ |
| D5 | Incident details while OPEN → replace photo | New photo shows | ☐ | ☐ |
| D6 | Admin rejects the report | Student gets the "was rejected" toast with the admin note | ☐ | ☐ |
| D7 | `student2` opens `/incidents/<id of student1's report>` | "not found" (no leak of others' reports) | ☐ | ☐ |

## 5. Admin pages (window B)

| ID | Steps | Expected | Local | AWS |
|---|---|---|---|---|
| E1 | Incident queue → filter by status | List changes; `#` opens details | ☐ | ☐ |
| E2 | LOW incident → **Start repair** | Asset under maintenance now, its bookings move (same as High) | ☐ | ☐ |
| E3 | Equipment health → 90 / 180 / 365 days | Units with failures, INSPECT/WATCH badges, "How is this calculated?" | ☐ | ☐ |
| E4 | Inventory → add an asset, edit it, retire it | Changes in the catalog; retired asset hidden from students; its bookings moved | ☐ | ☐ |
| E5 | Users → disable `student2` | `student2`'s open tab is sent to Login on the next click; their upcoming bookings cancelled | ☐ | ☐ |
| E6 | Users → disable yourself / demote the last admin | Refused with a friendly text (codes `CANNOT_MODIFY_SELF` / `LAST_ADMIN_REQUIRED`) | ☐ | ☐ |
| E7 | Audit log → filter by action | Rows for the actions above | ☐ | ☐ |
| E8 | Maintenance simulator → Unit 1 | Which bookings would move, nothing changed | ☐ | ☐ |
| E9 | As a student, open `/admin/users` | Sent back to the start page (`RequireAdmin`) | ☐ | ☐ |

## 5b. Added since 4 Dec

| ID | Steps | Expected | Local | AWS |
|---|---|---|---|---|
| N1 | Desk: check out and return a booking of `student1`; as `student1`, My reservations → **Past** → thumbs down, a note, **Send** (#409) | "Thanks" shown instead of the buttons; Equipment health counts one complaint for that unit | ☐ | ☐ |
| N2 | Any page after login → the bell in the top bar (#411) | Unread count on the bell; the list opens; **Mark all read** clears the count | ☐ | ☐ |
| N3 | Incident queue → **Contact** on a report (or Contact on a desk row), send a message (#432) | The student gets a live toast and the message in the bell | ☐ | ☐ |
| N4 | As admin, asset details → **Print label** (#403) | A label with the asset's QR code opens and prints | ☐ | ☐ |
| N5 | Catalog → **Free in this slot**: pick a weekday and a time (#404) | Only units free in that slot can be shown, with a count | ☐ | ☐ |
| N6 | Incident queue → Open tab with a Low and a High report (#514) | High above Low; Users → **Reports** on a student shows only their reports with a banner | ☐ | ☐ |
| N7 | Incident details of a High report that moved a booking, as admin (#524) | **Affected bookings** lists it; Reassignment log → **Cancelled** filter and Student column work; Users → **Bookings** opens the desk filtered | ☐ | ☐ |
| N8 | Phone width: open the side menu, press the X (or Escape) (#505) | The menu closes and focus returns to the menu button | ☐ | ☐ |

## 6. Robustness

| ID | Steps | Expected | Local | AWS |
|---|---|---|---|---|
| F1 | Stop the backend, reload a page | "Cannot reach the server" + **Try again**; works after restart without logging in again | ☐ | – |
| F2 | 11 wrong logins in a minute | 429 text "Too many attempts..." | ☐ | ☐ |
| F3 | Phone width (375 px): Catalog, My reservations, Report form, side menu (burger) | Usable, no sideways scroll | ☐ | ☐ |
| F4 | Unknown address `/nope` | Not-found page with a way back | ☐ | ☐ |

---

## Found

| Date | ID | Where (local / AWS) | What happened | Issue |
|---|---|---|---|---|
| | | | | |
