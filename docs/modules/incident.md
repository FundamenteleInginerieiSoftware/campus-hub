# Incident Module (`com.campus.incident`)

**Owner:** Stefania Vișan (`@m1runa-stefan1a`)

## Purpose
Students report a broken piece of equipment; admins triage the report (start repair, resolve, reject). A serious report takes the asset out of use at once and starts Calin's reassignment engine (`AssetDamagedEvent`). Endpoints, request/response shapes and error codes: `docs/api-contract.md` (Incidents section).

## Public API
Only `incident.api.AssetDamagedEvent(incidentId, assetId, reportedById, occurredAt)`: published after a report that takes the asset out of use (and after Start repair of a Low/Medium report); Calin's reassignment engine listens `AFTER_COMMIT` (Observer). JSON-serializable, so it can travel through SQS in prod. No other module imports anything else from `incident`.

## Asset status rules

| Moment | What happens to the asset |
|---|---|
| Report `HIGH` / `CRITICAL` | `UNDER_MAINTENANCE` at once, bookings moved by the engine |
| Report `LOW` / `MEDIUM` | stays as it is until an admin starts the repair (#229) |
| Start repair | `UNDER_MAINTENANCE` (if not already) |
| Resolve / reject | back to `AVAILABLE` only when **no other incident** still keeps it out of use (`IN_REPAIR`, or `OPEN` with `HIGH`/`CRITICAL`); a `RETIRED` asset stays `RETIRED` |

Both report and resolve/reject lock the asset row first (`CatalogApi.lockForBooking`), so they never decide at the same time (`IncidentResolveConcurrencyIT`).

### Manual maintenance (#269 point 3, decision)
Today **only this module** puts an asset in `UNDER_MAINTENANCE`: `CatalogApi.markUnderMaintenance` is called only from `IncidentService`, and the admin asset form (`UpdateAssetRequest`) has no status field. So "no incident keeps the asset out of use" always means the maintenance is over, and resolve/reject may make it `AVAILABLE`.

If a manual maintenance status is ever added (e.g. calibration), resolving an old incident would make that asset bookable too early. That change must then also record **why** the asset is in maintenance (incident vs manual) and `releaseAssetIfNoOtherIncident` must keep a manually maintained asset as it is.

## Photo
One photo per incident (JPEG, PNG or WebP, max 5 MB), upload while `OPEN` or `IN_REPAIR`, reporter or admin. The responses say only **whether** a photo exists (`hasPhoto`); the image comes from `GET /api/v1/incidents/{id}/photo`, which runs the owner check. The storage key stays on the server (#269 point 5). A replaced photo is deleted after the commit; on an unknown commit outcome both files are kept (#269 point 4). **The upload runs outside the database transaction (#364 §2, #467 P2-6):** `IncidentPhotoService` (no `@Transactional`) checks the incident in a short read, stores the file, then `IncidentService.attachStoredPhoto` saves the key in a short transaction, so a slow 5 MB upload to S3 never holds a DB connection. That transaction registers its cleanup first, so a check failing inside it also deletes the new file after the rollback; if the transaction cannot even start, `IncidentPhotoService` deletes it. The frontend shrinks large photos before upload (`frontend/src/api/photoResize.ts`: at most 1600 px, JPEG 0.85) and offers **Take photo** (camera) and **Choose file** buttons, so a phone photo from the demo fits the 5 MB limit (#396).

## Business rules
- Max 3 `OPEN` reports per student, checked under a per-student lock (`IncidentQuotaConcurrencyIT`).
- Every triage action and photo change is audited.
- Resolve and reject notify the reporter through `NotificationService.notifyUser` **after the commit** (#395): a live toast in the open tab, plus an e-mail in prod unless the user turned e-mails off (#408). Not sent when the admin who closes it is also the reporter, nor for a repeated resolve/reject. A failing notification is logged and never fails the request.
- Someone else's incident answers `404 INCIDENT_NOT_FOUND`, so ids are not revealed.
- **"Was it working?" (#409):** `return_feedback`, one row per `RETURNED` booking (`UNIQUE reservation_id`, so a double click gets `409 FEEDBACK_ALREADY_GIVEN`). The booking comes from Calin's `ReservationApi.findById`, which does not check the owner: `ReturnFeedbackService` does, and someone else's booking is `404 RESERVATION_NOT_FOUND`. `asset_id` is copied from the booking, so the reliability report counts complaints (`ok = false`) per unit without reading Calin's table. Complaints are shown on Equipment health but never change INSPECT/WATCH. Frontend: `ReturnFeedbackPrompt`, mounted by Calin on returned rows of My reservations. Tests: `ReturnFeedbackServiceTest`, `ReturnFeedbackControllerTest`, `ReliabilityServiceTest`.
- `incident_reports.reservation_id` links the report to the current check-out of the asset (Calin's `ReservationApi.findCurrentCheckout`), read after the asset row lock: when the student who has it reports, or when an admin reports (e.g. from the reservations desk, #415). A student reporting an item someone else has checked out gets no link, so the other student's booking id is not shown (#394).

## Admin queue (`GET /api/v1/admin/incidents`, #514)
- `status=OPEN` / `IN_REPAIR`: most urgent first, `CRITICAL`, `HIGH`, `MEDIUM`, `LOW`, then the oldest report (ties by id). `IncidentSpecifications.mostUrgentFirst` adds a `CASE` on the text `severity` column to the row query only (not to Spring Data's count query), and `IncidentService` passes an **unsorted** page request so Spring Data does not append its own order. Other statuses and no status: newest first.
- Optional `reporterId` (only that user's reports; `< 1` → `400 INVALID_PARAMETER`), as a Criteria predicate (`IncidentSpecifications.adminQueue`). The Users page links to `/admin/incidents?reporterId=N`.
- Frontend: Incident details shows admins an **Affected bookings** card from Calin's `GET /api/v1/admin/reassignments?incidentId=` (#520, #524), so the result of a report (moved / cancelled bookings, and whose) is visible next to it.

## How to test
- `cd backend`, then `./gradlew test --tests "com.campus.incident.*"` (unit tests, controller tests, `IncidentFlowIT` on PostgreSQL, the two concurrency ITs and `IncidentPhotoTransactionBoundaryIT`), and `--tests "com.campus.user.admin.*"` for user admin.
- By hand: `docs/testing/e2e-checklist.md` (incident steps) and the demo script `docs/demo-script.md`; Swagger at <http://localhost:8080/swagger-ui.html> as `admin@campus.test`.
