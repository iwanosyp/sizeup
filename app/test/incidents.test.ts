// Fires near the route from CFA's feed (D19). Made-up incidents only.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { blockText, warn } from '../src/nav/way.ts';
import { FEED_STALE_MS, fetchIncidents, fireName, firesOn, type Incident, readFeed, incidentsIn, incidentWords, readAll, going, iconOf, large, incidentShapes, feedRead, incidentMore, incidentName, startOf } from '../src/incidents.ts';
import { offset, parseRoute, type Route } from '../src/nav/route.ts';

const r = parseRoute(JSON.parse(readFileSync(new URL('./routes.json', import.meta.url), 'utf8'))[13]) as Route;
const L = r.along[r.along.length - 1];
function at(m: number, side = 0) {
  const i = r.along.findIndex((v) => v >= m), a = r.points[i - 1], b = r.points[i], t = (m - r.along[i - 1]) / (r.along[i] - r.along[i - 1]);
  const [x, y] = offset(a, b), n = Math.hypot(x, y);
  return { lat: a.lat + t * (b.lat - a.lat) + (side * -x / n) / 110540, lon: a.lon + t * (b.lon - a.lon) + (side * y / n) / (111320 * Math.cos((a.lat * Math.PI) / 180)) };
}
const T = Date.UTC(2026, 11, 25, 3, 39);
const fire = (id: string, p: { lat: number; lon: number }, more: Partial<Incident> = {}): Incident => ({ id, type: 'GRASS', status: 'Under Control', size: 'SMALL', ...p, updated: T, ...more });
const row = (more: Record<string, unknown>) => ({ incidentNo: 1, incidentType: 'GRASS', incidentStatus: 'Going', incidentSize: 'SMALL', latitude: -38.2, longitude: 144.5, category1: 'Fire', category2: 'Bushfire', lastUpdatedDt: T, ...more });

test('the feed: fires only, not Safe, not false alarms, and nothing that does not read', () => {
  const got = readFeed({ results: [
    row({ incidentNo: 1 }), row({ incidentNo: 2, category1: 'Medical', incidentType: 'ASSIST OTHER AGENCY' }),
    row({ incidentNo: 3, incidentStatus: 'Safe' }), row({ incidentNo: 4, category2: 'False Alarm', incidentType: 'FALSE ALARM' }),
    row({ incidentNo: 5, latitude: 'x' }), row({ incidentNo: 6, incidentType: 'STRUCTURE', category2: 'Building' }),
    row({ incidentNo: 7, incidentType: 'WASHAWAY', category1: 'Accident / Rescue', category2: 'Washaway' }),
    row({ incidentNo: 8, incidentType: 'WASHAWAY', category1: 'Accident / Rescue', category2: 'Washaway', incidentStatus: 'Safe' }),
    row({ incidentNo: 9, incidentType: 'RESCUE', category1: 'Accident / Rescue', category2: 'Rescue' }),
  ] });
  assert.deepEqual(got.map((x) => [x.id, x.type]), [['1', 'GRASS'], ['6', 'STRUCTURE'], ['7', 'WASHAWAY']]);
  assert.deepEqual(readFeed(null), []);
  assert.deepEqual(readFeed({ results: 'no' }), []);
});

test('names: CFA\'s type said as a fire', () => {
  assert.deepEqual(['GRASS', 'NON STRUCTURE', 'STRUCTURE', 'CAR', 'PLANNED BURN', 'WASHAWAY'].map(fireName), ['Grass fire', 'Non-structure fire', 'Structure fire', 'Car fire', 'Planned burn', 'Washaway']);
});

