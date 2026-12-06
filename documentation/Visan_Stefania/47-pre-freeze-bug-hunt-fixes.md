# Matei's 5 Dec Bug Hunt in My Area (Vișan Ștefania)

**Role:** Member 4 (incidents, user admin, frontend lead)
**Date:** 2026-12-06
**Files:** `backend/.../incident/service/IncidentService.java`, `IncidentPhotoService.java`, `web/IncidentController.java`, their tests and `IncidentPhotoTransactionBoundaryIT`; `frontend/src/components/ErrorBoundary.tsx` (new), `layout/AppLayout.tsx`, `main.tsx`, `pages/AdminUsersPage.tsx`, `api/client.ts` + `client.test.ts` (new), `auth/AuthProvider.tsx`, `auth/RequireAuth.tsx`, `api/errorMessages.ts`, `pages/IncidentQueuePage.tsx`; status note, this folder's README
**PR:** #541 (Refs #467, #469)

---

## Part 1: In simple terms

Before the freeze Matei read through everyone's code looking for bugs and posted the ones in my area on #467; Calin also noticed one thing with Lighthouse. All of them are fixed here:

- **Viewing a photo** kept a database connection busy while the picture was downloaded from storage. A few people looking at photos at once could slow the whole app. Now the database is only asked for the photo's name, and the download happens after.
- **A page that fails to load** (for example right after a new version is deployed) left a blank white screen. Now it shows "This page could not be loaded" with a **Reload page** button, and the menu keeps working.
- **Users page:** disabling the last user on page 2 of a list left the admin on an empty page with no way back. Now it goes back one page by itself.
- **Browsers that block saving data:** the login looked fine, but every next click failed. Now the login is also kept in memory for that tab.
- **Slow server at startup:** an old, slow check could replace a fresh login with "Cannot reach the server". Now an old answer is ignored.
- One missing error text (a notification that no longer exists), and two links whose name for screen readers did not match what they show (the account card in the menu, "Read full report").

---

## Part 2: Technical details

| # | Bug | Fix | Test |
|---|---|---|---|
| 1 | `IncidentService.loadPhoto` was `@Transactional(readOnly = true)` and called `StorageService.load` inside it | `IncidentService.getPhotoKey` (short read-only transaction, same owner check and 404s); `IncidentPhotoService.loadPhoto` (no transaction) loads the file; the controller calls the latter. Same split as the upload (#493) | `IncidentServiceTest` (key, 404s, storage never touched), `IncidentPhotoServiceTest` (2 new), `IncidentPhotoTransactionBoundaryIT.thePhotoIsLoadedOutsideAnyDatabaseTransaction` |
| 2 | No error boundary around the `React.lazy` pages | `ErrorBoundary` (class component: only classes can catch child errors), around the page area in `AppLayout` (keyed by path, so another page clears it) and around the app in `main.tsx` | by hand |
| 3 | `AdminUsersPage` stuck on an empty later page | an empty page with `pageNumber > 0` steps back one page, like `IncidentQueuePage` | by hand |
| 4 | `tokenStorage` lost the token when `localStorage` throws | module-level `memoryToken`, written on `set`/`clear`, read only when `localStorage` throws | `client.test.ts` (3; Vitest has no `localStorage`, so it is exactly the blocked case) |
| 5 | A late startup `fetchMe()` overrode a fresh login | `requestSeq` ref: check, login and logout take a new number, a stale answer is ignored; `RequireAuth` shows the server error only when nobody is logged in | by hand |
| 6 | `NOTIFICATION_NOT_FOUND` had no text | added to `errorMessages.ts` | – |
| – | Accessible name ≠ visible text (WCAG 2.5.3): the menu's account card was "My account" while it shows the name and role; the queue's link said "Read the full report…" under "Read full report" | the card's name is its text + a hidden "(My account)", the initials are `aria-hidden`; the link's label starts with "Read full report" | axe `label-content-name-mismatch`: 0 on the incident queue |

**Swagger (same bug hunt, docs part):** `POST /incidents/return-feedback` now lists 400 `MALFORMED_REQUEST` and `GET /admin/reliability` lists 400 `INVALID_PARAMETER` (`days=abc`), matching `GlobalExceptionHandler` and `docs/api-contract.md` (#537).

**Checked:** `./gradlew spotlessApply build`; `npm run lint`, `npx tsc -b`, `npm test` (83), `npm run build`; axe-core WCAG 2.0–2.2 A/AA and `label-content-name-mismatch` on the incident queue: 0.
