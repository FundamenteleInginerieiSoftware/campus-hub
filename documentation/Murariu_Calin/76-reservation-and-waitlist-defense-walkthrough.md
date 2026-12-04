# 76. Defense Walkthrough: `ReservationService` & `WaitlistService` (`#401`)

## Part 1: In simple terms

`ReservationService` (along with its extracted query/desk/sweep collaborators `ReservationQueryService`, `ReservationDeskService`, and `ReservationLifecycleTransitionService`) and `WaitlistService` enforce every campus booking rule under real PostgreSQL concurrency without deadlocks or double bookings. This walkthrough summarizes:
1. How bookings, extensions, bundles (`ReservationService`), reads/availability (`ReservationQueryService`), desk handoffs (`ReservationDeskService`), and lifecycle sweeps (`ReservationLifecycleTransitionService`) work together.
2. Why every write path obeys one strict **global lock order** (`Quota -> Reservation -> Asset -> Transfer -> Waitlist -> Hold`).
3. How `WaitlistService` promotes waiters in strict FIFO order using a two-step peek-then-lock loop (`RETRY_FOR_EARLIER_HEAD`) so it never skips earlier students and never deadlocks.
4. Why **preventive cascade moves** (proactively moving a student off an unreturned `OVERDUE` unit) show up on the booking (`originalAssetId`) and in `audit_logs`, **not** in `reassignment_log`.

---

## Part 2: Technical details

### 1. Global Lock DAG (Deadlock Prevention)

Every `@Transactional` write path in `reservation` and `reassignment` acquires locks strictly in this directed acyclic order (never backwards):

```
Quota (pg_advisory_xact_lock(1, userId), sorted userId ASC if >1)
  └─▶ Reservation (SELECT ... FOR UPDATE, id ASC)
        └─▶ Asset (CatalogApi.lockForBooking(assetId), id ASC)
              └─▶ Transfer (ReservationTransfer FOR UPDATE)
                    └─▶ Waitlist (WaitlistEntry FOR UPDATE)
                          └─▶ Hold (ReservationHold FOR UPDATE, id ASC)
```

- **Why `Quota` is ALWAYS first:** Two concurrent bookings from the same student on *different* assets (e.g. Asset 1 and Asset 2) lock different asset rows, so only `pg_advisory_xact_lock(1, userId)` serializes them before counting `activeCount < 2`. Locking `Asset` before `Quota` would AB-BA deadlock with `cancelUpcomingReservationsForUser` or `WaitlistService`.
- **Active-user re-check after `Quota`:** `ReservationServiceSupport.requireActiveUserAfterLock` calls `UserApi.findActiveRole(userId)` *after* acquiring `Quota`, closing the race where an admin disables a user right before they book.

---

### 2. Core Reservation Flows (`ReservationService` & Extracted Collaborators)

| Flow | Service & Methods | Lock Order & Key Rules |
|---|---|---|
| Single / bundle booking | `ReservationService`: `createReservation`, `createMultiAssetReservation`, `bookBundle` | Validates Mon–Fri hours (`08:00–20:00`), `:00/:30` alignment, `30m–4h` duration, 14-day horizon → locks `Quota` + checks active user → locks `Asset`(s) (`id ASC` for bundles) → checks `isBookable` & `existsOverlap` & active holds → checks quota (`< 2` active sessions for `STUDENT`, bundle = 1 session) → confirms student's own overlapping holds (`confirmOwnedHoldsForSlots`) → saves & audits |
| Reads & availability | `ReservationQueryService`: `getMyReservations`, `getMySummary`, `getAdminReservations`, `getBundle`, `getById`, `checkAvailability`, `isAssetFree`, `findUpcomingActiveByAsset`, `findCurrentCheckout`, `usedMinutesByAsset` | Read-only queries (`ReservationApi` read methods delegate here); `getMySummary` computes checked-out session minutes in PostgreSQL via `sumUsedMinutesByUserId` |
| Cancel / cancel bundle | `ReservationService`: `cancelReservation`, `cancelBundle` | Locks `Reservation` (`findByIdForUpdate` / `findByBundleIdForUpdate` `ORDER BY id ASC`) → transitions to `CANCELLED` → cancels pending P2P transfer → publishes `SlotFreedEvent` (`AFTER_COMMIT` triggers waitlist promotion) |
| Extend active booking | `ReservationService`: `extendReservation` | Locks `Quota` → `Reservation` → `Asset` → rejects bundles, ended slots, or `CONFIRMED` past `startTime + 30m` → checks extension interval `[oldEnd, newEnd]` for overlaps & holds |
| Desk check-out / return | `ReservationDeskService`: `checkOutReservation`, `returnReservation` | Locks `Reservation` → `Asset` → enforces `[-15m, +30m]` check-out window (and `< endTime`) → on return (from `CHECKED_OUT` or `OVERDUE`), publishes `SlotFreedEvent` |
| Reassignment callbacks | `ReservationService`: `moveToAsset`, `forceCancel` | Called in `REQUIRES_NEW` by `ReassignmentBookingProcessor` (or preventive cascade): locks `Reservation` → checks `expectedSourceAssetId` guard (`#319`) → locks new `Asset` (for `moveToAsset`) → checks availability & active holds → updates asset / force-cancels and returns locked `Optional<Long>` owner ID |
| Account disable & sweeps | `ReservationService.cancelUpcomingReservationsForUser`; `ReservationLifecycleTransitionService`: `markNoShow`, `markOverdue`, `markPickupReminded`, `markReturnReminded` | `cancelUpcomingReservationsForUser` locks `Quota -> Reservation (id ASC)` and cancels unconditionally (so the admin `cancel-upcoming` endpoint never skips); the "skip if re-enabled" guard (`findActiveRole` after lock) lives in `UserDisabledReservationListener`. Sweep helpers lock single `Reservation` rows per `REQUIRES_NEW`-style call so one conflict never rolls back the batch |

