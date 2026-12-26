"""Spike S16: route from Bellarine fire stations to sample destinations with
Valhalla, offline, and print what a Google Maps comparison needs.

Usage:
  python route_test.py valhalla.json segment.parquet results.md

Destinations are sample points on real roads (there is no incident archive
yet, spike S3). They are picked with a fixed seed so the run repeats, weighted
towards rural roads and tracks, where routing is most likely to go wrong.
Each destination is routed from the nearest station in a straight line.
"""

import json
import random
import sys
import time
from collections import Counter

import pyarrow.parquet as pq
import shapely
import valhalla

# Bellarine stations (Overture places, release 2026-12-16.0). Positions are
# where Overture puts them, not checked on the ground.
STATIONS = {
    "Drysdale": (-38.17344, 144.57071),
    "Portarlington": (-38.11514, 144.65065),
    "St Leonards-Indented Head": (-38.18249, 144.68984),
    "Ocean Grove": (-38.25754, 144.53674),
    "Wallington": (-38.21903, 144.52835),
}
# Bellarine peninsula, roughly east of Leopold.
BOX = (144.47, -38.31, 144.72, -38.09)
WANT = [("track", 3), ("unclassified", 3), ("tertiary", 2), ("residential", 2)]


def pick_destinations(segment_path, seed=16):
    rows = pq.read_table(segment_path, columns=["class", "names", "geometry", "road_surface"]).to_pylist()
    rnd = random.Random(seed)
    out = []
    for cls, n in WANT:
        pool = []
        for r in rows:
            if r["class"] != cls or not (r.get("names") or {}).get("primary"):
                continue
            g = shapely.from_wkb(r["geometry"])
            p = g.interpolate(0.5, normalized=True)
            if BOX[0] < p.x < BOX[2] and BOX[1] < p.y < BOX[3] and g.length > 0.002:
                surf = (r.get("road_surface") or [{}])[0].get("value")
                pool.append((r["names"]["primary"], p.y, p.x, surf))
        pool.sort()
        for name, lat, lon, surf in rnd.sample(pool, n):
            out.append({"class": cls, "road": name, "lat": round(lat, 5), "lon": round(lon, 5), "surface": surf})
    return out


def nearest_station(lat, lon):
    return min(STATIONS.items(), key=lambda s: (s[1][0] - lat) ** 2 + ((s[1][1] - lon) * 0.79) ** 2)


def main(config, segment_path, out_path):
    actor = valhalla.Actor(config)
    dests = pick_destinations(segment_path)
    lines = ["| # | From | To (sample point) | Valhalla time | Valhalla km | Main roads (Valhalla) | Compute ms | Google Maps |",
             "| --- | --- | --- | --- | --- | --- | --- | --- |"]
    timings = []
    for i, d in enumerate(dests, 1):
        sname, (slat, slon) = nearest_station(d["lat"], d["lon"])
        req = {"locations": [{"lat": slat, "lon": slon}, {"lat": d["lat"], "lon": d["lon"]}],
               "costing": "auto", "units": "kilometers",
               "directions_options": {"units": "kilometers", "language": "en-US"}}
        t = time.perf_counter()
        try:
            res = json.loads(actor.route(json.dumps(req)))
        except Exception as e:  # noqa: BLE001 (spike)
            lines.append(f"| {i} | {sname} | {d['road']} ({d['class']}) | failed: {str(e)[:60]} | | | | |")
            continue
        ms = (time.perf_counter() - t) * 1000
        timings.append(ms)
        leg = res["trip"]["legs"][0]
        summ = res["trip"]["summary"]
        roads = Counter()
        for m in leg["maneuvers"]:
            for name in (m.get("street_names") or [])[:1]:
                roads[name] += m.get("length", 0)
        main_roads = ", ".join(n for n, _ in roads.most_common(3))
        gmaps = (f"https://www.google.com/maps/dir/?api=1&origin={slat},{slon}"
                 f"&destination={d['lat']},{d['lon']}&travelmode=driving")
        lines.append(f"| {i} | {sname} | {d['road']} ({d['class']}"
                     f"{', ' + d['surface'] if d['surface'] else ''}) | {summ['time'] / 60:.1f} min | "
                     f"{summ['length']:.1f} | {main_roads} | {ms:.0f} | [open]({gmaps}) |")
    with open(out_path, "w") as f:
        f.write("\n".join(lines) + "\n")
    print("\n".join(lines))
    if timings:
        timings.sort()
        print(f"\ncompute ms: median {timings[len(timings) // 2]:.0f}, max {timings[-1]:.0f}")


if __name__ == "__main__":
    main(*sys.argv[1:4])
