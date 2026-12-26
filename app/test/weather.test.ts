/// <reference types="node" />
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { areaOf, compass, forecastUrl, nextHours, parseForecast, topGust, turn, windChange } from '../src/weather.ts';

const T0 = 1798092000; // seconds
/** An Open-Meteo answer: hours given as [dir, speed, gust]. */
export function raw(now: [number, number, number], hours: [number, number, number][]) {
  const time = hours.map((_, i) => T0 + (i + 1) * 3600);
  return {
    current: { time: T0 + 600, wind_direction_10m: now[0], wind_speed_10m: now[1], wind_gusts_10m: now[2], temperature_2m: 31.4, relative_humidity_2m: 17.6 },
    hourly: {
      time, wind_direction_10m: hours.map((h) => h[0]), wind_speed_10m: hours.map((h) => h[1]), wind_gusts_10m: hours.map((h) => h[2]),
      temperature_2m: hours.map(() => 30), relative_humidity_2m: hours.map(() => 20),
    },
  };
}
const area = { lat: -38.2, lon: 144.5 };

test('the job is rounded to about 10 km before it is sent', () => {
  assert.deepEqual(areaOf({ lat: -38.19406, lon: 144.47178 }), { lat: -38.2, lon: 144.5 });
  const u = forecastUrl({ lat: -38.19406, lon: 144.47178 });
  assert.match(u, /latitude=-38\.2&longitude=144\.5&/);
  assert.ok(!u.includes('19406') && !u.includes('47178'));
});

test('parse: now, hours, rounding; and errors', () => {
  const f = parseForecast(raw([315, 27.6, 44.2], [[315, 30, 50]]), area, 5);
  assert.ok(typeof f !== 'string');
  assert.deepEqual(f.now, { t: (T0 + 600) * 1000, speed: 28, gust: 44, dir: 315, temp: 31, rh: 18 });
  assert.equal(f.hours.length, 1);
  assert.equal(parseForecast({ error: true, reason: 'Daily API request limit exceeded.' }, area, 5), 'Daily API request limit exceeded.');
  assert.equal(typeof parseForecast({}, area, 5), 'string');
});

test('compass points and turns', () => {
  assert.equal(compass(0), 'N'); assert.equal(compass(359), 'N'); assert.equal(compass(225), 'SW'); assert.equal(compass(300), 'WNW');
  assert.equal(turn(350, 10), 20); assert.equal(turn(315, 225), 90);
});

test('a NW to SW change is found at the hour it arrives', () => {
  const f = parseForecast(raw([315, 30, 50], [[320, 35, 55], [310, 40, 60], [230, 35, 65], [225, 30, 55], [225, 25, 45]]), area, 0);
  assert.ok(typeof f !== 'string');
  const ch = windChange(f)!;
  assert.equal(ch.t, (T0 + 3 * 3600) * 1000);
  assert.equal(compass(ch.to), 'SW');
  assert.equal(ch.gust, 65);
  assert.equal(topGust(f)!.gust, 65);
  assert.equal(nextHours(f, 2).length, 2);
});

test('no change for a wobble, a one-hour blip, or light winds', () => {
  const wobble = parseForecast(raw([315, 30, 50], [[300, 30, 50], [340, 30, 50], [320, 30, 50]]), area, 0);
  const blip = parseForecast(raw([315, 30, 50], [[315, 30, 50], [200, 30, 50], [315, 30, 50]]), area, 0);
  const light = parseForecast(raw([90, 3, 6], [[270, 6, 9], [200, 4, 8], [180, 5, 8]]), area, 0);
  for (const f of [wobble, blip, light]) { assert.ok(typeof f !== 'string'); assert.equal(windChange(f), null); }
});
