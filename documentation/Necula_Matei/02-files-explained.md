# What each file does (Necula Matei)

Every file in the repository after #12, and every file my later PRs added, explained twice: first in simple terms, then technically. Next to each file is the number of my doc that explains it; the list of all my docs, one row per PR, is the index in [`README.md`](README.md). (Until doc 91 this line also listed every doc. Each PR appended to it, so any two of my open PRs conflicted here.)
For the story of how and why it was set up, see `01-project-setup-v2.md`.

```
campus-hub/
├── README.md  PROGRESS.md  CONTRIBUTING.md  AGENTS.md  CLAUDE.md  GEMINI.md   (README.md: 64, 66, 74; PROGRESS.md: 63, 65, 66, 74; GEMINI.md: 50-docs-check.md)
├── .gitignore  .gitattributes  .editorconfig
├── Dockerfile  .dockerignore                             (19-dockerfile.md, 46-docker-os-patches.md)
├── .github/
│   ├── CODEOWNERS  pull_request_template.md  copilot-instructions.md
│   ├── ISSUE_TEMPLATE/  bug.md  task.md  user-story.md  config.yml
│   └── workflows/ci.yml  docs-check.yml  deploy.yml  sync-wiki.yml   (docs-check: 50, 91; deploy: 59, sync-wiki: 64)
├── docs/  decisions.md  api-contract.md  plan-w4-w6.md  whats-left.md  status.md   (status.md: 91)
│   ├── status-notes/README.md + one note per PR          (91-status-notes-no-conflicts.md, 92-status-readable.md)
│   ├── reusable-template-blueprint.md  runbook.md        (74-template-blueprint-report-runbook.md)
│   ├── superpowers/specs/ + plans/                       (38-project-assistant-design.md)
│   ├── adr/  001-local-first … 005-aws-account-free-plan        (AWS ADRs)
│   ├── diagrams/  aws-architecture.drawio  aws-architecture.png  jwt-auth-sequence.mmd
│   │             component  deployment-local  deployment-aws  (.puml + .png), README.md   (32, 74)
│   │             progress-{system-overview,module-ownership,work-profile}.svg              (63-progress-page.md)
│   │             progress-{codebase-loc,testing-pyramid,engineering-health,domain-map}.svg (65-progress-engineering-stats.md)
│   │             progress-{beyond-crud,lock-hierarchy}.svg                                 (66-beyond-crud-motivation.md, 67-sketch-color-semantics.md)
│   ├── report/  security.md  aws-and-cicd.md             (31-security-chapter.md, 74-template-blueprint-report-runbook.md)
│   └── prototype/  campus-hub-prototype.html                (10-prototype-mockup.md)
├── documentation/Necula_Matei/  README.md  NN-topic.md   (my notes)
├── frontend/src/  pages/ReservationsDesk{Page,Parts}.tsx  pages/ScanPassPanel.tsx  api/reservationDesk.ts   (26, 52, 58, 71-desk-scan-any-pass.md)
│                 pages/Projects{Page,Parts}.tsx  pages/ProjectDetailsPage.tsx  api/projects.ts   (41-projects-pages.md)
│                 "Reserve all" button in ProjectDetailsPage.tsx + reserveProject() in api/projects.ts   (42-project-reserve-all.md, 43-project-bundle-banner.md)
├── scripts/fold-status.py                                (91-status-notes-no-conflicts.md)
├── infra/  versions.tf  backend.tf  variables.tf  network.tf  security_groups.tf  outputs.tf  .terraform.lock.hcl   (44-terraform-network.md)
│   ├── rds.tf  storage.tf  iam.tf  ssm.tf                (45-terraform-data.md, 80-origin-verify-header.md)
│   ├── compute.tf  user-data.sh.tftpl  cdn.tf  ses.tf  terraform.tfvars.example   (54-terraform-deploy.md, 68-audit-platform-fixes.md, 69-cloudwatch-alarms-graceful-stop.md, 75-graceful-shutdown-timeout.md, 80-origin-verify-header.md)
│   ├── alerts.tf                                         (56-rds-auto-start-alert.md, 69-cloudwatch-alarms-graceful-stop.md)
│   ├── github-deploy.tf                                  (59-deploy-workflow.md, 81-deploy-role-ecr-batchgetimage.md)
│   ├── scripts/  demo-data.sh  demo-prep.sh  demo-cockpit.mjs  demo-cockpit/  (76, 119, 124)
│   └── bootstrap/  main.tf  .terraform.lock.hcl          (44-terraform-network.md)
└── backend/                                              (PR #13)
    ├── build.gradle  settings.gradle
    ├── gradlew  gradlew.bat  gradle/wrapper/
    └── src/
        ├── main/java/com/campus/  CampusHubApplication.java, config/SecurityConfig.java,
        │                          config/OpenApiConfig.java, config/SecurityErrorHandler.java,
        │                          config/AsyncConfig.java, config/SpaConfig.java, config/AwsConfig.java,
        │                          storage/service/S3StorageService.java,
        │                          notification/service/SesNotificationService.java (60, 93, 104),
        │                          notification/service/SesEmailSender.java (104-ses-nonblocking-inbox-and-live.md),
        │                          user/web/AuthController.java, <module>/package-info.java,
        │                          user/api/Role.java, user/domain/User.java,
        │                          user/repository/UserRepository.java, user/service/UserService.java,
        │                          user/repository/ActiveAccount.java (78-revoke-tokens-on-password-change.md),
        │                          user/service/AuthService.java, user/service/UserSeeder.java,
        │                          user/service/AdminBootstrap.java,
        │                          user/api/UserApi.java, user/api/UserSummary.java,
        │                          user/web/{Register,Login}Request.java, {User,Login}Response.java,
        │                          user/web/UserController.java,
        │                          user/web/ChangePasswordRequest.java (70-change-password-endpoint.md),
        │                          user/service/{PickupCodes,PickupPassService}.java,
        │                          user/web/{PickupPass,AdminPickupPass}Controller.java,
        │                          user/web/{VerifyPickupPassRequest,PickupPassResponse,PickupPassVerifiedResponse}.java
        │                                                  (51-pickup-pass-backend.md)
        │                          project/** (39-project-engine.md),
        │                          project/service/ProjectReservationService.java,
        │                          project/web/{ReserveProjectRequest,ReserveProjectResponse,ReservedItem}.java
        │                                                  (42-project-reserve-all.md)
        ├── main/resources/  application.yml  application-dev.yml  application-prod.yml
        │                    db/migration/V2026_10_21_1500__platform_init.sql
        │                    db/migration/V2026_10_21_1528__user_create_users.sql
        │                    db/migration/V2026_11_30_0100__user_add_token_version.sql (78)
        │                    projects/*.json  (10 project guides, RO + EN: 39 + 40)
        ├── test/java/com/campus/  CampusHubApplicationTests, SecurityConfigTest, AuthControllerTest,
        │                          UserRepositoryTest, AsyncConfigTest, AuthRequestsTest, UserServiceTest,
        │                          ErrorJsonTest, AuthServiceTest, AuthFlowIT,
        │                          UserSeederTest, AdminBootstrapTest, SpaFrontendTest, S3StorageServiceTest,
        │                          SesNotificationServiceTest, ProdProfileStartupTest, SecurityPassIT,
        │                          user/service/{PickupCodesTest,PickupPassServiceTest}, user/web/{PickupPass,AdminPickupPass}ControllerTest
        │                                                  (51-pickup-pass-backend.md)
        │                          UserControllerTest, ChangePasswordIT (70-change-password-endpoint.md),
        │                          config/PasswordChangeRevokesTokensIT (78-revoke-tokens-on-password-change.md),
        │                          SpaConfigTest, DemoFlowIT, OpenApiDocsIT,
        │                          project/service/ShippedProjectsTest
        │                          project/service/ProjectReservationServiceTest (42-project-reserve-all.md)
        │                          project/service/ProjectReservationFreshReadIT (102-project-reserve-fresh-read.md)
        └── test/resources/application-test.yml  static/index.html
```

---

## Part 1: In simple terms

### Repository root
| File | What it does |
|---|---|
| `README.md` | The welcome page: top navigation bar (`64-wiki-sync-and-readme-nav.md`), "Why This Isn't a Simple CRUD App" engineering summary with a 60-second 85-test CLI proof (`66-beyond-crud-motivation.md`, `108-post-freeze-docs-refresh.md`), what to install (Java 25, PostgreSQL 18 + pgAdmin), how to create the database, how to run the app, and the first practice task. |
| `PROGRESS.md` | The team progress showcase (moved out of `README.md` §7): opens with "Why This Isn't a Simple CRUD App" (lock-ordering sketch, `#310`/`#312` race diagram, 6 real bugs caught, and CLI + browser live demos; `66-beyond-crud-motivation.md`), followed by what each member owns and built, the overview and engineering sketches, timeline/pace/API charts, and collapsible per-member PR tables (`63-progress-page.md`, `65-progress-engineering-stats.md`). |
| `CONTRIBUTING.md` | The team rules in short: how to use Git, who owns which folder, database rules, code and test rules. |
| `AGENTS.md` | Instructions for the AI assistants each of us uses, so they follow the same rules: who owns what, what never to do, what to wait for. |
| `CLAUDE.md` | One line that tells Claude Code to read `AGENTS.md`. |
| `.gitignore` | Files Git must never upload: build output, editor settings, passwords, Python cache (`__pycache__/`, 92). |
| `.gitattributes` | Same line endings on Windows, Mac and Linux, so files don't look "completely changed". |
| `.editorconfig` | Same formatting basics in every editor (spaces, indentation, encoding). |
| `Dockerfile` | The recipe for the box the app runs in on AWS: it builds the website, puts it inside the backend, and keeps only what is needed to run (`19-dockerfile.md`). |
| `.dockerignore` | Files the recipe never copies: Git history, downloaded libraries, build output, passwords. |

### `.github/` (GitHub settings stored as files)
| File | What it does |
|---|---|
| `CODEOWNERS` | Says who GitHub asks to review. Since 4 Nov: the whole team, on every PR. |
| `pull_request_template.md` | The form every pull request starts with: what, why, how to test, a checklist. |
| `ISSUE_TEMPLATE/` | Forms for new issues: bug, task, user story. |
| `workflows/ci.yml` | The robot that builds and tests every pull request. It must be green before merging. |
| `workflows/docs-check.yml` | A second, quick robot: when a pull request changes the app, it checks that the author also wrote their personal notes and added a status note in `docs/status-notes/` (`50-docs-check.md`; status note since `91-status-notes-no-conflicts.md`). |
| `workflows/deploy.yml` | The robot that puts `main` on AWS after `ci` is green: builds the app's image, uploads it, tells the server to switch to it and waits until the app answers. Logs in to AWS without any stored key (`59-deploy-workflow.md`). |
| `workflows/sync-wiki.yml` | The robot that copies `PROGRESS.md` into the GitHub Wiki's `Home` page whenever the progress page or its sketches change on `main`, fixing image and file links automatically (`64-wiki-sync-and-readme-nav.md`). |
| `copilot-instructions.md` | Tells GitHub Copilot to read and follow `AGENTS.md`. |

### Backend: build (PR #13)
| File | What it does |
|---|---|
| `build.gradle` | The project's "shopping list": libraries, Java version, and the formatting and coverage tools. |
| `settings.gradle` | The project name, plus a helper that downloads Java 25 if a laptop doesn't have it. |
| `gradlew`, `gradlew.bat`, `gradle/wrapper/` | A small launcher for the build tool. Nobody installs Gradle: it downloads the right version itself. |

### Backend: settings (PR #13)
| File | What it does |
|---|---|
| `application.yml` | Settings for every environment: time zone, upload limit, login lifetime, background threads. |
| `application-dev.yml` | Laptop settings: our local PostgreSQL database and a fake secret. |
| `application-prod.yml` | Cloud settings: no real values, everything is read from AWS at startup. |
| `application-test.yml` | Test settings: tests use a separate `campus_test` database, so they never touch our data. |
| `db/migration/…platform_init.sql` | The first database script. It only starts the history of database changes. |
| `db/migration/…user_create_users.sql` | Creates the table of people who can log in. |

