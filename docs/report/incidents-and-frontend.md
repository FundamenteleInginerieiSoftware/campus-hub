# Incidents, User Administration & Frontend (Vișan Ștefania)

**Author:** Vișan Ștefania (Member 4: incidents, user administration, frontend lead, CI) · **State of the code:** `main` on 3 Dec 2026, plus my open PRs #427, #428, #440, #441 (e-mail switch, error texts, forgot-password link, My account page)
**Scope:** the `incident` module (reports, triage, photos, equipment reliability), the admin user endpoints (`user/admin`), `CurrentUser` (`common.security`), and the React frontend (scaffold, API client, routing, error texts, the incident and admin pages).

Everything below was checked against the code, the Flyway migrations and the tests on `main`. Diagrams: `docs/diagrams/incident-lifecycle.mmd` (incident states), `docs/diagrams/use-case.puml` (use cases).

---

## 1. What the module is for

A student who finds a broken oscilloscope should not have to email anyone. They report it from the app, with a photo, and the system reacts on its own:

1. **Report:** a student (or an admin at the desk) describes the problem and picks a severity.
2. **Take it out of use:** a serious report (`HIGH`, `CRITICAL`) makes the asset `UNDER_MAINTENANCE` at once, so nobody can book it.
3. **Start the reassignment:** after the report is saved, an `AssetDamagedEvent` goes out; Calin's engine moves the future bookings of that unit to a twin (Observer pattern).
4. **Triage:** an admin starts the repair, then resolves or rejects the report; the reporter is told how it ended.
5. **Learn from it:** the Equipment health page lists units that keep breaking, using real hours of use.

### Business rules

