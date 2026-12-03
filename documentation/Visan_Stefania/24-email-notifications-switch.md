# E-mail Notifications Switch (Vișan Ștefania)

**Role:** Member 4 (frontend lead)
**Date:** 2026-11-30
**Files:** `frontend/src/components/AccountSettingsModal.tsx` (new), `frontend/src/layout/AppLayout.tsx`, `frontend/src/api/auth.ts`, `docs/whats-left.md`, `AGENTS.md`, this folder's README
**PR:** #427 (Closes #408)

---

## Part 1: In simple terms

Matei's #416 lets every user decide whether the app may send them e-mails (on AWS: when a booking is moved or cancelled, when a report is closed). The server part was ready; nobody could use it without a screen.

- A **gear button** now sits next to the key button at the bottom of the side menu, for students and admins.
- It opens **Account settings** with one switch: **E-mail notifications**.
- The switch saves as soon as you click it. If saving fails, it jumps back and a red message says why.
- The small pop-ups inside the app always show, whatever you choose.

---

## Part 2: Technical details

### 1. The requests (`api/auth.ts`)

| Function | Request | Answer |
|---|---|---|
| `fetchMySettings()` | `GET /api/v1/users/me/settings` | `{ emailNotifications: boolean }` (default `true`) |
| `updateMySettings(value)` | `PATCH /api/v1/users/me/settings` with `{ emailNotifications }` | the saved settings |

The user comes from the token, never from the body (AGENTS §5), so there is no id in the URL.

### 2. `AccountSettingsModal`

- **Read on open:** AppLayout mounts the window only while it is open (same as `ChangePasswordModal`), so each opening asks the server for the current value. A spinner shows until it arrives; an `ignore` flag stops a late answer from updating a closed window.
- **Saved at once, put back on error:** the switch moves immediately, then `PATCH` runs. On success the value from the answer is kept; on error the previous value comes back and `ErrorAlert` shows the friendly text for the `code`. With a single setting, a separate **Save** button would only be one more click to forget.
- **No double request:** the switch is disabled while saving, and `toggle` returns early if a save is already running.
- **Not closed mid-save:** like `ChangePasswordModal`, the window ignores close while a `PATCH` is running, so a failed save can still show its error (Matei's review).
- **The user card in the side menu:** a third button (gear, key, log out) left the name about 25px and pushed "Administrator" into the icons. The three buttons now sit in their own tight group (`gap={0}`, `size="sm"`), the card uses `gap="xs"`, and both the name and the role are cut with "..." when they don't fit (Matei's review).

### 3. What local testing can show

Locally the notification adapter is `LoggingNotificationService` (`@Profile("!prod")`), which never e-mails, so the switch changes nothing visible in dev except the stored value. The check is: switch off → F5 → open again → still off. The e-mail side (`SesNotificationService` skipping opted-out users) is Matei's and is covered by his tests in #416; on AWS, an opted-out student still gets the in-app toast but no e-mail.

### 4. How to test

1. Log in as `student1@campus.test` / `password` → gear button next to the key.
2. The switch is **on** (default). Turn it off → no error.
3. Reload the page (F5), open Account settings again → still **off**.
4. Stop the backend, flip the switch → a red error message and the switch goes back.
5. Start the backend again and turn the switch back on.
