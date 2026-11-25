# CI/CD with GitHub Actions

Two workflows in `.github/workflows/`:

| Workflow | When | What |
| --- | --- | --- |
| `ci.yml` | every pull request into `staging` or `main` | Web: format, types, lint, tests, production build. Engine: format, lint, types, tests. Both Docker images build. Postgres 17 runs beside the tests. |
| `deploy.yml` | a push (merge) to `staging` or `main`; or run by hand | Runs `ci.yml` on the merged commit, then deploys that server over SSH. |

## How changes move

```
feature branch --PR--> staging --PR--> main
   (CI runs)       (CI, then deploy     (CI, then deploy
                    to STAGING)          to PRODUCTION)
```

- `staging` deploys the staging server, `main` deploys production.
- The server runs `deploy/deploy.sh`: pull, build, start, wait for the web and engine
  containers to be healthy. If they are not, it puts the previous commit back and the
  workflow fails. Migrations run when the containers start (see the entrypoints), so a
  bad migration also means "unhealthy, rolled back". Write migrations so the previous
  version of the code still works with the new schema (add columns, do not rename or
  drop in the same release).
- After the deploy, the workflow calls `<site>/readyz` from outside.
- **Rollback by hand:** Actions, Deploy, Run workflow, pick the server, tick *rollback*.

## One-time setup

### 1. Branches

```bash
git checkout main && git checkout -b staging && git push -u origin staging
```

In GitHub, Settings, Branches, add a protection rule for **both** `main` and `staging`:
require a pull request, require the checks **Web (types, lint, tests, build)**,
**Engine (format, types, tests)** and **Docker images build** to pass, and block force
pushes. The checks only appear in the list after `ci.yml` has run once on a pull
request.

### 2. A deploy user on each server

On the server (as root once):

```bash
adduser --disabled-password --gecos "" deploy
usermod -aG docker deploy            # lets it run docker compose
```

- Clone the repo as that user in the directory you will use (for example
  `/srv/jobmigo`), with a **read-only deploy key**: GitHub repo, Settings, Deploy keys,
  add the server's public key without write access.
- Put the server's `deploy/.env.production` in place (never in Git).
- Check out the right branch once: `main` on production, `staging` on staging.
- Run `deploy/deploy.sh` by hand once, so you know it works before automating it.

### 3. An SSH key for GitHub to log in with

On your laptop:

```bash
ssh-keygen -t ed25519 -f jobmigo-deploy -C "github-actions" -N ""
ssh-copy-id -i jobmigo-deploy.pub deploy@SERVER_IP      # or paste it into ~deploy/.ssh/authorized_keys
ssh-keyscan -t ed25519 SERVER_IP                         # this output is SSH_KNOWN_HOSTS
```

Keep the private key `jobmigo-deploy` only in GitHub (next step), then delete it from
your laptop or store it in the password manager.

### 4. GitHub Environments

Settings, Environments: make `staging` and `production`. In each one add:

| Kind | Name | Value |
| --- | --- | --- |
| Secret | `SSH_PRIVATE_KEY` | contents of `jobmigo-deploy` |
| Secret | `SSH_KNOWN_HOSTS` | the `ssh-keyscan` line for that server |
| Secret | `SSH_HOST` | the server's IP or hostname |
| Secret | `SSH_USER` | `deploy` |
| Variable | `APP_DIR` | `/srv/jobmigo` (the checkout on that server) |
| Variable | `SITE_URL` | `https://usejobmigo.com` or `https://staging.usejobmigo.com` |

On `production` you can turn on **Required reviewers** (add yourself) so a merge to
`main` waits for one click before it deploys. Also limit that environment to the `main`
branch under *Deployment branches*.

No application secrets (Paystack, model keys) are in GitHub: they stay in
`.env.production` on each server.

## Keeping staging out of search engines

On the staging server add `NOINDEX=true` to `deploy/.env.production`. Caddy then sends
`X-Robots-Tag: noindex, nofollow, noarchive` on every response. Leave it unset on
production. Check with `curl -sI https://staging.usejobmigo.com | grep -i x-robots`.

## Notes

- Staging needs its own server (or its own VM), its own database and Paystack **test**
  keys. On Oracle's free tier, two small Arm VMs (for example 2 OCPU / 12 GB each) fit.
- The tests use a throwaway Postgres in the workflow. Nothing in CI touches a real
  database or reads a real key.
- The images are built on the server, so the first build on Oracle Arm is the real test
  that the images work on Arm. Expect a few minutes per build.
- Actions are pinned to major versions (`@v4`). For stricter supply-chain safety, pin
  them to commit SHAs and let Dependabot update them.
