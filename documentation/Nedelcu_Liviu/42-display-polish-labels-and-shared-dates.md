# 42. Display Polish: Human-Readable Status/Action Badges, Shared Date Format & Copy Fixes

Date: 2026-12-06  
Issues: #468 (Stefania's 6 Dec frontend follow-up), `docs/design-review-2026-12-05.md` (F6, F7, F10, F18, F33)

---

## Part 1: In simple terms

Finished the remaining display-polish items from the 5–6 December frontend review so Liviu's pages match the rest of the app:

- **No more raw enum codes in badges:** Inventory status badges now show `"Available"`, `"Under repair"`, and `"Retired"` (shared with Catalog and Asset details), and Audit log action badges show readable labels like `"Photo replaced"` or `"Booking moved"` instead of `INCIDENT_PHOTO_REPLACED`.
- **One date format everywhere:** The notification bell and the Audit log now use the app's shared `formatDateTime` helper (`"3 Dec 2026, 14:05"` / `"3 Dec 2026, 14:05:09"`) instead of custom `dd.mm.yyyy` formatters.
- **Cleaner copy and actions:** The Inventory header now reads `"Inventory"` / `"Add, edit and retire equipment, categories and lab rooms."`, and Catalog cards for under-repair or retired items show a `"Details"` link (with a row-specific accessible name) instead of a status label posing as a button.

---

## Part 2: Technical details

- **`frontend/src/pages/catalog/assetStatus.ts` (F7):** Added shared `statusLabel(AssetStatus)` (`AVAILABLE` → `"Available"`, `UNDER_MAINTENANCE` → `"Under repair"`, `RETIRED` → `"Retired"`) and used it in `InventoryAssetsTab.tsx`, `CatalogPage.tsx`, and `AssetDetailsPage.tsx` (also switched fallback color from `'blue'` to `'campus'`).
- **`frontend/src/pages/AdminAuditLogPage.tsx` (F18, F6):** Added `ACTION_LABELS` + `formatActionLabel()` (with automatic sentence-case fallback for any future action) for the Action badge column, and replaced the custom `dd.mm.yyyy` formatter with `formatDateTime` from `frontend/src/format/dates.ts` (preserving `:ss`).
- **`frontend/src/live/NotificationBell.tsx` (F6):** Removed `formatCampusTimestamp` and switched item timestamps to `formatDateTime` from `frontend/src/format/dates.ts`.
- **`frontend/src/pages/AdminInventoryPage.tsx` (F10) & `frontend/src/pages/CatalogPage.tsx` (F33):** Updated Inventory title/subtitle to sentence case without boilerplate, replaced the `"Under Repair"` button on maintenance cards with a `"Details"` button, and added `aria-label={`Details for ${asset.name}`}` to every card's `"Details"` link.
- **Verification:** `cd frontend && npm run lint && npm test && npm run build` — 0 lint warnings/errors, all Vitest tests passing, build succeeded.
