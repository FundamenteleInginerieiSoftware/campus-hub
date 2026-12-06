# Interactive demo presenter cockpit (Necula Matei)

**Role:** Member 1, Cloud, Security & Auth
**Date:** 2026-12-06
**Branch / PR:** `feat/infra-demo-cockpit` (#551)
**See also:** `docs/demo-script.md` §1, §2, §4 and §4b, `docs/runbook.md` §3, `documentation/Necula_Matei/119-demo-prep-script.md`

---

## Part 1: In simple terms

Preparing and presenting the live teacher demo takes coordinated clicks across two browser windows (Window A as the student, Window B as the admin at the desk) plus running `demo-prep.sh` before and between runs. Missing a slot check, mistiming the 15-minute check-out window, or forgetting where a modal or button sits breaks the flow on a projector.

`node infra/scripts/demo-cockpit.mjs` (or `--local` for a local laptop run) opens a local-only **Demo Presenter Cockpit** web desk at `http://127.0.0.1:4321`. `infra/scripts/demo-prep.sh` stays intact as the CLI fallback.

| What the cockpit gives the presenter | How it helps during prep and the live demo |
|---|---|
| **Zero-setup target & secret auto-load** | Picks up AWS (`terraform output`, AWS SSM `/campus/ADMIN_EMAIL`, `~/.config/campus/demo-student.env` / `~/campus-demo-video/env.sh`) or Local presets (`http://localhost:8080`, `admin@campus.test`, `student1@campus.test`) in Node memory; the browser never sees passwords or full e-mail addresses |
| **Live readiness strip & backstage bench** | Polls health, the 5 demo oscilloscopes (`Unit 1`, `Unit 2`, `Rigol 3`, `Keysight 1`, `Keysight 2`), the student's active bookings, open incidents on demo units, and shows `READY FOR PREP`, `READY FOR DEMO`, or `NOT READY` with exact reasons |
| **One-click Prepare, Auto-checkout, Reset & Seed** | **Prepare demo** clears dirty demo state, books A and B on Unit 1, and checks A out immediately if its window is open—or arms an **Auto-checkout** countdown that checks A out automatically the moment its `[-15m, +30m]` window opens. **Reset demo** cleans demo incidents, tracked blocker bookings, and demo student bookings while leaving other students and assets untouched. **Seed catalog** populates the 6 categories, 3 rooms, 35 assets, and demo student on an empty deployment |
| **12-step presenter stage & Q&A variants** | Walks through every step of `docs/demo-script.md` §2 (*Say*, *Click*, *Watch for*, channel badge `A` / `B` / `Pause`, keyboard shortcuts `Space` / `Arrows` / `D` / `R`), lights up live verified milestone badges, and keeps the **Variants** (incl. one-click P4 2 LOW incidents and No-substitute blockers), **Plan B**, and **Who answers** tables beside the cue card |
| **Optional Playwright dual-window driver** | **Launch windows** opens Student (Window A, left half) and Admin (Window B, right half) Chromium windows side by side with real e-mails masked on screen. **Drive step** navigates, fills Step 3's incident with an in-memory cracked-oscilloscope PNG, watches Window A's 8-second toast, returns Unit 1, and resolves the incident. If Playwright is absent, **Open page** deep links still work manually |

---

## Part 2: Technical details

### Files added and changed

| File | Status | What it does |
|---|---|---|
| `infra/scripts/demo-cockpit.mjs` | new | Loopback-only (`127.0.0.1`) HTTP Backend-for-Frontend (BFF) server, CLI parser (`--port`, `--local`, `--no-open`, `--help`), strict security headers, CSRF gates, secret scrubbing, and route handlers |
| `infra/scripts/demo-cockpit/time.mjs` | new | `Europe/Bucharest` wall-clock arithmetic (`Intl.DateTimeFormat`, two-step UTC refinement across EET/EEST DST gaps), slot validation mirroring Calin's `ReservationSlotValidator`, `chooseDefaultSlots`, and `[-15m, +30m]` `checkoutWindowFor` |
| `infra/scripts/demo-cockpit/config.mjs` | new | Line-by-line `demo-student.env` / `env.sh` parser (never spawns `bash`), `terraform`/`aws` allow-listed `execFile` lookups, local presets, `maskEmail`, and `sanitizeConfigForUi` |
| `infra/scripts/demo-cockpit/steps.mjs` | new | Verbatim metadata from `docs/demo-script.md` & `demo-data.sh`: 5 demo serials/labels, 12 `DEMO_STEPS`, 7 `PLAN_B` rows, 4 `VARIANTS`, 4 `WHO_ANSWERS` owners, and `SEED_CATALOG` (`6 + 3 + 35`) |
| `infra/scripts/demo-cockpit/api.mjs` | new | Live REST orchestrator in Node memory: single-flight JWT cache, per-role 401/429 login cooldowns, `getState` + `detectedStepProgress`, `prepareDemo`, `checkoutNow` + `armAutoCheckoutTimer`, `resetDemo`, `seedDemoData`, `setupVariantP4`, `setupVariantNoSub` |
| `infra/scripts/demo-cockpit/driver.mjs` | new | Optional Playwright dual-window driver (`findPlaywrightModule`, `launchWindows`, `driveStep` 1–12, `driveVariant`), DOM e-mail masker init script, in-memory 160×100 damaged-display PNG generator (`buildSampleDamagePng`), and secret scrubber |
| `infra/scripts/demo-cockpit/public/index.html` | new | Zero-dependency Lab Cue Desk UI markup with runtime `__COCKPIT_TOKEN__` meta injection and modal `<dialog>` for target overrides |
| `infra/scripts/demo-cockpit/public/styles.css` | new | Lab Cue Desk palette tokens, channel badges (`A` blue / `B` amber), responsive `980px` 2-column grid, `:focus-visible`, and `prefers-reduced-motion` |
| `infra/scripts/demo-cockpit/public/app.js` | new | Strict-CSP browser controller using `createElement`/`textContent`/`replaceChildren` only, 3s pause-on-hidden polling, countdown timer, and guarded keyboard shortcuts |
| `infra/scripts/demo-cockpit/test/cockpit.test.mjs` | new | `node:test` unit and integration suite (64 tests across 7 suites covering time/DST, config parsing, step data, API orchestration, Playwright driver, BFF security, and UI DOM/CSP safety) |
| `docs/runbook.md` | changed | §3 pointer right after the `demo-prep.sh` block showing `node infra/scripts/demo-cockpit.mjs` and `--local` |
| `docs/demo-script.md` | changed | Brief pointers in §1 P2, §1 P5, and §4b (AWS and Local lines) alongside `demo-prep.sh` |

### Architecture, security & BFF design

| Control | Implementation | Why |
|---|---|---|
| **Loopback & DNS-rebinding gate** | `server.listen(port, '127.0.0.1')`; every request requires `Host` matching `/^(?:127\.0\.0\.1\|localhost)(?::\d+)?$/` (`403`) and `GET`/`POST` only (`405`) | Keeps the local cockpit unreachable from LAN peers and blocks DNS-rebinding pages from hitting `/api/*` |
| **Strict response headers** | `Content-Security-Policy` (`default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; object-src 'none'`), `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Cache-Control: no-store`, `Referrer-Policy: no-referrer`, `Permissions-Policy` | Blocks inline script/style injection, framing, MIME sniffing, and browser caching of live operational state |
| **CSRF & session binding on `POST`** | `assertPostSecurity` validates `Origin` against exact `127.0.0.1`/`localhost` + `boundPort`, checks `Sec-Fetch-Site` (`same-origin` \| `none`), and compares both `__cockpit_sid` (`HttpOnly; SameSite=Strict; Path=/`) cookie and `X-Cockpit-Token` header with `crypto.timingSafeEqual` | Stops cross-origin pages or local processes without the HTML-injected token + HttpOnly cookie from triggering `prep`/`reset`/`driver` actions |
| **Zero secrets in browser** | Passwords and JWTs live strictly inside Node memory; `sanitizeConfigForUi` exposes only `maskEmail` and boolean `has*Credentials`; `app.js` uses zero `innerHTML` and zero `localStorage`/`sessionStorage`; `scrubText`/`scrubSecrets` strip `Bearer` tokens first and secrets longest-first (case-insensitive for e-mails) from logs, errors, `reasons`, `health.detail`, and `lastToastText` | Prevents credential leaks in browser devtools, DOM snapshots, error banners, or projector screen shares (`installEmailMasker` also masks e-mails inside Window A/B) |
| **Safe body, URL & path bounds** | Fixed `STATIC_ROUTES` `Map` (no path traversal); `64 KB` JSON limit (`1 MB` drain for clean `413`); `validateBaseUrl` rejects whitespace, non-HTTP(S), userinfo, query strings, and fragments (`400`); `validatePrepBody` validates calendar dates and `:00`/`:30` slots before any network call | Rejects malformed overrides or oversized payloads locally before touching AWS or local Spring Boot |
| **No shell eval / allow-listed CLIs** | `parseEnvFileText` parses `demo-student.env`/`env.sh` line-by-line (rejecting `$(...)`, backticks, newlines, prototype keys); `defaultRunCmd` spawns only `terraform` or `aws` via `execFile` with `AWS_REGION` matched against `/^[a-z0-9-]+$/`; `openUrlInBrowser` validates `^http://127\.0\.0\.1:\d+$` | Eliminates shell-injection risk from env files, region variables, or config overrides |
| **Single-flight auth & `#388` cooldowns** | `ensureToken` shares concurrent `ADMIN`/`STUDENT` login promises, invalidates only the failing role on data `401` for one retry, applies per-role cooldowns (`30s` on login `401`, `Retry-After` clamped `5–300s` default `60s` on `429`), and uses `authEpoch` + `syncTokensWithConfig` to discard in-flight tokens and close Playwright windows on target/URL switch | Keeps 3-second UI polling from tripping `AuthRateLimitFilter`'s 10/min IP limit (`#388`) on a fresh DB or typoed password, and isolates AWS vs Local sessions |

### Connections to teammates' modules

| Teammate & module | What the cockpit integrates with |
|---|---|
| **Liviu (`catalog/`, `common/error`)** | Reads `GET /api/v1/assets?search=<serial>` as `ADMIN` (so `RETIRED` demo units still show), reads/seeds `/api/v1/categories`, `/api/v1/lab-rooms`, `/api/v1/admin/assets`, and parses RFC 9457 `ProblemDetail.code` (`CHECKOUT_WINDOW_CLOSED`, `CANCELLATION_NOT_ALLOWED`, `RESERVATION_CONFLICT`, `SLOT_HELD`) |
| **Calin (`reservation/`, `reassignment/`)** | Mirrors `ReservationSlotValidator` rules (`Mon–Fri`, `08:00–20:00`, `:00`/`:30`, `30m–4h`, `+14d` campus horizon) and `ReservationDeskService` `[-15m, +30m]` check-out window in `time.mjs`; calls `/api/v1/reservations/{me,availability}`, `POST /api/v1/reservations`, `/{id}/cancel`, `/admin/reservations/{id}/{check-out,return}`; detects `reassignment/` moves (`originalAssetId`, moved `CONFIRMED` on Unit 2) and deep-links to `/admin/reassignments` and `/admin/maintenance-simulator` |
| **Stefania (`incident/`, `frontend/`)** | Polls `GET /api/v1/admin/incidents?status=OPEN\|IN_REPAIR`, creates P4 `LOW` incidents (`POST /api/v1/incidents`), and resolves demo incidents (`POST /api/v1/admin/incidents/{id}/resolve`); Playwright `driver.mjs` uses her exact frontend routes and accessible labels/selectors (`/login`, `/reservations`, `/admin/reservations`, `/incidents/:id`, `/admin/incidents`, `/admin/reassignments`, `/admin/reliability`, `/admin/maintenance-simulator`, `What is wrong?`, `How bad is it?`, `PhotoPicker` `.last()` file input, `.mantine-Notification-root`, `Report damage for ...`, `Return ...`) |

### Verification run

| Check | Outcome | Details |
|---|---|---|
| `node --test infra/scripts/demo-cockpit/test/cockpit.test.mjs` | **64/64 passed** (0 failed, 7 suites) | `time.mjs` (11), `config.mjs` (9), `steps.mjs` (1), `api.mjs` (19), `driver.mjs` (10), `demo-cockpit.mjs (BFF server & security)` (10), `demo-cockpit public UI (DOM safety, CSP & Lab Cue Desk assets)` (4) |
| Live read-only check against AWS (`https://d1ohl7dkgmammi.cloudfront.net`) | **Passed** | Auto-loaded all 5 settings from `terraform` + AWS SSM + `~/.config/campus/demo-student.env` with zero env vars; `/actuator/health` `UP`; all 5 demo oscilloscopes (`#1`–`#5`) `AVAILABLE`; detected bookings `#7` & `#8`; Playwright auto-discovered from `~/campus-demo-video/node_modules`; headless Chromium inspection showed 0 console, page, or CSP errors |

### Problems caught during security audit & fixes

| Problem caught | Fix applied |
|---|---|
| Tracked no-substitute blocker IDs could leak across a target or `baseUrl` switch | `invalidateTokens()` and `syncTokensWithConfig()` clear `trackedBlockerIds`, and `resetDemo()` matches admin bookings strictly against Units 2–5 on the active target before cancelling/returning |
| Playwright `ssePromise` caught `/catalog`'s aborted SSE request before `/reservations` opened | Registered `waitForResponse('/api/v1/live/stream')` *after* `loginAt()` completes the post-login redirect so it waits on `/reservations`'s live stream |
| 3-second UI polling on a fresh DB or wrong password could repeatedly hit `/api/v1/auth/login` and trip `#388`'s 10/min IP limit | Added per-role `401` (30 s) and `429` (`Retry-After` clamped 5–300 s, default 60 s) cooldowns in `api.mjs`, cleared on `invalidateTokens()`, config change, or successful `seedDemoData()` registration |
| `resetDemo()` student cancel could get `409 CANCELLATION_NOT_ALLOWED` near `startTime` due to laptop vs server clock skew | `resetDemo()` falls back once to `ADMIN` cancel when a `STUDENT` cancel returns `409 CANCELLATION_NOT_ALLOWED` |
| Spacebar step shortcut intercepted Space presses on focused buttons, tabs, or links | `keydown` handler in `public/app.js` ignores `Space` when `event.target.closest('button, a[href], summary, [role="button"], [role="tab"]')` (in addition to `shouldIgnoreShortcut` for inputs and open dialogs) |
| AWS student credentials in `~/.config/campus/demo-student.env` required manual sourcing | `config.mjs` auto-loads `~/.config/campus/demo-student.env` before `~/campus-demo-video/env.sh` with `parseEnvFileText` |
