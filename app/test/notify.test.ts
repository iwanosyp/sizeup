// Unit tests for B38 (active turn-by-turn directions notification) and B39 (deployment wind-change notification).
import assert from 'node:assert/strict';
import test from 'node:test';
import { directionsNotice, WIND_LEAD_MS, windChangeNotice } from '../src/notify.ts';
import type { Forecast, Hour } from '../src/weather.ts';

const hr = (t: number, speed: number, dir: number, gust: number | null = speed + 15): Hour => ({
  t, speed, gust, dir, temp: 26, rh: 25,
});

const prog = (over: Partial<{ arrived: boolean; offRoute: boolean; secsLeft: number; metresLeft: number }> = {}) => ({
  along: 0,
  at: { lat: -38.2, lon: 144.6 },
  bearing: 0,
  next: 0,
  toNext: 200,
  metresLeft: 6100,
  secsLeft: 480,
  arrived: false,
  offCount: 0,
  offSince: null,
  offRoute: false,
  ...over,
});

test('B38: directionsNotice returns destination, next turn and arrival time while driving', () => {
  const now = Date.UTC(2027, 0, 1, 5, 0, 0);
  const res = directionsNotice('12 High St, Drysdale', {
    lost: false,
    progress: prog(),
    step: { turn: 'left', street: 'High St', at: 200 },
  }, now);
  assert.ok(res);
  assert.equal(res.title, '12 High St, Drysdale');
  assert.match(res.body, /Turn left into High St/);
  assert.match(res.body, /Arrive about /);
});

test('B38: directionsNotice falls back to time and distance when GPS is lost, and returns null on arrival', () => {
  const now = Date.UTC(2027, 0, 1, 5, 0, 0);
  const lost = directionsNotice('Hydrant 1', {
    lost: true,
    progress: prog({ secsLeft: 300, metresLeft: 2400 }),
    step: null,
  }, now);
  assert.ok(lost);
  assert.equal(lost.title, 'Hydrant 1');
  assert.match(lost.body, /5 min, 2\.4 km/);

  const done = directionsNotice('Hydrant 1', {
    lost: false,
    progress: prog({ arrived: true, secsLeft: 0, metresLeft: 0 }),
    step: null,
  }, now);
  assert.equal(done, null);
});

test('B39: windChangeNotice schedules 30 minutes before the change window and fires immediately inside lead window', () => {
  const base = Date.UTC(2027, 0, 1, 4, 0, 0);
  // Now: 15:00 AEDT (04:00 UTC), NW 25 km/h. Change at 18:00 AEDT (07:00 UTC) -> window 17:00..18:00 (06:00..07:00 UTC).
  const forecast: Forecast = {
    area: { lat: -38.2, lon: 144.6 },
    fetchedAt: base,
    now: hr(base, 25, 315, 40),
    hours: [
      hr(base + 3600_000, 25, 320, 40),
      hr(base + 2 * 3600_000, 28, 310, 45),
      hr(base + 3 * 3600_000, 35, 225, 55), // SW swing >= 45 deg
      hr(base + 4 * 3600_000, 32, 220, 50),
    ],
  };

  // At base (04:00 UTC), window starts at 06:00 UTC -> lead time is 05:30 UTC (90 min away).
  const ahead = windChangeNotice(forecast, base);
  assert.ok(ahead);
  assert.equal(ahead.title, 'Wind change to SW');
  assert.equal(ahead.key, `${base + 3 * 3600_000}:SW`);
  assert.equal(ahead.delayMs, 2 * 3600_000 - WIND_LEAD_MS);
  assert.match(ahead.body, /35 km\/h, gusts 55 \(Open-Meteo\)\./);

  // At 05:40 UTC (20 min before window start), delayMs is 0 (fire now).
  const soon = windChangeNotice(forecast, base + 100 * 60_000);
  assert.ok(soon);
  assert.equal(soon.delayMs, 0);
  assert.equal(soon.key, ahead.key);

  // Once the window end (07:00 UTC) has passed, returns null.
  const past = windChangeNotice(forecast, base + 3 * 3600_000);
  assert.equal(past, null);
});
