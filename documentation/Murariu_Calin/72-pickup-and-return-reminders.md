# 72. Pre-Pickup and Pre-Return Student Reminders (`#406`)

## Part 1: In simple terms

Instead of only penalizing no-shows and overdue returns after the fact, the reservation scheduler now sends proactive reminders:
- **~30 minutes before pickup:** reminds the student which unit to pick up and at what time, and points them to their Pickup pass.
- **~15 minutes before return:** reminds the student when the equipment is due back at the lab desk.

Each booking records whether its pickup or return reminder was already sent, so even if the job runs every minute, each student receives each reminder at most once.

---

## Part 2: Technical details

### Schema & Entity
- **Migration:** `V2026_12_03_0855__reservation_add_reminder_columns.sql` adds nullable `pickup_reminded_at` and `return_reminded_at` (`TIMESTAMP`) columns to `reservations`, plus partial indexes `idx_reservations_pickup_reminders` and `idx_reservations_return_reminders`.
- **`Reservation`:** Added `pickupRemindedAt`, `returnRemindedAt`, `markPickupReminded(LocalDateTime)`, and `markReturnReminded(LocalDateTime)`. `extendEndTime(...)` clears `returnRemindedAt` so extended bookings are reminded again before the new end time, and `transferOwnership(...)` clears `pickupRemindedAt` so the new student still gets a pickup reminder.

### Queries, Locking & Scheduling
- **`ReservationRepository`:** `findConfirmedDueForPickupReminder(now, horizon)` and `findCheckedOutDueForReturnReminder(now, horizon)`.
- **`ReservationService`:** `@Transactional` `markPickupReminded(id, 30)` and `markReturnReminded(id, 15)` acquire `findByIdForUpdate`, re-verify status, null timestamp, and window against `Clock`, and return `Optional<ReminderTarget>` with the locked owner `userId` and asset/time metadata.
- **`ReservationLifecycleService.sendUpcomingReminders()`:** `@Scheduled` job (default `60000 ms` delay) batch-loads asset names via `CatalogApi.findAssetsByIds`, commits each mark per reservation, and calls `NotificationService.notifyUser` after commit.

### Tests
- `ReservationTest` (`markPickupReminded` / `markReturnReminded` status guards rejecting invalid booking states).
- `ReservationLifecycleServiceTest` (fixed `Clock`: empty short-circuit, return-only sweep, both reminder paths, exact `CatalogApi.findAssetsByIds` asset-ID batching, fallback on catalog failure, skipping concurrent/already-reminded rows).
- `ReservationServiceTest` (fixed `Clock`: idempotency on repeated `markPickupReminded` / `markReturnReminded`).
- `ReservationRepositoryTest` (`@DataJpaTest` against PostgreSQL 18 verifying status, window bounds, and null-timestamp filtering).
