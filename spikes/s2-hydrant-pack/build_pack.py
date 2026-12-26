"""Spike S2: build a water points pack as one SQLite file.

Usage:
  python build_pack.py water.json out.sqlite KINDS [minlon,minlat,maxlon,maxlat]

KINDS: comma list from hydrant, tank, dam.

Layout (small and plain, so any SQLite on a phone can read it):
- water(id, kind, lat_e6, lon_e6, substance, status, org, ufi, cell)
  lat and lon as integers in millionths of a degree (about 0.1 m).
  kind: 1 hydrant, 2 tank, 3 dam. substance: Vicmap substance_extracted code
  (4 potable, 5 non-potable, 6 reclaimed, 7 raw, 8 recyclable). status:
  Vicmap operational_status. org: Vicmap authority code.
  cell: grid cell about 1 km across, for phones whose SQLite has no R-tree.
- water_rtree: SQLite R-tree on lat and lon.
- meta: source, licence, build date, counts.
"""

import datetime
import json
import sqlite3
import sys

KIND = {"hydrant": 1, "tank": 2, "dam": 3}
CELL = 0.01  # degrees, about 1.1 km north-south, 0.9 km east-west at 38 S


def cell_of(lat, lon):
    return int((lat + 90) / CELL) * 100000 + int((lon + 180) / CELL)


def main(src, dst, kinds, bbox=None):
    data = json.load(open(src))
    box = [float(v) for v in bbox.split(",")] if bbox else None
    db = sqlite3.connect(dst)
    db.executescript("""
        PRAGMA page_size=4096;
        DROP TABLE IF EXISTS water; DROP TABLE IF EXISTS water_rtree; DROP TABLE IF EXISTS meta;
        CREATE TABLE water(id INTEGER PRIMARY KEY, kind INTEGER, lat_e6 INTEGER, lon_e6 INTEGER,
                           substance INTEGER, status INTEGER, org INTEGER, ufi INTEGER, cell INTEGER);
        CREATE VIRTUAL TABLE water_rtree USING rtree_i32(id, min_lat, max_lat, min_lon, max_lon);
        CREATE TABLE meta(key TEXT PRIMARY KEY, value TEXT);
    """)
    n, counts = 0, {}
    for kind in kinds.split(","):
        rows = []
        for ufi, lat, lon, sub, status, org in data[kind]:
            if box and not (box[0] <= lon <= box[2] and box[1] <= lat <= box[3]):
                continue
            n += 1
            rows.append((n, KIND[kind], round(lat * 1e6), round(lon * 1e6),
                         int(sub) if sub else None, int(status) if status else None,
                         int(org) if org else None, ufi, cell_of(lat, lon)))
        counts[kind] = len(rows)
        db.executemany("INSERT INTO water VALUES (?,?,?,?,?,?,?,?,?)", rows)
        db.executemany("INSERT INTO water_rtree VALUES (?,?,?,?,?)",
                       [(r[0], r[2], r[2], r[3], r[3]) for r in rows])
    db.execute("CREATE INDEX water_cell ON water(cell)")
    meta = {"source": "Vicmap Hydro, Water Structure Point and Water Point layers, Vicmap open data WFS",
            "licence": "CC BY 4.0, State of Victoria (Department of Transport and Planning)",
            "built": datetime.date.today().isoformat(), "counts": json.dumps(counts), "bbox": bbox or "Victoria"}
    db.executemany("INSERT INTO meta VALUES (?,?)", meta.items())
    db.commit()
    db.execute("VACUUM")
    db.close()
    print(dst, counts)


if __name__ == "__main__":
    main(*sys.argv[1:5])
