# User Admin: Errors in Swagger and Test Coverage (Vișan Ștefania)

**Role:** Member 4 (user admin)
**Date:** 2026-12-04
**Files:** `backend/src/main/java/com/campus/user/admin/AdminUserController.java`, `backend/src/test/java/com/campus/user/admin/AdminUserFlowIT.java`, `docs/status-notes/Visan_Stefania/docs-user-admin-swagger-and-tests.md`, this folder's README
**PR:** #492 (Refs #364, #467) (P2-7 and P2-8)

---

## Part 1: In simple terms

Two small finishing touches on the admin Users endpoints:
- **Swagger now lists every error** each endpoint can answer (for example "you can't disable yourself" or "at least one admin must remain"), like the other admin pages already did. Someone reading the API no longer has to guess.
- **One rule had no test:** searching users by "enabled / disabled". The test was even named after it but never checked it. Now it does, so the whole user-admin package is covered by tests.

Nothing changes in how the app behaves.

---

## Part 2: Technical details

### 1. Swagger (#467 P2-7, #364 §4)

`@ApiResponses` on the five endpoints of `AdminUserController`, with the codes `AdminUserService` really throws and `docs/api-contract.md` already lists:

| Endpoint | 400 | 404 | 409 |
|---|---|---|---|
| `GET /api/v1/admin/users` | `INVALID_PARAMETER` (q over 100, page/size, unknown role or enabled value) | – | – |
| `GET /{id}` | `INVALID_PARAMETER` (text id) | `USER_NOT_FOUND` | – |
| `POST /{id}/disable` | `INVALID_PARAMETER` | `USER_NOT_FOUND` | `CANNOT_MODIFY_SELF`, `LAST_ADMIN_REQUIRED` |
| `POST /{id}/enable` | `INVALID_PARAMETER` | `USER_NOT_FOUND` | – |
| `PUT /{id}/role` | `VALIDATION_FAILED`, `MALFORMED_REQUEST`, `INVALID_PARAMETER` | `USER_NOT_FOUND` | `CANNOT_MODIFY_SELF`, `LAST_ADMIN_REQUIRED` |

401 and 403 are not repeated: Matei's `OpenApiConfig` (#184) adds them to every admin endpoint and gives every 4xx the `ProblemDetail` schema, so these annotations only add the descriptions. The unknown-role case was checked against `GlobalExceptionHandler.handleTypeMismatch` (400 `INVALID_PARAMETER`) and the existing `AdminUserControllerTest`.

### 2. Coverage (#467 P2-8)

JaCoCo on `com.campus.user.admin` (only `*.service` packages are in the 70% gate, so this package was never checked):

| | Before | After |
|---|---|---|
| Lines | 86 / 87 (98.9%) | 87 / 87 (100%) |
| Branches | 38 / 40 | 39 / 40 |

The only missed line was the `enabled` predicate in `AdminUserService.search`: `AdminUserFlowIT.searchFiltersByRoleAndEnabled` only checked the role. Since doc 36 it is two tests, one rule each: `searchFiltersByRole` and `searchFiltersByEnabled`; the second disables the student and checks `enabled=false` (only that student) and `enabled=true` (only the two admins), against PostgreSQL, with assertion messages that name the rule and the method. The last branch left is a blank `q` (`"   "`), which behaves like no `q`; not worth its own test.

## 3. How to test

1. `cd backend`, then `./gradlew spotlessApply build`: pass.
2. `./gradlew test --tests "com.campus.user.admin.*" jacocoTestReport`, open `build/reports/jacoco/test/html/com.campus.user.admin/index.html`: 100% lines.
3. `bootRun`, Swagger UI → **Admin Users** → each endpoint lists its 400/404/409 codes.
