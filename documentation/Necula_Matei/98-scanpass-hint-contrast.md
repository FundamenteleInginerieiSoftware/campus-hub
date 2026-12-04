# 98 - Desk scanner hint: readable red

## Part 1: In simple terms

**What was wrong.** On the desk page, under the QR scanner, a small red message says "this is not a pickup pass". The red was too light on a white page, so people with weak eyesight could hardly read it. Stefania found it in her accessibility check (issue #467).

**What I did.**
1. Found the message in `ScanPassPanel.tsx`.
2. Replaced the plain "red" with the app's own error colour, which is darker in light mode and lighter in dark mode.
3. Ran lint, build and the frontend tests: all pass.

**Result.** The message is readable in both light and dark mode. Nothing else changed: no new screen, no backend or API change.

## Part 2: Technical details

| File | Change |
|---|---|
| `frontend/src/pages/ScanPassPanel.tsx` (~line 81) | `c="red"` became `c="var(--mantine-color-error)"`, plus a short bug-fix comment |

**Why it failed.** `c="red"` is Mantine red-6 (`#fa5252`). On white that is 3.28:1, below the WCAG AA minimum of 4.5:1 for normal-size text.

| Colour | Background | Contrast | AA (4.5:1) |
|---|---|---|---|
| `#fa5252` (red-6, before) | white | 3.28:1 | fails |
| `#c92a2a` (theme error, light) | white | 5.46:1 | passes |
| `#ff8787` (theme error, dark) | `#242424` | 6.7:1 | passes |

**Why a theme variable and not a hard-coded hex.** `--mantine-color-error` is set in Stefania's `frontend/src/theme.ts` and switches with dark mode, so one value works in both. It is the same pattern she already uses in `AdminReliabilityPage.tsx:110`.

**Tested.** `npm run lint`, `npm run build` and `vitest` all pass. Contrast numbers are the ones computed from the hex values above.

**Problems.** None. No migration, no endpoint, no new file.
