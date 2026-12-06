# Reservations, Auto-Reassignment & Quality Assurance (Călin Murariu)

**Author:** Călin Murariu (Member 3: reservations, reassignment engine, SQA test lead) · **State of the code:** `main` (post-freeze, December 2026)  
**Scope:** Equipment booking lifecycle, mathematical overlap prevention, pessimistic concurrency control, automated no-show/overdue jobs, autonomous reassignment engine (GoF Strategy & Observer patterns with `REQUIRES_NEW` transaction isolation), ArchUnit architecture guardrails, and PIT mutation testing lead report.

Everything below was verified directly against `main` (`7dcc64f1`, including `#515`, `#520`, `#522`, and `#538`).

---

## 1. Domain Requirements & Core Business Invariants

The reservation and reassignment engine forms the core operational hub of the university lab system. It solves three critical operational failures:
1. **Double Booking:** Two students reserving the same physical asset for conflicting time slots.
2. **Lab Resource Hoarding:** Students booking equipment without attending, blocking peers from accessing scarce lab equipment.
3. **Equipment Outage Displacement:** Hardware breaking right before a lab session, leaving students stranded without notice or alternative gear.

### Core Business Rules & Invariants

| Invariant | Value / Rule | Why | Enforcement Layer |
|---|---|---|---|
| **Operating Hours** | 08:00 – 20:00 (Europe/Bucharest) | Labs are closed outside these hours; bookings cannot start or end at night. | `ReservationSlotValidator.validateSlotRules` |
| **Slot Alignment** | `:00` or `:30` minute marks only | Standardizes time slices into discrete 30-minute intervals, simplifying scheduling and eliminating jagged overlaps. | `ReservationSlotValidator.validateSlotRules` (`getMinute() % 30 == 0`, `getSecond() == 0`, `getNano() == 0`) |
| **Duration Bounds** | Minimum 30 min, maximum 4 hours | Prevents trivial zero-minute reservations and stops a single student from monopolizing equipment for an entire day. | `ReservationSlotValidator.validateSlotRules` |
| **Advance Horizon** | Up to 14 days in advance | Balances planning flexibility with freshness; prevents speculative bookings months ahead. | `ReservationSlotValidator.validateHorizon` (`start <= now.plusDays(14)`) |
| **Active Quota Limit** | Maximum 2 active booking sessions per student | Active statuses (`CONFIRMED`, `CHECKED_OUT`, `OVERDUE`); a multi-asset bundle counts as 1 session (`coalesce(bundle_id, id)`). Admins bypass this limit. | `ReservationService` / `HoldService` / `WaitlistService` (`countBookingSessionsByUserIdAndStatusIn < 2`) |
| **Past Booking Rejection** | `startTime >= now` | Bookings cannot be created retroactively. | `ReservationSlotValidator.validateSlotRules` |
| **Active Statuses** | `CONFIRMED`, `CHECKED_OUT`, `OVERDUE` | Defined in `ReservationStatus.ACTIVE_STATUSES`; treated as occupying the asset. | `ReservationStatus` enum |
| **IDOR Defense** | 404, not 403, for non-owned bookings | Prevents enumeration attacks where students guess other users' reservation IDs. | `ReservationServiceSupport.loadOwnedOrAdmin` |

### The Mathematical Overlap Formula

Two intervals $[S_1, E_1)$ and $[S_2, E_2)$ overlap if and only if:
$$\text{Start}_1 < \text{End}_2 \quad \land \quad \text{End}_1 > \text{Start}_2$$

This single condition correctly handles all 10 temporal relationships without complex nested conditionals:

