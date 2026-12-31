"""S32: copy a small patch of Vicmap's aerial tiles, shrink them to WebP and pack them.

  python copy_tiles.py OUT      about 2,300 tiles, 12 minutes; carries on where it stopped

Two files: wide.pmtiles (all of District 7, zoom 8 to 13) and sharp.pmtiles (5 km round a
test place, zoom 14 to 17). Four requests at a time, never more. It stops altogether when
Vicmap's server refuses or keeps failing, rather than pushing on.
Imagery: State of Victoria (2026). Terms: D87.
"""
import io, json, math, sys, threading, time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import requests
from PIL import Image
from pmtiles.tile import Compression, TileType, zxy_to_tileid
from pmtiles.writer import Writer

HERE = Path(__file__).resolve().parent
PLACE = (-38.25, 144.15)  # farm country south of Moriac: a test place, not a job
KM = 5
QUALITY = 75
URL = ('https://base.maps.vic.gov.au/service?service=WMTS&request=GetTile&version=1.0.0&layer=AERIAL_WM_256'
       '&style=default&format=image/png&tilematrixset=EPSG:3857:256&tilematrix={z:02d}&tilerow={y}&tilecol={x}')

stop = threading.Event()
local = threading.local()


def xy(lat, lon, z):
    n = 2 ** z
    return (lon + 180) / 360 * n, (1 - math.asinh(math.tan(math.radians(lat))) / math.pi) / 2 * n


def tiles_in(box, z):
    w, s, e, n = box
    (x0, y0), (x1, y1) = xy(n, w, z), xy(s, e, z)
    return [(z, x, y) for x in range(int(x0), int(x1) + 1) for y in range(int(y0), int(y1) + 1)]


def get(t, cache):
    z, x, y = t
    f = cache / f'{z}-{x}-{y}.webp'
    if f.exists() or stop.is_set():
        return
    s = local.__dict__.setdefault('s', requests.Session())
    for tries in range(4):
        try:
            r = s.get(URL.format(z=z, x=x, y=y), timeout=30)
        except requests.RequestException:
            time.sleep(5 * (tries + 1))
            continue
        if r.status_code in (401, 403, 429):
            stop.set()
            raise SystemExit(f'Vicmap answered {r.status_code}: stopped.')
        if r.ok and r.headers.get('content-type', '').startswith('image/'):
            b = io.BytesIO()
            img = Image.open(io.BytesIO(r.content)).convert('RGBA')  # Vicmap's tiles are see-through where it has no photo, such as the sea
            clear = img.getchannel('A').getextrema()
            if clear[0] == 255:
                img = img.convert('RGB')
            if clear[1]:  # nothing in it at all: an empty file, left out of the pack
                img.save(b, 'WEBP', quality=QUALITY, method=6)
            tmp = f.with_suffix('.tmp')
            tmp.write_bytes(b.getvalue())
            tmp.rename(f)
            return
        time.sleep(5 * (tries + 1))
    stop.set()
    raise SystemExit(f'{z}/{x}/{y} failed four times: stopped.')


def pack(todo, cache, out, box):
    zs = [t[0] for t in todo]
    with open(out, 'wb') as fh:
        w = Writer(fh)
        for z, x, y in sorted(todo, key=lambda t: zxy_to_tileid(*t)):
            if tile := (cache / f'{z}-{x}-{y}.webp').read_bytes():
                w.write_tile(zxy_to_tileid(z, x, y), tile)
        e7 = [round(v * 1e7) for v in box]
        w.finalize({
            'tile_type': TileType.WEBP, 'tile_compression': Compression.NONE, 'min_zoom': min(zs), 'max_zoom': max(zs),
            'min_lon_e7': e7[0], 'min_lat_e7': e7[1], 'max_lon_e7': e7[2], 'max_lat_e7': e7[3],
            'center_zoom': min(zs), 'center_lon_e7': (e7[0] + e7[2]) // 2, 'center_lat_e7': (e7[1] + e7[3]) // 2,
        }, {'attribution': 'Aerial: State of Victoria (2026)', 'type': 'baselayer', 'format': 'webp'})
    print(f'{out.name}: {len(todo)} tiles asked for, {out.stat().st_size / 1e6:.1f} MB', flush=True)


def main(out):
    cache = out / 'tiles'
    cache.mkdir(parents=True, exist_ok=True)
    d7 = next(d for d in json.loads((HERE / '../../app/assets/districts.json').read_text())['districts'] if d['id'] == '07')
    lat, lon = PLACE
    dy, dx = KM / 111.2, KM / (111.2 * math.cos(math.radians(lat)))
    near = [lon - dx, lat - dy, lon + dx, lat + dy]
    wide = [t for z in range(8, 14) for t in tiles_in(d7['bounds'], z)]
    sharp = [t for z in range(14, 18) for t in tiles_in(near, z)]
    print(len(wide), 'wide,', len(sharp), 'sharp', flush=True)
    t0 = time.time()
    with ThreadPoolExecutor(4) as ex:
        for i, _ in enumerate(ex.map(lambda t: get(t, cache), wide + sharp), 1):
            if i % 250 == 0:
                print(i, f'{time.time() - t0:.0f} s', flush=True)
    pack(wide, cache, out / 'wide.pmtiles', d7['bounds'])
    pack(sharp, cache, out / 'sharp.pmtiles', near)


if __name__ == '__main__':
    main(Path(sys.argv[1]))
