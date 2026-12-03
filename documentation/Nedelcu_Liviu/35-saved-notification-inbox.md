# 35 — Saved Notification Inbox & Header Bell (`NotificationInboxService`, `NotificationBell`)

**Issue:** Refs [#411](https://github.com/FundamenteleInginerieiSoftware/campus-hub/issues/411)  
**Date:** 3 December 2026  
**Author:** Liviu Nedelcu (`@NliviuN`)

---

## Part 1: In Simple Terms

Previously, if a student had no browser tab open when their booking was reassigned, cancelled, promoted from a waitlist, or messaged by an admin, the live SSE toast was missed and they only saw it if e-mail was enabled.

Now every notification sent through `NotificationService` is also stored in a new `notifications` table. Students and admins have a **notification bell** with an unread counter badge that opens their saved history, lets them click an item or click **Mark all read**, and updates live whenever a new SSE toast arrives.

Because `SesNotificationService` belongs to Matei and `AppLayout.tsx` belongs to Stefania, this PR delivers the full backend + `NotificationBell` component cleanly so they only need a 1-line hook each (`notificationInboxService.save(...)` in `SesNotificationService` and `<NotificationBell />` in `AppLayout.tsx`).

---

## Part 2: Technical Details

### 1. Database & Backend (`com.campus.notification`)
- **Flyway Migration (`V2026_12_03_1540__notification_create_notifications.sql`):** Creates `notifications(id, user_id REFERENCES users(id), subject VARCHAR(255), body TEXT, created_at TIMESTAMP, read_at TIMESTAMP)` with `(user_id, created_at DESC, id DESC)` and a partial unread index `(user_id) WHERE read_at IS NULL`.
- **`Notification` (`notification/domain`) & `NotificationRepository` (`notification/repository`):** Plain `Long userId` FK, idempotent `markRead(now)`, paged lookup, unread count, bulk `markAllReadForUser`, and ownership-scoped `findByIdAndUserId`.
- **`NotificationInboxService` (`notification/service`):**
  - `save(userId, subject, body)` runs in `@Transactional(propagation = Propagation.REQUIRES_NEW)` so calls from `afterCommit` hooks or `@Async` threads commit cleanly in their own transaction.
  - Wired into `LoggingNotificationService` (`@Profile("!prod")`) inside a `try/catch` so DB issues never block live toasts.
  - `listMyNotifications`, `countMyUnread`, `markAllMyNotificationsRead`, and `markMyNotificationRead` (returning `404 NOTIFICATION_NOT_FOUND` for missing or other users' items).
- **`NotificationController` (`notification/web`):** `GET /api/v1/notifications/me`, `GET /api/v1/notifications/me/unread-count`, `POST /api/v1/notifications/me/read-all`, `POST /api/v1/notifications/me/{id}/read`.

### 2. Frontend (`frontend/src/`)
- **`frontend/src/api/notifications.ts`:** Added `getMyNotifications`, `getUnreadNotificationCount`, `markAllNotificationsRead`, `markNotificationRead`.
- **`frontend/src/live/NotificationBell.tsx`:** Header bell `ActionIcon` + unread `Indicator` badge + `Popover` inbox list subscribing to `subscribeLive` to bump the badge in real time.

### 3. Tests & Verification
- Added `NotificationInboxServiceTest`, `NotificationControllerTest`, and updated `LoggingNotificationServiceTest`.
- Verified `cd backend && ./gradlew spotlessApply build` (**BUILD SUCCESSFUL**) and `cd frontend && npm run lint && npm run build` (**0 warnings, 0 errors**).
