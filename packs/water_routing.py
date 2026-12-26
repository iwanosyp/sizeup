"""The water and routing parts of a district pack (roadmap N4; spikes S2, S2b, S11, S13).

water.sqlite: Vicmap Hydro hydrants, water tanks and dams for the district plus
about 1 km (CC BY 4.0). Tanks and dams are mapped from aerial photos and never
checked, so the app keeps them apart and flags them "Unverified" (decision D8).

  water(id, kind, lon, lat, substance, verified, org, status)
    id         Vicmap feature id (pfi), stable across Vicmap reloads (S17)
    kind       'hydrant', 'tank' or 'dam'
    lon, lat   microdegrees (GDA2020, taken as WGS84: under a metre apart)
    substance  hydrants: Vicmap substance_extracted code (4 potable, 5 non-potable,
               6 reclaimed, 7 raw, 8 recyclable), else null
    verified   date the supplying organisation last verified it, else null
    org        Vicmap auth_org_code of the supplier
    status     Vicmap operational_status, else null

routing.tar: Valhalla routing tiles from Vicmap Transport roads and DTP Speed Zones
(CC BY 4.0) for the district plus about 5 km, built as in S11.
"""

import json
import math
import os
import shutil
import sqlite3
import subprocess
import sys
import urllib.request

import ijson
from shapely import prepared
from shapely.geometry import LineString, Point, shape

HERE = os.path.dirname(os.path.abspath(__file__))
S11 = os.path.join(HERE, "..", "spikes", "s11-water-distance")
sys.path.insert(0, S11)
import fetch_vicmap  # noqa: E402  (the S11 WFS pager)

SPEED_ZONES = ("https://opendata.transport.vic.gov.au/dataset/975b80b9-e530-46e2-80a5-54002765e81a/resource/"
               "1c3de5e6-f131-407a-974a-94a8ee45dcfd/download/speed_zones_november_2026.geojson")
KINDS = {"hydrant": ("hy_water_struct_point", "feature_type_code='water hydrant'"),
         "tank": ("hy_water_struct_point", "feature_type_code='tank_water'"),
         "dam": ("hy_water_point", "feature_type_code='wb_dam'")}
# Gates, barriers and limits are points in a layer of their own; tr_road has few of the limits.
SPOTS = ("tr_road_infrastructure", "(feature_type_code IN ('gate','barrier') OR height_limit>0 OR load_limit>0)")


def _download(url, dest):
    req = urllib.request.Request(url, headers={"User-Agent": "sizeup-pack-builder"})
    with urllib.request.urlopen(req, timeout=600) as r, open(dest, "wb") as f:
        shutil.copyfileobj(r, f, 1 << 20)


def _cached(path, make):
    if not os.path.exists(path):
        tmp = path + ".tmp"
        make(tmp)
        os.replace(tmp, path)
    return path


def water(work, area, box, out):
    """Write water.sqlite for the points inside area (a shapely shape)."""
    def get(tmp):
        json.dump({k: fetch_vicmap.fetch(box, layer, where) for k, (layer, where) in KINDS.items()}, open(tmp, "w"))
    pts = json.load(open(_cached(os.path.join(work, "water.json"), get)))
    p = prepared.prep(area)
    if os.path.exists(out):
        os.remove(out)
    db = sqlite3.connect(out)
    db.executescript("""CREATE TABLE water (id INTEGER PRIMARY KEY, kind TEXT NOT NULL, lon INTEGER NOT NULL, lat INTEGER NOT NULL,
                          substance TEXT, verified TEXT, org TEXT, status TEXT);""")
    counts = {}
    for kind, feats in pts.items():
        for f in feats:
            g = f.get("geometry")
            if not g:
                continue
            c = g["coordinates"]
            lon, lat = (c[0] if g["type"] == "MultiPoint" else c)[:2]
            if not p.contains(Point(lon, lat)):
                continue
            q = f["properties"]
            sub = q.get("substance_extracted") if kind == "hydrant" else None
            db.execute("INSERT OR REPLACE INTO water VALUES (?,?,?,?,?,?,?,?)", (
                q["pfi"], kind, round(lon * 1e6), round(lat * 1e6), str(sub) if sub not in (None, "") else None,
                (q.get("auth_org_verified") or "")[:10] or None, str(q.get("auth_org_code") or "") or None,
                str(q.get("operational_status")) if q.get("operational_status") not in (None, "") else None))
            counts[kind] = counts.get(kind, 0) + 1
    db.execute("CREATE INDEX water_lat ON water(lat, lon)")
    db.commit()
    db.execute("VACUUM")
    db.close()
    print("water:", counts, f"{os.path.getsize(out) / 1e6:.1f} MB")


