# 73. Demo flow to 13 steps, two security tests, 70% coverage gate

## Part 1: In simple terms

**What we built.** Three safety nets, all tests and build rules, no new feature:

1. The automatic "whole demo" test now walks through 13 steps instead of 10. The new ones are: a student uploads a photo of broken equipment and gets the same picture back, a student shows a pickup pass and the desk checks it (a wrong code is refused), and the desk checks the equipment out and takes it back.
2. Two security checks that were missing: a login ticket that has run out is refused, and a student cannot see another student's incident report or its photo.
3. A new rule in the build: each module's business-logic code must be at least 70% exercised by tests, or the build fails.

**Why.** Before the defense the team must show that the whole product works and is safe. If somebody breaks a step, the failure message now says which step and whose code to open. The coverage rule keeps nobody from quietly dropping tests.

**Steps**

1. Add steps 11, 12 and 13 to the demo test.
2. Add the expired-ticket test and the "other student's incident" test.
3. Add the 70% rule to the build.
4. Run the full build: all 1,482 tests pass.

**Result.** `./gradlew build` is green and now also enforces the W10 coverage floor.

## Part 2: Technical details

### Files

| File | Change |
|---|---|
| `backend/src/test/java/com/campus/DemoFlowIT.java` | Steps 11, 12, 13 added (10 → 13) |
| `backend/src/test/java/com/campus/config/SecurityConfigTest.java` | `expiredTokenIsRejectedWithProblemDetail` |
| `backend/src/test/java/com/campus/config/SecurityPassIT.java` | `otherStudentCannotSeeMyIncidentOrItsPhoto` |
| `backend/build.gradle` | `jacocoTestCoverageVerification` rule, wired into `check` |
| `docs/report/security.md`, `docs/testing/defense-playbook.md`, `docs/whats-left.md`, `AGENTS.md` | Status and wording |

### DemoFlowIT new steps

| Step | What it calls | Owner named in the failure |
|---|---|---|
| 11 | `POST /api/v1/incidents/{id}/photo`, then `GET` the photo: bytes identical | Stefania (`incident`) |
| 12 | `GET /api/v1/users/me/pickup-pass`, `POST /api/v1/admin/pickup-pass/verify` (OK), then a wrong code → 409 `PICKUP_CODE_INVALID` | Matei (`user`) |
| 13 | `POST /api/v1/admin/reservations/{id}/check-out`, then `/return` | Calin (`reservation`) |

- **Step 13 moves the booking time.** Check-out is only allowed from 15 min before the start to 30 min after it (`ReservationService.checkOutReservation`). The booking is made for tomorrow, and the test cannot move the app `Clock`, so it updates `start_time`/`end_time` in the table to the `Clock`'s "now" (-5 min / +55 min). The check-out rule itself still runs for real and the test does not depend on the time of day. A comment in the test says this.
- **Skipped on purpose:** Projects "Reserve all". The project JSON files use fixed hardware models that do not exist in the test database.

### Security tests

| Test | Proves |
|---|---|
| `SecurityConfigTest.expiredTokenIsRejectedWithProblemDetail` | Real `JwtEncoder`, `exp` one hour in the past relative to the `Clock`, correct signature → 401 `application/problem+json` with `code` `UNAUTHORIZED`. Closes the gap listed in `docs/report/security.md` §8 |
| `SecurityPassIT.otherStudentCannotSeeMyIncidentOrItsPhoto` | Student B on student A's incident: `GET` incident, `GET` photo and photo upload all give 404 `INCIDENT_NOT_FOUND`, never 403, the same answer as for an id that does not exist (no id enumeration). Rule owned by Stefania's `incident` service |

### Coverage gate (`build.gradle`)

```groovy
tasks.named('jacocoTestCoverageVerification') {
    dependsOn tasks.named('test')
    violationRules { rule {
        element = 'PACKAGE'
        includes = ['com.campus.*.service']
        limit { counter = 'LINE'; value = 'COVEREDRATIO'; minimum = 0.70 }
    } }
}
tasks.named('check') { dependsOn tasks.named('jacocoTestCoverageVerification') }
```

The rule is per package, so one module cannot hide behind another's numbers. No excludes. `build` runs `check`, so CI enforces it. Current line coverage of the `service` packages:

| Module | % | Module | % |
|---|---|---|---|
| reservation | 98.2 | project | 95.1 |
| reassignment | 100 | incident | 100 |
| user | 98.2 | catalog | 99.0 |
| storage | 88.7 | notification | 98.0 |

Coverage is a floor, not the goal; missing tests are found with `./gradlew pitest`.

### Connections

Teammates' modules are only called over HTTP, like a client: Stefania's incident photo and visibility rule, Calin's check-out/return and its time window, Liviu's catalog (setup in steps 2 to 7). The coverage rule applies to every module's `service` package, so Liviu, Calin and Stefania must keep their numbers above 70%.

### Tested

| Command | Result |
|---|---|
| `cd backend && ./gradlew spotlessApply build` | BUILD SUCCESSFUL, 1,482 tests, coverage gate passed |

### Problems and fixes

| Problem | Fix |
|---|---|
| Check-out failed in the demo because the booking is tomorrow, outside the 15 min / 30 min window | Move the slot to the `Clock`'s now in the table (step 13) |
| Projects "Reserve all" cannot run in the test DB (fixed hardware models) | Left out of the demo test |
