#!/usr/bin/env bash
# Checks a deployed site from the outside. Used by the deploy workflow after each deploy.
#   deploy/smoke.sh https://staging.usejobmigo.com [--expect-noindex]
# Exits non-zero on the first failed check. Reads only public pages; sends no secrets.
set -euo pipefail

site="${1:-}"; shift || true
[ -n "$site" ] || { echo "usage: smoke.sh SITE_URL [--expect-noindex]" >&2; exit 2; }
site="${site%/}"
expect_noindex=false
for arg in "$@"; do
  case "$arg" in
    --expect-noindex) expect_noindex=true ;;
    *) echo "smoke: unknown option: $arg" >&2; exit 2 ;;
  esac
done

curl_opts=(--silent --show-error --max-time 20 --retry 6 --retry-delay 5 --retry-all-errors)
failed=0
fail() { echo "FAIL: $*" >&2; failed=1; }
ok() { echo "ok:   $*"; }

status() { curl "${curl_opts[@]}" --output /dev/null --write-out '%{http_code}' "$1"; }

for path in /readyz / /sign-in /pricing /privacy /terms; do
  code="$(status "$site$path" || echo 000)"
  if [ "$code" = "200" ]; then ok "$path answers 200"; else fail "$path answered $code"; fi
done

# The webhook must refuse an unsigned request, not accept it and not crash. Paystack sends a
# POST, so we do too (a GET only gets the site's page). 401 means the signature was refused;
# 503 means payments are not switched on yet, so nothing is accepted either way.
code="$(curl "${curl_opts[@]}" --output /dev/null --write-out '%{http_code}' \
  --request POST --header 'Content-Type: application/json' --data '{}' \
  "$site/api/billing/webhook" || echo 000)"
case "$code" in
  400|401|403|404|405|503) ok "billing webhook refuses an unsigned request ($code)" ;;
  *) fail "billing webhook answered $code to an unsigned request" ;;
esac

headers="$(curl "${curl_opts[@]}" --head "$site/" || true)"
echo "$headers" | grep -qi '^strict-transport-security:' && ok "HSTS header present" || fail "no Strict-Transport-Security header"
echo "$headers" | grep -qi '^x-content-type-options: *nosniff' && ok "nosniff header present" || fail "no X-Content-Type-Options header"
if $expect_noindex; then
  echo "$headers" | grep -qi '^x-robots-tag:.*noindex' && ok "staging is marked noindex" || fail "staging is missing X-Robots-Tag noindex"
else
  if echo "$headers" | grep -qi '^x-robots-tag:.*noindex'; then fail "production is marked noindex"; else ok "production is indexable"; fi
fi

exit "$failed"
