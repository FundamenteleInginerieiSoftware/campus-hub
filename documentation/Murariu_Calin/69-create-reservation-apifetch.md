# 69 — Migrate `createReservation` onto Shared `apiFetch` (#362 Final Follow-up)

## Part 1: In simple terms

Previously, creating a reservation (`POST /api/v1/reservations`) used a custom `fetch` call instead of the shared `apiFetch` helper because `apiFetch` did not accept custom headers (needed for `Idempotency-Key`). As a result, a `401 Unauthorized` response cleared the stored token without notifying the global auth state to redirect back to the login page.

Now that Stefania's `#369` added `options.headers` support to `apiFetch`, this PR routes `createReservation` through `apiFetch` while preserving the slot-scoped `Idempotency-Key` retry behavior — closing the final remaining item from `#362`.

## Part 2: Technical details

| File | Change |
|---|---|
| `frontend/src/api/reservations.ts` | Replaced manual `fetch` + `tokenStorage` + `ProblemDetail` parsing in `createReservation` with `apiFetch<Reservation>('/api/v1/reservations', { method: 'POST', headers: { 'Idempotency-Key': key }, body: request })`; kept `pendingBookingAttempt` cleanup on success, `400`, and `401`; removed unused `tokenStorage` import |
| Verification | `cd frontend && npm run lint && npm run build` — 0 warnings, 0 errors |
