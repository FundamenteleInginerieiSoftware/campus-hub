# Design Review Fixes across My Reservations, Booking Calendar, and Simulator (Murariu Călin)

**Role:** Member 3 (Reservations, Auto-Reassignment Engine & Booking UI)  
**Date:** 2026-12-05  
**Files:** `frontend/src/pages/MyReservationsPage.tsx`, `frontend/src/pages/MaintenanceSimulatorPage.tsx`, `frontend/src/pages/maintenanceSimulatorHelpers.ts` (new), `frontend/src/pages/maintenanceSimulatorHelpers.test.ts` (new), `frontend/src/components/CalendarBookingView.tsx`, `frontend/src/components/reservation/CalendarWeekGrid.tsx`, `frontend/src/components/reservation/BookingConfirmationPanel.tsx`, `frontend/src/components/reservation/HoldCountdown.tsx`, `frontend/src/components/reservation/MyUsageCard.tsx`, `frontend/src/components/reservation/PhoneReservationList.tsx` (new), `frontend/src/components/reservation/ReservationQueueBanners.tsx`, `frontend/src/components/reservation/ReservationSummaryCards.tsx`, `frontend/src/components/reservation/TransferReservationModal.tsx`, `frontend/src/components/reservation/reassignmentAlerts.ts` (new), `frontend/src/components/reservation/reassignmentAlerts.test.ts` (new), `frontend/src/components/reservation/reservationColumns.tsx`, `frontend/src/components/reservation/useMyReservationsState.ts`  
**PR:** #506 (Refs #469; 5 Dec Impeccable design review findings F2, F4, F9, F11, F13, F24, F31, F32, F42, F43, colour rules, plus frontend bug-hunt items 6, 8, 10, 11)

---

## Part 1: In simple terms

The 5 Dec design review (`docs/design-review-2026-12-05.md`) flagged usability, mobile layout, and copy issues across the student booking pages and the admin maintenance simulator. This update addresses all of them:

- **Clear moved/cancelled booking alerts (F4):** When the auto-reassignment engine moves a student's upcoming booking to a working unit or cancels it because no free substitute existed, **My reservations** now shows a dismissible banner right at the top explaining what happened, which unit replaced the broken one, and a one-click **Book again** shortcut when a booking was cancelled.
- **Phone-first layout on My reservations (F2):** On phones, the booking list now comes **first**, rendered as stacked cards instead of a sideways-scrolling table, while the account card, waitlist, and usage summary sit cleanly below it.
- **Phone-friendly booking picker & sticky confirm bar (F31):** On phones, the 5-day calendar grid turns into a 5-day selector paired with a vertical list of start times, plus a sticky bottom bar with the **Confirm** button always in reach.
- **No accidental pre-selected slot (F11):** Opening an asset's booking calendar no longer pre-picks a time slot with an active Confirm button; the student picks a start time first (unless they arrived via **Book again** or **Free in this slot**, which pre-fills their chosen slot).
- **Same-model alternative for broken units (F13):** When a past booking's unit is under repair, **My reservations** visibly notes *"This unit is being repaired."* and offers a one-click **Book \<unit\> instead** button if another unit of the same model is available.
- **Plain language & calmer copy (F9, F42, F43):** Replaced internal terms (*"Lock slot"*, *"moved by engine"*, *"Student User ID"*) with clearer phrasing, toned down the no-show badge into a quiet sentence, and hid expired/cancelled clutter from **My waitlist**.
- **Calendar legend & dark-mode theme alignment (F32, colour):** Legend swatches now match the actual grid cells (selected fill, open transparent bordered cell, muted unavailable cell), and the old `useComputedColorScheme` text-colour workarounds were replaced with theme CSS variables.
- **24-hour Maintenance simulator (F24):** Simplified the page copy, dropped the `max 100` technical notes, added an empty-state guide before running a simulation, and replaced native `datetime-local` inputs (which render AM/PM in some browsers) with Mantine 24-hour date and time selectors.

---

## Part 2: Technical details

