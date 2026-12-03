# 78. Calendar Booking Keyboard Accessibility & Mobile Reflow (`#457`)

## Part 1: In simple terms

A technical audit (`#457`) found five accessibility and mobile usability gaps across the student reservation pages. This fix makes the weekly booking calendar usable with keyboard-only navigation and screen readers, prevents day columns from squishing on narrow phones, respects reduced-motion preferences, removes a duplicate equipment header inside Asset details, and polishes ARIA labels, tooltips, headings, and theme tokens.

---

## Part 2: Technical details

| Priority | File | Change |
|---|---|---|
| `[P0]` | `CalendarBookingView.tsx` | Replaced clickable `<Box>` day headers and all 120 half-hour cells with native `<UnstyledButton type="button">` elements carrying `disabled`, `aria-pressed`, and descriptive `aria-label` strings |
| `[P1]` | `CalendarBookingView.tsx` | Wrapped the 6-column CSS grid in an `overflowX: 'auto'` container with `minWidth: 520` so 320–390 px mobile screens scroll cleanly instead of squishing columns |
| `[P1]` | `CalendarBookingView.tsx` | Gated the cell `background` transition with Mantine's `useReducedMotion()` (`prefers-reduced-motion`) and added `bg="var(--app-surface)"` on the waitlist `Paper` |
| `[P2]` | `CalendarBookingView.tsx`, `MyReservationsPage.tsx`, `CalendarSyncPage.tsx`, `MyUsageCard.tsx` | Added `aria-label="Filter reservations"` on `SegmentedControl`, wrapped disabled `<Button>`s inside `<span>` inside `<Tooltip>` (duration selector and **Book again**), changed `CalendarSyncPage` card headings from `<Title order={4}>` to `<Title order={3}>` (no `h2 -> h4` skip), replaced `#ffffff` with `var(--mantine-color-white)`, and swapped `MyUsageCard` icon `color="blue"` to `"campus"` |
| `[P3]` | `CalendarBookingView.tsx` | Added `showEquipmentHeader` prop (defaulting to `Boolean(onBack)`) so `AssetDetailsPage` hides the duplicate equipment status/info banner while modals (`Quick Book`, `Book again`) keep it; replaced `💡` and `✓` glyphs with Tabler `IconBulb` / `IconCheck`; bumped `11px` grid labels to `12px` |
| `[P0–P2]` | `CalendarBookingView.tsx`, `CalendarBookingView.css`, `HoldCountdown.tsx`, `useSlotHold.ts` | Added `, not available` to disabled cell `aria-label`s; added roving `tabIndex` (1 Tab stop for the grid + Arrow key navigation with first-enabled fallback); extracted memoized `HoldCountdown` owning the 1 s interval so the grid never re-renders per second, removed `animated` on `Progress`, and added `VisuallyHidden` polite live announcements at 15 s and expiry; added `:focus-visible` outlines, bold selected block text, and higher-contrast day-header/alert styling |
| `[P1–P2]` | `MyReservationsPage.tsx`, `MyUsageCard.tsx`, `CancelReservationModal.tsx`, `ExtendReservationModal.tsx`, `TransferReservationModal.tsx`, `bookingRules.ts` | Added descriptive `aria-label`s to all row action buttons (including WCAG 2.5.3 contiguous `"Book again for ..."`), disabled modal close/Esc/X while submitting, made the Book again modal `fullScreen` on 36em phones, prevented status badge text truncation (`CONFIR...`), moved `CONFIRMED`/Student ID/`Moved from`/`0 no-shows`/`Show pickup pass` to `campus` contrast tokens, and shared `CHECKOUT_GRACE_MINUTES = 30` in `bookingRules.ts` |
| Refactor (`#469`) | `CalendarBookingView.tsx`, `CalendarWeekGrid.tsx`, `BookingConfirmationPanel.tsx`, `calendarScheduleUtils.ts` | Split `CalendarBookingView` (~1,266 -> ~375 lines) into pure schedule utilities, the interactive roving-tabindex `CalendarWeekGrid`, and the `BookingConfirmationPanel` |
| Refactor (`#469`) | `MyReservationsPage.tsx`, `useMyReservationsState.ts`, `ReservationQueueBanners.tsx`, `ReservationSummaryCards.tsx`, `reservationColumns.tsx` | Collapsed `MyReservationsPage`'s 21 separate `useState` calls into `useMyReservationsState` (grouped list/feedback slices + discriminated `activeModal` state) and extracted `ReservationQueueBanners`, `ReservationSummaryCards`, and `buildReservationColumns` (~1,030 -> ~215 lines) |
