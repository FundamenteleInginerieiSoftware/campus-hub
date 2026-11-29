# The Reporter Hears How the Report Ended (Vișan Ștefania)

**Role:** Member 4 (incidents)
**Date:** 2026-11-30
**Files:** `backend/src/main/java/com/campus/incident/service/IncidentService.java`, `IncidentServiceTest`, `docs/api-contract.md`, `docs/modules/incident.md`, `docs/whats-left.md`, `AGENTS.md`, this folder's README
**PR:** #420 (Closes #395)

---

## Part 1: In simple terms

Until now a student who reported a broken device never heard back. They had to open My incidents to see whether an admin had fixed it. Now, as soon as an admin marks the report **resolved** or **rejected**, the student gets a notification:

- in the app, as a small pop-up in the corner (the live notifications Liviu built), on any page they have open;
- on AWS, also as an e-mail, unless they turned e-mails off in their settings (Matei's #416).

The message says the report number, how it ended, and the admin's note if there is one, for example: "Your problem report #12 was resolved. The problem was fixed. Admin note: replaced the probe."

The message is sent only once the change is really saved. If an admin closes a report they wrote themselves (for example from the reservations desk), nobody is notified, because they already know.

---

## Part 2: Technical details

### 1. Where it happens

`resolveIncident` and `rejectIncident` call `notifyReporterAfterCommit(report, adminId, outcome, explanation)` right after the audit entry. `NotificationService` comes from `notification.api`, which the incident module may use (AGENTS §5). Its two versions are chosen by profile: `LoggingNotificationService` (dev, live toast) and `SesNotificationService` (prod, live toast + e-mail).

| Case | Sent? | Why |
|---|---|---|
| resolve / reject of someone else's report | yes, once, after the commit | closes the loop for the student |
| the transaction rolls back | no | Spring calls `afterCommit` only after a successful commit |
| repeated resolve / reject (already in that state) | no | the method returns early, before the notification |
| the admin closing it is the reporter | no | they already know |
| `notifyUser` throws (SES down) | no, only a warning in the log | the change is already committed; a 500 now would make the admin retry something that already worked |

### 2. Why after the commit

The same rule as the photo cleanup (`cleanUpFilesAfterTransaction`) and Calin's `notifyUserAfterCommit` in the reservation module: anything that leaves the database (a file, an e-mail, a toast) waits for the commit. If the notification went out inside the transaction and the commit then failed, the student would read "fixed" for a report that is still open. Outside a transaction (unit tests without Spring) it is sent at once.

### 3. Tests (`IncidentServiceTest.NotifyReporter`)

- resolve: subject `Your problem report #1 was resolved`, body with the trimmed admin note;
- reject without a note: no "Admin note:" part;
- repeated resolve and an admin closing their own report: nothing sent;
- inside a transaction: nothing before the commit, one message after `afterCommit`, none when it is skipped (rollback);
- a throwing `notifyUser` still returns the resolved incident.

### 4. How to test by hand

1. Start the backend and frontend, open two browsers: `student1@campus.test` and `admin@campus.test` (password `password`).
2. As the student: My incidents → Report a problem (any asset, LOW).
3. As the admin: Incident queue → open it → Resolve with a note.
4. The student's tab shows a toast "Your problem report #N was resolved", with the note.
