"""Spike S16: how much of Vicmap Transport's road network does the Overture
data have? Fetches Vicmap Transport roads (tr_road) for the test box from the
Vicmap open data WFS and checks, every 25 m along each Vicmap road, whether an
Overture road lies within 20 m.

Usage:
  python vicmap_coverage.py segment.parquet

Vicmap class_code values seen on the Bellarine: 1 highway, 3 and 4 main
roads, 5 local roads, 6 minor roads and tracks (mostly unnamed), 7 four-wheel
drive tracks, 9 trails. road_seal: 1 sealed, 2 unsealed.
"""

import collections
import json
import math
import sys
import urllib.request

import pyarrow.parquet as pq
import shapely
from shapely.geometry import box, shape
from shapely.strtree import STRtree

BOX = (144.47, -38.31, 144.72, -38.09)
WFS = ("https://opendata.maps.vic.gov.au/geoserver/wfs?service=WFS&version=2.0.0&request=GetFeature"
       "&srsName=EPSG:4326&outputFormat=application/json&typeNames=open-data-platform:tr_road"
       f"&bbox={BOX[1]},{BOX[0]},{BOX[3]},{BOX[2]},urn:ogc:def:crs:EPSG::4326&sortBy=ufi&count=5000")


def fetch():
    out, start = [], 0
    while True:
        with urllib.request.urlopen(f"{WFS}&startIndex={start}", timeout=300) as r:
            page = json.load(r)["features"]
        out += page
        if len(page) < 5000:
            return out
        start += 5000


def main(segment_path):
    area = box(*BOX)
    kx = 111320 * math.cos(math.radians((BOX[1] + BOX[3]) / 2))
    metres = lambda g: shapely.transform(g, lambda c: c * [kx, 110540])
    rows = [r for r in pq.read_table(segment_path, columns=["class", "geometry", "subtype"]).to_pylist()
            if r["subtype"] == "road"]
    ov = [metres(shapely.from_wkb(r["geometry"])) for r in rows]
    tree = STRtree(ov)
    tot, hit = collections.Counter(), collections.Counter()
    for f in fetch():
        p = f["properties"]
        if p["class_code"] not in (1, 3, 4, 5, 6, 7):
            continue
        g = shape(f["geometry"]).intersection(area)
        if g.is_empty:
            continue
        g = metres(g)
        n = max(2, int(g.length / 25))
        key = (p["class_code"], p["road_seal"])
        for i in range(n):
            pt = g.interpolate(i / (n - 1), normalized=True)
            tot[key] += 1
            if any(ov[j].distance(pt) <= 20 for j in tree.query(pt.buffer(20))):
                hit[key] += 1
    print("| Vicmap class | Seal | Sample points | Also in Overture (within 20 m) |")
    print("| --- | --- | --- | --- |")
    for k in sorted(tot, key=str):
        print(f"| {k[0]} | {k[1]} | {tot[k]} | {hit[k] / tot[k]:.0%} |")


if __name__ == "__main__":
    main(sys.argv[1])
