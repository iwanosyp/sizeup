// The browser build's location (web/geolocation.ts), against a made-up browser.
import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';

type Err = { code: number; message: string };
const b = { list: 'prompt' as string | null, fail: null as Err | null, asked: 0, options: null as PositionOptions | null, stored: new Map<string, string>() };
const here = { timestamp: Date.now(), coords: { latitude: -38, longitude: 144, accuracy: 10 } };
const get = (ok: (p: unknown) => void, no: (e: Err) => void, o: PositionOptions) => { b.asked++; b.options = o; if (b.fail) no(b.fail); else ok(here); return 1; };
Object.defineProperty(globalThis, 'navigator', { configurable: true, value: {
  permissions: { query: async () => { if (!b.list) throw new Error('none'); return { state: b.list }; } },
  geolocation: { getCurrentPosition: get, watchPosition: get, clearWatch: () => {} },
} });
Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
  getItem: (k: string) => b.stored.get(k) ?? null, setItem: (k: string, v: string) => b.stored.set(k, v), removeItem: (k: string) => b.stored.delete(k),
} });
let n = 0;
/** The page opened afresh. */
const visit = (): Promise<typeof import('../web/geolocation.ts')> => import(`../web/geolocation.ts?${n++}`);
const DENIED = { code: 1, message: 'denied' }, NONE = { code: 2, message: 'no position' };
beforeEach(() => { Object.assign(b, { list: 'prompt', fail: null, asked: 0, options: null }); b.stored.clear(); });

for (const list of ['prompt', null]) test(`allowed once is allowed, on the next visit too, when the browser's list says ${list}`, async () => {
  b.list = list;
  let g = await visit();
  assert.equal((await g.getForegroundPermissionsAsync()).granted, false);
  assert.equal(b.asked, 0); // looking asks nothing
  assert.equal((await g.requestForegroundPermissionsAsync()).granted, true);
  assert.equal((await g.getForegroundPermissionsAsync()).granted, true);
  g = await visit();
  assert.equal((await g.getForegroundPermissionsAsync()).granted, true);
  assert.deepEqual([...b.stored.values()], ['1']); // never the position
});

test('refused is refused', async () => {
  b.fail = DENIED;
  const g = await visit();
  assert.equal((await g.requestForegroundPermissionsAsync()).granted, false);
  assert.equal((await g.getForegroundPermissionsAsync()).granted, false);
});

test('allowed, with no position yet, is not a no', async () => {
  b.fail = NONE;
  const g = await visit();
  assert.equal((await g.requestForegroundPermissionsAsync()).granted, true);
  assert.equal((await g.getForegroundPermissionsAsync()).granted, true);
});

test('taken back since: the watch says so, and it is asked for again', async () => {
  await (await visit()).requestForegroundPermissionsAsync();
  const g = await visit();
  b.fail = DENIED;
  let said = 0;
  (await g.watchPositionAsync({ accuracy: 6 }, () => {}, () => said++)).remove();
  assert.equal(said, 1);
  assert.equal((await g.getForegroundPermissionsAsync()).granted, false);
});

test('directions ask for the GPS, not a rough position', async () => {
  (await (await visit()).watchPositionAsync({ accuracy: 6 }, () => {})).remove();
  assert.equal(b.options?.enableHighAccuracy, true);
});

test('a watch that stays silent: it asks outright for any position, then for the GPS first, starts the watch again, and stops when told', async (t) => {
  t.mock.timers.enable({ apis: ['setInterval', 'Date'], now: 1_000_000 });
  const geo = navigator.geolocation, was = { watch: geo.watchPosition, get: geo.getCurrentPosition };
  let watches = 0, noGps = false; const asked: boolean[] = [], got: number[] = [];
  Object.assign(geo, {
    watchPosition: () => ++watches, // never answers
    getCurrentPosition: (ok: (p: unknown) => void, no: (e: Err) => void, o: PositionOptions) => { asked.push(!!o.enableHighAccuracy); if (o.enableHighAccuracy && noGps) no(NONE); else ok(here); },
  });
  const sec = async (n: number) => { for (let i = 0; i < n; i++) { t.mock.timers.tick(1000); for (let k = 0; k < 9; k++) await Promise.resolve(); } };
  const w = await (await visit()).watchPositionAsync({ accuracy: 6 }, (p) => got.push(p.coords.accuracy));
  await sec(3);
  assert.deepEqual([asked, got], [[], []]);
  await sec(1);
  assert.deepEqual([asked, got], [[false], [10]]); // the first: whatever comes soonest
  noGps = true;
  await sec(4);
  assert.deepEqual([asked, got], [[false, true, false], [10, 10]]); // then the GPS, and without one, the rest
  assert.equal(watches, 1);
  Object.assign(geo, { getCurrentPosition: (_ok: unknown, no: (e: Err) => void) => no(NONE) });
  await sec(22);
  assert.equal(watches, 2);
  w.remove();
  const n = got.length;
  Object.assign(geo, { getCurrentPosition: (ok: (p: unknown) => void) => ok(here) });
  await sec(30);
  assert.deepEqual([got.length, watches], [n, 2]);
  Object.assign(geo, { watchPosition: was.watch, getCurrentPosition: was.get });
});

test('the address list never brings up the question', async () => {
  await (await visit()).requestForegroundPermissionsAsync();
  const g = await visit();
  b.asked = 0;
  await assert.rejects(g.getCurrentPositionAsync());
  assert.equal(b.asked, 0);
  b.list = 'granted';
  assert.ok(await g.getCurrentPositionAsync());
});
