// Plan step 2's check: the one fire, one row rule over days of the Worker's fire log.
//   node tools/fire-join-check.mjs 2026-12-30 2026-12-31 ...
// For each read in each day's log it joins CFA's and DEECA's fires (and burn areas, by their box),
// then prints each pair joined, and each near miss: a CFA and DEECA fire within 5 km and 2 hours
// that did not join. Look at both by eye before FIRE_JOIN goes on.
import { joinFires } from '../src/fireJoin.ts';
import { metresBetween } from '../src/water.ts';

const days = process.argv.slice(2);
if (!days.length) { console.error('usage: node tools/fire-join-check.mjs YYYY-MM-DD ...'); process.exit(1); }
const joined = new Map(), near = new Map();
let reads = 0;
let areas = [];
for (const day of days) {
  const res = await fetch(`https://live.sizeup.au/fire-log/${day}.json`);
  if (!res.ok) { console.error(`${day}: HTTP ${res.status}`); continue; }
  for (const s of await res.json()) {
    reads++;
    if (s.areas) areas = s.areas.map((a) => { const [x0, y0, x1, y1] = a.box; return { id: a.id, name: a.name, mapped: 0, parts: [[[[x0, y0], [x1, y0], [x1, y1], [x0, y1], [x0, y0]]]] }; });
    const t = (v) => (v ? Date.parse(v) : null);
    const cfa = s.fires.filter((f) => f.org === 'VIC/CFA').map((f) => ({ id: f.id, type: f.kind, status: f.status, size: '', lat: f.lat, lon: f.lon, updated: t(f.updated) ?? s.t, started: t(f.created), resources: f.resources ?? undefined }));
    const deeca = s.fires.filter((f) => f.org === 'VIC/DEECA').map((f) => ({ id: f.id, name: f.title ?? '', status: f.status, resources: f.resources, ha: f.size == null ? null : Number(f.size), lat: f.lat, lon: f.lon, started: t(f.created), updated: t(f.updated) }));
    for (const r of joinFires(cfa, deeca, areas)) if (r.cfa && r.deeca) joined.set(`${r.cfa.id}+${r.deeca.id}`, `CFA ${r.cfa.id} ${r.cfa.type} + DEECA ${r.deeca.id} ${r.deeca.name}: ${Math.round(metresBetween(r.cfa, r.deeca))} m, ${Math.round(Math.abs(r.cfa.started - r.deeca.started) / 60000)} min`);
    for (const c of cfa) for (const d of deeca) {
      const m = metresBetween(c, d), dt = c.started && d.started ? Math.abs(c.started - d.started) : Infinity;
      if (m <= 5000 && dt <= 2 * 3600_000 && !joined.has(`${c.id}+${d.id}`)) near.set(`${c.id}+${d.id}`, `CFA ${c.id} ${c.type} / DEECA ${d.id} ${d.name}: ${Math.round(m)} m, ${Math.round(dt / 60000)} min`);
    }
  }
}
console.log(`${reads} reads over ${days.length} day(s)\nJoined (${joined.size}):`);
for (const v of joined.values()) console.log('  ' + v);
console.log(`Near misses, not joined (${[...near.keys()].filter((k) => !joined.has(k)).length}):`);
for (const [k, v] of near) if (!joined.has(k)) console.log('  ' + v);
