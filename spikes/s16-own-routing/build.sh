#!/usr/bin/env bash
# Spike S16: build Valhalla routing tiles for Geelong, the Bellarine and the
# Surf Coast from Overture Maps roads, then run the route test.
# Needs: python3 with pyvalhalla, osmium (pyosmium), pyarrow, shapely.
# Work happens in $WORK (default ./work), which is not committed.
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
WORK="${WORK:-$HERE/work}"
RELEASE="${RELEASE:-2026-12-16.0}"
mkdir -p "$WORK/tiles"
cd "$WORK"

# 1. Overture road segments for the area, read straight from Overture's public
#    S3 bucket (no catalog site needed). Set HTTPS proxy options in
#    fetch_overture.py if your network needs them.
python3 "$HERE/fetch_overture.py" "$RELEASE" segment.parquet

# 2. Convert to an OpenStreetMap .pbf Valhalla can read.
python3 "$HERE/overture_to_osm.py" segment.parquet area.osm.pbf --assumed-speeds

# 3. Valhalla config, admin data (driving side) and tiles.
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

# 4. Pack size, then routes.
tar -C tiles -cf tiles.tar . && gzip -kf -9 tiles.tar && ls -la tiles.tar tiles.tar.gz
python3 "$HERE/route_test.py" valhalla.json segment.parquet results.md
