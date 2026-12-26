"""Spike S17: how much of a basemap pack changes between two Protomaps builds.

Usage:
  python tile_diff.py old.pmtiles new.pmtiles

Both files are extracts of the same area (see extract.sh). Counts tiles that
are new or different in the new file, and their size: what a tile-level
update would need to download. Needs the `pmtiles` Python package.
"""
import sys, hashlib, gzip
from pmtiles.reader import Reader, MmapSource, all_tiles
def tiles(p):
    with open(p,'rb') as f:
        r=Reader(MmapSource(f)); return {k:v for k,v in all_tiles(r.get_bytes)}
a=tiles(sys.argv[1]); b=tiles(sys.argv[2])
changed=[k for k in b if k not in a or a[k]!=b[k]]; removed=[k for k in a if k not in b]
cb=sum(len(b[k]) for k in changed); tot=sum(len(v) for v in b.values())
byz={}
for k in changed: byz[k[0]]=byz.get(k[0],0)+1
print(f"tiles {len(b)}, changed or new {len(changed)} ({len(changed)/len(b):.1%}), removed {len(removed)}, changed bytes {cb/1e6:.2f} MB of {tot/1e6:.2f} MB ({cb/tot:.1%})")
print("changed by zoom", dict(sorted(byz.items())))
