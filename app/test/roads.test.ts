/// <reference types="node" />
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ago, away, checkSnapshot, classLabel, type ClosureSnapshot, closuresNear, closureTitle, CLOSURES_STALE_MS, decodeLine, metresToLine, type Road, seasonallyClosed, summarise } from '../src/roads.ts';

export function encode(cs: [number, number][]): Uint8Array {
  const b = Buffer.alloc(cs.length * 8);
  let px = 0, py = 0;
  cs.forEach(([x, y], i) => { const X = Math.round(x * 1e6), Y = Math.round(y * 1e6); b.writeInt32LE(X - px, i * 8); b.writeInt32LE(Y - py, i * 8 + 4); px = X; py = Y; });
  return new Uint8Array(b);
}
const job = { lat: -37.5, lon: 145.5 };
const e = (m: number) => m / (111320 * Math.cos((job.lat * Math.PI) / 180));
const n = (m: number) => m / 110540;
/** A road running east-west, `north` metres from the job. */
const road = (id: number, north: number, over: Partial<Road> = {}): Road => ({
  id, name: `Road ${id}`, class: 5, seal: 1, feature: 'road', close_md: null, open_md: null, load: null, height: null,
  line: encode([[job.lon - e(300), job.lat + n(north)], [job.lon + e(300), job.lat + n(north)]]), ...over,
});

test('lines decode, and distance to a line is to its nearest part', () => {
  const l: [number, number][] = [[145.5, -37.5], [145.501234, -37.499999], [145.4, -37.6]];
  assert.deepEqual(decodeLine(encode(l)), l);
  assert.ok(Math.abs(metresToLine(job, decodeLine(road(1, 80).line)) - 80) < 0.5);
  assert.ok(Math.abs(metresToLine({ lat: job.lat, lon: job.lon + e(400) }, decodeLine(road(1, 0).line)) - 100) < 0.5);
});

test('seasonal closures, both ways round the new year', () => {
  assert.equal(seasonallyClosed('06-04', '10-29', new Date(2026, 6, 1)), true);
  assert.equal(seasonallyClosed('06-04', '10-29', new Date(2026, 11, 24)), false);
  assert.equal(seasonallyClosed('06-04', '10-29', new Date(2026, 9, 29)), false);
  assert.equal(seasonallyClosed('12-01', '03-01', new Date(2027, 0, 10)), true);
  assert.equal(seasonallyClosed('12-01', '03-01', new Date(2026, 10, 10)), false);
  assert.equal(seasonallyClosed(null, null, new Date()), null);
});

test('the job road, and what is worth knowing nearby', () => {
  const roads = [
    road(1, 40, { name: 'Smiths Rd', class: 6, seal: 2 }),
    road(2, 10, { name: 'Walking Trail', class: 9, feature: 'trail' }),
    road(3, 600, { name: 'Denham Track', class: 7, seal: 2, close_md: '06-04', open_md: '10-29' }),
    road(4, 650, { name: 'Denham Track', class: 7, seal: 2, close_md: '06-04', open_md: '10-29' }),
    road(5, 900, { name: 'Creek Rd', feature: 'ford', seal: 2 }),
    road(6, 1500, { name: 'Main Rd', class: 3, feature: 'bridge', load: 15 }),
    road(7, 3000, { name: 'Far Rd', feature: 'ford' }),
  ];
  const winter = summarise(job, roads, new Date(2026, 6, 1));
  assert.equal(winter.access!.text, 'Smiths Rd: minor road or track, unsealed');
  assert.deepEqual(winter.notes.map((x) => x.text), [
    'Denham Track: 4WD track, seasonal closure, closed until 29 Oct',
    'Creek Rd: ford (crosses a waterway)',
    'Bridge on Main Rd: load limit 15 t',
  ]);
  const summer = summarise(job, roads, new Date(2026, 11, 24));
  assert.equal(summer.notes.at(-1)!.text, 'Denham Track: 4WD track, seasonal track, open until 4 Jun');
  assert.equal(summer.notes.at(-1)!.warn, false);
  assert.equal(summarise(job, [road(2, 10, { class: 9, feature: 'trail' })], new Date()).access, null);
  assert.equal(summarise(job, [road(1, 20, { name: null, seal: null })], new Date()).access!.text, 'An unnamed local road: local road');
});

test('words', () => {
  assert.equal(classLabel(1), 'highway'); assert.equal(classLabel(4), 'main road'); assert.equal(classLabel(7), '4WD track');
  assert.equal(away(30), 'at the job'); assert.equal(away(640), '640 m away'); assert.equal(away(1840), '1.8 km away');
  assert.equal(ago(30_000), 'just now'); assert.equal(ago(14 * 60_000), '14 min ago'); assert.equal(ago(3 * 3600_000), '3 h ago');
});

test('closures near the job, current only, and none from an old snapshot', () => {
  const snap: ClosureSnapshot = { format: 1, fetched: 1000, source: 'DTP', items: [
    { id: 'a', road: 'Far Hwy', type: 'Incident', subtype: null, status: 'Active', impact: 'Road closed', description: null, updated: null, at: [[job.lon + e(20000), job.lat]] },
    { id: 'b', road: 'Near Rd', type: 'Incident', subtype: 'Fire', status: 'Active', impact: null, description: null, updated: null, at: [[job.lon - e(2000), job.lat + n(500)], [job.lon + e(2000), job.lat + n(500)]] },
    { id: 'c', road: 'Mid Rd', type: 'Hazard', subtype: 'Fallen tree', status: 'Pending', impact: 'Lane closed', description: null, updated: null, at: [[job.lon, job.lat + n(5000)]] },
    { id: 'd', road: 'Old Rd', type: 'Incident', subtype: null, status: 'Inactive', impact: 'Road closed', description: null, updated: null, at: [[job.lon, job.lat]] },
  ] };
  const near = closuresNear(job, snap, 2000)!;
  assert.deepEqual(near.map((x) => x.id), ['b', 'c']);
  assert.ok(Math.abs(near[0].metres - 500) < 1);
  assert.equal(closureTitle(near[0]), 'Near Rd: fire');
  assert.equal(closureTitle(near[1]), 'Mid Rd: lane closed');
  assert.equal(closureTitle({ ...near[1], impact: 'Road closed', planned: true, hours: '20:00 to 05:00' }), 'Mid Rd: road closed (planned works 20:00 to 05:00)');
  assert.equal(closuresNear(job, snap, 1000 + CLOSURES_STALE_MS + 1), null);
  assert.equal(typeof checkSnapshot({ format: 2 }), 'string');
  assert.equal(typeof checkSnapshot(snap), 'object');
});

