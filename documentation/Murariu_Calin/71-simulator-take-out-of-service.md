# 71. Maintenance Simulator "Take Out of Service" Action (`#400`)

## Part 1: In simple terms

After running a maintenance simulation ("if this oscilloscope goes down tomorrow, 3 bookings would move and 1 would cancel"), an admin can now click **Report a problem…** directly on the simulator result. That opens the standard incident report dialog pre-filled with that equipment unit, and once submitted (`HIGH`/`CRITICAL` takes it out of service immediately, while `LOW`/`MEDIUM` leaves it in use until repair starts), shows a direct link to the **Reassignment log** so the admin (and defense reviewer) can compare the live outcome side-by-side with the dry-run prediction.

---

## Part 2: Technical details

### Changes
- **`frontend/src/pages/MaintenanceSimulatorPage.tsx`**:
  - Added a red **Report a problem…** button in the simulation result header (`result !== null`), opening Stefania's existing `<ReportIncidentModal>` with `initialAssetId={result.assetId}` (no edits to `ReportIncidentModal`).
  - Added `handleReported(incident, photoSaved)` to close the modal, show a confirmation alert linking to `/incidents/{id}` and `/admin/reassignments` ("Compare in Reassignment log ->"), and refresh the available asset selector in the background when `takesOutOfUseAtOnce(incident.severity)` is true (`HIGH` / `CRITICAL`).
  - Cleared `reportedNotice` when starting a new simulation or switching equipment.

### How to verify
1. Run `cd frontend && npm run lint && npm run build`.
2. Log in as `admin@campus.test`, open `/admin/maintenance-simulator`, select an asset with upcoming bookings, click **Simulate maintenance impact**, then click **Report a problem…**, submit a `HIGH` incident, and follow **Compare in Reassignment log →** to verify the actual moves match the simulation.
