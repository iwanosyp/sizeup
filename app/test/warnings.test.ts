// VicEmergency's warnings (`docs/warnings-spec.md` (not in the public copy)). A made-up feed shaped like the real one:
// never a saved copy of it (G5, and it holds a named person's email).
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Route } from '../src/nav/route.ts';
import {
  crossings, dayTime, edgeMetres, fromDisk, forDisk, inside, jobLine, KEEP_MS, listed, rank, readAt, readWarnings, readWords,
  nearLine, stateWords, warningShapes, warningsLine, type Warning,
} from '../src/warnings.ts';

const NOW = new Date(2026, 11, 29, 14, 12).getTime();
// A box about 2.2 km a side, near Inverleigh.
const box = (lon: number, lat: number, d = 0.01): [number, number][] => [[lon - d, lat - d], [lon + d, lat - d], [lon + d, lat + d], [lon - d, lat + d], [lon - d, lat - d]];
const L0 = 144.05, A0 = -38.1;

function feature(o: { id: string; level?: string; geometry?: unknown; updated?: string; action?: string | null; event?: string; feedType?: string }) {
  return {
    type: 'Feature',
    properties: {
      feedType: o.feedType ?? 'warning', id: o.id, category1: o.level ?? 'Watch and Act', category2: 'Fire', action: o.action === undefined ? 'Leave Now' : o.action,
      location: 'Madeup, Nowhere', created: '2026-12-29T13:00:00+11:00', updated: o.updated ?? '2026-12-29T14:05:00+11:00',
      text: 'WATCH AND ACT - GRASS FIRE - Leave Now\nMade-up words for a test.', webBody: '<div>not read</div>',
      cap: { event: o.event ?? 'Grass Fire', contact: 'someone@example.invalid' },
    },
    geometry: o.geometry ?? { type: 'GeometryCollection', geometries: [{ type: 'Point', coordinates: [L0, A0] }, { type: 'Polygon', coordinates: [box(L0, A0)] }] },
  };
}
const feed = (...features: unknown[]) => readWarnings({ type: 'FeatureCollection', properties: { lastUpdated: '2026-12-29T03:12:00Z' }, features }, NOW)!;
const one = (f = feed(feature({ id: '1' }))) => f.items[0];

test('reads a warning: level, what, the action line, places, time, the full wording and its area', () => {
  const w = one();
  assert.equal(w.level, 'Watch and Act');
  assert.equal(w.what, 'Grass Fire');
  assert.equal(w.action, 'Leave Now');
  assert.equal(w.places, 'Madeup, Nowhere');
  assert.equal(w.updated, Date.parse('2026-12-29T14:05:00+11:00'));
  assert.match(w.text, /^WATCH AND ACT/);
  assert.equal(w.parts.length, 1);
  assert.deepEqual(w.at, { lat: A0, lon: L0 });
});

test('the named contact in cap is never read, nor the HTML', () => {
  const s = JSON.stringify(feed(feature({ id: '1' })));
  assert.ok(!s.includes('example.invalid'));
  assert.ok(!s.includes('<div>'));
});

test('only warnings are taken: incidents and the rest are left to their own feeds', () => {
  assert.equal(feed(feature({ id: '1' }), feature({ id: '2', feedType: 'incident' }), feature({ id: '3', feedType: 'burn-area' })).items.length, 1);
});

test('an answer without its features list is a failed read, not "no warnings"', () => {
  assert.equal(readWarnings({ type: 'FeatureCollection' }, NOW), null);
  assert.equal(readWarnings(null, NOW), null);
  assert.equal(readWarnings({ features: [] }, NOW)!.items.length, 0);
});

test('a warning that cannot be read is counted, never dropped in silence', () => {
  const f = feed(feature({ id: '1' }), { properties: { feedType: 'warning', id: '9', category1: 'Advice', updated: 'not a time' } });
  assert.equal(f.items.length, 1);
  assert.equal(f.unreadable, 1);
});

