# The deploy role can read its own ECR images (Necula Matei)

**Role:** Member 1, Cloud, Security & Auth
**Date:** 2026-11-30
**Branch / PR:** `fix/infra-deploy-ecr-batchgetimage` (#434)
**See also:** `59-deploy-workflow.md` (the deploy role and `deploy.yml`), `54-terraform-deploy.md` (ECR repo and server)

---

## Part 1: In simple terms

**What was wrong.** Our deploy robot (the GitHub workflow that puts a new version of the app on AWS) stopped working. Its last good upload to our image store (ECR) was on 22 Nov. After that, every run ended with "403 Forbidden", so AWS kept running the 22 Nov version of the app.

**Why.** In late November GitHub updated the Docker tool on its build machines. The new Docker uploads the image and then asks the store "do you really have it now?". To answer that, the store wants the robot to hold one more permission (`ecr:BatchGetImage`, "read an image"). The robot could upload but not read, so the check was refused.

**What we did.**
1. Found the failing runs and the 403 message in their logs.
2. Asked AWS's permission simulator: "may the robot read an image?" It said no. "May it list images?" It said yes. That confirmed the cause.
3. Added the single missing permission, only for our own image repository `campus-hub`.
4. Checked the plan (1 change, nothing added or removed) and applied it on 30 Nov.
5. Re-ran the failed workflow: build, upload, deploy and health check all passed.

**Result.** The first live automatic deploy works. AWS now runs the newest `main`. The robot got no new power over other things: it can read only the images it was already allowed to upload.

---

## Part 2: Technical details

### Files

| File | Change |
|---|---|
| `infra/github-deploy.tf` | `ecr:BatchGetImage` added to the `EcrPush` statement of the `github_deploy` role policy, with a bug-fix comment |
| `documentation/Necula_Matei/59-deploy-workflow.md` | `EcrPush` row of the permissions table and the policy simulator line updated |
| `documentation/Necula_Matei/81-deploy-role-ecr-batchgetimage.md` | this doc |
| `documentation/Necula_Matei/02-files-explained.md`, `documentation/Necula_Matei/README.md` | rows for this doc |
| `docs/whats-left.md`, `AGENTS.md` | Matei's lines only (W8 `deploy.yml` row; section 7 bullet, plus `docker stop -t 15` corrected to `-t 30`, what `infra/user-data.sh.tftpl` does) |

No application code changed (docs-check: personal doc + whats-left + AGENTS).

### Bug and cause

- Symptom: `docker push` in `deploy.yml` failed with `403 Forbidden` on `unexpected status from HEAD request to .../v2/campus-hub/manifests/sha256:...`. Failed runs: 46412714945 (30 Nov 11:48) and 46474317045 attempt 1.
- Cause: since the runner's Docker update, `docker push` pushes an OCI image index, then sends a HEAD for the manifest by digest. ECR authorizes that HEAD with `ecr:BatchGetImage`, which the role lacked.
- The last image that reached ECR before the fix was pushed 22 Nov, media type `application/vnd.docker.distribution.manifest.v2+json`. AWS therefore still ran it (newest migration on RDS: 2026.11.20.1255).

### Fix

```hcl
# in the EcrPush statement, Resource = aws_ecr_repository.app.arn
"ecr:BatchGetImage",
```

Least privilege kept: only the `campus-hub` repo ARN. The role could already push those images; now it can also read them.

### Proof

| Check (IAM policy simulator) | Before the fix | 
|---|---|
| `ecr:BatchGetImage` | `implicitDeny` |
| `ecr:DescribeImages` | `allowed` |

### Plan and apply

- `terraform plan`: 0 to add, 1 to change (`aws_iam_role_policy.github_deploy`, only `+ "ecr:BatchGetImage"`), 0 to destroy.
- Applied 30 Nov 2026.

### Live result

- After the apply, run 46474317045 attempt 2 succeeded: build, push, `campus-deploy`, health check UP.
- The pushed image `2f88be33...` has media type `application/vnd.oci.image.index.v1+json`.
- App health UP through CloudFront.
- This was the first live `deploy.yml` run. The role and the repo variables (`AWS_DEPLOY_ROLE_ARN`, `APP_URL`) were already set on 22 Nov.

### Problems and fixes

| Problem | Fix |
|---|---|
| Push worked until 22 Nov, then 403 with no change on our side | The runner's Docker changed to OCI index pushes; the role needs `ecr:BatchGetImage` |
| The 403 text points at a manifest HEAD, not at a missing permission | Policy simulator on single actions found the exact missing one |
| AWS silently stayed on an old version | Check the image media type and newest RDS migration after a deploy, not only the workflow result |
