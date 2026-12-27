/// <reference types="jest" />
// N3: district packs. Download, check, swap, update, remove, and which map a point uses,
// with the phone's files in memory (fs.ts) and the pack host faked.
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { OfflineMaps } from '../../src/OfflineMaps.tsx';
import { mapSource, overState, whereToGet } from '../../src/basemap.ts';
import { dailyUpdate, installed, saveState } from '../../src/packStore.ts';
import { FORMAT, type Manifest, PACKS_URL } from '../../src/packs.ts';
import * as fs from './fs.ts';

jest.mock('expo-file-system', () => require('./fs.ts'));
jest.mock('expo-asset', () => ({ Asset: { fromModule: () => ({ downloadAsync: async () => ({ localUri: 'file:///asset' }) }) } }));
const mockNet = { wifi: true };
jest.mock('expo-network', () => ({
  NetworkStateType: { WIFI: 'WIFI', CELLULAR: 'CELLULAR' },
  getNetworkStateAsync: async () => ({ type: mockNet.wifi ? 'WIFI' : 'CELLULAR' }),
}));

const HOST = 'https://packs.example';
const DRYSDALE = { lat: -38.17, lon: 144.57 };
const BALLARAT = { lat: -37.56, lon: 143.85 };

/** Put a pack version on the fake host; returns its manifest. */
function publish(district: string, version: string, map: string, addr: string): Manifest {
  const files = {} as Manifest['files'];
  for (const [name, body] of [['basemap.pmtiles', map], ['addresses.sqlite', addr], ['water.sqlite', 'WATER-' + district], ['routing.tar', 'ROUTES-' + district], ['roads.sqlite', 'ROADS-' + district], ['topo.pmtiles', 'LINES-' + district]] as const) {
    const b = Buffer.from(body);
    const h = fs.sha(b);
    const path = `d${district}-${name.split('.')[0]}.${h.slice(0, 12)}.${name.split('.')[1]}`;
    fs.server.set(`${HOST}/${path}`, b);
    files[name] = { size: b.length, sha256: h, path };
  }
  const m: Manifest = { format: FORMAT, district, version, built: '2026-12-24', bounds: [0, 0, 0, 0], files, sources: {} };
  manifests[district] = m;
  return m;
}
let manifests: Record<string, Manifest> = {};

beforeEach(() => {
  fs.reset(); manifests = {}; mockNet.wifi = true;
  global.fetch = jest.fn(async (u: string) => {
    const d = /\/d(\d\d)-manifest\.json$/.exec(u)?.[1];
    const m = d && manifests[d];
    return m ? { ok: true, status: 200, json: async () => m } : { ok: false, status: 404, json: async () => ({}) };
  }) as never;
});

const dl = () => fs.fetched.map((u) => u.replace(HOST + '/', ''));
const NOW = new Date('2026-12-24T12:00:00').getTime();

test('with no host of its own, it uses maps.sizeup.au', async () => {
  await render(<OfflineMaps suggest="07" now={NOW} onBack={() => {}} />);
  expect(await screen.findByText(/Leave empty for the default \(https:\/\/maps\.sizeup\.au\)/)).toBeTruthy();
  expect(screen.queryByText(/No pack host is set up yet/)).toBeNull();
});

test('no pack host at all: says so, and nothing can be downloaded', async () => {
  await saveState({ lastCheck: 0, host: '' });
  await render(<OfflineMaps suggest="07" now={NOW} onBack={() => {}} />);
  expect(await screen.findByText(/No pack host is set up yet/)).toBeTruthy();
  await fireEvent.press(screen.getByText('See the download size'));
  expect(await screen.findByText('No pack host is set yet.')).toBeTruthy();
});

test('your district is offered, downloaded on Wi-Fi, checked, and ready offline', async () => {
  await saveState({ lastCheck: 0, host: HOST });
  publish('07', 'v1', 'MAP-ONE', 'ADDR-ONE');
  await render(<OfflineMaps suggest="07" now={NOW} onBack={() => {}} />);
  expect(await screen.findByText('Your area')).toBeTruthy();
  await fireEvent.press(await screen.findByText('See the download size'));
  await fireEvent.press(await screen.findByText(/^Download \(0\.0 MB\)$/));
  expect(await screen.findByText('District 7 is on the phone and ready offline.')).toBeTruthy();
  expect(screen.getByText('On the phone: map, addresses, water and roads from 2026-12-24.')).toBeTruthy();
  const p = await installed();
  expect(p.map((x) => [x.district, x.version])).toEqual([['07', 'v1']]);
  expect(fs.disk.get('file:///doc/packs/d07/basemap.pmtiles')!.toString()).toBe('MAP-ONE');
  expect([...fs.disk.keys()].some((k) => k.endsWith('.new'))).toBe(false);
});

