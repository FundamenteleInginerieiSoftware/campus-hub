# 37. Accessibility (WCAG 2.2 AA) & Phone Layout Fixes on Catalog, Inventory, Audit Log and Notifications

Date: 2026-12-04  
Issue: #468 (Part 1 — Impeccable 3 Dec accessibility & 390 px phone audit)

---

## Part 1: What changed and why (plain language)

Before the second milestone, we audited every screen with a screen reader, keyboard-only navigation, dark mode, and a 390 px phone viewport. Several usability and accessibility gaps showed up on the catalog, asset details, admin inventory, audit log, and notification pop-ups:

- **Unlabelled icon buttons and pagination arrows:** Screen readers read only "button" on the edit, delete, retire, and QR print icons in the inventory tables, on the previous/next pagination arrows in the catalog, and on the close button of live notifications. Every one of those buttons now has a clear spoken label that names both the action and the item (for example, "Edit Rigol DS1054Z 1"), and icon buttons in the inventory tables were enlarged so they are comfortable to tap on a phone.
- **Placeholder-only filter fields:** The search and dropdown filters in the catalog only had placeholder hints that vanished as soon as someone typed. They now have permanent visible labels, and the inventory search box has an accessible label.
- **Notifications disappearing while being read:** Live notification pop-ups always closed after 8 seconds with no way to hold them open. Now hovering over a notification or tabbing into it pauses the countdown, and moving away starts a fresh 8-second timer.
- **Phone layout and modal size:** On a narrow phone screen, the inventory action buttons were pushed off-screen to the right, category badges were cut off, the categories and lab rooms tables caused sideways page scrolling, and the add/edit, contact-student, and quick-book pop-ups were cramped. Actions now sit right next to the equipment name, category names display in full, tables scroll inside their own containers, and form/booking pop-ups expand to full screen on phones.
- **Heading structure, card nesting, contrast, and brand color:** On the equipment details page, the equipment name is now the main page heading and the extra wrapper card around the booking calendar was removed to save horizontal space on phones. Cards and panels now match the dark-mode app surface, status and audit action badges meet WCAG AA contrast in both light and dark themes, and all remaining default-blue accents were switched to the team's campus blue.

---

## Part 2: Technical notes (for the defense)

- **`frontend/src/pages/CatalogPage.tsx`:**
  - Added `PAGINATION_LABELS` and `getControlProps={(control) => ({ 'aria-label': PAGINATION_LABELS[control] })}` on `<Pagination>` (fixes critical axe `button-name`).
  - Added visible `label` props (`Search`, `Category`, `Lab room`, `Status`) to the filter controls and `style={{ alignSelf: 'end' }}` on the `Clear Filters` button.
  - Switched card status badges from `variant="filled"` to `variant="light"` (matches app rule; avoids 2.55:1 white-on-teal failure).
  - Added `bg="var(--app-surface)"` on the filter `Paper`, empty-state `Paper`, and asset `Card`s for consistent dark-mode navy `#141c2b`.
  - Added `useMediaQuery('(max-width: 36em)')` and `fullScreen={isPhone}` on the Quick Book `<Modal>`.
  - Replaced `color="blue"` with `color="campus"` on `Manage Inventory`, category badge, and `Quick Book`.
- **`frontend/src/pages/AssetDetailsPage.tsx`:**
  - Changed the asset name heading from `<Title order={2}>` to `<Title order={1} size="h2">` (no `PageHeader` on this route).
  - Flattened the outer `<Card>` around Calin's `<CalendarBookingView>` into a `<Stack gap="xs">` so phones stay at 2 border levels instead of 3 (~48 px saved).
  - Added `bg="var(--app-surface)"` on the hero `Paper`, `wrap="wrap"` on the top action bar, and switched `color="blue"` → `color="campus"`. Hero status badge stays `variant="filled"` (passes ≥4.58:1 via `theme.ts` `autoContrast: true` + `luminanceThreshold: 0.179` from `#473`).
- **`frontend/src/pages/catalog/InventoryAssetsTab.tsx`, `InventoryCategoriesTab.tsx`, `InventoryLabRoomsTab.tsx`:**
  - Moved the `Actions` column to 2nd position (right after `Equipment`) in `InventoryAssetsTab.tsx` so actions stay visible at 390 px and follow a natural Tab order.
  - Added row-specific `aria-label`s (`Print QR label for ${a.name}`, `Edit ${a.name}`, `Retire ${a.name}`, `Edit category ${c.name}`, `Delete category ${c.name}`, `Edit lab room ${r.code}`, `Delete lab room ${r.code}`) and `size="lg"` (≥24 px WCAG 2.5.8 target size) on all action icons.
  - Fixed category badge truncation (`overflow: 'visible', textOverflow: 'clip'`), switched asset status badge to `variant="light"`, added `aria-label="Search equipment"` with `w="100%" maw={320}` and `wrap="wrap"` toolbar.
  - Wrapped Categories and Lab Rooms tables in `<Paper withBorder radius="md" bg="var(--app-surface)"><Table.ScrollContainer minWidth={560}>` and dropped fixed `th` widths except Actions (`120`).
  - Added `fullScreen={isPhone}` on the add/edit form modals in all 3 tabs and in `frontend/src/components/ContactUserModal.tsx`.
- **`frontend/src/live/LiveToasts.tsx` & `frontend/src/live/NotificationBell.tsx`:**
  - Extracted `dismiss`, `startTimer`, and `pauseTimer` (`useCallback`) so `onMouseEnter`/`onFocus` pause the 8 s timer and `onMouseLeave`/`onBlur` (checking `!e.currentTarget.contains(e.relatedTarget)`) restart it (WCAG 2.2.1).
  - Added `closeButtonProps={{ 'aria-label': 'Dismiss notification' }}` and switched `color="blue"` → `color="campus"` in both `LiveToasts.tsx` and `NotificationBell.tsx`.
- **`frontend/src/pages/AdminAuditLogPage.tsx`:**
  - Added `FILLED_ACTION_COLORS = new Set(['green', 'orange', 'red'])` so action badges whose Mantine `light` text fails 4.5:1 on light surfaces render as `variant="filled"` (using `theme.ts` `autoContrast` for ≥4.58:1 in both modes), while `campus` remains `variant="light"`.
- **Verification:** `npm run lint && npm run build` (0 warnings, 0 errors); grep confirmed zero remaining `color="blue"` across all owned frontend files.
