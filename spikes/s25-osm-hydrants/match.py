# Spike S25: OpenStreetMap hydrants against Vicmap. Needs d/hydxy.npy (count_by_state.py) and d/water.json (../s2-hydrant-pack/fetch_water.py).
import json,numpy as np
from scipy.spatial import cKDTree
o=np.load('d/hydxy.npy')
def xy(a,k): return np.c_[a[:,0]*k,a[:,1]]*111320
w=json.load(open('d/water.json'))['hydrant']; v=np.array([[r[2],r[1]] for r in w])
k=np.cos(np.radians(37.5))
def rep(n,b):
  vs=v[(v[:,0]>b[0])&(v[:,0]<b[2])&(v[:,1]>b[1])&(v[:,1]<b[3])]; os=o[(o[:,0]>b[0]-.01)&(o[:,0]<b[2]+.01)&(o[:,1]>b[1]-.01)&(o[:,1]<b[3]+.01)]
  if not len(os): print(n,len(vs),0);return
  d,_=cKDTree(xy(os,k)).query(xy(vs,k)); inb=os[(os[:,0]>b[0])&(os[:,0]<b[2])&(os[:,1]>b[1])&(os[:,1]<b[3])]
  e=cKDTree(xy(vs,k)).query(xy(inb,k))[0] if len(inb) else np.array([])
  print(f"{n}: Vicmap {len(vs)}, OSM {len(inb)}, Vicmap within 15 m of OSM {100*(d<15).mean():.1f}%, 30 m {100*(d<30).mean():.1f}%; OSM with Vicmap within 30 m {100*(e<30).mean() if len(e) else 0:.0f}%, none within 100 m {(e>100).sum()}")
rep('Victoria (box)',(140.9,-39.2,150,-33.9)); rep('Geelong and Bellarine',(144.25,-38.40,144.80,-38.00)); rep('Farmland west of Geelong',(143.85,-38.15,144.25,-37.80)); rep('Ballarat',(143.75,-37.65,143.95,-37.48)); rep('Bendigo',(144.2,-36.85,144.4,-36.68)); rep('Inner Melbourne',(144.9,-37.86,145.02,-37.76))
