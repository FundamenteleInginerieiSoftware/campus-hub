# 33 — Fix Live SSE Toast Lost After Rapid Page Reloads

**Issue:** Closes [#439](https://github.com/FundamenteleInginerieiSoftware/campus-hub/issues/439)  
**Date:** 3 December 2026  
**Author:** Liviu Nedelcu (`@NliviuN`)

---

## Part 1: In Simple Terms

During the AWS rehearsal test, reloading the student tab several times in a row could cause the next live notification toast to be missed:
- Closed/reloaded browser tabs kept their stream slots on the server for 20–40 seconds until the next heartbeat write failed.
- Once 5 slots were held, the 6th reload received `409 LIVE_STREAM_LIMIT`, and the browser waited **30 seconds** before trying again — missing any toast sent in that window.

This fix solves both sides:
1. When a user is at the stream limit, the server immediately probes existing connections and drops any dead closed-tab sockets on the spot before returning `409`.
2. The per-user limit is raised from 5 to 8 (with an `INFO` log line if genuinely hit, so it is visible in CloudWatch).
3. If the browser ever still receives `409`, it retries after **5 seconds** instead of 30 seconds.

---

## Part 2: Technical Details

### 1. Files Changed
- **`backend/src/main/java/com/campus/notification/service/LiveStreams.java`**:
  - Raised `MAX_STREAMS_PER_USER` from `5` to `8`.
  - Added `reapDeadStreams(userId)` called before `streamsByUser.compute(...)` whenever `openCount(userId) >= MAX_STREAMS_PER_USER`: probes existing emitters with `:hb` via `sendSafely(...)` so closed sockets are evicted immediately instead of waiting for the 20 s `@Scheduled` heartbeat.
  - Logs `409 LIVE_STREAM_LIMIT` at `INFO` (`Live stream limit reached for user ...`) for CloudWatch visibility.
- **`backend/src/main/java/com/campus/notification/web/LiveStreamController.java`** & **`docs/api-contract.md`**:
  - Updated Swagger / API contract text from 5 to 8 concurrent streams per user.
- **`frontend/src/api/live.ts`**:
  - Reduced `LIMIT_RETRY_DELAY_MS` from `30000` ms to `5000` ms.
- **`backend/src/test/java/com/campus/notification/service/LiveStreamsTest.java`**:
  - Updated limit assertions to reference `LiveStreams.MAX_STREAMS_PER_USER`.
  - Added `staleBrokenStreamsAreReapedBeforeRejectingNewStream()` verifying a dead emitter is evicted on probe so a reloaded tab succeeds immediately.

### 2. Verification
- `cd backend && ./gradlew spotlessApply build` — **BUILD SUCCESSFUL**.
- `cd frontend && npm run lint && npm run build` — **0 warnings, 0 errors**.
