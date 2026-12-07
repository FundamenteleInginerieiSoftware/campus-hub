# 127. Allow fixing a teammate's files with explicit permission in `AGENTS.md`

**Role:** Member 1, Cloud, Security & Auth  
**Date:** 2026-12-07  
**Branch:** `docs/agents-teammate-permission`

---

## Part 1: In simple terms

Until now, `AGENTS.md` told every AI assistant to never edit a teammate's files under any circumstances — even when the owner of those files explicitly asked or agreed for someone else to fix a specific bug for them. During the post-freeze bug-fix week, that strict wording got in the way when a teammate gave direct permission for a targeted fix.

This update relaxes that single rule in a controlled way: you still must never touch a teammate's code on your own, but if the file owner explicitly gives permission for a specific fix, you may make that fix in a PR, note their permission in the PR description, and go through a normal review.

---

## Part 2: Technical details

### Files changed

| File | Change |
|---|---|
| `AGENTS.md` | §3 "Hard rules: you must NEVER" row on touching a teammate's code updated |
| `documentation/Necula_Matei/127-agents-teammate-permission.md` | This note |
| `documentation/Necula_Matei/README.md` | Added row `127` to the personal-docs index table |
| `docs/status-notes/Necula_Matei/docs-agents-teammate-permission.md` | Status note for this PR |

### What changed

| Section | Column | Change | Why |
|---|---|---|---|
| `AGENTS.md` §3 (line 102) | **Never** | Changed `**Touch a teammate's code**` to `**Touch a teammate's code without their permission**` and added `— **unless** the owner explicitly gave permission for that specific fix` | Keep unauthorized edits blocked while allowing an explicit, scoped exception from the owner |
| `AGENTS.md` §3 (line 102) | **Instead** | Appended: `If the owner explicitly gives permission for you to fix a specific issue in their files, you may make that fix in a PR (note the owner's permission in the PR description and get a normal review)` | Document the required process (PR, explicit note of permission, normal review) |

### Verification

- Verified `git diff AGENTS.md` touches only the single table row in §3 (1 line changed) and leaves all other rules and teammate-owned lines untouched.
- Verified `git status` shows only `AGENTS.md`, `documentation/Necula_Matei/127-agents-teammate-permission.md`, `documentation/Necula_Matei/README.md`, and `docs/status-notes/Necula_Matei/docs-agents-teammate-permission.md` (no code files, no `02-files-explained.md`, no `docs/status.md`, no `docs/whats-left.md`).
- Docs-only PR; no build or backend/frontend code changes.