### Backend: code and tests (PR #13)
| File | What it does |
|---|---|
| `CampusHubApplication.java` | The "start button" of the server. |
| `SecurityConfig.java` | The guard at the door: decides which addresses are public (including Calin's `GET /api/v1/calendar/*` feed, `53-calendar-feed-security-rule.md`), which need a login token and which are for admins only. Also scrambles passwords and signs login tokens (`04-password-jwt-roles.md`). |
| `AuthController.java` | Public authentication endpoints: `GET /api/v1/auth/ping`, `POST /api/v1/auth/register`, and `POST /api/v1/auth/login` (`13-auth-register-login.md`). |
| `package-info.java` (one per module) | A label on each folder: what it does, who owns it, what it may use. |
| `CampusHubApplicationTests` | Checks the app can start at all. |
| `SecurityConfigTest` | Checks public pages are open, everything else is locked, and students can't open admin pages. |
| `AuthControllerTest` | Checks ping, sign-up and login answer without a login, and that a bad form or a wrong password gets the right error code. |

### Backend: users (`03-user-entity.md`)
| File | What it does |
|---|---|
| `Role.java` | The two kinds of user: student and admin. |
| `User.java` | One user as the code sees it: email, scrambled password, name, role, blocked or not. |
| `UserRepository.java` | Finds a user by email, whatever capitals were typed. |
| `UserRepositoryTest` | Checks the lookup ignores capitals, that the same email can't be used twice, and that a user's creation time reads back exactly as it was saved. |
| `ActiveAccount.java` | The two facts checked on every click: the user's role, and the ticket version number that a password change raises, so older entry tickets stop counting (`78-revoke-tokens-on-password-change.md`). |
| `V2026_11_30_0100__user_add_token_version.sql` | Adds that ticket version number (starting at 0) to the users table (`78-revoke-tokens-on-password-change.md`). |
| `UserApi.java` | The "front desk" other parts of the app ask about users ("who is user 5, what's their e-mail?"). |
| `UserSummary.java` | The answer they get: id, e-mail, name, role. Never the password. |
| `UserDisabledEvent.java` | The announcement "this account was just disabled". Stefania's admin user endpoint sends it; the booking and live-notification code listen and clean up (cancel future bookings, close open pages). The file lives in my `user/api` folder, the sending is Stefania's. |
| `UserService.java` | The person behind the front desk: really looks the user up and answers, or says "no such user". Also answers "who am I?" for the logged-in user and changes their password after checking the current one (`70-change-password-endpoint.md`). |
| `UserController.java` | The "who am I?" address (`/api/v1/users/me`) and "change my password" address (`PUT /api/v1/users/me/password`, `70-change-password-endpoint.md`): the website asks who is logged in and lets them update their password. |
| `ChangePasswordRequest.java` | The form the website sends to change a password: current password and new password (8–72 characters, at most 72 bytes, spaces kept as typed; `70-change-password-endpoint.md`). |
| `UpdateProfileRequest.java` | `PATCH /api/v1/users/me` body `{fullName}`: not blank, max 100 chars (the column size), trimmed in the compact constructor so validation sees the trimmed value (`84-account-profile-endpoint.md`). |
| `UserServiceTest` | Checks the answer for a known user, the "no such user" error, the "does it exist?" check, "who am I?", and every password-change rule (`70-change-password-endpoint.md`). |
| `UserControllerTest` | Checks `/api/v1/users/me` and `PUT /api/v1/users/me/password`: token checks, password rules, and error codes (`35-mutation-gaps-tests.md`, `70-change-password-endpoint.md`). |
| `ChangePasswordIT` | Registers, logs in, and changes the password on the real app: checks the old password stops working, the new one logs in, and one audit row is written with no secret data (`70-change-password-endpoint.md`). |
| `PasswordChangeRevokesTokensIT` | On the real app, with real saves: after a password change, an entry ticket from before it is refused (even one from the same second), the new ticket from the answer works, other users' tickets still work, and four "at the same moment" cases: a login with the old password, two password changes, an admin blocking the account, and saving the e-mail setting during a password change (`78-revoke-tokens-on-password-change.md`). |
| `RegisterRequest.java`, `LoginRequest.java` | The forms the website sends to sign up and to log in, with their rules (valid e-mail, password at least 8 characters). |
| `UserResponse.java`, `LoginResponse.java` | What the app answers: the user's details, and after login the entry ticket. |
| `AuthRequestsTest` | Checks the form rules (also a password that is too long in bytes) and that the answer never contains the password. |
| `AuthService.java` | Sign-up (always a student, refuses an email that's taken) and login (checks the password, hands out an entry ticket valid 8 hours). |
| `AuthServiceTest` | Checks sign-up stores a scrambled password, refuses a taken email, and that login gives a correct ticket or the same "wrong email or password" error for every mistake. |
| `AuthFlowIT` | Signs up, logs in and uses the ticket on the real app, like the website will (also "who am I?" with and without a ticket). |
| `UserSeeder.java` | On a laptop, creates 3 test accounts at startup (2 students, 1 admin, password `password`) if there are no users yet. |
| `UserSeederTest` | Checks the 3 accounts are created in an empty table, and nothing happens when users exist. |
| `AdminBootstrap.java` | On AWS, creates the first admin account at startup from the `ADMIN_EMAIL` / `ADMIN_PASSWORD` settings, if that account doesn't exist yet. |
| `AdminBootstrapTest` | Checks the admin is created with a scrambled password, an existing account is left alone, nothing happens when a setting is empty, and a too-short or too-long password stops the app, while exactly 8 characters and exactly 72 bytes are still allowed (`35-mutation-gaps-tests.md`). |

### Backend: login foundations (`04-password-jwt-roles.md`, `05-security-error-json.md`, `06-async-scheduling.md`, `07-user-api.md`, `08-auth-request-records.md`)
| File | What it does |
|---|---|
| `OpenApiConfig.java` | Adds the "Authorize" button to Swagger: paste a login token once, and every test call sends it. It also makes Swagger show the real security: no lock on login/register, "401" and "403" where they apply, and our error format for every error (`30-swagger-check.md`). |
| `SecurityErrorHandler.java` | When the guard refuses someone ("log in first" or "not allowed"), it writes a clear error message with a short code, like every other error in the app. |
| `AuthRateLimiter.java` | The bouncer's notebook: remembers when each visitor last got a password wrong, logged in or registered, and says "go ahead" or "wait N seconds" (10 wrong passwords and 60 logins a minute, 5 sign-ups per 5 minutes). Kept in memory only. |
| `AuthRateLimitFilter.java` | The bouncer at the door of login and register: works out who the visitor is (on AWS from the address CloudFront passes along, but only when the request carries our CloudFront's secret password, 80) and turns them away with a polite "too many attempts" message. |
| `AuthRateLimitProperties.java` | The settings for the bouncer (how many tries, how long, how many visitors to remember, the CloudFront secret to expect), changeable without touching code. |
| `AsyncConfig.java` | Lets the app do work in the background or on a timer (late-return checks, moving bookings after damage). In tests, that work runs immediately. |
| `AsyncConfigTest` | Checks background work is switched on and runs immediately in tests. |
| `AuthRateLimiterTest` | Checks the counting: the 4th try is refused, a login that worked gives its own place back, even correct logins stop at the looser all-logins limit, the longer of two waits is given, the wait is rounded up, login and register count apart, and when the visitor list is full the quietest visitor is forgotten. |
| `AuthRateLimitFilterTest` | Checks the refusal message and `Retry-After`, that successful logins don't count as wrong passwords but every sign-up counts, that only login and register POSTs are counted, that the forwarded address is trusted only in prod and only the last entry of its last line, that it is ignored when the CloudFront secret is missing or wrong (80), and that IPv6 visitors of one network share a count. |
| `AuthRateLimitIT` | Runs the real app: the 11th wrong password or the 6th sign-up gets 429, 60 good logins in a row work and the 61st gets 429, the `ping` page is never limited, and a second visitor is not affected by the first. |
| `ErrorJsonTest` | Checks that wrong input (a missing field, broken data, a page that doesn't exist) still gets an error with its short code (`12-error-codes-fix.md`). |
| `SpaConfig.java` | On AWS, sends the website for every address that isn't a file or the API, so reloading a page like "My reservations" works (`19-dockerfile.md`). |
| `SpaFrontendTest` | Checks that the website and its pages load without a login, that a real file is sent as it is, and that a missing file or an API path doesn't get the website by mistake. |
| `SpaConfigTest` | Checks the website rule on its own, without starting the app: a real file comes back as it is, a page gets the website, and with no website build a page is simply "not found" (`35-mutation-gaps-tests.md`). |
| `SecurityPassIT` | The security check-up: a student can't see or cancel another student's booking (it looks "not found"), can't book or report in someone else's name, can't open any admin page, and error messages never show program internals (`25-security-pass-tests.md`). |
| `DemoFlowIT` | The whole demo as one test: sign up, add two identical items, book, double-book (refused), report damage, the booking moves to the other item. If something breaks, it says which step, whose part, and where to look (`34-demo-flow-test.md`). |
| `OpenApiDocsIT` | Reads the Swagger page of the running app and checks every endpoint has a description, the right lock and the 401/403 answers (`30-swagger-check.md`). |

### Backend: AWS adapters (`23-s3-ses-adapters.md`)
| File | What it does |
|---|---|
| `AwsConfig.java` | On AWS only: creates the connections to S3 (photos) and SES (e-mails). No keys: the AWS server lends its permissions. |
| `S3StorageService.java` | On AWS, saves incident photos in a private S3 bucket instead of a folder (same checks as on a laptop). |
| `SesNotificationService.java` | On AWS, saves each notification to the bell inbox (`93-ses-inbox-save.md`), pushes it live to the user's open tabs (`60-ses-live-push.md`), and hands the e-mail off to `SesEmailSender` (`104-ses-nonblocking-inbox-and-live.md`) so slow e-mails never delay the bell or pop-up. |
| `SesEmailSender.java` | On AWS, checks whether the user wants e-mails and sends the real SES e-mail on the dedicated `campus-ses-` background pool; a failed e-mail is logged and never affects the inbox, live pop-up, or booking change (`104-ses-nonblocking-inbox-and-live.md`). |
| `S3StorageServiceTest`, `SesNotificationServiceTest` | Check what we ask S3 and SES to do, without connecting to AWS. |
| `ProdProfileStartupTest` | Starts the whole app in AWS mode, so a missing piece shows up in CI instead of on the server. |

### Frontend: pickup pass pages (`52-pickup-pass-pages.md`)
| File | What it does |
|---|---|
| `api/pickupPass.ts` | The two calls to the server (get my code, check a code) and a reader for the future QR text. |
| `PickupPassPage.tsx` | The student's page: the 6-digit code, a countdown ring, and a new code by itself when it runs out. |
| `ReservationsDeskParts.tsx` | The small window where the admin verifies a student (either typing the 6-digit code for one row, or scanning/typing any student's ID + code from the top-bar "Scan student pass" button), plus the green check next to the name (`52-pickup-pass-pages.md`, `71-desk-scan-any-pass.md`). |

### Frontend: pickup pass QR (`58-pickup-pass-qr.md`, `71-desk-scan-any-pass.md`)
| File | What it does |
|---|---|
| `ScanPassPanel.tsx` | The camera view inside the Verify window: reads a student's pickup pass QR (either restricted to one row's student or accepting any student from the top bar), ignores non-pass QRs, and tells the admin in plain words how to type the pass when the camera cannot start. |

### Backend: pickup pass (`51-pickup-pass-backend.md`)
| File | What it does |
|---|---|
| `PickupCodes.java` | Works out the 6-digit code for a student at a given half-minute. No storage: only the server works it out (the phone just asks for it), and the same student at the same half-minute always gets the same number. |
| `PickupPassService.java` | Gives the logged-in student their code, and checks a code the admin typed at the desk (writes who was verified into the audit log). |
| `PickupPassController.java` | The student's address (`/api/v1/users/me/pickup-pass`): "show me my code". |
| `AdminPickupPassController.java` | The admin's address (`/api/v1/admin/pickup-pass/verify`): "is this code right for student 12?". Students get "not allowed". |
| `VerifyPickupPassRequest.java`, `PickupPassResponse.java`, `PickupPassVerifiedResponse.java` | The forms: what the desk sends (student + 6 digits), the code the student sees, and "this is Ana Pop". |
| `PickupCodesTest`, `PickupPassServiceTest`, `PickupPassControllerTest`, `AdminPickupPassControllerTest` | Check the code is stable and 6 digits, an old code is refused, a student can't verify, and bad input is refused. |

### `infra/`: AWS as code with Terraform, part 1 (`44-terraform-network.md`)
| File | What it does |
|---|---|
| `infra/bootstrap/main.tf` | Run once, ever: creates the private, encrypted bucket where Terraform keeps its list of what it created. Terraform refuses to delete it. |
| `infra/versions.tf` | Which Terraform and plugin versions we need, the region, and a `campus-hub` label on everything we create (to find it on the bill). |
| `infra/backend.tf` | Tells Terraform to keep its list in that bucket, never in GitHub, and to lock it while someone works on it. |
| `infra/variables.tf` | The few settings you may change: the region and the network's address range. |
| `infra/network.tf` | Our private network on AWS: a public part for the app server and two private parts for the database, with no way to the internet. |
| `infra/security_groups.tf` | The firewall: only CloudFront may reach the app server, only the app server may reach the database, no SSH. |
| `infra/outputs.tf` | The IDs the next steps (the server in W7) need, printed by `terraform output`. |
| `.terraform.lock.hcl` (two) | The exact plugin versions, so every run builds the same thing. |

### `infra/`: AWS as code with Terraform, part 2 (`45-terraform-data.md`)
| File | What it does |
|---|---|
| `infra/rds.tf` | The PostgreSQL 18 database on AWS. Switched off until the first deploy (W7), because it costs money every hour it exists. |
| `infra/storage.tf` | The private bucket for incident photos, the registry for the app's Docker image (last 10 kept), and the app's log folder (7 days). |
| `infra/iam.tf` | The server's permissions: photos in our bucket, sending e-mails, reading its own settings, pulling its image, writing logs. No AWS keys stored anywhere. |
| `infra/ssm.tf` | The app's AWS settings and secrets. The database password, the login-token secret and the CloudFront origin secret (80) are random, made by Terraform, and stored encrypted. |

### `infra/`: AWS as code with Terraform, part 3 (`54-terraform-deploy.md`)
| File | What it does |
|---|---|
| `infra/compute.tf` | The app server (one small EC2 computer, x86) and its fixed public address (Elastic IP). |
| `infra/user-data.sh.tftpl` | What the server does on its first start: install Docker, then pull and run our newest app image. Also leaves a `campus-deploy` command for the later automatic deploys that asks the old container to stop cleanly for up to 30 seconds (`docker stop -t 30`) before replacing it (`69-cloudwatch-alarms-graceful-stop.md`, `75-graceful-shutdown-timeout.md`) and prunes old images (`68-audit-platform-fixes.md`). |
| `infra/cdn.tf` | CloudFront: the secure `https://...cloudfront.net` front door. It passes the login header through, caches nothing, and adds a secret header so the server knows the request came through our front door (80). |
| `infra/ses.tf` | Registers the sender address for the app's e-mails; AWS sends a link to confirm it. |
| `infra/terraform.tfvars.example` | Template for the private file (`terraform.tfvars`, never committed) with the sender and admin e-mail addresses. |
| `infra/ssm.tf`, `variables.tf`, `outputs.tf`, `rds.tf` (changed) | New settings `MAIL_FROM`, `ADMIN_EMAIL`, random `ADMIN_PASSWORD`; the database is on by default; outputs `app_url`, `app_instance_id`, `admin_password`. |

### `infra/`: RDS auto-start alert and CloudWatch operational alarms (`56-rds-auto-start-alert.md`, `69-cloudwatch-alarms-graceful-stop.md`)
| File | What it does |
|---|---|
| `infra/alerts.tf` | An alert mailing list (SNS topic) with one e-mail subscriber, the rule that sends AWS's 7-day RDS auto-restart notice, and 5 free-tier CloudWatch alarms (server health check, server CPU, database low disk space, database CPU, and bursts of app `ERROR` logs) that stay silent while AWS is paused. |
| `infra/variables.tf`, `infra/terraform.tfvars.example` (changed) | New setting `alert_email`, the address that gets the alerts (set in the private `terraform.tfvars`). |

### `infra/`: the automatic deploy (`59-deploy-workflow.md`)
| File | What it does |
|---|---|
| `infra/github-deploy.tf` | Lets GitHub's deploy robot log in to AWS without a stored key, only for runs on `main` of our repository, and only to upload our image and run the deploy command on our server. |
| `infra/outputs.tf` (changed) | Prints the deploy role's address (`github_deploy_role_arn`), which goes into the GitHub variable `AWS_DEPLOY_ROLE_ARN`. |

### Prototype mockup (`10-prototype-mockup.md`)
| File | What it does |
|---|---|
| `docs/prototype/campus-hub-prototype.html` | A clickable preview of the whole app with fake data. Open it by double-clicking; it needs no server. |

### `docs/`: team status
| File | What it does |
|---|---|
| `docs/plan-w4-w6.md` | The detailed plan for weeks 4–6, up to the first milestone (M1, 15 Nov). |
| `docs/whats-left.md` | One list per team member of what is still to do, week by week, until the defense. Since 4 Dec the open items from PRs arrive through the weekly fold of the status notes (`91-status-notes-no-conflicts.md`). |
| `docs/status.md` | What is already on `main`, by module, with the PR numbers: first what landed since 4 Dec, then everything before, one bullet per PR. Was section 7 of `AGENTS.md` until 4 Dec (moved word for word, `91-status-notes-no-conflicts.md`; made readable in `92-status-readable.md`). |
| `docs/status-notes/README.md` | How to write a status note: one new small file per pull request (`Done`, `Left`, `Waits on`), so two pull requests never edit the same line. |
| `scripts/fold-status.py` | My weekly tool: copies every status note into `docs/status.md` and `docs/whats-left.md`, one line per pull request, then deletes the notes. `--dry-run` shows what it would do. |

### `docs/`: AWS architecture (doc `09-aws-architecture.md`)
| File | What it does |
|---|---|
| `docs/diagrams/aws-architecture.drawio` + `.png` | The picture of how the app will run on AWS: one server, a database, HTTPS in front. |
| `docs/adr/001`–`005` | Five short "why we chose this" notes: work locally, one server instead of many parts, where passwords live, how the incident event travels, why the AWS account stays on the free plan. |

### `docs/`: final report chapters, runbook & template blueprint (`31-security-chapter.md`, `74-template-blueprint-report-runbook.md`)
| File | What it does |
|---|---|
| `docs/report/security.md` | My security chapter of the final report (refreshed to 28 Nov): threat model, login/JWT/pickup pass/calendar feed/SSE protections, live `SecurityConfig` rules, deployed AWS controls, tests, and honest known gaps. |
| `docs/report/aws-and-cicd.md` | My AWS & CI/CD chapter of the final report: ADRs 001–005, 3-stage Terraform setup, firewall/IMDSv2/SSM security, 3-stage Docker image, all 4 GitHub Actions workflows (including keyless OIDC `deploy.yml`), and cost control (`74-template-blueprint-report-runbook.md`). |
| `docs/runbook.md` | Copy-pasteable operations guide: pause/resume AWS, deploy or roll back to an older commit, RDS snapshot restore drill, rotate SSM secrets, verify SES sandbox addresses, inspect CloudWatch logs, local/scratch PostgreSQL fallback, and post-grading `terraform destroy` (`74-template-blueprint-report-runbook.md`). |
| `docs/reusable-template-blueprint.md` | Post-defense plan for turning Campus Hub into a domain-agnostic GitHub Template Repository (~70% reusable core vs 3 domain seams, 4-industry mapping table, and 7-step extraction checklist; `74-template-blueprint-report-runbook.md`). |
| `docs/diagrams/jwt-auth-sequence.mmd` | A step-by-step picture of one login and one request, including every way a request can be refused. GitHub draws it from the text. |

### `docs/diagrams/`: UML diagrams (doc `32-component-deployment-diagrams.md`, refreshed in `74-template-blueprint-report-runbook.md` and `82-diagrams-refresh-w11.md`)
| File | What it does |
|---|---|
| `docs/diagrams/component.puml` + `.png` | The map of the program's parts (modules, incl. `project`, `PickupPassService`, `LiveStreams` SSE), the "front door" each one offers, and which part uses which. Also shows the Observer (`AssetDamagedEvent`, `AssetRetiredEvent`, `UserDisabledEvent`) and Strategy patterns. |
| `docs/diagrams/deployment-local.puml` + `.png` | How the app runs on our laptops (browser, Vite, Spring Boot, PostgreSQL) and in GitHub's automatic check. |
| `docs/diagrams/deployment-aws.puml` + `.png` | How the app runs live on AWS (CloudFront, EC2 `t3.small` + Docker, RDS PG 18, S3, SES, SSM, ECR, CloudWatch, SNS RDS alert, GitHub OIDC `deploy.yml`; paused between demos). |
| `docs/diagrams/progress-system-overview.svg` | Bird's-eye sketch of the whole Campus Equipment Hub (pages, modules, database, AWS) color-coded by owner (`63-progress-page.md`). |
| `docs/diagrams/progress-module-ownership.svg` | Sketch of who owns each backend module, shared service, frontend area, and workflow, plus how they connect (`63-progress-page.md`). |
| `docs/diagrams/progress-work-profile.svg` | Sketch of each teammate's mix of work (backend, frontend, tests, docs, cloud/CI) instead of a raw commit leaderboard (`63-progress-page.md`). |
| `docs/diagrams/progress-codebase-loc.svg` | Categorized Lines of Code breakdown across real source layers (showing 2.16× test-to-production ratio, excluding lockfiles, prototypes, and binaries; `65-progress-engineering-stats.md`). |
| `docs/diagrams/progress-testing-pyramid.svg` | Sketch of our 5-layer testing pyramid (unit, web slice, JPA slice, PostgreSQL integration, ArchUnit + on-demand PIT callout) plus the concurrency & locking shield (`65-progress-engineering-stats.md`). |
| `docs/diagrams/progress-engineering-health.svg` | Engineering process & PR health summary: PR sizes, 2.7h median open-to-merge time, PR type mix, and 89% closed issues (`65-progress-engineering-stats.md`). |
| `docs/diagrams/progress-domain-map.svg` | Sketch of all 12 PostgreSQL 18 tables from our Flyway migrations and how they connect across modules (`65-progress-engineering-stats.md`). |
| `docs/diagrams/progress-beyond-crud.svg` | Side-by-side comparison of one-shot CRUD defaults (Red) vs. Campus Hub's real-world engineering (Emerald) with an explicit color key across locking, events, security, architecture, testing, and AWS (`66-beyond-crud-motivation.md`, `67-sketch-color-semantics.md`). |
| `docs/diagrams/progress-lock-hierarchy.svg` | Sketch of the PostgreSQL 18 lock-ordering hierarchy (`BAND 0` and `BAND A`–`D`) paired 1-to-1 by color and `BAND` badge with 6 real concurrency and Spring proxy bugs caught in PRs (`66-beyond-crud-motivation.md`, `67-sketch-color-semantics.md`). |
| `docs/diagrams/README.md` | The list of all diagrams in the folder, one line each. |

### `docs/superpowers/` and `project/`: Projects feature (`38-project-assistant-design.md`, `39-project-engine.md`, `40-project-content.md`, `42-project-reserve-all.md`)
| File | What it does |
|---|---|
| `docs/superpowers/specs/2026-11-09-project-assistant-design.md` | The design of the Projects feature: a student describes a project and gets the equipment, steps, mistakes and a "Reserve all" button. Who builds which part, how search works, which endpoints exist. |
| `docs/superpowers/plans/2026-11-09-project-assistant.md` | The step-by-step plan for the first two code PRs of that feature, with the exact tests to write. |
| `com/campus/project/domain/*` | The shape of a project in memory: Romanian + English texts, difficulty, equipment list, what to bring from home, steps and common mistakes. |
| `ProjectLibrary.java` + `resources/projects/*.json` | Reads the project `.json` files when the server starts and stops startup with the file and field name if anything is missing or mistyped. |
| `ProjectSearch.java` | Matches a student's search in Romanian or English (ignoring diacritics, filler words, and singular/plural endings) and scores each project. |
| `ProjectService.java` | Builds the project list and details, asking Liviu's catalog and Calin's reservation module how many units of each model are free. |
| `ProjectController.java` + `com/campus/project/web/*` | The two endpoints `GET /api/v1/projects` (list/search) and `GET /api/v1/projects/{slug}` (details + availability). |
| `resources/projects/<slug>.json` (10 files) | The ten project guides in Romanian and English: thermometer, line follower robot, parking sensor, ESP32 weather station, LCD clock, PWM with the oscilloscope, multimeter basics, 3D-printed case, STM32 blinky with the debugger, motor on the bench supply. |
| `ShippedProjectsTest` | Checks the real guides: typical searches ("senzor parcare", "weather station", …) find the right project first, and every piece of equipment is a model the catalog knows. |
| `ProjectLibraryTest`, `ProjectSearchTest`, `ProjectServiceTest`, `ProjectControllerTest` | Tests for broken project files, Romanian/English search rules, live availability counts, and the HTTP endpoints. |
| `ProjectReservationService.java` | "Reserve all": picks the first free unit(s) of every model a project needs and books them together through Calin's reservation module, all or nothing. |
| `ReserveProjectRequest`, `ReserveProjectResponse`, `ReservedItem` | What the student sends (start and end of the slot) and what comes back (one bundle id and the list of booked units). |
| `ProjectReservationServiceTest` | Tests that the lowest free units are picked, a busy unit is skipped, a missing model blocks the booking, and the booking always uses the logged-in user. |

### Frontend: Reservations desk (`26-reservations-desk-page.md`, `71-desk-scan-any-pass.md`)
| File | What it does |
|---|---|
| `frontend/src/pages/ReservationsDeskPage.tsx` | The admin's page at the lab counter (`/admin/reservations`): three lists (to pick up today, out now, overdue), real student names shown right away, a top-bar "Scan student pass" button that verifies any student and filters the table and counts to them (with a "Show all students" reset banner), plus "Check out" and "Return" buttons. On a phone each booking is a card. |
| `frontend/src/api/reservationDesk.ts` | The three calls the page makes to Calin's admin reservation endpoints: search (with optional status, `userId`, and date filters), check out, return. |
| `frontend/src/pages/reservationsDeskHelpers.ts` | The small "calculator" functions of the desk page (today's date in Bucharest, times, the 'Student ID' box, the camera error texts), moved out of the page files so they can be tested alone |
| `frontend/src/pages/reservationsDeskHelpers.test.ts` | 25 automatic checks for those functions; each failure message names the rule and the function |

### Frontend: Projects pages (`41-projects-pages.md`, `42-project-reserve-all.md`, `43-project-bundle-banner.md`)
| File | What it does |
|---|---|
| `frontend/src/pages/ProjectsPage.tsx` | The "Projects" page (`/projects`): a search box, the list of matching projects, "Did you mean …?" when two match almost equally, and a RO/EN switch. |
| `frontend/src/pages/ProjectDetailsPage.tsx` | One project (`/projects/:slug`): the lab equipment it needs and how many are free, what to bring from home, the steps, common mistakes, and a card to pick a time slot, check that the whole kit is free then, and book it all with "Reserve all". |
| `frontend/src/pages/ProjectsParts.tsx` | Small pieces both pages share: the difficulty label, the RO/EN switch, the error box. |
| `frontend/src/api/projects.ts` | The calls the pages make to the backend (search, details, "Reserve all"), plus remembering the RO/EN choice. |
| `docs/screenshots/projects-10..14-*.png` | Pictures of "Reserve all": ready to book, the kit in My reservations, the student limit message, and on a phone the "someone was faster" message. |
| `docs/screenshots/projects-15-bundle-banner.png` | The green "Bundle booking confirmed! 2 items…" banner in My reservations right after "Reserve all". |

### `documentation/Necula_Matei/` (my notes)
| File | What it does |
|---|---|
| `README.md` | The index of my notes: what I own, where to start reading, and one row per note with the PR it came with. |

### Not uploaded to GitHub (local only)
| What | Why |
|---|---|
| `backend/build/`, `backend/.gradle/` | Build output and Gradle's cache, recreated on every build. |
| `.idea/` | My IntelliJ settings. |
| `CLAUDE.local.md` | My private notes for Claude, hidden through `.git/info/exclude`. |
| `backend/uploads/` | Photos uploaded while testing locally. |
| `infra/**/.terraform/`, `*.tfplan` | Terraform's plugin downloads and saved plans, recreated on every run. |
| `infra/bootstrap/terraform.tfstate` | The state bucket's own small list. No secrets in it; harmless to lose (`44-terraform-network.md`). |

---

## Part 2: Technical details

### Repository root and `.github/`
| File | Key points |
|---|---|
| `AGENTS.md` | Starts with an override table: the plan PDFs say Maven / Java 21 / H2, the repo uses **Gradle / Java 25 / PostgreSQL 18**. Then: session start checks, the v2 ownership table, the "never" list, workflow, architecture rules, week plan, WAIT-or-go checks (`onmain`/`inmain` shell helpers), cross-module contracts. |
| `README.md` | Top navigation blockquote (`64-wiki-sync-and-readme-nav.md`), "Why This Isn't a Simple CRUD App" summary embedding `progress-beyond-crud.svg` + 6 bulleted engineering dimensions + collapsible 60-second 85-test CLI proof command linking to `PROGRESS.md` §1 and the Wiki (`66-beyond-crud-motivation.md`, `108-post-freeze-docs-refresh.md`), plus quick start and setup instructions. |
| `PROGRESS.md` | Dedicated progress page extracted from `README.md` §7: opens with `§1. Why This Isn't a Simple CRUD App` (`progress-beyond-crud.svg`, `progress-lock-hierarchy.svg`, `#310`/`#312` interleaved-race Mermaid sequence diagram, 8-dimension engineering table, 6 real PR bugs table, 85-test CLI suite table, and 3-minute two-window browser demo; `66-beyond-crud-motivation.md`), followed by the seven earlier `progress-*.svg` visuals (overview/ownership/work-profile plus categorized LOC, testing pyramid, PR/issue health, and 16-table domain map), inline Mermaid diagrams (timeline, weekly pace, REST API per module), and collapsed `<details>` per-member PR tables (refreshed through `64368b95`, `108-post-freeze-docs-refresh.md`). Single source of truth on `main` (auto-synced to the Wiki by `sync-wiki.yml`). Details in `63-progress-page.md`, `65-progress-engineering-stats.md`, `66-beyond-crud-motivation.md`, and `108-post-freeze-docs-refresh.md`. |
| `CODEOWNERS` | One line, `*` = all four of us, so GitHub requests every teammate on every PR (never the author). Since 4 Nov 2026 the `protect-main` ruleset no longer requires a code owner's approval: 1 approval from anyone is enough. Before that, every path had owner + review buddy (Matei ↔ Liviu, Calin ↔ Stefania). |
| `ci.yml` | One job named **`ci`**, which is the exact name the `protect-main` ruleset requires. A `postgres:18` service container with `campus_test`; `SPRING_DATASOURCE_*` env vars point the tests at it. Java 25 (Temurin) + `gradle/actions/setup-gradle@v6`, then `./gradlew build` (incl. 70% JaCoCo service coverage gate `#389`) and the JaCoCo report as an artifact, plus frontend `npm ci`, `npm run lint`, `npm test` (Vitest, `#491`), and `npm run build` (`#303` removed the `hashFiles` skip guards). |
| `docs-check.yml` | Required check **`docs-check`** on `main` (since 10 Nov, `#281`), `pull_request` only (also on `labeled`/`unlabeled`). Diffs `base.sha...head.sha`; if `backend/src/main/` or `frontend/src/` changed, requires a file under `documentation/*/` and a new status note in `docs/status-notes/<Surname_Name>/<branch>.md` with a `Done:` line (until 11 Dec 2026 the legacy `docs/whats-left.md` + `AGENTS.md` edit still passes, `91-status-notes-no-conflicts.md`), else `::error` lines + exit 1. Skipped by the `no-docs` label and for Dependabot. PR data only via `env`, never inlined in the script. |
| `sync-wiki.yml` | Job **`sync-wiki`**, `push` to `main` (`PROGRESS.md`, `docs/diagrams/progress-*.svg`, `.github/workflows/sync-wiki.yml`) and `workflow_dispatch`; `permissions: contents: write`, serialized via `concurrency` (`cancel-in-progress: false`). Checks out main repo + `.wiki` repo, runs Python 3 to rewrite relative images (`raw.githubusercontent.com`) and dir/file links (`tree/main` / `blob/main`) plus prepend the auto-sync banner after `# `, and commits/pushes `Home.md` as `github-actions[bot]` only if `git diff --cached --quiet Home.md` detects a change. Details in `64-wiki-sync-and-readme-nav.md`. |
| `GEMINI.md` / `copilot-instructions.md` | Pointers so Gemini CLI (reads `GEMINI.md`; `@./AGENTS.md` imports the file) and Copilot (reads `.github/copilot-instructions.md`) get the same rules as Claude Code / Codex / Cursor, which read `AGENTS.md` / `CLAUDE.md`. |
| Templates | PR checklist uses `./gradlew build`; the task template's Definition of Done says "works from a fresh database (reset in pgAdmin)". |
| `.gitignore` / `.gitattributes` | Gradle paths (`build/`, `.gradle/`) with an exception for `gradle-wrapper.jar`; Terraform: `infra/**/.terraform/`, `*.tfplan`, `*.tfstate`, `*.tfstate.backup`, `*.tfvars`; `gradlew text eol=lf` so the script runs on Linux/CI even when committed from Windows. |
| `Dockerfile` / `.dockerignore` | 3 stages: `node:24-slim` builds `frontend/dist`; `eclipse-temurin:25-jdk` caches Gradle dependencies, copies `dist` into `src/main/resources/static`, runs `bootJar` (no tests, CI ran them); `eclipse-temurin:25-jre-alpine` installs the OS security updates (`apk upgrade`, `46-docker-os-patches.md`) and runs only `app.jar` as non-root user `app`, `SPRING_PROFILES_ACTIVE=prod`, `HEALTHCHECK` on `/actuator/health`, `-XX:MaxRAMPercentage=75`. `.dockerignore` keeps `.git`, `node_modules`, build output and `.env` files out. Details in `19-dockerfile.md`. |

### `build.gradle`
| Part | What and why |
|---|---|
| Plugins | `java`, `jacoco`, `org.springframework.boot` 4.1.1, `io.spring.dependency-management` (manages library versions), `com.diffplug.spotless` 8.10.4, `info.solidsoft.pitest` 1.19.0 (mutation testing, `33-mutation-testing.md`). |
| `java.toolchain` | `JavaLanguageVersion.of(25)`: compiles with JDK 25 whatever JDK runs Gradle. |
| Dependencies | Boot starters: webmvc, data-jpa, validation, security, oauth2-resource-server (JWT), flyway + `flyway-database-postgresql`, actuator. Plus springdoc **3.1.1** (the line for Boot 4), Lombok (compile only), DevTools (dev only), the PostgreSQL driver (runtime), and the matching `-test` starters. No H2. AWS SDK v2 through its BOM (`platform('software.amazon.awssdk:bom:2.57.0')`) with `s3` + `sesv2` for the prod adapters (`23-s3-ses-adapters.md`). |
| `spotless` | palantir-java-format 2.102.0 + remove unused imports. `build` runs `spotlessCheck`, so unformatted code fails CI; fix with `./gradlew spotlessApply`. |
| `test` task | `systemProperty 'spring.profiles.active', 'test'` makes every test use `application-test.yml`. `finalizedBy jacocoTestReport` writes coverage to `build/reports/jacoco/test/html/`. |
| `pitest` block | On-demand `./gradlew pitest` (not in `build` or CI): PIT 1.30.1 + `pitest-junit5-plugin` 1.2.3, `addJUnitPlatformLauncher = false` (use Boot's JUnit 6 launcher), all `com.campus.*` except main class, seeders and pure wiring config, start-up `@Bean` methods of `SecurityConfig` excluded, `*IT`/ArchUnit/start-up tests excluded, one thread per core, HTML + XML report in `build/reports/pitest/`, `test` profile. Details in `33-mutation-testing.md`. |

### `settings.gradle` and the wrapper
- `foojay-resolver-convention` 1.0.0 lets Gradle download a JDK 25 for the toolchain if none is installed. Without it, a laptop with only JDK 21 fails with "Cannot find a Java installation … matching languageVersion=25".
- Wrapper: Gradle 9.8.1. `gradlew` must be committed as **executable (mode 100755)**. IntelliJ generated it from Windows without the bit, and `./gradlew` failed with "Permission denied" until I ran `chmod +x`.

### Configuration files
| File | Setting | Why |
|---|---|---|
| `application.yml` | `profiles.default: dev` | "default", not "active": prod (and tests) can switch profile without editing the file. |
| | `jpa.open-in-view: false` | No lazy loading in controllers; entities are mapped to DTOs inside the service transaction. |
| | `hibernate.ddl-auto: validate` | Only Flyway creates tables; Hibernate checks the entities match and stops the app if not. |
| | no `mvc.problemdetails.enabled` (removed in `12-error-codes-fix.md`) | Turning it on adds Boot's own error handler, which answers MVC errors before Liviu's `GlobalExceptionHandler` and drops our `code`. Liviu's handler already writes RFC 9457 `ProblemDetail` JSON. |
| | `management…include: health,info` | Only the health check is exposed (the AWS load balancer uses it). |
| | `spring.task.execution` (`thread-name-prefix: campus-async-`, `pool.core-size: 2`) | The `@Async` pool Boot creates: small, and named so log lines show which ran in the background. |
| | `app.messaging.sqs.enabled: false` | Stretch-goal switch: false = Calin's local event listener triggers reassignment, true = my SQS bridge. Never both. |
| `application-dev.yml` | `url: ${DB_URL:jdbc:postgresql://localhost:5432/campus}` (+ `DB_USERNAME`, `DB_PASSWORD`, default `campus`) | Works with zero setup on every laptop; anyone with a different setup overrides it in their run configuration, never in git. |
| `application-prod.yml` | `spring.lifecycle.timeout-per-shutdown-phase: 10s` (75); `${DB_URL}`, `${JWT_SECRET}`, `${PHOTO_BUCKET}`, `${APP_PUBLIC_URL}` (85)…; `${SQS_QUEUE_URL:}`; `origin-verify-secret: ${ORIGIN_VERIFY_SECRET:}` (80) | All secrets come from AWS. The `:` gives an empty default for optional values (SQS is a stretch goal). |
| `application-test.yml` | `campus_test` database | Tests never touch dev data. CI overrides the URL with env vars. |
| | `spring.test.database.replace: none` | `@DataJpaTest` would otherwise look for an embedded database (we have none) and fail. |
| Migration | `V2026_10_21_1500__platform_init.sql` → `SELECT 1;` | Starts `flyway_schema_history`. Name = `V` + timestamp + `__` + module + description, so two people never pick the same version. |
| Migration | `V2026_10_21_1528__user_create_users.sql` | `users` table: `email` UNIQUE (stored lowercase), `password_hash`, `full_name`, `role VARCHAR(32)`, `enabled`, `created_at TIMESTAMP`. First in the FK order. Details in `03-user-entity.md`. |
| Migration | `V2026_11_30_0100__user_add_token_version.sql` | `ALTER TABLE users ADD COLUMN token_version INTEGER NOT NULL DEFAULT 0`. Raised by every password change; a token counts only while its `ver` claim equals it (missing claim = 0). Details in `78-revoke-tokens-on-password-change.md`. |

### Code
| File | Key points |
|---|---|
| `SecurityConfig` | One `SecurityFilterChain`. **Stateless** (no session) and **CSRF off**: CSRF abuses cookies the browser sends automatically, and our API uses no cookies, only the `Authorization: Bearer` header. Matchers are checked top to bottom, **first match wins**: `/api/v1/auth/**`, health and Swagger are public, `/error` is public (otherwise a 404 would show as 401), then `/api/v1/admin/**` → `hasRole("ADMIN")` (must stay above the `/api/v1/**` rule), `GET /api/v1/calendar/*` → `permitAll()` (Calin's secret-token `.ics` feed, `53-calendar-feed-security-rule.md`), `/api/v1/**` → any valid JWT, other `/api/**` and `/actuator/**` → `denyAll()`, then `GET /**` → `permitAll()` (the React build, ADR-002), anything else → `denyAll()`. `bearerTokenResolver` returns `null` on `/api/v1/auth/**` and `/api/v1/calendar/**`, so an old token can't make login/register or the public calendar feed fail with 401 (#116, `20-auth-ignores-old-token.md`, `53-calendar-feed-security-rule.md`). `JwtDecoder` and `JwtEncoder` share one HS256 key from `app.jwt.secret` (≥ 32 bytes); defining the decoder also stops Boot from creating a default user with a random password. Since #117 the converter (`activeUserFromToken`) looks the user up through `UserApi.findActiveRole` on every request: missing or disabled → 401, role from the database with the `ROLE_` prefix (`ObjectProvider`, so `@WebMvcTest` slices without `UserApi` still start; `22-token-account-check.md`). Since `78-revoke-tokens-on-password-change.md` it calls `UserApi.findActiveRoleForTokenVersion(sub, ver)` instead (also 401 for a token whose `ver` claim is not the user's current `token_version`; `tokenVersion(jwt)`: missing = 0, `Integer` or `Long` in `int` range counts, anything else = 401, so 2^32 is no longer read as 0). `PasswordEncoder` = delegating encoder (`{bcrypt}` hashes). 401/403 go to `SecurityErrorHandler` (wired on both the resource server and `exceptionHandling`). |
| `SecurityErrorHandler` | Implements `AuthenticationEntryPoint` (401 `UNAUTHORIZED`), `AccessDeniedHandler` (403 `FORBIDDEN`) and `RequestRejectedHandler` (400 `REQUEST_REJECTED` for URLs the firewall blocks; a `@Bean` in `SecurityConfig`, because Spring finds it by type, `21-firewall-error-json.md`), writing `ProblemDetail`-shaped JSON (`application/problem+json`) with Boot's Jackson 3 `JsonMapper`. Needed because filter errors never reach Liviu's `@RestControllerAdvice`. Created with `new` in `SecurityConfig`, so `@WebMvcTest` + `@Import(SecurityConfig.class)` still works. |
| `AuthRateLimiter` | `@Component`, `Map<String, ArrayDeque<Instant>>` keyed `"login <client>"` (failed logins), `"login-all <client>"` (every login), the same two for `"password-change"` (since 78), `"register <client>"`, all methods `synchronized`, shared `Clock`. Sliding window: drop attempts at or before `now - window`, refuse when the deque holds the max, else add. Blocked attempts are not stored. `Retry-After` = seconds until the oldest counted attempt leaves, rounded up, min 1. `tryPasswordCheck(endpoint, client)` (was `tryLogin` before 78) / `tryRegister` return `Attempt(waitSeconds, time)`. Login and password change: `tryPasswordCheck` checks both limits (login's numbers), counts in both up front only if neither is full (parallel guesses can't all pass), else returns the longer wait; `passwordCheckSucceeded(endpoint, client, time)` (was `loginSucceeded`) removes exactly that time from the failed deque when the password wasn't wrong (`-all` keeps it). Cap `max-tracked-clients` (entries, up to 5 per client): access-ordered `LinkedHashMap` + `removeEldestEntry` drops the least recently seen entry |
| `AuthRateLimitFilter` | `OncePerRequestFilter`, deliberately not a `@Component`; `SecurityConfig` adds it before `BearerTokenAuthenticationFilter` when the limiter and properties beans exist. Matches `POST /api/v1/auth/login`, `/register` and (since `78-revoke-tokens-on-password-change.md`) `PUT /api/v1/users/me/password` (`endpointOf`), per client IP, not per user, so a token thief can't use up the owner's budget. Client = last entry of the last `X-Forwarded-For` line (`getHeaders`) if `trust-forwarded-for` (prod) and `fromOurCloudFront` (blank `origin-verify-secret`, or one `X-Origin-Verify` line equal to it via `MessageDigest.isEqual`, 80), else `getRemoteAddr()`; IPv6 reduced to its /64 (`InetAddress.ofLiteral`, no DNS), unparsable → `"invalid"`. 429 via `SecurityErrorHandler.writeTooManyRequests` (logged at DEBUG); after the chain, an answer other than the wrong-password status (401 on login, 400 on a password change) calls `passwordCheckSucceeded(endpoint, client, attempt.time())` |
| `AuthRateLimitProperties` | `@ConfigurationProperties("app.auth.rate-limit")`: `enabled`, `max-login-attempts` 10, `max-login-requests` 60, `login-window` 1m, `max-register-attempts` 5, `register-window` 5m (both windows `@DurationMin(seconds = 1)`), `max-tracked-clients` 10000, `trust-forwarded-for` (prod true), `origin-verify-secret` (blank; prod `ORIGIN_VERIFY_SECRET`, 80) |
| `AsyncConfig` | `@EnableAsync` + `@EnableScheduling` (both off by default). A `@Profile("test")` `SyncTaskExecutor` bean makes `@Async` run on the caller's thread in tests, and replaces Boot's pool there. |
| `SpaConfig` | `WebMvcConfigurer` registering `/**` → `classpath:/static/` (replaces Boot's default handler for that pattern) with a `PathResourceResolver` subclass: existing file → the file; path starting `api/` or containing a dot → `null` (404); else `index.html` if present. Resource handlers run only after no controller matched. In dev `static/` is empty, so it changes nothing. Details in `19-dockerfile.md`. |
| `AwsConfig` | `@Profile("prod")`: `S3Client` and `SesV2Client` with `Region.of(app.aws-region)` and the SDK's default credentials chain (EC2 instance role; looked up on the first call, so the context starts without AWS). |
| `S3StorageService` | `@Profile("prod") StorageService`: Liviu's `StorageValidation` (type, 5 MB, magic bytes, key pattern), `PutObjectRequest` with the content type into `app.storage.photo-bucket`, `getObjectAsBytes` → `ByteArrayResource`, `NoSuchKeyException` → 404 `PHOTO_NOT_FOUND`, `deleteObject` (S3 is already a no-op for missing keys). |
| `SesNotificationService` | `@Profile("prod") NotificationService`: runs directly on the caller thread (no `@Async`, matching Liviu's `LoggingNotificationService`) to save the bell inbox row via `NotificationInboxService.save` (`REQUIRES_NEW`, own try/catch; `93-ses-inbox-save.md`), push whole-second `LiveEvent` via `LiveStreams.send` (`@Async` on `campus-async-`, own try/catch; `60-ses-live-push.md`, `68-audit-platform-fixes.md`), and hand off e-mail delivery to `SesEmailSender.sendIfOptedIn` (`104-ses-nonblocking-inbox-and-live.md`). |
| `SesEmailSender` | Package-private `@Component @Profile("prod")` split out of `SesNotificationService` (`104-ses-nonblocking-inbox-and-live.md`): `@Async(AsyncConfig.MAIL_EXECUTOR)` `sendIfOptedIn` runs on the 8-thread `campus-ses-` pool, checks `UserApi.wantsEmailNotifications`, resolves `UserApi.getById(id).email()`, and sends the UTF-8 `SendEmailRequest` from `app.mail.from`; `RuntimeException` is caught and logged so a failed mail never propagates. |
| `OpenApiConfig` | `@SecurityScheme(name = "bearerAuth", type = HTTP, scheme = "bearer", bearerFormat = "JWT")` + `@OpenAPIDefinition(security = @SecurityRequirement(name = "bearerAuth"))`, so the scheme applies to every endpoint and teammates don't annotate controllers. `OpenApiCustomizer` bean: `security: []` on `/api/v1/auth/**`, `putIfAbsent` 401 on the rest and 403 on `/api/v1/admin/**`, every 4xx/5xx body = hand-written `ProblemDetail` schema (springdoc otherwise copies the success type onto error codes), responses sorted by code (`30-swagger-check.md`). |
| `AuthController` | `GET /api/v1/auth/ping` returns the record `PingResponse("pong")`, which Spring turns into `{"message":"pong"}`. `POST /register` (`@ResponseStatus(CREATED)`) and `POST /login` take `@Valid @RequestBody` records and only call `AuthService`. Public through the `/api/v1/auth/**` rule. |
| `AuthService` | `register`: `existsByEmailIgnoreCase` → `409 EMAIL_TAKEN`, BCrypt hash, role always `STUDENT`, `saveAndFlush` inside a try so a simultaneous duplicate (UNIQUE column) also becomes 409. `login`: `findByEmailIgnoreCase` → `filter(isEnabled)` → `filter(passwordEncoder.matches)` → else `401 INVALID_CREDENTIALS` (same error for every case). Token: `JwtClaimsSet` with `sub` (id), `email`, `roles`, `ver` (token version, since `78-revoke-tokens-on-password-change.md`; public `loginResponse(User)` shared with `UserService.changePassword`), `iat`/`exp` from the shared `Clock` + `app.jwt.expiration` (8 h, bound as `Duration`), signed with the HS256 `JwtEncoder`. Details in `13-auth-register-login.md`. |
| `UserSeeder` | `@Component @Profile("dev") @Order(1)` `CommandLineRunner`: if `count() == 0`, `saveAll` student1 (id 1), student2 (id 2), admin (id 3), password `password` (one BCrypt hash), `created_at` from the `Clock`. Order 1 so Liviu's (2) and Calin's (3) seeders find users. Details in `14-user-seeder.md`. |
| `AdminBootstrap` | `@Component @Profile("prod")` `CommandLineRunner`, values from `app.admin.email` / `app.admin.password` (`@Value`, constructor). Blank → log + skip; `existsByEmailIgnoreCase` → skip (never resets a password or promotes a student); password < 8 chars or > 72 UTF-8 bytes → `IllegalStateException` (app doesn't start); else `save` one `ADMIN` with a BCrypt hash, `created_at` from the `Clock`. Logs the email, never the password. Details in `18-prod-admin-bootstrap.md`. |
| `Role` | In `user.api`, not `domain`: the shared `UserSummary` exposes it, and other modules may import only `api`. Saved as text (`@Enumerated(STRING)`); SecurityConfig adds `ROLE_` for `hasRole("ADMIN")`. |
| `UserDisabledEvent` | Public `user.api` record `(Long userId, Long adminId)`, published on disable (added by Stefania in #302 for #229); listeners run AFTER_COMMIT, not `@Async`. Javadoc fixed in `61-user-disabled-event-javadoc.md`. |
| `User` | Entity: `@Getter`, protected no-args constructor for Hibernate, one public constructor that lowercases + trims the email and takes `createdAt` from the caller (`LocalDateTime.now(clock)`) and cuts it to whole seconds (#134, `24-user-created-at-seconds.md`), plus `changePassword(encodedPasswordHash)` (`70-change-password-endpoint.md`), which also raises `tokenVersion` by 1 (`78-revoke-tokens-on-password-change.md`). No generic setters. |
| `UserRepository` | `findByEmailIgnoreCase` (login), `existsByEmailIgnoreCase` (register → `409 EMAIL_TAKEN`).. `findActiveRoleById`: scalar JPQL query `select u.role ... where id and enabled = true`, used by `findActiveRole` so it never returns a cached User (`57-active-role-fresh-read.md`). `findActiveAccountById`: same lookup as a constructor expression `select new ...ActiveAccount(u.role, u.tokenVersion)`, one query per request for `findActiveRoleForTokenVersion`; `findPasswordHashById`: `select u.passwordHash` (plain value) so `changePassword` runs BCrypt with no lock; `findByIdForUpdate`: `@Lock(PESSIMISTIC_WRITE)` (PostgreSQL `FOR NO KEY UPDATE`) for every write to a user row, `changePassword` and `updateMySettings` (`78-revoke-tokens-on-password-change.md`). |
| `ActiveAccount` | Record `(Role role, int tokenVersion)` in `user.repository`, the result of `findActiveAccountById`; internal to the user module (`78-revoke-tokens-on-password-change.md`). |
| `RegisterRequest` / `LoginRequest` | Records with Jakarta validation (contract §3): register = `@Email` ≤ 255, password 8–72, name ≤ 100, no `role` field (always `STUDENT`); login = only `@NotBlank` (same 401 for every wrong input). |
| `ChangePasswordRequest` | Record for `PUT /api/v1/users/me/password`: `@NotBlank currentPassword` (no `@Size`, so >72-byte wrong inputs become 401 in `UserService`, not 400), `@NotBlank @Size(min = 8, max = 72) newPassword`, and `@JsonIgnore @AssertTrue isNewPasswordWithinBcryptLimit()` (72 UTF-8 bytes). Never trims either password (`70-change-password-endpoint.md`). |
| `UserResponse` / `LoginResponse` | `UserResponse(id, email, fullName, role, createdAt)` + `public static from(User)`, called inside the service transaction. `LoginResponse(accessToken, expiresIn, user)`, `expiresIn` in seconds. |
| `UserApi` / `UserSummary` | The agreed facade implemented by `UserService`: `getById(id)` (throws `NotFoundException` `USER_NOT_FOUND`), `exists(id)`, `findActiveRole(id)`, `findActiveRoleForTokenVersion(id, ver)` (`78-revoke-tokens-on-password-change.md`), and `wantsEmailNotifications(id)` (`79-email-notification-settings.md`). Together with `Role` and `UserDisabledEvent`, these are the only user types other modules may import. |
| `UserService` | `@Service` implementing `UserApi`, so other modules get it when they inject `UserApi`. `getById` maps `User` → `UserSummary` inside a `@Transactional(readOnly = true)` method (open-in-view is off) and throws `NotFoundException("USER_NOT_FOUND", …)`; `exists` = `existsById`. Details in `11-user-service.md`. `me()` (not on `UserApi`, only for the controller) takes the id from the injected `CurrentUser` and returns a `UserResponse`, else `USER_NOT_FOUND` (`17-users-me.md`). `changePassword(ChangePasswordRequest)` (`@Transactional`) reads the user by `CurrentUser.id()`, checks `fitsBcrypt` + `passwordEncoder.matches` **before** checking password reuse (`409 PASSWORD_UNCHANGED`) to prevent a guessing oracle, encodes and stores the new hash via `user.changePassword(...)`, and records `USER_PASSWORD_CHANGED` via Liviu's `AuditService` in the same transaction (`70-change-password-endpoint.md`). Since `78-revoke-tokens-on-password-change.md`: `changePassword` (no `@Transactional`) reads only the hash and runs both BCrypt checks with no transaction or lock, then a `TransactionTemplate` locks the row with `findByIdForUpdate` (bug fix for a lost update against Stefania's disable), answers `401 UNAUTHORIZED` if the account was disabled meanwhile and `400 INVALID_CURRENT_PASSWORD` if the hash changed since the check, raises the token version and returns a `LoginResponse` (fresh token via `AuthService.loginResponse`); `findActiveRoleForTokenVersion(id, ver)` reads `findActiveAccountById` and keeps the role only if the versions are equal; `updateMySettings` (#416) now loads the row with the same `findByIdForUpdate` (bug fix: its full-row `UPDATE` wrote back a stale password hash, token version, `enabled` and role over a change committed meanwhile). |
| `UserController` | `GET /api/v1/users/me` → `userService.me()` (no parameters: id only from the token) and `PUT /api/v1/users/me/password` (200 + `LoginResponse` since `78-revoke-tokens-on-password-change.md`, before 204, `@Valid @RequestBody ChangePasswordRequest` → `userService.changePassword(request)`, OpenAPI 204/400/401/409 responses; `70-change-password-endpoint.md`). Both are protected by `/api/v1/**` (401 without a token). |
| `package-info.java` | One per module (`catalog`, `common`, `config`, `incident`, `messaging`, `notification`, `reassignment`, `reservation`, `storage`, `user`): purpose, **v2 owner** (for example `common` = Liviu for error/paging/audit, Calin for time, Stefania for security), sub-packages, and which modules it may and may not depend on. |

### Frontend: pickup pass pages (`52-pickup-pass-pages.md`)
| File | What it does |
|---|---|
| `api/pickupPass.ts` | `fetchPickupPass`, `verifyPickupPass` (`apiFetch`), `parseQrText` (regex `^campus-pickup:1:(\d+):(\d{6})$`). |
| `PickupPassPage.tsx` | Fetch per `reloadToken`; 1 s interval over a ref; refetch at 0 and on `visibilitychange`; cleanup of timer, listener and late answers. |
| `ReservationsDeskParts.tsx` | `VerifyStudentDialog` (`Modal`, optional `userId` and `studentName`: row-level starts in `type` mode, top-bar kiosk starts in `scan` mode and adds a numeric `Student ID` input + `Verify` submit button in `type` mode; `PinInput` strips whitespace, `submitting` ref prevents double submits, mode-aware `PICKUP_CODE_INVALID` text and focus restoration) and `VerifiedMark`. Details in `52-pickup-pass-pages.md` and `71-desk-scan-any-pass.md`. |

### Frontend: pickup pass QR (`58-pickup-pass-qr.md`, `71-desk-scan-any-pass.md`)
| File | What it does |
|---|---|
| `ScanPassPanel.tsx` | `Scanner` (`@yudiel/react-qr-scanner`, `formats=['qr_code']`, `paused` while verifying), optional `userId` (enforced on row verify, open to any valid positive safe-integer `userId` on top-bar scan), `onScan({ userId, code })`, `lastSent` dedupe key `userId:code`, `cameraMessage(error, anyStudent)`, and `prepareZXingModule` with `locateFile` pointing at the bundled `zxing_reader.wasm` (`?url`). |

### Backend: pickup pass (`51-pickup-pass-backend.md`)
| File | What it does |
|---|---|
| `PickupCodes` | Package-private, no Spring: `code(userId, step)` = HMAC-SHA256 over `"pickup-v1|userId|step"`, first 4 bytes as a non-negative int, `% 1_000_000`, zero-padded. Also `timeStep`, `validForSeconds`, `qrText`. A new `Mac` per call (not thread-safe). |
| `PickupPassService` | `@Service`; key from `app.jwt.secret`; "now" from the shared `Clock`. `verify` is `@Transactional`: enabled-user lookup, current and previous step compared with `MessageDigest.isEqual`, one `PICKUP_CODE_INVALID` (409) for every failure, audit row on success. |
| `PickupPassController` / `AdminPickupPassController` | `GET /api/v1/users/me/pickup-pass` (any token) and `POST /api/v1/admin/pickup-pass/verify` (`/api/v1/admin/**` rule gives 403 to students). Records only, no entity. |
| `VerifyPickupPassRequest` | `@NotNull Long userId`, `@NotNull @Pattern("\d{6}") String code`: the pattern also protects the service from a `null` code. |
| Tests | `PickupCodesTest` (9), `PickupPassServiceTest` (12, fixed `Clock`), `PickupPassControllerTest` (3) and `AdminPickupPassControllerTest` (7) with `@WebMvcTest` + `@Import(SecurityConfig.class)` + `jwt()`. |

### Prototype mockup
| File | Key points |
|---|---|
| `campus-hub-prototype.html` | One file, plain HTML/CSS/JS, no libraries. In-memory fake data from `seed()`, clock fixed at Mon 2 Nov 2026 09:15. Every click goes through `api()`, which logs the REST call from `docs/api-contract.md` and shows errors as ProblemDetail with a `code`. Booking checks follow Calin's order; the engine tries `SameModelStrategy` then `SameCategoryStrategy`, else force-cancels. Rule numbers sit in `RULES` (🟡 in `docs/decisions.md` §5). Details in `10-prototype-mockup.md`. |

### `docs/adr/` and the AWS diagram
| File | Key points |
|---|---|
| `aws-architecture.drawio` | CloudFront → EC2 `t3.small` (Docker, API + React build) → RDS PostgreSQL 18 in private subnets; S3, SES, SSM Parameter Store, ECR, CloudWatch Logs; deploy from GitHub Actions through ECR + SSM Run Command. No ECS, ALB or NAT |
| ADRs | Format: Status, Context, Decision, Why, Consequences (+ Alternatives). Each one has a matching row in `docs/decisions.md` §4. Details in `09-aws-architecture.md` |

### `infra/` (Terraform)
| File | Key points |
|---|---|
| `bootstrap/main.tf` | Own `terraform` + `provider` blocks (region written out), **local** state. `random_id` (4 bytes) → `aws_s3_bucket` `campus-hub-tfstate-<hex>` with `prevent_destroy`, versioning, SSE `AES256`, all four public-access blocks. Output `state_bucket` → paste into `backend.tf`. Details in `44-terraform-network.md` |
| `versions.tf` | `required_version >= 1.10` (S3-native locking), `aws ~> 6.72`, `random ~> 3.9` (locked: 6.72.0, 3.9.1); provider `region = var.aws_region`, `default_tags` `Project`/`ManagedBy` |
| `backend.tf` | `backend "s3"`: bucket `campus-hub-tfstate-099cd54b` (from bootstrap), key `campus-hub/terraform.tfstate`, `eu-central-1`, `encrypt`, `use_lockfile` (no DynamoDB). Backend blocks can't read variables, so values are literal |
| `network.tf` | `aws_vpc` `10.0.0.0/16` with DNS support + hostnames (RDS host name); IGW; public subnet `cidrsubnet(…, 8, 1)` in AZ[0], `map_public_ip_on_launch`, route `0.0.0.0/0` → IGW; DB subnets `count = 2`, `cidrsubnet(…, 8, 11 + i)` in AZ[0]/AZ[1], route table with only the implicit `local` route. No NAT gateway (ADR-002) |
| `security_groups.tf` | `campus-hub-app`: ingress 8080 from managed prefix list `com.amazonaws.global.cloudfront.origin-facing` (weighs 55 of 60 rules), egress 443 to `0.0.0.0/0`, egress 5432 to the DB group. `campus-hub-db`: ingress 5432 from the app group (by group id, not IP), no egress. One `aws_vpc_security_group_{ingress,egress}_rule` resource per rule |
| `outputs.tf` | VPC, public subnet, DB subnets and both security group IDs for W7; part 2 adds `photo_bucket`, `ecr_repository_url`, `app_instance_profile`, `db_endpoint` (null while the DB is off) |
| `variables.tf` | `aws_region`, `vpc_cidr`; part 2 adds `db_enabled` (bool, default `false`) |
| `rds.tf` | `aws_db_subnet_group` on `aws_subnet.db[*]`; `aws_db_instance` with `count = var.db_enabled ? 1 : 0`: `postgres` `"18"`, `db.t4g.micro`, 20 GB `gp3`, encrypted, `db_name`/`username` `campus`, password from `random_password.db`, DB security group, not public, single-AZ, backups 1 day, `deletion_protection = false`, `skip_final_snapshot = true`, `apply_immediately`. Switching `db_enabled` off deletes the data. Details in `45-terraform-data.md` |
| `storage.tf` | `random_id` suffix; photo bucket `campus-hub-photos-<hex>` (public access blocked, SSE `AES256`, `force_destroy`); ECR `campus-hub` (`IMMUTABLE` tags = commit SHAs, `scan_on_push`, `force_delete`) + lifecycle "keep 10" (`imageCountMoreThan`, `tagStatus any`); log group `/campus-hub/app`, 7 days |
| `iam.tf` | Role `campus-hub-app` (trust: `ec2.amazonaws.com`) + instance profile; managed `AmazonSSMManagedInstanceCore` + `AmazonEC2ContainerRegistryReadOnly`; inline: `s3:Put/Get/DeleteObject` on `bucket/*`, `s3:ListBucket` on the bucket (404 not 403, #177), `ses:SendEmail` on `*`, `ssm:GetParameter(s)(ByPath)` on `parameter/campus/*` (account from `aws_caller_identity`), `logs:CreateLogStream/PutLogEvents` on the log group |
| `ssm.tf` | `random_password` db (32) + jwt (64), both `special = false`; `/campus/DB_PASSWORD`, `/campus/JWT_SECRET` (SecureString, `aws/ssm` key), `/campus/DB_USERNAME`, `/campus/AWS_REGION`, `/campus/PHOTO_BUCKET`, `/campus/DB_URL` (only with `db_enabled`). Names = the env vars of `application-prod.yml`. Not yet: `MAIL_FROM` (required before the first deploy), `ADMIN_EMAIL`/`ADMIN_PASSWORD` (optional). `random_password.origin_verify` (64) → `/campus/ORIGIN_VERIFY_SECRET` SecureString, no output (80) |
| `compute.tf` | AMI from SSM `/aws/service/ami-amazon-linux-latest/al2023-ami-kernel-default-x86_64`; `aws_instance.app` `t3.small` in the public subnet, app security group + instance profile, encrypted 20 GB `gp3`, IMDSv2 required + hop limit 2, `user_data` via `templatefile`, `user_data_replace_on_change`, `ignore_changes = [ami]`; `aws_eip.app`. Details in `54-terraform-deploy.md` `depends_on` also lists `aws_ssm_parameter.origin_verify_secret` (80) |
| `user-data.sh.tftpl` | Root, first boot: installs Docker; writes `/usr/local/bin/campus-deploy [tag]` (newest ECR tag by default, ECR login, pull, `/campus/*` SSM params to root-only `/etc/campus.env`, `docker stop -t 30` graceful shutdown (#387, `75-graceful-shutdown-timeout.md`) before `docker rm -f` so Spring Boot and the `#366` `campus-ses-` 10 s drain finish cleanly, `docker run` with `awslogs`, `--memory 1536m`, port 8080, and `docker image prune -f`). Details in `54-terraform-deploy.md`, `68-audit-platform-fixes.md`, `69-cloudwatch-alarms-graceful-stop.md` |
| `cdn.tf` | Cache policy (`Authorization` in key, TTL 0/0/1, all query strings, no cookies); `Managed-AllViewerExceptHostHeader`; distribution `PriceClass_100`, origin `aws_eip.app.public_dns` over HTTP 8080 with `custom_header` `X-Origin-Verify` = `random_password.origin_verify.result` (sensitive, 80), `redirect-to-https`, default certificate |
| `ses.tf` | `aws_sesv2_email_identity.sender` from `var.mail_from` |
| `terraform.tfvars.example` | `mail_from`, `admin_email` placeholders (+ `alert_email`, `56-rds-auto-start-alert.md`); copy to the gitignored `terraform.tfvars` |
| `alerts.tf` | `aws_sns_topic.alerts`; `aws_sns_topic_policy` (own account + `events.rds.amazonaws.com` + `cloudwatch.amazonaws.com`, both scoped with `aws:SourceAccount`); `aws_sns_topic_subscription` protocol `email` (confirm link clicked once); `aws_db_event_subscription.rds` (`db-instance`, category `notification`, RDS-EVENT-0154, `count = var.db_enabled ? 1 : 0`); plus 5 free-tier `aws_cloudwatch_metric_alarm`s (`ec2_status`, `ec2_cpu`, `rds_storage`, `rds_cpu`, `app_errors`) and `aws_cloudwatch_log_metric_filter.app_errors` (`CampusHub/App` `ErrorCount`, `default_value = "0"`), all with `treat_missing_data = "notBreaching"`. Details in `56-rds-auto-start-alert.md`, `69-cloudwatch-alarms-graceful-stop.md` |

### `docs/report/`, runbook, template blueprint & JWT diagram
| File | Key points |
|---|---|
| `docs/report/security.md` | 9 sections (refreshed to `main` `545e334`, 28 Nov 2026): STRIDE threat table, authentication (BCrypt + 72-byte UTF-8 guard, HS256 JWT, scalar `findActiveRoleById` #312, rotating pickup pass #283/#318, 256-bit calendar feed token #295/#300, SSE auth #317/#344), embedded Mermaid sequence diagram, 10-rule `SecurityConfig` RBAC table (29 `/api/v1/admin/**` route mappings, 21 tests in `SecurityConfigTest`), ProblemDetail error handling, live AWS secrets/OIDC/IMDSv2/CloudFront controls, test matrix + bug table, and honest §9 limitations + Future Work link to `docs/reusable-template-blueprint.md`. Details in `31-security-chapter.md` and `74-template-blueprint-report-runbook.md` |
| `docs/report/aws-and-cicd.md` | 7 sections verified against `main` `545e334`: ADR-001..005 table, 3-stage Terraform IaC (`#249`, `#250`, `#304`) + RDS auto-start alert (`#309`) + GitHub OIDC (`#320`), VPC/SG/IMDSv2/CloudFront/SSM/IAM tables, 3-stage CVE-patched `Dockerfile` (`#114`, `#252`) + `SpaConfig` + thread-pool isolation (`#347`, `#366`), 4 GitHub Actions workflows (`ci.yml`, `docs-check.yml`, `deploy.yml`, `sync-wiki.yml`), live verification & cost breakdown, and Future Work link to `docs/reusable-template-blueprint.md`. Details in `74-template-blueprint-report-runbook.md` |
| `docs/runbook.md` | 10-section operational runbook verified against `infra/*.tf` and `deploy.yml`: resource quick reference, pause/resume order, `gh workflow run deploy` & SSM `campus-deploy <sha>` rollback, non-destructive RDS snapshot restore drill, Terraform & emergency SSM secret rotation, SES sandbox email verification, CloudWatch `/campus-hub/app` + SSM Session Manager diagnostics, standard & scratch PostgreSQL 18 local fallback, and post-grading `terraform destroy`. Details in `74-template-blueprint-report-runbook.md` |
| `docs/reusable-template-blueprint.md` | Post-defense architecture blueprint: rationale for keeping campus naming through `v1.0.0`, layer split (~70% domain-agnostic core vs 3 swappable domain seams in `catalog/`, `reservation/`, `reassignment/`+`project/`), 4-industry domain mapping table (Hospital Medical Devices, Film/AV Studio Gear, University Fleet/Vehicles, Coworking/Study Rooms), and 7-step (~3–5 day) extraction checklist (`@ConfigurationProperties("app.booking")` + `GET /api/v1/config`, centralized frontend labels, `locations`/`substitute_group`, `Role.MEMBER`, `app.projects.enabled`, `docker-compose.yml`, parameterized `infra/variables.tf`). Linked from `PROGRESS.md` §11 and `README.md` top nav. Details in `74-template-blueprint-report-runbook.md` |
| `jwt-auth-sequence.mmd` | Mermaid `sequenceDiagram`, same style as `reassignment-sequence.mmd`: login (`/auth/**` ignores the header, BCrypt, HS256 signing, `INVALID_CREDENTIALS`), then a request through the filter chain → `JwtDecoder` → `activeUserFromToken` → `UserApi.findActiveRole` → URL rules → controller/service → `CurrentUser` → ownership check. Branches: no/invalid/expired token 401, disabled/deleted user or bad `sub` 401, student on admin path 403, someone else's reservation 404. Parsed without errors by `mermaid.parse()` |

### `docs/diagrams/` (UML)
| File | Key points |
|---|---|
| `component.puml` | PlantUML component diagram refreshed to `main` `545e334`: modules as `<<module>>` components (incl. `project` `#140`, `PickupPassService` `#283`, `LiveStreams` SSE `#317`/`#332`/`#340`), `api` facades as provided interfaces, dashed arrows verified from exact cross-module imports, 3 Observer `<<event>>` interfaces (`AssetDamagedEvent`, `AssetRetiredEvent`, `UserDisabledEvent`), Strategy + `MaintenanceImpactSimulator` note, and legend with 28 ArchUnit rules. Details in `32-component-deployment-diagrams.md` and `74-template-blueprint-report-runbook.md` |
| `deployment-local.puml` | PlantUML deployment diagram: laptop `<<device>>` with browser → Vite :5173 (proxy `/api`) → Spring Boot :8080 (`dev`, `LocalStorageService` → `uploads/`, `LoggingNotificationService`) → PostgreSQL 18 :5432 (`campus`, `campus_test`); GitHub Actions `ci` job + `postgres:18` service container |
| `deployment-aws.puml` | Live AWS prod (refreshed to 28 Nov 2026; paused between demos): CloudFront :443 (HSTS, `Authorization` pass-through, 30 s read timeout) → EC2 `t3.small` :8080 (IMDSv2 hop=2, Docker `--memory 1536m`, JRE 25 Alpine + `apk upgrade`, non-root `USER app`, `prod`) → RDS PG 18 :5432 (`sslmode=require`); S3, SES (`campus-ses-`), SSM `/campus/*` + Run Command, ECR (immutable SHA, keep 10), CloudWatch `/campus-hub/app` (7 d), SNS `campus-hub-alerts` (`RDS-EVENT-0154`, `#309`), and GitHub Actions OIDC `deploy.yml` (`#320`). Details in `32-component-deployment-diagrams.md` and `74-template-blueprint-report-runbook.md` |
| Render | `java -jar plantuml-1.2026.9.jar -tpng docs/diagrams/<file>.puml` from the repo root (Graphviz needed); details in `32-component-deployment-diagrams.md` |
| `progress-system-overview.svg`, `progress-module-ownership.svg`, `progress-work-profile.svg` | Hand-crafted pure-SVG sketches (no `<foreignObject>`, explicit `#fafbfc` light canvas for GitHub light+dark mode safety) embedded in `PROGRESS.md`: end-to-end system overview, module/frontend ownership map, and per-member role mix. Details in `63-progress-page.md` |
| `progress-codebase-loc.svg`, `progress-testing-pyramid.svg`, `progress-engineering-health.svg`, `progress-domain-map.svg` | Four pure-SVG engineering sketches (`#fafbfc` light canvas, no `<foreignObject>`) embedded in `PROGRESS.md` and auto-synced to the Wiki by `sync-wiki.yml`: `git ls-files` categorized LOC breakdown (2.16× backend test-to-prod ratio, lockfiles/Gradle wrapper/prototypes/PNGs excluded), 5-layer testing pyramid + concurrency shield, PR/issue health (2.7h median open-to-merge time, 89% closed issues), and the 12-table PostgreSQL 18 Flyway domain map. Details in `65-progress-engineering-stats.md` |
| `progress-beyond-crud.svg`, `progress-lock-hierarchy.svg` | Two pure-SVG motivation and concurrency sketches (`#fafbfc` light canvas, no `<foreignObject>`) embedded in `PROGRESS.md` §1 (and `progress-beyond-crud.svg` in `README.md`), auto-synced to the Wiki by `sync-wiki.yml`: 6-row side-by-side comparison of one-shot CRUD defaults (Red) vs. Campus Hub systems engineering (Emerald) with a header color key (`1200×740`), and the PostgreSQL 18 lock-ordering hierarchy (`1200×714`, neutral Slate chrome + 5-dot legend, `BAND 0` and `BAND A`–`D` across 10 `FOR UPDATE` queries, 2 advisory namespaces, and 5 `@Version` entities) mapped 1-to-1 by color and `BAND` badge (`0 → A → B → B → C → D`) to 6 real concurrency/proxy bugs proved in PRs. Details in `66-beyond-crud-motivation.md` and `67-sketch-color-semantics.md` |

### `docs/superpowers/` and `com/campus/project/` (Projects feature)
| File | Key points |
|---|---|
| `specs/2026-11-09-project-assistant-design.md` | Module `com.campus.project` (domain/service/web, no `api`, no tables). JSON in `resources/projects/`, validated at startup (unknown fields, both languages, unique slug, one row per model, ≤ 5 units). Search: NFD + strip marks, stop words, +3 exact / +2 prefix ≥ 5 / +1 title word, ambiguity gap 1. `GET /api/v1/projects`, `GET /api/v1/projects/{slug}` (availability via `CatalogApi.findAvailableByModel` + `ReservationApi.isAssetFree`), `POST …/reserve` via Calin's `bookBundle` (later). Details in `38-project-assistant-design.md` |
| `plans/2026-11-09-project-assistant.md` | 6 tasks for PR 1 + PR 2, interfaces per task, test names, review focus |
| `ProjectLibrary` | `@Component`, loads `classpath*:projects/*.json` via `PathMatchingResourcePatternResolver` + `getInputStream()` (works inside `bootJar`) and Jackson 3 `JsonMapper` with `DeserializationFeature.FAIL_ON_UNKNOWN_PROPERTIES`. Validates slug `[a-z0-9-]+`, unique slugs, non-blank RO/EN texts, non-empty keywords/components/steps/mistakes, unique models per project, and `sum(quantity) <= 5` (Calin's bundle cap). Details in `39-project-engine.md` |
| `ProjectSearch` | Pure Java: `normalize` (`Locale.ROOT` + NFD + strip `\p{M}+`), `tokens` (split `[^\p{L}\p{N}]+`, len ≥ 2, RO/EN stop words removed, distinct), scores each project (`EXACT = 3`, `PREFIX = 2` at `MIN_PREFIX = 5`, `TITLE = 1`), ranks by score desc then EN title asc, sets `ambiguous = true` when top two hits are within `AMBIGUITY_GAP = 1`. Details in `39-project-engine.md` |
| `ProjectService` | `@Service`, `@Transactional(readOnly = true)` on `search` and `details`. `details` checks half-slot and `end <= start` (`400 VALIDATION_FAILED`), counts operational units via `CatalogApi.findAvailableByModel(model, null)` and free units in slot via `ReservationApi.isAssetFree(id, start, end, null)` |
| `ProjectController` | `GET /api/v1/projects?q=&lang=` (`@Size(max = 200)` on `q`) and `GET /api/v1/projects/{slug}?lang=&start=&end=`; protected by `/api/v1/**` in `SecurityConfig` |
| `resources/projects/*.json` | 10 projects, one file each, slug = file name: `thermometer`, `oscilloscope-pwm`, `multimeter-basics` (#236), `line-follower-robot`, `parking-sensor`, `esp32-weather-station`, `lcd-digital-clock`, `printed-enclosure`, `stm32-blinky-debugger`, `bench-motor-test` (doc 40). Only spec §5.3 models, ≤ 5 units each, 5–6 steps, 4 mistakes |
| `ShippedProjectsTest` | 18 parameterized queries (RO + EN, the 3 old projects too) must rank their slug first; `componentsUseOnlyAgreedModels` checks every model against the §5.3 list. Fails with the ranking (`slug=score`) so you know which keywords to change. Details in `40-project-content.md` |
| `ProjectLibraryTest`, `ProjectSearchTest`, `ProjectServiceTest`, `ProjectControllerTest` | 10 invalid JSON fixture directories + classpath loader & field validation tests (17), 17 bilingual search rule tests, 11 Mockito service tests, and 7 `@WebMvcTest` + `@Import(SecurityConfig.class)` slice tests |
| `ProjectReservationService` | `@Service`, intentionally non-`@Transactional` `reserve(slug, start, end)`: 404 `PROJECT_NOT_FOUND` / 400 `VALIDATION_FAILED` (shared `ProjectService.findProject` / `requireEndAfterStart`), per component in file order `findAvailableByModel(model, null)` sorted by id + `isAssetFree` + `limit(quantity)` (advisory reads in short read-only transactions), short → 409 `PROJECT_COMPONENT_UNAVAILABLE`, then `ReservationApi.bookBundle(currentUser.id(), ids, start, end)` opens its own `@Transactional` with a fresh L1 cache (it locks, re-checks fresh status, and commits all-or-nothing; its errors pass through). Details in `42-project-reserve-all.md`, `102-project-reserve-fresh-read.md` |
| `ReserveProjectRequest` / `ReserveProjectResponse` / `ReservedItem` | `POST /api/v1/projects/{slug}/reserve` (201): `@NotNull` `start`/`end` with `@JsonFormat(lenient = FALSE)` so `Z`/offsets → 400 `MALFORMED_REQUEST` (as #233); response `{ bundleId, start, end, items[{assetId, assetName, model}] }` |
| `ProjectReservationServiceTest` (+ 6 reserve tests in `ProjectControllerTest`) | 9 Mockito tests (lowest id, quantity 2, busy skipped, short → 409 naming the model, model missing from catalog, `bookBundle` error unchanged, user from `CurrentUser`, 404, end = start → 400) and 6 slice tests (201 shape, 400 missing `end`, 400 `Z` offset, 401, 404, 409) |

### Frontend: Reservations desk
| File | Key points |
|---|---|
| `ReservationsDeskPage.tsx` | Tabs = one status each (`CONFIRMED` / `CHECKED_OUT` / `OVERDUE`); only "To pick up" sends `date` (default: today in Europe/Bucharest via `Intl.DateTimeFormat('en-CA', …)`). One effect loads the open tab (`ignore` flag against stale answers, `loading` ends in `finally` only for the latest request), a second one loads the tab counts with `size=1`. Asset names come from Liviu's `GET /api/v1/assets/{id}` (via Calin's `fetchAssetSummary`) and student names from Stefania's `GET /api/v1/admin/users/{id}` (`fetchAdminUser`), fetched in parallel and cached per id (`requestedAssetIds` / `requestedUserIds` refs, with failure retry). `VerifyDialogTarget` supports top-bar `{ kind: 'any' }` (kiosk scan + `filteredStudent` teal banner, `userId` filter on both list and counts, `reloadToken` bump on re-scan) and row `{ kind: 'student', userId }`. Buttons call check-out / return, then reload; 409s show the text from `errorMessages.ts` with "Could not … reservation #id" as title. `<PagedTable>` on desktop, a local `PhoneList` (same columns, one card per booking) below 48em. Details in `26-reservations-desk-page.md` and `71-desk-scan-any-pass.md`. |
| `reservationDesk.ts` | `searchReservations({ status, userId, date, page, size })` → `GET /api/v1/admin/reservations` (`sortDir=asc`, optional `userId` added in `71-desk-scan-any-pass.md`), `checkOutReservation(id)` → `POST …/{id}/check-out`, `returnReservation(id)` → `POST …/{id}/return`. Types (`Reservation`, `ReservationStatus`) imported from Calin's `src/api/reservations.ts`, not copied. |
| `reservationsDeskHelpers.ts` | Pure helpers moved out of `ReservationsDeskPage.tsx`, `ReservationsDeskParts.tsx`, `ScanPassPanel.tsx` with the same behaviour: `todayInBucharest(now = new Date())`, `timeOf`, `dayOf`, `defaultContactSubject`, `searchFor` (+ `Tab`, `TAB_STATUS`), `parsePositiveUserId`, `cameraMessage` (type-only import of `IScannerError`) |
| `reservationsDeskHelpers.test.ts` | Vitest, one rule per test, fixed `Date` instants; `searchReservations` is mocked with `vi.mock` to read the query `searchFor` builds |

### Frontend: Projects pages
| File | Key points |
|---|---|
| `ProjectsPage.tsx` | `useDebouncedCallback(changeQuery, 300)`; Enter = `cancel()` + search. `changeQuery`/`changeLang` return early when the (trimmed) value is unchanged, so `loading` is only set when the effect will run (#133/#196). One effect on `[query, lang]` with an `ignore` flag; `loading` ends in `finally`. Chips for the top 2 when `ambiguous`; hours/items columns `visibleFrom="sm"`. Details in `41-projects-pages.md` |
| `ProjectDetailsPage.tsx` | Local slot helpers follow Calin's booking rules (Mon–Fri, 08:00–20:00, 30-min steps, ≤ 4 h, ≤ 14 days, start in the future) with his exported `nowInBucharest()`. State: `selectedSlot` (selects), `slotToCheck` (sent; a new object per click reloads), `checkedSlot` (what the numbers are for), `kitReservable` (both equal + `project.reservable`). "Reserve all" (`reserveAll`): enabled only when `kitReservable` and not loading, `loading={reserving}` stops a double submit, POSTs `selectedSlot`; 201 → `navigate('/reservations', { state: { bookedBundleId, bundleItemCount } })` so Calin's banner in My reservations shows (`43-project-bundle-banner.md`); 409 → error in the card + reload the numbers (`setSlotToCheck({...slot})`); `reserving` reset in `finally`. Details in `42-project-reserve-all.md` |
| `ProjectsParts.tsx` | `DifficultyBadge` (label `overflow: visible` so columns don't cut it), `LangSwitch` (`SegmentedControl`), `ProjectErrorAlert` (local `PROJECT_*` text, else Stefania's `ErrorAlert`) |
| `projects.ts` | `searchProjects(q, lang)` → `GET /api/v1/projects`, `fetchProject(slug, lang, slot?)` → `GET /api/v1/projects/{slug}`; types mirror `com.campus.project.web`; `loadProjectLang`/`saveProjectLang` (key `campus.projects.lang`, try/catch, default `ro`); `projectErrorMessage`; `reserveProject(slug, slot)` → `POST /api/v1/projects/{slug}/reserve` + `PROJECT_COMPONENT_UNAVAILABLE` text |

### Tests
| Test | What it proves |
|---|---|
| `CampusHubApplicationTests` | `@SpringBootTest`: the whole app starts, connects to PostgreSQL and runs Flyway. |
| `SecurityConfigTest` | `@SpringBootTest` + MockMvc: health and Swagger return 200; a made-up probe path (`/api/v1/_security-probe`, so teammates' real endpoints can't change the result) without a token, or with a fake one, returns 401 with `code = UNAUTHORIZED` JSON. `@Transactional`; each token belongs to a real user saved by the test (rolled back). With real tokens signed by our `JwtEncoder`: a disabled or deleted user gets 401, a token claiming ADMIN for a student gets 403; a student gets 403 (`code = FORBIDDEN`) on `/api/v1/admin/_security-probe`, an admin gets through (404), any token gets 403 on other `/api` paths and on a `POST` outside the API; a broken token on `/api/v1/auth/ping` is ignored (200); `GET /api/v1/calendar/<43 chars>.ics` without a token or with a broken `Authorization` header gets through security (404 until mapped), while `POST` on the same path gets 401 (`53-calendar-feed-security-rule.md`); `/api/v1/auth/ping;x=1` (blocked by the firewall) → 400 `REQUEST_REJECTED` JSON. Also checks BCrypt hashes and the Swagger `bearerAuth` scheme. |
| `SecurityPassIT` | `@SpringBootTest` + MockMvc + `@Transactional` (rolled back), real users and login tokens, asset + booking created through Liviu's and Calin's REST endpoints: student B gets 404 `RESERVATION_NOT_FOUND` on A's reservation (`GET`, `cancel`), same as for a missing id; B's `/me` lists are empty; `userId` / `reportedById` in the body are ignored. Every `/api/v1/admin/**` mapping read from `RequestMappingHandlerMapping` (16 on `main`) → student 403 `FORBIDDEN`, no token 401 `UNAUTHORIZED`. 9 error cases + a test-only endpoint throwing a `DataIntegrityViolationException` → ProblemDetail with `code`, no stack trace, class name or SQL. |
| `DemoFlowIT` | `@SpringBootTest` + MockMvc, **not** `@Transactional` (Calin's `AFTER_COMMIT` listener needs a real commit; `@AfterAll` deletes the run's rows with `JdbcTemplate`). 10 `@Order`ed steps in one `PER_CLASS` instance: register + login → admin (inserted with SQL) creates category, lab room, 2 assets of one model → book A 201 → same slot 409 `RESERVATION_CONFLICT` → `/reservations/me` → `POST /incidents` (`HIGH`) 201 → asset A `UNDER_MAINTENANCE` → book A 409 `ASSET_NOT_BOOKABLE` → booking on B, `originalAssetId` A, `CONFIRMED` → `/admin/reassignments` entry `REASSIGNED`, `SameModelStrategy`. Each message names the step, owner and class + the response body; a failed step makes the later ones skip (`assumeTrue`). Booking day = next weekday from the app `Clock`. |
| `OpenApiDocsIT` | `@SpringBootTest` + MockMvc: `GET /v3/api-docs`, Jackson 3 tree, `SoftAssertions` over every operation: non-blank summary; auth paths `security: []`, others inherit `bearerAuth` and list 401; admin paths list 403; every 4xx/5xx references `ProblemDetail`; no `*/*` success media type. 93 failures with the old config. |
| `ErrorJsonTest` | `@SpringBootTest` + MockMvc with a test-only `@RestController` (`@Import`, since `main` has no `@Valid` endpoint yet) and `jwt()` from spring-security-test as the token: blank field → 400 `VALIDATION_FAILED` + `errors[].field`; broken JSON → 400 `MALFORMED_REQUEST`; unknown path → 404 `NOT_FOUND`. All three failed before the fix. |
| `SpaFrontendTest` | `@SpringBootTest` + MockMvc with `test/resources/static/index.html` as a stand-in build: `/` forwards to `index.html` (Boot's welcome page; MockMvc doesn't follow forwards), `/reservations` and `/admin/incidents` return it without a token, `/assets/index-old.js` → 404, an unknown `/api/v1` path → 401 JSON, not HTML; `GET /index.html` → 200 with the file itself (`35-mutation-gaps-tests.md`). |
| `SpaConfigTest` | Plain unit test of `SpaConfig.IndexHtmlFallback.getResource` (no Spring), with a `@TempDir` as the `static/` location: an existing `assets/app-123.js` comes back itself, `catalog` gets `index.html`, and with an empty folder `catalog` gives `null` (= 404). Needed because PIT reuses `SpaFrontendTest`'s Spring context and its resource cache, so mutants of this class survived there (`35-mutation-gaps-tests.md`). |
| `S3StorageServiceTest` | Mockito `S3Client`: store captures bucket, generated key and content type; a fake PNG and a traversal key never reach S3; load returns the bytes, a missing key is `PHOTO_NOT_FOUND`; delete sends the exact request. |
| `SesNotificationServiceTest` | Mockito `SesV2Client` + `UserApi` + `LiveStreams` + `NotificationInboxService`: the captured request has the user's address, sender, subject and body; an `SesV2Exception` doesn't propagate; inbox save goes before live push and mail, even on opt-out or failure (`60-ses-live-push.md`, `93-ses-inbox-save.md`); and only `SesEmailSender.sendIfOptedIn` carries `@Async(AsyncConfig.MAIL_EXECUTOR)` (`104-ses-nonblocking-inbox-and-live.md`). |
| `ProdProfileStartupTest` | `@SpringBootTest` + `@ActiveProfiles("prod")` with stand-ins for the env variables: the context starts, `StorageService` / `NotificationService` are the S3 / SES versions (#115), `sesEmailSender` is an AOP proxy (`104-ses-nonblocking-inbox-and-live.md`), and saturating `campus-ses-` does not block `campus-async-` (`68-audit-platform-fixes.md`). |
| `AsyncConfigTest` | `@SpringBootTest` with a test-only `@Async` bean: it is a proxy (async on) and runs on the test thread (sync executor). Its value is read through a method, because fields of a Spring proxy stay empty. |
| `AuthRateLimiterTest` | Mockito-free unit test with a movable `Clock`: window slides, blocked tries don't extend the wait, `Retry-After` rounding, separate login/register/clients, `loginSucceeded` gives back its own time (not the newest), all-logins limit stops successful logins, longer of two waits wins, parallel logins counted while in flight, full map drops the least recently seen client and lets the newcomer in (since 78 through `tryPasswordCheck("login", …)`) |
| `AuthRateLimitFilterTest` | `MockHttpServletRequest` + real limiter: 429 `ProblemDetail` + `Retry-After`, successful logins don't count as failures, every register counts, only the two POSTs counted, disabled passes everything, `X-Forwarded-For` ignored unless trusted, only the last entry of the last line used (a second line can't disguise the client), with a configured secret: matching `X-Origin-Verify` → last entry, missing/wrong/one-character-off → `getRemoteAddr()` and still limited (not 403), the secret on any of several lines counts but only fake lines don't, blank or `null` secret → as #388, secret without `trust-forwarded-for` → `getRemoteAddr()` (80), IPv6 /64 grouping; since 78: wrong current passwords on `PUT /users/me/password` limited with their own count, successful changes only hit the all-attempts cap |
| `AuthRateLimitIT` | `@SpringBootTest` + MockMvc sharing the cached context (no `@TestPropertySource`); `@BeforeEach`/`@AfterEach` switch the properties bean on and off; real limits: 11th failed login and 6th register get 429, 60 successful logins 200 and the 61st 429, `GET /auth/ping` still allowed, second IP not blocked; since 78 the 11th wrong current password on `PUT /users/me/password` gets 429 |
| `AuthRequestsTest` | Plain unit test (no Spring, `Validation.buildDefaultValidatorFactory()`): the record rules and the `UserResponse` mapper. |
| `AuthControllerTest` | `@WebMvcTest(AuthController.class)` starts only the web layer (fast, no database). It doesn't load our `@Configuration` classes, so `@Import(SecurityConfig.class)` is needed; without it Spring's default security would answer 401. Teammates copy this pair of annotations for their controller tests. `AuthService` is a `@MockitoBean`; tests: ping, register 201 (no `passwordHash` in the JSON), bad email + short password → 400 `VALIDATION_FAILED` with 2 field errors, login 200, wrong password → 401 `INVALID_CREDENTIALS`. |
| `UserControllerTest` | `@WebMvcTest(UserController.class)` + `@Import(SecurityConfig.class)`, `UserService` as `@MockitoBean` (11 tests): with `jwt()` `GET /api/v1/users/me` → 200 and body equals mocked `UserResponse`, without token → 401 `UNAUTHORIZED` (`35-mutation-gaps-tests.md`); for `PUT /api/v1/users/me/password`: 200 valid with the fresh `LoginResponse` body (78; before 204), spaces preserved, 401 without token, 400 blank/short/>72-byte `newPassword`, 200 exact 72-byte `newPassword`, and service 400 `INVALID_CURRENT_PASSWORD` / 409 `PASSWORD_UNCHANGED` propagation (`70-change-password-endpoint.md`). |
| `UserServiceTest` | Plain Mockito (`@ExtendWith(MockitoExtension.class)`, no Spring, 14 tests): `getById` / `USER_NOT_FOUND`, `exists`, `me()` with mocked `CurrentUser`, `findActiveRole` (`57-active-role-fresh-read.md`), and 7 `changePassword` tests (happy path + `USER_PASSWORD_CHANGED` audit, wrong current password, >72-byte and exact 72-byte `currentPassword`, same-password `409 PASSWORD_UNCHANGED`, oracle-safe check order where wrong current == new returns `401`, and missing user `404`; `70-change-password-endpoint.md`). The id is set with `ReflectionTestUtils` because only the database sets it. Since `78-revoke-tokens-on-password-change.md` (20 tests) `AuthService` is mocked too and a real `TransactionTemplate` on a mocked manager runs the locked part; the `changePassword` tests stub `findPasswordHashById` (+ `findByIdForUpdate` when the check passes) and check version 0 → 1 and the returned token, a wrong password never takes the lock, plus `findActiveRoleForTokenVersion` tests (equal version → role, older or newer → empty, disabled user → empty), `changePasswordRefusesAnAccountDisabledBeforeTheLock` (401, version and hash unchanged) and `changePasswordRefusesWhenTheHashChangedBeforeTheLock` (400). The e-mail settings tests (#416) stub `findByIdForUpdate`, and `updatingSettingsLocksTheRowLikeEveryOtherWrite` checks the save never uses the unlocked `findById` (27 tests in all). |
| `FindActiveRoleFreshReadIT` | `@SpringBootTest` on PostgreSQL: loads a user in a transaction, disables it in a `REQUIRES_NEW` transaction that commits, then `findActiveRole` in the first one must be empty. Fails with the old `findById` version, passes with the scalar query (`57-active-role-fresh-read.md`). Deletes its user at the end. |
| `AuthServiceTest` | Mockito, only `UserRepository` mocked; the real BCrypt encoder and a real `NimbusJwtEncoder` with a test key. The token is decoded with a `JwtTimestampValidator` on the fixed clock, so claims and expiry are checked exactly. 7 tests: register OK / taken / race, login OK / wrong password / unknown email / disabled. Since `78-revoke-tokens-on-password-change.md` (10 tests in all): `ver` = 0 in the claims test and `loginSignsTheTokenVersionOfTheRowItChecked`. |
| `AuthFlowIT` | `@SpringBootTest` + MockMvc + `@Transactional` (rolled back): register → login → token gets 404 on an unknown `/api/v1` path (past security) and 403 on `/api/v1/admin/**`; a second register with other capitals → 409 `EMAIL_TAKEN`; `GET /api/v1/users/me` with the token → 200 (own email, `STUDENT`, no `passwordHash`), without → 401 `UNAUTHORIZED`; login while an expired token is still sent → 200. |
| `ChangePasswordIT` | `@SpringBootTest` + MockMvc + `@Transactional` on `campus_test` (4 tests): real register + login + `PUT /api/v1/users/me/password` (200 since 78, before 204; old login → 401 `INVALID_CREDENTIALS`, new login → 200 + JWT, 1 `USER_PASSWORD_CHANGED` audit row with no password/`{bcrypt}` leak); wrong current password → 400 `INVALID_CURRENT_PASSWORD`, old login still works, 0 audit rows; reused password → 409 `PASSWORD_UNCHANGED`, 0 audit rows; >72-byte `currentPassword` → 400 `INVALID_CURRENT_PASSWORD`, 0 audit rows (`70-change-password-endpoint.md`). |
| `PasswordChangeRevokesTokensIT` | `config/`, `@SpringBootTest` + MockMvc on `campus_test`, **not** `@Transactional` (real commits, random e-mails, `@AfterEach` deletes users + audit rows), 11 tests: `ver` 2^32 or a string → 401; the login token that sent the change → 401 `UNAUTHORIZED`, the returned token → 200; a `ver: 0` token issued after the change → 401; no `ver` → 200 before, 401 after; new login → 200; a classmate's token → 200; and the races, made deterministic by a separate JDBC connection holding the row `FOR UPDATE` until `pg_blocking_pids` shows the requests queued: racing old-password login's token → 401 after the commit, two concurrent changes → one 200 + one 400 `INVALID_CURRENT_PASSWORD` (hash changed under the lock), admin disable during a change → stays disabled and no usable token, change that waited for a disable → 401, settings `PATCH` waiting while the password changes → version stays 1, old token and old password 401 (`78-revoke-tokens-on-password-change.md`). |
| `UserSeederTest` | Mockito: `count() = 0` → `saveAll` captured (`ArgumentCaptor`), emails + roles in order, all hashes match `password`; `count() = 3` → `saveAll` never called. |
| `AdminBootstrapTest` | Mockito, real BCrypt encoder: missing → one `ADMIN` saved, email lowercased + trimmed, hash ≠ password and matches it; existing email → no `save`; blank email or password → no repository call; `"short"` → `IllegalStateException`, no `save`; exactly 8 characters and `"ă" × 36` (72 bytes) are saved; `"a" + "ă" × 36` (37 characters, 73 bytes) → `IllegalStateException` (`35-mutation-gaps-tests.md`). |
| `UserRepositoryTest` | `@DataJpaTest`: Flyway + JPA only, on `campus_test`, rolled back after each test. Finds a user with different capitals; a duplicate email with other capitals throws `DataIntegrityViolationException` (`saveAndFlush` forces the INSERT inside the test). Saving a user with nanoseconds, then reading it back after `entityManager.clear()`, gives the same whole-second `createdAt` (#134). |

Result: `./gradlew build` → BUILD SUCCESSFUL, 32 tests (6 after #13, +2 for users, +9 from Liviu's #22, +12 for login foundations, +3 for `UserService`), locally on PostgreSQL 18.

## Demo flow, security tests, coverage gate (`73-demo-flow-security-jacoco.md`)

| File | What it does |
|---|---|
| `backend/src/test/java/com/campus/DemoFlowIT.java` | Now 13 steps: adds incident photo upload + identical view (11), pickup pass + desk verify + wrong code 409 (12), desk check-out + return (13). Step 13 moves the booking's times to the `Clock`'s now in the table because check-out only works from 15 min before to 30 min after the start. |
| `backend/src/test/java/com/campus/config/SecurityConfigTest.java` | New `expiredTokenIsRejectedWithProblemDetail`: signed token, `exp` 1 h in the past, 401 `UNAUTHORIZED` problem+json. |
| `backend/src/test/java/com/campus/config/SecurityPassIT.java` | New `otherStudentCannotSeeMyIncidentOrItsPhoto`: 404 `INCIDENT_NOT_FOUND` on get, photo get and photo upload. |
| `backend/build.gradle` | `jacocoTestCoverageVerification`: each `com.campus.*.service` package at least 70% lines, run by `check`, so by `build`. |

## AWS demo-data script (`76-demo-data-script.md`)

| File | What it does |
|---|---|
| `infra/scripts/demo-data.sh` | Fills an empty deployment through the admin API: 6 categories, 3 lab rooms, 35 assets (several units per model), 1 demo student. Looks everything up first, so a second run creates nothing; `--dry-run` sends nothing. Settings from `terraform output` / SSM, each overridable by an environment variable. |

## E-mail notification setting (`79-email-notification-settings.md`)

| File | What it does |
|---|---|
| `backend/src/main/resources/db/migration/V2026_11_29_2210__user_add_email_notifications.sql` | Adds `users.email_notifications BOOLEAN NOT NULL DEFAULT TRUE`; existing users keep getting e-mails. |
| `backend/src/main/java/com/campus/user/web/UserSettingsResponse.java` | Response record `{emailNotifications}` of GET and PATCH `/users/me/settings`. |
| `backend/src/main/java/com/campus/user/web/UpdateUserSettingsRequest.java` | PATCH body, `@NotNull Boolean` so a missing field is a 400, not a silent `false`. |

## Deploy role reads its ECR images (`81-deploy-role-ecr-batchgetimage.md`)

| File | What it does |
|---|---|
| `infra/github-deploy.tf` (changed) | The deploy role may also read images of our `campus-hub` repo (`ecr:BatchGetImage`), so `docker push` from the runner's newer Docker no longer ends in 403. |

## W10 operational checks on AWS (`86-w10-ops-results.md`)

| File | What it does |
|---|---|
| `documentation/Necula_Matei/86-w10-ops-results.md` (new) | Results of the 30 Nov checks on AWS: resume, demo data, graceful stop, 429 checks, load smoke test, RDS restore drill, cost check. |
| `docs/runbook.md` (changed) | §5 restore drill fixed (7 min wait, SSM host, exported password, single count query, wait for delete); 60 s wait note after 429 checks. |
| `documentation/Necula_Matei/80-origin-verify-header.md` (changed) | Step 4 notes the 60 s wait before the next login from the same IP. |

## Forgot password (`85-forgot-password.md`)

| File | What it does |
|---|---|
| `backend/src/main/resources/db/migration/V2026_11_30_2025__user_create_password_reset_tokens.sql` | Table `password_reset_tokens`: the SHA-256 of each e-mailed reset token (never the token), its user, expiry, `used_at`; index `(user_id, created_at)`. |
| `backend/src/main/java/com/campus/user/domain/PasswordResetToken.java` | Entity of one reset link; `isUsableAt(now)` = not used and not expired. |
| `backend/src/main/java/com/campus/user/repository/PasswordResetTokenRepository.java` | Usable-link lookup before BCrypt, locked re-read, per-account counts, "end every unused link of this user". |
| `backend/src/main/java/com/campus/user/service/PasswordResetService.java` | `requestReset` (always quiet, caps, new token, event, audit) and `resetPassword` (BCrypt first, then a short locked transaction that sets the password and raises `token_version`). |
| `backend/src/main/java/com/campus/user/service/PasswordResetLinkRequested.java` | Event carrying the e-mail and raw token to the after-commit sender; `toString` hides the token. |
| `backend/src/main/java/com/campus/user/service/PasswordResetLinkSender.java` | After the commit, builds `<app.public-url>/reset-password?token=...` (base URL only from config, checked at startup) and hands it to the mailer; never throws. |
| `backend/src/main/java/com/campus/user/service/PasswordResetMailer.java` | Interface of the reset mail, separate from Liviu's `NotificationService` on purpose. |
| `backend/src/main/java/com/campus/user/service/UserService.java` (changed) | A password change also ends the user's unused reset links. |
| `backend/src/main/java/com/campus/user/service/LoggingPasswordResetMailer.java` | Dev and tests (`!prod`): writes the link to the log. |
| `backend/src/main/java/com/campus/user/service/SesPasswordResetMailer.java` | Prod: sends the link with Amazon SES from `MAIL_FROM` on the `campus-ses-` pool; never logs the link. |
| `backend/src/main/java/com/campus/user/web/PasswordResetController.java` | `POST /api/v1/auth/forgot-password` and `/reset-password`, both `204`. |
| `backend/src/main/java/com/campus/user/web/ForgotPasswordRequest.java`, `ResetPasswordRequest.java` | Request bodies: trimmed e-mail; token + new password with the register rules (8–72 characters, 72 UTF-8 bytes). |
| `backend/src/main/java/com/campus/config/AuthRateLimitFilter.java`, `AuthRateLimiter.java`, `AuthRateLimitProperties.java` (changed) | Also limit forgot (20 / 15 min) and reset (10 / 15 min) per client IP, every attempt counted. |
| `backend/src/main/resources/application.yml`, `application-prod.yml` (changed) | `app.public-url` (local `http://localhost:5173`, prod `APP_PUBLIC_URL`) and the two new limits. |
| `infra/ssm.tf` (changed) | SSM `/campus/APP_PUBLIC_URL` = the CloudFront address, read into the container like every `/campus/*` parameter. |
| `frontend/src/api/passwordReset.ts` | `requestPasswordReset(email)` and `resetPassword(token, newPassword)` through `apiFetch`. |
| `frontend/src/pages/ForgotPasswordPage.tsx` | E-mail form; afterwards always the same "If that e-mail has an account..." text. |
| `frontend/src/pages/ResetPasswordPage.tsx` | Opened by the e-mailed link: reads `?token=` and removes it from the address bar, new password + repeat, success → Sign in. |
| `backend/src/test/java/com/campus/user/service/PasswordResetServiceTest.java`, `PasswordResetLinkSenderTest.java`, `backend/src/test/java/com/campus/user/web/PasswordResetIT.java` | Unit tests of the service and the link sender; end-to-end ITs on PostgreSQL (no enumeration, single use, expiry, old JWT 401, concurrent double reset, mail only after commit). |

## PIT mutation & backend test hardening (`89-matei-pit-and-backend-tests.md`)

| File | What it does |
|---|---|
| `backend/src/test/java/com/campus/user/service/SesPasswordResetMailerTest.java` | Plain Mockito + `OutputCaptureExtension` tests for `SesPasswordResetMailer`: verifies `PasswordResetMailer` implementation, `@Async(AsyncConfig.MAIL_EXECUTOR)`, UTF-8 SES request shape (sender, recipient, reset URL, 30-minute expiry), safe `SesV2Exception` handling, and zero link/token logging. |
| `backend/src/test/java/com/campus/user/web/PasswordResetControllerTest.java` | `@WebMvcTest(PasswordResetController.class)` + `@Import(SecurityConfig.class)`: public 204 empty-body responses, trimmed e-mail delegation, stale Bearer token ignored, Bean Validation (email, 128-char token, exact 72 UTF-8 byte password), and 400 `INVALID_RESET_TOKEN` mapping. |
| `backend/src/test/java/com/campus/user/repository/PasswordResetTokenRepositoryTest.java` | `@DataJpaTest` against real PostgreSQL (`campus_test`): `findUsableUserIdByTokenHash` boundary (`expiresAt == now`), scoped `markUnusedAsUsed`, strict `>` cutoff on `countByUserIdAndCreatedAtAfter`, `findByTokenHashForUpdate` row lock, and `ON DELETE CASCADE` on user deletion. |
| `backend/src/test/java/com/campus/project/ProjectFlowIT.java` | `@SpringBootTest` + `MockMvc` + `@Transactional` (reuses cached context): unauthenticated 401, RO/EN project search, live slot availability via Liviu's `CatalogApi` and Calin's `ReservationApi`, real `POST /api/v1/projects/{slug}/reserve` bundle booking, and 409 `PROJECT_COMPONENT_UNAVAILABLE` for a second student. |
| `backend/src/test/java/com/campus/project/service/ProjectReservationFreshReadIT.java` | `@SpringBootTest` (reuses cached context, no `@Transactional` on the test): asserts via `TransactionAttributeSource` that `ProjectReservationService.reserve` is not `@Transactional`, and verifies `findAvailableByModel` → concurrent `RETIRED` commit → `ReservationApi.bookBundle` rejects with 409 `ASSET_NOT_BOOKABLE` instead of reading a stale Hibernate L1 cache hit (`102-project-reserve-fresh-read.md`). |
| `backend/src/test/resources/projects-valid/unsorted-filenames/{a-second,z-first}.json`, `projects-invalid/null-root/null.json` | Test fixtures for `ProjectLibraryTest`: out-of-order filenames verifying slug sorting, and a root `null` JSON file verifying startup rejection. |

## Code-quality cleanup (`95-code-quality-cleanup.md`)

| File | What it does |
|---|---|
| `backend/src/main/java/com/campus/user/service/PasswordRules.java` | The BCrypt 72-byte password limit in one place: `MAX_BCRYPT_BYTES = 72` (a compile-time constant, so `@Size(max = ...)` accepts it) and a null-safe `fitsBcrypt(String)`. Replaces 6 copies in `AuthService`, `UserService`, `AdminBootstrap`, `RegisterRequest`, `ChangePasswordRequest`, `ResetPasswordRequest`. |
| `backend/src/test/java/com/campus/user/service/PasswordRulesTest.java` | 4 plain JUnit tests: null does not fit, 72 vs 73 ASCII bytes, 36 vs 37 x "ș" (2 bytes each). |

## Revoke tokens on disable and password change (`103-revoke-tokens-on-disable-and-pw-change.md`)

| File | What it does |
|---|---|
| `backend/src/main/java/com/campus/user/api/UserTokensRevokedEvent.java` | Public `user.api` record `(Long userId)` published inside the transaction by `UserService.changePassword` and `PasswordResetService.resetPassword` whenever `tokenVersion` is bumped, so `AFTER_COMMIT` listeners (such as Liviu's `notification/` SSE stream manager) can close open long-lived streams. |
| `backend/src/main/java/com/campus/user/service/UserDisabledResetTokenListener.java` | Package-private synchronous `@EventListener` on `UserDisabledEvent` that runs inside `AdminUserService.disable`'s transaction (preserving the `users -> password_reset_tokens` lock order) and calls `PasswordResetTokenRepository.markUnusedAsUsed` with the `Clock` truncated to whole seconds, so re-enabling never revives pre-disable reset links. |
| `backend/src/test/java/com/campus/user/service/UserDisabledResetTokenListenerTest.java` | Plain Mockito unit test verifying `UserDisabledResetTokenListener.onUserDisabled` delegates `event.userId()` and the fixed `Clock` instant truncated to whole seconds to `PasswordResetTokenRepository.markUnusedAsUsed`. |

## Demo prep script (`119-demo-prep-script.md`)

| File | What it does |
|---|---|
| `infra/scripts/demo-prep.sh` | Prepares, checks and resets the teacher demo through the public API: `check` (read-only READY / NOT READY), `prep` (books A and B on Unit 1 as the demo student, checks A out when its window is open), `checkout` (desk check-out of A), `reset` (resolves incidents on the 5 demo oscilloscopes, returns and cancels the demo student's bookings on them). Units found by serial number; `--dry-run` sends nothing. Same settings and secret handling as `demo-data.sh`. |

## Pickup pass redesign (`121-pickup-pass-redesign.md`)

| File | What it does |
|---|---|
| `frontend/src/pages/pickupPassHelpers.ts` | Pure display and countdown helpers for `PickupPassPage` (`STEP_SECONDS`, `EXPIRING_SOON_SECONDS`, `formatPickupCode`, `secondsRemaining`, `countdownPercent`, `isExpiringSoon`, `studentInitials`), kept separate so every formatting and warning-window rule is unit-tested. |
| `frontend/src/pages/pickupPassHelpers.test.ts` | 15 Vitest unit tests covering 6-digit spacing and leading zeros, wall-clock rounding and zero clamping, 0–100% progress bar fill, the 7-second expiring-soon threshold, and student avatar initials/fallback. |

## Demo presenter cockpit (`124-demo-cockpit.md`)

| File | What it does |
|---|---|
| `infra/scripts/demo-cockpit.mjs` | Loopback-only (`127.0.0.1:4321`) HTTP BFF server and CLI (`--port`, `--local`, `--no-open`, `--help`) with strict CSP/framing/cache headers, `Host` allow-list, timing-safe cookie + `X-Cockpit-Token` CSRF protection, `64 KB` JSON limit, secret scrubbing, and API routes; keeps `demo-prep.sh` intact as CLI fallback. |
| `infra/scripts/demo-cockpit/time.mjs` | Zero-subprocess `Europe/Bucharest` wall-clock helpers across EET/EEST DST boundaries, slot validation mirroring Calin's `ReservationSlotValidator`, `chooseDefaultSlots`, and `[-15m, +30m]` `checkoutWindowFor`. |
| `infra/scripts/demo-cockpit/config.mjs` | Safe line-by-line parser for `~/.config/campus/demo-student.env` and `~/campus-demo-video/env.sh` (never runs `bash`), allow-listed `terraform`/`aws` CLI auto-discovery, local presets, `maskEmail`, and `sanitizeConfigForUi`. |
| `infra/scripts/demo-cockpit/steps.mjs` | Verbatim metadata from `docs/demo-script.md` and `demo-data.sh`: 5 demo serials/labels, 12 `DEMO_STEPS`, 7 `PLAN_B` rows, 4 `VARIANTS`, 4 `WHO_ANSWERS` owners, and `SEED_CATALOG` (`6 + 3 + 35`). |
| `infra/scripts/demo-cockpit/api.mjs` | In-memory REST orchestrator: single-flight JWT cache, per-role 401/429 login cooldowns (`#388` safe), live `getState` + `detectedStepProgress`, `prepareDemo`, `checkoutNow`, `armAutoCheckoutTimer`, `resetDemo`, `seedDemoData`, `setupVariantP4`, and `setupVariantNoSub`. |
| `infra/scripts/demo-cockpit/driver.mjs` | Optional Playwright dual-window driver (Window A Student, Window B Admin) with DOM e-mail masking (`installEmailMasker`), in-memory 160×100 cracked-display PNG generator (`buildSampleDamagePng`), `driveStep(1..12)`, `driveVariant`, and secret scrubbing. |
| `infra/scripts/demo-cockpit/public/index.html` | Zero-dependency Lab Cue Desk UI with runtime `__COCKPIT_TOKEN__` meta injection, backstage bench panels, 12-step presenter stage, and in-memory settings `<dialog>`. |
| `infra/scripts/demo-cockpit/public/styles.css` | Lab Cue Desk palette, Window A/B channel colors, `:focus-visible` outlines, `prefers-reduced-motion` support, and `980px` responsive layout. |
| `infra/scripts/demo-cockpit/public/app.js` | Strict-CSP vanilla ES module controller (`createElement`/`textContent`/`replaceChildren` only, zero `innerHTML`/`localStorage`), 3 s pause-on-hidden polling, auto-checkout countdown, and guarded keyboard shortcuts. |
| `infra/scripts/demo-cockpit/test/cockpit.test.mjs` | 64 `node:test` unit and integration tests across 7 suites covering DST wall-clock rules, env parsing, step data, API orchestration/cooldowns, Playwright driver, BFF security headers/CSRF, and UI DOM/CSP safety. |
