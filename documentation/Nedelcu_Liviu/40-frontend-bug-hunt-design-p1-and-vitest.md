# 40. Frontend Bug-Hunt Fixes, 5 Dec Design Review P1 & `parseSseChunk` Vitest Tests

Date: 2026-12-06  
Issues: #468 (5 Dec bug hunt #3–#5, #7–#10, #12 + P2-12b Vitest), `docs/design-review-2026-12-05.md` (P1 F3, retired card opacity, bell `Popover.Target`, P2 a11y)

---

## Part 1: What changed and why (plain language)

All frontend bugs from the 5 December pre-freeze audit, the P1 design review items for the catalog and notification bell, and the required unit tests for the live notification stream parser were completed:

- **Clearer errors and safer filters:** Opening an invalid equipment URL (such as `/catalog/abc`) now displays a clear invalid-ID alert instead of falsely claiming the server is unreachable. In the catalog's "Free in this slot" filter, elapsed slots are cleared automatically instead of triggering a past-booking error, and picking today between 19:00 and 19:29 automatically switches to a 30-minute slot so the last half-hour remains bookable. On the audit log, typing an invalid Actor ID or Entity ID no longer loads unfiltered rows underneath the validation message, and the filter dropdowns now include Waitlist entries and all user/waitlist actions.
- **Phone usability and accessibility (5 Dec design review P1 & P2):** On narrow phone screens, the catalog shows only the search bar and a "Filters" button that expands the rest of the filters on demand, keeping equipment cards visible immediately, and Clear buttons appear only when a filter is active. Retired equipment cards no longer dim the whole card with opacity (which hurt dark-mode contrast), the notification bell attaches its menu attributes directly to the icon button instead of the outer badge wrapper, and error/badge text colors meet WCAG AA contrast in both themes.
- **More resilient live notifications & unit tests:** After a password change, the live stream reconnects automatically when a fresh token is already saved, the notification bell ignores out-of-order unread-count responses, and 5 Vitest unit tests now verify the SSE chunk parser on normal events, split chunks, comments, heartbeats, and malformed frames.

---

## Part 2: Technical notes (for the defense)

- **`frontend/src/pages/AssetDetailsPage.tsx` (#468 bug #3):** Renders `<Alert color="red" title="Invalid equipment ID">` directly when `assetId === null` instead of passing a plain `Error` to `<ErrorAlert>`.
- **`frontend/src/pages/CatalogPage.tsx` & `SlotAvailabilityBar.tsx` (#468 bugs #4, #10; design review P1 F3 & retired opacity):**
  - Clears `slotStartTime` in `loadSlotAvailability()` if `slotStartTime` is no longer in `buildStartTimeOptions(slotDay, slotDuration, nowInBucharest())`.
  - Auto-switches `slotDuration` to `30` when `(Today)` has no valid `60m` slot (19:00–19:29) and `30m` has a slot.
  - Below `sm` (`isPhone`), renders only Search + a collapsible `"Filters"` button (`<Collapse in={!isPhone || filtersOpened}>`); hides Clear buttons when no filter is active.
  - Removed card-level `opacity` on retired/maintenance cards and used `c={isRetired ? 'dimmed' : undefined}` on the card title.
- **`frontend/src/pages/AdminAuditLogPage.tsx` (#468 bugs #5, #7; design review P2 a11y):**
  - Added `actorIdInvalid` and `entityIdInvalid` to the early-return guard alongside `dateRangeInvalid`.
  - Added `WaitlistEntry` to `ENTITY_TYPE_OPTIONS` and the 9 missing waitlist/user actions to `ACTION_OPTIONS`.
  - Switched the `System job` badge from `variant="outline" color="gray"` to `variant="light" color="gray"`.
- **`frontend/src/api/live.ts`, `frontend/src/live/NotificationBell.tsx`, `frontend/src/components/ContactUserModal.tsx` (#468 bugs #8, #9, #12; design review P1 bell):**
  - On `401`, `connectLive()` checks `tokenStorage.get() !== token` and retries immediately with the rotated token instead of breaking.
  - Added monotonic `unreadSeqRef` in `NotificationBell` so stale `getUnreadNotificationCount()` responses cannot overwrite newer read/SSE state; moved `<Popover.Target>` directly around `<ActionIcon>` inside `<Indicator>` (fixes axe `aria-allowed-attr`).
  - Changed `ContactUserModal.tsx:94` from `c="red"` to `c="var(--mantine-color-error)"`.
- **`frontend/src/api/live.test.ts` (#468 P2-12b, #397):** 5 Vitest unit tests for `parseSseChunk` (normal event, split chunk, `:connected` comment, `:hb` heartbeat with CRLF, malformed JSON).
- **Verification:** `cd frontend && npm run lint && npm test && npx tsc -b && npm run build` — all green.
