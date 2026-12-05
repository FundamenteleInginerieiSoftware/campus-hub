# Design review, 5 Dec 2026 (whole frontend)

Written by Stefania (frontend lead). **Each of you fixes only your own files**; this page says what and how. Line numbers are on `main` of 5 Dec (`64368b95`); if a line moved, search for the code shown.

## Where it comes from

1. **Impeccable critique** of the whole app (`/impeccable critique`, two independent passes: a design review on the running app as student and admin, desktop 1280 px and phone 375–390 px, light and dark; plus the Impeccable detector on the source and on the rendered pages). Score **24/40, "Acceptable"**: 46 findings, 5 P1, no P0. The finding IDs (F1…F46) below are the ones from that run.
2. **axe-core scans** (WCAG 2.0–2.2 A/AA) of every page in light, dark and at 390 px.
3. The **colour rules** agreed on 5 Dec, now in [`docs/modules/frontend.md`](modules/frontend.md#colour-rules-agreed-5-dec-2026).

Priorities: **P1** = before the defense; **P2** = if you have time this week; **P3** = nice to have.

## What changed for everyone, with no work from you

The theme (`src/theme.ts` + `src/theme.css`, PR "navy dark-mode palette") changes your pages in **dark mode only**:
- inputs, borders, striped rows, menus and windows are navy instead of Mantine's neutral grey;
- filled and light **badges** are tinted chips in their colour (no more saturated blocks; gray "Low" is visible);
- **`variant="light"` buttons** are a tinted outline in their colour; the filled campus-blue button stays the one primary action.

Please look at your pages once in dark mode after that PR merges, and use the colour rules for new work. In short:
- never a hex colour or `bg="dark.x"` in a page; pick a Mantine colour name, the theme does the rest;
- one filled primary button per area; other actions `variant="light"` (or `subtle` for quiet ones);
- every status has its word, not just its colour; every icon-only button an `aria-label`;
- don't dim text with `opacity` (it lowers contrast below AA): use `c="dimmed"`.

## Shared fixes Stefania does (don't do these yourselves)

| ID | P | What | Where |
|---|---|---|---|
| F1 | P1 | Phone menu covers its own burger and doesn't close on Escape | `layout/AppLayout.tsx` |
| F6 | P2 | One shared date formatter (`d MMM yyyy, HH:mm`) you can import instead of your own | new `src/format/dates.ts` (I'll post when it's on `main`) |
| F8, F44 | P2 | Badges: sentence case and 12 px instead of ALL-CAPS 10 px, from the theme | `theme.ts` |
| F45 | P3 | Darker placeholder colour, from the theme | `theme.ts` |
| F12, F16, F17, F23, F25, F27, F28, F29, F37, F38, F40, F41, F46 | P1–P3 | My pages: login, incident queue / details, users, equipment health, reassignment log | my files |

---

## Liviu (catalog, inventory, audit log, bell)

| ID | P | Where | What is wrong | How to fix |
|---|---|---|---|---|
| F3 | P1 | `pages/CatalogPage.tsx` (filters card, ~l. 280–360) | On a phone the first screen is 7 filter controls + 2 disabled Clear buttons; no equipment visible | Below `sm`: show only the search field and a "Filters" button that opens a `Drawer` (or `Collapse`) with the other filters. Show the Clear buttons only when a filter is set |
| a11y | P1 | `pages/CatalogPage.tsx:419` | Retired card uses `opacity: 0.6` (maintenance 0.85): its text and badge fall to 3.25:1 and 3.57:1 in dark mode (axe) | Drop the opacity; use `c="dimmed"` for the texts and keep the "Retired" badge as the signal |
| a11y | P1 | `live/NotificationBell.tsx:166` | `Popover.Target` wraps the `Indicator`, so `aria-haspopup` / `aria-expanded` land on a `<div>` (axe `aria-allowed-attr`, on every page) | Put `Popover.Target` directly around the `ActionIcon`; keep the `Indicator` outside it |
| a11y | P2 | `components/ContactUserModal.tsx:94` | `c="red"` text is 3.28:1 on white | `c="var(--mantine-color-error)"` (AA in both themes, like `ScanPassPanel` after #497) |
| a11y | P2 | catalog card badges (light mode) | Category badge label 3.18:1, gray light badge 3.98:1 (axe) | Use the default badge colours from the theme (no custom `c` / `bg` on badges); recheck with axe |
| a11y | P2 | `pages/AdminAuditLogPage.tsx:303` | `variant="outline" color="gray"` badge text is 3.15:1 (axe, light) | `variant="light" color="gray"` (themed) or `color="dark"` |
| F5 | P2 | `CatalogPage.tsx:271, 347` ("Equipment Catalog", "Clear Filters", "All Categories", "All Labs"), `AssetDetailsPage.tsx:283` ("Reserve this Equipment"), `AdminInventoryPage.tsx:40` ("Inventory Management", "Add Equipment") | Title Case; the rest of the app is sentence case | Sentence case everywhere; the page title matches the menu ("Catalog", "Inventory") |
| F7 | P2 | `CatalogPage.tsx:63, 264, 485`, `AssetDetailsPage.tsx:43`, inventory badge | One status, four names: "Under Repair", "UNDER MAINTENANCE", "Under Maintenance", raw `UNDER_MAINTENANCE` in Inventory | One label map in `pages/catalog/assetStatus.ts` (next to `statusBadgeColor`), e.g. `AVAILABLE → "Available"`, `UNDER_MAINTENANCE → "Under repair"`, `RETIRED → "Retired"`; use it on every page |
| F33 | P2 | `CatalogPage.tsx:485` | An under-repair card shows a yellow "Under Repair" **button** (a status posing as an action) and no alternative | A status line instead of a button, plus "Book a same-model unit" when one is free; give each "Details" link a unique name (`aria-label={\`Details for ${asset.name}\`}`) |
| F30 | P2 | `pages/AssetDetailsPage.tsx:168, 182` | "Report a problem" (yellow) is the loudest action, above the title on phone; admin Print label + red "Retire Equipment" in the same row; tab title stays "Catalog" | Booking is the primary action; Report a problem as a secondary button near the specs; admin actions in a `Menu`; `document.title = asset.name + " · Campus Hub"` (or tell me and I add it to `navigation.ts`) |
| F10 | P2 | `pages/AdminInventoryPage.tsx:41` | Subtitle "Admin dashboard for provisioning equipment assets…" is boilerplate | "Add, edit and retire equipment, categories and lab rooms." |
| F19 | P2 | `pages/catalog/InventoryAssetsTab.tsx:15` (+ `AssetDetailsPage.tsx:182`) | Retire uses a red trash icon, but assets are never deleted (AGENTS: retire, don't delete); categories use the same icon for a real delete | `IconArchive` for Retire, with the visible word "Retire" |
| F20 | P2 | `InventoryAssetsTab.tsx` | Actions are icon-only and in column 2 | Actions as the last column, like every other table; text labels or a "⋯" `Menu` |
| F18 | P2 | `pages/AdminAuditLogPage.tsx` | Raw codes (`INCIDENT_PHOTO_REPLACED`, `HOLD_ACQUIRED`), mixed entity casing ("INCIDENT #3", "ReservationHold #1"), ISO times in details | A label map for actions ("Photo replaced"); entity names instead of ids where you have them; the shared date formatter (F6) |
| F22 | P2 | `AdminAuditLogPage.tsx:363, 377, 394, 404` | Filters "Actor ID" / "Entity ID" need numbers; native `type="date"` inputs show US format | A user picker (`fetchAdminUsers` search, Mantine `Autocomplete`); Mantine `DatePickerInput` |
| F39 | P3 | `live/NotificationBell.tsx` | Items say "About your report #3" with a dd.mm.yyyy time, no link | Link the item to its incident / booking when the message has one; shared date formatter |
| F46 | P3 | `CatalogPage.tsx` card descriptions | One-word last lines ("testing") (detector) | `style={{ textWrap: 'pretty' }}` on the description text |

## Calin (My reservations, booking calendar, simulator)

| ID | P | Where | What is wrong | How to fix |
|---|---|---|---|---|
| F4 | P1 | `pages/MyReservationsPage.tsx`, `components/reservation/ReservationSummaryCards.tsx:69` | **The product's main feature has no moment for the student**: a moved booking shows only as a truncated uppercase "MOVED FROM…" chip and "moved by engine" in a stat card | At the top of My reservations, one dismissible `Alert` per booking moved or cancelled since the last visit: "Your Tue 8 Dec 14:00 booking was moved from Rigol #1 (reported broken) to Rigol #2, same model. Nothing to do." (cancelled: "…was cancelled because no same-model or same-category unit was free. Book again"). The data is in `originalAssetId` + the live notifications you already subscribe to |
| F2 | P1 | `MyReservationsPage.tsx` + `ReservationSummaryCards.tsx` + `MyUsageCard.tsx` | On a phone: identity card, waitlist, 3 stat cards and the 4-stat "My usage" card come before the bookings (about 2.5 screens); the table then scrolls sideways (Status and Actions off-screen) | Upcoming / active bookings first. Below `sm`, bookings as cards (like Matei's desk does at 48em). Usage stats in one compact strip below the list, or move them to My account |
| F9 | P2 | `BookingConfirmationPanel.tsx:368`, `ReservationSummaryCards.tsx:69`, `ReservationQueueBanners.tsx:68` | Jargon: "Lock slot (1-min hold)", "moved by engine", "Your Student ID: #2 … to transfer" | "Hold this slot for 1 minute" (or hold automatically on Confirm); "moved to a working unit"; let a transfer find a classmate by e-mail instead of a numeric id |
| F11 | P2 | `components/CalendarBookingView.tsx` | A slot (Mon 09:00–10:00) is preselected and the panel already says "Slot is available!" with an active Confirm: a hurried student books a time they never picked | Start with no selection ("Pick a start time on the grid") and Confirm disabled; or label it "Suggested: next free slot" |
| F13 | P2 | My reservations, "Book again" | Disabled for a unit under repair, with no reason | Tooltip / text "This unit is being repaired", plus a one-click same-model alternative |
| F31 | P2 | asset details at 375 px (`CalendarWeekGrid.tsx`) | The week grid scrolls sideways (≈2.5 days visible); Confirm is ≈3 screens below | On a phone: a day picker + a vertical list of free start times, and a sticky bottom bar "Mon 7 Dec, 09:00–10:00 · Confirm" |
| F32 | P2 | calendar legend | Legend swatches don't match the cells (grey "Available" vs white cells); no swatch for taken / your booking | Swatches with the real cell styles; add the missing states |
| F24 | P2 | `pages/MaintenanceSimulatorPage.tsx:174, 189, 208, 221` | "Dry-run…", "(up to 100 listed)", "Available units (max 100)", native `datetime-local` with AM/PM | "See which bookings would move if this unit is taken out for maintenance. Nothing is changed."; drop the max-100 notes; Mantine `DateTimePicker` with 24 h time; an empty-state line describing the result |
| F42 | P3 | `components/reservation/MyUsageCard.tsx:34` | "1 NO-SHOW — CANCEL AHEAD IF PLANS CHANGE" as an uppercase orange pill reads as a scolding | A quiet sentence: "You missed 1 pickup this month. Cancelling ahead frees the unit for a classmate." |
| F43 | P3 | `ReservationQueueBanners.tsx:128` | "My Waitlist (0 waiting)" lists an EXPIRED entry | Hide expired entries, or sections "Waiting" / "Expired"; sentence case "My waitlist" |
| colour | P3 | `BookingConfirmationPanel.tsx:100`, `ReservationQueueBanners.tsx:51` | `useComputedColorScheme` + `teal.3` / `teal.9` ternaries were a workaround for contrast | Still correct; once the theme PR is in you can use `c="teal"` on a `variant="light"` element and drop the ternaries (optional) |

## Matei (Reservations desk)

| ID | P | Where | What is wrong | How to fix |
|---|---|---|---|---|
| F15 | P2 | `pages/ReservationsDeskPage.tsx` | The desk opens on "To pick up (0)" with an empty message while "Overdue (1)" sits in a grey tab; the overdue row shows only "30.11.2026" | A red/orange count on the Overdue tab; open on Overdue when To pick up is empty and Overdue isn't; show lateness ("5 days late") |
| F14 | P2 | `ReservationsDeskPage.tsx:315` | After Report damage: "…being moved (press Refresh in a moment)" | Subscribe to the live stream like My reservations (`subscribeLive`) or refetch once after ~2 s; then "2 bookings moved, 0 cancelled" |
| F36 | P3 | `ReservationsDeskPage.tsx:502` | `loading` on the "Refresh" button pushes its label down while loading (seen on desktop and phone) | `loading` on an icon-only `ActionIcon`, or swap only the icon |
| F6 | P3 | `ReservationsDeskPage.tsx:558` | Native `type="date"` shows `12/05/2026` (US) in a 24 h, d/m app | Mantine `DatePickerInput`; the shared formatter (F6) for row dates ("30.11.2026" today) |
| F26 | P3 | desk | No keyboard flow after "Scan student pass" | Focus the first matching row after a scan; Enter = its primary action |

---

## How to check your page when you're done

1. `cd frontend`, `npm run lint && npm test && npx tsc -b && npm run build`.
2. `npm run dev`, open your page in light **and** dark mode, and at 390 px (DevTools device toolbar): no sideways scroll, nothing cut off.
3. DevTools → Lighthouse → Accessibility (or the axe DevTools extension): no "Contrast" or "Names and labels" item on your page.
4. In your PR description, list the IDs you fixed (e.g. "Fixes design review F3, F7").
