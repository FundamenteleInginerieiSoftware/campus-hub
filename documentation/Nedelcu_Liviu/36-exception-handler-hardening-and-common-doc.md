# 36 — `GlobalExceptionHandler` Hardening & `common.md` Live-Stream Limit Sync

**Issue:** Refs [#468](https://github.com/FundamenteleInginerieiSoftware/campus-hub/issues/468) (P2-8, P2-9), Refs [#268](https://github.com/FundamenteleInginerieiSoftware/campus-hub/issues/268)  
**Date:** 4 December 2026  
**Author:** Liviu Nedelcu (`@NliviuN`)

---

## Part 1: In Simple Terms

Two small reliability and documentation cleanups from the pre-M2 checklist (`#468` P2-8 & P2-9):
1. In `GlobalExceptionHandler`, a failed `ConstraintViolation` path iteration is now logged at `DEBUG` instead of being silently swallowed, and non-standard HTTP status codes on Spring `ErrorResponse` exceptions fall back cleanly to `500 INTERNAL_ERROR` instead of throwing an `IllegalArgumentException`.
2. Updated `docs/modules/common.md` to reflect the new per-user SSE stream limit of **8** (changed from 5 in `#452`).

---

## Part 2: Technical Details

- **`backend/src/main/java/com/campus/common/error/GlobalExceptionHandler.java`**:
  - `extractPropertyName`: replaced silent `catch (Exception ignored)` with `log.debug(...)` before falling back to `path.toString()`.
  - `handleUnexpected`: replaced `HttpStatus.valueOf(...)` with `HttpStatus.resolve(...)` and a `500 INTERNAL_ERROR` fallback when `status == null`.
- **`backend/src/test/java/com/campus/common/error/GlobalExceptionHandlerTest.java`**:
  - Added `fallsBackToPathToStringWhenPropertyPathIteratorThrows()` and `fallsBackTo500WhenErrorResponseHasNonStandardHttpStatus()`.
- **`docs/modules/common.md`**:
  - Updated `LiveStreams` documentation from max 5 to max 8 per user with dead-emitter probing (`#452`).
- **Verification:** `cd backend && ./gradlew spotlessApply build` — **BUILD SUCCESSFUL**.
