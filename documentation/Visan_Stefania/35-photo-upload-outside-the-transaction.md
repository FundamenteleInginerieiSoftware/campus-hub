# Photo Upload Outside the Database Transaction (Vișan Ștefania)

**Role:** Member 4 (incidents)
**Date:** 2026-12-04
**Files:** `incident/service/IncidentPhotoService.java` (new), `incident/service/IncidentService.java`, `incident/web/IncidentController.java`, `IncidentPhotoServiceTest.java` (new), `IncidentServiceTest.java`, `IncidentControllerTest.java`, `IncidentFlowIT.java` (messages), `docs/modules/incident.md`, `docs/status-notes/Visan_Stefania/fix-incident-photo-outside-transaction.md`, this folder's README
**PR:** #493 (Refs #364, #467, P2-6)

---

## Part 1: In simple terms

When someone added a photo to an incident, the app opened a "conversation" with the database first and kept it open while the whole photo was being sent to storage (on AWS: S3). The database only has a few such conversations at once. A few students uploading big phone photos over slow Wi-Fi at the same moment could use them all up, and then every other page would have to wait.

Now the photo is sent first, without the database, and only then a very short conversation saves which photo belongs to the incident. The user sees exactly the same thing as before.

---

## Part 2: Technical details

### 1. Before and after

| | Before | After |
|---|---|---|
| Who | `IncidentService.attachPhoto`, `@Transactional` | `IncidentPhotoService.attachPhoto`, **no** transaction |
| Steps | load incident → **store file** → save key, all in one transaction | 1. `incidentService.checkPhotoCanBeAttached` (short read-only transaction: 404 / closed → refused before any upload); 2. `storageService.store` (no DB connection held); 3. `incidentService.attachStoredPhoto` (short transaction: checks again, saves the key, audit) |

**Why a second bean:** a `@Transactional` method called from another method of the same class skips the Spring proxy and gets no transaction. So the class without a transaction has to call `IncidentService` from outside.

**Why check twice:** the first check only avoids a useless upload; between step 1 and 3 an admin can still resolve the incident. Step 3 is what counts.

### 2. Who deletes which file

| What goes wrong | Who cleans up |
|---|---|
| Step 1 fails (404, closed) | nothing stored yet |
| Step 2 fails (wrong type 400, over 5 MB 413) | `StorageService` stored nothing |
| Step 3 fails inside its transaction (incident closed meanwhile, DB error), or the commit fails | `attachStoredPhoto` registers `deleteNewPhotoOnRollback` as its **first line**, before even the first query (doc 36), so after the rollback the new file is deleted. Commit → the replaced photo is deleted (`deleteOldPhotoAfterCommit`, registered after the save). Unknown outcome → both kept (#269 point 4, unchanged) |
| Step 3's transaction cannot even start (`CannotCreateTransactionException`, e.g. no connection) | `IncidentPhotoService` deletes the new file itself, because no cleanup was registered |

`IncidentPhotoService` does **not** delete on other errors: after an unknown commit outcome the row may point to the new file, and deleting it would break the incident.

### 3. Tests

- `IncidentPhotoServiceTest` (4): the order check → store → save; a closed incident uploads nothing; no transaction → the file is deleted here; a rollback → not deleted here (the rollback cleanup does it).
- `IncidentServiceTest.Photo`: the 14 existing tests now go through a real `IncidentPhotoService` over the same mocks, so every old rule is checked on the new path; plus `anyFailureInsideTheTransaction_deletesTheNewFileAfterTheRollback` (closed, other student, missing, failing query; since doc 36).
- `IncidentControllerTest`: the upload endpoint uses the new bean.
- `IncidentFlowIT` (real HTTP + PostgreSQL) and `DemoFlowIT` pass unchanged; their messages name the new methods.
- On the running app: first photo and replace → 200 and only the current file is left in `uploads/`; closed incident 409, unknown id 404, `.html` 400, none of them leave a file.

Matei: `DemoFlowIT.java:276` still says "IncidentService.attachPhoto" in a failure message; the photo step now starts in `IncidentPhotoService.attachPhoto`. Your file, so I didn't change it.

## 4. How to test

1. `cd backend`, then `./gradlew spotlessApply build`: pass.
2. `./gradlew test --tests "com.campus.incident.*"`: green, including `IncidentPhotoServiceTest`.
3. `bootRun` + `npm run dev`: on an open incident, add a photo, then replace it; Incident details shows the new one, and `backend/uploads/` has one file for it.
