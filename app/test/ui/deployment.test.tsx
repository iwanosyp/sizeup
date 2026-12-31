/// <reference types="jest" />
// Strike team marks, step 2 (N17, docs/strike-team-plan.md): the deployment map. Against the real
// screens with the phone's parts stood in, as in checks.test.tsx. Made-up jobs and places only (G5).
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react-native';
import { AppState, BackHandler, Linking, StyleSheet } from 'react-native';
import { phone, resetPhone } from '../../__mocks__/expo-location.ts';
import App from '../../App.tsx';
import { deploymentEdit, markedWater } from '../../src/markedWaterStore.ts';
import { addMark, addNote, markWater, moveMark, readDeployment, removeMark, start, writeDeployment } from '../../src/deployment.ts';
import { readPast, writePast } from '../../src/pastDeployment.ts';
import { PRIVACY_PARTS } from '../../src/policy.ts';
import * as fs from './fs.ts';
import { press } from './stack.ts';
import { setWindow } from './window.ts';
import { forgetHere } from '../../src/useHere.ts';
import { readWarnings } from '../../src/warnings.ts';

const mockState = {
  launch: null as null | { action: string; data: string | null; text: string | null },
  roads: null as unknown, there: { limits: null as unknown, source: null as string | null, missing: false }, looked: [] as unknown[], centre: [144.6, -37.494] as [number, number], mapMissing: null as string | null,
  warnings: null as unknown,
};
jest.mock('../../src/warningsStore.ts', () => ({ useWarnings: () => ({ feed: mockState.warnings, reading: false, failed: !mockState.warnings }) }));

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
  victoriaHere: jest.requireActual('../../src/basemap.ts').victoriaHere,
  mapSource: async () => ({ key: 'built-in', pack: null, missing: mockState.mapMissing ?? null }),
  mapStyle: async () => ({ version: 8, sources: {}, layers: [] }), stateLater: () => null, onlineIn: () => null, roughShape: () => false,
  stateStyle: async () => ({ version: 8, sources: {}, layers: [] }),
}));
const mockNone = { summary: null, closures: null, source: null, problem: null, fetched: null, closureNote: null, busy: false, snapshot: null, limits: null, refresh: () => {} };
jest.mock('../../src/roadsStore.ts', () => ({ useRoads: () => mockState.roads ?? mockNone, useLimits: (p: unknown) => { mockState.looked.push(p); return mockState.there; }, useOnWay: () => ({ blocks: undefined, gap: null }) }));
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
jest.mock('../../src/packStore.ts', () => ({ installed: async () => [], onPacksChanged: () => () => {}, vicRouting: async () => null, fetchRouting: async () => 'Directions for all of Victoria are not on the pack host yet.', dailyUpdate: async () => null }));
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
    Layer: (p: { id: string }) => { require('./androidLayer.ts').asAndroid(p); return React.createElement(View, { testID: 'layer-' + p.id }); },
    Images: () => null,
  };
});

type Back = (e: never) => boolean | null | undefined;
let backs: Back[] = [];
let asked: string[] = [];
const FILE = 'file:///doc/deployment.json';
const T0 = Date.UTC(2027, 0, 10, 2, 0);

