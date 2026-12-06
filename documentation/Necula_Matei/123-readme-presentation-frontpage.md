# 123 - Root README rewritten as a presentation front page

## Part 1: In simple terms

**Why it changed.** Even though the app is built and deployed on AWS, the root `README.md` still read like a Week 1 onboarding checklist for the four teammates: how to install Git and PostgreSQL with pgAdmin, how to open the project in IntelliJ, how to open a practice pull request, and the short list of team rules. It also repeated a long technical breakdown and status block that already live in `PROGRESS.md` and on the GitHub Wiki. For a visitor or the professor landing on the repository, that made the front page noisy and slow to scan.

**What the new front page looks like.** `README.md` is now a concise 141-line presentation front page:
- A short overview, top links (GitHub Wiki, `PROGRESS.md`, API Contract, Release `v0.2.1`), a 4-column headline metrics bar, and the system overview diagram (`progress-system-overview.svg`).
- **What It Does:** two clean bullet lists summarizing the Student Experience and the Lab Staff & Admin Console.
- **Architecture & Engineering:** five concise highlights covering PostgreSQL 18 locking, event-driven auto-reassignment, zero-delay JWT revocation and SSE, ArchUnit boundaries, and the Terraform/OIDC AWS setup, with a callout pointing to the GitHub Wiki for the full technical deep dive.
- **Tech Stack** and a compact **Run Locally** section (3-line SQL setup and full/live-proof test commands tucked inside `<details>` blocks so they stay out of the way until needed).
- A clean **Repository Layout** tree, **Team** credits, and an **Explore Further** table linking to every deeper document.

## Part 2: Technical details

**Files changed**

| File | Change |
|---|---|
| `README.md` | Rewritten from `300` lines down to `141` lines (`+87 / -246`) as a concise presentation front page |

**What was removed or deferred (and where it lives)**

| Previous `README.md` section | Where it lives now |
|---|---|
| Long *"Why This Isn't a Simple CRUD App"* essay, `progress-beyond-crud.svg`, lock hierarchy, bug post-mortems, full metrics, and milestone progress table | Auto-synced **[GitHub Wiki](https://github.com/FundamenteleInginerieiSoftware/campus-hub/wiki)** and `PROGRESS.md` (plus `docs/status.md` for per-PR history) |
| Week 1 teammate onboarding (*Install once*, *pgAdmin*, *Clone and run*, *Open in IntelliJ*, *Practice pull request*, *Rules short version*) | `CONTRIBUTING.md` and `AGENTS.md` |
| Verbose `Run Locally` and test commands | Kept in `README.md`, compacted with two `<details>` disclosures (3-line PostgreSQL 18 SQL setup; full build + 85-test live proof command) |

**Verification**
- Checked all `11/11` relative links and image paths in `README.md` (`PROGRESS.md`, `docs/api-contract.md`, `docs/diagrams/progress-system-overview.svg`, `docs/adr/`, `docs/testing/defense-playbook.md`, `docs/status.md`, `CONTRIBUTING.md`, `documentation/`): every target exists on disk.
- Confirmed the release link points to `v0.2.1` published on commit `adbed62f`.
