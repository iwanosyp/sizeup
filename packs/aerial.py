"""Vicmap's aerial photo for Satellite (N26, D85 to D89): copied once, shrunk to WebP and kept on
maps.sizeup.au, so phones never ask Vicmap.

  python aerial.py copy 07 [--minutes 110] [--squares 1]   zoom 14 to 17
  python aerial.py copy 07 14 15 06                         these districts, in this order (`all` is every one: not wanted for now, D92)
  python aerial.py wide 07 OUT.pmtiles                      zoom 8 to 13, for the district's pack
  python aerial.py publish 07                               its wide photo into its pack, once all its squares are up
  python aerial.py left                                     what is still to copy; asks Vicmap nothing

The work is cut into zoom 12 squares (up to 1,360 tiles, about 20 MB). Each is one PMTiles file,
aerial/2026/squares/12-X-Y.pmtiles, or 12-X-Y.empty where Vicmap has no photo at all (the sea).
A square is uploaded only when every tile in it has come, so a stopped copy carries on from any
machine, and a square two districts share is copied once.

Vicmap: four requests at a time, never more. It stops when Vicmap refuses, keeps failing, or
answers three times slower than it did at the start. Don't run two copies at once.
Imagery: State of Victoria (2026). Terms: D87.
Needs: requests, pillow, pmtiles, shapely. The Sizeup account only.
"""
import argparse, hashlib, io, json, math, re, statistics, subprocess, sys, threading, time
from collections import deque
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import requests
from PIL import Image
from shapely.geometry import box, shape
from shapely.ops import unary_union
from shapely.prepared import prep

HERE = Path(__file__).resolve().parent
QUALITY, SQUARE = 75, 12
WMTS = ('https://base.maps.vic.gov.au/service?service=WMTS&request=GetTile&version=1.0.0&layer=AERIAL_WM_256'
        '&style=default&format=image/png&tilematrixset=EPSG:3857:256&tilematrix={z:02d}&tilerow={y}&tilecol={x}')
ACCOUNT = re.search(r'"account_id": *"([0-9a-f]{32})"', (HERE.parent / 'worker' / 'wrangler.jsonc').read_text())
if not ACCOUNT:
    raise SystemExit('No Cloudflare account id in worker/wrangler.jsonc')
API = f'https://api.cloudflare.com/client/v4/accounts/{ACCOUNT[1]}/r2/buckets/sizeup-maps/objects'
ROOT = 'aerial/2026/squares/'
MARGIN = 0.01  # about 1 km past the simplified outline, as the packs' water and roads

stop = threading.Event()
why = []
local = threading.local()


def halt(reason):
    why.append(reason)
    stop.set()
    raise RuntimeError(reason)


def session():
    return local.__dict__.setdefault('s', requests.Session())


# ---- Which tiles
def xy(lat, lon, z):
    n = 2 ** z
    return (lon + 180) / 360 * n, (1 - math.asinh(math.tan(math.radians(lat))) / math.pi) / 2 * n


def bounds(z, x, y):
    n = 2 ** z
    lat = lambda v: math.degrees(math.atan(math.sinh(math.pi * (1 - 2 * v / n))))
    return box(x / n * 360 - 180, lat(y + 1), (x + 1) / n * 360 - 180, lat(y))


def areas():
    ds = json.loads((HERE / '../app/assets/districts.json').read_text())['districts']
    return {d['id']: shape(d['outline']).buffer(0).buffer(MARGIN) for d in ds}


def tiles_over(area, z):
    p, (w, s, e, n) = prep(area), area.bounds
    (x0, y0), (x1, y1) = xy(n, w, z), xy(s, e, z)
    return [(z, x, y) for x in range(int(x0), int(x1) + 1) for y in range(int(y0), int(y1) + 1) if p.intersects(bounds(z, x, y))]


def inside(square, p):
    """The zoom 14 to 17 tiles of a square that touch the area, skipping what lies under one that doesn't."""
    out, level = [], [square]
    while level[0][0] < 17:
        level = [(z + 1, 2 * x + i, 2 * y + j) for z, x, y in level for i in (0, 1) for j in (0, 1)]
        level = [t for t in level if p.intersects(bounds(*t))]
        if not level:
            break
        if level[0][0] >= 14:
            out += level
    return out


# ---- Vicmap
took, first = deque(maxlen=200), []


def fetch(t):
    """One tile as WebP; empty bytes where Vicmap has no photo, such as the sea."""
    z, x, y = t
    for tries in range(4):
        if stop.is_set():
            raise RuntimeError('stopped')
        t0 = time.time()
        try:
            r = session().get(WMTS.format(z=z, x=x, y=y), timeout=30)
        except requests.RequestException:
            time.sleep(10 * (tries + 1))
            continue
        if r.status_code in (401, 403, 429):
            halt(f'Vicmap answered {r.status_code}')
        if r.ok and r.headers.get('content-type', '').startswith('image/'):
            pace(time.time() - t0)
            return shrink(r.content)
        time.sleep(10 * (tries + 1))
    halt(f'{z}/{x}/{y} failed four times')


