# API contract

The single source of truth for the REST API: conventions, security rules, auth, error format and every error `code`.
**Update this file in the same PR as any API change.** Stefania's frontend types and messages are built from it.

Status: **current (2026-12-05)**. Sections 1–4 are Matei's; the error format (§4) matches Liviu's `GlobalExceptionHandler`. Module owners keep their endpoints current in §6.

---

## 1. Conventions

| Rule | Example |
|---|---|
| Base path `/api/v1`, plural nouns | `GET /api/v1/assets` |
| Admin-only endpoints under `/api/v1/admin/**` | `POST /api/v1/admin/assets` (security protects the prefix, see §2) |
| State changes are sub-resources | `POST /api/v1/reservations/{id}/cancel` |
| JSON in camelCase, numeric IDs | `{"assetId": 12}` |
| Date-times: ISO-8601 **campus local time, no offset** (Europe/Bucharest) | `"2026-11-03T14:00:00"`. The frontend sends `dayjs(d).format('YYYY-MM-DDTHH:mm:ss')`, **never** `toISOString()` (that converts to UTC with a `Z`) |
| Lists are paginated | `?page=0&size=20&sort=name,asc` (`size` ≤ 100, sort fields are whitelisted per endpoint) |
| Paginated response | `PageResponse<T>`: `{ "content": [...], "page": 0, "size": 20, "totalElements": 57, "totalPages": 3 }` |
| Other people's resources | **404**, not 403, so IDs of others are not revealed |
| The current user | always from the JWT (`CurrentUser.id()`), **never** from the request body |

**Status codes:** `200` OK · `201` created (+ body) · `204` no content · `400` validation / malformed request · `401` not logged in or token invalid/expired · `403` logged in but not allowed · `404` not found · `409` conflict, invalid state transition, limit reached · `413` upload too large · `429` too many requests · `500` unexpected (generic message only).

---

## 2. Security rules

Checked top to bottom in `SecurityConfig`; the **first match wins**. "Refused" says what a caller gets when the rule says no: **401** = no token or a rejected token, **403** = valid token but not allowed. Every refusal is a `ProblemDetail` (§4) with the `code` shown.

