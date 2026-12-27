/// <reference types="node" />
// The Job page's glance rows (D24, docs/job-card.md): made-up jobs and data only.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { firesLine, firesNear, roadsLine, waterLine, windLine } from '../src/glance.ts';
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
  assert.equal(waterLine({ ...r, hydrants: [] }, false, null, false).big, 'No hydrants within 30 km');
  assert.equal(waterLine(null, true, null, false).big, 'Finding the nearest hydrants...');
  assert.equal(waterLine({ ...r, hydrants: [w(1, 300, null)], by: 'line' }, false, null, false).big, '300 m N, straight line');
});

test('roads: the access road, then what to know and closures, a closure in magenta', () => {
  const sum = { access: { name: 'High Street', text: 'High Street, sealed', metres: 10 }, notes: [{ key: 'a', text: 'Ford', metres: 900, warn: true }], gates: null } as never;
  const none = roadsLine(sum, [], NOW - 5 * 60_000, null, NOW);
  assert.equal(none.big, 'High Street, sealed');
  assert.equal(none.small, '1 to know within 2 km · No closures within 15 km, read 5 min ago');
  assert.equal(none.stop, null);
  const shut = roadsLine(sum, [{ metres: 2100, impact: 'Changed conditions' } as never, { metres: 9000, impact: 'Road closed' } as never], NOW, null, NOW);
  assert.equal(shut.stop, '1 closed, 1 hazard, nearest 2.1 km'); // as the map counts them
  assert.equal(roadsLine(null, null, null, 'Closures need signal', NOW).small, 'Closures need signal');
});

test('conditions: wind now, temperature and age, a change in the next 6 hours in magenta', () => {
  const h = { t: NOW, speed: 35, gust: 52, dir: 315, temp: 31, rh: 22 };
  const f = { area: job, fetchedAt: NOW - 6 * 60_000, now: h, hours: [1, 2, 3, 4].map((i) => ({ ...h, t: NOW + i * 3600_000, dir: i > 2 ? 225 : 315, speed: i > 2 ? 40 : 35, gust: i > 2 ? 66 : 52 })) };
  const l = windLine(f, false, null, NOW);
  assert.equal(l.big, 'NW 35, gusts 52');
  assert.equal(l.small, '31°C, 22% · forecast 6 min ago');
  assert.match(l.stop!, /^Change \d\d:\d\d to SW 40, gusts 66$/);
  assert.match(windLine({ ...f, fetchedAt: NOW - 4 * 3600_000 }, false, null, NOW).small!, /forecast 4 h 0 min ago, old$/);
  assert.equal(windLine(null, false, 'No signal', NOW).big, 'No forecast yet');
});

test("fires nearby now: CFA's nearest within 5 km, then hotspots as estimates", () => {
  const inc = (id: string, north: number) => ({ id, type: 'GRASS', status: 'Going', size: 'SMALL', ...at(0, north), updated: NOW });
  const feed = { items: [inc('far', 9000), inc('b', 2100), inc('a', -800)], fetched: NOW - 4 * 60_000 };
  assert.deepEqual(firesNear(feed, job).map((i) => i.id), ['a', 'b']);
  const l = firesLine(feed, null, job, NOW);
  assert.match(l.big, /^Grass fire, 800 m S$/);
  assert.equal(l.small, '1 more within 5 km · Hotspots not read');
  assert.equal(firesLine({ items: [], fetched: NOW }, null, job, NOW).big, 'No incidents within 5 km');
  assert.equal(firesLine(null, null, job, NOW).big, "CFA's incidents not read yet");
});
