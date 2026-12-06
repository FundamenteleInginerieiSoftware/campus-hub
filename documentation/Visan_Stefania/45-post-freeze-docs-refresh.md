# Post-Freeze Refresh of My Report Chapter and the Incident Module Doc (Vișan Ștefania)

**Role:** Member 4 (incidents, user admin, frontend lead)
**Date:** 2026-12-06
**Files:** `docs/report/incidents-and-frontend.md`, `docs/modules/incident.md`, `docs/status-notes/Visan_Stefania/docs-incident-frontend-post-freeze-refresh.md`, this folder's README
**PR:** #537 (Refs #467)

---

## Part 1: In simple terms

My chapter of the final report and the short guide to the incident module were written on 3–4 Dec. Since then about fifteen of my PRs were merged: the queue now shows the most urgent problems first, admins see which bookings a report moved, students can say whether returned equipment worked, the app has one look in dark mode and one date format, and more. The teammates refreshed their documents the same day (feature freeze is on 7 Dec); this does the same for mine, so the report says what the code really does.

Only documentation changes; no code.

---

## Part 2: Technical details

| Document | What was added or corrected |
|---|---|
| `docs/report/incidents-and-frontend.md` | state of the code (6 Dec, after M2); business rules: queue order (`IncidentSpecifications.mostUrgentFirst`) and `reporterId` filter (#514); photo upload outside the DB transaction (#493); "Was it working?" and the complaints column (#490), `*` under 10 h (#505); shared frontend: `theme.ts`/`theme.css` colour rules (#473, #504, #519), `format/dates.ts` (#519), phone menu and role-safe login landing (#505), bell (#489); my pages: Affected bookings, log Student column and Outcome filter, Users Reports / Bookings (#514, #524); the 5 Dec design review; Vitest in CI (#491); test counts recounted on `main` (6 Dec); "what I would do differently" no longer says there is no Vitest |
| `docs/modules/incident.md` | Public API (`AssetDamagedEvent`, published on a High/Critical report and on Start repair of a Low/Medium one), the admin queue section (order, `reporterId`, the Affected bookings card), and a How to test section (AGENTS §6 asks for purpose, public API and how to test) |

**Second pass (Matei's 5–6 Dec notes on #467):**

| Document | Change |
|---|---|
| `docs/modules/frontend.md` | Routes table rebuilt from `App.tsx` (9 → 21 rows: every page, with `?userId=` / `?reporterId=` / `?assetId=`), the bell and toasts, `canReturnTo`; the old note for Liviu about embedding `CalendarBookingView` removed (done long ago) |
| `docs/api-contract.md` | 400 `MALFORMED_REQUEST` (unreadable JSON, `GlobalExceptionHandler.handleMalformedRequest`) on `POST /incidents`, resolve, reject and return-feedback; 400 `INVALID_PARAMETER` (`MethodArgumentTypeMismatchException`) on `GET /admin/reliability?days=abc`; the disable row now says it raises `token_version` and cancels unused reset links (#509) |
| `docs/testing/e2e-checklist.md` | the obsolete "#440/#441 not on main" note removed; new section 5b with checks N1–N8 for #409, #411, #432, #403, #404, #514, #524 and the phone menu (#505) |
| `docs/demo-script.md` | rehearsal line: 3 Dec, Matei's 6 Dec M2 run on AWS, the second full rehearsal with the break-it drill by Fri 11 Dec |
| `docs/report/incidents-and-frontend.md` | "RO/EN still open" replaced by the 24 Nov decision (switch stays local to Projects); #492 (user-admin Swagger errors) and #500 / #502 (photo review follow-ups) named |

**Checked:** every class, method, endpoint and PR number named in the two files exists on `main` (6 Dec); test counts are the `@Test`/`@ParameterizedTest` methods per class on `main`, and the Vitest total (80 tests, 13 files) is what `npm test` prints.