| # | Path | Access | Refused |
|---|---|---|---|
| 1 | `/api/v1/auth/**` (ping, register, login, forgot/reset password) | public; the `Authorization` header is **not read** here, so an old or broken token never blocks login (#116) | – |
| 2 | `/actuator/health/**`, `/v3/api-docs/**`, `/swagger-ui/**`, `/swagger-ui.html` | public (health check, Swagger UI) | – |
| 3 | `/error` | public: Spring forwards failures here; protecting it would turn a 404 into a 401 | – |
| 4 | `/api/v1/admin/**` | role `ADMIN`. Must stay above rule 6, or rule 6 would let students in | `401 UNAUTHORIZED` · student: `403 FORBIDDEN` |
| 5 | `GET /api/v1/calendar/*` (Calin's `.ics` calendar feed) | public (`permitAll`): the 256-bit secret token in the path is the credential, because calendar apps cannot send our JWT header; the `Authorization` header is **not read** on `/api/v1/calendar/**`. Other HTTP methods fall through to rule 6 | – |
| 6 | `/api/v1/**` | any logged-in, active user (`STUDENT` or `ADMIN`) | `401 UNAUTHORIZED` |
| 7 | `/api/**`, `/actuator/**` (other API versions, every actuator endpoint except health) | denied, even for an admin. Must stay above rule 8 | `401 UNAUTHORIZED` · with a token: `403 FORBIDDEN` |
| 8 | `GET /**` and `HEAD /**` | public: the React app served by `SpaConfig` in prod (ADR-002: `index.html`, JS files, page routes like `/reservations`). It holds no data; all data comes from `/api` | – |
| 9 | anything else (e.g. `POST /something-else`) | denied: a path nobody listed fails closed | `401 UNAUTHORIZED` · with a token: `403 FORBIDDEN` |

Checks that run **before** the rules above (the token checks only when a token is sent, on every path except `/api/v1/auth/**` and `/api/v1/calendar/**`):

| Check | Result |
|---|---|
| Firewall: the URL contains `;`, `..` or an encoded `/` (e.g. `/api/v1/auth/ping;x=1`) | `400 REQUEST_REJECTED` (#118) |
| Auth rate limit: too many failed (or too many in all) `POST /api/v1/auth/login` or `PUT /api/v1/users/me/password` (#422), or too many `POST /api/v1/auth/register`, `POST /api/v1/auth/forgot-password` or `POST /api/v1/auth/reset-password` (#430) from one client IP (`AuthRateLimitFilter`, limits in §3) | `429 RATE_LIMIT_EXCEEDED` with a `Retry-After` header (seconds); `GET /api/v1/auth/ping` and other paths are not limited |
| Token signature wrong, token expired or not a JWT | `401 UNAUTHORIZED` |
| Token `sub` missing or not a number | `401 UNAUTHORIZED` (#158; was a 500) |
| Token valid, but the account is disabled or deleted | `401 UNAUTHORIZED` on the next request: the account is looked up on every request (`UserApi.findActiveRole`, #117) |
| Token issued before the user's last password change (its `ver` claim is not the account's current `users.token_version`) | `401 UNAUTHORIZED` (#422): checked in the same per-request lookup (`UserApi.findActiveRoleForTokenVersion`). A token without `ver` counts as version 0, so tokens from before this check work until the first change. Disabling an account also raises `token_version` (#509), so a token issued before the disable stays dead even if an admin enables the account again; the disable also ends every unused forgot-password link of the user |
| Role | read from the **database** on every request, not from the token's `roles` claim, so a role change counts at once (#117) |
| Account disabled while a request is already running | the next request with the token gets `401 UNAUTHORIZED`. The request in flight can get `403 USER_DISABLED` from the booking paths that re-check the account (Calin's #310: bundle booking incl. Projects "Reserve all", confirm hold, accept transfer). `findActiveRole` reads the row fresh, so the re-check sees the change (#312) |

- The API is **stateless**: no session, no cookies, every request carries `Authorization: Bearer <token>`. CSRF protection is off for that reason.
- Frontend and API share one origin (Vite proxy in dev, CloudFront in prod), so **no CORS**.
- Ownership checks (a student sees/changes only their own reservations and incidents) are done in each module's **service**, not here.

---

## 3. Authentication (JWT)

### Endpoints

| Method & path | Access | Request | Response |
|---|---|---|---|
| `GET /api/v1/auth/ping` | public | – | `200 {"message":"pong"}` |
| `POST /api/v1/auth/register` | public | `{"email","password","fullName"}` | `201` + `UserResponse`. Always creates a **`STUDENT`**; admins can never self-register |
| `POST /api/v1/auth/login` | public | `{"email","password"}` | `200` + `LoginResponse` |
| `GET /api/v1/users/me` | logged in | – | `200` + `UserResponse` (with `createdAt`, "member since") of the token's user (`401 UNAUTHORIZED` without a token, or if the account was disabled or deleted: the token check runs before the controller since #128) |
| `PATCH /api/v1/users/me` | logged in | `{"fullName": "Ana Popescu"}` | `200` + the updated `UserResponse`. The name is trimmed; missing, `null`, blank or longer than 100 characters → `400 VALIDATION_FAILED`. The user id comes from the token, never the body. Audit row `USER_PROFILE_UPDATED` (entity `USER`, details `fullName: old -> new`) only when the name really changes. `401 UNAUTHORIZED` without a token. Used by the `/account` page (#431) |
| `PUT /api/v1/users/me/password` | logged in | `{"currentPassword","newPassword"}` | `200` + `LoginResponse` with a **fresh token** (#422; was `204` in #379) (+ audit row `USER_PASSWORD_CHANGED`, entity `USER`). It also ends every unused forgot-password link of the user (#430). Every token issued before the change (older `ver`), including the one that sent this request, now gets `401 UNAUTHORIZED`; a concurrent second change with the same current password gets `400 INVALID_CURRENT_PASSWORD`, an account disabled while the change runs gets `401 UNAUTHORIZED`, and more than 10 wrong current passwords (or 60 attempts) per minute from one IP get `429 RATE_LIMIT_EXCEEDED` + `Retry-After`; so **the frontend must store the returned `accessToken` the same way login does** (`tokenStorage.set(response.accessToken)` from `frontend/src/api/client.ts`, as `AuthProvider.login` does) or its next request is 401 and the user is sent back to the login page. Wrong current password → `400 INVALID_CURRENT_PASSWORD` (400, not 401: the frontend logs out on any 401); same password → `409 PASSWORD_UNCHANGED`; invalid new password (not 8–72 chars or > 72 UTF-8 bytes) → `400 VALIDATION_FAILED` |
| `GET /api/v1/users/me/settings` | logged in | – | `200 {"emailNotifications": true}` (default `true`). `401 UNAUTHORIZED` without a token |
| `PATCH /api/v1/users/me/settings` | logged in | `{"emailNotifications": false}` | `200 {"emailNotifications": false}`. Field missing or `null` → `400 VALIDATION_FAILED`; not a boolean (e.g. `"yes"`) → `400 MALFORMED_REQUEST`. Audit row `USER_SETTINGS_CHANGED` (entity `USER`, details `emailNotifications=false`) only when the value really changes. Only prod (SES) honours it: with `false` no e-mail is sent, live toasts still arrive; locally the value is stored but Liviu's logger ignores it |
| `POST /api/v1/auth/forgot-password` | public | `{"email"}` | **Always `204`**, empty body, whether the e-mail has an account, is disabled or unknown (no enumeration). For an enabled account: older unused links are ended, a new single-use link `<app.public-url>/reset-password?token=<43 base64url chars>` valid **30 min** is e-mailed **after the commit** (prod: SES, not `NotificationService`, so the #416 opt-out doesn't block it; dev: the backend log line `Password reset link for ...`), audit row `USER_PASSWORD_RESET_REQUESTED` (entity `USER`, no actor). At most 1 link a minute and 5 an hour per account (more requests still get `204`, no mail). Malformed e-mail → `400 VALIDATION_FAILED`; more than 20 requests per 15 min from one IP → `429 RATE_LIMIT_EXCEEDED` + `Retry-After` (#430) |
| `POST /api/v1/auth/reset-password` | public | `{"token","newPassword"}` | `204` (no token in the answer: the user logs in). Sets the password, raises `token_version` (every older login token gets `401`, #422), ends the link and every other unused link of the user, audit row `USER_PASSWORD_RESET` (actor = the user). Unknown, expired, already used link, or a disabled account → the **same** `400 INVALID_RESET_TOKEN`; new password not 8–72 chars or > 72 UTF-8 bytes → `400 VALIDATION_FAILED` (the link stays usable); two resets with the same link at once → one `204`, one `400`; more than 10 attempts per 15 min from one IP → `429 RATE_LIMIT_EXCEEDED` + `Retry-After` (#430) |

```json
// LoginResponse
{
  "accessToken": "eyJhbGciOiJIUzI1NiJ9...",
  "expiresIn": 28800,
  "user": { "id": 1, "email": "student1@campus.test", "fullName": "Student One", "role": "STUDENT", "createdAt": "2026-11-02T09:00:00" }
}
// UserResponse (createdAt = member since, whole seconds, campus time)
{ "id": 1, "email": "student1@campus.test", "fullName": "Student One", "role": "STUDENT", "createdAt": "2026-11-02T09:00:00" }
```

### Rules

| Rule | Value |
|---|---|
| Email | trimmed, stored lowercase, unique → `409 EMAIL_TAKEN` |
| Password | 8–72 characters **and** at most 72 bytes (BCrypt's limit; "ș" counts as 2) → else `400 VALIDATION_FAILED` |
| Full name | 1–100 characters |
| Wrong email **or** wrong password | the **same** `401 INVALID_CREDENTIALS`, so nobody can test which emails exist |
| Disabled user | `401 INVALID_CREDENTIALS` as well |
| Token | HS256-signed JWT, lifetime **8 h**, no refresh token (known limitation, documented in the report) |
| Expired/invalid token | `401 UNAUTHORIZED`: the frontend clears the token and redirects to the login page |
| Account disabled or deleted after login | `401 UNAUTHORIZED` on the next request: every request checks the account (#117) |
| Rate limit (per client IP, sliding window, in memory) | `POST /api/v1/auth/login`: max **10 failed attempts (401) in any 1 min** (a successful login stops counting here once it finishes; more than 10 being checked at the same instant still get 429 for a moment) and max **60 attempts in all in any 1 min** (also the successful ones, so BCrypt can't be kept busy); the wait returned is the longer of the two; `POST /api/v1/auth/register`: max **5 attempts in any 5 min**, every attempt counts; login and register are counted separately. `PUT /api/v1/users/me/password` (#422): the same two limits as login (10 failed = `400` answers, 60 in all per 1 min), with its own counts. `POST /api/v1/auth/forgot-password` (#430): max **20 in any 15 min**, `POST /api/v1/auth/reset-password`: max **10 in any 15 min**, every attempt counts, each with its own count. Blocked attempts don't count. Excess requests get `429 RATE_LIMIT_EXCEEDED` (`ProblemDetail`, `detail` says how many seconds) with a `Retry-After` header (seconds). Client IP: on AWS the last entry of the last `X-Forwarded-For` line (written by CloudFront; earlier lines and entries can be faked), locally the connection's address; IPv6 counted per /64 network. At most 10,000 counts are remembered (`max-tracked-clients`, a client uses up to seven, so the app refuses to start with a value below 7, #510); when full, the one quiet the longest is forgotten (newcomers are never refused). Settings `app.auth.rate-limit.*`, off in tests |

### Token claims

| Claim | Example | Used by |
|---|---|---|
| `sub` | `"1"` (user id as a string) | `CurrentUser.id()` (Stefania) |
| `email` | `"student1@campus.test"` | display only |
| `roles` | `["STUDENT"]` or `["ADMIN"]` | information only: since #117 the backend reads the role from the database on every request, so a role change counts at once |
| `iat`, `exp` | epoch seconds | expiry check |
| `ver` | `0` (integer) | token version (#422): must equal `users.token_version`, which every password change, password reset and account disable (#509) raises by 1; missing = 0; anything but a whole number in `int` range → 401 |

Don't rename claims after W3: `CurrentUser` and the frontend depend on them.

### Dev seed accounts (dev profile only)

`admin@campus.test`, `student1@campus.test`, `student2@campus.test`, all with password `password`. Swagger: log in, copy `accessToken`, click **Authorize**.

---

## 4. Error format

Every error is an **RFC 9457 `ProblemDetail`** JSON object with an extra **`code`** property. Controllers never build error bodies: services throw the shared exceptions from `common.error` and Liviu's `GlobalExceptionHandler` converts them. 401, 403, firewall 400 and auth rate-limit 429 from the security filters never reach that handler, so Matei's `SecurityConfig` writes the **same shape** itself.

```json
{
  "type": "about:blank",
  "title": "Conflict",
  "status": 409,
  "detail": "Asset 12 is already booked between 14:00 and 16:00",
  "instance": "/api/v1/reservations",
  "code": "RESERVATION_CONFLICT"
}
```

Validation errors (400) add a list of field errors:

```json
{
  "type": "about:blank", "title": "Bad Request", "status": 400,
  "detail": "Validation failed", "instance": "/api/v1/auth/register",
  "code": "VALIDATION_FAILED",
  "errors": [ { "field": "email", "message": "must be a well-formed email address" } ]
}
```

| Exception (`common.error`) | Status |
|---|---|
| `BadRequestException(code, msg)`, `InvalidParameterException(msg)` | 400 |
| `UnauthorizedException(code, msg)` | 401 |
| `ForbiddenException(code, msg)` | 403 |
| `NotFoundException(code, msg)` | 404 |
| `ConflictException(code, msg)` | 409 |
| `BusinessRuleException(code, msg)` | 409 |
| `InvalidStateTransitionException(code, msg)` | 409 |
| `PayloadTooLargeException(code, msg)` | 413 |

The frontend shows a message per `code` (fall back to `detail`). Never put stack traces, SQL or class names in `detail`.

---

## 5. Error codes

### Generic (Liviu's handler + Matei's security)

| Code | Status | When |
|---|---|---|
| `VALIDATION_FAILED` | 400 | `@Valid` failed; see `errors` |
| `MALFORMED_REQUEST` | 400 | unreadable JSON, wrong date format, or malformed `multipart/form-data` |
| `INVALID_PARAMETER` | 400 | bad or missing query parameter, e.g. unknown `sort` field or missing required param |
| `BAD_REQUEST` | 400 | generic Spring MVC client error |
| `REQUEST_REJECTED` | 400 | the URL was blocked by Spring Security's firewall (`;`, `..`, encoded `/` in the path) |
| `UNAUTHORIZED` | 401 | no token, invalid or expired token |
| `FORBIDDEN` | 403 | logged in, but not allowed (e.g. a student on `/api/v1/admin/**`) |
| `NOT_FOUND` | 404 | endpoint or path does not exist |
| `METHOD_NOT_ALLOWED` | 405 | HTTP method not supported on this endpoint |
| `STALE_VERSION` | 409 | someone else changed the row first (optimistic locking): reload and retry |
| `PHOTO_TOO_LARGE` | 413 | upload over 5 MB |
| `UNSUPPORTED_MEDIA_TYPE` | 415 | request `Content-Type` not supported |
| `INTERNAL_ERROR` | 500 | anything unexpected (details only in the server log) |

### Auth and users (Matei, Stefania)

| Code | Status | Owner |
|---|---|---|
| `EMAIL_TAKEN` | 409 | Matei |
| `INVALID_CREDENTIALS` | 401 | Matei |
| `INVALID_CURRENT_PASSWORD` | 400 | Matei |
| `PASSWORD_UNCHANGED` | 409 | Matei |
| `RATE_LIMIT_EXCEEDED` | 429 | Matei |
| `INVALID_RESET_TOKEN` | 400 | Matei (one code for an unknown, expired or used reset link, or a disabled account, #430) |
| `USER_NOT_FOUND` | 404 | Stefania |
| `CANNOT_MODIFY_SELF` | 409 | Stefania |
| `LAST_ADMIN_REQUIRED` | 409 | Stefania |
| `NOTIFICATION_NOT_FOUND` | 404 | Liviu (missing or another user's saved notification, #411) |
| `LIVE_STREAM_LIMIT` | 409 | Liviu (more than 8 concurrent SSE tabs for one user, #290, #452) |

### Catalog (Liviu)

`ASSET_NOT_FOUND` 404 · `CATEGORY_NOT_FOUND` 404 · `LAB_ROOM_NOT_FOUND` 404 · `SERIAL_NUMBER_TAKEN` 409 · `CATEGORY_NAME_TAKEN` 409 · `LAB_ROOM_CODE_TAKEN` 409 · `CATEGORY_IN_USE` 409 · `LAB_ROOM_IN_USE` 409 · `ASSET_RETIRED` 409

### Reservations (Calin)

`INVALID_IDEMPOTENCY_KEY` 400 · `IDEMPOTENCY_KEY_PAYLOAD_MISMATCH` 400 · `USER_DISABLED` 403 · `RESERVATION_NOT_FOUND` 404 · `HOLD_NOT_FOUND` 404 · `TRANSFER_NOT_FOUND` 404 · `BUNDLE_NOT_FOUND` 404 · `WAITLIST_ENTRY_NOT_FOUND` 404 · `CALENDAR_FEED_NOT_FOUND` 404 · `RESERVATION_CONFLICT` 409 · `EXTENSION_CONFLICT` 409 · `RESERVATION_ALREADY_EXPIRED` 409 · `SLOT_HELD` 409 · `HOLD_EXPIRED` 409 · `ACTIVE_HOLD_LIMIT_REACHED` 409 · `HOLD_COOLDOWN_ACTIVE` 409 · `INVALID_HOLD_STATUS_TRANSITION` 409 · `ASSET_NOT_BOOKABLE` 409 · `BOOKING_OWNER_DISABLED` 409 · `RESERVATION_LIMIT_REACHED` 409 · `BOOKING_TOO_FAR_AHEAD` 409 · `BOOKING_IN_PAST` 409 · `INVALID_TIME_RANGE` 409 · `INVALID_DURATION` 409 · `OUTSIDE_OPENING_HOURS` 409 · `SLOT_NOT_ALIGNED` 409 · `CANCELLATION_NOT_ALLOWED` 409 · `CHECKOUT_WINDOW_CLOSED` 409 · `INVALID_RESERVATION_STATUS_TRANSITION` 409 · `CANNOT_TRANSFER_TO_SELF` 409 · `TRANSFER_ALREADY_PENDING` 409 · `TRANSFER_NOT_ALLOWED` 409 · `TRANSFER_LIMIT_REACHED` 409 · `INVALID_TRANSFER_STATUS_TRANSITION` 409 · `BUNDLE_TRANSFER_NOT_ALLOWED` 409 · `BUNDLE_EXTEND_NOT_ALLOWED` 409 · `INVALID_BUNDLE_SIZE` 409 · `DUPLICATE_ASSET_IN_BUNDLE` 409 · `SLOT_ALREADY_FREE` 409 · `WAITLIST_ALREADY_JOINED` 409 · `WAITLIST_LIMIT_REACHED` 409 · `OWN_RESERVATION_CONFLICT` 409 · `INVALID_WAITLIST_STATUS_TRANSITION` 409 · `CONCURRENT_IDEMPOTENT_REQUEST` 409 · `MISSING_PARAMETER` 409 · `CONFLICTING_PARAMETERS` 409

### Incidents (Stefania)

`INCIDENT_NOT_FOUND` 404 · `PHOTO_NOT_FOUND` 404 · `INVALID_PHOTO_TYPE` 400 · `INVALID_INCIDENT_STATUS_TRANSITION` 409 · `TOO_MANY_OPEN_INCIDENTS` 409 (#229) · `FEEDBACK_NOT_ALLOWED` 409 · `FEEDBACK_ALREADY_GIVEN` 409 (#409) (+ `ASSET_NOT_FOUND`, `ASSET_RETIRED` and `PHOTO_TOO_LARGE` above)

### Projects (Matei)

`PROJECT_NOT_FOUND` 404 · `PROJECT_COMPONENT_UNAVAILABLE` 409 (+ `VALIDATION_FAILED` 400, `INVALID_PARAMETER` 400, `MALFORMED_REQUEST` 400 above; `POST /projects/{slug}/reserve` also passes on the Reservations codes from `bookBundle`)

### Pickup pass (Matei)

`PICKUP_CODE_INVALID` 409 (wrong or expired code, unknown user, disabled user: one answer for all four) (+ `VALIDATION_FAILED` 400 above)

Owners: check the status codes above when you implement them, and fix this list if yours differ.

---

## 6. Endpoints per module

Each owner adds their endpoints here (method + path, access, request/response JSON example, error codes) in the same PR as the code. Drafts are in each member guide §4.

| Module | Owner | Base paths |
|---|---|---|
| Auth / users | Matei (auth), Stefania (admin) | `/api/v1/auth/**`, `/api/v1/users/me/**`, `/api/v1/admin/pickup-pass/**`, `/api/v1/admin/users/**` |
| Catalog / Shared | Liviu | `/api/v1/assets`, `/api/v1/categories`, `/api/v1/lab-rooms`, `/api/v1/admin/assets`, `/api/v1/admin/categories`, `/api/v1/admin/lab-rooms`, `/api/v1/admin/audit-logs`, `/api/v1/live/stream`, `/api/v1/notifications/**`, `/api/v1/admin/notifications/**` |
| Reservations | Calin | `/api/v1/reservations/**`, `/api/v1/calendar/**`, `/api/v1/admin/reservations/**`, `/api/v1/admin/reassignments/**` |
| Incidents | Stefania | `/api/v1/incidents/**`, `/api/v1/admin/incidents/**` |
| Projects | Matei | `/api/v1/projects/**` |

### User admin endpoints (Stefania)

All under `/api/v1/admin/users`, admin only (401 without a token, 403 for a student). `AdminUserResponse`: `{"id","email","fullName","role","enabled","createdAt"}`, never the password hash.

| Method & path | Access | Request | Response | Errors |
|---|---|---|---|---|
| `GET /api/v1/admin/users?q=&role=&enabled=&page=0&size=20` | admin | – | `200` + `PageResponse<AdminUserResponse>`, newest first (ties by id). `q` matches part of the email or full name, case-insensitive, max 100 chars after trimming (`%` and `_` are literal); `role` `STUDENT`/`ADMIN` and `enabled` `true`/`false` are optional. `page` ≥ 0, `size` 1–100 | 400 `INVALID_PARAMETER`, 401, 403 |
| `GET /api/v1/admin/users/{id}` | admin | – | `200` + `AdminUserResponse` | 400 `INVALID_PARAMETER`, 401, 403, 404 `USER_NOT_FOUND` |
| `POST /api/v1/admin/users/{id}/disable` | admin | – | `200` + `AdminUserResponse` with `enabled: false`. The user's login fails and an existing token gets 401 on the next request. Disabling also raises the account's `token_version` and cancels unused password-reset links (#509), so a token from before the disable stays invalid even after the account is enabled again. Twice → unchanged | 400 `INVALID_PARAMETER` (id not a number), 401, 403, 404 `USER_NOT_FOUND`, 409 `CANNOT_MODIFY_SELF` (yourself), 409 `LAST_ADMIN_REQUIRED` |
| `POST /api/v1/admin/users/{id}/enable` | admin | – | `200` + `AdminUserResponse` with `enabled: true`. Twice → unchanged | 400 `INVALID_PARAMETER` (id not a number), 401, 403, 404 `USER_NOT_FOUND` |
| `PUT /api/v1/admin/users/{id}/role` | admin | `{"role": "ADMIN"}` | `200` + `AdminUserResponse`. The new role counts from the user's next request (no new login). Same role → unchanged | 400 `VALIDATION_FAILED` (no role), 400 `MALFORMED_REQUEST` (unknown role), 400 `INVALID_PARAMETER` (id not a number), 401, 403, 404 `USER_NOT_FOUND`, 409 `CANNOT_MODIFY_SELF` (demoting yourself), 409 `LAST_ADMIN_REQUIRED` |

Rules (decisions.md, "User admin"): an admin can't disable or demote themselves; at least one enabled admin always remains (the enabled admins are locked in id order before the check, so two admins acting on each other at the same moment can't both succeed). Every real change is written to the audit log: `USER_DISABLED`, `USER_ENABLED`, `USER_ROLE_CHANGED` (`entityType` `USER`).

### Incident endpoints (Stefania)

| Method & path | Access | Request | Response | Errors |
|---|---|---|---|---|
| `POST /api/v1/incidents` | logged in | `{"assetId","description","severity"}` | `201` + `IncidentResponse`. `HIGH`/`CRITICAL`: the asset becomes `UNDER_MAINTENANCE` and the reassignment engine moves its bookings. `LOW`/`MEDIUM`: the asset stays as it is until an admin starts the repair (#229) | 400 `VALIDATION_FAILED`, 400 `MALFORMED_REQUEST` (body is not valid JSON), 401, 404 `ASSET_NOT_FOUND`, 409 `ASSET_RETIRED`, 409 `TOO_MANY_OPEN_INCIDENTS` (a student already has 3 `OPEN` reports; admins have no limit) |
| `GET /api/v1/incidents/me?page=0&size=20` | logged in | – | `200` + `PageResponse<IncidentResponse>`: only the incidents I reported, newest first (ties by id). `page` ≥ 0, `size` 1–100 | 400 `INVALID_PARAMETER` (bad `page`/`size`, or `page × size` too big), 401 |
| `GET /api/v1/incidents/{id}` | reporter or admin | – | `200` + `IncidentResponse` | 400 `INVALID_PARAMETER`, 401, 404 `INCIDENT_NOT_FOUND` (also when it is someone else's incident, so ids are not revealed) |
| `POST /api/v1/incidents/{id}/photo` | reporter or admin | `multipart/form-data`, one part `file` (JPEG, PNG or WebP, max 5 MB) | `200` + `IncidentResponse` with `hasPhoto: true`. A second upload replaces the photo (the old file is deleted after the commit). Only while `OPEN` or `IN_REPAIR` | 400 `INVALID_PHOTO_TYPE` (other type, empty, or the first bytes are not that image), 400 `MALFORMED_REQUEST` (malformed multipart body or missing boundary), 400 `BAD_REQUEST` (no `file` part), 400 `INVALID_PARAMETER`, 401, 404 `INCIDENT_NOT_FOUND` (also someone else's), 409 `INVALID_INCIDENT_STATUS_TRANSITION` (`RESOLVED` or `REJECTED`), 413 `PHOTO_TOO_LARGE` |
| `GET /api/v1/incidents/{id}/photo` | reporter or admin | – | `200` + the image bytes, `Content-Type` `image/jpeg`, `image/png` or `image/webp`, with `Cache-Control: no-store` and `X-Content-Type-Options: nosniff`. A closed incident keeps its photo | 400 `INVALID_PARAMETER`, 401, 404 `INCIDENT_NOT_FOUND` (also someone else's), 404 `PHOTO_NOT_FOUND` (no photo yet) |
| `GET /api/v1/admin/incidents?status=OPEN&reporterId=1&page=0&size=20` | admin | – | `200` + `PageResponse<IncidentResponse>`. `status=OPEN` or `IN_REPAIR`: most urgent first (`CRITICAL`, `HIGH`, `MEDIUM`, `LOW`, then the oldest report first, ties by id); other statuses and no status: newest first (ties by id). `status` and `reporterId` (only that user's reports) are optional. `page` ≥ 0, `size` 1–100 | 400 `INVALID_PARAMETER` (unknown `status`, `reporterId` < 1, bad `page`/`size`), 401, 403 |
| `POST /api/v1/admin/incidents/{id}/resolve` | admin | optional `{"resolutionNotes"}` (max 2000 chars); no body is fine | `200` + `IncidentResponse`. Resolving twice returns it unchanged. The asset is `AVAILABLE` again once no other incident keeps it out of use (see below); a `RETIRED` asset stays `RETIRED` | 400 `INVALID_PARAMETER`, 400 `VALIDATION_FAILED`, 400 `MALFORMED_REQUEST` (body is not valid JSON), 401, 403, 404 `INCIDENT_NOT_FOUND`, 409 `INVALID_INCIDENT_STATUS_TRANSITION` (from `REJECTED`) |
| `POST /api/v1/admin/incidents/{id}/start-repair` | admin | – | `200` + `IncidentResponse` with `IN_REPAIR`. Starting twice returns it unchanged. For a `LOW`/`MEDIUM` report an `AVAILABLE` asset becomes `UNDER_MAINTENANCE` now (same reassignment as a `HIGH` report); otherwise the asset stays as it is | 400 `INVALID_PARAMETER`, 401, 403, 404 `INCIDENT_NOT_FOUND`, 409 `INVALID_INCIDENT_STATUS_TRANSITION` (from `RESOLVED` or `REJECTED`) |
| `POST /api/v1/admin/incidents/{id}/reject` | admin | optional `{"resolutionNotes"}` (why it was rejected, max 2000 chars); no body is fine | `200` + `IncidentResponse` with `REJECTED`. Rejecting twice returns it unchanged. Same asset rule as resolve; bookings the engine already moved stay moved | 400 `INVALID_PARAMETER`, 400 `VALIDATION_FAILED`, 400 `MALFORMED_REQUEST` (body is not valid JSON), 401, 403, 404 `INCIDENT_NOT_FOUND`, 409 `INVALID_INCIDENT_STATUS_TRANSITION` (from `RESOLVED`) |

`description`: required, not blank, max 2000 chars. `severity`: `LOW` · `MEDIUM` · `HIGH` · `CRITICAL`. `status`: `OPEN` → `IN_REPAIR` (start-repair) → `RESOLVED`; `OPEN` or `IN_REPAIR` → `REJECTED`. `RESOLVED` and `REJECTED` are final. An incident keeps its asset out of use while `IN_REPAIR`, or while `OPEN` with `HIGH`/`CRITICAL`; resolve or reject makes the asset `AVAILABLE` again once no such incident is left on it; `resolvedAt`, `resolvedById` and `resolutionNotes` tell who closed the incident, when and why (for both). Audit log (`entityType` `INCIDENT`): `INCIDENT_REPORTED` (by the student), `INCIDENT_REPAIR_STARTED`, `INCIDENT_RESOLVED`, `INCIDENT_REJECTED` (by the admin), `INCIDENT_PHOTO_ADDED` / `INCIDENT_PHOTO_REPLACED` (by whoever uploaded); a repeated action that changes nothing writes no entry. The reporter comes from the token, never from the body. The photo is a separate multipart upload after the report; the file name sent by the client is ignored (the type is checked from the `Content-Type` and the file's first bytes). The frontend shows the image by fetching `GET .../photo` with the token and using a blob URL, because a plain `<img src>` sends no token. Before uploading, the frontend shrinks large photos to at most 1600 px as JPEG (#396), so phone photos fit the 5 MB limit; the backend limit itself did not change.

```json
// IncidentResponse
{
  "id": 100, "assetId": 12, "reservationId": null, "reportedById": 1,
  "description": "Display cracked", "severity": "HIGH", "status": "OPEN", "hasPhoto": false,
  "createdAt": "2026-11-03T14:00:00", "resolvedAt": null, "resolvedById": null, "resolutionNotes": null
}
```

`reservationId`: the booking that had the item checked out (`CHECKED_OUT` or `OVERDUE`) when the problem was reported, filled when its own student reports it or when an admin does; `null` otherwise, also when a student reports an item someone else has checked out, so that booking is not revealed (#394). After a resolve or reject the reporter gets a notification (live toast; e-mail in prod), sent after the commit; no change to the responses (#395). `hasPhoto` says whether a photo exists; the photo itself comes only from `GET /api/v1/incidents/{id}/photo` (owner check). The internal storage key is never returned (#269 point 5; it was `photoKey` before).

After the report commits, `AssetDamagedEvent(incidentId, assetId, reportedById, occurredAt)` starts Calin's reassignment engine.

### Return feedback, "Was it working?" (Stefania, #409)

| Method & path | Access | Request | Response | Errors |
|---|---|---|---|---|
| `POST /api/v1/incidents/return-feedback` | logged in, own booking | `{"reservationId": 40, "ok": false, "note": "loose probe"}` (`note` optional, max 500; blank = none) | `201` + `{"id","reservationId","assetId","ok","note","createdAt"}`. One answer per booking; `ok: false` counts as a complaint in the reliability report | 400 `VALIDATION_FAILED`, 400 `MALFORMED_REQUEST` (body is not valid JSON), 401, 404 `RESERVATION_NOT_FOUND` (also someone else's booking), 409 `FEEDBACK_NOT_ALLOWED` (booking not `RETURNED`), 409 `FEEDBACK_ALREADY_GIVEN` |
| `GET /api/v1/incidents/return-feedback/me` | logged in | – | `200` + `[40, 42]`: ids of my bookings that already have an answer | 401 |

### Equipment reliability (Stefania)

| Method & path | Access | Request | Response | Errors |
|---|---|---|---|---|
| `GET /api/v1/admin/reliability?days=180` | admin | – | `200` + `ReliabilityReportResponse`: the units with at least one failure in the last `days` days, worst first. Not paged. `days` 30–365, default 180 | 400 `VALIDATION_FAILED` (`days` outside 30–365), 400 `INVALID_PARAMETER` (`days` not a number), 401, 403 |

A **failure** is an incident that was not `REJECTED`; `severeFailures` are the `HIGH`/`CRITICAL` ones. `usageHours` comes from Calin's `ReservationApi.usedMinutesByAsset` (check-out → return). `failuresPer100h = failures × 100 / max(usageHours, 10)`. `vsModel` compares the unit with the **other** units of the same model together (`null` when they have less than 10 h of use together or never failed). **Level:** `INSPECT` = at least 3 failures, or at least 2 and `vsModel` ≥ 2.0; `WATCH` = at least 1 failure; units without failures are not listed. **Complaints (#409):** `complaints` = thumbs-down answers after a return in the window, `complaintsPer100h = complaints × 100 / max(usageHours, 10)`; shown next to the failures, they never change the level or who is listed. **Order:** `INSPECT` first, then `failuresPer100h` (highest first), then `assetId`. Every number has one decimal; `mtbfHours`, `avgRepairHours` and `vsModel` can be `null` (never `NaN`). Calculated on every call, nothing stored; an asset the catalog no longer knows is skipped.

```json
// ReliabilityReportResponse
{
  "windowDays": 180, "from": "2026-05-14T10:00:00", "to": "2026-11-10T10:00:00",
  "items": [{
    "assetId": 2, "assetName": "Oscilloscope DS1054Z #2", "model": "DS1054Z", "status": "AVAILABLE",
    "failures": 2, "severeFailures": 1, "usageHours": 40.0, "failuresPer100h": 5.0,
    "mtbfHours": 20.0, "avgRepairHours": null, "vsModel": 6.0, "level": "INSPECT",
    "reason": "2 incidents in the last 180 days; fails 6.0× more often than other DS1054Z units",
    "complaints": 1, "complaintsPer100h": 2.5
  }]
}
```

---

### Reservation endpoints (Calin)

| Method & path | Access | Request body | Response | Status & errors |
|---|---|---|---|---|
| `POST /api/v1/reservations` | Logged in | `CreateReservationRequest` (optional `Idempotency-Key` header) | `201` + `ReservationResponse` (cached replay returns `Idempotency-Replayed: true`) | `400 VALIDATION_FAILED`, `400 MALFORMED_REQUEST`, `400 INVALID_IDEMPOTENCY_KEY`, `400 IDEMPOTENCY_KEY_PAYLOAD_MISMATCH`, `403 USER_DISABLED`, `404 ASSET_NOT_FOUND`, `409 INVALID_TIME_RANGE`, `409 INVALID_DURATION`, `409 SLOT_NOT_ALIGNED`, `409 BOOKING_IN_PAST`, `409 OUTSIDE_OPENING_HOURS`, `409 BOOKING_TOO_FAR_AHEAD`, `409 RESERVATION_LIMIT_REACHED`, `409 ASSET_NOT_BOOKABLE`, `409 RESERVATION_CONFLICT`, `409 SLOT_HELD`, `409 CONCURRENT_IDEMPOTENT_REQUEST` |
| `GET /api/v1/reservations/me` | Logged in | – | `200` + `PageResponse<ReservationResponse>` | `400 VALIDATION_FAILED`, `400 INVALID_PARAMETER`, `401 UNAUTHORIZED` (accepts optional `status` filter, supporting single or multiple statuses e.g. `status=CONFIRMED&status=CHECKED_OUT`) |
| `GET /api/v1/reservations/me/summary` | Logged in | – | `200` + `ReservationSummaryResponse` | `401 UNAUTHORIZED` |
| `GET /api/v1/reservations/availability?assetId=...&startTime=...&endTime=...` | Logged in | – | `200` + `AvailabilityResponse` | `400 INVALID_PARAMETER`, `401 UNAUTHORIZED`, `404 ASSET_NOT_FOUND` (including `RETIRED` assets for non-admin callers), `409 MISSING_PARAMETER`, `409 CONFLICTING_PARAMETERS`, `409 INVALID_TIME_RANGE`, `409 SLOT_NOT_ALIGNED`, `409 INVALID_DURATION`, `409 BOOKING_IN_PAST`, `409 OUTSIDE_OPENING_HOURS`, `409 BOOKING_TOO_FAR_AHEAD` (for single-asset checks, if `available` is `false`, `availableAssetIds` lists free same-model substitute IDs sorted same-room first) |
| `GET /api/v1/reservations/next-free-slots?assetId=...&from=&durationMinutes=60&limit=5` | Logged in | – | `200` + `NextFreeSlotsResponse` | `400 INVALID_PARAMETER`, `401 UNAUTHORIZED`, `404 ASSET_NOT_FOUND`, `409 INVALID_DURATION` (`durationMinutes` 30–240 step 30, default 60; `limit` 1–10, default 5; `from` optional local date-time without offset; returns `404 ASSET_NOT_FOUND` for students on `RETIRED` assets, and `bookable: false, slots: []` for `UNDER_MAINTENANCE` or admin queries on `RETIRED`) |
| `GET /api/v1/reservations/{id}` | Owner or Admin | – | `200` + `ReservationResponse` | `404 RESERVATION_NOT_FOUND` (404 on others' IDs) |
| `POST /api/v1/reservations/{id}/cancel` | Owner or Admin | – | `200` + `ReservationResponse` | `404 RESERVATION_NOT_FOUND`, `409 CANCELLATION_NOT_ALLOWED` |

| `POST /api/v1/reservations/bundle` | Logged in | `CreateMultiAssetReservationRequest` (optional `Idempotency-Key` header) | `201` + `MultiAssetReservationResponse` (cached replay returns `Idempotency-Replayed: true`) | `400 VALIDATION_FAILED`, `400 MALFORMED_REQUEST`, `400 INVALID_IDEMPOTENCY_KEY`, `400 IDEMPOTENCY_KEY_PAYLOAD_MISMATCH`, `403 USER_DISABLED`, `404 ASSET_NOT_FOUND`, `409 DUPLICATE_ASSET_IN_BUNDLE`, `409 RESERVATION_CONFLICT`, `409 SLOT_HELD`, `409 ASSET_NOT_BOOKABLE`, `409 RESERVATION_LIMIT_REACHED`, `409 INVALID_TIME_RANGE`, `409 INVALID_DURATION`, `409 SLOT_NOT_ALIGNED`, `409 BOOKING_IN_PAST`, `409 OUTSIDE_OPENING_HOURS`, `409 BOOKING_TOO_FAR_AHEAD`, `409 CONCURRENT_IDEMPOTENT_REQUEST` |
| `GET /api/v1/reservations/bundle/{bundleId}` | Owner or Admin | – | `200` + `MultiAssetReservationResponse` | `401 UNAUTHORIZED`, `404 BUNDLE_NOT_FOUND` |
| `POST /api/v1/reservations/bundle/{bundleId}/cancel` | Owner or Admin | optional `?reason=...` | `200` + `List<ReservationResponse>` | `400 VALIDATION_FAILED`, `401 UNAUTHORIZED`, `404 BUNDLE_NOT_FOUND`, `409 CANCELLATION_NOT_ALLOWED` (after start time for students, or when 0 `CONFIRMED` items remain) |

| `POST /api/v1/reservations/{id}/extend` | Owner or Admin | `ExtendReservationRequest` | `200` + `ReservationResponse` | `400 VALIDATION_FAILED`, `400 MALFORMED_REQUEST`, `401 UNAUTHORIZED`, `403 USER_DISABLED`, `404 RESERVATION_NOT_FOUND`, `409 EXTENSION_CONFLICT`, `409 SLOT_HELD`, `409 ASSET_NOT_BOOKABLE`, `409 CHECKOUT_WINDOW_CLOSED`, `409 RESERVATION_ALREADY_EXPIRED`, `409 INVALID_RESERVATION_STATUS_TRANSITION`, `409 BUNDLE_EXTEND_NOT_ALLOWED`, `409 INVALID_TIME_RANGE`, `409 SLOT_NOT_ALIGNED`, `409 INVALID_DURATION`, `409 OUTSIDE_OPENING_HOURS`, `409 BOOKING_TOO_FAR_AHEAD` |
| `POST /api/v1/reservations/{id}/transfers` | Owner | `InitiateTransferRequest` | `201` + `ReservationTransferResponse` | `400 VALIDATION_FAILED`, `401 UNAUTHORIZED`, `404 RESERVATION_NOT_FOUND`, `404 USER_NOT_FOUND`, `409 CANNOT_TRANSFER_TO_SELF`, `409 TRANSFER_ALREADY_PENDING`, `409 TRANSFER_NOT_ALLOWED`, `409 TRANSFER_LIMIT_REACHED`, `409 BUNDLE_TRANSFER_NOT_ALLOWED` |
| `GET /api/v1/reservations/transfers/pending` | Logged in | – | `200` + `List<ReservationTransferResponse>` | `401 UNAUTHORIZED` |
| `POST /api/v1/reservations/transfers/{transferId}/accept` | Recipient | – | `200` + `ReservationTransferResponse` | `401 UNAUTHORIZED`, `403 USER_DISABLED`, `404 TRANSFER_NOT_FOUND`, `409 RESERVATION_LIMIT_REACHED`, `409 TRANSFER_NOT_ALLOWED` |
| `POST /api/v1/reservations/transfers/{transferId}/reject` | Recipient or Admin | – | `200` + `ReservationTransferResponse` | `401 UNAUTHORIZED`, `404 TRANSFER_NOT_FOUND`, `409 INVALID_TRANSFER_STATUS_TRANSITION` |
| `POST /api/v1/reservations/transfers/{transferId}/cancel` | Sender or Admin | – | `200` + `ReservationTransferResponse` | `401 UNAUTHORIZED`, `404 TRANSFER_NOT_FOUND`, `409 INVALID_TRANSFER_STATUS_TRANSITION` |
| `POST /api/v1/reservations/holds` | Logged in | `CreateHoldRequest` | `201` + `ReservationHoldResponse` | `400 VALIDATION_FAILED`, `400 MALFORMED_REQUEST`, `403 USER_DISABLED`, `404 ASSET_NOT_FOUND`, `409 ASSET_NOT_BOOKABLE`, `409 RESERVATION_CONFLICT`, `409 SLOT_HELD`, `409 ACTIVE_HOLD_LIMIT_REACHED`, `409 HOLD_COOLDOWN_ACTIVE`, `409 RESERVATION_LIMIT_REACHED`, `409 INVALID_TIME_RANGE`, `409 INVALID_DURATION`, `409 SLOT_NOT_ALIGNED`, `409 BOOKING_IN_PAST`, `409 OUTSIDE_OPENING_HOURS`, `409 BOOKING_TOO_FAR_AHEAD` |
| `POST /api/v1/reservations/holds/{id}/confirm` | Owner or Admin | – | `200` + `ReservationResponse` | `403 USER_DISABLED`, `404 HOLD_NOT_FOUND`, `404 ASSET_NOT_FOUND`, `409 HOLD_EXPIRED`, `409 INVALID_HOLD_STATUS_TRANSITION`, `409 RESERVATION_LIMIT_REACHED`, `409 ASSET_NOT_BOOKABLE`, `409 RESERVATION_CONFLICT`, `409 SLOT_HELD`, `409 INVALID_TIME_RANGE`, `409 INVALID_DURATION`, `409 SLOT_NOT_ALIGNED`, `409 BOOKING_IN_PAST`, `409 OUTSIDE_OPENING_HOURS`, `409 BOOKING_TOO_FAR_AHEAD` |
| `POST /api/v1/reservations/holds/{id}/release` | Owner or Admin | – | `200` + `ReservationHoldResponse` | `404 HOLD_NOT_FOUND`, `409 INVALID_HOLD_STATUS_TRANSITION` |
| `GET /api/v1/reservations/holds/active` | Logged in | – | `200` + `List<ReservationHoldResponse>` | `401 UNAUTHORIZED` |


| `GET /api/v1/admin/reservations` | Admin | – | `200` + `PageResponse<ReservationResponse>` | `400 VALIDATION_FAILED`, `400 INVALID_PARAMETER`, `401 UNAUTHORIZED`, `403 FORBIDDEN` (optional filters `status`, `userId`, `assetId`, `date`, `page`, `size`, and `sortDir=asc\|desc`) |
| `POST /api/v1/admin/reservations/{id}/check-out` | Admin | – | `200` + `ReservationResponse` | `403 FORBIDDEN`, `404 RESERVATION_NOT_FOUND`, `409 BOOKING_OWNER_DISABLED`, `409 CHECKOUT_WINDOW_CLOSED`, `409 ASSET_NOT_BOOKABLE`, `409 RESERVATION_CONFLICT`, `409 INVALID_RESERVATION_STATUS_TRANSITION` |
| `POST /api/v1/admin/reservations/{id}/return` | Admin | – | `200` + `ReservationResponse` | `404 RESERVATION_NOT_FOUND`, `409 INVALID_RESERVATION_STATUS_TRANSITION` |
| `POST /api/v1/admin/reservations/users/{userId}/cancel-upcoming` | Admin | – | `200` + `BatchCancelResponse` | `400 VALIDATION_FAILED`, `401 UNAUTHORIZED`, `403 FORBIDDEN`, `404 USER_NOT_FOUND` (optional query param `reason`, max 255 chars; cancels upcoming CONFIRMED bookings and auto-cancels pending transfer offers) |
| `POST /api/v1/admin/reservations/jobs/run-lifecycle` | Admin | – | `200` + `LifecycleSweepSummary` | `401 UNAUTHORIZED`, `403 FORBIDDEN` |
| `GET /api/v1/admin/reassignments?page=0&size=20&incidentId=&outcome=` | Admin | – | `200` + `PageResponse<ReassignmentLogResponse>` | `400 VALIDATION_FAILED`, `400 INVALID_PARAMETER`, `401 UNAUTHORIZED`, `403 FORBIDDEN` (optional filters `incidentId` (>= 1) and `outcome` (`REASSIGNED \| FORCE_CANCELLED`)) |
| `POST /api/v1/admin/reassignments/simulate` | Admin | `SimulateMaintenanceRequest` | `200` + `MaintenanceImpactResponse` | `400 VALIDATION_FAILED`, `400 MALFORMED_REQUEST`, `401 UNAUTHORIZED`, `403 FORBIDDEN`, `404 ASSET_NOT_FOUND`, `409 INVALID_TIME_RANGE` (max 90 days; dry-runs future `CONFIRMED` bookings overlapping the window) |

```json
// CreateReservationRequest
{
  "assetId": 1,
  "startTime": "2026-11-03T10:00:00",
  "endTime": "2026-11-03T12:00:00"
}


// CreateMultiAssetReservationRequest
{
  "assetIds": [1, 2, 3],
  "startTime": "2026-11-03T14:00:00",
  "endTime": "2026-11-03T16:00:00"
}

// MultiAssetReservationResponse
{
  "bundleId": "b1c2d3e4-f5a6-7890-abcd-ef1234567890",
  "startTime": "2026-11-03T14:00:00",
  "endTime": "2026-11-03T16:00:00",
  "totalAssets": 3,
  "reservations": [ /* list of ReservationResponse */ ]
}

// ExtendReservationRequest
{
  "newEndTime": "2026-11-03T14:00:00"
}

// InitiateTransferRequest
{
  "recipientUserId": 2
}

// ReservationTransferResponse
{
  "id": 1,
  "reservationId": 10,
  "fromUserId": 1,
  "toUserId": 2,
  "status": "PENDING",
  "requestedAt": "2026-11-09T10:00:00",
  "respondedAt": null
}

// ReservationResponse (returned by booking, check-out, return, cancel)
{
  "id": 10,
  "userId": 2,
  "assetId": 1,
  "originalAssetId": null,
  "startTime": "2026-11-03T10:00:00",
  "endTime": "2026-11-03T12:00:00",
  "status": "CONFIRMED",
  "createdAt": "2026-10-25T14:30:00",
  "checkedOutAt": null,
  "returnedAt": null,
  "cancelledAt": null,
  "cancelReason": null,
  "bundleId": null
}

// LifecycleSweepSummary (returned by POST /api/v1/admin/reservations/jobs/run-lifecycle)
{
  "executedAt": "2026-11-03T10:35:00",
  "noShowReleasedCount": 1,
  "markedOverdueCount": 1,
  "preventivelyReassignedCount": 1,
  "preventivelyReassignedReservationIds": [33]
}

// BatchCancelResponse (returned by POST /api/v1/admin/reservations/users/{userId}/cancel-upcoming)
{
  "count": 2,
  "message": "Successfully cancelled 2 upcoming reservation(s)"
}

// AvailabilityResponse (returned by GET /api/v1/reservations/availability)
{
  "assetId": 1,
  "categoryId": null,
  "startTime": "2026-11-03T14:00:00",
  "endTime": "2026-11-03T16:00:00",
  "available": true,
  "availableAssetIds": [1],
  "conflictReason": null
}

// ReservationSummaryResponse (returned by GET /api/v1/reservations/me/summary)
{
  "activeCount": 2,
  "completedCount": 5,
  "reassignedCount": 1,
  "bookingsThisMonth": 4,
  "usedMinutes": 180,
  "noShowCount": 0,
  "topAssetId": 1,
  "topAssetName": "Rigol DS1054Z Oscilloscope #1",
  "topAssetCount": 3
}

// ReassignmentLogResponse (returned by GET /api/v1/admin/reassignments)
{
  "id": 1,
  "incidentId": 100,       // null when trigger is "RETIRED" (administrative asset retirement, #245)
  "trigger": "INCIDENT",   // "INCIDENT" | "RETIRED"
  "reservationId": 10,
  "userId": 2,             // booking owner's user ID (batch-resolved from ReservationApi, or null if reservation is missing, #469)
  "fromAssetId": 501,
  "toAssetId": 502,
  "outcome": "REASSIGNED",
  "strategy": "SameModelStrategy",
  "createdAt": "2026-11-03T14:00:00"
}

// SimulateMaintenanceRequest (POST /api/v1/admin/reassignments/simulate, admin only, #58)
{
  "assetId": 1,
  "windowStart": "2026-11-10T09:00:00",
  "windowEnd": "2026-11-10T17:00:00"
}

// MaintenanceImpactResponse (returned by POST /api/v1/admin/reassignments/simulate, admin only, #58)
{
  "assetId": 1,
  "assetName": "Rigol DS1054Z #1",
  "windowStart": "2026-11-10T09:00:00",
  "windowEnd": "2026-11-10T17:00:00",
  "totalAffected": 2,
  "reassignedCount": 1,
  "forceCancelledCount": 1,
  "disruptionScore": 4,
  "bookings": [
    {
      "reservationId": 10,
      "userId": 2,
      "startTime": "2026-11-10T10:00:00",
      "endTime": "2026-11-10T12:00:00",
      "outcome": "REASSIGNED",
      "substituteAssetId": 2,
      "substituteAssetName": "Rigol DS1054Z #2",
      "strategy": "SameModelStrategy"
    }
  ]
}

`conflictReason`: `null` when `available` is `true`. When `false`: `RESERVATION_CONFLICT` (asset has overlapping active booking), `ASSET_NOT_BOOKABLE` (asset is `UNDER_MAINTENANCE`, or `RETIRED` for admins; non-admin requests on `RETIRED` assets receive `404 ASSET_NOT_FOUND`), or `NO_ASSETS_AVAILABLE` (no free assets remain in the queried category or unknown category).
```

Next free slots recommender (`GET /api/v1/reservations/next-free-slots?assetId=1&from=&durationMinutes=60&limit=5`, authenticated, `#61`):
- Query parameters: `assetId` (required), `durationMinutes` (`30`–`240`, step `30`, default `60`), `limit` (`1`–`10`, default `5`), `from` (optional campus local date-time without timezone offset, e.g. `2026-11-10T10:00:00`; `Z`/`+02:00` → `400 INVALID_PARAMETER`).
- Scans weekdays `08:00`–`20:00` aligned to `:00`/`:30` up to 14 days ahead, skipping active bookings (`OVERDUE` blocks open-endedly) and foreign active holds while ignoring the caller's own hold. Returns `404 ASSET_NOT_FOUND` for students on `RETIRED` assets (matching `GET /api/v1/assets/{id}`), and `bookable: false, slots: []` for `UNDER_MAINTENANCE` (or admin queries on `RETIRED`).
```json
{
  "assetId": 1,
  "durationMinutes": 60,
  "bookable": true,
  "slots": [
    { "startTime": "2026-11-10T10:00:00", "endTime": "2026-11-10T11:00:00" },
    { "startTime": "2026-11-10T10:30:00", "endTime": "2026-11-10T11:30:00" }
  ]
}
```

Waitlist endpoints (`/api/v1/reservations/waitlist`, authenticated student/admin, `#59`):
- `POST /api/v1/reservations/waitlist` → `201 Created` (`WaitlistEntryResponse`) for an occupied slot (`USER_DISABLED` 403 if account disabled, `ASSET_NOT_FOUND` 404 for missing assets or `RETIRED` assets queried by students, `SLOT_ALREADY_FREE` 409 if free, `WAITLIST_ALREADY_JOINED` 409 if already `WAITING`, `WAITLIST_LIMIT_REACHED` 409 at 5 active entries, `OWN_RESERVATION_CONFLICT` 409 if caller already booked the slot, `MALFORMED_REQUEST` 400 on timezone offset).
- `GET /api/v1/reservations/waitlist/me?page=0&size=20` → `200 OK` (`PageResponse<WaitlistEntryResponse>`, newest first).
- `DELETE /api/v1/reservations/waitlist/{id}` → `204 No Content` (`WAITLIST_ENTRY_NOT_FOUND` 404 for non-owners, `INVALID_WAITLIST_STATUS_TRANSITION` 409 if not `WAITING`).
- Automatic promotion: when an occupied slot opens up (cancel, bundle/disable cancel, desk return including overdue items, auto-no-show, hold release/expiry, or lifecycle sweep after an asset returns from `UNDER_MAINTENANCE` to `AVAILABLE`), `WAITING` entries on that asset are evaluated in strict FIFO order (`createdAt`, `id`): past-start or disabled-user entries become `EXPIRED`, students at the 2-active-booking limit become `SKIPPED_QUOTA_FULL`, and the first eligible waiter becomes `PROMOTED` with a new `CONFIRMED` reservation and an after-commit notification. Accepting a peer transfer (`POST /api/v1/reservations/transfers/{transferId}/accept`) also automatically cancels any overlapping `WAITING` entries the recipient holds for the same asset (without writing a separate audit row).

---

### Project endpoints (Matei)

All endpoints below require a valid token (`401 UNAUTHORIZED`) and are open to both `STUDENT` and `ADMIN` (covered by `SecurityConfig`'s `/api/v1/**` rule).

| Method & Path | Access | Response | Errors |
|---|---|---|---|
| `GET /api/v1/projects?q=&lang=` | `STUDENT`, `ADMIN` | `200` `ProjectSearchResponse` | `400 VALIDATION_FAILED`, `401 UNAUTHORIZED` |
| `GET /api/v1/projects/{slug}?lang=&start=&end=` | `STUDENT`, `ADMIN` | `200` `ProjectDetailsResponse` | `400 VALIDATION_FAILED`, `400 INVALID_PARAMETER`, `401 UNAUTHORIZED`, `404 PROJECT_NOT_FOUND` |
| `POST /api/v1/projects/{slug}/reserve` | `STUDENT`, `ADMIN` | `201` `ReserveProjectResponse` | `400 VALIDATION_FAILED`, `400 MALFORMED_REQUEST`, `401 UNAUTHORIZED`, `403 USER_DISABLED`, `404 PROJECT_NOT_FOUND`, `409 PROJECT_COMPONENT_UNAVAILABLE`, `409` any `bookBundle` code (`RESERVATION_CONFLICT`, `SLOT_HELD`, `ASSET_NOT_BOOKABLE`, `RESERVATION_LIMIT_REACHED`, `BOOKING_IN_PAST`, `BOOKING_TOO_FAR_AHEAD`, `SLOT_NOT_ALIGNED`, `INVALID_DURATION`, `OUTSIDE_OPENING_HOURS`) |

Query parameters:
- `q` (`GET /api/v1/projects`, optional, max 200 characters): search text matched against both RO and EN keywords/titles (diacritics stripped, prefix matching ≥ 5 characters). Empty or stop-words-only returns all projects sorted by English title (`ambiguous: false`, `score: 0`). Over 200 characters → `400 VALIDATION_FAILED`. Not paginated (~10 projects in the library); no catalog/reservation calls on the list view.
- `lang` (both endpoints, optional, default `en`): `ro` or `en` (case-insensitive). Any other value → `400 VALIDATION_FAILED`.
- `start`, `end` (`GET /api/v1/projects/{slug}`, optional, ISO-8601 local date-time without offset e.g. `2026-11-16T10:00:00`):
  - Without `start`/`end`: `available` counts units of that `model` with status `AVAILABLE` (`CatalogApi.findAvailableByModel(model, null)`); `slotChecked: false`.
  - With both `start` and `end`: `available` counts `AVAILABLE` units that are also free in the slot (`ReservationApi.isAssetFree(id, start, end, null)`); `slotChecked: true`.
  - Providing only one of `start`/`end`, or `end` not after `start` → `400 VALIDATION_FAILED`. Malformed date-time → `400 INVALID_PARAMETER`.
  - `reservable` is `true` when every component has `available >= quantity`.

`POST /api/v1/projects/{slug}/reserve` ("Reserve all"): body `ReserveProjectRequest { start, end }`, both required, ISO-8601 local date-time **without offset** (`Z` or `+02:00` → `400 MALFORMED_REQUEST`, same as the reservation requests since #233).
1. Unknown slug → `404 PROJECT_NOT_FOUND`; `end` not after `start` → `400 VALIDATION_FAILED`.
2. For each component, in file order: the `AVAILABLE` units of its `model`, lowest id first, that are free in the slot (`ReservationApi.isAssetFree`); the first `quantity` are picked. Fewer → `409 PROJECT_COMPONENT_UNAVAILABLE`, the `detail` names the model (also when the catalog has no unit of that model yet).
3. All picked units are booked in one call to Calin's `ReservationApi.bookBundle(currentUser, ids, start, end)`: all or nothing, one `bundleId`. It locks the assets and checks again, so its errors come back unchanged (`RESERVATION_CONFLICT` / `SLOT_HELD` if a unit was taken in the meantime, booking rules, `RESERVATION_LIMIT_REACHED` for students; admins skip the limit). No automatic retry: check availability again and retry. `reserve` itself runs without an outer transaction (#507), so `bookBundle` reads the fresh asset status.
4. The booking user is always the logged-in user (JWT), never a body field. The new bookings show in `GET /api/v1/reservations/me` with the same `bundleId`.

```json
// ProjectSearchResponse (returned by GET /api/v1/projects?q=termometru&lang=ro)
{
  "ambiguous": false,
  "items": [
    {
      "slug": "thermometer",
      "title": "Termometru digital",
      "summary": "Masoara temperatura ambientala cu un senzor DS18B20 si afiseaza valoarea pe un ecran LCD.",
      "difficulty": "BEGINNER",
      "estimatedHours": 3,
      "componentCount": 4,
      "score": 4
    }
  ]
}

// ProjectDetailsResponse (returned by GET /api/v1/projects/thermometer?lang=en&start=2026-11-16T10:00:00&end=2026-11-16T12:00:00)
{
  "slug": "thermometer",
  "title": "Digital thermometer",
  "summary": "Measure ambient temperature with a DS18B20 sensor and display it on an I2C LCD screen.",
  "difficulty": "BEGINNER",
  "estimatedHours": 3,
  "components": [
    {
      "model": "Arduino Uno R3",
      "quantity": 1,
      "why": "Reads the 1-Wire sensor and drives the I2C display.",
      "available": 2
    }
  ],
  "bringYourself": [
    "USB-B cable",
    "4.7 kOhm resistor"
  ],
  "steps": [
    {
      "title": "Wire the DS18B20 sensor",
      "text": "Connect VDD to 5V, GND to GND, and DQ to digital pin D2 with a 4.7 kOhm pull-up resistor to 5V."
    }
  ],
  "mistakes": [
    "Forgetting the 4.7 kOhm pull-up resistor on the data line (reads -127 C)."
  ],
  "slotChecked": true,
  "reservable": true
}

// ReserveProjectRequest (POST /api/v1/projects/oscilloscope-pwm/reserve)
{ "start": "2026-11-10T10:00:00", "end": "2026-11-10T12:00:00" }

// ReserveProjectResponse (201)
{
  "bundleId": "660ebcaa-aa01-473d-b769-4d22d1a6913e",
  "start": "2026-11-10T10:00:00",
  "end": "2026-11-10T12:00:00",
  "items": [
    { "assetId": 10, "assetName": "STM32F4-Discovery Kit 1", "model": "STM32F407G-DISC1" },
    { "assetId": 2, "assetName": "Rigol DS1054Z Digital Oscilloscope 2", "model": "DS1054Z" }
  ]
}

// 409 when a model is short in the slot
{ "status": 409, "code": "PROJECT_COMPONENT_UNAVAILABLE", "detail": "Not enough free units of 'DS1054Z' in this slot: need 1, found 0" }
```

---

### Pickup pass (Matei)

A 6-digit code that changes every 30 seconds proves at the lab desk that the person owns the account (like a bank's authenticator app). Nothing is stored: the code is `HMAC-SHA256(app.jwt.secret, "pickup-v1|userId|timeStep")` cut to 6 digits. Verification is a separate step; check-out and return (Calin) do not require it.

| Method & Path | Access | Request | Response | Errors |
|---|---|---|---|---|
| `GET /api/v1/users/me/pickup-pass` | any logged-in user | – | `200` `PickupPassResponse` | `401 UNAUTHORIZED` |
| `POST /api/v1/admin/pickup-pass/verify` | `ADMIN` | `VerifyPickupPassRequest` | `200` `PickupPassVerifiedResponse` + audit row `PICKUP_PASS_VERIFIED` (actor = the admin, entity `USER`) | `400 VALIDATION_FAILED` (no `userId`, or `code` not exactly 6 digits), `401 UNAUTHORIZED`, `403 FORBIDDEN`, `409 PICKUP_CODE_INVALID` |

`GET` response. `code` is a JSON **string** (leading zeros); `validForSeconds` counts down from 30 to 1:

```json
{ "code": "493027", "qrText": "campus-pickup:1:12:493027", "validForSeconds": 17 }
```

`POST` request and response. The current and the previous 30-second step are accepted, so a code is good for at most 60 seconds:

```json
{ "userId": 12, "code": "493027" }
```
```json
{ "userId": 12, "fullName": "Ana Pop", "email": "ana@campus.test" }
```

`409 PICKUP_CODE_INVALID` ("The code is wrong or has expired") is the one answer for a wrong code, an old code, an unknown user and a disabled user, so the endpoint does not reveal which accounts exist.

### Catalog endpoints — Categories & Lab Rooms (Liviu)

All endpoints below require a valid token (`401 UNAUTHORIZED`); `/api/v1/admin/**` endpoints require `ADMIN` (`403 FORBIDDEN` for `STUDENT`).

| Method & Path | Access | Response | Errors |
|---|---|---|---|
| `GET /api/v1/categories` | `STUDENT`, `ADMIN` | `200` `CategoryResponse[]` (sorted by `name`) | — |
| `POST /api/v1/admin/categories` | `ADMIN` | `201` `CategoryResponse` | `400 VALIDATION_FAILED`, `409 CATEGORY_NAME_TAKEN` |
| `PUT /api/v1/admin/categories/{id}` | `ADMIN` | `200` `CategoryResponse` | `400 VALIDATION_FAILED` / `INVALID_PARAMETER`, `404 CATEGORY_NOT_FOUND`, `409 CATEGORY_NAME_TAKEN` / `STALE_VERSION` (optional `version`; when sent, mismatch gives 409) |
| `DELETE /api/v1/admin/categories/{id}` | `ADMIN` | `204` | `400 INVALID_PARAMETER`, `404 CATEGORY_NOT_FOUND`, `409 CATEGORY_IN_USE` |
| `GET /api/v1/lab-rooms` | `STUDENT`, `ADMIN` | `200` `LabRoomResponse[]` (sorted by `code`) | — |
| `POST /api/v1/admin/lab-rooms` | `ADMIN` | `201` `LabRoomResponse` | `400 VALIDATION_FAILED` / `INVALID_PARAMETER` (uppercase code > 20 chars), `409 LAB_ROOM_CODE_TAKEN` |
| `PUT /api/v1/admin/lab-rooms/{id}` | `ADMIN` | `200` `LabRoomResponse` | `400 VALIDATION_FAILED` / `INVALID_PARAMETER`, `404 LAB_ROOM_NOT_FOUND`, `409 LAB_ROOM_CODE_TAKEN` / `STALE_VERSION` (optional `version`; when sent, mismatch gives 409) |
| `DELETE /api/v1/admin/lab-rooms/{id}` | `ADMIN` | `204` | `400 INVALID_PARAMETER`, `404 LAB_ROOM_NOT_FOUND`, `409 LAB_ROOM_IN_USE` |

```json
// CategoryRequest (optional version on PUT) / CategoryResponse
{ "id": 1, "name": "Oscilloscopes", "description": "Signal measurement equipment", "version": 0 }

// LabRoomRequest (optional version on PUT; code normalized to uppercase) / LabRoomResponse
{ "id": 1, "code": "EC105", "name": "Electronics Lab", "building": "EC", "version": 0 }
```

---

### Catalog endpoints — Assets Search, Details & Admin Inventory (Liviu)

All endpoints below require a valid token (`401 UNAUTHORIZED`); `/api/v1/admin/**` endpoints require `ADMIN` (`403 FORBIDDEN` for `STUDENT`).

| Method & Path | Access | Response | Errors |
|---|---|---|---|
| `GET /api/v1/assets` | `STUDENT`, `ADMIN` | `200` `PageResponse<AssetResponse>` | `400 INVALID_PARAMETER` |
| `GET /api/v1/assets/{id}` | `STUDENT`, `ADMIN` | `200` `AssetResponse` | `400 INVALID_PARAMETER`, `404 ASSET_NOT_FOUND` (retired assets return 404 for students) |
| `POST /api/v1/admin/assets` | `ADMIN` | `201` `AssetResponse` | `400 VALIDATION_FAILED` / `INVALID_PARAMETER` (uppercase serial > 100 chars), `404 CATEGORY_NOT_FOUND` / `LAB_ROOM_NOT_FOUND`, `409 SERIAL_NUMBER_TAKEN` |
| `PUT /api/v1/admin/assets/{id}` | `ADMIN` | `200` `AssetResponse` | `400 VALIDATION_FAILED` / `INVALID_PARAMETER`, `404 ASSET_NOT_FOUND` / `CATEGORY_NOT_FOUND` / `LAB_ROOM_NOT_FOUND`, `409 ASSET_RETIRED` / `STALE_VERSION` (optional `version`; when sent, mismatch gives 409) |
| `POST /api/v1/admin/assets/{id}/retire` | `ADMIN` | `200` `AssetResponse` (`status: "RETIRED"`) | `400 INVALID_PARAMETER`, `404 ASSET_NOT_FOUND`, `409 ASSET_RETIRED` |

`GET /api/v1/assets` optional query parameters:
- `search`: case-insensitive substring match across `name`, `model`, and `serialNumber`
- `categoryId`: numeric category ID
- `labRoomId`: numeric lab room ID
- `status`: `AVAILABLE | UNDER_MAINTENANCE | RETIRED` (retired items are hidden from `STUDENT` searches; `ADMIN` sees all statuses)
- `page` (default `0`, `>= 0`), `size` (default `20`, `1..100`), `sort` (default `name,asc`; whitelisted fields: `name`, `model`, `serialNumber`, `status`, `createdAt`, `updatedAt`, direction `asc` or `desc`)

```json
// CreateAssetRequest
{
  "name": "Rigol DS1054Z no. 1",
  "model": "Rigol DS1054Z",
  "serialNumber": "DS1ZA2419003",
  "description": "4-channel digital oscilloscope",
  "categoryId": 2,
  "labRoomId": 1
}

// AssetResponse
{
  "id": 7,
  "name": "Rigol DS1054Z no. 1",
  "model": "Rigol DS1054Z",
  "serialNumber": "DS1ZA2419003",
  "description": "4-channel digital oscilloscope",
  "status": "AVAILABLE",
  "categoryId": 2,
  "categoryName": "Oscilloscopes",
  "labRoomId": 1,
  "labRoomCode": "EC105",
  "labRoomName": "Electronics Lab",
  "version": 0,
  "createdAt": "2026-10-29T12:00:00",
  "updatedAt": "2026-10-29T12:00:00"
}
```

---

### Audit log endpoints (Liviu)

All endpoints below require a valid token (`401 UNAUTHORIZED`); `/api/v1/admin/**` endpoints require `ADMIN` (`403 FORBIDDEN` for `STUDENT`).

| Method & Path | Access | Response | Errors |
|---|---|---|---|
| `GET /api/v1/admin/audit-logs` (alias: `GET /api/v1/admin/audit-log`) | `ADMIN` | `200` `PageResponse<AuditLogResponse>` | `400 INVALID_PARAMETER`, `401`, `403` |

`GET /api/v1/admin/audit-logs` optional query parameters:
- `actorId`: ID of the user who performed the action (numeric; `null` for automated system background jobs)
- `action`: machine-readable action code, e.g. `ASSET_RETIRED`, `USER_DISABLED` (case-insensitive)
- `entityType`: target domain type, e.g. `ASSET`, `USER`, `INCIDENT`, `RESERVATION` (case-insensitive)
- `entityId`: ID of the affected entity (numeric)
- `from`: start timestamp filter (ISO-8601 local time without offset, e.g. `2026-11-01T00:00:00`, inclusive; timezone offsets like `Z` or `+05:00` rejected with `400 INVALID_PARAMETER`)
- `to`: end timestamp filter (ISO-8601 local time without offset, e.g. `2026-11-08T23:59:59`, inclusive; timezone offsets rejected with `400 INVALID_PARAMETER`; rejected if `from > to`)
- `page`: zero-based page index (default `0`, `>= 0`)
- `size`: page size (default `20`, `1..100`)
- `sort`: sort property and direction (default `createdAt,desc`; whitelisted fields: `createdAt`, `id`, `action`, `entityType`, `actorId`, `entityId`, direction `asc` or `desc`; deterministic secondary tie-breaking on `id`)

```json
// AuditLogResponse
{
  "id": 1,
  "actorId": 3,
  "action": "ASSET_RETIRED",
  "entityType": "ASSET",
  "entityId": 12,
  "details": "Retired damaged multimeter",
  "createdAt": "2026-11-08T10:00:00"
}
```

---

### Calendar feed (Calin)

Authenticated settings endpoints for the logged-in user's private iCalendar subscription link (the user ID comes from `CurrentUser.id()`). Only the SHA-256 hash of the 32-byte random token is persisted in `calendar_feeds`, so the full path is returned once on creation.

| Method & Path | Access | Response | Errors |
|---|---|---|---|
| `GET /api/v1/reservations/me/calendar-feed` | any logged-in user | `200` `CalendarFeedStatusResponse` (`{ "enabled": boolean }`) | `401 UNAUTHORIZED` |
| `POST /api/v1/reservations/me/calendar-feed` | any logged-in user | `201` `CalendarFeedCreatedResponse` (`{ "path": "/api/v1/calendar/<token>.ics" }`); replaces any existing link and writes audit `CALENDAR_FEED_CREATED` (entity `USER`) | `401 UNAUTHORIZED` |
| `DELETE /api/v1/reservations/me/calendar-feed` | any logged-in user | `204` No Content (idempotent when no link exists); writes audit `CALENDAR_FEED_REVOKED` (entity `USER`) only when a link existed | `401 UNAUTHORIZED` |
| `GET /api/v1/calendar/{token}.ics` | public (secret token in path; `SecurityConfig` `permitAll`) | `200` `text/calendar;charset=UTF-8`, `Cache-Control: no-store`, RFC 5545 `VCALENDAR` of reservations overlapping `[now - 30d, now + 30d]` (`CONFIRMED`, `CHECKED_OUT`, `OVERDUE`, `RETURNED`) with UTC timestamps | `404 CALENDAR_FEED_NOT_FOUND` (malformed, unknown, replaced, revoked token, or disabled/deleted user) |

```json
// CalendarFeedStatusResponse (GET /api/v1/reservations/me/calendar-feed)
{ "enabled": true }

// CalendarFeedCreatedResponse (POST /api/v1/reservations/me/calendar-feed)
{ "path": "/api/v1/calendar/aB3dEf...43chars...XyZ.ics" }
```

### Live updates (Liviu)

Server-Sent Events (SSE) stream for pushing notifications to open browser tabs in real time. Clients connect using `fetch` with the normal `Authorization: Bearer <token>` header (never placing JWTs in query parameters).

| Method & Path | Access | Response | Errors |
|---|---|---|---|
| `GET /api/v1/live/stream` | any logged-in user | `200` `text/event-stream`, `Cache-Control: no-store` (response stays open up to 10 minutes; `:hb` comment heartbeat every 20 s; `event: notification` JSON frames) | `401 UNAUTHORIZED`, `409 LIVE_STREAM_LIMIT` (more than 8 active open streams for the same user; dead closed-tab emitters are probed and evicted before returning 409) |

```text
:hb

event: notification
data: {"type":"NOTIFICATION","title":"Reservation Reassigned","message":"Your reservation #12 (Mon, 3 Nov 14:00–16:00) has been moved from Oscilloscope DS1054Z #1 to Oscilloscope DS1054Z #3 (same model substitute) due to equipment maintenance.","at":"2026-11-20T10:42:07"}
```

### Admin notifications (Liviu)

Direct admin-to-student messaging (#432). Scoped to a `userId` (not a booking or incident) so `notification` does not depend on `reservation` or `incident`.

| Method & Path | Access | Request | Response | Errors |
|---|---|---|---|---|
| `POST /api/v1/admin/notifications/users/{userId}` | admin | `{"subject": "Late return", "body": "Please return Oscilloscope #1."}` (`subject` 1–150 chars, `body` 1–2000 chars, trimmed) | `204 No Content`. Records an `ADMIN_MESSAGE_SENT` audit entry (`entityType = USER`, `entityId = userId`, `details = "Subject: <subject>"`) and dispatches `NotificationService.notifyUser(...)` after commit (live SSE toast + e-mail in prod unless opted out) | `400 VALIDATION_FAILED`, `401 UNAUTHORIZED`, `403 FORBIDDEN`, `404 USER_NOT_FOUND` |

### Saved notification inbox (Liviu)

Persistent in-app notification history (`notifications` table, #411). Every endpoint reads the user ID from the JWT (`CurrentUser`).

| Method & Path | Access | Response | Errors |
|---|---|---|---|
| `GET /api/v1/notifications/me?page=0&size=20` | any logged-in user | `200` + `PageResponse<NotificationResponse>` (`id`, `subject`, `body`, `createdAt`, `readAt`), newest first (`createdAt DESC, id DESC`) | `400 INVALID_PARAMETER`, `401 UNAUTHORIZED` |
| `GET /api/v1/notifications/me/unread-count` | any logged-in user | `200 {"unreadCount": 3}` | `401 UNAUTHORIZED` |
| `POST /api/v1/notifications/me/read-all` | any logged-in user | `204 No Content`. Marks every unread notification of the logged-in user as read | `401 UNAUTHORIZED` |
| `POST /api/v1/notifications/me/{id}/read` | any logged-in user | `204 No Content`. Marks one notification owned by the logged-in user as read (idempotent) | `401 UNAUTHORIZED`, `404 NOTIFICATION_NOT_FOUND` (missing or owned by another user) |
