# Code-quality cleanup of my area (Necula Matei)

**Role:** Member 1, Cloud, Security & Auth
**Date:** 2026-12-04
**Branch / PR:** `refactor/user-code-quality-cleanup` (#486)
**See also:** checklist #471 ("Code-quality audit"), `docs/report/security.md` (history of the bugs the comments used to tell)

---

## Part 1: In simple terms

On 3 December the team read all the code looking for things that are hard to read. This PR fixes the findings in my part (login, security, AWS mail). Nothing the app does has changed.

1. Some comments told a whole bug story. They now say in one short line what was wrong, what the fix is and why it works. The long history already lives in the security report.
2. The rule "a password may be at most 72 bytes" was written out in six places. Now it lives in one small class, and the six places use it.
3. Two spots built the same "user not found" error by hand. They now share one helper.
4. A comment in the settings file described a setting that was not written there. The setting is now written down explicitly (same value Spring already used).
5. A note was added next to the mutation-testing settings: keep the method names in sync with the security class.

Not done on purpose: the desk page keeps its own "today in Bucharest" line. Reusing Calin's helper would need a date library we do not have, or more fragile code.

Result: shorter, easier-to-explain code, same behaviour, build and tests green.

## Part 2: Technical details

| File | Change |
|---|---|
| `backend/src/main/java/com/campus/user/service/PasswordRules.java` (new) | `MAX_BCRYPT_BYTES = 72` and null-safe `fitsBcrypt(String)` |
| `backend/src/test/java/com/campus/user/service/PasswordRulesTest.java` (new) | 4 tests: null, 72 vs 73 ASCII bytes, 36 vs 37 x "ș" |
| `AuthService`, `UserService`, `AdminBootstrap` | Use `PasswordRules.fitsBcrypt`; error codes and messages unchanged |
| `RegisterRequest`, `ChangePasswordRequest`, `ResetPasswordRequest` | `@Size(max = PasswordRules.MAX_BCRYPT_BYTES)` |
| `UserService` | Fix comments shortened (row-lock reason said once, on `findCurrentUser`); `getById` and `me()` reuse `userNotFound(id)` |
| `config/SecurityConfig` | Shorter comments on `ignoreTokenOnAuthPaths`, `activeUserFromToken`, `tokenVersion`, `userId` |
| `config/AuthRateLimitFilter` | 3-line summary on `clientOf`; shorter `fromOurCloudFront` / `networkOf` |
| `notification/service/SesNotificationService` | One sentence per fact; private `buildRequest` extracted |
| `application.yml` | The old problemdetails comment now sits on `spring.mvc.problemdetails.enabled: false` (Boot's default, so no change; #52) |
| `build.gradle` | PIT `excludedMethods`: note to keep in sync with `SecurityConfig` method names |
| `frontend/src/api/projects.ts`, `pages/ForgotPasswordPage.tsx`, `pages/ResetPasswordPage.tsx` | Comments only: Stefania's `errorMessages.ts` already has generic texts for my codes (`PROJECT_NOT_FOUND`, `PROJECT_COMPONENT_UNAVAILABLE`, `RATE_LIMIT_EXCEEDED`, `INVALID_RESET_TOKEN`); these pages keep their more specific texts, and the comments no longer say the shared file lacks them |

Why `public static final int`: an annotation attribute such as `@Size(max = ...)` only accepts a compile-time constant, so the web records can share the number with the services.

**Links to teammates:** no change in their modules or APIs. `PasswordRules` lives in my `user/service`; the request records are mine too. No API change, so no `api-contract.md` entry; no migration.

**Tested** (4 Dec 2026): backend `./gradlew spotlessApply build` BUILD SUCCESSFUL; frontend `npm run lint` and `npm run build` pass (frontend: comments only).

**Skipped on purpose:** `todayInBucharest` in `ReservationsDeskPage` stays. dayjs is not a dependency, and `nowInBucharest()` from Calin would need a manual pad-and-join, longer than the one-line `Intl` formatter.

**Still open from the audit**

| Item | Who / when |
|---|---|
| Enum `Endpoint` in the rate limiter, `apiChain` rules method, `MyAccountService` split, `ProjectLibrary.readProject` rethrow, desk modals into `ReservationsDeskParts`, shared `ItHttp` login helper | After the defense |
