"""Named places for all of Victoria, carried in the app (F7, D61): python places.py OUT.json

Emergency services, hospitals and health, care, schools and colleges, halls, libraries, places
of worship, pools, club houses, camp grounds, Neighbourhood Safer Places, courts and other public
buildings (D61, D80) from Vicmap Features of Interest (FOI_POINT), State of Victoria (DEECA), CC BY 4.0. Read from the
Vicmap FOI ArcGIS service, the same data as the Vicmap WFS, which is often slow to answer.
About 22,000 places, about 1.5 MB, a minute or less. Needs `requests`.

Each place: [name, kind, lat, lon, checked], where checked is the date the supplier last
verified it (auth_org_verified), as YYYY-MM-DD, or "" when the data has none.
"""
import json, sys, time
from datetime import datetime, timezone
import requests

URL = "https://services-ap1.arcgis.com/P744lA0wf4LlBZ84/arcgis/rest/services/Vicmap_Features_of_Interest/FeatureServer/1/query"
KINDS = {
    "fire station": "fire", "fire station (forest industry)": "fire", "coast guard": "coastguard",
    "police station": "police", "ambulance station": "ambulance", "ses unit": "ses",
    "emergency coordination centre": "ecc", "lifesaving club": "lifesaving", "fire lookout": "lookout",
    "neighbourhood safer place": "safer", "refuge": "refuge",
    "general hospital": "hospital", "bush nursing hospital": "hospital", "day procedure centre": "health",
    "community health centre": "health", "maternal/child health centre": "health",
    "aged care": "aged", "disability support centre": "care", "supported residential facility": "care",
    "primary school": "school", "secondary school": "school", "primary/secondary school": "school", "special school": "school",
    "school camp": "school", "child care": "childcare", "further education": "college", "tertiary institution": "college", "university": "college",
    "hall": "hall", "community centre": "hall", "neighbourhood house": "hall", "senior citizens": "hall",
    "library": "library", "museum": "museum", "art gallery": "museum", "entertainment centre": "venue",
    "swimming pool": "pool", "club house": "club", "camp ground": "camp",
    "church": "worship", "gurdwara (sikh)": "worship", "mandir (hindu)": "worship", "monastry": "worship",
    "mosque": "worship", "synagogue": "worship", "vihara (buddhist)": "worship",
    "municipal office": "council", "law court": "court", "justice service": "court", "prison": "prison", "youth justice": "prison",
    "customer service centre": "office", "tourist information centre": "info", "barracks": "barracks",
}
PAGE = 2000
web = requests.Session()


def page(offset):
    subtypes = ",".join("'" + k.replace("'", "''") + "'" for k in KINDS)
    q = {"where": f"state='VIC' AND feature_subtype IN ({subtypes})", "outFields": "name_label,feature_subtype,auth_org_verified",
         "outSR": 4326, "resultOffset": offset, "resultRecordCount": PAGE, "orderByFields": "OBJECTID", "f": "geojson"}
    for tries in range(5):
        r = web.get(URL, params=q, timeout=90)
        if r.ok and "features" in r.json():
            return r.json()["features"]
        time.sleep(5 * (tries + 1))
    raise SystemExit(f"FOI did not answer at offset {offset}: {r.status_code}")


def main(out):
    places, seen, offset = [], set(), 0
    while True:
        got = page(offset)
        for f in got:
            p, g = f["properties"], f.get("geometry")
            name = (p.get("name_label") or "").strip()
            if not g or not name:
                continue
            lon, lat = g["coordinates"][:2]
            kind = KINDS[p["feature_subtype"]]
            v = p.get("auth_org_verified")
            checked = datetime.fromtimestamp(v / 1000, timezone.utc).strftime("%Y-%m-%d") if v else ""
            key = (name.upper(), kind, round(lat, 4), round(lon, 4))
            if key in seen:
                continue
            seen.add(key)
            places.append([name, kind, round(lat, 5), round(lon, 5), checked])
        if len(got) < PAGE:
            break
        offset += PAGE
    if len(places) < 5000 or sum(1 for p in places if p[1] == "fire") < 1100:
        raise SystemExit(f"only {len(places)} places, too few: not written")
    places.sort(key=lambda p: (p[1], p[0].upper()))
    doc = {"built": datetime.now(timezone.utc).strftime("%Y-%m-%d"), "source": "Vicmap Features of Interest, State of Victoria (DEECA), CC BY 4.0", "places": places}
    with open(out, "w") as f:
        json.dump(doc, f, separators=(",", ":"))
    counts = {}
    for p in places:
        counts[p[1]] = counts.get(p[1], 0) + 1
    print(out, len(places), counts)


if __name__ == "__main__":
    main(sys.argv[1])
