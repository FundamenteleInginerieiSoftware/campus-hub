# User Manual (Vișan Ștefania)

**Role:** Member 4 (frontend lead; the user manual is my W11 deliverable, `docs/whats-left.md` §8)
**Date:** 2026-12-07
**Files:** `docs/user-manual.md` (new), `docs/screenshots/manual/*.png` (new), `docs/status-notes/Visan_Stefania/docs-user-manual-final.md`, this folder's README
**PR:** #550 (Refs #467 P2-11)

---

## Part 1: In simple terms

The user manual explains the app to the people who use it, without technical words: how to log in, find and book equipment, pick it up and return it, report something broken, and, for the lab staff, how to run the desk, handle reports, manage users and equipment, and read what the system did by itself. A table at the end says what to do when an error message appears.

It started from my 3 Dec draft and was brought up to date with everything merged until the feature freeze (the bell, "Was it working?", Book again, the phone layouts, the urgent-first queue, Affected bookings, the reassignment log filters, the shared labels and dates).

---

## Part 2: Technical details

| Section | Content |
|---|---|
| 1. Getting started | addresses and test accounts, register / login / forgot password, the screen (menu, bell, live cards, phone menu), notifications, My account |
| 2. For students | catalog + Free in this slot, booking calendar (desktop and phone) and the booking rules, waitlist, Projects, My reservations (buttons and badges, Was it working?), pickup and return windows, reporting a problem (severity table, photo), My incidents |
| 3. For admins | Reservations desk (scan, check out, return, Report damage, Contact), incident queue and details (Start repair / Resolve / Reject, Affected bookings), Reassignment log / simulator / Equipment health / Audit log, Inventory, Users |
| 4. When something goes wrong | the user-visible error texts and what to do |

Every button and label named in the manual was checked against the code on `main` (7 Dec): e.g. "Hold this slot for 1 minute" / "Release", "Confirm booking" / "Confirm reservation", "Auto-cancelled", "Only free", "Show all students". Rules (hours, lengths, limits, pickup window) are the ones in `docs/api-contract.md` and `bookingRules.ts`. Screenshots: light mode, desktop at 100 % zoom, phone at 390 px (DevTools), taken on a local run with seed data plus one booking moved by a High report.
