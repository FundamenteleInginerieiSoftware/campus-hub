# Non-blocking bell inbox and live push in prod notifications (Necula Matei)

**Role:** Member 1, Cloud, Security & Auth
**Date:** 2026-12-05
**Branch / PR:** `fix/notification-ses-nonblocking-inbox`
**See also:** `60-ses-live-push.md` (live SSE push in prod), `68-audit-platform-fixes.md` (`campus-ses-` pool), `79-email-notification-settings.md` (e-mail opt-out), `93-ses-inbox-save.md` (bell inbox save in prod)

---

## Part 1: In simple terms

In production on AWS, one notification does three things:

1. Saves a row in the bell inbox so the user can read it later.
2. Sends a live pop-up to any browser tab the user has open right now.
3. Sends an e-mail through Amazon SES (unless the user turned e-mails off).

**What was wrong.** All three steps ran together inside the e-mail worker pool, which has 8 workers and waits up to 20 seconds when Amazon SES is slow or hangs. If 8 e-mails were slow at the same time, every new notification had to wait in line behind them before its bell row was saved or its live pop-up appeared — even for users who had turned e-mails off completely.

**What I changed.** I split the e-mail sending into its own small helper (`SesEmailSender`). Now `SesNotificationService` saves the bell row and triggers the live pop-up right away — the same way Liviu's development adapter already works — and only hands the e-mail check and Amazon SES call to the 8-worker `campus-ses-` pool.

**Result.** Slow or hanging e-mails can still wait up to 20 seconds on the e-mail pool, but the bell inbox and live pop-ups stay immediate for everyone, including opted-out users.

---

## Part 2: Technical details

### Files changed

| File | Change |
|---|---|
| `backend/src/main/java/com/campus/notification/service/SesNotificationService.java` | Removed `@Async(AsyncConfig.MAIL_EXECUTOR)` and SES/user-lookup fields; `notifyUser` now saves the inbox row (`NotificationInboxService.save`), triggers the live push (`LiveStreams.send`) in its own try/catch, and delegates e-mail delivery to `SesEmailSender.sendIfOptedIn` |
| `backend/src/main/java/com/campus/notification/service/SesEmailSender.java` (new) | Package-private `@Component @Profile("prod")` holding `SesV2Client`, `UserApi`, and `app.mail.from`; `@Async(AsyncConfig.MAIL_EXECUTOR)` `sendIfOptedIn` checks opt-out, looks up the address, sends the UTF-8 SES e-mail, and catches/logs any `RuntimeException` |
| `backend/src/test/java/com/campus/notification/service/SesNotificationServiceTest.java` | Constructs `SesNotificationService` with `SesEmailSender`; `notifyUserRunsOnDedicatedMailExecutor` replaced by `onlyEmailSendRunsOnDedicatedMailExecutor` (asserts no `@Async` on `notifyUser`, and `@Async(AsyncConfig.MAIL_EXECUTOR)` on `SesEmailSender.sendIfOptedIn`) |
| `backend/src/test/java/com/campus/config/ProdProfileStartupTest.java` | Checks `AopUtils.isAopProxy(applicationContext.getBean("sesEmailSender"))` instead of `notifications`, proving Spring proxies the async e-mail sender in prod |

No API change (so no `docs/api-contract.md` update), no Flyway migration, and no change to the `NotificationService` interface.

### Why the old `@Async(MAIL_EXECUTOR)` placement blocked inbox and live push

In #366 (`68-audit-platform-fixes.md`), `SesNotificationService.notifyUser` moved onto the dedicated 8-thread `mailTaskExecutor` (`campus-ses-`) so slow SES calls (`AwsConfig` sets `apiCallTimeout = 20 s`) could not starve `campus-async-`. When live pushes (#332) and bell inbox saves (#484) were added inside `notifyUser`, they inherited that same `@Async(AsyncConfig.MAIL_EXECUTOR)` annotation:

| Before | After |
|---|---|
| Entire `notifyUser` queued on `campus-ses-` (8 threads, unbounded queue) | `notifyUser` runs directly, matching Liviu's `LoggingNotificationService` |
| 8 slow/hanging SES calls (up to 20 s each) blocked inbox saves and `LiveStreams.send` for all subsequent notifications | `notificationInboxService.save` (`REQUIRES_NEW`) and `liveStreams.send` (`@Async` on `campus-async-`) run immediately |
| Opted-out users (`email_notifications = false`) still waited behind slow SES calls just to get their inbox row and live toast | Opted-out users get their inbox row and live toast immediately; only `sendIfOptedIn` queues on `campus-ses-` |

