# Campus Equipment & Incident Hub — Test Plan

**Author / Test Lead:** Călin Murariu ([@Swiorx](https://github.com/Swiorx))  
**Scope:** Whole-project quality assurance and verification strategy for **Campus Equipment & Incident Hub** (backend modular monolith, frontend SPA, database migrations, and CI/CD gates).  
**Suite Summary:** **1,684 backend JUnit test methods** across **150 test files** (**1,824 executed invocations** across **170 JUnit suites** when expanding `@ParameterizedTest` and `@Nested`), and **100 frontend Vitest unit tests** across **15 test files**.  
**Companion documents:** [`defense-playbook.md`](defense-playbook.md) (how to diagnose and fix a failing test) · [`e2e-checklist.md`](e2e-checklist.md) (manual browser verification locally and on AWS).

---

## 1. Objectives & Quality Goals

This document defines **how we test** and **what we test** across the entire team (authentication & security, catalog, reservations, incidents, auto-reassignment, projects, storage/notifications, and frontend).

Our test suite is designed to guarantee:

1. **Correctness of business rules:** State transitions, time-window constraints, quotas, role permissions, and input validation behave consistently across API endpoints and UI helpers.
2. **Concurrency & transaction safety:** Simultaneous requests (double bookings, quota races, incident resolution, admin role changes, waitlist joins, and catalog uniqueness) are verified under real multi-threaded PostgreSQL 18 transactions, and async listeners (`AFTER_COMMIT` + `REQUIRES_NEW`) isolate failures.
3. **Security & tenant isolation:** Every protected endpoint enforces JWT authentication, `/api/v1/admin/**` restricts access to admins, and IDOR checks return `404` for other students' resources.
4. **Modular monolith boundaries:** Module encapsulation (`api`-only cross-module imports), acyclic dependencies, and Spring Boot 4 / JPA coding conventions are machine-enforced on every build via ArchUnit.
5. **Deterministic execution:** Time-sensitive logic uses an injected `Clock`, and integration tests run against real PostgreSQL 18 (`campus_test`) with Flyway migrations rather than an in-memory database.
6. **Maintainable quality gates:** Every PR must pass formatting (`spotlessCheck`), all automated backend and frontend tests, `>= 70%` JaCoCo line coverage per `*.service` package, and a clean production frontend build.

---

## 2. How We Test: The Testing Pyramid

We organize verification into five complementary layers, from fast isolated unit tests up to full-stack integration and manual browser checks:

```
         / \
        /E2E\         5. Manual Browser E2E Checklist (Local & AWS)
       /-----\
      / Arch  \       4. ArchUnit Monolith & Coding Rules
     /---------\
    / Mutation  \     3. PIT Mutation Testing (On-demand local)
   /-------------\
  /  Integration  \   2. @WebMvcTest, @DataJpaTest & @SpringBootTest (*IT)
 /-----------------\
/    Unit Tests     \ 1. JUnit 5 + Mockito (Backend) & Vitest (Frontend)
---------------------
```

### Layer 1: Unit Tests (Fast & Isolated)
- **Backend (`*Test.java`):** JUnit Jupiter 5, AssertJ, and Mockito (`@ExtendWith(MockitoExtension.class)`). Tests pure business logic in services, domain entity state transitions, strategies, calculators, and mappers without booting a Spring `ApplicationContext`.
- **Frontend (`*.test.ts`):** Vitest (`vitest run`) placed alongside pure TypeScript helper modules (API error mapping, reservation rules, date formatting, SSE/live helpers, incident & desk helpers) without launching a browser.

### Layer 2: Slice & Integration Tests (PostgreSQL 18)
- **`@WebMvcTest`:** Verifies HTTP status codes (`200`, `201`, `204`, `400`, `401`, `403`, `404`, `409`), bean validation (`jakarta.validation`), security annotations (`@WithMockUser`), and RFC 9457 `ProblemDetail` error payloads.
- **`@DataJpaTest`:** Verifies custom JPQL queries, Spring Data `Specification` filters, Flyway schema compatibility (`ddl-auto=validate`), and optimistic locking (`@Version`) against `campus_test`.
- **`@SpringBootTest` (`*IT.java`):** End-to-end API flows, security audits, transaction boundaries (`AFTER_COMMIT` / `REQUIRES_NEW`), and multi-threaded concurrency tests using `ExecutorService`, `CountDownLatch`/`CyclicBarrier`, and PostgreSQL `SELECT ... FOR UPDATE` / advisory locks.

### Layer 3: Mutation Testing (PIT — On-Demand Local)
- **Tooling:** `info.solidsoft.pitest` Gradle plugin (`./gradlew pitest`), configured in `backend/build.gradle`.
- **Purpose:** Line coverage shows which lines ran, not whether assertions would catch a bug. PIT mutates compiled bytecode (e.g., boundary conditions, negated conditionals, removed void calls, changed return values) and checks whether our tests kill the mutant.
- **Policy:** Run **locally on-demand** before major PRs or refactors (takes ~3 minutes with PostgreSQL running). Excluded from CI to keep PR feedback fast. `*IT` suites, ArchUnit tests, and seeders/config wiring are excluded in `build.gradle` so PIT focuses on business logic.

### Layer 4: Architectural Tests (ArchUnit)
- **Classes:** `com.campus.architecture.ModuleBoundaryArchitectureTest` and `com.campus.architecture.CodingConventionsArchitectureTest`.
- **What they enforce:**
  - **Encapsulation:** Cross-module imports may only target `..api..` packages (never `domain`, `repository`, `service`, `web`, or `admin`).
  - **Dependency DAG:** `catalog` and `reservation` never depend on `incident` or `reassignment`; `project` is a leaf module that nothing else depends on.
  - **API & JPA safety:** Controllers and `..api..` facades never expose `@Entity` types or Spring `Page<T>`; persisted enums use `@Enumerated(EnumType.STRING)`; entities never define `equals`/`hashCode`/`toString`.
  - **Framework hygiene:** No `@CrossOrigin`, no `@Transactional` on controllers or repositories, constructor injection only (no `@Autowired` fields), no `LocalDateTime.now()`/`Instant.now()` without `Clock`, and no legacy `javax.*` / Spring Boot 2/3 imports.

### Layer 5: Manual E2E Verification
- **Checklist:** [`docs/testing/e2e-checklist.md`](e2e-checklist.md).
- **Purpose:** Covers what automated API and unit tests cannot observe—actual browser rendering, Mantine UI states, toasts, live SSE updates across two browser windows, dark/light themes, QR camera scanning, and file/photo uploads. Run locally on a fresh DB and against AWS before demos and the defense.

---

## 3. What We Test: Coverage by Module & Area

Every module has its own unit, slice, and (where applicable) integration tests owned by the module's maintainer:

| Module / Area | What Is Tested | Key Test Suites |
|---|---|---|
| **Auth, Users & Security** (`user`, `config`) | Registration, login, JWT issuance & revocation on password change or account disable (bypassing Hibernate L1 cache), password reset tokens, auth rate limiting, rotating QR/6-digit pickup passes, admin user management & last-admin lock, IDOR (`404`) & `/api/v1/admin/**` (`401`/`403`) enforcement, OpenAPI docs, SPA routing | `AuthServiceTest`, `UserServiceTest`, `PasswordResetServiceTest`, `PickupPassServiceTest`, `AdminUserServiceTest`, `SecurityConfigTest`, `AuthRateLimitIT`, `AuthFlowIT`, `ChangePasswordIT`, `PasswordResetIT`, `FindActiveRoleFreshReadIT`, `PasswordChangeRevokesTokensIT`, `AdminUserFlowIT`, `AdminUserConcurrencyIT`, `SecurityPassIT`, `OpenApiDocsIT` |
| **Catalog** (`catalog`) | Categories, lab rooms, and asset CRUD/retirement, search & pagination, optimistic locking (`@Version` / `409 STALE_VERSION`), unique constraint (`23505`) concurrency races, dev seeding | `AssetServiceTest`, `CatalogServiceTest`, `CategoryServiceTest`, `LabRoomServiceTest`, `AssetRepositoryTest`, `CatalogPersistenceTest`, `AssetControllerTest`, `CategoryControllerTest`, `LabRoomControllerTest`, `CatalogConcurrencyIT` |
| **Reservations** (`reservation`) | Time-slot rules (operating hours, half-hour grid, max duration, lead time, active quota), overlap detection, check-out / return / cancel / extend / no-show lifecycle, 1-minute slot holds, transfers, waitlists & `AFTER_COMMIT` auto-promotion, `.ics` calendar feeds, `Idempotency-Key` replay/takeover, pessimistic row & advisory locks, user-disabled cleanup | `ReservationTest`, `ReservationServiceTest`, `ReservationServiceRulesTest`, `ReservationLifecycleServiceTest`, `ReservationHoldServiceTest`, `TransferServiceTest`, `WaitlistServiceTest`, `NextFreeSlotsServiceTest`, `CalendarFeedServiceTest`, `IdempotencyServiceTest`, `ReservationRepositoryTest`, `ReservationControllerTest`, `ReservationConcurrencyIT`, `WaitlistConcurrencyIT`, `WaitlistPromotionIT`, `IdempotencyServiceIT`, `UserDisabledReservationListenerIT` |
| **Incidents & Reliability** (`incident`) | Reporting damage, severity triage & resolution, photo upload validation & transaction boundaries, max open-incident quota race, concurrent resolve vs asset release lock, equipment reliability scoring & student return feedback | `IncidentReportTest`, `IncidentServiceTest`, `IncidentPhotoServiceTest`, `ReliabilityCalculatorTest`, `ReliabilityServiceTest`, `ReturnFeedbackServiceTest`, `IncidentControllerTest`, `AdminIncidentControllerTest`, `IncidentFlowIT`, `IncidentPhotoTransactionBoundaryIT`, `IncidentQuotaConcurrencyIT`, `IncidentResolveConcurrencyIT` |
| **Auto-Reassignment** (`reassignment`) | `SameModelStrategy` & `SameCategoryStrategy` substitute selection, per-booking `REQUIRES_NEW` isolation & fallback on contention, force-cancel when no substitute is free, `AssetDamagedEvent` & `AssetRetiredEvent` listeners, `expectedSourceAssetId` double-move guard, 90-day maintenance impact simulator | `ReassignmentServiceTest`, `ReassignmentBookingProcessorTest`, `SameModelStrategyTest`, `SameCategoryStrategyTest`, `SubstituteStrategyTest`, `MaintenanceImpactSimulatorTest`, `LocalAssetDamagedListenerTest`, `LocalAssetRetiredListenerTest`, `AdminReassignmentControllerTest`, `ReassignmentRollbackIT`, `AssetRetiredReassignmentIT`, `ReassignmentFullFlowIT` |
| **Projects** (`project`) | Curated project templates, bilingual search, reserving all required kit items atomically, fresh-read consistency | `ProjectServiceTest`, `ProjectReservationServiceTest`, `ProjectLibraryTest`, `ProjectSearchTest`, `ProjectControllerTest`, `ProjectFlowIT`, `ProjectReservationFreshReadIT` |
| **Storage, Notifications & Common** (`storage`, `notification`, `common`) | Local vs S3 file storage profiles, logging vs SES email profiles, notification inbox, live SSE stream delivery & disconnect on disable/token-revoke, RFC 9457 `GlobalExceptionHandler`, `PageResponse`, database audit log, `CurrentUser`, `ClockConfig` | `LocalStorageServiceTest`, `S3StorageServiceTest`, `LoggingNotificationServiceTest`, `SesNotificationServiceTest`, `NotificationInboxServiceTest`, `LiveStreamsTest`, `LiveStreamIT`, `GlobalExceptionHandlerTest`, `DatabaseAuditServiceTest`, `CurrentUserTest`, `ClockConfigTest` |
| **Cross-Module E2E & Architecture** | Full multi-step student + admin journey over HTTP (`DemoFlowIT`), Spring context startup (`CampusHubApplicationTests`), module boundaries & conventions | `DemoFlowIT`, `CampusHubApplicationTests`, `ModuleBoundaryArchitectureTest`, `CodingConventionsArchitectureTest` |
| **Frontend SPA** (`frontend/`) | API client & RFC 9457 error mapping, reservation booking rules, calendar schedule & hold helpers, incident & reassignment API/helpers, date formatting, navigation, pickup pass, admin desk & simulator helpers, TypeScript compilation & `oxlint` | `client.test.ts`, `errorMessages.test.ts`, `incidents.test.ts`, `live.test.ts`, `reassignments.test.ts`, `bookingRules.test.ts`, `calendarScheduleUtils.test.ts`, `reassignmentAlerts.test.ts`, `reservationFormatters.test.ts`, `useSlotHold.test.ts`, `dates.test.ts`, `navigation.test.ts`, `pickupPassHelpers.test.ts`, `maintenanceSimulatorHelpers.test.ts`, `reservationsDeskHelpers.test.ts` |

---

## 4. Test Environment & Deterministic Time

### Database Parity (PostgreSQL 18)
Both local runs and GitHub Actions CI run against **PostgreSQL 18** (no H2 or embedded databases), ensuring identical SQL dialect, `SELECT ... FOR UPDATE` locking, advisory locks, and Flyway migration behavior.
- **Test database:** `campus_test` on `localhost:5432` (default credentials `campus` / `campus`, configurable via `SPRING_DATASOURCE_URL`, `SPRING_DATASOURCE_USERNAME`, `SPRING_DATASOURCE_PASSWORD`).
- **Schema management:** Flyway migrations run automatically on test startup with `spring.jpa.hibernate.ddl-auto=validate` (set in `backend/src/main/resources/application.yml` and inherited by `backend/src/test/resources/application-test.yml`).

### Deterministic Time (`Clock`)
Production code injects `Clock` (`Europe/Bucharest` via `ClockConfig`) instead of calling `LocalDateTime.now()` or `Instant.now()` directly. Tests that depend on dates or time windows provide a fixed `Clock` (e.g., `Clock.fixed(...)`) and compute test slots relative to that clock so tests never break due to weekends, after-hours checks, or midnight rollovers.

---

## 5. How to Run Tests & Quality Gates

### Local Commands

**Backend** (from `backend/`, with local PostgreSQL 18 running):

```bash
# Full build: Spotless format check + all unit/slice/ArchUnit/IT tests + JaCoCo >= 70% gate
./gradlew build

# Auto-format code before committing
./gradlew spotlessApply

# Run a single test class or package (use --rerun to bypass Gradle UP-TO-DATE cache)
./gradlew test --tests "com.campus.DemoFlowIT" --rerun
./gradlew test --tests "com.campus.architecture.*" --rerun

# Generate JaCoCo HTML report (backend/build/reports/jacoco/test/html/index.html)
./gradlew test jacocoTestReport

# On-demand PIT mutation testing (backend/build/reports/pitest/index.html)
./gradlew pitest
```

**Frontend** (from `frontend/`):

```bash
npm run lint    # oxlint static checks
npm test        # Vitest unit tests
npm run build   # TypeScript type-check (tsc -b) + Vite production bundle
```

### CI Pipeline (`.github/workflows/ci.yml`)
Every pull request and push to `main` spins up a `postgres:18` service container (`campus_test`) and must pass:
1. **Backend (`./gradlew build`):** compiles Java 25, runs all JUnit 5 tests (unit, slice, ArchUnit, and `*IT` integration suites), verifies `spotlessCheck`, and enforces `jacocoTestCoverageVerification` (**minimum 70% line coverage** for every `com.campus.*.service` package). Uploads the JaCoCo report as a workflow artifact.
2. **Frontend:** runs `npm ci`, `npm run lint`, `npm test`, and `npm run build`.

---

## 6. Conventions for Writing New Tests

- **Naming:**
  - Unit & slice tests: `<ClassName>Test.java` (e.g., `AssetServiceTest`, `IncidentControllerTest`)
  - Integration tests: `<Feature>IT.java` (e.g., `AuthFlowIT`, `ReservationConcurrencyIT`)
  - Architecture tests: `*ArchitectureTest.java`
  - Frontend tests: `<module>.test.ts` placed next to the helper file under `frontend/src/`
- **Clarity & Defense Readiness:** Name test methods after the rule being verified (e.g., `rejectsOverlappingReservation()`, `throwsNotFoundWhenAssetDoesNotExist()`). Use AssertJ fluent assertions with `.as(...)` messages that explain **what rule broke and which class/method owns it** (see [`defense-playbook.md`](defense-playbook.md)).
- **Minimum bar for every PR:** New business logic or bug fixes must include tests covering the happy path and at least one failure/edge case; bug fixes should add a failing regression test first.
