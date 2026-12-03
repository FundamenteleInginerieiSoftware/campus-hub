# Accessible Incident Windows, Users Page and Shared Tables (Vișan Ștefania)

**Role:** Member 4 (frontend lead)
**Date:** 2026-12-04
**Files:** `frontend/src/theme.ts`, `frontend/src/components/PhotoPicker.tsx`, `CloseIncidentModal.tsx`, `ReportIncidentModal.tsx`, `IncidentPhotoModal.tsx`, `PagedTable.tsx`, `frontend/src/pages/IncidentQueuePage.tsx`, `AdminReliabilityPage.tsx`, `IncidentDetailsPage.tsx`, `AdminUsersPage.tsx`, `PlaceholderPage.tsx` (deleted), `docs/modules/frontend.md`, `docs/whats-left.md`, `AGENTS.md`, this folder's README
**PR:** #478, PR C of #467 (items 12–19)

---

## Part 1: In simple terms

This is the last part of the 3 Dec accessibility audit. It fixes the small things that make the incident pages hard to use without a mouse, on a phone or with a screen reader:
- when a photo is rejected, a screen reader now reads the reason at once, and the error text is dark enough to read;
- a window that is sending something can't be closed halfway (the X disappears until it finishes);
- text that was only in a hover tooltip (the full incident description, what "Inspect" and "Watch" mean) is now visible;
- on a phone, the Report a problem and Photo windows fill the screen, and long values no longer push the page sideways;
- the page buttons under every admin table say "Next page" instead of just "button".

---

## Part 2: Technical details

### 1. What changed (items of #467)

| # | Change | Where | Why |
|---|---|---|---|
| 12 | Remove-photo `CloseButton` `size="md"` (28 px); error text `role="alert"` and `c="var(--mantine-color-error)"`; `--mantine-color-error` set to `#c92a2a` light / `#ff8787` dark | `PhotoPicker.tsx`, `theme.ts` | 22 px was under the 24 px target of WCAG 2.5.8; the error appeared silently. Measured in the browser: Mantine's own error red was 3.04:1 (light) and 4.11:1 (dark), so the issue's `--mantine-color-error` alone did not reach AA. The resolver now gives 5.04:1 and 8.02:1, for every error text in the app |
| 13 | `closeOnClickOutside`, `closeOnEscape`, `withCloseButton` switched off while the request runs | `CloseIncidentModal.tsx`, `ReportIncidentModal.tsx`, `AdminUsersPage.tsx` | the X looked clickable but did nothing; same pattern as Matei's desk windows |
| 14 | "Read full report" link under the description instead of a Tooltip; visible Inspect/Watch legend above the table, badges without Tooltip | `IncidentQueuePage.tsx`, `AdminReliabilityPage.tsx` | touch and keyboard users never see a hover tooltip. The legend uses the same numbers as `ReliabilityCalculator` (3 failures, or 2 and ≥ 2x the model) |
| 15 | `fullScreen={useMediaQuery('(max-width: 36em)')}` | `ReportIncidentModal.tsx`, `IncidentPhotoModal.tsx` | at 390 px the form was cramped and the keyboard hid the buttons |
| 16 | `Row` label `w={{ base: 96, sm: 120 }}`, value `minWidth: 0` + `overflowWrap: 'anywhere'`; Users filters `w={{ base: '100%', sm: ... }}` | `IncidentDetailsPage.tsx`, `AdminUsersPage.tsx` | a long serial number or e-mail widened the page |
| 17 | `aria-label="Filter incidents by status"` on the `SegmentedControl` | `IncidentQueuePage.tsx` | a screen reader said only "radio group" |
| 18 | `PlaceholderPage.tsx` deleted; `docs/modules/frontend.md` now says "add your page as a lazy route" | | no route used it since #331 |
| 19 | `getControlProps` gives the arrow buttons "First/Previous/Next/Last page" | `PagedTable.tsx` | icon-only buttons had no name (axe `button-name`); one fix for every admin list |

### 2. Checked in the browser

- `/admin/incidents`: every row has a "Read full report" link; the filter is a `radiogroup` named "Filter incidents by status".
- `/admin/audit-logs`: the arrows are "Previous page" / "Next page".
- `/admin/reliability`: the legend is visible; no Tooltip left in the file.
- 390 × 844: `/admin/users` filters are full width, `/admin/users` and `/incidents/1` have no sideways scroll; Report a problem fills the screen (390 × 844) with its X.
- Report a problem with a `.txt` file: the error is a `role="alert"`, the remove button is 28 × 28 px, the text is `#ff8787` dark / `#c92a2a` light.

### 3. Teammates

The error colour is shared: field errors on Liviu's, Calin's and Matei's forms are now the darker red (light mode) and lighter red (dark mode). Nothing else on their pages changed.

## 4. How to test

1. `cd frontend`, then `npm run lint && npx tsc -b && npm run build`: pass.
2. Admin, `/admin/incidents`: Tab reaches "Read full report" on every row.
3. `/admin/reliability`: the Inspect/Watch legend is visible without hovering.
4. DevTools → Network → Slow 3G, Resolve an incident: while it sends, no X and Esc does nothing.
5. Device toolbar 390 × 844: Report a problem and the photo window fill the screen; `/admin/users` and `/incidents/<id>` have no sideways scroll.
6. Report a problem, choose a `.txt` file: the error is read out (Narrator) and is readable in both themes.
