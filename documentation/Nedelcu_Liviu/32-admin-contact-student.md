# 32 — Admin Contacts a Student (`POST /api/v1/admin/notifications/users/{userId}` & `ContactUserModal`)

**Issue:** Refs [#432](https://github.com/FundamenteleInginerieiSoftware/campus-hub/issues/432)  
**Date:** 3 December 2026  
**Author:** Liviu Nedelcu (`@NliviuN`)

---

## Part 1: In Simple Terms

Administrators can now send a direct message (subject + body) to any student — for example about a late equipment return, a question on a damage report, or a moved booking.

The message is delivered through the existing notification pipeline: the student immediately sees a live in-app toast if they have a tab open, and in production they also receive an e-mail via AWS SES (unless they switched e-mail notifications off in their account settings). Every message sent by an admin is recorded in the audit log (`ADMIN_MESSAGE_SENT`).

This PR delivers the backend endpoint and the shared `ContactUserModal` component so Matei (Reservations desk) and Stefania (Admin incident queue) can wire their **Contact** buttons directly to it.

---

## Part 2: Technical Details

### 1. Backend (`com.campus.notification`)
- **`AdminMessageRequest`** (`notification/web`): record validating `@NotBlank @Size(max = 150) subject` and `@NotBlank @Size(max = 2000) body`.
- **`AdminNotificationService`** (`notification/service`):
  - `@Transactional` `sendMessageToUser(Long userId, String subject, String body)`.
  - Calls `userApi.getById(userId)` (throws `404 USER_NOT_FOUND` for unknown users — no dependency on `reservation` or `incident`, preserving the acyclic module DAG).
  - Records `auditService.record(currentUser.id(), "ADMIN_MESSAGE_SENT", "USER", recipient.id(), "Subject: " + trimmedSubject)`.
  - Defers `notificationService.notifyUser(recipient.id(), trimmedSubject, trimmedBody)` via `TransactionSynchronization.afterCommit()` (falling back to direct invocation when no Spring transaction is active in unit tests) so a rolled-back transaction never fires a phantom notification.
- **`AdminNotificationController`** (`notification/web`):
  - `POST /api/v1/admin/notifications/users/{userId}` → `204 No Content`.
  - Under `/api/v1/admin/**`, automatically restricted to `ROLE_ADMIN` by Matei's `SecurityConfig`.

### 2. Frontend (`frontend/src/`)
- **`frontend/src/api/notifications.ts`**: `sendAdminMessage(userId, { subject, body })` + shared `MAX_SUBJECT_LENGTH` (150) and `MAX_BODY_LENGTH` (2000) constants.
- **`frontend/src/components/ContactUserModal.tsx`**: shared Mantine modal accepting `{ userId, recipientLabel?, initialSubject?, opened?, onClose, onSent? }`. Supports both conditional mounting (`{target && <ContactUserModal ... />}`) and `opened` toggling, with character counters, client-side validation, `ErrorAlert`, and submit-locked close guards.
- **`frontend/src/pages/AdminAuditLogPage.tsx`**: added `ADMIN_MESSAGE_SENT` under the **Notifications** action filter group.

### 3. Tests & Verification
- **`AdminNotificationServiceTest`**: happy path (trim + audit + notify), unknown user (`404 USER_NOT_FOUND`, no audit/notify), active-transaction `afterCommit` deferral, and delivery-failure resilience.
- **`AdminNotificationControllerTest`** (`@WebMvcTest` + `SecurityConfig`): `401`, `403` (STUDENT), `204` (ADMIN), `400 VALIDATION_FAILED` (blank & over-length), and `404 USER_NOT_FOUND`.
- Verified `./gradlew spotlessApply build` (all backend + ArchUnit tests green) and `npm run lint && npm run build` (0 warnings, 0 errors).
