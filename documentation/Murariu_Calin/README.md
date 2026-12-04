# Documentation: Murariu Călin

**Member 3:** Reservations & Auto-Reassignment Engine  
**GitHub:** [@Swiorx](https://github.com/Swiorx)  

---

## Overview

This folder contains the personal engineering documentation and progress logs for the **Campus Equipment & Incident Hub** project (FIS course).

Each document is structured in two parts:
1. **Part 1: In simple terms** — High-level conceptual explanation suitable for non-programmers, product managers, and introductory defense questions.
2. **Part 2: Technical details** — Deep architectural breakdown, database schemas, function-by-function explanations, design patterns, transaction boundaries, and test matrices.

---

## Documents Index

| # | Document | Topic | Key Concepts |
|---|---|---|---|
| 01 | [`01-common-time-clock.md`](./01-common-time-clock.md) | Shared Clock & Time Zone | `ClockConfig`, `Europe/Bucharest`, deterministic testing, avoiding `now()` |
| 02 | [`02-reservation-module.md`](./02-reservation-module.md) | Reservation Module | Pessimistic locking, 10-case overlap matrix, lifecycle state machine, IDOR protection, REST API |
| 03 | [`03-reassignment-engine.md`](./03-reassignment-engine.md) | Auto-Reassignment Engine | Strategy pattern (`SameModelStrategy`, `SameCategoryStrategy`), Observer pattern (`@TransactionalEventListener`), `reassignment_log`, `REQUIRES_NEW` |
| 04 | [`04-reservation-lifecycle-and-jobs.md`](./04-reservation-lifecycle-and-jobs.md) | Autonomous Lifecycle Jobs | Scheduled no-show expiration, overdue detection, preventive cascade move to free substitutes |
| 05 | [`05-archunit-architecture-rules.md`](./05-archunit-architecture-rules.md) | ArchUnit Architecture Rules | Package boundaries, module encapsulation, cycle detection, entity encapsulation, coding conventions |
| 06 | [`06-asset-availability-endpoint.md`](./06-asset-availability-endpoint.md) | Equipment Availability Query | Temporal availability check, category bulk availability, `findBusyAssetIds`, separation of catalog vs reservation |
| 07 | [`07-admin-desk-reservations.md`](./07-admin-desk-reservations.md) | Admin Desk Operations | Check-out window (`-15m` to `+30m`), item return (`CHECKED_OUT`/`OVERDUE`), JPA `Specification` search |
| 08 | [`08-frontend-reservations-and-booking.md`](./08-frontend-reservations-and-booking.md) | Frontend Reservations & Booking Calendar | My Reservations page, Google Calendar week view, 20:00 closing rule, integration guide for Liviu |
| 09 | [`09-admin-reassignment-logs.md`](./09-admin-reassignment-logs.md) | Admin Reassignment Logs Endpoint | `GET /api/v1/admin/reassignments`, audit trail pagination, `ReassignmentLogResponse`, unblocking frontend logs |
| 10 | [`10-concurrency-pessimistic-locking.md`](./10-concurrency-pessimistic-locking.md) | Multi-Thread Concurrency & Row Locking | Pessimistic `SELECT FOR UPDATE`, `ReservationConcurrencyIT`, preventing double booking |
| 11 | [`11-strategy-pattern-design.md`](./11-strategy-pattern-design.md) | Strategy Pattern Design & Architecture | GoF Strategy pattern deep dive, Spring `@Order` injection, OCP extensibility, tie-breaking, defense Q&A |
| 12 | [`12-quality-assurance-and-ci-architecture-tests.md`](./12-quality-assurance-and-ci-architecture-tests.md) | Quality Assurance & CI Architecture Rules | Automated ArchUnit quality gates, shared Clock enforcement, transactional boundaries, seeder/listener test expansion |
| 13 | [`13-frontend-caching-and-cancel-guards.md`](./13-frontend-caching-and-cancel-guards.md) | Frontend Asset Cache & Cancel Guards | `fetchedAssetIdsRef` deduplication, pre-start cancellation guard, stale booking error reset |
| 14 | [`14-swagger-examples-and-mutation-test-gaps.md`](./14-swagger-examples-and-mutation-test-gaps.md) | Swagger Examples & Mutation Test Gaps | Slot-aligned Swagger examples, `ReassignmentRollbackIT` DB isolation, PIT survivor elimination in reservation/reassignment |
| 15 | [`15-test-plan-pit-mutation-and-reassignment-architecture.md`](./15-test-plan-pit-mutation-and-reassignment-architecture.md) | Test Plan, PIT Mutation Testing & Reassignment Architecture | Formalized SQA test plan, testing pyramid, 100% PIT mutation coverage, `REQUIRES_NEW` reassignment engine |

| 16 | [`16-simultaneous-multi-asset-bundle-reservations.md`](./16-simultaneous-multi-asset-bundle-reservations.md) | Simultaneous Multi-Asset Bundle Reservations | Atomic kit booking (2..5 assets), deadlock prevention via sorted locks, collective cancellation |

| 17 | [`17-active-reservation-extension.md`](./17-active-reservation-extension.md) | Active Reservation Duration Extension | Atomic extension, pessimistic locking, slot alignment, overlap check, zero corruption |
| 18 | [`18-p2p-reservation-transfer.md`](./18-p2p-reservation-transfer.md) | Peer-to-Peer Reservation Transfer Workflow | Two-way handshake, advisory quota locking, state machine, zero double-booking |
| 19 | [`19-reservation-hold-slot-locking.md`](./19-reservation-hold-slot-locking.md) | Reservation Hold & Automated Expiry | 1-minute temporary slot hold, concurrency protection, anti-hoarding hold quota, automated expiration sweep |
| 20 | [`20-my-reservations-management-and-incident-shortcut.md`](./20-my-reservations-management-and-incident-shortcut.md) | My Reservations Management, P2P Transfer & Identity | Self-service extension modal, P2P transfer with student identity card, bundle badge, incident reporting shortcut |
| 21 | [`21-reservation-slot-hold-countdown-and-release.md`](./21-reservation-slot-hold-countdown-and-release.md) | Booking Calendar Slot Hold & Countdown | Interactive 1-min slot hold, live countdown timer bar, manual release, unmount leak safety |
| 22 | [`22-catalog-quick-book-and-asset-details-report-button.md`](./22-catalog-quick-book-and-asset-details-report-button.md) | Catalog Quick Book Modal & Asset Details Report | Overlay booking calendar directly on catalog cards, non-retired asset problem report button |
| 23 | [`23-bundle-transfer-hold-security-hardening.md`](./23-bundle-transfer-hold-security-hardening.md) | Bundle, Transfer & Hold Security Hardening | Multi-asset bundle privacy, P2P transfer unique index & role checks, hold overlap verification, cascade transfer cancellation |
| 24 | [`24-reservation-api-book-bundle-facade-and-project-architecture.md`](./24-reservation-api-book-bundle-facade-and-project-architecture.md) | ReservationApi bookBundle Facade & Project Assistant | In-process atomic booking facade (1..5 assets) for project assistant, ArchUnit leaf module rule for project |
| 25 | [`25-bundle-booking-confirmation-banner.md`](./25-bundle-booking-confirmation-banner.md) | Bundle Booking Confirmation Banner in My Reservations | Navigation state handling for `bookedBundleId`, item count banner formatting, project kit feedback |
| 26 | [`26-reservation-bundle-quota-after-commit-notifications-and-guards.md`](./26-reservation-bundle-quota-after-commit-notifications-and-guards.md) | Reservation Bundle Quota, After-Commit Emails & Edge Guards | Distinct session counting (`coalesce(bundle_id, id)`), `afterCommit` notification sync, anti-probing, hold cooldown, bundle extend guard |
| 27 | [`27-cancel-upcoming-reservations-for-user-facade.md`](./27-cancel-upcoming-reservations-for-user-facade.md) | Cancel Upcoming Reservations for User Facade & Admin Endpoint (#229) | Public facade method `cancelUpcomingReservationsForUser`, bulk cancel endpoint, transfer cascade cancellation, after-commit emails |
| 31 | [`31-reusable-idempotency-request-fingerprinting.md`](./31-reusable-idempotency-request-fingerprinting.md) | Reusable Idempotency & Request Fingerprinting | SHA-256 fingerprinting, atomic persistence, cached replay, concurrent request lock, payload mismatch |
| 33 | [`33-reservation-reassignment-code-review-fixes.md`](./33-reservation-reassignment-code-review-fixes.md) | Code Review #267 Fixes | Concurrency conflict retries, hold race guard & mismatch release, `isAssetFree` holds, bundle hold confirm, status-first check, overdue cascade isolation, row lock on return/overdue |
| 34 | [`34-same-model-substitute-suggestions.md`](./34-same-model-substitute-suggestions.md) | Same-Model Substitute Suggestions on Booking Conflict | `AvailabilityResponse` substitute IDs, same-room-first sorting in `ReservationService`, in-place unit switch in `CalendarBookingView` |
| 35 | [`35-hold-prefilter-calendar-nav-and-test-hardening.md`](./35-hold-prefilter-calendar-nav-and-test-hardening.md) | Hold Prefilter Alignment, Calendar Week Nav Guard & Test Hardening | `isAssetFree` own-hold exclusion, `CalendarBookingView` week-nav loading guard, stale hold tests, 3-item bundle count, ArchUnit Rule 1 strictness |
| 36 | [`36-reservation-frontend-hooks-and-modals-refactor.md`](./36-reservation-frontend-hooks-and-modals-refactor.md) | Reservation Frontend Constants, Slot-Hold Hook & Modal Refactor | Shared `bookingRules` & formatters, `useSlotHold` hook, extracted Cancel/Extend/Transfer modals, `MyReservationsPage` cleanup (Refs #267) |
| 37 | [`37-extract-hold-and-transfer-services.md`](./37-extract-hold-and-transfer-services.md) | Extract HoldService & TransferService (#267 §2) | `HoldService`, `TransferService`, `ReservationSlotValidator`, single `@RequiredArgsConstructor` in `ReservationService` |
| 38 | [`38-reservation-lifecycle-and-code-cleanup.md`](./38-reservation-lifecycle-and-code-cleanup.md) | Reservation Lifecycle & Code Cleanup (#267) | Single 1-minute hold sweep, unified `ReservationRepository` active overlap queries, clean `ReservationHold.confirm()`, `NO_RESERVATION_ID`, `Objects::isNull` |
| 39 | [`39-used-minutes-by-asset-api.md`](./39-used-minutes-by-asset-api.md) | Real Equipment Usage Minutes API (#289) | `ReservationApi.usedMinutesByAsset`, `findCheckedOutOverlapping` JPQL query, `[from, to]` clipping with `Clock` |
| 40 | [`40-calendar-feed-token-and-ics-writer.md`](./40-calendar-feed-token-and-ics-writer.md) | Calendar Feed Token Management & iCalendar Writer | `calendar_feeds` SHA-256 token hash, `CalendarTokenService`, `/me/calendar-feed` endpoints, RFC 5545 `IcsWriter` |
| 41 | [`41-calendar-feed-endpoint.md`](./41-calendar-feed-endpoint.md) | Calendar Feed Endpoint & Service | `findByUserIdOverlappingRange`, `CalendarFeedService` 30-day window + catalog caching, `GET /api/v1/calendar/{token}.ics` |
| 42 | [`42-calendar-sync-page.md`](./42-calendar-sync-page.md) | Calendar Sync Page (Frontend) | `calendarFeed.ts` API wrapper, 3-state `CalendarSyncPage`, `CopyButton`, `.ics` download, replace/revoke confirm modals |
| 43 | [`43-active-user-check-after-quota-lock.md`](./43-active-user-check-after-quota-lock.md) | Active User Re-check After Quota Lock (#229) | `requireActiveUserAfterLock` in `ReservationService`, `HoldService`, `TransferService`; unit + PostgreSQL concurrency test |
| 44 | [`44-asset-retired-reassignment-flow.md`](./44-asset-retired-reassignment-flow.md) | Asset Retirement Reassignment Flow (#245) | Flyway nullable `reassignment_log.incident_id`, `LocalAssetRetiredListener`, `ReassignmentService.handle(AssetRetiredEvent)`, PostgreSQL IT |
| 45 | [`45-calendar-sync-button-in-my-reservations.md`](./45-calendar-sync-button-in-my-reservations.md) | Calendar Sync Button in My Reservations (#314) | Moved Calendar sync from student sidebar into a header button on `MyReservationsPage`, kept `/calendar-sync` route and top-bar title |
| 46 | [`46-reassignment-retire-nits.md`](./46-reassignment-retire-nits.md) | Reassignment Retire Flow Review Nits (#311 Follow-up) | Flyway rename `reassignment_log.trigger` → `triggered_by`, generated IDs in `AssetRetiredReassignmentIT`, ER diagram & module doc sync |
| 47 | [`47-reassignment-source-asset-guard.md`](./47-reassignment-source-asset-guard.md) | Source-Asset Guard on Reassignment Move & Force-Cancel (#319) | `expectedSourceAssetId` + `findByIdForUpdate` in `ReservationApi.moveToAsset`/`forceCancel` to prevent duplicate log/email on concurrent incident + retire |
| 48 | [`48-my-reservations-pickup-pass-button.md`](./48-my-reservations-pickup-pass-button.md) | "Show pickup pass" Button in My Reservations (#322) | Added a `Show pickup pass` shortcut button linking to `/pickup-pass` on today's `CONFIRMED` rows in `MyReservationsPage.tsx` |
| 49 | [`49-disable-concurrency-followups.md`](./49-disable-concurrency-followups.md) | Disable-Cancel Concurrency Follow-ups (#229, #310, #322) | `FOR UPDATE` in `cancelUpcomingReservationsForUser`, `findByIdForUpdate` in `acceptTransfer`, `pg_stat_activity` polling in `ReservationConcurrencyIT` |
| 50 | [`50-user-disabled-event-listener.md`](./50-user-disabled-event-listener.md) | UserDisabledEvent Listener in Reservation Module (#229) | `UserDisabledReservationListener` (`AFTER_COMMIT` + `REQUIRES_NEW` via `TransactionTemplate`, non-`@Async`), unit + PostgreSQL IT, doc 27 contract sync |
| 51 | [`51-remove-reservation-api-default-overloads.md`](./51-remove-reservation-api-default-overloads.md) | Remove Self-Invoking Default Overloads on ReservationApi (#327 Follow-up) | Removed interface `default` delegates on `ReservationApi.moveToAsset`/`forceCancel` that bypassed Spring `@Transactional`, added `CyclicBarrier` race IT, synced module docs |
| 52 | [`52-review-followups-lock-archunit-docs.md`](./52-review-followups-lock-archunit-docs.md) | Review Follow-ups & PIT Hardening: cancelReservation Lock, Deterministic Transfer IT, ArchUnit Rule 15 & Docs | `loadOwnedOrAdminForUpdate` in `cancelReservation`, `pg_stat_activity` accept/reject race ITs, ArchUnit no-default-in-api rule, `TransferServiceTest` lock-order PIT assertions, synced docs |
| 53 | [`53-cancel-bundle-noshow-locks-and-docs.md`](./53-cancel-bundle-noshow-locks-and-docs.md) | Review Follow-ups (#336): cancelBundle & markNoShow Row Locks, Deterministic cancelReservation IT & Personal Docs | `findByBundleIdForUpdate` (`ORDER BY id ASC`) in `cancelBundle`, `findByIdForUpdate` in `markNoShow`, `rejectTransfer`-vs-`cancelReservation` and disable-vs-`cancelBundle` race ITs, synced docs 02/11/15 |
| 54 | [`54-review-followups-noshow-it-clock-and-generated-ids.md`](./54-review-followups-noshow-it-clock-and-generated-ids.md) | Review Follow-ups (#338, #346): Locked No-Show Owner, checkOut vs markNoShow IT, Clock Dates & Generated IT IDs | `Optional<Long> markNoShow` returning locked `userId`, `markNoShow`-vs-`checkOut` race IT, `TEST_CLOCK` in `ReservationRepositoryTest`, generated `RETURNING id` rows in ITs |
| 55 | [`55-waitlist-core.md`](./55-waitlist-core.md) | FIFO Waitlist Core (#59, PR 1) | `waitlist_entries` Flyway migration, `WaitlistEntry`/`WaitlistStatus`, `WaitlistService` (enqueue/cancel/list + FIFO promotion), `WaitlistController`, unit tests |
| 56 | [`56-waitlist-promotion-and-ui.md`](./56-waitlist-promotion-and-ui.md) | Waitlist Auto-Promotion & Frontend UI (#59, PR 2) | `SlotFreedEvent` + `AFTER_COMMIT` `WaitlistPromotionListener`, lifecycle expiry sweep, `WaitlistPromotionIT`, `CalendarBookingView` & `MyReservationsPage` waitlist UI |
| 57 | [`57-maintenance-simulator-backend.md`](./57-maintenance-simulator-backend.md) | Maintenance Impact Simulator Backend (#58, PR 1) | `@Transactional(readOnly = true)` `MaintenanceImpactSimulator` reusing `SubstituteStrategy`, `POST /api/v1/admin/reassignments/simulate`, unit + WebMvc tests |
| 58 | [`58-maintenance-simulator-admin-page.md`](./58-maintenance-simulator-admin-page.md) | Maintenance Impact Simulator Admin Dashboard Page (#58, PR 2) | `MaintenanceSimulatorPage`, `simulateMaintenanceImpact`, `/admin/maintenance-simulator` admin route & sidebar entry |
| 59 | [`59-next-free-slots-backend.md`](./59-next-free-slots-backend.md) | Next Free Slots Recommender Backend (#61, PR 1) | `NextFreeSlotsService`, `GET /api/v1/reservations/next-free-slots`, `NextFreeSlotsServiceTest` & controller test |
| 60 | [`60-next-free-slots-frontend.md`](./60-next-free-slots-frontend.md) | Next Free Slots Recommender Frontend (#61, PR 2) | `fetchNextFreeSlots`, one-click "Next free slots on this unit" recommendations on `CalendarBookingView` |
| 61 | [`61-maintenance-simulator-page-nits.md`](./61-maintenance-simulator-page-nits.md) | Maintenance Simulator Page Review Nits (#352 Follow-up) | Mantine `Anchor` link, disruption warning icon, clear stale result/error on input edit + window subtitle, lazy `defaultWindowInputs` init, doc 58 wording fix |
| 62 | [`62-reservation-deadlocks-and-reassignment-fixes.md`](./62-reservation-deadlocks-and-reassignment-fixes.md) | Reservation Deadlocks, Stale Transfer Notifications & Transient Concurrency Retry (#362 PR 1) | Global lock DAG (`Quota -> Reservation -> Asset -> Transfer -> Hold`), disabled-admin check, locked-owner `Optional<Long>` return, bounded concurrency retry, `FOR UPDATE` overlapping own-hold confirm |
| 63 | [`63-reservation-integrity-and-polish-fixes.md`](./63-reservation-integrity-and-polish-fixes.md) | Reservation Backend Integrity, Boundary Rules & Polish Fixes (#362 PR 2) | `DUPLICATE_ASSET_IN_BUNDLE`, disable→re-enable guard, 30-min check-out boundary, `calendar_feeds` upsert, retired-asset 404 on availability, hold/extend/bundle-cancel boundaries, pagination tie-breakers, `checked_out_at` partial index |
| 64 | [`64-reservation-frontend-audit-fixes.md`](./64-reservation-frontend-audit-fixes.md) | Reservation Frontend Action Guards, Late-Evening Calendar Fix & Cancel Bundle UI (#362 PR 3) | Hide invalid Extend/Transfer buttons (`MyReservationsPage`), `CancelBundleModal`, disable Today column header after 19:30 (`CalendarBookingView`) |
| 65 | [`65-review-nits-cleanup.md`](./65-review-nits-cleanup.md) | Review Nits & Non-Blocking Follow-ups (#349, #351, #371, #372) | Single "Cancel bundle" button per bundle, simplified `CancelBundleModal` callback + modal lock, removed unused `CalendarFeed.replaceToken`, trimmed `MaintenanceImpactSimulatorTest` DisplayName, fixed doc 55 IT count |
| 66 | [`66-pitest-survivors-hardening.md`](./66-pitest-survivors-hardening.md) | PITest Mutation Hardening Across Reservations & Reassignment | Killed 36 survived/uncovered PIT mutants across `WaitlistService`, `WaitlistEntry`, `HoldService`, `ReservationService`, `IcsWriter`, `MaintenanceImpactSimulator`, and `ReassignmentBookingProcessor` (98.4% killed, 0 `NO_COVERAGE`) |
| 67 | [`67-reassignment-full-flow-it.md`](./67-reassignment-full-flow-it.md) | Full-Flow End-to-End Integration Test (`ReassignmentFullFlowIT`) | Real HTTP + PostgreSQL 18 end-to-end IT linking booking, next-free-slots (#353), maintenance simulator dry-run (#351) vs real incident reassignment, and cancel → waitlist auto-promotion (#349, #350) |
| 68 | [`68-test-plan-diagrams-and-report-sync.md`](./68-test-plan-diagrams-and-report-sync.md) | Test Plan, Diagrams & Report Chapter Sync (W10–W12 Test Lead) | Updated `docs/testing/test-plan.md` (1,462 tests, 97.7% JaCoCo, 96%/98.4% PITest), `reservation-lifecycle.mmd`, `database-er.mmd`, and `docs/report/reservations-and-reassignment.md` |
| 69 | [`69-create-reservation-apifetch.md`](./69-create-reservation-apifetch.md) | Migrate `createReservation` onto Shared `apiFetch` (#362 Final Follow-up) | Routed `createReservation` through `apiFetch` with `options.headers` (`Idempotency-Key`), enabling global 401 session logout and closing the last `#362` item |
| 70 | [`70-my-reservations-live-refresh.md`](./70-my-reservations-live-refresh.md) | Refresh My Reservations on Live Notification (#398) | Subscribed `MyReservationsPage` to `subscribeLive` so reassignment/waitlist/cancellation updates appear in place without reloading |
| 71 | [`71-simulator-take-out-of-service.md`](./71-simulator-take-out-of-service.md) | Maintenance Simulator "Take Out of Service" Action (#400) | Reused `ReportIncidentModal` with `initialAssetId` on simulator results and linked directly to `/admin/reassignments` for dry-run vs real comparison |
| 72 | [`72-pickup-and-return-reminders.md`](./72-pickup-and-return-reminders.md) | Pre-Pickup & Pre-Return Reminders (#406) | `pickup_reminded_at` / `return_reminded_at` Flyway migration + partial indexes, idempotent `FOR UPDATE` reminder stamps, `@Scheduled` `sendUpcomingReminders` job |
| 73 | [`73-book-again-past-reservations.md`](./73-book-again-past-reservations.md) | "Book Again" on Past Reservations (#407) | `computeBookAgainSlot` helper, prefilled `CalendarBookingView` props, one-click **Book again** modal on past rows in `MyReservationsPage` |
| 74 | [`74-my-usage-summary.md`](./74-my-usage-summary.md) | Student "My Usage" Summary (#410) | Extended `GET /api/v1/reservations/me/summary` with monthly bookings, used minutes, no-shows, and top asset + `MyUsageCard` on `MyReservationsPage` |
| 75 | [`75-clearer-reassignment-notification-texts.md`](./75-clearer-reassignment-notification-texts.md) | Clearer Move & Cancel Notification Texts (#399) | Named slot day/time, original & substitute asset names, and strategy label across `ReassignmentService` and preventive cascade notifications |
| 76 | [`76-reservation-and-waitlist-defense-walkthrough.md`](./76-reservation-and-waitlist-defense-walkthrough.md) | Defense Walkthrough: `ReservationService` & `WaitlistService` (#401) | One-page walkthrough of booking/extension/cancel/waitlist flows, global lock DAG, `RETRY_FOR_EARLIER_HEAD`, and why preventive cascade bypasses `reassignment_log` |
| 77 | [`77-reassignment-full-flow-sse-and-test-plan-sync.md`](./77-reassignment-full-flow-sse-and-test-plan-sync.md) | `ReassignmentFullFlowIT` SSE/Summary Expansion & W9 Test-Plan Sync | Live SSE notification (`#449`), `/me` & `/me/summary` (`#448`) assertions in `ReassignmentFullFlowIT`, plus 3 Dec PITest (`98.3%`) & JaCoCo (`1,674` tests) sync |
| 78 | [`78-calendar-accessibility-and-mobile-reflow.md`](./78-calendar-accessibility-and-mobile-reflow.md) | Calendar Keyboard Accessibility & Mobile Reflow (#457) | Native `<UnstyledButton>` day/slot controls, mobile scroll container, `useReducedMotion()`, ARIA/Tooltip/heading fixes, duplicate header guard |
| 79 | [`79-reservation-api-find-by-id.md`](./79-reservation-api-find-by-id.md) | `ReservationApi.findById` for Return Feedback (`#469`, `#409`) | Added `ReservationApi.findById(Long)` read-only summary lookup and unit tests to unblock Stefania's `#409` return-feedback ownership/status validation |
| 80 | [`80-reservation-reassignment-code-quality.md`](./80-reservation-reassignment-code-quality.md) | Reservation & Reassignment Code-Quality Cleanup (#469, #446/#448 nits) | Deduplicated quota/room/transfer/clock helpers, native `sumUsedMinutesByUserId` aggregation, reminder moved-asset fallback, dead check & `findSubstitute` removal, comment/docs sync |
| 81 | [`81-return-feedback-prompt-mount.md`](./81-return-feedback-prompt-mount.md) | Return Feedback Prompt on My Reservations (#409, #469 P2-6) | Mounted `<ReturnFeedbackPrompt />` on `RETURNED` rows with `fetchAnsweredReturnFeedback()` pre-filtering and in-session thank-you preservation |
| 82 | [`82-frontend-booking-rules-vitest.md`](./82-frontend-booking-rules-vitest.md) | Vitest Unit Tests for Reservation Rules & Calendar Helpers (#397, #469 P2-7) | 14 Vitest unit tests covering `bookingRules.ts`, `calendarScheduleUtils.ts`, and `reservationFormatters.ts` |
| 83 | [`83-shared-page-requests-validation.md`](./83-shared-page-requests-validation.md) | Shared `PageRequests` Pagination Validation (#467 Audit) | Replaced duplicated pagination bounds checks in `ReassignmentService` and `ReservationServiceSupport` with `PageRequests.validatePageBounds` |



---

## Responsibilities & Module Ownership

- **`common/time`**: Centralized `Clock` bean injected by all modules.
- **`com.campus.reservation`**:
  - Flyway migration `V2026_10_25_1800__reservation_create_table.sql`
  - Entity `Reservation`, repository with overlap formula `start < :end AND end > :start`
  - Business rules: 08:00–20:00 opening hours, :00 or :30 slot alignment, 30m–4h duration, max 2 active bookings, max 14 days ahead
  - `ReservationService` implementing public `ReservationApi` (with extracted `ReservationQueryService`, `ReservationDeskService`, and `ReservationLifecycleTransitionService`)
  - REST endpoints under `/api/v1/reservations/**`
  - Sample dev seeder `ReservationSeeder`
- **`com.campus.reassignment`**:
  - Flyway migration `V2026_10_26_0135__reassignment_create_log.sql`
  - `ReassignmentLog` entity and repository
  - `SubstituteStrategy` interface, `SameModelStrategy` & `SameCategoryStrategy`
  - Event listener `LocalAssetDamagedListener` on `AssetDamagedEvent`
  - Isolated transaction engine (per-booking `Propagation.REQUIRES_NEW`)
