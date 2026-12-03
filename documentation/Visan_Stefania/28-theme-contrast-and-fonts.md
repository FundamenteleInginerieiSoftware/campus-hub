# Readable Colours, Dark Mode by Default and Our Own Fonts (Vișan Ștefania)

**Role:** Member 4 (frontend lead)
**Date:** 2026-12-03
**Files:** `frontend/src/theme.ts`, `frontend/src/components/AuthLayout.tsx`, `frontend/src/main.tsx`, `frontend/index.html`, `frontend/package.json` (+ lock), `frontend/src/pages/LoginPage.tsx`, `RegisterPage.tsx`, `ForgotPasswordPage.tsx`, `ResetPasswordPage.tsx`, `docs/whats-left.md`, `AGENTS.md`, this folder's README
**PR:** #473 (Refs #467, items 1–6)

---

## Part 1: In simple terms

Matei scanned every page with an accessibility checker (3 Dec). Some text was too pale to read comfortably, mainly the grey hints and the white text on light green or yellow labels. This PR fixes it once, in the shared theme, so every page of every teammate gets the fix.

It also:
- stops sliding and fading animations for people whose computer asks for "reduce motion";
- underlines the links on the login pages, so they are not recognisable only by colour;
- opens the app in dark mode when the computer is in dark mode (the sun/moon button still wins);
- serves the fonts from our own app, so the page no longer waits for Google before it shows anything.

---

## Part 2: Technical details

### 1. What changed (items of #467)

| # | Change | Where | Why (measured by Matei with axe) |
|---|---|---|---|
| 1 | `--mantine-color-dimmed`: `#59636e` light, `#9aa4b2` dark; `--mantine-color-yellow-light-color`: `#8a5200` | `cssVariablesResolver` in `theme.ts` | the default grey was 3.07:1 on the page background, AA needs 4.5:1; now 5.65:1 (light) and 6.77:1 (dark) |
| 2 | `autoContrast: true`, `luminanceThreshold: 0.179` | `createTheme` | white text on green/teal/yellow filled badges was 1.86–2.57:1; Mantine now picks black or white per background. 0.179 is where both give the same contrast, so the worst case is 4.58:1 |
| 3 | `respectReducedMotion: true` | `createTheme` | WCAG 2.3.3: modals and collapses animated even with "reduce motion" on |
| 4 | `underline="always"` on the 5 links | Login, Register, Forgot password, Reset password | in dark mode the link differed from the text around it by 2.13:1 only (WCAG 1.4.1) |
| 5 | `defaultColorScheme="auto"` + the no-flash script follows `prefers-color-scheme` when nothing is saved | `main.tsx`, `index.html` | the app ignored the operating system; the old script also forced light before React started |
| 6 | `@fontsource/google-sans` + `google-sans-code` 5.3.2 (OFL-1.1) imported in `main.tsx`; Google Fonts links removed | `package.json`, `main.tsx`, `index.html` | the Google stylesheet blocked the first paint and sent every visitor's IP to Google |

### 2. Found while taking the screenshots

| Problem | Fix |
|---|---|
| The login pages had no theme button, so dark mode came only from the operating system | `AuthLayout` has the same sun/moon button as the top bar, top right; the choice is remembered after the login |
| On a laptop screen (657 px high) the login page was 710 px: it scrolled and the form no longer looked centred | `AuthLayout` padding 16 px top/bottom (was 40) and the three test-account buttons are `compact-sm` instead of `xs` (same full-width buttons with the full e-mail). Now 657 of 657 px in light and dark mode, no scroll |
| In dark mode the blue panel (fixed `campus.6`) was brighter than the buttons (Mantine uses `campus.8` for filled buttons in dark mode): two blues side by side | `theme.ts` sets `primaryShade: { light: 6, dark: 6 }`, so buttons keep the prototype's lighter blue `#1f5fd0` in dark mode too (white text 5.82:1, AA), and the panel uses `var(--mantine-primary-color-filled)`, the same value as the buttons |
| "Dev accounts, password password" read like a typo | the label says "Test accounts (password: `password`)", with the password in a Mantine `Code` chip |

### 3. Teammates' files

`ForgotPasswordPage.tsx` and `ResetPasswordPage.tsx` are Matei's (#438). The only change there is `underline="always"`, which he asked for explicitly in #467 item 4.

Items 1 and 2 change the colours on Liviu's and Calin's pages too (darker grey text, dark text on light badges). After the merge I tell them on #467 to re-check their pages in light and dark mode (#467 item 21).

### 4. How it was checked

- `npm run lint`, `npx tsc -b`, `npm run build`: pass. The build now emits the font files itself (`dist/assets/google-sans-*.woff2`).
- In the browser on `/login`: with the OS in dark mode and nothing saved, the page opens dark; in light mode it opens light. The grey is `#59636e` / `#9aa4b2`. Both links are underlined without hovering. Font requests go to `localhost` (`/node_modules/@fontsource/...` in dev), none to `googleapis.com`; only the Latin files are downloaded.
- Not checked yet: the badge colours with `autoContrast` on the logged-in pages (needs the backend), and the Lighthouse score (#467 item 20, after PR B and C).

### 5. How to test

1. `cd frontend`, then `npm ci && npm run lint && npx tsc -b && npm run build`.
2. `npm run dev`, DevTools → Rendering → emulate `prefers-color-scheme: dark`, clear local storage, open `/login`: dark, no white flash. The sun/moon button still switches and is remembered.
3. Network tab, filter "font": no request to `googleapis.com` or `gstatic.com`.
4. Logged in as admin: `/admin/users` "Active" badge and `/admin/reliability` "Watch" badge have dark text.
5. DevTools → Rendering → `prefers-reduced-motion: reduce`: windows open without sliding.