test('off Wi-Fi it asks first; waiting downloads nothing', async () => {
  await saveState({ lastCheck: 0, host: HOST });
  publish('07', 'v1', 'MAP-ONE', 'ADDR-ONE');
  mockNet.wifi = false;
  await render(<OfflineMaps suggest="07" now={NOW} onBack={() => {}} />);
  await fireEvent.press(await screen.findByText('See the download size'));
  await fireEvent.press(await screen.findByText(/^Download/));
  expect(await screen.findByText(/not on Wi-Fi/)).toBeTruthy();
  await fireEvent.press(screen.getByText('Wait for Wi-Fi'));
  expect(dl()).toEqual([]);
  await fireEvent.press(screen.getByText(/^Download/));
  await fireEvent.press(await screen.findByText('Use mobile data'));
  expect(await screen.findByText('District 7 is on the phone and ready offline.')).toBeTruthy();
});

test('a file that fails its checksum is thrown away and the old pack stays', async () => {
  await saveState({ lastCheck: 0, host: HOST });
  publish('07', 'v1', 'MAP-ONE', 'ADDR-ONE');
  await render(<OfflineMaps suggest="07" now={NOW} onBack={() => {}} />);
  await fireEvent.press(await screen.findByText('See the download size'));
  await fireEvent.press(await screen.findByText(/^Download/));
  await screen.findByText('District 7 is on the phone and ready offline.');

  const m2 = publish('07', 'v2', 'MAP-TWO', 'ADDR-ONE');
  fs.server.set(`${HOST}/${m2.files['basemap.pmtiles'].path}`, Buffer.from('MAP-TWX')); // same size, wrong bytes
  fs.fetched.length = 0;
  await fireEvent.press(screen.getByText('Check for an update'));
  await fireEvent.press(await screen.findByText(/^Update/));
  expect(await screen.findByText('basemap.pmtiles did not match its checksum. Try again later.')).toBeTruthy();
  expect(dl()).toEqual([m2.files['basemap.pmtiles'].path]); // only the changed file
  const p = await installed();
  expect(p[0].version).toBe('v1');
  expect(fs.disk.get('file:///doc/packs/d07/basemap.pmtiles')!.toString()).toBe('MAP-ONE');
  expect([...fs.disk.keys()].some((k) => k.endsWith('.new'))).toBe(false);
});

test('an update swaps in only the changed file; remove takes the district away', async () => {
  await saveState({ lastCheck: 0, host: HOST });
  publish('07', 'v1', 'MAP-ONE', 'ADDR-ONE');
  await render(<OfflineMaps suggest="07" now={NOW} onBack={() => {}} />);
  await fireEvent.press(await screen.findByText('See the download size'));
  await fireEvent.press(await screen.findByText(/^Download/));
  await screen.findByText('District 7 is on the phone and ready offline.');
  publish('07', 'v2', 'MAP-ONE', 'ADDR-TWO');
  fs.fetched.length = 0;
  await fireEvent.press(screen.getByText('Check for an update'));
  await fireEvent.press(await screen.findByText(/^Update/));
  await screen.findByText('District 7 is on the phone and ready offline.');
  expect(dl()).toEqual([manifests['07'].files['addresses.sqlite'].path]);
  expect((await installed())[0].version).toBe('v2');
  expect(await screen.findByText('Up to date.')).toBeTruthy();

  await fireEvent.press(screen.getByText('Remove'));
  expect(await screen.findByText('District 7 removed.')).toBeTruthy();
  expect(await installed()).toEqual([]);
});

test('a district with no pack on the host says so', async () => {
  await saveState({ lastCheck: 0, host: HOST });
  await render(<OfflineMaps suggest={null} now={NOW} onBack={() => {}} />);
  await fireEvent.press(await screen.findByText('Another district'));
  const sizes = await screen.findAllByText('See the download size');
  expect(sizes).toHaveLength(21);
  await fireEvent.press(sizes[0]);
  expect(await screen.findByText('There is no pack for district 2 yet.')).toBeTruthy();
});

