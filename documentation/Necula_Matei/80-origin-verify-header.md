# Secret CloudFront origin header before trusting X-Forwarded-For (Necula Matei)

**Role:** Member 1, Cloud, Security & Auth
**Date:** 2026-11-29
**Branch / PR:** `feat/infra-origin-verify-header` (#417)
**See also:** `72-auth-rate-limiting.md` (the rate limit this protects, #388), `54-terraform-deploy.md` (CloudFront and the server), `45-terraform-data.md` (SSM parameters), `docs/report/security.md`, `docs/runbook.md` §6

---

## Part 1: In simple terms

The login rate limit (#388) counts tries per visitor address. On AWS the server never sees the visitor directly: every request comes through CloudFront, which writes the visitor's address on the request (`X-Forwarded-For`). The server's firewall lets in only CloudFront.

The catch: "only CloudFront" means **any** CloudFront, not only ours. Anyone with an AWS account can make their own CloudFront distribution, point it at our server, and have it write whatever visitor address they like. With a new fake address on every try, the password-guessing limit never kicks in. They could also write a real student's address and use up that student's tries.

The fix is a password that only our CloudFront knows:

1. **Terraform makes a random 64-character secret** and keeps it in AWS's encrypted settings store (SSM), next to the database password.
2. **Our CloudFront adds it to every request** as an `X-Origin-Verify` header. If a browser sends its own header with that name, CloudFront overwrites it.
3. **The app gets the same secret** when it starts (the deploy script already copies every `/campus/*` setting into the container).
4. **The login limit believes the written address only when the secret matches.** If the secret is missing or wrong, the app counts by the address it really sees: the CloudFront server. The request is not refused, it just can't pick its own address any more.

Locally, and on AWS until the Terraform change is applied, no secret is set and everything works like before.

---

## Part 2: Technical details

### Files

| File | New / changed | What |
|---|---|---|
| `infra/ssm.tf` | changed | `random_password.origin_verify` (64, `special = false`) → `aws_ssm_parameter.origin_verify_secret` `/campus/ORIGIN_VERIFY_SECRET`, `SecureString` |
| `infra/cdn.tf` | changed | `custom_header { name = "X-Origin-Verify", value = random_password.origin_verify.result }` in the `app` origin |
| `infra/compute.tf` | changed | `depends_on` also lists `aws_ssm_parameter.origin_verify_secret`, so a server replaced in the same apply boots with the secret already in SSM |
| `backend/src/main/java/com/campus/config/AuthRateLimitProperties.java` | changed | `origin-verify-secret`, blank by default |
| `backend/src/main/java/com/campus/config/AuthRateLimitFilter.java` | changed | `clientOf` uses `X-Forwarded-For` only if `trust-forwarded-for` **and** `fromOurCloudFront(request)`; `fromOurCloudFront` = no secret configured, or one `X-Origin-Verify` line equal to it (`MessageDigest.isEqual` on UTF-8 bytes) |
| `backend/src/main/resources/application-prod.yml` | changed | `origin-verify-secret: ${ORIGIN_VERIFY_SECRET:}` |
| `backend/src/test/java/com/campus/config/AuthRateLimitFilterTest.java` | changed | 7 new tests (below) |

Not changed, on purpose:

| File | Why not |
|---|---|
| `infra/user-data.sh.tftpl` (`campus-deploy`) | It already turns every `/campus/NAME` parameter into `NAME=value` in `/etc/campus.env` (ADR-003). Not added to its "required" list: the app must start without it |
| `infra/iam.tf` | The instance role already reads `parameter/campus/*` with decryption through the `aws/ssm` key |
| `infra/outputs.tf` | No output: nobody needs to read the secret. `random_password.result` is sensitive, so `terraform plan` prints `(sensitive value)` in the CloudFront diff too |
| `SecurityConfig` | Only the client IP choice of the rate limit uses the header |

### Design choices

| Choice | Why |
|---|---|
| A secret header, not a narrower firewall rule | AWS publishes one prefix list for all CloudFront origin-facing servers; there is no "only my distribution" list. A custom origin header is the way AWS documents for this (the same trick it shows for load balancers behind CloudFront) |
| Mismatch → `getRemoteAddr()`, not 403 | Fail soft: with a 403, a missing env var, a secret rotation or CloudFront still rolling out the header would lock every student out of login. (Health checks never reach this filter: it only looks at the two auth POSTs.) The attacker gets one count per CloudFront server IP, the same as any direct caller, and can no longer pick a real student's address |
| Blank secret → behave like #388 | The app can be deployed before the `terraform apply` (or with a fresh `/etc/campus.env` missing it) without changing behaviour; locally nothing is in front of Spring anyway |
| `trust-forwarded-for` still needed | The secret alone never turns on trust; outside prod it stays off |
| `MessageDigest.isEqual` | For values of the same length (ours is always 64) it compares every byte however many match, so timing the answers can't reveal the secret one character at a time (`String.equals` stops at the first difference) |
| Check every `X-Origin-Verify` line | CloudFront overwrites a viewer's header of the same name; checking all lines means even an extra viewer line couldn't hide ours |
| 64 letters and digits | Unguessable, and safe as an HTTP header value and in the `NAME=value` env file |
| Never logged | The filter logs nothing about it; actuator exposes only `health,info` |

### How it connects to the rest

| Piece | Link |
|---|---|
| Matei, #388 `AuthRateLimitFilter` | This closes the "any CloudFront distribution can reach port 8080" limit listed in doc 72 |
| Matei, `campus-deploy` / ADR-003 | Carries `/campus/ORIGIN_VERIFY_SECRET` into the container as `ORIGIN_VERIFY_SECRET` with no script change |
| Matei, `deploy.yml` | Its health check goes through CloudFront (`$APP_URL/actuator/health`), not affected |
| Teammates | Nothing to change; no API change |

### How it was tested

| Command | Result |
|---|---|
| `terraform fmt -check` (in `infra/`) | clean |
| `terraform -chdir=<copy of infra> init -backend=false` + `terraform validate` | `Success! The configuration is valid.` (no plan or apply against the real account) |
| `SPRING_DATASOURCE_URL=... ./gradlew spotlessApply build --no-daemon` | BUILD SUCCESSFUL in 2 m 14 s, 1,534 tests, 0 failures (`AuthRateLimitFilterTest` 16, `AuthRateLimiterTest` 10, `AuthRateLimitIT` 5), JaCoCo gate passed; scratch PostgreSQL 18 |

New tests in `AuthRateLimitFilterTest`:

| Test | Rule |
|---|---|
| `behindOurCloudFrontWithTheSecretTheLastForwardedForEntryCounts` | Secret matches → last `X-Forwarded-For` entry |
| `anotherDistributionWithoutTheSecretCantChooseItsIp` | Missing, wrong, or same-length-but-one-character-off header → `getRemoteAddr()` (three separate assertions) |
| `theSecretCountsOnAnyXOriginVerifyLine` | A fake line before ours still trusted; only fake lines → `getRemoteAddr()` |
| `anotherDistributionStillGetsLimitedNotRejected` | Without the secret the request passes (no 403), and a new forged entry doesn't give a fresh limit |
| `withoutAConfiguredSecretForwardedForIsTrustedAsBefore` | Blank secret → #388 behaviour |
| `aNullSecretCountsAsNotConfigured` | `null` secret behaves like blank, no NPE |
| `theSecretAloneDoesNotTurnOnForwardedFor` | `trust-forwarded-for=false` wins |

The existing #388 tests (`AuthRateLimiterTest`, `AuthRateLimitFilterTest`, `AuthRateLimitIT`) stay green unchanged.

### Manual steps for Matei

| Step | Command / check |
|---|---|
| 1. Apply | `terraform -chdir=infra plan` then `apply`: adds `random_password.origin_verify` + `aws_ssm_parameter.origin_verify_secret`, updates the CloudFront distribution in place (takes a few minutes to spread). This PR doesn't touch `user-data`, but the same apply also carries #376/#387's `user-data` change, so the EC2 instance is **replaced** (stateless; the new one boots `campus-deploy` and reads all `/campus/*`, the new secret included) |
| 2. Deploy | Right after the apply (it waits until CloudFront shows Deployed): `gh workflow run deploy`, unless the EC2 replacement already booted after the parameter existed. Check on the server without printing it: `sudo grep -c '^ORIGIN_VERIFY_SECRET=' /etc/campus.env` → `1` |
| 3. Order | Between the CloudFront update and a container that knows the secret, nothing breaks: the app has no secret yet, so it behaves like #388. If the container ever has the secret before CloudFront sends it, logins count per CloudFront server for a moment (no lockout of the site, just coarser counting) |
| 4. W10 first-deploy check (from doc 72) | 12 failed `POST /api/v1/auth/login` through CloudFront with two `X-Forwarded-For` lines and a different first line each time must get 429 from the 11th. The test puts your own IP in a ~60 s 429 window: wait 60 s before logging in from the same IP |
| 5. Forged-header check | From an SSM shell on the server: 11 failed logins to `localhost:8080` with a new `X-Forwarded-For` each time and no `X-Origin-Verify` must get 429 on the 11th (counted as `127.0.0.1`, which locks out nobody else) |
| Rotation | `terraform -chdir=infra apply -replace=random_password.origin_verify`, then a deploy (`docs/runbook.md` §6) |

### Problems hit and fixes

| Problem | Fix |
|---|---|
| First idea: refuse requests without the header | One missing env var or a rotation would lock everyone out of login; fall back to `getRemoteAddr()` instead |
| Review: a server replaced in the same apply could boot before the SSM parameter existed, start with a blank secret and trust any `X-Forwarded-For` until the next deploy | `aws_ssm_parameter.origin_verify_secret` added to `depends_on` in `compute.tf` |
| Review: no test for the "every line" loop, and the cut-short secret only tested the length check | `theSecretCountsOnAnyXOriginVerifyLine`; wrong value now same length, one character changed |
| A wrong secret in the app (e.g. after a rotation, before the redeploy) would quietly count per CloudFront server | Documented in the runbook rotation step; a blank secret keeps the old behaviour so the first rollout can't hit it |

### Known limits

| Limit | Note |
|---|---|
| Only the rate limit checks the header | Another distribution can still reach every page and API; that is fine because all of them need a JWT or are public anyway. Rejecting such requests in `SecurityConfig` is possible later |
| Attacker chains their own distribution in front of ours | They are counted per CloudFront server IP of their distribution and can spread tries over many of those, like an attacker with many proxies; they still can't pick an IP or use up a real student's tries |
| CloudFront → EC2 is plain HTTP | The secret travels unencrypted inside AWS's network, like the JWT does on that hop; fixing that needs a domain and a certificate on the origin (ADR-002) |
| Secret is in the Terraform state and in the distribution's settings | Same as the JWT and database secrets: the state bucket is encrypted and only Matei's admin user reads it |
