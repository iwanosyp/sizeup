"""Spike S10: build an offline address pack (SQLite) from fetch.py's output and
report its size, gzipped as it would be downloaded.

Usage:
  python build_pack.py datadir out.sqlite [minlon,minlat,maxlon,maxlat]
With a box, keeps only addresses inside it and road lines that touch it.
"""

import csv
import gzip
import json
import os
import shutil
import sqlite3
import struct
import sys


def encode_line(coords):
    """Line as int32 microdegree deltas: small, and easy to read on the phone."""
    out, px, py = [], 0, 0
    for lon, lat in coords:
        x, y = round(lon * 1e6), round(lat * 1e6)
        out.append(struct.pack("<ii", x - px, y - py))
        px, py = x, y
    return b"".join(out)


def main():
    src, dest = sys.argv[1], sys.argv[2]
    box = [float(v) for v in sys.argv[3].split(",")] if len(sys.argv) > 3 else None
    inside = lambda lon, lat: not box or (box[0] <= lon <= box[2] and box[1] <= lat <= box[3])
    if os.path.exists(dest):
        os.remove(dest)
    db = sqlite3.connect(dest)
    db.executescript("""
      CREATE TABLE locality (id INTEGER PRIMARY KEY, name TEXT UNIQUE, lon INTEGER, lat INTEGER);
      CREATE TABLE road (id INTEGER PRIMARY KEY, name TEXT, type TEXT, sfx TEXT, locality INTEGER);
      CREATE TABLE address (road INTEGER, n1 INTEGER, n2 INTEGER, sfx TEXT, unit TEXT, rural INTEGER, lon INTEGER, lat INTEGER);
      CREATE TABLE road_line (road INTEGER, line BLOB);
    """)
    locs, roads = {}, {}

    def loc_id(name):
        if name not in locs:
            locs[name] = len(locs) + 1
            db.execute("INSERT INTO locality (id, name) VALUES (?, ?)", (locs[name], name))
        return locs[name]

    def road_id(name, typ, sfx, loc):
        k = (name, typ or "", sfx or "", loc)
        if k not in roads:
            roads[k] = len(roads) + 1
            db.execute("INSERT INTO road VALUES (?, ?, ?, ?, ?)", (roads[k], name, typ or "", sfx or "", loc_id(loc)))
        return roads[k]

    n = 0
    with open(os.path.join(src, "addresses.csv"), newline="") as f:
        for o in csv.DictReader(f):
            if not o["road_name"] or not o["house_number_1"] or not inside(float(o["lon"]), float(o["lat"])):
                continue
            r = road_id(o["road_name"], o["road_type"], o["road_suffix"], o["locality_name"])
            db.execute("INSERT INTO address VALUES (?, ?, ?, ?, ?, ?, ?, ?)", (
                r, int(o["house_number_1"]), int(o["house_number_2"] or 0), o["house_suffix_1"] or None,
                o["blg_unit_id_1"] or None, 1 if o["distance_related_flag"] == "Y" else 0,
                round(float(o["lon"]) * 1e6), round(float(o["lat"]) * 1e6)))
            n += 1
    lines = 0
    for ft in json.load(open(os.path.join(src, "roads.geojson")))["features"]:
        p, g = ft["properties"], ft["geometry"]
        if not p.get("road_name") or p["road_name"] == "UNNAMED" or not g:
            continue
        parts = [g["coordinates"]] if g["type"] == "LineString" else g["coordinates"]
        if not any(inside(lon, lat) for part in parts for lon, lat in part):
            continue
        for loc in {p.get("left_locality"), p.get("right_locality")} - {None, ""}:
            r = road_id(p["road_name"], p.get("road_type"), p.get("road_suffix"), loc)
            for part in parts:
                db.execute("INSERT INTO road_line VALUES (?, ?)", (r, encode_line(part)))
                lines += 1
    for ft in json.load(open(os.path.join(src, "localities.geojson")))["features"]:
        g = ft["geometry"]
        if ft["properties"]["locality_name"] not in locs:
            continue
        rings = [g["coordinates"][0]] if g["type"] == "Polygon" else [p[0] for p in g["coordinates"]]
        pts = [c for ring in rings for c in ring]
        i = loc_id(ft["properties"]["locality_name"])
        db.execute("UPDATE locality SET lon = ?, lat = ? WHERE id = ?",
                   (round(sum(c[0] for c in pts) / len(pts) * 1e6), round(sum(c[1] for c in pts) / len(pts) * 1e6), i))
    db.executescript("""
      CREATE INDEX address_road ON address (road, n1);
      CREATE INDEX road_name ON road (name);
      CREATE INDEX road_line_road ON road_line (road);
    """)
    db.commit()
    db.execute("VACUUM")
    db.close()
    with open(dest, "rb") as f, gzip.open(dest + ".gz", "wb", 9) as g:
        shutil.copyfileobj(f, g)
    size, gz = os.path.getsize(dest), os.path.getsize(dest + ".gz")
    print(f"{n} addresses, {len(roads)} roads, {lines} road lines, {len(locs)} localities")
    print(f"SQLite {size / 1e6:.1f} MB, gzipped {gz / 1e6:.1f} MB, {gz / n:.1f} bytes an address gzipped")


if __name__ == "__main__":
    main()
