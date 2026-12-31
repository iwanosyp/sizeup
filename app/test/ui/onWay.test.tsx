/// <reference types="jest" />
// What is on the way, read from the real store: every district the route passes (X5), and closures
// loaded again while a screen stays open (X2). The road files are made up, in SQLite.
import { act, render } from '@testing-library/react-native';
import { DatabaseSync } from 'node:sqlite';
import { useDeploymentRoads } from '../../src/deploymentRoads.ts';
import type { Route } from '../../src/nav/route.ts';
import type { ClosureSnapshot } from '../../src/roads.ts';
import { type OnWayState, type RoadsState, useOnWay, useRoads } from '../../src/roadsStore.ts';
import { useHydrantsIn, useWaterIn } from '../../src/waterStore.ts';
import * as fs from './fs.ts';

const mockS = { packs: [] as string[], limits: {} as Record<string, [number, number, number, number][]>, roads: [] as [number, number][][], broken: false };
jest.mock('../../modules/sizeup-routing', () => ({}));
jest.mock('expo-asset', () => ({}));
jest.mock('expo-file-system', () => require('./fs.ts'));
jest.mock('expo-sqlite', () => ({ openDatabaseAsync: async (_n: string, _o: unknown, dir: string) => mockOpen(dir.split('/').pop()!) }));
jest.mock('../../src/packStore.ts', () => ({
  installed: async () => mockS.packs.map((d) => ({ district: d, version: '1', built: '2026-12-29', files: { 'roads.sqlite': {}, 'water.sqlite': {} } })),
  onPacksChanged: (f: () => void) => { (globalThis as { mockHeard?: (() => void)[] }).mockHeard ??= []; (globalThis as unknown as { mockHeard: (() => void)[] }).mockHeard.push(f); return () => {}; },
  vicRouting: async () => null, loadState: async () => ({ host: 'https://packs.test' }), liveOf: () => 'https://live.test',
  fileOf: (p: { district: string }, n: string) => { const { File } = require('./fs.ts'); return new File(`file:///doc/d${p.district}`, n); },
}));
/** A district's road file: load limits as [id, tonnes, lon, lat]. */
function mockOpen(dir: string) {
  if (!mockS.limits[dir]) throw new Error('broken file');
  const db = new DatabaseSync(':memory:');
  db.exec('CREATE TABLE road (id INTEGER PRIMARY KEY, name TEXT, class INTEGER, seal INTEGER, feature TEXT, close_md TEXT, open_md TEXT, load REAL, height REAL, x0 INTEGER, y0 INTEGER, x1 INTEGER, y1 INTEGER, line BLOB)');
  db.exec('CREATE TABLE spot (id INTEGER PRIMARY KEY, kind TEXT NOT NULL, name TEXT, height REAL, load REAL, lon INTEGER NOT NULL, lat INTEGER NOT NULL, updated TEXT)');
  for (const [id, t, lon, lat] of mockS.limits[dir]) db.prepare('INSERT INTO spot VALUES (?,?,?,?,?,?,?,?)').run(id, 'bridge', null, null, t, Math.round(lon * 1e6), Math.round(lat * 1e6), null);
  db.exec("CREATE TABLE water (id INTEGER, kind TEXT, lon INTEGER, lat INTEGER, verified INTEGER, substance TEXT, area REAL, name TEXT); INSERT INTO water VALUES (1, 'hydrant', 144350000, -38170000, 1, NULL, NULL, NULL)");
  mockS.roads.forEach((cs, i) => {
    const xs = cs.map((c) => Math.round(c[0] * 1e6)), ys = cs.map((c) => Math.round(c[1] * 1e6)), b = Buffer.alloc(cs.length * 8);
    cs.forEach((_, k) => { b.writeInt32LE(xs[k] - (k ? xs[k - 1] : 0), k * 8); b.writeInt32LE(ys[k] - (k ? ys[k - 1] : 0), k * 8 + 4); });
    db.prepare('INSERT INTO road VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)').run(100 + i, 'River Rd', 5, 1, 'road', null, null, null, null, Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys), b);
  });
  return { getAllAsync: async (sql: string, params: number[]) => {
    if (mockS.broken && /close_md IS NOT NULL/.test(sql)) throw new Error('broken');
    return db.prepare(sql).all(...params).map((r) => ((r as { line?: Uint8Array }).line ? { ...r, line: new Uint8Array((r as { line: Uint8Array }).line) } : r));
  } };
}

// Colac way (District 6) to Geelong (District 7), straight.
const A = { lat: -38.34, lon: 143.58 }, B = { lat: -38.17, lon: 144.35 };
const on = (t: number) => ({ lat: A.lat + t * (B.lat - A.lat), lon: A.lon + t * (B.lon - A.lon) });
const route = { points: Array.from({ length: 71 }, (_, i) => on(i / 70)), along: Array.from({ length: 71 }, (_, i) => i * 1000), length: 70000, time: 3600, steps: [] } as unknown as Route;
const near6 = on(0.1), near7 = on(0.9);
let seen: OnWayState;
function Probe() { seen = useOnWay(route, null, Date.now()); return null; }
const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 30)); });
const changed = () => act(async () => { for (const f of (globalThis as unknown as { mockHeard: (() => void)[] }).mockHeard) f(); });

beforeEach(async () => { fs.reset(); mockS.packs = []; mockS.limits = {}; mockS.roads = []; mockS.broken = false; await changed(); });

