"""Spike S16: read Overture Maps road segments for Geelong, the Bellarine and
the Surf Coast straight from Overture's public S3 bucket.

Usage: python fetch_overture.py RELEASE out.parquet
Proxy: set S16_PROXY (for example http://127.0.0.1:40115) and S16_CA_FILE if
your network routes HTTPS through a proxy.
"""
import os
import sys
import time

import pyarrow.compute as pc
import pyarrow.dataset as ds
import pyarrow.fs as pfs
import pyarrow.parquet as pq

release, out = sys.argv[1], sys.argv[2]
xmin, ymin, xmax, ymax = 143.9, -38.5, 144.8, -37.9
opts = {"anonymous": True, "region": "us-west-2"}
if os.environ.get("S16_PROXY"):
    opts["proxy_options"] = os.environ["S16_PROXY"]
if os.environ.get("S16_CA_FILE"):
    opts["tls_ca_file_path"] = os.environ["S16_CA_FILE"]
fs = pfs.S3FileSystem(**opts)
path = f"overturemaps-us-west-2/release/{release}/theme=transportation/type=segment/"
t = time.time()
d = ds.dataset(path, filesystem=fs, format="parquet")
f = ((pc.field("bbox", "xmin") > xmin) & (pc.field("bbox", "xmax") < xmax)
     & (pc.field("bbox", "ymin") > ymin) & (pc.field("bbox", "ymax") < ymax))
tbl = d.to_table(filter=f)
pq.write_table(tbl, out)
print(f"segments {tbl.num_rows} in {time.time() - t:.0f} s")
