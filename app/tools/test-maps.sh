#!/usr/bin/env bash
# The published District 7 maps, for the checks only (web/testMaps.mjs): never part of a build (D119).
# From maps.sizeup.au into test-maps/, named as the server names them, each file checked against
# the manifest's SHA-256. Run from app/. Files already here at the right checksum are kept.
set -euo pipefail
HOST=${HOST:-https://maps.sizeup.au}
mkdir -p test-maps; cd test-maps
M=$(mktemp --suffix=.json); trap 'rm -f "$M"' EXIT
curl -fsS "$HOST/d07-manifest.json" -o "$M"
get() {
  local path=$1 sha=$2
  if [ -f "$path" ] && [ "$(sha256sum "$path" | cut -c1-64)" = "$sha" ]; then echo "$path: up to date"; return; fi
  curl -fsS "$HOST/$path" -o "$path.tmp"
  [ "$(sha256sum "$path.tmp" | cut -c1-64)" = "$sha" ] || { rm -f "$path.tmp"; echo "$path: wrong checksum" >&2; exit 1; }
  mv "$path.tmp" "$path"; echo "$path: fetched"
}
LIST=$(node -e 'for (const f of Object.values(require(process.argv[1]).files)) console.log(f.path, f.sha256)' "$M")
while read -r path sha; do get "$path" "$sha"; done <<< "$LIST"
# Older versions go, then the manifest is written last, so it never names a file that isn't here.
for f in d07-*; do case "$f" in *manifest.json) ;; *) grep -qF "$f " <<< "$LIST" || rm -f "$f" ;; esac; done
cp "$M" d07-manifest.json
echo "District 7 maps $(node -p 'require(process.argv[1]).built' "$M") in test-maps"
