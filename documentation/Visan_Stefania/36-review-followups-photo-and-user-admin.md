# Review Follow-ups: Photo Upload and User Admin (Vișan Ștefania)

**Role:** Member 4 (incidents, user admin)
**Date:** 2026-12-04
**Files:** `incident/service/IncidentService.java`, `IncidentServiceTest.java`, `IncidentPhotoServiceTest.java`, `incident/IncidentPhotoTransactionBoundaryIT.java` (new), `user/admin/AdminUserController.java`, `AdminUserFlowIT.java`, `docs/api-contract.md`, docs 34 and 35, `docs/status-notes/Visan_Stefania/fix-incident-photo-review-followups.md`, this folder's README
**PR:** #500 (Refs #364, #467; reviews of #493 and #492)

---

## Part 1: In simple terms

#493 (photo upload outside the database transaction) and #492 (user admin in Swagger) were merged quickly because teammates needed them. Matei and Calin approved them with a few suggestions; this PR does all of them:
- one rare case could still leave an unused photo file behind; now it can't;
- a new test fails if anyone ever puts the photo upload back inside a database transaction, which was the whole point of #493;
- more failure cases are tested, and every check says which rule broke;
- the user-search test checks one rule per test, and the API document lists one error code it was missing.

Nothing changes for the user.

---

## Part 2: Technical details

### 1. From the #493 reviews

| Comment | Fix |
|---|---|
| Matei: the cleanup was registered after the first `findById`; if that query fails (dropped connection, RDS failover) nothing deletes the new file | `attachStoredPhoto` now starts with `deleteNewPhotoOnRollback(newKey)` (rollback → delete new; unknown → keep, log). After the save, `deleteOldPhotoAfterCommit(oldKey)` (`afterCommit` → delete old). So the owner check is the normal `findVisibleOrThrow` again instead of a copied filter |
| Matei: nothing guards the point of the PR (`IncidentFlowIT` runs inside a test transaction) | `IncidentPhotoTransactionBoundaryIT`: real controller and `IncidentPhotoService` through MockMvc, **no** test transaction, mocked `IncidentService` and `StorageService`; inside `store` it records `TransactionSynchronizationManager.isActualTransactionActive()` and asserts `false`. Checked by putting `@Transactional` on `IncidentPhotoService` on purpose: the test failed with "photo must be stored outside the DB transaction (#467 P2-6)", then I removed it |
| Matei: test the 404 case inside the transaction too | `anyFailureInsideTheTransaction_deletesTheNewFileAfterTheRollback`, 4 cases: closed incident, another student, missing id, and the first query throwing `DataAccessResourceFailureException`. Each fires `STATUS_ROLLED_BACK` and expects `delete(newKey)` |
| Matei: assertions in `IncidentPhotoServiceTest` without messages | `description(...)` on the `verify` calls; the in-order check is wrapped in `assertThatCode(...).as(...)` because Mockito's `InOrder` doesn't accept a description |

The test helper `endTransaction(status)` now does what Spring does: `afterCommit` only on a commit, then `afterCompletion` always (the old-photo delete runs in `afterCommit`).

**One thing found on the way:** the first full build with the new IT failed in `ReservationConcurrencyIT` with "remaining connection slots are reserved". The IT's mocked beans give it its own Spring context, Spring keeps every context (10 database connections each) until the end of the run, and one more context pushed the build over PostgreSQL's 100 connections. CI has the same limit. `@DirtiesContext(classMode = AFTER_CLASS)` closes this context right after its single test; the full build is green again (1,778 tests).

### 2. From the #492 review

| Comment | Fix |
|---|---|
| One rule per test | `searchFiltersByRoleAndEnabled` → `searchFiltersByRole` + `searchFiltersByEnabled`, every assertion with `.as(...)` |
| `api-contract.md` missed the 400 on a non-numeric id | added to disable, enable and role |
| "q over 100 characters" | "(after trimming)" in Swagger and in the contract |

## 3. How to test

1. `cd backend`, then `./gradlew spotlessApply build`: pass.
2. `./gradlew test --tests "com.campus.incident.*" --tests "com.campus.user.admin.*"`: green, including `IncidentPhotoTransactionBoundaryIT`.
3. Optional: add `@Transactional` to `IncidentPhotoService`, rerun `IncidentPhotoTransactionBoundaryIT`: red with the rule message. Remove it.
