# 122 - Nightly status fold, PROGRESS.md, progress SVGs and README (Sun 6 Dec 2026)

## Part 1: In simple terms

**What was the goal.** After the morning `v0.2.0` M2 tag (`f79ed8a5`), 18 more PRs (`#529–#546`) merged into `main` on Sunday evening: `demo-prep.sh`, the centered 2-zone Pickup pass redesign, Liviu's isolated iframe QR print fix, and the team's post-freeze docs and UI/a11y polish. Before tomorrow's teacher demo, the status pages, project overview and GitHub Wiki needed to reflect the real state of `main` (`3cc10f87`).

**What I did.**
1. Folded all 18 pending status notes into `docs/status.md` and `docs/whats-left.md` and updated the sync lines and finished rows.
2. Re-measured every code, test, PR, review and issue metric on `3cc10f87` (after first confirming the counting script reproduced all 77 published numbers from `f79ed8a5`).
3. Refreshed `PROGRESS.md`, the 5 progress pictures (`progress-*.svg`) whose counts moved, and `README.md`.

**Result.** `docs/status.md`, `docs/whats-left.md`, `PROGRESS.md`, `README.md` and the auto-synced GitHub Wiki all agree with `main` (`3cc10f87`) ahead of Monday's teacher demo.

## Part 2: Technical details

**Calibrated measurement (`f79ed8a5` vs `3cc10f87`).** Before counting `3cc10f87`, the script was run against `f79ed8a5` (`v0.2.0`) and matched 77/77 published metrics from doc 115. Frontend Vitest counts come from a live `vitest run`.

| Metric | `f79ed8a5` (`v0.2.0`) | `3cc10f87` (`#546`) | Notes |
|---|---:|---:|---|
| Authored lines (files) | `116,370` (`1,017`) | `118,894` (`1,038`) | code + tests + personal & shared docs |
| Engineering code + tests (files) | `86,563` (`642`) | `88,037` (`647`) | `51%` test / `49%` prod, `2.45x` backend test-to-prod ratio |
| Backend JUnit tests (files) | `1,681` (`150`) | `1,684` (`150`) | `1,083` unit / `276` web / `223` IT / `74` JPA / `28` ArchUnit |
| Frontend Vitest tests (files) | `80` (`13`) | `100` (`15`) | live `vitest run` (`+20` tests across `2` new files) |
| Merged PRs / post-reset | `389` / `379` | `407` / `397` | W9 bar: `101` → `119` (`#529–#546`) |
| Cross-team reviews | `856` | `871` | `322` Matei / `128` Liviu / `252` Calin / `169` Stefania |
| Median PR size / ≤400 lines | `245` / `65.2%` | `240` / `66.0%` | additions + deletions across post-reset PRs |
| Median open-to-merge / ≤24 h | `2.6 h` / `80.7%` | `2.1 h` / `81.6%` | `0` solo merges |
| Issues closed | `116 / 121` (`95.9%`) | `118 / 121` (`97.5%`) | `#469` and `#409` closed; only `#467`, `#468`, `#471` open |

**Files changed**

| File | Change |
|---|---|
| `docs/status.md` | Updated sync header to `3cc10f87` (`#529–#546`) and appended all 18 folded PR lines under each teammate |
| `docs/whats-left.md` | Appended folded `Left` / `Waits on` lines, updated sync/merged ranges, and struck finished rows (`#534`, `#537`, refresh row) |
| `docs/status-notes/` | Deleted the 18 folded notes (Matei 9, Stefania 4, Calin 3, Liviu 2); this PR adds its own new note |
| `PROGRESS.md` | Updated snapshot header (`3cc10f87`), weekly pace chart (W9 `119`), LOC breakdown, testing pyramid, process health, PR mix (`133 feat / 109 fix / 97 docs`), review matrix, and highlights/next ranges (`#359–#546`) |
| `README.md` | Updated status paragraph and milestone table to 6 Dec night (`#529–#546` deployed on CloudFront, `100` Vitest tests in `15` files, Pickup pass redesign `#546`, iframe QR print `#544`, `demo-prep.sh` `#535`, UI/a11y polish `#536–#545`) |
| `docs/diagrams/progress-*.svg` (5 files) | Updated numbers, dates, hashes and bar lengths in `progress-beyond-crud.svg`, `progress-codebase-loc.svg`, `progress-engineering-health.svg`, `progress-testing-pyramid.svg`, and `progress-work-profile.svg` |
| Other 4 `progress-*.svg` (unchanged) | `progress-domain-map.svg`, `progress-lock-hierarchy.svg`, `progress-module-ownership.svg`, and `progress-system-overview.svg` had unchanged invariants (`86` endpoints, `26` controllers, `23` pages, `16` tables, `27` migrations, `19` `FOR UPDATE` locks, `4` advisory locks, `8` `@Version` entities, `28` ArchUnit rules) |

**Wiki sync.** Merging `PROGRESS.md` and `docs/diagrams/progress-*.svg` to `main` automatically triggers `.github/workflows/sync-wiki.yml`, which refreshes the GitHub Wiki `Home.md` and its 9 embedded SVG pictures without manual steps.

**Verification.**
- `python3 scripts/fold-status.py --dry-run` followed by the real fold run (18 notes folded cleanly).
- 77/77 calibrated metric match on `f79ed8a5` before measuring `3cc10f87`.
- All 9 `docs/diagrams/progress-*.svg` files parsed cleanly with `xml.etree.ElementTree`.
- All 73 relative links and image references in `PROGRESS.md` and `README.md` verified present on disk.
- Confirmed zero stale `f79ed8a5` count references remain in the updated files.
