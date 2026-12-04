# "Was It Working?" After a Return (Vișan Ștefania)

**Role:** Member 4 (incidents)
**Date:** 2026-12-04
**Files:** `V2026_12_04_1500__incident_create_return_feedback.sql`, `incident/domain/ReturnFeedback.java`, `incident/repository/ReturnFeedbackRepository.java`, `incident/service/ReturnFeedbackService.java`, `incident/web/ReturnFeedbackController.java` + `ReturnFeedbackRequest` / `ReturnFeedbackResponse`, `ReliabilityCalculator.java`, `ReliabilityService.java`, `AssetReliabilityItem.java`, tests, `frontend/src/components/ReturnFeedbackPrompt.tsx`, `api/incidents.ts`, `api/reliability.ts`, `api/errorMessages.ts`, `AdminReliabilityPage.tsx`, `docs/api-contract.md`, `docs/modules/incident.md`, status note, this folder's README
**PR:** #490 (Refs #409) (#467 P2-5)

---

## Part 1: In simple terms

Until now the Equipment health page only knew about problems somebody bothered to report as an incident. Now, after returning a booking, a student can answer one question with one tap: **"Was it working?"** 👍 or 👎, with an optional note.

Every 👎 is a **complaint**. Equipment health shows, for each unit, how many complaints it got per 100 hours of use, next to its incidents. So "it was a bit broken but I didn't report it" also shows up. The levels (Inspect / Watch) still come only from real incidents, because an incident is checked by an admin and a thumbs down is only an impression.

Each booking can be answered once, only by its own student, and only after it was returned.

---

## Part 2: Technical details

### 1. Table

`return_feedback (id, reservation_id UNIQUE → reservations, user_id → users, asset_id → assets, ok BOOLEAN, note VARCHAR(500), created_at)`, plus a partial index on `created_at WHERE ok = FALSE` (the report reads only complaints) and one on `user_id`.

**Decision: `asset_id` is stored too** (#467 P2-5 listed only reservation, user, ok, note, created_at). It is copied from the booking when the answer is saved, so the reliability report can count complaints per unit from my own table, without a join on Calin's `reservations` (AGENTS §5: no queries on another module's tables).

### 2. `POST /api/v1/incidents/return-feedback`

| Rule | Code | Where |
|---|---|---|
| booking missing **or someone else's** | 404 `RESERVATION_NOT_FOUND` | `ReturnFeedbackService.give`: Calin's `ReservationApi.findById` (#475) does not check the owner, so the service filters on `userId` from the token |
| booking not `RETURNED` | 409 `FEEDBACK_NOT_ALLOWED` | same |
| already answered | 409 `FEEDBACK_ALREADY_GIVEN` | `existsByReservationId`, and the `UNIQUE` for two clicks at the same moment: `saveAndFlush` makes the insert fail inside the `try`, and the `DataIntegrityViolationException` becomes the same 409 instead of a 500 |
| `reservationId`, `ok` required, `note` ≤ 500 | 400 `VALIDATION_FAILED` | `ReturnFeedbackRequest` |

The note is trimmed; a blank note is stored as `null`. `created_at` is in whole seconds, from the shared `Clock`. `GET /api/v1/incidents/return-feedback/me` returns the ids of my answered bookings, so the prompt is not shown again after a reload.

It is a separate `ReturnFeedbackController` (same base path `/api/v1/incidents`), so `IncidentController` and its `@WebMvcTest` did not change.

### 3. Reliability report

`ReliabilityService` counts the complaints of the window per asset and passes them to a new `ReliabilityCalculator.rank(units, incidents, complaintsByAsset, days)`. The old 3-argument `rank` stays (no complaints), so the 15 existing calculator tests did not change. Each row gets `complaints` and `complaintsPer100h` (same 10-hour floor as failures). **Complaints don't change who is listed or the level.** A unit with complaints but no incident is therefore not listed; if the team wants those too, it is a small change in `rank`.

### 4. Frontend

- `ReturnFeedbackPrompt` (`reservationId`, `onAnswered`): 👍 sends at once; 👎 opens an optional note, then Send. Each icon button has an `aria-label` that names the booking; the thank-you line is a `role="status"`. A `409 FEEDBACK_ALREADY_GIVEN` (answered in another tab) is treated as answered. **Calin mounts it** on the `RETURNED` rows of My reservations (#469 P2-6) and uses `fetchAnsweredReturnFeedback()` once to skip answered rows.
- Equipment health: a "Complaints per 100 h" column (`10.0 (1)`, or `–`), and the legend explains it.
- Error texts for the two new codes.

### 5. Checked

- `./gradlew test --tests "com.campus.incident.*" --tests "com.campus.architecture.*"`: green, including 7 `ReturnFeedbackServiceTest`, 7 `ReturnFeedbackControllerTest` and the new `ReliabilityServiceTest` case. `IncidentQuotaConcurrencyIT` started the whole app, so Flyway applied the new migration and Hibernate validated the entity.
- On the running app with two returned test bookings of student2: 👎 with note → 201 (note trimmed); same booking again → 409 `FEEDBACK_ALREADY_GIVEN`; admin on student2's booking → 404; unknown id → 404; empty body → 400; 👍 → 201; `/me` → `[6, 7]`; Equipment health shows "10.0 (1)" for the oscilloscope; axe: 0 violations.

## 6. How to test

1. `cd backend`, then `./gradlew spotlessApply build`: pass.
2. `cd frontend`, then `npm run lint && npx tsc -b && npm run build`: pass.
3. Swagger, as a student with a `RETURNED` booking: `POST /api/v1/incidents/return-feedback` `{"reservationId": <id>, "ok": false, "note": "loose probe"}` → 201; again → 409 `FEEDBACK_ALREADY_GIVEN`; another student's id → 404.
4. As admin, `/admin/reliability`: the unit of that booking shows "Complaints per 100 h" (if it also has an incident).
