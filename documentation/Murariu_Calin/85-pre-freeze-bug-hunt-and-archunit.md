# Pre-Freeze Backend Bug-Hunt Fixes, Incident FK & ArchUnit Hardening (Murariu Călin)

**Role:** Member 3 (Reservations, Auto-Reassignment Engine & SQA Test Lead)  
**Date:** 2026-12-06  
**Files:** `backend/src/main/java/com/campus/reservation/service/ReservationLifecycleTransitionService.java`, `ReservationDeskService.java`, `TransferService.java`, `ReservationSlotValidator.java`, `ReservationService.java`, `HoldService.java`, `CalendarFeedService.java`, `backend/src/main/java/com/campus/reservation/repository/ReservationHoldRepository.java`, `backend/src/main/java/com/campus/reservation/web/CreateReservationRequest.java`, `ReservationHoldResponse.java`, `ReservationController.java`, `AdminReservationController.java`, `WaitlistController.java`, `ReservationHoldController.java`, `backend/src/main/java/com/campus/reassignment/service/SubstituteStrategy.java`, `SameModelStrategy.java`, `SameCategoryStrategy.java`, `MaintenanceImpactSimulator.java`, `ReassignmentBookingProcessor.java`, `backend/src/main/resources/db/migration/V2026_12_06_0010__reassignment_add_incident_fk.sql`, `docs/api-contract.md`, and regression/ArchUnit tests  
**PR:** #515 (`Refs #469`; bug-hunt items 1–5, 7, 9, 12–14)

---

## Part 1: In simple terms

Before the code freeze, Matei audited the reservation and reassignment modules for concurrency races, query scaling, validation/error parity, schema integrity, and test blind spots. Together with PR #506 (which covered the frontend bug-hunt items 6, 8, 10, 11), this change resolves all remaining backend bug-hunt items on `#469`:

- **Safer background expiry and sweep transitions (bug-hunt items 1 & 5):** The overdue and no-show jobs now re-check booking timestamps under their pessimistic row lock so a last-second return or extension is never overwritten, and hold expiration uses `FOR UPDATE SKIP LOCKED` with explicit `version` bumps matching waitlist expiry.
- **Account-status and anti-probing alignment (bug-hunt items 2 & 4):** Desk check-out now rejects disabled booking owners under lock (`409 BOOKING_OWNER_DISABLED`, distinct from `403 USER_DISABLED` so the admin is not told their own account is disabled), and direct bookings, bundles, and holds consistently hide `RETIRED` assets behind `404 ASSET_NOT_FOUND` for students while keeping `409 ASSET_NOT_BOOKABLE` for `UNDER_MAINTENANCE` assets and admins.
- **No leftover holds or waitlist noise after transfers and extensions (bug-hunt items 3 & 9):** Extending an active booking now confirms the student's own overlapping 1-minute hold so it cannot trigger `ACTIVE_HOLD_LIMIT_REACHED`, and accepting a classmate's transfer automatically cancels any overlapping `WAITING` waitlist entry the recipient had for that slot.
- **Fewer SQL queries in calendar feeds, dry-run simulations, and reassignment (bug-hunt item 7):** Calendar feed generation batch-loads all referenced equipment in a single `CatalogApi.findAssetsByIds` call, while reassignment strategies expose their sorted pool once per run, exclude already-checked same-model equipment from `SameCategoryStrategy`, and short-circuit on the first free substitute.
- **Stronger database and architecture guardrails (bug-hunt items 12, 13 & 14):** Added the foreign key from `reassignment_log.incident_id` to `incident_reports(id)` (plus real incident rows in `ReassignmentRollbackIT`), tightened ArchUnit rules to inspect package-private controller handlers, unannotated `@Entity` enums, `admin` packages, and `config`/`messaging -> project` boundaries, aligned `ReassignmentServiceTest` with `Clock`, and synchronized Swagger / `docs/api-contract.md`.

---

## Part 2: Technical details

