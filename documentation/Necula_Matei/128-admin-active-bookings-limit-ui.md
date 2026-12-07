# 128 - Hide 2-booking limit UI for admins on My reservations

**Role:** Member 1, Cloud, Security & Auth  
**Date:** 2026-12-07  
**Branch:** `fix/reservation-admin-active-bookings-limit`

---

## Part 1: In simple terms

Students can hold at most 2 active equipment bookings at a time, while admin accounts are exempt on the backend so staff can book equipment freely.

Previously, when an admin opened the **My reservations** page and had 2 or more active bookings, the page still displayed the student cap warnings: "of 2 max allowed", an orange "Limit reached (2/2)" badge, an orange card icon, a grayed-out **Book equipment** button, and a tooltip saying they had to return or cancel a booking first.

With explicit permission from Calin Murariu (`@Swiorx`, owner of the **My reservations** page and `reservation/` module, per `AGENTS.md` §3 / `#554`), this fix aligns the UI with the backend rule:

1. On the Active Bookings summary card, admins no longer see "of 2 max allowed" or the orange "Limit reached (2/2)" badge, and the card icon stays the normal campus color.
2. The **Book equipment** button stays in the normal campus color for admins and does not show the max-bookings tooltip.
3. Student accounts keep the exact same 2-booking limit display and tooltip as before.

---

## Part 2: Technical details

Done with Calin Murariu's (`@Swiorx`) explicit permission to make this targeted fix in his `reservation/` frontend files, following the updated `AGENTS.md` §3 rule (`#554`).

### Files changed

| File | Change |
|---|---|
| `frontend/src/components/reservation/bookingRules.ts` | Added `hasReachedActiveBookingLimit(activeCount, isAdmin)` returning `!isAdmin && activeCount >= MAX_ACTIVE_RESERVATIONS` |
| `frontend/src/components/reservation/ReservationSummaryCards.tsx` | Added optional `isAdmin = false` prop; computes `limitReached` via `hasReachedActiveBookingLimit`, hides `of 2 max allowed` for admins, hides the `Limit reached (2/2)` orange badge when `!limitReached`, and keeps the card `ThemeIcon` `campus` colored |
| `frontend/src/pages/MyReservationsPage.tsx` | Computes `isAdmin = user?.role === 'ADMIN'` and `limitReached`; keeps **Book equipment** `campus`-colored and disables the max-bookings tooltip for admins; passes `isAdmin` to both desktop and phone `<ReservationSummaryCards />` |
| `frontend/src/components/reservation/bookingRules.test.ts` | Added 2 Vitest unit tests covering the student 2-booking cap (`0`, `1` vs `2`, `3`) and admin exemption (`0`, `1`, `2`, `3`, `10`) |

No new source or test files were added, so `02-files-explained.md` needs no update.

### What changed and why

| Area | Change | Why |
|---|---|---|
| Shared limit helper (`bookingRules.ts`) | Extracted `hasReachedActiveBookingLimit(activeCount, isAdmin)` | Single source of truth for both `MyReservationsPage` and `ReservationSummaryCards`, matching the backend `Role.ADMIN` exemption |
| Summary card (`ReservationSummaryCards.tsx`) | Optional `isAdmin = false` prop controlling cap text, badge, and icon color | Defaulting to `false` keeps existing callers safe while letting admin views show the raw active count without misleading `2/2` limit warnings |
| Page action & responsive layouts (`MyReservationsPage.tsx`) | Derived `isAdmin` from `user?.role === 'ADMIN'`, wired `limitReached` to the **Book equipment** button/tooltip, and passed `isAdmin` to both mobile (`compactUsage`) and desktop `<ReservationSummaryCards />` | Ensures both desktop and phone layouts match backend behavior and admins aren't shown a grayed-out CTA with a false student-cap tooltip |
| Unit tests (`bookingRules.test.ts`) | Added 2 unit tests (`caps students at MAX_ACTIVE_RESERVATIONS (2) active bookings` and `exempts admins from the active booking limit regardless of count`) | Locks in both student cap enforcement and admin exemption (7 total tests in `bookingRules.test.ts`) |

### Connection to Calin's `reservation/` module

Calin's backend `ReservationService`, `HoldService`, and `TransferService` already exempt `Role.ADMIN` from the 2-active-booking cap. This PR only adjusts the frontend presentation in `MyReservationsPage.tsx` and `ReservationSummaryCards.tsx` to match that existing backend rule. No backend code, API contracts, or database migrations changed.

### Verification

Commands run in `frontend/`:

| Command | Result |
|---|---|
| `cd frontend && npm run lint` (`oxlint`) | 0 warnings, 0 errors across 117 files |
| `cd frontend && npm test` (`vitest run`) | 15/15 test files, 110/110 tests passed (`bookingRules.test.ts`: 7 tests) |
| `cd frontend && npm run build` (`tsc -b && vite build`) | 7322 modules transformed, built in 846ms |
