# 77. `ReassignmentFullFlowIT` Live SSE & Summary Expansion + W9 PITest/Test-Plan Sync

## Part 1: In simple terms

Before the W10 feature freeze, two quality checks were completed locally against PostgreSQL 18:

1. **End-to-end test completion (`ReassignmentFullFlowIT`):** Expanded the full M2 integration test so it does not only inspect database rows after a damage report or waitlist promotion—it now also opens real Server-Sent Events (SSE) streams for both students and verifies the exact HTTP responses a browser receives (`My reservations`, `My usage` summary, and live notification messages naming the slot, both asset names, and the matching strategy).
2. **Pre-freeze PITest & test-plan refresh:** Re-ran PIT mutation testing across the entire backend after the 3 Dec feature wave (`#444`–`#450`) to confirm zero uncovered lines and zero new non-equivalent surviving mutants in `reservation`, `reassignment`, and `common.time`, and updated `docs/testing/test-plan.md`, `docs/report/reservations-and-reassignment.md`, and `docs/whats-left.md` with the current metrics.

---

## Part 2: Technical details

### 1. `ReassignmentFullFlowIT` Additions (`backend/src/test/java/com/campus/reassignment/service/ReassignmentFullFlowIT.java`)

| Step | What was added | Verified contract |
|---|---|---|
| Step 4 (pre-incident) | `GET /api/v1/live/stream` (`TEXT_EVENT_STREAM`) for `student1Id` + UTF-8 assertion | Receives `event:notification` (`Reservation Reassigned`), `10:00–12:00` en-dash slot, `primaryAssetName`, `substituteAssetName`, and `same model substitute` (`#449`, `#290`) |
| Step 4 (post-move) | `GET /api/v1/reservations/me` & `GET /api/v1/reservations/me/summary` | `assetId = substituteAssetId`, `originalAssetId = primaryAssetId`, `status = CONFIRMED`, `activeCount = 1`, `reassignedCount = 1`, `topAssetId = substituteAssetId` (`#444`, `#448`) |
| Step 6 (pre-cancel) | `GET /api/v1/live/stream` for `student2Id` + UTF-8 assertion | Receives `event:notification` (`Waitlist Spot Confirmed`) with `#waitlistId` and `#promotedReservationId` (`#350`) |
| Step 6 (post-promotion) | `GET /api/v1/reservations/me` & `GET /api/v1/reservations/me/summary` | `student2` sees `CONFIRMED` booking on `substituteAssetId` with `activeCount = 1`, `reassignedCount = 0`, `topAssetId = substituteAssetId` (`#448`) |
| Cleanup (`tearDown`) | `liveStreams.completeAll(student1Id / student2Id)` + `asyncDispatch(...)` | Prevents open `SseEmitter` entries from leaking across tests in `LiveStreams` |

### 2. Measured Quality Snapshot (3 Dec 2026)

- **Full Gradle suite (`./gradlew spotlessApply build`):** **1,674** executed tests across **149** suites (`0` failed, `0` skipped).
- **JaCoCo:** **97.7%** global line coverage (`4,346 / 4,448`), **91.8%** global branch coverage (`1,593 / 1,735`); `reassignment.service` **100.0%** (`248 / 248`), `reservation.service` **98.0%** (`1,547 / 1,578`).
- **PITest (`./gradlew pitest`):** **97%** global (`1,908 / 1,968` killed, **98%** test strength); **98.3%** (`949 / 965` killed, **0 `NO_COVERAGE`**) across `reservation`, `reassignment`, and `common.time`. The only new survivor from `#446`/`#448`/`#449` is `minutes > 0` at `ReservationService.java:405` (equivalent when `minutes == 0` because `usedMinutes += 0` is a no-op).
