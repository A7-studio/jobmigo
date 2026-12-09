# Deploying Jobmigo

This is the founder's checklist for putting Jobmigo on one small server behind
Cloudflare. The repository does the engineering; the steps below are the ones that
need your accounts. Do them in order. Where a price, a limit or a screen in a
provider's dashboard may have changed, it says **verify**.

**Releasing through GitHub Actions (the current setup, one Contabo server):** follow
`docs/ci-cd.md` for the server, the code and the first deploy, in place of sections 2, 3
and 8 here. It uses the user `deploy` and the folder `/srv/jobmigo`, so read those where
this guide says `jobmigo` and `/opt/jobmigo`. The other sections still apply.

What you end up with: Caddy (HTTPS) in front of the app and Postgres on one VPS,
Cloudflare in front of Caddy, nightly encrypted database backups in object storage,
and `deploy/deploy.sh` for updates and rollbacks.

Cost to expect (**verify** current prices): the domain about 10 to 12 US dollars a
year, a 2 vCPU / 4 GB server about 5 to 20 US dollars a month, Resend and Cloudflare
free tiers to start, object storage a few cents.

## 0. What you need on your laptop

- A terminal with `ssh`.
- `age` (`brew install age` on macOS) to make the backup key.
- A private Git repository for this code (GitHub or GitLab). The repo has no remote
  yet: create an empty private repo and push this one to it.
- A password manager for the backup private key and the server passwords.

## 1. Buy the domain

1. Cloudflare dashboard, Domain Registration, Register Domains, search `usejobmigo.com`
   and buy it. Cloudflare charges wholesale price and puts DNS on Cloudflare
   automatically. (Another registrar works too: then add the domain to Cloudflare and
   change the nameservers.)
2. Before buying, search the trademark databases for an existing "Jobmigo" mark.

## 2. Create the server

1. Pick a provider and region closest to Kenya that fits your budget (Hetzner,
   DigitalOcean, Vultr, Linode, Lightsail Cape Town; **verify** price and stock).
   Choose Ubuntu 24.04 LTS, 2 vCPU, 4 GB RAM, 40 GB disk or more. Add your SSH public
   key during creation.
2. Note the server's public IPv4 address. Log in as root once:

   ```bash
   ssh root@SERVER_IP
   ```

3. Create a non-root user, lock down SSH, and turn on the firewall:

   ```bash
   adduser --disabled-password --gecos "" jobmigo
   usermod -aG sudo jobmigo
   mkdir -p /home/jobmigo/.ssh && cp ~/.ssh/authorized_keys /home/jobmigo/.ssh/
   chown -R jobmigo:jobmigo /home/jobmigo/.ssh && chmod 700 /home/jobmigo/.ssh
   echo "jobmigo ALL=(ALL) NOPASSWD:ALL" > /etc/sudoers.d/jobmigo
   sed -i 's/^#\?PasswordAuthentication.*/PasswordAuthentication no/; s/^#\?PermitRootLogin.*/PermitRootLogin no/' /etc/ssh/sshd_config
   systemctl restart ssh
   ufw default deny incoming && ufw allow 22/tcp && ufw allow 80/tcp && ufw allow 443/tcp && ufw --force enable
   apt-get update && apt-get install -y unattended-upgrades fail2ban
   ```

   Open a second terminal and check `ssh jobmigo@SERVER_IP` works **before** closing
   the root session.

4. Install Docker (follow the official steps for Ubuntu at
   `https://docs.docker.com/engine/install/ubuntu/`), then:

   ```bash
   sudo usermod -aG docker jobmigo   # log out and back in afterwards
   docker compose version            # must work
   ```

## 3. Get the code onto the server

1. On your laptop push the repository to your private Git host.
2. On the server, as `jobmigo`, create a read-only deploy key and add it to the
   repository (GitHub: Settings, Deploy keys):

   ```bash
   ssh-keygen -t ed25519 -f ~/.ssh/jobmigo_deploy -N ""
   cat ~/.ssh/jobmigo_deploy.pub     # paste into the deploy keys page
   printf 'Host github.com\n  IdentityFile ~/.ssh/jobmigo_deploy\n' >> ~/.ssh/config
   sudo mkdir -p /opt/jobmigo && sudo chown jobmigo:jobmigo /opt/jobmigo
   git clone git@github.com:YOUR_ORG/jobmigo.git /opt/jobmigo
   ```