| #469 item | Scope | Change |
|---|---|---|
| **Item 1** | `ReservationLifecycleTransitionService` | `markOverdue` recomputes `now` under `FOR UPDATE` and aborts if `!r.getEndTime().isBefore(now)`; `markNoShow` checks `!r.getStartTime().isBefore(now.minusMinutes(CHECKOUT_GRACE_MINUTES))` |
| **Item 2** | `ReservationDeskService`, `AdminReservationController` | Checks `userApi.findActiveRole(reservation.getUserId()).isEmpty()` inside `checkOutReservation` under the reservation lock and throws `409 BOOKING_OWNER_DISABLED` |
| **Item 3** | `TransferService`, `docs/api-contract.md` | Injected `WaitlistEntryRepository`; after `Quota -> Reservation -> Transfer`, locks recipient's `WAITING` entries and cancels overlapping ones on the same `assetId` (documented in `docs/api-contract.md`) |
| **Item 4** | `ReservationSlotValidator`, `ReservationService`, `HoldService`, `ReservationHoldController` | Switched HTTP entry points (`createReservation`, `createMultiAssetReservation`, `createHold`, `confirmHold`) to `ensureBookableForNewSlot` with `hideRetired = role != ADMIN` (`404 ASSET_NOT_FOUND` for students on `RETIRED`), while `ReservationApi.bookBundle` keeps `hideRetired = false` (`409 ASSET_NOT_BOOKABLE`) so Projects flows stay consistent with `ProjectReservationFreshReadIT` |
| **Item 5** | `ReservationHoldRepository` | Converted `expireOldHolds` to PostgreSQL native `UPDATE` with `ORDER BY id ASC FOR UPDATE SKIP LOCKED` and `version = version + 1` |
| **Item 7a** | `CalendarFeedService` | Replaced per-asset `catalogApi.getAsset` loop with one `catalogApi.findAssetsByIds(assetIds)` batch call |
| **Item 7b** | `SubstituteStrategy`, `SameModelStrategy`, `SameCategoryStrategy`, `MaintenanceImpactSimulator`, `ReassignmentBookingProcessor` | Made `isCandidateFree` required on `SubstituteStrategy`, added `supportsLazyPool()` / `orderedPool` checked by both `MaintenanceImpactSimulator` and `ReassignmentBookingProcessor`, excluded `damaged.model()` in `SameCategoryStrategy`, lazily cached candidate pools once per `simulate()`, and short-circuited on the first free candidate |
| **Item 9** | `ReservationService` | Called `ReservationServiceSupport.confirmOwnedHoldsForSlots` inside `extendReservation` after `ensureNoActiveHoldOverlap` |
| **Item 12** | `V2026_12_06_0010__reassignment_add_incident_fk.sql`, `ReassignmentRollbackIT` | Added nullable `fk_reassignment_log_incident` referencing `incident_reports(id)` and replaced synthetic `INCIDENT_ID = 888L` in `ReassignmentRollbackIT` with a persisted `incident_reports` row |
| **Item 13** | `CodingConventionsArchitectureTest`, `ModuleBoundaryArchitectureTest` | Rules 2/9/11b now check public or `@*Mapping` controller methods; Rule 6 inspects all persisted enum fields on `@Entity` classes; `ModuleBoundaryArchitectureTest` adds `.admin..` and `config..`/`messaging.. -> project..` guards |
| **Item 14** | `ReassignmentServiceTest`, Swagger DTOs/controllers, `docs/api-contract.md` | Replaced `Instant.now()` with `clock.instant()` in `ReassignmentServiceTest`; fixed `08:00-20:00` and `10:01:00`/`55s` Swagger examples; aligned `/cancel` (removed `INVALID_RESERVATION_STATUS_TRANSITION`), `403 USER_DISABLED` on the 7 user-facing lock-checking mutation endpoints + `409 BOOKING_OWNER_DISABLED` on check-out, `409 SLOT_HELD`, `404 ASSET_NOT_FOUND`, waitlist cleanup on transfer accept, and `BatchCancelResponse` in `docs/api-contract.md` |

### Verification
- `cd backend && ./gradlew spotlessApply build jacocoTestReport` — **BUILD SUCCESSFUL** (**1,793** executed JUnit tests across **167** suites, `0` skipped, `0` failed; JaCoCo **98.3%** global line coverage `4,521 / 4,597` and **93.4%** branch coverage `1,668 / 1,786`, including `ProjectReservationFreshReadIT` after rebasing onto `origin/main`).
