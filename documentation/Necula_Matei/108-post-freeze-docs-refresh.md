# Post-freeze refresh of Matei's docs (Necula Matei)

**Role:** Member 1, Cloud, Security & Auth (`@matei-necula`)  
**Date:** 2026-12-05  
**Branch:** `docs/post-freeze-progress-readme-reports` (docs only, no Java/TypeScript code changes)  
**Verified against:** `main` at `64368b95` (5 Dec 2026, through PR `#503`)

---

## Part 1: In simple terms

Before the M2 milestone (Sun 6 Dec) and the feature freeze / teacher demo (Mon 7 Dec), a lot of new work had landed on `main` since the 26–28 Nov doc snapshots: forgot/reset password, the My Account page, the notification bell inbox, admin Contact student, "Was it working?" return feedback, the maintenance simulator page, Vitest frontend tests, the 70% service coverage gate, and our 30 Nov AWS operational checks (load test, graceful stop, alarms, and database backup restore).

This refresh updates **only Matei's documentation** so the numbers, dates, diagrams, reports, and quick-start instructions on `main` (and on the GitHub Wiki, which auto-syncs from `PROGRESS.md` + `progress-*.svg`) match the real application. Teammates' chapters, module docs, and diagrams were left untouched for their own PRs.

---

## Part 2: Technical details

### Files changed

