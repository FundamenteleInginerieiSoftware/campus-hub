# Frontend Tests with Vitest (Vișan Ștefania)

**Role:** Member 4 (frontend lead, CI)
**Date:** 2026-12-04
**Files:** `frontend/package.json` (+ lock), `frontend/src/api/incidents.test.ts` (new), `frontend/src/api/errorMessages.test.ts` (new), `.github/workflows/ci.yml`, `docs/modules/frontend.md`, `docs/status-notes/Visan_Stefania/ci-frontend-vitest.md`, this folder's README
**PR:** #491 (Refs #397)

---

## Part 1: In simple terms

Until now the frontend had no automatic tests: CI only checked that the code was tidy and that it built. Now there is a test tool, **Vitest**, and CI runs the tests on every pull request. If someone breaks a rule (for example "photos over 30 MB are refused"), the PR turns red and the message says which rule broke.

This PR adds the tool and the first tests, for two of my own helpers. Each teammate then tests their own helpers the same way.

---

## Part 2: Technical details

### 1. What changed

| Where | Change | Why |
|---|---|---|
| `package.json` | `vitest` 5.1.2 as a devDependency, `"test": "vitest run"` | Vitest uses the same Vite 8 we already build with (one copy, `npm ls` shows `vite@8.3.5 deduped`), so there is no extra config: it reads `vite.config.ts` |
| `ci.yml` | a **Test frontend** step (`npm test`) after lint, before build | a failing frontend test now fails the required `ci` check (#397) |
| `src/api/incidents.test.ts` | `photoProblem`: no file, the 3 allowed types, 4 refused types, exactly 30 MB vs one byte more | the quick check before a photo is shrunk (#396); the boundary test is the one a mutation would break |
| `src/api/errorMessages.test.ts` | `errorMessage`: known code → our text, unknown code → the server's `detail`, a network error → "Cannot reach the server", `RESERVATION_NOT_FOUND` | the text every error alert in the app shows |
| `docs/modules/frontend.md` | how to write a test, and `npm test` in the before-push line | so teammates add theirs the same way |

13 tests, about 200 ms. Pure functions only: Node's own `File` and no browser, so no `jsdom` and no React rendering. Every `expect` has a message with the rule and the function, the same rule as the backend tests (AGENTS §5), so a red test says what broke.

The test files are inside `src/`, so `tsc -b` type-checks them too; `vite build` never bundles them (no page imports them).

### 2. Next (teammates, by Fri 11 Dec, #397)

Liviu: `parseSseChunk` (`api/live.ts`). Calin: `bookingRules`. Matei: the desk helpers. Each one adds `<file>.test.ts` next to their file.

## 3. How to test

1. `cd frontend`, then `npm ci`, `npm test`: 2 files, 13 tests passed.
2. Break a rule on purpose, e.g. in `photoProblem` change `>` to `>=`: `npm test` fails with "30 MB is the limit itself; see MAX_PICKED_PHOTO_BYTES". Undo it.
3. `npm run lint && npx tsc -b && npm run build`: pass.
