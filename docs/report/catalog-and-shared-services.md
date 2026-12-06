# Catalog, Inventory & Shared Foundations (Liviu Nedelcu)

**Author:** Liviu Nedelcu (Member 2: catalog, inventory, shared services) · **State of the code:** `main` at `3beb3ff` (3 Dec 2026)  
**Scope:** Equipment catalog domain (`Category`, `LabRoom`, `Asset`, `AssetStatus`), `CatalogApi` cross-module facade & `AssetRetiredEvent`, pessimistic booking locks, optimistic admin concurrency control & PostgreSQL `23505` race handling (`CatalogPersistence`), `Specification` + `@EntityGraph` asset search, RFC 9457 `ProblemDetail` error architecture (`common.error`), standardized pagination (`PageResponse<T>`, `PageRequests`), transactional PostgreSQL audit trail (`common.audit`), profile-switched storage and notification adapters (`storage`, `notification`), and real-time in-app SSE notifications (`LiveStreams`, `live.ts`, `LiveToasts.tsx`).

Everything below was verified directly against the production code, Flyway migrations, and tests on `main`.

---

## 1. Domain Requirements & Architectural Boundaries

The `catalog` module and the shared packages (`common`, `storage`, `notification`) form the foundational layer upon which `reservation`, `incident`, `reassignment`, `project`, and `user` operate:

1. **Single Source of Truth for Lab Hardware (`com.campus.catalog`):** Manages equipment categories, physical lab rooms, and individual lab assets, exposing a narrow `CatalogApi` facade and `AssetRetiredEvent` in `catalog.api` so downstream modules never import catalog JPA entities or repositories directly (enforced by ArchUnit).
2. **Uniform RFC 9457 Error Contract (`com.campus.common.error`):** Ensures every business rule violation, validation error (both field and global), optimistic lock collision, or framework error produces a standardized `ProblemDetail` JSON with a machine-readable `code`.
3. **Database-Internal Decoupling (`com.campus.common.paging`):** Replaces Spring Data's `Page<T>` with `PageResponse<T>` and centralizes page-bounds validation and whitelisted sorting in `PageRequests`.
4. **Atomic Audit Trail (`com.campus.common.audit`):** Records state-changing operations across all modules in the PostgreSQL `audit_logs` table within the caller's transaction and exposes filtered search (`GET /api/v1/admin/audit-logs`).
5. **Pluggable Infrastructure & Live Notifications (`com.campus.storage`, `com.campus.notification`):** Decouples business logic from AWS cloud services via `@Profile("!prod")` local adapters (`LocalStorageService`, `LoggingNotificationService`) and `@Profile("prod")` cloud adapters (`S3StorageService`, `SesNotificationService`), plus real-time Server-Sent Events (`LiveStreams`) pushed to open browser tabs.

### Core Catalog Business Rules & Invariants

