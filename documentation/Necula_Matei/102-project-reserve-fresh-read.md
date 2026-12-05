# Projects "Reserve all" reads fresh asset status (Necula Matei)

**Role:** Member 1, Cloud, Security & Auth (owner of the `project` module)
**Date:** 2026-12-06
**Branch:** `fix/project-reserve-stale-l1-cache`
**See also:** `42-project-reserve-all.md`, `57-active-role-fresh-read.md`, Calin's `ReservationService.bookBundle` / `ReservationSlotValidator`, Liviu's `CatalogService`

---

## Part 1: In simple terms

1. **The rule.** When a student clicks **Reserve all** on a project guide, the app must never book a unit that an admin just retired or that a high-severity damage report just took out of service.
2. **What was wrong.** "Reserve all" works in two steps: first it looks through the catalog to pick free units for the kit, then it hands those units to Calin's bundle booking code to lock and reserve them. Both steps ran inside one shared database session. The first step kept a copy of each equipment record in memory saying "available", so when the second step locked the row and asked "is this unit still available?", Hibernate answered from its saved copy instead of the database. If an admin retired the unit or a damage report marked it under maintenance in between, the booking could still go through.
3. **The fix.** Remove the outer transaction from "Reserve all". The quick lookup now opens and closes its own short read session, and Calin's bundle booking opens a brand-new transaction and session of its own. After locking every unit, it reads the real current status from PostgreSQL and rejects retired or broken equipment. All-or-nothing booking is unchanged because Calin's `bookBundle` still saves the whole kit in one transaction.
4. **Result.** A unit retired or broken right after the lookup is caught and rejected ("asset not bookable") instead of booked. A new integration test guards both the missing outer transaction and the fresh read.

---

## Part 2: Technical details

### Files

| File | Change |
|---|---|
| `backend/src/main/java/com/campus/project/service/ProjectReservationService.java` | Removed `@Transactional` (and its unused import) from `reserve(String, LocalDateTime, LocalDateTime)`; updated the method comment with the bug and fix |
| `backend/src/test/java/com/campus/project/service/ProjectReservationFreshReadIT.java` (new) | `@SpringBootTest` regression test verifying `reserve(...)` has no Spring transaction attribute and that `findAvailableByModel` -> concurrent `RETIRED` update -> `bookBundle` throws `ConflictException("ASSET_NOT_BOOKABLE")` |

No API change (`docs/api-contract.md` unchanged), no Flyway migration, no frontend change.

### Why it failed and why the fix works

| | |
|---|---|
| Bug (Hibernate L1-cache stale read) | `ProjectReservationService.reserve` was `@Transactional`. During `pickUnits(...)`, `CatalogApi.findAvailableByModel(model, null)` (`CatalogService.findAvailableByModel`, `@Transactional(readOnly = true)`, default `REQUIRED`) joined the outer transaction and loaded candidate `Asset` entities into the Hibernate persistence context (L1 cache) with `status = AVAILABLE`. Next, `ReservationApi.bookBundle(...)` (`ReservationService.bookBundle`, `@Transactional`, default `REQUIRED`) joined the **same** transaction and persistence context. Inside `executeBundleBooking`, `CatalogApi.lockForBooking(assetId)` (`Propagation.MANDATORY` -> `findByIdForUpdate`) locked the row in PostgreSQL, and `ReservationSlotValidator.ensureBookable` called `CatalogApi.isBookable(assetId)` (`CatalogService.isBookable` -> `assetRepository.findById(assetId)`). Because `Asset` was already managed in the L1 cache from `findAvailableByModel`, Hibernate returned the cached `AVAILABLE` entity instead of reflecting a concurrent `RETIRED` or `UNDER_MAINTENANCE` commit from another transaction (same L1-cache stale-read class as `57-active-role-fresh-read.md`). |
| Fix | Removing `@Transactional` from `ProjectReservationService.reserve` lets each advisory lookup in `pickUnits` (`CatalogApi.findAvailableByModel` and `ReservationApi.isAssetFree`) execute in its own short `@Transactional(readOnly = true)` transaction and close its `EntityManager` before `bookBundle` runs. `ReservationService.bookBundle` then opens its own `@Transactional` with a fresh persistence context, locks quota -> assets (ascending ID) -> holds, and reads the current committed `Asset` status in `isBookable`. |
| All-or-nothing preserved | `pickUnits` performs read-only advisory queries only. Every write and every authoritative check (user quota lock, active-user check, `lockForBooking`, `isBookable`, student quota, overlap and hold checks, saving all `Reservation` rows with one `bundleId`) still runs inside `ReservationService.bookBundle`'s single transaction. |
| Why fix here, not in `catalog/` | `CatalogService` is Liviu's module (`AGENTS.md` §1/§3), and `reserve` never needed an outer transaction: wrapping advisory reads before `bookBundle` only widened session lifetime and leaked preloaded `Asset` rows across the lock boundary. |

