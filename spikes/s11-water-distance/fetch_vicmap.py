"""Spike S11: download Vicmap Transport roads (tr_road) for a box from the
Vicmap open data WFS, in pages of 5,000, into one GeoJSON file.

Usage:
  python fetch_vicmap.py minlon,minlat,maxlon,maxlat out.geojson [layer]
"""

import json
import urllib.parse
import sys
import time
import urllib.request

WFS = "https://opendata.maps.vic.gov.au/geoserver/wfs"


def fetch(bbox, layer="tr_road", where=None):
    x0, y0, x1, y1 = bbox
    base = (f"{WFS}?service=WFS&version=2.0.0&request=GetFeature&srsName=EPSG:4326"
            f"&outputFormat=application/json&typeNames=open-data-platform:{layer}&sortBy=ufi&count=5000")
    if where:
        base += "&CQL_FILTER=" + urllib.parse.quote(f"{where} AND BBOX(geom,{x0},{y0},{x1},{y1},'EPSG:4326')")
    else:
        base += f"&bbox={y0},{x0},{y1},{x1},urn:ogc:def:crs:EPSG::4326"
    out, start = [], 0
    while True:
        for attempt in range(5):
            try:
                with urllib.request.urlopen(f"{base}&startIndex={start}", timeout=300) as r:
                    page = json.load(r)["features"]
                break
            except Exception:  # noqa: BLE001 (spike: the server times out now and then)
                if attempt == 4:
                    raise
                time.sleep(10 * 2 ** attempt)
        out += page
        print(f"{layer}: {len(out)}", flush=True)
        if len(page) < 5000:
            return out
        start += 5000


if __name__ == "__main__":
    box = [float(v) for v in sys.argv[1].split(",")]
    feats = fetch(box, sys.argv[3] if len(sys.argv) > 3 else "tr_road")
    json.dump({"type": "FeatureCollection", "features": feats}, open(sys.argv[2], "w"))
