// Closures, hazards, limits and fords as marks on the maps (N22, D46). Made-up places.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { fitView, toScreen } from '../src/mapView.ts';
import { closureMarks, countWords, joinMarks, limitMarks, markShapes, markWords, middle, reach, withRoute } from '../src/roadMarks.ts';
import type { Closure, Road, Spot } from '../src/roads.ts';
import { typical } from '../src/truck.ts';

const job = { lat: -38, lon: 144 }, now = new Date(2026, 6, 15, 12).getTime();
const KM = 1 / 110.54; // of latitude
const c = (id: string, km: number, more: Partial<Closure> = {}): Closure => ({ id, road: 'HIGH STREET', type: 'Hazard', subtype: 'Road Damage', status: 'Active', impact: 'Road closed', description: null, updated: '2026-07-15T10:05:00', at: [[144, -38 + km * KM]], ...more });
const line = (pts: [number, number][]) => { const b = new DataView(new ArrayBuffer(pts.length * 8)); let x = 0, y = 0; pts.forEach(([lon, lat], i) => { const X = Math.round(lon * 1e6), Y = Math.round(lat * 1e6); b.setInt32(i * 8, X - x, true); b.setInt32(i * 8 + 4, Y - y, true); x = X; y = Y; }); return new Uint8Array(b.buffer); };
const road = (id: number, km: number, more: Partial<Road> = {}): Road => ({ id, name: 'RIVER TRACK', class: 6, seal: 2, feature: 'road', close_md: null, open_md: null, load: null, height: null, line: line([[144, -38 + km * KM], [144.002, -38 + km * KM]]), ...more });
const spot = (id: number, km: number, more: Partial<Spot> = {}): Spot => ({ id, kind: 'bridge', name: 'RAIL STREET', height: 2.7, load: null, lon: 144, lat: -38 + km * KM, updated: '2019-01-01', ...more });

test('closed only when DTP says the road is closed; reopened and inactive ones are left out', () => {
  const m = closureMarks(job, [c('a', 1), c('b', 2, { impact: 'Lanes closed' }), c('d', 2, { impact: 'No Blockage' }), c('e', 1, { status: 'Reopened' }), c('f', 1, { status: 'Inactive' }), c('g', 40)], now);
  assert.deepEqual(m.map((x) => [x.id, x.kind, x.near]), [['ca', 'closed', true], ['cb', 'hazard', true], ['cd', 'hazard', true], ['cg', 'closed', false]]);
  assert.equal(countWords(m), '1 closed, 2 hazards');
  const w = markWords(m[0], false);
  assert.deepEqual([w.title, w.where], ['Road closed: road damage', 'High Street, 1.0 km from the job']);
  assert.match(w.source, /^DTP, updated /);
  assert.match(markWords(m[0], true).where, /On the route Sizeup is giving$/);
});

test('round the truck and round the view join as one list, and distances say what they are from (D47)', () => {
  const a = limitMarks(job, [], [spot(1, 1), spot(2, 1.5)], now, null, 'p'), b = limitMarks(job, [], [spot(2, 1.5), spot(3, 9)], now, null, 'p');
  assert.deepEqual(joinMarks(a, b).map((m) => m.id), ['p1h', 'p2h', 'p3h']);
  // Another district's pack can use the same number for something else: both show, and a tap can tell them apart.
  assert.deepEqual(joinMarks(a, limitMarks(job, [], [spot(1, 9)], now, null, 'q')).map((m) => m.id), ['p1h', 'p2h', 'p1hb']);
  assert.equal(markWords(a[0], false, 'the truck').where, 'Rail Street, 1.0 km from the truck');
  assert.equal(markWords({ ...a[0], metres: 10, road: null }, false, 'Staging').where, 'At Staging');
  assert.equal(markWords(a[0], false, null).where, 'Rail Street');
});

test('the mark sits half way along a closed length, and the length is drawn', () => {
  assert.deepEqual(middle([[144, -38], [144, -38.01], [144, -38.04]]).map((n) => Math.round(n * 1000) / 1000), [144, -38.02]);
  const [m] = closureMarks(job, [c('a', 0, { at: [[144, -38], [144, -38.02]] })], now);
  assert.deepEqual(markShapes([m]).features.map((f) => f.geometry.type), ['LineString', 'Point']);
});

test('limits: low heights, loads, fords and a track closed for the season, each once, with the truck', () => {
  const roads = [road(1, 1, { feature: 'ford' }), road(2, 1.5, { close_md: '06-01', open_md: '11-01' }), road(3, 1.5, { close_md: '11-01', open_md: '06-01', name: 'OPEN TRACK' }), road(4, 5, { load: 5 })];
  const spots = [spot(1, 0.5), spot(2, 0.55), spot(3, 1.9, { height: 5.2 }), spot(4, 0.1, { kind: 'gate', height: null })];
  const m = limitMarks(job, roads, spots, now, typical('heavy'), 'District 7 pack, 2026-12-01');
  assert.deepEqual(m.map((x) => [x.id, x.kind, x.label]), [['p1h', 'height', '2.7 m'], ['f1', 'ford', 'Ford'], ['s2', 'closed', ''], ['r4l', 'load', '5 t']]);
  assert.equal(m[0].detail, 'Too low for your truck (3.4 m)');
  assert.equal(m[0].source, 'Vicmap, record from 2019');
  assert.equal(m[1].source, 'Vicmap, District 7 pack, 2026-12-01');
  assert.equal(countWords(m), '1 closed, 1 limit, 1 ford'); // the 5 km one is drawn, not counted
});

test('limits on the route are added, but not gates, fires, closures or ones already there', () => {
  const near = limitMarks(job, [], [spot(1, 0.5)], now, null, null), off = [{ lon: 144.5, lat: -38 }];
  const b = (id: string, text: string) => ({ id, at: 100, text, say: text, road: 'FAR ROAD', off });
  const all = withRoute(job, near, [b('p1h', 'Height limit 2.7 m'), b('p9h', 'Height limit 3.1 m'), b('f7', 'Ford'), b('g3', 'Gate'), b('cx', 'Road closed'), b('fire-1', 'Fire')], null);
  assert.deepEqual(all.map((x) => [x.id, x.label]), [['p1h', '2.7 m'], ['p9h', '3.1 m'], ['f7', 'Ford']]);
});

test('Show all fits every counted mark and the job on the screen, clear of the boxes at the top', () => {
  const marks = closureMarks(job, [c('a', 9), c('b', -12, { at: [[144.1, -38.1], [146, -38.1]] }), c('far', 80)], now), size = { w: 390, h: 480 };
  const pts = reach(job, marks), v = fitView(pts, size, 110, 90);
  assert.ok(pts.every((p) => { const s = toScreen(v, size, p); return s.x >= 30 && s.x <= 360 && s.y >= 105 && s.y <= 395; }));
});

test('every kind has its image at each density', () => {
  for (const k of ['closed', 'hazard', 'height', 'load', 'ford']) for (const x of ['', '@2x', '@3x']) readFileSync(new URL(`../assets/road/${k}${x}.png`, import.meta.url));
});
