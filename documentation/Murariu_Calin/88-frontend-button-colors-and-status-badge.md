# 88. Frontend Button Colours & Asset Status Badge (`#469`)

## Part 1: In simple terms

Following Stefania's post-freeze review on `#469`, this small UI cleanup aligns all student reservation primary and light action buttons with the campus-blue accent rule and replaces a raw enum string (`UNDER_MAINTENANCE` / `RETIRED`) in the booking banner badge with human-readable labels.

---

## Part 2: Technical details

| File | Change |
|---|---|
| `frontend/src/components/reservation/ExtendReservationModal.tsx` | Removed `color="blue"` from **Confirm extension** so it uses the default `campus` primary colour |
| `frontend/src/components/reservation/HoldCountdown.tsx` | Removed `color="teal"` from **Confirm reservation** so it uses the default `campus` primary colour |
| `frontend/src/components/reservation/ReservationQueueBanners.tsx` | Removed `color="teal"` from incoming transfer **Accept** so it uses the default `campus` primary colour |
| `frontend/src/components/reservation/TransferReservationModal.tsx` | Removed `color="violet"` from **Send transfer offer** so it uses the default `campus` primary colour |
| `frontend/src/components/reservation/BookingConfirmationPanel.tsx` | Removed `color="blue"` from light **Next free slots** and **Waitlist** buttons so they use `campus` |
| `frontend/src/components/reservation/reservationColumns.tsx` | Removed `color="blue"` from light **Extend** button so it uses `campus` |
| `frontend/src/components/CalendarBookingView.tsx` | Mapped `asset.status` in the header `<Badge>` to `'Available for booking'`, `'Under maintenance'`, or `'Retired'` and used Liviu's `statusBadgeColor(asset.status)` helper (`teal` / `yellow` / `gray`) |
| `frontend/src/components/reservation/CalendarWeekGrid.tsx` | Removed redundant `aria-label="Select ..."` on the phone day-picker `<Button>` and added a space node between its `<span>` children so the accessible name matches the visible label (`label-content-name-mismatch`) |

Verified with `npm run lint`, `npm test`, and `npm run build`.
