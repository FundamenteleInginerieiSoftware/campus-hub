# 65 — Review Nits & Non-Blocking Follow-ups Across Recent PRs (#349, #351, #371, #372)

## Part 1: In simple terms

While reviewing my last 10 merged pull requests, teammates left a few small, non-blocking cleanup notes that hadn't been folded into `main` yet. This PR cleans all of them up in one place:

- **One "Cancel bundle" button per bundle:** On **My reservations**, multi-item bundles now show the **Cancel bundle** button only on the first cancellable item of each bundle instead of repeating it on every row, and the confirmation modal stays locked while the cancel request is in flight.
- **Dead code & test clarity:** Removed an unused token-replacement helper on `CalendarFeed` (replaced earlier by an atomic database upsert), tightened a test's display name so it reflects the single business rule it tests, and fixed the PostgreSQL IT count in doc 55.

## Part 2: Technical details

| Area | File | Change | Source PR |
|---|---|---|---|
| Frontend modal | `frontend/src/components/reservation/CancelBundleModal.tsx` | Simplified `onCancelled` callback to `() => void` (dropping unused `cancelledCount` calculation) and locked modal backdrop/Escape/close button while `submitting` | #372 (Matei) |
| Frontend page | `frontend/src/pages/MyReservationsPage.tsx` | Computed `firstCancellableBundleRowId` per `bundleId` on the current page so **Cancel bundle** renders once per bundle instead of on every row | #372 (Stefania) |
| Backend domain & test | `backend/src/main/java/com/campus/reservation/domain/CalendarFeed.java`, `CalendarTokenServiceTest.java` | Removed unused production method `replaceToken(String, LocalDateTime)` (superseded by `CalendarFeedRepository.upsertToken`) and updated Javadoc + unit test stub | #371 (Matei) |
| Backend test | `backend/src/test/java/com/campus/reassignment/service/MaintenanceImpactSimulatorTest.java` | Narrowed `@DisplayName` of `simulate_filtersOnlyBookingsOverlappingWindow` to the single window-filter rule | #351 (Matei) |
| Personal doc | `documentation/Murariu_Calin/55-waitlist-core.md` | Updated `WaitlistConcurrencyIT` count from `5` to `6` | #349 (Matei) |
