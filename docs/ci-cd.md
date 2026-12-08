# CI/CD with GitHub Actions

Four files in `.github/`:

| File | When | What |
| --- | --- | --- |
| `workflows/ci.yml` | every pull request into `staging` or `main`; also called by the deploy workflow | Web: format, types, lint, tests, build. Engine: format, lint, types, tests. Docker images build. Security: `npm audit`, `pip-audit`, secret scan. Postgres 17 runs beside the tests. |
| `workflows/build.yml` | called by the deploy workflow | Builds the web and engine images for **arm64** (the Oracle servers), pushes them to GitHub's container registry tagged with the commit id, and scans them with Trivy. A fixable HIGH or CRITICAL vulnerability fails the release. |
| `workflows/deploy.yml` | a push to `staging` or `main`; or run by hand | CI, build, deploy, smoke test, and (from `staging`) promotion to `main`. |
| `dependabot.yml` | weekly | Update pull requests for npm, Python, Docker and the actions themselves, into `staging`. |

## How a change reaches production

```
feature branch --PR--> staging   (CI must pass; you merge)
                          |
                          v   push to staging
        CI -> build + scan images -> deploy STAGING -> smoke test
                          |
                          v   all green: main is fast-forwarded to the same commit
                        main
                          |
                          v   push to main
        CI -> (image already built) -> backup -> deploy PRODUCTION -> smoke test
```

- **The same commit, the same image.** The image tag is the commit id. Production runs
  exactly what was tested, scanned and smoke-tested on staging; nothing is rebuilt.
- **Promotion is automatic only when staging is fully green.** If CI, the build, the
  scan, the deploy or the smoke test fails, `main` does not move and production is
  untouched. If you push again to `staging` meanwhile, the newer commit is promoted
  instead of the older one.
- **Promotion is a fast-forward**, so if `main` ever has a commit that `staging` lacks
  (a hotfix on `main`), promotion stops with an error. Merge `main` into `staging`, then
  it continues.
- **Deploy on the server** (`deploy/deploy.sh --sha <commit>`): back up the database
  (production), pull that commit's images, start them, wait until the web and engine
  containers are healthy. If they are not, the previous commit is put back and the
  workflow fails. Migrations run when the containers start, so a bad migration also
  means "unhealthy, rolled back". Write migrations so the previous version of the code
  still works with the new schema (add columns, do not rename or drop in the same release).
  `deploy.sh` itself updates when it pulls, so a change to the script takes effect on the
  deploy after the one that brought it.
- **Smoke test** (`deploy/smoke.sh`): `/readyz`, home, sign-in, pricing, privacy and terms
  answer 200; the billing webhook refuses an unsigned request; HSTS and `nosniff` are set;
  staging is `noindex` and production is not.
- **One deploy at a time per server.** A second waits instead of racing the first.
- **Rollback by hand:** Actions, Deploy, Run workflow, pick the server, tick *rollback*.
  It needs the previous commit's images, which stay in the registry.
- **Tell me when it fails (optional):** add a `NOTIFY_WEBHOOK_URL` secret (a Slack-style
  incoming webhook) and failed releases post a link to the run.

## One-time setup

Follow the steps in order. Steps 1 to 4 are on GitHub, 5 to 7 on each Oracle server.

### 1. Push the branches

Push `staging` first, then `main` once the servers are ready. A push to either branch
starts a deploy, which fails until steps 5 to 7 are done.

```bash
git push -u origin main:staging      # creates staging from your local main
```

### 2. A GitHub App that is allowed to move `main`

A push made with the default workflow token does not start other workflows, so the
production deploy would never run. A small GitHub App gets around that safely.

1. GitHub, your organisation, Settings, Developer settings, GitHub Apps, New GitHub App.
   Name `jobmigo-promote`. Untick Webhook. Repository permission **Contents: Read and
   write**. Only on this account. Create it.
2. On the app page note the **App ID**, then Generate a private key (a `.pem` file).
3. Install the app on the `jobmigo` repository only.
4. Repository Settings, Secrets and variables, Actions, **Secrets**: add
   `PROMOTE_APP_ID` (the number) and `PROMOTE_APP_PRIVATE_KEY` (the whole `.pem`).
   Delete the `.pem` from your laptop afterwards.
5. Rulesets (next step): add the app under **Bypass list** for `main` so only it may
   push to `main` directly.

To stop auto-promotion for a while, set the repository variable `AUTO_PROMOTE` to
`false`; staging still deploys, and you promote by pull request.

### 3. Branch rules

Settings, Rules, Rulesets. One ruleset for `main` and one for `staging`:

- Require a pull request before merging (on `main` the bypass app is the only way in,
  so nobody, including you, pushes straight to production).
- Require status checks: **Web (types, lint, tests, build)**, **Engine (format, types,
  tests)**, **Docker images build** and **Dependency and secret scan**. They appear in
  the list after CI has run once on a pull request.
- Block force pushes and branch deletion.
- Require linear history is optional; fast-forward promotion works either way.

### 4. GitHub Environments

Settings, Environments: make `staging` and `production`. In each one add:

| Kind | Name | Value |
| --- | --- | --- |
| Secret | `SSH_PRIVATE_KEY` | contents of that server's deploy key (see step 6) |
| Secret | `SSH_KNOWN_HOSTS` | the `ssh-keyscan` line for that server |
| Secret | `SSH_HOST` | the server's public IP or hostname |
| Secret | `SSH_USER` | `deploy` |
| Variable | `APP_DIR` | `/srv/jobmigo` |
| Variable | `SITE_URL` | `https://usejobmigo.com` or `https://staging.usejobmigo.com` |

Use a **different** SSH key for each server. On `production` limit *Deployment
branches* to `main`. Because you asked for production to deploy by itself once staging
passes, do not add required reviewers; add them if you ever want one click before
production.

