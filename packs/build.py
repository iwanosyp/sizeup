"""Build the offline pack for one CFA district (roadmap N3, spike S17).

Usage:
  python build.py DISTRICT OUTDIR [--build YYYYMMDD] [--pmtiles PATH]
  python build.py index APP_ASSETS_DIR        # the district list the app carries
  python build.py testarea BOX OUTDIR [--zones-dir DIR]
                                              # water.sqlite, routing.tar, roads.sqlite and topo.pmtiles for the test
                                              # area the app carries (BOX: minlon,minlat,maxlon,maxlat)

A district pack is a folder of files plus manifest.json:
  basemap.pmtiles    Protomaps basemap cut to the district (500 m margin), to zoom 15
  addresses.sqlite   Vicmap Address, roads and localities for the district plus about 1 km
  water.sqlite       Vicmap Hydro hydrants, tanks and dams (larger dams from their outlines, D84), district plus about 20 km (water_routing.py, D116)
  routing.tar        Valhalla routing tiles, Vicmap roads and DTP speed zones, district plus about 25 km
  roads.sqlite       Vicmap road access (class, sealed, seasonal closures, fords, limits, gates, barriers), district plus about 1 km
  topo.pmtiles       Vicmap Elevation contours (10 and 20 m, and 1 m where there are any) and Vicmap
                     Transport tracks and trails, district plus about 1 km, vector tiles (topo.py)
                     (spikes/s10-locating/build_pack.py format)
  manifest.json      district, version, built date, sources, and each file's
                     size, SHA-256 (the app checks both before using a file) and
                     name on the pack host

and an upload/ folder with what goes on the pack host, all in one flat folder:
  dNN-manifest.json, dNN-basemap.<sha12>.pmtiles, dNN-addresses.<sha12>.sqlite,
  dNN-water.<sha12>.sqlite, dNN-routing.<sha12>.tar, dNN-roads.<sha12>.sqlite,
  dNN-topo.<sha12>.pmtiles
Files are named by their checksum, so a phone never gets half of an old file and
half of a new one; old files can be deleted a month after a new pack is up.

Needs: shapely, go-pmtiles (go install github.com/protomaps/go-pmtiles@latest), and what
topo.py needs (tippecanoe); access to build.protomaps.com,
opendata.maps.vic.gov.au and elevation-tiles-prod.s3.amazonaws.com.
"""

import argparse
import csv
import datetime as dt
import hashlib
import json
import os
import shutil
import subprocess
import sys
import time
import urllib.parse
import urllib.request

from shapely import prepared

import topo
import water_routing
from shapely.geometry import Point, mapping, shape

HERE = os.path.dirname(os.path.abspath(__file__))
S10 = os.path.join(HERE, "..", "spikes", "s10-locating")
WFS = "https://opendata.maps.vic.gov.au/geoserver/wfs"
FORMAT = 6  # bump when the app must read packs differently (2: water and routing; 3: roads; 4: topo; 5: topo with tracks; 6: topo with all its lines, no hill shading)


def districts():
    q = urllib.parse.urlencode({"service": "WFS", "version": "2.0.0", "request": "GetFeature", "srsName": "EPSG:4326",
                                "typeNames": "open-data-platform:cfa_district", "outputFormat": "application/json"})
    for attempt in range(4):
        try:
            fs = json.loads(urllib.request.urlopen(f"{WFS}?{q}", timeout=300).read())["features"]
            return {f["properties"]["cfa_district"]: shape(f["geometry"]) for f in fs}
        except Exception:  # noqa: BLE001 (the server times out now and then)
            if attempt == 3:
                raise
            time.sleep(10)


def latest_build():
    """Protomaps keeps the last few daily builds; take the newest that answers."""
    day = dt.date.today()
    for back in range(8):
        name = (day - dt.timedelta(days=back)).strftime("%Y%m%d")
        try:
            urllib.request.urlopen(urllib.request.Request(f"https://build.protomaps.com/{name}.pmtiles", method="HEAD", headers={"User-Agent": "sizeup-pack-builder"}), timeout=30)
            return name
        except Exception:  # noqa: BLE001
            continue
    sys.exit("No Protomaps build found in the last 8 days")


def sha256(path):
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for b in iter(lambda: f.read(1 << 20), b""):
            h.update(b)
    return h.hexdigest()


