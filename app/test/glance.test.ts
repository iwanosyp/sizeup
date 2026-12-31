/// <reference types="node" />
// The Job page's glance rows (D24, docs/job-card.md): made-up jobs and data only.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { firesLine, firesNear, roadsLine, waterLine, wayLine, wayText, windLine } from '../src/glance.ts';
import type { Ranked } from '../src/water.ts';

const job = { lat: -38.2, lon: 144.5 };
const at = (east: number, north: number) => ({ lat: job.lat + north / 111320, lon: job.lon + east / (111320 * Math.cos((job.lat * Math.PI) / 180)) });
const w = (id: number, line: number, road: number | null, kind: Ranked['kind'] = 'hydrant'): Ranked =>
  ({ id, kind, ...at(0, line), verified: null, substance: null, line, bearing: 0, road: road === null ? null : { metres: road, seconds: 40 } });
const NOW = Date.UTC(2027, 0, 9, 4, 0);

test('water: the nearest by road and how many, unverified water only when it is switched on', () => {
  const r = { hydrants: [w(1, 30, 40), w(2, 100, 130), w(3, 110, 130)], mapped: [w(9, 220, null, 'tank')], by: 'road' as const, why: null };
  assert.deepEqual(waterLine(r, false, null, false), { big: '40 m by road, 1 min', small: '3 hydrants within 130 m' });
  assert.equal(waterLine(r, false, null, true).small, '3 hydrants within 130 m · tank 220 m, unverified');
  assert.equal(waterLine({ ...r, hydrants: [] }, false, null, false).big, 'No hydrant mapped within 30 km');
  // A count of mapped points near the job, when there are any within 500 m.
  assert.equal(waterLine({ ...r, within500: 6 }, false, null, true).small, '6 mapped hydrants within 500 m · tank 220 m, unverified');
  assert.equal(waterLine({ ...r, within500: 1 }, false, null, false).small, '1 mapped hydrant within 500 m');
  assert.equal(waterLine(null, true, null, false).big, 'Finding the nearest hydrants...');
  assert.equal(waterLine({ ...r, hydrants: [w(1, 300, null)], by: 'line' }, false, null, false).big, '300 m N, straight line');
});

test('roads: the access road, then what to know and closures, a closure in magenta', () => {
  const sum = { access: { name: 'High Street', text: 'High Street, sealed', metres: 10 }, notes: [{ key: 'a', text: 'Ford', metres: 900, warn: true }], gates: null } as never;
  const none = roadsLine(sum, [], NOW - 5 * 60_000, null, NOW);
  assert.equal(none.big, 'High Street, sealed');
  assert.equal(none.small, '1 to know within 2 km · None reported to DTP within 15 km, loaded 5 min ago. Council closures may be missing');
  assert.equal(none.stop, null);
  const shut = roadsLine(sum, [{ metres: 2100, impact: 'Changed conditions' } as never, { metres: 9000, impact: 'Road closed' } as never], NOW, null, NOW);
  assert.equal(shut.stop, '1 road closed, 1 hazard, nearest 2.1 km'); // as the map counts them
  assert.equal(roadsLine(null, null, null, 'Closures need signal', NOW).small, 'Closures need signal');
  // D81: planned works are counted apart and never make a stop, unless a bridge is closed.
  const works = { metres: 500, impact: 'Road closed', planned: true } as never;
  const only = roadsLine(sum, [works], NOW, null, NOW);
  assert.equal(only.stop, null);
  assert.match(only.small!, /1 planned works within 15 km, loaded just now\. Council closures may be missing$/);
  const both = roadsLine(sum, [works, { metres: 9000, impact: 'Road closed' } as never], NOW, null, NOW);
  assert.equal(both.stop, '1 road closed, nearest 9.0 km');
  assert.match(both.small!, /1 planned works$/);
  assert.equal(roadsLine(sum, [{ metres: 500, impact: 'Road closed', planned: true, bridge: true } as never], NOW, null, NOW).stop, '1 road closed, nearest 500 m');
});

