# 110 - Reservations desk opens filtered by `?userId=`

## Part 1: In simple terms

**What was missing.** On the admin Reservations desk you can narrow the list to one student, but only by scanning their pass or typing their ID. There was no way for another page, for example the Users page, to say "show me this student's bookings" with one click.

**What I did.** The desk now understands a web address like `/admin/reservations?userId=7`. When it opens that way, the list and the three tab counts show only student 7, with the same green banner as after a pass scan. The student's name and email appear in the banner a moment later. A wrong value (`abc`, `0`, `-3`) is ignored and the desk opens unfiltered.

**Steps**

1. The page reads `userId` from the address and checks it is a positive whole number.
2. If it is, the page starts filtered at once, so the full list never flashes first.
3. It asks the server for the student's name and fills the banner.
4. When the admin clicks "Show all students" or scans another student, the `userId` is removed from the address. Reloading or going back does not bring the old filter back.

**Result.** Stefania's Users page can add a "Bookings" link to `/admin/reservations?userId=N`. No new server endpoint was needed.

## Part 2: Technical details

| File | Change |
|---|---|
| `frontend/src/pages/ReservationsDeskPage.tsx` (changed) | Reads `?userId` with `useSearchParams`, starts `filteredStudent` from it, fills name/email, removes the param when the filter changes. No new files |

**Key points**

| Point | Why |
|---|---|
| `parsePositiveUserId` (existing in `reservationsDeskHelpers.ts`, tested in `reservationsDeskHelpers.test.ts`) validates the param | Same rule as the Student ID box: non-numeric, `<= 0`, decimals and huge numbers give null |
| `urlUserId` is read once in `useState(() => ...)` | The URL is only an entry point. Later changes to the filter must not be overridden by the address |
| `filteredStudent` starts as a placeholder `{ userId, fullName: 'this student', email: '' }` | The first table load is already filtered. Only the id is known from the URL |
| `fetchAdminUser(id)` (existing `GET /api/v1/admin/users/{id}`) fills name and email | Reuses the endpoint the table already uses for names. If it fails, the banner stays generic. The functional `setFilteredStudent` update only applies if the filter is still the same student |
| Banner shows the email only when it is not empty | Avoids empty `()` while the placeholder is shown |
| `dropUserIdParam()` uses `setSearchParams(..., { replace: true })` in `clearStudentFilter` and `handleVerified` (scan) | `replace` does not add a history entry; reload or back does not re-apply a cleared filter |

**Connects to.** Stefania's Users page (`frontend/`, issue #471, finding F23) links to `/admin/reservations?userId=N`. Backend: only the existing admin user lookup (`user/`, Matei) and reservation search with a user filter (Calin's reservation module); nothing changed there. API contract unchanged.

**Testing.** The validation rule is covered by the existing `parsePositiveUserId` tests (#501). I did not run any new commands for this doc, and no new automated test covers the page wiring itself. Manual check to do: open `/admin/reservations?userId=<id>`, see the filtered list and banner; click "Show all students" and confirm the address loses the param; open `?userId=abc` and confirm no filter.

**Problems and fixes.** None recorded.
