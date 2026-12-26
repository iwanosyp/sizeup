"""Spike S2: time the queries the app runs on a water points pack.

Usage:
  python query_test.py pack.sqlite [runs]

1. Nearest 50 to a job point, with the R-tree, and with the grid cells only.
2. Everything in a phone screen at street level (about 1.6 by 3.3 km).
3. Opening the file and the first query (cold, after dropping the cache is not
   possible here, so this is a fresh connection on a warm disk).
Job points: random water points moved up to 1 km, fixed seed.
"""

import math
import random
import sqlite3
import statistics as st
import sys
import time

CELL = 0.01


def dist_m(lat1, lon1, lat2, lon2):
    kx = 111320 * math.cos(math.radians((lat1 + lat2) / 2))
    return math.hypot((lon1 - lon2) * kx, (lat1 - lat2) * 110540)


def nearest_rtree(db, lat, lon, n=50):
    r = 500.0
    while True:
        dlat, dlon = r / 110540, r / (111320 * math.cos(math.radians(lat)))
        rows = db.execute(
            "SELECT w.id, w.lat_e6, w.lon_e6, w.kind FROM water_rtree t JOIN water w ON w.id = t.id "
            "WHERE t.min_lat >= ? AND t.max_lat <= ? AND t.min_lon >= ? AND t.max_lon <= ?",
            (round((lat - dlat) * 1e6), round((lat + dlat) * 1e6), round((lon - dlon) * 1e6), round((lon + dlon) * 1e6))).fetchall()
        if len(rows) >= n or r > 200000:
            ranked = sorted(rows, key=lambda w: dist_m(lat, lon, w[1] / 1e6, w[2] / 1e6))[:n]
            far = dist_m(lat, lon, ranked[-1][1] / 1e6, ranked[-1][2] / 1e6) if ranked else 0
            if far <= r or r > 200000:
                return ranked
            r = far
        else:
            r *= 2


def nearest_cells(db, lat, lon, n=50):
    ring = 1
    while True:
        c0, r0 = int((lat + 90) / CELL), int((lon + 180) / CELL)
        cells = [(c0 + i) * 100000 + (r0 + j) for i in range(-ring, ring + 1) for j in range(-ring, ring + 1)]
        q = "SELECT id, lat_e6, lon_e6, kind FROM water WHERE cell IN (%s)" % ",".join("?" * len(cells))
        rows = db.execute(q, cells).fetchall()
        safe = ring * CELL * 0.8 * 111320 * math.cos(math.radians(lat))  # guaranteed covered radius, roughly
        ranked = sorted(rows, key=lambda w: dist_m(lat, lon, w[1] / 1e6, w[2] / 1e6))[:n]
        if (len(ranked) >= n and dist_m(lat, lon, ranked[-1][1] / 1e6, ranked[-1][2] / 1e6) <= safe) or ring > 40:
            return ranked
        ring += 1


def screen(db, lat, lon):
    """A portrait phone screen at zoom 15 (412 by 860 points, about 1.6 by 3.3 km)."""
    half_h, half_w = 1.65 / 110.54, 0.8 / (111.32 * math.cos(math.radians(lat)))
    return db.execute(
        "SELECT w.id, w.kind, w.substance FROM water_rtree t JOIN water w ON w.id = t.id "
        "WHERE t.min_lat >= ? AND t.max_lat <= ? AND t.min_lon >= ? AND t.max_lon <= ?",
        (round((lat - half_h) * 1e6), round((lat + half_h) * 1e6), round((lon - half_w) * 1e6), round((lon + half_w) * 1e6))).fetchall()


def main(path, runs="300"):
    runs = int(runs)
    t0 = time.perf_counter()
    db = sqlite3.connect(f"file:{path}?mode=ro", uri=True)
    pts = db.execute("SELECT lat_e6, lon_e6 FROM water ORDER BY id").fetchall()
    rnd = random.Random(2)
    jobs = []
    for _ in range(runs):
        la, lo = rnd.choice(pts)
        jobs.append((la / 1e6 + rnd.uniform(-0.009, 0.009), lo / 1e6 + rnd.uniform(-0.011, 0.011)))
    db.close()
    t0 = time.perf_counter()
    db = sqlite3.connect(f"file:{path}?mode=ro", uri=True)
    first = nearest_rtree(db, *jobs[0])
    t_open = (time.perf_counter() - t0) * 1000
    out = {"open + first nearest-50": f"{t_open:.1f} ms"}
    for name, fn in (("nearest 50, R-tree", nearest_rtree), ("nearest 50, grid cells", nearest_cells), ("street-level screen", screen)):
        ts, sizes = [], []
        for la, lo in jobs:
            t = time.perf_counter()
            res = fn(db, la, lo)
            ts.append((time.perf_counter() - t) * 1000)
            sizes.append(len(res))
        out[name] = f"median {st.median(ts):.2f} ms, 95th {sorted(ts)[int(0.95 * len(ts))]:.2f} ms, max {max(ts):.1f} ms (median {st.median(sizes):.0f} rows)"
    a = [r[0] for r in nearest_rtree(db, *jobs[1])]
    b = [r[0] for r in nearest_cells(db, *jobs[1])]
    out["R-tree and grid agree on the nearest 50"] = str(set(a) == set(b))
    for k, v in out.items():
        print(f"- {k}: {v}")


if __name__ == "__main__":
    main(*sys.argv[1:3])
