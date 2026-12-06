# Campus Equipment & Incident Hub — Team Test Plan

**Document:** Software Quality Assurance & Verification Plan  
**Author / Test Lead:** Călin Murariu ([@Swiorx](https://github.com/Swiorx))  
**Target:** FIS Course 2026 — 12-week Modular Monolith  
**Tech Stack:** Spring Boot 4.1.1, Java 25, PostgreSQL 18, Gradle, ArchUnit, JaCoCo, PIT Mutation Testing, React + Vite + TypeScript  

---

## 1. Objectives & Scope

The purpose of this Test Plan is to define the testing strategy, quality gates, test hierarchy, and execution guidelines for the **Campus Equipment & Incident Hub** platform.

As a multi-tenant university lab management system where equipment is reserved and automatically reassigned upon equipment failure, software reliability and concurrency guarantees are critical. The testing suite must ensure that:
1. **Overlap Prevention:** No two students can reserve the same equipment item during overlapping time windows under any circumstance, including simultaneous concurrent requests.
2. **Transaction Isolation & Fault Tolerance:** Automatic reassignment runs in isolated per-booking transactions (`REQUIRES_NEW`) after the incident report is successfully committed, preventing rollback cascades across bookings or back to the incident.
3. **Module Encapsulation:** Modules (`catalog`, `reservation`, `incident`, `reassignment`, `user`) communicate strictly via public `api` packages and Spring Application Events, enforced via ArchUnit.
4. **Deterministic Time Handling:** All business logic depending on time operates via a shared `Clock` bean, guaranteeing reproducible test execution independent of execution time and timezone discrepancies.
5. **Mutation Resilience (PIT):** Tests must assert real behavioral outcomes, not just execute lines. Mutation testing is available on demand to evaluate whether test assertions catch real faults. Developers use PIT to identify surviving mutants in service packages without enforcing a rigid global mutation threshold.
6. **Quality Gates & Targets:** Every pull request must pass spotless formatting, ArchUnit architecture rules, and complete test execution (unit + integration), targeting ~ 70% line coverage on service packages (enforcement gate planned for W10).

---

## 2. Test Hierarchy (Testing Pyramid)

We employ a 5-tier testing hierarchy that balances execution speed, isolation, mutation resilience, and end-to-end correctness.

```
       / \
      / E2E\        Tier 5: Manual E2E Smoke & Workflow Checklist
     /------\
    /  Arch  \      Tier 4: ArchUnit Monolith Architecture Rules
   /----------\
  /  Mutation  \    Tier 3: PIT Mutation Testing (info.solidsoft.pitest)
 /--------------\
/  Integration   \  Tier 2: @SpringBootTest, @WebMvcTest & @DataJpaTest (PostgreSQL 18)
/----------------\
/   Unit Tests    \ Tier 1: Mockito Service Tests & Domain Unit Tests (No Spring Context)
--------------------
```

### Tier 1: Unit Tests (Fast & Isolated)
- **Frameworks:** JUnit Jupiter 5, AssertJ, Mockito (`@ExtendWith(MockitoExtension.class)`).
- **Scope:** Pure business logic inside `@Service` classes, strategy implementations (`SameModelStrategy`, `SameCategoryStrategy`), entity state machines (`Reservation`, `IncidentReport`, `Asset`), and mapping records.
- **Rule:** **No Spring ApplicationContext is booted.** Collaborator dependencies (repositories, external module API facades) are mocked with `@Mock`. This keeps individual test runs under 100 milliseconds.
- **Clock:** Fixed clock injected via `Clock.fixed(Instant.parse("2026-11-02T10:00:00Z"), ZoneId.of("Europe/Bucharest"))`.

### Tier 2: Slice & Integration Tests (PostgreSQL 18)
- **Frameworks:** Spring Boot Test, `@DataJpaTest`, `@WebMvcTest`, `@SpringBootTest`.
- **Database:** Local and CI PostgreSQL 18 instances (`campus_test`). No H2 or in-memory DB is used to guarantee identical dialect, row locking semantics, and Flyway migration behavior.
- **Slices:**
  1. **`@WebMvcTest`**: Validates HTTP status codes (200, 201, 204, 400, 401, 403, 404, 409), validation annotations (`@NotNull`, `@Size`), and JSON RFC 9457 `ProblemDetail` structures. Security is verified using `@WithMockUser(roles = "ADMIN")`.
  2. **`@DataJpaTest`**: Validates SQL queries, Spring Data Specifications, and custom overlap JPQL queries (`r.startTime < :end AND r.endTime > :start`).
  3. **`@SpringBootTest` Integration Suites (`*IT.java`)**:
     - `ReservationConcurrencyIT`: Uses multithreaded workers (`ExecutorService` + `CountDownLatch` + `pg_stat_activity` lock polling) to verify double-booking prevention, advisory quota locks, disabled-user/disabled-admin races, transfer accept/reject races, bundle cancel locks, check-out vs no-show races, and the global lock DAG (`Quota -> Reservation -> Asset -> Transfer -> Waitlist -> Hold`).
     - `ReassignmentRollbackIT` & `AssetRetiredReassignmentIT`: Verify per-booking `REQUIRES_NEW` isolation, concurrent substitute fallback, incident-vs-retire source-asset guards, and `AssetRetiredEvent` (`triggered_by = RETIRED`, `incident_id = NULL`).
     - `WaitlistConcurrencyIT` & `WaitlistPromotionIT`: Verify parallel waitlist joins (unique active slot + 5-entry cap), disable-vs-promotion deadlock freedom, orphan-join draining, and `AFTER_COMMIT` `SlotFreedEvent` auto-promotion across cancels, returns, no-shows, and hold expiries.
     - `ReassignmentFullFlowIT` (#383, expanded on 3 Dec): Runs an end-to-end M2 HTTP + PostgreSQL 18 journey linking booking, next-free-slots (#353), maintenance simulator dry-run (#351) vs real incident reassignment, live SSE push verification (`#290`/`#449`), `/reservations/me` & `/reservations/me/summary` (`#444`/`#448`), and cancel → waitlist auto-promotion (#349, #350).
     - `UserDisabledReservationListenerIT` & `IdempotencyServiceIT`: Verify `AFTER_COMMIT` + `REQUIRES_NEW` disabled-user booking/waitlist cancellation and idempotency key replay/takeover semantics.
     - `SecurityPassIT`: Audits all HTTP endpoints for IDOR protections (404 on other students' data) and verifies that `/api/v1/admin/**` rejects unauthenticated or student tokens with 401/403 `ProblemDetail`.
     - `DemoFlowIT`: Runs the entire M1 demo journey through the HTTP API with `@TestMethodOrder(MethodOrderer.OrderAnnotation.class)`, isolating data with dynamic run prefixes and cleanly tearing down test records in `@AfterAll`.
     - `IncidentFlowIT` & `LiveStreamIT`: Verify incident triage, photo lifecycle, and SSE live notification delivery.
     - `IncidentQuotaConcurrencyIT`, `IncidentResolveConcurrencyIT`, `AdminUserConcurrencyIT`, `CatalogConcurrencyIT`: Verify incident quota/resolve locks, admin-role locks, and catalog `23505` races.

### Tier 3: Mutation Testing (PIT — On-Demand Local Only)
- **Framework:** PIT Mutation Testing via the `info.solidsoft.pitest` Gradle plugin 1.19.0 (with PIT 1.30.1 and `pitest-junit5-plugin` 1.2.3, integrated in PR #180).
- **Rationale:** Line and branch coverage only measure whether code was reached; they cannot prove that assertions would fail if business logic broke. PIT introduces synthetic bytecode faults (mutants) and verifies that test suites detect and kill them.
- **Active Mutator Group:** `DEFAULTS` (Conditionals Boundary, Increments, Invert Negatives, Math, Negate Conditionals, Return Values, Void Method Calls). `build.gradle` defines no custom mutators, so PIT runs its standard default group.
- **Mutation Targets & Measurement:**
  PIT is executed on-demand and does not enforce a rigid failure threshold (the team decision is the ~70% JaCoCo line coverage gate in W10; there is no global 100% mutation target).
  - Baseline run (#180, on commit `99d0261`): achieved **87% overall** mutation coverage, and **92%** across reservation and reassignment.
  - W6 milestone (#191 / #201, 5 Nov 2026): reached **97.6% (164/168)** on `com.campus.reservation.service.*` and **91.3% (42/46)** on `com.campus.reassignment.service.*`.
  - **Latest W9/M2 run (3 Dec 2026, on `main` `82596c7` + expanded `ReassignmentFullFlowIT`):** achieved **97% overall** (**1,908 / 1,968** mutants killed, **98% test strength**, 23 `NO_COVERAGE`), and **98.3% (949 / 965 killed, 0 `NO_COVERAGE`)** across `reservation`, `reassignment`, and `common.time` (all 16 remaining survivors are equivalent/logging/sleep-math mutants, including the equivalent `minutes > 0` boundary in `#448`).
  - Reports generated at `backend/build/reports/pitest/index.html`.
- **CI Policy (Strictly Local / On-Demand):**
  > [!IMPORTANT]
  > **PIT does NOT run in GitHub Actions CI (`.github/workflows/ci.yml`).**
  > Mutation testing compiles and executes test suites against hundreds of synthetic bytecode variants. Running PIT in CI would unnecessarily inflate CI runtimes. A local PIT run takes about **3 minutes** (PostgreSQL running, matching `build`). To keep execution lean and fast, `build.gradle` configures `excludedTestClasses` to skip slow `*IT` integration suites, ArchUnit tests (`com.campus.architecture.*`), and context-only startup tests. Developers run PIT locally on-demand when checking business rules:
  ```bash
  cd backend
  ./gradlew pitest
  ```

### Tier 4: Architectural Tests (ArchUnit)
- **Framework:** ArchUnit 1.5.1 (`com.campus.architecture.ModuleBoundaryArchitectureTest` and `CodingConventionsArchitectureTest`).
- **Enforced Constraints:**
  - **Modular Monolith Encapsulation:** Non-`api` packages (`domain`, `repository`, `service`, `web`, and `admin` from `#515`) cannot be accessed from outside their owning module (`ModuleBoundaryArchitectureTest`).
  - **Dependency Hierarchy:** `catalog` and `reservation` must never depend on `incident` or `reassignment`; `project` is a leaf module that no module (including `config` and `messaging` from `#515`) may depend on.
  - **Entity Exposure Guard:** `@RestController` public (and `#515` `@*Mapping` package-private) handler methods must not return or accept JPA `@Entity` types (`controllers_must_not_expose_entities`) or `Page<T>`; public API facade methods must not expose JPA `@Entity` classes (`api_packages_must_not_expose_entities`). Persisted enum fields on `@Entity` classes must declare `@Enumerated(EnumType.STRING)` (including unannotated enum fields checked in `#515`, `entities_must_not_use_ordinal_enum_mapping`).
  - **Coding Conventions:** Entities must not define `equals`, `hashCode`, or `toString` (forbidden hand-written or via Lombok `@Data`, `@EqualsAndHashCode`, `@ToString`); `@CrossOrigin` is **forbidden** on controller classes and methods (dev proxy and CloudFront handle origin); `@Transactional` is **forbidden** on controller classes/methods and repository interfaces/methods (permitted on service methods only); constructor injection is enforced (no `@Autowired` on fields); Spring Boot 4 / Jakarta imports enforced (no `javax.*` or legacy Boot 2/3 annotations).

### Tier 5: Frontend Quality, Unit Tests & Manual E2E Verification
- **Automated Frontend Verification:** `npm test` (**80** Vitest unit tests across **13** `*.test.ts` files on `main` covering pure helpers across reservation, incident, error mapping, navigation, live SSE, date formatting, and desk workflows), `npm run lint`, and `npm run build` executed in CI to verify TypeScript types, React component signatures, and CSS styling.
- **Manual Verification Script:** 10-step end-to-end user journey across student registration, equipment browsing, time slot booking, incident reporting with photo upload, automated substitute reassignment, and admin desk equipment checkout.

---

## 3. Concurrency & Transactional Verification

Special emphasis is placed on concurrency and distributed failure modes:

| Test Class | Objective | Technique | Expected Outcome |
|---|---|---|---|
| `ReservationConcurrencyIT` | Verify pessimistic row locking on equipment during booking | 2 concurrent threads synchronized with `CountDownLatch` executing `bookReservation()` | Exactly 1 transaction commits (HTTP 201); 1 transaction fails with 409 `RESERVATION_CONFLICT` |
| `ReassignmentRollbackIT` | Verify transaction autonomy and candidate fallback (#112/#149) | Simulate concurrent substitute contention and booking failure | Raced candidate falls back to next substitute; single booking failure is isolated while others commit |
| `ReservationConcurrencyIT.sameStudentTwoDifferentAssetsCannotBypassActiveQuotaLimit` | Validate advisory locks on user active booking quotas | Concurrent booking requests by the same student exceeding quota limit | Exactly 2 active bookings permitted; concurrent 3rd request rejected with 409 `RESERVATION_LIMIT_REACHED` |
| `WaitlistConcurrencyIT` | Parallel waitlist joins, 5-entry cap, disable-vs-promotion deadlock freedom & orphan-join drain (#349) | 10-thread parallel joins + `pg_stat_activity` lock-wait synchronization under the global lock DAG | Exactly 1 `WAITING` row per duplicate slot, cap ≤ 5, zero deadlocks, zero orphan `WAITING` rows for disabled users |
| `WaitlistPromotionIT` | `AFTER_COMMIT` `SlotFreedEvent` auto-promotion on cancel, return, no-show & hold expiry (#350) | Real PostgreSQL transactions + concurrent cross-asset promotions | FIFO waiter promoted to `CONFIRMED` with post-commit notification; cross-asset promotions never deadlock |
| `AssetRetiredReassignmentIT` | Concurrent incident + retire source-asset guard & `AssetRetiredEvent` wiring (#311, #327, #333) | `CyclicBarrier` racing `moveToAsset` / `forceCancel` on the same reservation | Exactly one trigger moves/logs/notifies; the loser sees `Optional.empty()` |
| `CatalogConcurrencyIT` | Unique-constraint `23505` races on categories, lab rooms & assets (#374) | Parallel creates with identical names/serial numbers | Clean 409 conflict without querying an aborted PostgreSQL transaction |
| `IncidentQuotaConcurrencyIT` | Max 3 OPEN reports per student holds under parallel reports (#229) | 2 threads, one student, two assets, start gate | Exactly 1 report saved; the other gets 409 `TOO_MANY_OPEN_INCIDENTS` |
| `IncidentResolveConcurrencyIT` | Asset row lock in `IncidentService.releaseAssetIfNoOtherIncident` (#269) | 2 admins resolve the last two HIGH incidents of one asset; a `beforeCommit` gate holds each transaction open until the other is ready, so without the lock the race happens every time | Both resolves succeed and the asset ends `AVAILABLE` (never `UNDER_MAINTENANCE` with no active incident) |
| `AdminUserConcurrencyIT` | `lockEnabledByRole` in `AdminUserService.changeRole` and `disable` (#269) | The only two admins demote / disable each other at once, same commit gate | 1 request succeeds, the other gets 409 `LAST_ADMIN_REQUIRED`; exactly one enabled admin is left |
| `AssetRepositoryTest` / `AssetServiceTest` / `AssetControllerTest` (`@Version` / `STALE_VERSION`, #220, #278) | Prevent stale asset edits via optimistic locking | Conflicting updates with stale `@Version` on `Asset` | `OptimisticLockingFailureException` / stale-version guard returns HTTP 409 `STALE_VERSION` |

---

## 4. Deterministic Time Strategy

Uncontrolled system time (`LocalDateTime.now()` / `Instant.now()`) causes non-deterministic test failures (e.g., tests failing when run after 20:00 closing hours, or tests failing after midnight).

### Mandate
- Direct calls to `LocalDateTime.now()` or `Instant.now()` are **forbidden** across all backend modules.
- All date/time operations must use `LocalDateTime.now(clock)` or `Instant.now(clock)`.
- The production bean `ClockConfig` supplies `Clock.system(ZoneId.of("Europe/Bucharest"))`.

### Test Configuration Pattern
In test classes requiring time manipulation, a fixed clock is provided:
```java
@TestConfiguration
static class TestClockConfig {
    @Bean
    @Primary
    public Clock testClock() {
        return Clock.fixed(
            Instant.parse("2026-11-02T10:00:00Z"),
            ZoneId.of("Europe/Bucharest")
        );
    }
}
```

---

## 5. Quality Gates & Coverage Thresholds

Every Pull Request must satisfy the following automated gates before merge:

1. **Static Analysis & Formatting:**
   ```bash
   ./gradlew spotlessCheck
   ```
   Must pass with zero formatting discrepancies.

2. **Automated Test Suite:**
   ```bash
   ./gradlew test
   ```
   All unit, slice, architectural, and integration tests must pass (**1,821 executed JUnit test cases** across **170 JUnit test suites**, counted by summing `tests` across `backend/build/test-results/test/TEST-*.xml`—which counts each `@ParameterizedTest` invocation and `@Nested` suite individually—measured on `main` `7dcc64f1`, 6 Dec 2026; plus **80 Vitest unit tests** across **13** files on `main` via `npm test`).

3. **Code Coverage (JaCoCo — Measured on `main` `7dcc64f1`, 6 Dec 2026):**
   ```bash
   ./gradlew test jacocoTestReport
   ```
   - **Line Coverage Target:** ≥ 70% on `*.service.*` packages (formal W10 gate). Every service package already exceeds 88%:
     - **Global backend:** **98.3% line** (`4,591 / 4,670`), **93.2% branch** (`1,698 / 1,822`).

   | Package | Line Coverage | Branch Coverage |
   |---|---|---|
   | `com.campus.reassignment.service` | **100.0%** (`270 / 270`) | **95.1%** (`97 / 102`) |
   | `com.campus.project.service` | **99.2%** (`242 / 244`) | **100.0%** (`132 / 132`) |
   | `com.campus.catalog.service` | **99.0%** (`290 / 293`) | **94.7%** (`89 / 94`) |
   | `com.campus.incident.service` | **98.8%** (`343 / 347`) | **97.9%** (`143 / 146`) |
   | `com.campus.user.service` | **98.4%** (`244 / 248`) | **100.0%** (`64 / 64`) |
   | `com.campus.reservation.service` | **98.2%** (`1,565 / 1,593`) | **94.4%** (`690 / 731`) |
   | `com.campus.notification.service` | **95.8%** (`161 / 168`) | **90.6%** (`29 / 32`) |
   | `com.campus.storage.service` | **88.7%** (`102 / 115`) | **70.0%** (`63 / 90`) |

   - Reports generated at `backend/build/reports/jacoco/test/html/index.html`.

4. **Mutation Resilience (PIT — Local On-Demand):**
   ```bash
   cd backend && ./gradlew pitest
   ```
   - **Target:** On-demand quality tool to find and eliminate surviving mutants in critical business rules before W10. (Team policy: ~70% JaCoCo line coverage gate in W10; no mandatory global mutation threshold).
   - **Baseline (4 Dec 2026):** Global backend **98% mutation coverage** (`1,928 / 1,966` killed, **99% test strength**); `reservation`, `reassignment`, and `common.time` **98.3% mutation coverage** (**947 / 963** killed, **0 `NO_COVERAGE`**).
   - **CI Note:** Excluded from GitHub Actions CI to guarantee fast CI feedback. Executed locally on-demand before opening PRs on business logic.

5. **Frontend Quality Check:**
   ```bash
   cd frontend && npm test && npm run lint && npm run build
   ```
   All Vitest unit tests pass, zero TypeScript errors, zero `oxlint` warnings, and the Vite production build completes cleanly.

---

## 6. Test Environment & Database Setup

To maintain parity between local developer laptops and GitHub Actions CI:
- **Engine:** PostgreSQL 18.
- **Port:** 5432 (local default).
- **Database Names:**
  - `campus`: Local application runtime.
  - `campus_test`: Dedicated integration test execution database.
- **Credentials:** Default test environment uses `DB_USERNAME=campus`, `DB_PASSWORD=campus`.
- **Flyway Migrations:** Applied automatically on test context startup via `ddl-auto=validate`.

---

## 7. Test Naming & Coding Conventions

- **Class Names:**
  - Unit tests: `<ClassName>Test.java` (e.g., `ReservationServiceTest`, `SameModelStrategyTest`)
  - Integration tests: `<ClassName>IT.java` (e.g., `ReservationConcurrencyIT`, `ReassignmentRollbackIT`, `ReassignmentFullFlowIT`, `DemoFlowIT`, `IncidentFlowIT`)
  - Architecture tests: `*ArchitectureTest.java` (e.g., `CodingConventionsArchitectureTest`, `ModuleBoundaryArchitectureTest`)
- **Method Names:** Follow the Given-When-Then or descriptive action format:
  - `rejectsOverlappingReservation()`
  - `autoCancelsWhenNoSubstituteAvailable()`
  - `allowsCheckoutWithinGracePeriod()`
  - `throwsNotFoundWhenAssetDoesNotExist()`
- **Assertions:** Use AssertJ fluent assertions (`assertThat(result)...`) for readable, expressive failure messages.