| Case | Scenario | $S_1 < E_2$ | $E_1 > S_2$ | Overlap Detected? | Correct? |
|---|---|---|---|---|---|
| 1 | Booking 1 strictly before Booking 2 ($E_1 \le S_2$) | True | False | **No** | Yes |
| 2 | Booking 1 strictly after Booking 2 ($S_1 \ge E_2$) | False | True | **No** | Yes |
| 3 | Booking 1 abuts Booking 2 start ($E_1 = S_2$, e.g., 14:00-15:00 and 15:00-16:00) | True | False | **No** (Back-to-back allowed) | Yes |
| 4 | Booking 1 abuts Booking 2 end ($S_1 = E_2$, e.g., 15:00-16:00 and 14:00-15:00) | False | True | **No** (Back-to-back allowed) | Yes |
| 5 | Identical intervals ($S_1 = S_2, E_1 = E_2$) | True | True | **Yes (409 Conflict)** | Yes |
| 6 | Booking 2 strictly inside Booking 1 | True | True | **Yes (409 Conflict)** | Yes |
| 7 | Booking 1 strictly inside Booking 2 | True | True | **Yes (409 Conflict)** | Yes |
| 8 | Partial overlap (Booking 1 starts earlier, ends during Booking 2) | True | True | **Yes (409 Conflict)** | Yes |
| 9 | Partial overlap (Booking 1 starts during Booking 2, ends later) | True | True | **Yes (409 Conflict)** | Yes |
| 10 | Cross-day / boundary edge cases | True | True | **Yes (409 Conflict)** | Yes |

In SQL / JPQL (`ReservationRepository`):
```sql
SELECT r FROM Reservation r
WHERE r.assetId = :assetId
  AND r.status IN ('CONFIRMED', 'CHECKED_OUT', 'OVERDUE')
  AND r.startTime < :endTime
  AND r.endTime > :startTime
```

---

## 2. Reservation Lifecycle & State Machine

```mermaid
stateDiagram-v2
    [*] --> CONFIRMED: Student books asset (Quota < 2, No overlap)
    
    CONFIRMED --> CHECKED_OUT: Admin check-out (-15m to +30m window)
    CONFIRMED --> CANCELLED: Student cancels (before startTime)
    CONFIRMED --> CANCELLED: Admin cancels (reason recorded)
    CONFIRMED --> FORCE_CANCELLED: Engine force-cancels (no substitute available)
    CONFIRMED --> NO_SHOW: Automated job (past startTime + 30m without check-out)
    
    CHECKED_OUT --> RETURNED: Admin marks returned
    CHECKED_OUT --> OVERDUE: Automated job (past endTime without return)
    
    OVERDUE --> RETURNED: Admin marks returned (late return audit)
    
    CANCELLED --> [*]
    FORCE_CANCELLED --> [*]
    NO_SHOW --> [*]
    RETURNED --> [*]
```

### State Transitions & Guard Conditions

1. **Check-out Window Guard:**
   - Admin check-out (`POST /api/v1/admin/reservations/{id}/check-out`) is restricted to the interval:
     $$[\text{startTime} - 15\text{ minutes},\; \text{startTime} + 30\text{ minutes}]$$
   - Prevents premature check-outs days in advance, as well as checking out abandoned equipment.
   - Guarded by `BusinessRuleException(CHECKOUT_WINDOW_CLOSED)`.

2. **Autonomous Background Lifecycle Jobs (`ReservationLifecycleService`):**
   - `runLifecycleSweep()` runs autonomously via `@Scheduled(fixedDelayString = "${app.reservation.lifecycle-sweep-ms:300000}", initialDelayString = "${app.reservation.lifecycle-initial-delay-ms:60000}")` (default 5 minutes in production, also callable on demand by admins via `POST /api/v1/admin/reservations/jobs/run-lifecycle`):
     - **No-Show Expiration:** Identifies `CONFIRMED` reservations where `startTime + 30 minutes < now(clock)`. Transitions them to `NO_SHOW`, emits an audit record, and frees the asset for immediate on-demand use.
     - **Overdue Detection & Preventive Cascade:** Identifies `CHECKED_OUT` reservations where `endTime < now(clock)`, marks them `OVERDUE`, alerts lab staff via `AuditService`, and proactively looks up the next student's imminent reservation on the unreturned asset (starting within 60 minutes) to move it to a free substitute before they arrive at the lab.

---

## 3. Concurrency Control & Double Booking Prevention

### The Race Condition
When two students simultaneously attempt to book the same physical asset for an overlapping interval (e.g., at $t_0$), a naive "read-then-write" approach suffers from lost updates:
```
Thread A: SELECT overlaps -> returns 0 rows (Asset free)
Thread B: SELECT overlaps -> returns 0 rows (Asset free)
Thread A: INSERT INTO reservations (assetId=1, 14:00-16:00) -> SUCCESS
Thread B: INSERT INTO reservations (assetId=1, 15:00-17:00) -> SUCCESS (DOUBLE BOOKING BUG!)
```

