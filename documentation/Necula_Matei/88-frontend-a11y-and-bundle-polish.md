# Frontend accessibility and bundle polish on Matei's pages (Necula Matei)

**Role:** Member 1, Cloud, Security & Auth
**Date:** 2026-12-03
**Branch / PR:** `fix/frontend-matei-a11y-polish` (#463, Closes #456)
**See also:** `26-reservations-desk-page.md`, `41-projects-pages.md`, `52-pickup-pass-pages.md`, `58-pickup-pass-qr.md`, `71-desk-scan-any-pass.md`

---

## Part 1: In simple terms

A UI audit checked Matei's frontend pages (Reservations desk, Pickup pass, Projects, and Project details) for speed, phone usability, dark mode, and screen-reader support. This PR fixes the findings on those five files.

1. **Faster first load for students:** the camera QR scanner used by admins at the lab desk was previously bundled into the main app download for every student. It now loads on demand only when an admin opens **Scan QR**, cutting about 146 kB from the initial download. The Reservations desk also reuses the active tab's total instead of sending an extra count request on every load.
2. **Better phone layout:** both Projects tables now scroll sideways cleanly on narrow screens instead of squeezing columns, and desk row buttons (**Verify**, **Check out**, **Return**, **Report damage**) are slightly taller on phones and wrap cleanly for easier thumb tapping. Status badges no longer clip their text on tight cards.
3. **Dark-mode cards and theme colors:** cards on the Projects and Project details pages now use the app's shared surface color so they match dark mode properly, and hardcoded blue accents on the Pickup pass countdown ring and the desk's "To pick up" badge now use the app's `campus` theme color.
4. **Clear shortage label without relying on color:** on Project details, equipment with fewer free units than needed now shows a **Short** badge next to the number instead of relying only on red text, and the summary message no longer says "(in red)".
5. **Screen-reader and keyboard fixes:** desk row buttons include the equipment and student name in their labels so screen readers can tell rows apart; the status filter and verification-method switches have descriptive labels; "Did you mean:" project suggestions are now real links instead of toggle chips; the Pickup pass shows a visible "Pickup code" heading and announces each 30-second code rotation politely; and Project details section headings use a proper heading level order.

**Result:** Matei's pages load lighter for every user, work cleanly on phones and in dark mode, and are clearer for keyboard and screen-reader users without changing any backend endpoint or visible workflow.

---

## Part 2: Technical details

### Files changed

| File | Change |
|---|---|
| `frontend/src/pages/ReservationsDeskParts.tsx` | Lazy-load `ScanPassPanel` with `React.lazy` + `<Suspense>` spinner (keeping its named export) so `@yudiel/react-qr-scanner` and `zxing-wasm` glue split into a separate chunk; add `aria-label="Verification method"` on the mode `SegmentedControl` |
| `frontend/src/pages/ReservationsDeskPage.tsx` | Reuse the active tab's `response.totalElements` via `activeTabRef` so the counts effect only requests the other 2 tabs; use `actionButtonSize = isPhone ? 'sm' : 'xs'` and wrap button groups on phones; add row-specific `aria-label` on **Verify**, **Check out**, and **Return**; add `aria-label="Reservation status filter"` on the tab `SegmentedControl`; add `minWidth: 'max-content'` on `StatusBadge` and switch `CONFIRMED` from `blue` to `campus` |
| `frontend/src/pages/ScanPassPanel.tsx` | `role="alert"` on the red "not a pickup pass" hint under the camera, so a screen reader announces a wrong scan at once (second audit pass, rendered axe scan of 3 Dec) |
| `frontend/src/pages/PickupPassPage.tsx` | Add `role="img"` next to `aria-label="Pickup QR code"` on `QRCodeSVG` (an `<svg>` has no image role by itself, so some screen readers skipped the label); replace `aria-label="Pickup code"` on `<Text>` with a visible uppercase dimmed `"Pickup code"` label plus `aria-live="polite" aria-atomic="true"` on the digits so rotated codes are read aloud; switch `RingProgress` color from `blue` to `campus` |
| `frontend/src/pages/ProjectsPage.tsx` | Replace "Did you mean:" `<Chip>` navigation hacks with semantic `<Button component={Link} to=...>` links (removing `useNavigate`/`Chip`); add `bg="var(--app-surface)"` on `Paper` cards and `aria-busy={loading}` on the table card; wrap the projects `Table` in `<Table.ScrollContainer minWidth={540}>` |
| `frontend/src/pages/ProjectDetailsPage.tsx` | Wrap `ComponentsTable` in `<Table.ScrollContainer minWidth={480}>`; add a **Short** `<Badge>` beside short counts and remove "(in red)" copy; memoize `days`, `dayOptions`, `startTimes`, and `endTimes` per campus minute (`nowMinuteMs`) to keep the overnight clock fix (#273) without rebuilding select options on every render; add `bg="var(--app-surface)"` and `aria-busy={loading}` on cards; change section headings from `order={4}` to `order={2} size="h4"` |

No new source files were added, and no backend, API, or migration files changed.

### Key choices and connection to teammates' modules

| Choice | Why / connection to teammates |
|---|---|
| Theme tokens (`--app-surface` and `campus`) | Follows **Stefania's** shared CSS surface variable and Mantine `campus` palette so Matei's pages match dark mode and the rest of the frontend without touching her shared theme files |
| `lazy(() => import('./ScanPassPanel.tsx').then((m) => ({ default: m.ScanPassPanel })))` | Preserves `ScanPassPanel.tsx`'s existing named export (only a one-line `role="alert"` change in `ScanPassPanel.tsx`) while moving the QR scanner chunk out of the initial entry bundle |
| `<Title order={2} size="h4">` on `ProjectDetailsPage` | Keeps the exact visual size while producing a valid `<h1>` → `<h2>` heading outline both before and after **Stefania's** #460 change that turns `PageHeader` into an `<h1>` |
| `activeTabRef` in `ReservationsDeskPage` | Lets the tab-counts effect skip the active tab (whose `totalElements` already arrives from the list fetch) without adding `tab` to the counts effect's dependency array and re-firing counts on every tab switch |
| Separate tracking for teammates' pages | Audit findings on files owned by **Stefania**, **Liviu**, and **Calin** were filed as separate issues (#457–#462) so this PR stays strictly inside Matei's frontend files |

### How it was tested

| Check | Result |
|---|---|
| `cd frontend && npm ci && npm run lint && npm run build` | `oxlint`: 0 warnings, 0 errors (81 files, 116 rules); `tsc -b && vite build`: clean |
| Bundle split verified in `vite build` output | Main JS shrank from `965.47 kB` (`305.46 kB` gzip) to `819.83 kB` (`247.57 kB` gzip) — **-145.64 kB raw / -57.89 kB gzip** — with `ScanPassPanel-*.js` (`146.12 kB` / `58.28 kB` gzip) loaded lazily only when scanning |
| `impeccable detect --json frontend/src` | 0 findings |
