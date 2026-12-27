"""The whole of Victoria, zoomed out, for the incidents map: python state.py OUT.pmtiles

Joins zooms 0 to 9 of the district packs' basemaps on maps.sizeup.au. Every district is cut from
the same Protomaps build in whole tiles, so together they cover the state and overlapping tiles
are the same; it stops if they aren't. About 5 MB, a minute or less. Needs `requests` and `pmtiles`.
OpenStreetMap data, ODbL, by way of Protomaps, as in the packs.
"""
import json, os, sys
from concurrent.futures import ThreadPoolExecutor
import requests
from pmtiles.reader import MemorySource, Reader
from pmtiles.tile import Compression, TileType, deserialize_directory, deserialize_header, tileid_to_zxy, zxy_to_tileid
from pmtiles.writer import Writer

HOST, ZOOM = "https://maps.sizeup.au/", 9
UA = {"User-Agent": "okhttp/4.12.0", "X-Sizeup-App": "1"}
IDS = [d["id"] for d in json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "../app/assets/districts.json")))["districts"]]
web = requests.Session()


def part(url, at, n):
    r = web.get(url, headers={**UA, "Range": f"bytes={at}-{at + n - 1}"}, timeout=60)
    if r.status_code != 206 or len(r.content) != n:
        raise SystemExit(f"{url}: asked for part of it, got {r.status_code}")
    return r.content


def district(d):
    r = web.get(f"{HOST}d{d}-manifest.json", headers=UA, timeout=60)
    r.raise_for_status()
    m = r.json()
    url = HOST + m["files"]["basemap.pmtiles"]["path"]
    h, tiles = deserialize_header(part(url, 0, 127)), {}

    def walk(at, n):
        for e in deserialize_directory(part(url, at, n)):
            if e.run_length == 0:
                if tileid_to_zxy(e.tile_id)[0] <= ZOOM:
                    walk(h["leaf_directory_offset"] + e.offset, e.length)
                continue
            for i in range(e.run_length):
                if tileid_to_zxy(e.tile_id + i)[0] > ZOOM:
                    return
                tiles[e.tile_id + i] = (h["tile_data_offset"] + e.offset, e.length)
    walk(h["root_offset"], h["root_length"])
    if h["tile_compression"] != Compression.GZIP:
        raise SystemExit(f"district {d}: tiles are not gzip")
    with ThreadPoolExecutor(6) as ex:
        got = dict(zip(tiles, ex.map(lambda t: part(url, *t), tiles.values())))
    meta = json.loads(__import__("gzip").decompress(part(url, h["metadata_offset"], h["metadata_length"])))
    return m["sources"]["basemap.pmtiles"], got, meta


def main(out):
    with ThreadPoolExecutor(4) as ex:
        done = list(ex.map(district, IDS))
    builds = {s.split("Protomaps build ")[1].split(",")[0] for s, _, _ in done}
    if len(builds) != 1:
        raise SystemExit(f"the districts come from different Protomaps builds: {sorted(builds)}")
    tiles = {}
    for _, got, _ in done:
        for t, data in got.items():
            if tiles.setdefault(t, data) != data:
                raise SystemExit(f"tile {tileid_to_zxy(t)} differs between districts")
    with open(out, "wb") as f:
        w = Writer(f)
        for t in sorted(tiles):
            w.write_tile(t, tiles[t])
        w.finalize({
            "tile_type": TileType.MVT, "tile_compression": Compression.GZIP, "min_zoom": 0, "max_zoom": ZOOM,
            "min_lon_e7": int(140.9e7), "min_lat_e7": int(-39.3e7), "max_lon_e7": int(150.1e7), "max_lat_e7": int(-33.9e7),
            "center_zoom": 6, "center_lon_e7": int(144.5e7), "center_lat_e7": int(-37e7),
        }, done[0][2])
    r = Reader(MemorySource(open(out, "rb").read()))
    for z, x, y in (tileid_to_zxy(t) for t in tiles):
        assert r.get(z, x, y) == tiles[zxy_to_tileid(z, x, y)]
    print(f"{out}: {len(tiles)} tiles to zoom {ZOOM}, {os.path.getsize(out) / 1e6:.1f} MB, Protomaps build {builds.pop()}")


if __name__ == "__main__":
    main(sys.argv[1])
