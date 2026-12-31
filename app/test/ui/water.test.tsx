/// <reference types="jest" />
// N4: water on the card. findWater runs on a made-up water table in SQLite with a
// stand-in routing engine; the Water section is rendered from its result.
import { fireEvent, render, screen } from '@testing-library/react-native';
import { Linking } from 'react-native';
import { DatabaseSync } from 'node:sqlite';
import { Water } from '../../src/Water.tsx';
import { PARTIAL, type WaterPoint, type WaterResult } from '../../src/water.ts';
import { DOTS, type Engine, findWater, hydrantsIn, type Query, roadLines } from '../../src/waterStore.ts';

jest.mock('../../modules/sizeup-routing', () => ({}));
jest.mock('expo-sqlite', () => ({}));
jest.mock('expo-asset', () => ({}));
jest.mock('expo-file-system', () => require('./fs.ts'));
jest.mock('../../src/packStore.ts', () => ({ installed: async () => [], onPacksChanged: () => () => {}, vicRouting: async () => null, fetchRouting: async () => 'Directions for all of Victoria are not on the pack host yet.', fileOf: () => null }));

const job = { lat: -38.2, lon: 144.5 };
const at = (east: number, north: number) => ({ lat: job.lat + north / 111320, lon: job.lon + east / (111320 * Math.cos((job.lat * Math.PI) / 180)) });

function table(rows: [number, WaterPoint['kind'], number, number, string | null][]): Query {
  const db = new DatabaseSync(':memory:');
  db.exec('CREATE TABLE water (id INTEGER PRIMARY KEY, kind TEXT, lon INTEGER, lat INTEGER, substance TEXT, verified TEXT, org TEXT, status TEXT)');
  for (const [id, kind, e, n, verified] of rows) {
    const p = at(e, n);
    db.prepare('INSERT INTO water VALUES (?, ?, ?, ?, NULL, ?, NULL, NULL)').run(id, kind, Math.round(p.lon * 1e6), Math.round(p.lat * 1e6), verified);
  }
  return async (sql, params) => db.prepare(sql).all(...params) as WaterPoint[];
}

/** A stand-in for Valhalla: driving distance is the straight line x1.3, plus `detour` for points that close (a creek in the way). */
function engine(detour: { within: number; metres: number } | null = null, fail = false): Engine & { opened: string[]; asked: number[] } {
  const e = {
    opened: [] as string[], asked: [] as number[],
    async open(t: string) { e.opened.push(t); },
    async matrix(json: string) {
      if (fail) throw new Error('no tiles');
      const r = JSON.parse(json);
      e.asked.push(r.targets.length);
      const row = r.targets.map((t: { lat: number; lon: number }, i: number) => {
        const line = Math.hypot((t.lat - job.lat) * 111320, (t.lon - job.lon) * 111320 * Math.cos((job.lat * Math.PI) / 180));
        const m = line * 1.3 + (detour && line < detour.within ? detour.metres : 0);
        return { to_index: i, distance: m / 1000, time: m / 13 };
      });
      return JSON.stringify({ sources_to_targets: [row] });
    },
  };
  return e;
}

const WATER = table([
  [1, 'hydrant', 80, 0, '2026-08-14'],   // nearest in a line, but across a creek
  [2, 'hydrant', 0, 150, '2026-08-14'],
  [3, 'hydrant', -200, 0, '2025-03-02'],
  [4, 'hydrant', 0, -400, null],
  [5, 'dam', 300, 300, null],
  [6, 'tank', -900, 100, null],
  [7, 'dam', 6000, 0, null],             // too far to list
]);

test('hydrants are ranked by road, not straight line; mapped water kept apart', async () => {
  const e = engine({ within: 90, metres: 3000 }); // hydrant 1: 3 km round by road
  const r = await findWater(job, WATER, e, 'file:///doc/packs/d07/routing.tar');
  expect(r.by).toBe('road');
  expect(r.hydrants.map((w) => w.id)).toEqual([2, 3, 4]);
  expect(r.mapped.map((w) => w.id)).toEqual([5, 6]);
  expect(r.hydrants.every((w) => w.kind === 'hydrant')).toBe(true);
  expect(e.opened[0]).toBe('/doc/packs/d07/routing.tar');
});