def pace(seconds):
    took.append(seconds)
    if len(first) < 200:
        first.append(seconds)
    elif len(took) == 200 and statistics.median(list(took)) > max(1.0, 3 * statistics.median(first)):
        halt(f'Vicmap has slowed from {statistics.median(first):.2f} s to {statistics.median(list(took)):.2f} s a tile')


def shrink(png):
    img = Image.open(io.BytesIO(png)).convert('RGBA')  # see-through where there is no photo: kept so
    clear = img.getchannel('A').getextrema()
    if not clear[1]:
        return b''
    b = io.BytesIO()
    (img.convert('RGB') if clear[0] == 255 else img).save(b, 'WEBP', quality=QUALITY, method=6)
    return b.getvalue()


# ---- Our host
def api(method, path, **kw):
    r, kw['headers'] = None, {'Authorization': 'Bearer proxy-injected', **kw.get('headers', {})}
    for tries in range(7):
        try:
            r = session().request(method, API + path, timeout=300, **kw)
            if r.ok:
                return r.json()
        except requests.RequestException:
            r = None
        time.sleep(15 * (tries + 1))
    halt(f'Our host: {method} {path} {r.status_code if r is not None else "no answer"}')


def put(name, data):
    got = api('PUT', f'/{ROOT}{name}', data=data, headers={'Content-Type': 'application/octet-stream', 'Cache-Control': 'public, max-age=2592000'})
    if (got['result'].get('etag') or '').strip('"') != hashlib.md5(data).hexdigest():
        halt(f'{name} did not arrive as sent')


def finished():
    """The squares on our host, with their sizes."""
    done, cursor = {}, None
    while True:
        r = api('GET', '', params={'prefix': ROOT, 'per_page': 1000, **({'cursor': cursor} if cursor else {})})
        for o in r['result']:
            done[tuple(int(v) for v in o['key'].rsplit('/', 1)[1].split('.')[0].split('-'))] = int(o['size'])
        cursor = (r.get('result_info') or {}).get('cursor')
        if not cursor or not r['result']:
            return done


def pack(got, bounds_, zooms):
    """Tiles as one PMTiles file; empty ones are left out."""
    from pmtiles.tile import zxy_to_tileid
    from pmtiles.writer import Writer
    fh = io.BytesIO()
    w = Writer(fh)
    for t in sorted(got, key=lambda t: zxy_to_tileid(*t)):
        if got[t]:
            w.write_tile(zxy_to_tileid(*t), got[t])
    finish(w, bounds_, zooms)
    return fh.getvalue()


