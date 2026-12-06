# 117 - Summary of my part, for the final report section

## Part 1: In simple terms

I am Member 1 of the team: cloud, security and login. In plain words, I built five things.

1. **Who may get in.** Register, log in, a token that proves who you are, and the rule that admin pages are for admins only. Rate limits stop password guessing, and blocked or changed accounts lose access at once.
2. **The app on AWS.** The server, the database, the photo storage and the e-mail sender in the cloud, all written down as code (Terraform), so it can be rebuilt. It is switched off between demos to save credits.
3. **The automatic deploy.** When a change lands on `main` and the checks are green, GitHub builds the app, ships it to AWS and checks that it is healthy, without any AWS password stored in GitHub.
4. **Features for students and the lab desk.** The Projects assistant (describe a project, get the equipment and steps, book the whole kit in one click), the admin reservations desk page (pick up, return, scan a student's pass), the pickup pass, forgot password and e-mail settings.
5. **Proof it works.** Security tests, a whole-demo test, mutation testing, load and restore checks on AWS, and a full rehearsal of the demo chain on AWS on 6 Dec 2026.

**Result.** The app runs on AWS behind CloudFront (tag `v0.2.0`, 6 Dec 2026). The full chain (booking, damage report, automatic reassignment, live message, photo in S3, e-mail) passed on the live app.

## Part 2: Technical details

Each of my numbered docs (`NN-*.md` in this folder) has its own details; this table points to them. PR numbers are from the index in `README.md`.

| Area | What | Key files | Key PRs | Where documented | How tested |
|---|---|---|---|---|---|
| Auth | Register/login with JWT (HS256), BCrypt, roles, `/users/me`, change password (token version), forgot/reset password, e-mail opt-out | `user/` (`AuthService`, `UserService`, `UserApi`), `config/SecurityConfig` | #54, #82, #422, #438, #416, #509 | Docs 04, 07, 13, 17, 78, 79, 85, 103; `docs/report/security.md` | `AuthServiceTest`, `AuthFlowIT`, `ChangePasswordIT`, `PasswordChangeRevokesTokensIT`; doc 89: PIT 391/393 killed |
| Security rules | 401/403 as `ProblemDetail`, `/api/v1/admin/**` admin-only, `denyAll` for unlisted paths, IDOR as 404, per-IP rate limit, secret `X-Origin-Verify` header | `SecurityConfig`, `AuthRateLimitFilter` | #44, #139, #388, #417 | Docs 05, 25, 72, 80, 97; `docs/report/security.md` | `SecurityConfigTest`, `SecurityPassIT`, `OpenApiDocsIT`, `AuthRateLimitIT`; forged-header check on AWS (doc 97) |
| Pickup pass | 6-digit code that changes every 30 s, QR, desk verify | `PickupCodes`, `PickupPassService`, `ReservationsDeskParts.tsx` | #283, #284, #318 | Docs 51, 52, 58, 71 | `PickupCodesTest`, `PickupPassServiceTest`, controller tests |
| AWS as code | VPC, RDS, S3, ECR, EC2 + Elastic IP, CloudFront, SSM secrets, IAM, SES, alarms, auto-start alert | `infra/*.tf` | #249, #250, #304, #309, #376 | Docs 09, 44, 45, 54, 56, 69; ADRs 001-005; `docs/report/aws-and-cicd.md`; `docs/runbook.md` | Terraform apply; W10 checks on AWS: load smoke test, restore drill, cost check (doc 86) |
| Container and deploy | 3-stage Dockerfile (React + Spring in one image), `deploy.yml` with GitHub OIDC (no AWS keys), `campus-deploy` script, graceful stop | `Dockerfile`, `.github/workflows/deploy.yml`, `infra/github-deploy.tf` | #114, #252, #320, #387, #434 | Docs 19, 46, 59, 75, 81; `aws-and-cicd.md` §4-5; runbook §3-4 | First live `deploy.yml` run green (doc 81); `/actuator/health` 200 on CloudFront |
| AWS adapters | `S3StorageService` (photos), `SesNotificationService` + `SesEmailSender` (inbox row, live push, then mail on its own thread pool) | `storage/service/S3StorageService`, `notification/service/Ses*` | #129, #177, #332, #484, #511 | Docs 23, 29, 60, 93, 104 | `S3StorageServiceTest`, `SesNotificationServiceTest`, `ProdProfileStartupTest`; SES mail received in the demo inbox on 6 Dec (doc 112) |
| Project assistant | Search in Romanian/English, live availability, "Reserve all" through Calin's `bookBundle` | `project/`, `frontend/src/pages/Project*.tsx` | #232, #236, #239, #238, #243, #507 | Docs 38-43, 48, 49, 102; spec and plan in `docs/superpowers/` | `ShippedProjectsTest`, `ProjectSearchTest`, `ProjectServiceTest`, `ProjectReservationFreshReadIT` |
| Reservations desk | Admin page: three tabs, check-out/return, scan any student pass, filter by student, Report damage and Contact buttons | `ReservationsDeskPage.tsx`, `reservationsDeskHelpers.ts` (+ `.test.ts`), `ReservationsDeskParts.tsx` | #138, #377, #415, #455, #501, #518, #527 | Docs 26, 36, 71, 77, 87, 101, 106, 110, 111 | Vitest helper tests (doc 101); manual and demo-video runs |
| Quality and demo proof | Whole-demo test, 70% line gate, PIT, code cleanup | `DemoFlowIT`, PIT config in `build.gradle` | #180, #181, #389, #466, #486 | Docs 33-35, 73, 89, 95; `docs/testing/` | `./gradlew build`: 1,482 tests green when doc 73 was written; PIT 391/393 killed, 99.26% JaCoCo lines (doc 89) |
| Rehearsal on AWS | Full M2 chain on CloudFront on 6 Dec | - | #528 | Doc 112 | Manual run: every step passed; two-tab toast check dropped (Matei, 6 Dec) |

**Team ways of working I added.** `docs-check` CI job and the end-of-task docs rule (doc 50), status notes and the weekly fold script `scripts/fold-status.py` (docs 91, 92), `PROGRESS.md` and its pictures (docs 63-67), the runbook and the reusable template blueprint (doc 74).

**Connects to.** Liviu's `GlobalExceptionHandler` and `AuditService` (error shape, audit rows); Calin's reservation module (`bookBundle`, admin desk endpoints) and `Clock`; Stefania's `CurrentUser`, incident photos and frontend conventions.

**Problems and fixes worth telling.** Blocked accounts kept access through a cached read (docs 22, 57, 78, 103: now a scalar query plus a token version). The deploy role lacked `ecr:BatchGetImage`, so no image reached AWS for some days (doc 81). CI ran out of DB connections because a second test context was built (doc 72).

**Testing.** Doc-only change: no commands run for this doc. Figures are copied from the docs named in the table.
