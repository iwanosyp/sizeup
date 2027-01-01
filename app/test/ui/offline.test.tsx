/// <reference types="jest" />
// N3: district packs. Download, check, swap, update, remove, and which map a point uses,
// with the phone's files in memory (fs.ts) and the pack host faked.
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { Platform } from 'react-native';
import { OfflineMaps } from '../../src/OfflineMaps.tsx';
import { mapSource, overState, whereToGet } from '../../src/basemap.ts';
import { dailyUpdate, fetchManifest, install, installed, saveState } from '../../src/packStore.ts';
import { FORMAT, type Manifest, PACKS_URL } from '../../src/packs.ts';
import * as fs from './fs.ts';

jest.mock('expo-file-system', () => require('./fs.ts'));
jest.mock('expo-asset', () => ({ Asset: { fromModule: () => ({ downloadAsync: async () => ({ localUri: 'file:///asset' }) }) } }));
// The files the app carries aren't in the repo, so they are stood in for by name.
jest.mock('../../src/builtIn.ts', () => ({ builtIn: async (name: string) => ({ uri: 'file:///carried/' + name }), piecesOf: async () => null }));
jest.mock('../../assets/map/state.pmtiles', () => 1, { virtual: true });
jest.mock('../../src/Satellite.tsx', () => ({ useSatellite: () => ({ on: false }) }));
const mockNet = { wifi: true, type: null as string | null };
jest.mock('expo-network', () => ({
  NetworkStateType: { WIFI: 'WIFI', CELLULAR: 'CELLULAR', UNKNOWN: 'UNKNOWN' },
  getNetworkStateAsync: async () => ({ type: mockNet.type ?? (mockNet.wifi ? 'WIFI' : 'CELLULAR') }),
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
/** Put directions for all of Victoria on the fake host. */
function publishVic() {
  const b = Buffer.from('ROUTES-VIC'), h = fs.sha(b), path = `vic-routing.${h.slice(0, 12)}.tar`, was = global.fetch;
  fs.server.set(`${HOST}/${path}`, b);
  const vic = { format: 1, district: 'vic', version: 'r1', built: '2026-12-29', files: { 'routing.tar': { size: b.length, sha256: h, path } }, sources: {} };
  global.fetch = jest.fn(async (u: string) => (u.endsWith('/vic-routing-manifest.json') ? { ok: true, status: 200, json: async () => vic } : was(u))) as never;
}
let manifests: Record<string, Manifest> = {};

beforeEach(() => {
  require('../../src/downloads.ts').forgetDownloads();
  fs.reset(); jest.requireActual('../../src/packStore.ts').forgetPacks(); manifests = {}; mockNet.wifi = true;
  global.fetch = jest.fn(async (u: string) => {
    const d = /\/d(\d\d)-manifest\.json$/.exec(u)?.[1];
    const m = d && manifests[d];
    return m ? { ok: true, status: 200, json: async () => m } : { ok: false, status: 404, json: async () => ({}) };
  }) as never;
});

const dl = () => fs.fetched.map((u) => u.replace(HOST + '/', ''));
const NOW = new Date('2026-12-24T12:00:00').getTime();

test('there is no pack host to set: packs come from maps.sizeup.au (F6)', async () => {
  await render(<OfflineMaps suggest="07" now={NOW} onBack={() => {}} />);
  expect(await screen.findByText('There are no offline maps for District 7 yet.')).toBeTruthy(); // asked for straight away (F33)
  expect(screen.queryByText(/Pack host/)).toBeNull();
  expect((global.fetch as jest.Mock).mock.calls.map((c) => c[0])).toEqual(expect.arrayContaining(['https://maps.sizeup.au/d07-manifest.json', 'https://maps.sizeup.au/vic-routing-manifest.json']));
});

test('the map server failing is said in plain words, with no code (W10)', async () => {
  global.fetch = jest.fn(async () => ({ ok: false, status: 503, json: async () => ({}) })) as never;
  await render(<OfflineMaps suggest="07" now={NOW} onBack={() => {}} />);
  expect((await screen.findAllByText('The map server has a problem. Try again later.')).length).toBeGreaterThan(0);
  expect(screen.queryByText(/503/)).toBeNull();
});

test('your district is offered, downloaded on Wi-Fi, checked, and ready offline', async () => {
  await saveState({ lastCheck: 0, host: HOST });
  publish('07', 'v1', 'MAP-ONE', 'ADDR-ONE');
  await render(<OfflineMaps suggest="07" now={NOW} onBack={() => {}} />);
  expect(await screen.findByText(/Your area is District 7\./)).toBeTruthy();
  expect(screen.getByText('Chosen: District 7.')).toBeTruthy(); // your area, chosen to start with
  await fireEvent.press(await screen.findByText(/^Download District 7, 0\.0 MB$/));
  expect(await screen.findByText('District 7 is on the phone and ready offline.')).toBeTruthy();
  expect(screen.getByText('On this phone: map, addresses, water and roads from 2026-12-24.')).toBeTruthy();
  const p = await installed();
  expect(p.map((x) => [x.district, x.version])).toEqual([['07', 'v1']]);
  expect(fs.disk.get('file:///doc/packs/d07/basemap.pmtiles')!.toString()).toBe('MAP-ONE');
  expect([...fs.disk.keys()].some((k) => k.endsWith('.new'))).toBe(false);
});

test('D78: directions across districts download once, come with the districts, and every route uses them', async () => {
  const { vicRouting } = require('../../src/packStore.ts');
  await saveState({ lastCheck: 0, host: HOST });
  publish('07', 'v1', 'MAP-ONE', 'ADDR-ONE');
  const b = Buffer.from('ROUTES-VIC'), h = fs.sha(b), path = `vic-routing.${h.slice(0, 12)}.tar`;
  fs.server.set(`${HOST}/${path}`, b);
  const vic = { format: 1, district: 'vic', version: 'r1', built: '2026-12-29', files: { 'routing.tar': { size: b.length, sha256: h, path } }, sources: {} };
  global.fetch = jest.fn(async (u: string) => {
    if (u.endsWith('/vic-routing-manifest.json')) return { ok: true, status: 200, json: async () => vic };
    const d = /\/d(\d\d)-manifest\.json$/.exec(u)?.[1];
    const m = d && manifests[d];
    return m ? { ok: true, status: 200, json: async () => m } : { ok: false, status: 404, json: async () => ({}) };
  }) as never;
  const v = await render(<OfflineMaps suggest="07" now={NOW} onBack={() => {}} />);
  expect(await v.findByTestId('vic-routing-get')).toBeTruthy();
  // With a district: both, one after the other.
  await fireEvent.press(await v.findByText(/^Download District 7, /));
  expect(await v.findByText('District 7 and directions for all of Victoria are on the phone and ready offline.')).toBeTruthy();
  expect(dl()).toContain(path);
  const got = await vicRouting();
  expect(got?.m.version).toBe('r1');
  expect(fs.disk.get('file:///doc/packs/vic/routing.tar')!.toString()).toBe('ROUTES-VIC');
  await waitFor(() => expect(v.queryByTestId('vic-routing')).toBeNull()); // nothing left to get, so nothing said (D111)
});

test('a phone that had its district first is offered the directions on their own, and only until they are there (D111)', async () => {
  const { install, vicRouting } = jest.requireActual('../../src/packStore.ts');
  await saveState({ lastCheck: 0, host: HOST });
  await install(HOST, publish('02', 'v1', 'MAP-02', 'ADDR-02'));
  publishVic();
  await render(<OfflineMaps suggest={null} now={NOW} onBack={() => {}} />);
  expect(await screen.findByText("Directions for all of Victoria aren't on this phone yet.")).toBeTruthy();
  await fireEvent.press(screen.getByTestId('vic-routing-get'));
  expect(await screen.findByText('Directions for all of Victoria are on the phone and ready offline.')).toBeTruthy();
  expect(await vicRouting()).not.toBeNull();
  await waitFor(() => expect(screen.queryByTestId('vic-routing')).toBeNull());
});

test('in a browser: its own word for Wi-Fi or mobile data, and where it has none, Sizeup asks and never says the phone is off Wi-Fi (D111)', async () => {
  const { network } = jest.requireActual('../../src/packStore.ts');
  const os = jest.replaceProperty(Platform, 'OS', 'web' as never), nav = globalThis.navigator as unknown as { connection?: unknown }, was = nav.connection;
  const says = (type?: string) => { Object.defineProperty(nav, 'connection', { value: type && { type }, configurable: true, writable: true }); return network(); };
  mockNet.type = 'UNKNOWN';
  try {
    expect([await says('wifi'), await says('ethernet'), await says('cellular'), await says('unknown'), await says()]).toEqual(['wifi', 'wifi', 'other', 'unknown', 'unknown']);
    await saveState({ lastCheck: 0, host: HOST });
    publish('07', 'v1', 'MAP-ONE', 'ADDR-ONE');
    await render(<OfflineMaps suggest="07" now={NOW} onBack={() => {}} />);
    await fireEvent.press(await screen.findByText(/^Download District 7/));
    expect(await screen.findByText("This browser can't tell if you're on Wi-Fi. Download 0.0 MB now?")).toBeTruthy();
    expect(screen.queryByText(/not on Wi-Fi/)).toBeNull();
    expect(dl()).toEqual([]);
    await fireEvent.press(screen.getByText('Download now'));
    expect(await screen.findByText('District 7 is on the phone and ready offline.')).toBeTruthy();
  } finally { os.restore(); mockNet.type = null; Object.defineProperty(nav, 'connection', { value: was, configurable: true, writable: true }); }
});

test('off Wi-Fi it asks first; waiting downloads nothing', async () => {
  await saveState({ lastCheck: 0, host: HOST });
  publish('07', 'v1', 'MAP-ONE', 'ADDR-ONE');
  mockNet.wifi = false;
  await render(<OfflineMaps suggest="07" now={NOW} onBack={() => {}} />);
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
  await fireEvent.press(await screen.findByText(/^Download/));
  await screen.findByText('District 7 is on the phone and ready offline.');

  const m2 = publish('07', 'v2', 'MAP-TWO', 'ADDR-ONE');
  fs.server.set(`${HOST}/${m2.files['basemap.pmtiles'].path}`, Buffer.from('MAP-TWX')); // same size, wrong bytes
  fs.fetched.length = 0;
  await fireEvent.press(screen.getByText('Check again'));
  await fireEvent.press(await screen.findByText(/^Update, /));
  expect(await screen.findByText('The download was damaged. Try again.')).toBeTruthy();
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
  await fireEvent.press(await screen.findByText(/^Download/));
  await screen.findByText('District 7 is on the phone and ready offline.');
  publish('07', 'v2', 'MAP-ONE', 'ADDR-TWO');
  fs.fetched.length = 0;
  await fireEvent.press(screen.getByText('Check again'));
  await fireEvent.press(await screen.findByText(/^Update, /));
  await screen.findByText('District 7 is on the phone and ready offline.');
  expect(dl()).toEqual([manifests['07'].files['addresses.sqlite'].path]);
  expect((await installed())[0].version).toBe('v2');
  expect(await screen.findByText('Up to date.', {}, { timeout: 15000 })).toBeTruthy(); // the check after an update can be slow when every test runs at once, or a pack build shares the machine

  await fireEvent.press(screen.getByText('Remove'));
  expect(screen.getByText('Remove District 7?')).toBeTruthy();
  await fireEvent.press(screen.getByText('Remove map'));
  expect(await screen.findByText('District 7 removed.')).toBeTruthy();
  expect(await installed()).toEqual([]);
}, 30_000);

test('B19: installed maps show Update with size straight away and Update all updates them together', async () => {
  await saveState({ lastCheck: 0, host: HOST });
  await install(HOST, publish('02', 'v1', 'MAP-02', 'ADDR-02'));
  await install(HOST, publish('07', 'v1', 'MAP-07', 'ADDR-07'));
  publish('02', 'v2', 'MAP-02-NEW', 'ADDR-02');
  publish('07', 'v2', 'MAP-07-NEW', 'ADDR-07');
  await render(<OfflineMaps suggest={null} now={NOW} onBack={() => {}} />);
  expect(await screen.findByText(/^Update all, /)).toBeTruthy();
  expect(screen.queryByText('Check for an update')).toBeNull();
  expect(screen.getAllByText(/^Update, /)).toHaveLength(2);
  await fireEvent.press(screen.getByText(/^Update all, /));
  await waitFor(async () => expect((await installed()).map((x) => [x.district, x.version])).toEqual([['02', 'v2'], ['07', 'v2']]));
});

test('a district with no pack on the host says so', async () => {
  await saveState({ lastCheck: 0, host: HOST });
  await render(<OfflineMaps suggest={null} now={NOW} onBack={() => {}} />);
  expect(screen.queryByText(/Working out the download size/)).toBeNull(); // nothing chosen
  await fireEvent.press(await screen.findByText('Choose from a list'));
  expect(screen.getAllByRole('checkbox')).toHaveLength(21);
  await fireEvent.press(screen.getByRole('checkbox', { name: 'District 2' }));
  expect(await screen.findByText('There are no offline maps for District 2 yet.')).toBeTruthy();
});

test('Around my area downloads your district and its neighbours one after another, listed in order (F22, V6)', async () => {
  await saveState({ lastCheck: 0, host: HOST });
  for (const d of ['06', '07', '14', '15']) publish(d, 'v1', 'MAP-' + d, 'ADDR-' + d);
  await render(<OfflineMaps suggest="07" now={NOW} onBack={() => {}} />);
  await fireEvent.press(await screen.findByText('Around my area'));
  expect(screen.getByText('Chosen: 4 districts.')).toBeTruthy();
  await fireEvent.press(await screen.findByText(/^Download 4 districts, /));
  expect(await screen.findByText('4 districts are on the phone and ready offline.')).toBeTruthy();
  expect((await installed()).map((p) => p.district).sort()).toEqual(['06', '07', '14', '15']);
  const heads = screen.getAllByText(/^District \d+$/).map((t) => t.props.children);
  expect(heads).toEqual(['District 6', 'District 7', 'District 14', 'District 15']);
  // All of them chosen again: nothing new to fetch.
  await fireEvent.press(screen.getByText('Around my area'));
  expect(screen.queryByText(/^Download/)).toBeNull();
  expect(screen.getAllByText('Up to date.')).toHaveLength(5); // the choice, and each district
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
  // Nothing downloaded: the app carries no district, District 7 included (D119).
  expect(await mapSource(DRYSDALE)).toMatchObject({ key: 'missing:07', pack: null, missing: '07' });
  expect(await mapSource(null)).toMatchObject({ key: 'none', pack: null, missing: null, outside: false });
  expect(await mapSource(BALLARAT)).toMatchObject({ key: 'missing:15', missing: '15' }); // a key of its own, so its map is never kept as another's
  // Interstate and out at sea there is no district to download; just off a beach is neither.
  for (const p of [{ lat: -33.86, lon: 151.2 }, { lat: -38.6, lon: 144.5 }]) {
    expect(await mapSource(p)).toMatchObject({ missing: null, outside: true });
    expect(whereToGet(p)).toBe('Sizeup covers Victoria only.');
  }
  const offBeach = { lat: -38.2735, lon: 144.53 };
  expect(await mapSource(offBeach)).toMatchObject({ missing: null, outside: false });
  expect(whereToGet(offBeach)).toMatch(/just over Victoria's border or coast/);
  expect(whereToGet(BALLARAT)).toMatch(/Download its district/);
  expect(await mapSource({ lat: -38.05, lon: 144.22 })).toMatchObject({ key: 'missing:15', missing: '15' });
  expect(await mapSource({ lat: -38.335, lon: 144.74 })).toMatchObject({ key: 'missing:08', missing: '08' });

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
  // The photo's place (N26): the state's roads and names over it zoomed out, and closer in under the district's ground, as before.
  const far = all.layers.filter((l) => l.id.startsWith('state-far-'));
  expect(far.length).toBeGreaterThan(20);
  for (const l of far) { expect(ids.indexOf(l.id)).toBeGreaterThan(ids.indexOf('water')); expect(l.maxzoom).toBeLessThanOrEqual(10); }
  for (const l of st.layers.filter((x: { source?: string }) => x.source === 'protomaps')) expect(ids.some((i) => i === `state-${l.id}` || i === `state-far-${l.id}`)).toBe((l.minzoom ?? 0) < 10 || l.type !== 'symbol');
});

test('the background check (D56) is the same daily check, and waits while a job is open', async () => {
  const { runDaily, setJobOpen } = jest.requireActual('../../src/backgroundUpdate.ts');
  await saveState({ lastCheck: 0, host: HOST });
  const { install } = jest.requireActual('../../src/packStore.ts');
  await install(HOST, publish('07', 'v1', 'MAP-ONE', 'ADDR-ONE'));
  publish('07', 'v2', 'MAP-TWO', 'ADDR-ONE');
  setJobOpen(true);
  expect(await runDaily(NOW)).toBe(false);
  expect((await installed())[0].version).toBe('v1');
  setJobOpen(false);
  expect(await runDaily(NOW)).toBe(true);
  expect((await installed())[0].version).toBe('v2');
});

test('F28: a map with no offline map here offers that district, asks before mobile data, and fills in once it is down', async () => {
  const { NoMap, forgetGetting } = require('../../src/GetDistrict.tsx');
  forgetGetting();
  await saveState({ lastCheck: 0, host: HOST });
  publish('15', 'v1', 'MAP-15', 'ADDR-15');
  mockNet.wifi = false;
  const src = await mapSource(BALLARAT);
  expect(src.missing).toBe('15');
  await render(<NoMap src={src} />);
  expect(screen.getByText('No offline map here.')).toBeTruthy();
  await fireEvent.press(screen.getByLabelText('Download District 15'));
  expect(await screen.findByText(/^Not on Wi-Fi\. District 15 is/)).toBeTruthy();
  expect(dl()).toEqual([]); // nothing until asked
  await fireEvent.press(screen.getByText('Use mobile data'));
  expect(await screen.findByText('District 15 is on the phone. The map fills in now.')).toBeTruthy();
  expect((await installed()).map((p) => p.district)).toEqual(['15']);
  expect((await mapSource(BALLARAT)).missing).toBeNull();
});

test("a district got from a map brings directions for all of Victoria with it, and says so (D78)", async () => {
  const { NoMap, forgetGetting } = require('../../src/GetDistrict.tsx');
  const { vicRouting } = require('../../src/packStore.ts');
  forgetGetting();
  await saveState({ lastCheck: 0, host: HOST });
  publish('15', 'v1', 'MAP-15', 'ADDR-15');
  publishVic();
  mockNet.wifi = false;
  await render(<NoMap src={await mapSource(BALLARAT)} />);
  await fireEvent.press(screen.getByLabelText('Download District 15'));
  expect(await screen.findByText(/^Not on Wi-Fi\. District 15 is .*, with directions for all of Victoria\.$/)).toBeTruthy();
  await fireEvent.press(screen.getByText('Use mobile data'));
  expect(await screen.findByText('District 15 is on the phone. The map fills in now.')).toBeTruthy();
  expect(await vicRouting()).toBeTruthy();
});

test('a map that moves takes its streets from the district it is over, when that is on the phone, and says when it is not', async () => {
  const { useMapAlong } = require('../../src/mapParts.tsx');
  const { districts } = require('../../src/basemap.ts');
  await saveState({ lastCheck: 0, host: HOST });
  await install(HOST, publish('15', 'v1', 'MAP-15', 'ADDR-15'));
  await install(HOST, publish('07', 'v1', 'MAP-07', 'ADDR-07'));
  const GEELONG = { lat: -38.149, lon: 144.361 }, FAR = { lat: -36.76, lon: 144.28 }; // Bendigo: not on the phone
  let got: any;
  const Probe = ({ at }: { at: object }) => { got = useMapAlong(GEELONG, at, 'night', { w: 400, h: 600 }); return null; };
  const v = await render(<Probe at={GEELONG} />);
  await waitFor(() => expect(got.src?.key).toBe('07:v1'));
  expect(got.style.sources.state).toBeTruthy(); // the rest of Victoria under it: never black past the edge
  await v.rerender(<Probe at={BALLARAT} />);
  await waitFor(() => expect(got.src?.key).toBe('15:v1'));
  expect(got.past).toBeNull();
  (global.fetch as jest.Mock).mockClear();
  await v.rerender(<Probe at={FAR} />);
  await waitFor(() => expect(got.src?.key).toBe('07:v1'));
  await waitFor(() => expect(got.past).toMatch(/^Past the offline map here: rough map only\. Download District 2 /));
  expect(global.fetch).not.toHaveBeenCalled(); // looking there asks for nothing (D96)
  expect(districts.length).toBe(21);
});

test('two districts asked for and only one there: it says which came, and offers the other again (X16)', async () => {
  const { NoMap, forgetGetting } = require('../../src/GetDistrict.tsx');
  forgetGetting();
  await saveState({ lastCheck: 0, host: HOST });
  publish('15', 'v1', 'MAP-15', 'ADDR-15');
  const src = await mapSource(BALLARAT);
  await render(<NoMap src={src} also={['16']} />);
  await fireEvent.press(await screen.findByLabelText('Download Districts 15 and 16'));
  expect(await screen.findByText('District 15 is on the phone. The map fills in now.')).toBeTruthy();
  expect(screen.getByText("Couldn't download District 16. Try again later.")).toBeTruthy();
  publish('16', 'v1', 'MAP-16', 'ADDR-16');
  await fireEvent.press(screen.getByLabelText('Download District 16'));
  expect(await screen.findByText('Districts 15 and 16 are on the phone. The map fills in now.')).toBeTruthy();
  expect((await installed()).map((p) => p.district)).toEqual(['15', '16']);
});

test('F31: downloads carry on after Offline maps closes, and say how far along they are anywhere', async () => {
  const { downloadLine, downloads, downloading } = require('../../src/downloads.ts');
  await saveState({ lastCheck: 0, host: HOST });
  for (const d of ['06', '07', '14', '15']) publish(d, 'v1', 'MAP-' + d, 'ADDR-' + d);
  let went = false;
  const a = await render(<OfflineMaps suggest="07" now={NOW} onBack={() => { went = true; }} step={{ name: 'Setup, step 3 of 3', onBack: () => {} }} />);
  expect(screen.getByRole('radio', { name: /^All of Victoria/ }).props.accessibilityState.checked).toBe(true); // in setup, all of them to start with (F35)
  await fireEvent.press(screen.getByText('Around my area'));
  let open = () => {};
  fs.gate.hold = new Promise<void>((ok) => { open = ok; });
  const btn = await screen.findByText(/^Download, [\d.]+ [MG]B$/);
  expect(screen.getByText(/^Downloads in the background\./)).toBeTruthy();
  void fireEvent.press(btn); // not awaited: it runs until the last district is down
  await act(async () => { for (let i = 0; i < 20; i++) await new Promise((ok) => setTimeout(ok, 5)); });
  expect(downloading()).toBe(true);
  expect(went).toBe(true); // on to the address screen while they come down
  expect(downloadLine(downloads())).toMatch(/^Downloading District 6, 1 of 4/);
  expect(screen.getByText('Carry on, still downloading')).toBeTruthy();
  await act(async () => { a.unmount(); });
  fs.gate.hold = null; open();
  for (let i = 0; i < 50 && downloading(); i++) await act(async () => { await new Promise((ok) => setTimeout(ok, 10)); });
  expect(downloading()).toBe(false);
  expect(downloads().said).toBe('4 districts are on the phone and ready offline.');
  expect((await installed()).map((p) => p.district).sort()).toEqual(['06', '07', '14', '15']);
});

test('F36: the districts on the way to a job, along the route or a straight line, in order', () => {
  const { districtsOnWay } = require('../../src/GetDistrict.tsx');
  const { districts, } = require('../../src/basemap.ts');
  const { districtOf } = require('../../src/packs.ts');
  const geelong = { lat: -38.15, lon: 144.36 }, ballarat = { lat: -37.56, lon: 143.85 };
  const a = districtOf(districts, geelong), b = districtOf(districts, ballarat);
  const way = districtsOnWay(geelong, ballarat);
  expect(way[0]).toBe(a);
  expect(way[way.length - 1]).toBe(b);
  expect(a).not.toBe(b);
  expect(districtsOnWay(geelong, geelong)).toEqual([a]);
});


test('N26: a pack with an aerial photo gives every map both photos; one without has none, rather than a photo of somewhere else', async () => {
  const { mapStyle } = require('../../src/basemap.ts'), { photoOf } = require('../../src/satellite.ts'), { install } = jest.requireActual('../../src/packStore.ts');
  await saveState({ lastCheck: 0, host: null });
  const plain = publish('07', 'v1', 'MAP-ONE', 'ADDR-ONE');
  for (const f of Object.values(plain.files)) fs.server.set(`${PACKS_URL}/${f.path}`, fs.server.get(`${HOST}/${f.path}`)!);
  const b = Buffer.from('WIDE'), photo = { size: b.length, sha256: fs.sha(b), path: 'd07-aerial.x.pmtiles' };
  fs.server.set(`${PACKS_URL}/${photo.path}`, b);
  await install(PACKS_URL, { ...plain, version: 'v2', files: { ...plain.files, 'aerial.pmtiles': photo }, sharp: 'aerial/2026' });
  const src = await mapSource(DRYSDALE);
  for (const mode of ['night', 'day']) expect(photoOf(await mapStyle(src, mode))).toEqual({ wide: 'pmtiles://file:///doc/packs/d07/aerial.pmtiles', sharp: 'https://maps.sizeup.au/aerial/2026/{z}/{x}/{y}.webp' });
  await install(PACKS_URL, { ...plain, version: 'v3' });
  expect(fs.disk.has('file:///doc/packs/d07/aerial.pmtiles')).toBe(false);
  expect(photoOf(await mapStyle(await mapSource(DRYSDALE), 'night'))).toBeNull();
});

test('N26: an older Sizeup saved the list without fetching the photo: the district still works, and the photo is fetched next', async () => {
  const { mapStyle } = require('../../src/basemap.ts'), { photoOf } = require('../../src/satellite.ts'), { install } = jest.requireActual('../../src/packStore.ts');
  await saveState({ lastCheck: 0, host: HOST });
  const m = publish('07', 'v1', 'MAP-ONE', 'ADDR-ONE');
  const b = Buffer.from('WIDE');
  fs.server.set(`${HOST}/d07-aerial.x.pmtiles`, b);
  m.files['aerial.pmtiles'] = { size: b.length, sha256: fs.sha(b), path: 'd07-aerial.x.pmtiles' }; m.sharp = 'aerial/2026';
  await install(HOST, m);
  for (const spoil of [() => fs.disk.delete('file:///doc/packs/d07/aerial.pmtiles'), () => fs.disk.set('file:///doc/packs/d07/aerial.pmtiles', Buffer.from('WI'))]) {
    spoil();
    require('../../src/packStore.ts').forgetPacks(); // as on the next launch: the list is kept in memory (speed plan, P5)
    expect((await installed()).map((p) => p.district)).toEqual(['07']); // hydrants, addresses and map all still there
    const src = await mapSource(DRYSDALE);
    expect(src.pack?.district).toBe('07');
    expect(photoOf(await mapStyle(src, 'night'))).toBeNull(); // until then
    fs.fetched.length = 0;
    await dailyUpdate(NOW);
    expect(dl()).toEqual(['d07-aerial.x.pmtiles']); // only the photo
    expect(photoOf(await mapStyle(await mapSource(DRYSDALE), 'night'))?.wide).toBe('pmtiles://file:///doc/packs/d07/aerial.pmtiles');
    await saveState({ lastCheck: 0, host: HOST });
  }
});

test('N26: another district downloaded without a photo still has none, never District 7\'s', async () => {
  const { photoOf } = require('../../src/satellite.ts'), { mapStyle } = require('../../src/basemap.ts'), { install } = jest.requireActual('../../src/packStore.ts');
  await saveState({ lastCheck: 0, host: HOST });
  await install(HOST, publish('08', 'v1', 'MAP-08', 'ADDR-08'));
  const pack = (await installed()).find((p) => p.district === '08')!;
  expect(photoOf(await mapStyle({ key: 'x', pack, missing: null, outside: false }, 'night'))).toBeNull();
});

test('D119: files copied out by a Sizeup that carried District 7 come off the phone; the state map and downloaded districts stay', async () => {
  const { dropOldCopies } = jest.requireActual('../../src/builtIn.ts');
  await saveState({ lastCheck: 0, host: HOST });
  await install(HOST, publish('07', 'v1', 'MAP-07', 'ADDR-07'));
  for (const n of ['addresses.sqlite', 'routing.tar', 'basemap.pmtiles.tmp', 'state.pmtiles']) fs.disk.set(`file:///doc/${n}`, Buffer.from('x'));
  dropOldCopies();
  expect([...fs.disk.keys()].filter((k) => /^file:\/\/\/doc\/[^/]+$/.test(k))).toEqual(['file:///doc/state.pmtiles']);
  require('../../src/packStore.ts').forgetPacks();
  expect((await installed()).map((p) => p.district)).toEqual(['07']);
});

test('P11: a job in a district not on the phone gets the rough state map alone, never District 7\'s street map; P13: the rough map has the full one\'s layers', async () => {
  const { mapStyle, stateStyle, roughStyle } = require('../../src/basemap.ts');
  const carried = jest.spyOn(require('../../src/builtIn.ts'), 'builtIn');
  await saveState({ lastCheck: 0, host: HOST });
  await install(HOST, publish('07', 'v1', 'MAP-07', 'ADDR-07'));
  const bendigo = await mapSource({ lat: -36.757, lon: 144.279 });
  expect(bendigo.missing).toBe('02');
  carried.mockClear();
  for (const st of [await mapStyle(bendigo, 'night'), await stateStyle(bendigo, 'night')]) {
    const urls = Object.values((st as { sources: Record<string, { url?: string }> }).sources).map((x) => x.url).filter(Boolean);
    expect(urls.length).toBeGreaterThan(0);
    for (const u of urls) expect(u).toBe('pmtiles://file:///carried/state.pmtiles');
  }
  expect(carried.mock.calls.map((c) => c[0])).not.toContain('basemap.pmtiles');
  // The street map put over the rough one keeps every layer, so it can swap in place.
  const ids = (st: { layers: { id: string }[] }) => st.layers.map((l) => l.id);
  const drysdale = await mapSource(DRYSDALE);
  expect(ids(await roughStyle('night', true))).toEqual(ids(await stateStyle(drysdale, 'night')));
  expect(ids(await roughStyle('day'))).toEqual(ids(await mapStyle(drysdale, 'day')));
});

test('D96: a district not on the phone reads its street map over the internet, with the state map under it; a stored one never asks', async () => {
  const { mapStyle, stateStyle, roughStyle, onlineIn, forgetOnline } = require('../../src/basemap.ts');
  forgetOnline();
  await saveState({ lastCheck: 0, host: HOST });
  const m = publish('15', 'v1', 'MAP-15', 'ADDR-15');
  global.fetch = jest.fn(async (u: string) => {
    const d = /\/d(\d\d)-manifest\.json$/.exec(u)?.[1];
    return d && manifests[d] ? { ok: true, status: 200, json: async () => manifests[d] } : { ok: false, status: 404, json: async () => ({}) };
  }) as never;
  const asked = () => (global.fetch as jest.Mock).mock.calls.map((c) => c[0]);
  type St = { sources: Record<string, { url?: string }>; layers: { id: string }[]; metadata?: object };
  const ballarat = await mapSource(BALLARAT);
  const job: St = await mapStyle(ballarat, 'night'), all: St = await stateStyle(ballarat, 'night');
  for (const st of [job, all]) {
    expect(onlineIn(st)).toBe('15');
    expect(st.sources.protomaps.url).toBe(`pmtiles://${HOST}/${m.files['basemap.pmtiles'].path}`);
    expect(st.sources.state.url).toBe('pmtiles://file:///carried/state.pmtiles');
    // The rough map shown first has the same layers, so it becomes this one on the same map.
    expect(st.layers.map((l) => l.id)).toEqual((await roughStyle('night', true) as St).layers.map((l) => l.id));
  }
  // The manifest is asked for once, and nothing but it: the map reads the pieces itself.
  expect(asked()).toEqual([`${HOST}/d15-manifest.json`]);
  // A stored district never asks.
  await install(HOST, publish('07', 'v1', 'MAP-07', 'ADDR-07'));
  (global.fetch as jest.Mock).mockClear();
  await mapStyle(await mapSource(DRYSDALE), 'night');
  await stateStyle(await mapSource(DRYSDALE), 'night');
  expect(asked()).toEqual([]);
  // No signal: the rough state map, in the same shape, not the street map.
  forgetOnline();
  global.fetch = jest.fn(async () => { throw new Error('offline'); }) as never;
  const rough: St = await mapStyle(ballarat, 'night');
  expect(onlineIn(rough)).toBeNull();
  expect(rough.sources.protomaps.url).toBe('pmtiles://file:///carried/state.pmtiles');
  expect(rough.layers.map((l) => l.id)).toEqual(job.layers.map((l) => l.id));
});

test('D105: an area that isn\'t a numbered district is found again once it is on the phone', async () => {
  await saveState({ lastCheck: 0, host: HOST });
  const { install } = jest.requireActual('../../src/packStore.ts');
  await install(HOST, publish('zz-made-up', 'v1', 'MAP', 'ADDR'));
  await install(HOST, publish('07', 'v1', 'MAP-SEVEN', 'A7'));
  require('../../src/packStore.ts').forgetPacks(); // as on the next launch: read from the folders
  expect((await installed()).map((p) => p.district)).toEqual(['07', 'zz-made-up']);
});

test('the daily check is not used up with no signal (X17)', async () => {
  const { install, loadState } = jest.requireActual('../../src/packStore.ts');
  await saveState({ lastCheck: 0, host: HOST });
  await install(HOST, publish('07', 'v1', 'MAP-ONE', 'ADDR-ONE'));
  publish('07', 'v2', 'MAP-TWO', 'ADDR-ONE');
  const there = global.fetch;
  global.fetch = jest.fn(async () => { throw new Error('no signal'); }) as never;
  expect(await dailyUpdate(NOW)).toBeNull();
  expect((await loadState()).lastCheck).toBe(0);
  global.fetch = there;
  expect(await dailyUpdate(NOW + 60_000)).toBe('Offline maps updated: District 7.');
});
