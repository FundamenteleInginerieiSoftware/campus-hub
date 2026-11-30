# hasPhoto Instead of photoKey, and the Manual Maintenance Decision (Vișan Ștefania)

**Role:** Member 4 (incidents, frontend lead)
**Date:** 2026-11-29
**Files:** `backend/src/main/java/com/campus/incident/web/IncidentResponse.java`, `IncidentService.java`, `IncidentController.java`, incident tests (`IncidentControllerTest`, `AdminIncidentControllerTest`, `IncidentServiceTest`, `IncidentFlowIT`), `DemoFlowIT` step 11, `frontend/src/api/incidents.ts`, `IncidentDetailsPage.tsx`, `MyIncidentsPage.tsx`, `IncidentQueuePage.tsx`, `docs/api-contract.md`, `docs/modules/incident.md` (new), `docs/whats-left.md`, `AGENTS.md`, this folder's README
**PR:** #412 (Closes #269, points 3 and 5)

---

## Part 1: In simple terms

**Point 5, the photo name.** Every incident the API returned carried `photoKey`, the name under which the photo is stored (in production, the file name in Amazon S3). Nobody could misuse it, because the photo can only be opened through our own endpoint, which checks who is asking. But the page never needed the name: it only needs to know whether there is a photo. Now the API sends `hasPhoto: true/false` and the name stays on the server.

**Point 3, maintenance by hand.** Matei asked: if an admin puts an asset in maintenance by hand (say, for calibration) and then an old incident on it is resolved, the asset becomes bookable too early. I checked: today an admin **cannot** set maintenance by hand. Only the incident module does it. So the problem cannot happen now. I wrote the rule down in a new `docs/modules/incident.md` and in the code, so whoever adds manual maintenance later knows what else must change.

---

## Part 2: Technical details

### API change
`IncidentResponse.photoKey: String` → `hasPhoto: boolean` (`report.getPhotoKey() != null`). Every incident endpoint returns it (report, my incidents, details, admin list, triage, photo upload). The entity keeps `photoKey`; the photo is still served by `GET /api/v1/incidents/{id}/photo`.

### Frontend
- My incidents and the Incident queue show the photo icon from `hasPhoto`.
- **Incident details:** the photo panel used `photoKey` to notice a replacement (a new key → load the new image). With a boolean, a replacement looks the same as before (`true` → `true`). Fix: a local `photoVersion` counter that goes up after every successful upload; the image effect depends on it, and each loaded/failed result remembers its version, so the old (already freed) image is never shown while the new one loads.

### Tests
- `IncidentControllerTest`: the upload answer has `hasPhoto = true` and **no** `photoKey` (`doesNotExist`).
- `IncidentServiceTest`: `hasPhoto` in the answer, the key checked on the entity.
- `IncidentFlowIT`: `hasPhoto` false before the upload and true after; the stored key read from `incident_reports.photo_key` (replacement gives a new `.jpg` key). The test is `@Transactional`, so it calls `entityManager.flush()` first: otherwise Hibernate has not written the new key yet and the query still sees the old value.
- `DemoFlowIT` step 11 (Matei's M2 flow, #389): asserts `hasPhoto = true` and reads the key it deletes afterwards from the row (that test commits, so no flush is needed).

### Point 3: why no code change
`CatalogApi.markUnderMaintenance` is called only from `IncidentService` (report and start repair); `UpdateAssetRequest` has no status. So `releaseAssetIfNoOtherIncident` ("no incident keeps it out of use → `AVAILABLE`") is correct for every reachable state. The Javadoc and `docs/modules/incident.md` say what must change if manual maintenance is ever added: store the reason and keep a manually maintained asset as it is.

### Checks
`npm run lint`, `npx tsc -b`, `npm run build` pass; `./gradlew build` locally.
