"""Power lines of 66 kV and up for Victoria, carried in the app (data points plan, step 11):
python power.py OUT.json

From Geoscience Australia's Electricity Infrastructure, Power Lines layer: only lines of 66 kV or
more, © Commonwealth of Australia (Geoscience Australia), CC BY 4.0. Lines under 66 kV, which are
most of the lines a truck meets, are not in it. Operational lines only; lines wholly underground
are left out. Kept within about 20 km of Victoria, so a route over the border still meets them.
About 700 lines, well under 1 MB, a minute or less. Needs `requests` and `shapely`.

Each line: [kv, name, overhead, coords], where overhead is 1, or 0 for "Overhead/underground"
(part of it is underground), and coords is a flat list lon, lat, lon, lat, ... at 5 decimal places.
"""
import json, os, sys
from datetime import datetime, timezone
import requests
from shapely.geometry import LineString, shape
from shapely.ops import unary_union

URL = "https://services.ga.gov.au/gis/rest/services/Electricity_Infrastructure/MapServer/2/query"
BOX = "140.5,-39.4,150.4,-33.7"  # Victoria and about 20 km round it
MARGIN = 0.2  # degrees, about 20 km
SIMPLIFY = 0.0001  # degrees, about 10 m
web = requests.Session()
web.headers["User-Agent"] = "Sizeup pack builder"


def fetch():
    out, offset = [], 0
    while True:
        r = web.get(URL, params={
            "where": "status = 'Operational'", "geometry": BOX, "geometryType": "esriGeometryEnvelope", "inSR": 4326,
            "spatialRel": "esriSpatialRelIntersects", "outFields": "capacity_kv,feature_name,feature_subtype,last_edited_on",
            "outSR": 4326, "returnGeometry": "true", "f": "json", "resultOffset": offset, "resultRecordCount": 1000,
            "orderByFields": "objectid",
        }, timeout=120)
        r.raise_for_status()
        d = r.json()
        if "error" in d:
            sys.exit(f"Geoscience Australia: {d['error']}")
        out += d["features"]
        if not d.get("exceededTransferLimit"):
            return out
        offset += len(d["features"])


def main(path):
    here = os.path.dirname(os.path.abspath(__file__))
    with open(os.path.join(here, "../app/assets/districts.json")) as f:
        districts = json.load(f)["districts"]
    vic = unary_union([shape(d["outline"]) for d in districts]).buffer(MARGIN)
    lines, newest = [], 0
    for f in fetch():
        a = f["attributes"]
        if a["feature_subtype"] == "Underground" or not a["capacity_kv"]:
            continue
        newest = max(newest, a.get("last_edited_on") or 0)
        for part in f["geometry"]["paths"]:
            g = LineString(part)
            if not g.intersects(vic):
                continue
            g = g.intersection(vic).simplify(SIMPLIFY)  # lines into NSW end about 20 km over
            for piece in getattr(g, "geoms", [g]):
                if piece.geom_type != "LineString" or len(piece.coords) < 2:
                    continue
                flat = [round(v, 5) for xy in piece.coords for v in xy[:2]]
                lines.append([a["capacity_kv"], (a["feature_name"] or "").strip(), 0 if "nderground" in a["feature_subtype"] else 1, flat])
    if len(lines) < 500:
        sys.exit(f"Only {len(lines)} lines came back; not written.")
    lines.sort(key=lambda l: (-l[0], l[1]))
    edited = datetime.fromtimestamp(newest / 1000, timezone.utc).strftime("%Y-%m-%d") if newest else ""
    with open(path, "w") as f:
        json.dump({"built": datetime.now(timezone.utc).strftime("%Y-%m-%d"), "edited": edited,
                   "source": "Geoscience Australia, Electricity Infrastructure: Power Lines (66 kV and up), CC BY 4.0",
                   "lines": lines}, f, separators=(",", ":"))
    print(f"{len(lines)} lines, {os.path.getsize(path) / 1e6:.2f} MB, edited up to {edited}")


if __name__ == "__main__":
    main(sys.argv[1])
