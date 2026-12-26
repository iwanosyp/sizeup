"""Spike S16: compare Valhalla (offline, Overture/OpenStreetMap roads) with
Google's Routes API for many station-to-destination trips on the Bellarine.

Usage:
  python compare_google.py valhalla.json segment.parquet PER_STATION out_prefix [RADIUS_KM]

Trips start at each station in STATIONS and go to PER_STATION sample points on
roads within RADIUS_KM (default 10) of that station, in a straight line.

Writes out_prefix.csv (one row per trip) and out_prefix.md (summary).

What is kept: only comparison figures (time and distance differences, and how
much of Valhalla's route runs along Google's). Google's route shapes are used
in memory and not written anywhere, in line with Google's limits on storing
its content.

Google credentials, either:
- an API key in GOOGLE_ROUTES_KEY, sent as X-Goog-Api-Key; or
- an OAuth access token added by the network proxy as "Authorization: Bearer"
  (a network secret), with GOOGLE_PROJECT set to the Cloud project ID, sent
  as X-Goog-User-Project so Google knows which project to bill. The script
  sends a placeholder Authorization header for the proxy to replace.
"""

import csv
import json
import math
import os
import random
import statistics
import sys
import time
import urllib.request

import pyarrow.parquet as pq
import shapely
import valhalla


# Station positions from Overture places (release 2026-12-16.0), not checked
# on the ground.
STATIONS = {
    "Ocean Grove": (-38.25754, 144.53674),
    "Wallington": (-38.21903, 144.52835),
    "Mannerim": (-38.19597, 144.61098),
    "Drysdale": (-38.17344, 144.57071),
}
MIX = [("residential", 0.25), ("unclassified", 0.25), ("tertiary", 0.2), ("track", 0.2), ("secondary", 0.1)]
GOOGLE_URL = "https://routes.googleapis.com/directions/v2:computeRoutes"
NEAR_M = 40  # a Valhalla point counts as "on Google's route" within this distance


def decode_polyline(s, precision):
    """Decode a Google-style encoded polyline into [(lat, lon), ...]."""
    coords, idx, lat, lon, factor = [], 0, 0, 0, 10 ** precision
    while idx < len(s):
        for which in (0, 1):
            shift = result = 0
            while True:
                b = ord(s[idx]) - 63
                idx += 1
                result |= (b & 0x1F) << shift
                shift += 5
                if b < 0x20:
                    break
            d = ~(result >> 1) if result & 1 else result >> 1
            if which == 0:
                lat += d
            else:
                lon += d
        coords.append((lat / factor, lon / factor))
    return coords


def to_metres(coords, lat0):
    kx = 111320 * math.cos(math.radians(lat0))
    return shapely.LineString([(lon * kx, lat * 110540) for lat, lon in coords])


def overlap(valhalla_coords, google_coords):
    """Share of Valhalla's route (by length) lying within NEAR_M of Google's."""
    lat0 = valhalla_coords[0][0]
    v, g = to_metres(valhalla_coords, lat0), to_metres(google_coords, lat0)
    if v.length == 0:
        return 1.0
    step = 20.0
    n = max(2, int(v.length / step))
    pts = [v.interpolate(i / (n - 1), normalized=True) for i in range(n)]
    gb = g.buffer(NEAR_M)
    return sum(1 for p in pts if gb.contains(p)) / len(pts)


def km_between(a, b):
    kx = 111.32 * math.cos(math.radians((a[0] + b[0]) / 2))
    return math.hypot((a[1] - b[1]) * kx, (a[0] - b[0]) * 110.54)


def load_road_points(segment_path):
    rows = pq.read_table(segment_path, columns=["class", "names", "geometry", "road_surface"]).to_pylist()
    pts = []
    for r in rows:
        if r["class"] not in dict(MIX):
            continue
        g = shapely.from_wkb(r["geometry"])
        if g.length < 0.001:
            continue
        p = g.interpolate(0.5, normalized=True)
        surf = (r.get("road_surface") or [{}])[0].get("value")
        pts.append((r["class"], round(p.y, 5), round(p.x, 5), (r.get("names") or {}).get("primary") or "", surf or ""))
    pts.sort()
    return pts


def pick_destinations(points, station, count, radius_km, seed):
    """Sample road points within radius_km of station, mixed by road class.
    Any class short of its share is topped up from the others."""
    rnd = random.Random(seed)
    near = [p for p in points if 0.3 < km_between(station, (p[1], p[2])) <= radius_km]
    chosen = []
    for cls, share in MIX:
        pool = [p for p in near if p[0] == cls]
        chosen += rnd.sample(pool, min(len(pool), round(count * share)))
    rest = [p for p in near if p not in set(chosen)]
    if len(chosen) < count:
        chosen += rnd.sample(rest, min(len(rest), count - len(chosen)))
    return [{"class": c, "lat": la, "lon": lo, "road": n, "surface": s} for c, la, lo, n, s in chosen]


