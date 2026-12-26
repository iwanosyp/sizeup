import json,numpy as np
from scipy.spatial import cKDTree
o=np.load('d/hydxy.npy');w=json.load(open('d/water.json'))['hydrant'];v=np.array([[r[2],r[1]] for r in w]);print(len(v))
k=np.cos(np.radians(37.5));f=lambda a:np.c_[a[:,0]*k,a[:,1]]*111320
# towns: 0.1 degree cells with 100+ real hydrants: share matched
c=np.floor(v*10).astype(int);d,_=cKDTree(f(o)).query(f(v));import collections
C=collections.defaultdict(list)
for q,m in zip(map(tuple,c),d<30):C[q].append(m)
s=np.array([np.mean(x) for x in C.values() if len(x)>=100]);print('cells',len(s),'none',(s==0).sum(),'over half',(s>.5).sum(),'best',sorted(s)[-3:])
