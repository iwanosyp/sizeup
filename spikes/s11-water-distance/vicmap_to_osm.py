"""Spike S11: turn Vicmap Transport roads (tr_road GeoJSON) into an
OpenStreetMap .pbf file that Valhalla can build routing tiles from.

Usage:
  python vicmap_to_osm.py roads.geojson out.osm.pbf [speed_zones.geojson [roundabouts.geojson]]

speed_zones.geojson: DTP "Speed Zones" (CC BY 4.0), cut to the area. Each
road takes the speed zone nearest its middle (within 10 m) as maxspeed. On
tracks and unsealed roads the assumed speed is used if it is lower. Speed
Zones records the lowest limit at any time of day, so school zones count as
40 all day.

Mapping (spike rules, from the codes seen around Geelong and the Bellarine):
- class_code: 0 freeway -> motorway (ramps -> motorway_link), 1 highway ->
  trunk, 2 arterial -> primary, 3 -> secondary, 4 -> tertiary, 5 local road
  -> residential if sealed, unclassified if not, 6 minor road or track ->
  service if sealed, track if not, 7 four-wheel drive track -> track
  (4wd_only=yes), 9 trail -> path, 13 -> residential, 14 ferry -> skipped.
- road_status P (proposed) and C are skipped.
- road_seal 1 -> surface=paved, 2 -> surface=unpaved.
- direction_code F -> oneway=yes, R -> oneway=-1.
- vehicular_access 4 -> motor_vehicle=no; 2 and 3 -> access=destination
  (meaning not confirmed yet by Vicmap).
- Road ends join through Vicmap's own node ids (from_ufi and to_ufi).
- Assumed travel speeds where nothing better is known, as in the S16
  converter: tracks 30 to 40 km/h, unsealed local roads 60, sealed minor
  roads 20.
- Roundabouts (added in S18): Vicmap draws a one-way ring plus "connector"
  lines through the middle. Small clockwise one-way rings get
  junction=roundabout and no name; the connectors inside them are dropped, so
  routes go around and directions can say which exit.
- Most roundabouts have no ring in Vicmap (254 of 299 around Geelong): the roads
  meet at one node, and a point with that node's ufi in tr_road_infrastructure
  says it is a roundabout. With roundabouts.geojson (those points), each such
  node becomes a small ring, so routes go around it and say which exit (D114).
  A loop with no such point is two divided roads crossing, not a roundabout.
  The ring's size is assumed: 10 m, or less where a road there is short.
- A rectangle around the data is tagged as Australia so Valhalla drives on
  the left.
"""

import json
import sys

import osmium

HW = {0: "motorway", 1: "trunk", 2: "primary", 3: "secondary", 4: "tertiary", 13: "residential", 9: "path"}
SPEED = {"track": 35, "track_4wd": 25, "unclassified_unpaved": 60, "service": 20}


def tags_for(p, zone=None):
    c, sealed = p["class_code"], p.get("road_seal") == "1"
    if c == 5:
        hw = "residential" if sealed else "unclassified"
    elif c == 6:
        hw = "service" if sealed else "track"
    elif c == 7:
        hw = "track"
    else:
        hw = HW.get(c)
    if not hw:
        return None
    name = p.get("ezi_road_name_label") or ""
    if hw == "motorway" and "Ramp" in name:
        hw = "motorway_link"
    t = {"highway": hw}
    if name and name != "Unnamed":
        t["name"] = name
    if p.get("road_seal") == "1":
        t["surface"] = "paved"
    elif p.get("road_seal") == "2":
        t["surface"] = "unpaved"
    if p.get("direction_code") == "F":
        t["oneway"] = "yes"
    elif p.get("direction_code") == "R":
        t["oneway"] = "-1"
    va = p.get("vehicular_access")
    if va == "4":
        t["motor_vehicle"] = "no"
    elif va in ("2", "3"):
        t["access"] = "destination"
    assumed = None
    if c == 7:
        t["4wd_only"] = "yes"
        assumed = SPEED["track_4wd"]
    elif hw == "track":
        assumed = SPEED["track"]
    elif hw == "unclassified" and not sealed:
        assumed = SPEED["unclassified_unpaved"]
    elif hw == "service":
        assumed = SPEED["service"]
    speed = min(v for v in (zone, assumed) if v) if (zone or assumed) else None
    if speed:
        t["maxspeed"] = str(speed)
    if p.get("feature_type_code") == "bridge":
        t["bridge"] = "yes"
    return t