---

### 3. `WaitlistService` Promotion Loop (`com.campus.reservation.service.WaitlistService`)

`processPromotionsForAsset(Long assetId)` cannot hold locks across a whole asset queue while checking multiple students' quotas (doing so would lock `Asset` before `Quota(studentB)` and deadlock). Instead it loops in two short `REQUIRES_NEW` phases:

1. **Phase A — Lock-free peek (`requiresNewReadOnlyTx`, `peekNextCandidate`):**
   - Checks `AssetStatus` (`RETIRED` → `EXPIRE_RETIRED`; non-`AVAILABLE` → `NONE`).
   - Scans `WAITING` entries ordered `(createdAt ASC, id ASC)`, skipping past-start or still-occupied slots, and returns the first promotable `expectedUserId`.
   - If no waiting entry is promotable *and* at least one past-start entry (`!startTime.isAfter(now)`) was seen, returns `EXPIRE_ONLY` so `expirePastEntriesForAsset` marks those past entries `EXPIRED` cleanly without promoting anyone.
2. **Phase B — Locked promotion step (`requiresNewTx`, `processNextPromotionStep`):**
   - Acquires `Quota(expectedUserId)` **FIRST**, `Asset(assetId)` **SECOND**, then `WaitlistEntry FOR UPDATE` **THIRD**, and owned `Hold FOR UPDATE` **LAST**.
   - Re-evaluates live `WAITING` entries from the head of the queue (never caching skipped IDs).
   - **Why `RETRY_FOR_EARLIER_HEAD` exists (bounded by `MAX_HEAD_CHANGE_RETRIES = 10`):** Between Phase A and Phase B, an earlier FIFO waiter's conflicting slot may have been cancelled. If Phase B discovers an eligible entry ahead in the queue belonging to a *different* user (`!entry.getUserId().equals(expectedUserId)`), it **cannot** lock that user's `Quota` while already holding `Asset` (DAG violation). Returning `RETRY_FOR_EARLIER_HEAD` exits Phase B cleanly, releasing all locks, and the outer `while (true)` loop immediately re-peeks the new FIFO head so its `Quota` is acquired first.
   - Disabled users are marked `EXPIRED`; full-quota students (`>= 2` active sessions) are marked `SKIPPED_QUOTA_FULL`; eligible waiters have any overlapping own holds confirmed, receive a `CONFIRMED` reservation, and are notified `AFTER_COMMIT`.

---

### 4. Defense FAQ: Why aren't preventive-cascade moves in `reassignment_log`?

When `ReservationLifecycleService` detects an unreturned `OVERDUE` asset, its preventive cascade proactively moves upcoming `CONFIRMED` reservations starting within 60 minutes to a free same-model substitute (`ReservationLifecycleService.tryPreventiveMove` → `ReservationService.moveToAsset`).

- **Why they don't appear in `reassignment_log`:** By module boundary architecture (`AGENTS.md` §5 and `ModuleBoundaryArchitectureTest`), `reassignment` depends on `reservation.api`, so `reservation` **may not** depend back on `reassignment` (otherwise a module cycle would exist).
- **Where they ARE recorded:** The moved reservation itself preserves `original_asset_id` (showing the `"Moved from ..."` badge in **My reservations**), `audit_logs` records the `REASSIGN_RESERVATION` action with `"Preventive cascade reassignment: ..."` reason, and the student receives the `"Proactive Reservation Reassignment"` notification naming both assets and the slot. `reassignment_log` specifically records disaster-recovery runs handled by the `reassignment` module on `AssetDamagedEvent` (`INCIDENT`) and `AssetRetiredEvent` (`RETIRED`).
