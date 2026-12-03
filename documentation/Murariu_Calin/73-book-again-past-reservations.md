# 73. "Book Again" on Past Reservations (`#407`)

## Part 1: In simple terms

Students often repeat the same lab session each week. On **My reservations**, every past booking (`Returned`, `Cancelled`, `Auto-cancelled`, `No-show`) whose equipment is not retired now shows a **Book again** button. Clicking it opens the existing booking calendar modal pre-filled with the same equipment, weekday, start time, and duration next week (1–7 days ahead). If that slot is already taken, the calendar automatically displays same-model substitute suggestions (`#286`), next free slots (`#61`), and waitlist (`#59`).

---

## Part 2: Technical details

### Changes
- **`frontend/src/components/reservation/reservationFormatters.ts`**:
  - Added `computeBookAgainSlot(startTime, endTime, now)` to calculate the next upcoming matching weekday (`(targetWeekday - now.getDay() + 7) % 7 || 7` days ahead, advancing off Sat/Sun only as a defensive guard for legacy test data) while preserving valid `TIME_STEPS` start time and `BOOKING_DURATIONS` duration.
- **`frontend/src/components/CalendarBookingView.tsx`**:
  - Added optional `initialDay`, `initialStartTime`, and `initialDurationMinutes` props so the calendar initializes its selected week, date, time, and duration when opened for rebooking.
- **`frontend/src/pages/MyReservationsPage.tsx`**:
  - Added the **Book again** action button on past reservations (`RETURNED`, `CANCELLED`, `FORCE_CANCELLED`, `NO_SHOW`) when the asset is loaded and not `RETIRED` (disabled with a maintenance tooltip when `UNDER_MAINTENANCE`).
  - Mounted a Mantine `<Modal>` rendering `<CalendarBookingView>` with the computed slot, reusing `bookingRules`, slot holds, substitute switching, next-free-slots recommendations, and idempotent `createReservation`.

### How to verify
1. Run `cd frontend && npm run lint && npm run build`.
2. Open `/reservations` (or filter by **Past**), click **Book again** on a past booking, confirm the pre-filled date/time/duration, and either confirm directly or test a conflict to verify substitute / next-free-slot suggestions.