def google_route(o, d):
    body = {
        "origin": {"location": {"latLng": {"latitude": o[0], "longitude": o[1]}}},
        "destination": {"location": {"latLng": {"latitude": d[0], "longitude": d[1]}}},
        "travelMode": "DRIVE",
        "routingPreference": "TRAFFIC_UNAWARE",
        "regionCode": "au",
        "units": "METRIC",
    }
    headers = {
        "Content-Type": "application/json",
        "X-Goog-FieldMask": "routes.duration,routes.distanceMeters,routes.polyline.encodedPolyline",
    }
    if os.environ.get("GOOGLE_ROUTES_KEY"):
        headers["X-Goog-Api-Key"] = os.environ["GOOGLE_ROUTES_KEY"]
    else:
        headers["Authorization"] = "Bearer placeholder-the-proxy-replaces-this"
        if os.environ.get("GOOGLE_PROJECT"):
            headers["X-Goog-User-Project"] = os.environ["GOOGLE_PROJECT"]
    req = urllib.request.Request(GOOGLE_URL, data=json.dumps(body).encode(), method="POST", headers=headers)
    with urllib.request.urlopen(req, timeout=30) as r:
        res = json.load(r)
    if not res.get("routes"):
        return None
    rt = res["routes"][0]
    return {
        "time_s": float(rt["duration"].rstrip("s")),
        "dist_m": rt.get("distanceMeters", 0),
        "coords": decode_polyline(rt["polyline"]["encodedPolyline"], 5),
    }


def main(config, segment_path, per_station, prefix, radius_km="10"):
    actor = valhalla.Actor(config)
    points = load_road_points(segment_path)
    trips = []
    for k, (sname, spos) in enumerate(STATIONS.items()):
        for d in pick_destinations(points, spos, int(per_station), float(radius_km), seed=1600 + k):
            trips.append((sname, spos, d))
    print(f"{len(trips)} trips", flush=True)
    rows = []
    for i, (sname, (slat, slon), d) in enumerate(trips, 1):
        row = {"n": i, "from": sname, "km_from_station": round(km_between((slat, slon), (d["lat"], d["lon"])), 1), "class": d["class"], "surface": d["surface"], "road": d["road"],
               "lat": d["lat"], "lon": d["lon"]}
        try:
            v = json.loads(actor.route(json.dumps({
                "locations": [{"lat": slat, "lon": slon}, {"lat": d["lat"], "lon": d["lon"]}],
                "costing": "auto", "units": "kilometers"})))
            vs = v["trip"]["summary"]
            vcoords = decode_polyline(v["trip"]["legs"][0]["shape"], 6)
        except Exception as e:  # noqa: BLE001 (spike)
            row["error"] = "valhalla: " + str(e)[:80]
            rows.append(row)
            continue
        try:
            g = google_route((slat, slon), (d["lat"], d["lon"]))
        except Exception as e:  # noqa: BLE001 (spike)
            row["error"] = "google: " + str(e)[:80]
            rows.append(row)
            if i == 1:
                raise
            continue
        if not g:
            row["error"] = "google: no route"
            rows.append(row)
            continue
        vt, gt = vs["time"], g["time_s"]
        vd, gd = vs["length"] * 1000, g["dist_m"]
        row.update({
            "time_diff_min": round((vt - gt) / 60, 2),
            "time_ratio": round(vt / gt, 3) if gt else "",
            "dist_diff_km": round((vd - gd) / 1000, 2),
            "dist_ratio": round(vd / gd, 3) if gd else "",
            "overlap": round(overlap(vcoords, g["coords"]), 3),
            "trip_min": round(gt / 60, 1),  # length band only, for grouping
        })
        rows.append(row)
        time.sleep(0.1)
        if i % 50 == 0:
            print(f"{i}/{len(trips)}", flush=True)

    # Ratios stay out of the saved file: with a difference, a ratio would let
    # Google's own time or distance be worked back out.
    fields = ["n", "from", "km_from_station", "class", "surface", "road", "lat", "lon", "time_diff_min",
              "dist_diff_km", "overlap", "error"]
    with open(prefix + ".csv", "w", newline="") as f:
        w = csv.DictWriter(f, fieldnames=fields)
        w.writeheader()
        for r in rows:
            w.writerow({k: r.get(k, "") for k in fields})

    ok = [r for r in rows if "overlap" in r]
    lines = [f"Trips: {len(rows)}, compared: {len(ok)}, errors: {len(rows) - len(ok)}", "",
             "| Group | Trips | Same route (≥90% overlap) | Median overlap | "
             "Median time diff (Valhalla − Google) | Within 2 min | Median distance diff |",
             "| --- | --- | --- | --- | --- | --- | --- |"]
    groups = ([("All", ok)] + [(c, [r for r in ok if r["class"] == c]) for c, _ in MIX]
              + [("From " + n, [r for r in ok if r["from"] == n]) for n in STATIONS])
    for name, g in groups:
        if not g:
            continue
        same = sum(1 for r in g if r["overlap"] >= 0.9) / len(g)
        within = sum(1 for r in g if abs(r["time_diff_min"]) <= 2) / len(g)
        lines.append(f"| {name} | {len(g)} | {same:.0%} | {statistics.median(r['overlap'] for r in g):.0%} | "
                     f"{statistics.median(r['time_diff_min'] for r in g):+.1f} min | {within:.0%} | "
                     f"{statistics.median(r['dist_diff_km'] for r in g):+.2f} km |")
    with open(prefix + ".md", "w") as f:
        f.write("\n".join(lines) + "\n")
    print("\n".join(lines))


if __name__ == "__main__":
    main(*sys.argv[1:5])
