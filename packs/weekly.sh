#!/usr/bin/env bash
# The weekly pack rebuild (N18, D40), run in a fresh cloud session by a scheduled task.
#   bash packs/weekly.sh            every district
#   bash packs/weekly.sh 07 14      only these
# Rebuilds what comes from Vicmap each week (addresses, water, roads, routing) and keeps each
# district's basemap and topo as they are on maps.sizeup.au: those change rarely and take hours.
# FULL=1 rebuilds them too. DRY=1 builds and compares but uploads nothing, and keeps the files. A district whose files all come out the same is not uploaded, so
# phones don't download it again. One line per district goes to $WEEKLY/weekly.log.
# Three districts at a time (JOBS=n to change it: each needs about 4 GB of memory), sharing what they
# download from Vicmap. That is kept for 12 hours, so a run that stopped can be started again.
# After a run of all 21, the statewide routing file (D78) is built from their roads and uploaded
# if its input changed; a run of only some districts leaves it as it is.
set -uo pipefail
P=$(cd "$(dirname "$0")" && pwd); W=${WEEKLY:-$HOME/sizeup-weekly}; export OUT=$W/out
export VICMAP_CELLS=$W/cells
rm -rf "$W/roads" "$W/out/vic"; mkdir -p "$W/out" "$W/zones" "$W/roads" "$W/cells"
find "$W/cells" -type f -mmin +720 -delete; LOG=$W/weekly.log; : > "$LOG"

# Tools, once per machine.
if [ ! -x "$W/venv/bin/python" ]; then
  python3 -m venv "$W/venv" && "$W/venv/bin/pip" -q install shapely ijson osmium pyvalhalla numpy pillow pmtiles requests || exit 1
fi
[ -x "$W/go-pmtiles" ] || GOBIN=$W go install github.com/protomaps/go-pmtiles@latest || exit 1
command -v tippecanoe >/dev/null || { apt-get install -y -q tippecanoe >/dev/null || exit 1; }
PY=$W/venv/bin/python
[ -n "${DRY:-}" ] || [ -x "$P/../worker/node_modules/.bin/wrangler" ] || (cd "$P/../worker" && npm ci >/dev/null 2>&1) || { echo "no wrangler to upload with: npm ci in worker/ failed"; exit 1; }

