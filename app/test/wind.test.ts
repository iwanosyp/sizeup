// The wind on the maps (docs/directions-first.md, Wind; docs/pages-wind-map.md, W2).
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { metresPer } from '../src/mapView.ts';
import { boxAngle, CELL, flowOf, LIFE_MS, LIGHT, lookOf, MOST, paceOf, PACE, screenAngle, type Streak, streaks } from '../src/wind.ts';
import type { Forecast } from '../src/weather.ts';

const T = Date.UTC(2026, 11, 25, 3);
const f = (speed: number, dir: number, ageH = 0): Forecast => ({ area: { lat: -38, lon: 144.5 }, fetchedAt: T - ageH * 3600_000, now: { t: T, speed, gust: speed + 10, dir, temp: 30, rh: 20 }, hours: [] } as unknown as Forecast);
const job = { lat: -38.17, lon: 144.57 };
const norm = (a: number) => ((a % 360) + 360) % 360;
const perLon = 111_320 * Math.cos((job.lat * Math.PI) / 180);
const byId = (xs: Streak[]) => new Map(xs.map((x) => [x.id, x]));

test('the box and the map streaks point the same way on the screen, and the streaks move where the wind blows', () => {
  for (let dir = 0; dir < 360; dir += 45) for (let bearing = 0; bearing < 360; bearing += 45) {
    const fl = flowOf(f(30, dir), T, false)!;
    assert.equal(norm(boxAngle(dir, bearing) + 180), screenAngle(fl.to, bearing), `from ${dir}, map at ${bearing}`);
  }
  for (const dir of [0, 90, 225, 315]) {
    const to = flowOf(f(30, dir), T, false)!.to;
    const a = byId(streaks(job, job, 16, to, 300, 1000, PACE[1], true)), b = byId(streaks(job, job, 16, to, 300, 1200, PACE[1], true));
    let moved = 0;
    for (const [id, x] of a) {
      const y = b.get(id);
      if (!y || y.round !== x.round) continue;
      const e = (y.lon - x.lon) * perLon, n = (y.lat - x.lat) * 111_320;
      assert.ok(Math.abs(norm((Math.atan2(e, n) * 180) / Math.PI) - to) < 0.5 || Math.abs(norm((Math.atan2(e, n) * 180) / Math.PI) - to) > 359.5, `${id} from ${dir}`);
      moved++;
    }
    assert.ok(moved > 20);
  }
});

test('four speeds; light, missing, old and reduced-motion wind', () => {
  assert.deepEqual([5, 19, 20, 39, 40, 59, 60, 120].map(paceOf), [PACE[0], PACE[0], PACE[1], PACE[1], PACE[2], PACE[2], PACE[3], PACE[3]]);
  assert.equal(flowOf(f(LIGHT - 1, 300), T, false), null);
  assert.equal(flowOf(null, T, false), null);
  assert.equal(flowOf(f(30, 300, 3.5), T, false)!.moving, false);
  assert.equal(flowOf(f(30, 300, 2.5), T, false)!.moving, true);
  assert.equal(flowOf(f(30, 300), T, true)!.moving, false);
});

test('they never all start again at once: at every step only a few are new, and about as many show', () => {
  const seen: number[] = [];
  let prev = byId(streaks(job, job, 16, 135, 400, 0, PACE[2], true));
  for (let ms = 80; ms <= LIFE_MS * 3; ms += 80) {
    const now = streaks(job, job, 16, 135, 400, ms, PACE[2], true);
    const fresh = now.filter((x) => prev.get(x.id)?.round !== x.round && prev.has(x.id)).length;
    assert.ok(fresh < now.length * 0.1, `${fresh} of ${now.length} new at ${ms} ms`);
    seen.push(now.reduce((n, x) => n + x.a, 0));
    prev = byId(now);
  }
  const mean = seen.reduce((a, b) => a + b) / seen.length;
  assert.ok(seen.every((x) => Math.abs(x - mean) < mean * 0.12), `${Math.min(...seen)} to ${Math.max(...seen)}`);
});

test('a moved map has the same streaks in the same places, so none jump', () => {
  const a = byId(streaks(job, job, 15, 135, 400, 5000, PACE[1], true));
  const b = byId(streaks(job, { lat: job.lat + 0.002, lon: job.lon + 0.002 }, 15, 135, 400, 5000, PACE[1], true));
  let shared = 0;
  for (const [id, x] of a) { const y = b.get(id); if (y) { shared++; assert.deepEqual(y, x); } }
  assert.ok(shared > a.size / 3, `${shared} of ${a.size}`);
});

test('about one for every 39 by 39 points, covering the reach, and never more than the phone can draw', () => {
  const still = streaks(job, job, 16, 45, 400, 0, PACE[0], false);
  const want = (Math.PI * 400 * 400) / (CELL * CELL);
  assert.ok(still.length > want * 0.85 && still.length < want * 1.15, `${still.length} against ${want}`);
  const m = metresPer(job.lat, 16);
  const far = Math.max(...still.map((x) => Math.hypot((x.lat - job.lat) * 111_320, (x.lon - job.lon) * perLon) / m));
  assert.ok(far > 380 && far <= 400.5, `${far}`);
  assert.ok(streaks(job, job, 15, 45, 1800, 1000, PACE[3], true).length <= MOST * 1.1);
});

test('still (an old forecast, or reduce motion): every streak solid, and none move', () => {
  const a = streaks(job, job, 16, 45, 300, 0, PACE[1], false), b = streaks(job, job, 16, 45, 300, 9000, PACE[1], false);
  assert.ok(a.every((x) => x.a === 1));
  assert.deepEqual(a, b);
});

test('more and brighter arrows as the wind rises, yellow from 40, never closer than CELL (D55)', () => {
  const looks = [5, 19, 20, 39, 40, 59, 60, 90].map(lookOf);
  assert.deepEqual(looks.map((l) => l.cell), [120, 120, 80, 80, 60, 60, 50, 50]);
  assert.deepEqual(looks.map((l) => l.strong), [false, false, false, false, true, true, true, true]);
  for (let i = 1; i < looks.length; i++) assert.ok(looks[i].a >= looks[i - 1].a);
  assert.ok(looks.every((l) => l.cell >= CELL && l.a <= 1));
  const count = (kmh: number) => streaks(job, job, 16, 45, 400, 0, paceOf(kmh), false, lookOf(kmh).cell).length;
  assert.ok(count(10) < count(30) && count(30) < count(50) && count(50) < count(70));
  assert.ok(count(70) <= (Math.PI * 400 * 400) / (CELL * CELL) * 1.15);
  assert.equal(flowOf(null, 0, false), null);
});
