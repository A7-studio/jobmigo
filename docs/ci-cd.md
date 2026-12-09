# CI/CD with GitHub Actions

Four files in `.github/`:

| File | When | What |
| --- | --- | --- |
| `workflows/ci.yml` | every pull request into `staging` or `main`; also called by the deploy workflow | Web: format, types, lint, tests, build. Engine: format, lint, types, tests. Docker images build. Security: `npm audit`, `pip-audit`, secret scan. Postgres 17 runs beside the tests. |
| `workflows/build.yml` | called by the deploy workflow | Builds the web and engine images for **amd64** (the Contabo server), pushes them to GitHub's container registry tagged with the commit id, and scans them with Trivy. A fixable HIGH or CRITICAL vulnerability fails the release. |
| `workflows/deploy.yml` | a push to `staging` or `main`; or run by hand | `staging`: CI only. `main`: CI, build, deploy to production, smoke test. |
| `dependabot.yml` | weekly | Update pull requests for npm, Python, Docker and the actions themselves, into `staging`. |

## How a change reaches production

There is one server, production. You test on your own machine.

```
feature branch --> local main      (run the Verify command)
                      |
                      v   git push origin main:staging
                    CI only        (nothing is deployed)
                      |
                      v   pull staging, try it locally
                      |
                      v   git push origin main
        CI -> build + scan images -> backup -> deploy PRODUCTION -> smoke test
```

- **The image is the commit.** The image tag is the commit id, so the server runs
  exactly what CI built and scanned.
- **Nothing is deployed after a failure.** If CI, the build or the scan fails, the server
  is not touched.
- **Deploy on the server** (`deploy/deploy.sh --sha <commit>`): back up the database,
  pull that commit's images, start them, wait until the web and engine containers are
  healthy. If they are not, the previous commit is put back and the workflow fails.
  Migrations run when the containers start, so a bad migration also means "unhealthy,
  rolled back". Rolling back the code does not undo a migration, so write migrations that
  the previous version still works with (add columns, do not rename or drop in the same
  release). `deploy.sh` itself updates when it pulls, so a change to the script takes
  effect on the deploy after the one that brought it.
- **Smoke test** (`deploy/smoke.sh`): `/readyz`, home, sign-in, pricing, privacy and terms
  answer 200; the billing webhook refuses an unsigned request; HSTS and `nosniff` are set.
- **One deploy at a time.** A second waits instead of racing the first.
- **Rollback by hand:** Actions, Deploy, Run workflow, pick `production`, tick *rollback*.
  It needs the previous commit's images, which stay in the registry.
- **Tell me when it fails (optional):** add a `NOTIFY_WEBHOOK_URL` secret (a Slack-style
  incoming webhook) and failed releases post a link to the run.

### What you give up without staging

Nothing rehearses a release on a real server. A mistake that only shows there (a missing
setting, a proxy problem, a migration that fails on real data) shows up in production.
The backup, the health check and the rollback are what protect you.

## One-time setup

Follow the steps in order. Steps 1 and 2 are on GitHub, 3 to 5 on the server.

### 1. Branch rules (optional)

Settings, Rules, Rulesets, for `main`: block force pushes and branch deletion. Do not
require pull requests, or `git push origin main` will be refused.

### 2. The GitHub Environment

Settings, Environments: make `production` and add:

| Kind | Name | Value |
| --- | --- | --- |
| Secret | `SSH_PRIVATE_KEY` | contents of the key GitHub logs in with (step 4) |
| Secret | `SSH_KNOWN_HOSTS` | the `ssh-keyscan` line for the server |
| Secret | `SSH_HOST` | the server's public IP |
| Secret | `SSH_USER` | `deploy` |
| Variable | `APP_DIR` | `/srv/jobmigo` |
| Variable | `SITE_URL` | `https://usejobmigo.com` |

Limit *Deployment branches* to `main`.

Application secrets (Paystack, model keys, Resend) are not in GitHub. They stay in
`deploy/.env.production` on the server.

If you set the repository variable `BUILD_PLATFORMS` to `linux/arm64` earlier, delete it.

### 3. The server

A Contabo Cloud VPS (x86, 8 GB) with Ubuntu 24.04. In Cloudflare DNS, add a proxied
**A** record for `usejobmigo.com` pointing at its IP. Set SSL/TLS mode to
**Full (strict)** once Caddy has its certificate.

Log in as `root` and run:

```bash
apt-get update && apt-get install -y git
git clone https://github.com/A7-studio/jobmigo.git /tmp/jobmigo-bootstrap
/tmp/jobmigo-bootstrap/deploy/bootstrap-server.sh --dry-run   # read what it will do
/tmp/jobmigo-bootstrap/deploy/bootstrap-server.sh
```

