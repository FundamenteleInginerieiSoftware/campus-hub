# Prod keeps the bell inbox (Necula Matei)

**Role:** Member 1, Cloud, Security & Auth
**Date:** 2026-12-04
**Branch / PR:** `feat/notification-ses-inbox-save` (#484)
**See also:** Liviu's saved inbox and bell (#454, Refs #411), `docs/modules/common.md` (notification section), checklist #471 (item 4)

---

## Part 1: In simple terms

Liviu added a notification inbox: the bell in the top bar lists every message you got, even ones you missed. But only the development version of the notification service saved those messages. On AWS, the version that sends e-mail and the live pop-up never wrote to the inbox, so the bell stayed empty.

This change:

1. Makes the AWS version save the message to the inbox first.
2. Does this even if the live pop-up or the e-mail fails later, and even if the user turned e-mails off. E-mail off only stops the e-mail.
3. Saves before the pop-up is sent, because an open bell reloads its list when the pop-up arrives and must already find the new row.
4. Treats a failed save as a warning in the log. The pop-up and the e-mail still go out.

Result: the bell works the same on AWS as on a laptop. This closes item 4 of checklist #471.

## Part 2: Technical details

| File | Change |
|---|---|
| `backend/src/main/java/com/campus/notification/service/SesNotificationService.java` | New constructor field `NotificationInboxService`; `notifyUser` calls `save(userId, subject, body)` first in its own try/catch |
| `backend/src/test/java/com/campus/notification/service/SesNotificationServiceTest.java` | Mock of the inbox service, constructor updated, 4 new tests |

No new files, no API change (so no `api-contract.md` entry), no migration.

**Order inside `notifyUser`** (runs `@Async` on the `campus-ses-` mail executor): inbox save, then live push, then the e-mail opt-out check (`userApi.wantsEmailNotifications`), then SES.

| Decision | Why |
|---|---|
| Save before the push | `frontend/src/live/NotificationBell.tsx` reloads its list when the live toast arrives; the row must already be committed |
| Save before the opt-out check | E-mails off (#408) stops the mail only, not the bell |
| Own try/catch around `save` | A DB error must not drop the push or the mail (same idea as the push already being isolated from SES) |
| No `@Transactional` added here | Liviu's `NotificationInboxService.save` is `REQUIRES_NEW`, so it commits on the background thread, where no caller transaction exists |

**Connects to:** Liviu's `NotificationInboxService` and the `notifications` table (#454); his `LoggingNotificationService` already saved rows in dev, so both profiles now behave the same; `LiveStreams` and the bell component for the push.

**Tests** (`SesNotificationServiceTest`, Mockito, no Spring context):

| Test | Rule |
|---|---|
| `savesTheInboxRowBeforeTheLivePushAndTheMail` | order: inbox, live push, mail |
| `anOptedOutUserStillGetsTheInboxRow` | opt-out blocks SES only |
| `aFailedMailStillSavesTheInboxRow` | SES error does not lose the row |
| `aFailedInboxSaveStillPushesLiveAndSendsTheMail` | save error is logged, not thrown, and push and mail still happen |

Test results: `./gradlew spotlessApply build` BUILD SUCCESSFUL on 4 Dec 2026, 1746 tests, 0 failures (`SesNotificationServiceTest`: 14, of which 4 new).

**Problems and fixes:** none so far. Note for the defense: saving after the push would look fine in tests but could make an open bell miss the new row, which is why the order is asserted with `inOrder`.
