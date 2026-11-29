# E-mail notification setting: GET/PATCH /api/v1/users/me/settings (Necula Matei)

**Role:** Member 1, Cloud, Security & Auth
**Date:** 2026-11-29
**Branch / PR:** `feat/user-email-notification-settings` (#408)
**See also:** `60-ses-live-push.md` (live push before SES), `70-change-password-endpoint.md` (same `/users/me` style), `docs/api-contract.md` §3

---

## Part 1: In simple terms

1. **What was built:** every user can now switch e-mails off. Two logged-in calls: read the setting and change it. New and existing accounts start with e-mails on, so nobody loses anything.
2. **What it changes:** in production, when someone opted out, the app no longer sends them an e-mail (booking moved, cancelled...). The pop-up in the open browser tab still appears.
3. **Only your own account:** the server reads who you are from your token, so nobody can change another person's setting.
4. **Audit:** a change is written in the audit log only when the value really changes.
5. **Locally:** the value is stored, but the development logger (Liviu's) always writes the "e-mail" to the log. Only production (Amazon SES) honours the setting.
6. **Left:** Stefania adds the toggle on her account page (#380).

---

## Part 2: Technical details

### Files

| File | Change |
|---|---|
| `db/migration/V2026_11_29_2210__user_add_email_notifications.sql` | **New.** `ALTER TABLE users ADD COLUMN email_notifications BOOLEAN NOT NULL DEFAULT TRUE` |
| `user/domain/User.java` | Field `emailNotifications` (true in the constructor), `setEmailNotifications` |
| `user/api/UserApi.java` | New `boolean wantsEmailNotifications(Long id)`: false if opted out **or the user is gone**; existing signatures and `UserSummary` untouched |
| `user/service/UserService.java` | `wantsEmailNotifications`, `mySettings`, `updateMySettings` (audit `USER_SETTINGS_CHANGED` only on change) |
| `user/web/UserController.java` | `GET` + `PATCH /api/v1/users/me/settings` with 200/400/401 Swagger docs |
| `user/web/UserSettingsResponse.java`, `UpdateUserSettingsRequest.java` | **New** records; request uses `@NotNull Boolean` |
| `notification/service/SesNotificationService.java` | After the live push, skip SES (DEBUG log) when `wantsEmailNotifications` is false; `notifyUser` signature unchanged |
| Tests | `UserServiceTest` (+6), `UserControllerTest` (+4), `SesNotificationServiceTest` (+2), `UserRepositoryTest` (+1) |

### Decisions

- **Missing user = no e-mail.** Before, a deleted user caused a failed lookup logged as a warning; now `wantsEmailNotifications` answers false and SES is never called. Same outcome (no mail, no exception), one line less noise.
- **Order kept:** live push first (#332), then the opt-in check, then the SES lookup. Opting out never costs the live toast.
- **No caller changes:** Calin's, Stefania's and Liviu's code still calls `notifyUser(userId, subject, body)`.
- **Liviu's `LoggingNotificationService` untouched.** Dev logs everything.

### How tested

`SPRING_DATASOURCE_URL=jdbc:postgresql://localhost:5436/campus_test ./gradlew spotlessApply build --no-daemon`: BUILD SUCCESSFUL, 1540 tests, 0 failures (JaCoCo 70% gate and `DemoFlowIT` included). Migration also run by hand on a database that already held a user: the row got `email_notifications = t`.

### Problems + fixes

None. Expect a trivial merge conflict in `User.java` with the branch that adds `tokens_valid_after`.
