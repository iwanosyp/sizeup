# S22 G-NAF addresses

Findings: `docs/spikes/s22-gnaf.md` (not in the public copy). Downloads go in `d/` and are not kept in the repo. Needs `duckdb pyarrow shapely scipy numpy` and Node 22.

```sh
mkdir d
python fetch_overture.py addr; python fetch_overture.py roads
python ../s10-locating/fetch.py 143.85,-38.15,144.25,-37.80 d/farm
python ../s10-locating/fetch.py 144.25,-38.40,144.80,-38.00 d/geel
python load.py
node --experimental-strip-types compare.ts farm; node --experimental-strip-types compare.ts geel
python rural_road_distance.py; python wrong_road.py VIC TAS NSW QLD SA WA NT ACT
```
