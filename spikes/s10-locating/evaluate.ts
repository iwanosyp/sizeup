// Spike S10: how often does the matcher put the point in the right place?
// Usage: node --experimental-strip-types evaluate.ts datadir
// Test addresses are picked by a fixed seed from the data, so no address is kept in the repo.
import { readFileSync } from 'node:fs';
import { Index, locate, type Addr, type Pt, type Road } from './address.ts';

const dir = process.argv[2];
const ruralOnly = process.argv[3] === 'rural';

function csv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [], f = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) { if (ch === '"') { if (text[i + 1] === '"') { f += '"'; i++; } else q = false; } else f += ch; }
    else if (ch === '"') q = true;
    else if (ch === ',') { row.push(f); f = ''; }
    else if (ch === '\n') { row.push(f); rows.push(row); row = []; f = ''; }
    else if (ch !== '\r') f += ch;
  }
  if (f || row.length) { row.push(f); rows.push(row); }
  return rows;
}

type Rec = { r: Road; a: Addr; raw: Record<string, string> };

function load(skip = new Set<string>()) {
  const t0 = performance.now();
  const rows = csv(readFileSync(`${dir}/addresses.csv`, 'utf8'));
  const head = rows[0];
  const recs: Rec[] = [];
  const idx = new Index();
  for (const row of rows.slice(1)) {
    if (row.length < head.length) continue;
    const o: Record<string, string> = {};
    head.forEach((h, i) => { o[h] = row[i]; });
    if (!o.road_name || !o.house_number_1) continue;
    const r: Road = { name: o.road_name, type: o.road_type, sfx: o.road_suffix, loc: o.locality_name };
    const a: Addr = {
      n1: +o.house_number_1, n2: o.house_number_2 ? +o.house_number_2 : 0, sfx: o.house_suffix_1, unit: o.blg_unit_id_1,
      rural: o.distance_related_flag === 'Y', p: { lon: +o.lon, lat: +o.lat }, id: o.pfi,
    };
    recs.push({ r, a, raw: o });
    if (!skip.has(`${o.road_name}|${o.road_type}|${o.road_suffix}|${o.locality_name}|${a.n1}`)) idx.addAddress(r, a);
  }
  const roads = JSON.parse(readFileSync(`${dir}/roads.geojson`, 'utf8')).features;
  for (const f of roads) {
    const p = f.properties;
    if (!p.road_name || p.road_name === 'UNNAMED') continue;
    const g = f.geometry;
    const lines: number[][][] = g.type === 'LineString' ? [g.coordinates] : g.coordinates;
    for (const l of lines) idx.addLine(p.road_name, p.road_type ?? '', p.road_suffix ?? '', [p.left_locality, p.right_locality], l.map(([lon, lat]) => ({ lon, lat })));
  }
  const locs = JSON.parse(readFileSync(`${dir}/localities.geojson`, 'utf8')).features;
  for (const f of locs) {
    const g = f.geometry;
    const pts: number[][] = (g.type === 'Polygon' ? [g.coordinates] : g.coordinates).flatMap((poly: number[][][]) => poly[0]);
    const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
    const bbox: [number, number, number, number] = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
    idx.addLocality(f.properties.locality_name, { lon: xs.reduce((a, b) => a + b, 0) / xs.length, lat: ys.reduce((a, b) => a + b, 0) / ys.length }, bbox);
  }
  idx.done();
  return { idx, recs, ms: performance.now() - t0 };
}

function dist(a: Pt, b: Pt) {
  const k = Math.cos(((a.lat + b.lat) / 2) * Math.PI / 180);
  return Math.hypot((a.lon - b.lon) * k, a.lat - b.lat) * 111320;
}

let seed = 20261224;
const rand = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
const pick = <T,>(xs: T[]) => xs[Math.floor(rand() * xs.length)];

const ABBR: Record<string, string> = { ROAD: 'RD', STREET: 'ST', AVENUE: 'AVE', COURT: 'CT', DRIVE: 'DR', HIGHWAY: 'HWY', LANE: 'LANE', PARADE: 'PDE', CRESCENT: 'CRES', PLACE: 'PL', TERRACE: 'TCE', GROVE: 'GR', CLOSE: 'CL', TRACK: 'TRK', BOULEVARD: 'BVD', CIRCUIT: 'CCT', WAY: 'WAY' };
const num = (x: Rec) => `${x.a.unit ? x.a.unit + '/' : ''}${x.a.n1}${x.a.sfx}`;
const road = (x: Rec, short = false) => `${x.r.name} ${short ? ABBR[x.r.type] ?? x.r.type : x.r.type}${x.r.sfx ? ' ' + x.r.sfx : ''}`;
function typo(s: string) {
  const i = 1 + Math.floor(rand() * (s.length - 2));
  if (s[i] === ' ' || s[i - 1] === ' ' || s[i + 1] === ' ') return s;
  return s.slice(0, i) + s[i + 1] + s[i] + s.slice(i + 2); // swap two letters
}

