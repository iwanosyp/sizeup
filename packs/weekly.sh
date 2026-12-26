#!/usr/bin/env bash
# The weekly pack rebuild (N18, D40), run in a fresh cloud session by a scheduled task.
#   bash packs/weekly.sh            every district
#   bash packs/weekly.sh 07 14      only these
# Rebuilds what comes from Vicmap each week (addresses, water, roads, routing) and keeps each
# district's basemap and topo as they are on maps.sizeup.au: those change rarely and take hours.
# FULL=1 rebuilds them too. DRY=1 builds and compares but uploads nothing, and keeps the files. A district whose files all come out the same is not uploaded, so
# phones don't download it again. One line per district goes to $WEEKLY/weekly.log.
set -uo pipefail
P=$(cd "$(dirname "$0")" && pwd); W=${WEEKLY:-$HOME/sizeup-weekly}; export OUT=$W/out
mkdir -p "$W/out" "$W/zones"; LOG=$W/weekly.log; : > "$LOG"

# Tools, once per machine.
if [ ! -x "$W/venv/bin/python" ]; then
  python3 -m venv "$W/venv" && "$W/venv/bin/pip" -q install shapely ijson osmium pyvalhalla numpy pillow pmtiles requests || exit 1
fi
[ -x "$W/go-pmtiles" ] || GOBIN=$W go install github.com/protomaps/go-pmtiles@latest || exit 1
command -v tippecanoe >/dev/null || { apt-get install -y -q tippecanoe >/dev/null || exit 1; }
PY=$W/venv/bin/python

ids=("$@"); [ ${#ids[@]} -gt 0 ] || ids=($("$PY" -c "import json; print(' '.join(d['id'] for d in json.load(open('$P/../app/assets/districts.json'))['districts']))"))
for d in "${ids[@]}"; do
  o=$W/out/d$d; rm -rf "$o"; mkdir -p "$o"; start=$(date +%s)
  # The district as it is now, and its basemap and topo unless FULL=1.
  if ! curl -sf -A okhttp/4.12.0 -o "$o/old.json" "https://maps.sizeup.au/d$d-manifest.json"; then echo "d$d FAILED: no manifest on maps.sizeup.au" >> "$LOG"; continue; fi
  keep=$("$PY" -I - "$o" "${FULL:-0}" <<'K'
import hashlib, json, os, subprocess, sys
o, full = sys.argv[1], sys.argv[2] == "1"
m = json.load(open(os.path.join(o, "old.json")))
if not full:
    for name in ("basemap.pmtiles", "topo.pmtiles"):
        f = m["files"][name]; p = os.path.join(o, name)
        subprocess.run(["curl", "-sf", "-A", "okhttp/4.12.0", "-o", p, "https://maps.sizeup.au/" + f["path"]], check=True)
        assert hashlib.sha256(open(p, "rb").read()).hexdigest() == f["sha256"], name
# The Protomaps build the kept basemap came from, so the new manifest names the right one.
print(m["sources"]["basemap.pmtiles"].split("Protomaps build ")[1].split(",")[0] if not full else "")
K
  ) || { echo "d$d FAILED: couldn't fetch its basemap and topo" >> "$LOG"; continue; }
  args=(); [ -n "$keep" ] && args=(--build "$keep" --reuse)
  case $d in 08|12|13|14) args+=(--no-fine);; esac
  if ! "$PY" "$P/build.py" "$d" "$o" --pmtiles "$W/go-pmtiles" --zones-dir "$W/zones" "${args[@]}" > "$o/build.log" 2>&1; then
    echo "d$d FAILED in the build: $(tail -1 "$o/build.log" | cut -c1-200)" >> "$LOG"; continue; fi
  # Kept files keep their own source lines. Same files as before: nothing to upload.
  same=$("$PY" -I - "$o" "${FULL:-0}" <<'K'
import json, os, sys
o, full = sys.argv[1], sys.argv[2] == "1"
old, new = (json.load(open(os.path.join(o, n))) for n in ("old.json", "manifest.json"))
if not full:
    for name in ("basemap.pmtiles", "topo.pmtiles"):
        new["sources"][name] = old["sources"][name]
    for p in (os.path.join(o, "manifest.json"), os.path.join(o, "upload", f"d{new['district']}-manifest.json")):
        json.dump(new, open(p, "w"), indent=1)
print("yes" if all(new["files"][k]["sha256"] == old["files"].get(k, {}).get("sha256") for k in new["files"]) else "no")
K
  )
  mins=$(( ($(date +%s) - start) / 60 ))
  if [ "$same" = yes ]; then echo "d$d unchanged (${mins} min)" >> "$LOG"; rm -rf "$o"; continue; fi
  if [ -n "${DRY:-}" ]; then echo "d$d changed, not uploaded: DRY=1 (${mins} min)" >> "$LOG"; continue; fi
  if r=$(bash "$P/upload.sh" "$d" 2>&1 | tail -1); then echo "$r (${mins} min)" >> "$LOG"; else echo "d$d FAILED in the upload: $r" >> "$LOG"; fi
  rm -rf "$o"   # disk is limited: nothing kept between districts but the speed zones
done
cat "$LOG"; ! grep -q FAILED "$LOG"
