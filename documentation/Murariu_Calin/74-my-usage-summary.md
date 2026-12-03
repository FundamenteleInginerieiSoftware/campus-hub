# 74. Student "My Usage" Summary (`#410`)

## Part 1: In simple terms

Students now see a compact **My usage** card directly on **My reservations** summarizing their own lab habits:
- **Bookings this month** (non-cancelled bookings in the current calendar month)
- **Hours used** (actual checked-out time across sessions)
- **No-shows** (highlighting when `> 0` as a friendly nudge to cancel ahead of time)
- **Most-booked equipment** (the unit they reserve most often and how many times)

---

## Part 2: Technical details

### Backend
- **`ReservationSummaryResponse` (`com.campus.reservation.web`):** Extended the existing response record returned by `GET /api/v1/reservations/me/summary` with `bookingsThisMonth`, `usedMinutes`, `noShowCount`, `topAssetId`, `topAssetName`, and `topAssetCount` (preserving existing fields `activeCount`, `completedCount`, `reassignedCount`).
- **`ReservationRepository` & `ReservationService.getMySummary()`:** Added `countMonthlyBookingsByUserId`, `findByUserIdAndCheckedOutAtIsNotNull`, and `findMostBookedAssetsByUserId` (with deterministic tie-break `ORDER BY count(r) DESC, r.assetId ASC`), resolving `topAssetName` via `CatalogApi.findAssetsByIds` with `"Asset #" + id` fallback. Note: `activeCount` counts multi-asset bundles as one session, whereas `bookingsThisMonth` counts every non-cancelled reservation item in the current month.

### Frontend
- **`frontend/src/api/reservations.ts`:** Updated `ReservationSummary` type.
- **`frontend/src/components/reservation/MyUsageCard.tsx`:** Dedicated card component rendering the 4 metrics and attendance badge.
- **`frontend/src/pages/MyReservationsPage.tsx`:** Rendered `<MyUsageCard summary={summary} />` below the overview cards using the existing `fetchMyReservationSummary()` fetch.

### Docs & Tests
- Updated `docs/api-contract.md` (`ReservationSummaryResponse` example).
- Updated `ReservationServiceTest`, `ReservationControllerTest`, and added `ReservationRepositoryTest.usageSummaryQueries_aggregateMonthlyAndTopAssetCorrectly`.
