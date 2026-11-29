# Phone Photos and One Catalog Query (Vișan Ștefania)

**Role:** Member 4 (incidents, frontend lead)
**Date:** 2026-11-29
**Files:** `frontend/src/api/photoResize.ts` (new), `frontend/src/components/PhotoPicker.tsx` (new), `frontend/src/api/incidents.ts`, `ReportIncidentModal.tsx`, `IncidentDetailsPage.tsx`, `backend/src/main/java/com/campus/incident/service/ReliabilityService.java`, `ReliabilityServiceTest`, `IncidentFlowIT` (assertion messages), `docs/api-contract.md`, `docs/modules/incident.md`, `docs/whats-left.md`, `AGENTS.md`, this folder's README
**PR:** #419 (Closes #396)

---

## Part 1: In simple terms

**Photos from a phone.** A photo taken with a phone is usually 4 to 12 MB, and the server accepts at most 5 MB. So reporting a broken device from a phone failed, and the professor may well try exactly that at the demo. Now the browser makes the photo smaller before sending it: at most 1600 pixels on the long side, which is still sharp enough to see a cracked screen. It usually ends up at a few hundred KB, so the upload is also fast on mobile data.

**Two buttons.** Instead of one file field there are now two buttons: **Take photo** opens the phone camera, **Choose file** opens the gallery or the file picker. One button with "camera only" would have hidden the gallery on Android, so someone who already took the picture could not choose it. On a laptop both buttons open the normal file picker.

**Equipment health page.** The reliability report used to ask the catalog about every unit one by one. Now it asks once for all of them, with the method Liviu added (#374). If a unit is missing from the catalog, the page still works and the server log says which one.

---

## Part 2: Technical details

### 1. `shrinkPhoto(file)` (`api/photoResize.ts`)

| Step | Why |
|---|---|
| `createImageBitmap(file, { imageOrientation: 'from-image' })` | decodes the image and applies the EXIF rotation; phones store "rotate 90°" as a tag, and a canvas would otherwise draw the raw, sideways pixels |
| already ≤ 1600 px **and** ≤ 1.5 MB → return the file as it is | a small screenshot is not re-encoded for nothing |
| canvas scaled to 1600 px on the long side, white background, `toBlob('image/jpeg', 0.85)` | JPEG has no transparency (a transparent PNG would turn black without the white fill); 0.85 keeps text and cracks readable |
| result not smaller than the original → keep the original | re-encoding a well-compressed image can make it bigger |
| anything fails (browser can't decode the format) → keep the original | the backend still checks type and size, so nothing unsafe gets through |

No library: canvas and `createImageBitmap` are built into every current browser.

### 2. Where the 5 MB is checked now

Before, `photoProblem` refused a 6 MB file as soon as it was picked, so it never reached the shrinking. Now:

- `photoProblem` (when picking): only the type and a sanity limit of **30 MB**.
- `uploadIncidentPhoto` (when sending): shrinks first, then refuses anything still over 5 MB with the **same** `ApiError(413, 'PHOTO_TOO_LARGE')` the backend would send, so the user sees the usual text and no megabytes are uploaded just to be refused.

Both the Report a problem form and the incident details page call `uploadIncidentPhoto`, so both get the shrinking without any change of their own.

### 3. `PhotoPicker` and `capture`

`<input capture="environment">` asks for the back camera. On Android Chrome it opens the camera **directly** and skips the chooser, so the gallery is gone. That's why there are two Mantine `FileButton`s with the same `accept`, one of them with `capture`. Each has a `resetRef`: after removing the photo, the hidden input is cleared, otherwise picking the same file again fires no `change` event. Both are disabled while sending.

### 4. `ReliabilityService`: one catalog query

```java
Map<Long, AssetSummary> assets = catalogApi.findAssetsByIds(assetIds);
```

`findAssetsByIds` (Liviu, #374) leaves missing ids out of the map. Before, a missing unit was a `NotFoundException` swallowed in silence; now it is skipped with `log.warn`, because assets are retired and never deleted, so a missing one points to a real problem. `ReliabilityServiceTest` answers `findAssetsByIds` from a small in-test catalog, like the real one, and `asksTheCatalogInOneQueryForAllUnits` checks one bulk call for three units and no `getAsset` at all.

### 5. Also in this PR

- `IncidentFlowIT`: the `hasPhoto` / `photoKey` assertions from #412 got `.as(...)` messages naming the rule and the method (Matei's review note), so a red test says what broke.
- `docs/api-contract.md`: removed an old sentence that still described `photoKey` after #412.

### 6. How to test

1. `cd backend`, `./gradlew test --tests "*Reliability*" --tests "*Incident*"` → green.
2. Browser, `student1@campus.test`: Report a problem → **Choose file** → a photo over 5 MB → Report → it is saved. In DevTools → Network the `photo` request is well under 1 MB.
3. Incident details → replace the photo with another large one → the new image shows, upright.
4. On a phone on the same Wi-Fi (`npm run dev -- --host`, then `http://<laptop IP>:5173`): **Take photo** opens the camera, **Choose file** offers the gallery.