def zone_lookup(path):
    """Return f(coords) -> speed limit (km/h) of the nearest zone, or None."""
    import math
    import shapely
    from shapely.strtree import STRtree
    zones = [z for z in json.load(open(path))["features"] if z.get("geometry")]
    kx = 111320 * math.cos(math.radians(-38.2))
    m = lambda g: shapely.transform(g, lambda c: c * [kx, 110540])
    geoms = [m(shapely.geometry.shape(z["geometry"])) for z in zones]
    speeds = [int(z["properties"]["speed_limit"]) for z in zones]
    tree = STRtree(geoms)

    def find(coords):
        line = m(shapely.geometry.LineString([c[:2] for c in coords]))
        pt = line.interpolate(0.5, normalized=True)
        best, dist = None, 10.0
        for i in tree.query(pt.buffer(10)):
            d = geoms[i].distance(pt)
            if d <= dist:
                best, dist = speeds[i], d
        return best
    return find


def roundabouts(feats, max_m=400, marks=None):
    """Return (ring road ufis, connector ufis inside a ring). A ring is a
    clockwise loop of one-way roads up to max_m around. marks: Vicmap's roundabout
    points. Two divided roads crossing make the same loop, usually with traffic
    lights, so a ring counts only with one of these points at it, or when it is as
    good as a circle (D114)."""
    import math
    import shapely
    lat = next((f["geometry"]["coordinates"][0][1] for f in feats if f["geometry"]["type"] == "LineString"), -38.2)
    kx = 111320 * math.cos(math.radians(lat))
    out, seg = {}, {}
    for f in feats:
        p, g = f["properties"], f["geometry"]
        if g["type"] != "LineString" or p.get("road_status") in ("P", "C") or p.get("direction_code") not in ("F", "R"):
            continue
        xy = [(c[0] * kx, c[1] * 110540) for c in g["coordinates"]]
        a, b = p["from_ufi"], p["to_ufi"]
        if p["direction_code"] == "R":
            a, b, xy = b, a, xy[::-1]
        length = sum(math.dist(u, v) for u, v in zip(xy, xy[1:]))
        if length <= max_m:
            seg[p["ufi"]] = (a, b, xy, length)
            out.setdefault(a, []).append(p["ufi"])
    rings, discs, crossings = set(), [], set()
    points = None if marks is None else shapely.STRtree([shapely.Point(x * kx, y * 110540) for x, y in marks])
    for start, (a0, b0, _, len0) in seg.items():
        if start in rings:
            continue
        stack, found = [(b0, [start], len0)], None
        while stack and not found:
            node, path, length = stack.pop()
            if node == a0:
                found = path
                break
            for u in out.get(node, []):
                if u not in path and length + seg[u][3] <= max_m and len(path) < 16:
                    stack.append((seg[u][1], path + [u], length + seg[u][3]))
        if not found:
            continue
        xy = [c for u in found for c in seg[u][2][:-1]]
        if len(xy) < 4:
            continue
        ring = shapely.Polygon(xy)
        # Clockwise, and round rather than a long thin pair of carriageways.
        roundness = 4 * math.pi * ring.area / ring.length ** 2
        if ring.exterior.is_ccw or not ring.is_valid or roundness < 0.6:
            continue
        if points is not None and roundness < CIRCLE and not len(points.query(ring, predicate="dwithin", distance=MARK_M)):
            crossings.add(frozenset(found))
            continue
        rings.update(found)
        discs.append(ring.buffer(1.5))
    tree = shapely.STRtree(discs)
    inside = set()
    for f in feats:
        p = f["properties"]
        if p.get("feature_type_code") != "connector" or f["geometry"]["type"] != "LineString":
            continue
        line = shapely.LineString([(c[0] * kx, c[1] * 110540) for c in f["geometry"]["coordinates"]])
        if any(discs[i].contains(line) for i in tree.query(line)):
            inside.add(p["ufi"])
    print(f"roundabouts {len(discs)}, connectors dropped {len(inside)}, loops with no roundabout point {len(crossings)}")
    return rings, inside


