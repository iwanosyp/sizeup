# How often another named road is nearer than the address's own. Usage: python wrong_road.py VIC TAS ...
# How far rural G-NAF points sit from the road they are numbered on, by state.
import sys,duckdb,numpy as np,shapely,re,pyarrow.parquet as pq
from scipy.spatial import cKDTree
rng=np.random.default_rng(20261225)
c=duckdb.connect('d/g.db',read_only=True)
t=pq.read_table('d/roads.parquet',columns=['name','geometry','cls'])
cls=np.array(t['cls'].to_pylist(),dtype=object)
keep=~np.isin(cls,['footway','steps','path','cycleway','pedestrian','bridleway'])
g=shapely.from_wkb(t['geometry'].to_numpy(zero_copy_only=False)[keep]); nm=np.array([ (n or '').upper().replace("'",'') for n in np.array(t['name'].to_pylist(),dtype=object)[keep]],dtype=object); del t
tree=shapely.STRtree(g)
print('roads',len(g),flush=True)
print('| State | addresses | rural | road distance: median | p75 | p90 | over 100 m | over 250 m | own road found |')
for st in sys.argv[1:]:
  r=c.execute("select street,x,y from a where st=? and street is not null",[st]).fetchnumpy()
  x,y=r['x'].astype(float),r['y'].astype(float)
  k=np.cos(np.radians(y.mean()))
  P=np.c_[x*k,y]*111320
  _,u=np.unique(np.round(P/5),axis=0,return_index=True)
  d,_=cKDTree(P[u]).query(P[u],k=2); ru=u[d[:,1]>150]
  s=rng.choice(ru,min(1500,len(ru)),replace=False)
  out=[];own=0;wrong=0;wfar=0
  for i in s:
    kk=np.cos(np.radians(y[i])); 
    R=2000/111320
    idx=tree.query(shapely.box(x[i]-R/kk,y[i]-R,x[i]+R/kk,y[i]+R))
    allx=idx[nm[idx]!='']
    idx=idx[nm[idx]==str(r['street'][i]).replace("'",'')]
    if not len(idx): continue
    own+=1
    def f(a): b=a.copy(); b[:,0]=(b[:,0]-x[i])*kk*111320; b[:,1]=(b[:,1]-y[i])*111320; return b
    o1=shapely.distance(shapely.transform(g[idx],f),shapely.Point(0,0)).min(); a1=shapely.distance(shapely.transform(g[allx],f),shapely.Point(0,0)).min()
    wrong+=a1<o1-20
    out.append(shapely.distance(shapely.transform(g[idx],f),shapely.Point(0,0)).min())
  print(st,'found',own,'another named road is nearer by 20 m+: %.0f%%'%(100*wrong/own),flush=True)
