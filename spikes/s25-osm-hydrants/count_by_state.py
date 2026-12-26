# Needs d/hyd.parquet (../s22-gnaf/fetch_overture.py infra) and d/div.parquet (Overture division areas, subtype region, country AU).
import pyarrow.parquet as pq,shapely,numpy as np,collections
d=pq.read_table('d/div.parquet').to_pylist(); S={}
for r in d:
  if r['region'] : S[r['region'][3:]]=shapely.union(S.get(r['region'][3:],shapely.Point()),shapely.from_wkb(r['geometry']))
h=pq.read_table('d/hyd.parquet'); g=shapely.centroid(shapely.from_wkb(h['geometry'].to_numpy(zero_copy_only=False)))
np.save('d/hydxy.npy',shapely.get_coordinates(g)); tot=0
for s,p in S.items():
  shapely.prepare(p); n=int(shapely.contains(p,g).sum()); tot+=n; print(s,n)
print('total',tot,len(g))
