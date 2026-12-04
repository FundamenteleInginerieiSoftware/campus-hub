# Status notes: one small file per PR

**Looking for the project status? It is [`../status.md`](../status.md).** This folder only holds the notes of recent PRs until Matei's weekly fold copies them there, so it is almost empty most of the time.

**Every PR that changes app code adds one new file here** (AGENTS.md section 4, "End of every task"; the `docs-check` CI job looks for it):

```
docs/status-notes/<Surname_Name>/<branch-name>.md      (same folder name as in documentation/; "/" in the branch name becomes "-")
```

Content: one or more lines of each kind; write `-` when there is nothing.

```
Done: <what this PR finishes, in a few words> (#PR)
Left: <what it leaves open in your area>
Waits on: <what it now waits for, and from whom>
```

Example, `docs/status-notes/Nedelcu_Liviu/feat-catalog-free-in-slot.md`:

```
Done: free-in-this-slot filter on the catalog page (#453)
Left: screenshots of the filter in the user manual
Waits on: -
```

Add the PR number with a second push right after `gh pr create`.

**Why a new file and not an edit of `docs/status.md` or `docs/whats-left.md`:** two open PRs that append to the same line always conflict in git; two PRs that each add their own file never do. Nothing is lost: the note is written by the author, in the same PR, like before.

**What happens next:** once a week Matei runs `python3 scripts/fold-status.py` on `main`. It appends every `Done` line to [`../status.md`](../status.md) and every `Left` / `Waits on` line to the author's section of [`../whats-left.md`](../whats-left.md), one line per PR, then deletes the notes. Until then the notes in this folder are part of the status: read them together with those two files.