test('a load limit in the district the route starts in is found, once, with that district\'s date', async () => {
  mockS.packs = ['06', '07'];
  mockS.limits = { d06: [[1, 8, near6.lon, near6.lat], [3, 12, on(0.5).lon, on(0.5).lat]], d07: [[2, 10, near7.lon, near7.lat], [3, 12, on(0.5).lon, on(0.5).lat]] };
  await render(<Probe />); await settle();
  expect(seen.blocks!.map((b) => b.text)).toEqual(['Load limit 8 t', 'Load limit 12 t', 'Load limit 10 t']);
  expect(seen.blocks![0].source).toBe('District 6 map, 2026-12-29');
  expect(seen.blocks![2].source).toBe('District 7 map, 2026-12-29');
  expect(seen.gap).toEqual({ districts: [], outside: false });
});

test('a district not on the phone, or whose file won\'t open, is a gap; it goes once the district arrives', async () => {
  mockS.packs = ['07'];
  mockS.limits = { d07: [[2, 10, near7.lon, near7.lat]] };
  await render(<Probe />); await settle();
  expect(seen.blocks!.map((b) => b.text)).toEqual(['Load limit 10 t']);
  expect(seen.gap!.districts).toEqual(['06']);

  mockS.packs = ['06', '07']; // here, but broken
  await changed(); await settle();
  expect(seen.gap!.districts).toEqual(['06']);

  mockS.limits.d06 = [[1, 8, near6.lon, near6.lat]];
  await changed(); await settle();
  expect(seen.blocks!.map((b) => b.text)).toEqual(['Load limit 8 t', 'Load limit 10 t']);
  expect(seen.gap!.districts).toEqual([]);
});

test('closures are loaded again every 5 minutes while the screen stays open, though it draws every 30 seconds (X2)', async () => {
  jest.useFakeTimers();
  try {
    let asked = 0;
    global.fetch = jest.fn(async () => { asked++; return { ok: true, status: 200, json: async () => ({ format: 1, fetched: Date.now(), source: 'DTP', items: [] }) }; }) as never;
    const view = { lat: B.lat, lon: B.lon, zoom: 12 } as never, size = { w: 400, h: 800 };
    function Screen({ now }: { now: number }) { useDeploymentRoads({ from: B, view, size, hazards: true, limits: false, truck: null, now }); return null; }
    const ui = await render(<Screen now={Date.now()} />);
    await act(async () => { await jest.advanceTimersByTimeAsync(100); });
    expect(asked).toBe(1);
    for (let i = 0; i < 21; i++) { await act(async () => { await jest.advanceTimersByTimeAsync(30_000); }); await ui.rerender(<Screen now={Date.now()} />); }
    expect(asked).toBe(3); // at 5 and 10 minutes
  } finally { jest.useRealTimers(); }
});

test('planned works go from the way when their time ends, with nothing else changed (X13)', async () => {
  const t = Date.now(), snap: ClosureSnapshot = { format: 1, fetched: t, source: 'DTP', items: [{ id: 'w1', road: 'Test Rd', type: null, subtype: null, status: 'Active', impact: 'Road closed', description: null, updated: null, planned: true, until: t + 60_000, at: [[on(0.5).lon, on(0.5).lat]] }] };
  function Way({ now }: { now: number }) { seen = useOnWay(route, snap, now); return null; }
  mockS.packs = ['06', '07']; mockS.limits = { d06: [], d07: [] };
  const ui = await render(<Way now={t} />); await settle();
  expect(seen.blocks!.map((b) => b.id)).toEqual(['cw1']);
  await ui.rerender(<Way now={t + 61_000} />); await settle();
  expect(seen.blocks).toEqual([]);
});

let roads: RoadsState;
function Card({ p }: { p: { lat: number; lon: number } }) { roads = useRoads(p); return null; }
/** One road north from p, 5 km long. */
const north = (p: { lat: number; lon: number }) => [Array.from({ length: 11 }, (_, i): [number, number] => [p.lon, p.lat + i * 0.0045])];

test('limits that fail to load leave the road list, and are said to be missing (X14)', async () => {
  mockS.packs = ['07']; mockS.limits = { d07: [] }; mockS.roads = north(B); mockS.broken = true;
  await render(<Card p={B} />); await settle();
  expect(roads.summary?.access?.name).toBe('River Rd');
  expect(roads.limits).toBeNull();
  expect(roads.problem).toMatch(/^Couldn't open the height and load limits and fords for the map/);
});

test('one road in is said as a fact away from the border, and only of Victoria\'s roads near it (X20)', async () => {
  mockS.packs = ['07']; mockS.limits = { d07: [] }; mockS.roads = north(B);
  await render(<Card p={B} />); await settle();
  expect(roads.summary?.wayIn).toMatchObject({ one: true });
  const river = { lat: -36.12, lon: 144.75 }; // by the Murray at Echuca, District 20
  mockS.packs = ['20']; mockS.limits = { d20: [] }; mockS.roads = [north(river)[0].map(([x, y]): [number, number] => [x, 2 * river.lat - y])]; await changed();
  await render(<Card p={river} />); await settle();
  expect(roads.summary?.wayIn).toEqual({ one: false, line: null, text: "Only one road in by Victoria's mapped roads. Roads over the NSW border aren't in the data, so there may be another." });
});

test('hydrants and water come on the map when the district arrives, with the map left still (X12)', async () => {
  const box = [B.lon - 0.01, B.lat - 0.01, B.lon + 0.01, B.lat + 0.01];
  let hydrants: unknown[] = [], water: unknown[] = [];
  function Dots() { hydrants = useHydrantsIn(B, box).list; water = useWaterIn(B, box).list; return null; }
  mockS.packs = ['06']; mockS.limits = { d06: [], d07: [] };
  await render(<Dots />); await settle();
  expect([hydrants.length, water.length]).toEqual([0, 0]);
  mockS.packs = ['06', '07']; await changed(); await settle();
  expect([hydrants.length, water.length]).toEqual([1, 1]);
});
