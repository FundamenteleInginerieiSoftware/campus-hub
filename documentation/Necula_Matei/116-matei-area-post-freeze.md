# 116 - Post-freeze check of Matei's own docs (Sun 6 Dec 2026)

## Part 1: In simple terms

Between 5 and 6 Dec several fixes landed (#507 to #511, #518, #527) and the AWS rehearsal (#528) was done. I read my own documents against the code on `main` and fixed what had gone stale: the API contract, the security and AWS chapters, the runbook and the diagrams. Nothing in the code changed. Doc 112 (the rehearsal) was left alone because another branch already fixes its SES e-mail lines.

## Part 2: Technical details

Checked against `main` at `f79ed8a5` (tag `v0.2.0`).

| File | What was stale | Fixed |
|---|---|---|
| `docs/api-contract.md` | Disable did not say it raises `token_version` and ends reset links (#509); `ver` claim row listed only password change; rate limiter `max-tracked-clients` minimum (#510) missing; Projects reserve had no note on the missing outer transaction (#507) | Four short additions. The auth, `users/me`, pickup-pass and projects rows and error codes already matched the controllers, so no new codes were needed |
| `docs/report/security.md` | Snapshot `64368b95`; no section for #509 (disable bumps `token_version`, reset links ended, `UserTokensRevokedEvent`) or #510 (`@Min(7)`, register BCrypt outside the transaction); SES described as one class | Snapshot to `f79ed8a5`; two new paragraphs; `SesEmailSender` named in the runtime row |
| `docs/report/aws-and-cicd.md` | Snapshot; SES text said the whole `notifyUser` ran on the SES pool; no entry for the rehearsal or M2 tag | Snapshot; #511 split explained (inbox + live push first, only the SES call async); 6 Dec live-verification entry with the two items dropped by Matei |
| `docs/runbook.md` | Snapshot; no pointer for the reset between demo runs | Snapshot; link to `docs/demo-script.md` §4b plus the cleanup-script caveat (cancel the moved booking by API). Resume order, `demo-data.sh`, SES sandbox and teardown (§10) were still correct |
| `docs/diagrams/component.puml`, `deployment-aws.puml`, `jwt-auth-sequence.mmd` | No `UserTokensRevokedEvent`; SES path; snapshot ids | Text updated. **The PNGs are not re-rendered** (no `plantuml` on this machine): re-render `component.png` and `deployment-aws.png` |
| `documentation/Necula_Matei/112-aws-rehearsal-6-dec.md` | SES e-mail listed as not covered | Fixed in the personal-docs PR, not here |
| `infra/`, ADR-005 | Cost statements (~$1.20/day running, ~$0.60/day paused, destroy after grading) match the repo | Unchanged. Not verified: line in aws-and-cicd.md section 7 saying `/campus/APP_PUBLIC_URL` awaits an apply |

Testing: docs only, no build run.
