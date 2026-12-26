"""Spike S17: how often do Vicmap hydrant records change?

Usage:
  python vicmap_changes.py

Vicmap gives each record two ids: pfi (the feature, kept across edits) and
ufi (this version of it, new on every edit or reload), each with a created
time. Counts hydrants by when their ufi and pfi were created, statewide and in
CFA district 7, to see what a weekly update would carry.
"""

import json
import re
import urllib.parse
import urllib.request

WFS = "https://opendata.maps.vic.gov.au/geoserver/wfs"


def post(params):
    body = urllib.parse.urlencode({"service": "WFS", "version": "2.0.0", "request": "GetFeature", **params}).encode()
    return urllib.request.urlopen(urllib.request.Request(WFS, data=body), timeout=300).read().decode()


def hits(cql):
    x = post({"typeNames": "open-data-platform:hy_water_struct_point", "resultType": "hits", "CQL_FILTER": cql})
    return int(re.search(r'numberMatched="(\d+)"', x).group(1))


def main():
    d7 = [f for f in json.loads(post({"typeNames": "open-data-platform:cfa_district", "outputFormat": "application/json",
                                      "srsName": "EPSG:4326", "CQL_FILTER": "cfa_district='07'"}))["features"]]
    from shapely.geometry import shape
    wkt = shape(d7[0]["geometry"]).simplify(0.02).wkt
    h = "feature_type_code='water hydrant'"
    areas = {"Victoria": h, "District 7": f"{h} AND INTERSECTS(geom,SRID=4326;{wkt})"}
    edges = ["2025-12-23", "2026-11-23", "2026-12-12", "2026-12-16", "2026-12-24"]
    for name, base in areas.items():
        print(f"{name}: {hits(base):,} hydrants")
        for a, b in zip(edges, edges[1:]):
            print(f"  {a} to {b}: new ufi {hits(f'{base} AND ufi_created >= {a!r} AND ufi_created < {b!r}'):,}, "
                  f"new pfi {hits(f'{base} AND pfi_created >= {a!r} AND pfi_created < {b!r}'):,}")


if __name__ == "__main__":
    main()
