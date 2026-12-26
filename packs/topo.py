"""The topographic layer of a district pack: contours and tracks.

topo.pmtiles: vector tiles, zoom 10 to 14 (the map draws them past 14), for the
district plus about 1 km, with two layers:
  "contours": Vicmap Elevation (CC BY 4.0) lines with
    ele    height in metres
    major  1 for every 50 m of the 10 and 20 m contours (drawn heavier and labelled), else 0
    fine   1 for the 1 m LiDAR contours (el_contour_1to5m), where Vicmap has them
           (towns and some coasts); heights on the 10 m lines are left out so
           lines are not drawn twice
    dep    1 for a depression contour (the ground falls inside it)
    Major lines start at zoom 10, the rest of the 10 and 20 m at 12, fine at 14.
  "tracks": Vicmap Transport (CC BY 4.0) tracks and trails, open or in service, with
    kind   '4wd' (class 7), 'track' (class 6 minor road or track, not sealed) or
           'trail' (class 9, not for vehicles)
    name   the road name, if it has one
    seasonal  1 if Vicmap gives it seasonal closure dates
    Tracks and 4WD tracks are in every zoom, trails from 13.

Needs tippecanoe (apt install tippecanoe) and access to opendata.maps.vic.gov.au.
"""

import json
import os
import subprocess
import time
import urllib.parse
import urllib.request

from shapely import prepared
from shapely.geometry import shape

WFS = "https://opendata.maps.vic.gov.au/geoserver/wfs"
UA = {"User-Agent": "sizeup-pack-builder"}
MAJOR = 50  # metres between labelled contours


def _get(url, timeout=300):
    for attempt in range(4):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=timeout) as r:
                return r.read()
        except Exception:  # noqa: BLE001 (the servers time out now and then)
            if attempt == 3:
                raise
            time.sleep(10)


def _wfs(layer, props, bbox, dest, row):
    """Page through a Vicmap layer in the box, writing row(feature) per line (None skips).
    The server sends at most 5000 a page whatever is asked, so read until a page is empty."""
    x0, y0, x1, y1 = bbox
    base = (f"{WFS}?service=WFS&version=2.0.0&request=GetFeature&srsName=EPSG:4326&outputFormat=application/json"
            f"&typeNames=open-data-platform:{layer}&propertyName={props},geom&sortBy=ufi&count=5000"
            f"&bbox={y0},{x0},{y1},{x1},urn:ogc:def:crs:EPSG::4326")
    start, seen = 0, set()
    with open(dest, "w") as f:
        while True:
            page = json.loads(_get(f"{base}&startIndex={start}"))["features"]
            if not page:
                return len(seen)
            for ft in page:
                ufi = ft["properties"].get("ufi")
                if not ft.get("geometry") or ufi in seen:  # pages can overlap a little
                    continue
                seen.add(ufi)
                out = row(ft)
                if out:
                    f.write(json.dumps(out) + "\n")
            start += len(page)
            print(f"{layer}: {start}", flush=True)


def _cached(path, make):
    if not os.path.exists(path):
        make(path + ".tmp")
        os.replace(path + ".tmp", path)
    return path


# Which lines each zoom holds. Not tippecanoe's own per-line "minzoom": with that, it
# drops nearly every line at every zoom (v2.49.0: 22 contour pieces near Lorne, not 1128).
FILTER = {
    "contours": ["any", ["all", ["==", "major", 1]], ["all", ["==", "fine", 0], [">=", "$zoom", 12]], [">=", "$zoom", 14]],
    "tracks": ["any", ["!=", "kind", "trail"], [">=", "$zoom", 13]],
}


def _line(ft, props):
    return {"type": "Feature", "geometry": ft["geometry"], "properties": props}


def _coarse(ft):
    q = ft["properties"]
    if q.get("altitude") is None:
        return None
    ele = round(q["altitude"])
    major = ele % MAJOR == 0
    return _line(ft, {"ele": ele, "major": int(major), "fine": 0, "dep": 0})


def _fine(ft):
    q = ft["properties"]
    if q.get("altitude") is None:
        return None
    ele = round(q["altitude"])
    if ele % 10 == 0:
        return None
    return _line(ft, {"ele": ele, "major": 0, "fine": 1, "dep": int("dep" in (q.get("feature_type_code") or ""))})


TRACK = {7: "4wd", 9: "trail"}


def _track(ft):
    q = ft["properties"]
    if q.get("road_status") not in ("O", "S") or q.get("feature_type_code") in ("foot_bridge", "ferry_route"):
        return None
    try:
        cls = int(q.get("class_code"))
    except (TypeError, ValueError):
        return None
    if cls == 6 and str(q.get("road_seal")) != "1":
        kind = "track"
    elif cls in TRACK:
        kind = TRACK[cls]
    else:
        return None
    props = {"kind": kind, "seasonal": int(bool(q.get("seasonal_close_date")))}
    if (q.get("ezi_road_name_label") or "Unnamed") != "Unnamed":  # Vicmap's word for a track with no name
        props["name"] = q["ezi_road_name_label"]
    return _line(ft, props)


def _check(path, counts):
    """Stop the build if lines went missing: the closest tiles hold every line, most of
    them in several pieces, so there are never fewer pieces than lines."""
    r = subprocess.run(["tippecanoe-decode", "-c", "-Z14", "-z14", path], check=True, capture_output=True, text=True).stdout
    for name, key in (("contours", '"ele"'), ("tracks", '"kind"')):
        if r.count(key) < counts[name]:
            raise SystemExit(f"topo: {r.count(key)} pieces of {name} at zoom 14, from {counts[name]} lines: some are missing")


def vectors(work, area, bbox, out, fine=True):
    """Write topo.pmtiles: contours (10 and 20 m, and 1 m where there are any, unless fine is False) and tracks.
    The 1 m LiDAR contours are hundreds of thousands of lines under a city, where Vicmap paging gives out (26 Dec 2026)."""
    p = prepared.prep(area)
    layers = {
        "contours": [_cached(os.path.join(work, "topo-coarse.geojsonl"), lambda t: _wfs("el_contour", "ufi,altitude", bbox, t, _coarse)),
                     *([_cached(os.path.join(work, "topo-fine.geojsonl"), lambda t: _wfs("el_contour_1to5m", "ufi,altitude,feature_type_code", bbox, t, _fine))] if fine else [])],
        "tracks": [_cached(os.path.join(work, "topo-tracks-raw.geojsonl"), lambda t: _wfs(
            "tr_road", "ufi,class_code,road_seal,road_status,feature_type_code,ezi_road_name_label,seasonal_close_date", bbox, t, _track))],
    }
    args, counts = [], {}
    for name, files in layers.items():
        kept = os.path.join(work, f"topo-{name}.geojsonl")
        n = 0
        with open(kept, "w") as g:
            for path in files:
                for line in open(path):
                    if p.intersects(shape(json.loads(line)["geometry"])):
                        g.write(line)
                        n += 1
        counts[name] = n
        args += ["-L", f"{name}:{kept}"]
    if os.path.exists(out):
        os.remove(out)
    subprocess.run(["tippecanoe", "-q", "-o", out, "-Z10", "-z14", "--no-tile-size-limit", "--simplification=4", "-j", json.dumps(FILTER),
                    "--attribution=Vicmap Elevation and Vicmap Transport, State of Victoria (CC BY 4.0)", "-n", "topo"] + args, check=True)
    _check(out, counts)
    print(f"topo: {counts}, {os.path.getsize(out) / 1e6:.1f} MB")