test('a fire beside the route is flagged where the route passes it, with CFA\'s words; far ones and the job itself are not', () => {
  const feed = { fetched: T, items: [fire('a', at(L / 3, 400)), fire('b', at(L * 0.6, -900)), fire('c', at(L * 0.6, -2300), { size: 'LARGE' }), fire('d', at(L - 20, 30)), fire('e', at(L / 4, 10))] };
  const got = firesOn(r, feed, T + 60_000);
  assert.deepEqual(got.map((b) => blockText(b, 0).replace(/ in [\d.]+.k?m/, '')), ['Grass fire on the road', 'Grass fire, 400 m off the road', 'Grass fire, 900 m off the road']);
  assert.ok(Math.abs(got[1].at - L / 3) < 30);
  assert.equal(blockText(got[1], got[1].at), 'Grass fire 400 m off the road here'); // level with it: never "here" on its own
  assert.equal(blockText(got[1], got[1].at - 800), 'Grass fire in 800 m, 400 m off the road');
  assert.equal(warn(got.slice(1, 2), got[1].at - 800, 500, new Set()), 'Grass fire in 800 metres, 400 metres off the road.');
  assert.match(got[1].detail!, /^Under Control, updated (yesterday, |\d+ [A-Z][a-z]{2}( \d{4})?, )?\d\d:\d\d \(CFA\)$/);
  assert.equal(got[1].keep, undefined); // flagged, never kept off by itself
  assert.equal(got[1].off.length, 1);
});

test('D82: CFA says SMALL of big fires too, so a fire is flagged to 2 km whatever its size, a washaway to 500 m', () => {
  const p = at(L * 0.6, -900);
  for (const size of ['SMALL', 'LARGE', '']) assert.equal(firesOn(r, { fetched: T, items: [fire('a', p, { size })] }, T).length, 1, size);
  assert.equal(firesOn(r, { fetched: T, items: [fire('w', p, { type: 'WASHAWAY', kind: 'washaway' })] }, T).length, 0);
  assert.equal(incidentWords(fire('a', p), p, T).how, 'under control');
  assert.equal(incidentWords(fire('a', p, { size: 'LARGE' }), p, T).how, 'under control · large');
});

test('a feed read too long ago flags nothing', () => {
  const feed = { fetched: T, items: [fire('a', at(L / 3, 100))] };
  assert.equal(firesOn(r, feed, T + FEED_STALE_MS - 1).length, 1);
  assert.equal(firesOn(r, feed, T + FEED_STALE_MS + 1).length, 0);
  assert.equal(firesOn(r, null, T).length, 0);
});

test('reading the feed asks for the whole state and nothing else; no signal gives nothing', async () => {
  const asked: string[] = [];
  const ok = (async (u: string) => { asked.push(u); return { ok: true, json: async () => ({ results: [row({})] }) }; }) as unknown as typeof fetch;
  const got = await fetchIncidents(ok, 1000, () => T);
  assert.deepEqual(asked, ['https://data.emergency.vic.gov.au/Show?pageId=getIncidentJSON']);
  assert.equal(got!.items.length, 1);
  assert.equal(got!.fetched, T);
  const down = (async () => { throw new Error('offline'); }) as unknown as typeof fetch;
  assert.equal(await fetchIncidents(down, 1000), null);
});

test('the relayed feed (browser version) keeps the time the Worker read it', async () => {
  const body = { results: [{ incidentNo: 9, latitude: -38.2, longitude: 144.5, category1: 'Fire', incidentType: 'GRASS', incidentStatus: 'Going' }], sizeupFetched: T - 90_000 };
  const asked: string[] = [];
  const relay = (async (u: string) => { asked.push(u); return new Response(JSON.stringify(body)); }) as unknown as typeof fetch;
  const got = await fetchIncidents(relay, 1000, () => T, 'https://live.sizeup.au/incidents.json');
  assert.deepEqual(asked, ['https://live.sizeup.au/incidents.json']);
  assert.equal(got!.items.length, 1);
  assert.equal(got!.fetched, T - 90_000);
});

test('a washaway on the route is flagged like a fire, in CFA\'s words', () => {
  const got = firesOn(r, { fetched: T, items: [fire('w', at(L / 3, 20), { type: 'WASHAWAY', status: 'Responding' })] }, T);
  assert.deepEqual(got.map((b) => [b.text, b.say, b.keep]), [['Washaway on the road', 'Washaway on the road', undefined]]);
  assert.match(got[0].detail!, /^Responding, updated .* \(CFA\)$/);
});