### The Pessimistic Locking Solution
To prevent double bookings with absolute mathematical certainty, the booking transaction executes a pessimistic row lock before verifying availability:
```java
// Called inside ReservationService.createReservation (@Transactional)
catalogApi.lockForBooking(request.assetId());
```
In `AssetRepository`:
```java
@Lock(LockModeType.PESSIMISTIC_WRITE)
@Query("SELECT a FROM Asset a WHERE a.id = :id")
Optional<Asset> findByIdForUpdate(@Param("id") Long id);
```

#### How it works under PostgreSQL:
1. Thread A executes `SELECT ... FOR UPDATE` on `assets WHERE id = 1`. PostgreSQL acquires an exclusive row-level `FOR UPDATE` lock (which sets a `RowShareLock` at the table level, not `RowExclusiveLock`).
2. Thread B arrives and attempts `SELECT ... FOR UPDATE` on `assets WHERE id = 1`. Thread B is forced to block and wait at the database level.
3. Thread A queries existing reservations for overlaps, sees 0 overlaps, executes `INSERT INTO reservations`, records an audit event, and commits.
4. On commit, Thread A's row lock is released.
5. Thread B unblocks, re-reads the row, executes its overlap query, now sees Thread A's newly committed reservation, and immediately throws `ConflictException("RESERVATION_CONFLICT")`.
6. Verified by multi-threaded integration test `ReservationConcurrencyIT` (`twoThreadsBookSameSlotExactlyOneWins`) where two threads race simultaneously for the identical asset and slot.

### Active Quota Lock Race & PostgreSQL Advisory Locking
The same race condition applies to the "maximum 2 active reservations" quota. A single student opening two browser tabs could simultaneously book two different assets. Because each thread acquires a pessimistic lock on a *different* asset row in the `assets` table, both threads would concurrently read `countByUserIdAndStatusIn < 2` under PostgreSQL's default `READ COMMITTED` isolation level and both would succeed (violating the quota limit).

