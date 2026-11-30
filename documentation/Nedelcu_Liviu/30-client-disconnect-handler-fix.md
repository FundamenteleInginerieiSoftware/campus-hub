# 30 — Ignore Client Disconnects in `GlobalExceptionHandler`

**Issue:** Closes [#402](https://github.com/FundamenteleInginerieiSoftware/campus-hub/issues/402)  
**Date:** 30 November 2026  
**Author:** Liviu Nedelcu (`@NliviuN`)

---

## Part 1: In Simple Terms

When a user closes a browser tab while an SSE live-notification stream (or any HTTP response) is being written, Tomcat/Spring throws a client-disconnect exception (such as `AsyncRequestNotUsableException` or `IOException: Broken pipe`). Previously, `GlobalExceptionHandler.handleUnexpected` caught that as an unexpected error and logged it at `ERROR` level — which would trigger Matei's CloudWatch `ERROR` log alarm (#376) on AWS for normal tab closes.

Now `handleUnexpected` checks `DisconnectedClientHelper.isClientDisconnectedException(ex)` first, logs a quiet `DEBUG` line, and returns `null` (nothing to write to the closed socket).

---

## Part 2: Technical Details

| File | Change |
|---|---|
| `backend/src/main/java/com/campus/common/error/GlobalExceptionHandler.java` | Early return `null` with `log.debug(...)` in `handleUnexpected` when `DisconnectedClientHelper.isClientDisconnectedException(ex)` is `true`. |
| `backend/src/test/java/com/campus/common/error/GlobalExceptionHandlerTest.java` | Added `ignoresClientDisconnectExceptionsWithout500ProblemDetail()` verifying `AsyncRequestNotUsableException` and `IOException("Broken pipe")` return `null`. |

### Verification
- `./gradlew spotlessApply test --tests "com.campus.common.error.*"` → `BUILD SUCCESSFUL`.
