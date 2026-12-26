"""Spike S16: turn Overture Maps road segments into an OpenStreetMap .pbf file
that Valhalla can build routing tiles from.

Why: Geofabrik's OpenStreetMap downloads were not reachable from the spike's
machine, and Overture's transportation theme is built from OpenStreetMap.

Usage:
  python overture_to_osm.py segment.parquet out.osm.pbf [--assumed-speeds] [--no-turn-restrictions]

Rules (throwaway spike code, not for the app):
- Each segment becomes one way. Its vertices become nodes; segments join where
  they share a vertex at exactly the same coordinate (Overture puts its
  connectors on shared vertices).
- Tags: highway from Overture's class, name, surface, oneway and maxspeed where
  Overture has them for the whole segment. Parts of a segment that differ
  ("between" ranges) are ignored.
- Turn restrictions: Overture's single-step prohibited_transitions (from this
  segment, through a connector, onto the next) become OSM no_* restriction
  relations when the connector is an end of both segments.
- --assumed-speeds: where Overture has no speed limit, tag tracks and
  unsealed or unknown-surface back roads with a typical travel speed (see
  ASSUMED), because Valhalla's defaults let it take back roads Google avoids
  and crawl along tracks (spike S16 comparison, 23 Dec 2026).
- A rectangle around the data is added as an admin boundary for Australia, so
  Valhalla knows traffic drives on the left.
"""

import sys

import osmium
import pyarrow.parquet as pq
import shapely

HIGHWAY = {
    "motorway": "motorway", "trunk": "trunk", "primary": "primary",
    "secondary": "secondary", "tertiary": "tertiary",
    "residential": "residential", "living_street": "living_street",
    "unclassified": "unclassified", "service": "service", "track": "track",
    "pedestrian": "pedestrian", "footway": "footway", "steps": "steps",
    "path": "path", "cycleway": "cycleway", "bridleway": "bridleway",
    "unknown": "road",
}
LINK = {"link": "_link"}
# Assumed travel speed in km/h by (class, surface group) where no limit is
# known. Surface group: "sealed", "gravel", "dirt" or "unknown".
ASSUMED = {
    ("track", "sealed"): 40, ("track", "gravel"): 40, ("track", "unknown"): 35, ("track", "dirt"): 30,
    ("unclassified", "gravel"): 60, ("unclassified", "dirt"): 50, ("unclassified", "unknown"): 60,
    ("residential", "gravel"): 40, ("residential", "dirt"): 30,
    ("service", "sealed"): 20, ("service", "gravel"): 20, ("service", "dirt"): 15, ("service", "unknown"): 20,
}
SURFACE_GROUP = {"paved": "sealed", "asphalt": "sealed", "concrete": "sealed", "paving_stones": "sealed",
                 "unpaved": "gravel", "gravel": "gravel", "compacted": "gravel", "fine_gravel": "gravel",
                 "dirt": "dirt", "ground": "dirt", "earth": "dirt", "mud": "dirt", "sand": "dirt", "grass": "dirt"}  # Overture subclass "link" -> e.g. primary_link


def whole(items):
    """Entries that apply to the whole segment (no 'between' range)."""
    return [i for i in (items or []) if not i.get("between")]


def tags_for(row, assumed=False):
    cls = row.get("class") or "unknown"
    hw = HIGHWAY.get(cls, "road")
    if row.get("subclass") in LINK and hw in ("motorway", "trunk", "primary", "secondary", "tertiary"):
        hw += "_link"
    tags = {"highway": hw}
    names = row.get("names") or {}
    if names.get("primary"):
        tags["name"] = names["primary"]
    surf = whole(row.get("road_surface"))
    if surf and surf[0].get("value"):
        tags["surface"] = surf[0]["value"]
    for r in whole(row.get("access_restrictions")):
        when = r.get("when") or {}
        if r.get("access_type") == "denied" and when.get("heading") and not when.get("mode") \
                and not when.get("using") and not when.get("recognized") and not when.get("during"):
            tags["oneway"] = "yes" if when["heading"] == "backward" else "-1"
        elif r.get("access_type") == "denied" and not when:
            tags["access"] = "no"
    # Speed limit: the one covering the longest part of the segment.
    best, span = None, 0.0
    for s in row.get("speed_limits") or []:
        mx = s.get("max_speed")
        if not (mx and mx.get("value")) or s.get("when"):
            continue
        b = s.get("between") or [0.0, 1.0]
        if b[1] - b[0] > span:
            best, span = mx, b[1] - b[0]
    if best:
        tags["maxspeed"] = str(best["value"]) + ("" if best.get("unit") in (None, "km/h") else " mph")
    elif assumed:
        group = SURFACE_GROUP.get(tags.get("surface"), "unknown")
        speed = ASSUMED.get((cls, group))
        if speed:
            tags["maxspeed"] = str(speed)
    return tags


