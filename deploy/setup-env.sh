#!/usr/bin/env bash
# Fill in deploy/.env.production by answering questions. Run it on the server:
#   ./deploy/setup-env.sh
# Safe to run again: Enter keeps the current value, "-" clears an optional one, secrets
# it generated are never changed, and lines it does not ask about are left alone.
# Nothing is saved until the last question is answered. Typed keys are not shown.
set -euo pipefail

here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
env_file="${ENV_FILE:-$here/.env.production}"

die() { echo "setup: $*" >&2; exit 1; }
command -v openssl >/dev/null 2>&1 || die "openssl is needed to generate secrets"

umask 077
work="$(mktemp "$env_file.XXXXXX")"
trap 'rm -f "$work" "$work.new"' EXIT
if [ -f "$env_file" ]; then
  cat "$env_file" > "$work"
  echo "Updating $env_file. Press Enter to keep a value."
else
  echo "Creating $env_file."
fi

get() { grep -E "^$1=" "$work" | tail -n1 | cut -d= -f2- || true; }

put() { # put KEY VALUE
  grep -v -E "^$1=" "$work" > "$work.new" || true
  printf '%s=%s\n' "$1" "$2" >> "$work.new"
  mv "$work.new" "$work"
}

default() { [ -n "$(get "$1")" ] || put "$1" "$2"; }

generate() { # generate KEY BYTES
  if [ -z "$(get "$1")" ]; then
    put "$1" "$(openssl rand -hex "$2")"
    echo "  $1: generated"
  else
    echo "  $1: already set, kept"
  fi
}

# ask KEY "question" [secret|plain] [pattern] [what a good value looks like]
ask() {
  local key="$1" question="$2" kind="${3:-plain}" pattern="${4:-}" hint="${5:-}"
  local current answer shown
  current="$(get "$key")"
  while true; do
    shown=""
    if [ -n "$current" ]; then
      if [ "$kind" = "secret" ]; then shown=" [set]"; else shown=" [$current]"; fi
    fi
    printf '%s%s: ' "$question" "$shown"
    if [ "$kind" = "secret" ]; then
      IFS= read -rs answer || die "input ended; nothing was saved"
      echo
    else
      IFS= read -r answer || die "input ended; nothing was saved"
    fi
    # Pasted values often carry spaces at the ends.
    answer="${answer#"${answer%%[![:space:]]*}"}"
    answer="${answer%"${answer##*[![:space:]]}"}"
    if [ -z "$answer" ]; then return 0; fi
    if [ "$answer" = "-" ]; then put "$key" ""; return 0; fi
    case "$answer" in
      *'$'* | *'"'* | *"'"*) echo "  Quotes and \$ are not allowed here." ; continue ;;
    esac
    if [ -n "$pattern" ] && ! [[ "$answer" =~ $pattern ]]; then
      echo "  That does not look right. $hint"
      continue
    fi
    put "$key" "$answer"
    return 0
  done
}

section() { printf '\n== %s\n' "$1"; }

section "Secrets"
generate POSTGRES_PASSWORD 24
generate BETTER_AUTH_SECRET 32
generate ENGINE_TOKEN 32

section "Website"
while true; do
  ask SITE_ADDRESS "Domain (for example usejobmigo.com)" plain '^[a-z0-9.-]+\.[a-z]{2,}$' "Type the domain alone, without https://"
  domain="$(get SITE_ADDRESS)"
  [ -n "$domain" ] && break
  echo "  The domain is required."
done
put BETTER_AUTH_URL "https://$domain"
put PUBLIC_URL "https://$domain"
default IMAGE_REGISTRY "ghcr.io/a7-studio/jobmigo"
default TRUST_PROXY_HEADERS "false"
default CLOUDFLARE_ONLY "false"

section "Email (Resend). Needed for email sign-in."
ask RESEND_API_KEY "Resend API key" secret '^re_' "Resend keys start with re_"
default MAIL_FROM "Jobmigo <hello@$domain>"
ask MAIL_FROM "Send email from"
default CONTACT_EMAIL "hello@$domain"
ask CONTACT_EMAIL "Contact address shown on the site" plain '^[^@ ]+@[^@ ]+\.[^@ ]+$' "Type an email address."

section "Google sign-in (optional, Enter to skip)"
ask GOOGLE_CLIENT_ID "Google client ID"
ask GOOGLE_CLIENT_SECRET "Google client secret" secret

