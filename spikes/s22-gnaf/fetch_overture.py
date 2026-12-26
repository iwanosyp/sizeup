"""Spikes S22 and S25: Overture's Australian addresses (from G-NAF), roads and hydrants (from OpenStreetMap).
Usage: python fetch_overture.py addr|infra|roads   (writes to d/)"""
import sys,pyarrow.dataset as ds, pyarrow.fs as fs, pyarrow.parquet as pq, pyarrow.compute as pc, pyarrow as pa
s=fs.S3FileSystem(anonymous=True,region='us-west-2');R='overturemaps-us-west-2/release/2026-12-16.0/'
what=sys.argv[1]
if what=='addr':
  d=ds.dataset(R+'theme=addresses/type=address/',filesystem=s,format='parquet')
  f=(ds.field('country')=='AU')&(ds.field('bbox','xmin')>112)&(ds.field('bbox','xmin')<160)&(ds.field('bbox','ymin')<-9)
  w=None;n=0
  for b in d.scanner(columns={'street':ds.field('street'),'number':ds.field('number'),'unit':ds.field('unit'),'postcode':ds.field('postcode'),'lv':ds.field('address_levels'),'src':ds.field('sources'),'x':ds.field('bbox','xmin'),'y':ds.field('bbox','ymin'),'geometry':ds.field('geometry')},filter=f).to_batches():
    if not b.num_rows: continue
    if w is None: w=pq.ParquetWriter('d/addr.parquet',b.schema)
    w.write_batch(b);n+=b.num_rows
  w.close();print('addr',n)
if what=='infra':
  d=ds.dataset(R+'theme=base/type=infrastructure/',filesystem=s,format='parquet')
  t=d.to_table(columns=['id','class','subtype','geometry','bbox','sources'],filter=(ds.field('class')=='fire_hydrant')&(ds.field('bbox','xmin')>112)&(ds.field('bbox','xmin')<154.5)&(ds.field('bbox','ymin')<-9)&(ds.field('bbox','ymin')>-45))
  pq.write_table(t,'d/hyd.parquet');print('hyd',t.num_rows)
if what=='roads':
  d=ds.dataset('overturemaps-us-west-2/release/2026-12-16.0/theme=transportation/type=segment/',filesystem=s,format='parquet')
  f=(ds.field('subtype')=='road')&(ds.field('bbox','xmin')>112)&(ds.field('bbox','xmin')<154.5)&(ds.field('bbox','ymin')<-9.5)&(ds.field('bbox','ymin')>-44.5)
  w=None;n=0
  for b in d.scanner(columns={'name':ds.field('names','primary'),'cls':ds.field('class'),'x':ds.field('bbox','xmin'),'y':ds.field('bbox','ymin'),'geometry':ds.field('geometry')},filter=f).to_batches():
    if not b.num_rows: continue
    if w is None: w=pq.ParquetWriter('d/roads.parquet',b.schema)
    w.write_batch(b);n+=b.num_rows
  w.close();print('roads',n)
