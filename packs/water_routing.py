"""The water and routing parts of a district pack (roadmap N4; spikes S2, S2b, S11, S13).

water.sqlite: Vicmap Hydro hydrants, water tanks and dams for the district plus
about 20 km (WATER_KM, D116; CC BY 4.0). Tanks and dams are mapped from aerial photos and never
checked, so the app keeps them apart and flags them "Unverified" (decision D8).

  water(id, kind, lon, lat, substance, verified, org, status, area, name)
    id         Vicmap feature id (pfi), stable across Vicmap reloads (S17)
    kind       'hydrant', 'tank' or 'dam'
    area       outlined dams and small lakes (D84): mapped area in m2, under 50 ha; null for points
    name       their Vicmap name, where they have one
    lon, lat   microdegrees (GDA2020, taken as WGS84: under a metre apart)
    substance  hydrants: Vicmap substance_extracted code (4 potable, 5 non-potable,
               6 reclaimed, 7 raw, 8 recyclable), else null
    verified   date the supplying organisation last verified it, else null
    org        Vicmap auth_org_code of the supplier
    status     Vicmap operational_status, else null

routing.tar: Valhalla routing tiles from Vicmap Transport roads and DTP Speed Zones
(CC BY 4.0) for the district plus about 25 km, built as in S11. It has to reach past the
water (ROUTING_KM, D116): Valhalla puts a place beyond the last road at the last road, so a
hydrant out there would come back too close, not as unreachable.
"""

import hashlib
import json
import math
import os
import shutil
import sqlite3
import subprocess
import sys
import threading
import urllib.request

import ijson
from shapely import prepared
from shapely import STRtree
from shapely.geometry import LineString, Point, shape

HERE = os.path.dirname(os.path.abspath(__file__))
S11 = os.path.join(HERE, "..", "spikes", "s11-water-distance")
sys.path.insert(0, S11)
import fetch_vicmap  # noqa: E402  (the S11 WFS pager)

SPEED_ZONES = ("https://opendata.transport.vic.gov.au/dataset/975b80b9-e530-46e2-80a5-54002765e81a/resource/"
               "1c3de5e6-f131-407a-974a-94a8ee45dcfd/download/speed_zones_november_2026.geojson")
# How far past a district's border its water goes, and its routing, which must always go further (D116).
WATER_KM, ROUTING_KM = 20, 25
KINDS = {"hydrant": ("hy_water_struct_point", "feature_type_code='water hydrant'"),
         "tank": ("hy_water_struct_point", "feature_type_code='tank_water'"),
         "dam": ("hy_water_point", "feature_type_code='wb_dam'")}
# Gates, barriers and limits are points in a layer of their own; tr_road has few of the limits.
SPOTS = ("tr_road_infrastructure", "(feature_type_code IN ('gate','barrier','level_crossing') OR height_limit>0 OR load_limit>0)")
# Larger dams and small lakes are outlines, not points (D84). Over 50 ha they are reservoirs and big lakes, on the map already.
OUTLINES = ("hy_water_area_polygon", "feature_type_code='wb_lake'")
MAX_AREA_M2 = 500_000


# Roundabouts, most of them drawn as plain crossings: the points that say which (D114).
ROUND = ("tr_road_infrastructure", "feature_type_code='roundabout'")


# What the packs read from tr_road. The rest is dropped as it is fetched, so a big district fits in memory.
ROAD_PROPS = ("ufi", "pfi", "from_ufi", "to_ufi", "class_code", "direction_code", "ezi_road_name_label", "feature_type_code", "road_seal",
              "road_status", "vehicular_access", "seasonal_close_date", "seasonal_open_date", "load_limit", "height_limit")


def _touches(f, box):
    """Whether a feature's own box meets this one."""
    def flat(c):
        if c and isinstance(c[0], (int, float)):
            yield c
        else:
            for d in c:
                yield from flat(d)
    cs = list(flat((f.get("geometry") or {}).get("coordinates") or []))
    xs, ys = [c[0] for c in cs], [c[1] for c in cs]
    return bool(cs) and min(xs) <= box[2] and max(xs) >= box[0] and min(ys) <= box[3] and max(ys) >= box[1]