section "AI models. Without these, fit checks and CVs do not work."
echo "Format: provider/model-id. Providers: deepseek, moonshot, openrouter, gemini, groq, cloudflare."
model='^(deepseek|moonshot|openrouter|gemini|groq|cloudflare)/.+$'
ask AI_CHEAP_MODEL "Cheap model (quick work)" plain "$model" "For example deepseek/<model-id>"
ask AI_STRONG_MODEL "Strong model (CVs and letters)" plain "$model" "For example deepseek/<model-id>"
asked=""
for name in AI_CHEAP_MODEL AI_STRONG_MODEL; do
  value="$(get "$name")"
  provider="${value%%/*}"
  [ -n "$provider" ] || continue
  case " $asked " in *" $provider "*) continue ;; esac
  asked="$asked $provider"
  case "$provider" in
    cloudflare)
      ask CLOUDFLARE_ACCOUNT_ID "Cloudflare account ID" plain '^[A-Za-z0-9]+$' "Letters and digits only."
      ask CLOUDFLARE_API_TOKEN "Cloudflare API token" secret ;;
    *)
      key="$(printf '%s' "$provider" | tr '[:lower:]' '[:upper:]')_API_KEY"
      ask "$key" "$provider API key" secret ;;
  esac
done

section "File storage for CVs (Cloudflare R2 or any S3 storage). Without it, CV upload fails."
ask STORAGE_ENDPOINT "Storage address (https://ACCOUNT_ID.r2.cloudflarestorage.com)" plain '^https?://' "It starts with https://"
ask STORAGE_BUCKET "Bucket name for CVs"
ask STORAGE_KEY "Access key ID" secret
ask STORAGE_SECRET "Secret access key" secret
default STORAGE_REGION "auto"

section "Payments (Paystack). Leave empty until you are ready to charge."
while true; do
  ask PAYSTACK_SECRET_KEY "Paystack secret key" secret '^(sk|rk)_(test|live)_' "It starts with sk_live_ or rk_live_"
  paystack="$(get PAYSTACK_SECRET_KEY)"
  if [ "$(get NOINDEX)" != "true" ] && [[ "$paystack" == ?k_test_* ]]; then
    echo "  That is a test key. The live site needs a live key, or leave it empty."
    put PAYSTACK_SECRET_KEY ""
    continue
  fi
  break
done
if [[ "$paystack" == rk_* ]]; then
  while true; do
    ask PAYSTACK_WEBHOOK_SECRET "Webhook signing secret (needed with an rk_ key)" secret '^whsec_' "It starts with whsec_"
    [ -n "$(get PAYSTACK_WEBHOOK_SECRET)" ] && break
    echo "  A restricted key cannot work without it."
  done
fi

section "Job search (optional)"
ask SERPAPI_API_KEY "SerpApi key, for Google Jobs" secret

section "Backups (optional now, set up before you have users)"
ask BACKUP_REMOTE "Backup destination (for example r2:jobmigo-backups)"
ask AGE_RECIPIENT "Backup public key" plain '^age1' "It starts with age1"

section "Error alerts and analytics (optional, free tiers at sentry.io and posthog.com)"
ask SENTRY_DSN "Sentry DSN for server errors" plain '^https://' "It starts with https://"
ask SENTRY_DSN_BROWSER "Sentry DSN for errors in the browser" plain '^https://' "It starts with https://"
ask POSTHOG_KEY "PostHog project key" plain '^phc_' "It starts with phc_"
if [ -n "$(get POSTHOG_KEY)" ]; then
  ask POSTHOG_HOST "PostHog address (Enter for the default)" plain '^https://' "It starts with https://"
fi

cat "$work" > "$env_file"
chmod 600 "$env_file"

section "Saved to $env_file"
missing() { [ -z "$(get "$1")" ]; }
missing RESEND_API_KEY && echo "- No email key: only Google sign-in will work."
{ missing AI_CHEAP_MODEL || missing AI_STRONG_MODEL; } && echo "- AI models are not set: fit checks and CVs will fail."
{ missing STORAGE_ENDPOINT || missing STORAGE_BUCKET || missing STORAGE_KEY || missing STORAGE_SECRET; } && echo "- File storage is incomplete: CV upload will fail."
missing PAYSTACK_SECRET_KEY && echo "- Payments are off."
{ missing BACKUP_REMOTE || missing AGE_RECIPIENT; } && echo "- Backups are not set up."
missing SENTRY_DSN && echo "- Error alerts are off."
echo "Next: ./deploy/deploy.sh"
