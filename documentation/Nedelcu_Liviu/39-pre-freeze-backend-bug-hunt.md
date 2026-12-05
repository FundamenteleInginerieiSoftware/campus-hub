# 39. Pre-Freeze Backend Bug-Hunt Fixes (`catalog`, `notification`, `common/error`)

Date: 2026-12-06  
Issue: #468 (5 Dec pre-freeze bug hunt items #1, #2, #6, #11)

---

## Part 1: What changed and why (plain language)

Four verified backend bugs from the 5 December pre-freeze audit were fixed:

- **Fresh bookability check after row lock:** Previously, checking whether an equipment unit was still available could return a cached copy from earlier in the same database transaction, even if another request had just retired or damaged the unit. The check now queries the database directly so it always sees the latest committed status.
- **Closing live notification streams on password change or reset:** When a user changed or reset their password, older login tokens were invalidated, but already-open live notification streams stayed connected for up to 10 minutes. Changing or resetting a password now immediately closes all open live streams for that user, and new stream connections also verify the token version right after opening.
- **Malformed file uploads return 400 instead of 500:** Sending a broken multipart upload (for example, missing the boundary header) previously fell through to the generic unexpected-error handler, returned HTTP 500, and logged a server error. It now returns HTTP 400 (`MALFORMED_REQUEST`), while oversized files still return HTTP 413 (`PHOTO_TOO_LARGE`).
- **Preserving HTTP response headers on framework errors:** Returning a bare error body dropped Spring's standard headers such as the `Allow` header on `405 Method Not Allowed`. The handler now preserves those headers.

---

## Part 2: Technical notes (for the defense)

- **`CatalogService.isBookable` / `AssetRepository.existsByIdAndStatus` (#468 bug #1):**
  - Added `@Query("SELECT count(a) > 0 FROM Asset a WHERE a.id = :id AND a.status = :status") boolean existsByIdAndStatus(Long id, AssetStatus status)` and called it from `CatalogService.isBookable(Long)`. Scalar JPQL bypasses Hibernate's L1 entity cache, providing defense in depth alongside Matei's `#507`.
- **`UserTokensRevokedLiveStreamListener` & `LiveStreamController` (#468 bug #2):**
  - Added `UserTokensRevokedLiveStreamListener` listening `@TransactionalEventListener(phase = AFTER_COMMIT)` on Matei's `UserTokensRevokedEvent` (`#509`) and calling `liveStreams.completeAll(event.userId())`.
  - Updated `LiveStreamController.stream(HttpServletResponse, Authentication)` so `JwtAuthenticationToken` requests parse the `"ver"` claim (matching `SecurityConfig`) and call `userApi.findActiveRoleForTokenVersion(userId, tokenVersion)` in the post-`open()` guard.
- **`GlobalExceptionHandler` (#468 bugs #6 & #11):**
  - Added `@ExceptionHandler(MultipartException.class)` returning `400 MALFORMED_REQUEST` (Spring still routes the more specific `MaxUploadSizeExceededException` subclass to `413 PHOTO_TOO_LARGE`).
  - Changed `handleUnexpected(Exception)` to return `ResponseEntity<ProblemDetail>`, forwarding `spring.getHeaders()` (e.g. `Allow` on `405`).
- **Tests & verification:** Updated `CatalogServiceTest`, `LiveStreamControllerTest`, `GlobalExceptionHandlerTest`, added `UserTokensRevokedLiveStreamListenerTest`; `./gradlew spotlessApply build` (**BUILD SUCCESSFUL**).
