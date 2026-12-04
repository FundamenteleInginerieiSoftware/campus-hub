# A status page you can read (Necula Matei)

**Role:** Member 1, Cloud, Security & Auth
**Date:** 2026-12-04
**Branch / PR:** `docs/status-notes-folder` (#481)
**See also:** `91-status-notes-no-conflicts.md` (the change this fixes), `docs/decisions.md` §1 (rows of 2026-12-04)

---

## Part 1: In simple terms

Doc 91 moved the project status into `docs/status.md` and put each pull request's notes into a folder `docs/status/`. On GitHub the folder and the file sat side by side. Opening the folder showed only a README and one note, so the status looked empty. The file itself also looked thin: each module's status was still one huge line, and its bottom section had empty headings.

This change:

1. Renames the notes folder to **`docs/status-notes/`**, so nobody mistakes it for the status. Its README now starts with "Looking for the project status? It is `docs/status.md`".
2. Rebuilds `docs/status.md` so it reads like a list. What landed since 4 Dec comes **first**. Then everything before it, **one bullet per pull request** (the same words, only split into lines). A heading with nothing under it yet says so.
3. Runs the weekly fold for the first time, so "Landed since 4 Dec" already shows #480.
4. Refreshes the lines that were out of date: the date, the open pull requests, the open issues, and what's next for me.
5. Removes a Python cache file that #480 uploaded by mistake, and tells Git to ignore those files.

## Part 2: Technical details

| File | Change |
|---|---|
| `docs/status/` → `docs/status-notes/` | `git mv`; every path updated (`AGENTS.md`, `docs-check.yml`, `scripts/fold-status.py`, PR template, Copilot file, `whats-left.md`, decisions, report row, my docs) |
| `docs/status.md` | Order: header with contents → "Landed since 4 Dec 2026" → "On `main` until 4 Dec, by module" → "Tables, AWS, open PRs and issues, milestones, demo". Lines over 300 characters split at `; ` / `. ` right after a `(… #N)` group (outside backticks and parentheses); a leading bold label (`**Catalog**`) becomes the parent bullet. Refreshed: "As of", Open PRs, Open issues, Next for Matei |
| `scripts/fold-status.py` | `docs/status-notes/`; removes the "_Nothing folded yet_" line (and one blank line) under a heading the first time something lands there |
| `docs/status-notes/README.md` | First line points to `docs/status.md` |
| `docs/whats-left.md` | The first fold added #480's open item to my section; "fold the first notes" is struck (done here) |
| `.gitignore` | `__pycache__/`; `scripts/__pycache__/…pyc` removed from the repo |
| `docs/decisions.md` | Row of 2026-12-04 for the rename |

**Why rename the folder and not the file:** `docs/status.md` is the page everyone links to (`AGENTS.md` §7, `whats-left.md`, the decisions). The notes folder is something people only write into.

**How it was tested:**

| Test | Result |
|---|---|
| Split of the old §7 lines | A script rebuilds every original line from its pieces and separators exactly; 206 pieces, all in the new file except the 3 lines refreshed on purpose |
| Fold on `main`'s note | #480's line under "Matei Necula", placeholder gone, its `Left` line in my `whats-left` section, note deleted |
| Fold on a scratch copy (a second note for Matei, a first one for Liviu) | Appended after the existing line / placeholder replaced; exactly one blank line between sections |
| `docs-check` | Same logic as #480, only the folder name changed (regex + pathspec) |

**Problems hit:**

| Problem | Fix |
|---|---|
| #480 committed `scripts/__pycache__/fold-status.cpython-314.pyc` (the `py_compile` check made it, and `git add -A` picked it up) | Removed; `__pycache__/` in `.gitignore` |
| Removing the placeholder left two blank lines under the heading | Also drop the blank line after it when the line before is blank |
