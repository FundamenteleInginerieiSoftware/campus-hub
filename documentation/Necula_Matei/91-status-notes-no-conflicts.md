# Status notes: no more merge conflicts over the status docs (Necula Matei)

**Role:** Member 1, Cloud, Security & Auth
**Date:** 2026-12-04
**Branch / PR:** `docs/status-notes` (#480)
**Update (same day, doc 92):** the notes folder is now `docs/status-notes/`, and `docs/status.md` lists one bullet per PR, newest section first.
**See also:** `50-docs-check.md` (the check this changes), `docs/decisions.md` §1 (row of 2026-12-04), `docs/status/README.md`

---

## Part 1: In simple terms

Every pull request has to say what it finished and what it leaves open. Until now everyone wrote that by adding a few words to the **same long lines**: one line per module in `AGENTS.md` (up to 5,000 characters) and rows in `docs/whats-left.md`. Git compares files line by line. When two pull requests change the same line, git can't merge them on its own. So almost every pull request got a merge conflict, approvals were dismissed, and someone had to fix the conflict by hand.

Now each pull request writes its status in **its own new small file**, `docs/status/<Surname_Name>/<branch>.md`. It has three kinds of lines: `Done`, `Left` and `Waits on`. Two pull requests never create the same file, so they can't conflict. Once a week I run a small script that copies all the notes into `docs/status.md` and `docs/whats-left.md`, one line per pull request, and deletes the notes.

Nothing is lost. The same person writes the same information in the same pull request, and the CI check still makes sure it's there.

A second gain: the status list of what has been built moved out of `AGENTS.md` into `docs/status.md`, word for word. `AGENTS.md` is the rule file every AI assistant on the team reads first. It is now about 40% smaller (66 KB → 40 KB), so the rules no longer sit among thousands of PR numbers.

## Part 2: Technical details

| File | Change |
|---|---|
| `docs/status.md` (new) | `AGENTS.md` §7 moved here word for word, plus "Landed since 4 Dec 2026" with one heading per member, where the fold appends |
| `docs/status/README.md` (new) | The note format, an example, why, and what happens next |
| `scripts/fold-status.py` (new) | The weekly fold: `Done` → the member's heading in `docs/status.md`; `Left` / `Waits on` → a "From status notes" list at the end of the member's section in `docs/whats-left.md`, with the note's PR number appended; then deletes the notes. `--dry-run` writes nothing |
| `.github/workflows/docs-check.yml` | Requires the personal doc + a status note: a file the PR **adds** (`--diff-filter=A`) under `docs/status/*/` with a `Done:` line. Until Fri 11 Dec 2026 the old way (`docs/whats-left.md` + `AGENTS.md` both edited) still passes, so PRs opened before 4 Dec don't break |
| `AGENTS.md` | §4 "End of every task": step 2 = the status note, step 3 = don't edit the status files, "Done when" and the `docs-check` sentence updated. §6 table: rows for `docs/status.md`, `docs/status/`, `docs/whats-left.md`. §7 = a pointer to `docs/status.md` + the ruleset line. §11 updated |
| `.github/pull_request_template.md`, `.github/copilot-instructions.md` | Same step, new wording (Gemini reads `AGENTS.md` itself) |
| `docs/whats-left.md` | Only the two header lines: where the done list is now, and how the table is kept current |
| `docs/decisions.md` | Row of 2026-12-04 in §1 (decided by Matei for the team, row of 2026-11-20) |
| `docs/report/aws-and-cicd.md` | The `docs-check.yml` row describes the new check |
| `02-files-explained.md` | The header no longer lists every doc (every PR of mine appended to it, so my own PRs conflicted there too); rows for the 3 new files |

**Why a new file per PR and not a git merge setting:** `.gitattributes` `merge=union` keeps both sides of a conflict. But GitHub's "Update branch" button and its "can merge" check ignore custom merge settings, and `union` silently keeps both versions of an edited line. A new file per PR fixes the cause on every tool.

**Why the note folder is the member's `documentation/` folder name:** the fold maps it to the right section without asking. A wrong folder is skipped with a message.

**How it was tested:**

| Test | Result |
|---|---|
| Fold on a scratch copy: 3 notes (2 Liviu, 1 Matei), 1 note in a wrong folder | Lines appended in PR order under the right headings; wrong folder skipped; notes deleted; second run: "No status notes to fold" |
| `--dry-run` | Prints the same lines, writes and deletes nothing |
| `docs-check` script, 11 simulated PRs in a scratch git repo (run with `bash -eo pipefail`, like GitHub Actions) | Note → pass. No note → fail. Old way → pass (until 11 Dec). Note without `Done:` or with `Done: -` → fail + warning. Edited an existing note instead of adding one → fail. Note but no personal doc → fail. No app code → pass. Typo folder (`Necula_Matie`) or a note at the `docs/status/` root → fail. Space in the file name → pass |
| Fold: Stefania's note, a note without any PR number | Stefania's lines land in `## 7.`, not `## 7a.`; the note without `#N` is skipped and kept for its author; no `.tmp` file left |
| `AGENTS.md` §7 → `docs/status.md` | Every line of the old section is in the new file (script check) |

**Problems hit:**

| Problem | Fix |
|---|---|
| The fold looked for the exact heading "## Landed since 4 Dec 2026", but the heading goes on with "(folded from ...)" | Match the start of the line |
| Review (sonnet reviewer): `for n in $notes` split file names with spaces; `Done: -` counted; a typo folder passed CI and was then skipped by the fold | Null-separated loop (`git diff -z`); `Done:` must have text; the folder must be one of the four `documentation/` names |
| GitHub Actions runs bash with `pipefail`: `git show ... \| grep -q` can fail when grep stops reading early | Read the note into a variable, then grep it |
| If the fold failed between writing `status.md` and `whats-left.md`, a rerun would add the same lines twice | Write both to `.tmp` files, swap them in with `os.replace`, and only then delete the notes; notes without a PR number are skipped |
