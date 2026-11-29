# Rate limit on login and register (Necula Matei)

**Role:** Member 1, Cloud, Security & Auth
**Date:** 2026-11-29
**Branch / PR:** `feat/auth-rate-limiting` (#TBD)
**See also:** `documentation/Necula_Matei/05-security-error-json.md`, `docs/report/security.md` §9, `docs/api-contract.md` §2, §3

---

## Part 1: In simple terms

Until now anyone could try thousands of passwords per minute on the login page, or create thousands of accounts in a row. The only brake was that checking a password takes about a tenth of a second. This PR adds a bouncer in front of the login and register doors.

1. **Count the tries:** the app remembers, for each visitor (by internet address), when their last login and register tries happened. It keeps this in memory only.
2. **Set the limits:** a visitor may try to log in 10 times in any 60 seconds, and register 5 times in any 5 minutes. The two counts are separate.
3. **Say no politely:** the 11th try gets "429 Too many attempts, try again in N seconds", with the waiting time in a `Retry-After` header. After the wait, tries work again.
4. **Find the real visitor:** on AWS every request comes through CloudFront, so the app would see CloudFront's address for every student and block the whole class together. In prod the app reads the real address CloudFront writes in the `X-Forwarded-For` header. Only the last entry of that header is trusted, because the visitor can fake the earlier ones.
5. **Don't run out of memory:** at most 10,000 visitors are remembered. Idle ones are forgotten first; if everyone is active, new visitors are refused instead of throwing out old ones (otherwise an attacker could wipe their own count by flooding us with fake addresses).

Result: guessing passwords is capped at 10 per minute per address. Tests are switched off for this rule except the ones that test it. The frontend has no friendly text for the new error yet; it shows the message from the server ("Try again in N seconds").

---

## Part 2: Technical details

### Files

| File | New / changed | What |
|---|---|---|
| `backend/src/main/java/com/campus/config/AuthRateLimiter.java` | new | Sliding window per key in `HashMap<String, ArrayDeque<Instant>>`, `synchronized`, shared `Clock`. `tryLogin` / `tryRegister` return 0 (allowed, counted) or the seconds to wait |
| `backend/src/main/java/com/campus/config/AuthRateLimitFilter.java` | new | `OncePerRequestFilter` for `POST /api/v1/auth/login` and `/register`; works out the client, asks the limiter, writes 429. Not a `@Component` (see below) |
| `backend/src/main/java/com/campus/config/AuthRateLimitProperties.java` | new | `app.auth.rate-limit.*` settings |
| `backend/src/main/java/com/campus/config/SecurityConfig.java` | changed | Adds the filter before `BearerTokenAuthenticationFilter`, only when the limiter and properties beans exist (`ObjectProvider`) |
| `backend/src/main/java/com/campus/config/SecurityErrorHandler.java` | changed | `writeTooManyRequests`: 429 `ProblemDetail`, `code` `RATE_LIMIT_EXCEEDED`, `Retry-After` header |
| `backend/src/main/java/com/campus/user/web/AuthController.java` | changed | Swagger `@ApiResponse` 429 with the `Retry-After` header on login and register |
| `backend/src/main/resources/application.yml` | changed | Defaults: 10 logins / 1 m, 5 registers / 5 m, `max-tracked-clients` 10000, `trust-forwarded-for: false` |
| `backend/src/main/resources/application-prod.yml` | changed | `trust-forwarded-for: true` |
| `backend/src/test/resources/application-test.yml` | changed | `enabled: false`, so no other test is throttled |
| `backend/src/test/java/com/campus/config/AuthRateLimiterTest.java` | new | Window, `Retry-After` rounding, separate counts, memory cap |
| `backend/src/test/java/com/campus/config/AuthRateLimitFilterTest.java` | new | 429 body and header, only the two POSTs counted, disabled, `X-Forwarded-For`, IPv6 |
| `backend/src/test/java/com/campus/config/AuthRateLimitIT.java` | new | Full app: 429 on login and register, `GET /auth/ping` untouched, a second IP unaffected |
| `docs/api-contract.md` | changed | 429 status, rate-limit rows in §2 and §3, `RATE_LIMIT_EXCEEDED` in the error codes |
| `docs/report/security.md` | changed | §9 limitation row updated |

### Design choices

| Choice | Why |
|---|---|
| Sliding window, not a counter reset every minute | A counter that resets on the minute lets a client fit 2N attempts around the reset |
| In memory, one `synchronized` map | We run one EC2 server. A check takes microseconds next to ~100 ms of BCrypt, so the lock costs nothing. A first draft with a concurrent map and per-key tricks was more code and harder to explain, so it was dropped |
| Blocked attempts are not stored | A list never holds more than the max; waiting is not made longer by retrying |
| `Retry-After` rounded up, at least 1 | A client that waits exactly that long really gets through; `Retry-After: 0` would invite an instant retry |
| Filter placed before `BearerTokenAuthenticationFilter` | The 429 comes before the token check, and before `AuthService` spends BCrypt time on the attempt |
| Filter is not a `@Component` | Boot would also register a `Filter` bean as a global servlet filter, and teammates' `@WebMvcTest` slices that import `SecurityConfig` would fail without the `Clock` bean. `SecurityConfig` builds it, and leaves it out when the beans are missing |
| Client = last `X-Forwarded-For` entry, only with `trust-forwarded-for` (prod) | `infra/security_groups.tf` lets only CloudFront reach port 8080, and CloudFront appends the viewer IP last. Earlier entries are client-controlled. Locally the header is ignored, so anyone can't dodge the limit by sending it |
| IPv6 counted per /64 | One home or phone network owns billions of addresses; per-address counting would let an attacker rotate for free |
| Junk header value counts as one `invalid` client | Garbage can't fill the memory cap with distinct keys. `InetAddress.ofLiteral` only parses, no DNS lookup |
| Cap of 10,000 clients; idle forgotten, else newcomers get 429 | Memory stays bounded; nobody is evicted, so flooding with new addresses can't reset someone's count |

### How it connects to teammates' modules

| Module | Link |
|---|---|
| Liviu, `common.error` | The 429 uses the same `ProblemDetail` shape as his `GlobalExceptionHandler`, written by hand in `SecurityErrorHandler` because the filter runs before any controller |
| Calin, `common.time` | The limiter uses his shared `Clock` bean; tests use a fixed/movable clock |
| Stefania, frontend | `frontend/src/api/errorMessages.ts` has no text for `RATE_LIMIT_EXCEEDED`, so users see the server's `detail`. Stefania: add a friendly message if wanted |
| Matei, `infra/` | Trust in `X-Forwarded-For` depends on the CloudFront-only security group rule |

### How it was tested

| Command | Result |
|---|---|
| `cd backend && ./gradlew spotlessApply build` | BUILD SUCCESSFUL, 1,493 tests green (the three new classes included) |

Not tried on AWS yet.

### Problems hit and fixes

| Problem | Fix |
|---|---|
| First draft used `server.forward-headers-strategy` to get the real IP. Behind CloudFront it did nothing: Tomcat only trusts the header from private IPs, CloudFront's are public, so all students shared one address | Read the last `X-Forwarded-For` entry ourselves, behind a prod-only switch |
| IPv6 visitors could change address on every try | Count per /64 network |
| First draft used a concurrent map with extra bookkeeping | One `synchronized` `HashMap`, simpler and still correct |
| A window shorter than a second returned `Retry-After: 0` | Round up, minimum 1 |

### Known limits

| Limit | Note |
|---|---|
| Per IP only, no per-account lockout | An attacker with many addresses can still try one account slowly |
| Users behind one NAT (e.g. campus Wi-Fi) share one budget | Limits are settings (`app.auth.rate-limit.*`) |
| Single server, in memory | A restart forgets the counts; several servers would each count alone |
| Not tried on AWS | After the first deploy, check once that CloudFront really sends the viewer IP as the last `X-Forwarded-For` entry |