## 4. DNS in Cloudflare

1. DNS, Add record: type `A`, name `@`, IPv4 = the server IP, **Proxy status: DNS only
   (grey cloud) for now**. Caddy needs to answer the certificate challenge directly the
   first time.
2. Add `www` as a `CNAME` to `@` (also DNS only for now). You can add a redirect rule
   from `www` to the root domain later.

## 5. Email: Resend and your contact address

Email is needed to sign in: without `RESEND_API_KEY`, `MAIL_FROM` and a verified
domain, only Google sign-in works. Each email sign-in sends one message, so watch
Resend's daily limit (**verify**).

1. Create a Resend account (resend.com), Domains, Add domain `usejobmigo.com`. Resend
   shows the DNS records (SPF, DKIM, and optionally DMARC). Add each in Cloudflare DNS
   exactly as shown, with **DNS only**. Click Verify in Resend. (**Verify** the record
   names in Resend; they differ by region.)
2. Add a DMARC record if Resend did not: type `TXT`, name `_dmarc`, value
   `v=DMARC1; p=none; rua=mailto:hello@usejobmigo.com` (tighten to `quarantine` after a
   few weeks of clean sending).
3. API Keys, Create API key with sending access. Keep it for step 8. Sender address:
   `Jobmigo <hello@usejobmigo.com>`.
4. Cloudflare dashboard, Email, Email Routing, enable it for the domain and create
   `hello@usejobmigo.com` forwarding to your Gmail (Cloudflare asks you to verify the
   destination address). This is also the `CONTACT_EMAIL` shown on the site.

## 6. Backup storage and keys

1. Cloudflare dashboard, R2, create a bucket `jobmigo-backups` (**verify** the free
   allowance and that you need to add a payment method). Create an API token with
   Object Read and Write on that bucket and note the Access Key ID, Secret and the
   account's S3 endpoint.
2. On the server install the tools and make an `rclone` remote called `r2`:

   ```bash
   sudo apt-get install -y rclone age
   rclone config    # n) New remote, name: r2, type: s3, provider: Cloudflare,
                    # paste the keys, endpoint: https://ACCOUNT_ID.r2.cloudflarestorage.com
   rclone lsd r2:   # must list your bucket
   ```

3. **On your laptop** (not the server) make the backup key pair:

   ```bash
   age-keygen -o jobmigo-backup.key
   ```

   The line starting `age1...` printed (also inside the file as "public key") is the
   public key for the server. The file `jobmigo-backup.key` is the **private** key:
   put it in your password manager and keep a second copy offline. Without it the
   backups cannot be read; the server never needs it.

## 7. Configure the server

```bash
cd /opt/jobmigo/deploy
cp .env.production.example .env.production
chmod 600 .env.production
openssl rand -hex 24    # run twice: one for POSTGRES_PASSWORD, one for BETTER_AUTH_SECRET
openssl rand -hex 32    # once more: ENGINE_TOKEN, the secret the web app and the AI engine share
nano .env.production
```

Fill in: `SITE_ADDRESS=usejobmigo.com`, `BETTER_AUTH_URL` and `PUBLIC_URL` as
`https://usejobmigo.com`, the three secrets (including `ENGINE_TOKEN`, at least 32
characters; `deploy.sh` refuses to run without it), `RESEND_API_KEY`, `MAIL_FROM`,
`CONTACT_EMAIL`, `BACKUP_REMOTE=r2:jobmigo-backups`, `AGE_RECIPIENT=age1...`. Leave
`TRUST_PROXY_HEADERS=false` and `CLOUDFLARE_ONLY=false` for now.

Also set `PAYSTACK_SECRET_KEY` (live key) and the AI model and key lines. The rest of
the file is optional: Google sign-in, faster AI for passes, SerpApi, ReliefWeb, Hunter,
Sentry and PostHog. The web container reads the whole file; the engine only gets the
variables listed under `engine:` in `deploy/docker-compose.prod.yml`, so a new engine
setting must be added there too.

