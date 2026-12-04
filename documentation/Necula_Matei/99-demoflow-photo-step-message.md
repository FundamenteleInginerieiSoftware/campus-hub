# 99 - DemoFlowIT step 11: failure message names the new photo class

## Part 1: In simple terms

**What was wrong.** Our big demo test has a step that uploads a photo of the damaged item. If that step fails, its message tells you which class to open. After Stefania's change #493 the photo code lives in a new class, but the message still named the old one. At the defense, a red step would have sent us to the wrong place.

**What I did.** Changed the text of that one message so it names the new class. Nothing else changed: no app code, no API.

**Result.** If step 11 fails, the message points to the right class.

## Part 2: Technical details

| File | Change |
|---|---|
| `backend/src/test/java/com/campus/DemoFlowIT.java` (step 11, ~line 274) | Message names `IncidentPhotoService.attachPhoto (+ IncidentService.attachStoredPhoto)` instead of `IncidentService.attachPhoto` |

**Why.** Stefania's #493 (merged 4 Dec 2026, Refs #364, #467) moved the photo upload out of the DB transaction. The controller now calls `IncidentPhotoService.attachPhoto` (no `@Transactional`, stores the file first), which calls `IncidentService.attachStoredPhoto` (short transaction; on rollback the new file is deleted). `IncidentService.attachPhoto` no longer exists. AGENTS section 5 says a failure message must name the owner and the class to open. Stefania asked me to fix it after her merge. Both classes are in her `incident/` module.

**Tested.** `./gradlew build` is green; `DemoFlowIT` still passes (message text only).

**Problems.** None.
