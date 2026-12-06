# 115 - PROGRESS.md, progress SVGs and README after the M2 tag (6 Dec 2026)

## Part 1: In simple terms

**What was the goal.** `v0.2.0` (M2) was tagged today, and the teacher demo is tomorrow. The first pages people read (README, PROGRESS.md, and the Wiki home that copies PROGRESS.md) still said "M2 is next" and showed the numbers of 5 Dec. I brought them up to date.

**What I did.**
1. Counted everything again on `main` (`f79ed8a5`): lines of code, tests, tables, locks, pull requests, reviews, issues.
2. Wrote the new numbers into `PROGRESS.md` and into the 9 pictures (`progress-*.svg`). Only numbers, dates and bar lengths changed; no layout.
3. In the README: M2 marked done and tagged, the freeze and the W11 deadlines listed, and the features from the last days added (affected bookings on incident details, reassignment log filters, shared date format, navy dark mode, incident queue sorted most urgent first, desk opening with `?userId=`).

**Result.** The milestone table, the counts and the pictures agree with each other and with `main`.

## Part 2: Technical details

**How the numbers were measured.** Same method as the 5 Dec refresh (doc 108). I first ran my counting script on `64368b95` and checked it gives the old published numbers (lines, files, tests per layer, PRs, reviews, median size and time), then ran it on `f79ed8a5`. Only one number could not be reproduced the same way: the Vitest count is now taken from a real `vitest run` (80 tests in 13 files), because counting `it(` lines gives fewer (73) when tests use `it.each`.

| Number | 5 Dec (`64368b95`) | 6 Dec (`f79ed8a5`) | Source |
|---|---:|---:|---|
| Engineering code + tests: files / lines / non-empty | 619 / 82,693 / 72,783 | 642 / 86,563 / 76,324 | `git ls-tree` + line count per category |
| Share of tests / production | 53% / 47% | 52% / 48% | lines |
| Backend tests: files / lines | 162 / 43,918 | 166 / 45,245 | `backend/src/test/` |
| Backend production Java: files / lines | 266 / 17,998 | 271 / 18,494 | `backend/src/main/java/` |
| Test-to-prod ratio | 2.44x | 2.45x | lines |
| Frontend `src`: files / lines | 102 / 16,196 | 115 / 18,237 | 112 ts/tsx + 3 css |
| Infra, Docker, Gradle, CI: files / lines | 50 / 2,872 | 50 / 2,873 | |
| Migrations + Spring config: files / lines | 39 / 1,709 | 40 / 1,714 | |
| Personal docs: files / lines | 259 / 16,132 | 283 / 17,172 | `documentation/` |
| Shared docs: files / lines | 73 / 12,332 | 92 / 12,635 | `docs/`, root `.md` |
| Authored lines / tracked files in the LOC picture | 111,157 / 951 | 116,370 / 1,017 | sum of the above |
| Backend JUnit tests (files) | 1,641 (146) | 1,681 (150) | `@Test`, `@ParameterizedTest`, `@ArchTest` |
| Layers: unit / web / integration / JPA / ArchUnit | 1,055 / 271 / 218 / 69 / 28 | 1,081 / 276 / 222 / 74 / 28 | by class annotation |
| Frontend Vitest (files) | 52 (6) | 80 (13) | `vitest run` |
| Flyway migrations / foreign keys / indexes | 26 / 28 / 40 | 27 / 29 / 40 | new `reassignment_add_incident_fk` (#515) |
| `FOR UPDATE` queries | 18 (17 + 1 skip locked) | 19 (17 + 2 skip locked) | hold sweep got `SKIP LOCKED` (#515) |
| Merged PRs / post-reset | 364 / 354 | 389 / 379 | `gh pr list --state merged` |
| Cross-team reviews | 810 | 856 | reviews by a teammate who is not the author |
| Median PR size / within 400 lines | 245 / 63.8% | 245 / 65.2% | additions + deletions |
| Median open-to-merge / within 24 h | 3.3 h / 79.4% | 2.6 h / 80.7% | |
| Issues closed | 115 / 121 (95.0%) | 116 / 121 (95.9%) | #411 closed |
| PR mix feat / fix / docs / test / refactor | 127 / 88 / 82 / 27 / 10 | 131 / 102 / 88 / 27 / 11 | conventional type of the title |
| Week 9 merged PRs (chart) | 76 | 101 | W9 = 30 Nov to 6 Dec |

Unchanged on purpose: 86 endpoints (40 POST, 35 GET, 5 PUT, 2 PATCH, 4 DELETE), 26 controllers, 23 pages, 16 tables, 8 `@Version` entities, 4 advisory lock calls, 28 ArchUnit rules, the 85-test Demo A suite (13 + 18 + 7 + 9 + 28 + 10), 46 bugs. I re-counted each of them.

**Files changed**

| File | What changed |
|---|---|
| `PROGRESS.md` | Snapshot line, milestone table (M2 done, freeze, W11, defense), Gantt (M2 done), every count above, the PR-mix and review figures, weekly chart (W9 101, axis 120), Matei's highlights and "Next", the `#359-#528` ranges and the 5-6 Dec items in the other three members' "Next" lines, §5 note numbers (Calin 39 fix + 13 test PRs, Matei over 60 docs/infra/CI PRs) |
| `docs/diagrams/progress-*.svg` | `engineering-health`, `work-profile` (review matrix 321/127/244/164), `codebase-loc`, `testing-pyramid`, `beyond-crud`, `lock-hierarchy`, `domain-map`, `system-overview`: numbers, hashes, dates and bar widths only. All 9 files parse as XML. `module-ownership` needed no change (endpoint and page counts did not move) |
| `README.md` | Status paragraph and milestone table (M2 tagged, freeze Mon 7 Dec, W11 by Fri 11 Dec), test and lock counts, new features of #502-#528, AWS rehearsal sentence |

**Not changed.** `.github/workflows/sync-wiki.yml` already triggers on `PROGRESS.md` and `docs/diagrams/progress-*.svg` pushed to `main`, so the Wiki home refreshes by itself after the merge. The per-member `<details>` PR logs still stop at `#358`; later PRs are in `docs/status.md`.

**Verification.** All 9 SVGs parsed with `xml.etree`; every relative link and image in `README.md` and `PROGRESS.md` exists.
