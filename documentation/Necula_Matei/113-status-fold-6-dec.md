# 113 - Weekly fold, M2 tag and feature freeze (Sun 6 Dec 2026)

## Part 1: In simple terms

**What was the goal.** Once a week the project status pages are brought up to date. This week it also had to record two milestones: M2 `v0.2.0` is tagged (the AWS rehearsal passed), and the feature freeze starts tomorrow, Mon 7 Dec.

**What I did.**
1. Ran the fold script: it copied the 22 small status notes of the last PRs (#504-#528) into `docs/status.md` and `docs/whats-left.md` and deleted them.
2. Struck the rows that are finished on `main` (the AWS rehearsal, the tag, the post-freeze docs, the live-stream fix for revoked tokens, the "Bookings" link on Users, the closed #411).
3. Marked as **dropped (Matei, 6 Dec)** what we decided not to do: the Impeccable re-audit, the Lighthouse tick and the two-tab toast check.
4. Updated the dates, the empty "Open PRs" table and the milestones, and added three rows to `docs/decisions.md`.

**Result.** Anyone who opens the status pages sees the real state: M2 done, freeze tomorrow, W11 items due Fri 11 Dec.

## Part 2: Technical details

| File | Change |
|---|---|
| `docs/status.md` | Sync line (6 Dec, `f79ed8a5`, `v0.2.0`), 22 folded lines, open PRs "none", milestone and "Next for Matei" lines |
| `docs/whats-left.md` | Folded `Left` / `Waits on` lines, milestones (M2 tagged, freeze, W11, W12), Open PRs "none", merged list, Matei's finished rows struck, dropped items marked |
| `docs/decisions.md` | Three dated rows in section 6: M2 tag, freeze, dropped leftovers |
| `docs/status-notes/` | 22 notes folded and deleted by `python3 scripts/fold-status.py`; this PR adds its own note (not folded yet) |

**Striked only what is verifiable on `main`.** In teammates' sections I struck lines whose PR is on `main` (#516, #520, #523, #524, #525, #526) or whose issue is closed (#411) and added "dropped" where Matei decided so; I did not rewrite their text. Left open on purpose: the `BOOKING_OWNER_DISABLED` entry in `errorMessages.ts` (not on `main`), Liviu's P2-11 demo-script check, and re-rendering `component.png` / `deployment-*.png`.

**How tested.** `python3 scripts/fold-status.py --dry-run` first, then the real run; every edit script asserted that the line to change existed.

**Links to teammates.** Their `Left` lines come from their own notes; the dropped items touch Calin's #469 (item 10 / P2-2) and Liviu's #468 (P2-10).
