Done: Backend pre-freeze bug-hunt fixes on #469 (items 1-5, 7, 9, 12-14: sweep TOCTOU checks, 409 BOOKING_OWNER_DISABLED on desk check-out, transfer waitlist cleanup, retired anti-probing 404, native hold expiry FOR UPDATE SKIP LOCKED, batch/cached feed & simulator queries, extend hold confirmation, fk_reassignment_log_incident, tighter ArchUnit rules, Clock & Swagger/api-contract.md sync) (#515)
Left: Post-freeze docs refresh in PR #516 and frontend errorMessages entry for BOOKING_OWNER_DISABLED (#469)
Waits on: Stefania (`frontend/`): `BOOKING_OWNER_DISABLED` entry in `errorMessages.ts`
