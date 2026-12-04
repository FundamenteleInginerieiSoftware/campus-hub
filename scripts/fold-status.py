#!/usr/bin/env python3
"""Fold the per-PR status notes into docs/status.md and docs/whats-left.md.

Each PR adds one small file, docs/status-notes/<Surname_Name>/<branch>.md, with lines like
    Done: free-in-slot filter on the catalog (#453)
    Left: screenshots in the user manual
    Waits on: -
Matei runs this once a week on a fresh main (AGENTS.md section 4, "End of every task"):
    python3 scripts/fold-status.py --dry-run   # show what would change
    python3 scripts/fold-status.py             # write, then commit in a docs/ PR
It appends "Done" lines to the member's part of docs/status.md and "Left" / "Waits on" lines
to the member's section of docs/whats-left.md, one line per PR, then deletes the folded notes.
Why notes instead of editing those files in every PR: two PRs that append to the same line
always conflict in git; two PRs that each add their own new file never do.
"""

import argparse
import os
import re
import sys
from pathlib import Path

# Folder in docs/status-notes/ (same as documentation/) -> heading in docs/status.md, first name in whats-left.md
MEMBERS = {
    "Necula_Matei": ("Matei Necula", "Matei"),
    "Nedelcu_Liviu": ("Liviu Nedelcu", "Liviu"),
    "Murariu_Calin": ("Calin Murariu", "Calin"),
    "Visan_Stefania": ("Stefania", "Stefania"),
}
LANDED_HEADING = "## Landed since 4 Dec 2026"
# Shown under a member heading that has nothing folded yet, so the page never looks empty; removed by the first fold.
PLACEHOLDER = "_Nothing folded yet: open the notes in `docs/status-notes/`._"
FROM_NOTES = "**From status notes** (folded weekly; strike a line or move it into the table when it is done):"
LINE = re.compile(r"^\s*[-*]?\s*(done|left|waits on)\s*:\s*(.*?)\s*$", re.IGNORECASE)
EMPTY = {"", "-", "–", "—", "none", "nothing", "n/a"}


def read_notes(status_dir):
    """Returns [(member folder, note path, done[], left[])], oldest PR first."""
    notes, problems = [], []
    for path in sorted(status_dir.glob("*/*.md")):
        folder = path.parent.name
        if folder not in MEMBERS:
            problems.append(f"{path}: folder '{folder}' is not one of {', '.join(MEMBERS)}")
            continue
        done, left = [], []
        for raw in path.read_text(encoding="utf-8").splitlines():
            m = LINE.match(raw)
            if not m or m.group(2).lower() in EMPTY:
                continue
            kind, text = m.group(1).lower(), m.group(2)
            if kind == "done":
                done.append(text)
            else:
                left.append(("Waits on: " if kind == "waits on" else "") + text)
        if not done and not left:
            problems.append(f"{path}: no 'Done:', 'Left:' or 'Waits on:' line")
            continue
        if not re.search(r"#\d+", " ".join(done + left)):
            # Without a PR number nobody could tell later where a line came from: leave the note for its author.
            problems.append(f"{path}: no PR number (#N); add it, then fold again")
            continue
        notes.append((folder, path, done, left))
    # The first PR number in the note decides the order, so the folded lines read in merge order.
    def pr_number(note):
        m = re.search(r"#(\d+)", " ".join(note[2] + note[3]))
        return int(m.group(1)) if m else sys.maxsize
    notes.sort(key=lambda n: (pr_number(n), str(n[1])))
    return notes, problems


def section_end(lines, start):
    """Index of the first line after the section that starts at `start` (next '## ' heading or '---')."""
    i = start + 1
    while i < len(lines) and not lines[i].startswith("## ") and lines[i].strip() != "---":
        i += 1
    # Insert before the blank lines that end the section, so the spacing stays as it was.
    while i - 1 > start and lines[i - 1].strip() == "":
        i -= 1
    return i


def fold_status(lines, heading, items):
    landed = next((i for i, l in enumerate(lines) if l.startswith(LANDED_HEADING)), None)
    if landed is None:
        raise SystemExit(f"docs/status.md: heading '{LANDED_HEADING}' not found")
    target = f"### {heading}"
    start = next((i for i in range(landed, len(lines)) if lines[i] == target), None)
    if start is None:
        raise SystemExit(f"docs/status.md: '{target}' not found under '{LANDED_HEADING}'")
    end = start + 1
    while end < len(lines) and not lines[end].startswith("#"):
        end += 1
    # Drop the "nothing yet" line before the first real lines go in.
    while PLACEHOLDER in lines[start:end]:
        k = lines.index(PLACEHOLDER, start, end)
        del lines[k]
        end -= 1
        if k < end and lines[k] == "" and lines[k - 1] == "":  # don't leave two blank lines behind
            del lines[k]
            end -= 1
    while end - 1 > start and lines[end - 1].strip() == "":
        end -= 1
    block = [f"- {t}" for t in items]
    if end == start + 1:  # first lines under this heading: a blank line between heading and list
        block = [""] + block
    lines[end:end] = block


def fold_whats_left(lines, first_name, items):
    heading = re.compile(rf"^## \d+[a-z]?\. {re.escape(first_name)}\b")
    start = next((i for i, l in enumerate(lines) if heading.match(l)), None)
    if start is None:
        raise SystemExit(f"docs/whats-left.md: no '## N. {first_name}...' section")
    end = section_end(lines, start)
    block = [f"- {t}" for t in items]
    if FROM_NOTES not in lines[start:end]:
        block = ["", FROM_NOTES, ""] + block
    lines[end:end] = block


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--dry-run", action="store_true", help="print what would change, write nothing")
    parser.add_argument("--root", default=Path(__file__).resolve().parent.parent, type=Path, help="repo root")
    args = parser.parse_args()

    docs = args.root / "docs"
    notes, problems = read_notes(docs / "status-notes")
    for p in problems:
        print(f"SKIPPED {p}")
    if not notes:
        print("No status notes to fold.")
        return 1 if problems else 0

    status_path, left_path = docs / "status.md", docs / "whats-left.md"
    status = status_path.read_text(encoding="utf-8").split("\n")
    left = left_path.read_text(encoding="utf-8").split("\n")

    for folder, path, done, todo in notes:
        heading, first_name = MEMBERS[folder]
        prs = sorted(set(re.findall(r"#\d+", " ".join(done))))
        ref = f" ({', '.join(prs)})" if prs else ""
        # A Left line without its own PR number gets the note's PR, so whats-left says where it came from.
        todo = [t if re.search(r"#\d+", t) else t + ref for t in todo]
        print(f"{path.relative_to(args.root)}")
        if done:
            fold_status(status, heading, done)
            for t in done:
                print(f"  status.md     + {t}")
        if todo:
            fold_whats_left(left, first_name, todo)
            for t in todo:
                print(f"  whats-left.md + {t}")

    if args.dry_run:
        print("\nDry run: nothing written.")
        return 0
    # Write both files next to the real ones first, then swap them in, and only then delete the
    # notes: a failure half-way can't leave one file folded and the other not (a rerun would
    # then add the same lines twice).
    for path, lines in ((status_path, status), (left_path, left)):
        path.with_suffix(".md.tmp").write_text("\n".join(lines), encoding="utf-8")
    for path in (status_path, left_path):
        os.replace(path.with_suffix(".md.tmp"), path)
    for _, path, _, _ in notes:
        path.unlink()
    print(f"\nFolded {len(notes)} notes and deleted them. Now: strike the whats-left rows the 'Done' lines")
    print("finish, update the shared lines (Open PRs, milestones, date), and commit in a docs/ PR.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
