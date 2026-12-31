/// <reference types="node" />
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { areaWords, bearing, boxAround, byRoad, describe, dist, metresBetween, metresTo, nearest, type Ranked, roadOf, TIME_FACTOR, verifiedText, type WaterPoint, withRoads } from '../src/water.ts';

const job = { lat: -38.2, lon: 144.5 };
const at = (east: number, north: number) => ({ lat: job.lat + north / 111320, lon: job.lon + east / (111320 * Math.cos((job.lat * Math.PI) / 180)) });
const hyd = (id: number, east: number, north: number): WaterPoint => ({ id, kind: 'hydrant', ...at(east, north), verified: '2026-08-14', substance: '4' });

test('distances and bearings', () => {
  assert.ok(Math.abs(metresBetween(job, at(1000, 0)) - 1000) < 2);
  assert.ok(Math.abs(bearing(job, at(0, 500)) - 0) < 0.5);
  assert.ok(Math.abs(bearing(job, at(500, 0)) - 90) < 0.5);
  assert.ok(Math.abs(bearing(job, at(-500, -500)) - 225) < 0.5);
  const [x0, y0, x1, y1] = boxAround(job, 1000);
  assert.ok(x0 < 144.5e6 && x1 > 144.5e6 && y0 < -38.2e6 && y1 > -38.2e6);
  assert.ok(Math.abs((y1 - y0) / 1e6 * 111320 - 2000) < 2);
});

test('nearest in a straight line first', () => {
  const r = nearest(job, [hyd(1, 300, 0), hyd(2, 100, 0), hyd(3, 0, 200)], 2);
  assert.deepEqual(r.map((w) => w.id), [2, 3]);
  assert.equal(r[0].road, null);
});

test('routing answers put on the right points, times x1.25, unreachable last', () => {
  const c = nearest(job, [hyd(1, 100, 0), hyd(2, 200, 0), hyd(3, 300, 0)], 3);
  // Valhalla 3.9 nests rows; 1 (nearest in a line) is across a creek: 2.4 km by road.
  const answer = JSON.stringify({ sources_to_targets: [[
    { to_index: 0, time: 240, distance: 2.4 }, { to_index: 1, time: 30, distance: 0.25 }, { to_index: 2, time: null, distance: null },
  ]] });
  const r = byRoad(withRoads(c, answer));
  assert.deepEqual(r.map((w) => w.id), [2, 1, 3]);
  assert.equal(r[0].road!.metres, 250);
  assert.ok(Math.abs(r[0].road!.seconds - 30 * TIME_FACTOR) < 1e-9);
  assert.equal(r[2].road, null);
  // The flat form some versions send.
  const flat = withRoads(c, JSON.stringify({ sources_to_targets: [{ to_index: 1, time: 30, distance: 0.25 }] }));
  assert.equal(flat[1].road!.metres, 250);
});

test('the words on the card', () => {
  assert.equal(dist(42), '40 m'); assert.equal(dist(4), '10 m'); assert.equal(dist(1440), '1.4 km'); assert.equal(dist(12400), '12 km');
  const w: Ranked = { ...hyd(1, 0, 600), line: 600, bearing: 45, road: { metres: 1240, seconds: 170 } };
  assert.equal(describe(w), '1.2 km by road, 3 min · 600 m NE in a straight line');
  assert.equal(describe({ ...w, road: null }), '600 m NE in a straight line');
  assert.equal(verifiedText('2026-08-14'), 'Listed by the water corporation, checked Aug 2026');
  assert.equal(verifiedText(null), null);
});

test('one distance everywhere: by road unless that is shorter than the straight line; near-equal times put the nearer first', () => {
  const w = (id: number, line: number, metres: number, seconds: number): Ranked => ({ ...hyd(id, 0, line), line, bearing: 135, road: { metres, seconds } });
  const paddock = w(1, 50, 40, 5);
  assert.equal(roadOf(paddock), null);
  assert.equal(describe(paddock), '50 m SE in a straight line');
  assert.equal(metresTo(w(2, 60, 80, 12)), 80);
  // Real drive times at one corner: 80 m came before 50 m, by a second or two.
  assert.deepEqual(byRoad([w(2, 60, 80, 11), w(3, 30, 50, 14), w(4, 100, 300, 31)]).map((x) => x.id), [3, 2, 4]);
  assert.deepEqual(byRoad([w(5, 100, 900, 60), w(6, 800, 1000, 45)]).map((x) => x.id), [6, 5], 'a real difference in time still decides');
});

test('an outlined dam says its mapped area, a point dam says nothing (D84)', () => {
  const d: WaterPoint = { id: 1, kind: 'dam', lat: -38.2, lon: 144.5, verified: null, substance: null };
  assert.equal(areaWords(d), null);
  assert.equal(areaWords({ ...d, area: 6040 }), 'mapped area about 6,000 m²');
  assert.equal(areaWords({ ...d, area: 51453, name: 'BLUE LAKE' }), 'Blue Lake, mapped area about 5.1 ha');
  assert.equal(areaWords({ ...d, area: 40 }), 'mapped area about 100 m²');
});
