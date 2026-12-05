# Reassignment Log Filters & Batch Owner Resolution (`GET /api/v1/admin/reassignments`) (Murariu Călin)

**Role:** Member 3 (Reservations, Auto-Reassignment Engine & SQA Test Lead)  
**Date:** 2026-12-06  
**Files:** `backend/src/main/java/com/campus/reservation/api/ReservationApi.java`, `ReservationRepository.java`, `ReservationQueryService.java`, `ReservationService.java`, `backend/src/main/java/com/campus/reassignment/repository/ReassignmentLogRepository.java`, `ReassignmentService.java`, `AdminReassignmentController.java`, `ReassignmentLogResponse.java`, `frontend/src/components/CalendarBookingView.tsx`, `docs/api-contract.md`, `docs/modules/reservation.md`, `docs/modules/reassignment.md`, `docs/whats-left.md`, and unit/repository/integration tests  
**PR:** #520 (`Refs #469`; F40 + F41 backend support + manual Narrator check-off)

---

## Part 1: In simple terms

On issue `#469`, Stefania requested two backend additions on the admin reassignment log endpoint (`GET /api/v1/admin/reassignments`) so the frontend reassignment audit page can filter logs cleanly and link to each affected student's booking history:

- **Server-side filters (`incidentId` and `outcome`):** Admins can now pass optional query parameters `incidentId` (must be positive, `>= 1`) and `outcome` (`REASSIGNED` or `FORCE_CANCELLED`). The backend combines whichever filters are provided with `AND` semantics while preserving newest-first (`createdAt DESC, id DESC`) pagination.
- **Affected booking owner (`userId`) without N+1 queries:** Each `ReassignmentLogResponse` item now exposes the booking owner's `userId`. Instead of issuing one SQL lookup per log row, `ReassignmentService` collects the page's distinct `reservationId` values and loads all owners in **one batch query** through `ReservationApi.findOwnerIdsByReservationIds`.
- **Manual Narrator verification recorded:** Checked off the manual Windows Narrator accessibility pass on `docs/whats-left.md` (leaving only `P2-2 AWS time check` waiting on Matei's AWS deploy).

---

## Part 2: Technical details

| Area | Change |
|---|---|
| **`ReservationApi` / `reservation`** | Added `findOwnerIdsByReservationIds(Collection<Long> reservationIds)` backed by `ReservationRepository.findOwnerIdsByReservationIds` (Spring Data interface projection `ReservationOwnerProjection` returning `id` + `userId` in a single `WHERE r.id IN :reservationIds` query) and delegated through `ReservationQueryService` / `ReservationService`. Empty/null inputs short-circuit to `Map.of()`. |
| **`ReassignmentLogRepository`** | Extended `JpaSpecificationExecutor<ReassignmentLog>` and removed the unparameterized `findAllByOrderByCreatedAtDescIdDesc` query method so filtering + sorting run through a single `Specification` path (`Sort.by(Sort.Direction.DESC, "createdAt", "id")`). |
| **`ReassignmentLogResponse` & `ReassignmentService`** | Added `Long userId` right after `reservationId` on `ReassignmentLogResponse` and `from(ReassignmentLog, Long)`. Added `@Transactional(readOnly = true) getLogs(Long incidentId, ReassignmentOutcome outcome, int page, int size)` building optional `Specification` predicates (`incidentId`, `outcome`), skipping the `ReservationApi` batch call when a page is empty. Kept `getLogs(int, int)` as a delegating overload. |
| **`AdminReassignmentController`** | Added `@RequestParam(required = false) @Min(1) Long incidentId` and `@RequestParam(required = false) ReassignmentOutcome outcome` (validated by Spring/Bean Validation to `400 VALIDATION_FAILED` / `400 INVALID_PARAMETER`). |
| **Tests, Frontend Nit & Docs** | Dropped duplicate `role="alert"` on the phone sticky-bar booking error in `CalendarBookingView.tsx` (per `#506` review nit so screen readers announce `BookingConfirmationPanel`'s `<ErrorAlert>` once); added unit tests in `AdminReassignmentControllerTest` and `ReassignmentServiceTest`, `@DataJpaTest` PostgreSQL coverage in `ReservationRepositoryTest`, full-flow HTTP assertions in `ReassignmentFullFlowIT`, updated `docs/api-contract.md`, `docs/modules/reservation.md`, `docs/modules/reassignment.md`, and marked `manual Narrator pass` done in `docs/whats-left.md`. |
