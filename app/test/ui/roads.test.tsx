/// <reference types="jest" />
// N5: roads on the card. findRoads runs on a made-up roads table in SQLite; the
// closures come from a fake pack host through useRoads, with the phone's files in memory.
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { Linking } from 'react-native';
import { DatabaseSync } from 'node:sqlite';
import { Roads, VICTRAFFIC_URL } from '../../src/Roads.tsx';
import type { ClosureSnapshot, Road } from '../../src/roads.ts';
import { fetchSnapshot, findRoads, type RoadQuery, type RoadsState, useRoads } from '../../src/roadsStore.ts';
import * as fs from './fs.ts';

jest.mock('../../modules/sizeup-routing', () => ({}));
jest.mock('expo-sqlite', () => ({}));
jest.mock('expo-asset', () => ({}));
jest.mock('expo-file-system', () => require('./fs.ts'));
jest.mock('../../src/packStore.ts', () => ({
  installed: async () => [], onPacksChanged: () => () => {}, vicRouting: async () => null, fetchRouting: async () => 'x', fileOf: () => null,
  loadState: async () => mockHost, liveOf: (s: { host?: string }) => s.host ?? '',
}));
let mockHost: { host?: string } = {};

const job = { lat: -37.5, lon: 145.5 }; // outside the built-in test area, no pack: no road data
const e = (m: number) => m / (111320 * Math.cos((job.lat * Math.PI) / 180));
const n = (m: number) => m / 110540;

function encode(cs: [number, number][]): Buffer {
  const b = Buffer.alloc(cs.length * 8);
  let px = 0, py = 0;
  cs.forEach(([x, y], i) => { const X = Math.round(x * 1e6), Y = Math.round(y * 1e6); b.writeInt32LE(X - px, i * 8); b.writeInt32LE(Y - py, i * 8 + 4); px = X; py = Y; });
  return b;
}

type SpotRow = { north: number; kind?: string; name?: string; height?: number; load?: number; updated?: string };
function table(rows: Partial<Road>[], spots: SpotRow[] | null = []): RoadQuery {
  const db = new DatabaseSync(':memory:');
  db.exec('CREATE TABLE road (id INTEGER PRIMARY KEY, name TEXT, class INTEGER, seal INTEGER, feature TEXT, close_md TEXT, open_md TEXT, load REAL, height REAL, x0 INTEGER, y0 INTEGER, x1 INTEGER, y1 INTEGER, line BLOB)');
  rows.forEach((r, i) => {
    const north = (r as { north?: number }).north ?? 0;
    const cs: [number, number][] = [[job.lon - e(300), job.lat + n(north)], [job.lon + e(300), job.lat + n(north)]];
    db.prepare('INSERT INTO road VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)').run(i + 1, r.name ?? null, r.class ?? 5, r.seal ?? 1, r.feature ?? 'road', r.close_md ?? null, r.open_md ?? null, r.load ?? null, r.height ?? null,
      Math.round(cs[0][0] * 1e6), Math.round(cs[0][1] * 1e6), Math.round(cs[1][0] * 1e6), Math.round(cs[1][1] * 1e6), encode(cs));
  });
  if (spots) {
    db.exec('CREATE TABLE spot (id INTEGER PRIMARY KEY, kind TEXT NOT NULL, name TEXT, height REAL, load REAL, lon INTEGER NOT NULL, lat INTEGER NOT NULL, updated TEXT)');
    spots.forEach((s, i) => db.prepare('INSERT INTO spot VALUES (?,?,?,?,?,?,?,?)').run(i + 1, s.kind ?? 'gate', s.name ?? null, s.height ?? null, s.load ?? null,
      Math.round(job.lon * 1e6), Math.round((job.lat + n(s.north)) * 1e6), s.updated ?? null));
  }
  return async <T,>(sql: string, params: number[]) => (db.prepare(sql).all(...params) as Record<string, unknown>[]).map((r) => (r.line ? { ...r, line: new Uint8Array(r.line as Uint8Array) } : r) as T);
}

const ROADS = table([
  { name: 'Smiths Rd', class: 6, seal: 2, north: 40 } as Partial<Road>,
  { name: 'Denham Track', class: 7, seal: 2, close_md: '06-04', open_md: '10-29', north: 700 } as Partial<Road>,
  { name: 'Creek Rd', feature: 'ford', north: 1200 } as Partial<Road>,
  { name: 'Way Out Rd', feature: 'ford', north: 5000 } as Partial<Road>,
]);

