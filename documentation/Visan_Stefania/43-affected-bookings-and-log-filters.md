# Affected Bookings, Reassignment Log Filters and the Bookings Link (Vișan Ștefania)

**Role:** Member 4 (incidents, user admin, reassignment log view)
**Date:** 2026-12-06
**Files:** `frontend/src/components/AffectedBookingsCard.tsx` (new), `frontend/src/api/reassignments.ts`, `frontend/src/api/reassignments.test.ts` (new), `frontend/src/pages/IncidentDetailsPage.tsx`, `frontend/src/pages/ReassignmentLogPage.tsx`, `frontend/src/pages/AdminUsersPage.tsx`, `docs/status-notes/Visan_Stefania/feat-frontend-affected-bookings-and-log-filters.md`, this folder's README
**PR:** #524 (Refs #467; 5 Dec Impeccable critique, findings F40, F41 and the rest of F23)

---

## Part 1: In simple terms

The app's main feature is that when a piece of equipment breaks, the students who booked it are moved to another unit (or told their booking is cancelled). Admins could not easily see who that happened to.

- **Incident details** now has an **"Affected bookings"** box for admins: which bookings this report moved or cancelled, whose they were, from which unit to which, and when.
- **Reassignment log** has a **Student** column and a filter **All / Moved / Cancelled**, so "who lost a booking?" is one click. The booking number and the student's name open the Reservations desk showing only that student's bookings.
- **Users** has a **"Bookings"** button next to "Reports", which opens the same desk view for that person.

These needed two things from teammates, now on `main`: Calin's filters and owner id on the reassignment log endpoint (#520) and Matei's desk that opens filtered by `?userId=` (#518).

---

## Part 2: Technical details

| Piece | What it does |
|---|---|
| `reassignmentLogQuery(page, size, { incidentId, outcome })` | builds the query of `GET /api/v1/admin/reassignments`; empty filters are left out, so "All" sends no `outcome` (3 Vitest tests) |
| `ReassignmentLog.userId` | the booking owner from #520 (`null` if the booking no longer exists) |
| `AffectedBookingsCard` | admin only (the endpoint is under `/api/v1/admin`): `incidentId` filter, up to 50 rows (a "See the reassignment log" link if there are more), asset and student names looked up like on the log page; `refreshKey={incident.status}` asks again after Start repair / Resolve / Reject, because a Low/Medium report moves bookings only when the repair starts |
| `ReassignmentLogPage` | `SegmentedControl` All / Moved / Cancelled (resets to page 0), Student column with the name from `fetchAdminUser` (cached), booking and student link to `/admin/reservations?userId=N` (no page exists for one booking); empty text per filter |
| `AdminUsersPage` | subtle grey "Bookings" link button next to "Reports" |

Colour and date rules: badges keep their colour names (green Moved, red Cancelled), dates through `formatDateTime`, no hex values.

**Checked:** `npm run lint`, `npx tsc -b`, `npm test` (77), `npm run build`. In the browser against a backend with #520 and #518: the log shows students and links to `/admin/reservations?userId=N`, "Cancelled" shows its empty text, Incident #1 lists the two bookings it moved, a student opening the same incident sees no card, Users has the "Bookings" links. No page wider than 390 px on a phone. axe-core (WCAG 2.0–2.2 A/AA), light and dark, on the log, Incident details and Users: only the `NotificationBell` `aria-allowed-attr` finding (Liviu's).
