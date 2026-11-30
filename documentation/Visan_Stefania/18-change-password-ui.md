# Change Password Window (Vișan Ștefania)

**Role:** Member 4 (frontend lead)
**Date:** 2026-11-29
**Files:** `frontend/src/components/ChangePasswordModal.tsx` (new), `frontend/src/layout/AppLayout.tsx`, `frontend/src/api/auth.ts`, `frontend/src/api/errorMessages.ts`, `frontend/src/pages/RegisterPage.tsx`, `docs/whats-left.md`, `AGENTS.md`, this folder's README
**PR:** #413 (Closes #380)

---

## Part 1: In simple terms

Until now nobody could change their own password from the app. On AWS this matters most for the first admin, who starts with the password from the server settings. Matei added the backend for it in #379; this PR adds the window.

- A **key button** sits next to **Log out**, at the bottom of the side menu. Students and admins both have it.
- It opens a small window with three fields: current password, new password, and the new password again.
- The window checks two things before sending: the new password has 8 to 72 characters, and both copies are the same.
- The server checks the rest. A wrong current password shows "Your current password is wrong." and **the user stays logged in**. Using the same password again shows "The new password must be different from the current one."
- On success the fields are emptied and a green message says the password was changed. The user stays logged in; the new password is needed at the next login.

---

## Part 2: Technical details

### 1. The request

```ts
export function changePassword(currentPassword: string, newPassword: string) {
  return apiFetch<void>('/api/v1/users/me/password', { method: 'PUT', body: { currentPassword, newPassword } })
}
```

`apiFetch` already returns nothing for `204 No Content`, so `void` is enough.

### 2. Why a wrong current password must not be 401

`apiFetch` treats **any 401 sent with a token** as "the login expired": it deletes the token and goes to the login page. If a wrong current password were 401, a typo would log the user out. In the review of #379 I raised this, and Matei changed the answer to **`400 INVALID_CURRENT_PASSWORD`**. So the window can show the error like any other and keep the user where they are. Nothing in `apiFetch` had to change.

| Answer | What the window does |
|---|---|
| `204` | empties the fields, green "password changed" message, button becomes **Close** |
| `400 INVALID_CURRENT_PASSWORD` | red message, user stays logged in |
| `409 PASSWORD_UNCHANGED` | red message |
| `400 VALIDATION_FAILED` | red message + the field list (only if the browser check was skipped) |

### 3. One password check for Register and Change password

The Register page had its own `passwordProblem` (8 characters at least, at most 72 **bytes**, because BCrypt reads only 72 bytes and "ș" takes 2). It moved to `api/auth.ts` and both pages use it, so the two forms can never disagree. "Same as the current one" is not checked in the browser: only the backend knows the stored password.

### 4. Small UI choices

- **Mounted only while open** (`{passwordOpen && <ChangePasswordModal />}` in `AppLayout`): every opening starts with empty fields, without resetting each `useState` by hand.
- **While sending**, the fields are disabled and the window can't be closed, so a second click can't send the request twice.
- **A `<form>` with `type="submit"`**: Enter in any field sends it, and the browser's password manager recognises the fields (`autoComplete="current-password"` / `"new-password"`).

### 5. Error texts added

`INVALID_CURRENT_PASSWORD` and `PASSWORD_UNCHANGED` in `errorMessages.ts`, plus `RATE_LIMIT_EXCEEDED` (Matei's #388). That one never comes from this window: #388 limits only `POST /auth/login` and `/auth/register`, so the text is for the Login and Register pages, which use the same mapping. The other missing codes listed in #393 come in a later PR.

### 6. How to test

1. Log in as `student1@campus.test` / `password`, click the key button next to Log out.
2. Wrong current password → "Your current password is wrong.", still logged in.
3. Current `password`, new `password` → "The new password must be different from the current one."
4. New password `short` → "At least 8 characters." under the field; two different new passwords → "The two new passwords are not the same."
5. Current `password`, new `password2` twice → green message. Log out, log in with `password2`, then change it back to `password`.
