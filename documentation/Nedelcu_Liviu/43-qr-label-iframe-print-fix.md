# 43. Fix Printable QR Asset Label via Isolated Hidden `<iframe>`

Date: 2026-12-06  
Branch: `fix/catalog-qr-label-print`

---

## Part 1: In simple terms

When testing the **Print label** button in Chrome Print Preview, the QR sticker broke because Mantine's modal applies CSS transforms and overflow clipping that trap `position: fixed` elements during `@media print`, and dark mode left dark styling behind. Printing now uses a temporary hidden `<iframe>` containing only the black-on-white label card and cloned vector QR code, producing a single clean sticker page in both light and dark themes.

---

## Part 2: Technical details

- **`frontend/src/pages/catalog/AssetQrLabelModal.tsx`:**
  - Removed the injected `<style>@media print { ... }</style>` block that relied on `visibility: hidden` + `position: fixed` inside Mantine's `<Modal>`.
  - Added a `qrWrapperRef` around `<QRCodeSVG>` and `handlePrint()`: creates a hidden `<iframe>` (`aria-hidden="true"`), builds the label DOM safely using `createElement`, `textContent`, and `doc.importNode(svg, true)` (no `innerHTML`), injects scoped `PRINT_STYLES`, calls `win.print()`, and removes the `<iframe>` on `afterprint` (with a 60 s fallback timeout).
- **Verification:**
  - `cd frontend && npm run lint && npm test && npm run build` — 0 lint warnings/errors, 14 test files / 83 tests passed, build succeeded.
  - Manual Chrome Print Preview check: single page, crisp black-on-white sticker with vector QR, asset name, model/room, S/N, and URL.
