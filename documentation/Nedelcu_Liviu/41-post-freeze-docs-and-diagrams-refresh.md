# 41. Post-Freeze Docs, Diagrams, API Contract & Swagger Refresh

Date: 2026-12-06  
Issue: #468 (5 Dec post-freeze docs refresh checklist)

---

## Part 1: What changed and why (plain language)

Before the feature freeze and final defense, all diagrams, module guides, API contract tables, Swagger descriptions, and report chapters for the catalog and shared services were brought up to date with `main`:

- **Database ER diagram:** Updated from 13 to all 16 PostgreSQL tables (adding `password_reset_tokens`, `notifications`, and `return_feedback`, plus the new columns on `users`, `categories`, and `lab_rooms`).
- **Class diagram:** Added `version` on `Category` and `LabRoom`, `PageRequests.validatePageBounds`, `MultipartException` and `ResponseEntity` header preservation on `GlobalExceptionHandler`, and the notification inbox, admin contact, and password-revocation SSE classes.
- **Module docs, API contract, Swagger & report:** Synced `catalog.md`, `common.md`, `api-contract.md`, `CategoryController`/`LabRoomController` Swagger annotations, and `docs/report/catalog-and-shared-services.md` with every M2 and bug-hunt change (`#479`, `#482`, `#483`, `#523`, `#525`).

---

## Part 2: Technical notes (for the defense)

- **`docs/diagrams/database-er.mmd`:** Added `users.email_notifications`, `users.token_version`, `categories.version`, `lab_rooms.version`, and the 3 new tables (`password_reset_tokens`, `notifications`, `return_feedback`) with their FK edges (16 tables total).
- **`docs/diagrams/catalog-and-common-class.mmd`:** Synced `Category`/`LabRoom` `version`, `PageRequests.validatePageBounds`, `GlobalExceptionHandler` (`handleMalformedMultipart`, `ResponseEntity<ProblemDetail>`), `NotificationInboxService`, `NotificationController`, `AdminNotificationService`, `AdminNotificationController`, and `UserTokensRevokedLiveStreamListener`.
- **`docs/modules/catalog.md` & `docs/modules/common.md`:** Documented `findAssetsByIds`, scalar `isBookable`, live `ReassignmentEventListener` for `AssetRetiredEvent`, category/lab-room `version` + `STALE_VERSION`, `ForbiddenException` (`USER_DISABLED`), `MultipartException` + `DisconnectedClientHelper`, updated audit actions/entity types, and the notification inbox + admin contact + token-revocation SSE listeners.
- **`docs/api-contract.md` + `CategoryController` / `LabRoomController`:** Documented `version` + `409 STALE_VERSION` on `PUT /admin/categories/{id}` & `/lab-rooms/{id}`, added `409 LIVE_STREAM_LIMIT` to §5, removed unused `INVALID_ASSET_STATUS_TRANSITION`, added `/api/v1/live/stream`, `/api/v1/notifications/**`, `/api/v1/admin/notifications/**` to §6, and added `400 INVALID_PARAMETER` on `{id}` / normalized code & serial length checks.
- **`docs/report/catalog-and-shared-services.md`:** Synced `#479`, `#482`, `#483`, `#523`, `#525` and the Vitest `live.test.ts` suite.
- **Verification:** `./gradlew spotlessApply test --tests "com.campus.catalog.web.*"` passed.
