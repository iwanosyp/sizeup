// Spike S22: G-NAF against Vicmap Address. Usage, from the data folder's parent: node --experimental-strip-types compare.ts farm|geel
import { readFileSync, existsSync } from 'node:fs';
import { Index, locate, takeRoad, dist, type Addr, type Pt, type Road } from '../../app/src/address.ts';
const box = process.argv[2], dir = `d/${box}`;
function csv(t: string) { return t.split('\n').filter(Boolean).map((l) => { const o: string[] = []; let f = '', q = false; for (const ch of l.replace(/\r$/, '')) { if (ch === '"') q = !q; else if (ch === ',' && !q) { o.push(f); f = ''; } else f += ch; } o.push(f); return o; }); }
const obj = (rows: string[][]) => rows.slice(1).map((r) => Object.fromEntries(rows[0].map((h, i) => [h, r[i]])));
const vic = obj(csv(readFileSync(`${dir}/addresses.csv`, 'utf8'))).filter((o: any) => o.road_name && o.house_number_1) as any[];
const gn = obj(csv(readFileSync(`d/gnaf_${box}.csv`, 'utf8'))) as any[];
const J = (n: string) => JSON.parse(readFileSync(`${dir}/${n}.geojson`, 'utf8')).features;
const roads = J('roads'), locs = J('localities');
function base() {
  const idx = new Index();
  for (const f of roads) { const p = f.properties; if (!p.road_name || p.road_name === 'UNNAMED') continue; const g = f.geometry;
    for (const l of (g.type === 'LineString' ? [g.coordinates] : g.coordinates)) idx.addLine(p.road_name, p.road_type ?? '', p.road_suffix ?? '', [p.left_locality, p.right_locality], l.map(([lon, lat]: number[]) => ({ lon, lat }))); }
  for (const f of locs) { const g = f.geometry; const pts = (g.type === 'Polygon' ? [g.coordinates] : g.coordinates).flatMap((q: any) => q[0]); const xs = pts.map((p: any) => p[0]), ys = pts.map((p: any) => p[1]);
    idx.addLocality(f.properties.locality_name, { lon: (Math.min(...xs)+Math.max(...xs))/2, lat: (Math.min(...ys)+Math.max(...ys))/2 }, [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]); }
  return idx;
}
const vi = base(), gi = base();
type R = { r: Road; a: Addr; o: any };
const recs: R[] = vic.map((o) => { const r = { name: o.road_name, type: o.road_type, sfx: o.road_suffix, loc: o.locality_name }; const a = { n1: +o.house_number_1, n2: +o.house_number_2 || 0, sfx: o.house_suffix_1, unit: o.blg_unit_id_1, rural: o.distance_related_flag === 'Y', p: { lon: +o.lon, lat: +o.lat }, id: o.pfi }; vi.addAddress(r, a); return { r, a, o }; });
// Localities: Vicmap writes NEWTOWN (GEELONG).
const lk = new Map<string, string>(); for (const l of locs) { const n = l.properties.locality_name; lk.set(n.replace(/ \(.*/, ''), n); lk.set(n, n); }
const rk = new Set(recs.map((x) => `${x.r.name}|${x.r.type}|${x.r.sfx}`)); let odd = 0;
const have = new Map<string, Pt[]>();
for (const g of gn) { const m = g.number.match(/^(\d+)([A-Z]?)(?:-(\d+)[A-Z]?)?$/); if (!m) { odd++; continue; }
  const t = takeRoad(g.street.replace(/'/g, '').split(' ')); const name = rk.has(`${g.street}||`) ? g.street : t.name;
  const r = { name: rk.has(`${g.street}||`) ? g.street : name, type: rk.has(`${g.street}||`) ? '' : t.type, sfx: rk.has(`${g.street}||`) ? '' : t.rsfx, loc: lk.get(g.loc) ?? g.loc };
  const p = { lon: +g.x, lat: +g.y }; gi.addAddress(r, { n1: +m[1], n2: +(m[3] ?? 0), sfx: m[2], unit: g.unit, rural: false, p, id: g.rid });
  const k = `${r.name}|${r.type}|${r.sfx}|${r.loc}|${m[1]}${m[2]}`; have.set(k, [...(have.get(k) ?? []), p]); }
vi.done(); gi.done();
const q = (d: number[], p: number) => { const s = [...d].sort((a, b) => a - b); return Math.round(s[Math.floor(s.length * p)] ?? NaN); };
console.log(`${box}: Vicmap ${vic.length}, G-NAF ${gn.length}, G-NAF numbers not read ${odd}`);
const prim = recs.filter((x) => x.o.is_primary === 'Y' && !x.o.building_name && !x.o.complex_name);
let seed = 20261225; const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
for (const kind of ['rural', 'urban']) {
  const xs = prim.filter((x) => x.a.rural === (kind === 'rural'));
  const seen = new Map(xs.map((x) => [`${x.r.name}|${x.r.type}|${x.r.sfx}|${x.r.loc}|${x.a.n1}${x.a.sfx}`, x]));
  const ds: number[] = []; let miss = 0; for (const [k, x] of seen) { const h = have.get(k); if (!h) { miss++; continue; } ds.push(Math.min(...h.map((p) => dist(p, x.a.p)))); }
  console.log(`  ${kind}: ${seen.size} street addresses, in G-NAF ${(100 * ds.length / seen.size).toFixed(1)}%; apart median ${q(ds, .5)} p90 ${q(ds, .9)} p99 ${q(ds, .99)} m; over 50 m ${(100 * ds.filter((d) => d > 50).length / ds.length).toFixed(1)}%, over 250 m ${(100 * ds.filter((d) => d > 250).length / ds.length).toFixed(1)}%`);
  const S = Array.from({ length: 1000 }, () => xs[Math.floor(rnd() * xs.length)]);
  for (const [n, i] of [['Vicmap', vi], ['G-NAF', gi]] as const) { const e: number[] = []; const lv: any = {}; let wrongSure = 0;
    for (const x of S) { const m = locate(i, `${x.a.unit ? x.a.unit + '/' : ''}${x.a.n1}${x.a.sfx} ${x.r.name} ${x.r.type} ${x.r.sfx} ${x.r.loc}`); lv[m.level] = (lv[m.level] ?? 0) + 1; const d = m.point ? dist(m.point, x.a.p) : 1e9; e.push(d); if (m.level === 'address' && d > 250) wrongSure++; }
    console.log(`    matcher on ${n}: within 50 m ${e.filter((d) => d <= 50).length / 10}%, within 250 m ${e.filter((d) => d <= 250).length / 10}%, p90 ${q(e, .9)} m, called exact but over 250 m off ${wrongSure}; ${JSON.stringify(lv)}`); }
}
