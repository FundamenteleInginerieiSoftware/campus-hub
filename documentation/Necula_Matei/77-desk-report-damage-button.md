# "Report damage" button on the Reservations desk (Necula Matei)

**Role:** Member 1, Cloud, Security & Auth
**Date:** 2026-11-29
**Branch / PR:** `feat/frontend-desk-report-damage` (#415)
**See also:** `documentation/Necula_Matei/26-reservations-desk-page.md`, `docs/api-contract.md` (incidents), `docs/whats-left.md` section 4

---

## Part 1: In simple terms

1. A student brings back a camera with a cracked lens. Until now the admin at the desk had to click "Return", then go to another page, search for the same camera and fill in a problem report.
2. Now every row of the desk has a red **Report damage** button. It opens the same "Report a problem" form students use, with the equipment already chosen. The admin only writes what is wrong, picks how bad it is, and may add a photo.
3. After sending, a green message shows the incident number. If the damage is High or Critical, the camera is taken out of use at once and the system moves other people's bookings of that camera to a similar unit. The list reloads. The move happens a moment later, so one extra click on **Refresh** shows the new unit.

The form is Stefania's and was not changed; the idea of opening it with the equipment pre-selected comes from Calin's "Report a problem" buttons (#226).

---

## Part 2: Technical details

### Files

| File | Change |
|---|---|
| `frontend/src/pages/ReservationsDeskPage.tsx` | `reportAssetId` state, `handleReported`, a "Report damage" button in the Action cell of every row (To pick up, Out now, Overdue), `<ReportIncidentModal initialAssetId=... />` mounted while open |

No backend, API or migration change, no new file.

### Why it works for an admin (checked before building)

| Question | Answer (code) |
|---|---|
| May an admin call `POST /api/v1/incidents`? | Yes: `IncidentController` only needs a logged-in user; `IncidentService.reportIncident(request, reporterId, reporterIsAdmin)` |
| The limit of 3 OPEN reports? | Only for students; `if (!reporterIsAdmin)` skips it (`docs/api-contract.md`: "admins have no limit") |
| `reportedById`? | The admin's own id from the token (we saw `3` for `admin@campus.test`) |
| Photo? | `POST /incidents/{id}/photo` is for "reporter or admin" |

### Design choices

| Choice | Why |
|---|---|
| Button on every row, not only on "Out now" | Damage is also found at pick-up. After "Return" the row leaves the tab, so a Return-only button would be gone when the admin sees the damage |
| Reuse `ReportIncidentModal` (Stefania) | One form, one set of rules (photo checks, severities, error texts). Mounted only while open, so each opening starts empty |
| Message text from `takesOutOfUseAtOnce(severity)` | Same helper as My incidents: HIGH/CRITICAL say "out of use", LOW/MEDIUM say it stays in use until an admin checks |
| `reload()` after success | A HIGH report changes the asset and, via Calin's reassignment engine, the rows |

### Problems and fixes

| Problem | Fix |
|---|---|
| Right after a HIGH report the reload still showed the old unit: the engine's listener runs after the report answered | Not a bug: the message says "press Refresh in a moment"; a click on Refresh showed unit 2 (checked in the browser) |

### How tested

| Check | Result |
|---|---|
| `cd frontend && npm ci && npm run lint && npm run build` | lint clean, build OK |
| Real browser (Vite + backend dev profile on scratch PostgreSQL), admin@campus.test | Desk showed the 2 seeded bookings of the Rigol oscilloscope 1 on 30 Nov; "Report damage" opened the form with that unit pre-selected; HIGH report gave "Incident #1 reported..."; `GET /api/v1/admin/incidents` showed `reportedById` 3, `GET /api/v1/admin/reassignments` showed 2 `REASSIGNED` (unit 1 to unit 2); after Refresh both rows showed "Oscilloscope 2" |
| `cd backend && ./gradlew spotlessCheck --no-daemon` | backend untouched |
