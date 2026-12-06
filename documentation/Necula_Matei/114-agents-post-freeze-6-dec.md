# 114. Post-freeze sync of `AGENTS.md` (6 Dec)

**Role:** Member 1, Cloud, Security & Auth  
**Date:** 2026-12-06  
**Branch:** `docs/agents-post-freeze-6-dec`

---

## Part 1: In simple terms

`AGENTS.md` is the shared instruction sheet for the team and their assistants. On 5 Dec it still said M2 was "scheduled" and the rehearsal "pending". Today M2 (`v0.2.0`) is tagged and the AWS rehearsal passed, so the sheet now says that. I also checked every method list between modules against the real code and added the two things that were missing.

---

## Part 2: Technical details

### Files changed

| File | Change |
|---|---|
| `AGENTS.md` | §7, §8 and §9 updated (table below) |
| `documentation/Necula_Matei/114-agents-post-freeze-6-dec.md` | This note |
| `docs/status-notes/Necula_Matei/docs-agents-post-freeze-6-dec.md` | Status note |

### What changed

| Section | Change | Why / source |
|---|---|---|
| §7 | "last synced 6 Dec 2026, post-M2" | `v0.2.0` tagged on `f79ed8a5` |
| §8 paragraph | "As of Sun 6 Dec 2026 (post-M2)": M2 tagged, rehearsal passed, freeze Mon 7 Dec, then tests/bugs/docs only | doc 112 (#528) |
| §8 W9 row | `v0.2.0` marked tagged Sun 6 Dec, rehearsal passed | same |
| §8 W10 row | "freeze starts Mon 7 Dec" instead of "upcoming" | W11/W12 rows stay upcoming |
| §9 `UserTokensRevokedEvent(Long userId)` | added | `user/api/UserTokensRevokedEvent.java:14` |
| §9 `ReservationApi.findOwnerIdsByReservationIds` | added | `reservation/api/ReservationApi.java:139` (Calin, #520/#522) |

### Checked and unchanged

All other §9 entries (`UserApi`, `CatalogApi`, `ReservationApi` other methods, events, `StorageService`, `NotificationService`, `AuditService`, `CurrentUser`, `Clock`, `PageResponse`, `common.error`) match `main`. The docs-check "until Fri 11 Dec" sentence is untouched: `.github/workflows/docs-check.yml:85` still has it. §1 and §5 needed no change.