### Why a separate Spring bean (`SesEmailSender`)

Spring's `@Async` works through an AOP proxy. Putting `@Async(AsyncConfig.MAIL_EXECUTOR)` on a helper method inside `SesNotificationService` and calling `this.sendIfOptedIn(...)` would bypass the proxy (self-invocation) and run SES synchronously on the caller's thread. Splitting out a package-private `@Component @Profile("prod")` bean `SesEmailSender` ensures the call crosses the proxy onto `campus-ses-`, while keeping `SesEmailSender` internal to `com.campus.notification.service`.

Execution path of `SesNotificationService.notifyUser(userId, subject, body)`:

1. `notificationInboxService.save(userId, subject, body)` — runs in its own `REQUIRES_NEW` transaction and own `try/catch`; saved before the live push so an open `NotificationBell` popover that reloads on the toast already sees the new row.
2. `liveStreams.send(userId, LiveEvent.notification(subject, body, now))` — whole-second timestamp from the shared `Clock`; runs `@Async` on `campus-async-` and is isolated in its own `try/catch`.
3. `emailSender.sendIfOptedIn(userId, subject, body)` — handed to Spring's `SesEmailSender` proxy (`@Async(AsyncConfig.MAIL_EXECUTOR)` on `campus-ses-`). Inside its own `try/catch`, it checks `userApi.wantsEmailNotifications(userId)`, resolves `userApi.getById(userId).email()`, and calls `ses.sendEmail(...)`.

### Connections to teammates' modules

| Teammate / module | Link |
|---|---|
| Liviu, `NotificationInboxService` (`notification/service`) | Saves the bell inbox row in `REQUIRES_NEW`; prod now calls it immediately just like Liviu's `LoggingNotificationService` (`!prod`) |
| Liviu, `LiveStreams` (`notification/service`) | `@Async` SSE broadcast on `campus-async-`; no longer queued behind `campus-ses-` |
| Liviu, `AdminNotificationService` (`notification/service`) | Direct admin messages call `NotificationService.notifyUser` and get the same non-blocking behaviour in prod |
| Calin, `ReassignmentService`, `ReservationService`, `ReservationLifecycleService`, `HoldService`, `TransferService`, `WaitlistService` (`reassignment/`, `reservation/`) | All call `NotificationService.notifyUser` unchanged; inbox save + SSE hand-off are fast, and slow SES stays isolated on `campus-ses-` |
| Calin, `Clock` (`common/time`) | Shared Europe/Bucharest clock used to build whole-second `LiveEvent` timestamps |
| Stefania, `IncidentService` (`incident/service`) | Incident notifications via `NotificationService.notifyUser` benefit from the same isolation |
| Matei, `AsyncConfig`, `AwsConfig`, `UserApi` | `MAIL_EXECUTOR` (`campus-ses-`, 8 threads), 20 s SES timeout, and `wantsEmailNotifications` / `getById` |

### How tested

- **Unit tests (`SesNotificationServiceTest`, 14 Mockito tests):**
  - `onlyEmailSendRunsOnDedicatedMailExecutor`: asserts `SesNotificationService.notifyUser` has **no** `@Async` annotation, and `SesEmailSender.sendIfOptedIn` has `@Async(AsyncConfig.MAIL_EXECUTOR)`.
  - Remaining 13 tests cover SES request fields, whole-second `LiveEvent.at` truncation, strict `inOrder` (inbox save → live push → SES), opted-out and missing users skipping SES while keeping inbox + live push, and exception isolation for inbox save, live push, and SES failures.
- **Prod-profile integration test (`ProdProfileStartupTest`):**
  - `prodUsesTheAwsAdapters`: starts the Spring context with `@ActiveProfiles("prod")`, checks `SesNotificationService` is wired as `NotificationService`, and verifies `AopUtils.isAopProxy(applicationContext.getBean("sesEmailSender"))` is true.
  - `slowMailPoolDoesNotStarveDefaultAsyncPool`: saturates all 8 `campus-ses-` workers and verifies `campus-async-` still executes immediately.
- **Commands:** `cd backend && ./gradlew test --tests SesNotificationServiceTest --tests ProdProfileStartupTest` and full `cd backend && ./gradlew spotlessApply build`.

### Problems and fixes

- **Spring `@Async` self-invocation trap:** moving `@Async` to a private/package method on `SesNotificationService` would silently run SES synchronously; keeping `SesEmailSender` as a separate `@Component` bean and asserting `AopUtils.isAopProxy` on it in `ProdProfileStartupTest` guards against regression.
