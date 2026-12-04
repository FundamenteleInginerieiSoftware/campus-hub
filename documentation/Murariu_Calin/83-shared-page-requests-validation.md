# Shared `PageRequests` Pagination Validation (`#467` Audit Cleanup)

## Part 1: In simple terms

Instead of keeping separate copies of the same page-index, page-size (`1..100`), and 32-bit offset checks inside both the reservation and reassignment modules, both modules now call Liviu's shared `PageRequests.validatePageBounds` helper directly. Behavior and error messages stay identical.

---

## Part 2: Technical details

| File | Change |
|---|---|
| `backend/src/main/java/com/campus/reassignment/service/ReassignmentService.java` | Replaced the duplicated bounds checks in `getLogs(int, int)` with `PageRequests.validatePageBounds(page, size, PageRequests.DEFAULT_MAX_PAGE_SIZE)`. |
| `backend/src/main/java/com/campus/reservation/service/ReservationServiceSupport.java` | Delegated `validatePagination(int, int)` to `PageRequests.validatePageBounds(page, size, PageRequests.DEFAULT_MAX_PAGE_SIZE)`. |

### Verification
- `cd backend && ./gradlew spotlessApply build` — **BUILD SUCCESSFUL**.
