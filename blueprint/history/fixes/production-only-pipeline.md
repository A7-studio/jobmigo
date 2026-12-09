# Fix: Production-only release pipeline

**Type:** Fix
**Status:** verified
**Branch:** fix/production-only-pipeline

## Why

One builder and a tight budget: one Contabo x86 server for production, no staging server.
The founder tests the `staging` branch locally, then pushes the same commit to `main`.

## What changes

1. `deploy.yml`: a push to `staging` runs CI only. A push to `main` runs CI, builds and
   deploys production. Setting the repository variable `STAGING_ENABLED=true` brings the
   old staging deploy and promotion back.
2. `build.yml`: images are built for `linux/amd64` by default (was arm64 for Oracle).
3. `docs/ci-cd.md` and `docs/deploy.md`: describe the production-only setup on Contabo.

Not in this fix: server secrets, DNS, pushing, or the second project's proxy entry.
Unchanged: `deploy.sh` (it already backs up before deploying when
`PRE_DEPLOY_BACKUP=true`, and rolls back when unhealthy) and the smoke test.

## Verify

Workflow YAML parses, the job conditions are checked case by case, and
`web/tests/deploy-script.test.ts` passes.

## Evidence

- All three workflow files parse; `bootstrap-server.sh` passes `bash -n`.
- Conditions by case: push to staging builds and deploys nothing; push to main builds and
  deploys production; with `STAGING_ENABLED=true` the old staging flow returns.
- `web/tests/deploy-script.test.ts`: 2 passed. No app code changed.
- Not run: the workflows themselves on GitHub (needs a push and the server).
