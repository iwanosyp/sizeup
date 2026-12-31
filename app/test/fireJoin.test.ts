/// <reference types="node" />
// One fire, one row (plan step 2), on made-up feeds.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { joinFires, metresToFire, plain, rowParts } from '../src/fireJoin.ts';
import type { Incident } from '../src/incidents.ts';
import type { BurnArea, DeecaFire } from '../src/warnings.ts';

const T = Date.UTC(2026, 11, 29, 3, 30);
const cfa = (id: string, lat: number, lon: number, started: number, over: Partial<Incident> = {}): Incident =>
  ({ id, type: 'GRASS', status: 'Going', size: 'SMALL', lat, lon, updated: started + 600_000, started, resources: 2, ...over });
const deeca = (id: string, lat: number, lon: number, started: number, over: Partial<DeecaFire> = {}): DeecaFire =>
  ({ id, name: 'Exampleton - Blue Gum Track', status: 'Going', resources: 9, ha: 12, lat, lon, started, updated: started + 900_000, ...over });
const square = (lat: number, lon: number, d: number, name: string): BurnArea =>
  ({ id: 'a1', name, mapped: T, parts: [[[[lon - d, lat - d], [lon + d, lat - d], [lon + d, lat + d], [lon - d, lat + d], [lon - d, lat - d]]]] });

test('a CFA fire and a DEECA fire 20 m and 3 minutes apart are one row, with both counts kept apart', () => {
  const rows = joinFires([cfa('c1', -38.1, 141.4, T)], [deeca('d1', -38.1002, 141.4, T + 180_000)], []);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].cfa?.id, 'c1');
  assert.equal(rows[0].deeca?.id, 'd1');
  const words = rowParts(rows[0], (t) => new Date(t).toISOString().slice(11, 16));
  assert.deepEqual(words, ['CFA: Going, 2 resources, 03:40', 'DEECA: Going, 12 ha, 9 resources, 03:48']);
});

test('two fires started four minutes apart but 6.7 km apart stay two rows', () => {
  const rows = joinFires([cfa('c1', -38.1, 141.4, T)], [deeca('d1', -38.1, 141.4 + 0.0767, T + 240_000)], []);
  assert.equal(rows.length, 2);
  assert.ok(rows.every((r) => !(r.cfa && r.deeca)));
});

test('close in place but started an hour apart, or not a fire, stays apart', () => {
  assert.equal(joinFires([cfa('c1', -38.1, 141.4, T)], [deeca('d1', -38.1, 141.4, T + 3600_000)], []).length, 2);
  assert.equal(joinFires([cfa('c1', -38.1, 141.4, T, { kind: 'washaway' })], [deeca('d1', -38.1, 141.4, T)], []).length, 1);
});

test('a DEECA fire that fits two CFA fires joins neither: unsure is two rows', () => {
  const rows = joinFires([cfa('c1', -38.1, 141.4, T), cfa('c2', -38.1005, 141.4, T + 60_000)], [deeca('d1', -38.1002, 141.4, T)], []);
  assert.equal(rows.length, 3);
  assert.ok(rows.every((r) => !(r.cfa && r.deeca)));
});

test('a burn area joins the fire inside it, or one with the same road within 3 km, and the route is measured to its edge', () => {
  const area = square(-38.1, 141.4, 0.01, 'Somewhere Else - Nowhere Rd');
  const [row] = joinFires([cfa('c1', -38.1, 141.4, T)], [], [area]);
  assert.equal(row.area?.id, 'a1');
  // 0.01 degrees north of the middle is the edge: about 1.1 km from the point, 0 to the area.
  assert.ok(metresToFire({ lat: -38.09, lon: 141.4 }, row) < 5);
  const named = square(-38.12, 141.4, 0.002, 'Exampleton - Blue Gum Tk');
  assert.equal(joinFires([], [deeca('d1', -38.1, 141.4, T)], [named])[0].area?.id, 'a1');
  const far = square(-38.2, 141.4, 0.002, 'Exampleton - Blue Gum Tk');
  assert.equal(joinFires([], [deeca('d1', -38.1, 141.4, T)], [far])[0].area, null);
});

test('road names are compared plainly', () => {
  assert.equal(plain('SINCLAIR SETTLEMENT ROAD'), plain('Sinclair Settlement Rd'));
});
