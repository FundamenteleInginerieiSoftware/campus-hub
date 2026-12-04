# 34 — "Free in This Slot" Filter on the Equipment Catalog Page

**Issue:** Closes [#404](https://github.com/FundamenteleInginerieiSoftware/campus-hub/issues/404)  
**Date:** 3 December 2026  
**Author:** Liviu Nedelcu (`@NliviuN`)

---

## Part 1: In Simple Terms

Students browsing the Equipment Catalog (`/catalog`) can now answer *"which oscilloscope is free on Tuesday 14:00–16:00?"* without clicking into each unit one by one.

Inside the catalog filter bar, picking a weekday, start time, and duration checks live slot availability and marks each card as **Free in slot** or **Busy in slot**. By default, **Only free** hides busy units on the current page; clicking **Quick Book** on a free unit opens the booking calendar with that exact day, start time, and duration already pre-filled.

---

## Part 2: Technical Details

### 1. Architectural Boundary Preserved
- **Zero backend changes:** per `AGENTS.md` §5, `catalog` does not depend on `reservation`. All availability queries stay in Călin's `reservation` module via the existing `GET /api/v1/reservations/availability?categoryId=&startTime=&endTime=` endpoint (`checkAvailability` in `frontend/src/api/reservations.ts`).

### 2. Files Changed
- **`frontend/src/pages/catalog/slotHelpers.ts`** *(new)*:
  - Pure campus-time weekday/time-slot helpers (`buildWeekdayOptions`, `buildStartTimeOptions`, `toSlotWindow`, `addMinutesToTime`) reusing Călin's `bookingRules.ts` (`TIME_STEPS`, `BOOKING_DURATIONS`, `CLOSE_MINUTES`, `OPEN_HOUR`, `MAX_ADVANCE_DAYS`) and `nowInBucharest()`, including the day `+14` horizon cap (`start <= now.plusDays(14)`).
- **`frontend/src/pages/catalog/SlotAvailabilityBar.tsx`** *(new)*:
  - Exposes day, time-slot, duration (`allowDeselect={false}`) selects, an **Only free** switch, live count badge, and **Clear Slot** button.
- **`frontend/src/pages/CatalogPage.tsx`**:
  - Calls `checkAvailability` for the selected category (or `Promise.all` across the distinct categories on the current page when "All Categories" is selected) and merges `availableAssetIds` into a `Set<number>`.
  - Displays **Free in slot** / **Busy in slot** badges on cards, filters cards when **Only free** is enabled, and passes `initialDay` / `initialStartTime` / `initialDurationMinutes` into `<CalendarBookingView>` on **Quick Book**.

### 3. Verification
- `cd frontend && npm run lint && npm run build` — **0 warnings, 0 errors**.
