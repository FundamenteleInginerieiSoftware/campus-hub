# Rate limit on login and register (Necula Matei)

**Role:** Member 1, Cloud, Security & Auth
**Date:** 2026-11-29
**Branch / PR:** `feat/auth-rate-limiting` (#388)
**See also:** `documentation/Necula_Matei/05-security-error-json.md`, `docs/report/security.md` §9, `docs/api-contract.md` §2, §3

---

## Part 1: In simple terms

Until now anyone could try thousands of passwords per minute on the login page, or create thousands of accounts in a row. The only brake was that checking a password takes about a tenth of a second. This PR adds a bouncer in front of the login and register doors.

1. **Count the tries:** the app remembers, for each visitor (by internet address), when they last typed a wrong password, when they last logged in at all, and when they last registered. A login that works stops counting as a wrong password once it finishes, so a class behind the campus Wi-Fi can log in at the start of a lab; only when more than 10 of them are being checked at the very same moment do the extra ones get "try again" for a second or so. It keeps this in memory only.
2. **Set the limits:** a visitor may get the password wrong 10 times in any 60 seconds, log in 60 times in any 60 seconds (also with the right password, because every check costs the server a tenth of a second of work), and register 5 times in any 5 minutes. The counts are separate.
3. **Say no politely:** the 11th try gets "429 Too many attempts, try again in N seconds", with the waiting time in a `Retry-After` header. After the wait, tries work again.
4. **Find the real visitor:** on AWS every request comes through CloudFront, so the app would see CloudFront's address for every student and block the whole class together. In prod the app reads the real address CloudFront writes in the `X-Forwarded-For` header. Only the last entry of the last line of that header is trusted, because the visitor can fake the earlier ones (and can even send a whole extra line).
5. **Don't run out of memory:** at most 10,000 counts are remembered (a visitor uses up to three: wrong passwords, all logins, registrations). When the list is full, the visitor who has been quiet the longest is forgotten. New visitors are never turned away, otherwise an attacker with many addresses could fill the list and lock everyone else out.

Result: guessing passwords is capped at 10 wrong guesses per minute per address, and one address can't keep the server busy with more than about one password check a second. Tests are switched off for this rule except the ones that test it. The frontend has no friendly text for the new error yet; it shows the message from the server ("Try again in N seconds").

---

## Part 2: Technical details

### Files

| File | New / changed | What |
|---|---|---|
| `backend/src/main/java/com/campus/config/AuthRateLimiter.java` | new | Sliding window per key in a `LinkedHashMap<String, ArrayDeque<Instant>>` in access order (LRU: the entry quiet the longest is dropped when full), `synchronized`, shared `Clock`. Keys `login` (failed logins), `login-all` (every login), `register`. `tryLogin` / `tryRegister` return an `Attempt(waitSeconds, time)`: 0 = allowed and counted at `time`, else the seconds to wait; `loginSucceeded(client, time)` takes exactly that failed-login time back |
| `backend/src/main/java/com/campus/config/AuthRateLimitFilter.java` | new | `OncePerRequestFilter` for `POST /api/v1/auth/login` and `/register`; works out the client, asks the limiter, writes 429; after the chain, gives the login's failed-login slot back (by its time) unless the answer was 401. Not a `@Component` (see below) |
| `backend/src/main/java/com/campus/config/AuthRateLimitProperties.java` | new | `app.auth.rate-limit.*` settings, validated (`@Min(1)`, windows `@DurationMin(seconds = 1)`) |
| `backend/src/main/java/com/campus/config/SecurityConfig.java` | changed | Adds the filter before `BearerTokenAuthenticationFilter`, only when the limiter and properties beans exist (`ObjectProvider`) |
| `backend/src/main/java/com/campus/config/SecurityErrorHandler.java` | changed | `writeTooManyRequests`: 429 `ProblemDetail`, `code` `RATE_LIMIT_EXCEEDED`, `Retry-After` header |
| `backend/src/main/java/com/campus/user/web/AuthController.java` | changed | Swagger `@ApiResponse` 429 with the `Retry-After` header on login and register |
| `backend/src/main/resources/application.yml` | changed | Defaults: 10 failed logins and 60 logins in all / 1 m (`max-login-requests`), 5 registers / 5 m, `max-tracked-clients` 10000, `trust-forwarded-for: false` |
| `backend/src/main/resources/application-prod.yml` | changed | `trust-forwarded-for: true` |
| `backend/src/test/resources/application-test.yml` | changed | `enabled: false`, so no other test is throttled |
| `backend/src/test/java/com/campus/config/AuthRateLimiterTest.java` | new | Window, `Retry-After` rounding, separate counts, a login that worked gives its own slot back (not the newest guess's), the all-logins limit stops successful logins too, the longer of the two login waits wins, parallel logins counted while running, full map drops the quietest client |
| `backend/src/test/java/com/campus/config/AuthRateLimitFilterTest.java` | new | 429 body and header, successful logins don't count as failures, every register counts, only the two POSTs counted, disabled, `X-Forwarded-For` (last entry of the last line), IPv6 |
| `backend/src/test/java/com/campus/config/AuthRateLimitIT.java` | new | Full app with the real limits: 11th failed login and 6th register get 429, 60 good logins work and the 61st gets 429, `GET /auth/ping` untouched, a second IP unaffected |
| `docs/api-contract.md` | changed | 429 status, rate-limit rows in §2 and §3, `RATE_LIMIT_EXCEEDED` in the error codes |
| `docs/report/security.md` | changed | §9 limitation row updated |

### Design choices

| Choice | Why |
|---|---|
| Sliding window, not a counter reset every minute | A counter that resets on the minute lets a client fit 2N attempts around the reset |
| In memory, one `synchronized` map | We run one EC2 server. A check takes microseconds next to ~100 ms of BCrypt, so the lock costs nothing. A first draft with a concurrent map and per-key tricks was more code and harder to explain, so it was dropped |
| Blocked attempts are not stored | A list never holds more than the max; waiting is not made longer by retrying |
| Failed-login limit counts only wrong passwords (401); register counts every attempt | Successful logins don't use up the 10 guesses once they finish, so a class behind one NAT can log in at the start of a lab (more than 10 being checked at the same instant still get 429 for a moment). Accounts must not be created in bulk, so a successful registration still counts |
| Second, looser limit on all logins (60 per minute, own `login-all` key, never given back) | Without it a correct password in a loop was unlimited, and every login costs ~100 ms of BCrypt: one IP could keep the 2-vCPU server busy. 60 a minute is about one check a second per client, far above what a person needs |
| A login is counted when it starts; the failed-login slot is given back (that exact time) when the answer isn't 401 | Counting only after the answer would let 100 parallel guesses all pass the check before the first one fails. Giving back by time removes this login's own entry, not a later guess's |
| Refused: nothing counted, the longer wait is returned | Retrying while blocked never makes the wait longer; a client told to wait the shorter time would just get another 429 |
| `Retry-After` rounded up, at least 1 | A client that waits exactly that long really gets through; `Retry-After: 0` would invite an instant retry |
| Filter placed before `BearerTokenAuthenticationFilter` | The 429 comes before the token check, and before `AuthService` spends BCrypt time on the attempt. Because every login counts towards `max-login-requests`, one client gets at most 60 BCrypt checks a minute |
| Filter is not a `@Component` | Boot would also register a `Filter` bean as a global servlet filter, and teammates' `@WebMvcTest` slices that import `SecurityConfig` would fail without the `Clock` bean. `SecurityConfig` builds it, and leaves it out when the beans are missing |
| Client = last entry of the last `X-Forwarded-For` line, only with `trust-forwarded-for` (prod) | `infra/security_groups.tf` opens port 8080 only to CloudFront's global origin-facing prefix list, and CloudFront appends the viewer IP last. Earlier entries, and a whole extra header line, are client-controlled (`getHeader` would read only the first line). Locally the header is ignored, so anyone can't dodge the limit by sending it |
| IPv6 counted per /64 | One home or phone network owns billions of addresses; per-address counting would let an attacker rotate for free |
| Junk header value counts as one `invalid` client | Garbage can't fill the memory cap with distinct keys. `InetAddress.ofLiteral` only parses, no DNS lookup |
| Cap of 10,000 entries; when full, the least recently seen is dropped (`LinkedHashMap` access order + `removeEldestEntry`) | Memory stays bounded. One client uses up to three entries (`login`, `login-all`, `register`), so a few thousand IPv6 /64s are enough to fill it. Refusing newcomers instead was a cheap global lockout. Dropping a count is fine: an attacker who owns that many networks already gets 10 guesses a minute from each |

### How it connects to teammates' modules

| Module | Link |
|---|---|
| Liviu, `common.error` | The 429 uses the same `ProblemDetail` shape as his `GlobalExceptionHandler`, written by hand in `SecurityErrorHandler` because the filter runs before any controller |
| Calin, `common.time` | The limiter uses his shared `Clock` bean; tests use a fixed/movable clock |
| Stefania, frontend | `frontend/src/api/errorMessages.ts` has no text for `RATE_LIMIT_EXCEEDED`, so users see the server's `detail`. Stefania: add a friendly message if wanted |
| Matei, `infra/` | Trust in `X-Forwarded-For` depends on the security group rule that opens port 8080 only to CloudFront's prefix list |

### How it was tested

| Command | Result |
|---|---|
| `cd backend && ./gradlew spotlessApply build` | BUILD SUCCESSFUL, 1,527 tests green (the three new classes included), against PostgreSQL with `max_connections=100` like CI |

Not tried on AWS yet.

### Problems hit and fixes

| Problem | Fix |
|---|---|
| First draft used `server.forward-headers-strategy` to get the real IP. Behind CloudFront it did nothing: Tomcat only trusts the header from private IPs, CloudFront's are public, so all students shared one address | Read the last `X-Forwarded-For` entry ourselves, behind a prod-only switch |
| IPv6 visitors could change address on every try | Count per /64 network |
| First draft used a concurrent map with extra bookkeeping | One `synchronized` `LinkedHashMap` (LRU), simpler and still correct |
| A window shorter than a second returned `Retry-After: 0` | Round up, minimum 1; windows under 1 s are now refused at startup (`@DurationMin`) |
| Review: CI red, 18 `ReservationConcurrencyIT` tests failed. `AuthRateLimitIT` had its own `@TestPropertySource`, so Spring built a second cached context with a second database pool and PostgreSQL (100 connections in CI) ran out | No `@TestPropertySource`: the IT shares the cached context and switches the properties bean on in `@BeforeEach` and off in `@AfterEach`; distinct IPs per test keep the counts apart |
| Review: a full map refused every new client, a cheap lockout of everyone | Drop the least recently seen client instead (LRU) |
| Review: `getHeader("X-Forwarded-For")` reads only the first header line, so a second line let a client choose its IP | Read the last line (`getHeaders`), then its last entry |
| Review: every login counted, so a class behind one NAT was blocked together | Count only 401 answers; register still counts everything |
| Review: one WARN line per blocked request would let an attacker flood the log | Logged at DEBUG |
| Review: once only failures counted, a correct password in a loop was unlimited, ~100 BCrypt checks a second from one IP | Second limit on all logins (`max-login-requests` 60 per `login-window`, never given back), checked together with the failure limit |
| Review: `loginSucceeded` used `pollLast()`, which removed the newest time, possibly a wrong guess that started later, so the good login's own time kept counting and a later guess could slip in | `tryLogin` returns the time it counted; `loginSucceeded` removes exactly that time (`removeLastOccurrence`) |

### Known limits

| Limit | Note |
|---|---|
| Per IP only, no per-account lockout | An attacker with many addresses can still try one account slowly |
| Users behind one NAT (e.g. campus Wi-Fi) share one budget | 60 logins a minute and 10 wrong passwords a minute for the whole NAT; limits are settings (`app.auth.rate-limit.*`) |
| Single server, in memory | A restart forgets the counts; several servers would each count alone |
| Not tried on AWS | After the first deploy, check once that CloudFront really sends the viewer IP as the last `X-Forwarded-For` entry: 12 failed `POST /api/v1/auth/login` with two `X-Forwarded-For` lines and a different first line each time must get 429 from the 11th (done 30 Nov, see `86-w10-ops-results.md`). The probes put your own IP into a ~60 s 429 window: wait 60 s before logging in from the same IP. |
| Any CloudFront distribution can reach port 8080 | The security group allows CloudFront's global origin-facing prefix list, i.e. every CloudFront distribution, not only ours, so someone could put their own distribution in front of our server and the server can't tell it from ours. A secret origin header that only our distribution adds is a planned follow-up (separate infra PR) |
| Full map drops the quietest client | An attacker with a few thousand networks (a client uses up to three of the 10,000 entries) can push a count out; they already get 10 guesses a minute from each network |