test('routing not possible: straight line, and the card says so', async () => {
  const r = await findWater(job, WATER, engine(null, true), 'x');
  expect(r.by).toBe('line');
  expect(r.hydrants.map((w) => w.id)).toEqual([1, 2, 3]);
  await render(<Water state={{ result: r, busy: false, problem: null, source: 'test' }} showMapped={false} onDirections={() => {}} />);
  expect(screen.getAllByText(/straight line/).length).toBeTruthy();
  expect(screen.getByText(/Driving distances were not possible here/)).toBeTruthy();
});

test('few hydrants close by: looks further out, and sends the nearest 50 to routing first', async () => {
  const rows: [number, WaterPoint['kind'], number, number, string | null][] = [];
  for (let i = 0; i < 80; i++) rows.push([100 + i, 'hydrant', 5000 + i * 50, 0, null]); // all 5 to 9 km away
  const e = engine();
  const r = await findWater(job, table(rows), e, 'x');
  expect(r.hydrants[0].id).toBe(100);
  expect(e.asked[0]).toBe(50);
});

test('a hydrant past the nearest 50 but quicker to drive to is found; the first answer is marked partial', async () => {
  const rows: [number, WaterPoint['kind'], number, number, string | null][] = [];
  for (let i = 0; i < 60; i++) rows.push([100 + i, 'hydrant', 2000 + i * 5, 0, null]); // a town across the river
  for (let i = 0; i < 5; i++) rows.push([200 + i, 'hydrant', -4000 - i * 5, 0, null]); // another, on this side
  const e = engine({ within: 3000, metres: 15000 });
  const firsts: WaterResult[] = [];
  const r = await findWater(job, table(rows), e, 'x', (f) => firsts.push(f));
  expect(r.hydrants.map((w) => w.id)).toEqual([200, 201, 202]);
  expect(r.partial).toBeUndefined();
  expect(firsts).toHaveLength(1);
  expect(firsts[0].hydrants[0].id).toBe(100);
  expect(firsts[0].partial).toBe(true);
  await render(<Water state={{ result: firsts[0], busy: true, problem: null, source: 'x' }} showMapped={false} onDirections={() => {}} />);
  expect(screen.getByText(PARTIAL)).toBeTruthy();
});

test('routing stops part way: back to the straight line, and the card says so', async () => {
  const rows: [number, WaterPoint['kind'], number, number, string | null][] = [];
  for (let i = 0; i < 60; i++) rows.push([100 + i, 'hydrant', 2000 + i * 5, 0, null]);
  const e = engine({ within: 3000, metres: 15000 }), once = e.matrix;
  e.matrix = async (j) => { if (e.asked.length) throw new Error('gone'); return once(j); };
  const r = await findWater(job, table(rows), e, 'x');
  expect(r.by).toBe('line');
  expect(r.hydrants.map((w) => [w.id, w.road])).toEqual([[100, null], [101, null], [102, null]]);
});

test('a job no longer on screen stops asking the engine', async () => {
  const e = engine();
  await expect(findWater(job, WATER, e, 'x', undefined, () => false)).rejects.toThrow();
  expect(e.asked).toHaveLength(0);
});

test('hydrants reached by road but no road to a dam: still by road', async () => {
  const e = engine(), all = e.matrix;
  e.matrix = async (j) => (JSON.parse(j).targets.length === 2 ? JSON.stringify({ sources_to_targets: [[]] }) : all(j)); // the dam and the tank
  const r = await findWater(job, WATER, e, 'x');
  expect(r.by).toBe('road');
  expect(r.hydrants[0].road).not.toBeNull();
  expect(r.mapped.every((w) => w.road === null)).toBe(true);
});

