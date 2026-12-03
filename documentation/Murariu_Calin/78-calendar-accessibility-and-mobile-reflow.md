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
