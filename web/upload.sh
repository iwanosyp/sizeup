#!/usr/bin/env bash
# upload.sh DIR: put every file of DIR into the sizeup-app bucket, index.html and sw.js last, so a
# visitor never gets a page that names files not yet uploaded. Then it deletes what the build no
# longer has (old script bundles). The Sizeup account only. It stops first if What's new has no entry for
# this build: scripts/whats-new.mjs.
set -euo pipefail; node "$(dirname "$0")/../scripts/whats-new.mjs" check; D=$(cd "$1" && pwd); cd "$(dirname "$0")/../worker"
export WRANGLER_SEND_METRICS=false WRANGLER_HIDE_BANNER=true
put() { for i in 1 2 3 4 5; do npx wrangler r2 object put "sizeup-app/$1" --file "$D/$1" --remote >/dev/null 2>&1 && return 0; sleep $((i*15)); done; echo "upload failed: $1"; return 1; }
(cd "$D" && find . -type f ! -name index.html ! -name sw.js | sed 's|^\./||') | while read -r f; do put "$f"; done
for f in sw.js index.html; do [ -f "$D/$f" ] && put "$f"; done
echo "uploaded $(cd "$D" && find . -type f | wc -l) files"
# The bucket list needs the account id; without one (as in the public copy) old files are left.
A=$(grep -o "\"account_id\": *\"[0-9a-f]*\"" wrangler.jsonc | grep -o "[0-9a-f]\{32\}" || true)
[ -n "$A" ] && curl -sf -H "Authorization: Bearer ${CLOUDFLARE_API_TOKEN:?}" "https://api.cloudflare.com/client/v4/accounts/$A/r2/buckets/sizeup-app/objects?per_page=1000" \
  | python3 -c 'import json,os,sys; d=sys.argv[1]; print("\n".join(o["key"] for o in json.load(sys.stdin)["result"] if not os.path.isfile(os.path.join(d,o["key"]))))' "$D" \
  | while read -r k; do [ -n "$k" ] && npx wrangler r2 object delete "sizeup-app/$k" --remote >/dev/null 2>&1 && echo "deleted old $k"; done || true
