# Incidents, User Administration & Frontend (Vișan Ștefania)

**Author:** Vișan Ștefania (Member 4: incidents, user administration, frontend lead, CI) · **State of the code:** `main` on 6 Dec 2026 (after M2 `v0.2.0` and the post-freeze merges), plus my open #536 (two colour fixes)
**Scope:** the `incident` module (reports, triage, photos, equipment reliability), the admin user endpoints (`user/admin`), `CurrentUser` (`common.security`), and the React frontend (scaffold, API client, routing, error texts, the incident and admin pages).

Everything below was checked against the code, the Flyway migrations and the tests on `main`. Diagrams: `docs/diagrams/incident-lifecycle.mmd` (incident states), `docs/diagrams/use-case.puml` (use cases).

---

## 1. What the module is for

A student who finds a broken oscilloscope should not have to email anyone. They report it from the app, with a photo, and the system reacts on its own:

1. **Report:** a student (or an admin at the desk) describes the problem and picks a severity.
2. **Take it out of use:** a serious report (`HIGH`, `CRITICAL`) makes the asset `UNDER_MAINTENANCE` at once, so nobody can book it.
3. **Start the reassignment:** after the report is saved, an `AssetDamagedEvent` goes out; Calin's engine moves the future bookings of that unit to a twin (Observer pattern).
4. **Triage:** an admin works through the queue, most urgent first, starts the repair, then resolves or rejects the report; the reporter is told how it ended.
5. **Learn from it:** the Equipment health page lists units that keep breaking, using real hours of use and the students' "Was it working?" answers.

### Business rules

