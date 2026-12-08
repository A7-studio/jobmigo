#!/usr/bin/env bash
# Deploy the latest commit on this server, or roll back to the previous good commit.
#   deploy.sh              pull, build, restart, wait for healthy; roll back on failure
#   deploy.sh --dry-run    print each command without running it
#   deploy.sh --rollback   redeploy the commit that was good before the current one
#   deploy.sh --sha SHA    deploy exactly that commit (the one CI tested), not the branch tip
# With IMAGE_REGISTRY set in .env.production (for example ghcr.io/a7-studio/jobmigo) the
# server pulls the images CI built for the commit instead of building them itself, so
# staging and production run the same tested image.
# Run from the repository checkout on the server. Needs deploy/.env.production.
set -euo pipefail

here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
root="$(cd "$here/.." && pwd)"
env_file="${ENV_FILE:-$here/.env.production}"
last_good_file="$here/.last-good-commit"
previous_good_file="$here/.previous-good-commit"
compose=(docker compose --env-file "$env_file" -f "$here/docker-compose.prod.yml")
timeout="${DEPLOY_HEALTH_TIMEOUT:-120}"
reload_attempts=15

dry=false; rollback=false; sha=""
while [ "$#" -gt 0 ]; do
  case "$1" in
    --dry-run) dry=true ;;
    --rollback) rollback=true ;;
    --sha) shift; sha="${1:-}"; [[ "$sha" =~ ^[0-9a-f]{40}$ ]] || { echo "deploy: --sha needs a full 40-character commit id" >&2; exit 2; } ;;
    *) echo "deploy: unknown option: $1" >&2; exit 2 ;;
  esac
  shift
done

log() { echo "deploy: $*"; }
die() { echo "deploy: $*" >&2; exit 1; }
run() { echo "+ $*"; if ! $dry; then "$@"; fi; }

get_var() { grep -E "^$1=" "$env_file" | tail -n1 | cut -d= -f2- || true; }

[ -f "$env_file" ] || die "$env_file not found (copy deploy/.env.production.example and fill it in)"

# The database password goes into a URL, so it must be URL-safe (openssl rand -hex 24).
password="$(get_var POSTGRES_PASSWORD)"
[ -n "$password" ] || die "POSTGRES_PASSWORD is empty"
[[ "$password" =~ ^[A-Za-z0-9._~-]+$ ]] || die "POSTGRES_PASSWORD must use only letters, digits and . _ ~ - (generate one with: openssl rand -hex 24)"

# The web app and the AI engine share this secret; the engine refuses to start without it.
engine_token="$(get_var ENGINE_TOKEN)"
[ "${#engine_token}" -ge 32 ] || die "ENGINE_TOKEN must be at least 32 characters (generate one with: openssl rand -hex 32)"

# The waitlist rate limit may trust Cloudflare's header only when direct requests are refused.
if [ "$(get_var TRUST_PROXY_HEADERS)" = "true" ] && [ "$(get_var CLOUDFLARE_ONLY)" != "true" ]; then
  die "TRUST_PROXY_HEADERS=true requires CLOUDFLARE_ONLY=true"
fi

# Real money only on production: staging (NOINDEX=true) must use a Paystack test key, and
# production must not use one. An empty key is allowed (payments stay switched off).
paystack_key="$(get_var PAYSTACK_SECRET_KEY)"
if [ -n "$paystack_key" ]; then
  [[ "$paystack_key" =~ ^(sk|rk)_(test|live)_ ]] || die "PAYSTACK_SECRET_KEY must start with sk_test_, sk_live_, rk_test_ or rk_live_"
  if [[ "$paystack_key" == rk_* ]] && [[ "$(get_var PAYSTACK_WEBHOOK_SECRET)" != whsec_* ]]; then
    die "a restricted Paystack key (rk_) cannot verify webhooks; also set PAYSTACK_WEBHOOK_SECRET=whsec_..."
  fi
  if [ "$(get_var NOINDEX)" = "true" ] && [[ "$paystack_key" == ?k_live_* ]]; then
    die "staging (NOINDEX=true) must use a Paystack test key (sk_test_ or rk_test_), not a live key"
  fi
  if [ "$(get_var NOINDEX)" != "true" ] && [[ "$paystack_key" == ?k_test_* ]]; then
    die "production needs a Paystack live key (sk_live_ or rk_live_); this one is a test key"
  fi
fi

registry="$(get_var IMAGE_REGISTRY)"
if [ -n "$registry" ] && ! [[ "$registry" =~ ^[a-z0-9.:/_-]+$ ]]; then
  die "IMAGE_REGISTRY must be lowercase letters, digits and . : / _ - (for example ghcr.io/a7-studio/jobmigo)"