def vicmap(box, layer, where=None):
    """Vicmap features that touch the box, each once, by ufi. With VICMAP_CELLS set to a folder, they are fetched
    in squares and kept there: districts now overlap by 50 km, and each square is asked for once for all of them."""
    def slim(fs):
        if layer == "tr_road":
            for f in fs:
                f["properties"] = {k: f["properties"].get(k) for k in ROAD_PROPS}
        return fs
    cells = os.environ.get("VICMAP_CELLS")
    if not cells:
        return slim(fetch_vicmap.fetch(box, layer, where))
    os.makedirs(cells, exist_ok=True)
    size = 0.5 if layer == "tr_road" else 1.0
    tag = layer + ("-" + hashlib.sha256(where.encode()).hexdigest()[:8] if where else "")
    got = {}
    for i in range(math.floor(box[0] / size), math.floor(box[2] / size) + 1):
        for j in range(math.floor(box[1] / size), math.floor(box[3] / size) + 1):
            path = os.path.join(cells, f"{tag}.{i}.{j}.json")
            if not os.path.exists(path):
                tmp = f"{path}.{os.getpid()}.{threading.get_ident()}.tmp"
                fs = slim(fetch_vicmap.fetch((i * size, j * size, (i + 1) * size, (j + 1) * size), layer, where))
                with open(tmp, "w") as fh:
                    json.dump(fs, fh)
                os.replace(tmp, path)
            else:
                with open(path) as fh:
                    fs = json.load(fh)
            for f in fs:
                if _touches(f, box):
                    got[f["properties"]["ufi"]] = f
    return [got[k] for k in sorted(got)]


def prefetch(box, jobs=4):
    """Fetch every square the packs need for the box, a few at once: one after another takes most of an hour for all of Victoria."""
    from concurrent.futures import ThreadPoolExecutor
    todo = [((i / 2 + 0.01, j / 2 + 0.01, i / 2 + 0.49, j / 2 + 0.49), "tr_road") for i in range(math.floor(box[0] * 2), math.floor(box[2] * 2) + 1)
            for j in range(math.floor(box[1] * 2), math.floor(box[3] * 2) + 1)]
    todo += [((i + 0.01, j + 0.01, i + 0.99, j + 0.99), *q) for q in (*KINDS.values(), SPOTS, OUTLINES, ROUND)
             for i in range(math.floor(box[0]), math.floor(box[2]) + 1) for j in range(math.floor(box[1]), math.floor(box[3]) + 1)]
    with ThreadPoolExecutor(jobs) as pool:
        for r in [pool.submit(_square, *t) for t in todo]:
            r.result()


def _square(box, *query):
    vicmap(box, *query)  # kept on disk; the answer itself isn't wanted here


def roundabouts(path, box):
    """Vicmap's roundabout points in the box, slim and in a fixed order, kept at path."""
    def get(tmp):
        fs = vicmap(box, *ROUND)
        slim = sorted(({"type": "Feature", "geometry": f["geometry"], "properties": {"ufi": f["properties"]["ufi"]}} for f in fs), key=lambda f: f["properties"]["ufi"])
        print("roundabout points:", len(slim))
        json.dump({"type": "FeatureCollection", "features": slim}, open(tmp, "w"))
    return _cached(path, get)


def area_m2(g):
    """A shape's area in square metres, from degrees: near enough at Victoria's latitudes for a rounded figure."""
    import math
    lat = g.centroid.y
    return g.area * 111_320 ** 2 * math.cos(math.radians(lat))


