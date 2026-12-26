"""Spike S10: download Vicmap Address, roads and localities for a box from the
Vicmap open data WFS, keeping only the fields the address matcher needs.

Usage:
  python fetch.py minlon,minlat,maxlon,maxlat outdir
Writes addresses.csv, roads.geojson and localities.geojson.
"""

import csv
import json
import os
import sys
import time
import urllib.parse
import urllib.request

WFS = "https://opendata.maps.vic.gov.au/geoserver/wfs"
ADDR = ["pfi", "is_primary", "distance_related_flag", "geocode_feature", "location_descriptor",
        "blg_unit_id_1", "building_name", "complex_name",
        "house_prefix_1", "house_number_1", "house_suffix_1", "house_number_2",
        "road_name", "road_type", "road_suffix", "locality_name", "postcode", "geom"]
ROAD = ["ufi", "ezi_road_name_label", "road_name", "road_type", "road_suffix",
        "left_locality", "right_locality", "class_code", "geom"]
LOC = ["locality_name", "geom"]


def pages(layer, bbox, props):
    x0, y0, x1, y1 = bbox
    base = (f"{WFS}?service=WFS&version=2.0.0&request=GetFeature&srsName=EPSG:4326"
            f"&outputFormat=application/json&typeNames=open-data-platform:{layer}&sortBy=ufi&count=5000"
            f"&propertyName={','.join(props)}&bbox={y0},{x0},{y1},{x1},urn:ogc:def:crs:EPSG::4326")
    start = 0
    while True:
        for attempt in range(4):
            try:
                with urllib.request.urlopen(f"{base}&startIndex={start}", timeout=300) as r:
                    page = json.load(r)["features"]
                break
            except Exception:  # noqa: BLE001 (spike: the server times out now and then)
                if attempt == 3:
                    raise
                time.sleep(15)
        yield page
        print(f"{layer}: {start + len(page)}", flush=True)
        if len(page) < 5000:
            return
        start += 5000


CELL_MAX = 100_000  # addresses per box: past this, paging by startIndex slows with depth


def hits(layer, bbox):
    """How many features of a layer are in the box (a WFS hits query, no features sent)."""
    x0, y0, x1, y1 = bbox
    q = (f"{WFS}?service=WFS&version=2.0.0&request=GetFeature&typeNames=open-data-platform:{layer}"
         f"&resultType=hits&bbox={y0},{x0},{y1},{x1},urn:ogc:def:crs:EPSG::4326")
    for attempt in range(4):
        try:
            with urllib.request.urlopen(q, timeout=300) as r:
                return int(r.read().decode().split('numberMatched="')[1].split('"')[0])
        except Exception:  # noqa: BLE001 (the server times out now and then)
            if attempt == 3:
                raise
            time.sleep(15)


def cells(layer, bbox, step=0.2):
    """The box cut into squares of at most `step` degrees, then each split into quarters until it
    holds at most CELL_MAX, so no download pages deep. District 14's box holds 2.55 million
    addresses: as one box it took about an hour, and Vicmap times out counting it (26 Dec 2026)."""
    x0, y0, x1, y1 = bbox
    nx, ny = max(1, -int(-(x1 - x0) // step)), max(1, -int(-(y1 - y0) // step))
    out = []
    for i in range(nx):
        for j in range(ny):
            out += _split(layer, (x0 + (x1 - x0) * i / nx, y0 + (y1 - y0) * j / ny, x0 + (x1 - x0) * (i + 1) / nx, y0 + (y1 - y0) * (j + 1) / ny))
    return out


def _split(layer, bbox):
    n = hits(layer, bbox)
    if n == 0:
        return []
    if n <= CELL_MAX:
        return [bbox]
    x0, y0, x1, y1 = bbox
    mx, my = (x0 + x1) / 2, (y0 + y1) / 2
    return [c for q in ((x0, y0, mx, my), (mx, y0, x1, my), (x0, my, mx, y1), (mx, my, x1, y1)) for c in _split(layer, q)]


def main():
    box = [float(v) for v in sys.argv[1].split(",")]
    out = sys.argv[2]
    os.makedirs(out, exist_ok=True)
    cols = [c for c in ADDR if c != "geom"] + ["lon", "lat"]
    with open(os.path.join(out, "addresses.csv"), "w", newline="") as f:
        w = csv.writer(f)
        w.writerow(cols)
        seen = set()  # a point on the line between two boxes comes back in both
        for cell in cells("address", box):
            for page in pages("address", cell, ADDR):
                for ft in page:
                    p, pfi = ft["properties"], ft["properties"].get("pfi")
                    if pfi is not None:
                        if pfi in seen:
                            continue
                        seen.add(pfi)
                    lon, lat = ft["geometry"]["coordinates"]
                    w.writerow([p.get(c) if p.get(c) is not None else "" for c in cols[:-2]] + [round(lon, 6), round(lat, 6)])
    for layer, props, name in (("tr_road", ROAD, "roads"), ("locality_polygon", LOC, "localities")):
        feats = [ft for page in pages(layer, box, props) for ft in page]
        json.dump({"type": "FeatureCollection", "features": feats}, open(os.path.join(out, f"{name}.geojson"), "w"))


if __name__ == "__main__":
    main()