### 4. A key to read the repo, and a key for GitHub to log in with

On the server, `su - deploy`, then:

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
cd /srv/jobmigo && git checkout main
```

On your laptop, make the key GitHub Actions uses to log in:

```bash
ssh-keygen -t ed25519 -f jobmigo-deploy -C "github-actions" -N ""
ssh root@SERVER_IP 'cat >> /home/deploy/.ssh/authorized_keys && chown deploy:deploy /home/deploy/.ssh/authorized_keys && chmod 600 /home/deploy/.ssh/authorized_keys' < jobmigo-deploy.pub
ssh-keyscan -t ed25519 SERVER_IP      # this output is SSH_KNOWN_HOSTS
```

Paste the private key into `SSH_PRIVATE_KEY`, then delete it from your laptop (or keep it
only in a password manager).

Contabo allows root login with a password. Once you can log in with your own SSH key,
turn password login off (`PasswordAuthentication no` in `/etc/ssh/sshd_config`).

### 5. Settings file and the first deploy

Push `main` once (`git push origin main`). CI builds the images; the deploy step fails
until the server is ready, which is expected.

On the server, as `deploy`, in `/srv/jobmigo`:

```bash
./deploy/setup-env.sh
```

It asks for each setting, generates the passwords and writes `deploy/.env.production`.
Run it again any time to change a value, then `./deploy/deploy.sh` to apply it. Have
ready: the Resend key, your AI model names and key, and an R2 bucket for CV files with
its access keys (`docs/deploy.md` sections 5 and 6 explain the accounts).

Leave the Paystack key empty until you are ready to charge: production refuses a test key.

Let the server pull images. In GitHub, your profile, Settings, Developer settings,
Personal access tokens, with only **read:packages**, then on the server:

```bash
echo "TOKEN" | docker login ghcr.io -u YOUR_GITHUB_USERNAME --password-stdin
```

Run `./deploy/deploy.sh` by hand, then check `curl -fsS https://usejobmigo.com/readyz`.

**Then turn backups on.** Set up the backup destination and the nightly timer
(`docs/deploy.md` section 10), and add `PRE_DEPLOY_BACKUP=true` to
`deploy/.env.production`. Add it after the first deploy, not before: there is no database
to back up until then, so the deploy would stop.

## Adding staging back

Worth it once people are paying. You need:

1. A second server (steps 3 to 5, with `NOINDEX=true`, Paystack **test** keys, and
   `git checkout staging`).
2. A `staging` GitHub Environment with that server's values.
3. A GitHub App allowed to move `main` (repository permission **Contents: Read and
   write**), with its `PROMOTE_APP_ID` and `PROMOTE_APP_PRIVATE_KEY` as repository
   secrets. A push made with the default token would not start the production deploy.
4. The repository variable `STAGING_ENABLED` set to `true`.

A push to `staging` then deploys there, and if everything passes, fast-forwards `main` to
the same commit. Set `AUTO_PROMOTE` to `false` to promote by hand instead.

## Production practices in this pipeline

| Practice | Where |
| --- | --- |
| The server runs the exact image CI built | `build.yml`, `deploy.sh --sha` |
| Vulnerability scan blocks the release | Trivy in `build.yml`; `npm audit` and `pip-audit` in `ci.yml` |
| Secret scan | gitleaks in `ci.yml` |
| Image provenance and SBOM attached | `build.yml` |
| Actions pinned to commit ids, updated by Dependabot | every workflow, `dependabot.yml` |
| Least privilege tokens | `permissions:` on every workflow and job |
| CI must pass before anything is deployed | `needs:` in `deploy.yml` |
| Backup before each production deploy | `PRE_DEPLOY_BACKUP`, `backup.sh` |
| Health check, automatic rollback, manual rollback | `deploy.sh`, workflow_dispatch |
| Post-deploy checks from outside | `smoke.sh` |
| One deploy at a time | `concurrency:` |
| SSH host key pinned | `SSH_KNOWN_HOSTS`, step 4 |
| Secrets never in GitHub or the repo | Environments; `.env.production` on the server |
| Container logs rotated | `docker-compose.prod.yml` |
| Automatic OS security updates, fail2ban | `bootstrap-server.sh` |

Not included on purpose: CodeQL and GitHub secret scanning push protection (they need a
paid GitHub plan for private repositories); end-to-end browser tests (add them to
`ci.yml` when they exist); blue-green or zero-downtime
deploys (a deploy restarts the containers for a few seconds, which is fine at this size).

## Notes

- The tests use a throwaway Postgres in the workflow. Nothing in CI touches a real
  database or reads a real key.
- Dependabot opens its pull requests into `staging`.