test('a warning with no area still reads, with no parts', () => {
  const w = one(feed(feature({ id: '1', geometry: { type: 'Point', coordinates: [L0, A0] } })));
  assert.equal(w.parts.length, 0);
  assert.equal(inside({ lat: A0, lon: L0 }, w), false);
  assert.equal(jobLine({ items: [w], unreadable: 0, fetched: NOW, feedTime: null }, { lat: A0, lon: L0 }), null);
});

test('inside, outside, in a hole, and in the second of two parts', () => {
  const holed = one(feed(feature({ id: '1', geometry: { type: 'Polygon', coordinates: [box(L0, A0, 0.02), box(L0, A0, 0.005)] } })));
  assert.equal(inside({ lat: A0 + 0.015, lon: L0 }, holed), true);
  assert.equal(inside({ lat: A0, lon: L0 }, holed), false, 'in the hole');
  assert.equal(inside({ lat: A0 + 0.05, lon: L0 }, holed), false);
  const two = one(feed(feature({ id: '1', geometry: { type: 'MultiPolygon', coordinates: [[box(L0, A0)], [box(L0 + 0.1, A0)]] } })));
  assert.equal(inside({ lat: A0, lon: L0 + 0.1 }, two), true);
});

test('nearest edge in metres, from outside and from inside', () => {
  const w = one();
  // 0.01° of latitude is about 1105 m: the box's north edge is that far from its middle.
  assert.ok(Math.abs(edgeMetres({ lat: A0, lon: L0 }, w) - 870) < 30, 'the east and west edges are nearer, at this latitude');
  assert.ok(Math.abs(edgeMetres({ lat: A0 + 0.02, lon: L0 }, w) - 1105) < 10);
});

test('the job line: inside, on the edge, not inside, and two areas', () => {
  const f = feed(feature({ id: '1' }));
  assert.equal(jobLine(f, { lat: A0, lon: L0 })!.text, 'Job is inside a Watch and Act area');
  assert.equal(jobLine(f, { lat: A0 + 0.0105, lon: L0 })!.text, 'Job is on the edge of a Watch and Act area');
  assert.equal(jobLine(f, { lat: A0 + 0.02, lon: L0 }), null, 'Sizeup never says a job is outside the warnings');
  assert.equal(jobLine(f, null), null, 'no exact point yet');
  const both = feed(feature({ id: '1' }), feature({ id: '2', level: 'Emergency Warning', geometry: { type: 'Polygon', coordinates: [box(L0, A0, 0.005)] } }));
  const l = jobLine(both, { lat: A0, lon: L0 })!;
  assert.equal(l.text, 'Job is inside an Emergency Warning area and 1 more');
  assert.equal(l.warning.id, '2');
});

test('a Community Update gives no job line and no area until picked', () => {
  const f = feed(feature({ id: '1', level: 'Community Update' }));
  assert.equal(jobLine(f, { lat: A0, lon: L0 }), null);
  assert.equal(warningShapes(f, null).areas.features.length, 0);
  assert.equal(warningShapes(f, '1').areas.features.length, 1);
});

test('levels sort highest first, and one Sizeup does not know sorts just under Emergency Warning', () => {
  const order = ['Advice', 'Community Update', 'Watch and Act', 'Something New', 'Emergency Warning'].sort((a, b) => rank(a) - rank(b));
  assert.deepEqual(order, ['Emergency Warning', 'Something New', 'Watch and Act', 'Advice', 'Community Update']);
});

