# Demo cockpit: Google Chrome CDP driver and single-screen compact dock (Necula Matei)

**Role:** Member 1, Cloud, Security & Auth
**Date:** 2026-12-07
**Branch / PR:** `feat/infra-demo-cockpit-chrome-dock` (#TBD)
**See also:** `documentation/Necula_Matei/124-demo-cockpit.md`, `docs/runbook.md` §3, `docs/demo-script.md` §2

---

## Part 1: In simple terms

Two things still got in the way when presenting `node infra/scripts/demo-cockpit.mjs` on one laptop screen:

1. **Bundled Chromium vs. real Google Chrome.** On WSL2, Playwright's bundled Linux Chromium had to render over WSLg while the presenter's normal browser on Windows was Google Chrome. Now the cockpit auto-detects Google Chrome (`chrome.exe` on Windows from WSL2, or native Chrome on Linux/macOS) and launches Window A and Window B with fresh, isolated temp profiles (`campus-cockpit-a-*`, `campus-cockpit-b-*`), so the presenter's personal Chrome profile, cookies, and open tabs are never touched.
2. **Alt-Tabbing on one screen.** With Window A and Window B taking the full monitor, switching back to the cockpit to read the next *Say* cue or press **Drive step** meant Alt-Tabbing away from the demo windows. Now the cockpit detects the Windows primary monitor's usable working area (`1440×900` on Matei's laptop, taskbar excluded) and splits one screen into three non-overlapping tiles:

| Tile | Position & size (`1440×900` example) | What sits there |
|---|---|---|
| **Window A (Student)** | Top-left (`0, 0`, `720×711`) | Student browser (`My reservations`, live reassignment toast, masked e-mail) |
| **Window B (Admin)** | Top-right (`720, 0`, `720×711`) | Admin browser (`Reservations desk`, incident dialog, reassignment log, reliability) |
| **Compact Dock (`?dock=1`)** | Bottom strip (`0, 711`, `1440×189`) | Frameless Chrome `--app` presenter bar with step counter, channel badge, live readiness pill, auto-checkout countdown, *Say* cue, inline status, **Launch/Close**, **Reset**, **Drive step (D)**, **Prev/Next**, and 1–12 step pills |

Pressing **Dock strip** in the full cockpit pops out the bottom Chrome strip; pressing **Compact view** / **Full view** switches any open cockpit tab in place. No Alt-Tabbing is needed during the 12-step teacher demo.

---

## Part 2: Technical details

### Files changed

| File | Status | What changed |
|---|---|---|
| `infra/scripts/demo-cockpit/driver.mjs` | changed | `findGoogleChrome()` (skips `~/.local/bin` WSL wrappers), `detectScreenWorkArea()` (Windows `PrimaryScreen.WorkingArea` via PowerShell), `computeSingleScreenLayout()` (`A`/`B` top split + `165–200px` bottom dock), Chrome CDP launch on `127.0.0.1` (`allocateLoopbackPort`, `waitForCdpReady`, `connectOverCDP`), `createTempProfileDir()` in Windows `%TEMP%` via `cmd.exe`/`wslpath`, awaited `removeDirWithRetry()`, `openDockWindow()` (`DOCK_URL_RE` guard), `closeDockWindow()`, and `{ includeDock }` on `closeWindows()` |
| `infra/scripts/demo-cockpit.mjs` | changed | `openUrlInBrowser()` prefers Windows `chrome.exe` (`cwd: '/mnt/c'`) or native Chrome before `xdg-open`/`wslview`; new `POST /api/driver/dock` and `POST /api/driver/dock-close` CSRF-gated routes; `{ keepDock }` boolean check on `POST /api/driver/close`; awaited `handle.close()` on `SIGINT`/`SIGTERM` so Chrome windows and temp profiles finish cleaning up before exit |
| `infra/scripts/demo-cockpit/public/index.html` | changed | Added `#dock-bar` compact 2-row presenter strip (`dock-row-1` identity + status/actions, `dock-row-2` *Say* cue + status line + Drive/Prev/Next + 1–12 strip) and **Dock strip** / **Compact view** buttons in the top bar |
| `infra/scripts/demo-cockpit/public/styles.css` | changed | Added `.dock-mode` layout rules (`body.dock-mode` hides `.cockpit-shell` and locks `.dock-bar` channel left-border colors `A`/`B`/`NONE`), compact `.btn-xs` buttons, 12-step pill strip, and live milestone dots |
| `infra/scripts/demo-cockpit/public/app.js` | changed | `?dock=1` query auto-enables `.dock-mode`, `renderDockBar()` updates cues/readiness/countdown/step buttons, `keepDock: true` from dock **Close** button, `runToggleDockWindow()`, and `getFocusedStepIn`/`restoreFocusedStep` focus preservation across 3 s polls |
| `infra/scripts/demo-cockpit/test/cockpit.test.mjs` | changed | Added 10 tests (+7 in `driver.mjs`, +2 in `demo-cockpit.mjs`, +1 in public UI) covering layout math, `WorkingArea` parsing, Chrome detection, CDP launch/teardown, dock URL/port-80 guard, `keepDock`, `SIGINT`/`SIGTERM`/spawn-error cleanup, CSRF on dock routes, and `?dock=1` UI safety |
| `docs/runbook.md` | changed | §3 cockpit block notes Google Chrome auto-detection and the single-screen **Dock strip** (`?dock=1`) |

