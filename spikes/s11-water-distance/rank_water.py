"""Spike S11: does ranking water by straight-line distance pick the same
water as ranking by driving distance? And how fast is driving-distance
ranking with Valhalla's matrix?

Usage:
  python rank_water.py valhalla.json water.json jobs.csv out.md

water.json: {"hydrant": [...], "tank": [...], "dam": [...]} GeoJSON features
from Vicmap Hydro (fetch_vicmap.py). jobs.csv: rows with lat, lon, class
(the S16 trip destinations stand in for job locations).

For each job: take the K nearest water points in a straight line, get
driving distances from the job to each with one Valhalla matrix call, and
compare the straight-line nearest with the driving nearest. Driving from the
job to the water is used, the way a tanker goes to refill.
"""

import csv
import json
import math
import statistics as st
import sys
import time

import valhalla
from shapely.strtree import STRtree
from shapely.geometry import Point

K = 25         # straight-line candidates sent to the matrix
K_CHECK = 60   # bigger set, to check K was enough


def metres_xy(lat, lon, lat0=-38.2):
    return lon * 111320 * math.cos(math.radians(lat0)), lat * 110540


def main(config, water_path, jobs_path, out_path):
    actor = valhalla.Actor(config)
    water = json.load(open(water_path))
    jobs = list(csv.DictReader(open(jobs_path)))
    lines = []
    for kind in ("hydrant", "any"):
        feats = water["hydrant"] if kind == "hydrant" else water["hydrant"] + water["tank"] + water["dam"]
        pts = [(f["geometry"]["coordinates"][1], f["geometry"]["coordinates"][0]) for f in feats]
        xy = [Point(*metres_xy(la, lo)) for la, lo in pts]
        tree = STRtree(xy)
        res, timings = [], {10: [], 25: [], 60: []}
        for j in jobs:
            jl, jo = float(j["lat"]), float(j["lon"])
            here = Point(*metres_xy(jl, jo))
            near = sorted(tree.query_nearest(here, max_distance=30000, return_distance=False, all_matches=True), key=lambda i: xy[i].distance(here))
            if len(near) < K_CHECK:
                near = sorted(range(len(xy)), key=lambda i: xy[i].distance(here))
            cand = near[:K_CHECK]
            straight = [xy[i].distance(here) for i in cand]
            for k in (10, 25, 60):
                q = {"sources": [{"lat": jl, "lon": jo}],
                     "targets": [{"lat": pts[i][0], "lon": pts[i][1]} for i in cand[:k]],
                     "costing": "auto"}
                t0 = time.perf_counter()
                m = json.loads(actor.matrix(json.dumps(q)))
                timings[k].append((time.perf_counter() - t0) * 1000)
                if k == 60:
                    row = m["sources_to_targets"][0]
            drive = [(c.get("distance") or float("inf")) * 1000 for c in row]
            dtime = [c.get("time") or float("inf") for c in row]
            best60 = min(range(len(cand)), key=lambda i: drive[i])
            best25 = min(range(K), key=lambda i: drive[i])
            res.append({"class": j["class"], "straight_m": straight[0], "drive_nearest_m": drive[best60],
                        "drive_of_straight_nearest_m": drive[0], "same": best60 == 0,
                        "rank": best60 + 1, "k25_ok": best25 == best60,
                        "extra_m": drive[0] - drive[best60], "extra_s": dtime[0] - dtime[best60],
                        "reachable": drive[best60] < float("inf")})
        ok = [r for r in res if r["reachable"] and r["drive_of_straight_nearest_m"] < float("inf")]
        lines += [f"### {'Hydrants only' if kind == 'hydrant' else 'Any water (hydrants, tanks, dams)'}: {len(feats)} points, {len(jobs)} jobs", "",
                  "| Group | Jobs | Straight-line nearest is also driving nearest | Driving nearest is in straight-line top 5 | top 10 | Median straight line to nearest | Median drive to driving nearest | When they differ: median extra drive | 90th percentile extra drive |",
                  "| --- | --- | --- | --- | --- | --- | --- | --- | --- |"]
        for name, g in [("All", ok)] + [(c, [r for r in ok if r["class"] == c]) for c in ("residential", "tertiary", "secondary", "unclassified", "track")]:
            if not g:
                continue
            diff = [r for r in g if not r["same"]]
            ex = sorted(r["extra_m"] for r in diff) or [0]
            lines.append(f"| {name} | {len(g)} | {sum(r['same'] for r in g) / len(g):.0%} | {sum(r['rank'] <= 5 for r in g) / len(g):.0%} | "
                         f"{sum(r['rank'] <= 10 for r in g) / len(g):.0%} | {st.median(r['straight_m'] for r in g):.0f} m | "
                         f"{st.median(r['drive_nearest_m'] for r in g):.0f} m | {st.median(ex):.0f} m | {ex[int(0.9 * (len(ex) - 1))]:.0f} m |")
        lines += ["", f"Unreachable or failed: {len(res) - len(ok)}. Driving nearest found within the {K} straight-line nearest: {sum(r['k25_ok'] for r in ok) / len(ok):.1%}.",
                  "", "Matrix time on the spike machine (one job to K water points): " + ", ".join(
                      f"K={k}: median {st.median(v):.1f} ms, max {max(v):.0f} ms" for k, v in timings.items()), ""]
    open(out_path, "w").write("\n".join(lines) + "\n")
    print("\n".join(lines))


if __name__ == "__main__":
    main(*sys.argv[1:5])