| Finding | File(s) | Change |
|---|---|---|
| **F4** | `reassignmentAlerts.ts`, `useMyReservationsState.ts`, `ReservationQueueBanners.tsx` | Fetches active moved rows (`originalAssetId != null`) and `FORCE_CANCELLED` rows (page size 50 + tail pages when >50 so newer cancellations sorted `startTime ASC` are never skipped), filters out keys saved in `localStorage` per user (`campus-hub:dismissed-reassignment-alerts:<userId>`), and renders dismissible top `Alert`s with a `Book again` CTA on cancellations (falling back to `/catalog` when no same-model unit exists) |
| **F2** | `MyReservationsPage.tsx`, `PhoneReservationList.tsx`, `ReservationQueueBanners.tsx`, `ReservationSummaryCards.tsx`, `MyUsageCard.tsx` | Below `48em`, `MyReservationsPage` renders top notices → `SegmentedControl` → `PhoneReservationList` (card layout sharing cell helpers from `reservationColumns.tsx`) → bottom account/waitlist banners and compact `MyUsageCard` (`cols={{ base: 2, lg: 4 }}`) |
| **F13** | `useMyReservationsState.ts`, `reservationColumns.tsx` | Queries `searchAssets({ search: target.model, status: 'AVAILABLE', size: 10 })` once per `UNDER_MAINTENANCE` asset via `queriedAlternativeIdsRef` + `isMountedRef`; displays visible *"This unit is being repaired."* text and a one-click **Book \<alt\> instead** button opening the rebook modal with the substitute |
| **F9** | `BookingConfirmationPanel.tsx`, `HoldCountdown.tsx`, `ReservationSummaryCards.tsx`, `ReservationQueueBanners.tsx`, `TransferReservationModal.tsx` | Replaced `"Lock slot (1-min hold)"` → `"Hold this slot for 1 minute"`, `"Slot locked for you"` → `"Slot held for you"`, `"moved by engine"` → `"moved to a working unit"`, and `"Student ID"` → `"Account #"` / `"Classmate's account number"` (note: e-mail lookup awaits a `UserApi` method in Matei's `user/` module) |
| **F11** | `CalendarBookingView.tsx`, `CalendarWeekGrid.tsx`, `BookingConfirmationPanel.tsx` | `selectedDay` and `selectedStartTime` default to `null` unless `initialDay`/`initialStartTime` are supplied; `useEffect` skips `checkAvailability` when no slot is chosen, deriving `effectiveAvailability` cleanly without synchronous `setState` in effects |
| **F31** | `CalendarWeekGrid.tsx`, `CalendarBookingView.tsx` | Below `48em`, replaces the 520 px horizontal grid with a 5-day selector + 2-column list of valid start times for the active day (checking `phoneDayOverride` before `selectedDay` so switching days works even after a slot is picked), paired with a sticky bottom confirmation bar showing inline `bookingError` feedback |
| **F32** | `CalendarWeekGrid.tsx` | Legend swatches match real cell CSS (`--mantine-color-campus-filled`, transparent + border, `--mantine-color-body` + dashed border + `opacity: 0.35`) |
| **F24** | `MaintenanceSimulatorPage.tsx`, `maintenanceSimulatorHelpers.ts` | Replaced `type="datetime-local"` with 24 h Mantine `Select` pairs (`00:00`–`23:30` + next 90 days in Bucharest), simplified copy, removed `max 100` hints, and added a pre-run empty-state card |
| **F42** | `MyUsageCard.tsx` | Replaced the uppercase warning pill with a plain `<Text size="xs" c="dimmed">` summary line |
| **F43** | `ReservationQueueBanners.tsx` | Filtered `EXPIRED` and `CANCELLED` entries out of **My waitlist**, kept `WAITING` / `PROMOTED` / `SKIPPED_QUOTA_FULL` with sentence-case labels |
| **colour** | `BookingConfirmationPanel.tsx`, `ReservationQueueBanners.tsx`, `CalendarWeekGrid.tsx`, `ReservationSummaryCards.tsx` | Replaced `useComputedColorScheme` ternaries and CSS var colour overrides with `c="teal"` / `c="blue"`, switched duration/phone selection buttons to `variant="light"` so only sticky Confirm stays `variant="filled"`, and dropped the unused `showUsageCard` prop |
| **Bug-hunt items 6, 8, 10, 11** | `useSlotHold.ts`, `CalendarBookingView.tsx`, `BookingConfirmationPanel.tsx`, `bookingRules.ts`, `ReservationQueueBanners.tsx` | Cleared `activeHold` and refreshed availability on `HOLD_EXPIRED` / `INVALID_HOLD_STATUS_TRANSITION` / `HOLD_NOT_FOUND` (via `confirmSlotWithHoldRecovery` / `releaseSlotHoldWithRecovery`, tested directly in `useSlotHold.test.ts`); removed duplicate `bookingError` alert and cleared `holdError` on confirm; added `210` min step to `EXTENSION_STEP_MINUTES` (full array verified in `bookingRules.test.ts`); disabled Accept/Decline across transfer rows while `transferRespondingId !== null` |

### Verification
- `cd frontend && npm test` — 9 test files, **66 tests passed** (added tests in `reassignmentAlerts.test.ts`, `maintenanceSimulatorHelpers.test.ts`, `useSlotHold.test.ts`, and `bookingRules.test.ts`).
- `cd frontend && npm run lint` — **0 warnings, 0 errors** (`oxlint` across 107 files).
- `cd frontend && npm run build` — `tsc -b && vite build` succeeded cleanly.
