# 68 — Test Plan, Diagrams & Report Chapter Sync (W10–W12 Test Lead Deliverables)

## Part 1: In simple terms

With all M2 features (`#349`–`#354`, `#311`, `#289`, `#370`–`#373`) and the PITest hardening (`#382`) merged on `main`, our shared test plan, diagrams, and report chapter still reflected the earlier November M1 snapshot. This PR brings all of them up to date with the real state of the codebase and measured test results:

- **Team Test Plan & Test Report (`docs/testing/test-plan.md`):** Updated with today's measured results (**1,462 JUnit tests across 136 test classes**, **97.7% global JaCoCo line coverage**, **98.2% on `reservation.service`**, **100.0% on `reassignment.service`**, and **96% global / 98.4% Calin-module PITest mutation coverage**) plus all concurrency and full-flow integration suites.
- **Diagrams (`docs/diagrams/reservation-lifecycle.mmd` & `docs/diagrams/database-er.mmd`):** Updated the reservation state diagram with hold confirmation, waitlist auto-promotion, extensions, peer transfers, `AssetRetiredEvent`, and `UserDisabledEvent`; added `reservations.bundle_id` and the four remaining reservation tables (`reservation_transfers`, `reservation_holds`, `calendar_feeds`, `idempotency_records`) to the ER diagram.
- **Report Chapter (`docs/report/reservations-and-reassignment.md`):** Updated the lock hierarchy to `#370`'s global DAG (`Quota -> Reservation -> Asset -> Transfer -> Waitlist -> Hold`), refreshed JaCoCo/PITest tables, and documented the M2 capabilities (`#349`–`#354`, `#311`, `#289`).

## Part 2: Technical details

| File | Updates |
|---|---|
| `docs/testing/test-plan.md` | Updated IT suites list, Concurrency Verification table, PITest W8/M2 results (`1,665/1,736` global, `906/921` Calin modules), and per-service JaCoCo table (`1,462` tests, `97.7%` global line / `91.1%` branch) |
| `docs/diagrams/reservation-lifecycle.mmd` | Added waitlist promotion, hold confirm, extend, transfer, `AssetRetiredEvent`, `UserDisabledEvent`, and `SlotFreedEvent` notes |
| `docs/diagrams/database-er.mmd` | Added `reservations.bundle_id`, `reservation_transfers`, `reservation_holds`, `calendar_feeds`, `idempotency_records` and their FK relationships |
| `docs/report/reservations-and-reassignment.md` | Updated `ReservationSlotValidator` refs, global lock DAG (`#370`), 29 Nov 2026 JaCoCo/PITest metrics, and M2 features section |