Application secrets (Paystack, model keys, Resend) are not in GitHub. They stay in
`deploy/.env.production` on each server.

### 5. Oracle: the servers

Create two Arm VMs (VM.Standard.A1.Flex; 1 OCPU / 6 GB each, which is all that is free: 2 OCPU
and 12 GB in total; Ubuntu 24.04; add your SSH public key). Then, in the console for the
virtual network's Security List, add ingress rules for TCP **80** and **443** from
`0.0.0.0/0`. Port 22 must stay reachable from GitHub's runners (they use changing
addresses), so key-only login on 22 is what protects it.

Reserve a public IP for each VM so it does not change when it restarts.

In Cloudflare DNS, add proxied **A** records: `usejobmigo.com` to the production IP and
`staging` to the staging IP. Set SSL/TLS mode to **Full (strict)** once Caddy has its
certificates.

On each server, as `ubuntu`:

```bash
sudo apt-get update && sudo apt-get install -y git
git clone https://github.com/A7-studio/jobmigo.git /tmp/jobmigo-bootstrap
sudo /tmp/jobmigo-bootstrap/deploy/bootstrap-server.sh --dry-run   # read what it will do
sudo /tmp/jobmigo-bootstrap/deploy/bootstrap-server.sh
```

(If the repository is private, clone with a deploy key as in step 6, or copy
`bootstrap-server.sh` to the server with `scp`.)

### 6. A deploy key on each server, and a key for GitHub to log in with

As `deploy` on the server:

```bash
ssh-keygen -t ed25519 -f ~/.ssh/github_read -N "" -C "jobmigo-server-read"
cat ~/.ssh/github_read.pub
```

GitHub repo, Settings, Deploy keys, add that public key **without** write access.
Then:

```bash
printf 'Host github.com\n  IdentityFile ~/.ssh/github_read\n  IdentitiesOnly yes\n' >> ~/.ssh/config
chmod 600 ~/.ssh/config
git clone git@github.com:A7-studio/jobmigo.git /srv/jobmigo
cd /srv/jobmigo && git checkout staging        # production: main
```

On your laptop, make the key GitHub Actions uses to log in to that server:

```bash
ssh-keygen -t ed25519 -f jobmigo-staging-deploy -C "github-actions-staging" -N ""
ssh-copy-id -i jobmigo-staging-deploy.pub deploy@SERVER_IP   # or append it to ~deploy/.ssh/authorized_keys
ssh-keyscan -t ed25519 SERVER_IP                              # this output is SSH_KNOWN_HOSTS
```

Paste the private key into the matching Environment secret, then delete it from your
laptop (or keep it only in a password manager). Repeat for production with its own key.

### 7. Settings file and a first deploy by hand

On each server: `cp deploy/.env.production.example deploy/.env.production`, fill it in
(see `docs/deploy.md` section 7), and add:

```
IMAGE_REGISTRY=ghcr.io/a7-studio/jobmigo
PRE_DEPLOY_BACKUP=true          # production; optional on staging
NOINDEX=true                    # staging only
```

Let the server pull images. In GitHub, your profile, Settings, Developer settings,
Personal access tokens, fine-grained or classic with only **read:packages**, then as
`deploy` on the server:

```bash
echo "TOKEN" | docker login ghcr.io -u YOUR_GITHUB_USERNAME --password-stdin
```

The first images exist after the first push to `staging` builds them. Run
`./deploy/deploy.sh` by hand after that once so you know it works before relying on the
automation, then check `curl -fsS https://staging.usejobmigo.com/readyz`.

Install the nightly backup timer as described in `docs/deploy.md` section 10 (staging
may skip it).

## Production practices in this pipeline

| Practice | Where |
| --- | --- |
| Build once, deploy the same image everywhere | `build.yml`, `deploy.sh --sha` |
| Vulnerability scan blocks the release | Trivy in `build.yml`; `npm audit` and `pip-audit` in `ci.yml` |
| Secret scan | gitleaks in `ci.yml` |
| Image provenance and SBOM attached | `build.yml` |
| Actions pinned to commit ids, updated by Dependabot | every workflow, `dependabot.yml` |
| Least privilege tokens | `permissions:` on every workflow and job |
| Staging gate before production | `promote` job |
| No direct pushes to production | ruleset on `main`; only the promote app may push |
| Backup before each production deploy | `PRE_DEPLOY_BACKUP`, `backup.sh` |
| Health check, automatic rollback, manual rollback | `deploy.sh`, workflow_dispatch |
| Post-deploy checks from outside | `smoke.sh` |
| One deploy at a time per server | `concurrency:` |
| SSH host key pinned, one key per server | `SSH_KNOWN_HOSTS`, step 6 |
| Secrets never in GitHub or the repo | Environments; `.env.production` on the server |
| Staging out of search engines | `NOINDEX=true` |
| Container logs rotated | `docker-compose.prod.yml` |
| Automatic OS security updates, fail2ban | `bootstrap-server.sh` |

Not included on purpose: CodeQL and GitHub secret scanning push protection (they need a
paid GitHub plan for private repositories); end-to-end browser tests (add them to
`deploy.yml` after the staging deploy when they exist); blue-green or zero-downtime
deploys (a deploy restarts the containers for a few seconds, which is fine at this size).

## Notes

- Staging needs its own server, its own database and Paystack **test** keys.
- The tests use a throwaway Postgres in the workflow. Nothing in CI touches a real
  database or reads a real key.
- Building arm64 images on GitHub's Intel runners uses emulation and takes longer
  (expect 10 to 20 minutes the first time, less with the layer cache). If you have an Arm
  runner, set the repository variable `BUILD_RUNNER` to its label.