fi

if ! $dry && [ -n "$(git -C "$root" status --porcelain)" ]; then
  die "the checkout has local changes; commit or discard them first"
fi

service_health() {
  local id
  id="$("${compose[@]}" ps -q "$1" 2>/dev/null || true)"
  [ -n "$id" ] || { echo "missing"; return; }
  docker inspect --format '{{if .State.Health}}{{.State.Health.Status}}{{else}}{{.State.Status}}{{end}}' "$id"
}

wait_healthy() {
  $dry && { log "would wait up to ${timeout}s for the web and engine containers to be healthy"; return 0; }
  local waited=0 web="unknown" engine="unknown"
  while [ "$waited" -lt "$timeout" ]; do
    web="$(service_health web)"
    engine="$(service_health engine)"
    [ "$web" = "healthy" ] && [ "$engine" = "healthy" ] && return 0
    sleep 3; waited=$((waited + 3))
  done
  log "after ${timeout}s: web is '$web', engine is '$engine'"
  return 1
}

# Pick up Caddy config or Cloudflare range changes without recreating the container.
# A Caddy that has only just started is not ready for this yet, so keep trying for a
# while. One that still refuses has a configuration it cannot use: the deploy failed.
reload_caddy() {
  local cmd=("${compose[@]}" exec -T caddy caddy reload --config /etc/caddy/Caddyfile)
  echo "+ ${cmd[*]}"
  if $dry; then return 0; fi
  local attempt output=""
  for ((attempt = 1; attempt <= reload_attempts; attempt++)); do
    if output="$("${cmd[@]}" 2>&1)"; then return 0; fi
    [ "$attempt" -eq "$reload_attempts" ] || sleep 2
  done
  echo "$output" | tail -n 5 >&2
  log "Caddy did not reload its configuration after $reload_attempts tries"
  return 1
}

start_stack() {
  if [ -n "$registry" ]; then
    # The image tag is the commit id, so what runs is exactly what CI built and scanned.
    local tag
    tag="$(git -C "$root" rev-parse HEAD)"
    export WEB_IMAGE="$registry-web:$tag" ENGINE_IMAGE="$registry-engine:$tag"
    log "using images $WEB_IMAGE and $ENGINE_IMAGE"
    run "${compose[@]}" pull web engine || return 1
    run "${compose[@]}" up -d --no-build || return 1
  else
    run "${compose[@]}" up -d --build || return 1
  fi
  reload_caddy || return 1
  wait_healthy
}

# A backup before anything changes, so a bad migration can be undone from a restore.
# Production sets PRE_DEPLOY_BACKUP=true; a failed backup then stops the deploy.
pre_deploy_backup() {
  [ "$(get_var PRE_DEPLOY_BACKUP)" = "true" ] || return 0
  log "backing up the database before deploying"
  run "$here/backup.sh" || die "the pre-deploy backup failed; nothing was deployed"
}

before="$(git -C "$root" rev-parse HEAD)"

if $rollback; then
  [ -f "$previous_good_file" ] || die "no previous good commit recorded; deploy at least twice first"
  target="$(cat "$previous_good_file")"
  log "rolling back to $target"
  run git -C "$root" reset --hard "$target"
else
  log "current commit: $before"
  pre_deploy_backup
  if [ -n "$sha" ]; then
    run git -C "$root" fetch --quiet origin
    run git -C "$root" merge --ff-only "$sha"
  else
    run git -C "$root" pull --ff-only
  fi
fi

current="$(git -C "$root" rev-parse HEAD)"
if start_stack; then
  if $dry; then log "dry run finished; nothing was changed"; exit 0; fi
  if $rollback; then
    echo "$current" > "$last_good_file"
  else
    # Remember the good commit before this one so --rollback has somewhere to go.
    if [ -f "$last_good_file" ] && [ "$(cat "$last_good_file")" != "$current" ]; then
      cp "$last_good_file" "$previous_good_file"
    fi
    echo "$current" > "$last_good_file"
  fi
  log "deployed commit $current"
  "${compose[@]}" exec -T web node -e "fetch('http://127.0.0.1:3000/readyz').then(r=>r.text()).then(t=>console.log('deploy: readyz', t))"
  exit 0
fi

log "the new version did not start cleanly"
if [ "$current" != "$before" ]; then
  log "restoring previous commit $before"
  run git -C "$root" reset --hard "$before"
  if start_stack; then log "previous version is running again"; else log "WARNING: the previous version is not healthy either; check the logs"; fi
fi
exit 1