def routing(work, area, box, zones_dir, out):
    """Write routing.tar: Valhalla tiles for the roads that touch area."""
    zones_all = _cached(os.path.join(zones_dir, "speed_zones.geojson"),
                        lambda tmp: _download(SPEED_ZONES, tmp))
    roads = _cached(os.path.join(work, "tr_road_full.geojson"),
                    lambda tmp: json.dump({"type": "FeatureCollection", "features": fetch_vicmap.fetch(box, "tr_road")}, open(tmp, "w")))
    p = prepared.prep(area)
    rs = json.load(open(roads))
    rs["features"] = [f for f in rs["features"] if f.get("geometry") and p.intersects(shape(f["geometry"]))]
    clipped = os.path.join(work, "roads_area.geojson")
    json.dump(rs, open(clipped, "w"))

    zones = os.path.join(work, "speed_zones_area.geojson")
    if not os.path.exists(zones):
        keep = []
        with open(zones_all, "rb") as fh:
            for z in ijson.items(fh, "features.item", use_float=True):
                g = z.get("geometry")
                if not g or not g.get("coordinates"):
                    continue
                cs = [c for line in g["coordinates"] for c in line] if g["type"] == "MultiLineString" else g["coordinates"]
                if len(cs) >= 2 and p.intersects(LineString([c[:2] for c in cs])):
                    keep.append(z)
        json.dump({"type": "FeatureCollection", "features": keep}, open(zones, "w"))

    pbf = os.path.join(work, "area.osm.pbf")
    if os.path.exists(pbf):
        os.remove(pbf)
    subprocess.run([sys.executable, os.path.join(S11, "vicmap_to_osm.py"), clipped, pbf, zones], check=True)

    import valhalla
    tiles = os.path.join(work, "tiles")
    shutil.rmtree(tiles, ignore_errors=True)
    os.makedirs(tiles)
    unused = os.path.join(work, "unused.tar")
    open(unused, "a").close()  # get_config wants the extract path to exist
    c = valhalla.get_config(tile_extract=unused, tile_dir=tiles)
    c["mjolnir"]["admin"] = os.path.join(work, "admins.sqlite")
    conf = os.path.join(work, "valhalla.json")
    json.dump(c, open(conf, "w"), indent=1)
    vb = os.path.join(os.path.dirname(valhalla.__file__), "bin")
    subprocess.run([os.path.join(vb, "valhalla_build_admins"), "-c", conf, pbf], check=True)
    subprocess.run([os.path.join(vb, "valhalla_build_tiles"), "-c", conf, pbf], check=True)
    if os.path.exists(out):
        os.remove(out)
    # Fixed order and times, so the same roads give the same file (and checksum).
    subprocess.run(["tar", "-C", tiles, "--sort=name", "--mtime=2026-01-01", "--owner=0", "--group=0", "--numeric-owner",
                    "-cf", out, "."], check=True)
    print("routing:", len(rs["features"]), "roads,", f"{os.path.getsize(out) / 1e6:.1f} MB")


def margin_km(g, km):
    """g grown by about km kilometres (degrees, corrected for latitude)."""
    return g.buffer(km / (111.32 * math.cos(math.radians(g.centroid.y))))


def _line_blob(coords):
    """int32 LE microdegree deltas, as the address pack's road lines (S10)."""
    import struct
    out, px, py = bytearray(), 0, 0
    for c in coords:
        x, y = round(c[0] * 1e6), round(c[1] * 1e6)
        out += struct.pack("<ii", x - px, y - py)
        px, py = x, y
    return bytes(out)


