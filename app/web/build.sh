#!/usr/bin/env bash
# The browser build (S28, D44): bash web/build.sh [OUT], from app/. Default OUT: web/dist.
# The app from Expo, then the files it loads beside itself: the routing engine, maplibre-gl,
# and the map's fonts and icons. Deploy with ../web/upload.sh OUT.
set -euo pipefail
cd "$(dirname "$0")/.."; OUT=${1:-web/dist}; rm -rf "$OUT"
node web/patch-expo-sqlite.mjs
EXPO_OFFLINE=1 npx expo export --platform web --output-dir "$OUT" >/dev/null
mkdir -p "$OUT/routing" "$OUT/maplibre" "$OUT/map"
cp modules/sizeup-routing/web/sizeup-routing.mjs modules/sizeup-routing/web/sizeup-routing.wasm modules/sizeup-routing/web/config.json "$OUT/routing/"
M=node_modules/maplibre-gl/dist; cp $M/maplibre-gl.mjs $M/maplibre-gl-worker.mjs $M/maplibre-gl-shared.mjs $M/maplibre-gl.css "$OUT/maplibre/"
cp -r assets/map/fonts assets/map/sprites "$OUT/map/"
python3 web/home-screen.py "$OUT"
# The service worker: this build's files, less the rough map of the state (copied into storage when used).
V=$(cd "$OUT" && find . -type f ! -name sw.js | sort | xargs sha256sum | sha256sum | cut -c1-12)
L=$(cd "$OUT" && find . -type f ! -name sw.js ! -name '*.pmtiles' ! -name '*.sqlite' ! -name '*.tar' | sed 's|^\.||' | sort | python3 -c 'import json,sys; print(json.dumps([l.strip() for l in sys.stdin]))')
python3 - "$OUT/sw.js" "$V" "$L" <<'P'
import sys; out, v, files = sys.argv[1:]
open(out, 'w').write(open('web/sw.template.js').read().replace('__VERSION__', v).replace('__FILES__', files))
P
echo "built $OUT: $(find "$OUT" -type f | wc -l) files, $(du -sh "$OUT" | cut -f1)"
