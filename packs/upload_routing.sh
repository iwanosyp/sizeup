#!/usr/bin/env bash
# upload_routing.sh: upload the statewide routing file (D78) from out/vic to sizeup-maps, manifest
# last, then check it by download. The Sizeup account only. Run state_routing.py first.
set -e; P=$(cd "$(dirname "$0")" && pwd); V=${OUT:-$P/out}/vic; T=$V/vic-routing.tar
[ -f "$T" ] || { echo "no $T: run state_routing.py first"; exit 1; }
IN=$(cat "$V/input.sha256" 2>/dev/null)
SHA=$(sha256sum "$T" | cut -c1-64); SIZE=$(stat -c %s "$T"); NAME=vic-routing.${SHA:0:12}.tar; DAY=$(date -u +%F)
mkdir -p "$V/upload"; cp "$T" "$V/upload/$NAME"
cat > "$V/upload/vic-routing-manifest.json" <<J
{"format": 1, "district": "vic", "version": "$DAY-${SHA:0:8}", "built": "$DAY", "input": "$IN",
 "files": {"routing.tar": {"size": $SIZE, "sha256": "$SHA", "path": "$NAME"}},
 "sources": {"routing.tar": "Vicmap Transport and DTP Speed Zones, State of Victoria (CC BY 4.0)"}}
J
cd "$P/../worker"
export CLOUDFLARE_API_TOKEN=proxy-injected WRANGLER_SEND_METRICS=false WRANGLER_HIDE_BANNER=true
put() { for i in 1 2 3 4 5 6; do npx wrangler r2 object put "$@" >/dev/null 2>&1 && return 0; sleep $((i*20)); done; echo "upload failed: $1"; return 1; }
put "sizeup-maps/$NAME" --file "$V/upload/$NAME" --remote --cache-control "public, max-age=31536000, immutable"
put sizeup-maps/vic-routing-manifest.json --file "$V/upload/vic-routing-manifest.json" --remote --content-type application/json --cache-control "public, max-age=300"
F=$(mktemp); curl -sf -A okhttp/4.12.0 -H 'X-Sizeup-App: 1' -o "$F" "https://maps.sizeup.au/$NAME"
[ "$(sha256sum "$F" | cut -c1-64)" = "$SHA" ] && echo "vic routing: $NAME, $((SIZE / 1000000)) MB, matches" || { echo "vic routing: download does not match"; exit 1; }
rm -f "$F"