def roads(work, area, box, out):
    """Write roads.sqlite: what the card says about access near the job (roadmap N5).

      road(id, name, class, seal, feature, close_md, open_md, load, height, x0, y0, x1, y1, line)
        class      Vicmap class_code (1 highway ... 5 local, 6 minor road or track, 7 4WD track, 9 trail)
        seal       1 sealed, 2 unsealed, else null (other codes not yet explained by Vicmap)
        feature    road, trail, bridge, ford, tunnel, ...
        close_md, open_md   seasonal closure as MM-DD (closed from close_md to open_md), else null
        load, height        limits in tonnes and metres, else null
        x0..y1     the line's box in microdegrees, for finding roads near a point
        line       the line, as int32 LE microdegree deltas
      spot(id, kind, name, height, load, lon, lat, updated)   from Vicmap's Road Infrastructure layer
        kind       gate, barrier, or what has the limit: tunnel (also underpasses), bridge, ...
        name       the road it is on, or null; height, load   limits in metres and tonnes, else null
        updated    when Vicmap last changed the record, YYYY-MM-DD: often many years ago
    Only roads Vicmap marks open or in service (road_status O or S); proposed and
    closed records are left out.
    """
    rs = json.load(open(os.path.join(work, "tr_road_full.geojson")))["features"]
    p = prepared.prep(area)
    if os.path.exists(out):
        os.remove(out)
    db = sqlite3.connect(out)
    db.executescript("""CREATE TABLE road (id INTEGER PRIMARY KEY, name TEXT, class INTEGER, seal INTEGER, feature TEXT,
                          close_md TEXT, open_md TEXT, load REAL, height REAL, x0 INTEGER, y0 INTEGER, x1 INTEGER, y1 INTEGER, line BLOB);""")
    n = 0
    for f in rs:
        q, g = f["properties"], f.get("geometry")
        if not g or q.get("road_status") not in ("O", "S") or q.get("feature_type_code") in ("foot_bridge", "ferry_route"):
            continue
        lines = [g["coordinates"]] if g["type"] == "LineString" else g["coordinates"] if g["type"] == "MultiLineString" else []
        md = lambda v: v[5:10] if v and len(v) >= 10 else None
        num = lambda v: float(v) if v not in (None, "", "0", 0) else None
        for i, cs in enumerate(lines):
            if len(cs) < 2 or not p.intersects(LineString([c[:2] for c in cs])):
                continue
            xs, ys = [c[0] for c in cs], [c[1] for c in cs]
            seal = str(q.get("road_seal"))
            db.execute("INSERT OR REPLACE INTO road VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)", (
                q["pfi"] * 10 + i, q.get("ezi_road_name_label") or None, int(q["class_code"]) if q.get("class_code") not in (None, "") else None,
                int(seal) if seal in ("1", "2") else None, q.get("feature_type_code"),
                md(q.get("seasonal_close_date")), md(q.get("seasonal_open_date")), num(q.get("load_limit")), num(q.get("height_limit")),
                round(min(xs) * 1e6), round(min(ys) * 1e6), round(max(xs) * 1e6), round(max(ys) * 1e6), _line_blob(cs)))
            n += 1
    def get(tmp):
        json.dump(fetch_vicmap.fetch(box, *SPOTS), open(tmp, "w"))
    named = {f["properties"]["pfi"]: f["properties"].get("ezi_road_name_label") for f in rs}
    spots = {}
    db.execute("""CREATE TABLE spot (id INTEGER PRIMARY KEY, kind TEXT NOT NULL, name TEXT, height REAL, load REAL,
                    lon INTEGER NOT NULL, lat INTEGER NOT NULL, updated TEXT)""")
    for f in json.load(open(_cached(os.path.join(work, "spots.json"), get))):
        q, g = f["properties"], f.get("geometry")
        name = next((v for v in (named.get(q.get("conpfi1")), named.get(q.get("conpfi2"))) if v and v != "Unnamed"), None)
        for i, c in enumerate([] if not g else [g["coordinates"]] if g["type"] == "Point" else g["coordinates"]):
            if p.contains(Point(c[0], c[1])):
                db.execute("INSERT OR REPLACE INTO spot VALUES (?,?,?,?,?,?,?,?)", (
                    q["pfi"] * 10 + i, q["feature_type_code"], name, num(q.get("height_limit")), num(q.get("load_limit")),
                    round(c[0] * 1e6), round(c[1] * 1e6), (q.get("ufi_created") or "")[:10] or None))
                spots[q["feature_type_code"]] = spots.get(q["feature_type_code"], 0) + 1
    db.execute("CREATE INDEX spot_lat ON spot(lat, lon)")
    db.execute("CREATE INDEX road_box ON road(y0, y1, x0, x1)")
    db.commit()
    db.execute("VACUUM")
    db.close()
    print("roads:", n, "spots:", spots, f"{os.path.getsize(out) / 1e6:.1f} MB")
