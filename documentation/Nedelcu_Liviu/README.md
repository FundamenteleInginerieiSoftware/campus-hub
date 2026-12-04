# Nedelcu Liviu — Personal Documentation

**Role:** Member 2 — Catalog, Inventory & Shared Services (`@NliviuN`)

## Owned areas
- **Shared services:** `common/error` (shared exceptions + `GlobalExceptionHandler` with RFC 9457 `ProblemDetail`), `common/paging` (`PageResponse`), `common/audit` (`AuditService` + `DatabaseAuditService`), `storage/` (`StorageService` + `LocalStorageService`), `notification/` (`NotificationService` + `LoggingNotificationService`).
- **Catalog module:** `catalog/` (`Category`, `LabRoom`, `Asset`, `CatalogApi`, pessimistic row locking for booking; planned W4–W7: admin CRUD & retirement, asset search/filter/pagination, dev seeder, audit log endpoint).
- **Frontend pages (planned W6–W7):** equipment catalog, asset details, admin inventory management, and admin audit log view.

## Log entries (merged on `main`)

| # | File | Milestone / PR |
|---|---|---|
| 01 | [01-shared-foundations.md](01-shared-foundations.md) | Shared error handling (`ProblemDetail`), `PageResponse`, and Audit/Storage/Notification interfaces & dev adapters (#22) |
| 02 | [02-catalog-domain-and-api.md](02-catalog-domain-and-api.md) | Catalog tables, JPA entities, pessimistic booking lock, and `CatalogApi` facade (#24) |
| 03 | [03-database-audit-service.md](03-database-audit-service.md) | PostgreSQL `audit_logs` migration and `DatabaseAuditService` (#64) |
| 04 | [04-catalog-admin-crud.md](04-catalog-admin-crud.md) | Category, lab room, and asset admin CRUD, asset details, and retire flow (#66, #73, #89) |
| 05 | [05-local-storage-service.md](05-local-storage-service.md) | Local disk storage with magic-byte, size, and path-traversal security checks (#90) |
| 06 | [06-catalog-asset-search.md](06-catalog-asset-search.md) | Paginated asset search and filtering with `Specification` and `@EntityGraph` (#92) |
| 07 | [07-catalog-audit-and-pagination-fixes.md](07-catalog-audit-and-pagination-fixes.md) | Fixes: Page offset bounds, audit error isolation, and error contract (#119, #120, #121) |
| 08 | [08-catalog-optimizations-and-edge-cases.md](08-catalog-optimizations-and-edge-cases.md) | Catalog query optimizations, timestamp seconds, and constraint verification (#147, #160, #167, PR #192) |
| 09 | [09-dev-catalog-seeder.md](09-dev-catalog-seeder.md) | Development catalog seeder with multi-unit models for automated reassignment demos (#193) |
| 10 | [10-catalog-frontend-pages.md](10-catalog-frontend-pages.md) | Equipment catalog, asset details, and admin inventory frontend pages (#196) |
| 11 | [11-admin-audit-log-endpoint.md](11-admin-audit-log-endpoint.md) | Administrative audit log search and filtering endpoint (`GET /api/v1/admin/audit-logs`, #217) |
| 12 | [12-catalog-swagger-and-pit-mutation-tests.md](12-catalog-swagger-and-pit-mutation-tests.md) | Catalog Swagger error codes, `STALE_VERSION` optimistic lock test, and PIT mutation tests (#187, #220) |
| 13 | [13-admin-audit-log-frontend.md](13-admin-audit-log-frontend.md) | Administrator audit log frontend page (`/admin/audit-logs`, #221) |
| 14 | [14-diagrams-and-report-chapter.md](14-diagrams-and-report-chapter.md) | Final UML/ER diagrams (`asset-lifecycle`, `catalog-and-common-class`, `database-er`) and FIS report chapter (`catalog-and-shared-services.md`, #222) |
| 15 | [15-catalog-spinner-audit-filters-and-seeder-fixes.md](15-catalog-spinner-audit-filters-and-seeder-fixes.md) | Bug fixes: Catalog debounce spinner, audit filter actions/entities, and seeder asset 14 status (#230) |
| 16 | [16-audit-log-timezone-offset-rejection.md](16-audit-log-timezone-offset-rejection.md) | Reject timezone offsets in audit log date filters with 400 `INVALID_PARAMETER` (#241) |
| 17 | [17-project-kit-models-seeder.md](17-project-kit-models-seeder.md) | Seed student project hardware kit models for the Projects Assistant (#140) |
| 18 | [18-optimistic-locking-retired-visibility-and-audit-diff.md](18-optimistic-locking-retired-visibility-and-audit-diff.md) | Optimistic lock on asset edit (`STALE_VERSION`), retired 404 for students, and detailed audit diffs (#268) |
| 19 | [19-asset-retired-event-w7.md](19-asset-retired-event-w7.md) | Domain event `AssetRetiredEvent` for W7 decommissioning and auto-reassignment flow (Refs #245) |
| 20 | [20-catalog-common-cleanup.md](20-catalog-common-cleanup.md) | Shared `PageRequests` helper, `CatalogPersistence` conflict helper, `CatalogService.findOrThrow`, and Javadoc cleanup (Refs #268) |
| 21 | [21-frontend-inventory-split-and-audit-filter.md](21-frontend-inventory-split-and-audit-filter.md) | Split `AdminInventoryPage` into tab components with isolated modal errors, extract `statusBadgeColor`, and add `PICKUP_PASS_VERIFIED` audit filter (Refs #268) |
| 22 | [22-live-notification-stream.md](22-live-notification-stream.md) | Live notifications PR 1: in-memory SSE stream registry (`LiveStreams`), `GET /api/v1/live/stream`, heartbeat, and tests (Refs #290) |
| 23 | [23-live-toasts-frontend.md](23-live-toasts-frontend.md) | Live notifications PR 2: SSE fetch client (`live.ts`) and floating Mantine toast stack (`LiveToasts.tsx`) (Refs #290) |
| 24 | [24-live-notifications-push.md](24-live-notifications-push.md) | Live notifications PR 3: push from `LoggingNotificationService`, `UserDisabledLiveStreamListener`, and end-to-end `LiveStreamIT` (Refs #290) |
| 25 | [25-live-notifications-review-polish.md](25-live-notifications-review-polish.md) | Live notifications review polish: `LiveToasts` `aria-live` + pure updater, disable-vs-open race check, and real disable `LiveStreamIT` (Refs #290) |
| 26 | [26-catalog-363-backend-fixes.md](26-catalog-363-backend-fixes.md) | Backend audit fixes (#363 PR 1): `CatalogPersistence` SQLState `23505` race fix + `CatalogConcurrencyIT`, `null` `excludeAssetId` parity, `findAssetsByIds`, true no-op status transitions, and `globalErrors` |
| 27 | [27-frontend-363-catalog-audit-fixes.md](27-frontend-363-catalog-audit-fixes.md) | Frontend audit fixes (#363 PR 2): `AssetDetailsPage` strict ID + state reset, `AdminAuditLogPage` calendar actions/incident links/date check, and locked inventory/retire modals |
| 28 | [28-pitest-survivors-hardening.md](28-pitest-survivors-hardening.md) | W10 PITest survivors hardening: unit tests for `LiveStreams`, `CatalogPersistence`, `CatalogService.findAssetsByIds`, and `DatabaseAuditService` filter length boundaries (Refs #324) |
| 30 | [30-client-disconnect-handler-fix.md](30-client-disconnect-handler-fix.md) | Ignore client disconnect exceptions (`DisconnectedClientHelper`) in `GlobalExceptionHandler.handleUnexpected` at `DEBUG` level to prevent false CloudWatch `ERROR` alarms (Closes #402) |
| 32 | [32-admin-contact-student.md](32-admin-contact-student.md) | Admin contacts a student: `POST /api/v1/admin/notifications/users/{userId}` (`ADMIN_MESSAGE_SENT` audit + after-commit `NotificationService`) and shared `ContactUserModal` (Refs #432) |
| 33 | [33-sse-reload-limit-fix.md](33-sse-reload-limit-fix.md) | Fix live SSE toast lost after rapid reloads: probe & evict dead emitters before 409, raise limit 5→8 with INFO log, shorten 409 retry 30s→5s (Closes #439) |
| 35 | [35-saved-notification-inbox.md](35-saved-notification-inbox.md) | Saved notification inbox (`notifications` table, `NotificationInboxService` `REQUIRES_NEW`, `/api/v1/notifications/me*`, and `NotificationBell` component, Refs #411) |