# A roundabout's point is on or in its ring; the nearest to a crossing that isn't one was 120 m off.
MARK_M = 30
# How round a loop is, 1 for a circle and 0.78 for a square. The few unmarked real ones are 0.94 or more; crossings reach 0.90.
CIRCLE = 0.93
RING_M = 10
CLASSES = ("motorway", "trunk", "primary", "secondary", "tertiary", "residential", "unclassified", "service", "track")


def small_rings(ways, marked, nodes, new_node):
    """Turn each marked node where three or more roads for cars meet into a small
    clockwise one-way ring. ways: (id, refs, tags), changed in place: each road
    then stops at the ring. Returns the ring's ways, one between each two roads."""
    import math
    legs = {}
    for w, (_, refs, tags) in enumerate(ways):
        for end in (0, -1):
            if refs[end] in marked:
                legs.setdefault(refs[end], []).append((w, end))
    # Every size first, from the roads as drawn: a short road can have a ring at each end.
    plan = []
    for n, ls in legs.items():
        cars = [ways[w][2] for w, _ in ls if ways[w][2]["highway"] != "path" and ways[w][2].get("motor_vehicle") != "no"]
        if len(cars) < 3 or any(t.get("junction") == "roundabout" for t in cars):
            continue
        lon, lat = nodes[n]
        kx, ky = 111320 * math.cos(math.radians(lat)), 110540
        xy = lambda r, lon=lon, lat=lat, kx=kx: ((nodes[r][0] - lon) * kx, (nodes[r][1] - lat) * ky)
        r = min([RING_M] + [0.4 * max(math.hypot(*xy(q)) for q in ways[w][1]) for w, _ in ls])
        if r >= 3:
            plan.append((n, ls, cars, xy, r, lon, lat, kx, ky))
    arcs = []
    for n, ls, cars, xy, r, lon, lat, kx, ky in plan:
        at = lambda a, lon=lon, lat=lat, r=r, kx=kx: new_node(lon + r * math.sin(a) / kx, lat + r * math.cos(a) / ky)
        on = []  # (bearing from the middle, node on the ring)
        for w, end in ls:
            refs = ways[w][1]
            line = refs if end == 0 else refs[::-1]
            i = next(i for i, q in enumerate(line) if i and math.hypot(*xy(q)) >= r)
            (ax, ay), (bx, by) = xy(line[i - 1]), xy(line[i])
            lo, hi = 0.0, 1.0  # where it crosses the circle
            for _ in range(30):
                k = (lo + hi) / 2
                lo, hi = (k, hi) if math.hypot(ax + k * (bx - ax), ay + k * (by - ay)) < r else (lo, k)
            a = math.atan2(ax + hi * (bx - ax), ay + hi * (by - ay)) % (2 * math.pi)
            q = next((q for b, q in on if abs(b - a) < 1e-3), None) or at(a)
            on.append((a, q))
            line = [q] + line[i:]
            refs[:] = line if end == 0 else line[::-1]
        on = sorted(set(on))
        limits = [int(t["maxspeed"]) for t in cars if t.get("maxspeed")]
        tags = {"highway": min((t["highway"].replace("_link", "") for t in cars), key=CLASSES.index), "junction": "roundabout",
                "oneway": "yes", "surface": "paved", **({"maxspeed": str(min(limits))} if limits else {})}
        for (a, p), (b, q) in zip(on, on[1:] + on[:1]):  # bearings go up clockwise
            if p == q:
                continue
            turn = (b - a) % (2 * math.pi)
            steps = max(1, math.ceil(turn / (math.pi / 8)))
            arcs.append(([p] + [at(a + turn * k / steps) for k in range(1, steps)] + [q], dict(tags)))
    print(f"small rings {len(plan)} of {len(marked)} marked")
    return arcs


