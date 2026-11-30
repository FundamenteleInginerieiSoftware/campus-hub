# Staying Logged In After a Password Change (Vișan Ștefania)

**Role:** Member 4 (frontend lead)
**Date:** 2026-11-30
**Files:** `frontend/src/api/auth.ts`, `frontend/src/api/client.ts`, `frontend/src/components/ChangePasswordModal.tsx` (comment), `docs/whats-left.md`, `AGENTS.md`, this folder's README
**PR:** #425 (Refs #422)

---

## Part 1: In simple terms

Matei's #422 makes the app safer: when you change your password, every login made with the old one stops working at once, on every device. If someone had stolen your login, it is now useless.

That also cancels the login of the tab where you just changed the password. To keep you in, the server now sends back a **new** login together with the "password changed" answer. Without this PR the app ignored it, so a second after the green "password changed" message you would have been thrown back to the login page.

Now:
- the app saves the new login, so the tab you are in **stays logged in**;
- other tabs in the same browser share it, so they stay in too;
- other devices (your phone, another laptop) have to sign in again with the new password, which is the point.

It works with the server before and after #422, so it doesn't matter which PR goes in first.

---

## Part 2: Technical details

### 1. Saving the new token (`api/auth.ts`)

```ts
const response = await apiFetch<LoginResponse | undefined>('/api/v1/users/me/password', { method: 'PUT', body })
if (response?.accessToken) {
  tokenStorage.set(response.accessToken)
}
```

| Backend | Answer | What the frontend does |
|---|---|---|
| before #422 | `204`, no body (`apiFetch` returns `undefined`) | nothing; the old token is still valid |
| after #422 | `200` + `LoginResponse` (same body as login) | stores `accessToken` in `localStorage` |

`apiFetch` reads the token from storage on every request, and so does the live stream (`live.ts`) when it reconnects, so everything uses the new token from the next request on.

### 2. A late 401 must not delete the new token (`api/client.ts`)

Before, `apiFetch` cleared the stored token on **any** 401 sent with a token. With #422 that becomes a race:

1. a request leaves with the old token (a page reload, a list refresh);
2. the password change commits and `changePassword` stores the new token;
3. the first request comes back 401, because its token is now cancelled;
4. the old code cleared the storage, which deleted the **new** token, and logged the user out.

Now it logs out only if the token that got 401 is still the stored one (`tokenStorage.get() === token`). An old token's 401 just fails that one request. An expired token, or a disabled account, still logs out as before, because then the stored token is the one that failed.

### 3. Why not change the success message

After #422 "other devices were logged out" would be true, but before it would not. The message stays "Your password was changed. Use the new one the next time you log in.", which is true with both backends. Only the code comment in `ChangePasswordModal` was updated.

### 4. How to test

With #422 on `main` (or its branch running locally):
1. Log in as `student1@campus.test` in a normal window **and** in a private window.
2. In the normal window: key button → change `password` to `password2`.
3. Normal window: click around (My reservations, My incidents) → still logged in.
4. Private window: click anything → back to the login page; `password2` works there.
5. Change the password back to `password`.

Before #422 the same steps keep both windows logged in, and nothing breaks.