test('the list: within 30 km, inside first then nearest edge; All Victoria, highest first then nearest', () => {
  const f = feed(
    feature({ id: 'far', level: 'Emergency Warning', geometry: { type: 'Polygon', coordinates: [box(L0 + 1, A0)] } }), // about 87 km east
    feature({ id: 'near', level: 'Advice', geometry: { type: 'Polygon', coordinates: [box(L0 + 0.1, A0)] } }),
    feature({ id: 'here', level: 'Advice' }),
    feature({ id: 'mid', level: 'Watch and Act', geometry: { type: 'Polygon', coordinates: [box(L0 + 0.2, A0)] } }),
  );
  const job = { lat: A0, lon: L0 };
  assert.deepEqual(listed(f, job, false).map((w) => w.id), ['here', 'near', 'mid']);
  assert.deepEqual(listed(f, job, true).map((w) => w.id), ['far', 'mid', 'here', 'near']);
  assert.equal(listed(f, job, false)[0].in, true);
});

test('the read time is the older of Sizeup\'s read and the feed\'s own, so a stopped feed shows its true age', () => {
  const f = feed(feature({ id: '1' }));
  assert.equal(readAt(f), Date.parse('2026-12-29T03:12:00Z'));
  assert.equal(readAt({ ...f, feedTime: null }), NOW);
  assert.equal(readWords({ ...f, feedTime: NOW - 5 * 60_000 }, NOW), 'loaded 14:07');
  assert.equal(readWords({ ...f, feedTime: NOW - 52 * 60_000 }, NOW), 'loaded 52 min ago');
});

test('the states: reading, none near, old with none, and no read at all', () => {
  const f = { items: [], unreadable: 0, fetched: NOW, feedTime: null };
  assert.equal(stateWords(null, true, [], NOW).line, 'Loading VicEmergency...');
  assert.equal(stateWords(null, false, [], NOW).line, "Couldn't load warnings. There may be some Sizeup isn't showing.");
  assert.equal(stateWords(null, false, [], NOW).none, true);
  assert.equal(stateWords(f, false, [], NOW).line, 'No warnings loaded within 30 km.');
  assert.equal(stateWords({ ...f, feedTime: NOW - 52 * 60_000 }, false, [], NOW).line, 'No warnings within 30 km when they were loaded, 52 min ago.');
});

test('a warning shows its day once it is not today\'s', () => {
  assert.equal(dayTime(new Date(2026, 11, 29, 9, 3).getTime(), NOW), '09:03');
  assert.equal(dayTime(new Date(2026, 11, 28, 18, 13).getTime(), NOW), 'yesterday 18:13');
  assert.equal(dayTime(new Date(2026, 11, 20, 18, 13).getTime(), NOW), '20 Dec 18:13');
});

// A straight route from 5 km west of the box to its far side, a point every 100 m.
function routeWest(fromInside = false): Route {
  const points = [], along = [];
  const start = fromInside ? L0 : L0 - 0.057;
  for (let i = 0; i <= 70; i++) { points.push({ lat: A0, lon: start + i * 0.00114 }); along.push(i * 100); }
  return { points, along } as unknown as Route;
}

test('on the way: where the route crosses into an area, never for one it starts inside', () => {
  const f = feed(feature({ id: '1' }));
  const c = crossings(routeWest(), f);
  assert.equal(c.length, 1);
  assert.equal(c[0].text, 'Watch and Act area');
  assert.ok(Math.abs(c[0].at - 4100) <= 200, String(c[0].at));
  assert.deepEqual(c[0].off, [], 'never kept off');
  assert.equal(c[0].keep, undefined);
  assert.equal(crossings(routeWest(true), f).length, 0);
});

test('on the way: a small area between two points of the route counts, where it starts; one beside it does not (X9)', () => {
  const box = (x0: number, x1: number, y = 0.001) => feature({ id: '1', geometry: { type: 'Polygon', coordinates: [[[x0, A0 - 0.001], [x1, A0 - 0.001], [x1, A0 + y], [x0, A0 + y], [x0, A0 - 0.001]]] } });
  const long = { points: [{ lat: A0, lon: L0 }, { lat: A0, lon: L0 + 0.1 }], along: [0, 10_000] } as unknown as Route;
  const c = crossings(long, feed(box(L0 + 0.05, L0 + 0.052)));
  assert.equal(c.length, 1);
  assert.equal(Math.round(c[0].at), 5000);
  assert.equal(crossings(long, feed(box(L0 + 0.05, L0 + 0.052, -0.0005))).length, 0);
});

