# 118 - Re-rendered component and deployment diagrams (6 Dec 2026)

## Part 1: In simple terms

The pictures of how the system is built (which parts talk to which, and what runs where on AWS) are drawn from text files. The text was updated in the post-freeze refresh (#532), but the pictures were still the old ones. I redrew the three pictures from the current text, so the report shows the system as it is at M2 (`v0.2.0`).

## Part 2: Technical details

| File | Change |
|---|---|
| `docs/diagrams/component.puml` | `26` → `27` Flyway migrations (the 27th is `reassignment_add_incident_fk`, Calin #515) |
| `docs/diagrams/deployment-aws.puml` | same migration count |
| `docs/diagrams/component.png` | re-rendered: now shows `UserTokensRevokedEvent` (user publishes it on password change or reset; notification closes the SSE streams, #509), the `SesEmailSender` split (#511) and the `f79ed8a5` snapshot |
| `docs/diagrams/deployment-aws.png` | re-rendered: 6 Dec live status (M2 tag, rehearsal on CloudFront, SES e-mail received), `SesEmailSender` on the `campus-ses-` pool |
| `docs/diagrams/deployment-local.png` | re-rendered from the unchanged `.puml` (the PNG was older than its source since #433) |

**How:** `java -jar plantuml.jar -tpng component.puml deployment-aws.puml deployment-local.puml` (PlantUML latest release), run in `docs/diagrams/`. Checked by opening the PNGs: every box and arrow matches the `.puml`.

**Links:** the `.puml` changes themselves are in doc 116 (#532). Teammates' diagrams (`*.mmd`) are theirs and unchanged.
