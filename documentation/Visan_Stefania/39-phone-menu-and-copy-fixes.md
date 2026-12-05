# Phone Menu, Queue Status, Login Landing and Copy Fixes (Vișan Ștefania)

**Role:** Member 4 (frontend lead, layout, incident and user admin pages)
**Date:** 2026-12-05
**Files:** `frontend/src/layout/AppLayout.tsx`, `frontend/src/layout/navigation.ts`, `frontend/src/layout/navigation.test.ts` (new), `frontend/src/pages/LoginPage.tsx`, `frontend/src/pages/RegisterPage.tsx`, `frontend/src/pages/IncidentQueuePage.tsx`, `frontend/src/pages/AdminReliabilityPage.tsx`, `frontend/src/pages/AdminUsersPage.tsx`, `docs/status-notes/Visan_Stefania/fix-frontend-phone-menu-and-copy.md`, this folder's README
**PR:** #505 (Refs #467; 5 Dec Impeccable critique, findings F1, F12, F17, F25, F27, F28, F29, F46)

---

## Part 1: In simple terms

The 5 Dec design review found small things on my pages that made the app harder to use, mostly on a phone. This PR fixes the first batch:

- **Phone menu:** once the side menu was open on a phone, it covered the whole screen and there was no way to close it except picking a page. Now it has an **X** button at the top, and **Escape** closes it too.
- **Incident queue:** on the "Open" tab every row said "Open" again, in a column so narrow the badge was cut to "OP…". The Status column now shows only on the "All" tab, where it tells the rows apart, and its badge is never cut.
- **Equipment health:** the table was wider than its card at 1280 px because of the long "Why" text. The text now wraps. A unit used for less than 10 hours gets a `*` next to its "Per 100 h" number, explained under the table, because a few hours of use make that number jump.
- **Login and Register:** an empty field now shows our own message under it ("Enter your university email.") instead of the browser's pop-up, which looked different in every browser.
- **Login landing:** an admin who logged in after a student's expired page (for example `/reservations`) landed on a student page. Now each role lands only on pages it has, otherwise on its home: the Reservations desk for admins, the Catalog for students.
- **Disable user:** the confirmation now says the cancelled bookings do not come back when the account is enabled again.

---

## Part 2: Technical details

| Finding | Where | Change |
|---|---|---|
| F1 | `AppLayout.tsx` | `CloseButton` (`hiddenFrom="sm"`, `aria-label="Close menu"`) in the menu header; an effect on `menuOpen` moves focus to it, listens for `Escape`, and gives focus back to the burger when the menu closes |
| F17 | `IncidentQueuePage.tsx` | Status column added only when `filter === 'ALL'`; badge `minWidth: max-content`, so the table squeezes the text columns instead of the badge |
| F28 | `AdminReliabilityPage.tsx` | "Why" text `miw={160} maw="32ch"`, so it wraps and the table fits its card at 1280 px |
| F29, F46 | `AdminReliabilityPage.tsx` | `*` after "Per 100 h" when `usageHours < 10`; header "Complaints / 100 h"; legend `maw="70ch"` with one sentence on the `*` |
| F12 | `LoginPage.tsx`, `RegisterPage.tsx` | `noValidate` on the form; empty fields set our own `error` on the input, so Mantine shows it under the field and links it with `aria-describedby` |
| F25 | `navigation.ts`, `LoginPage.tsx` | `homeFor(role)` and `canReturnTo(role, path)`: a student never returns to `/admin*`; an admin never returns to `/incidents` (My incidents), `/reservations`, `/pickup-pass` or `/calendar-sync`. The login page redirects with `<Navigate>` once the user is known, so `navigate(from)` after submit is gone |
| F27 | `AdminUsersPage.tsx` | Disable confirmation ends with "You can enable the account again later, but the cancelled bookings do not come back." |

**Why `canReturnTo` checks the role:** `ProtectedRoute` would bounce the admin away from a student page anyway, but to the wrong place and after a flash of the wrong page. Deciding on the login page keeps #392 (return to the page you asked for, query string included) for every page the role really has.

**Tests:** `navigation.test.ts` (3 Vitest tests: each role's home, saved pages kept with their query string, other role's pages dropped). Checked in the browser: X and Escape at 375 px (focus goes to X, then back to the burger), Status only on "All" with full badges, Equipment health table 1003/1003 px at 1280, empty login errors, admin lands on `/admin/reservations` after a saved `/reservations`. axe-core (WCAG 2.0–2.2 A/AA) on /admin/incidents, /admin/reliability, /admin/users in light and dark: only the `NotificationBell` `aria-allowed-attr` finding, already in Liviu's section of `docs/design-review-2026-12-05.md`.