test('the incidents map (D21): every incident but Safe and false alarms, each said with its road, distance, direction and time', () => {
  const all = readAll({ results: [
    row({ incidentNo: 1, name: 'BELLARINE HWY', incidentLocation: 'DRYSDALE', latitude: -38.2, longitude: 144.5 }),
    row({ incidentNo: 2, category1: 'Medical', category2: 'Medical', incidentType: 'ASSIST OTHER AGENCY', incidentStatus: 'Under Control' }),
    row({ incidentNo: 3, incidentStatus: 'Safe' }), row({ incidentNo: 4, category1: 'Other', category2: 'False Alarm', incidentType: 'FALSE ALARM' }),
    row({ incidentNo: 5, category1: 'Other', incidentType: 'OTHER', incidentStatus: 'Not Yet Under Control', incidentSize: '' }),
  ] });
  assert.deepEqual(all.map((x) => [x.id, x.kind]), [['1', 'fire'], ['2', 'other'], ['5', 'other']]);
  assert.deepEqual(readFeed({ results: [row({ incidentNo: 2, category1: 'Medical' })] }), []); // still only fires on the way
  const job = { lat: -38.2 + 4200 / 111_320 * Math.cos(Math.PI / 4), lon: 144.5 + 4200 / (111_320 * Math.cos((38.2 * Math.PI) / 180)) * Math.sin(Math.PI / 4) };
  const w = incidentWords(all[0], job, T);
  assert.equal(w.name, 'Grass fire');
  assert.equal(w.how, 'going');
  assert.match(w.where, /^Bellarine Hwy, Drysdale, 4\.2 km SW · updated \d\d:\d\d$/);
  assert.equal(incidentWords(all[1], job).name, 'Assist other agency');
  assert.equal(incidentWords(all[2], job).name, 'Other incident');
  assert.equal(incidentWords(all[2], job).how, 'not yet under control');
  assert.match(incidentWords({ ...all[0], lat: job.lat, lon: job.lon }, job).where, /, at the job · /);
});

test('the list under the map: only those in view, nearest the job first', () => {
  const job = { lat: -38.2, lon: 144.5 };
  const feed = { fetched: T, items: [fire('far', { lat: -38.3, lon: 144.5 }), fire('near', { lat: -38.21, lon: 144.5 }), fire('out', { lat: -36, lon: 146 })] };
  assert.deepEqual(incidentsIn(feed, job, [144, -38.5, 145, -38]).map((x) => x.id), ['near', 'far']);
  assert.deepEqual(incidentsIn(feed, job, null).map((x) => x.id), ['near', 'far', 'out']);
  assert.deepEqual(incidentsIn(null, job, null), []);
  // A medical call is on the map but never flagged on the way.
  assert.deepEqual(firesOn(r, { fetched: T, items: [fire('m', at(L / 3, 10), { kind: 'other' })] }, T), []);
});

test('D22: each CFA type gets its icon, a type Sizeup doesn\'t know falls back, and status and size set the look', () => {
  // The categories and types as CFA's feed gave them on 25 Dec 2026, with made-up places.
  const rows = [
    ['Fire', 'Bushfire', 'GRASS'], ['Fire', 'Building', 'STRUCTURE'], ['Fire', 'Other', 'OTHER'], ['Fire', 'Other', 'NON STRUCTURE'],
    ['Fire', 'Vehicle', 'CAR'], ['Fire', 'Other', 'SOMETHING NEW'], ['Other', 'Other', 'INCIDENT'], ['Other', 'Other', 'RESCUE'],
    ['Medical', 'Medical', 'ASSIST OTHER AGENCY'], ['Other', 'Washaway', 'WASHAWAY'], ['Other', 'Other', 'SOMETHING NEW'],
  ].map(([category1, category2, incidentType], n) => ({ category1, category2, incidentType, incidentStatus: 'Going', incidentSize: 'SMALL', latitude: -38 - n / 100, longitude: 144.5, incidentNo: n, lastUpdatedDt: 0 }));
  assert.deepEqual(readAll({ results: rows }).map(iconOf), ['fire', 'building', 'fire', 'fire', 'vehicle', 'fire', 'other', 'other', 'medical', 'washaway', 'other']);
  const i = readAll({ results: rows })[0];
  for (const [status, g] of [['Going', true], ['Responding', true], ['Not Yet Under Control', true], ['', true], ['Under Control', false], ['Contained', false]] as const) assert.equal(going({ ...i, status }), g, status);
  assert.equal(large({ ...i, size: 'LARGE' }), true);
  assert.equal(large({ ...i, size: 'SMALL' }), false);
});