| Invariant | Rule / Enforcement | Why | Where (Code / Migration) |
|---|---|---|---|
| **Operational-Only Asset Status** | `AssetStatus` has only 3 values: `AVAILABLE`, `UNDER_MAINTENANCE`, `RETIRED`. Never `RESERVED` or `IN_USE`. | Time-slot availability is a function of reservations, not a static flag on the asset row; keeps `catalog` decoupled from `reservation`. | `AssetStatus.java`, `CatalogService.isBookable` |
| **No Hard Deletion of Assets** | Assets are never deleted via `DELETE FROM assets`; they transition to `RETIRED` (`POST /api/v1/admin/assets/{id}/retire`) and publish `AssetRetiredEvent`. | Historical `reservations`, `incident_reports`, and `reassignment_log` rows hold foreign keys (`REFERENCES assets(id)`). Retiring preserves auditability and triggers automatic reassignment of future bookings (#245, #280). | `Asset.retire(now)`, `AssetService.retire`, `AssetRetiredEvent` |
| **Mandatory Model Identifier** | `assets.model` is `NOT NULL` (`@NotBlank`, max 150 chars) and indexed (`idx_assets_model`). | Călin's `SameModelStrategy` matches damaged/retired equipment to substitutes with the exact same model; `CatalogApi.findAvailableByModel` and `findAvailableByCategory` support `null` `excludeAssetId` consistently (#363, #374). | `V2026_10_24_1345__catalog_create_tables.sql`, `CatalogService`, `AssetRepository` |
| **Immutable Serial Number** | `serialNumber` is normalized (`trim().toUpperCase(Locale.ROOT)`) at creation (`CreateAssetRequest`) and absent from `UpdateAssetRequest`. | Physical manufacturer serial numbers identify a specific piece of hardware; changing them after stickers are printed would break inventory tracking. | `CreateAssetRequest.java`, `UpdateAssetRequest.java`, `Asset.updateDetails` |
| **Case-Insensitive Uniqueness & PG `23505` Race Safety** | `categories.name`, `lab_rooms.code`, and `assets.serial_number` enforce case-insensitive uniqueness via PostgreSQL functional indexes. Concurrent races map SQLState `23505` + constraint name directly from the exception cause chain without querying the aborted transaction (#363, #374). | Querying `existsBy...` inside `catch (DataIntegrityViolationException)` fails on an aborted PostgreSQL transaction (`25P02` / Hibernate `AssertionFailure` → HTTP 500). Inspecting the cause chain returns clean `409` conflicts. | `uq_categories_name_lower`, `uq_lab_rooms_code_lower`, `uq_assets_serial_number_lower`, `CatalogPersistence.saveOrThrowConflict` |
| **Referential Integrity on Lookups** | Categories and lab rooms cannot be deleted while referenced by any asset (`409 CATEGORY_IN_USE` / `409 LAB_ROOM_IN_USE`). | Prevents orphaned equipment or raw database constraint exceptions. | `CategoryService.delete`, `LabRoomService.delete` |
| **Role-Aware Visibility of `RETIRED` Assets** | Both `GET /api/v1/assets` and `GET /api/v1/assets/{id}` hide `RETIRED` equipment from students (`404 ASSET_NOT_FOUND` on direct lookup, matching IDOR rules, #268, #278). Admins see all statuses. | Students only browse active lab inventory; list and details views agree consistently. | `AssetSpecifications.withFilters`, `AssetService.search`, `AssetService.getById` |

---

## 2. Equipment Lifecycle, Events & Concurrency Control

### Asset State Machine (`docs/diagrams/asset-lifecycle.mmd`)

```mermaid
stateDiagram-v2
    [*] --> AVAILABLE: Admin creates asset (POST /api/v1/admin/assets)

    AVAILABLE --> UNDER_MAINTENANCE: HIGH/CRITICAL incident or admin starts repair (CatalogApi.markUnderMaintenance)
    AVAILABLE --> RETIRED: Admin retires asset + publishes AssetRetiredEvent (POST /api/v1/admin/assets/{id}/retire)

    UNDER_MAINTENANCE --> UNDER_MAINTENANCE: Additional incident reported while in maintenance (true no-op)
    UNDER_MAINTENANCE --> AVAILABLE: Admin resolves or rejects last incident keeping asset out of use (CatalogApi.markAvailable)
    UNDER_MAINTENANCE --> RETIRED: Admin retires broken asset + publishes AssetRetiredEvent (POST /api/v1/admin/assets/{id}/retire)

    RETIRED --> [*]: Terminal state (markUnderMaintenance / markAvailable / retire / updateDetails throw 409 ASSET_RETIRED)
```

All state transitions live inside the `Asset` domain entity (`Asset.java`), never via scattered `setStatus()` calls in services:
- **`Asset.markUnderMaintenance(LocalDateTime now)` & `Asset.markAvailable(LocalDateTime now)`:** Throw `InvalidStateTransitionException("ASSET_RETIRED", ...)` if `status == RETIRED`. Both are **true no-ops** when already in the target status, avoiding unnecessary `updatedAt` and `@Version` bumps (#363, #374).
- **`Asset.retire(LocalDateTime now)` vs. `AssetService.retire(Long id)`:** The entity method performs the terminal `RETIRED` transition (throwing `409 ASSET_RETIRED` if already retired); `AssetService.retire(id)` orchestrates the transaction — acquiring `findByIdForUpdate`, invoking `asset.retire(now)`, recording `ASSET_RETIRED` in `audit_logs`, and publishing `AssetRetiredEvent(assetId, retiredAt, actorId)` so Călin's `LocalAssetRetiredListener` (`AFTER_COMMIT` + `@Async`) moves or force-cancels future bookings without coupling `catalog` to `reassignment` (#245, #280).

### Dual Concurrency Strategy: Pessimistic vs Optimistic Locking

| Flow | Mechanism | SQL / JPA | Why This Mechanism? |
|---|---|---|---|
| **Booking, Incident Triage & Retirement** | **Pessimistic Write Lock** (`CatalogApi.lockForBooking`, `CatalogService.markUnderMaintenance`, `CatalogService.markAvailable`, `AssetService.retire`) | `@Lock(LockModeType.PESSIMISTIC_WRITE)` → `SELECT ... FROM assets WHERE id = ? FOR UPDATE` | Booking overlap checks query `reservations` for rows that do not exist yet; optimistic locking on `Asset` would not fire. Row-locking `assets` serializes concurrent bookings and retirement on the same unit. |
| **Admin Metadata Updates (`PUT /api/v1/admin/assets/{id}`)** | **Optimistic Locking** (`@Version private Long version` on `Asset` + `UpdateAssetRequest.version`) | Explicit version check + `UPDATE assets SET ..., version = version + 1 WHERE id = ? AND version = ?` | Admin form edits are low-contention. If two admins edit the same asset concurrently, the second save fails with `ObjectOptimisticLockingFailureException` → `409 STALE_VERSION` (#268, #278). |
| **Concurrent Duplicate Create / Rename** | **PostgreSQL Unique Constraints + `CatalogPersistence`** | SQLState `23505` cause-chain inspection (`assets_serial_number_key`, `uq_assets_serial_number_lower`, etc.) | Maps simultaneous duplicate inserts/renames to `409 SERIAL_NUMBER_TAKEN` / `CATEGORY_NAME_TAKEN` / `LAB_ROOM_CODE_TAKEN` without querying an aborted transaction. Verified live on PostgreSQL 18 by `CatalogConcurrencyIT` (#363, #374). |

---

## 3. Dynamic Asset Search, Bulk Lookups & N+1 Elimination

- **Criteria API (`AssetSpecifications.withFilters`):** Avoids PostgreSQL untyped `(:param IS NULL)` failures, escapes `\`, `%`, and `_` in LIKE patterns (`escapeLike`), and enforces student `RETIRED` exclusion.
- **Single-Query Eager Fetching (`@EntityGraph`):** `AssetRepository.findAll(Specification, Pageable)`, `findWithDetailsById`, and `findByIdForUpdate` fetch `category` and `labRoom` in one SQL `SELECT` (`open-in-view=false`).
- **Shared Paging Helper (`PageRequests`):** Centralizes page/size bounds (rejecting huge offsets with `400 INVALID_PARAMETER`), whitelisted sort fields, and deterministic `id` tie-breaking across `catalog` and `common.audit` (and available in `common.paging` for other modules) (#268, #287).
- **Bulk Facade Lookup (`CatalogApi.findAssetsByIds`):** Loads `Map<Long, AssetSummary>` in a single `findAllById` query (short-circuiting on `null`/empty), used by `ReliabilityService` (#419) and available for other downstream services to avoid N+1 per-asset lookups (#363, #374).

---

## 4. Unified RFC 9457 Error Architecture (`com.campus.common.error`)

All services throw subclasses of `AppException(HttpStatus status, String code, String message)`. Controllers never build error responses manually; `GlobalExceptionHandler` maps all application and Spring framework exceptions to RFC 9457 `ProblemDetail` with a machine-readable `code`:

| Exception / Handler | HTTP Status | Error `code` | Trigger |
|---|---|---|---|
| `NotFoundException` | `404` | `NOT_FOUND`, `ASSET_NOT_FOUND`, `CATEGORY_NOT_FOUND`, `LAB_ROOM_NOT_FOUND`, ... | Missing entity, student accessing `RETIRED` asset, or IDOR protection. |
| `ConflictException` | `409` | `CONFLICT`, `SERIAL_NUMBER_TAKEN`, `CATEGORY_NAME_TAKEN`, `LAB_ROOM_CODE_TAKEN`, `CATEGORY_IN_USE`, `LAB_ROOM_IN_USE`, `LIVE_STREAM_LIMIT`, ... | Uniqueness, FK-in-use, overlapping booking, or SSE stream limit. |
| `InvalidStateTransitionException` / `BusinessRuleException` | `409` | `ASSET_RETIRED`, `INVALID_STATE_TRANSITION`, `BUSINESS_RULE_VIOLATION`, ... | Illegal state machine transition or domain rule violation. |
| `BadRequestException` / `InvalidParameterException` | `400` | `INVALID_PHOTO_TYPE`, `INVALID_PARAMETER` | Invalid payload, paging/sort bounds, timezone offsets, or inverted date range. |
| `UnauthorizedException` | `401` | `UNAUTHORIZED`, `INVALID_CREDENTIALS` | Bad login credentials, missing principal, or mid-request disabled account on SSE open. |
| `PayloadTooLargeException` / `MaxUploadSizeExceededException` | `413` | `PHOTO_TOO_LARGE` | Uploaded photo exceeds `5 MiB`. |
| `MethodArgumentNotValidException` / `HandlerMethodValidationException` / `ConstraintViolationException` | `400` | `VALIDATION_FAILED` | Bean Validation failures; `handleValidation` collects both `getFieldErrors()` and class-level `getGlobalErrors()` into `errors` (#374). |
| `HttpMessageNotReadableException` | `400` | `MALFORMED_REQUEST` | Unparseable JSON request body. |
| `ObjectOptimisticLockingFailureException` | `409` | `STALE_VERSION` | Concurrent `@Version` conflict. |
| `ErrorResponse` / catch-all `Exception` | Spring status / `500` (or `null` on disconnect) | `status.name()` / `INTERNAL_ERROR` | Preserves Spring MVC statuses (405/415/404); ignores aborted client disconnects (`DisconnectedClientHelper`) at `DEBUG` (#402, #423); hides internal stack traces on 500. |

---

## 5. Transactional Database Audit Trail (`com.campus.common.audit`)

- **`DatabaseAuditService.record(...)`:** Joins the caller's `@Transactional` boundary (`Propagation.REQUIRED`) so failed operations never leave phantom audit rows and audit failures roll back the business action. `AssetService.update` records field-level diffs (`name`, `model`, `description`, `category`, `room`, #278).
- **`GET /api/v1/admin/audit-logs` (`AdminAuditLogController` + `AuditLogSpecification`):** Filters by `actorId`, `action` (max 64 chars), `entityType` (max 64 chars), `entityId`, and campus-local `from`/`to` timestamps (rejecting timezone offsets with `400 INVALID_PARAMETER`, #241), with whitelisted sorting and deterministic `id` tie-breaking via `PageRequests`.

---

## 6. Pluggable Storage, Notifications & Live SSE Updates (`storage`, `notification`)

| Service | Dev / CI (`@Profile("!prod")`) | AWS Prod (`@Profile("prod")`) | Shared Contract & Security |
|---|---|---|---|
| `StorageService` | `LocalStorageService` (`app.storage.local-dir`, default `./uploads`) | `S3StorageService` (Matei, `app.storage.photo-bucket`) | `StorageValidation`: strict `<uuid>.<ext>` regex, normalized path containment (`startsWith(rootDir)`), 5 MiB cap (`MAX_PHOTO_BYTES`), and magic-byte header verification (JPEG/PNG/WebP). |
| `NotificationService` | `LoggingNotificationService` (SLF4J `INFO` + live SSE push) | `SesNotificationService` (Matei, live SSE push + AWS SES `@Async`, respecting per-user `users.email_notifications` opt-out #416) | `notifyUser(Long userId, String subject, String body)` |

### 6.1 Real-Time In-App Notifications via SSE (`#290`, `#317`, `#339`, `#340`, `#344`, `#345`)

To deliver instant browser notifications (e.g. when a booking is reassigned or force-cancelled) without WebSockets or polling, we implemented a unidirectional **Server-Sent Events** pipeline:

- **In-Memory Registry (`LiveStreams`):** Stores active `SseEmitter` instances per `userId` in a `ConcurrentHashMap<Long, List<SseEmitter>>` (single EC2 instance per ADR-002).
  - Flushes `:connected` immediately on `open()` so Tomcat sends `200 OK` headers right away.
  - Sends `:hb` comments every **20 s** (`@Scheduled`, running on a dedicated 3-thread `campus-sched-` pool, #347) to stay under CloudFront's 30 s idle timeout and detect dropped tabs.
  - Enforces **max 8 concurrent streams per user** (`LiveStreams.MAX_STREAMS_PER_USER`, #452) and a **10-minute lifetime** so tabs periodically re-authenticate through the JWT filter; before rejecting with `409 LIVE_STREAM_LIMIT`, `open()` probes and evicts dead streams left behind by rapid browser reloads (#452).
  - `@Async send(userId, LiveEvent)` pushes notifications off the caller's thread with per-emitter `synchronized (emitter)` serialization so heartbeats and notifications never interleave.
  - `close(userId, emitter)` removes and completes a single emitter; `completeAll(userId)` closes every tab of a user.
- **Endpoint, Saved Inbox, Admin Contact & Account-Disable/Revoke Safety (`LiveStreamController`, `NotificationController`, `AdminNotificationController`, `UserDisabledLiveStreamListener`):**
  - `GET /api/v1/live/stream` (`text/event-stream`, `Cache-Control: no-store`) is protected by the standard JWT filter. Immediately after `liveStreams.open(userId)`, it re-checks active account state (`findActiveRole`, extended to `findActiveRoleForTokenVersion` in #523) inside `try/finally`, closing only that emitter on disable, password change, or DB error (#344, #523).
  - `NotificationInboxService` (`REQUIRES_NEW`, `#454`, `#484`) persists every notification to `notifications` and exposes `/api/v1/notifications/me*` for `<NotificationBell />` (#489).
  - `POST /api/v1/admin/notifications/users/{userId}` (`AdminNotificationService`, #451) lets admins send a direct message to a student, writing an `ADMIN_MESSAGE_SENT` audit entry and delivering via `NotificationService` after commit.
  - `UserDisabledLiveStreamListener` (#340) (and `UserTokensRevokedLiveStreamListener` in #523) (`@TransactionalEventListener(phase = AFTER_COMMIT)`, no `REQUIRES_NEW`, non-`@Async`) call `liveStreams.completeAll(userId)` right after an admin disables an account or a user changes/resets their password.
- **Frontend (`frontend/src/api/live.ts`, `frontend/src/api/live.test.ts`, `frontend/src/live/LiveToasts.tsx`, `frontend/src/live/NotificationBell.tsx`):**
  - Uses `fetch` + `ReadableStream` (not browser `EventSource`) so the JWT travels in the `Authorization: Bearer` header and never in URLs/logs.
  - Reconnects with exponential backoff (`1s → 30s`), retries after `5s` (`LIMIT_RETRY_DELAY_MS`, #452) on `409 LIVE_STREAM_LIMIT`, retries immediately on `401` if `tokenStorage` already holds a rotated token (#525), and stops quietly otherwise. Covered by 5 Vitest unit tests for `parseSseChunk` (`live.test.ts`, #525).
  - `LiveToasts.tsx` (mounted once in `AppLayout.tsx`, #345) keeps its `aria-live="polite"` container always rendered (`pointerEvents: 'none'` when empty), displays up to 3 Mantine toasts, pauses the 8 s countdown on hover/focus (WCAG 2.2.1, #482), and labels its dismiss button.

---

## 7. Frontend Pages (`frontend/src/pages/`)

| Route | Component | Key Capabilities |
|---|---|---|
| `/catalog` | `CatalogPage.tsx` (`catalog/SlotAvailabilityBar`, `slotHelpers`) | 300 ms debounced search, visible filter labels, phone collapsible filters (`F3`), "Free in this slot" availability filter (#453), named pagination, full-screen phone Quick Book modal (#482), and clean async effect loaders (#483). |
| `/catalog/:id` | `AssetDetailsPage.tsx` (`catalog/AssetQrLabelModal`) | Strict positive-integer `:id` check with inline invalid-ID alert (#525), `h1` → `h2` heading order, flattened booking section, printable QR label modal (#424), and locked admin retire modal. |
| `/admin/inventory` | `AdminInventoryPage.tsx` (`catalog/InventoryAssetsTab`, `InventoryCategoriesTab`, `InventoryLabRoomsTab`) | Split 3-tab admin console with isolated modal errors, optimistic `version` on asset, category, and lab room updates (#278, #483), named `size="lg"` action icons, scrollable phone tables, and full-screen phone form modals (#482). |
| `/admin/audit-logs` | `AdminAuditLogPage.tsx` | Filter by `entityType` (including `WaitlistEntry`), grouped `action` (all catalog, reservation, waitlist, incident, user, and notification actions), guarded invalid IDs & `fromDate <= toDate` (#525), WCAG AA badge contrast (#482), and links to `/catalog/:id` and `/incidents/:id`. |
| *(Global layout)* | `src/live/LiveToasts.tsx`, `src/live/NotificationBell.tsx`, `src/components/ContactUserModal.tsx` | Persistent SSE toasts (pause on hover/focus, #482), saved notification inbox bell (#454, #489, #525), and shared admin-to-student contact modal (#451, #482, #525). |

---

## 8. Verification, Coverage & Mutation Testing (Synced 6 Dec 2026)

### Automated Test Suites
- **Unit & Slice Tests:** `AssetServiceTest`, `CatalogServiceTest`, `CategoryServiceTest`, `LabRoomServiceTest`, `CatalogPersistenceTest`, `CatalogSeederTest`, `AssetControllerTest`, `CategoryControllerTest`, `LabRoomControllerTest`, `AssetRepositoryTest` (`@DataJpaTest` against PostgreSQL 18), `GlobalExceptionHandlerTest` (incl. `Path.iterator()` and non-standard HTTP status #479, plus `MultipartException` and `405 Allow` header in #523), `PageResponseTest`, `PageRequestsTest`, `DatabaseAuditServiceTest`, `AuditLogRepositoryTest`, `AuditLogSpecificationTest`, `AdminAuditLogControllerTest`, `LocalStorageServiceTest`, `LiveStreamsTest`, `LiveStreamControllerTest`, `LoggingNotificationServiceTest`, `NotificationInboxServiceTest`, `NotificationControllerTest`, `AdminNotificationServiceTest`, `AdminNotificationControllerTest`, and `UserDisabledLiveStreamListenerTest` (plus `UserTokensRevokedLiveStreamListenerTest` in #523).
- **Frontend Unit Tests (Vitest):** `frontend/src/api/live.test.ts` (5 unit tests covering `parseSseChunk` for normal events, split chunks, comments, heartbeats, and malformed JSON, #525).
- **Full-Stack PostgreSQL 18 Integration & Concurrency Tests:**
  - `CatalogConcurrencyIT` (`CyclicBarrier` proving concurrent duplicate asset creates return `[201, 409]` and concurrent duplicate category renames return `[200, 409]` with zero HTTP 500s, `null` `excludeAssetId` & bulk `findAssetsByIds` #374, and `409 STALE_VERSION` on category & lab room edits #483).
  - `LiveStreamIT` (end-to-end SSE `:connected` flush, isolation per user, `NotificationService.notifyUser` live push, and admin disable closing open streams + blocking reconnect with `401`, #317, #340, #344).

### JaCoCo Coverage & PITest Mutation Testing (`#220`, `#385`)

Measured on `main` (29 Nov 2026) — every owned package exceeds the 70% W10 gate by a wide margin:

| Package | Line Coverage | Branch Coverage |
|---|---|---|
| `com.campus.catalog.service` | **97.6%** (281/288) | 85.7% |
| `com.campus.catalog.domain` | **98.2%** (54/55) | 91.7% |
| `com.campus.catalog.repository` | **100.0%** (18/18) | 91.7% |
| `com.campus.catalog.web` | **95.5%** (42/44) | 100.0% |
| `com.campus.common.audit` (+ `web`) | **100.0%** (56/56) | 93.3% |
| `com.campus.common.paging` | **100.0%** (37/37) | 92.0% |
| `com.campus.common.error` | **88.9%** (80/90) | 83.3% |
| `com.campus.storage.service` | **88.7%** (102/115) | 68.9% |
| `com.campus.notification.service` | **90.0%** (90/100) | 90.0% |
| `com.campus.notification.web` | **100.0%** (12/12) | 100.0% |

- **PITest (`./gradlew pitest`):** Hardened across `catalog`, `common`, `storage`, and `notification` (#220, #385) — all real business-rule survivors in `LiveStreams`, `CatalogPersistence`, `CatalogService.findAssetsByIds`, and `DatabaseAuditService` covered by dedicated unit tests (global backend mutation score **≥ 96%**, 98% test strength).
