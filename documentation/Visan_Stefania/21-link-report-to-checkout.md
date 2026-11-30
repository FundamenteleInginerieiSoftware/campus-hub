# A Report Knows the Booking It Came From (Vișan Ștefania)

**Role:** Member 4 (incidents)
**Date:** 2026-11-30
**Files:** `backend/src/main/java/com/campus/incident/service/IncidentService.java`, `IncidentServiceTest`, `frontend/src/pages/IncidentDetailsPage.tsx`, `docs/api-contract.md`, `docs/modules/incident.md`, `docs/whats-left.md`, `AGENTS.md`, this folder's README
**PR:** #426 (Closes #394)

---

## Part 1: In simple terms

Every problem report has a "booking" field in the database. It was planned from the start (it is on the ER diagram), but it was always empty. At the defense someone would ask "why is it always empty?".

Now, when a problem is reported while the equipment is checked out, the report remembers that booking:

- the student who has the item reports it → linked to their booking;
- an admin reports it, for example at the desk while the student returns it → linked to the student's booking;
- a student reports an item that **another** student has → **not** linked, so they can't find out about someone else's booking.

On the incident details page the "Booking" line now says "Reported during booking #N" or "Not reported during a check-out".

---

## Part 2: Technical details

### 1. Where it is filled

In `reportIncident`, after the asset row is locked (`markUnderMaintenance` for HIGH/CRITICAL, `lockAndRefuseRetired` for LOW/MEDIUM):

```java
private Long currentCheckoutToLink(Long assetId, Long reporterId, boolean reporterIsAdmin) {
    return reservationApi.findCurrentCheckout(assetId)                     // Calin's facade: CHECKED_OUT or OVERDUE
            .filter(checkout -> reporterIsAdmin || checkout.userId().equals(reporterId))
            .map(ReservationSummary::id)
            .orElse(null);
}
```

`incident -> reservation.api` is an allowed dependency (AGENTS §5), and `findCurrentCheckout` was already on the agreed `ReservationApi`. No migration: the column and its FK have existed since the entity freeze. No change to the response shape either: `reservationId` was always in `IncidentResponse`, it just was `null`.

### 2. Why after the asset lock

Calin's `returnReservation` locks the booking row, then the **asset** row, and only then sets `RETURNED`. The report holds the asset lock, so a return of that item has to wait until the report is saved. The check-out the report sees is therefore the one that really had the item at that moment.

### 3. Who gets the link

| Reporter | Check-out on the asset | `reservationId` |
|---|---|---|
| the student who has it | theirs | their booking |
| an admin (desk, #415) | any student's | that booking |
| another student | someone else's | `null` (no leak of another student's booking) |
| anyone | none | `null` |

### 4. Tests (`IncidentServiceTest.LinkToTheCurrentCheckout`)

One test per row of the table above, each with a message naming `currentCheckoutToLink`.

### 5. How to test by hand

1. As `admin@campus.test`: Reservations desk → check out a booking of `student1` (or book one as student1 for now and check it out).
2. As `student1@campus.test`: My reservations → "Report a problem" on that booking → open the new incident → "Booking: Reported during booking #N".
3. As `student2@campus.test`: report the same item → that incident says "Not reported during a check-out".