def clip(work, area):
    """The downloaded box cut to the district outline plus about 1 km: addresses inside
    it, and road lines that touch it (so a road leaving the district keeps its line)."""
    out = os.path.join(work, "clipped")
    os.makedirs(out, exist_ok=True)
    p = prepared.prep(area)
    with open(os.path.join(work, "addresses.csv"), newline="") as f, open(os.path.join(out, "addresses.csv"), "w", newline="") as g:
        r = csv.DictReader(f)
        w = csv.DictWriter(g, r.fieldnames)
        w.writeheader()
        kept = sum(1 for row in r if p.contains(Point(float(row["lon"]), float(row["lat"]))) and (w.writerow(row) or True))
    roads = json.load(open(os.path.join(work, "roads.geojson")))
    roads["features"] = [ft for ft in roads["features"] if ft["geometry"] and p.intersects(shape(ft["geometry"]))]
    json.dump(roads, open(os.path.join(out, "roads.geojson"), "w"))
    shutil.copyfile(os.path.join(work, "localities.geojson"), os.path.join(out, "localities.geojson"))
    print(f"clipped to the district: {kept} addresses, {len(roads['features'])} road lines")
    return out


def build(district, out, build_name, tool, reuse=False, zones_dir=None, fine=True):
    g = districts()[district]
    os.makedirs(out, exist_ok=True)
    work = os.path.join(out, "work")
    os.makedirs(work, exist_ok=True)
    region = os.path.join(work, "region.geojson")
    json.dump({"type": "FeatureCollection", "features": [{"type": "Feature", "properties": {},
               "geometry": mapping(g.buffer(0.005).simplify(0.002))}]}, open(region, "w"))
    build_name = build_name or latest_build()

    basemap = os.path.join(out, "basemap.pmtiles")
    if not (reuse and os.path.exists(basemap)):
        subprocess.run([tool, "extract", f"https://build.protomaps.com/{build_name}.pmtiles", basemap,
                        f"--region={region}", "--maxzoom=15"], check=True)

    x0, y0, x1, y1 = g.buffer(0.01).bounds
    box = f"{x0:.3f},{y0:.3f},{x1:.3f},{y1:.3f}"
    sqlite = os.path.join(out, "addresses.sqlite")
    if not (reuse and os.path.exists(sqlite)):
        if not os.path.exists(os.path.join(work, "addresses.csv")):
            subprocess.run([sys.executable, os.path.join(S10, "fetch.py"), box, work], check=True)
        clipped = clip(work, g.buffer(0.01))
        if os.path.exists(sqlite):
            os.remove(sqlite)
        subprocess.run([sys.executable, os.path.join(S10, "build_pack.py"), clipped, sqlite], check=True)

    rtar = os.path.join(out, "routing.tar")
    if not (reuse and os.path.exists(rtar)):
        big = water_routing.margin_km(g, water_routing.ROUTING_KM)
        bx = big.bounds
        water_routing.routing(work, big, bx, zones_dir or work, rtar)
    # After routing: an outlined dam's mark goes on its edge nearest a road (D84).
    wsql = os.path.join(out, "water.sqlite")
    if not (reuse and os.path.exists(wsql)):
        far = water_routing.margin_km(g, water_routing.WATER_KM)
        water_routing.water(work, far, far.bounds, wsql)
    rsql = os.path.join(out, "roads.sqlite")
    if not (reuse and os.path.exists(rsql)):
        water_routing.roads(work, g.buffer(0.01), (x0, y0, x1, y1), rsql)
    tp = os.path.join(out, "topo.pmtiles")
    if not (reuse and os.path.exists(tp)):
        topo.vectors(work, g.buffer(0.01), (x0, y0, x1, y1), tp, fine)

    today = dt.date.today().isoformat()
    files = {}
    for name in ("basemap.pmtiles", "addresses.sqlite", "water.sqlite", "routing.tar", "roads.sqlite", "topo.pmtiles"):
        p = os.path.join(out, name)
        h = sha256(p)
        stem, ext = name.split(".")
        files[name] = {"size": os.path.getsize(p), "sha256": h, "path": f"d{district}-{stem}.{h[:12]}.{ext}"}
    manifest = {
        "format": FORMAT,
        "district": district,
        # Changes when any file does, so the app's "is there an update" check sees it.
        "version": today.replace("-", "") + "-" + hashlib.sha256("".join(f["sha256"] for f in files.values()).encode()).hexdigest()[:8],
        "built": today,
        "bounds": [round(v, 4) for v in g.bounds],
        "files": files,
        "sources": {
            "basemap.pmtiles": f"Protomaps build {build_name}, OpenStreetMap contributors (ODbL)",
            "addresses.sqlite": f"Vicmap Address, Vicmap Transport and Vicmap Admin, {today}, State of Victoria (CC BY 4.0)",
            "water.sqlite": f"Vicmap Hydro, {today}, State of Victoria (CC BY 4.0)",
            "routing.tar": f"Vicmap Transport, {today}, and DTP Speed Zones (November 2026), State of Victoria (CC BY 4.0)",
            "roads.sqlite": f"Vicmap Transport, {today}, State of Victoria (CC BY 4.0)",
            "topo.pmtiles": f"Vicmap Elevation contours and Vicmap Transport tracks, {today}, State of Victoria (CC BY 4.0)",
        },
    }
    json.dump(manifest, open(os.path.join(out, "manifest.json"), "w"), indent=1)
    up = os.path.join(out, "upload")
    os.makedirs(up, exist_ok=True)
    for name, f in files.items():
        dest = os.path.join(up, f["path"])
        if not os.path.exists(dest):
            shutil.copyfile(os.path.join(out, name), dest)
    shutil.copyfile(os.path.join(out, "manifest.json"), os.path.join(up, f"d{district}-manifest.json"))
    print(json.dumps({k: manifest[k] for k in ("district", "version")}), {n: f"{f['size'] / 1e6:.1f} MB" for n, f in files.items()})


