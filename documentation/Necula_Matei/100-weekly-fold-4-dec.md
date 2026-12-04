# 100. Weekly fold of 4 Dec

## Part 1: In simple terms

Every PR leaves a small status note ("Done / Left / Waits on"). Once a week I collect them into the shared status pages and delete the notes, so the team has one place that says what is finished and what is left. This week 23 notes were collected. I also crossed out the to-do rows that are finished, and refreshed the dates and the "what is next" lines (M2 on Sun 6 Dec, feature freeze and teacher demo on Mon 7 Dec: both still ahead).

## Part 2: Technical details

| What | Result |
|---|---|
| Command | `python3 scripts/fold-status.py` (dry run first, then for real) |
| Notes folded | 23: Matei 8, Liviu 6, Stefania 6, Calin 3 (PRs #479 to #498) |
| `docs/status.md` | one new bullet per PR under "Landed since 4 Dec 2026" |
| `docs/whats-left.md` | `Left` and `Waits on` lines added under each member; finished ones struck |
| Notes deleted | all 23 files in `docs/status-notes/` |

**Rows struck in `docs/whats-left.md`:** Stefania: "Was it working?" (#490), photo upload outside the transaction (#493), wait for Calin's `ReturnFeedbackPrompt` (#494), wait for Matei's `DemoFlowIT` message (#498). Calin: `bookingRules` Vitest tests (#495), mounting `ReturnFeedbackPrompt` (#494). Liviu: demo rehearsal check (#405 closed) and a11y audit part 1 (#479). Duplicate Calin and Liviu lines were merged into one line each.

**Shared lines updated:** "As of" date and M2 / feature freeze rows (not done yet) and "Open PRs" (none open, `gh pr list` empty) in `docs/whats-left.md`; the snapshot line in `PROGRESS.md`; the status line in `README.md`. `AGENTS.md` section 7 has no "last refreshed" date line, so it was not touched.

**Closed issues checked:** #364, #397, #405, #432, #325. Still open: #409, #411, #467, #468, #469.

**Not changed:** code, `docs/decisions.md`, the per-member PR logs and counts in `PROGRESS.md` (still the 26 Nov numbers).