### Connection to teammates

| Who | How this connects |
|---|---|
| Calin (`ReservationService.bookBundle` / `executeBundleBooking`, `ReservationSlotValidator.ensureBookable`) | `bookBundle` is `@Transactional` and now starts the sole write transaction with a clean L1 cache, acquiring locks in ascending asset ID order and rejecting non-`AVAILABLE` units with `ConflictException("ASSET_NOT_BOOKABLE")`. No change in `reservation/`. |
| Liviu (`CatalogService.findAvailableByModel`, `lockForBooking`, `isBookable`) | `findAvailableByModel` (`@Transactional(readOnly = true)`) finishes and closes its persistence context before `bookBundle` calls `lockForBooking` (`Propagation.MANDATORY`) and `isBookable`. No change in `catalog/`. |

### How it was tested

| Test / command | What it checks |
|---|---|
| `ProjectReservationFreshReadIT` (`@SpringBootTest`, PostgreSQL) | (1) Inspects Spring's `TransactionAttributeSource` for `ProjectReservationService.reserve(String, LocalDateTime, LocalDateTime)` and asserts it is `null`, failing immediately if `@Transactional` is re-added. (2) Inserts a student and `Fluke 115` asset, calls `catalogApi.findAvailableByModel("Fluke 115", null)`, commits `UPDATE assets SET status = 'RETIRED'` via `JdbcTemplate`, and asserts `reservationApi.bookBundle(...)` throws `ConflictException` with `code = "ASSET_NOT_BOOKABLE"` (with `finally` cleanup). |
| `ProjectFlowIT` (`@SpringBootTest` + `MockMvc` + `@Transactional`) | End-to-end HTTP + PostgreSQL checks for `GET /api/v1/projects`, `GET /api/v1/projects/{slug}`, `POST /api/v1/projects/{slug}/reserve`, and 409 `PROJECT_COMPONENT_UNAVAILABLE` for a second student. |
| Full backend build | `cd backend && ./gradlew spotlessApply build` (unit, slice, ArchUnit, integration tests, Spotless, and JaCoCo gate). |

### Problems and fixes

| Problem | Fix |
|---|---|
| Existing `ProjectFlowIT` is `@Transactional` on the test class, so everything runs in one rolled-back transaction and cannot reproduce a separate transaction committing `RETIRED` between `pickUnits` and `bookBundle`. | `ProjectReservationFreshReadIT` runs without `@Transactional` on the test method, commits the concurrent status change via `JdbcTemplate` with explicit `finally` cleanup, and asserts `TransactionAttributeSource` directly so no flaky thread timing is needed. |
| Adding a new `@SpringBootTest` with custom mocks or properties would spin up a second Spring context and extra Hikari pool. | `ProjectReservationFreshReadIT` uses no `@MockitoBean` and no extra test properties, so it reuses the cached default `@SpringBootTest` context. |