## 8. First deploy

```bash
cd /opt/jobmigo
./deploy/deploy.sh --dry-run   # read what it will do
./deploy/deploy.sh
```

It builds the image, starts the database, applies migrations, starts the app and
Caddy, and waits for the app to be healthy. If it is not healthy in two minutes it
puts the previous version back and exits with an error. On a first deploy there is no
previous version, so read the logs:

```bash
docker compose --env-file deploy/.env.production -f deploy/docker-compose.prod.yml logs --tail=100
```

## 9. Turn on the Cloudflare proxy

1. Check `https://usejobmigo.com` loads over HTTPS (Caddy fetched a certificate).
2. In Cloudflare DNS switch the `@` and `www` records to **Proxied** (orange cloud).
3. SSL/TLS, Overview: set the mode to **Full (strict)**.
4. Check the site still loads. Then lock the origin so only Cloudflare can reach it:
   in `deploy/.env.production` set `CLOUDFLARE_ONLY=true` and
   `TRUST_PROXY_HEADERS=true` **together**, then `./deploy/deploy.sh` again. The
   second setting makes the waitlist and sign-in rate limits trust Cloudflare's header, which is
   only safe because the first makes direct requests fail.
5. About the firewall: Docker publishes Caddy's ports itself and bypasses `ufw`, so
   `ufw` rules for ports 80 and 443 do **not** limit who can reach the site. The
   control is `CLOUDFLARE_ONLY=true` (Caddy returns 403 to any request whose network
   address is not in Cloudflare's published ranges). For an extra layer, use your
   server provider's cloud firewall (outside Docker) to allow 80 and 443 only from
   `https://www.cloudflare.com/ips-v4` and `ips-v6` (**verify** your provider
   supports this). Leave port 22 limited to your own address if you can.
6. Cloudflare occasionally changes its ranges (they announce it; check every few
   months). To refresh: on **your laptop** run `./deploy/update-cloudflare-ips.sh`,
   review the change in `deploy/caddy/cloudflare-ips.caddy`, commit and push it, then
   run `./deploy/deploy.sh` on the server (it reloads Caddy). The script refuses a
   list that is empty or malformed.

## 10. Backups

```bash
cd /opt/jobmigo
./deploy/backup.sh            # must end with "removed backups older than 30d"
rclone ls r2:jobmigo-backups  # the new file ends in .sql.gz.age
sudo cp deploy/jobmigo-backup.service deploy/jobmigo-backup.timer /etc/systemd/system/
sudo systemctl daemon-reload && sudo systemctl enable --now jobmigo-backup.timer
systemctl list-timers jobmigo-backup.timer
```

**Failure alerts.** A timer that fails, or never fires, is silent by default. Make a free
check at [healthchecks.io](https://healthchecks.io) (**verify** current free limits):
period 1 day, grace 2 hours, and add your email or phone as the alert. Put its ping URL
in `deploy/.env.production` as `HEALTHCHECK_URL=https://hc-ping.com/...` (treat it as a
secret; it is not in the example file, add the line yourself). `backup.sh` then pings
`/start`, then the URL on success or `/fail` on failure, so a failed run and a missing
run both alert you. A ping that cannot be delivered never fails the backup. Test it once
by running `./deploy/backup.sh` and watching the check turn green, then break
`BACKUP_REMOTE` for one run and watch it turn red.

(Without systemd, a cron line works: `30 2 * * * /opt/jobmigo/deploy/backup.sh >> /var/log/jobmigo-backup.log 2>&1`.)

**Restore drill, do this once before launch and then every few months.** It proves the
backups can be read. The private key stays off the server except for the minutes this
takes:

```bash
# 1. On your laptop: copy the private key to the server's home directory
scp ~/jobmigo-backup.key jobmigo@SERVER_IP:~/backup.key

# 2. On the server: pick the newest backup and restore it into a scratch database
cd /opt/jobmigo
rclone lsf r2:jobmigo-backups | sort | tail -3
AGE_IDENTITY_FILE=~/backup.key ./deploy/restore.sh jobmigo-YYYYMMDDTHHMMSSZ.sql.gz.age
# it prints the scratch database name, e.g. jobmigo_restore_20261107120000

# 3. Check it has your data (replace the name), then drop it and delete the key
docker compose --env-file deploy/.env.production -f deploy/docker-compose.prod.yml exec -T db \
  psql -U jobmigo -d jobmigo_restore_20261107120000 -c "select count(*) from waitlist_signup"
docker compose --env-file deploy/.env.production -f deploy/docker-compose.prod.yml exec -T db \
  psql -U jobmigo -d postgres -c 'drop database "jobmigo_restore_20261107120000"'
shred -u ~/backup.key
```

A failed restore (wrong key, wrong file name, corrupt download) removes its scratch
database and changes nothing else.

**Disaster recovery: replace the live database.** Only when the live data is lost or
damaged. Stop the app first, run the same command with `--into-live` and type the
confirmation sentence. The restored copy is checked in a scratch database first, then
swapped in by renaming. The old live database is kept as
`jobmigo_before_restore_<time>`:

```bash
docker compose --env-file deploy/.env.production -f deploy/docker-compose.prod.yml stop web
AGE_IDENTITY_FILE=~/backup.key ./deploy/restore.sh jobmigo-YYYYMMDDTHHMMSSZ.sql.gz.age --into-live
docker compose --env-file deploy/.env.production -f deploy/docker-compose.prod.yml start web
```

Check the site, then drop the old database once you are sure.

## 11. Verification checklist

Tick each one on the real server before posting on LinkedIn.

| Check | How | Expected |
|---|---|---|
| HTTPS and certificate | open `https://usejobmigo.com` | padlock, no warning |
| Redirect from http | `curl -sI http://usejobmigo.com` | redirects to https |
| Security headers | `curl -sI https://usejobmigo.com` | HSTS, nosniff, X-Frame-Options, Referrer-Policy, Permissions-Policy |
| Direct-to-origin blocked | `curl -sk https://SERVER_IP -H 'Host: usejobmigo.com'` | 403 (after step 9.4) |
| Health | `curl https://usejobmigo.com/healthz` and `/readyz` | `{"status":"ok"}` |
| Share card | paste the URL into LinkedIn Post Inspector (linkedin.com/post-inspector) | title, description and the 1200 by 630 image |
| Waitlist join | join with an address you own | success message |
| Confirmation email | check inbox and spam | arrives from `MAIL_FROM`, link opens the confirm page |
| Confirm | press "Confirm my email" | "You're on the list" |
| Unsubscribe | open the unsubscribe link, press the button | "You are unsubscribed" |
| Rate limit | submit six joins quickly from one connection | the sixth shows the "too many attempts" message |
| Backup and restore | steps in section 10 | a file in the bucket; scratch restore row counts match |
| Uptime monitor | section 12 | alerts when you stop the app |

## 12. Uptime monitoring

Create a free monitor (UptimeRobot or Better Stack; **verify** current free limits)
for `https://usejobmigo.com/healthz` every 5 minutes with email alerts to you.

## 13. Everyday operations

| Task | Command (on the server, in `/opt/jobmigo`) |
|---|---|
| Deploy the latest commit | `./deploy/deploy.sh` |
| Roll back to the commit before the current one (it keeps the last two good deploys) | `./deploy/deploy.sh --rollback` |
| Look at logs | `docker compose --env-file deploy/.env.production -f deploy/docker-compose.prod.yml logs -f web` |
| See waitlist signups | `docker compose --env-file deploy/.env.production -f deploy/docker-compose.prod.yml exec db psql -U jobmigo -d jobmigo -c "select email, status, source, created_at from waitlist_signup order by created_at"` |
| Count by source | same, with `select source, status, count(*) from waitlist_signup group by 1,2` |
| Restart | `docker compose --env-file deploy/.env.production -f deploy/docker-compose.prod.yml restart web` |

Database migrations only go forward. A rollback restores the previous code, not the
previous data. A change that deletes or reshapes data must come with its own restore
note in its feature.

**Before the deploy that removes passwords (web migration `0010_remove_passwords`).** It
deletes every stored password and cannot be undone. On a server that already has
accounts:

1. Run `./deploy/backup.sh` and check it ends with "removed backups older than 30d".
2. Count password accounts whose address was never confirmed. After the deploy they are
   signed out and get in only with a code sent to that address, so anyone who cannot
   receive mail there is locked out:

   ```bash
   docker compose --env-file deploy/.env.production -f deploy/docker-compose.prod.yml exec -T db \
     psql -U jobmigo -d jobmigo -c "select count(*) from auth_user u where not u.email_verified and exists (select 1 from auth_account a where a.user_id = u.id and a.provider_id = 'credential') and not exists (select 1 from auth_account g where g.user_id = u.id and g.provider_id <> 'credential')"
   ```

3. If the count is above zero, decide whether those people need a message first. To undo
   the migration, restore the backup (section 10).

## 14. When something fails

| Symptom | Likely cause and fix |
|---|---|
| `deploy.sh` says the web container is not healthy | read the web logs; a bad `.env.production` value or a failed migration is the usual cause; fix it and deploy again |
| Site shows a Cloudflare 52x error | the origin is down or Caddy has no certificate: check `docker compose ... ps` and Caddy's logs; temporarily set the DNS records to DNS only |
| Caddy cannot get a certificate | DNS must point at the server with the grey cloud, and ports 80 and 443 must be open |
| Confirmation emails do not arrive | check Resend's Logs page, the domain's verified status, and spam; the app logs `waitlist email failed` when a send fails |
| Everyone gets "too many attempts" | `TRUST_PROXY_HEADERS` is true without Cloudflare in front, or the global limit (60 joins per 10 minutes) was hit by a flood: check the logs |
| Backup fails | run `./deploy/backup.sh` by hand and read the message; check `rclone lsd r2:` and that `AGE_RECIPIENT` starts with `age1` |
| Disk is full | `docker system df`, then `docker image prune -a` (keeps running containers) |

## 15. What is not covered yet

CI, a container registry, error tracking (Sentry), metrics, a second server, a managed
database and a staging environment. They are later work; none is needed for the
waitlist launch.

## Payments (Paystack)

People buy passes on **Plan and billing** (`/billing`). The price cards on the home page and
Pricing link there. Paying happens on Paystack's own page, then the person comes back to
`/billing/return`, which confirms the payment and turns the pass on.

1. Paystack dashboard, Settings, API Keys & Webhooks. Copy the **secret** key into
   `PAYSTACK_SECRET_KEY`: `sk_live_...` on production, `sk_test_...` on your laptop (in
   `../.env`). Without it every pay button says "Payments are not open yet."
2. On the same page set the **Webhook URL** to `https://usejobmigo.com/api/billing/webhook`.
   The webhook turns the pass on even when someone closes the tab after paying. Requests
   without Paystack's signature are refused. On your laptop the webhook never arrives
   (Paystack cannot reach localhost); the pass still turns on from the return page after
   you pay. `deploy.sh` refuses to run when production holds an `sk_test_` key, so test
   payments cannot hand out real passes.
   A **restricted** key (`rk_test_...` / `rk_live_...`) also works. Give it **Transactions:
   Write** only. It cannot verify webhooks, so also generate the **webhook signing secret**
   under Developers, API configuration (test and live each have their own) and set it as
   `PAYSTACK_WEBHOOK_SECRET=whsec_...`.
3. Callback URL: leave it empty; each payment sends its own (`PUBLIC_URL` + `/billing/return`).
4. Test with Paystack's test cards and test M-Pesa numbers on your laptop before going
   live (**verify** the current test numbers in Paystack's docs). Then make one small real
   payment on production to check the webhook.

Kenya passes (Starter, Plus, Pro; 30 days) are charged in shillings by mobile money only,
so enable M-Pesa on the Paystack account. Dollar passes are charged by card.

One pass runs at a time. The same pass adds its days. A bigger one starts at once, with
unused days turned into days of it by price (never more days than were left). A pass
starts with an allowance, and a new one starts after each 30 days it runs. Checkout
refuses a smaller one while a bigger one runs; if one is paid anyway (two tabs, a late
payment), it becomes days of the running pass by price. Staff grants in Admin, Passes still refuse a smaller pass.

## Faster AI for paid passes

Optional. While someone's pass is running, their AI calls use these instead of
`AI_CHEAP_MODEL` / `AI_STRONG_MODEL`. Unset means everyone shares the same models.

| Variable | Example |
| --- | --- |
| `AI_PAID_CHEAP_MODEL` | `openrouter/<fast-model-id>` |
| `AI_PAID_CHEAP_PRICE` | `0.10,0.40` (USD per million tokens in, out) |
| `AI_PAID_STRONG_MODEL` | `openrouter/<fast-model-id>` |
| `AI_PAID_STRONG_PRICE` | `0.30,1.20` |

The same provider key is used (for OpenRouter, `OPENROUTER_API_KEY`). If the paid model
fails to answer, that call falls back to the normal model once, so a paying person still
gets a result. Each call is recorded with the model that answered, so the AI cost page
shows the split. CV reading at upload still uses `AI_CHEAP_MODEL` for everyone.

## Invites and promo codes

- **Invites.** Each person's link is `https://usejobmigo.com/?ref=CODE` (Settings, "Invite a
  friend"). The code is kept in the visitor's browser for 30 days and claimed when they make
  an account (accounts older than 7 days cannot claim). When the friend's first pass payment
  is granted, the friend's pass gets 7 more days and the inviter's running pass gets 7 more
  (or 7 days of the smallest pass in the friend's currency if they have none), at most 10 rewards per inviter. The inviter gets an
  email. Rows are in `referral`; if a reward fails, the log says `referral reward failed` and
  staff add the days from Admin, Passes.
- **Promo codes.** Staff with `users.write` make them in Admin, Passes, Promo codes: 1 to 90%
  off, an optional limit on uses and an end date. A use counts when the payment is granted,
  and each person can use a code once. Checking codes is limited to 10 tries per 15 minutes
  per person. The order keeps `promo_code` and `discount_minor`.

## Lifecycle emails

The web server sends welcome, daily-jobs, pass-ending and win-back emails from a loop that
runs once an hour (`web/src/server/lifecycle.ts`). Each is recorded in `email_log`, so it
goes once. They need `RESEND_API_KEY` and `MAIL_FROM`; locally they print to the dev log.
To pause them on a server, set `LIFECYCLE_EMAILS=off` and restart the web container.
Web migrations `0008_lifecycle_emails` and `0009_referrals_promos` and engine migration `0028_myjobmag` must be applied (`npm run db:migrate`).

## Error alerts and product events

All optional; without them nothing is sent.

| Variable | Where | What |
|---|---|---|
| `SENTRY_DSN` | web and engine | Server errors to Sentry (type and stack only, scrubbed) |
| `SENTRY_DSN_BROWSER` | web | Browser crashes; can be a separate Sentry project |
| `WHATSAPP_ACCESS_TOKEN` | engine | Meta system-user token for the WhatsApp Cloud API. With the next one, switches WhatsApp on |
| `WHATSAPP_PHONE_NUMBER_ID` | engine | The sending number's id (not the number) from Meta's WhatsApp setup |
| `WHATSAPP_CODE_TEMPLATE` | engine | Name of the approved *authentication* template for the code. Default `jobmigo_verify` |
| `WHATSAPP_ALERT_TEMPLATE` | engine | Name of the approved *utility* template for job alerts. Default `jobmigo_new_jobs`. Two body variables: `{{1}}` the number of new matches, `{{2}}` the best match ("Title at Company"). Suggested text: `{{1}} new jobs match your search on Jobmigo. Best match: {{2}}. Open Jobmigo to review them.` Add a footer: `Turn off alerts in Settings.` |
| `WHATSAPP_LANGUAGE` | engine | The template's language code. Default `en` |
| `WHATSAPP_API_VERSION` | engine | Graph API version. Default `v21.0` |
| `POSTHOG_KEY` | web | Product events: signed_up, guest_started, cv_uploaded, fit_checked, kit_written, pass_bought, extension_connected, form_filled |
| `POSTHOG_HOST` | web | Defaults to `https://eu.i.posthog.com` |

Events are sent from the server with the account id only, no cookies and no person
profiles. Build funnels in PostHog from `signed_up` to `pass_bought`.