def main(src, dst, zones_path=None, marks_path=None):
    feats = json.load(open(src))["features"]
    zone_of = zone_lookup(zones_path) if zones_path else (lambda coords: None)
    round_points = json.load(open(marks_path))["features"] if marks_path else None
    ring_roads, ring_middles = roundabouts(feats, marks=None if round_points is None else [f["geometry"]["coordinates"][:2] for f in round_points])
    zoned = 0
    nodes = {}         # id -> (lon, lat)
    vic_node = {}      # Vicmap node ufi -> our node id
    ways, skipped = [], 0
    next_id = [1]

    def new_node(lon, lat):
        nid = next_id[0]
        next_id[0] += 1
        nodes[nid] = (round(lon, 7), round(lat, 7))
        return nid

    def end_node(ufi, lon, lat):
        if ufi not in vic_node:
            vic_node[ufi] = new_node(lon, lat)
        return vic_node[ufi]

    for f in feats:
        p = f["properties"]
        if p.get("road_status") in ("P", "C") or f["geometry"]["type"] != "LineString" or p["ufi"] in ring_middles:
            skipped += 1
            continue
        coords = f["geometry"]["coordinates"]
        zone = zone_of(coords) if len(coords) >= 2 else None
        zoned += bool(zone)
        tags = tags_for(p, zone)
        if not tags or len(coords) < 2:
            skipped += 1
            continue
        if p["ufi"] in ring_roads:
            tags["junction"] = "roundabout"
            tags.pop("name", None)
        refs = [end_node(p["from_ufi"], *coords[0][:2])]
        refs += [new_node(*c[:2]) for c in coords[1:-1]]
        refs.append(end_node(p["to_ufi"], *coords[-1][:2]))
        if refs[0] == refs[-1] and len(refs) == 2:
            skipped += 1
            continue
        ways.append((len(ways) + 1, refs, tags))

    if marks_path:
        ufis = {f["properties"]["ufi"] for f in round_points}
        marked = {vic_node[u] for u in ufis if u in vic_node}
        for refs, tags in small_rings(ways, marked, nodes, new_node):
            ways.append((len(ways) + 1, refs, tags))

    xs = [c[0] for c in nodes.values()]
    ys = [c[1] for c in nodes.values()]
    pad = 0.05
    ring = [new_node(x, y) for x, y in ((min(xs) - pad, min(ys) - pad), (max(xs) + pad, min(ys) - pad),
                                       (max(xs) + pad, max(ys) + pad), (min(xs) - pad, max(ys) + pad))]
    ring.append(ring[0])
    w = osmium.SimpleWriter(dst)
    try:
        for nid, (lon, lat) in nodes.items():
            w.add_node(osmium.osm.mutable.Node(id=nid, location=(lon, lat), version=1))
        for wid, refs, tags in ways:
            w.add_way(osmium.osm.mutable.Way(id=wid, nodes=refs, tags=tags, version=1))
        w.add_way(osmium.osm.mutable.Way(id=len(ways) + 1, nodes=ring, tags={}, version=1))
        w.add_relation(osmium.osm.mutable.Relation(
            id=1, version=1, members=[("w", len(ways) + 1, "outer")],
            tags={"type": "boundary", "boundary": "administrative", "admin_level": "2",
                  "name": "Australia", "ISO3166-1": "AU", "ISO3166-1:alpha2": "AU"}))
    finally:
        w.close()
    print(f"roads {len(feats)}, ways {len(ways)}, nodes {len(nodes)}, skipped {skipped}, with a speed zone {zoned}")


if __name__ == "__main__":
    main(*sys.argv[1:5])
