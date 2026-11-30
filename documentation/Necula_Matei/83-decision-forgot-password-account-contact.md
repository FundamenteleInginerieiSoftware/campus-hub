# Decision: forgot password, My account page, admin contact (Necula Matei)

**Role:** Member 1, Cloud, Security & Auth
**Date:** 2026-11-30
**Branch / PR:** `docs/decisions-418-features` (docs only, no code)
**See also:** issue #418, `docs/decisions.md` §6 (row of 30 Nov), `79-email-notification-settings.md` (#416), `78-revoke-tokens-on-password-change.md` (#422)

---

## Part 1: In simple terms

After the whole-project review, issue #418 listed four ideas for the app. The team asked Matei to settle open decisions, so on 30 November he decided:

1. **Forgot password: yes.** A student who forgot the password asks for a link by e-mail and sets a new one.
2. **"My account" page: yes.** One page where a student sees their details, edits their name, changes the password and turns e-mails on or off.
3. **Admin writes to a student: yes.** From the desk or the incident queue, an admin sends a student a short message.
4. **Anonymous swap chat: not decided yet.** It stays open.

All three "yes" items must be on the main branch by Sunday 6 December (the day of release `v0.2.0`). The freeze on Monday 7 December does not move. An item nobody finishes in time is dropped.

Who does what:

| Feature | Who |
|---|---|
| Forgot password (#430) | Matei: the server side and the 2 pages. Stefania: the link on the Login page and the 2 routes |
| My account (#431) | Matei: the server side, by Tuesday 1 December. Stefania: the page |
| Admin contact (#432) | Liviu: the server side and the message window. Matei: the button on the desk. Stefania: the button in the incident queue |

Calin has nothing new from this list.

One design choice: the password-reset e-mail is sent directly, not through the normal notification service. That service skips the e-mail when a student turned e-mails off, so a student who opted out could never reset the password. It also pushes a copy to the student's open browser tabs, which would show the reset link on screen.

---

## Part 2: Technical details

### Files

| File | Change |
|---|---|
| `docs/decisions.md` | New row in §6 (Schedule), 2026-11-30, status ✅ (swap chat marked ⏳ in the same row) |
| `docs/whats-left.md` | Matei's section: one row for his parts of #430, #431, #432 |
| `AGENTS.md` §7 | Matei's bullet: decision appended. "Open issues" line: #430, #431, #432 added |
| `documentation/Necula_Matei/README.md`, `02-files-explained.md` | Index row and header mention for this doc |

### Split by module

| Item | Backend | Frontend | Notes |
|---|---|---|---|
| #430 | Matei, `user/` | Matei 2 pages; Stefania Login link + 2 routes | Reset mail bypasses `NotificationService` (opt-out #416 would block it, live push would leak the link) |
| #431 | Matei, `PATCH /api/v1/users/me`, `createdAt` on `GET /users/me`, Tue 1 Dec | Stefania `/account`, builds on her #427 (e-mail switch) and #413 (change password) | Her page waits for Matei's endpoint |
| #432 | Liviu, `notification/`: `POST /api/v1/admin/notifications/users/{userId}` | Liviu `ContactUserModal`; buttons: Matei (desk), Stefania (incident queue) | Both buttons wait for Liviu's modal on `main` |

The endpoint is under `/api/v1/admin/**`, so it is admin-only without a `SecurityConfig` change.

### Testing

Docs only; no build or tests were run for this change.

### Problems

None. Doc numbers 81 and 82 are reserved by other open PRs, so this one uses 83.
