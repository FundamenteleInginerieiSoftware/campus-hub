# Faster First Load, Page Titles and Keyboard-Friendly Navigation (Vișan Ștefania)

**Role:** Member 4 (frontend lead)
**Date:** 2026-12-04
**Files:** `frontend/src/App.tsx`, `frontend/src/components/PageLoader.tsx` (new), `frontend/src/layout/AppLayout.tsx`, `frontend/src/layout/AppLayout.css` (new), `frontend/src/components/PageHeader.tsx`, `frontend/src/components/AuthLayout.tsx`, `frontend/src/pages/NotFoundPage.tsx`, `frontend/src/pages/AccountPage.tsx`, `frontend/src/pages/IncidentDetailsPage.tsx`, `docs/whats-left.md`, `AGENTS.md`, this folder's README
**PR:** #474 (Refs #467, items 7–11)

---

## Part 1: In simple terms

Until now the browser downloaded the whole app, every admin page included, before showing even the login page. Now each page is downloaded the first time you open it, so the first screen arrives about twice as fast.

The rest helps people who use a keyboard or a screen reader:
- every page has one main title that screen readers can jump to, and the browser tab shows the page name ("Users · Campus Hub");
- after a click in the menu, the focus moves to the new page's title, so a screen reader says where you are;
- a hidden **Skip to main content** link appears when you press Tab, so you don't have to tab through the whole menu on every page;
- the menu says whether it is open, marks the current page, and scrolls on a small screen.

---

## Part 2: Technical details

### 1. What changed (items of #467)

| # | Change | Where | Why |
|---|---|---|---|
| 7 | 18 pages become `lazy(() => import(...))`; Login, Register, Forgot, Reset, NotFound and the frame stay normal imports. `<Suspense fallback={<PageLoader />}>` around `<Routes>` and around `<Outlet />` | `App.tsx`, `AppLayout.tsx`, new `PageLoader.tsx` | the build had one 823 kB file (Vite warned "larger than 500 kB"); now `index-*.js` is 395 kB (122 kB gzip) plus one small file per page, no warning |
| 8 | One `<h1>` per page: `Title order={1} size="h2"` in `PageHeader`, `AuthLayout`, `NotFoundPage`, and the user name on My account; section titles `order={2} size="h4"` on My account and Incident details | the 5 files | axe: `page-has-heading-one`, `heading-order`; `size` keeps the exact look |
| 9 | `Stack component="main"` for the form column | `AuthLayout.tsx` | the login pages had no `main` landmark (axe `landmark-one-main`) |
| 10 | `document.title` per page; after navigation the focus moves to `main h1` (or `<main>`); a **Skip to main content** link | `AppLayout.tsx`, `AppLayout.css`, `AuthLayout.tsx` | the tab always said "Campus Hub" and screen readers never heard that the page changed |
| 11 | `Burger` with `aria-expanded` + `aria-controls="app-navbar"`; `NavLink` with `aria-current="page"`; the menu section is a `ScrollArea` | `AppLayout.tsx` | the open/closed state and the current page were visual only; at 200% zoom the user card fell off the screen |

### 2. Two details worth explaining at the defense

- **Why two `Suspense`:** a lazy page "waits" at the nearest `Suspense` above it. With only the one in `App.tsx`, the whole screen (menu included) would turn into a spinner while a page downloads. The one inside `AppLayout` keeps the menu and top bar on screen.
- **Why the focus search repeats:** the effect runs when the address changes, but a lazy page may not have downloaded yet, and some pages (Inventory, Equipment health, My account) show their `<h1>` only after their data arrives. A first version looked once, on the next frame, and testing showed the focus stayed on `<body>` for those three pages. Now it looks every 50 ms for up to 2 s; if there is still no heading, `<main id="main-content" tabIndex={-1}>` gets the focus. Not on the first render, so a fresh page load starts at the top as usual. `tabIndex={-1}` makes the heading focusable from code without adding it to the Tab order.

### 3. Teammates

`AssetDetailsPage.tsx` (Liviu) and `CalendarSyncPage.tsx` (Calin) still have `order={2}` / `order={3}` / `order={4}` titles. After the merge I post the exact lines from #467 item 8 for them; I don't edit their files. A new page now needs a `lazy(...)` line in `App.tsx`.

### 4. Checked in the browser

As admin, every one of the 11 menu entries: the tab title changes, exactly one `<h1>`, `aria-current` on the right entry, focus on the page's `<h1>` after the click, no console error. `/login`: title "Sign in · Campus Hub", one `<h1>`, one `<main>`. At 375 px the menu button switches `aria-expanded` false → true and the page has no sideways scroll.

## 5. How to test

1. `cd frontend`, then `npm run lint && npx tsc -b && npm run build`: pass, no "larger than 500 kB" warning, `index-*.js` under 500 kB.
2. `npm run dev`, log in as admin, click every menu entry: each page opens (a short loader at most), no blank screen, no console error.
3. The browser tab title changes ("Users · Campus Hub"). After a menu click, one Tab goes to the first control inside the page.
4. Reload, press Tab once: "Skip to main content" appears top left; Enter → focus in the page.
5. DevTools Elements, search `<h1`: exactly one on every page. `/login` has a `<main>`.
6. Phone width 390 px: the menu button says "Menu, expanded/collapsed"; at 200% zoom the admin menu scrolls and Log out stays visible.
