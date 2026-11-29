# 66 — PITest Mutation Hardening Across Reservations & Reassignment

## Part 1: In simple terms

Mutation testing (`./gradlew pitest`) intentionally injects tiny bugs into compiled code (such as flipping `<` to `<=`, dropping a validation call, or returning `0`) and checks whether our unit tests catch them. After merging the recent waitlist, maintenance simulator, next-free-slots, and concurrency PRs, we ran PITest across the backend and found 51 surviving or uncovered mutants in `reservation` and `reassignment` (`common.time` already had 0).

This PR adds focused, one-rule-per-test unit tests (and removes one redundant counter in `cancelBundle`) so every real business rule in `reservation` and `reassignment` is guarded by a clear test with an explanatory `.as(...)` failure message. Mutation coverage across Calin's modules rose to **98.4% (906 / 921 killed)** with **0 uncovered mutants** (down from 51 to 15, where the remaining survivors are equivalent/logging/sleep-math mutants).

## Part 2: Technical details

### Mutation Testing Summary (`./gradlew pitest`)

| Scope | Before | After |
|---|---|---|
| Global backend mutation score | 1630 / 1737 (94%), 51 `NO_COVERAGE` | **1665 / 1736 (96%)**, 29 `NO_COVERAGE`, **98% test strength** |
| Calin's modules (`reservation`, `reassignment`, `common.time`) | 51 `SURVIVED` + `NO_COVERAGE` | **906 / 921 killed (98.4%)**, **0 `NO_COVERAGE`**, 15 `SURVIVED` (mostly equivalent/logging/sleep-math) |

### Changes by File

| File | Mutants Killed / Change |
|---|---|
| `ReservationService.java` | Replaced redundant `cancelledCount` counter in `cancelBundle` with `cancelledAssetIds.isEmpty()` (eliminating the `cancelledCount++` → `cancelledCount--` survivor) |
| `ReservationServiceTest.java` | Verified `eventPublisher.publishEvent(new SlotFreedEvent(ASSET_ID))` in `cancelReservationOwnerBeforeStartSucceeds` |
| `ReservationHoldServiceTest.java` | Added tests for `sweepExpiredHolds` returning `0` (no `SlotFreedEvent` published) and `confirmHold` throwing `404 HOLD_NOT_FOUND` when the hold disappears before `findByIdForUpdate` |
| `IcsWriterTest.java` | Added exact 75-byte RFC 5545 boundary test (`doesNotFoldLineOfExactly75Bytes`) |
| `MaintenanceImpactSimulatorTest.java` | Added exact 90-day maintenance window boundary test (`simulate_acceptsExact90DayWindow`) |
| `ReassignmentBookingProcessorTest.java` | Asserted `moveToAsset` is called exactly once (no retries) on non-transient `RuntimeException` |
| `WaitlistServiceTest.java` | Added 11 focused unit tests + audit/lock assertions covering `WaitlistEntry` state transition guards, `TransactionTemplate` `REQUIRES_NEW`/`readOnly` wiring, `joinWaitlist` slot validation, `getMyWaitlist` paging & offset validation, `cancelWaitlistEntry` happy path + 404 + audit, `cancelWaitingEntriesForUser` audit, `processPromotionsForAsset` (`EXPIRE_ONLY`, `EXPIRE_RETIRED`, status transitions between peek and lock, past-entry expiry under lock, `MAX_HEAD_CHANGE_RETRIES` boundary, `SKIP_WAITLIST_QUOTA_FULL` audit), `findAssetIdsWithWaitingEntries`, and `expireStaleEntries` |
