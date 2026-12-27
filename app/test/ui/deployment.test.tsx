/// <reference types="jest" />
// Strike team marks, step 2 (N17, docs/strike-team-plan.md): the deployment map. Against the real
// screens with the phone's parts stood in, as in checks.test.tsx. Made-up jobs and places only (G5).
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { AppState, BackHandler, Linking } from 'react-native';
import { phone, resetPhone } from '../../__mocks__/expo-location.ts';
import App from '../../App.tsx';
import { markedWater } from '../../src/markedWaterStore.ts';
import { addMark, markWater, moveMark, readDeployment, removeMark, start, writeDeployment } from '../../src/deployment.ts';
import { readPast, writePast } from '../../src/pastDeployment.ts';
import { LOCATION, PRIVACY } from '../../src/safety.ts';
import * as fs from './fs.ts';
import { press } from './stack.ts';

const mockState = {
  launch: null as null | { action: string; data: string | null; text: string | null },
  roads: null as unknown, there: { limits: null as unknown, source: null as string | null, missing: false }, looked: [] as unknown[], centre: [144.6, -37.494] as [number, number],
};

jest.mock('@expo-google-fonts/atkinson-hyperlegible', () => ({ useFonts: () => [true], AtkinsonHyperlegible_400Regular: 1, AtkinsonHyperlegible_700Bold: 2 }));
jest.mock('expo-clipboard', () => ({ getStringAsync: jest.fn(async () => '') }));
jest.mock('../../modules/sizeup-intent', () => ({
  takeLaunch: () => { const l = mockState.launch; mockState.launch = null; return l; },
  onNewIntent: () => ({ remove() {} }),
  launchText: (l: { data: string | null; text: string | null } | null) => (l ? [l.data, l.text].filter(Boolean).join('\n') : ''),
}));
jest.mock('expo-file-system', () => require('./fs.ts'));
jest.mock('../../src/basemap.ts', () => ({
  districts: require('../../assets/districts.json').districts,
  mapSource: async () => ({ key: 'built-in', pack: null, missing: null }),
  mapStyle: async () => ({ version: 8, sources: {}, layers: [] }),
}));
const mockNone = { summary: null, closures: null, source: null, problem: null, fetched: null, closureNote: null, busy: false, snapshot: null, limits: null, refresh: () => {} };
jest.mock('../../src/roadsStore.ts', () => ({ useRoads: () => mockState.roads ?? mockNone, useLimits: (p: unknown) => { mockState.looked.push(p); return mockState.there; }, useOnWay: () => undefined }));
jest.mock('../../modules/sizeup-routing', () => ({}));
const mockNoLines: never[] = [];
const mockInView = { list: [], tooMany: false };
const mockWaterIn = { list: [] as { id: number; kind: string; lat: number; lon: number; verified: string | null; substance: string | null }[], tooMany: false };
jest.mock('../../src/waterStore.ts', () => ({
  useWater: () => ({ result: null, busy: false, problem: null, source: null }),
  useHydrantsIn: () => mockInView,
  useWaterIn: () => mockWaterIn,
  useRoadLines: () => mockNoLines,
  filesFor: async () => null,
}));
jest.mock('../../src/packStore.ts', () => ({ installed: async () => [], onPacksChanged: () => () => {}, dailyUpdate: async () => null }));
jest.mock('../../src/addresses.ts', () => ({ addressPacks: async () => [], localities: async () => [], suggest: async () => [], findAddress: async () => ({ level: 'none' }),
  nearestLocality: async (p: { lat: number }) => (p.lat < -37.9 && p.lat > -38 ? 'LARA' : null) }));
jest.mock('../../src/settings.ts', () => ({
  DEFAULTS: { area: null, notice: 0, view: 'ahead', look: 'night', marker: 'arrow', sound: true, arrows: true, contours: false, truck: null }, NOTICE: 1,
  loadSettings: async () => ({ area: null, notice: 1, view: 'ahead', look: 'night', marker: 'arrow', sound: true, arrows: true, contours: false, truck: null }),
  saveSettings: async () => {},
}));
jest.mock('@maplibre/maplibre-react-native', () => {
  const React = require('react');
  const { View } = require('react-native');
  const Map = React.forwardRef((props: { children?: unknown }, ref: unknown) => {
    React.useImperativeHandle(ref, () => ({ getCenter: async () => mockState.centre }));
    return React.createElement(View, { ...props, testID: 'map' }, props.children);
  });
  const Camera = React.forwardRef((_p: unknown, ref: unknown) => { React.useImperativeHandle(ref, () => ({ easeTo() {}, jumpTo() {} })); return null; });
  return {
    Map, Camera,
    Marker: (p: { id: string; children?: unknown }) => React.createElement(View, { ...p, testID: 'marker-' + p.id }, p.children),
    GeoJSONSource: (p: { id: string; children?: unknown }) => React.createElement(View, { ...p, testID: 'source-' + p.id }, p.children),
    Layer: (p: { id: string }) => React.createElement(View, { testID: 'layer-' + p.id }),
    Images: () => null,
  };
});

