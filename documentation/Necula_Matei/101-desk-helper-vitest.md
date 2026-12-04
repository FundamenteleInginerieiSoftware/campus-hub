# 101 - Vitest tests for the reservations desk helpers

## Part 1: In simple terms

**What was missing.** The admin desk page has a few small "calculator" functions: which day is "today" at the lab, how a booking time is shown, whether the Student ID box holds a valid number, which text to show when the camera does not start. Nothing checked them automatically. If one broke, we would only notice by clicking through the page.

**What I did.** I moved those functions into their own file and wrote automatic tests for them. Each test checks one rule and, when it fails, says which rule and which function to open. The page behaves exactly as before.

**Result.** A mistake in these rules now turns a test red, with a message that points to the place.

## Part 2: Technical details

| File | Change |
|---|---|
| `frontend/src/pages/reservationsDeskHelpers.ts` (new) | The helpers, exported: `todayInBucharest`, `timeOf`, `dayOf`, `defaultContactSubject`, `searchFor` (with `Tab`, `TAB_STATUS`, `PAGE_SIZE`), `parsePositiveUserId`, `cameraMessage` |
| `frontend/src/pages/reservationsDeskHelpers.test.ts` (new) | 25 Vitest tests |
| `ReservationsDeskPage.tsx`, `ReservationsDeskParts.tsx`, `ScanPassPanel.tsx` | The helpers are deleted there and imported from the new file |

**Why extract.** Vitest can only import what a file exports. These functions were private inside component files, which also pull in Mantine and the QR scanner. A plain `.ts` file with the pure functions is easy to test. Behaviour is unchanged. The one addition: `todayInBucharest(now = new Date())`, so a test can pass a fixed instant. The page still calls it with no argument. `cameraMessage` imports `IScannerError` as a type only, so the scanner library is not loaded in tests.

**Rules tested** (all in `reservationsDeskHelpers.test.ts`)

| Function | Rules |
|---|---|
| `parsePositiveUserId` | `'12'` and `'  7 '` give a number; `'0'`, `'-3'` give null; `'abc'`, `'1.5'`, `''`, spaces, `'12a'` give null; a number beyond the safe integer range gives null |
| `todayInBucharest` | 22:30 UTC in winter is already the next day (UTC+2); 21:30 UTC in winter is still the same day; in summer (UTC+3) 21:30 UTC is already the next day; output is `YYYY-MM-DD` |
| `timeOf` / `dayOf` | `timeOf` gives `HH:MM` and never shifts zones; no time part gives `''`; `dayOf` gives `DD.MM.YYYY`, with or without a time |
| `defaultContactSubject` | normal booking gives "About your booking of ..."; `OVERDUE` gives "Overdue return: ..."; cut to `MAX_SUBJECT_LENGTH` |
| `searchFor` | `pickup` sends `CONFIRMED` plus the date; `out` and `overdue` send their status and no date; the student filter is passed on (`searchReservations` is mocked) |
| `cameraMessage` | one text each for `permission-denied`, `no-camera`, `in-use`, `insecure-context`; any other kind gives the general text; "any student" mode adds "student ID" to the advice |

**How to run.** `cd frontend && npm test` (all tests) or `npx vitest run src/pages/reservationsDeskHelpers.test.ts`. Also `npm run lint && npm run build`.

**Tested.** Lint, build and `npm test` are green.

**Problems.** None. Item 10 of #471.