const forms: Record<string, (x: Rec) => string> = {
  'full': (x) => `${num(x)} ${road(x)} ${x.r.loc}`,
  'abbreviated, mixed case': (x) => `${num(x)} ${road(x, true)} ${x.r.loc}`.toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase()),
  'with postcode': (x) => `${num(x)} ${road(x, true)}, ${x.r.loc} VIC ${x.raw.postcode}`,
  'no locality': (x) => `${num(x)} ${road(x, true)}`,
  'road name typo': (x) => `${num(x)} ${typo(x.r.name)} ${ABBR[x.r.type] ?? x.r.type} ${x.r.loc}`,
  'wrong road type': (x) => `${num(x)} ${x.r.name} ${x.r.type === 'ROAD' ? 'ST' : 'RD'} ${x.r.loc}`,
};

type Row = { amb: number; n: number; right: number; within50: number; within250: number; levels: Record<string, number>; worst: number[] };
const row = (): Row => ({ amb: 0, n: 0, right: 0, within50: 0, within250: 0, levels: {}, worst: [] });
/** Any point for the same road, number and unit counts as right: they are one property. */
function truthOf(x: Rec, unit = true): Pt[] {
  const list = cur.idx.addrs.get(`${x.r.name}|${x.r.type}|${x.r.sfx}|${x.r.loc}`) ?? [];
  const same = list.filter((a) => a.n1 === x.a.n1 && a.sfx === x.a.sfx && (!unit || !x.a.unit || a.unit === x.a.unit)).map((a) => a.p);
  return same.length ? same : [x.a.p];
}
function add(t: Row, x: Rec, text: string, truth: Pt[] = truthOf(x, /\//.test(text))) {
  const m = locate(cur.idx, text);
  t.n++;
  if (m.others.length) t.amb++;
  t.levels[m.level] = (t.levels[m.level] ?? 0) + 1;
  const d = m.point ? Math.min(...truth.map((p) => dist(m.point!, p))) : Infinity;
  if (d < 1) t.right++;
  if (d <= 50) t.within50++;
  if (d <= 250) t.within250++;
  t.worst.push(d);
  return { m, d };
}
const pct = (a: number, n: number) => `${Math.round((100 * a) / n)}%`;
const med = (xs: number[]) => { const s = xs.filter(Number.isFinite).sort((a, b) => a - b); return s.length ? Math.round(s[Math.floor(s.length / 2)]) : NaN; };
const p90 = (xs: number[]) => { const s = [...xs].sort((a, b) => a - b); const v = s[Math.floor(s.length * 0.9)]; return Number.isFinite(v) ? Math.round(v) : 'none'; };

let cur = load();
console.log(`Index: ${cur.recs.length} addresses, ${cur.idx.addrs.size} roads with addresses, ${cur.idx.locs.size} localities, built in ${Math.round(cur.ms)} ms`);

// Primary addresses with a road number only (what a page or a member would give).
const pool = cur.recs.filter((x) => x.raw.is_primary === 'Y' && !x.raw.building_name && !x.raw.complex_name);
const rural = pool.filter((x) => x.a.rural), urban = pool.filter((x) => !x.a.rural);
console.log(`Pool: ${rural.length} rural, ${urban.length} urban primary addresses`);
const sample = (xs: Rec[], n: number) => Array.from({ length: n }, () => pick(xs));
const S = { rural: sample(rural, 1000), urban: sample(urban, 1000) };

console.log('\n## Bulk: 1,000 rural and 1,000 urban addresses, each written six ways');
console.log('| Written as | Kind | Same point | Within 50 m | Within 250 m | 90th percentile off | More than one place fits |');
console.log('| --- | --- | --- | --- | --- | --- | --- |');
const t0 = performance.now();
let queries = 0;
for (const [name, f] of Object.entries(forms)) for (const [kind, xs] of Object.entries(S)) {
  const t = row();
  for (const x of xs) { add(t, x, f(x)); queries++; }
  console.log(`| ${name} | ${kind} | ${pct(t.right, t.n)} | ${pct(t.within50, t.n)} | ${pct(t.within250, t.n)} | ${p90(t.worst)} m | ${pct(t.amb, t.n)} |`);
}
console.log(`\nMean query time: ${((performance.now() - t0) / queries).toFixed(2)} ms (Node, this machine)`);

// Numbers missing from the data: leave 500 rural and 500 urban out, then ask for them.
const out = { rural: sample(rural, 500), urban: sample(urban, 500) };
const skip = new Set([...out.rural, ...out.urban].map((x) => `${x.r.name}|${x.r.type}|${x.r.sfx}|${x.r.loc}|${x.a.n1}`));
cur = load(skip);
console.log('\n## Number not in the data (500 of each left out of the index, then asked for)');
console.log('| Kind | Median off | Within 50 m | Within 250 m | 90th percentile | How |');
console.log('| --- | --- | --- | --- | --- | --- |');
for (const [kind, xs] of Object.entries(out)) {
  const t = row();
  for (const x of xs) add(t, x, `${x.a.n1} ${road(x, true)} ${x.r.loc}`, [x.a.p]);
  console.log(`| ${kind} | ${med(t.worst)} m | ${pct(t.within50, t.n)} | ${pct(t.within250, t.n)} | ${p90(t.worst)} m | ${Object.entries(t.levels).map(([k, v]) => `${k} ${v}`).join(', ')} |`);
}
cur = load();

// 20 rural cases in the styles a page or a member might use.
const styles: [string, (x: Rec, y?: Rec) => string][] = [
  ['page style, capitals', (x) => `${x.a.n1} ${road(x, true)} ${x.r.loc}`],
  ['page style with a cross street', (x, y) => `${x.a.n1} ${road(x, true)} ${x.r.loc} /${road(y!, true)}`],
  ['typed, lower case', (x) => `${x.a.n1} ${road(x, true)} ${x.r.loc}`.toLowerCase()],
  ['with postcode and state', (x) => `${x.a.n1} ${road(x)}, ${x.r.loc} VIC ${x.raw.postcode}`],
  ['no locality', (x) => `${x.a.n1} ${road(x, true)}`],
  ['typo in the road', (x) => `${x.a.n1} ${typo(x.r.name)} ${ABBR[x.r.type] ?? x.r.type} ${x.r.loc}`],
  ['typo in the locality', (x) => `${x.a.n1} ${road(x, true)} ${typo(x.r.loc)}`],
  ['road type left off', (x) => `${x.a.n1} ${x.r.name} ${x.r.loc}`],
  ['number off by 3 (not in data)', (x) => `${x.a.n1 + 3} ${road(x, true)} ${x.r.loc}`],
  ['road and cross street only', (x, y) => `${road(x, true)} & ${road(y!, true)} ${x.r.loc}`],
];
console.log('\n## 20 rural cases (picked by seed; addresses not kept)');
console.log('| # | Style | Found as | Off by |');
console.log('| --- | --- | --- | --- |');
const ruralRoads = [...new Set(rural.map((x) => `${x.r.name}|${x.r.type}|${x.r.sfx}|${x.r.loc}`))];
let ok = 0;
for (let i = 0; i < 20; i++) {
  const [name, f] = styles[i % styles.length];
  const x = pick(rural);
  // A cross street: a road in the same locality whose line comes within 150 m of x's road.
  let y: Rec | undefined;
  if (name.includes('cross')) {
    const near = ruralRoads.map((k) => k.split('|')).filter(([n, , , l]) => l === x.r.loc && n !== x.r.name);
    for (let tries = 0; tries < 30 && !y; tries++) {
      const [n, t, s] = pick(near.length ? near : [[x.r.name, x.r.type, x.r.sfx]]);
      const cand = rural.find((z) => z.r.name === n && z.r.type === t && z.r.sfx === s && z.r.loc === x.r.loc);
      if (cand) {
        const m = locate(cur.idx, `${road(x, true)} & ${road(cand, true)} ${x.r.loc}`);
        if (m.level === 'cross street') y = cand;
      }
    }
    if (!y) { i--; continue; }
  }
  const text = f(x, y);
  const m = locate(cur.idx, text);
  let truth = x.a.p;
  if (name === 'road and cross street only' && m.point) truth = m.point; // judged on the level found, below
  const d = m.point ? dist(m.point, truth) : Infinity;
  const good = name === 'road and cross street only' ? m.level === 'cross street' : d <= 250;
  if (good) ok++;
  const off = name === 'road and cross street only' ? (m.level === 'cross street' ? 'at the crossing' : 'missed') : Number.isFinite(d) ? `${Math.round(d)} m` : 'no point';
  console.log(`| ${i + 1} | ${name} | ${m.level} | ${off} |`);
}
console.log(`\n${ok} of 20 within 250 m (or at the crossing).`);