### Key design & security decisions

| Area | Implementation | Why |
|---|---|---|
| **Loopback Chrome CDP** | `allocateLoopbackPort()` binds `127.0.0.1:0`, spawns `chrome.exe --remote-debugging-port=<port> --user-data-dir=<winTempDir> --window-position --window-size` with `cwd: '/mnt/c'`, polls `http://127.0.0.1:<port>/json/version` (`waitForCdpReady`), and connects via `pw.chromium.connectOverCDP` | Uses real Windows Google Chrome cleanly from WSL2 without `--remote-allow-origins=*`, external exposure, or touching the presenter's personal Chrome profile |
| **Single-screen geometry** | `detectScreenWorkArea()` runs PowerShell `System.Windows.Forms.Screen.PrimaryScreen.WorkingArea` (falling back to `1440×900`); `computeSingleScreenLayout()` sets `dockHeight = clamp(round(height * 0.21), 165, 200)` and splits the remaining height 50/50 for A and B | Excludes the Windows taskbar so neither Window A/B nor the bottom Dock clips behind it |
| **Dock URL & CSRF gates** | `POST /api/driver/dock` and `/api/driver/dock-close` go through `assertPostSecurity` (`Host`, `Origin`, `Sec-Fetch-Site`, `__cockpit_sid` + `X-Cockpit-Token`); `openDockWindow()` enforces `DOCK_URL_RE` (`^http://127\.0\.0\.1:(\d+)/\?dock=1$`) and ports `1–65535` | Prevents arbitrary `--app=<url>` launches even if an internal caller passes an untrusted URL |
| **Dock lifecycle & races** | `dockEpoch` invalidates superseded dock launches; `launchEpoch` + `startCloseEpoch` abort superseded A/B launches; `POST /api/driver/close` accepts optional boolean `keepDock` (`true` from the dock's **Close** button so closing A & B does not kill the dock itself) | Stops double-clicks or closing A & B from leaving orphan processes or killing the presenter's active dock bar |
| **Temp profile cleanup** | `teardownSlot()` sends best-effort CDP `Browser.close`, closes Playwright, kills the child if still alive, and awaits `removeDirWithRetry()` (retries `EBUSY`/`EACCES`/`ENOTEMPTY`/`EPERM`); `runCli()` awaits `handle.close()` on `SIGINT`/`SIGTERM` | Windows `chrome.exe` holds file locks briefly after exit; awaiting cleanup keeps `%TEMP%` clean even on `Ctrl+C` |

### Verification run

| Check | Outcome | Details |
|---|---|---|
| `node --test infra/scripts/demo-cockpit/test/cockpit.test.mjs` | **74/74 passed** (0 failed, 7 suites) | `time.mjs` (11), `config.mjs` (9), `steps.mjs` (1), `api.mjs` (19), `driver.mjs` (17), `demo-cockpit.mjs` (12), `demo-cockpit public UI` (5) |
| Live AWS + WSL2 verification | **Passed** | Auto-detected Windows Google Chrome (`Chrome/158`), `WorkingArea` `1440×900` → Window A `720×711`, Window B `720×711`, Dock `1440×189`; Playwright CDP connect + in-memory PNG file upload verified against `chrome.exe`; `0` console/page/CSP errors on Full View and `1440×189` Dock View |

### Problems caught during security audit & fixes

| Problem caught (0 Critical / 0 High) | Fix applied |
|---|---|
| `Ctrl+C` (`SIGINT`/`SIGTERM`) could exit Node before Windows released locks on temp Chrome profiles | `shutdown` awaits `handle.close()`, which awaits `driver.closeWindows()`, and `teardownSlot`/`closeDockWindowInternal` await `removeDirWithRetry()` |
| `waitForCdpReady()` kept polling until the 8 s timeout if `spawnChrome` failed asynchronously or exited immediately | Added `once('error')` and `once('exit')` wakeups in `waitForCdpReady()` so spawn/exit failures abort polling immediately |
| WSL shells with stripped `PATH` missed `cmd.exe` when resolving `%TEMP%` | Added `WSL_CMD_PATH` (`/mnt/c/Windows/System32/cmd.exe`) fallback alongside `hasExecutableInPath('cmd.exe')` |
| `new URL('http://127.0.0.1:80/?dock=1').port` returns `""`, rejecting valid port 80 dock URLs | Capture port directly from `DOCK_URL_RE` (`match[1]`) instead of reading `URL.port` |
| Concurrent `openDockWindow`/`closeDockWindow` or overlapping `launchWindows`/`closeWindows` calls could race | Added `dockEpoch` checks around `openDockWindow` and `launchEpoch` + `startCloseEpoch` checks in `launchSide`/`performLaunch` |
| Clicking **Close** inside the Compact Dock also closed the dock window itself | Added `{ keepDock: true }` option to `POST /api/driver/close` (`includeDock: !keepDock`), sent when triggered from the dock bar or `.dock-mode` |
| 3-second polling replaced cue-rail and dock-strip DOM nodes and dropped keyboard focus on step buttons | Added `getFocusedStepIn()` and `restoreFocusedStep()` in `renderCueRail()` and `renderDockBar()` |
