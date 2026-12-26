#!/usr/bin/env bash
# Spike S11: build Valhalla routing tiles from Vicmap Transport plus DTP speed
# zones for Geelong and the Bellarine, then rank water by driving distance.
# Needs: python3 with pyvalhalla, osmium (pyosmium), shapely, ijson.
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
WORK="${WORK:-$HERE/work}"; mkdir -p "$WORK/tiles"; cd "$WORK"
BOX="144.25,-38.40,144.80,-38.00"

# 1. Roads, water points, speed zones.
python3 "$HERE/fetch_vicmap.py" "$BOX" roads.geojson tr_road
python3 - <<PY
import json, sys
sys.path.insert(0, "$HERE")
import fetch_vicmap as f
b = tuple(float(v) for v in "$BOX".split(","))
json.dump({"hydrant": f.fetch(b, "hy_water_struct_point", "feature_type_code='water hydrant'"),
           "tank": f.fetch(b, "hy_water_struct_point", "feature_type_code='tank_water'"),
           "dam": f.fetch(b, "hy_water_point", "feature_type_code='wb_dam'")}, open("water.json", "w"))
PY
[ -f speed_zones.geojson ] || curl -s -o speed_zones.geojson \
  "https://opendata.transport.vic.gov.au/dataset/975b80b9-e530-46e2-80a5-54002765e81a/resource/1c3de5e6-f131-407a-974a-94a8ee45dcfd/download/speed_zones_november_2026.geojson"
python3 - <<PY
import ijson, json
x0, y0, x1, y1 = (float(v) for v in "$BOX".split(","))
out = []
with open("speed_zones.geojson", "rb") as fh:
    for z in ijson.items(fh, "features.item", use_float=True):
        g = z.get("geometry")
        if not g or not g.get("coordinates"):
            continue
        cs = [c for line in g["coordinates"] for c in line] if g["type"] == "MultiLineString" else g["coordinates"]
        if any(x0 <= c[0] <= x1 and y0 <= c[1] <= y1 for c in cs[::max(1, len(cs) // 4)] + [cs[-1]]):
            out.append(z)
json.dump({"type": "FeatureCollection", "features": out}, open("speed_zones_area.geojson", "w"))
PY

# 2. Convert and build tiles.
python3 "$HERE/vicmap_to_osm.py" roads.geojson area.osm.pbf speed_zones_area.geojson
python3 - <<PY
import json, pathlib, valhalla
w = pathlib.Path("$WORK")
(w / "tiles.tar").touch()
c = valhalla.get_config(tile_extract=str(w / "tiles.tar"), tile_dir=str(w / "tiles"))
c["mjolnir"]["admin"] = str(w / "admins.sqlite")
c["mjolnir"]["tile_extract"] = str(w / "no-extract.tar")
json.dump(c, open(w / "valhalla.json", "w"), indent=1)
(w / "tiles.tar").unlink()
PY
VB="$(python3 -c 'import valhalla, os; print(os.path.dirname(valhalla.__file__))')/bin"
"$VB/valhalla_build_admins" -c valhalla.json area.osm.pbf
"$VB/valhalla_build_tiles" -c valhalla.json area.osm.pbf
tar -C tiles -cf tiles.tar . && gzip -kf -9 tiles.tar && ls -la tiles.tar.gz

# 3. Rank water for the S16 trip destinations.
python3 "$HERE/rank_water.py" valhalla.json water.json "$HERE/../s16-own-routing/compare-google.csv" "$HERE/results.md"