test('Job page: three hydrants numbered, checked date, directions in Sizeup to one; mapped water only when switched on, and flagged', async () => {
  const r = await findWater(job, WATER, engine({ within: 90, metres: 3000 }), 'x');
  const went: [{ lat: number; lon: number }, string][] = [];
  const ui = await render(<Water state={{ result: r, busy: false, problem: null, source: 'District 7 map, 2026-12-24' }} showMapped={false} onDirections={(p, n) => went.push([p, n])} />);
  expect(screen.getByText('Nearest')).toBeTruthy();
  // D24: two short lines each, the way there first, then what it is, the straight line and when it was checked.
  expect(screen.getAllByText(/^Hydrant · /)).toHaveLength(3);
  expect(screen.getByText('190 m by road, 1 min')).toBeTruthy();
  expect(screen.getAllByText(/^Hydrant · 150 m N/)).toHaveLength(1);
  expect(screen.getAllByText(/ · checked Aug 2026$/)).toHaveLength(1);
  expect(screen.queryByText(/Unverified dam/)).toBeNull();

  await fireEvent.press(screen.getByLabelText(/^Hydrant 1:/));
  await fireEvent.press(screen.getByText('Directions to this hydrant'));
  const w = r.hydrants[0];
  expect(went).toEqual([[{ lat: w.lat, lon: w.lon }, 'Hydrant 1']]);

  await ui.rerender(<Water state={{ result: r, busy: false, problem: null, source: 'x' }} showMapped onDirections={() => {}} />);
  expect(screen.getByText(/mapped from aerial photos and never checked/)).toBeTruthy();
  expect(screen.getByText('Unverified water, 2 within 5 km')).toBeTruthy();
  expect(screen.getByText(/^Unverified dam · .* · mapped, never checked$/)).toBeTruthy();
  expect(screen.getByText(/^Unverified tank · /)).toBeTruthy();
  // D22: a tank or a dam inside the dashed ring, not a question mark; the word Unverified stays (D8).
  expect(screen.getAllByTestId(/^glyph-/).map((g) => g.props.testID).sort()).toEqual(['glyph-dam', 'glyph-tank']);
  expect(screen.queryByText('?')).toBeNull();
});

test('no water data for the place: says which way to get it', async () => {
  await render(<Water state={{ result: null, busy: false, problem: 'No water data on the phone for this place. Download its district in Offline maps.', source: null }} showMapped={false} onDirections={() => {}} />);
  expect(screen.getByText(/Download its district in Offline maps/)).toBeTruthy();
});

test('dots on the map: every hydrant in view and never a tank or dam, or none at all when there are too many', async () => {
  const all = await hydrantsIn(WATER, [job.lon - 0.01, job.lat - 0.01, job.lon + 0.01, job.lat + 0.01]);
  expect(all!.map((w) => w.id).sort()).toEqual([1, 2, 3, 4]);
  expect(await hydrantsIn(table(Array.from({ length: DOTS + 1 }, (_, i) => [i + 1, 'hydrant', i, 0, null])), [144, -39, 145, -38])).toBeNull();
});

test('the dotted line follows the road, is left off for a hydrant close by, and one that fails does not stop the other', async () => {
  const r = await findWater(job, WATER, engine(), 'x');
  const [a, b, far] = r.hydrants, asked: string[] = [];
  const e: Engine = { ...engine(), async route(json) {
    asked.push(json);
    if (asked.length === 1) throw new Error('no way');
    return JSON.stringify({ trip: { legs: [{ shape: 'A?A?' }] } }); // four numbers: two points
  } };
  const lines = await roadLines(job, [a, b, { ...far, road: { metres: 20, seconds: 3 } }], e, 'file:///x.tar');
  expect(asked).toHaveLength(2);
  expect(JSON.parse(asked[0]).locations).toEqual([job, { lat: a.lat, lon: a.lon }]);
  expect(lines).toHaveLength(1);
  expect(lines[0].id).toBe(b.id); // whose way it is, though the first one failed
  expect(lines[0].line).toHaveLength(2);
});

test('water marked on a deployment is left out before ranking, the lists stay full, and each says how many (N17)', async () => {
  const p = (e: number, n: number) => at(e, n);
  const marked = [
    { id: 1, kind: 'hydrant' as const, point: p(80, 0), state: 'empty' as const, at: 0 },
    { id: 5, kind: 'dam' as const, point: p(300, 300), state: 'cant-use' as const, at: 0 },
    { id: 2, kind: 'dam' as const, point: p(0, 150), state: 'empty' as const, at: 0 }, // a dam 2, not hydrant 2
  ];
  const r = await findWater(job, WATER, engine(), 'x', undefined, () => true, marked);
  assert(r.hydrants.map((w) => w.id), [2, 3, 4]);
  assert(r.mapped.map((w) => w.id), [6]);
  expect(r.left).toEqual({ hydrants: 1, mapped: 1 });
  await render(<Water state={{ result: r, busy: false, problem: null, source: 'x' }} showMapped onDirections={() => {}} />);
  expect(screen.getByTestId('left-hydrants').props.children).toBe("1 you marked empty or can't use, not listed");
  expect(screen.getByTestId('left-mapped').props.children).toBe("1 you marked empty or can't use, not listed");
  // No deployment: nothing left out, and no line.
  const plain = await findWater(job, WATER, engine(), 'x');
  expect(plain.left).toBeUndefined();
  expect(plain.hydrants[0].id).toBe(1);
});

function assert(got: number[], want: number[]) { expect(got).toEqual(want); }