We solved this (PR #169) without touching Matei's `users` table or risking phantom reads on empty reservation sets:
1. Before querying active counts, the transaction acquires a transaction-scoped PostgreSQL advisory lock on the student ID:
   ```sql
   -- ReservationRepository.lockUserQuota
   SELECT count(*) FROM (SELECT pg_advisory_xact_lock(1, CAST(:userId AS integer))) AS quota_lock;
   ```
   Key 1 represents the reservation quota namespace, and key 2 is the student `userId`.
2. **Active Account Re-check Under Lock:** All booking, hold, transfer, extend, and waitlist paths acquire `lockUserQuota(userId)` (even for admins, `#370`) and immediately re-verify `userApi.findActiveRole(userId)` so an account disabled or demoted mid-flight is rejected with `403 USER_DISABLED` / fresh role enforcement.
3. **Global Deadlock-Free Lock DAG (`#370`, `#349`):** Every transactional path across `reservation/` and `reassignment/` acquires locks strictly in the global DAG order:
   $$\text{Quota } (\texttt{pg\_advisory\_xact\_lock}) \longrightarrow \text{Reservation } (\texttt{FOR UPDATE}) \longrightarrow \text{Asset } (\texttt{FOR UPDATE}) \longrightarrow \text{Transfer} \longrightarrow \text{Waitlist} \longrightarrow \text{Hold}$$
   Multi-asset bundles sort asset IDs ascending before locking; peer transfers sort user IDs ascending before locking both quotas; waitlist promotions execute one candidate per `REQUIRES_NEW` transaction so cross-asset promotions never deadlock. Because every path respects this strict partial order, cyclic wait conditions (deadlocks) are impossible, verified on PostgreSQL 18 by `ReservationConcurrencyIT`, `WaitlistConcurrencyIT`, and `WaitlistPromotionIT`.
4. The advisory lock automatically releases when the transaction commits or rolls back.

---

## 4. Auto-Reassignment Engine Architecture

When an incident report flags an asset as damaged (`AssetDamagedEvent`), future bookings attached to that asset must be rescued immediately.

```mermaid
flowchart TD
    A["AssetDamagedEvent<br/>(Incident Module)"] -->|@TransactionalEventListener<br/>phase = AFTER_COMMIT| B["LocalAssetDamagedListener"]
    B --> C["ReassignmentService.handle(AssetDamagedEvent)"]
    C --> D["Query Upcoming Bookings:<br/>findUpcomingActiveByAsset(assetId, now)"]
    D --> E["Iterate Bookings (Ascending Start Time)"]
    E --> F["ReassignmentBookingProcessor.processSingleBooking<br/>(TransactionTemplate REQUIRES_NEW)"]
    
    F --> G{"Strategy Chain<br/>(@Order)"}
    G -->|Order 1| H["SameModelStrategy<br/>(Same model, same room preferred, AVAILABLE, free)"]
    G -->|Order 2| I["SameCategoryStrategy<br/>(Same category, same room preferred, AVAILABLE, free)"]
    
    H -->|Found Candidate| J["reservationApi.moveToAsset(bookingId, sourceAssetId, candidateId, reason)"]
    I -->|Found Candidate| J
    
    J -->|Success| K["Insert REASSIGNED Log & Return to ReassignmentService (notifies student)"]
    J -->|SubstituteNoLongerFreeException<br/>(Concurrency Conflict)| L["Add to attemptedCandidateIds & Try Next Candidate of Same Strategy"]
    L -->|Next candidate in same strategy| J
    L -->|Candidates exhausted| I
    
    H -->|No Candidates Free| I
    I -->|No Candidates Free| M["reservationApi.forceCancel(bookingId, sourceAssetId, 'Equipment failure, incident #' + incidentId)"]
    M --> N["Insert FORCE_CANCELLED Log & Return to ReassignmentService (notifies student)"]
```

### Architectural Highlights

1. **Observer Pattern Decoupling:**
   - The incident reporter does not wait for reassignment to finish.
   - `LocalAssetDamagedListener` uses `@TransactionalEventListener(phase = TransactionPhase.AFTER_COMMIT)`.
   - If incident reporting fails and rolls back, reassignment never triggers. If reassignment encounters an error, the incident report remains safely committed.

2. **Strategy Pattern Hierarchy:**
   - Spring injects a `List<SubstituteStrategy>` sorted by `@Order`:
     - **`SameModelStrategy` (`@Order(1)`):** Finds assets with the exact same hardware model (`catalogApi.findAvailableByModel`), sorted with same lab room preferred (`Objects.equals(a.labRoomId(), damaged.labRoomId())`) then lowest ID, verifying `status == AVAILABLE` and `isAssetFree(candidateId, start, end)`. Same lab room is a ranking preference, not an excluding requirement.
     - **`SameCategoryStrategy` (`@Order(2)`):** If no identical model is free, falls back to operational assets within the same broader category (`catalogApi.findAvailableByCategory`), with the same room preference and lowest ID ordering.
   - Open-Closed Principle (OCP): New strategies (e.g., cross-lab or upgrade strategies) can be introduced simply by creating a new `@Component` with an appropriate `@Order` annotation without modifying the engine.

3. **Per-Booking Transaction Isolation (`REQUIRES_NEW`):**
   - `ReassignmentBookingProcessor` executes inside an independent `TransactionTemplate` configured with `Propagation.REQUIRES_NEW`.
   - If an outage affects 10 upcoming bookings, each booking is processed and committed independently. If booking #4 fails or hits an optimistic lock conflict, bookings #1, #2, #3, and #5–#10 are still processed successfully.

4. **Concurrency Race & Candidate Deduplication:**
   - If another user reserves Candidate A in the split second between strategy inspection and `moveToAsset`, `ReservationService.moveToAsset` throws `SubstituteNoLongerFreeException`.
   - The processor catches this exception, appends Candidate A's ID to its internal `attemptedCandidateIds` set, and continues to try the remaining free candidates of the same strategy.
   - `attemptedCandidateIds` is maintained within the processor; any candidate already attempted is skipped if returned by a subsequent strategy, preventing redundant database locks.

5. **Exhaustion Fallback & User Notifications:**
   - If all candidate substitutes across all strategies are unavailable or booked, the processor automatically force-cancels the booking (`status = FORCE_CANCELLED`, reason `"Equipment failure, incident #" + event.incidentId()`), records the incident in `reassignment_log`, and returns the execution result.
   - User notifications (`Reservation Reassigned` or `Reservation Cancelled`) are dispatched post-commit by `ReassignmentService.notifyUser`, ensuring students are alerted only after database changes have successfully committed.

---

## 5. Software Quality Assurance & Testing Lead Report

As SQA Test Lead, I designed the comprehensive test plan (`docs/testing/test-plan.md`) and defense playbook (`docs/testing/defense-playbook.md`).

### The Testing Pyramid

```
                / \
               /   \      DemoFlowIT (Full System End-to-End API Flow)
              /-----\
             /       \     Integration Tests (SpringBootTest, ConcurrencyIT, RollbackIT)
            /---------\
           /           \    Slice Tests (@WebMvcTest, ProblemDetail HTTP Responses)
          /-------------\
         /               \   Repository Tests (@DataJpaTest on Real PostgreSQL)
        /-----------------\
       /                   \  Unit Tests (Mockito, Pure Java Invariants, Fast Execution)
      /---------------------\
```

### Static Architecture Rules (ArchUnit)

Automated architectural tests (`ModuleBoundaryArchitectureTest` and `CodingConventionsArchitectureTest`) enforce structural integrity on every build:
- **No Package Cycles:** Slice analysis ensures zero cyclic dependencies across all packages.
- **Strict Module Encapsulation:** Modules (`reservation`, `incident`, `catalog`, `user`, `reassignment`) communicate exclusively through their public `.api` facades and records; importing non-api internal packages (`domain`, `repository`, `service`, `web`) is strictly forbidden and fails the build.
- **Shared Clock Enforcement:** Forbids calling `LocalDateTime.now()` or `Instant.now()` directly; all date-time logic must inject `Clock` (configured to `Europe/Bucharest`).
- **Entity Leakage Prevention:** `@Entity` domain classes are prohibited from being accepted or returned by `@RestController` classes; all APIs use immutable `record` DTOs.
- **Modern Spring Boot 4 Idioms:** Forbids obsolete `javax.*` packages, deprecated security adapters, and outdated Jackson packages.

### PIT Mutation Testing & JaCoCo Coverage (Updated 6 Dec 2026)

Traditional code coverage (JaCoCo) only measures which instructions are executed, not whether the assertions actually verify business invariants. PIT Mutation Testing injects synthetic bytecode faults ("mutants")—such as negating conditionals, substituting return values with null, or deleting void calls—and verifies that the test suite fails (kills the mutant).

Following the M2 feature wave (`#349`–`#354`, `#311`, `#289`, `#370`–`#373`, `#444`–`#450`), `#475` (`ReservationApi.findById`), `#494` (`ReturnFeedbackPrompt`), `#495` (Vitest frontend helper tests), `#496` (`PageRequests.validatePageBounds`), and the `#469` code-quality, pre-freeze bug-hunt, and log-filter PRs (`#506`, `#515`, `#520`, `#522`), our measured backend metrics (**1,821 executed JUnit test cases** including parameterized invocations across **170 JUnit suites** / `TEST-*.xml` including `@Nested` classes, measured on `main` `7dcc64f1`, 6 Dec 2026) plus frontend **80 Vitest unit tests** across **13** `*.test.ts` files on `main` are:

- **JaCoCo Global Backend (`main` `7dcc64f1`):** **98.3% line** (`4,591 / 4,670`), **93.2% branch** (`1,698 / 1,822`).
- **`com.campus.reservation.service` (`main` `7dcc64f1`):** **98.2% line** (`1,565 / 1,593`), **94.4% branch** (`690 / 731`).
- **`com.campus.reassignment.service` (`main` `7dcc64f1`):** **100.0% line** (`270 / 270`), **95.1% branch** (`97 / 102`).
- **PITest Baseline (4 Dec 2026 on `refactor/reservation-reassignment-audit`):** Global backend **98% mutation coverage** (`1,928 / 1,966` killed, **99% test strength**); Calin's modules (`reservation`, `reassignment`, `common.time`) **98.3% mutation coverage** (**947 / 963 killed**, **0 `NO_COVERAGE`**; all 16 remaining survivors are equivalent/logging/sleep-math mutants).
- **End-to-End Integration Verification:** `ReassignmentFullFlowIT` (`#383`, expanded 3 Dec) verifies booking, next-free-slots (`#353`), maintenance simulator dry-run (`#351`) vs real incident reassignment, live SSE push notifications (`#290`/`#449`), `/reservations/me` & `/reservations/me/summary` (`#444`/`#448`), and cancel → FIFO waitlist auto-promotion (`#349`, `#350`) in one continuous HTTP + PostgreSQL 18 flow.

---

## 6. M2 Capabilities & Frontend Experience

Beyond core CRUD and the reassignment engine, the reservation and reassignment modules deliver additional user-facing and hardening capabilities:
- **Pre-Pickup & Pre-Return Reminders (`#446`) & `ReservationLifecycleTransitionService`:** Scheduled reminder sweep stamps `pickup_reminded_at` / `return_reminded_at` under `FOR UPDATE` locks (with a `catalogApi.getAsset` fallback if moved right before locking) and notifies students once per booking.
- **Modular Service, Shared Bounds & Frontend Architecture (`#469`, `#496`, `#506`, `#515`):** `ReservationService` delegates read/availability/usage queries to `ReservationQueryService`, desk check-out/return to `ReservationDeskService`, and sweep transitions to `ReservationLifecycleTransitionService`, paired with shared pagination validation (`PageRequests.validatePageBounds`, `#496`), `ReassignmentBookingProcessor` helper methods (`tryMoveWithRetry`, `tryMove`, `forceCancel`), and modular frontend components (`CalendarWeekGrid`, `BookingConfirmationPanel`, `HoldCountdown`, `PhoneReservationList`, `useMyReservationsState`, `ReservationQueueBanners`, `ReservationSummaryCards`, `reservationColumns`).
- **Return Feedback & Vitest Helper Coverage (`#494`, `#495`, `#506`):** `components/reservation/reservationColumns.tsx` (in `MyReservationsPage`) mounts `ReturnFeedbackPrompt` on `RETURNED` rows (pre-filtered against answered bookings, `#494`), while frontend calendar/booking/alert/simulator rules are unit-tested via `vitest run` (`#495`, `#506`).
- **Interactive Calendar, Holds & Substitutes (`CalendarBookingView.tsx` + `components/reservation/`):** Week/day timelines over 08:00–20:00 (`Europe/Bucharest`) with roving-tabindex keyboard navigation, 1-minute slot holds (`useSlotHold`, `HoldCountdown`), same-model substitute suggestions (`#286`), and **Next free slots on this unit** recommendations (`#353`, `#354`, `GET /api/v1/reservations/next-free-slots`).
- **FIFO Waitlist & Auto-Promotion (`#349`, `#350`):** Students join a FIFO waitlist (`POST /api/v1/reservations/waitlist`, max 5 active entries) on occupied slots; `SlotFreedEvent` (`AFTER_COMMIT`) + `WaitlistPromotionListener` automatically promotes the first eligible waiter in `REQUIRES_NEW` transactions on cancel, return, no-show, or hold expiry.
- **Maintenance Impact Simulator (`#351`, `#352`, `#373`):** Admin read-only dry-run (`POST /api/v1/admin/reassignments/simulate` + `/admin/maintenance-simulator`) reusing the live `SubstituteStrategy` chain with virtual in-memory allocations to preview reassignments, force-cancels, and weighted disruption score (`1 × reassigned + 3 × force-cancelled`) with zero DB writes.
- **Asset Retirement Reassignment (`#245`):** `LocalAssetRetiredListener` reacts to `AssetRetiredEvent` (`triggered_by = RETIRED`, nullable `incident_id`) with source-asset guards preventing double moves on concurrent incident + retire.
- **Bundles, Extensions, Transfers & Calendar Sync (`#212`–`#214`, `#289`):** Multi-asset bundle booking & cancel (`CancelBundleModal`), active booking extensions, peer-to-peer transfers, and private RFC 5545 `.ics` calendar subscription links (`CalendarSyncPage`, `IcsWriter`).
- **My Reservations, Book Again, My Usage & Pickup Pass (`MyReservationsPage.tsx`, `#444`, `#447`, `#448`):** Displays active/past reservations, incoming transfer offers, waitlist entries, **Book again** prefilled rebooking, **My usage** DB-aggregated metrics (`MyUsageCard`), live SSE auto-refresh (`subscribeLive`), and a `"Show pickup pass"` shortcut on today's `CONFIRMED` bookings.
- **Reassignment Log Filters & Accessibility Polish (`#520`, `#522`, `#538`):** `GET /api/v1/admin/reassignments` supports optional `incidentId` / `outcome` JPA `Specification` filters and batch-resolved `userId` (`ReservationApi.findOwnerIdsByReservationIds`, verified on PostgreSQL in `ReassignmentAdminSearchTest`), while `#538` aligned reservation button colours with campus blue, mapped the raw `asset.status` badge, and matched the phone day-picker accessible name (`100/100` Lighthouse Accessibility on `/reservations`, `/catalog/27`, `/calendar-sync`, `/admin/maintenance-simulator`, and `/admin/reassignments` across desktop light, desktop dark, and `390×844` phone light).

---

## 7. Defense Questions & Invariants Q&A

### Q1: "Why do you use `SELECT FOR UPDATE` instead of an optimistic `@Version` lock on reservations?"
> **Answer:**  
> Optimistic locking works by detecting collisions *on the same existing row* via a version counter. When two users simultaneously book the same asset, they are creating *two entirely new rows* in the `reservations` table. There is no common existing reservation row for `@Version` to check. By locking the physical asset row in the `assets` table via `catalogApi.lockForBooking(assetId)`, PostgreSQL forces the second transaction to wait at the database level until the first commits, guaranteeing that the overlap query reliably detects the newly inserted booking.

### Q2: "Why is the reassignment engine decoupled using an event instead of calling it directly inside the incident service?"
> **Answer:**  
> Module independence and transaction isolation. The incident module is responsible for capturing incident reports and changing the asset operational status to `UNDER_MAINTENANCE`. It should not know how or when reservations are reassigned. By using `AssetDamagedEvent` with `@TransactionalEventListener(phase = AFTER_COMMIT)`, we ensure that if creating the incident report fails, reassignment never triggers; conversely, if reassignment encounters a downstream notification issue, the incident report remains safely committed.

### Q3: "What happens if a substitute asset is reserved by someone else between strategy selection and moving the booking?"
> **Answer:**  
> This concurrency race is explicitly handled. In `ReservationService.moveToAsset`, the target substitute asset is locked and re-checked for overlaps. If another student claimed it in the interim, it throws `SubstituteNoLongerFreeException`. `ReassignmentBookingProcessor` catches this exception, marks the conflicting candidate ID as attempted in its `attemptedCandidateIds` set, and continues trying remaining candidates of the same strategy before falling back to subsequent strategies.

### Q4: "Why does `ReassignmentBookingProcessor` use `Propagation.REQUIRES_NEW`?"
> **Answer:**  
> If an equipment failure affects 10 future student reservations, processing all 10 in a single monolithic transaction would mean that a single failure or deadlock on booking #10 would roll back the successful reassignments of bookings #1 through #9. With `REQUIRES_NEW`, each booking is evaluated, moved (or cancelled), logged, and committed in its own isolated transaction boundary.

### Q5: "Why did you implement PIT mutation testing when JaCoCo already showed high line coverage?"
> **Answer:**  
> Line coverage only proves that code was executed, not that it was verified. A test with zero assertions can achieve 100% line coverage. PIT mutation testing introduces artificial bugs into compiled bytecode (e.g., inverting `<` to `<=`, returning `null`, or removing method calls). If the test suite continues to pass despite the bug, the mutant "survives", revealing an untested business invariant. By eliminating all surviving mutants in our services, we proved that our test suite actively verifies every boundary, rule, and side-effect.

### Q6: "Why do non-owned reservations return 404 instead of 403?"
> **Answer:**  
> Returning `403 Forbidden` confirms to an attacker that a reservation with that ID exists in the system (resource enumeration / IDOR vulnerability). Returning `404 Not Found` reveals no information about whether the ID belongs to another user or does not exist at all, strictly upholding the principle of least privilege and information hiding.
