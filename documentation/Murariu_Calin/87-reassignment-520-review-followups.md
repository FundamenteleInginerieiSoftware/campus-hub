# PR #520 Non-Blocking Review Follow-Ups (`ReassignmentAdminSearchTest`, Overload Removal & Docs Sync) (Murariu Călin)

**Role:** Member 3 (Reservations, Auto-Reassignment Engine & SQA Test Lead)  
**Date:** 2026-12-06  
**Files:** `backend/src/main/java/com/campus/reassignment/service/ReassignmentService.java`, `backend/src/test/java/com/campus/reassignment/service/ReassignmentAdminSearchTest.java`, `ReassignmentServiceTest.java`, `SubstituteStrategyTest.java`, `backend/src/test/java/com/campus/reservation/service/ReservationServiceTest.java`, `docs/api-contract.md`, `docs/whats-left.md`  
**PR:** #522 (`Refs #469`, follow-up to `#520`)

---

## Part 1: In simple terms

In PR `#520` (merged on `main` as `4864c472`), Matei and Ștefania approved the implementation and left non-blocking follow-up suggestions. This small follow-up PR applies all of them:

- **Focused PostgreSQL test of the filter `Specification` (Matei #1):** Added `ReassignmentAdminSearchTest` (`@DataJpaTest`) seeding logs from two incidents plus one retirement row (`incidentId = null`) and both outcomes (`REASSIGNED`, `FORCE_CANCELLED`), proving `null/null` newest-first + `id DESC` tie-breaker, `incidentId`-only filtering, `outcome`-only filtering, and combined `incidentId + outcome` filtering against PostgreSQL 18.
- **Single `getLogs` method on `ReassignmentService` (Ștefania #1):** Removed the redundant two-argument `getLogs(int, int)` overload and updated `ReassignmentServiceTest` to call the four-argument `getLogs(null, null, page, size)` directly.
- **Owner-batch & PITest `NO_COVERAGE` cleanup:** Added unit tests in `ReservationServiceTest` verifying both that `findOwnerIdsByReservationIds(null)` / `List.of()` never queries the repository and that non-empty `ReservationOwnerProjection` rows map cleanly to `id -> userId`, added assertions on `SubstituteStrategy.supportsLazyPool()` / `orderedPool(...)` defaults in `SubstituteStrategyTest` covering the remaining `NO_COVERAGE` lines identified by PITest, and documented in `docs/api-contract.md` that `userId` may be `null` if a reservation no longer exists.
- **`docs/whats-left.md` policy fix (Matei #2 & Ștefania #2):** Reverted the direct `docs/whats-left.md` edit from `#520` so manual Windows Narrator completion flows solely through `#520`'s status note during Matei's weekly fold.

---

## Part 2: Technical details

| Review item | Change |
|---|---|
| **Matei #1** | Added `backend/src/test/java/com/campus/reassignment/service/ReassignmentAdminSearchTest.java` (`@DataJpaTest`); clarified `ReassignmentServiceTest.getLogsForwardsFiltersNewestFirstSortAndBatchOwnerLookup`. |
| **Ștefania #1** | Removed `ReassignmentService.getLogs(int, int)` and pointed existing unit tests in `ReassignmentServiceTest` at `getLogs(null, null, page, size)`. |
| **Matei #3 + PITest** | Added `ReservationServiceTest.findOwnerIdsByReservationIds_returnsEmptyMapWithoutQueryWhenNullOrEmpty` and `findOwnerIdsByReservationIds_mapsProjectionRowsToOwnerIds`, plus default `supportsLazyPool`/`orderedPool` checks in `SubstituteStrategyTest`; updated `ReassignmentLogResponse.userId` comment in `docs/api-contract.md`. |
| **Matei #2 / Ștefania #2** | Restored `docs/whats-left.md` line 125 (`Open from #469: P2-2 AWS time check, manual Narrator pass`) per `AGENTS.md` §4 so `scripts/fold-status.py` updates `docs/whats-left.md`. |
