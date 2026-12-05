# 109. Post-freeze sync of `AGENTS.md`

**Role:** Member 1, Cloud, Security & Auth  
**Date:** 2026-12-05  
**Branch:** `docs/agents-post-freeze-sync`

---

## Part 1: In simple terms

`AGENTS.md` is the team's shared instruction sheet that tells every assistant (and every teammate) who owns which files, which modules may talk to which, where the shared docs live, where we are in the schedule, and the exact method signatures between modules.

Over the past few weeks several new endpoints, events, helper methods, and error types landed on `main`, while `AGENTS.md` still had a few older notes (for example, a link to a `docs/requirements/` folder that was never created, and an October note saying we were catching up on W1–W3). This update checks every contract in `AGENTS.md` directly against the real Java source files on `main` (`64368b95`) and brings all six sections up to date ahead of M2 (Sun 6 Dec) and the feature freeze (Mon 7 Dec).

---

## Part 2: Technical details

### Files changed

| File | Change |
|---|---|
| `AGENTS.md` | Synced §1, §5, §6, §7, §8, and §9 against `origin/main` (`64368b95`) |
| `documentation/Necula_Matei/109-agents-post-freeze-sync.md` | This note (Part 1 + Part 2) |
| `documentation/Necula_Matei/README.md` | Added index row `109` |

### What changed in `AGENTS.md` (verified against source)

| Section | Update | Source verified |
|---|---|---|
| **§1 Ownership table** | Added `project/` (project assistant, `#140`) and `scripts/fold-status.py` under Matei (no other member's row edited) | `backend/src/main/java/com/campus/project/`, `scripts/fold-status.py` |
| **§4 End of every task** | Kept the `"Until Fri 11 Dec 2026"` fallback sentence unchanged (drops on 11 Dec with `.github/workflows/docs-check.yml`) | `.github/workflows/docs-check.yml:85-90` |
| **§5 Allowed dependencies & errors** | Added `notification -> user.api`, `notification -> config` (`AsyncConfig.MAIL_EXECUTOR`), and `config -> user.api` (`SecurityConfig`); changed `incident -> reservation.api` from optional to active (`IncidentService`, `ReliabilityService`, `ReturnFeedbackService`); listed all 9 concrete `common.error` exceptions | Cross-module import scan on `backend/src/main/java/com/campus/` + `ModuleBoundaryArchitectureTest.java` |
| **§6 Shared docs table** | Removed non-existent `docs/requirements/<module>.md`; added actual directories (`docs/adr/`, `docs/superpowers/specs/` & `plans/`, `docs/patterns/`, `docs/testing/`) and clarified `docs/meetings/` (created during W11 break-it drill per `docs/testing/defense-playbook.md` §6; weekly meetings dropped 4 Dec) | `find docs -maxdepth 2` |
| **§7 Status pointer** | Updated date line to note last sync on `5 Dec 2026, pre-M2` (preserving the 4 Dec move date) | `docs/status.md` |
| **§8 Plan by week** | Replaced stale W1–W3 catch-up note with 5 Dec pre-M2 status; marked W6 (`v0.1.0` tagged 11 Nov), W9 (`v0.2.0` target Sun 6 Dec, SQS kept off), W10 (Mon 7 Dec feature freeze & teacher demo, with 70% JaCoCo gate / PIT / Vitest / AWS ops checks landed ahead of freeze), W11 (post-freeze doc refresh, user manual, 2nd rehearsal, video backup, break-it drill by Fri 11 Dec), and W12 (upcoming) | `docs/decisions.md` §6 |
| **§9 Cross-module contracts** | Added `UserApi.findActiveRoleForTokenVersion(Long, int)`, `UserApi.wantsEmailNotifications(Long)`, `UserDisabledEvent(Long, Long)`, `CatalogApi.findAssetsByIds(Collection<Long>)`, `AssetRetiredEvent(Long, LocalDateTime, Long)`, `StorageService.contentTypeForKey(String)`, `AuditService.search(...)`, `SubstituteNoLongerFreeException` note on `ReservationApi.moveToAsset`, and all 9 `common.error` exceptions (`AppException` hierarchy) | `user/api/*.java`, `catalog/api/*.java`, `reservation/api/*.java`, `incident/api/*.java`, `storage/api/StorageService.java`, `notification/api/NotificationService.java`, `common/audit/AuditService.java`, `common/error/*Exception.java`, `common/security/CurrentUser.java`, `common/time/ClockConfig.java`, `common/paging/PageResponse.java` |

### Why / links to teammates

- Every module's `api` contract in §9 was verified line by line against `backend/src/main/java/com/campus/*/api/` and `common/`, so Calin, Liviu, and Stefania (and their AI assistants) see exact current signatures when writing post-freeze tests and docs.
- Note on `config` ↔ `user`: `SecurityConfig` depends on `user.api`, while `SesPasswordResetMailer` only references the compile-time `String` constant `AsyncConfig.MAIL_EXECUTOR`, which Java inlines into bytecode — keeping ArchUnit's `no_cycles_between_modules` acyclic.

### Verification

- Checked `git diff --stat` and `git diff` to confirm only `AGENTS.md`, `documentation/Necula_Matei/109-agents-post-freeze-sync.md`, and `documentation/Necula_Matei/README.md` changed (no code files, no `docs/status.md`, no `docs/whats-left.md`).
- Docs-only PR: `docs-check` skips status-note enforcement when neither `backend/src/main/` nor `frontend/src/` changes.