| File | What changed | Why |
|---|---|---|
| `PROGRESS.md` | Refreshed snapshot from 26 Nov (`fa0002d`/`c4b7151`) to 5 Dec (`64368b95`): 26 controllers / 86 endpoints (`40 POST, 35 GET, 5 PUT, 2 PATCH, 4 DELETE`; `6` Public / `52` User / `28` Admin), 16 PostgreSQL 18 tables / 26 Flyway migrations, 23 `*Page.tsx` pages, 1,641 JUnit + 52 Vitest tests (`2.44×` test-to-prod), 85-test Demo A CLI suite, 18 `FOR UPDATE` / 2 advisory namespaces / 8 `@Version` entities / 28 FKs / 40 indexes, 364 total / 354 post-reset PRs (`W1–W9`), 810 cross-team reviews, 115/121 issues (`95.0%`), 259 personal docs, updated §10 highlights/"Next", dropped stale weekly-meeting `⏳` note in §12 | Single source of truth for progress; `.github/workflows/sync-wiki.yml` syncs it to Wiki `Home` on merge |
| `docs/diagrams/progress-*.svg` (all 9 SVGs) | Updated embedded counts, hashes (`64368b95`), bar proportions, test-pyramid layers, PR-mix bars, 16-table schema summary, and 364-PR / 810-review collaboration matrix to match `PROGRESS.md`; validated all 9 as well-formed XML | Visuals embedded in `PROGRESS.md`, `README.md`, and Wiki `Home` were still showing 26 Nov numbers |
| `README.md` | Updated 26 Nov counts to 5 Dec (`1,641` JUnit + `52` Vitest, `2.44×`, `46` bugs, `18` `FOR UPDATE`, `8` `@Version`, `85`-test proof suite); added `/account`, forgot/reset password, Maintenance simulator, Notification bell, return feedback, and Contact modal to browser features; added `npm test` to Quick start; updated M2 AWS rehearsal date to Sun 6 Dec; replaced stale "RDS off until W7" `infra/` line; added `project/` to Matei's team row | First page visitors and graders read |
| `CONTRIBUTING.md` | Added `docs-check` to branch rules, frontend `npm run lint && npm test && npm run build` + `docs-check` status-note step before pushing, `project/` to Matei's ownership row, Vitest row in §7, and updated 70% service coverage from "target" to enforced JaCoCo gate (`#389`) | Keep contributor rules aligned with CI and `build.gradle` |
| `.github/pull_request_template.md` | Added `npm run lint && npm test && npm run build` checklist item for frontend PRs and noted the 70% service coverage gate on `./gradlew build` | Matches `ci.yml` after `#389` and `#491` |
| `docs/api-contract.md` *(Matei's sections only)* | Updated header status (`draft 2026-10-21` → `current (2026-12-05)`), removed stale `🟡 confirm` on the 72-byte password rule, added `/api/v1/users/me/**` & `/api/v1/admin/pickup-pass/**` to Matei's §6 summary row, and added `403 USER_DISABLED` to `POST /api/v1/projects/{slug}/reserve` | Teammates' sections left for their own PRs |
| `docs/report/security.md` | Updated snapshot to `64368b95` (5 Dec 2026), fixed max SSE streams `5` → `8` (`#439`/`#452`), added `ver` (`token_version`) to JWT claims and embedded sequence diagram, updated test counts (`SecurityConfigTest` 26, `SecurityPassIT` 9, `AuthFlowIT` 8) and added `PasswordChangeRevokesTokensIT`, `ChangePasswordIT`, `PasswordReset*`, `AuthRateLimit*`, and `PasswordRulesTest` in §8, updated §9 rate-limit & `/account` status | Report chapter was anchored to 28 Nov (`545e334`) |
| `docs/report/aws-and-cicd.md` & `docs/runbook.md` | Updated snapshot to `64368b95` (5 Dec 2026); added `/campus/APP_PUBLIC_URL` (11 `/campus/*` SSM vars) and `/campus/ORIGIN_VERIFY_SECRET`; marked the 5 CloudWatch alarms (`alerts.tf`), graceful stop (`docker stop -t 30`), and `ecr:BatchGetImage` as applied & verified on 30 Nov (doc 86, `#437`); updated paused cost to observed `~$0.60/day` vs initial `~$0.25/day` estimate; updated `ci.yml` (`npm test` + 70% gate) and `/account` password-change note | Matches actual AWS state proved on 30 Nov |
| `docs/reusable-template-blueprint.md` | Updated header to `64368b95` (5 Dec 2026), §1 metrics (`16` tables, `26` migrations, `86` endpoints, `23` pages), and SSE cap (`8`-stream/user) | Anchored previously to 28 Nov |
| `docs/diagrams/component.puml`, `deployment-aws.puml`, `deployment-local.puml`, `jwt-auth-sequence.mmd`, `README.md` | Updated `16` tables / `26` migrations, `23` pages, `8` SSE streams, `11` `/campus/*` SSM vars (`APP_PUBLIC_URL`), 30 Nov applied alarms/ops, `npm test` + `docs-check.yml`, `"ver"` claim & `findActiveRoleForTokenVersion` → `findActiveAccountById`, and fixed `docs/diagrams/README.md` (`use-case.png` landed in `#503`, 16 tables, updated SVG notes). *Note:* `plantuml` is not installed locally, so `.png` exports for `component`, `deployment-aws`, and `deployment-local` still need a PlantUML re-render | Keep UML text sources and diagram index in sync with `64368b95` |
| `docs/decisions.md` | Updated §5 confirmation line to note business-rule numbers were re-verified on 5 Dec 2026 (`64368b95`) | Keeps decision log timestamp current |
| `documentation/Necula_Matei/02-files-explained.md`, `README.md`, `108-post-freeze-docs-refresh.md` | Moved misplaced `UpdateProfileRequest.java` out of `Repository root` into `Backend: users`; fixed stale W3 prose on `AuthController`, `UserApi`, `docs-check.yml`, `ci.yml`, `application-prod.yml`, `README.md`, and `PROGRESS.md`; added `project/` and `scripts/fold-status.py` to Matei's "What I own" in `README.md` and indexed doc `108` | Cleanup of Matei's personal docs |
| `docs/status-notes/Necula_Matei/docs-post-freeze-progress-readme-reports.md` | Added status note for this PR | Follows AGENTS.md §4 without touching `docs/status.md` or `docs/whats-left.md` |

### Verification

- Verified every code, test, migration, table, FK, index, lock, `@Version`, endpoint, page, SSM parameter, PR, and review count directly against `64368b95` via Python scripts and `gh` queries.
- Parsed all 9 edited `docs/diagrams/progress-*.svg` files with Python `xml.etree.ElementTree` (all well-formed XML).
- Confirmed `git diff --name-only` touches only Matei's docs (no `.java`, `.ts`/`.tsx`, `AGENTS.md`, `docs/status.md`, `docs/whats-left.md`, or teammate-owned docs).
- **Unverified / follow-up:** `plantuml` is not installed in this environment, so `docs/diagrams/{component,deployment-aws,deployment-local}.png` were not re-rendered yet.