const base: RoadsState = { summary: null, source: 'District 13 map, 2026-12-24', problem: null, closures: null, fetched: null, closureNote: null, busy: false, snapshot: null, limits: null, refresh: () => {} };

test('the job road and what is near it, from the pack; far things left out', async () => {
  const summary = await findRoads(job, ROADS, new Date(2026, 6, 1));
  await render(<Roads state={{ ...base, summary, closureNote: "This version of Sizeup can't load road closures. Check VicTraffic." }} />);
  expect(screen.getByText('Smiths Rd: minor road or track, unsealed')).toBeTruthy();
  expect(screen.getByText('Denham Track: 4WD track, seasonal closure, closed until 29 Oct')).toBeTruthy();
  expect(screen.getByText('Creek Rd: ford (crosses a waterway)')).toBeTruthy();
  expect(screen.queryByText(/Way Out Rd/)).toBeNull();
  expect(screen.getByText(/^No gates or barriers mapped within 2 km/)).toBeTruthy();
  expect(screen.getByText(/This version of Sizeup can't load road closures/)).toBeTruthy();
  expect(screen.queryByText('Check again')).toBeNull();
  const opened: string[] = [];
  jest.spyOn(Linking, 'openURL').mockImplementation(async (u: string) => { opened.push(u); });
  await fireEvent.press(screen.getByText('Open VicTraffic'));
  expect(opened).toEqual([VICTRAFFIC_URL]);
});

test('offline closure failure still offers Check again (B30)', async () => {
  const refresh = jest.fn();
  await render(<Roads state={{ ...base, closureNote: "Couldn't load road closures. There may be no signal.", refresh }} />);
  await fireEvent.press(screen.getByText('Check again'));
  expect(refresh).toHaveBeenCalledTimes(1);
});

test('no road within 150 m: says access may be private', async () => {
  const summary = await findRoads(job, table([{ name: 'Back Rd', north: 400 } as Partial<Road>]), new Date());
  await render(<Roads state={{ ...base, summary }} />);
  expect(screen.getByText(/No road within 150 m of the job/)).toBeTruthy();
});

// ---- closures through useRoads ----

const HOST = 'https://packs.test';
test('gates and barriers: how many, the nearest and how old its record is; an older pack says it has none', async () => {
  const summary = await findRoads(job, table([], [{ north: 1500, kind: 'barrier' }, { north: 400, updated: '2009-08-06' }, { north: 900 }, { north: 2100, kind: 'barrier' }]), new Date());
  const ui = await render(<Roads state={{ ...base, summary }} />);
  expect(screen.getByText('2 gates and 1 barrier mapped within 2 km, the nearest a gate 400 m away, record from 2009. The data doesn\'t say if one is locked, and some may be missing.')).toBeTruthy();

  const old = await findRoads(job, table([{ name: 'Back Rd' }], null), new Date());
  expect(old.access?.name).toBe('Back Rd');
  await ui.rerender(<Roads state={{ ...base, summary: old }} />);
  expect(screen.getByText(/^The map on this phone is an older one\. It has no gates or barriers, and few height or load limits/)).toBeTruthy();
  expect(screen.getByText('No seasonal closures or fords in the data within 2 km.')).toBeTruthy(); // no all-clear on limits it can't know
});

test('low bridges and load limits warn, once for each; clearances of 4.6 m and up are left out', async () => {
  const summary = await findRoads(job, table([{ name: 'Rail St', feature: 'tunnel', height: 2.7, north: 700 } as Partial<Road>], [
    { north: 640, kind: 'tunnel', name: 'Rail St', height: 2.7 }, { north: 600, kind: 'tunnel', name: 'Rail St', height: 2.7 },
    { north: 300, kind: 'bridge', name: 'Ring Rd', height: 5.2 }, { north: 900, kind: 'bridge', load: 10 },
    { north: 2500, kind: 'tunnel', name: 'Far St', height: 2.2 },
  ]), new Date());
  expect(summary.notes.map((x) => [x.text, x.warn])).toEqual([
    ['Tunnel or underpass on Rail St: height limit 2.7 m', true],
    ['Bridge on an unnamed road: load limit 10 t', true],
  ]);
  expect(Math.round(summary.notes[0].metres / 10)).toBe(60);
  expect(summary.gates).toMatch(/^No gates or barriers/);
});

const snap = (fetched: number, items: ClosureSnapshot['items']): ClosureSnapshot => ({ format: 1, fetched, source: 'DTP', items });
const near = { id: 'n1', road: 'Example Rd', type: 'Incident', subtype: 'Fire', status: 'Active', impact: 'Road closed', description: 'Closed both ways at the bridge', updated: '2026-12-24 11:40', at: [[job.lon, job.lat + n(800)]] as [number, number][] };
let served: ClosureSnapshot | null = null;
let calls: string[] = [];

function Probe() {
  const st = useRoads(job);
  return <Roads state={st} now={Date.now()} />;
}

beforeEach(() => {
  fs.reset(); mockHost = { host: HOST }; served = null; calls = [];
  global.fetch = jest.fn(async (u: string) => {
    calls.push(u);
    return served ? { ok: true, status: 200, json: async () => served } : { ok: false, status: 404, json: async () => ({}) };
  }) as never;
});

test('closures from the host: near ones shown with their age; the file asked for is the same for every job', async () => {
  served = snap(Date.now() - 4 * 60_000, [near, { ...near, id: 'far', road: 'Far Hwy', at: [[job.lon + e(40000), job.lat]] }]);
  await render(<Probe />);
  expect(await screen.findByText('Example Rd: road closed')).toBeTruthy();
  expect(screen.getByText('Closed both ways at the bridge')).toBeTruthy();
  expect(screen.getByText(/^800 m away · DTP updated (\d+ [A-Z][a-z]{2}( \d{4})?, |yesterday, )?\d\d:\d\d$/)).toBeTruthy();
  expect(screen.getByText('Loaded 4 min ago')).toBeTruthy();
  expect(screen.queryByText(/Far Hwy/)).toBeNull();
  expect(screen.getByText(/No road data on the phone for this place/)).toBeTruthy();
  expect(calls).toEqual([`${HOST}/closures.json`]);
});

test('no signal: the kept snapshot is used; too old and it is not shown', async () => {
  await fs.disk.set('file:///doc/closures.json', Buffer.from(JSON.stringify(snap(Date.now() - 20 * 60_000, [near]))));
  const ui = await render(<Probe />);
  expect(await screen.findByText('Example Rd: road closed')).toBeTruthy();
  expect(calls).toHaveLength(1); // tried for a newer one, got none
  await act(async () => { await ui.unmount(); });

  await fs.disk.set('file:///doc/closures.json', Buffer.from(JSON.stringify(snap(Date.now() - 4 * 3600_000, [near]))));
  await render(<Probe />);
  expect(await screen.findByText(/over 3 hours old, so they are not shown/)).toBeTruthy();
  expect(screen.queryByText('Example Rd: road closed')).toBeNull();
});

test('none reported, and Check again asks the host again', async () => {
  served = snap(Date.now(), []);
  await render(<Probe />);
  expect(await screen.findByText('None reported to the Department of Transport and Planning (DTP).')).toBeTruthy();
  expect(screen.getByText(/Council closures are here only if they were reported to DTP\. Some are missing\./)).toBeTruthy();
  served = snap(Date.now(), [near]);
  await fireEvent.press(screen.getByText('Check again'));
  expect(await screen.findByText('Example Rd: road closed')).toBeTruthy();
  expect(screen.getByText(/Council closures are here only if/)).toBeTruthy();
  expect(calls).toHaveLength(2);
});

test('closures not loaded: says so, and no council line', async () => {
  served = null;
  await render(<Probe />);
  expect(await screen.findByText(/^Couldn't load road closures\. Check VicTraffic\.$/)).toBeTruthy();
  expect(screen.queryByText(/Council closures are here only if/)).toBeNull();
});

test('no host set: no fetch, and says this version has no closures', async () => {
  mockHost = {};
  await render(<Probe />);
  expect(await screen.findByText(/This version of Sizeup can't load road closures/)).toBeTruthy();
  expect(calls).toHaveLength(0);
});

test('closures from live.sizeup.au carry the fixed Sizeup label; a host set by hand never gets it', async () => {
  const headers: unknown[] = [];
  const fake = (async (_u: string, o: RequestInit) => { headers.push(o.headers); return { ok: false, status: 404 }; }) as never;
  await fetchSnapshot('https://live.sizeup.au', fake);
  await fetchSnapshot(HOST, fake);
  expect(headers).toEqual([{ 'X-Sizeup-App': '1' }, {}]);
});
