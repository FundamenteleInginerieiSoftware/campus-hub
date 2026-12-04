# Decision: the weekly meeting row is dropped (Necula Matei)

**Role:** Member 1, Cloud, Security & Auth
**Date:** 2026-12-04
**Branch / PR:** `docs/decisions-drop-meeting-row` (#487)
**See also:** `docs/decisions.md` (row of 2026-11-20: open decisions are settled by Matei)

---

## Part 1: In simple terms

The team's decision list still had one open question from the kickoff: which day and time we meet each week, and which chat channel we use. We have worked without a fixed slot all along, and three days before the feature freeze it no longer matters. As the team asked me to settle open questions (20 Nov), I removed it. The decision list now has no open questions left.

## Part 2: Technical details

| File | Change |
|---|---|
| `docs/decisions.md` | Deleted the ⏳ row "Weekly meeting day/time, chat channel"; the 2026-11-20 row's note now says the row was dropped on 4 Dec instead of "stays open until Matei fills it in" |

**Why delete and not fill in:** the row asked for a fact nobody needs any more (meetings happen ad hoc in the team chat), so a made-up time would be wrong information.

**Check:** `git grep -nE '🟡|⏳' -- docs/decisions.md` now prints only the legend line, so the session brief (AGENTS §1 step 4) shows no "still to decide" items.
