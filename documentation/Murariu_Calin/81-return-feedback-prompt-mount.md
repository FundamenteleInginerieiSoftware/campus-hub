# Return Feedback Prompt on My Reservations (`#409`, `#469` P2-6)

## Part 1: In simple terms

After a student returns lab equipment, the **My reservations** page now shows Stefania's quick **"Was it working?"** prompt (`👍` / `👎`) directly on that returned row. If the student already answered for a booking earlier, the prompt stays hidden on reload; if they answer right now, the prompt stays visible just long enough to show the `"Thanks for the feedback."` confirmation and then hides on tab switches, page changes, or reloads.

---

## Part 2: Technical details

| File | Change |
|---|---|
| `frontend/src/components/reservation/useMyReservationsState.ts` | Loads answered booking IDs via `fetchAnsweredReturnFeedback()` (`GET /api/v1/incidents/return-feedback/me`), keeps `answeredFeedbackIds` as `null` until loaded so returned rows never flash on mount, and tracks in-session answers in `sessionAnsweredFeedbackIdsRef` until tab/page/reload so `<ReturnFeedbackPrompt />` remains mounted to render its `role="status"` thank-you message. |
| `frontend/src/pages/MyReservationsPage.tsx` | Passes `answeredFeedbackIds` and `onFeedbackAnswered: markFeedbackAnswered` into `buildReservationColumns(...)`. |
| `frontend/src/components/reservation/reservationColumns.tsx` | Renders `<ReturnFeedbackPrompt reservationId={r.id} onAnswered={() => onFeedbackAnswered(r.id)} />` underneath the row's action buttons inside a `<Stack gap={6}>` whenever `r.status === 'RETURNED'` and the booking is not yet in `answeredFeedbackIds`. |

### Verification
- `cd frontend && npm run lint && npm test && npm run build` — passed.
