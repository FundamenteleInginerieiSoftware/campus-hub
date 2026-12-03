# 70. Refresh My Reservations on Live Notification (`#398`)

## Part 1: In simple terms

When an admin reports a broken oscilloscope in one browser, the student looking at **My reservations** in another browser now sees their booking flip to the **Moved from ...** badge (or **Auto-cancelled** / promoted waitlist row) automatically within a second, without clicking refresh.

---

## Part 2: Technical details

### Changes
- **`frontend/src/pages/MyReservationsPage.tsx`**:
  - Imported `subscribeLive` from `../api/live.ts` (Liviu's public SSE listener registry, `#290`).
  - Added a mount-scoped `useEffect` that subscribes to `subscribeLive` and debounces rapid bursts (250 ms) into a single soft refresh (`setError(null)`, `setLoading(true)`, `setReloadToken((t) => t + 1)`), clearing both the subscription and any pending timer on unmount.
  - Because `PagedTable` only replaces rows with a spinner when `page` is `null`, bumping `reloadToken` refreshes reservations, summary cards, pending transfers, waitlist entries, and any newly assigned substitute asset summaries smoothly in place.

### How to verify
1. Run `cd frontend && npm run lint && npm run build`.
2. Open two browser sessions: student on `/reservations` with an upcoming booking on Asset A, admin reporting a `HIGH` incident on Asset A.
3. Observe the live toast appear and the student's reservation row update in place to show the substitute asset and `Moved from ...` badge without reloading.
