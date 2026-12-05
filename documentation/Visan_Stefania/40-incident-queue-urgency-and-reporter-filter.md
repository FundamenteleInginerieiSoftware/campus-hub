# Incident Queue: Most Urgent First, Reports per User (Vișan Ștefania)

**Role:** Member 4 (incidents, user admin, frontend lead)
**Date:** 2026-12-06
**Files:** `backend/.../incident/repository/IncidentSpecifications.java` (new), `IncidentReportRepository.java`, `service/IncidentService.java`, `web/AdminIncidentController.java`, `IncidentServiceTest`, `AdminIncidentControllerTest`, `IncidentFlowIT`, `frontend/src/api/incidents.ts`, `frontend/src/pages/IncidentQueuePage.tsx`, `frontend/src/pages/AdminUsersPage.tsx`, `docs/api-contract.md`, `docs/modules/frontend.md` (two colour-rule exceptions), `docs/status-notes/Visan_Stefania/fix-frontend-queue-severity-and-reporter.md`, this folder's README
**PR:** #514 (Refs #467; 5 Dec Impeccable critique, findings F16 and F23)

---

## Part 1: In simple terms

- **The queue is a to-do list now.** On the "Open" and "In repair" tabs a smoke-and-sparks Critical report used to sit under a newer Low one, because the list was simply newest first. Now the worst problem is on top (Critical, High, Medium, Low), and among equally bad ones the report that has waited longest. The finished tabs (Resolved, Rejected, All) stay newest first, because there you look at history.
- **From a user to their reports.** The Users page was a dead end. Every row now has a **Reports** button that opens the incident queue with only that person's reports, on the "All" tab, and a grey bar "Showing only the reports by …" with **Show all reporters** to go back.
- **Colours on my pages, checked against the new rules.** The "Change role" confirmation is now campus blue like every other main action; "Disable" stays red because it cancels bookings. The team keeps purple for Admin and blue for Student badges; both are written down as exceptions in the colour rules.
- **For Calin and Matei:** the "Affected bookings" card and the Reassignment log columns (F40, F41) need two filters and a user id from Calin's reassignment endpoint, and a "Bookings" link needs Matei's desk to read `?userId=`. I asked on #469 and #471; I do my part once theirs is merged.

---

## Part 2: Technical details

### Backend: `GET /api/v1/admin/incidents?status=&reporterId=&page=&size=`

| Piece | What it does |
|---|---|
| `IncidentSpecifications.adminQueue(status, reporterId)` | Criteria predicates for the two optional filters, instead of `(:param is null or ...)` JPQL that fails on PostgreSQL (AGENTS §5) |
| `IncidentSpecifications.mostUrgentFirst()` | `ORDER BY CASE severity WHEN CRITICAL 0, HIGH 1, MEDIUM 2 ELSE 3, created_at, id`. Severity is stored as text, so its alphabetical order would put LOW before MEDIUM. The order is only added to the row query, not to Spring Data's count query (`query.getResultType()` is `Long` there) |
| `IncidentService.getAllIncidents(status, reporterId, page, size)` | OPEN / IN_REPAIR: the urgency specification with an **unsorted** page request (a Spring Data sort would be appended after the CASE and win). Other statuses and no status: newest first, as before. `reporterId < 1` → 400 `INVALID_PARAMETER` |
| `IncidentReportRepository` | now also a `JpaSpecificationExecutor`; the unused `findByStatus(status, pageable)` is gone |

**Tests:** `IncidentServiceTest.Lists` (open tab unsorted page request, history tabs newest first, `reporterId` 0 / -3 → 400), `AdminIncidentControllerTest` (`reporterId` passed on), `IncidentFlowIT` against PostgreSQL: five reports LOW, CRITICAL, MEDIUM, HIGH, MEDIUM come back CRITICAL, HIGH, older MEDIUM, newer MEDIUM, LOW, and the count query still works; `reporterId` keeps only that student's reports.

### Frontend

| File | Change |
|---|---|
| `api/incidents.ts` | `fetchAdminIncidents(status, page, size, reporterId = null)` |
| `IncidentQueuePage.tsx` | reads `?reporterId=` (`useSearchParams`; anything but a positive whole number is ignored), starts on "All" when it is set, grey `Alert` banner with the reporter's name (looked up with the row names, so it shows even when the tab is empty) and "Show all reporters" (`setSearchParams({}, { replace: true })`); header text says "most urgent first" |
| `AdminUsersPage.tsx` | subtle grey "Reports" link button per row (`aria-label` "Reports by <name>"); "Change role" confirm in campus blue, "Disable" stays red (colour rule 7) |
| `docs/modules/frontend.md` | rule 4 exception: role badges Admin `grape`, Student `blue`; rule 7 exception: a destructive confirm is filled red |

Checked in the browser (light and dark): Reports link → queue on "All" with the banner, Show all reporters clears it, Change role confirm is `rgb(31, 95, 208)`. axe-core on the queue (with and without the filter), Users, Incident details, Reassignment log, Equipment health and My account, light and dark.