def main(src, dst, assumed=False, turns=True):
    table = pq.read_table(src)
    cols = set(table.column_names)
    want = [c for c in ("id", "geometry", "subtype", "class", "subclass", "names", "road_surface",
                        "access_restrictions", "speed_limits", "connectors", "prohibited_transitions")
            if c in cols]
    rows = table.select(want).to_pylist()

    node_ids = {}
    nodes = []  # (id, lon, lat)
    ways = []   # (id, [node ids], tags)
    minx = miny = 999.0
    maxx = maxy = -999.0

    def node_for(lon, lat):
        nonlocal minx, miny, maxx, maxy
        key = (round(lon, 7), round(lat, 7))
        nid = node_ids.get(key)
        if nid is None:
            nid = len(node_ids) + 1
            node_ids[key] = nid
            nodes.append((nid, key[0], key[1]))
            minx, miny, maxx, maxy = min(minx, lon), min(miny, lat), max(maxx, lon), max(maxy, lat)
        return nid

    skipped = 0
    way_of = {}      # Overture segment id -> (way id, first node, last node)
    ends_at = {}     # Overture connector id -> node id, for connectors at a segment end
    for row in rows:
        if row.get("subtype") not in (None, "road"):
            skipped += 1
            continue
        geom = shapely.from_wkb(row["geometry"])
        if geom.geom_type != "LineString" or len(geom.coords) < 2:
            skipped += 1
            continue
        refs = [node_for(x, y) for x, y in geom.coords]
        refs = [r for i, r in enumerate(refs) if i == 0 or r != refs[i - 1]]
        if len(refs) < 2:
            skipped += 1
            continue
        wid = len(ways) + 1
        ways.append((wid, refs, tags_for(row, assumed)))
        way_of[row["id"]] = (wid, refs[0], refs[-1])
        for con in row.get("connectors") or []:
            at = con.get("at")
            if at in (0, 0.0):
                ends_at[con["connector_id"]] = refs[0]
            elif at in (1, 1.0):
                ends_at[con["connector_id"]] = refs[-1]

    # Turn restrictions (single step only).
    restrictions, turn_skipped = [], 0
    if turns:
        for row in rows:
            if row["id"] not in way_of:
                continue
            for pt in row.get("prohibited_transitions") or []:
                seq = pt.get("sequence") or []
                when = pt.get("when") or {}
                if len(seq) != 1 or pt.get("between") or any(when.get(k) for k in ("during", "using", "recognized", "mode", "vehicle")):
                    turn_skipped += 1
                    continue
                via = ends_at.get(seq[0]["connector_id"])
                to = way_of.get(seq[0]["segment_id"])
                frm = way_of[row["id"]]
                if not via or not to or via not in frm[1:] or via not in to[1:]:
                    turn_skipped += 1
                    continue
                kind = "no_u_turn" if to[0] == frm[0] else "no_straight_on"
                restrictions.append((frm[0], via, to[0], kind))

    # Rectangle admin boundary for Australia, slightly outside the data.
    pad = 0.05
    corners = [(minx - pad, miny - pad), (maxx + pad, miny - pad), (maxx + pad, maxy + pad),
               (minx - pad, maxy + pad)]
    ring = []
    for lon, lat in corners:
        nid = len(node_ids) + 1
        node_ids[("admin", lon, lat)] = nid
        nodes.append((nid, round(lon, 7), round(lat, 7)))
        ring.append(nid)
    ring.append(ring[0])
    admin_way = len(ways) + 1

    w = osmium.SimpleWriter(dst)
    try:
        for nid, lon, lat in nodes:
            w.add_node(osmium.osm.mutable.Node(id=nid, location=(lon, lat), version=1))
        for wid, refs, tags in ways:
            w.add_way(osmium.osm.mutable.Way(id=wid, nodes=refs, tags=tags, version=1))
        w.add_way(osmium.osm.mutable.Way(id=admin_way, nodes=ring, tags={}, version=1))
        w.add_relation(osmium.osm.mutable.Relation(
            id=1, version=1,
            members=[("w", admin_way, "outer")],
            tags={"type": "boundary", "boundary": "administrative", "admin_level": "2",
                  "name": "Australia", "ISO3166-1": "AU", "ISO3166-1:alpha2": "AU"}))
        # The kind only matters to Valhalla as "no_*" (a banned move), so
        # no_straight_on stands in for any banned left or right turn too.
        for i, (frm, via, to, kind) in enumerate(restrictions, 2):
            w.add_relation(osmium.osm.mutable.Relation(
                id=i, version=1,
                members=[("w", frm, "from"), ("n", via, "via"), ("w", to, "to")],
                tags={"type": "restriction", "restriction": kind}))
    finally:
        w.close()
    print(f"segments {len(rows)}, ways {len(ways)}, nodes {len(nodes)}, skipped {skipped}")
    print(f"turn restrictions {len(restrictions)}, not carried over {turn_skipped}")
    print(f"bbox {minx:.4f},{miny:.4f},{maxx:.4f},{maxy:.4f}")


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2], assumed="--assumed-speeds" in sys.argv,
         turns="--no-turn-restrictions" not in sys.argv)