| Rule | Why | Where |
|---|---|---|
| `HIGH`/`CRITICAL` take the asset out of use at once; `LOW`/`MEDIUM` only when an admin starts the repair (#229) | A wobbly knob should not cancel ten bookings; a cracked screen should | `IncidentSeverity.takesAssetOutOfUseAtOnce`, `IncidentService.reportIncident`, `startRepair` |
| At most 3 `OPEN` reports per student, checked under a per-student lock | Stops one student from blocking the whole lab with fake reports; the lock makes two simultaneous reports count correctly | `MAX_OPEN_REPORTS_PER_STUDENT`, `IncidentQuotaConcurrencyIT` |
| Asset back to `AVAILABLE` only when **no other** incident keeps it out of use; a `RETIRED` asset stays `RETIRED` | Two reports on the same unit: closing the first must not free a unit that is still broken | `releaseAssetIfNoOtherIncident`, `IncidentResolveConcurrencyIT` |
| Report, resolve and reject lock the asset row first (`CatalogApi.lockForBooking`) | Without the lock, a report and a resolve at the same moment could leave an asset `AVAILABLE` with an open incident | `IncidentService`, bug fixed in the #108 review |
| Someone else's incident answers `404 INCIDENT_NOT_FOUND`, not 403 | A 403 would confirm that the id exists | `IncidentService.getIncident`, `loadPhoto` |
| A report is linked to the asset's current check-out only when its holder or an admin reports it (#394) | Shows which booking the damage came from, without revealing another student's booking | `currentCheckoutToLink`, Calin's `ReservationApi.findCurrentCheckout` |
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

---

## 7. User administration (`/api/v1/admin/users`)

Search, details, enable/disable and role change, all under `/api/v1/admin/**`, which Matei's `SecurityConfig` limits to admins.

| Rule | Why |
|---|---|
| `CANNOT_MODIFY_SELF`: an admin cannot disable or demote themselves | Avoids locking yourself out by mistake |
| `LAST_ADMIN_REQUIRED`: the last enabled admin cannot be disabled or demoted, checked under a lock (`AdminUserConcurrencyIT`) | Two admins demoting each other at the same moment must not leave zero admins |
| Disable publishes `UserDisabledEvent`; Calin's listener cancels the user's upcoming bookings after the commit | The disabled student's slots are freed for others; a failing listener never undoes the disable |
| A disabled user loses access at once | Matei's token check reads the account on every request (#128) |

`CurrentUser` (`common.security`) is the small bean every module uses to read the logged-in user's id and role from the JWT, so no module trusts an id sent in the request body.

---

## 8. Frontend

Stack: React 19, TypeScript, Vite, Mantine 9, React Router. One origin with the API (Vite proxy locally, CloudFront on AWS), so no CORS configuration.

### Shared foundation (used by every teammate's pages)

| Piece | What it does |
|---|---|
| `api/client.ts` (`apiFetch`) | Adds the token, sends JSON, turns every error into an `ApiError` with the backend's `code`. On a 401 it logs out **only if the token that failed is still the saved one**, so a late answer for an old token can't log out a fresh login (#425) |
| `api/errorMessages.ts` | Maps every backend `code` (68 of them) to a sentence a student understands; checked against all codes thrown in the backend and listed in the API contract (#393) |
| `AuthProvider`, `RequireAuth`, `RequireAdmin` | Keep the user logged in across reloads; a backend that is down on startup shows **Try again** instead of logging out (#142); after login you return to the page you asked for, query string included (#421) |
| `AppLayout`, `navigation.ts` | Side menu per role, top bar, theme switch, live notification toasts mounted once (#345) |
| `PageHeader`, `ErrorAlert` and other components | One look for all pages, following the prototype |

### My pages

| Page | Route | Notes |
|---|---|---|
| Login, Register | `/login`, `/register` | Password rules shared with the backend (72-byte BCrypt limit); "Forgot password?" link to Matei's reset pages (#440) |
| My account | `/account` | Name, e-mail, role, member since, change password, e-mail switch (#431) |
| My incidents + Report a problem | `/incidents` | Report form with photo, prefilled from a booking or the desk (`?assetId=`) |
| Incident details | `/incidents/:id` | Photo, history, linked booking, admin actions |
| Incident queue | `/admin/incidents` | Filter by status, triage |
| Reassignment log | `/admin/reassignments` | Every automatic move or cancel, linked to its incident |
| Equipment health | `/admin/reliability` | INSPECT / WATCH units, "How is this calculated?" |
| Users | `/admin/users` | Search, enable/disable, role |

As frontend lead I also reviewed every frontend PR of the team, so their pages follow the same API client, error texts and layout.

### CI

`ci.yml` (mine together with Matei) runs `npm ci`, lint, type check and build for the frontend on every PR next to the backend build. In #269 I removed the `hashFiles` guards that could silently skip those steps.

---

## 9. Tests

| Test class | What it proves | `@Test` methods |
|---|---|---|
| `IncidentReportTest` | Every allowed and refused state transition | 12 |
| `IncidentServiceTest` | Business rules with Mockito (limits, asset release, link to check-out, notifications after commit) | 70 |
| `IncidentControllerTest`, `AdminIncidentControllerTest` | Status codes, security, `ProblemDetail` bodies | 23 + 20 |
| `IncidentFlowIT` | Whole flow on PostgreSQL through HTTP | 21 |
| `IncidentQuotaConcurrencyIT`, `IncidentResolveConcurrencyIT` | Two threads at once: the limit of 3 and the asset release stay correct | 1 + 1 |
| `ReliabilityCalculatorTest`, `ReliabilityServiceTest`, `AdminReliabilityControllerTest` | Hand-computed reliability numbers, one catalog query | 23 + 9 + 7 |
| `AdminUserServiceTest`, `AdminUserControllerTest`, `AdminUserFlowIT`, `AdminUserConcurrencyIT` | Self-protection, last admin, disable event, races | 25 + 17 + 15 + 2 |

Every assertion carries a message naming the rule and the method that owns it (AGENTS §5), so a test the professor breaks at the defense says what broke. The browser side, which these tests can't see, is covered by the manual checklist `docs/testing/e2e-checklist.md`.

---

## 10. What I would do differently

- **Frontend tests:** there is no Vitest yet (#397, after 7 Dec); the pages are checked by hand with the E2E checklist.
- **One language:** the app is in English; the RO/EN choice for the whole app (#140) is still open.
- **Photos:** one photo per incident is enough for the demo; several photos would need a separate table.
