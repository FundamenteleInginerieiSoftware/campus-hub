# 79. `ReservationApi.findById` for Return Feedback (`#469`, `#409`)

## Part 1: In simple terms

Stefania's upcoming "Was it working?" quick feedback feature (`#409`) lets a student report whether equipment worked right after returning it. Before saving feedback, the incident module must verify that the booking exists, belongs to that student, and has `RETURNED` status. Previously `ReservationApi` only exposed a lookup for currently checked-out assets (`findCurrentCheckout`), so it could not look up a returned booking by its ID. Adding `findById` gives the incident module a clean, read-only lookup across the module boundary without breaking encapsulation.

---

## Part 2: Technical details

| Component | Change |
|---|---|
| `ReservationApi` (`com.campus.reservation.api`) | Added `Optional<ReservationSummary> findById(Long reservationId)` |
| `ReservationService` (`com.campus.reservation.service`) | Implemented `findById` with `@Transactional(readOnly = true)`, delegating to `reservationRepository.findById` and mapping to `ReservationSummary` via a shared `toSummary` helper |
| `ReservationServiceTest` | Added `findByIdReturnsSummaryWhenFound` and `findByIdReturnsEmptyWhenMissing` Mockito unit tests with rule-named assertions |
| Docs | Updated `docs/modules/reservation.md` §2, `AGENTS.md` §7 & §9 (`ReservationApi`), and `docs/whats-left.md` §6 |
