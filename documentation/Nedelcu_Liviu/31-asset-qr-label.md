# 31 — Printable QR Asset Label (`AssetQrLabelModal`)

**Issue:** Closes [#403](https://github.com/FundamenteleInginerieiSoftware/campus-hub/issues/403)  
**Date:** 30 November 2026  
**Author:** Liviu Nedelcu (`@NliviuN`)

---

## Part 1: In Simple Terms

Lab administrators can now print a sticker-style QR label for any non-retired piece of equipment right from the equipment details page (`/catalog/:id`) or from the admin inventory table (`/admin/inventory`). Retired assets hide the button because retired units return `404` to students (`#278`).

Scanning the printed sticker with a phone camera opens `${origin}/catalog/{id}` directly, landing on the asset's page with its existing **Book** and **Report a problem** buttons — ideal for a broken oscilloscope in a lab. Locally the QR encodes `localhost`, so scanning from a phone works on AWS or when opening the dev server via your LAN IP.

---

## Part 2: Technical Details

### 1. Files Changed
- **`frontend/src/pages/catalog/AssetQrLabelModal.tsx`** *(new)*:
  - Uses `QRCodeSVG` from `qrcode.react` (already installed in `#318`, no new dependency) to encode `${window.location.origin}/catalog/${asset.id}`.
  - Always renders dark-on-white (`background: #fff`, `color: #111`) so cameras scan reliably even when the app is in dark mode.
  - Displays asset name, model, lab room code, monospace serial number, and full URL.
  - Injects a scoped `@media print` stylesheet while open so `window.print()` hides `#root` (avoiding trailing blank pages from tall views) and prints only `.asset-qr-label-printable`.
  - Sets `role="img"` + `aria-label` on `<QRCodeSVG>` for screen readers.
- **`frontend/src/pages/AssetDetailsPage.tsx`:**
  - Adds an admin-only **Print label** button (`IconQrcode`, hidden for `RETIRED` assets) in the top action bar that opens `<AssetQrLabelModal />`.
- **`frontend/src/pages/catalog/InventoryAssetsTab.tsx`:**
  - Adds a **Print QR label** `ActionIcon` (`IconQrcode` + `Tooltip`, inside the `status !== 'RETIRED'` branch) in the Actions column of the inventory table that opens `<AssetQrLabelModal />` for that row.

### 2. Verification
- `cd frontend && npm run lint && npm run build` — 0 warnings, 0 errors.
