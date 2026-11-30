# The Last Missing Error Texts (Vișan Ștefania)

**Role:** Member 4 (frontend lead)
**Date:** 2026-11-30
**Files:** `frontend/src/api/errorMessages.ts`, `docs/whats-left.md`, `AGENTS.md`, this folder's README
**PR:** #428 (Closes #393)

---

## Part 1: In simple terms

When the server refuses something, it sends a short code (for example `WAITLIST_LIMIT_REACHED`) and an English sentence meant for developers. The app turns the code into a friendly sentence. If a code has no friendly sentence yet, the user sees the developer sentence instead, sometimes with technical words like "idempotency key".

Matei's issue #393 listed the codes that were still missing. This PR adds all of them (17), so every code the server can send now has a clear message. Examples:

- "You are already on 5 waitlists. Leave one before joining another."
- "This time slot is free now, so you can book it directly instead of joining the waitlist."
- "You already have a booking that covers this time slot."

---

## Part 2: Technical details

### 1. How the missing codes were found

Two lists were compared with the keys of `MESSAGES` in `errorMessages.ts`:

1. every code thrown in `backend/src/main/java` (`...Exception("CODE", ...)` and `code = "..."`);
2. every code in the error table of `docs/api-contract.md` (§5).

| Source | Missing before | Codes |
|---|---|---|
| backend | 13 | `DUPLICATE_ASSET_IN_BUNDLE`, `OWN_RESERVATION_CONFLICT`, `RESERVATION_ALREADY_EXPIRED`, `INVALID_HOLD_STATUS_TRANSITION`, `INVALID_IDEMPOTENCY_KEY`, `IDEMPOTENCY_KEY_PAYLOAD_MISMATCH`, `SLOT_ALREADY_FREE`, `WAITLIST_ALREADY_JOINED`, `WAITLIST_LIMIT_REACHED`, `WAITLIST_ENTRY_NOT_FOUND`, `INVALID_WAITLIST_STATUS_TRANSITION`, `PROJECT_COMPONENT_UNAVAILABLE`, `MISSING_PARAMETER` |
| contract table | 4 | `BAD_REQUEST`, `REQUEST_REJECTED`, `METHOD_NOT_ALLOWED`, `UNSUPPORTED_MEDIA_TYPE` |

`INVALID_CURRENT_PASSWORD`, `PASSWORD_UNCHANGED` and `RATE_LIMIT_EXCEEDED` from the issue were already added in #413.

### 2. How the texts were written

- Each text follows the backend's own `detail` and the rule behind it, e.g. `WAITLIST_LIMIT_REACHED` says **5** because `WaitlistService.MAX_WAITING_ENTRIES = 5`.
- The two idempotency codes can only happen if the app itself sent a bad `Idempotency-Key` (Calin's #262), so the text tells the user what to do ("reload the page and try again") instead of explaining the key.
- No text promises something the server doesn't do.

Calin and Matei own most of these codes; they confirm the wording in review.

### 3. Not done (optional in #393)

A CI check that fails when a contract code has no text was suggested as optional. It would touch `ci.yml` and needs a small script; it can come after the freeze if the team wants it.

### 4. How to test

1. `cd frontend`, then `npm run lint && npx tsc -b && npm run build`.
2. Example in the browser: as `student1`, join the waitlist for a slot that is taken, then try to join it again → "You are already on the waitlist for this equipment and time slot." instead of the English `detail`.
