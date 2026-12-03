# Decision: the anonymous swap chat is dropped (Necula Matei)

**Role:** Member 1, Cloud, Security & Auth
**Date:** 2026-12-03
**Branch / PR:** `docs/decisions-swap-chat-dropped` (docs only, no code)
**See also:** issue #418 (closed), `docs/decisions.md` §6 (row of 30 Nov), `83-decision-forgot-password-account-contact.md`

---

## Part 1: In simple terms

On 30 November, issue #418 listed four ideas. Three were accepted and are done or nearly done: forgot password, the My account page and the admin "Contact" button. The fourth, an anonymous chat where students could offer to swap bookings, was left open.

On 3 December Matei decided to **drop it**. New features must be on the main branch by Sunday 6 December. The team spends the last days on the audit fixes and the rehearsal (issues #467, #468, #469), not on a new chat. Students can still hand a booking to a classmate with the existing **Transfer** button.

## Part 2: Technical details

| File | Change |
|---|---|
| `docs/decisions.md` | Row of 2026-11-30: "Anonymous swap chat: not decided yet" → "dropped (Matei, 3 Dec)"; status `✅ (swap chat ⏳)` → `✅` |
| `docs/whats-left.md` | Matei's W10 row: the swap chat is dropped |
| `documentation/Necula_Matei/README.md` | Index row for this doc |

**Why drop it and not postpone it:** the new-feature cut is Sun 6 Dec and the feature freeze Mon 7 Dec, so "after the defense" would mean never. A chat would also need moderation and abuse handling (anonymous messages between students), which the security chapter would then have to cover. The existing reservation transfer (`/api/v1/reservations/{id}/transfers`, Calin #214) already covers the real need: giving a booking to someone who wants it.

**Who decides:** open team questions are settled by Matei (row of 2026-11-20 in `docs/decisions.md` §1).
