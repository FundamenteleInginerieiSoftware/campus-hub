# Dark Mode Colour Rules (Vișan Ștefania)

**Role:** Member 4 (frontend lead, theme)
**Date:** 2026-12-05
**Files:** `frontend/src/theme.ts`, `frontend/src/theme.css` (new), `frontend/src/main.tsx`, `docs/modules/frontend.md` (Colour rules), `docs/design-review-2026-12-05.md` (new: what each teammate fixes), `docs/status-notes/Visan_Stefania/feat-frontend-dark-palette.md`, this folder's README
**PR:** #504 (Refs #467; 5 Dec Impeccable critique)

---

## Part 1: In simple terms

Light mode looked fine, but dark mode looked dirty, almost brown. The reason: the page and the cards were navy blue, while every input, border, striped table row, button and window used a neutral grey. Grey on navy looks muddy, and every page looked patched together.

Now dark mode uses one family of navy colours for everything, the coloured labels (Open, Active, High…) are soft tinted chips instead of bright blocks that shout, and the secondary buttons keep their colour as a coloured outline instead of a dark block. Light mode does not change.

We also agreed on seven colour rules for the whole team, written in `docs/modules/frontend.md`, so new pages follow them.

---

## Part 2: Technical details

### 1. What was wrong (measured on /admin/incidents, dark mode)

| Element | Before | Palette |
|---|---|---|
| page, cards, side menu | `#0d1320`, `#141c2b` | our navy |
| borders, striped rows, inputs, default buttons, segmented control | `#424242`, `#2e2e2e`, `#3b3b3b`, `#1f1f1f` | Mantine's neutral `dark` palette |
| text | `#c9c9c9` | Mantine's neutral `dark` palette |
| "Low" badge (gray, light variant) | `rgba(17,19,21)` | almost black |
| "Open" badge (orange, filled) | `#fd7e14` with black text | saturated |

### 2. Fix

| Rule | Where | How |
|---|---|---|
| 1–2 | `theme.ts` | a `dark` palette of ten navy steps (hue ~220): Mantine reads it for text (0), placeholder (3), borders (4), hover (5), inputs / default buttons / stripes (6), windows and menus (7). Every Mantine part matches without touching a page. Light mode never reads this palette |
| 4 | `theme.css`, imported after Mantine's CSS in `main.tsx` | in dark mode, every filled badge (default variant, which has no `data-variant` attribute, or `filled`) gets `color-mix(<its colour> 22%, card)` as background and `color-mix(<its colour> 40%, white)` as text. Works for any colour a teammate picks |
| 4 | `theme.ts` resolver (dark) | `--mantine-color-gray-light(-hover/-color)`: the navy hover step with main text, so gray chips ("Low", "Rejected") are visible. Every other colour's light variant: its shade 6 at 28% over the card (hover 36%), text its shade 2. Mantine built it from the darkest shade, so Start repair (`#081837`) was darker than the card and Resolve a muddy green |
| 7 | `theme.css` | dark mode, `variant="light"` buttons: half of that tint as background, a border and text in the colour's light tint (8.2–11:1), full tint on hover. The one filled primary per area stays campus blue |

Contrast (computed, WCAG relative luminance): text on a card 13.2 / 9.6 / 6.5:1 for steps 0 / 1 / 2; placeholder 4.3:1 on an input; tinted badges ≥ 5.8:1 on a card and on a striped row for all 14 Mantine colours; gray chip 9.3:1; outline buttons 8.2–11:1.

**How we got to the button style (5 Dec):** the first version tinted badges at 22% and left Mantine's light buttons as they were: Start repair disappeared and the page looked washed out. 34% made every button a coloured block that "vibrated" (three colours on one row). Neutral buttons with only a coloured icon were calm but said too little. Material Design's dark theme guidance (saturated colours vibrate on dark surfaces; few accents; desaturated tones) led to the final tinted outline. Side-by-side screenshots of main vs this version were compared on the Incident queue, Users, Catalog and the desk.

### 3. Checked

- Before/after screenshots in dark mode: Incident queue, Users, Catalog.
- axe-core (WCAG 2.0–2.2 A/AA) in dark and light mode on /admin/incidents, /admin/users, /catalog, /admin/reservations, /admin/reliability, /admin/audit-logs, /account, /incidents/3: 0 contrast violations on my pages in both modes. Left, all on teammates' pages and unchanged by this PR (light mode is untouched): the bell's `aria-allowed-attr` (Liviu, known), the semi-transparent retired card on /catalog in dark (3.25:1, Liviu), catalog badge label colours in light (Liviu), the gray outline badge on the audit log in light (3.15:1, Liviu). They go into the design notes for teammates.

## 4. How to test

1. `cd frontend`, then `npm run lint && npm test && npx tsc -b && npm run build`: pass.
2. `npm run dev`, switch to dark mode (sun/moon): /admin/incidents, /admin/users, /catalog: inputs, borders, striped rows and windows are navy, badges are tinted chips, "Low" is visible.
3. Switch to light mode: nothing changed.