type Back = (e: never) => boolean | null | undefined;
let backs: Back[] = [];
let asked: string[] = [];
const FILE = 'file:///doc/deployment.json';
const T0 = Date.UTC(2027, 0, 10, 2, 0);

beforeEach(() => {
  mockState.launch = null; mockState.roads = null; mockState.there = { limits: null, source: null, missing: false }; mockState.looked = [];
  fs.reset();
  resetPhone(); phone.granted = true;
  backs = []; asked = [];
  jest.spyOn(Linking, 'openURL').mockImplementation(async () => {});
  jest.spyOn(BackHandler, 'addEventListener').mockImplementation((_e: string, fn: Back) => {
    backs.push(fn);
    return { remove: () => { backs = backs.filter((x) => x !== fn); } };
  });
  jest.spyOn(AppState, 'addEventListener').mockImplementation(() => ({ remove: () => {} }) as never);
  global.fetch = jest.fn((u: string) => { asked.push(String(u)); return Promise.reject(new Error('no signal')); }) as never;
});
afterEach(() => jest.restoreAllMocks());

const pressBack = () => act(async () => { for (const h of [...backs].reverse()) if (h({} as never)) return; });
/** The truck's position, as the phone's GPS would give it. */
const fix = (lat: number, lon: number, accuracy = 8, age = 0) => act(async () => { for (const l of phone.listeners) l({ timestamp: Date.now() - age, coords: { latitude: lat, longitude: lon, accuracy, speed: 0, heading: null } }); });
const saved = (d = start(T0)) => fs.disk.set(FILE, Buffer.from(writeDeployment(d)));

test('a deployment is started from the Menu, and is still open after a restart', async () => {
  const first = await render(<App />);
  await screen.findByText("Where's the job?");
  await press('Start a deployment');
  expect(await screen.findByTestId('deployment-map')).toBeTruthy();
  expect(fs.disk.has(FILE)).toBe(true);
  await first.unmount();
  await render(<App />);
  expect(await screen.findByTestId('deployment-map')).toBeTruthy();
  expect(screen.queryByText("Where's the job?")).toBeNull();
});

test('a page opens a job on top, and Finish job goes back to the deployment, unchanged', async () => {
  saved();
  const before = fs.disk.get(FILE)!.toString();
  mockState.launch = { action: 'android.intent.action.VIEW', data: 'geo:-37.5,144.6', text: null };
  await render(<App />);
  expect(await screen.findByText('-37.50000, 144.60000')).toBeTruthy();
  await press(/^Finish job/);
  await fireEvent.press(screen.getAllByText('Finish job').at(-1)!);
  expect(await screen.findByTestId('deployment-map')).toBeTruthy();
  expect(fs.disk.get(FILE)!.toString()).toBe(before);
});

test('Find a place shows the address screen over the deployment, and Back returns to it', async () => {
  saved();
  await render(<App />);
  await fireEvent.press(await screen.findByText('Find a place'));
  expect(await screen.findByLabelText(/^Find a place\. Address, coordinates or grid reference/)).toBeTruthy();
  await pressBack();
  expect(await screen.findByTestId('deployment-map')).toBeTruthy();
});

test('the menu is on the strip, as on a job, and the layers button has only layers (D46)', async () => {
  saved();
  await render(<App />);
  await screen.findByTestId('deployment-map');
  await fireEvent.press(screen.getByLabelText('Map layers'));
  expect(screen.getByText('Wind arrows: on')).toBeTruthy();
  expect(screen.queryByLabelText('Finish deployment')).toBeNull();
  expect(screen.getAllByLabelText('Menu')).toHaveLength(1);
  await fireEvent.press(screen.getByLabelText('Close'));
  const open = () => screen.queryByRole('header', { name: 'Menu' });
  for (const close of [() => fireEvent.press(screen.getByLabelText('Menu')), () => fireEvent.press(screen.getByLabelText('Map')), pressBack]) {
    await fireEvent.press(screen.getByLabelText('Menu'));
    expect(open()).toBeTruthy();
    expect(screen.getByLabelText('Finish deployment')).toBeTruthy();
    await close();
    expect(open()).toBeNull();
  }
});

/** One made-up closure and one low bridge near -37.5, 144.6. */
const someRoads = (fetched = Date.now()) => ({ ...mockNone, fetched, source: 'District 7 pack', snapshot: { format: 1, fetched, source: '', items: [{ id: '1', road: 'TEST ROAD', type: 'Flooding', subtype: 'Flood On Road', status: 'Active', impact: 'Road closed', description: 'Water over the road.', updated: null, at: [[144.61, -37.5], [144.62, -37.5]] }] },
  limits: { roads: [], spots: [{ id: 5, kind: 'bridge', name: 'LOW ROAD', height: 2.7, load: null, lon: 144.6, lat: -37.495, updated: '2019-03-01' }] } });
