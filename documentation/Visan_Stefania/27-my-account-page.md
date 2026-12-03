# The My Account Page (Vișan Ștefania)

**Role:** Member 4 (frontend lead)
**Date:** 2026-12-03
**Files:** `frontend/src/pages/AccountPage.tsx`, `frontend/src/components/ChangePasswordForm.tsx`, `frontend/src/components/EmailNotificationsSwitch.tsx`, `frontend/src/layout/AppLayout.tsx`, `frontend/src/layout/navigation.ts`, `frontend/src/App.tsx`, `frontend/src/api/auth.ts`, `frontend/src/auth/AuthProvider.tsx`, `frontend/src/auth/useAuth.ts`, `docs/whats-left.md`, `AGENTS.md`, this folder's README
**PR:** #441 (Closes #431)

---

## Part 1: In simple terms

Until now, the account things were hidden behind small icons in the corner of the side menu: a key for the password, a gear for e-mails. There was no place to see your own details or fix a typo in your name.

Now there is one **My account** page. You open it by clicking your name at the bottom of the side menu.

- **At the top:** a profile header with your initials, your name, your role, your e-mail and the day you joined;
- **Profile:** change your name (Save and Cancel appear only after you type);
- **Notifications:** the same e-mail switch as before;
- **Security:** a **Change password** button; the form opens only when you press it.

The side menu card now has only your name and the Log out button, so the name no longer gets squeezed.

---

## Part 2: Technical details

### 1. Who did what (#431)

| Part | Who | PR |
|---|---|---|
| `PATCH /api/v1/users/me` (`fullName`) and `createdAt` in `UserResponse` | Matei | #436 |
| The `/account` page, the menu card, the two windows turned into page sections | Stefania | this PR |

### 2. What changed

| File | Change |
|---|---|
| `pages/AccountPage.tsx` (new) | Profile header (avatar, name, role badge, e-mail, member since), then two columns on a wide screen (one on a phone): Profile + Notifications on the left, Security on the right |
| `components/ChangePasswordForm.tsx` | The form of `ChangePasswordModal` (#380, #425) without the window, plus **Cancel**; the page opens it from a button and closes it after a successful change; the modal file is deleted |
| `components/EmailNotificationsSwitch.tsx` | The switch of `AccountSettingsModal` (#408) without the window; the modal file is deleted |
| `layout/AppLayout.tsx` | The user card is a link to `/account` (tooltip "My account"), showing name and role; only **Log out** stays beside it. Key and gear buttons removed |
| `App.tsx`, `navigation.ts` | Route `account` inside the logged-in layout; top-bar title "My account" |
| `api/auth.ts` | `updateMyName(fullName)`; `createdAt?` on `User` |
| `auth/AuthProvider.tsx`, `useAuth.ts` | `updateUser(user)`: after saving, the new name shows in the side menu without a reload |

### 3. Decisions

- **One page instead of windows.** The issue asked to merge the two windows. A page has a real address (`/account`) that can be linked, and the menu card needs a single button.
- **Name saved with a button, the e-mail switch at once.** A name is typed letter by letter, so saving on every key would send many requests; the switch is one click. **Save name** and **Cancel** appear only after a change, so an untouched form has no greyed-out button.
- **Password form closed by default.** The password is changed rarely; three empty fields on every visit took half the page. After a successful change the form closes and a green notice says you stay logged in here.
- **First version reworked after a look in the browser:** a single column of three plain cards read like a long form, not a profile.
- **Same checks as the backend:** the name is trimmed, 1 to 100 characters. The backend checks again (`400 VALIDATION_FAILED`).
- **"Member since" uses only the date part** of `createdAt` (campus time, no offset), so a browser in another time zone can't show the day before.
- **`updateUser` instead of fetching `/users/me` again:** the `PATCH` already answers with the updated user.

### 4. How to test

1. `cd frontend`, then `npm run lint && npx tsc -b && npm run build`.
2. Backend (`bootRun`) + `npm run dev`, log in as `student1@campus.test` / `password`.
3. Click the name card at the bottom of the side menu → `/account`, title "My account".
4. The header shows initials, name, "Student", e-mail and the member-since date. Type in the name field → **Cancel** and **Save name** appear; **Save name** → green notice, and the header and side menu show the new name at once. F5 → still the new name.
5. Clear the name → **Save name** → "Enter your name."
6. Security → **Change password** opens the form; **Cancel** closes it. Wrong current password → "Your current password is wrong."; a correct change → the form closes, green notice, still logged in (#425).
7. Notifications: flip the switch, F5 → it kept its position.
8. As `admin@campus.test`: "Administrator" badge; the side menu card shows the name and the role with no overlap.
9. Phone width (375 px): one column, no sideways scroll.
