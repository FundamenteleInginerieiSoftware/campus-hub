# Frontend (`frontend/`)

**Owner:** Stefania (`@m1runa-stefan1a`). She reviews every frontend PR.
**Stack:** React + Vite + TypeScript, UI kit [Mantine](https://mantine.dev), React Router, icons from [Tabler](https://tabler.io/icons). The look follows `docs/prototype/campus-hub-redesign.html`.

## Purpose
The web app for students and admins. Each member builds the pages of their own module on top of the shared parts below (decision 2026-10-21).

## Run it

```bash
cd backend && ./gradlew bootRun        # backend on :8080 (PostgreSQL running)
cd frontend && npm ci && npm run dev   # app on http://localhost:5173
```

In dev, Vite forwards every `/api/...` call to `localhost:8080`, so there is no CORS setup (ADR-002). On the login page, the dev account buttons fill in `student1`, `student2` or `admin` with password `password`.

Before every push: `npm run lint && npm test && npm run build` (CI runs the same three commands).

**Tests (#397):** Vitest, for pure helpers only (no browser, no React rendering). Put `<file>.test.ts` next to the file it tests (`src/api/incidents.test.ts` tests `src/api/incidents.ts`), import `describe`/`it`/`expect` from `vitest`, and give every `expect` a message with the rule and the function, like the backend tests (`expect(value, 'over 30 MB is refused; see photoProblem').toBe(...)`). `npm test` runs them once; `npx vitest` keeps watching.

## Folders

| Folder | What goes there | Owner |
|---|---|---|
| `src/api/client.ts` | `apiFetch()`: adds the token, turns errors into `ApiError`; extra per-request headers via `options.headers` (e.g. `Idempotency-Key`, #369); `Accept`, `Content-Type` and `Authorization` are always set by `apiFetch` | Stefania (shared) |
| `src/api/errorMessages.ts` | Friendly text per error `code` | everyone adds their module's codes |
| `src/api/types.ts` | Shared shapes (`PageResponse<T>`) | Stefania (shared) |
| `src/api/<module>.ts` | Your module's calls and types, e.g. `src/api/catalog.ts` | module owner |
| `src/auth/` | `useAuth()`, `RequireAuth`, `RequireAdmin` | Stefania (shared) |
| `src/layout/` | Side menu, top bar, `navigation.ts` (menu per role) | Stefania (shared) |
| `src/live/` | `LiveToasts`: live notification cards bottom-right, mounted once in `AppLayout.tsx` (stream client in `src/api/live.ts`) | Liviu |
| `src/components/` | Shared components: `PageHeader`, `PagedTable`, `ErrorAlert` | Stefania (shared) |
| `src/pages/` | One file per page, e.g. `CatalogPage.tsx` | module owner |
| `src/theme.ts` | Colors, fonts, light/dark backgrounds | Stefania (shared) |

Shared files are changed in their own small PR, so everyone notices.

## Add your page (step by step)

1. **API calls:** create `src/api/<module>.ts` with typed functions that call `apiFetch`:
   ```ts
   import { apiFetch } from './client.ts'
   import type { PageResponse } from './types.ts'

   export type AssetStatus = 'AVAILABLE' | 'UNDER_MAINTENANCE' | 'RETIRED'
   export type Asset = { id: number; name: string; model: string; status: AssetStatus }

   export function searchAssets(page: number) {
     return apiFetch<PageResponse<Asset>>(`/api/v1/assets?page=${page}&size=20`)
   }
   ```
2. **Page:** create `src/pages/<Name>Page.tsx`. Start with `<PageHeader>`, show errors with `<ErrorAlert>`, lists with `<PagedTable>`.
3. **Route:** in `src/App.tsx`, add your page as a lazy route (see how the other pages are declared). Admin pages go inside the `admin` route (it already checks the role).
4. **Menu:** only if it's a new menu entry, add a line in `src/layout/navigation.ts`.
5. **Error codes:** add your module's codes to `src/api/errorMessages.ts`.
6. **PR:** screenshots in light and dark mode, `npm run lint && npm test && npm run build` green.

## Routes

All routes live in `src/App.tsx` (pages are lazy chunks, #474). Menu entries per role: `src/layout/navigation.ts`.

| Address | Page | Who | Owner |
|---|---|---|---|
| `/login`, `/register` | Sign in, Create your account | everyone | Stefania |
| `/forgot-password`, `/reset-password` | Forgot / reset password | everyone | Matei (pages), Stefania (routes, #440) |
| `/` | → `/catalog` | logged in | – |
| `/catalog` | Equipment catalog (filters, free-in-slot, quick book) | logged in | Liviu (catalog), Calin (quick book) |
| `/catalog/:id` | Asset details + booking calendar (`CalendarBookingView`) | logged in | Liviu (details), Calin (calendar) |
| `/reservations` | My reservations | student menu | Calin |
| `/calendar-sync` | Calendar sync (private feed link) | student menu | Calin |
| `/pickup-pass` | Pickup pass (code + QR) | student menu | Matei |
| `/projects`, `/projects/:slug` | Projects (reserve a whole kit) | logged in | Matei |
| `/incidents` | My incidents + Report a problem (`?assetId=` prefills it) | logged in | Stefania |
| `/incidents/:id` | Incident details (reporter or admin; Affected bookings for admins) | logged in | Stefania |
| `/account` | My account | logged in | Stefania |
| `/admin` | → `/admin/reservations` | admin | – |
| `/admin/reservations` | Reservations desk (`?userId=` filters to one student) | admin | Matei |
| `/admin/incidents` | Incident queue (`?reporterId=` filters to one reporter) | admin | Stefania |
| `/admin/reassignments` | Reassignment log | admin | Stefania |
| `/admin/maintenance-simulator` | Maintenance simulator | admin | Calin |
| `/admin/users` | Users | admin | Stefania |
| `/admin/inventory` | Inventory (assets, categories, lab rooms) | admin | Liviu |
| `/admin/reliability` | Equipment health | admin | Stefania |
| `/admin/audit-logs` | Audit log (`/admin/audit-log` redirects here) | admin | Liviu |
| `*` | Not found | everyone | Stefania |

Shown on every page after login (`AppLayout.tsx`): `NotificationBell` (saved inbox, top bar, Liviu #411) and `LiveToasts` (live cards, Liviu #290). After login a user returns to the page they asked for only if their role has it (`canReturnTo`, #505).

The frontend hides admin pages from students, but the real protection is the backend: `/api/v1/admin/**` answers 403.

## Colour rules (agreed 5 Dec 2026)

Every colour lives in `src/theme.ts` (palettes and CSS variables) and `src/theme.css` (the one global rule below). Pages pick a Mantine colour name (`color="orange"`), never a hex value or a raw grey.

1. **Dark mode has one family of surfaces, all navy** (the `dark` palette in `theme.ts`, hue ~220): page `#0d1320` (dark.9) · cards, menu, windows, dropdowns `#141c2b` (dark.7, `--app-surface`) · inputs, default buttons, striped rows `#1c2639` (dark.6) · hover `#2a3650` (dark.5) · borders `#36435e` (dark.4). No neutral greys (`#2e2e2e`, `#424242`, Mantine's old dark palette) and no `bg="dark.x"` in pages: use `var(--app-surface)` or let Mantine pick.
2. **Three text levels**, all AA on a card: main `#dce3ef` (dark.0, 13:1) · secondary `#b8c3d6` (dark.1, 9.6:1) · dimmed `#9aa4b2` (`c="dimmed"`, 6.8:1). Light mode: Mantine black, and dimmed `#59636e` (5.65:1).
3. **One accent blue**: `#1f5fd0` (campus.6) for buttons, selection and focus in both modes; links `#7aa3ec` in dark mode. No other blue for actions.
4. **Status colours mean the same everywhere**: green = working, done, active · yellow / orange = attention, open, waiting · red = blocked, critical, overdue · blue = in progress · gray = neutral, closed. In dark mode every filled or light badge is a tinted chip (its colour at 28% over the card, text a light tint of it: ≥ 5.8:1); `theme.css` and `theme.ts` do it for every page, so keep `color="…"` and the default variant. Gray light chips use the navy hover step (9.3:1). Exception, roles: Admin `grape`, Student `blue` (light badges, with the role word), kept because they are not statuses and the team knows them (5 Dec).
5. **Colour is never the only signal**: every status has its word (badge text, label), every icon-only button an `aria-label`.
6. **Every new colour is checked**: text 4.5:1, important borders and focus 3:1, in light and dark mode (axe in DevTools, or the contrast line in the colour picker). Add it to `theme.ts`, with the ratio in a comment.
7. **Buttons: one filled primary per area, the rest keep their colour as a cue.** The main action of a page, card or dialog is a filled campus-blue button; other actions use `variant="light"` (or `subtle` for a quiet one like Reject). In dark mode a light button is drawn as a tinted outline (faint tint of its colour, a border and text in its light tint, 8.2–11:1), so green still says "resolve" and red "disable" without coloured blocks. Following Material Design's dark theme guidance: saturated colours vibrate on dark surfaces, keep accents few. Exception: a destructive confirm (Disable a user, Cancel a booking) is a filled red button in its dialog.

## Dates and badges (agreed 6 Dec 2026)

1. **One date format:** `formatDateTime` ("3 Nov 2026, 14:05") for a moment, `formatDate` ("3 Nov 2026") for a day, both from `src/format/dates.ts`. Don't write a new formatter, `toLocaleDateString` or `new Date(...)` for display: the backend sends campus time as text without an offset, and `dates.ts` reads it as text, so no browser time zone can move it. 24-hour clock, no AM/PM.
2. **Badges are sentence case, 12 px:** write the label as people read it (`Open`, `In repair`, `Under maintenance`), never a raw enum (`IN_REPAIR`); `theme.ts` stops Mantine's ALL CAPS and sets the size for every badge. Map enum values to labels in your `api/<module>.ts`, like `statusLabel` in `api/incidents.ts`.
3. **Placeholders, gray chips and coloured text** get their colour from `theme.ts` (coloured text: `c="teal"`, `c="red"`… use `--mantine-color-<name>-text`, set to at least 4.5:1 on white, the page, striped rows and the colour's own tint, 6 Dec); don't override them in pages. Error text: `c="var(--mantine-color-error)"` or `c="red"`, both pass.

## Rules

| Rule | Why |
|---|---|
| Call the backend only through `apiFetch` (never `fetch` or axios directly) | One place adds the token and reads errors |
| Show errors with `<ErrorAlert error={error} />` | Same message for the same `code` everywhere |
| Imports keep the extension: `'./pages/CatalogPage.tsx'` | Vite template default, one style for the team |
| No TypeScript `enum`; use string unions: `type Status = 'OPEN' \| 'RESOLVED'` | `erasableSyntaxOnly` in `tsconfig.app.json` rejects `enum` |
| Mantine components and props for layout and spacing (`p="md"`, `c="dimmed"`), no extra CSS frameworks | Light/dark mode and the theme then work by themselves |
| Colors from the theme (`color="campus"`, `c="dimmed"`), not hex codes in pages | Changing `theme.ts` changes the whole app |
| Dates from the backend are campus local time without offset (`"2026-11-03T14:00:00"`); send them back in the same format, never `toISOString()` | api-contract §1 (`toISOString()` converts to UTC) |
| The user id never goes into a request body | The backend reads it from the token (`CurrentUser`) |
| `PagedTable` pages start at 0, like the backend | It converts for Mantine's pagination by itself |
