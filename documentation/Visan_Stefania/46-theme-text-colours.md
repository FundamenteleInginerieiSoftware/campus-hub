# Readable Coloured Text in Both Themes (Vișan Ștefania)

**Role:** Member 4 (frontend lead, theme)
**Date:** 2026-12-06
**Files:** `frontend/src/theme.ts`, `docs/modules/frontend.md` (Dates and badges, rule 3), `docs/status-notes/Visan_Stefania/fix-frontend-theme-text-colours.md`, this folder's README
**PR:** #539 (Refs #467, #469; the 6 Dec frontend check posted on #467–#471)

---

## Part 1: In simple terms

When a page writes text in a colour (for example a green "Free units of this model" line or a red error), the app used Mantine's bright standard colours. On a white page they are too pale to read comfortably: green and teal were about 2.5 times darker than the background, yellow under 2, while accessibility rules ask for 4.5. I found it on Calin's booking panel during the 6 Dec check; part of it came from a suggestion I had made in a review.

Instead of asking every teammate to change their pages, the theme now gives every colour a darker text shade in light mode (and a lighter one for three colours in dark mode). The pages keep writing `c="teal"`, and it is readable everywhere.

---

## Part 2: Technical details

`<Text c="teal">` uses `--mantine-color-teal-text`: in light mode Mantine sets it to shade 6 (the bright one), in dark mode to shade 4. Measured with axe's contrast formula on white, the page (`#f4f6fa`), a striped row and the colour's own light tint:

| Before (light) | min ratio | After (light) | min ratio |
|---|---|---|---|
| yellow.6 `#fab005` | 1.67 | `#8a5200` | 5.73 |
| lime.6 | 1.84 | `#4c7a0a` | 4.63 |
| green.6 | 2.06 | `#267a37` | 4.67 |
| orange.6 | 2.16 | `#bc3e0d` | 4.61 |
| teal.6 | 2.21 | `#077957` | 4.68 |
| cyan.6 | 2.38 | cyan.9 `#0b7285` | 4.77 |
| red.6 | 2.71 | `#c62929` | 4.63 |
| blue.6 | 2.88 | blue.9 `#1864ab` | 4.93 |
| gray.6 | 2.99 | gray.7 `#495057` | 7.35 |
| pink.6 | 3.00 | pink.8 `#c2255c` | 4.55 |
| grape.6 | 3.09 | grape.9 `#862e9c` | 5.59 |
| indigo.6 | 3.41 | indigo.9 `#364fc7` | 5.34 |
| violet.6 | 3.75 | violet.8 `#6741d9` | 4.77 |
| campus.6 | 4.09 | campus.7 `#1a51b3` | 5.14 |

Dark mode (card `#141c2b`, striped row, own tint): campus 3.74 → campus.3 `#7aa3ec` 5.21, indigo 4.08 → indigo.3 5.30, violet 3.78 → violet.3 5.27; the other colours were already above 4.5.

The rule picks the **lightest** palette shade that passes all four backgrounds; where `theme.ts` had already darkened a colour's light-variant text (orange, green, teal, lime, red, yellow, gray), the same value is reused, so a colour has one text shade. Two maps (`LIGHT_TEXT_COLOURS`, `DARK_TEXT_COLOURS`) are spread into `cssVariablesResolver`, which Mantine applies after its defaults.

**Checked:** in the browser every one of the 14 colours is ≥ 4.5:1 in both themes; axe-core (WCAG 2.0–2.2 A/AA) on My reservations, the catalog, asset details and My account, light and dark: 0 violations; `npm run lint`, `npx tsc -b`, `npm test` (80), `npm run build`.
