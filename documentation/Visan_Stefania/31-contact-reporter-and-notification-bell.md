# Contact the Reporter and the Notification Bell (Vișan Ștefania)

**Role:** Member 4 (frontend lead)
**Date:** 2026-12-04
**Files:** `frontend/src/pages/IncidentQueuePage.tsx`, `frontend/src/layout/AppLayout.tsx`, `frontend/src/theme.ts`, `docs/status-notes/Visan_Stefania/feat-frontend-contact-reporter-bell.md`, this folder's README
**PR:** #489 (Closes #432, Refs #411) (#467 P2-3 and P2-4)

---

## Part 1: In simple terms

Two small connections to work Liviu already finished:
- **Contact the reporter:** in the Incident queue, every report now has a **Contact** button under the student's name. The admin writes a short message ("About your report #7" is already filled in); the student sees it at once on screen, gets it by e-mail on AWS, and finds it later in their inbox.
- **The bell:** a bell at the top of every page shows how many messages you haven't read yet. Clicking it opens the list of saved messages (booking moved, report resolved, a message from the desk).

---

## Part 2: Technical details

### 1. What changed

| Where | Change | Why |
|---|---|---|
| `IncidentQueuePage.tsx` | A `Contact` button (`size="compact-xs"`, mail icon) under the reporter's name in the Reported column, `aria-label="Contact the reporter of report #<id>"`; it opens Liviu's `ContactUserModal` with `userId = reportedById`, the reporter's name and the subject `About your report #<id>`. After sending, the green notice says "Message sent to the reporter of report #<id>." | #432: the admin contact feature has three entry points (desk, incident queue); same pattern as Matei's desk (`ReservationsDeskPage`). The button is on every row, closed reports too, because "your report was rejected, here is why" is a typical message. The label starts with the visible word "Contact" (WCAG 2.5.3) |
| `AppLayout.tsx` | `<NotificationBell />` in the top bar, in one `Group ml="auto"` with the theme button | #411: Liviu's component asks to be mounted once in the layout, like `<LiveToasts />` (#345). In the layout it appears on every page after login, for students and admins |
| `theme.ts` | `Alert.extend({ defaultProps: { closeButtonLabel: 'Dismiss' } })` | found by axe on the "Message sent" notice: the X of a closable Alert had no name. One default for every closable Alert in the app, like the Modal X in #478 |

The modal, the API call (`POST /api/v1/admin/notifications/users/{userId}`), the audit row `ADMIN_MESSAGE_SENT` and the inbox endpoints are Liviu's (#451, #454) and Matei's (#484, inbox row saved in prod before the push); this PR only connects them.

### 2. Checked in the browser

As admin on `/admin/incidents`: every row has a Contact button; it opens "Contact student" with the subject "About your report #3"; Send closes it and shows "Message sent to the reporter of report #3.". student2's `GET /api/v1/notifications/me/unread-count` then returned 1 and the latest saved message had that subject and text; `/admin/audit-logs` had a new `ADMIN_MESSAGE_SENT` row. axe-core on the page, with the Contact window open and with the bell open: 0 violations except one in Liviu's bell (below).

**For Liviu (his file, not changed here):** in `NotificationBell.tsx`, `Popover.Target` wraps the `Indicator`, so Mantine puts `aria-haspopup` / `aria-expanded` on the Indicator's `<div>` (axe `aria-allowed-attr`) instead of on the button. Putting `Popover.Target` directly around the `ActionIcon` (with the `Indicator` outside it) moves them to the button.

### 3. How to test

1. `cd frontend`, then `npm run lint && npx tsc -b && npm run build`: pass.
2. `bootRun` + `npm run dev`. As admin, `/admin/incidents` → **Contact** on a report → the subject says "About your report #N" → Send: the green notice appears.
3. In a second browser (or private window) as that student: a live toast appears, and the bell at the top shows 1 unread; clicking it lists the message.
4. As admin, `/admin/audit-logs`, filter `ADMIN_MESSAGE_SENT`: the row is there.