def finish(w, bounds_, zooms):
    from pmtiles.tile import Compression, TileType
    e7 = [round(v * 1e7) for v in bounds_]
    w.finalize({'tile_type': TileType.WEBP, 'tile_compression': Compression.NONE, 'min_zoom': zooms[0], 'max_zoom': zooms[1],
                'min_lon_e7': e7[0], 'min_lat_e7': e7[1], 'max_lon_e7': e7[2], 'max_lat_e7': e7[3],
                'center_zoom': zooms[0], 'center_lon_e7': (e7[0] + e7[2]) // 2, 'center_lat_e7': (e7[1] + e7[3]) // 2},
               {'attribution': 'Aerial: State of Victoria (2026)', 'type': 'baselayer', 'format': 'webp'})


# ---- The jobs
def order(which, ds):
    """District 7 first, then out from it: its own squares from the middle, then the nearest district's."""
    home = ds['07'].centroid
    ids = sorted(ds, key=lambda d: (d != '07', ds[d].distance(home))) if which == ['all'] else which
    seen, out = set(), []
    for d in ids:
        mid = ds[d].centroid
        for t in sorted(tiles_over(ds[d], SQUARE), key=lambda t: bounds(*t).centroid.distance(mid)):
            if t not in seen:
                seen.add(t)
                out.append((d, t))
    return out


def copy(which, minutes, most):
    ds = areas()
    state, done = prep(unary_union(list(ds.values()))), finished()
    todo = [(d, t) for d, t in order(which, ds) if t not in done]
    print(f'{len(todo)} squares to copy', flush=True)
    t0, copied, sent = time.time(), 0, 0
    with ThreadPoolExecutor(4) as ex:
        for n, (d, sq) in enumerate(todo[:most or None], 1):
            tiles, name = inside(sq, state), '{}-{}-{}'.format(*sq)
            try:
                got = dict(zip(tiles, ex.map(fetch, tiles)))
                empty = sum(not v for v in got.values())
                data = pack(got, bounds(*sq).bounds, (14, 17)) if empty < len(tiles) else b''
                put(name + '.pmtiles', data) if data else put(name + '.empty', b'none')
            except RuntimeError:
                stop.set()
                print('STOPPED:', why[0] if why else 'unknown', flush=True)
                sys.exit(1)
            copied, sent = copied + len(tiles), sent + len(data)
            mins = (time.time() - t0) / 60
            print(f'd{d} {name}, {n} of {len(todo)}: {len(tiles)} tiles, {empty} empty, {len(data) / 1e6:.1f} MB. So far {copied} tiles, {sent / 1e6:.0f} MB, {mins:.1f} min; Vicmap {statistics.median(list(took)) if took else 0:.2f} s a tile', flush=True)
            if minutes and mins * (n + 1) / n > minutes and n < len(todo):
                print('PAUSED: time is up, run it again to carry on', flush=True)
                return
    print('DONE' if not most else 'PAUSED: that many squares done', flush=True)


def wide(d, out):
    area = areas()[d]
    todo = [t for z in range(8, 14) for t in tiles_over(area, z)]
    with ThreadPoolExecutor(4) as ex:
        got = dict(zip(todo, ex.map(fetch, todo)))
    Path(out).write_bytes(pack(got, area.bounds, (8, 13)))
    print(f'{out}: {len(todo)} tiles, {sum(not v for v in got.values())} empty, {Path(out).stat().st_size / 1e6:.1f} MB')


def download(key):
    """From maps.sizeup.au, as a phone gets it. Cloudflare refuses Python's own agent there."""
    return subprocess.run(['curl', '-sf', '--retry', '3', '-A', 'okhttp/4.12.0', '-H', 'X-Sizeup-App: 1', f'https://maps.sizeup.au/{key}'],
                          check=True, capture_output=True).stdout


def with_photo(m, entry):
    """A pack's list with its photo. The version comes from every file's hash, as in build.py."""
    m = json.loads(json.dumps(m))
    m['files']['aerial.pmtiles'], m['sharp'] = entry, ROOT.split('/squares')[0]
    m['sources']['aerial.pmtiles'] = 'Vicmap Basemaps aerial imagery, State of Victoria (2026)'
    m['version'] = time.strftime('%Y%m%d', time.gmtime()) + '-' + hashlib.sha256(''.join(f['sha256'] for f in m['files'].values()).encode()).hexdigest()[:8]
    return m


def publish(d):
    """The wide photo, then the pack's list. Phones with the district then fetch only the photo."""
    area, done = areas()[d], finished()
    gaps = sum(t not in done for t in tiles_over(area, SQUARE))
    if gaps:
        sys.exit(f'd{d}: {gaps} squares not copied yet')
    z, x, y = max(tiles_over(area, 14), key=lambda t: prep(area).contains(bounds(*t)))
    if not download(f'{ROOT.split("/squares")[0]}/{z}/{x}/{y}.webp'):  # curl fails if the Worker doesn't answer
        sys.exit('the photo Worker sent nothing')
    out = Path(f'd{d}-aerial.tmp')
    wide(d, out)
    data = out.read_bytes()
    out.unlink()
    h = hashlib.sha256(data).hexdigest()
    entry = {'size': len(data), 'sha256': h, 'path': f'd{d}-aerial.{h[:12]}.pmtiles'}
    api('PUT', '/' + entry['path'], data=data, headers={'Content-Type': 'application/octet-stream', 'Cache-Control': 'public, max-age=31536000, immutable'})
    if hashlib.sha256(download(entry['path'])).hexdigest() != h:
        sys.exit('the wide photo did not arrive as sent')
    m = with_photo(json.loads(download(f'd{d}-manifest.json')), entry)
    api('PUT', f'/d{d}-manifest.json', data=json.dumps(m, indent=1).encode(), headers={'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=300'})
    print(f"d{d} {m['version']}: photo published, {len(data) / 1e6:.1f} MB more to download")


def left():
    ds, done = areas(), finished()
    for d in sorted(ds):
        sq = [t for t in tiles_over(ds[d], SQUARE)]
        print(f'd{d}: {sum(t in done for t in sq)} of {len(sq)} squares, {sum(done.get(t, 0) for t in sq) / 1e6:.0f} MB')
    al = {t for _, t in order(['all'], ds)}
    print(f'Victoria: {len(al & done.keys())} of {len(al)} squares, {sum(done.values()) / 1e9:.1f} GB')


if __name__ == '__main__':
    p = argparse.ArgumentParser()
    p.add_argument('job', choices=['copy', 'wide', 'publish', 'left'])
    p.add_argument('args', nargs='*')
    p.add_argument('--minutes', type=float, default=0)
    p.add_argument('--squares', type=int, default=0)
    a = p.parse_args()
    if a.job == 'copy':
        copy(a.args, a.minutes, a.squares)
    elif a.job == 'wide':
        wide(a.args[0], a.args[1])
    elif a.job == 'publish':
        publish(a.args[0])
    else:
        left()
