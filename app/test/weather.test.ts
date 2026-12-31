/// <reference types="node" />
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { airWords, areaOf, asOf, changeBetween, changeRange, changeWindow, compass, type Forecast, forecastUrl, gustWords, modelsUrl, nextHours, parseForecast, parseModels, rangeWords, topGust, turn, windChange } from '../src/weather.ts';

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
  assert.equal(parseForecast({ error: true, reason: 'Daily API request limit exceeded.' }, area, 5), "Couldn't load the forecast. Sizeup will try again soon.");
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

test('a change whose time has passed is not shown as coming, and the hours move on (R2)', () => {
  // North 20 now; south-west from the second hour.
  const f = parseForecast(raw([0, 20, 30], [[0, 20, 30], [225, 30, 45], [225, 30, 45], [225, 25, 40]]), area, T0 * 1000);
  assert.ok(typeof f !== 'string');
  assert.equal(windChange(f)!.t, (T0 + 2 * 3600) * 1000);
  assert.equal(asOf(f, T0 * 1000 + 30 * 60_000), f); // within the first hour: as fetched
  const later = asOf(f, (T0 + 2 * 3600 + 60) * 1000);
  assert.equal(later.now.dir, 225); // it has come
  assert.equal(windChange(later), null);
  assert.equal(nextHours(later)[0].t, (T0 + 3 * 3600) * 1000);
  assert.equal(later.fetchedAt, f.fetchedAt); // its age is still from when it was fetched
});

test('the wind change as a range across five models, said as a count (plan step 7)', () => {
  const H = 3600_000, t0 = Date.UTC(2026, 0, 27, 3); // made-up day
  // Each model: north-westerly, then south-westerly from its own hour.
  const model = (m: string, at: number | null) => ({ model: m, hours: Array.from({ length: 13 }, (_, i) => ({ t: t0 + i * H, speed: 30, dir: at !== null && i >= at ? 225 : 315 })) });
  const now = { t: t0, speed: 30, gust: 45, dir: 315, temp: 30, rh: 15 };
  const f = { area: { lat: -38, lon: 144.5 }, fetchedAt: t0, now, hours: [], models: [model('ecmwf_ifs025', 2), model('icon_seamless', 3), model('ukmo_seamless', 4), model('gfs_seamless', 3), model('gem_seamless', null)] };
  const r = changeRange(f)!;
  // The earliest starts the hour before (D88).
  assert.deepEqual({ ...r }, { show: 4, of: 5, first: t0 + 1 * H, last: t0 + 4 * H, to: 225 });
  const clock = (t: number) => `${(t - t0) / H}h`;
  assert.equal(rangeWords(r, clock), 'Wind change to SW between 1h and 4h. 4 of 5 forecasts show it, 1 doesn\'t.');
  assert.equal(rangeWords({ show: 0, of: 5, first: null, last: null, to: null }, clock), 'None of 5 forecasts shows a wind change in the next 12 hours.');
  assert.equal(rangeWords({ show: 5, of: 5, first: t0, last: t0 + H, to: 225 }, clock), 'Wind change to SW between 0h and 1h. 5 of 5 forecasts show it.');
  assert.equal(changeRange({ ...f, models: undefined }), null);
});

test('the models come from one answer, keyed by model, and a model with no wind is left out', () => {
  const time = [1, 2, 3, 4];
  const got = parseModels({ hourly: { time, wind_speed_10m_ecmwf_ifs025: [10, 12, 14, 16], wind_direction_10m_ecmwf_ifs025: [300, 300, 200, 200], wind_speed_10m_gem_seamless: [NaN, NaN, NaN, NaN], wind_direction_10m_gem_seamless: [1, 2, 3, 4] } })!;
  assert.deepEqual(got.map((m) => m.model), ['ecmwf_ifs025']);
  assert.deepEqual(got[0].hours[0], { t: 1000, speed: 10, dir: 300 });
  assert.equal(parseModels({ error: true, reason: 'no' }), null);
  assert.ok(modelsUrl({ lat: -38.123, lon: 144.567 }).includes('latitude=-38.1&longitude=144.6'));
});

test('a change is given from the hour before the first hour swung, never before now (D88)', () => {
  const H = 3600_000, t0 = Date.UTC(2026, 11, 29, 5, 10);
  const f = { area: { lat: -38, lon: 144.5 }, fetchedAt: t0, now: { t: t0, speed: 30, gust: 40, dir: 0, temp: 30, rh: 15 }, hours: [] };
  const c = { t: t0 + 3 * H, from: 0, to: 225, speed: 40, gust: 70 };
  assert.deepEqual(changeWindow(f, c, t0), [t0 + 2 * H, t0 + 3 * H]);
  assert.deepEqual(changeWindow(f, { ...c, t: t0 + 0.5 * H }, t0), [t0, t0 + 0.5 * H]);
  // By the clock, not the forecast's hour: at 20 to the hour, the window starts then (X11).
  assert.deepEqual(changeWindow(f, c, t0 + 2.7 * H), [t0 + 2.7 * H, t0 + 3 * H]);
  assert.deepEqual(changeWindow(f, c, t0 + 4 * H), [t0 + 3 * H, t0 + 3 * H]);
  assert.equal(changeBetween(f, c, (t) => `${(t - t0) / H}h`, t0), '2h and 3h');
});

test('a value the forecast leaves out is never shown as 0 (X10)', () => {
  const t = T0 + 600, hole = { wind_gusts_10m: null, temperature_2m: null, relative_humidity_2m: null };
  const list = (v: number | null) => [v, v, v], time = [T0, T0 + 3600, T0 + 7200];
  const raw = { current: { time: t, wind_speed_10m: 30, wind_direction_10m: 315, ...hole }, hourly: { time, wind_speed_10m: [30, null, 32], wind_direction_10m: list(315), wind_gusts_10m: list(null), temperature_2m: list(null), relative_humidity_2m: list(null) } };
  const f = parseForecast(raw, { lat: -38, lon: 144.5 }, t * 1000) as Forecast;
  assert.deepEqual([f.now.gust, f.now.temp, f.now.rh], [null, null, null]);
  assert.equal(f.hours.length, 2, 'an hour with no wind speed is left out, not calm');
  assert.equal(topGust(f), null);
  assert.equal(gustWords(null), '');
  assert.equal(airWords(f.now), '');
  assert.equal(airWords({ ...f.now, rh: 18 }), '18%');
  assert.equal(typeof parseForecast({ ...raw, current: { ...raw.current, wind_direction_10m: null } }, { lat: -38, lon: 144.5 }, t * 1000), 'string', 'no direction is not north');
});