beforeEach(() => {
  mockState.launch = null; mockState.roads = null; mockState.there = { limits: null, source: null, missing: false }; mockState.looked = []; mockState.mapMissing = null; mockState.warnings = null;
  forgetHere();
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

test('F46: Map from the menu shows everything with nothing started; a tapped spot has one button, Directions (D112)', async () => {
  await render(<App />);
  await screen.findByText("Where's the job?");
  await press('Map');
  expect(await screen.findByRole('header', { name: 'Map' })).toBeTruthy();
  expect(screen.getByTestId('deployment-map')).toBeTruthy();
  expect(screen.queryByLabelText('Mark')).toBeNull();
  expect(fs.disk.has(FILE)).toBe(false); // no deployment started
  await act(async () => { screen.getAllByTestId('map').at(-1)!.props.onPress({ nativeEvent: { lngLat: [144.61, -37.52] } }); });
  expect(await screen.findByTestId('spot-strip')).toBeTruthy();
  expect(screen.getByText('-37.52000, 144.61000')).toBeTruthy();
  expect(screen.getByTestId('spot-mark')).toBeTruthy();
  expect(screen.queryByText('New job here')).toBeNull();
  expect(screen.queryByText('Mark here')).toBeNull();
  await fireEvent.press(screen.getByLabelText('Directions to the spot'));
  expect(screen.queryByRole('header', { name: 'Map' })).toBeNull();
  expect(screen.queryByText("Where's the job?")).toBeNull();
});

const zoomTo = (zoom: number) => act(async () => { screen.getAllByTestId('map').at(-1)!.props.onRegionDidChange({ nativeEvent: { center: [144.6, -37.494], zoom } }); });

test('Back on What the icons mean, opened from Map, goes back to Map, and Back again leaves it', async () => {
  await render(<App />);
  await screen.findByText("Where's the job?");
  await press('Map');
  await screen.findByRole('header', { name: 'Map' });
  await fireEvent.press(screen.getByLabelText('Map layers'));
  await fireEvent.press(screen.getByLabelText('What the icons mean'));
  expect(screen.getByTestId('icon-key')).toBeTruthy();
  await fix(-37.5, 144.6); // the map under it carries on
  await pressBack();
  expect(screen.queryByTestId('icon-key')).toBeNull();
  expect(screen.getByRole('header', { name: 'Map' })).toBeTruthy();
  await pressBack();
  expect(screen.queryByRole('header', { name: 'Map' })).toBeNull();
  expect(screen.getByText("Where's the job?")).toBeTruthy();
});

test('the Warnings switch takes warnings off the map, says so, and leaves the spot and the list as they were (D109)', async () => {
  const sq = (d: number) => [[144.6 - d, -37.52 - d], [144.6 + d, -37.52 - d], [144.6 + d, -37.52 + d], [144.6 - d, -37.52 + d], [144.6 - d, -37.52 - d]];
  mockState.warnings = readWarnings({ features: [{ properties: { feedType: 'warning', id: '1', category1: 'Advice', action: 'Stay Informed', location: 'Place 1', updated: new Date().toISOString(), text: 'Made up.', cap: { event: 'Grass Fire' } },
    geometry: { type: 'GeometryCollection', geometries: [{ type: 'Point', coordinates: [144.6, -37.52] }, { type: 'Polygon', coordinates: [sq(0.02)] }] } }] }, Date.now());
  const shapes = () => ['source-warning-areas', 'source-warning-points'].map((id) => screen.queryByTestId(id)?.props.data.features.length ?? 0);
  await render(<App />);
  await screen.findByText("Where's the job?");
  await press('Map');
  await screen.findByTestId('map');
  expect(shapes()).toEqual([1, 1]);
  await fireEvent.press(screen.getByLabelText('Map layers'));
  await fireEvent.press(screen.getByLabelText('Warnings'));
  expect(shapes()).toEqual([0, 0]);
  expect(screen.getByText('Warnings: off')).toBeTruthy();
  await fireEvent.press(screen.getByTestId('stack-close'));
  expect(screen.getByText('Warnings are switched off on the map')).toBeTruthy();
  await act(async () => { screen.getAllByTestId('map').at(-1)!.props.onPress({ nativeEvent: { lngLat: [144.6, -37.52] } }); });
  expect(screen.getByText('Inside an Advice area: Place 1')).toBeTruthy();
  await fireEvent.press(screen.getByLabelText('Map layers'));
  await fireEvent.press(screen.getByLabelText('Warnings'));
  expect(shapes()).toEqual([1, 1]);
  expect(screen.queryByText('Warnings are switched off on the map')).toBeNull();
});

test('zoomed out, closures, hazards, limits and fords come off the map, and it says so (D109)', async () => {
  saved(); mockState.roads = someRoads();
  await render(<App />);
  await screen.findByTestId('map');
  await zoomTo(15);
  expect(drawn().sort()).toEqual(['c1', 'p5h']);
  await zoomTo(6);
  expect(drawn()).toEqual([]);
  expect(screen.getByTestId('zoom-hint')).toHaveTextContent('Zoom in to see water, closures, limits and fords');
  await zoomTo(15);
  expect(drawn().sort()).toEqual(['c1', 'p5h']);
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
  // F43: New job first, over the deployment.
  await fireEvent.press(screen.getByLabelText('Menu'));
  await fireEvent.press(screen.getByTestId('menu-new-job'));
  expect(await screen.findByText('Find a place')).toBeTruthy();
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
  expect(await screen.findByText('1 road closed, 1 limit')).toBeTruthy();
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
  await fireEvent.press(screen.getByLabelText('Height and load limits, fords'));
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
  expect(screen.getByText(/^No limits or fords here: /)).toBeTruthy();
  expect(drawn()).toEqual(['p5h']);
});

test('F49: where the map says a district is missing, limits are not said again', async () => {
  saved(); mockState.there = { limits: null, source: null, missing: true }; mockState.mapMissing = '15';
  await render(<App />);
  expect(await screen.findByText('No offline map here.')).toBeTruthy();
  expect(screen.queryByText(/^No limits or fords here: /)).toBeNull();
});

test('one with nothing marked asks first, then leaves no file behind', async () => {
  saved();
  await render(<App />);
  await screen.findByTestId('deployment-map');
  await press('Finish deployment');
  expect(await screen.findByText('Finish this deployment?')).toBeTruthy();
  expect(screen.getByText('Nothing was marked or noted, so nothing is kept.')).toBeTruthy();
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
  // W9: this one is deleted, with no copy in Past deployments, so the button says Delete, not End.
  await fireEvent.press(screen.getByText('Delete deployment'));
  expect(screen.getByText('Delete this deployment?')).toBeTruthy();
  await fireEvent.press(screen.getByText('Delete'));
  expect([...fs.disk.keys()].filter((k) => /deployment|past/.test(k))).toEqual([]);
});

test('after 24 hours with nothing marked it asks, and Keep it keeps it', async () => {
  saved(start(Date.now() - 25 * 3600_000));
  await render(<App />);
  expect(await screen.findByText('Still on this deployment?')).toBeTruthy();
  await fireEvent.press(screen.getByText('Keep it'));
  expect(screen.queryByText('Still on this deployment?')).toBeNull();
  expect(fs.disk.has(FILE)).toBe(true);
});

test('left open, it asks again a day after the answer (R6)', async () => {
  const woken: ((s: string) => void)[] = [];
  jest.spyOn(AppState, 'addEventListener').mockImplementation((_e: string, fn: unknown) => { woken.push(fn as never); return { remove: () => {} } as never; });
  const t = Date.now(), later = async (h: number) => { jest.spyOn(Date, 'now').mockReturnValue(t + h * 3600_000); await act(async () => { for (const f of [...woken]) f('active'); }); };
  saved(start(t - 25 * 3600_000));
  await render(<App />);
  await screen.findByText('Still on this deployment?');
  await fireEvent.press(screen.getByText('Keep it'));
  await later(20);
  expect(screen.queryByText('Still on this deployment?')).toBeNull();
  await later(25);
  expect(await screen.findByText('Still on this deployment?')).toBeTruthy();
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

test('the map is kept under Mark, and the truck is back straight away after Settings (V2)', async () => {
  saved();
  await render(<App />);
  await screen.findByTestId('deployment-map');
  await act(async () => {});
  await fix(-37.51234, 144.61234);
  await screen.findByTestId('marker-you');
  const map = screen.getByTestId('deployment-map');
  await fireEvent.press(screen.getByLabelText('Mark'));
  expect(screen.getByText('What is here?')).toBeTruthy();
  await fireEvent.press(screen.getByText('Back')); // top left, as on every page (D95, U9)
  expect(screen.getByTestId('deployment-map')).toBe(map); // the same map, not drawn again
  await fireEvent.press(screen.getByTestId('strip-menu'));
  await fireEvent.press(screen.getByText('Settings'));
  await fireEvent.press(screen.getByText('Back'));
  expect(await screen.findByTestId('marker-you')).toBeTruthy(); // with no new position from the phone
});

test('with nothing open, location is not watched on the address screen (D29)', async () => {
  await render(<App />);
  await screen.findByText("Where's the job?");
  await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
  expect(phone.listeners.length).toBe(0);
});

test('the wording says what the app does on a deployment and on Map (G5, W1)', () => {
  const by = Object.fromEntries(PRIVACY_PARTS.map((s) => [s.h, s.p.flat().join('\n')]));
  expect(by['What Sizeup asks your device for']).toMatch(/never in the background/);
  // LookMap.tsx watches the position, and asks for the forecast there.
  expect(by['What is sent']).toMatch(/rounded to about 10 km, never the exact point/);
  expect(by['What is sent']).toMatch(/On a deployment or on Map, it can be the area you are in/);
  expect(by['What is sent']).toMatch(/Satellite photo.*off until you turn it on/);
  expect(by['What you give Sizeup']).toMatch(/marks you make, with their places and times.*until you delete them/);
  const app = require('../../app.json');
  const perm = app.expo.plugins.find((p: unknown) => Array.isArray(p) && p[0] === 'expo-location')[1].locationWhenInUsePermission;
  expect(perm).toMatch(/directions/);
  expect(perm).toMatch(/nearby addresses/);
  expect(perm).toMatch(/where you are on the map/);
});

const onDisk = () => readDeployment(fs.disk.get(FILE)!.toString())!;
/** A long press on the deployment map, there (F37). */
/** The map ignores a hold for 0.6 s after it moves by itself, so wait that out first. */
const settled = () => act(async () => { await new Promise((ok) => setTimeout(ok, 650)); });
const hold = async (lat: number, lon: number) => {
  await settled();
  await act(async () => { screen.getAllByTestId('map')[0].props.onLongPress({ nativeEvent: { lngLat: [lon, lat] } }); });
};
async function openWithFix(accuracy = 8, age = 0) {
  saved();
  await render(<App />);
  await screen.findByTestId('deployment-map');
  await act(async () => {});
  await fix(-37.5, 144.6, accuracy, age);
}

test('F37: a long press on the map opens Mark, saves it right where it was held, shows, and Undo takes it back', async () => {
  await openWithFix();
  await hold(-37.49, 144.61);
  expect(await screen.findByText('Where you held the map. Say what it is and it is saved there.')).toBeTruthy();
  await fireEvent.press(await screen.findByLabelText('Staging'));
  expect(await screen.findByTestId('saved-strip')).toBeTruthy();
  expect(screen.getByText(/^Staging, \d/)).toBeTruthy();
  const d = onDisk();
  expect(d.marks).toHaveLength(1);
  expect(d.marks[0]).toMatchObject({ kind: 'staging', how: 'placed', point: { lat: -37.49, lon: 144.61 } });
  expect(screen.getByTestId(`tag-${d.marks[0].id}`)).toBeTruthy();
  await fireEvent.press(screen.getByLabelText(/^Undo: /));
  await act(async () => {});
  expect(onDisk().marks).toHaveLength(0);
  expect(screen.queryByTestId(`tag-${d.marks[0].id}`)).toBeNull();
});

test('F37: from the Mark button, every kind is placed on the map, starting at the truck, even with a good fix', async () => {
  await openWithFix();
  await fireEvent.press(screen.getByLabelText('Mark'));
  expect(screen.getByText('Say what it is, then place it on the map. It starts at the truck.')).toBeTruthy();
  await fireEvent.press(await screen.findByLabelText('Staging'));
  expect(await screen.findByRole('header', { name: 'Staging' })).toBeTruthy();
  expect(onDisk().marks).toHaveLength(0); // nothing saved until it is placed
  await fireEvent.press(screen.getByLabelText(/^Save\. Seen /));
  expect(onDisk().marks[0]).toMatchObject({ kind: 'staging', how: 'placed' }); // where the map's middle is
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
  await hold(-37.5, 144.6);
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
    // F42: what it is, and Vicmap's layer and feature number, with the copy it came from.
    expect(screen.getByText(/^Vicmap maps this as a dam, from aerial photos/)).toBeTruthy();
    expect(await screen.findByText(/^Vicmap Hydro, © State of Victoria \(CC BY 4.0\): water points, feature 7\.( From .*)?$/)).toBeTruthy();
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
    await hold(-37.5, 144.6);
    await fireEvent.press(await screen.findByLabelText(kind));
    await screen.findByText(new RegExp(`^${kind}, \\d`));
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

test('F38: an unverified dam can be marked Has water; it stays Unverified, keeps its place in the lists, and ages', async () => {
  mockWaterIn.list = [DAM, HYDRANT];
  try {
    await openWithFix();
    await act(async () => { screen.getAllByTestId('map').at(-1)!.props.onRegionDidChange({ nativeEvent: { center: [144.6, -37.5], zoom: 15 } }); });
    await fireEvent.press(screen.getByLabelText('Unverified dam'));
    await fireEvent.press(await screen.findByLabelText('Mark the unverified dam: has water'));
    expect(await screen.findByText(/^Unverified dam: has water, /)).toBeTruthy();
    expect(onDisk().water).toEqual([expect.objectContaining({ id: 7, kind: 'dam', state: 'has-water' })]);
    expect(screen.getByTestId('checked-dam-7')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('checked-dam-7'));
    expect(await screen.findByText(/^You found water in it, /)).toBeTruthy();
    expect(screen.getByText('Still unverified: what the crew saw, not a check by the owner.')).toBeTruthy();
    expect(screen.queryByLabelText('Mark the hydrant: has water')).toBeNull();
  } finally { mockWaterIn.list = []; }
});

test('F38: the check says it is stale after 2 hours and unchecked after 6, and Has water is never left out of a list', () => {
  const { checkWords, leaveOutMarked } = require('../../src/deployment.ts');
  const t = Date.now();
  expect(checkWords(t, t + 3 * 3_600_000)).toBe('Over 2 hours ago: it may have been used since.');
  expect(checkWords(t, t + 7 * 3_600_000)).toBe('Over 6 hours ago: treat it as unchecked.');
  const note = (state: string) => ({ id: 7, kind: 'dam', point: { lat: -37.49, lon: 144.6 }, state, at: t });
  expect(leaveOutMarked([DAM], [note('has-water')]).left).toBe(0);
  expect(leaveOutMarked([DAM], [note('empty')]).left).toBe(1);
});

test('F38: any mark can be tapped for Directions, which opens a job on top', async () => {
  const t = Date.now();
  const d = addMark(start(t), 'staging', { lat: -37.49, lon: 144.6 }, t - 60_000, 'placed').after;
  saved(d);
  await render(<App />);
  await screen.findByTestId('deployment-map');
  await fireEvent.press(screen.getByTestId(`tag-${d.marks[0].id}`));
  await fireEvent.press(await screen.findByLabelText('Directions to Staging'));
  expect(screen.queryByTestId('deployment-map')).toBeNull();
  // F39: the job on top shows the deployment's marks, read only.
  expect(await screen.findByTestId(`tag-${d.marks[0].id}`)).toBeTruthy();
  await fireEvent.press(screen.getByTestId(`tag-${d.marks[0].id}`));
  expect(await screen.findByTestId('dep-mark-strip')).toBeTruthy();
  // F40: Remove from the job's map, saved first, and Undo puts it back.
  await fireEvent.press(screen.getByLabelText('Remove Staging'));
  expect(await screen.findByTestId('dep-removed-strip')).toBeTruthy();
  expect(onDisk().marks).toHaveLength(0);
  expect(screen.queryByTestId(`tag-${d.marks[0].id}`)).toBeNull();
  await fireEvent.press(screen.getByLabelText('Undo: Staging removed'));
  await act(async () => {});
  expect(onDisk().marks).toHaveLength(1);
  expect(await screen.findByTestId(`tag-${d.marks[0].id}`)).toBeTruthy();
});

test('F39: Drop a pin shows the deployment marks and CFA incidents; a tapped mark brings the pin to it', async () => {
  const { PlacePoint } = require('../../src/PlacePoint.tsx');
  const { setDeploymentMarks } = require('../../src/markedWaterStore.ts');
  const t = Date.now();
  const d = addMark(start(t), 'staging', { lat: -37.49, lon: 144.6 }, t - 60_000, 'placed').after;
  setDeploymentMarks(d.marks);
  try {
    await render(<PlacePoint point={null} start={{ lat: -37.5, lon: 144.6 }} onDone={() => {}} onCancel={() => {}} />);
    await fireEvent.press(await screen.findByTestId(`tag-${d.marks[0].id}`));
    expect(await screen.findByText(/, marked \d\d:\d\d\. The pin is on it\./)).toBeTruthy();
    await render(<PlacePoint layers={false} point={null} start={{ lat: -37.5, lon: 144.6 }} onDone={() => {}} onCancel={() => {}} />);
    expect(screen.queryByTestId(`tag-${d.marks[0].id}`)).toBeNull(); // choosing a station: none
  } finally { setDeploymentMarks([]); }
});

test('warnings on the map from the menu: the triangle picks one, the strip steps to the next, a tap in an area is a spot with its name, and List shows them', async () => {
  const sq = (d: number) => [[144.6 - d, -37.52 - d], [144.6 + d, -37.52 - d], [144.6 + d, -37.52 + d], [144.6 - d, -37.52 + d], [144.6 - d, -37.52 - d]];
  const one = (id: string, level: string, d: number) => ({ properties: { feedType: 'warning', id, category1: level, action: 'Stay Informed', location: `Place ${id}`, updated: new Date().toISOString(), text: 'Made up.', cap: { event: 'Grass Fire' } },
    geometry: { type: 'GeometryCollection', geometries: [{ type: 'Point', coordinates: [144.6, -37.52] }, { type: 'Polygon', coordinates: [sq(d)] }] } });
  mockState.warnings = readWarnings({ features: [one('1', 'Advice', 0.02), one('2', 'Watch and Act', 0.01)] }, Date.now());
  await render(<App />);
  await screen.findByText("Where's the job?");
  await press('Map');
  await screen.findByTestId('deployment-map');
  await act(async () => { screen.getByTestId('source-warning-points').props.onPress({ nativeEvent: { features: [{ properties: { id: '1' } }, { properties: { id: '2' } }], lngLat: [144.6, -37.52] } }); });
  expect(screen.getByText('Watch and Act: grass fire')).toBeTruthy(); // the highest first
  await fireEvent.press(screen.getByText('1 more here'));
  expect(screen.getByText('Advice: grass fire')).toBeTruthy();
  await fireEvent.press(screen.getAllByText('Close').at(-1)!);
  expect(screen.queryByTestId('warning-strip')).toBeNull();
  // On this map an area takes no tap of its own: the tap is a spot, with the warning's name under it.
  expect(screen.getByTestId('source-warning-areas').props.onPress).toBeUndefined();
  await act(async () => { await new Promise((r) => setTimeout(r, 350)); }); // not the same tap as the triangle's
  await act(async () => { screen.getAllByTestId('map').at(-1)!.props.onPress({ nativeEvent: { lngLat: [144.6, -37.52] } }); });
  expect(screen.getByText('Inside a Watch and Act area: Place 2')).toBeTruthy();
  await fireEvent.press(screen.getByLabelText('List of warnings and incidents'));
  expect(screen.getByRole('header', { name: 'Warnings and incidents' })).toBeTruthy();
});

test('D77: a tapped incident on the deployment map says when it started and its resources, and Directions goes to it', async () => {
  saved();
  const t = Date.now(), wall = (ms: number) => { const d = new Date(ms + 11 * 3600_000); const p = (n: number) => String(n).padStart(2, '0'); return `${p(d.getUTCDate())}/${p(d.getUTCMonth() + 1)}/${d.getUTCFullYear()} ${p(d.getUTCHours())}:${p(d.getUTCMinutes())}:00`; };
  const row = { incidentNo: 9, incidentType: 'GRASS', incidentStatus: 'Going', incidentSize: 'SMALL', latitude: -37.505, longitude: 144.605, category1: 'Fire', category2: 'Bushfire',
    name: 'MADE UP RD', incidentLocation: 'NOWHERE', lastUpdatedDt: t - 60_000, lastUpdateDateTime: wall(t - 60_000), originDateTime: wall(t - 30 * 60_000), resourceCount: 17 };
  global.fetch = jest.fn((u: string) => (String(u).includes('getIncidentJSON') || String(u).includes('incidents.json')
    ? Promise.resolve({ ok: true, json: async () => ({ results: [row] }) }) : Promise.reject(new Error('no signal')))) as never;
  await render(<App />);
  await screen.findByTestId('deployment-map');
  await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
  await act(async () => { screen.getByTestId('source-incidents').props.onPress({ nativeEvent: { features: [{ properties: { i: 0 } }] }, stopPropagation: () => {} }); });
  expect(screen.getByText(/^Started \d\d:\d\d · 17 resources$/)).toBeTruthy();
  await fireEvent.press(screen.getByTestId('incident-directions'));
  expect(await screen.findByText('Grass fire, Made Up Rd')).toBeTruthy();
});

test('D80: a public building on the deployment map says what it is, where it is from, and Directions goes to it', async () => {
  saved();
  const { places } = require('../../src/placeRows.ts');
  const i = places().list.findIndex((p: { name: string }) => p.name === 'Drysdale Fire Station');
  expect(i).toBeGreaterThanOrEqual(0);
  await render(<App />);
  await screen.findByTestId('deployment-map');
  await act(async () => { screen.getByTestId('source-places').props.onPress({ nativeEvent: { features: [{ properties: { i } }] }, stopPropagation: () => {} }); });
  expect(within(screen.getByTestId('place-strip')).getByText('Drysdale Fire Station')).toBeTruthy();
  expect(screen.getByText(/^Fire station\. Vicmap Features of Interest/)).toBeTruthy();
  await fireEvent.press(screen.getByTestId('place-directions'));
  expect(screen.queryByTestId('place-strip')).toBeNull();
  expect((await screen.findAllByText(/Drysdale Fire Station/)).length).toBeGreaterThan(0);
});

test('N27: on a tablet the marks are listed newest first, straight line from the truck; a tap gives its words, a hold opens the tiles beside the map', async () => {
  setWindow([960, 600]);
  const t = Date.now();
  let d = addMark(start(t), 'staging', { lat: -37.49, lon: 144.6 }, t - 20 * 60_000, 'placed').after;
  d = addMark(d, 'front', { lat: -37.5, lon: 144.62 }, t - 12 * 60_000, 'placed').after;
  saved(d);
  await render(<App />);
  await screen.findByTestId('marks-list');
  expect(screen.queryByText(/^Staging, .* (km|m) /)).toBeNull(); // no position yet: no distance is made up
  await fix(-37.5, 144.6);
  const names = () => within(screen.getByTestId('marks-list')).getAllByRole('button').map((b) => b.props.accessibilityLabel);
  expect(names()[0]).toMatch(/^Fire front, 1\.8 km E, .*12 min, old$/);
  expect(names()[1]).toMatch(/^Staging, 1\.1 km N, .*20 min$/);
  await fireEvent.press(screen.getByLabelText(names()[1]));
  expect(within(screen.getByTestId('mark-strip')).getByText(/1\.1 km north of the truck/)).toBeTruthy();
  expect(screen.queryByTestId('marks-list')).toBeNull();
  await settled();
  await act(async () => { screen.getAllByTestId('map').at(-1)!.props.onLongPress({ nativeEvent: { lngLat: [144.61, -37.51] } }); });
  expect(StyleSheet.flatten(screen.getByTestId('mark-over').props.style)).toMatchObject({ width: 360 });
  expect(screen.getByTestId('source-dep-picked').props.data.geometry.coordinates).toEqual([144.61, -37.51]);
  await fireEvent.press(screen.getByLabelText('Gate'));
  expect(await screen.findByText(/saved on this tablet/)).toBeTruthy();
  expect(readDeployment(fs.disk.get(FILE)!.toString())!.marks).toHaveLength(3);
  // Turned upright: still the same deployment, its list under the map.
  await act(async () => { setWindow([600, 960]); });
  expect(names()).toHaveLength(3);
});

test('D95: the truck inside a warning says so, folds, and dismissing lasts the whole deployment, a restart too, until the level changes', async () => {
  const sq = [[144.59, -37.53], [144.61, -37.53], [144.61, -37.51], [144.59, -37.51], [144.59, -37.53]];
  const feed = (level: string) => readWarnings({ features: [{ properties: { feedType: 'warning', id: '1', category1: level, action: 'Stay Informed', location: 'Place', updated: new Date().toISOString(), text: 'Made up.', cap: { event: 'Grass Fire' } },
    geometry: { type: 'GeometryCollection', geometries: [{ type: 'Point', coordinates: [144.6, -37.52] }, { type: 'Polygon', coordinates: [sq] }] } }] }, Date.now());
  mockState.warnings = feed('Watch and Act');
  saved();
  const first = await render(<App />);
  await screen.findByTestId('deployment-map');
  await fix(-37.52, 144.6);
  await fireEvent.press(await screen.findByLabelText('Truck is inside a Watch and Act area. Open'));
  await fireEvent.press(screen.getByLabelText(/^Dismiss\. Truck is inside/));
  expect(screen.getByText('Warning dismissed for this deployment')).toBeTruthy();
  expect(screen.queryByTestId('folder-warning')).toBeNull();
  await waitFor(() => expect(readDeployment(fs.disk.get(FILE)!.toString())!.quieted).toHaveLength(1));
  expect(fs.disk.get(FILE)!.toString()).not.toMatch(/Watch|Made up|Grass/); // what it is known by, never its words
  await first.unmount();
  const second = await render(<App />);
  await screen.findByTestId('deployment-map');
  await fix(-37.52, 144.6);
  expect(screen.queryByLabelText(/Truck is inside/)).toBeNull();
  await second.unmount();
  mockState.warnings = feed('Emergency Warning');
  await render(<App />);
  await screen.findByTestId('deployment-map');
  await fix(-37.52, 144.6);
  expect(await screen.findByLabelText('Truck is inside an Emergency Warning area. Open')).toBeTruthy();
});

test('N30: Other asks what it is, is placed, and takes a note straight away', async () => {
  await openWithFix();
  await fireEvent.press(screen.getByLabelText('Mark'));
  await fireEvent.press(await screen.findByLabelText('Other'));
  expect(screen.getByRole('header', { name: 'What is it?' })).toBeTruthy();
  expect(screen.getByText('Tree down')).toBeTruthy();
  await fireEvent.press(screen.getByText('Next')); // nothing typed: stays
  expect(screen.getByRole('header', { name: 'What is it?' })).toBeTruthy();
  await fireEvent.changeText(screen.getByLabelText('Name'), 'Bridge out');
  await fireEvent.press(screen.getByText('Next'));
  expect(await screen.findByRole('header', { name: 'Bridge out' })).toBeTruthy();
  await fireEvent.press(screen.getByLabelText(/^Save\. Seen /));
  expect(await screen.findByText(/^Bridge out, seen /)).toBeTruthy();
  expect(onDisk().marks[0]).toMatchObject({ kind: 'other', name: 'Bridge out' });
  await fireEvent.press(screen.getByText('Add a note'));
  await fireEvent.changeText(screen.getByLabelText('Note'), 'One lane open');
  await fireEvent.press(screen.getByText('Save'));
  expect(await screen.findByText('Note saved')).toBeTruthy();
  const m = onDisk().marks[0];
  expect(m.note).toBe('One lane open');
  expect(screen.getByTestId(`noted-${m.id}`)).toBeTruthy();
  await fireEvent.press(screen.getByTestId(`tag-${m.id}`));
  expect(await screen.findByText('One lane open')).toBeTruthy();
});

test('N30: held on the map, a name tapped saves it there; Back from the name goes to the tiles', async () => {
  await openWithFix();
  await hold(-37.49, 144.61);
  await fireEvent.press(await screen.findByLabelText('Other'));
  await pressBack();
  expect(screen.getByText('What is here?')).toBeTruthy();
  await fireEvent.press(screen.getByLabelText('Other'));
  await fireEvent.press(screen.getByText('Tree down'));
  expect(await screen.findByText(/^Tree down, \d/)).toBeTruthy();
  expect(onDisk().marks[0]).toMatchObject({ name: 'Tree down', point: { lat: -37.49, lon: 144.61 } });
});

test('N30: a second Meeting point says it replaces the first, then does, with Undo', async () => {
  const t = Date.now();
  saved(addMark(start(t), 'meet', { lat: -37.49, lon: 144.6 }, t - 60_000, 'placed').after);
  await render(<App />);
  await screen.findByTestId('deployment-map');
  await fireEvent.press(screen.getByLabelText('Mark'));
  await fireEvent.press(await screen.findByLabelText('Meeting point'));
  expect(await screen.findByText(/^Replaces the one marked /)).toBeTruthy();
  await fireEvent.press(screen.getByLabelText(/^Save\. Seen /));
  expect(await screen.findByText(/^Meeting point moved, seen /)).toBeTruthy();
  expect(onDisk().marks).toHaveLength(1);
  await fireEvent.press(screen.getByLabelText(/^Undo: /));
  await act(async () => {});
  expect(onDisk().marks[0].point).toEqual({ lat: -37.49, lon: 144.6 });
});

test('N30: the Notes page keeps notes with Undo, through a restart, and Back returns to the map', async () => {
  saved();
  const first = await render(<App />);
  await screen.findByTestId('deployment-map');
  await fireEvent.press(screen.getByLabelText('Notes'));
  expect(await screen.findByText(/^No notes yet\./)).toBeTruthy();
  await fireEvent.press(screen.getByText('Add a note'));
  await fireEvent.changeText(screen.getByLabelText('Note'), 'Sector is on channel 62.');
  await fireEvent.press(screen.getByText('Save'));
  expect(await screen.findByText('Note saved')).toBeTruthy();
  expect(onDisk().notes).toEqual([expect.objectContaining({ text: 'Sector is on channel 62.' })]);
  expect(screen.getByLabelText('Notes (1)')).toBeTruthy();
  await fireEvent.press(screen.getByTestId(`note-${onDisk().notes[0].id}`));
  await fireEvent.press(screen.getByText('Delete note'));
  await screen.findByText('Note deleted');
  expect(onDisk().notes).toEqual([]);
  await fireEvent.press(screen.getByLabelText('Undo: Note deleted'));
  await act(async () => {});
  expect(onDisk().notes).toHaveLength(1);
  await pressBack();
  expect(screen.getByRole('tab', { name: 'Map' }).props.accessibilityState.selected).toBe(true);
  await first.unmount();
  await render(<App />);
  expect(await screen.findByLabelText('Notes (1)')).toBeTruthy();
});

test("N30: a note that can't be saved stays on the screen, and says so", async () => {
  saved();
  await render(<App />);
  await screen.findByTestId('deployment-map');
  await fireEvent.press(screen.getByLabelText('Notes'));
  await fireEvent.press(await screen.findByText('Add a note'));
  await fireEvent.changeText(screen.getByLabelText('Note'), 'Fuel at the depot');
  const write = jest.spyOn(fs.File.prototype, 'write').mockRejectedValue(new Error('disk full'));
  await fireEvent.press(screen.getByText('Save'));
  expect((await screen.findAllByText('Not saved. Is the phone full?')).length).toBeGreaterThan(0);
  expect(screen.getByLabelText('Note').props.value).toBe('Fuel at the depot');
  write.mockRestore();
  await fireEvent.press(screen.getByText('Save'));
  expect(await screen.findByText('Note saved')).toBeTruthy();
});

test('N30: finished with only notes, it is kept, and a note shows in the timeline and can be deleted', async () => {
  const t = Date.now();
  saved(addNote(start(t), 'Fuel at the depot', t)!.after);
  await render(<App />);
  await screen.findByTestId('deployment-map');
  await press('Finish deployment');
  expect(await screen.findByText(/with your 1 note\./)).toBeTruthy();
  await fireEvent.press(screen.getByText('Finish'));
  await screen.findByText("Where's the job?");
  await press('Past deployments');
  await fireEvent.press(await screen.findByTestId(/^past-\d+$/));
  await fireEvent.press(await screen.findByLabelText('Timeline'));
  await fireEvent.press(await screen.findByText('Fuel at the depot'));
  await fireEvent.press(screen.getByText('Delete note'));
  expect(screen.getByText('Delete this note?')).toBeTruthy();
  await fireEvent.press(screen.getByText('Delete'));
  await waitFor(() => expect(screen.queryByText('Fuel at the depot')).toBeNull());
});

test('N30: on a tablet Notes opens from the panel, and Back returns to the marks', async () => {
  setWindow([1280, 800]);
    saved();
    await render(<App />);
    await screen.findByTestId('deployment-map');
    await fireEvent.press(await screen.findByText('Notes'));
    expect(await screen.findByTestId('notes-page')).toBeTruthy();
    await fireEvent.press(within(screen.getByTestId('notes-page')).getByText('Back'));
    expect(screen.queryByTestId('notes-page')).toBeNull();
});

const tapMap = (lon: number, lat: number, how: 'onPress' | 'onLongPress' = 'onPress') => act(async () => { screen.getAllByTestId('map').at(-1)!.props[how]({ nativeEvent: { lngLat: [lon, lat] } }); });

test('Map: a tap just as the first position moves the map is not a spot; one after it has settled is', async () => {
  await render(<App />);
  await screen.findByText("Where's the job?");
  await press('Map');
  await screen.findByTestId('deployment-map');
  await fix(-37.5, 144.6);
  await tapMap(144.61, -37.52);
  expect(screen.queryByTestId('spot-strip')).toBeNull();
  const t = Date.now();
  jest.spyOn(Date, 'now').mockReturnValue(t + 1000);
  await tapMap(144.61, -37.52);
  expect(await screen.findByTestId('spot-strip')).toBeTruthy();
});

test('Map: a spot tapped before the first position stays, and the location button goes to where you are', async () => {
  await render(<App />);
  await screen.findByText("Where's the job?");
  await press('Map');
  await screen.findByTestId('deployment-map');
  await tapMap(144.61, -37.52);
  expect(await screen.findByTestId('spot-strip')).toBeTruthy();
  await fix(-37.5, 144.6);
  expect(screen.getByText('-37.52000, 144.61000')).toBeTruthy();
  expect(screen.getByLabelText(/location|where you are|centre/i)).toBeTruthy();
});

test('a deployment: a tapped spot has Directions and Mark here, a second tap puts it away, and a hold still marks (D112)', async () => {
  await openWithFix();
  await settled();
  await tapMap(144.61, -37.52);
  const strip = await screen.findByTestId('spot-strip');
  expect(within(strip).getByText(/of the truck, in a straight line/)).toBeTruthy();
  expect(within(strip).getByText('Directions')).toBeTruthy();
  expect(screen.getByTestId('spot-mark')).toBeTruthy();
  await tapMap(144.62, -37.53);
  expect(screen.queryByTestId('spot-strip')).toBeNull();
  await tapMap(144.61, -37.52);
  await fireEvent.press(screen.getByText('Mark here'));
  expect(await screen.findByText('What is here?')).toBeTruthy();
  expect(screen.getByText(/The spot you tapped\./)).toBeTruthy();
  await press('Staging');
  await waitFor(() => expect(onDisk().marks).toHaveLength(1));
  expect(onDisk().marks[0].point).toEqual({ lat: -37.52, lon: 144.61 });
  expect(screen.queryByTestId('spot-strip')).toBeNull();
});

test('a hotspot tapped on the deployment map has no Directions: somewhere hot is not somewhere to go', async () => {
  const t = Date.now(), items = [{ lat: -37.505, lon: 144.605, satellite: 'NOAA 21', seen: t - 40 * 60_000, accuracy: '± 0.375km' }], feed = { fetched: t, newest: t, items };
  const spy = jest.spyOn(require('../../src/hotspotsStore.ts'), 'useHotspots').mockReturnValue({ feed, failed: false } as never);
  try {
    saved();
    await render(<App />);
    await screen.findByTestId('deployment-map');
    await act(async () => { screen.getByTestId('source-hotspots').props.onPress({ nativeEvent: { features: [{ properties: { i: 0 } }] }, stopPropagation: () => {} }); });
    expect(screen.getByText('Satellite hotspot')).toBeTruthy();
    expect(screen.queryByText('Directions')).toBeNull();
  } finally { spy.mockRestore(); }
});

test('a hold just as the truck\'s first position moves the deployment map marks nothing', async () => {
  saved();
  await render(<App />);
  await screen.findByTestId('deployment-map');
  await fix(-37.5, 144.6);
  await tapMap(144.61, -37.52, 'onLongPress');
  expect(screen.queryByText('What is here?')).toBeNull();
  const t = Date.now();
  jest.spyOn(Date, 'now').mockReturnValue(t + 1000);
  await tapMap(144.61, -37.52, 'onLongPress');
  expect(screen.getByText('What is here?')).toBeTruthy();
});

test('a message dismissed while a mark is still saving loses neither (X19)', async () => {
  const sq = [[144.59, -37.53], [144.61, -37.53], [144.61, -37.51], [144.59, -37.51], [144.59, -37.53]];
  mockState.warnings = readWarnings({ features: [{ properties: { feedType: 'warning', id: '1', category1: 'Watch and Act', action: 'Stay Informed', location: 'Place', updated: new Date().toISOString(), text: 'Made up.', cap: { event: 'Grass Fire' } },
    geometry: { type: 'GeometryCollection', geometries: [{ type: 'Point', coordinates: [144.6, -37.52] }, { type: 'Polygon', coordinates: [sq] }] } }] }, Date.now());
  saved();
  await render(<App />);
  await screen.findByTestId('deployment-map');
  await fix(-37.52, 144.6);
  await fireEvent.press(await screen.findByLabelText('Truck is inside a Watch and Act area. Open'));
  const dismiss = screen.getByLabelText(/^Dismiss\. Truck is inside/), edit = deploymentEdit()!;
  let mark: Promise<boolean>;
  await act(async () => {
    mark = edit.change(addMark(edit.now()!, 'fill', { lat: -37.5, lon: 144.6 }, Date.now(), 'truck').after);
    dismiss.props.onClick({ stopPropagation: () => {} }); // before the mark has saved, or shown
    await mark;
  });
  await waitFor(() => expect(readDeployment(fs.disk.get(FILE)!.toString())!.quieted).toHaveLength(1));
  expect(readDeployment(fs.disk.get(FILE)!.toString())!.marks.map((m) => m.kind)).toEqual(['fill']);
});
