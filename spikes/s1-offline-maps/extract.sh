#!/usr/bin/env bash
# Spike S1: measure and cut offline basemaps from a Protomaps daily build.
# Needs Go (to install the pmtiles tool) and access to build.protomaps.com.
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
WORK="${WORK:-$HERE/work}"; mkdir -p "$WORK"; cd "$WORK"
BUILD="${BUILD:-20261222}"
U="https://build.protomaps.com/$BUILD.pmtiles"
export GOPATH="$WORK/gopath"
[ -x "$GOPATH/bin/go-pmtiles" ] || go install github.com/protomaps/go-pmtiles@latest
P="$GOPATH/bin/go-pmtiles"

size() { "$P" extract "$U" dry.pmtiles "$@" --dry-run 2>&1 | grep -o "archive size of .*"; }
echo "Bellarine z15: $(size --bbox=144.47,-38.31,144.72,-38.09 --maxzoom=15)"
echo "Bellarine z14: $(size --bbox=144.47,-38.31,144.72,-38.09 --maxzoom=14)"
echo "Geelong region z15: $(size --bbox=143.9,-38.5,144.8,-37.9 --maxzoom=15)"
for z in 15 14 13 12; do echo "Victoria (rough outline) z$z: $(size --region="$HERE/victoria-rough.geojson" --maxzoom=$z)"; done

# The two test files, then the offline render test.
"$P" extract "$U" bellarine.pmtiles --bbox=144.47,-38.31,144.72,-38.09 --maxzoom=15
"$P" extract "$U" geelong.pmtiles --bbox=143.9,-38.5,144.8,-37.9 --maxzoom=15
cd "$HERE/web"
npm install --silent
mkdir -p assets/sprites
for f in "Noto Sans Regular" "Noto Sans Medium" "Noto Sans Italic"; do
  mkdir -p "assets/fonts/$f"
  for r in 0-255 256-511 8192-8447; do
    curl -s -o "assets/fonts/$f/$r.pbf" "https://raw.githubusercontent.com/protomaps/basemaps-assets/main/fonts/${f// /%20}/$r.pbf"
  done
done
for e in json png; do curl -s -o "assets/sprites/light.$e" "https://raw.githubusercontent.com/protomaps/basemaps-assets/main/sprites/v4/light.$e"; done
cp "$WORK/bellarine.pmtiles" .
npx esbuild main.js --bundle --format=esm --outfile=bundle.js
python3 -m http.server 8123 >/dev/null 2>&1 & SERVER=$!
node run.js
kill $SERVER
