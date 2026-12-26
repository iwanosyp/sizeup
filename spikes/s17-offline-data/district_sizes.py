"""Spike S17: size of one offline pack per CFA district.

Usage:
  python district_sizes.py WORKDIR WATER_JSON PMTILES_TOOL [BUILD]

WATER_JSON: the statewide water points from spikes/s2-hydrant-pack/fetch_water.py.
PMTILES_TOOL: path to go-pmtiles (see spikes/s1-offline-maps/extract.sh).

For each CFA district (Vicmap cfa_district layer):
- basemap: `pmtiles extract --dry-run` of the Protomaps build, zoom 15 and 14
- water: points inside the district x 31 bytes (gzipped, measured in S2)
- routing: Vicmap roads touching the district x 67 bytes (gzipped Valhalla
  tiles per road, measured in S11)
"""

import json
import math
import re
import subprocess
import sys
import time
import urllib.parse
import urllib.request

from shapely import prepared
from shapely.geometry import Point, mapping, shape

WFS = "https://opendata.maps.vic.gov.au/geoserver/wfs"
WATER_BYTES, ROAD_BYTES = 31, 2.3e6 / 34390


def wfs(params):
    body = urllib.parse.urlencode({"service": "WFS", "version": "2.0.0", "request": "GetFeature", **params}).encode()
    for attempt in range(4):
        try:
            return urllib.request.urlopen(urllib.request.Request(WFS, data=body), timeout=300).read().decode()
        except Exception:  # noqa: BLE001 (spike: the server times out now and then)
            if attempt == 3:
                raise
            time.sleep(10)


def main(work, water_json, tool, build="20261222"):
    url = f"https://build.protomaps.com/{build}.pmtiles"
    districts = json.loads(wfs({"typeNames": "open-data-platform:cfa_district", "outputFormat": "application/json", "srsName": "EPSG:4326"}))["features"]
    water = json.load(open(water_json))
    print("| District | Area | Hydrants | All water | Roads | Basemap z15 | Water | Routing | Pack, full detail | Pack, basemap to z14 |")
    print("| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |")
    for f in sorted(districts, key=lambda f: f["properties"]["cfa_district"]):
        n = f["properties"]["cfa_district"]
        g = shape(f["geometry"])
        area = g.area * 111.32 * 110.54 * math.cos(math.radians(g.centroid.y))
        region = f"{work}/d{n}.geojson"
        json.dump({"type": "FeatureCollection", "features": [{"type": "Feature", "properties": {}, "geometry": mapping(g.buffer(0.005).simplify(0.005))}]}, open(region, "w"))
        sizes = []
        for z in (15, 14):
            out = subprocess.run([tool, "extract", url, f"{work}/x.pmtiles", f"--region={region}", f"--maxzoom={z}", "--dry-run"], capture_output=True, text=True)
            m = re.search(r"archive size of ([\d.]+) (MB|kB|GB)", out.stdout + out.stderr)
            sizes.append(float(m.group(1)) * {"kB": 1e-3, "MB": 1, "GB": 1e3}[m.group(2)])
        p = prepared.prep(g)
        hyd = sum(p.contains(Point(r[2], r[1])) for r in water["hydrant"])
        pts = hyd + sum(p.contains(Point(r[2], r[1])) for k in ("tank", "dam") for r in water[k])
        roads = int(re.search(r'numberMatched="(\d+)"', wfs({"typeNames": "open-data-platform:tr_road", "resultType": "hits",
                                                              "CQL_FILTER": f"INTERSECTS(geom,SRID=4326;{g.simplify(0.02).wkt})"})).group(1))
        w, r = pts * WATER_BYTES / 1e6, roads * ROAD_BYTES / 1e6
        print(f"| {n} | {area:,.0f} km² | {hyd:,} | {pts:,} | {roads:,} | {sizes[0]:.1f} MB | {w:.1f} MB | {r:.1f} MB | **{sizes[0] + w + r:.0f} MB** | {sizes[1] + w + r:.0f} MB |", flush=True)


if __name__ == "__main__":
    main(*sys.argv[1:5])
