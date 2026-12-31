"""The nine Total Fire Ban districts the app carries: python tfb.py [ASSETS_DIR]

From Vicmap Admin cfa_tfb_district (State of Victoria, CC BY 4.0), simplified to about 100 m. The
app uses them only to find which district a job or the truck is in, for the fire danger rating
and Total Fire Ban that VicEmergency's feed gives per district. Near an edge it says so.
Needs `shapely`.
"""
import json, os, sys, urllib.parse, urllib.request
from shapely.geometry import mapping, shape

WFS = "https://opendata.maps.vic.gov.au/geoserver/wfs"
TOL = 0.001  # degrees, about 100 m; the app treats anything within 300 m of an edge as near it


def main(assets):
    q = urllib.parse.urlencode({"service": "WFS", "version": "2.0.0", "request": "GetFeature", "srsName": "EPSG:4326",
                                "typeNames": "open-data-platform:cfa_tfb_district", "outputFormat": "application/json"})
    fs = json.loads(urllib.request.urlopen(f"{WFS}?{q}", timeout=300).read())["features"]
    if len(fs) != 9:
        raise SystemExit(f"expected 9 districts, got {len(fs)}")
    out = {"source": "Vicmap Admin cfa_tfb_district, State of Victoria (CC BY 4.0)", "districts": []}
    for f in sorted(fs, key=lambda f: f["properties"]["tfb_district"]):
        g = shape(f["geometry"]).simplify(TOL)
        if not g.is_valid:
            g = g.buffer(0)
        name = f["properties"]["tfb_district"].title().replace(" And ", " and ")
        out["districts"].append({"name": name, "bounds": [round(v, 4) for v in g.bounds],
                                 "outline": json.loads(json.dumps(mapping(g)), parse_float=lambda v: round(float(v), 4))})
    path = os.path.join(assets, "tfb-districts.json")
    json.dump(out, open(path, "w"), separators=(",", ":"))
    print(path, os.path.getsize(path), "bytes", [d["name"] for d in out["districts"]])


if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else os.path.join(os.path.dirname(os.path.abspath(__file__)), "../app/assets"))
