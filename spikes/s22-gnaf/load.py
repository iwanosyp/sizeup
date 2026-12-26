"""Addresses into DuckDB, then the two S10 boxes out as CSV."""
import duckdb
c=duckdb.connect('d/g.db')
c.execute("""create or replace table a as select upper(street) street, upper(number) number, unit, postcode, lv[1].value st, upper(lv[2].value) loc, src[1].dataset ds, src[1].record_id rid, x, y from 'd/addr.parquet'""")
for n,b in {'farm':(143.85,-38.15,144.25,-37.80),'geel':(144.25,-38.40,144.80,-38.00)}.items():
  c.execute(f"copy (select street,number,unit,loc,x,y,rid from a where st='VIC' and x between {b[0]} and {b[2]} and y between {b[1]} and {b[3]}) to 'd/gnaf_{n}.csv' (header)")
  print(n,c.execute(f"select count(*) from 'd/gnaf_{n}.csv'").fetchone())