test('conditions: wind now, temperature and age, a change in the next 6 hours in magenta', () => {
  const h = { t: NOW, speed: 35, gust: 52, dir: 315, temp: 31, rh: 22 };
  const f = { area: job, fetchedAt: NOW - 6 * 60_000, now: h, hours: [1, 2, 3, 4].map((i) => ({ ...h, t: NOW + i * 3600_000, dir: i > 2 ? 225 : 315, speed: i > 2 ? 40 : 35, gust: i > 2 ? 66 : 52 })) };
  const l = windLine(f, false, null, NOW);
  assert.equal(l.big, 'NW 35 km/h, gusts 52');
  assert.equal(l.small, '31°C, 22% · forecast 6 min ago');
  assert.match(l.stop!, /^Change between \d\d:\d\d and \d\d:\d\d, to SW 40, gusts 66$/);
  assert.match(windLine({ ...f, fetchedAt: NOW - 4 * 3600_000 }, false, null, NOW).small!, /forecast 4 h 0 min ago, old$/);
  assert.equal(windLine(null, false, 'No signal', NOW).big, 'No forecast yet');
});

test("fires nearby now: CFA's nearest within 5 km, then hotspots as estimates", () => {
  const inc = (id: string, north: number) => ({ id, type: 'GRASS', status: 'Going', size: 'SMALL', ...at(0, north), updated: NOW });
  const feed = { items: [inc('far', 9000), inc('b', 2100), inc('a', -800)], fetched: NOW - 4 * 60_000 };
  assert.deepEqual(firesNear(feed, job).map((i) => i.id), ['a', 'b']);
  const l = firesLine(feed, null, job, NOW);
  assert.match(l.big, /^Grass fire, 800 m S$/);
  assert.equal(l.small, '1 more within 5 km · Loading satellite hotspots');
  assert.equal(firesLine({ items: [], fetched: NOW }, null, job, NOW).big, 'No incidents within 5 km');
  assert.equal(firesLine(null, null, job, NOW).big, "Loading CFA's incidents");
});

test('until the first try ends a feed is loading; after a failed one it says so (U13)', () => {
  const l = firesLine(null, null, job, NOW, { fires: true, hotspots: true });
  assert.equal(l.big, "CFA's incidents couldn't load");
  assert.equal(l.small, "Satellite hotspots couldn't load");
  assert.equal(firesLine(null, { fetched: NOW - 24 * 3600_000, newest: null, items: [] }, job, NOW).small, 'Satellite hotspots out of date');
  assert.equal(roadsLine(null, null, null, null, NOW).big, 'Loading roads');
  assert.equal(roadsLine(null, null, null, null, NOW, 'No road data on the phone for this place.').big, 'No road data on the phone for this place.');
});

test('on the way: what stops the truck leads, then what it was kept off, then a crossing, and power lines last (U1, U2)', () => {
  const w = (text: string, o = {}) => ({ text, road: null, more: null, quiet: false, power: false, ...o });
  const pl = (n: number) => w(`66 kV power line crosses in ${n} km`, { quiet: true, power: true }), xing = w('Level crossing in 1 km', { quiet: true, road: 'Example Road' });
  assert.equal(wayLine([], [], false), null);
  assert.deepEqual(wayLine([pl(1), xing, w('Ford in 3 km', { road: 'Creek Road' }), w('Gate in 4 km')], [], true), { big: 'Ford in 3 km', small: 'Creek Road · One road in · 3 more' });
  assert.deepEqual(wayLine([pl(1), pl(2), xing], ['Route avoids: load limit 10 t'], false), { big: 'Route avoids: load limit 10 t', small: '1 more · 2 power lines cross the route' });
  assert.deepEqual(wayLine([pl(1), pl(2), xing], [], false), { big: 'Level crossing in 1 km', small: 'Example Road · 2 power lines cross the route' });
  assert.deepEqual(wayLine([pl(1), pl(2)], [], false), { big: '2 power lines cross the route', small: null });
  assert.deepEqual(wayLine([pl(1)], [], false), { big: '66 kV power line crosses in 1 km', small: null });
  assert.equal(wayText(w('Road closed in 500 m', { road: 'High Street', more: 'Too heavy for it.' })), 'Road closed in 500 m, High Street. Too heavy for it.');
});

test('an old read of CFA never says there are no incidents (R5)', () => {
  const l = firesLine({ items: [], fetched: NOW - 5 * 3600_000 }, null, job, NOW);
  assert.match(l.big, /^CFA's incidents loaded 5 h/);
  assert.doesNotMatch(l.big, /No incidents/);
});
