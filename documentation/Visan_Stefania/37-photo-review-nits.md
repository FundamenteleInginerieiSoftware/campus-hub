# Photo Upload: Last Review Nits (Vișan Ștefania)

**Role:** Member 4 (incidents)
**Date:** 2026-12-04
**Files:** `incident/service/IncidentService.java` (Javadoc only), `IncidentServiceTest.java`, `incident/IncidentPhotoTransactionBoundaryIT.java`, doc 35, `docs/status-notes/Visan_Stefania/fix-incident-photo-review-nits.md`, this folder's README
**PR:** #502 (Refs #467; review of #500)

---

## Part 1: In simple terms

Matei approved #500 and left five small suggestions. They make the tests stricter, so they catch more mistakes, and fix two comments that pointed to the wrong place. The app itself doesn't change.

---

## Part 2: Technical details

| # | Matei's comment on #500 | Fix |
|---|---|---|
| 1 | The rollback test accepted any `RuntimeException`, so a 403 instead of the 404 for someone else's incident would still pass | each case expects its own error: CLOSED → `InvalidStateTransitionException`, OTHER_STUDENT / MISSING → `NotFoundException` with code `INCIDENT_NOT_FOUND`, QUERY_FAILS → `DataAccessResourceFailureException`. The error is caught once (`catchThrowable`): calling the method twice would register two cleanups and delete the file twice |
| 2 | `default ->` ran the QUERY_FAILS case for any name, so a typo in `@CsvSource` passed silently | `case "QUERY_FAILS"`, and `default` throws `IllegalArgumentException` |
| 3 | Javadoc of `notifyReporterAfterCommit` linked `deleteNewPhotoOnRollback`, but the after-commit pattern is `deleteOldPhotoAfterCommit`; "without a transaction the old photo is deleted straight away" belonged there too | link fixed; the sentence moved to `deleteOldPhotoAfterCommit`'s Javadoc |
| 4 | `IncidentPhotoTransactionBoundaryIT`: a 401/403 would show as "store was not called" | `.andExpect(status().isOk())` first |
| 5 | Doc 35 still named the old test | updated |

## How to test

1. `cd backend`, then `./gradlew spotlessApply build`: pass.
2. `./gradlew test --tests "com.campus.incident.*"`: green.
