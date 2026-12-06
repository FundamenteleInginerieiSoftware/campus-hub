# Login Panel Text and the Feedback Send Button (Vișan Ștefania)

**Role:** Member 4 (frontend lead, incidents)
**Date:** 2026-12-06
**Files:** `frontend/src/components/AuthLayout.tsx`, `frontend/src/components/ReturnFeedbackPrompt.tsx`, `docs/status-notes/Visan_Stefania/fix-frontend-login-text-and-feedback-button.md`, this folder's README
**PR:** #536 (Refs #467; the 6 Dec check of my own pages against the team colour rules)

---

## Part 1: In simple terms

Two small things on my pages did not follow the colour rules we agreed on 5 Dec:

- On the Login and Register pages, the sentence under "Book the bench. Report what breaks." was made slightly transparent to look softer. Transparent text has less contrast, so it is now plain white, like the title. It looks almost the same.
- After returning equipment, a student can answer "Was it working?". With a thumbs down they can write what was wrong and press **Send**. That button was red, which in our app means "this destroys something" (like Disable a user). Sending feedback destroys nothing, so it is now the normal blue main button. The thumbs down itself stays red, because there red means "something was wrong".

---

## Part 2: Technical details

| File | Before | After | Rule |
|---|---|---|---|
| `AuthLayout.tsx` | `<Text maw={520} opacity={0.9}>` | `<Text maw={520} c="white">` (5.82:1 on campus blue) | never dim text with `opacity` |
| `ReturnFeedbackPrompt.tsx` | `<Button color="red">Send</Button>` | default colour = campus blue (`primaryColor`) | rule 7: one filled campus-blue main action; filled red only for a destructive confirm |

**Checked:** `npm run lint`, `npx tsc -b`, `npm test` (80), `npm run build`; on /login the panel text computes to `rgb(255, 255, 255)` with opacity 1. The Send button only appears for a returned booking without feedback; the seed students have answered theirs, so the change was checked in the code (no `color` prop means Mantine uses the theme's `primaryColor`, campus).
