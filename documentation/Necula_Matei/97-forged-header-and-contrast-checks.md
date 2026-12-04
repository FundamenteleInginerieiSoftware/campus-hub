# Two checks on AWS: forged IP header and desk badge contrast (Necula Matei)

**Role:** Member 1, Cloud, Security & Auth
**Date:** 2026-12-04
**Branch / PR:** `docs/security-contrast-checks` (#488)
**See also:** doc 80 (secret CloudFront header, step 5), checklist #471 item 6, Stefania's theme fix (#467, `frontend/src/theme.ts`)

---

## Part 1: In simple terms

**1. Can someone fake their address to get around the login limit?** The login limit counts failed tries per address. Behind CloudFront the real address comes in a header, and CloudFront proves it with a secret header. I sent 11 wrong logins straight to the server, each with a different fake address and without the secret. The server ignored the fake addresses and counted all 11 tries as one sender, so the 11th try was blocked. A normal login through CloudFront at the same moment was not blocked, so a real student is never locked out by someone else's tries. **Passed.**

**2. Can everyone read the status labels on the Reservations desk?** The coloured status labels ("To pick up", "Out", "Overdue") used to have white text on light colours, which is hard to read. After Stefania's theme fix, the app picks black or white text for each colour. I measured it in light and dark mode, on a computer screen and a phone screen. **All passed**, with no contrast problems on the desk page.

## Part 2: Technical details

### Forged `X-Forwarded-For` (doc 80, step 5)

Run on EC2 `i-02cfd1ddd5f6cf69e` through SSM Run Command (`AWS-RunShellScript`), 4 Dec 2026, against `localhost:8080`:

| Try | Headers | Result |
|---|---|---|
| 1–10 | `X-Forwarded-For: 203.0.113.<n>` (new each time), no `X-Origin-Verify`, unknown e-mail `forged-header-check@campus.test` | 401 `INVALID_CREDENTIALS` |
| 11 | same, `203.0.113.11` | **429** (counted as `127.0.0.1`, the real remote address) |
| Control | one wrong login through CloudFront (`https://d1ohl7dkgmammi.cloudfront.net`) right after | 401, not 429 (counted per real viewer, proved by the secret header) |

So `AuthRateLimitFilter.clientOf` trusts `X-Forwarded-For` only when `X-Origin-Verify` matches. The unknown e-mail means no real account was touched.

### Desk badge contrast (#471 item 6)

| Check | How | Result |
|---|---|---|
| `/admin/reservations`, desktop 1366×900 and phone 390×844, light and dark | Playwright + axe-core 4 `color-contrast` (the rule Lighthouse uses), logged in as admin | 0 failures in all 4 (29 / 12 nodes checked) |
| Desk badge colours | No active bookings on AWS today, so no pills rendered; computed with Mantine's `luminanceThreshold: 0.179` from `theme.ts` | To pick up `#1f5fd0` white 5.82:1 · Out `#12b886` black 8.23:1 · Overdue `#fa5252` black 6.39:1 · fallback `#868e96` black 6.32:1, all ≥ 4.5:1 |
| Same filled badges live | My reservations as the demo student, light and dark | gray `CANCELLED` now black text (was white, failing), campus blue white; 0 axe failures |

The desk `StatusBadge` and Calin's `reservationColumns.tsx` use the same colours with the filled variant, so a status looks the same everywhere; no code change was needed.

**Problems hit:** `networkidle` never fires because the live SSE stream stays open, so the script waits for the DOM plus 5 s instead. The scripts lived in the session scratchpad and are not committed.
