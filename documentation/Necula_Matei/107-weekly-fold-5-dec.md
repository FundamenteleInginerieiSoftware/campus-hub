# 107. Weekly fold of 5 Dec

## Part 1: In simple terms

Every PR leaves a small status note ("Done / Left / Waits on"). Once a week I collect those notes into the shared status pages and delete the notes, so the team has one up-to-date view of what is finished and what is left. This fold collected the 4 notes that landed after the 4 Dec fold (Matei's desk-helper Vitest tests and Stefania's photo-upload follow-ups, review nits, and rendered use-case diagram). I also cleaned up stale counts and open PR / issue lists in `docs/status.md` and `docs/whats-left.md`, crossed out my finished rows in §4, and struck the folded wait lines that are now merged.

## Part 2: Technical details

| What | Result |
|---|---|
| Command | `python3 scripts/fold-status.py` (`--dry-run` first, then for real) |
| Notes folded | 4: Matei 1 (`#501`), Stefania 3 (`#500`, `#502`, `#503`) |
| `docs/status.md` | 4 new bullets under "Landed since 4 Dec 2026"; removed stray `---` under `### Stefania`; refreshed tables count (`10` → `16` tables, `26` Flyway migrations), open PRs (`#505`, `#506`, `#507`–`#511`), and open issues (`#471`, `#469`, `#468`, `#467`, `#411`, `#409`) |
| `docs/whats-left.md` | `Left` line from `#503` added under Stefania; date bumped to `Sat 5 Dec 2026`; M2 row updated (AWS rehearsal moved from 3 Dec to Sun 6 Dec); Open PRs table, 4–5 Dec merged list, and open issues refreshed (replacing stale 20 Nov paragraphs); Matei's §4 finished rows struck; folded wait lines struck |
| Notes deleted | all 4 files in `docs/status-notes/` (`Necula_Matei/test-frontend-desk-helpers.md`, `Visan_Stefania/fix-incident-photo-review-followups.md`, `fix-incident-photo-review-nits.md`, `docs-diagrams-use-case-png.md`) |

**Matei §4 rows struck in `docs/whats-left.md`:** Terraform part 2 (RDS enabled in `#304`), First AWS deploy + `deploy.yml` (`#304`, `#308`, `#320`, `#434`), AWS pause/alert/resume (`#309`, doc 86), Reservations desk + kiosk/contrast/Vitest (`#138`, `#194`, `#377`, `#488`, `#497`, `#501`), W10 alarms/graceful stop/ops checks (`#376`, `#387`, `#437`), token revocation/rate limit/`X-Origin-Verify` and Stefania's frontend waits (`#388`, `#413`, `#417`, `#422`, `#425`, `#428`, `#488`), e-mail notification setting (`#408`, `#427`, `#441`), 30 Nov decision items `#430`/`#431`/`#432` and Liviu's `notifications.ts` `/api/v1` fix (`#436`, `#438`, `#440`, `#441`, `#454`, `#455`, `#489`), section 7a pickup pass & teammate asks (`#283`, `#284`, `#295`, `#318`, `#328`, `#332`). Rehearsal line updated from Thu 3 Dec to Sun 6 Dec (`#471` item 3).

**Folded wait lines struck in `docs/whats-left.md` (`From status notes`):** Liviu's wait on Stefania's `#478` (merged); Stefania's `#467` item 21 (posted on `#467`) and her wait on Matei's desk-helper Vitest tests (`#501`). Teammates' table rows in §§5–7 were left untouched for their owners.

**Open PRs and issues checked (`gh pr list`, `gh issue list` on 5 Dec):** Open PRs: Stefania `#505`, Calin `#506`, Matei `#507`–`#511`. Open issues: `#471` (Matei), `#469` (Calin), `#468` (Liviu), `#467` (Stefania), `#411` (Liviu), `#409` (Stefania).

**Not changed:** code, `AGENTS.md`, `docs/decisions.md`, `PROGRESS.md`, `README.md` (handled in dedicated post-freeze docs PRs).
