// Satellite hotspots from DEA Hotspots (D20). Made-up hotspots only.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import { age, feedState, fetchHotspots, type HotspotFeed, hotspotShapes, hotspotsOn, hotspotWords, LIST_URL, nearJob, NEWEST_URL, readHotspots, satelliteName, within } from '../src/hotspots.ts';
import { offset, parseRoute, type Route } from '../src/nav/route.ts';

const T = Date.UTC(2026, 11, 25, 4, 0);
const H = 3600_000;
const iso = (ms: number) => new Date(ms).toISOString();
const row = (lat: number, lon: number, seen: number, more: Record<string, unknown> = {}) => ({ type: 'Feature', geometry: null, properties: { latitude: lat, longitude: lon, satellite: 'HIMAWARI-9', start_dt: iso(seen), accuracy: '± 2km', ...more } });
const job = { lat: -38.19, lon: 144.47 };

test('the requests: the same box around Victoria for every job, the last 12 hours, only the fields used', () => {
  assert.match(LIST_URL, /^https:\/\/hotspots\.dea\.ga\.gov\.au\/geoserver\/wfs\?/);
  const q = decodeURIComponent(LIST_URL);
  assert.match(q, /hours_since_hotspot < 12 AND latitude BETWEEN -39\.3 AND -33\.8 AND longitude BETWEEN 140\.8 AND 150\.1/);
  assert.match(q, /propertyName=latitude,longitude,satellite,start_dt,accuracy/);
  assert.match(q, /count=5000/);
  assert.match(NEWEST_URL, /count=1&propertyName=load_dt&sortBy=load_dt\+D$/);
});

test('reading: only hotspots with a place and a time in the last 12 hours', () => {
  const got = readHotspots({ features: [row(-38.2, 144.5, T - H), row(-38.2, 144.5, T - 13 * H), row(Number.NaN, 144.5, T), row(-38.2, 144.5, T, { start_dt: 'not a time' }), { properties: null }] }, T);
  assert.equal(got.length, 1);
  assert.deepEqual(got[0], { lat: -38.2, lon: 144.5, satellite: 'HIMAWARI-9', seen: T - H, accuracy: '± 2km' });
  assert.deepEqual(readHotspots(null, T), []);
});

test('words: the satellite, how close, how old', () => {
  assert.deepEqual(['HIMAWARI-9', 'NOAA 21', 'NOAA 20', 'AQUA'].map(satelliteName), ['Himawari-9', 'NOAA-21', 'NOAA-20', 'Aqua']);
  assert.equal(within('± 2km'), 'within about 2 km');
  assert.equal(within('± 0.375km'), 'within about 400 m');
  assert.equal(within('?'), 'position not known');
  assert.equal(age(40 * 60_000), '40 min ago');
  assert.equal(age(190 * 60_000), '3 h 10 min ago');
  assert.equal(age(120 * 60_000), '2 h ago');
});

test('a feed that has stopped, or a read that is too old, shows nothing', () => {
  const f: HotspotFeed = { fetched: T, newest: T - 5 * 60_000, items: [{ lat: -38.2, lon: 144.5, satellite: 'HIMAWARI-9', seen: T - H, accuracy: '± 2km' }] };
  assert.equal(feedState(f, T), 'ok');
  assert.equal(hotspotShapes(f, T).features.length, 1);
  assert.equal(feedState({ ...f, newest: T - 2 * H }, T), 'stopped');
  assert.equal(hotspotShapes({ ...f, newest: T - 2 * H }, T).features.length, 0);
  assert.equal(feedState(f, T + 31 * 60_000), 'old');
  assert.equal(feedState(null, T), 'none');
  assert.equal(feedState({ ...f, newest: null }, T), 'ok'); // the check couldn't be read: the list still can
});

test('on the map: solid under 3 hours old, an outline after', () => {
  const f: HotspotFeed = { fetched: T, newest: T, items: [{ lat: 1, lon: 2, satellite: 'x', seen: T - H, accuracy: '' }, { lat: 3, lon: 4, satellite: 'x', seen: T - 4 * H, accuracy: '' }] };
  assert.deepEqual(hotspotShapes(f, T).features.map((x) => [x.geometry.coordinates, x.properties.old]), [[[2, 1], false], [[4, 3], true]]);
});

