# 28 — PITest Mutation Hardening (`catalog`, `notification`, `common.audit`)

**Issue:** Refs [#324](https://github.com/FundamenteleInginerieiSoftware/campus-hub/issues/324) (W10 PITest survivors & coverage check)  
**Date:** 29 November 2026  
**Author:** Liviu Nedelcu (`@NliviuN`)

---

## Part 1: In Simple Terms

Before W10 feature freeze, we ran JaCoCo coverage and PITest mutation testing across all of my backend packages (`catalog`, `common.error`, `common.paging`, `common.audit`, `storage`, `notification`):

- **JaCoCo line coverage** was already between **88.7% and 100%** on every owned package (well above the 70% W10 gate).
- **PITest** found 31 surviving/uncovered mutants out of 342 (90.9%), almost all concentrated in recently added code that was only exercised by `@SpringBootTest` integration tests (which PIT skips): `LiveStreams`, `CatalogPersistence`, `CatalogService.findAssetsByIds`, and two exact-length filter boundaries in `DatabaseAuditService.search`.
- This PR adds focused unit tests covering all of those real rules without touching any production code.

---

## Part 2: Technical Details

### 1. Tests Added / Updated
- **`LiveStreamsTest.java`:** Added unit tests for `open()`, `register()` return value, `close(userId, emitter)` (single-tab close without touching other tabs), `completeAll(userId)` (both active and empty no-op), `onTimeout` callback (remove + complete), and `onError` callback (remove).
- **`CatalogPersistenceTest.java` (new):** Dedicated unit test covering PostgreSQL SQLState `23505` with exact, schema-prefixed (`PUBLIC.UQ_...`), leading-dot, trailing-dot, `null`, and mismatched constraint names, empty/null expected sets, direct `SQLException`, non-`23505` SQLStates (`23503`), and missing causes.
- **`CatalogServiceTest.java`:** Added `findAssetsByIdsReturnsMappedSummariesForExistingAssets` for the non-empty bulk lookup path.
- **`DatabaseAuditServiceTest.java`:** Added exact `64`-character (`MAX_FILTER_LENGTH`) boundary test for `action` and `entityType` filters in `search(...)`.

### 2. Verification
- `./gradlew spotlessApply test --tests "com.campus.catalog.*" --tests "com.campus.notification.*" --tests "com.campus.common.audit.*"`
