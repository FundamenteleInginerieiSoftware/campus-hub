# Login: Test-Account Buttons That Look Like Buttons (Vișan Ștefania)

**Role:** Member 4 (frontend lead, login)
**Date:** 2026-12-06
**Files:** `frontend/src/pages/LoginPage.tsx`, `docs/status-notes/Visan_Stefania/fix-frontend-login-polish.md`, this folder's README
**PR:** #521 (Refs #467; 5 Dec Impeccable critique, finding F38)

---

## Part 1: In simple terms

In development (`npm run dev`) the Login page lists the three test accounts so you can fill the form with one click. They had a grey border on a white background, so they looked like three more boxes to type into. Now they are light grey buttons without a border, with a small person icon before the e-mail and the word "Fill" on the right, so it is clear that clicking one fills the form.

The blue panel next to the form (finding F37, "the panel looks empty") stays as it is for now: I tried a version with three steps in it and chose to keep the original text; we can come back to it later.

---

## Part 2: Technical details

| Change | Why |
|---|---|
| `variant="light" color="gray"` instead of `variant="default"` | `default` is white with a grey border, the same look as a `TextInput` |
| `style={{ border: 'none' }}` | in dark mode colour rule 7 (`theme.css`) draws light buttons as a tinted outline; a border is exactly what made them look like inputs (an inline style wins over the theme rule) |
| person icon inside the label, in a `<span>` | with `justify="space-between"` a `leftSection` would push the e-mail to the middle; a `<span>`, not a Mantine `Group` (`<div>`), because a button may only hold inline content |
| `rightSection` "Fill" (`c="dimmed"`, `aria-hidden`) | says what the click does; hidden from screen readers, which already read the e-mail as the button name |

Still only rendered when `import.meta.env.DEV` is true, never in the production build. Checked: `npm run lint`, `npx tsc -b`, `npm test`, `npm run build`; the page still fits a 1280 × 657 laptop screen without scrolling and 375 px on a phone; axe-core (WCAG 2.0–2.2 A/AA) on /login and /register, light and dark: no violations.
