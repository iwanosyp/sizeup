"""S32: put the test patch on maps.sizeup.au under test/s32/, or take it off again.

  python upload.py OUT            sharp.pmtiles and its tiles one by one; checks both by download
  python upload.py OUT --delete   removes everything this put there

The Sizeup account only. Under Cloudflare's limit of 1,200 API calls in 5 minutes.
"""
import hashlib, re, subprocess, sys, threading, time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import requests

ACCOUNT = re.search(r'"account_id": *"([0-9a-f]{32})"', (Path(__file__).resolve().parents[2] / 'worker' / 'wrangler.jsonc').read_text())
if not ACCOUNT:
    raise SystemExit('No Cloudflare account id in worker/wrangler.jsonc')
API = f'https://api.cloudflare.com/client/v4/accounts/{ACCOUNT[1]}/r2/buckets/sizeup-maps/objects/'
local, lock, last = threading.local(), threading.Lock(), [0.0]


def call(method, key, data=None, kind=None):
    s = local.__dict__.setdefault('s', requests.Session())
    for tries in range(6):
        with lock:  # 3.5 a second at most
            time.sleep(max(0, last[0] + 0.29 - time.time()))
            last[0] = time.time()
        head = {'Authorization': 'Bearer proxy-injected'}
        if data is not None:
            head |= {'Content-Type': kind, 'Cache-Control': 'public, max-age=2592000'}
        r = s.request(method, API + key, data=data, headers=head, timeout=120)
        if r.ok or (method == 'DELETE' and r.status_code == 404):
            return
        time.sleep(10 * (tries + 1))
    raise SystemExit(f'{method} {key}: {r.status_code} {r.text[:200]}')


def served(key):
    return subprocess.run(['curl', '-sf', '-A', 'okhttp/4.12.0', '-H', 'X-Sizeup-App: 1', f'https://maps.sizeup.au/{key}'], capture_output=True).stdout


def main(out, delete):
    tiles = sorted(f for f in (out / 'tiles').glob('1[4-7]-*.webp'))
    keys = [('test/s32/tiles/' + f.stem.replace('-', '/') + '.webp', f, 'image/webp') for f in tiles]
    keys.append(('test/s32/sharp.pmtiles', out / 'sharp.pmtiles', 'application/octet-stream'))
    with ThreadPoolExecutor(6) as ex:
        if delete:
            list(ex.map(lambda k: call('DELETE', k[0]), keys))
        else:
            list(ex.map(lambda k: call('PUT', k[0], k[1].read_bytes(), k[2]), keys))
    look = keys[::max(1, len(keys) // 40)] + keys[-1:]
    if delete:
        print(len(keys), 'deleted;', sum(bool(served(k)) for k, _, _ in look), 'of', len(look), 'looked for still there')
    else:
        same = sum(hashlib.sha256(served(k)).digest() == hashlib.sha256(f.read_bytes()).digest() for k, f, _ in look)
        print(len(keys), 'uploaded;', same, 'of', len(look), 'downloaded again match')


if __name__ == '__main__':
    main(Path(sys.argv[1]), '--delete' in sys.argv)