| Rule | Why | Where |
|---|---|---|
| `HIGH`/`CRITICAL` take the asset out of use at once; `LOW`/`MEDIUM` only when an admin starts the repair (#229) | A wobbly knob should not cancel ten bookings; a cracked screen should | `IncidentSeverity.takesAssetOutOfUseAtOnce`, `IncidentService.reportIncident`, `startRepair` |
| At most 3 `OPEN` reports per student, checked under a per-student lock | Stops one student from blocking the whole lab with fake reports; the lock makes two simultaneous reports count correctly | `MAX_OPEN_REPORTS_PER_STUDENT`, `IncidentQuotaConcurrencyIT` |
| Asset back to `AVAILABLE` only when **no other** incident keeps it out of use; a `RETIRED` asset stays `RETIRED` | Two reports on the same unit: closing the first must not free a unit that is still broken | `releaseAssetIfNoOtherIncident`, `IncidentResolveConcurrencyIT` |
| Report, resolve and reject lock the asset row first (`CatalogApi.lockForBooking`) | Without the lock, a report and a resolve at the same moment could leave an asset `AVAILABLE` with an open incident | `IncidentService`, bug fixed in the #108 review |
| Someone else's incident answers `404 INCIDENT_NOT_FOUND`, not 403 | A 403 would confirm that the id exists | `IncidentService.getIncident`, `loadPhoto` |
| A report is linked to the asset's current check-out only when its holder or an admin reports it (#394) | Shows which booking the damage came from, without revealing another student's booking | `currentCheckoutToLink`, Calin's `ReservationApi.findCurrentCheckout` |
| The admin queue shows `OPEN` and `IN_REPAIR` most urgent first: `CRITICAL`, `HIGH`, `MEDIUM`, `LOW`, then the report that waited longest; finished tabs stay newest first (#514) | The queue is the admin's to-do list; severity is stored as text, so a `CASE` gives each value its rank (alphabetical order would put `LOW` before `MEDIUM`) | `IncidentSpecifications.mostUrgentFirst`, `IncidentFlowIT` |
| `reporterId` filter on the admin queue, linked from the Users page (#514) | From a user straight to their reports, without a second endpoint; optional filters as Criteria predicates, not `(:param is null or ...)` JPQL | `IncidentSpecifications.adminQueue` |
| Every state change is audited (`INCIDENT_REPORTED`, `INCIDENT_REPAIR_STARTED`, `INCIDENT_RESOLVED`, `INCIDENT_REJECTED`, `INCIDENT_PHOTO_ADDED`, `INCIDENT_PHOTO_REPLACED`) | The admin audit log shows who did what | `IncidentService.audit`, Liviu's `AuditService` |

---

## 2. Incident states

| From | Action (who) | To |
|---|---|---|
| – | report (student or admin) | `OPEN` |
| `OPEN` | start repair (admin) | `IN_REPAIR` |
| `OPEN` or `IN_REPAIR` | resolve, with a note (admin) | `RESOLVED` |
| `OPEN` or `IN_REPAIR` | reject, with a note (admin) | `REJECTED` |

The full diagram, with what each transition does to the asset, is `docs/diagrams/incident-lifecycle.mmd`. The transitions live **inside the entity** (`IncidentReport.startRepair`, `resolve`, `reject`), not as scattered `setStatus` calls (AGENTS §5). Repeating the same action returns the incident unchanged, so a double click is harmless; any other move out of a closed state is `409 INVALID_INCIDENT_STATUS_TRANSITION`.

---

## 3. Connection to the reassignment engine (Observer)

`incident` does not know the reassignment engine exists. It only publishes a small, JSON-serializable record from its public `api` package:

```java
record AssetDamagedEvent(Long incidentId, Long assetId, Long reportedById, Instant occurredAt) {}
```

Calin's listener receives it **after the transaction commits** (`@TransactionalEventListener(phase = AFTER_COMMIT)`). This order matters: if the report were rolled back (for example the student hit the limit of 3), no booking must move. Because the event is plain data, Matei could send it through SQS on AWS without changing my code (`app.messaging.sqs.enabled`). The dependency rule `incident.api ← reassignment` (AGENTS §5) is checked by Calin's ArchUnit tests.

---

## 4. Photos

| Step | Decision |
|---|---|
| Upload | One photo per incident, JPEG/PNG/WebP, at most 5 MB, only while `OPEN` or `IN_REPAIR`, by the reporter or an admin (`POST /api/v1/incidents/{id}/photo`) |
| Storage | Through Liviu's `StorageService`: local disk in dev, S3 in prod (Matei). The storage key never leaves the server: responses only say `hasPhoto` (#412) |
| Viewing | `GET /api/v1/incidents/{id}/photo` runs the same owner check as the incident itself |
| Replacing | The old file is deleted **after the commit**; if the commit outcome is unknown, both files are kept and a warning is logged (#368), so a database row never points to a deleted file |
| Outside the DB transaction | `IncidentPhotoService` (no `@Transactional`) checks the incident in a short read, stores the file, then saves the key in a short transaction, so a slow 5 MB upload to S3 never holds a database connection; a failure deletes the new file (#493, `IncidentPhotoTransactionBoundaryIT`; review follow-ups with the exact error per rollback case in #500, #502) |
| Phone photos | The frontend shrinks photos above 1.5 MB to at most 1600 px, JPEG 0.85, respecting the EXIF rotation (`photoResize.ts`), and offers **Take photo** (opens the phone camera) and **Choose file** (#419) |

---

## 5. Telling the reporter

When an admin resolves or rejects a report, the reporter gets "Your problem report #N was resolved / rejected", with the admin's note (#420). It goes through Liviu's `NotificationService`: a live toast in the open tab, and on AWS an e-mail (Matei's SES adapter) unless the user turned e-mails off on the My account page (#408, #431).

The message is registered with `TransactionSynchronization.afterCommit`, so a resolve that fails and rolls back never sends "resolved". It is not sent when the admin closes their own report, and a failing notification is only logged: telling the user is never more important than saving the decision.

---

## 6. Equipment health (reliability report)

`GET /api/v1/admin/reliability?days=180` (30–365) answers "which units keep breaking?" and is the admin page **Equipment health**. Nothing is stored: it is computed from my incidents, Calin's real check-out minutes (`ReservationApi.usedMinutesByAsset`) and the catalog (one `findAssetsByIds` query, #419).

`ReliabilityCalculator` is a **pure** class (lists in, list out, no Spring, no clock), so every rule is tested with numbers worked out by hand:

| Rule | Value | Why |
|---|---|---|
| Failures per 100 hours of real use | `failures / max(hours, 10) × 100` | A unit used all week and one never used are not comparable by incident count alone; the 10 h floor stops "1 incident after 1 hour = 100 per 100 h" |
| Compared with its twins | the unit's rate ÷ the rate of the **other** units of the same model | The unit is left out of its own baseline, otherwise a lemon hides inside its own average |
| `INSPECT` | 3+ failures, or 2+ failures and at least 2× its twins | One unlucky incident never marks a unit for inspection |
| `WATCH` | any other unit with a failure | Visible, but not alarming |
| `*` after "Per 100 h" | under 10 hours of use | A few hours make the rate jump; the star tells the admin to read it with care (#505) |

**"Was it working?" (#409, #490).** After a return the student can answer with a thumbs up or down (and a note). One answer per booking (`return_feedback`, `UNIQUE reservation_id`, a second one is `409 FEEDBACK_ALREADY_GIVEN`); someone else's booking is `404`, because Calin's `ReservationApi.findById` does not check the owner and `ReturnFeedbackService` does. A thumbs down shows on Equipment health as **Complaints / 100 h**, but never changes INSPECT/WATCH: a complaint is a hint, an incident is a fact.

---

## 7. User administration (`/api/v1/admin/users`)

Search, details, enable/disable and role change, all under `/api/v1/admin/**`, which Matei's `SecurityConfig` limits to admins.

| Rule | Why |
|---|---|
| `CANNOT_MODIFY_SELF`: an admin cannot disable or demote themselves | Avoids locking yourself out by mistake |
| `LAST_ADMIN_REQUIRED`: the last enabled admin cannot be disabled or demoted, checked under a lock (`AdminUserConcurrencyIT`) | Two admins demoting each other at the same moment must not leave zero admins |
| Disable publishes `UserDisabledEvent`; Calin's listener cancels the user's upcoming bookings after the commit | The disabled student's slots are freed for others; a failing listener never undoes the disable |
| A disabled user loses access at once | Matei's token check reads the account on every request (#128) |

Swagger lists every error code of these endpoints, and a test covers the `enabled` filter (#492).

`CurrentUser` (`common.security`) is the small bean every module uses to read the logged-in user's id and role from the JWT, so no module trusts an id sent in the request body.

---

## 8. Frontend

Stack: React 19, TypeScript, Vite, Mantine 9, React Router. One origin with the API (Vite proxy locally, CloudFront on AWS), so no CORS configuration.

### Shared foundation (used by every teammate's pages)

| Piece | What it does |
|---|---|
| `api/client.ts` (`apiFetch`) | Adds the token, sends JSON, turns every error into an `ApiError` with the backend's `code`. On a 401 it logs out **only if the token that failed is still the saved one**, so a late answer for an old token can't log out a fresh login (#425) |
| `theme.ts`, `theme.css` | The team colour rules (5 Dec, `docs/modules/frontend.md`): one navy palette for every dark-mode surface, status badges as tinted chips, secondary buttons as tinted outlines, one filled campus-blue main action per area, contrast checked for every colour (#473, #504); badges in sentence case at 12 px and readable placeholders (#519) |
| `format/dates.ts` | The app's one date format, "3 Nov 2026, 14:05", read from the backend's campus time as text, so no browser time zone can move it (#519) |
| `api/errorMessages.ts` | Maps every backend `code` (68 of them) to a sentence a student understands; checked against all codes thrown in the backend and listed in the API contract (#393) |
| `AuthProvider`, `RequireAuth`, `RequireAdmin` | Keep the user logged in across reloads; a backend that is down on startup shows **Try again** instead of logging out (#142); after login you return to the page you asked for, query string included (#421) |
| `AppLayout`, `navigation.ts` | Side menu per role, top bar, theme switch, live toasts and the notification bell mounted once (#345, #489); on a phone the menu has a close button and Escape (#505); after login each role only returns to pages it has (`canReturnTo`, #505) |
| `PageHeader`, `ErrorAlert` and other components | One look for all pages, following the prototype |

### My pages

| Page | Route | Notes |
|---|---|---|
| Login, Register | `/login`, `/register` | Password rules shared with the backend (72-byte BCrypt limit); our own messages under empty fields (#505); "Forgot password?" link to Matei's reset pages (#440); test-account buttons in development (#521) |
| My account | `/account` | Name, e-mail, role, member since, change password, e-mail switch (#431) |
| My incidents + Report a problem | `/incidents` | Report form with photo, prefilled from a booking or the desk (`?assetId=`) |
| Incident details | `/incidents/:id` | Photo, history, linked booking, admin actions; for admins **Affected bookings**: which bookings this report moved or cancelled, and whose (#524) |
| Incident queue | `/admin/incidents` | Status tabs, most urgent first on Open / In repair, triage, Contact the reporter (#489); `?reporterId=` shows one user's reports with a banner (#514) |
| Reassignment log | `/admin/reassignments` | Every automatic move or cancel, linked to its incident; Student column and All / Moved / Cancelled filter, links to the Reservations desk filtered to that student (#524) |
| Equipment health | `/admin/reliability` | INSPECT / WATCH units, complaints, `*` under 10 h, "How is this calculated?" |
| Users | `/admin/users` | Search, enable/disable, role; **Reports** and **Bookings** links per user (#514, #524) |

As frontend lead I also reviewed every frontend PR of the team, so their pages follow the same API client, error texts and layout. On 5 Dec I ran a design critique of the whole app and axe-core scans (light, dark, 390 px) and split the findings per owner in `docs/design-review-2026-12-05.md`; my own findings (F1, F6, F8, F12, F16, F17, F23, F25, F27–F29, F38, F40, F41, F44–F46) are fixed, F37 (Login panel content) is kept as it is by choice.

### CI

`ci.yml` (mine together with Matei) runs `npm ci`, lint, Vitest (`npm test`, #491), type check and build for the frontend on every PR next to the backend build. In #269 I removed the `hashFiles` guards that could silently skip those steps.

---

## 9. Tests

| Test class | What it proves | `@Test` methods |
|---|---|---|
| `IncidentReportTest` | Every allowed and refused state transition | 12 |
| `IncidentServiceTest` | Business rules with Mockito (limits, asset release, link to check-out, notifications after commit, queue order per tab, `reporterId` check) | 72 |
| `IncidentControllerTest`, `AdminIncidentControllerTest` | Status codes, security, `ProblemDetail` bodies | 23 + 20 |
| `IncidentFlowIT` | Whole flow on PostgreSQL through HTTP, incl. most-urgent-first order and the `reporterId` filter | 23 |
| `IncidentQuotaConcurrencyIT`, `IncidentResolveConcurrencyIT` | Two threads at once: the limit of 3 and the asset release stay correct | 1 + 1 |
| `IncidentPhotoServiceTest`, `IncidentPhotoTransactionBoundaryIT` | The upload stays outside the transaction, and every rollback case cleans up the new file | 4 + 1 |
| `ReliabilityCalculatorTest`, `ReliabilityServiceTest`, `AdminReliabilityControllerTest` | Hand-computed reliability numbers, one catalog query | 23 + 10 + 7 |
| `ReturnFeedbackServiceTest`, `ReturnFeedbackControllerTest` | One answer per booking, owner check, 404 / 409 | 7 + 7 |
| `AdminUserServiceTest`, `AdminUserControllerTest`, `AdminUserFlowIT`, `AdminUserConcurrencyIT` | Self-protection, last admin, disable event, races | 25 + 17 + 16 + 2 |
| Vitest (frontend, `npm test`) | Pure helpers: error texts, incident labels, dates, login return pages, reassignment log filters (mine), plus teammates' booking and desk helpers | 80 tests in 13 files |

(Counts are `@Test` / `@ParameterizedTest` methods in each class on `main`, 6 Dec; a parameterized method runs more than once.)

Every assertion carries a message naming the rule and the method that owns it (AGENTS §5), so a test the professor breaks at the defense says what broke. The browser side, which these tests can't see, is covered by the manual checklist `docs/testing/e2e-checklist.md`.

---

## 10. What I would do differently

- **Frontend tests:** Vitest covers the pure helpers (#491), but no page is tested in a browser automatically; the pages are checked by hand with the E2E checklist and axe-core scans. Component tests (React Testing Library) would be the next step.
- **One language:** the app is in English; the team decided on 24 Nov to keep the RO/EN switch local to Projects and not translate the whole app before the freeze (`docs/decisions.md`). A whole-app i18n would be the next step.
- **Photos:** one photo per incident is enough for the demo; several photos would need a separate table.