const drawn = () => (screen.queryByTestId('source-road-marks')?.props.data.features ?? []).filter((f: { geometry: { type: string } }) => f.geometry.type === 'Point').map((f: { properties: { id: string } }) => f.properties.id);

test('closures and limits are on the map, counted and measured from the truck, and Back puts a tapped one away (D47)', async () => {
  saved(); mockState.roads = someRoads();
  await render(<App />);
  await screen.findByTestId('deployment-map');
  await screen.findByTestId('map');
  expect(drawn().sort()).toEqual(['c1', 'p5h']);
  expect(screen.queryByTestId('road-count')).toBeNull(); // nothing to be near to yet
  await fix(-37.5, 144.6);
  expect(await screen.findByText('1 closed, 1 limit. Show all')).toBeTruthy();
  await fireEvent.press(screen.getByTestId('road-count'));
  expect(screen.getByText('Back to the truck')).toBeTruthy();
  await fireEvent(screen.getByTestId('source-road-marks'), 'press', { nativeEvent: { features: [{ geometry: { type: 'Point' }, properties: { id: 'c1' } }] }, stopPropagation() {} });
  expect(screen.getByText('Road closed: flood on road')).toBeTruthy();
  expect(screen.getByText(/^Test Road, .* from the truck$/)).toBeTruthy();
  await pressBack();
  expect(screen.queryByTestId('mark-bar')).toBeNull();
  expect(screen.getByTestId('deployment-map')).toBeTruthy();
});

test('each switch lasts for the deployment, through a job on top, and is on again after a restart (D47)', async () => {
  saved(); mockState.roads = someRoads();
  const first = await render(<App />);
  await screen.findByTestId('map');
  await fireEvent.press(screen.getByLabelText('Map layers'));
  await fireEvent.press(screen.getByLabelText('Road hazards'));
  expect(drawn()).toEqual(['p5h']);
  await fireEvent.press(screen.getByLabelText('Limits and fords'));
  expect(drawn()).toEqual([]);
  await fireEvent.press(screen.getByLabelText('Close'));
  await fireEvent.press(screen.getByText('Find a place'));
  await screen.findByLabelText(/^Find a place\. Address, coordinates or grid reference/);
  await pressBack();
  await screen.findByTestId('map');
  expect(drawn()).toEqual([]);
  await first.unmount();
  await render(<App />);
  await screen.findByTestId('map');
  expect(drawn().sort()).toEqual(['c1', 'p5h']);
});

test('closures that are old, and a place with no road data, are said, not left blank (D47)', async () => {
  saved(); mockState.roads = someRoads(Date.now() - 4 * 3600_000); mockState.there = { limits: null, source: null, missing: true };
  await render(<App />);
  expect(await screen.findByText('Road closures not loaded')).toBeTruthy();
  expect(screen.getByText('Limits and fords not loaded')).toBeTruthy();
  expect(drawn()).toEqual(['p5h']);
});

test('one with nothing marked asks first, then leaves no file behind', async () => {
  saved();
  await render(<App />);
  await screen.findByTestId('deployment-map');
  await press('Finish deployment');
  expect(await screen.findByText('Finish this deployment?')).toBeTruthy();
  expect(screen.getByText('Nothing was marked, so nothing is kept.')).toBeTruthy();
  await fireEvent.press(screen.getByText('Keep going'));
  expect(fs.disk.has(FILE)).toBe(true);
  await press('Finish deployment');
  await fireEvent.press(screen.getByText('Finish'));
  expect(await screen.findByText("Where's the job?")).toBeTruthy();
  expect([...fs.disk.keys()].filter((k) => /deployment|past/.test(k))).toEqual([]);
  expect(screen.queryByTestId('just-finished')).toBeNull();
});

test("a file that can't be read is said, never quietly started again", async () => {
  fs.disk.set(FILE, Buffer.from('{"v":1,"star'));
  await render(<App />);
  expect(await screen.findByText(/Couldn't read this deployment's marks/)).toBeTruthy();
  expect(fs.disk.get(FILE)!.toString()).toBe('{"v":1,"star');
});

test('after 24 hours with nothing marked it asks, and Keep it keeps it', async () => {
  saved(start(Date.now() - 25 * 3600_000));
  await render(<App />);
  expect(await screen.findByText('Still on this deployment?')).toBeTruthy();
  await fireEvent.press(screen.getByText('Keep it'));
  expect(screen.queryByText('Still on this deployment?')).toBeNull();
  expect(fs.disk.has(FILE)).toBe(true);
});

