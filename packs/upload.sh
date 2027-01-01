#!/usr/bin/env bash
# upload.sh NN: upload one district from out/dNN/upload to sizeup-maps (manifest last), then
# check every file by download. The Sizeup account only. R2 sometimes answers 429: each put retries.
set -e; d=$1; P=$(cd "$(dirname "$0")" && pwd); U=${OUT:-$P/out}/d$d/upload
cd "$P/../worker"
export CLOUDFLARE_API_TOKEN=proxy-injected WRANGLER_SEND_METRICS=false WRANGLER_HIDE_BANNER=true
put() { for i in 1 2 3 4 5 6; do npx wrangler r2 object put "$@" >/dev/null 2>&1 && return 0; sleep $((i*20)); done; echo "upload failed: $1"; return 1; }
for f in $U/*; do case "$f" in *-manifest.json) continue;; esac
  put "sizeup-maps/$(basename "$f")" --file "$f" --remote --cache-control "public, max-age=31536000, immutable" >/dev/null; done
put sizeup-maps/d$d-manifest.json --file $U/d$d-manifest.json --remote --content-type application/json --cache-control "public, max-age=300" >/dev/null
T=$(mktemp -d); python3 -I - "$d" "$T" <<'P'
import json,hashlib,subprocess,sys,os
d,t=sys.argv[1],sys.argv[2]; f0=os.path.join(t,'f')
subprocess.run(['curl','-sf','-A','okhttp/4.12.0','-H','X-Sizeup-App: 1','-o',f0,f'https://maps.sizeup.au/d{d}-manifest.json'],check=True)
m=json.load(open(f0)); bad=0
for k,f in m['files'].items():
    subprocess.run(['curl','-sf','-A','okhttp/4.12.0','-H','X-Sizeup-App: 1','-o',f0,'https://maps.sizeup.au/'+f['path']],check=True)
    b=open(f0,'rb').read(); bad+= not (len(b)==f['size'] and hashlib.sha256(b).hexdigest()==f['sha256'])
print(f"d{d} {m['version']}: {len(m['files'])} files, {sum(f['size'] for f in m['files'].values())/1e6:.1f} MB,", 'all match' if not bad else f'{bad} BAD')
P
rm -rf $T
