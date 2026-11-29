# 67 — Full-Flow End-to-End Integration Test (`ReassignmentFullFlowIT`)

## Part 1: In simple terms

To verify that all of our M2 features work together end-to-end against a real PostgreSQL 18 database (not just in isolated unit tests), this PR adds a full-flow HTTP integration test (`ReassignmentFullFlowIT`). In one continuous scenario it proves that:

1. A student books a primary asset for tomorrow morning.
2. A second student asks for the next free slots (`#353`) and is recommended the immediately following free window.
3. An admin runs the dry-run **Maintenance Impact Simulator** (`#351`), which predicts the exact same-model substitute without writing anything to the database.
4. The first student reports a `HIGH`-severity incident on the primary asset; the real reassignment engine moves the booking to the exact substitute predicted by the simulator and logs it under `GET /api/v1/admin/reassignments`.
5. The second student joins the FIFO waitlist (`#349`, `#350`) on the now-occupied substitute; when the first student cancels the moved booking, the `AFTER_COMMIT` waitlist listener automatically promotes the second student to a `CONFIRMED` reservation.

## Part 2: Technical details

| Item | Details |
|---|---|
| Test class | `backend/src/test/java/com/campus/reassignment/service/ReassignmentFullFlowIT.java` |
| Stack exercised | Real `MockMvc` + Spring Security JWT (`ROLE_STUDENT` / `ROLE_ADMIN`) + PostgreSQL 18 (`@SpringBootTest`, `@AutoConfigureMockMvc`, fixed `Clock` in `Europe/Bucharest`) |
| Endpoints covered | `POST /api/v1/reservations`, `GET /api/v1/reservations/next-free-slots`, `POST /api/v1/admin/reassignments/simulate`, `POST /api/v1/incidents`, `GET /api/v1/admin/reassignments`, `POST /api/v1/reservations/waitlist`, `POST /api/v1/reservations/{id}/cancel` |
| Isolation | Uses generated `RETURNING id` rows per run and targeted `tearDown()` deletes; zero non-`api` cross-module Java imports (ArchUnit compliant) |
