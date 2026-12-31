"""Routing tiles for all of Victoria in one file (D78), so a route can start in one district and
end in another: the truck at Inverleigh, the job west of Ballarat.

  python state_routing.py OUTDIR [--zones-dir DIR] [--roads-dir DIR]
  python state_routing.py slim ROADS.geojson OUT.geojson

Reads the Vicmap Transport roads each district's build saved (out/dNN/work/tr_road_full.geojson),
keeps each road once (by ufi), and writes OUTDIR/vic-routing.tar with water_routing.valhalla_tar,
the same Valhalla build as a district's. Needs every district built first. weekly.sh deletes each
district once it is done, so it keeps a slim copy of its roads with `slim` (only what routing reads,
about a sixth of the size) and passes their folder as --roads-dir.

OUTDIR/input.sha256 is the hash of the merged roads, the speed zones and the
roundabout points (D114): the same input as the
routing file on the pack host means there is nothing to upload (the tiles themselves differ from
one build to the next). Data: Vicmap Transport and
DTP Speed Zones, State of Victoria (CC BY 4.0), as for the districts.
"""
import argparse
import glob
import hashlib
import json
import os

import ijson
import water_routing

HERE = os.path.dirname(os.path.abspath(__file__))
# Only what vicmap_to_osm.py reads, so the whole state's roads fit in memory there.
KEEP = ("ufi", "from_ufi", "to_ufi", "class_code", "direction_code", "ezi_road_name_label", "feature_type_code", "road_seal", "road_status", "vehicular_access")


# A box around all of Victoria.
VIC = (140.9, -39.3, 150.1, -33.9)


def merge(srcs, out):
    """One road file from many, each road once. Streams, so the 4 GB of district files fit."""
    seen, n = set(), 0
    with open(out, "w") as w:
        w.write('{"type": "FeatureCollection", "features": [\n')
        for s in srcs:
            with open(s, "rb") as fh:
                for f in ijson.items(fh, "features.item", use_float=True):
                    k = (f.get("properties") or {}).get("ufi") or f.get("id")
                    if k in seen or not f.get("geometry"):
                        continue
                    seen.add(k)
                    w.write((",\n" if n else "") + json.dumps({"type": "Feature", "geometry": f["geometry"], "properties": {k: f["properties"].get(k) for k in KEEP}}))
                    n += 1
        w.write("\n]}\n")
    return n


def sha(*paths):
    h = hashlib.sha256()
    for p in paths:
        with open(p, "rb") as f:
            for b in iter(lambda: f.read(1 << 20), b""):
                h.update(b)
    return h.hexdigest()


def main():
    import sys
    if sys.argv[1:2] == ["slim"]:
        print("roads:", merge([sys.argv[2]], sys.argv[3]))
        return
    a = argparse.ArgumentParser()
    a.add_argument("out")
    a.add_argument("--zones-dir")
    a.add_argument("--districts", default=os.path.join(HERE, "out"))
    a.add_argument("--roads-dir", help="slim road files, dNN.geojson, in place of the districts' own")
    o = a.parse_args()
    work = os.path.join(o.out, "work")
    os.makedirs(work, exist_ok=True)
    if o.roads_dir:
        srcs = sorted(glob.glob(os.path.join(o.roads_dir, "d*.geojson")))
    else:
        srcs = sorted(glob.glob(os.path.join(o.districts, "d*", "work", "tr_road_full.geojson")))
    if len(srcs) != 21:
        raise SystemExit(f"{len(srcs)} districts' roads found, not 21: build them all first")
    # Every road is already in Victoria or its border, so it is the clipped file as it stands.
    roads = os.path.join(work, "roads_area.geojson")
    if not os.path.exists(roads):
        print("roads:", merge(srcs, roads))
    zones = os.path.join(o.zones_dir or work, "speed_zones.geojson")
    if not os.path.exists(zones):
        raise SystemExit(f"no {zones}: the DTP speed zones a district build downloads")
    marks = water_routing.roundabouts(os.path.join(work, "roundabouts.geojson"), VIC)
    if len(json.load(open(marks))["features"]) < 1000:
        raise SystemExit("too few roundabout points: Vicmap's layer may have changed")
    with open(os.path.join(o.out, "input.sha256"), "w") as f:
        f.write(sha(roads, zones, marks) + "\n")
    if os.environ.get("INPUT_ONLY"):
        return
    water_routing.valhalla_tar(work, roads, zones, os.path.join(o.out, "vic-routing.tar"), marks)


if __name__ == "__main__":
    main()
