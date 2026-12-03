# 75. Clearer Move and Cancel Notification Texts (`#399`)

## Part 1: In simple terms

During live demos and real usage, students read the notification messages rather than database IDs. Previously, move/cancel messages omitted the slot date/time, the strategy used, or even showed raw IDs like `asset #10` in the preventive cascade. Now every reassignment, force-cancellation, and preventive cascade notification names:
- the **slot date and time** (e.g., `Mon, 2 Nov 14:00–16:00`),
- the **original equipment name** and (when moved) the **substitute equipment name**, and
- the **matching strategy** (`same model substitute` or `same category substitute`), making the Strategy pattern directly visible on screen.

---

## Part 2: Technical details

### Changes
- **`ReassignmentBookingProcessor.java`:** Extended `ReassignmentExecutionResult` with `strategyName` so `ReassignmentService` can format the exact strategy (`SameModelStrategy` -> `same model`, `SameCategoryStrategy` -> `same category`).
- **`ReassignmentService.java`:** Updated `handle(AssetDamagedEvent)` and `handle(AssetRetiredEvent)` move and force-cancel notifications to include `sourceAsset.name()`, `substituteAssetName`, formatted slot (`EEE, d MMM HH:mm–HH:mm`), and human-readable strategy label.
- **`ReservationLifecycleService.java`:** Passed `currentAsset` (`AssetSummary`) into `tryPreventiveMove` so both the audit `moveToAsset` reason and the `Proactive Reservation Reassignment` notification include `overdueAsset.name()`, `sub.name()`, slot day/time, and `(same model substitute)` instead of raw `asset #<id>`.
- **Tests:** Updated assertions in `ReassignmentServiceTest`, `ReassignmentBookingProcessorTest`, and `ReservationLifecycleServiceTest`.
