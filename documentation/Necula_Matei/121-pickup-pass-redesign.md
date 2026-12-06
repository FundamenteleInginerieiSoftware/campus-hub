# 121 - Pickup pass page redesign

## Part 1: In simple terms

The **Pickup pass** page previously showed a single narrow card pushed to the left side of the screen, leaving most of a desktop window empty, with a large circular countdown ring that pulled attention away from the QR code and digits.

**What changed.**

- **Centered 2-zone layout.** On desktop, the page now sits centered with the pass card on the left and a quiet desk-guide companion column on the right. On mobile, the two columns stack cleanly.
- **Cleaner pass card.** The card shows the student's identity (initials avatar, full name, and university email) alongside a live status pill (`Active · Ns` or `Refreshing · Ns`), an always-white QR pad inside a recessed frame, the spaced 6-digit pickup code, and a slim countdown bar that turns orange during the last 7 seconds so the student knows a fresh code is about to arrive.
- **Quick actions at the desk.** Two buttons sit under the countdown: **Copy code** (copies the 6 digits with brief "Copied" feedback) and **Full-screen QR** (opens a bright high-contrast scan dialog for dark mode or dim rooms).
- **Companion desk guide & bookings shortcut.** The right column walks through the three pickup steps ("How pickup works") and two practical notes ("Good to know": 30-second rotation and high-contrast scanning). The page header adds a **My reservations** button linking straight to the student's bookings.

**Result.** The page uses desktop space properly, keeps the QR and code scannable in both light and dark modes, and adds direct unit tests for the countdown and formatting rules. No backend endpoints, database migrations, routes, or shared frontend files changed.

## Part 2: Technical details

### Files changed

| File | Change |
|---|---|
| `frontend/src/pages/PickupPassPage.tsx` | Rebuilt layout with a centered 2-zone Mantine v9 `Grid` (`7`/`5` on `md`, stacked on mobile), student identity header via `useAuth()`, `Active`/`Refreshing` status `Badge`, recessed always-white QR pad, slim `Progress` countdown bar (orange at `<= 7s`), `CopyButton`, `Full-screen QR` `Modal`, companion guide cards, and `My reservations` header link to `/reservations` |
| `frontend/src/pages/pickupPassHelpers.ts` | New pure helper module exporting `STEP_SECONDS` (30), `EXPIRING_SOON_SECONDS` (7), `formatPickupCode`, `secondsRemaining`, `countdownPercent`, `isExpiringSoon`, and `studentInitials` |
| `frontend/src/pages/pickupPassHelpers.test.ts` | New Vitest suite with 15 unit tests covering code spacing and leading zeros, wall-clock rounding and clamping, progress bar percentage bounds, the 7-second warning threshold, and student avatar initials |

Both new files are also listed in [`02-files-explained.md`](02-files-explained.md).

### Key choices and why

| Item | Why |
|---|---|
| Pure Mantine v9 primitives (`Grid gap="lg"`, `Paper`, `Progress`, `CopyButton`, `Modal`) | Keeps the redesign consistent with the rest of the app and `docs/modules/frontend.md` without adding new packages or custom CSS files. Replacing the 120 px `RingProgress` with a slim `Progress` bar gives the QR code and 6-digit fallback the visual focus while keeping `tabular-nums` so the countdown never shifts horizontally |
| `opened={focusOpen && pass !== null}` on the scan `Modal` | If a background refresh fails, `PickupPassPage` clears `pass` to `null` so an expired code is never shown. Tying `Modal`'s `opened` prop to `pass !== null` closes the full-screen QR automatically on refresh failure instead of leaving a stale QR on screen |
| Fixed dark-on-white QR surface in light and dark modes | Desk cameras read inverted (light-on-dark) QR codes poorly. Both the pass card's `#ffffff` QR pad (inside a recessed `var(--mantine-color-body)` frame) and the full-screen scan modal (`#ffffff` card, `#0d1320` text, `#495057` subtext) keep dark modules on a white surface regardless of the active theme |
| Student identity from `useAuth()` | Reads `user.fullName` and `user.email` from the existing auth context (`frontend/src/auth/useAuth.ts`) so the pass identifies the holder with zero extra API calls |
| Extracted helpers (`pickupPassHelpers.ts`) | Moving formatting, countdown math, the 7-second orange threshold, and avatar initials out of the React component follows the repo's pure-helper Vitest pattern (`#397`) and makes every edge case (leading zeros, millisecond rounding, zero/negative clamping, blank names) fast and deterministic to test |
| `My reservations` header link (`/reservations`) | Uses `<Button component={Link} to="/reservations" variant="default">` in `PageHeader` so students can jump directly to Calin's reservations page without touching any of his files |
| Accessibility | Keeps a visible `Pickup code` label with `aria-live="polite" aria-atomic="true"` on the 6-digit text, `aria-label` on `Progress` and both `QRCodeSVG` elements, and `aria-hidden="true"` on decorative icons, status dot, and avatar |

### Connections to teammates' modules

- **Stefania (`@m1runa-stefan1a`):** reuses her `useAuth()` (`frontend/src/auth/useAuth.ts`), `PageHeader`, `ErrorAlert`, and `var(--app-surface)` token, following her Mantine v9 and Vitest conventions without editing shared files.
- **Calin (`@Swiorx`):** links to his `/reservations` page from the **My reservations** button in the page header without touching his code.

### How it was tested

Commands run in `frontend/`:

| Check | Result |
|---|---|
| `npm run lint` (`oxlint`) | 0 warnings, 0 errors across 117 files |
| `npm test` (`vitest run`) | 15 test files passed, 100 tests passed (15 new tests in `pickupPassHelpers.test.ts`) |
| `npm run build` (`tsc -b && vite build`) | Succeeded (`PickupPassPage` bundle built cleanly) |
| Live visual check in Chrome | Verified against the real prod API via Vite dev server in both light and dark mode |
