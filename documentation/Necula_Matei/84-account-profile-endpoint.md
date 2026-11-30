# Account profile: PATCH /api/v1/users/me + createdAt (Necula Matei)

**Role:** Member 1, Cloud, Security & Auth
**Date:** 2026-11-30
**Branch / PR:** `feat/user-account-profile` (this PR), refs issue #431
**See also:** `79-email-notification-settings.md` (the pattern copied here), `70-change-password-endpoint.md`, `docs/api-contract.md` §3

---

## Part 1: In simple terms

1. **What was built:** a logged-in user can now change their own full name, and the "who am I" answer now also says when the account was created ("member since").
2. **Why:** Stefania is building one "My account" page (#431) with name, e-mail, role, member since, change password and the e-mail switch. These two things were the only ones the server could not do yet.
3. **Safe by design:** the server takes the account from your login token, never from what the page sends, so nobody can rename someone else. Spaces around the name are removed; an empty name or one longer than 100 letters is refused.
4. **Audit:** a real rename is written in the audit log (old name and new name). Sending the same name again changes nothing and writes nothing.
5. **Left:** Stefania's `/account` page uses the endpoint (contract in `docs/api-contract.md`).

---

## Part 2: Technical details

### Files

| File | Change |
|---|---|
| `user/web/UpdateProfileRequest.java` | **New** record `{fullName}`: `@NotBlank @Size(max = 100)` (= `users.full_name VARCHAR(100)`); compact constructor trims so the rules see the trimmed value (same trick as `RegisterRequest`) |
| `user/web/UserResponse.java` | New field `createdAt` (`LocalDateTime`, whole seconds, already truncated by the `User` constructor) |
| `user/domain/User.java` | `rename(String)`: trims and sets `fullName` |
| `user/service/UserService.java` | `updateMyProfile`: id from `CurrentUser`, row read with `findByIdForUpdate`, audit `USER_PROFILE_UPDATED` (`fullName: old -> new`) only when the name changes |
| `user/web/UserController.java` | `PATCH /api/v1/users/me` with 200/400/401 Swagger docs |
| `docs/api-contract.md` | New PATCH row; `createdAt` in the `UserResponse` examples and the `GET /users/me` row |
| Tests | `UserServiceTest` (+5), `UserControllerTest` (+5), `AuthFlowIT` (+1, and `createdAt` asserted in the existing `/me` test); four existing tests got the fifth `UserResponse` argument |

### Why this way

- **Same pattern as `PATCH /users/me/settings` (#416):** one short `@Transactional` method, row lock (`findByIdForUpdate`) so a password change or admin disable that commits meanwhile is not undone by Hibernate's all-columns UPDATE, audit only on a real change. No extra enabled check inside the service: a disabled user's token is already refused with 401 before the controller (`SecurityConfig`), exactly as for the settings endpoint.
- **No audit for a no-op:** a client that re-sends the same name does not fill the audit log.
- **`createdAt` is not secret:** the user sees their own row only (`GET /users/me` reads the token's id). Register and login also carry it because they share `UserResponse`.
- **Not a Liviu/Calin/Stefania file:** everything is in `user/` (Matei).

### How tested

`SPRING_DATASOURCE_URL=jdbc:postgresql://localhost:5434/campus_test ./gradlew spotlessApply build --no-daemon`: BUILD SUCCESSFUL, 1592 tests, 0 failures (JaCoCo gate and `DemoFlowIT` included). `UserServiceTest` 32, `UserControllerTest` 20, `AuthFlowIT` 7.

### Problems + fixes

- Local PostgreSQL on 5432 was down, so the build ran on a scratch PostgreSQL 18 on port 5434 (`gotchas.md`).
- Adding a record field breaks every `new UserResponse(...)` in tests; fixed in five test classes (expected values use the fixed creation time, not the actual value read back).