test('the truck shows on the map; Open-Meteo is only ever sent the rounded area', async () => {
  saved();
  await render(<App />);
  await screen.findByTestId('deployment-map');
  await act(async () => {});
  await fix(-37.51234, 144.61234);
  expect(await screen.findByTestId('marker-you')).toBeTruthy();
  await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
  const weather = asked.filter((u) => u.includes('open-meteo'));
  expect(weather.length).toBeGreaterThan(0);
  for (const u of weather) {
    expect(u).not.toMatch(/37\.512|144\.612/);
    const [lat, lon] = [/latitude=(-?[\d.]+)/.exec(u)![1], /longitude=(-?[\d.]+)/.exec(u)![1]];
    expect(lat.split('.')[1]?.length ?? 0).toBeLessThanOrEqual(2);
    expect(lon.split('.')[1]?.length ?? 0).toBeLessThanOrEqual(2);
  }
  // CFA's incidents and the hotspots are asked for with nothing about the truck.
  for (const u of asked.filter((x) => !x.includes('open-meteo'))) expect(u).not.toMatch(/37\.5|144\.6/);
});

test('with nothing open, location is not watched on the address screen (D29)', async () => {
  await render(<App />);
  await screen.findByText("Where's the job?");
  await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
  expect(phone.listeners.length).toBe(0);
});

test('the wording says what the app does on a deployment', () => {
  expect(LOCATION).toMatch(/deployment/);
  expect(LOCATION).toMatch(/rounded to about 10 km/);
  expect(LOCATION).toMatch(/never in the background/);
  const by = Object.fromEntries(PRIVACY.map((p) => [p.what, p.detail]));
  expect(by['Where you are']).toMatch(/deployment/);
  expect(by['Weather']).toMatch(/Staging mark, or of the truck/);
  expect(by['Strike team marks']).toMatch(/Past deployments, .*until you delete it/);
  expect(LOCATION).toMatch(/on this phone, until you delete it/);
  const app = require('../../app.json');
  const perm = app.expo.plugins.find((p: unknown) => Array.isArray(p) && p[0] === 'expo-location')[1].locationWhenInUsePermission;
  expect(perm).toMatch(/deployment/);
});

const onDisk = () => readDeployment(fs.disk.get(FILE)!.toString())!;
async function openWithFix(accuracy = 8, age = 0) {
  saved();
  await render(<App />);
  await screen.findByTestId('deployment-map');
  await act(async () => {});
  await fix(-37.5, 144.6, accuracy, age);
}

test('with a good fix, Staging at the truck saves in one tap, shows, and Undo takes it back', async () => {
  await openWithFix();
  await fireEvent.press(screen.getByLabelText('Mark'));
  await fireEvent.press(await screen.findByLabelText('Staging'));
  expect(await screen.findByTestId('saved-strip')).toBeTruthy();
  expect(screen.getByText(/^Staging marked here, /)).toBeTruthy();
  const d = onDisk();
  expect(d.marks).toHaveLength(1);
  expect(d.marks[0]).toMatchObject({ kind: 'staging', how: 'truck', point: { lat: -37.5, lon: 144.6 } });
  expect(screen.getByTestId(`tag-${d.marks[0].id}`)).toBeTruthy();
  await fireEvent.press(screen.getByLabelText(/^Undo: /));
  await act(async () => {});
  expect(onDisk().marks).toHaveLength(0);
  expect(screen.queryByTestId(`tag-${d.marks[0].id}`)).toBeNull();
});

test('a poor fix never saves by itself: it opens Place it and says why', async () => {
  await openWithFix(80);
  await fireEvent.press(screen.getByLabelText('Mark'));
  await fireEvent.press(await screen.findByLabelText('Hazard'));
  expect(await screen.findByText(/GPS is only good to 80 m here/)).toBeTruthy();
  expect(onDisk().marks).toHaveLength(0);
  await fireEvent.press(screen.getByLabelText(/^Save\. Seen /));
  expect(await screen.findByText(/^Hazard, seen /)).toBeTruthy();
  expect(onDisk().marks[0]).toMatchObject({ kind: 'hazard', how: 'placed', point: { lat: -37.494, lon: 144.6 } });
});

test('an old fix never saves by itself either', async () => {
  await openWithFix(8, 40_000);
  await fireEvent.press(screen.getByLabelText('Mark'));
  await fireEvent.press(await screen.findByLabelText('Gate'));
  expect(await screen.findByText(/seconds old\. Place it on the map/)).toBeTruthy();
  await fireEvent.press(screen.getByText('Cancel'));
  expect(onDisk().marks).toHaveLength(0);
});

