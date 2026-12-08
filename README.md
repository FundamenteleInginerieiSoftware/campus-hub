# Campus Equipment & Incident Hub - https://d1ohl7dkgmammi.cloudfront.net/

**Campus Equipment & Incident Hub** is a full-stack university lab management platform where students reserve shared equipment by time slot and report damaged gear with photos. When an asset breaks or is retired, an event-driven auto-reassignment engine shifts affected future bookings to an available substitute (or safely cancels them) and notifies students in real time.

**[GitHub Wiki (Technical Deep Dive & Metrics)](https://github.com/FundamenteleInginerieiSoftware/campus-hub/wiki)** · **[Progress & Contributions](PROGRESS.md)** · **[API Contract](docs/api-contract.md)** · **[Release v0.2.1](https://github.com/FundamenteleInginerieiSoftware/campus-hub/releases/tag/v0.2.1)**

| Tests & Quality | Architecture | Surface Area | Production Stack |
|---|---|---|---|
| **1,684** JUnit + **100** Vitest tests | **28** ArchUnit rules | **86** REST endpoints / **23** UI pages | AWS EC2 + RDS PG 18 + CloudFront + S3/SES |

![System Overview](docs/diagrams/progress-system-overview.svg)

---

## What It Does

### Student Experience
- **Catalog & availability search:** browse lab assets by category, model, or room with a *"free in this slot"* filter and next-free-slot lookup.
- **Reservations & scheduling:** calendar booking with strict overlap protection, 1-minute slot holds, FIFO waitlist promotion, booking transfers, multi-item bundles, and iCalendar (`.ics`) feed sync.
- **Projects assistant:** bilingual RO/EN project templates with one-click atomic *"Reserve all"* kit booking.
- **QR pickup pass:** centered 30-second rotating pickup code & QR pass with quick code copy and full-screen QR view for fast desk handoffs.
- **Damage reporting & feedback:** report broken equipment with photo upload (validated by binary magic bytes), track incident details, and submit *"Was it working?"* return feedback.
- **Real-time notifications:** live Server-Sent Events (SSE) toast alerts across open tabs paired with a persistent notification bell inbox.

### Lab Staff & Admin Console
- **Reservations desk:** camera QR scanner for instant student lookup, check-out/return handling, quick damage reporting, and a student **Contact** modal.
- **Auto-reassignment engine & log:** Observer + Strategy pipeline (same model first, then same category, preferring the same lab room) with a filterable **Reassignment log**.
- **Incident triage queue:** urgency-sorted open incident queue with per-user report history and direct student contact.
- **Equipment reliability analytics:** per-asset MTBF, failure rates, and `vsModel` anomaly flags to spot chronically failing hardware.
- **Maintenance impact simulator:** 90-day zero-write dry-run simulator showing which bookings would shift or cancel before pulling gear offline.
- **Inventory, users & audit:** full asset CRUD with isolated printable QR asset labels, user administration with an instant session kill-switch, and a searchable audit log.

---

## Architecture & Engineering

Built as a modular monolith with strict domain isolation (`api/`, `domain/`, `repository/`, `service/`, `web/` per module) and engineered for real multi-user contention rather than happy-path CRUD:

- **Deadlock-free PostgreSQL 18 locking & idempotency:** `19` `SELECT ... FOR UPDATE` queries (`PESSIMISTIC_WRITE` + `SKIP LOCKED`), `2` non-colliding advisory lock namespaces, `8` `@Version` entities, and `Idempotency-Key` replay/takeover protection in isolated `REQUIRES_NEW` transactions.
- **Event-driven `AFTER_COMMIT` + `REQUIRES_NEW` auto-reassignment:** `HIGH`/`CRITICAL` damage or asset retirement publishes transactional events into an isolated per-booking Strategy pipeline with PostgreSQL SQLState (`40P01`/`55P03`/`40001`) retry and double-move guards.
- **Zero-delay JWT revocation, HMAC QR pass & CloudFront-tuned SSE:** every JWT request checks active account state via a scalar query bypassing Hibernate's L1 cache (`0s` kill-switch + `token_version` invalidation), 30-second HMAC-SHA256 rotating passes verified in constant time, and `/api/v1/live/stream` SSE with 20s heartbeats tuned below CloudFront's 30s idle timeout.
- **Machine-enforced modular boundaries:** `28` `@ArchTest` rules enforce `api`-only cross-module imports, an acyclic module DAG, banning `default` methods on `api` interfaces (preventing Spring `@Transactional` proxy bypass), and mandatory injected `Clock` usage, backed by on-demand PIT mutation testing.
- **Production AWS via Terraform & GitHub OIDC:** multi-stage single-origin Docker build deployed to EC2 behind CloudFront (prefix-list restricted, `X-Origin-Verify`), private RDS PostgreSQL 18, S3/SES adapters, SSM-only access, and keyless GitHub Actions OIDC deploys.

> **Want the deep dive?** Read the **[GitHub Wiki](https://github.com/FundamenteleInginerieiSoftware/campus-hub/wiki)** (auto-synced from [`PROGRESS.md`](PROGRESS.md)) for the full PostgreSQL lock-ordering hierarchy, concurrency bug post-mortems, codebase metrics, testing pyramid, and 3-minute live demo script.

---

## Tech Stack

| Layer | Technologies |
|---|---|
| **Backend** | Java 25, Spring Boot 4.1, Gradle, Spring Security (JWT), JPA + Flyway |
| **Database** | PostgreSQL 18 (local, CI service container, and AWS RDS) |
| **Frontend** | React 19, Vite, TypeScript, Mantine v9, Vitest |
| **Cloud & CI/CD** | AWS EC2 (Docker), CloudFront, RDS, S3, SES, Terraform, GitHub Actions OIDC |

---

## Run Locally

**Prerequisites:** JDK 25, PostgreSQL 18 (`campus`/`campus` role with `campus` & `campus_test` databases), and Node.js 24.

<details>
<summary>First-time PostgreSQL 18 database setup (3 lines of SQL)</summary>

```sql
CREATE ROLE campus LOGIN PASSWORD 'campus';
CREATE DATABASE campus OWNER campus;
CREATE DATABASE campus_test OWNER campus;
```
</details>

```bash
cd backend && ./gradlew bootRun            # 1. Backend on :8080 (Flyway migrates & seeds automatically)
cd frontend && npm ci && npm run dev       # 2. Frontend on :5173 (in a second terminal)
```

Open **<http://localhost:5173>** (web app) or **<http://localhost:8080/swagger-ui.html>** (Swagger UI).  
**Seeded demo logins** (password `password`): `student1@campus.test`, `student2@campus.test`, `admin@campus.test`.

<details>
<summary>Run the full test suite or the 85-test live proof suite</summary>

```bash
# Full backend build (1,684 JUnit tests + Spotless + JaCoCo) & frontend checks (100 Vitest tests)
cd backend && ./gradlew build
cd frontend && npm run lint && npm test && npm run build

# 85-test live proof suite on PostgreSQL 18 (DemoFlowIT, SecurityPassIT, 28 ArchUnit rules, concurrency ITs)
cd backend && ./gradlew test --rerun \
  --tests "com.campus.DemoFlowIT" --tests "com.campus.config.SecurityPassIT" \
  --tests "com.campus.architecture.*" --tests "com.campus.user.service.FindActiveRoleFreshReadIT" \
  --tests "com.campus.reservation.service.ReservationConcurrencyIT" --tests "com.campus.reservation.service.IdempotencyServiceIT" \
  --tests "com.campus.reassignment.service.AssetRetiredReassignmentIT" --tests "com.campus.reassignment.service.ReassignmentRollbackIT" \
  --tests "com.campus.incident.service.IncidentQuotaConcurrencyIT"
```
</details>

---

## Repository Layout

```text
campus-hub/
├── backend/         Spring Boot 4.1 modular monolith (com.campus.<module>/* + Flyway SQL)
├── frontend/        React 19 + Vite + TypeScript + Mantine v9 web application
├── infra/           Terraform AWS infrastructure (VPC, EC2, RDS PG 18, CloudFront, S3, SES)
├── docs/            API contract, ADRs, architecture diagrams, testing playbook & prototype
├── documentation/   Per-member technical design & feature documentation
├── .github/         CI pipeline, OIDC AWS deploy, docs check & Wiki sync workflows
└── Dockerfile       Multi-stage single-origin production image (frontend + backend)
```

---

## Team

Built for **Fundamentele Ingineriei Software (FIS)**:

| Member | Focus Area | Modules | GitHub |
|---|---|---|---|
| **Matei Necula** | Cloud, Security, Auth & Projects | `config/`, `user/` (auth), `project/`, `messaging/`, `infra/`, S3/SES, Pickup pass & Reservations desk | [@matei-necula](https://github.com/matei-necula) |
| **Liviu Nedelcu** | Catalog, Inventory & Shared Services | `catalog/`, `common/{error,paging,audit}`, `storage/`, `notification/`, Catalog, Inventory & Audit UI | [@NliviuN](https://github.com/NliviuN) |
| **Calin Murariu** | Reservations, Scheduling & Reassignment | `reservation/`, `reassignment/`, `common/time`, ArchUnit rules, Booking & Maintenance simulator UI | [@Swiorx](https://github.com/Swiorx) |
| **Stefania** | Incidents, User Admin, Frontend Lead & CI | `incident/`, `user/admin/`, `common/security`, Frontend shell & Incident/Reliability UI, CI | [@m1runa-stefan1a](https://github.com/m1runa-stefan1a) |

---

## Explore Further

| Resource | What You'll Find |
|---|---|
| **[GitHub Wiki](https://github.com/FundamenteleInginerieiSoftware/campus-hub/wiki)** | Technical deep dive, lock-ordering diagram, concurrency post-mortems & 3-minute live demo script |
| **[`PROGRESS.md`](PROGRESS.md)** | Visual system & beyond-CRUD diagrams, codebase metrics, timeline & team contribution breakdown |
| **[`docs/api-contract.md`](docs/api-contract.md)** | Complete REST endpoint specification, request/response shapes & RFC 9457 error codes |
| **[`docs/adr/`](docs/adr/)** | Architecture Decision Records (local-first PG 18, single EC2 behind CloudFront, SSM, events→SQS) |
| **[`docs/testing/defense-playbook.md`](docs/testing/defense-playbook.md)** | How to run, read, and diagnose test failures during a live defense or break-it drill |
| **[`docs/status.md`](docs/status.md)** | Chronological per-PR delivery log across the entire project |
| **[`CONTRIBUTING.md`](CONTRIBUTING.md)** | Branching, Conventional Commits, Flyway migration rules, and developer workflow |
| **[`documentation/`](documentation/)** | Individual technical write-ups per team member |