test('near the job: how many within 5 km, and the nearest', () => {
  const at = (north: number) => ({ lat: job.lat + north / 110540, lon: job.lon, satellite: 'NOAA 21', seen: T - H, accuracy: '± 0.375km' });
  const f: HotspotFeed = { fetched: T, newest: T, items: [at(3000), at(800), at(9000)] };
  const n = nearJob(f, job, T);
  assert.equal(n.count, 2);
  assert.ok(Math.abs(n.nearest!.metres - 800) < 5);
  assert.deepEqual(nearJob({ ...f, items: [at(9000)] }, job, T), { count: 0, nearest: null });
});

test('reading the feed: two requests, neither about the job; no signal gives nothing', async () => {
  const asked: string[] = [];
  const ok = (async (u: string) => { asked.push(u); return { ok: true, json: async () => (u === NEWEST_URL ? { features: [{ properties: { load_dt: iso(T - 60_000) } }] } : { features: [row(-38.2, 144.5, T - H)] }) }; }) as unknown as typeof fetch;
  const got = await fetchHotspots(ok, 1000, () => T);
  assert.deepEqual(asked.sort(), [LIST_URL, NEWEST_URL].sort());
  assert.deepEqual([got!.items.length, got!.fetched, got!.newest], [1, T, T - 60_000]);
  const down = (async () => { throw new Error('offline'); }) as unknown as typeof fetch;
  assert.equal(await fetchHotspots(down, 1000), null);
});

const r = parseRoute(JSON.parse(readFileSync(new URL('./routes.json', import.meta.url), 'utf8'))[13]) as Route;
const L = r.along[r.along.length - 1];
function on(m: number, side = 0) {
  const i = r.along.findIndex((v) => v >= m), a = r.points[i - 1], b = r.points[i], t = (m - r.along[i - 1]) / (r.along[i] - r.along[i - 1]);
  const [x, y] = offset(a, b), n = Math.hypot(x, y);
  return { lat: a.lat + t * (b.lat - a.lat) + (side * -x / n) / 110540, lon: a.lon + t * (b.lon - a.lon) + (side * y / n) / (111320 * Math.cos((a.lat * Math.PI) / 180)) };
}
const spot = (p: { lat: number; lon: number }, minsAgo = 40, satellite = 'HIMAWARI-9') => ({ ...p, satellite, seen: T - minsAgo * 60_000, accuracy: '± 2km' });

test('step 2: hotspots near the route ahead are one warning a group, an estimate with the newest age, never kept off', () => {
  const f: HotspotFeed = { fetched: T, newest: T, items: [
    spot(on(L * 0.3, 600), 40), spot(on(L * 0.3 + 300, 700), 20, 'NOAA 21'), spot(on(L * 0.3 + 600, 650), 90), // one group
    spot(on(L * 0.6, 20), 10), // alone, at the road
    spot({ lat: r.points[0].lat - 0.2, lon: r.points[0].lon }), // 22 km away
    spot(on(L - 30, 40)), // the job itself
  ] };
  const got = hotspotsOn(r, f, T);
  assert.deepEqual(got.map((b) => b.text), ['Satellite hotspots 600 m off the road', 'Satellite hotspot at the road']);
  assert.equal(got[0].detail, 'Estimate. NOAA-21, 20 min ago');
  assert.equal(got[0].say, 'Satellite hotspots 600 metres off the road');
  assert.ok(Math.abs(got[0].at - L * 0.3) < 40);
  assert.equal(got[0].off.length, 3);
  assert.ok(got.every((b) => b.keep === undefined));
  assert.deepEqual(hotspotsOn(r, { ...f, newest: T - 2 * H }, T), []); // a feed that has stopped flags nothing
});

test('step 2: one tapped on the map, in words', () => {
  const w = hotspotWords({ lat: job.lat + 800 / 110540, lon: job.lon, satellite: 'NOAA 21', seen: T - 40 * 60_000, accuracy: '± 0.375km' }, job, T);
  assert.deepEqual(w, { title: 'Satellite hotspot', how: 'Estimate, within about 400 m. 800 m N of the job. NOAA-21, 40 min ago. DEA Hotspots, Geoscience Australia.' });
});
