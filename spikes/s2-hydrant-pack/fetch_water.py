"""Spike S2: download every hydrant, tank and dam in Victoria from Vicmap
Hydro (open data WFS), keeping only the fields the pack needs.

Usage:
  python fetch_water.py out.json
"""

import json
import sys
import time
import urllib.parse
import urllib.request

WFS = "https://opendata.maps.vic.gov.au/geoserver/wfs"
LAYERS = [
    ("hydrant", "hy_water_struct_point", "feature_type_code='water hydrant'",
     "ufi,substance_extracted,operational_status,auth_org_code,geom"),
    ("tank", "hy_water_struct_point", "feature_type_code='tank_water'", "ufi,geom"),
    ("dam", "hy_water_point", "feature_type_code='wb_dam'", "ufi,geom"),
]


def fetch(layer, where, props):
    base = (f"{WFS}?service=WFS&version=2.0.0&request=GetFeature&srsName=EPSG:4326"
            f"&outputFormat=application/json&typeNames=open-data-platform:{layer}&sortBy=ufi&count=5000"
            f"&propertyName={props}&CQL_FILTER={urllib.parse.quote(where)}")
    out, start = [], 0
    while True:
        for attempt in range(5):
            try:
                with urllib.request.urlopen(f"{base}&startIndex={start}", timeout=300) as r:
                    page = json.load(r)["features"]
                break
            except Exception as e:  # noqa: BLE001 (spike: the server times out now and then)
                if attempt == 4:
                    raise
                print(f"  retry after {e}", flush=True)
                time.sleep(15)
        for f in page:
            p = f["properties"]
            lon, lat = f["geometry"]["coordinates"][:2]
            out.append([p["ufi"], round(lat, 6), round(lon, 6), p.get("substance_extracted"),
                        p.get("operational_status"), p.get("auth_org_code")])
        print(f"{layer} {where}: {len(out)}", flush=True)
        if len(page) < 5000:
            return out
        start += 5000


if __name__ == "__main__":
    data = {kind: fetch(layer, where, props) for kind, layer, where, props in LAYERS}
    json.dump(data, open(sys.argv[1], "w"))
