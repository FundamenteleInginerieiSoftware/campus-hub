# Back to the Same Page After Login (Vișan Ștefania)

**Role:** Member 4 (frontend lead)
**Date:** 2026-11-30
**Files:** `frontend/src/auth/RequireAuth.tsx`, `frontend/src/pages/LoginPage.tsx` (comment), `docs/whats-left.md`, `AGENTS.md`, this folder's README
**PR:** #421 (Closes #392)

---

## Part 1: In simple terms

Some buttons open a page with extra information in the address. For example, "Report a problem" next to a booking opens `/incidents?assetId=7`, so the form already knows which device is broken.

If the login had expired in the meantime, the app sent the student to the login page and, after logging in, back to `/incidents`, but **without** the `?assetId=7` part. The form then opened empty and the student had to pick the device again.

Now the whole address is remembered, so after login the student lands exactly where the button pointed. QR codes or links shared later will work the same way.

---

## Part 2: Technical details

### 1. The fix

```tsx
// RequireAuth.tsx, when there is no logged-in user
return <Navigate to="/login" replace state={{ from: location.pathname + location.search }} />
```

`LoginPage` already reads `location.state.from` and navigates there after a successful login (or right away if the user is already logged in), so it needed no code change, only an updated comment.

### 2. Why this is not an open redirect

An "open redirect" is when a link like `/login?next=https://evil.example` sends the user to another site after login. Here the target comes from **React Router state**, which only our own code (`RequireAuth`) can set. It is never read from the URL. It is also always built from `location.pathname`, which is a path on our site, so `navigate(from)` stays on our site.

### 3. What it fixes in practice

| Link | Before, after an expired session | Now |
|---|---|---|
| `/incidents?assetId=7` ("Report a problem" in My reservations / asset details) | `/incidents`, empty form | `/incidents?assetId=7`, form opens with the asset |
| any page with filters in the query | filters lost | filters kept |

### 4. How to test

1. Log in as `student1@campus.test` / `password`.
2. In DevTools → Application → Local Storage, delete `campus.token` (that's what an expired session looks like to the app).
3. Open http://localhost:5173/incidents?assetId=1 → you land on the login page.
4. Log in → you are on `/incidents?assetId=1` and the Report a problem form opens with that asset.