def index(assets):
    """The district list the app carries: simplified outlines, to find the district for a place."""
    out = {"source": "Vicmap Admin cfa_district, State of Victoria (CC BY 4.0)", "districts": []}
    for n, g in sorted(districts().items()):
        s = g.simplify(0.01)
        out["districts"].append({"id": n, "bounds": [round(v, 3) for v in g.bounds],
                                 "outline": json.loads(json.dumps(mapping(s)), parse_float=lambda v: round(float(v), 3))})
    path = os.path.join(assets, "districts.json")
    json.dump(out, open(path, "w"), separators=(",", ":"))
    print(path, os.path.getsize(path), "bytes")


def testarea(box, out, zones_dir=None):
    from shapely.geometry import box as mkbox
    b = tuple(float(v) for v in box.split(","))
    work = os.path.join(out, "work-testarea")
    os.makedirs(work, exist_ok=True)
    big = water_routing.margin_km(mkbox(*b), 5)
    water_routing.routing(work, big, big.bounds, zones_dir or work, os.path.join(out, "routing.tar"))
    water_routing.water(work, mkbox(*b), b, os.path.join(out, "water.sqlite"))
    water_routing.roads(work, mkbox(*b), b, os.path.join(out, "roads.sqlite"))
    topo.vectors(work, mkbox(*b), b, os.path.join(out, "topo.pmtiles"))


if __name__ == "__main__":
    if len(sys.argv) > 1 and sys.argv[1] == "index":
        index(sys.argv[2])
    elif len(sys.argv) > 1 and sys.argv[1] == "testarea":
        zi = sys.argv.index("--zones-dir") if "--zones-dir" in sys.argv else None
        testarea(sys.argv[2], sys.argv[3], sys.argv[zi + 1] if zi else None)
    else:
        a = argparse.ArgumentParser()
        a.add_argument("district")
        a.add_argument("out")
        a.add_argument("--build")
        a.add_argument("--pmtiles", default="go-pmtiles")
        a.add_argument("--reuse", action="store_true", help="keep files already in OUTDIR (to redo the manifest)")
        a.add_argument("--no-fine", action="store_true", help="leave the 1 m LiDAR contours out of topo.pmtiles (city districts, where Vicmap paging gives out on them)")
        a.add_argument("--zones-dir", help="where to keep the statewide speed zones download (477 MB), shared by districts")
        o = a.parse_args()
        build(o.district.zfill(2), o.out, o.build, o.pmtiles, o.reuse, o.zones_dir, not o.no_fine)
