# DemoFlowIT points to the right classes again (Necula Matei)

**Role:** Member 1, Cloud, Security & Auth
**Date:** 2026-12-04
**Branch / PR:** `fix/test-demoflow-service-names` (#485)
**See also:** Calin's #477 (split of `ReservationService`), `docs/testing/defense-playbook.md`, checklist #471

---

## Part 1: In simple terms

`DemoFlowIT` replays the whole demo through the API. When a step fails, its message says which class to open. Calin moved "my reservations" and check-out/return out of `ReservationService` into two smaller classes (#477), so four messages sent the reader to a method that no longer lives there. They now name the right classes. Nothing the app does has changed.

## Part 2: Technical details

| File | Change |
|---|---|
| `backend/src/test/java/com/campus/DemoFlowIT.java` | 4 lines: `ReservationService.getMyReservations` → `ReservationQueryService.getMyReservations`; `ReservationService.checkOutReservation` (comment + message) → `ReservationDeskService.checkOutReservation`; `ReservationService.returnReservation` → `ReservationDeskService.returnReservation` |

**Why it matters:** at the defense the professor may break something on purpose; a red test must point to the class that owns the rule (AGENTS §5, "Tests that explain themselves").

**How checked:** every `Class.method` named in `DemoFlowIT` was matched against `backend/src/main` with a small script: all of them exist now. `./gradlew spotlessApply test --tests DemoFlowIT` passes (4 Dec 2026).

**Problems and fixes:** none.