ids=("$@"); [ ${#ids[@]} -gt 0 ] || ids=($("$PY" -c "import json; print(' '.join(d['id'] for d in json.load(open('$P/../app/assets/districts.json'))['districts']))"))
# Once, before several districts want it at the same time.
"$PY" -c "
import sys; sys.path.insert(0, '$P')
import water_routing as w
w._cached('$W/zones/speed_zones.geojson', lambda tmp: w._download(w.SPEED_ZONES, tmp))" || { echo "FAILED: couldn't fetch the DTP speed zones" >> "$LOG"; cat "$LOG"; exit 1; }
# All of Victoria: what they share is fetched first, four squares at once.
if [ ${#ids[@]} -eq 21 ]; then
  "$PY" -c "
import sys; sys.path.insert(0, '$P')
import state_routing, water_routing
water_routing.prefetch(state_routing.VIC)" > "$W/prefetch.log" 2>&1 || { echo "FAILED fetching from Vicmap: $(tail -1 "$W/prefetch.log" | cut -c1-200)" >> "$LOG"; cat "$LOG"; exit 1; }
fi
one() {
  local d=$1 o keep args same mins r start
  o=$W/out/d$d; rm -rf "$o"; mkdir -p "$o"; start=$(date +%s)
  # The district as it is now, and its basemap and topo unless FULL=1.
  if ! curl -sf -A okhttp/4.12.0 -H 'X-Sizeup-App: 1' -o "$o/old.json" "https://maps.sizeup.au/d$d-manifest.json"; then echo "d$d FAILED: no manifest on maps.sizeup.au" >> "$LOG"; return; fi
  keep=$("$PY" -I - "$o" "${FULL:-0}" <<'K'
import hashlib, json, os, subprocess, sys
o, full = sys.argv[1], sys.argv[2] == "1"
m = json.load(open(os.path.join(o, "old.json")))
if not full:
    for name in ("basemap.pmtiles", "topo.pmtiles"):
        f = m["files"][name]; p = os.path.join(o, name)
        subprocess.run(["curl", "-sf", "-A", "okhttp/4.12.0", "-H", "X-Sizeup-App: 1", "-o", p, "https://maps.sizeup.au/" + f["path"]], check=True)
        assert hashlib.sha256(open(p, "rb").read()).hexdigest() == f["sha256"], name
# The Protomaps build the kept basemap came from, so the new manifest names the right one.
print(m["sources"]["basemap.pmtiles"].split("Protomaps build ")[1].split(",")[0] if not full else "")
K
  ) || { echo "d$d FAILED: couldn't fetch its basemap and topo" >> "$LOG"; return; }
  args=(); [ -n "$keep" ] && args=(--build "$keep" --reuse)
  case $d in 08|12|13|14) args+=(--no-fine);; esac
  if ! "$PY" "$P/build.py" "$d" "$o" --pmtiles "$W/go-pmtiles" --zones-dir "$W/zones" "${args[@]}" > "$o/build.log" 2>&1; then
    echo "d$d FAILED in the build: $(tail -1 "$o/build.log" | cut -c1-200)" >> "$LOG"; return; fi
  # Its roads, slim, for the statewide routing file once every district is done.
  if ! "$PY" "$P/state_routing.py" slim "$o/work/tr_road_full.geojson" "$W/roads/d$d.geojson" >> "$o/build.log" 2>&1; then
    echo "d$d FAILED keeping its roads for the statewide routing" >> "$LOG"; rm -f "$W/roads/d$d.geojson"; fi
  rm -rf "$o/work"
  # Kept files keep their own source lines. Same files as before: nothing to upload.
  same=$("$PY" -I - "$o" "${FULL:-0}" <<'K'
import json, os, sys
o, full = sys.argv[1], sys.argv[2] == "1"
old, new = (json.load(open(os.path.join(o, n))) for n in ("old.json", "manifest.json"))
if not full:
    for name in ("basemap.pmtiles", "topo.pmtiles"):
        new["sources"][name] = old["sources"][name]
# The photo (N26) is not rebuilt: its two files stay on the host, and the new list still names them.
if "aerial.pmtiles" in old["files"]:
    new["files"]["aerial.pmtiles"] = old["files"]["aerial.pmtiles"]
    new["sources"]["aerial.pmtiles"] = old["sources"]["aerial.pmtiles"]
if "sharp" in old:
    new["sharp"] = old["sharp"]
if not full or "aerial.pmtiles" in old["files"]:
    for p in (os.path.join(o, "manifest.json"), os.path.join(o, "upload", f"d{new['district']}-manifest.json")):
        json.dump(new, open(p, "w"), indent=1)
print("yes" if all(new["files"][k]["sha256"] == old["files"].get(k, {}).get("sha256") for k in new["files"]) else "no")
K
  )
  mins=$(( ($(date +%s) - start) / 60 ))
  if [ "$same" = yes ]; then echo "d$d unchanged (${mins} min)" >> "$LOG"; rm -rf "$o"; return; fi
  if [ -n "${DRY:-}" ]; then echo "d$d changed, not uploaded: DRY=1 (${mins} min)" >> "$LOG"; return; fi
  if r=$(bash "$P/upload.sh" "$d" 2>&1 | tail -1) && [[ $r == *"all match" ]]; then echo "$r (${mins} min)" >> "$LOG"; else echo "d$d FAILED in the upload: $r" >> "$LOG"; fi
  rm -rf "$o"   # disk is limited: nothing kept between districts but the speed zones and the squares from Vicmap
}
for d in "${ids[@]}"; do
  while [ "$(jobs -rp | wc -l)" -ge "${JOBS:-3}" ]; do wait -n; done
  one "$d" &
done
wait

# The statewide routing file (D78), from every district's roads.
vic() {
  local n start=$(date +%s) v=$W/out/vic mins live
  n=$(ls "$W/roads"/d*.geojson 2>/dev/null | wc -l)
  [ "$n" -eq 21 ] || { [ ${#ids[@]} -eq 21 ] && echo "vic routing FAILED: roads for $n districts, not 21" >> "$LOG"; return; }
  if ! "$PY" "$P/state_routing.py" "$v" --roads-dir "$W/roads" --zones-dir "$W/zones" > "$W/vic-build.log" 2>&1; then
    echo "vic routing FAILED in the build: $(tail -1 "$W/vic-build.log" | cut -c1-200)" >> "$LOG"; return; fi
  rm -rf "$W/roads" "$v/work"; mins=$(( ($(date +%s) - start) / 60 ))
  live=$(curl -sf -A okhttp/4.12.0 -H 'X-Sizeup-App: 1' https://maps.sizeup.au/vic-routing-manifest.json | "$PY" -c "import json,sys; print(json.load(sys.stdin).get('input',''))" 2>/dev/null)
  if [ -n "$live" ] && [ "$live" = "$(cat "$v/input.sha256")" ]; then echo "vic routing unchanged (${mins} min)" >> "$LOG"; rm -rf "$v"; return; fi
  if [ -n "${DRY:-}" ]; then echo "vic routing changed, not uploaded: DRY=1 (${mins} min)" >> "$LOG"; return; fi
  if r=$(bash "$P/upload_routing.sh" 2>&1 | tail -1) && [[ $r == *matches ]]; then echo "$r (${mins} min)" >> "$LOG"; else echo "vic routing FAILED in the upload: $r" >> "$LOG"; fi
  rm -rf "$v"
}
vic

# A full run with nothing failed leaves weekly-ok.json, which the bucket deletes after 8 days. Better Stack
# alerts when it is missing, so a run that fails, or never starts, is heard about (README, If it stops).
if [ -z "${DRY:-}" ] && [ ${#ids[@]} -eq 21 ] && ! grep -q FAILED "$LOG"; then
  echo "{\"weekly\": \"ok\", \"finished\": \"$(date -u +%FT%TZ)\"}" > "$W/weekly-ok.json"
  ok() { for i in 1 2 3 4 5; do (cd "$P/../worker" && CLOUDFLARE_API_TOKEN=proxy-injected npx wrangler r2 object put sizeup-maps/weekly-ok.json --file "$W/weekly-ok.json" --remote --content-type application/json --cache-control no-store >/dev/null 2>&1) && return 0; sleep $((i * 15)); done; return 1; }
  ok || echo "FAILED to leave weekly-ok.json: the maps are up, but Better Stack will alert" >> "$LOG"
fi
cat "$LOG"; ! grep -q FAILED "$LOG"