test('kept on the phone for 24 hours, then it counts as no read (D72)', () => {
  const f = feed(feature({ id: '1' }));
  const kept = forDisk(f);
  assert.ok(!kept.includes('example.invalid'));
  assert.equal(fromDisk(kept, NOW + 3600_000)!.items.length, 1);
  assert.equal(fromDisk(kept, readAt(f) + KEEP_MS + 1), null);
  assert.equal(fromDisk('not json', NOW), null);
  assert.equal(fromDisk(null, NOW), null);
});

test('speed: 100 areas of 500 points against a long route, under 50 ms', () => {
  const ring = (lon: number): [number, number][] => {
    const r: [number, number][] = [];
    for (let i = 0; i < 500; i++) { const a = (i / 499) * 2 * Math.PI; r.push([lon + 0.02 * Math.cos(a), A0 + 0.5 + 0.02 * Math.sin(a)]); }
    return r;
  };
  const f = feed(...Array.from({ length: 100 }, (_, i) => feature({ id: String(i), geometry: { type: 'Polygon', coordinates: [ring(L0 + i * 0.05)] } })));
  const points = [], along = [];
  for (let i = 0; i < 3000; i++) { points.push({ lat: A0, lon: L0 + i * 0.001 }); along.push(i * 88); }
  // The best of three: it measures the work, not how busy the machine is (the full check runs suites side by side).
  let best = Infinity;
  for (let k = 0; k < 3; k++) {
    const t = performance.now();
    crossings({ points, along } as unknown as Route, f);
    listed(f, { lat: A0, lon: L0 }, true);
    jobLine(f, { lat: A0, lon: L0 });
    best = Math.min(best, performance.now() - t);
  }
  assert.ok(best < 50, `${Math.round(best)} ms`);
});

void (null as unknown as Warning);

test('the address screen line (D71): counts within 30 km, the highest level and the read time; nothing when none near', () => {
  const f = feed(feature({ id: '1', level: 'Advice' }), feature({ id: '2', level: 'Watch and Act' }), feature({ id: '3', level: 'Community Update' }));
  const home = { lat: A0 + 0.05, lon: L0 };
  const l = nearLine({ ...f, feedTime: null }, [{ lat: A0, lon: L0 }, { lat: A0 + 2, lon: L0 }], home, 'Drysdale', NOW)!;
  assert.equal(l.big, '2 warnings, 1 incident');
  assert.equal(l.small, 'Within 30 km of Drysdale. Highest is Watch and Act. Loaded 14:12');
  assert.equal(nearLine(f, [], { lat: A0 + 1, lon: L0 }, 'Drysdale', NOW), null);
  assert.equal(nearLine(null, null, home, 'Drysdale', NOW), null);
});

test('the Job page row: inside, nearest, none, and no read', () => {
  const f = { ...feed(feature({ id: '1' })), feedTime: null };
  assert.equal(warningsLine(f, false, { lat: A0, lon: L0 }, NOW).big, 'Job is inside a Watch and Act area');
  assert.equal(warningsLine(f, false, { lat: A0, lon: L0 }, NOW).inside, true);
  assert.equal(warningsLine(f, false, { lat: A0 + 0.05, lon: L0 }, NOW).big, 'Watch and Act 4.4 km away');
  assert.equal(warningsLine(f, false, { lat: A0 + 1, lon: L0 }, NOW).big, 'No warnings loaded within 30 km');
  assert.equal(warningsLine(null, false, { lat: A0, lon: L0 }, NOW).big, "Couldn't load warnings");
});