test('D22: the map points: each with its image, large ones bigger, going ones on top; and how old the read is', () => {
  const base = { type: 'GRASS', status: 'Going', size: 'SMALL', lat: -38, lon: 144, updated: 0, kind: 'fire' as const };
  const feed = { fetched: 0, items: [{ ...base, id: 'a' }, { ...base, id: 'b', type: 'STRUCTURE', status: 'Contained', size: 'LARGE' }, { ...base, id: 'c', kind: 'other' as const, type: 'ASSIST OTHER AGENCY' }] };
  const p = incidentShapes(feed).features.map((f) => f.properties);
  assert.deepEqual(p, [
    { i: 0, image: 'incident-fire-going', size: 1, top: 1 },
    { i: 1, image: 'incident-building-held', size: 32 / 26, top: 0 },
    { i: 2, image: 'incident-medical-going', size: 1, top: 1 },
  ]);
  assert.deepEqual(incidentShapes(feed).features[0].geometry.coordinates, [144, -38]);
  assert.equal(incidentShapes(null).features.length, 0);
  // Every image a point can ask for is one the tool made.
  for (const g of ['fire', 'building', 'vehicle', 'medical', 'washaway', 'other']) for (const st of ['going', 'held']) for (const x of ['', '@2x', '@3x']) readFileSync(new URL(`../assets/incident/${g}-${st}${x}.png`, import.meta.url));
  const now = Date.UTC(2026, 11, 25, 3);
  assert.deepEqual(feedRead({ fetched: now - 2 * 60_000, items: [] }, now), { old: false, text: 'CFA · loaded 2 min ago' });
  assert.equal(feedRead({ fetched: now - 40 * 60_000, items: [] }, now).old, true);
  assert.match(feedRead({ fetched: now - 40 * 60_000, items: [] }, now).text, /^CFA · loaded \d\d:\d\d, 40 min ago\. It may be out of date\.$/);
});

test('an answer without its list is a failed read, not "no incidents" (R5)', async () => {
  for (const body of [{}, { results: null }, { error: 'busy' }, null]) {
    const f = (async () => ({ ok: true, json: async () => body })) as unknown as typeof fetch;
    assert.equal(await fetchIncidents(f, 1000, () => T), null);
  }
  const empty = (async () => ({ ok: true, json: async () => ({ results: [] }) })) as unknown as typeof fetch;
  assert.deepEqual((await fetchIncidents(empty, 1000, () => T))!.items, []);
});

test('D77: when it started, on the same clock as its update, and how many resources CFA has on it', () => {
  // 14:37 in Melbourne in summer is 03:37 UTC.
  const up = Date.UTC(2026, 11, 29, 3, 37);
  const x = { originDateTime: '29/12/2026 14:10:00', lastUpdateDateTime: '29/12/2026 14:37:00', lastUpdatedDt: up };
  assert.equal(startOf(x), Date.UTC(2026, 11, 29, 3, 10));
  assert.equal(startOf({ ...x, originDateTime: '' }), null);
  assert.equal(startOf({ ...x, lastUpdatedDt: undefined }), null);
  assert.equal(startOf({ ...x, originDateTime: '2026-12-29 14:10' }), null);
  const [i] = readAll({ results: [row({ ...x, resourceCount: 17, name: 'GLENELG HWY' })] });
  assert.equal(i.resources, 17);
  assert.equal(i.started, Date.UTC(2026, 11, 29, 3, 10));
  assert.match(incidentMore(i, up), /^Started \d\d:\d\d · 17 resources$/);
  assert.equal(incidentMore({ ...i, resources: 1, started: undefined }), '1 resource');
  assert.equal(incidentMore({ ...i, resources: 0, started: undefined }), '0 resources');
  const [none] = readAll({ results: [row({ resourceCount: 'x' })] });
  assert.equal(none.resources, undefined);
  assert.equal(incidentMore(none), '');
  assert.equal(incidentName(i), 'Grass fire, Glenelg Hwy');
});
