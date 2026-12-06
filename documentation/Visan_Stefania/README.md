# Documentation: Vișan Ștefania

**Member 4:** Incidents, User admin, `CurrentUser`, Frontend lead, CI
**GitHub:** [@m1runa-stefan1a](https://github.com/m1runa-stefan1a)

---

## Overview

My personal engineering notes for the **Campus Equipment & Incident Hub** (FIS course). They feed my section of the report and help me answer defense questions.

Every document has two parts:

1. **Part 1: In simple terms**: what the feature does and why, for non-programmers.
2. **Part 2: Technical details**: files, design choices, transactions, tests.

---

## Documents

| # | Document | Topic | PRs | Key concepts |
|---|---|---|---|---|
| 01 | [`01-current-user.md`](./01-current-user.md) | Who is logged in | #74 | JWT `sub` claim, `ROLE_ADMIN`, never trust ids from the body, 401 instead of 500 |
| 02 | [`02-incident-reporting.md`](./02-incident-reporting.md) | Reporting a broken item | #40 | `IncidentReport` entity, `AssetDamagedEvent` (Observer), asset goes `UNDER_MAINTENANCE`, Flyway table |
| 03 | [`03-frontend-foundation.md`](./03-frontend-foundation.md) | The React app everyone builds on | #84, #85, #86, #111 | Vite + React + TS + Mantine, `apiFetch`, `AuthProvider`, role-based routes, shared components, ADR-002 |
| 04 | [`04-frontend-register-and-auth-fixes.md`](./04-frontend-register-and-auth-fixes.md) | Register page and login robustness | #107, #142, #145 | Register + auto-login, BCrypt 72-byte limit, keep the token when the backend restarts, unique React keys |
| 05 | [`05-incident-triage-and-concurrency.md`](./05-incident-triage-and-concurrency.md) | Admin triage, My incidents, race fixes | #108 | State machine, row lock before the check, retired assets, IDOR 404, paging limits, 85 tests |
| 06 | [`06-incident-severity.md`](./06-incident-severity.md) | Only serious incidents take equipment out of use | #263 (#229) | HIGH/CRITICAL vs LOW/MEDIUM, start repair as confirmation, one "keeps out of use" rule, max 3 open reports |
| 07 | [`07-user-disabled-event.md`](./07-user-disabled-event.md) | Disabling a user frees their bookings | #302 (#229 part 2, with #266) | `UserDisabledEvent`, why not a direct call (module cycle), why the listener runs after the commit (the disable must never fail) |
| 08 | [`08-qr-libraries-and-ci-guards.md`](./08-qr-libraries-and-ci-guards.md) | QR libraries + honest CI steps | Refs #291, #269 | `qrcode.react`, `@yudiel/react-qr-scanner`, React 19 peer ranges, no `hashFiles` guards in `ci.yml` |
| 09 | [`09-admin-users-and-reassignment-log.md`](./09-admin-users-and-reassignment-log.md) | Users and Reassignment log pages | Closes #305, #306 | search + filters, confirm before disable/role change, own row locked, last-admin error from the backend, RETIRED rows without incident |
| 10 | [`10-reliability-calculator.md`](./10-reliability-calculator.md) | Which units keep breaking: the calculation | Refs #291 (PR 1 of 3) | failures per 100 h of use, 10-hour floor, compared with twins of the same model, INSPECT/WATCH, rounding only on published numbers |
| 11 | [`11-reliability-report.md`](./11-reliability-report.md) | The reliability report endpoint | Refs #291 (PR 2 of 3) | `GET /api/v1/admin/reliability`, window from the `Clock`, Calin's used minutes, one catalog lookup per unit, unknown assets skipped, `null` instead of NaN |
| 12 | [`12-equipment-health-page.md`](./12-equipment-health-page.md) | Equipment health page | Refs #291 (PR 3 of 3) | `/admin/reliability`, 90/180/365 window, level badges, `null` shown as "–", no "healthy" message on an error, horizontal scroll on a phone |
| 13 | [`13-incident-details-page.md`](./13-incident-details-page.md) | Incident details page | W7 | `/incidents/:id` for the reporter or an admin, photo inline + replace, history, admin actions, 404 for someone else's incident |
| 14 | [`14-live-toasts-mount.md`](./14-live-toasts-mount.md) | Live notifications on every page | #345 (Refs #290) | `<LiveToasts />` mounted once in `AppLayout`, stream opens after login and closes on logout, StrictMode double mount, why not in `App.tsx` |
| 15 | [`15-photo-cleanup-unknown-outcome.md`](./15-photo-cleanup-unknown-outcome.md) | Photo cleanup when the commit outcome is unknown | #368 (Refs #269 point 4) | `STATUS_UNKNOWN` keeps both files + warning, why not guess, parameterized test over the three outcomes |
| 16 | [`16-frontend-audit-fixes.md`](./16-frontend-audit-fixes.md) | Frontend audit fixes | #369 (Refs #364) | incident details reset with a `key`, computed loading on Users, `apiFetch` extra headers with `Headers`, 13 error texts, failed auto-login → Login page |
| 17 | [`17-has-photo-and-manual-maintenance.md`](./17-has-photo-and-manual-maintenance.md) | `hasPhoto` instead of `photoKey`, manual maintenance decision | #412 (Closes #269, points 3 and 5) | API change + `photoVersion` in the photo panel, why manual maintenance cannot happen today, new `docs/modules/incident.md` |
| 18 | [`18-change-password-ui.md`](./18-change-password-ui.md) | Change password window | #413 (Closes #380) | key button in the side menu, `ChangePasswordModal`, why a wrong current password must be 400 and not 401, shared `passwordProblem`, 3 new error texts |
| 19 | [`19-phone-photos-and-bulk-catalog-read.md`](./19-phone-photos-and-bulk-catalog-read.md) | Phone photos and one catalog query | #419 (Closes #396) | `shrinkPhoto` with a canvas, EXIF orientation, why two buttons instead of `capture`, 5 MB checked after shrinking, `findAssetsByIds` in `ReliabilityService` |
| 20 | [`20-notify-reporter.md`](./20-notify-reporter.md) | The reporter hears how the report ended | #420 (Closes #395) | `notifyUser` after commit, why not before, own report skipped, failure only logged, e-mail opt-out from #416 |
| 21 | [`21-link-report-to-checkout.md`](./21-link-report-to-checkout.md) | A report knows the booking it came from | #426 (Closes #394) | `findCurrentCheckout` after the asset lock, who gets the link and why not another student's booking, the frozen column finally used |
| 22 | [`22-login-redirect-keeps-query.md`](./22-login-redirect-keeps-query.md) | Back to the same page after login | #421 (Closes #392) | `pathname + search` in router state, why it is not an open redirect |
| 23 | [`23-keep-tab-logged-in-after-password-change.md`](./23-keep-tab-logged-in-after-password-change.md) | Staying logged in after a password change | #425 (Refs #422) | saving the token from the 200 answer, still working with 204, why `apiFetch` only clears the token it sent |
| 24 | [`24-email-notifications-switch.md`](./24-email-notifications-switch.md) | E-mail notifications switch | #427 (Closes #408) | gear button, switch saved at once and put back on error, why no Save button, what local testing can and can't show |
| 25 | [`25-missing-error-texts.md`](./25-missing-error-texts.md) | The last missing error texts | #428 (Closes #393) | how the missing codes were found (backend scan + contract table), 17 texts, why some say "reload the page" |
| 26 | [`26-forgot-password-link.md`](./26-forgot-password-link.md) | "Forgot password?" on Login | #440 (Refs #430) | two public routes outside `RequireAuth`, why the `?token=` link must not bounce to Login, `INVALID_RESET_TOKEN` text |
| 27 | [`27-my-account-page.md`](./27-my-account-page.md) | One page for your account | #441 (Closes #431) | the two windows turned into page sections, name saved with a button vs the switch at once, `updateUser` after the `PATCH`, member-since date without time-zone shifts |
| 28 | [`28-theme-contrast-and-fonts.md`](./28-theme-contrast-and-fonts.md) | Readable colours, dark mode by default, our own fonts | #473 (Refs #467) | dimmed grey and `autoContrast` ratios, reduced motion, underlined auth links, `defaultColorScheme="auto"` + no-flash script, self-hosted `@fontsource` fonts |
| 29 | [`29-lazy-routes-headings-landmarks.md`](./29-lazy-routes-headings-landmarks.md) | Faster first load, page titles, keyboard navigation | #474 (Refs #467) | 18 lazy routes + two `Suspense`, one `<h1>` per page, `<main>` on login pages, tab title + focus on navigation + skip link, accessible menu |
| 30 | [`30-accessible-incident-users-components.md`](./30-accessible-incident-users-components.md) | Accessible incident windows, Users page and shared tables | #478 (Refs #467) | photo error alert + AA error red, locked windows, visible full report link and Inspect/Watch legend, full-screen phone windows, named pagination |
| 31 | [`31-contact-reporter-and-notification-bell.md`](./31-contact-reporter-and-notification-bell.md) | Contact the reporter and the notification bell | #489 (Closes #432, Refs #411) | Contact button in the Incident queue with Liviu's `ContactUserModal`; `NotificationBell` mounted in the top bar |
| 32 | [`32-was-it-working-return-feedback.md`](./32-was-it-working-return-feedback.md) | "Was it working?" after a return | #490 (Refs #409) | `return_feedback` table, own-booking/RETURNED/once rules, complaints per 100 h on Equipment health, `ReturnFeedbackPrompt` for Calin to mount |
| 33 | [`33-frontend-tests-with-vitest.md`](./33-frontend-tests-with-vitest.md) | Frontend tests with Vitest | #491 (Refs #397) | `npm test` + CI step, first tests for `photoProblem` and `errorMessage`, how teammates add theirs |
| 34 | [`34-user-admin-swagger-errors-and-coverage.md`](./34-user-admin-swagger-errors-and-coverage.md) | User admin: errors in Swagger and test coverage | #492 (Refs #364, #467) | `@ApiResponses` on the 5 user-admin endpoints; `enabled` search filter tested, package at 100% lines |
| 35 | [`35-photo-upload-outside-the-transaction.md`](./35-photo-upload-outside-the-transaction.md) | Photo upload outside the database transaction | #493 (Refs #364, #467) | `IncidentPhotoService` (no transaction) → store → short `attachStoredPhoto`; who deletes which file on each failure |
| 36 | [`36-review-followups-photo-and-user-admin.md`](./36-review-followups-photo-and-user-admin.md) | Review follow-ups: photo upload and user admin | #500 (Refs #364, #467) | rollback cleanup first, transaction-boundary IT, 4 rollback cases, one-rule user-search tests, contract 400s |
| 37 | [`37-photo-review-nits.md`](./37-photo-review-nits.md) | Photo upload: last review nits | #502 (Refs #467) | exact error per rollback case, unknown case name fails, Javadoc links, boundary IT expects 200 |
| 38 | [`38-dark-mode-colour-rules.md`](./38-dark-mode-colour-rules.md) | Dark mode colour rules | #504 (Refs #467) | navy `dark` palette for every Mantine surface, tinted badges in dark mode, gray chips visible, six team colour rules |
| 39 | [`39-phone-menu-and-copy-fixes.md`](./39-phone-menu-and-copy-fixes.md) | Phone menu, queue status, login landing and copy fixes | #505 (Refs #467) | X + Escape on the phone menu, Status only on "All", Equipment health fits its card, own empty-field errors, role-safe login landing |
| 40 | [`40-incident-queue-urgency-and-reporter-filter.md`](./40-incident-queue-urgency-and-reporter-filter.md) | Incident queue: most urgent first, reports per user | #514 (Refs #467) | Open / In repair sorted Critical to Low then oldest, `reporterId` filter + Users "Reports" link, colour-rule exceptions |
| 41 | [`41-dates-and-badges.md`](./41-dates-and-badges.md) | One date format, sentence-case badges, readable placeholders | #519 (Refs #467) | `src/format/dates.ts`, badge and placeholder theme defaults, gray light / outline chip contrast |
| 42 | [`42-login-test-account-buttons.md`](./42-login-test-account-buttons.md) | Login: test-account buttons | #521 (Refs #467) | light grey buttons with an icon and "Fill" instead of bordered rows that looked like inputs; blue panel kept as it is |
| 43 | [`43-affected-bookings-and-log-filters.md`](./43-affected-bookings-and-log-filters.md) | Affected bookings, reassignment log filters, Bookings link | #524 (Refs #467) | admin card on Incident details, Student column + Outcome filter on the log, desk links via `?userId=` |
| 44 | [`44-login-text-and-feedback-button.md`](./44-login-text-and-feedback-button.md) | Login panel text and feedback Send button | #536 (Refs #467) | full white text instead of opacity on the Login panel; campus-blue Send in "Was it working?" |
| 45 | [`45-post-freeze-docs-refresh.md`](./45-post-freeze-docs-refresh.md) | Post-freeze refresh of my report chapter and incident module doc | #537 (Refs #467) | everything merged 3–6 Dec written into the report and `docs/modules/incident.md`, test counts of 6 Dec |
| 46 | [`46-theme-text-colours.md`](./46-theme-text-colours.md) | Readable coloured text in both themes | #539 (Refs #467, #469) | light/dark `--mantine-color-<name>-text` values in `theme.ts`, all 14 colours at 4.5:1 or more |
| 47 | [`47-pre-freeze-bug-hunt-fixes.md`](./47-pre-freeze-bug-hunt-fixes.md) | Matei's 5 Dec bug hunt in my area | #541 (Refs #467, #469) | photo download outside the transaction, ErrorBoundary, Users empty page, token in memory, startup race, error text, accessible names |
| 48 | [`48-user-manual.md`](./48-user-manual.md) | User manual | #550 (Refs #467) | `docs/user-manual.md`: getting started, student and admin flows, troubleshooting, 19 screenshots |

---

## What I own

| Area | Where | Notes |
|---|---|---|
| Incidents (backend) | `backend/src/main/java/com/campus/incident/` | report, triage, my incidents, photo (next) |
| Current user | `backend/src/main/java/com/campus/common/security/CurrentUser.java` | used by every module |
| User admin | `backend/src/main/java/com/campus/user/admin/` | planned |
| Frontend (lead) | `frontend/` | shared parts, my pages, review of every frontend PR |
| CI | `.github/workflows/` | `npm ci`, `npm run lint`, `npm run build` for the frontend |
