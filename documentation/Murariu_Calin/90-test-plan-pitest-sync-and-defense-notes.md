# 90. Test Plan PITest Baseline Sync & Personal Defense Study Guide

## Part 1: In simple terms

This follow-up aligns the Tier 3 PITest paragraph in the shared test plan with the 4 December baseline already shown in Section 5 and in the reservations/reassignment report, and consolidates Calin's Romanian defense preparation notes into a single personal study document.

---

## Part 2: Technical details

| File | Change |
|---|---|
| `docs/testing/test-plan.md` | Updated Tier 3 (`Mutation Testing`) to cite the 4 Dec 2026 PITest baseline (`98%` global `1,928 / 1,966` killed, `99%` test strength; `98.3%` across `reservation`, `reassignment`, and `common.time` with `947 / 963` killed and `0 NO_COVERAGE`), matching Section 5 and `docs/report/reservations-and-reassignment.md` |
| `documentation/Murariu_Calin/defense-study-guide-ro.md` | Consolidated personal Romanian defense study guide (with an English summary header) covering the 2-minute pitch, owned file/class map, module boundaries & ArchUnit, Flyway schema, overlap/DAG/`createReservation`/`WaitlistService`/`ReassignmentService` internals, owned frontend pages, QA metrics (`1,821` JUnit / `170` suites, `98.3%` JaCoCo, `98%` PITest, `80` Vitest), and top 12 Q&As |
| `documentation/Murariu_Calin/README.md` | Indexed entry `90` and linked `defense-study-guide-ro.md` as a personal study note |