def edge_marks(outlines, road_lines):
    """For each outline (shapely shape), the point on its edge nearest a road, or a point inside it with no road near.

    road_lines is a list of shapely lines. The mark is where a crew would walk in from the road, so "35 m from" means that."""
    from shapely import STRtree
    from shapely.ops import nearest_points
    tree = STRtree(road_lines) if road_lines else None
    out = []
    for g in outlines:
        if tree is None:
            out.append(g.representative_point())
            continue
        road = road_lines[tree.nearest(g)]
        out.append(nearest_points(g.exterior if g.geom_type == "Polygon" else g.boundary, road)[0])
    return out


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
    """Write water.sqlite for the points inside area (a shapely shape), and the larger dams drawn as outlines.

    Outlined dams (D84) go in as kind dam with their area; their point is on the edge nearest a road in
    tr_road_full.geojson (from routing(), so build that first), or inside them where there is none."""
    def get(tmp):
        json.dump({k: vicmap(box, layer, where) for k, (layer, where) in KINDS.items()}, open(tmp, "w"))
    pts = json.load(open(_cached(os.path.join(work, "water.json"), get)))
    outlines = json.load(open(_cached(os.path.join(work, "dam_outlines.json"),
                                      lambda tmp: json.dump(vicmap(box, *OUTLINES), open(tmp, "w")))))
    p = prepared.prep(area)
    if os.path.exists(out):
        os.remove(out)
    db = sqlite3.connect(out)
    db.executescript("""CREATE TABLE water (id INTEGER NOT NULL, kind TEXT NOT NULL, lon INTEGER NOT NULL, lat INTEGER NOT NULL,
                          substance TEXT, verified TEXT, org TEXT, status TEXT, area INTEGER, name TEXT,
                          PRIMARY KEY (kind, id));""")
    counts = {}
    # The outlines first, so a point dam inside one is left out: it is the same water.
    shapes = []
    for f in outlines:
        g = f.get("geometry")
        if not g:
            continue
        s = shape(g)
        if s.is_empty or not s.is_valid:
            s = s.buffer(0)
        a = area_m2(s)
        if a > MAX_AREA_M2 or not p.contains(s.representative_point()):
            continue
        shapes.append((f["properties"], s, a))
    road_lines = []
    rpath = os.path.join(work, "tr_road_full.geojson")
    if shapes and os.path.exists(rpath):
        from shapely.geometry import box as mkbox
        near = mkbox(*area.bounds).buffer(0.01)
        for r in json.load(open(rpath))["features"]:
            g = r.get("geometry")
            if g and r["properties"].get("road_status") in ("O", "S") and g["type"] in ("LineString", "MultiLineString"):
                ln = shape(g)
                if ln.intersects(near):
                    road_lines.append(ln)
    marks = edge_marks([s for _, s, _ in shapes], road_lines)
    for (q, s, a), m in zip(shapes, marks):
        db.execute("INSERT OR REPLACE INTO water VALUES (?,?,?,?,?,?,?,?,?,?)", (
            q["pfi"], "dam", round(m.x * 1e6), round(m.y * 1e6), None,
            (q.get("auth_org_verified") or "")[:10] or None, str(q.get("auth_org_code") or "") or None, None,
            max(1, round(a)), q.get("name") or None))
        counts["dam outline"] = counts.get("dam outline", 0) + 1
    inside = STRtree([s for _, s, _ in shapes]) if shapes else None
    for kind, feats in pts.items():
        for f in feats:
            g = f.get("geometry")
            if not g:
                continue
            c = g["coordinates"]
            lon, lat = (c[0] if g["type"] == "MultiPoint" else c)[:2]
            if not p.contains(Point(lon, lat)):
                continue
            if kind == "dam" and inside is not None and len(inside.query(Point(lon, lat), predicate="within")):
                continue
            q = f["properties"]
            sub = q.get("substance_extracted") if kind == "hydrant" else None
            db.execute("INSERT OR REPLACE INTO water VALUES (?,?,?,?,?,?,?,?,NULL,NULL)", (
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
                    lambda tmp: json.dump({"type": "FeatureCollection", "features": vicmap(box, "tr_road")}, open(tmp, "w")))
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

    valhalla_tar(work, clipped, zones, out, roundabouts(os.path.join(work, "roundabouts.geojson"), box))
    print("routing:", len(rs["features"]), "roads,", f"{os.path.getsize(out) / 1e6:.1f} MB")


def valhalla_tar(work, clipped, zones, out, marks):
    """Valhalla tiles from a Vicmap roads file, as a tar in a fixed order."""
    pbf = os.path.join(work, "area.osm.pbf")
    if os.path.exists(pbf):
        os.remove(pbf)
    subprocess.run([sys.executable, os.path.join(S11, "vicmap_to_osm.py"), clipped, pbf, zones, marks], check=True)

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
        kind       gate, barrier, level_crossing (D84), or what has the limit: tunnel (also underpasses), bridge, ...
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
        json.dump(vicmap(box, *SPOTS), open(tmp, "w"))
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
    db.execute("CREATE INDEX road_limits ON road(y0, y1, x0, x1) WHERE feature = 'ford' OR height IS NOT NULL OR load IS NOT NULL OR close_md IS NOT NULL")
    db.commit()
    db.execute("VACUUM")
    db.close()
    print("roads:", n, "spots:", spots, f"{os.path.getsize(out) / 1e6:.1f} MB")