test('a fire front is placed on the map, with its distance and direction from the truck', async () => {
  await openWithFix();
  await fireEvent.press(screen.getByLabelText('Mark'));
  await fireEvent.press(await screen.findByLabelText('Fire front'));
  expect(await screen.findByRole('header', { name: 'Fire front' })).toBeTruthy();
  await act(async () => { screen.getAllByTestId('map').at(-1)!.props.onRegionIsChanging({ nativeEvent: { center: [144.6, -37.494], zoom: 15 } }); });
  expect(screen.getByText('650 m north of the truck')).toBeTruthy();
  await fireEvent.press(screen.getByLabelText(/^Save\. Seen /));
  expect(await screen.findByText(/^Fire front, seen /)).toBeTruthy();
  expect(onDisk().marks[0]).toMatchObject({ kind: 'front', how: 'placed' });
});

test('fire marks are outlined after 10 minutes, the others after an hour', async () => {
  const t = Date.now();
  let d = start(t - 2 * 3600_000);
  d = addMark(d, 'front', { lat: -37.49, lon: 144.6 }, t - 11 * 60_000, 'placed').after;
  d = addMark(d, 'gate', { lat: -37.4, lon: 144.6 }, t - 30 * 60_000, 'truck').after;
  d = addMark(d, 'hazard', { lat: -37.3, lon: 144.6 }, t - 61 * 60_000, 'truck').after;
  saved(d);
  await render(<App />);
  await screen.findByTestId('deployment-map');
  const [front, gate, hazard] = d.marks;
  expect(screen.getByTestId(`tag-${front.id}-old`)).toBeTruthy();
  expect(screen.getByTestId(`tag-${gate.id}`)).toBeTruthy();
  expect(screen.getByTestId(`tag-${hazard.id}-old`)).toBeTruthy();
});

test('a tapped mark gives its full words; Remove takes it off, and Undo puts it back', async () => {
  const t = Date.now();
  const d = addMark(start(t), 'hazard', { lat: -37.49, lon: 144.6 }, t - 5 * 60_000, 'truck').after;
  saved(d);
  await render(<App />);
  await screen.findByTestId('deployment-map');
  const id = d.marks[0].id;
  await fireEvent.press(screen.getByTestId(`tag-${id}`));
  expect(await screen.findByTestId('mark-strip')).toBeTruthy();
  expect(screen.getByText(/^Marked at the truck, /)).toBeTruthy();
  await fireEvent.press(screen.getByText('Remove'));
  expect(await screen.findByText('Hazard removed')).toBeTruthy();
  expect(onDisk().marks).toHaveLength(0);
  await fireEvent.press(screen.getByLabelText(/^Undo: /));
  await act(async () => {});
  expect(onDisk().marks).toHaveLength(1);
  expect(screen.getByTestId(`tag-${id}`)).toBeTruthy();
});

test("a mark that can't be saved is not shown as saved", async () => {
  await openWithFix();
  const write = jest.spyOn(fs.File.prototype, 'write').mockRejectedValue(new Error('disk full'));
  await fireEvent.press(screen.getByLabelText('Mark'));
  await fireEvent.press(await screen.findByLabelText('Staging'));
  expect(await screen.findByText('Not saved. Is the phone full?')).toBeTruthy();
  expect(screen.queryByTestId('saved-strip')).toBeNull();
  expect(screen.queryAllByTestId(/^tag-/)).toHaveLength(0);
  write.mockRestore();
});

const DAM = { id: 7, kind: 'dam', lat: -37.49, lon: 144.6, verified: null, substance: null };
const HYDRANT = { id: 7, kind: 'hydrant', lat: -37.51, lon: 144.6, verified: '2026-08-14', substance: null };

