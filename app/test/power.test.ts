import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { metresBetween, type Route } from '../src/nav/route.ts';
import { crossingsOn, readPower } from '../src/power.ts';

const routeOf = (pts: { lat: number; lon: number }[]): Route => {
  const along = [0];
  for (let i = 1; i < pts.length; i++) along.push(along[i - 1] + metresBetween(pts[i - 1], pts[i]));
  return { points: pts, along, secs: along.map(() => 0), depart: '', steps: [], length: along.at(-1)!, time: 0 };
};
// Made up: a road due east, and two lines across it, one twice (it zigzags within 300 m).
const power = readPower({ built: '2026-12-30', edited: '2026-04-14', source: 'test', lines: [
  [66, 'Exampleton to Testville', 1, [144.01, -38.01, 144.01, -37.99]],
  [220, '', 0, [144.03, -38.01, 144.03, -37.999, 144.0305, -38.001, 144.031, -37.99]],
  [500, 'Far away', 1, [146, -37, 146.1, -37.1]],
] });
const road = routeOf([{ lat: -38, lon: 144 }, { lat: -38, lon: 144.05 }]);

test('data points plan, step 11: each power line the route goes under, in order, quiet and once', () => {
  const b = crossingsOn(road, power);
  assert.deepEqual(b.map((x) => x.text), ['66 kV power line crosses', '220 kV power line crosses']);
  assert.ok(b.every((x) => x.quiet));
  assert.ok(Math.abs(b[0].at - 877) < 20, `${b[0].at}`); // 0.01 degrees east at 38 S
  assert.equal(b[0].detail, 'Exampleton to Testville');
  assert.equal(b[1].detail, undefined);
  assert.ok(b[0].at < b[1].at);
});

test('a route that runs beside a line and never under it has none', () => {
  assert.deepEqual(crossingsOn(routeOf([{ lat: -38.005, lon: 144.0 }, { lat: -38.005, lon: 144.005 }]), power), []);
  assert.deepEqual(crossingsOn(road, null), []);
});

test('the carried file: about 690 lines, 66 kV and up, in and round Victoria', () => {
  const p = readPower(JSON.parse(readFileSync(join(import.meta.dirname, '../assets/power.json'), 'utf8')));
  assert.ok(p.lines.length > 500, `${p.lines.length}`);
  assert.ok(p.lines.every((l) => l.kv >= 66));
  assert.ok(p.lines.every((l) => l.box[0] > 140 && l.box[2] < 151 && l.box[1] > -40 && l.box[3] < -33));
  assert.match(p.source, /Geoscience Australia/);
});
