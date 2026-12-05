# One Date Format, Calm Badges, Readable Placeholders (Vișan Ștefania)

**Role:** Member 4 (frontend lead, theme)
**Date:** 2026-12-06
**Files:** `frontend/src/format/dates.ts` (new), `frontend/src/format/dates.test.ts` (new), `frontend/src/api/incidents.ts`, `frontend/src/theme.ts`, my pages (`IncidentQueuePage`, `IncidentDetailsPage`, `MyIncidentsPage`, `AdminUsersPage`, `ReassignmentLogPage`, `AccountPage`), `docs/modules/frontend.md` ("Dates and badges"), `docs/status-notes/Visan_Stefania/fix-frontend-dates-and-badges.md`, this folder's README
**PR:** #519 (Refs #467; 5 Dec Impeccable critique, findings F6, F8, F44, F45)

---

## Part 1: In simple terms

- **Dates:** the app wrote dates four different ways ("3 Nov 2026, 14:05", "03.11.2026", "Mon 3 Nov", "2026-11-03"). There is now one shared tool that writes every date the same way, "3 Nov 2026, 14:05" (or "3 Nov 2026" for a day), always on a 24-hour clock. My pages use it now; teammates can switch to it on theirs.
- **Labels (badges):** the little coloured labels ("OPEN", "ACTIVE", "RETIRED") were written in capital letters at 10–11 px, loud and hard to read. They now read "Open", "Active", "Retired", at 12 px, on every page at once.
- **Hints in empty fields:** the grey hint text in search boxes ("Email or name", "Any role") was too pale to read comfortably. It is darker now, but still lighter than what you type.
- **Grey labels:** grey chips (for example "System job" on the Audit log) were too pale in light mode; they are darker now.

Colours do not change otherwise. Light and dark mode both pass the accessibility scan.

---

## Part 2: Technical details

| Finding | Change | Where |
|---|---|---|
| F6 | `formatDateTime(value)` → "3 Nov 2026, 14:05", `formatDate(value)` → "3 Nov 2026"; both read the backend's offset-free campus time as text (no `new Date()`), empty → "" | `src/format/dates.ts` (+ 4 Vitest tests) |
| F6 | My pages import it; `formatCampusDateTime` in `api/incidents.ts` stays as a one-line alias so Calin's `MaintenanceSimulatorPage` import keeps working; My account's "Member since" uses `formatDate` instead of `toLocaleDateString` | pages listed above |
| F8 | `Badge.extend({ defaultProps: { tt: 'none' } })`: Mantine's CSS sets `text-transform: uppercase`; the style prop overrides it, so labels show as written | `theme.ts` |
| F44 | Badge `vars`: `--badge-fz` 12 px for `sm`/`md` (Mantine: 10 / 11 px), 11 px for `xs` (9 px), height 20 / 22 / 18 px so the padding stays | `theme.ts` |
| F45 | `--mantine-color-placeholder`: light `#6b7480` (4.74:1 on a white input, was `#adb5bd` 2.07:1), dark `#8a96ae` (5.09:1 on a dark input, was dark.3 4.3:1) | `cssVariablesResolver` |
| found while checking | light `--mantine-color-gray-light-color` and `--mantine-color-gray-outline`: `#495057` (gray.7), 6.9–9:1, was `#868e96` 2.8–3.15:1 | `cssVariablesResolver` |

**Review nits (Matei, #514 and #519):** the old one-line "newest first" comment above `fetchAdminIncidents` in `api/incidents.ts` is gone (the JSDoc under it says what the queue really does), and the plain-date case of `formatDateTime` has its own test (one rule per test).

**Checked:** `npm run lint`, `npx tsc -b`, `npm test` (73 tests), `npm run build`. In the browser: badge `text-transform: none`, 12 px, 22 px high; placeholder `rgb(107, 116, 128)`; dates "4 Nov 2026, 18:04". No page wider than 390 px on a phone (queue, Users, Catalog, desk). axe-core (WCAG 2.0–2.2 A/AA), light and dark, on the queue, Users, Reassignment log, Equipment health, My account, Incident details, Catalog, Inventory, Reservations desk, Audit log, Projects: only the `NotificationBell` `aria-allowed-attr` finding (Liviu's section), and on the Catalog the faded retired / maintenance cards (`opacity`, Liviu's P1 in the design review); both were there before this change (same scan on the previous version).