test("a dam marked Can't use is crossed out, kept by kind and ID, and the note can come off (step 4)", async () => {
  mockWaterIn.list = [DAM, HYDRANT];
  try {
    await openWithFix();
    await act(async () => { screen.getAllByTestId('map').at(-1)!.props.onRegionDidChange({ nativeEvent: { center: [144.6, -37.5], zoom: 15 } }); });
    await fireEvent.press(screen.getByLabelText('Unverified dam'));
    expect(await screen.findByTestId('water-strip')).toBeTruthy();
    expect(screen.getByText('Unverified dam')).toBeTruthy();
    expect(screen.getByText('1.1 km north of the truck, in a straight line.')).toBeTruthy();
    expect(screen.getByText('Mapped, never checked. Vicmap Hydro.')).toBeTruthy();
    await fireEvent.press(screen.getByLabelText("Mark the unverified dam can't use"));
    expect(await screen.findByText(/^Unverified dam marked can't use, /)).toBeTruthy();
    expect(onDisk().water).toEqual([expect.objectContaining({ id: 7, kind: 'dam', state: 'cant-use' })]);
    expect(screen.getByTestId('crossed-dam-7')).toBeTruthy();
    expect(screen.queryByLabelText('Unverified dam')).toBeNull();
    // Hydrant 7 is another point: not crossed out.
    expect(screen.queryByTestId('crossed-hydrant-7')).toBeNull();
    await fireEvent.press(screen.getByTestId('crossed-dam-7'));
    expect(await screen.findByText(/^You marked it can't use, /)).toBeTruthy();
    await fireEvent.press(screen.getByText('Take the note off'));
    await act(async () => {});
    expect(onDisk().water).toEqual([]);
    expect(screen.queryByTestId('crossed-dam-7')).toBeNull();
  } finally { mockWaterIn.list = []; }
});

test('Directions to water opens a job on top, and Finish job comes back with the deployment as it was', async () => {
  const t = Date.now();
  const d = markWaterOn(start(t), t);
  saved(d);
  await render(<App />);
  await screen.findByTestId('deployment-map');
  await fireEvent.press(screen.getByTestId('crossed-hydrant-7'));
  await fireEvent.press(await screen.findByLabelText('Directions to the hydrant'));
  expect(screen.queryByTestId('deployment-map')).toBeNull();
  expect(fs.disk.get(FILE)!.toString()).toBe(writeDeployment(d));
});

function markWaterOn(d: ReturnType<typeof start>, t: number) {
  return markWater(d, { id: 7, kind: 'hydrant', point: { lat: -37.51, lon: 144.6 } }, 'empty', t - 60_000).after;
}

test('marked water lasts through a restart, and is gone for every job once the deployment ends', async () => {
  const t = Date.now();
  saved(markWaterOn(start(t), t));
  await render(<App />);
  await screen.findByTestId('deployment-map');
  expect(markedWater()).toEqual([expect.objectContaining({ id: 7, kind: 'hydrant' })]);
  await press('Finish deployment');
  await fireEvent.press(screen.getByText('Finish'));
  expect(await screen.findByText("Where's the job?")).toBeTruthy();
  expect(fs.disk.has(FILE)).toBe(false);
  expect(markedWater()).toEqual([]);
});

test('marks at one spot share a tag, and each can be opened from it', async () => {
  await openWithFix();
  await fireEvent(screen.getByTestId('deployment-map'), 'layout', { nativeEvent: { layout: { width: 390, height: 600 } } });
  for (const kind of ['Hazard', 'Gate', 'Staging']) {
    await fireEvent.press(screen.getByLabelText('Mark'));
    await fireEvent.press(await screen.findByLabelText(kind));
    await screen.findByText(new RegExp(`^${kind} marked here`));
    await act(async () => { await new Promise((ok) => setTimeout(ok, 5)); });
  }
  const [hazard, gate, staging] = onDisk().marks;
  const tag = screen.getByTestId(`tag-${staging.id}`);
  expect(screen.queryByTestId(`tag-${hazard.id}`)).toBeNull();
  expect(String(tag.props.accessibilityLabel)).toMatch(/Also here: .*Gate.*Hazard|Also here: .*Hazard.*Gate/);
  await fireEvent.press(tag);
  await fireEvent.press(screen.getByTestId(`beside-${hazard.id}`));
  expect(screen.getByTestId(`beside-${gate.id}`)).toBeTruthy();
  await fireEvent.press(screen.getByText('Remove')); await act(async () => {});
  expect(onDisk().marks.map((m) => m.id).sort()).toEqual([gate.id, staging.id].sort());
});

// Near Flinders Peak, the GDA Technical Manual's worked example: its 100 m square is 737 964 in zone 55.
const SQUARE_MIDDLE = { lat: -37.9509, lon: 144.4253 };
async function findGrid(typed: string, truck: [number, number] | null = [-37.94, 144.43]) {
  saved();
  await render(<App />);
  await screen.findByTestId('deployment-map');
  await act(async () => {});
  if (truck) await fix(truck[0], truck[1]);
  await fireEvent.press(screen.getByText('Find a place'));
  await fireEvent.changeText(await screen.findByLabelText(/^Find a place\. Address, coordinates or grid reference/), typed);
}

test('a short grid reference lists every place it fits, nearest to the truck first, and picks none', async () => {
  await findGrid('737 964');
  const read = screen.getByTestId('grid-read').props.children.join('');
  expect(read).toMatch(/^Read as a grid reference, to 100 m\. It fits \d+ places in Victoria\. Nearest to the truck first\.$/);
  const rows = screen.getAllByLabelText(/show on the map$/);
  expect(rows.length).toBeGreaterThan(1);
  expect(rows[0].props.accessibilityLabel).toMatch(/^1\.\d km south of the truck, near Lara, show on the map$/);
  expect(screen.getAllByText(/km .* of the truck$/).length).toBe(rows.length);
  // Still on the list: nothing opened, no directions.
  expect(screen.queryByTestId('grid-where')).toBeNull();
  await fireEvent.press(rows[0]);
  expect(await screen.findByTestId('grid-where')).toBeTruthy();
  expect(screen.getByTestId('grid-where').props.children).toMatch(/of the truck, within 100 m$/);
  expect(screen.getByText('Near Lara')).toBeTruthy();
  // Back to the list, then Back to the deployment.
  await pressBack();
  expect(await screen.findByTestId('grid-read')).toBeTruthy();
});

test('Directions go to the middle of the square, and say within 100 m', async () => {
  await findGrid('737 964');
  await fireEvent.press(screen.getAllByLabelText(/show on the map$/)[0]);
  await fireEvent.press(await screen.findByLabelText('Directions to the middle of the square'));
  expect(await screen.findByText('Grid 737 964, within 100 m')).toBeTruthy();
  expect(screen.queryByTestId('deployment-map')).toBeNull();
});

test('Mark from a grid square places it in the square, never at the truck', async () => {
  await findGrid('737 964');
  await fireEvent.press(screen.getAllByLabelText(/show on the map$/)[0]);
  await fireEvent.press(await screen.findByLabelText('Mark something in this square'));
  expect(await screen.findByText('In the grid square. Say what it is, then place it on the map.')).toBeTruthy();
  expect(screen.queryByText('At the truck. One tap saves it.')).toBeNull();
  await fireEvent.press(screen.getByLabelText('Gate'));
  expect(await screen.findByText(/^Placed in grid square 737 964, within 100 m\./)).toBeTruthy();
  mockState.centre = [SQUARE_MIDDLE.lon, SQUARE_MIDDLE.lat];
  try {
    await fireEvent.press(screen.getByLabelText(/^Save\. Seen /));
    expect(await screen.findByText(/^Gate, seen /)).toBeTruthy();
    expect(onDisk().marks[0]).toMatchObject({ kind: 'gate', how: 'placed', point: SQUARE_MIDDLE });
  } finally { mockState.centre = [144.6, -37.494]; }
});

test('with nothing to measure from, the places are listed in no order, and it says so', async () => {
  await findGrid('737 964', null);
  expect(screen.getByText('No GPS position, Staging mark or area to measure from, so these are in no order.')).toBeTruthy();
  expect(screen.getAllByLabelText(/^Zone 5[45]/).length).toBeGreaterThan(1);
});

test('a full grid reference with its zone is one place; an address is still an address', async () => {
  await findGrid('55 273741 5796489');
  expect(screen.getByTestId('grid-read').props.children.join('')).toBe('Read as a full grid reference in zone 55. It fits 1 place in Victoria.');
  await fireEvent.press(screen.getByLabelText(/show on the map$/));
  await fireEvent.press(await screen.findByLabelText('Directions to this point'));
  expect(await screen.findByText('Grid 273741 5796489')).toBeTruthy();
});

// Past deployments (N24).
const PLACE = { lat: -37.95, lon: 144.42 }, OTHER = { lat: -37.94, lon: 144.43 };
/** Staging, a hazard moved then removed, an empty dam. */
const busy = (t: number) => {
  let d = addMark(start(t), 'staging', PLACE, t + 60_000, 'truck').after;
  d = addMark(d, 'hazard', PLACE, t + 120_000, 'placed').after;
  const id = d.marks[1].id;
  d = removeMark(moveMark(d, id, OTHER, t + 180_000)!.after, id, t + 240_000)!.after;
  return markWater(d, { id: 9, kind: 'dam', point: OTHER }, 'empty', t + 300_000).after;
};
const pastFiles = () => [...fs.disk.keys()].filter((k) => k.includes('past-'));
const openPast = async (t: number, finished = Date.now() - 3600_000) => {
  fs.disk.set(`file:///doc/past-${t}.json`, Buffer.from(writePast({ v: 1, finished, name: 'Lara', deployment: busy(t) })));
  const r = await render(<App />);
  await screen.findByText("Where's the job?");
  await act(async () => {});
  await press('Past deployments');
  await fireEvent.press(await screen.findByTestId(`past-${t}`));
  await screen.findByTestId('past-map');
  return r;
};

test('Finish keeps it, says so, and it opens after a restart with nothing live on it', async () => {
  const t = Date.now() - 7200_000;
  saved(busy(t));
  const first = await render(<App />);
  await screen.findByTestId('deployment-map');
  await press('Finish deployment');
  expect(screen.getByText('It moves to Past deployments, with your 1 mark, 1 water note. It stays on this phone until you delete it.')).toBeTruthy();
  await fireEvent.press(screen.getByText('Finish'));
  expect(await screen.findByTestId('just-finished')).toBeTruthy();
  expect(pastFiles()).toEqual([`file:///doc/past-${t}.json`]);
  expect(fs.disk.has(FILE)).toBe(false);
  await first.unmount();
  await render(<App />);
  await screen.findByText("Where's the job?");
  expect(screen.queryByTestId('just-finished')).toBeNull();
  asked = [];
  await act(async () => {});
  await press('Past deployments');
  expect(await screen.findByText('Lara')).toBeTruthy();
  await fireEvent.press(screen.getByTestId(`past-${t}`));
  await screen.findByTestId('past-map');
  expect(screen.getByText(/^Finished .*Not current$/)).toBeTruthy();
  expect(screen.getAllByTestId(/^tag-/)).toHaveLength(1);
  expect(screen.getByTestId(/^tag-.*-old/)).toBeTruthy();
  expect(screen.queryByTestId('marker-you')).toBeNull();
  expect(markedWater()).toEqual([]);
  expect(asked).toEqual([]);
  expect(phone.listeners.length).toBe(0);
});

test('a timeline line goes to its spot on the map, and a mark goes to its line', async () => {
  const t = Date.now() - 7200_000;
  await openPast(t);
  await press('Timeline');
  const line = (w: string) => screen.getByLabelText(new RegExp(`, ${w}$`));
  for (const w of ['Staging marked', 'Hazard marked', 'Hazard moved', 'Hazard removed', 'Unverified dam marked empty']) expect(line(w)).toBeTruthy();
  // One since moved: shown where it had been, though it isn't on the final map.
  await fireEvent.press(line('Hazard marked'));
  expect(await screen.findByTestId('past-strip')).toBeTruthy();
  expect(screen.getByTestId('marker-past-was').props.lngLat).toEqual([PLACE.lon, PLACE.lat]);
  // Back the other way: the Staging mark, then the dam.
  await fireEvent.press(screen.getByTestId(/^tag-/));
  expect(line('Staging marked').props.accessibilityState).toEqual({ selected: true });
  expect(line('Hazard marked').props.accessibilityState).toEqual({ selected: false });
  await press('Map');
  expect(screen.queryByTestId('marker-past-was')).toBeNull();
  await fireEvent.press(screen.getByTestId('crossed-dam-9'));
  expect(line('Unverified dam marked empty').props.accessibilityState).toEqual({ selected: true });
  // Back: the map, the strip, the list, the address screen.
  await pressBack(); await pressBack();
  expect(screen.queryByTestId('past-strip')).toBeNull();
  await pressBack();
  expect(await screen.findByText('Past deployments')).toBeTruthy();
  await pressBack();
  expect(await screen.findByText("Where's the job?")).toBeTruthy();
});

test('a removed mark goes with its removal, for good', async () => {
  const t = Date.now() - 7200_000;
  await openPast(t);
  await press('Timeline');
  await fireEvent.press(screen.getByLabelText(/, Hazard removed$/));
  await press('Delete Hazard removed');
  expect(screen.getByText('Delete both lines?')).toBeTruthy();
  await fireEvent.press(screen.getAllByText('Delete').at(-1)!);
  await press('Timeline');
  expect(screen.queryByLabelText(/, Hazard removed$/)).toBeNull();
  expect(screen.queryByLabelText(/, Hazard moved$/)).toBeNull();
  expect(readPast(fs.disk.get(`file:///doc/past-${t}.json`)!.toString())!.deployment.gone).toHaveLength(1);
});

test('rename, then delete, which asks first and leaves no file', async () => {
  const t = Date.now() - 7200_000;
  await openPast(t);
  await press('Rename');
  await fireEvent.changeText(screen.getByLabelText('Name'), ' Made up fire ');
  await fireEvent.press(screen.getByText('Save'));
  expect((await screen.findAllByText('Made up fire')).length).toBeTruthy();
  await press('Menu');
  await fireEvent.press(screen.getByLabelText('Delete'));
  expect(screen.getByText('Delete Made up fire?')).toBeTruthy();
  expect(pastFiles()).toHaveLength(1);
  await fireEvent.press(screen.getAllByText('Delete').at(-1)!);
  expect(await screen.findByText(/^None yet/)).toBeTruthy();
  expect(pastFiles()).toEqual([]);
});

test('Carry on opens it again within 24 hours, and is not offered after', async () => {
  const t = Date.now() - 7200_000;
  const r = await openPast(t);
  await press('Carry on this deployment');
  expect(await screen.findByTestId('deployment-map')).toBeTruthy();
  expect(readDeployment(fs.disk.get(FILE)!.toString())).toEqual(busy(t));
  expect(pastFiles()).toEqual([]);
  expect(markedWater()).toHaveLength(1);
  await r.unmount();
  fs.reset();
  await openPast(t - 48 * 3600_000, Date.now() - 25 * 3600_000);
  await press('Menu');
  expect(screen.queryByLabelText('Carry on this deployment')).toBeNull();
});