test('daily update: once a day, on Wi-Fi only', async () => {
  await saveState({ lastCheck: 0, host: HOST });
  const { install } = jest.requireActual('../../src/packStore.ts');
  await install(HOST, publish('07', 'v1', 'MAP-ONE', 'ADDR-ONE'));
  publish('07', 'v2', 'MAP-TWO', 'ADDR-ONE');

  mockNet.wifi = false;
  expect(await dailyUpdate(NOW)).toBeNull();
  expect((await installed())[0].version).toBe('v1');

  mockNet.wifi = true;
  expect(await dailyUpdate(NOW)).toBe('Offline maps updated: District 7.');
  expect((await installed())[0].version).toBe('v2');

  publish('07', 'v3', 'MAP-THREE', 'ADDR-ONE');
  expect(await dailyUpdate(NOW + 3600_000)).toBeNull(); // checked an hour ago
  expect(await dailyUpdate(NOW + 25 * 3600_000)).toBe('Offline maps updated: District 7.');
});

test('the map for a point comes from the pack whose district holds it', async () => {
  // Nothing downloaded: the Bellarine test map, which does not reach Ballarat.
  expect(await mapSource(DRYSDALE)).toMatchObject({ key: 'built-in', missing: null });
  expect(await mapSource(BALLARAT)).toMatchObject({ key: 'built-in', missing: '15' });
  // Interstate and out at sea there is no district to download; just off a beach is neither.
  for (const p of [{ lat: -33.86, lon: 151.2 }, { lat: -38.6, lon: 144.5 }]) {
    expect(await mapSource(p)).toMatchObject({ missing: null, outside: true });
    expect(whereToGet(p)).toBe('Sizeup covers Victoria only.');
  }
  const offBeach = { lat: -38.2735, lon: 144.53 };
  expect(await mapSource(offBeach)).toMatchObject({ missing: null, outside: false });
  expect(whereToGet(offBeach)).toMatch(/just over Victoria's border or coast/);
  expect(whereToGet(BALLARAT)).toMatch(/Download its district/);
  // In the box, but in districts 15 and 8, which the files carried in the app may not cover.
  expect(await mapSource({ lat: -38.05, lon: 144.22 })).toMatchObject({ key: 'built-in', missing: '15' });
  expect(await mapSource({ lat: -38.335, lon: 144.74 })).toMatchObject({ key: 'built-in', missing: '08' });

  await saveState({ lastCheck: 0, host: HOST });
  const { install } = jest.requireActual('../../src/packStore.ts');
  await install(HOST, publish('07', 'v1', 'MAP-SEVEN', 'A7'));
  await install(HOST, publish('15', 'v1', 'MAP-FIFTEEN', 'A15'));
  expect(await mapSource(DRYSDALE)).toMatchObject({ key: '07:v1', missing: null });
  expect(await mapSource(BALLARAT)).toMatchObject({ key: '15:v1', missing: null });
  expect(await mapSource({ lat: -36.76, lon: 144.28 })).toMatchObject({ missing: '02' }); // Bendigo, with no district 2 pack
  await act(async () => {});
});

test('downloads from maps.sizeup.au carry the fixed Sizeup label; a host set by hand never gets it', async () => {
  const { fetchManifest, install } = jest.requireActual('../../src/packStore.ts');
  const sent = () => (global.fetch as jest.Mock).mock.calls.map((c) => c[1].headers['X-Sizeup-App']);
  const m = publish('07', 'v1', 'MAP-ONE', 'ADDR-ONE');
  for (const f of Object.values(m.files)) fs.server.set(`${PACKS_URL}/${f.path}`, fs.server.get(`${HOST}/${f.path}`)!);
  await fetchManifest(PACKS_URL, '07');
  await install(PACKS_URL, m);
  expect(sent()).toEqual(['1']);
  expect(fs.labels).toEqual(Array(6).fill({ 'X-Sizeup-App': '1' }));

  await fetchManifest(HOST, '15');
  await install(HOST, publish('15', 'v1', 'MAP-FIFTEEN', 'A15'));
  expect(sent()).toEqual(['1', undefined]);
  expect(fs.labels.slice(6)).toEqual(Array(6).fill({}));
});

test('the incidents map: the state under the district, each layer named once, and one set of labels', () => {
  const st = JSON.parse(JSON.stringify(require('../../assets/map/style.json')));
  const all = overState(st, 'pmtiles://state');
  const ids = all.layers.map((l) => l.id);
  expect(new Set(ids).size).toBe(ids.length);
  expect(all.sources.state).toMatchObject({ url: 'pmtiles://state' });
  // The state's land and water lie under the district's; the district starts where the state's tiles end.
  expect(ids.indexOf('state-water')).toBeLessThan(ids.indexOf('earth'));
  for (const l of all.layers) {
    if (l.source === 'protomaps') expect(l.minzoom).toBeGreaterThanOrEqual(10);
    if (l.source === 'state' && l.type === 'symbol' && !l.id.startsWith('state-places_')) expect(l.maxzoom).toBeLessThanOrEqual(10);
  }
});
