# Vitest Unit Tests for Reservation Rules & Calendar Helpers (`#397`, `#469` P2-7)

## Part 1: In simple terms

Following the Vitest setup added in `#491`, the reservation module's pure frontend rules (campus opening hours `08:00`–`20:00`, 30-minute step alignment, 30 min–4 h duration limits, 14-day booking horizon, weekday/weekend scheduling, and "Book again" next-week calculation) are now automatically verified on every `npm test` and CI build.

---

## Part 2: Technical details

| File | Rules Covered |
|---|---|
| `frontend/src/components/reservation/bookingRules.test.ts` | `OPEN_HOUR`/`CLOSE_HOUR`/`CLOSE_MINUTES`/`LAST_START_MINUTES`, 24 half-hour `TIME_STEPS`, `BOOKING_DURATIONS` (30–240 min multiples of 30), `EXTENSION_STEP_MINUTES` (30–180 min), `MAX_ADVANCE_DAYS` (14), `MAX_ACTIVE_RESERVATIONS` (2), `HOLD_DURATION_SECONDS` (60), `CHECKOUT_GRACE_MINUTES` (30). |
| `frontend/src/components/reservation/calendarScheduleUtils.test.ts` | `getMonday` (non-mutating, Sunday rollback), `formatDateKey` padding, `toSlotDate`, `addMinutesToTimeString`, `findFirstValidSlotForDay` (`19:00` vs `19:30` cutoff), `getInitialSchedule` (weekday/late-evening/Friday/weekend), `isCalendarCellDisabled` (past, current-minute boundary, 14-day horizon). |
| `frontend/src/components/reservation/reservationFormatters.test.ts` | `formatSlotDate`, `formatSlotTime`, `computeBookAgainSlot` (same weekday 7 days ahead, weekend-to-Monday guard, default duration/time fallbacks). |

Every `expect(..., 'rule; see function')` names the invariant and helper per `AGENTS.md` §5.

### Verification
- `cd frontend && npm run lint && npm test && npm run build` — passed.
