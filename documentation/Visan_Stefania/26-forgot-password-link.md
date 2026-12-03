# "Forgot password?" on the Login Page (Vișan Ștefania)

**Role:** Member 4 (frontend lead)
**Date:** 2026-12-01
**Files:** `frontend/src/App.tsx`, `frontend/src/pages/LoginPage.tsx`, `frontend/src/api/errorMessages.ts`, `docs/whats-left.md`, `AGENTS.md`, this folder's README
**PR:** #440 (Refs #430)

---

## Part 1: In simple terms

A student who forgot their password could not get back in: only an admin could help. Matei built the "forgot password" feature (#438): the student types their e-mail, gets a link that works for 30 minutes, and sets a new password on the page the link opens.

His two pages were ready, but nobody could reach them: the list of pages of the app (the router) and the Login page are mine. This PR connects them:

- a **"Forgot password?"** link under the Sign in button;
- the two addresses `/forgot-password` and `/reset-password`, open without logging in (the student can't log in, that is the whole point).

---

## Part 2: Technical details

### 1. What changed

| File | Change |
|---|---|
| `App.tsx` | `<Route path="/forgot-password">` and `<Route path="/reset-password">` next to `/login` and `/register`, **outside** `<RequireAuth>`, so they work without a token |
| `LoginPage.tsx` | `<Anchor component={Link} to="/forgot-password">Forgot password?</Anchor>` above "New here?" |
| `errorMessages.ts` | `INVALID_RESET_TOKEN`: "This reset link is invalid, has expired or was already used. Ask for a new one." |

### 2. Why the routes are public

`RequireAuth` sends anyone without a token to `/login`. The reset link comes from an e-mail and is opened by someone who is logged out, so under `RequireAuth` it would bounce to Login and the `?token=` would be lost in the redirect state.

### 3. Why the error text, when the page already handles it

`ResetPasswordPage` (Matei's) checks `INVALID_RESET_TOKEN` itself and shows a box with "Ask for a new link". The text in `errorMessages.ts` is a safety net: every backend `code` should have a friendly text (the rule from #393), so no other screen ever shows the English `detail`.

`RATE_LIMIT_EXCEEDED` already had a text since #413.

Also in this PR, from Matei's review of #428: `INVALID_WAITLIST_STATUS_TRANSITION` now says the entry was "already promoted, expired or removed", because Calin's `WaitlistEntry` also refuses an `EXPIRED` or `SKIPPED_QUOTA_FULL` entry.

### 4. What is not mine

The endpoints `POST /api/v1/auth/forgot-password` and `/reset-password`, the `password_reset_tokens` table and both pages are Matei's (#438). After a reset the backend raises `token_version` (#422), so every old login stops working.

### 5. How to test

1. `cd frontend`, then `npm run lint && npx tsc -b && npm run build`.
2. Backend (`bootRun`) + `npm run dev`, open <http://localhost:5173/login> → **Forgot password?** → `student2@campus.test` → "check your e-mail" message.
3. Locally nothing is e-mailed: the link is in the backend log, line `Password reset link for student2@campus.test (dev only, not e-mailed): http://localhost:5173/reset-password?token=...`.
4. Open the link → set a new password → log in with it.
5. Open the same link again → "invalid, expired or already used".
