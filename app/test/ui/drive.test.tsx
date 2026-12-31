/// <reference types="jest" />
// N10 step 3: directions on the real job screen, on a real route (spike S18), with the
// phone's GPS, routing and voice stood in.
import { press } from './stack.ts';
import { setWindow } from './window.ts';
import { act, fireEvent, render, screen, within } from '@testing-library/react-native';
import { type Truck, typical } from '../../src/truck.ts';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { useState } from 'react';
import { AppState, BackHandler, Linking, StyleSheet } from 'react-native';
import { phone, resetPhone } from '../../__mocks__/expo-location.ts';
import { spoken } from '../../__mocks__/expo-speech.ts';
import { makeJob } from '../../src/job.ts';
import type { MenuPage } from '../../src/Pages.tsx';
import { JobScreen } from '../../src/JobScreen.tsx';
import { type Fix, pretend } from '../../src/nav/follow.ts';
import { keepFix } from '../../src/nav/gps.ts';
import { parseRoute, type Route } from '../../src/nav/route.ts';
import type { Block } from '../../src/nav/way.ts';
import type { Marker } from '../../src/settings.ts';
import { readWarnings } from '../../src/warnings.ts';
import { tabletFor } from '../../src/tablet.ts';

const raw = JSON.parse(readFileSync(join(__dirname, '../routes.json'), 'utf8'));
const route = parseRoute(raw[13]) as Route;
const end = route.points[route.points.length - 1];
const T0 = Date.UTC(2026, 11, 24, 1, 0);
const mockS = {
  incOn: false as boolean,
  warnings: null as unknown,
  asked: [] as { locations: { lat: number; lon: number; heading?: number }[]; exclude_locations?: unknown[] }[], fail: false,
  blocks: [] as Block[], gap: null as unknown, feed: null as unknown, hot: null as unknown, forecast: null as unknown, files: true, vic: false, from: null as null | { name: string; point: { lat: number; lon: number }; station: boolean }, hydrants: [] as unknown[], roads: {} as object,
};
jest.mock('../../modules/sizeup-routing', () => ({ __esModule: true, default: {
  open: async () => true,
  route: async (q: string) => { mockS.asked.push(JSON.parse(q)); if (mockS.fail) throw new Error('171'); return JSON.stringify(require('../routes.json')[13]); },
} }));
const mockNone: never[] = [];
let mockKept = { hydrants: [] as unknown[], mapped: [], by: 'road', why: null };
const mockWater = () => (mockKept.hydrants === mockS.hydrants ? mockKept : (mockKept = { ...mockKept, hydrants: mockS.hydrants }));
jest.mock('../../src/waterStore.ts', () => ({
  filesFor: async () => (mockS.files ? { routing: { uri: 'file:///routing.tar' } } : null),
  useWater: () => ({ result: mockWater(), busy: false, problem: null, source: null }), useHydrantsIn: () => ({ list: mockNone, tooMany: false }), useRoadLines: () => mockNone,
}));
jest.mock('../../src/roadsStore.ts', () => ({
  useRoads: () => ({ summary: null, closures: null, snapshot: null, source: null, problem: null, fetched: null, closureNote: null, busy: false, limits: null, refresh: mockRefresh, ...mockS.roads }),
  useOnWay: (r: unknown) => ({ blocks: r ? (typeof mockS.blocks === 'function' ? (mockS.blocks as () => unknown)() : mockS.blocks) : undefined, gap: r ? mockS.gap : null }),
}));
const mockRefresh = () => {};
jest.mock('../../src/weatherStore.ts', () => ({ useForecast: () => ({ forecast: mockS.forecast, busy: false, problem: null, refresh: () => {} }) }));
jest.mock('../../src/hotspotsStore.ts', () => ({ useHotspots: (on: boolean) => ({ feed: on ? mockS.hot : null, failed: false }) }));
jest.mock('../../src/incidentsStore.ts', () => ({ useIncidents: (on: boolean) => { mockS.incOn = on; return { feed: on ? mockS.feed : null, failed: false }; } }));
jest.mock('../../src/warningsStore.ts', () => ({ useWarnings: () => ({ feed: mockS.warnings, reading: false, failed: !mockS.warnings }) }));
jest.mock('../../src/packStore.ts', () => ({ installed: async () => [], loadState: async () => ({ lastCheck: 0, host: null }), hostOf: () => 'https://maps.sizeup.au', fetchManifest: async () => 'None yet.', saveState: async () => {}, onPacksChanged: () => () => {}, vicRouting: async () => (mockS.vic ? { file: { uri: 'file:///vic.tar' } } : null), fetchRouting: async () => 'Directions for all of Victoria are not on the pack host yet.' }));
jest.mock('../../src/basemap.ts', () => ({ districts: require('../../assets/districts.json').districts, victoriaHere: () => true, mapSource: async () => ({ key: 'b', pack: null, missing: null }), stateLater: () => null, onlineIn: () => null, roughShape: () => false, mapStyle: async () => ({ version: 8, sources: { 'topo-lines': {} }, layers: [] }), stateStyle: async () => ({ version: 8, sources: { 'topo-lines': {} }, layers: [] }) }));
const mockCam: { bearing?: number; center: number[] }[] = [];
const mockMaps = { built: 0 };
jest.mock('@maplibre/maplibre-react-native', () => {
  const React = require('react');
  const { View } = require('react-native');
  return {
    Map: (p: { onDidFinishLoadingMap?: () => void; children?: unknown }) => { React.useEffect(() => { mockMaps.built++; p.onDidFinishLoadingMap?.(); }, []); return React.createElement(View, { ...p, testID: 'map' }, p.children); },
    Camera: React.forwardRef((_p: unknown, ref: unknown) => { React.useImperativeHandle(ref, () => { const f = (o: never) => { mockCam.push(o); }; return { easeTo: f, jumpTo: f }; }); return null; }),
    Marker: (p: { id: string; children?: unknown }) => React.createElement(View, { ...p, testID: 'marker-' + p.id }, p.children),
    GeoJSONSource: (p: { id: string; children?: unknown; onPress?: unknown }) => React.createElement(View, { testID: 'source-' + p.id, onPress: p.onPress }, p.children), Layer: (p: { id: string; layout?: object }) => { require('./androidLayer.ts').asAndroid(p); return React.createElement(View, { ...p, testID: 'layer-' + p.id }); }, Images: () => null,
  };
});

const loc = (f: Fix) => ({ timestamp: f.t, coords: { latitude: f.point.lat, longitude: f.point.lon, accuracy: f.accuracy, speed: f.speed, heading: f.heading } });
const settle = async (ms = 0) => { await act(async () => { await jest.advanceTimersByTimeAsync(ms); }); };
const gps = async (s: number, east = 0, more: Partial<Fix> = {}) => {
  const f = { ...pretend(route, s, T0 + s * 1000), ...more };
  f.point = { ...f.point, lon: f.point.lon + east / 87500 };
  await act(async () => { for (const l of phone.listeners) l(loc(f)); await jest.advanceTimersByTimeAsync(1000); });
};
const tap = async (t: string | RegExp) => { await fireEvent.press(screen.getByText(t)); await settle(10); };
/** By label, from the stack if it is there. */
const use = async (t: string | RegExp) => { await press(t); await settle(10); };

let state: ((s: string) => void)[] = [];
let opened: string[] = [];
const sounds: boolean[] = [];
const views: string[] = [];
function Host({ marker, at, sound, truck = null, going = false }: { marker: Marker; at: { lat: number; lon: number }; sound: boolean; truck?: Truck | null; going?: boolean }) {
  const [driving, setDriving] = useState(going), [page, setPage] = useState<'drive' | 'job'>('drive'), [menu, setMenu] = useState<MenuPage | null>(null), [view, setView] = useState<'ahead' | 'overhead'>('ahead'), [arrows, setArrows] = useState(true), [topo, setTopo] = useState(false);
  const [job] = useState(() => { const p = at; return { ...makeJob('', 'typed'), title: '1 Test Road', point: p, original: p, locating: false }; });
  return <JobScreen from={mockS.from} onStart={() => views.push('start')} job={job} now={Date.now()} onMove={() => views.push('move')} onAddress={() => {}} onPick={() => {}} onFinish={() => {}} onFinishAsk={() => views.push('finish')}
    page={page} onPage={setPage} menu={menu} onMenu={setMenu} driving={driving} onDriving={setDriving} marker={marker} sound={sound} onSound={(x) => sounds.push(x)} truck={truck} view={view} onView={(v) => { views.push(v); setView(v); }} arrows={arrows} onArrows={(a) => { views.push(a ? 'arrows on' : 'arrows off'); setArrows(a); }} topo={topo} onTopo={setTopo} />;
}
const open = async (marker: Marker = 'arrow', at = end, sound = true, truck: Truck | null = null) => { await render(<Host marker={marker} at={at} sound={sound} truck={truck} />); await settle(10); };
/** The directions screen is up, not the job map: only it has a location button that follows you. */
const onDirections = () => !!screen.queryByTestId(/^locate-(centre|ahead|overhead)$/);
const swap = async () => { await layout(); await press('Job map'); await settle(10); };
const go = async () => { await fireEvent.press(screen.getByText('Go')); await settle(10); };
const layout = async () => { const m = screen.getAllByTestId('map')[0].parent!; await fireEvent(m, 'layout', { nativeEvent: { layout: { width: 390, height: 500 } } }); await settle(10); };

beforeEach(() => {
  jest.useFakeTimers({ now: T0 });
  resetPhone(); phone.granted = true; spoken.length = 0; mockCam.length = 0; views.length = 0; state = []; opened = []; sounds.length = 0;
  Object.assign(mockS, { warnings: null, asked: [], fail: false, blocks: [], feed: null, hot: null, forecast: null, files: true, vic: false, from: null, hydrants: [], roads: {} });
  jest.spyOn(Linking, 'openURL').mockImplementation(async (u: string) => { opened.push(u); });
  jest.spyOn(AppState, 'addEventListener').mockImplementation((_e: string, fn: unknown) => { state.push(fn as never); return { remove: () => { state = state.filter((x) => x !== fn); } } as never; });
});
afterEach(() => { jest.useRealTimers(); jest.restoreAllMocks(); });

test('the job map shows time and distance quietly; Go shows and says every turn, to arriving', async () => {
  await open();
  await gps(1);
  expect(screen.getByText(/^\d+ min, [\d.]+ km$/)).toBeTruthy();
  expect(spoken).toEqual([]);
  await go();
  expect(spoken[0]).toContain(route.depart);
  expect(onDirections()).toBe(true);
  expect(screen.queryByText(/VicEmergency|turn bans/)).toBeNull(); // no small print on the map (D23)
  for (let s = 2; s < route.time + 5; s++) await gps(s);
  for (const st of route.steps.slice(0, -1)) expect(spoken.some((t) => t.includes(st.street))).toBe(true);
  expect(screen.getByText(/^(The job is|At the job)/)).toBeTruthy();
  expect(mockS.asked).toHaveLength(1);
});

test('P1: a job that opens with directions builds one map, the directions map, not the job map first', async () => {
  mockMaps.built = 0;
  await render(<Host marker="arrow" at={end} sound={false} going />); await settle(10);
  expect(screen.getByTestId('map-hold')).toBeTruthy(); // the map's ground while the position and route come
  expect(screen.queryByTestId('map')).toBeNull();
  await gps(1);
  expect(onDirections()).toBe(true);
  expect(mockMaps.built).toBe(1);
});

test('P1: with no position within 0.3 s the job map is built, and it stays until the directions are ready', async () => {
  mockMaps.built = 0;
  await render(<Host marker="arrow" at={end} sound={false} going />); await settle(400);
  expect(screen.getByTestId('map')).toBeTruthy();
  expect(screen.queryByTestId('map-hold')).toBeNull();
  await gps(1);
  expect(screen.queryByTestId('map-hold')).toBeNull();
  expect(onDirections()).toBe(true);
});

test('Go before there is a position: the job map stays, says Finding the way, then directions show', async () => {
  await open();
  await go();
  expect(screen.getByText('Finding the way')).toBeTruthy();
  await gps(1);
  expect(onDirections()).toBe(true);
  expect(spoken[0]).toContain(route.depart);
});

test('location not allowed: says so, with Allow; allowing starts it', async () => {
  phone.granted = false;
  await open();
  expect(screen.getByText('Sizeup needs your location for directions')).toBeTruthy();
  expect(phone.asked).toBe(0); // never asked without a tap
  expect(screen.queryByText(/Google Maps/)).toBeNull(); // D21
  await tap('Allow');
  await gps(1);
  expect(screen.getByText(/^\d+ min, /)).toBeTruthy();
});

test('location taken back while the job is open: says so, with Allow', async () => {
  await open();
  await gps(1);
  phone.granted = false;
  await act(async () => { phone.failed!('denied'); });
  await settle(10);
  expect(screen.getByText('Sizeup needs your location for directions')).toBeTruthy();
  await tap('Allow');
  await gps(2);
  expect(screen.queryByText('Sizeup needs your location for directions')).toBeNull();
});

test('approximate location is not good enough, and is said', async () => {
  phone.coarse = true; phone.canAsk = false;
  await open();
  expect(screen.getByText(/needs your exact location/)).toBeTruthy();
});

test.each(['no way there', 'no roads on the phone'])('%s: No directions from here, and the one way left is a link to Google Maps (D21)', async (why) => {
  if (why === 'no way there') mockS.fail = true; else mockS.files = false;
  await open();
  await gps(1);
  expect(screen.getByText('No directions from here')).toBeTruthy();
  expect(screen.queryByText('Go')).toBeNull();
  await fireEvent.press(screen.getByRole('link', { name: /^Open in Google Maps/ })); await settle(10);
  expect(opened).toEqual([expect.stringMatching(/^https:\/\/www\.google\.com\/maps\/dir\/.*destination=-?\d/)]);
});

test('no way there without directions for all of Victoria: says they are needed, and opens Offline maps', async () => {
  mockS.fail = true;
  await open();
  await gps(1);
  expect(screen.getByText(/^To start outside the job's district, you need directions for all of Victoria/)).toBeTruthy();
  await fireEvent.press(screen.getByRole('button', { name: 'Get them in Offline maps' })); await settle(10);
  // The map server has none to give here: the page says they are missing, and why, not nothing (D111).
  expect(screen.getByText("Directions from one district to another aren't on this phone yet.")).toBeTruthy();
});

test('no way there with directions for all of Victoria on the phone: nothing more to get', async () => {
  mockS.fail = true; mockS.vic = true;
  await open();
  await gps(1);
  expect(screen.getByText('No directions from here')).toBeTruthy();
  expect(screen.queryByTestId('get-vic')).toBeNull();
});

test('no position after 15 seconds, or location switched off, is said, and it recovers', async () => {
  phone.off = true;
  await open();
  expect(screen.getByText(/^No GPS yet/)).toBeTruthy();
  phone.off = false;
  await settle(20_000);
  await gps(20);
  expect(screen.queryByText(/^No GPS yet/)).toBeNull();
  expect(screen.getByText(/^\d+ min, /)).toBeTruthy();
});

test('a job opened from a deployment starts from the fix its map had, not the station; an old one is not used', async () => {
  const { point } = route.points.map((p) => ({ point: p }))[0];
  mockS.from = { name: '1 Made Up Street, Drysdale', point, station: true };
  keepFix(pretend(route, 1, T0 - 30_000)); // the deployment map's, 30 s ago
  await open();
  expect(mockS.asked).toHaveLength(1);
  await settle(16_000);
  expect(screen.queryByText('From your station, not where you are')).toBeNull();
  await act(async () => { screen.unmount(); });
  resetPhone(); phone.granted = true; mockS.asked = [];
  keepFix(pretend(route, 1, T0 - 5 * 60_000)); // too old
  await open();
  expect(mockS.asked).toHaveLength(0);
  await settle(16_000);
  expect(screen.getByText('From your station, not where you are')).toBeTruthy();
});

test('D54: no position: the way from a start chosen for the job, the station here, said to be from there and never spoken or followed, until there is one', async () => {
  const { point } = route.points.map((p) => ({ point: p }))[0];
  mockS.from = { name: '1 Made Up Street, Drysdale', point, station: true };
  await open();
  expect(screen.queryByTestId('planned')).toBeNull(); // the phone is asked first
  expect(mockS.asked).toHaveLength(0);
  await settle(16_000);
  expect(screen.getByText('From your station, not where you are')).toBeTruthy();
  expect(screen.getByText('1 Made Up Street, Drysdale. No GPS yet. Directions take over when there is a position.')).toBeTruthy();
  expect(screen.getByText(/^\d+ min, .* km$/)).toBeTruthy();
  expect(screen.getByTestId('source-planned')).toBeTruthy();
  expect(mockS.asked[0].locations[0]).toMatchObject({ lat: expect.closeTo(point.lat, 3) });
  mockCam.length = 0;
  await go(); // the job was typed, so its point is checked first
  expect(mockCam.length).toBeGreaterThan(0); // the whole way in view
  expect(screen.getByText('Show the route')).toBeTruthy();
  expect(onDirections()).toBe(false);
  expect(spoken).toEqual([]);
  expect(screen.queryByTestId('marker-you')).toBeNull();
  await tap('Change start');
  expect(views).toContain('start');
  await gps(20);
  expect(screen.queryByTestId('planned')).toBeNull();
  expect(screen.queryByTestId('source-planned')).toBeNull();
  expect(onDirections()).toBe(true);
  expect(spoken.length).toBeGreaterThan(0);
});

test('D54: what is on the way from the station is said on the job map, and never spoken', async () => {
  mockS.from = { name: 'Station', point: route.points[0], station: true };
  mockS.blocks = [{ id: 'c1', at: 900, text: 'Road closed', say: 'Road closed', road: 'Test Street', off: [{ lat: 1, lon: 2 }] }];
  await open();
  expect(screen.queryByText(/^On the way:/)).toBeNull();
  await settle(16_000);
  expect(screen.getByText('On the way: Road closed in 900 m, Test Street')).toBeTruthy();
  expect(screen.getByText('Change start')).toBeTruthy();
  await fireEvent.press(screen.getByRole('tab', { name: 'Job' })); // little room there: only what it is
  expect(screen.getByText('From your station, not where you are')).toBeTruthy();
  expect(screen.queryByText('Change start')).toBeNull();
  expect(spoken).toEqual([]);
});

test('D54: with location refused, the way from the station shows and Allow is still the main button', async () => {
  mockS.from = { name: 'Station', point: route.points[0], station: true };
  phone.coarse = true; phone.canAsk = false;
  await open();
  await settle(100);
  expect(screen.getByText('From your station, not where you are')).toBeTruthy();
  expect(screen.getByLabelText('Allow location')).toBeTruthy();
  expect(screen.queryByText('Show the route')).toBeNull();
});

test('D54: with no station set, Choose a start is offered', async () => {
  await open();
  await settle(16_000);
  expect(screen.getByText('Choose a start')).toBeTruthy();
  expect(mockS.asked).toHaveLength(0);
});

test('D54: a start with no way from it says so, and gives no time', async () => {
  mockS.from = { name: '-38.20000, 144.60000', point: { lat: -38.2, lon: 144.6 }, station: false }; mockS.fail = true;
  await open();
  await settle(16_000);
  expect(screen.getByText('No way from that start on the maps on this phone')).toBeTruthy();
  expect(screen.queryByText(/^\d+ min, /)).toBeNull();
  expect(screen.getByText('Change start')).toBeTruthy();
});

test('a position too rough to start from is said, and directions start once it is closer', async () => {
  await open();
  await gps(1, 0, { accuracy: 1800 });
  expect(screen.getByText('The phone only knows where it is to about 1.8 km. Directions start when it is closer.')).toBeTruthy();
  expect(mockS.asked).toHaveLength(0); // never routed from it
  await gps(2);
  expect(screen.queryByText(/only knows where it is/)).toBeNull();
  expect(screen.getByText(/^\d+ min, /)).toBeTruthy();
});

test('D113: a rough position starts the way from the phone, says so, says no turns, and starts again from a better one', async () => {
  await open(); await go();
  await gps(1, 0, { accuracy: 100 });
  expect(mockS.asked).toHaveLength(0); // a moment for a better one
  for (let s = 2; s < 6; s++) await gps(s, 0, { accuracy: 100 });
  expect(mockS.asked).toHaveLength(1); // once, though more came
  expect(onDirections()).toBe(true);
  expect(screen.getByText('Your position is only good to about 100 m. The first turns may be wrong.')).toBeTruthy();
  expect(screen.queryByText(/not where you are/)).toBeNull();
  expect(spoken).toEqual([]);
  await gps(6, 0, { accuracy: 10 });
  expect(mockS.asked).toHaveLength(2);
  expect(screen.queryByTestId('rough-start')).toBeNull();
  expect(spoken.length).toBeGreaterThan(0);
  await gps(7, 0, { accuracy: 100 }); // ignored once there has been a good one
  expect(mockS.asked).toHaveLength(2);
  expect(screen.queryByTestId('rough-start')).toBeNull();
});

test('D113: one rough position and no more is enough to start; one past 500 m is not', async () => {
  await open(); await go();
  await gps(1, 0, { accuracy: 600 });
  await settle(5000);
  expect(mockS.asked).toHaveLength(0);
  await gps(2, 0, { accuracy: 500 });
  await settle(5000);
  expect(mockS.asked).toHaveLength(1);
  expect(onDirections()).toBe(true);
});

test('D113: on a rough position, the way is found again once the truck has surely moved', async () => {
  await open(); await go();
  for (let s = 1; s < 6; s++) await gps(1, 0, { accuracy: 100 });
  await gps(1, 60, { accuracy: 100 });
  expect(mockS.asked).toHaveLength(1);
  await gps(1, 300, { accuracy: 100 });
  expect(mockS.asked).toHaveLength(2);
  expect(spoken).toEqual([]);
});

test('off the route: says so and asks again from there; the marker is where the truck is', async () => {
  await open();
  await gps(1); await go();
  await gps(2);
  for (let s = 3; s < 6; s++) { mockS.fail = true; await gps(s, 150); }
  expect(screen.getByText('Off the route. Finding a new way...')).toBeTruthy();
  mockS.fail = false;
  await settle(5000);
  await gps(6, 150);
  expect(mockS.asked.length).toBeGreaterThanOrEqual(2);
  expect(mockS.asked.at(-1)!.locations[0].lon).toBeGreaterThan(route.points[0].lon);
});

test('GPS lost for 10 seconds: says so and the marker stops; it clears when it comes back', async () => {
  await open();
  await gps(1); await go(); await gps(2);
  await settle(13_000);
  expect(screen.getByText('GPS lost. Showing your last position.')).toBeTruthy();
  await gps(15);
  expect(screen.queryByText('GPS lost. Showing your last position.')).toBeNull();
});

test('leaving the app stops the GPS and the voice; coming back picks up where the truck is', async () => {
  await open();
  await gps(1); await go();
  await act(async () => { for (const f of state) f('background'); }); await settle(10);
  expect(phone.listeners).toHaveLength(0);
  await settle(20_000);
  await act(async () => { for (const f of state) f('active'); }); await settle(10);
  expect(phone.listeners).toHaveLength(1);
  await gps(22);
  expect(screen.queryByText(/No GPS|GPS lost/)).toBeNull();
  expect(mockS.asked).toHaveLength(1);
});

const windCard = async () => { await fireEvent.press(screen.getByTestId('wind-dot')); await settle(10); };

test('something on the way shows above the stack, with the wind change behind the wind dot (D23, D75); Go around it only when tapped', async () => {
  const H = 3600_000, h = { t: T0, speed: 30, gust: 45, dir: 0, temp: 30, rh: 20 };
  mockS.forecast = { area: end, fetchedAt: T0, now: h, hours: Array.from({ length: 12 }, (_, i) => ({ ...h, t: T0 + (i + 1) * H, dir: i > 2 ? 225 : 0 })) };
  mockS.blocks = [{ id: 'x', at: 1200, text: 'Height limit 2.7 m', say: 'Height limit 2.7 metres', road: 'Test Street', off: [{ lat: 1, lon: 2 }] }];
  await open();
  await gps(1); await go();
  expect(screen.getByText(/^Height limit 2\.7 m in 1\.\d km$/)).toBeTruthy();
  expect(screen.getByLabelText(/A change is forecast\. Open$/)).toBeTruthy();
  await windCard();
  expect(screen.getByText(/^SW 30, \d\d:\d\d to /)).toBeTruthy();
  await fireEvent.press(screen.getByTestId('wind-fold')); await settle(10);
  expect(mockS.asked[0].exclude_locations).toBeUndefined();
  await tap('Go around it');
  expect(mockS.asked[1].exclude_locations).toEqual([{ lat: 1, lon: 2 }]);
  mockS.fail = true;
  await tap('Go around it');
  expect(screen.getByText('No other way found')).toBeTruthy();
  mockS.fail = false;
  let s = 2;
  while (screen.queryAllByLabelText(/Height limit/).length + screen.queryAllByText(/^Height limit/).length && s < route.time) await gps(s++);
  expect(s).toBeLessThan(route.time);
  expect(screen.getByLabelText(/A change is forecast\..*Open$/)).toBeTruthy();
  expect(spoken.some((t) => /^Height limit 2\.7 metres in .*Test Street\.$/.test(t))).toBe(true);
});

test('the map turns with the truck, dragging stops it, and Re-centre starts it again', async () => {
  await open();
  await gps(1); await go(); await layout();
  await gps(5);
  const n = mockCam.length, b = mockCam.at(-1)!.bearing!;
  expect(typeof b).toBe('number');
  await fireEvent(screen.getAllByTestId('map')[0], 'regionWillChange', { nativeEvent: { center: [0, 0], zoom: 15, bearing: 90, userInteraction: true } });
  await gps(6); await gps(7);
  expect(mockCam.length).toBe(n);
  expect(screen.getByTestId('marker-you')).toBeTruthy();
  await use('Re-centre');
  expect(mockCam.length).toBeGreaterThan(n);
  expect(screen.queryByLabelText('Re-centre')).toBeNull();
});

test('the marker is what was chosen, and a dot until the truck has moved', async () => {
  await open('arrow');
  await gps(0, 0, { speed: 0, heading: null });
  expect(screen.getByTestId('you-dot')).toBeTruthy();
  for (let s = 1; s < 4; s++) await gps(s);
  expect(StyleSheet.flatten(screen.getByTestId('you-arrow').props.style).transform[0].rotate).toMatch(/deg$/);
  await gps(4, 0, { speed: 0, heading: null }); // stopped: keeps the last direction
  expect(screen.getByTestId('you-arrow')).toBeTruthy();
});

test('sound off: turns show and are not spoken', async () => {
  await open('arrow', end, false);
  await gps(1); await go();
  for (let s = 2; s < 60; s++) await gps(s);
  expect(spoken).toEqual([]);
  await use('Spoken turns');
  expect(sounds).toEqual([true]);
});

test('back on the job map, directions keep going, and there is no Google Maps or Waze on either (D21)', async () => {
  await open();
  await gps(1); await go();
  expect(screen.queryByText(/Google Maps|Waze/)).toBeNull();
  await swap();
  expect(screen.queryByText(/Google Maps|Waze/)).toBeNull();
  expect(opened).toHaveLength(0);
  const n = spoken.length;
  for (let s = 2; s < route.time; s++) await gps(s);
  expect(spoken.length).toBeGreaterThan(n);
});

test('nothing about the job or the position goes to the network', async () => {
  global.fetch = jest.fn() as never;
  await open();
  await gps(1); await go(); await gps(2);
  expect(global.fetch).not.toHaveBeenCalled();
  expect(opened).toEqual([]);
});

test('directions to a hydrant go there, say hydrant, and Directions goes back to the job', async () => {
  // The test's one route ends at the job, so the hydrant is near its end (within END_MAX_M).
  const near = route.points[route.points.length - 3];
  mockS.hydrants = [{ id: 7, kind: 'hydrant', lat: near.lat, lon: near.lon, verified: null, substance: null, line: 60, bearing: 0, road: { metres: 90, seconds: 10 } }];
  await open();
  await gps(1);
  await fireEvent.press(screen.getByLabelText(/^Hydrant 1/)); await settle(10);
  await tap('Directions to the hydrant');
  await gps(2);
  expect(mockS.asked.at(-1)!.locations[1]).toEqual({ lat: near.lat, lon: near.lon });
  expect(screen.getByText('Hydrant 1, for 1 Test Road')).toBeTruthy();
  await swap();
  expect(screen.getByText(/ to hydrant 1$/)).toBeTruthy();
  await go(); await gps(3);
  expect(mockS.asked.at(-1)!.locations[1]).toEqual({ lat: end.lat, lon: end.lon });
});

const near = (i: number, id: number) => { const p = route.points[route.points.length - i]; return { id, kind: 'hydrant', lat: p.lat, lon: p.lon, verified: null, substance: null, line: 60, bearing: 0, road: { metres: 90, seconds: 10 } }; };

test('D23: no small map; Job map in the stack swaps to the job map, and Go comes back on the same route', async () => {
  mockS.hydrants = [near(3, 1), near(4, 2), near(5, 3)];
  await open();
  await gps(1); await go(); await layout();
  expect(screen.getAllByTestId('map', { includeHiddenElements: true })).toHaveLength(1);
  expect(screen.queryByTestId('small-1', { includeHiddenElements: true })).toBeNull();
  await swap();
  expect(onDirections()).toBe(false);
  await tap('Go');
  expect(onDirections()).toBe(true);
  expect(mockS.asked).toHaveLength(1); // the same route, not found again
});

test('arriving opens the job map once; the truck then shows where it really is; Directions finds the way back', async () => {
  await open();
  await gps(1); await go();
  let s = 2;
  while (onDirections() && s < route.time + 20) await gps(s++);
  expect(s).toBeLessThan(route.time + 20);
  expect(screen.getByText(/^(The job is|At the job|End of the route)/)).toBeTruthy();
  expect(screen.getByTestId('job-bar')).toBeTruthy(); // on scene by itself (F18)
  await gps(route.time, 200); await gps(route.time, 200); // drives on to a hydrant
  expect(onDirections()).toBe(false);
  expect(screen.getByTestId('marker-you').props.lngLat[0]).toBeCloseTo(end.lon + 200 / 87500, 5);
  await go(); await gps(route.time, 200);
  expect(mockS.asked).toHaveLength(2);
  expect(onDirections()).toBe(true);
});

test('moving the map while the way is being found keeps the job map up; directions are spoken and one tap away', async () => {
  await open();
  await go();
  await fireEvent(screen.getByTestId('map'), 'regionIsChanging', { nativeEvent: { center: [end.lon, end.lat], zoom: 15, bearing: 0, userInteraction: true } });
  expect(screen.getByText('Finding the way')).toBeTruthy();
  await gps(1);
  expect(onDirections()).toBe(false);
  expect(spoken[0]).toContain(route.depart);
  await go();
  expect(onDirections()).toBe(true);
});

test('the marker is drawn under the job pin and the hydrant labels', async () => {
  mockS.hydrants = [near(3, 1)];
  await open();
  await gps(1);
  const order = screen.getAllByTestId(/^marker-/).map((m) => m.props.testID);
  expect(order.indexOf('marker-you')).toBe(0);
  expect(order).toContain('marker-job');
});

test('wind arrows on the directions map and on the job map', async () => {
  const H = 3600_000, h = { t: T0, speed: 30, gust: 45, dir: 315, temp: 30, rh: 20 };
  mockS.forecast = { area: end, fetchedAt: T0, now: h, hours: Array.from({ length: 12 }, (_, i) => ({ ...h, t: T0 + (i + 1) * H })) };
  await open();
  await gps(1); await go(); await layout();
  const maps = () => screen.getAllByTestId('map', { includeHiddenElements: true });
  expect(within(maps()[0]).getByTestId('layer-wind-arrows', { includeHiddenElements: true })).toBeTruthy();
  await swap();
  expect(onDirections()).toBe(false);
  expect(maps()).toHaveLength(1);
  expect(within(maps()[0]).getByTestId('layer-wind-arrows', { includeHiddenElements: true })).toBeTruthy();
});

test('D18: a bridge too light for the truck is kept off with no tap, and the Job page says so; with no way round it says that', async () => {
  const light = { id: 'p7l', at: 1200, text: 'Load limit 10 t', say: 'Load limit 10 tonnes', road: 'Creek Road', off: [{ lat: 1, lon: 2 }], keep: 'Too heavy for it (truck 15 t)' };
  mockS.blocks = (() => (mockS.asked.length < 2 ? [light] : [])) as never; // the new way doesn't cross it
  await open('arrow', end, true, typical('heavy'));
  await gps(1); await go();
  expect(mockS.asked).toHaveLength(2);
  expect(mockS.asked[0].exclude_locations).toBeUndefined();
  expect(mockS.asked[1].exclude_locations).toEqual([{ lat: 1, lon: 2 }]); // no tap
  await gps(2);
  expect(screen.queryByText(/^Load limit/)).toBeNull();
  expect(spoken.some((t) => /Load limit/.test(t))).toBe(false); // never said, since it was about to be gone
  await fireEvent.press(screen.getByRole('tab', { name: 'Job' })); await settle(10);
  expect(screen.getAllByText('Route avoids: load limit 10 t, Creek Road (truck 15 t)').length).toBeGreaterThan(0); // in On the way's line, and open under it
});

test('D18: no way round a bridge too light for the truck: the route stays, and says so', async () => {
  mockS.blocks = [{ id: 'p7l', at: 1200, text: 'Load limit 10 t', say: 'Load limit 10 tonnes', road: 'Creek Road', off: [{ lat: 1, lon: 2 }], keep: 'Too heavy for it (truck 15 t)' }];
  await open('arrow', end, true, typical('heavy'));
  mockS.fail = false;
  await gps(1);
  mockS.fail = true; // the way round can't be found
  await go(); await gps(2);
  expect(mockS.asked).toHaveLength(2);
  expect(screen.getByText(/^Load limit 10.t in /)).toBeTruthy();
  expect(screen.getByText('Too heavy for it (truck 15 t). No other way found.')).toBeTruthy();
  expect(mockS.asked.length).toBe(2); // tried once, not over and over
});

test('no truck set: a light bridge is flagged only, as before', async () => {
  mockS.blocks = [{ id: 'p7l', at: 1200, text: 'Load limit 10 t', say: 'Load limit 10 tonnes', road: 'Creek Road', off: [{ lat: 1, lon: 2 }] }];
  await open();
  await gps(1); await go();
  expect(mockS.asked).toHaveLength(1);
  expect(screen.getByText('Go around it')).toBeTruthy();
});

test('D19: a fire near the route is flagged with CFA\'s words and said, and only gone around when tapped', async () => {
  const k = Math.floor(route.points.length / 3), p = route.points[k];
  mockS.feed = { fetched: T0, items: [{ id: '42', type: 'GRASS', status: 'Under Control', size: 'SMALL', lat: p.lat + 0.002, lon: p.lon, updated: T0 }] };
  await open();
  await gps(1);
  expect(screen.getByTestId('message-road')).toBeTruthy(); // on the job map as well, as a line (D95)
  await go();
  expect(screen.getByText(/^Grass fire in [\d.]+.(m|km), [\d.]+.(m|km) off the road$/)).toBeTruthy();
  expect(screen.getByText(/^Under Control, updated .* \(CFA\)$/)).toBeTruthy();
  expect(mockS.asked).toHaveLength(1); // flagged, not kept off
  let s = 2;
  while (!spoken.some((t) => /^Grass fire/.test(t)) && s < route.time) await gps(s++);
  expect(spoken.find((t) => /^Grass fire/.test(t))).toMatch(/^Grass fire in .*, \d+ metres off the road\.$/);
  if (!screen.queryByText('Go around it')) await windCard();
  await tap('Go around it');
  expect(mockS.asked.at(-1)!.exclude_locations).toHaveLength(1);
});

test('D20: satellite hotspots on the job map and directions map, and on the Job page as estimates', async () => {
  const near = { lat: end.lat + 800 / 110540, lon: end.lon, satellite: 'NOAA 21', seen: T0 - 40 * 60_000, accuracy: '± 0.375km' };
  mockS.hot = { fetched: T0, newest: T0, items: [near, { ...near, lat: end.lat + 3000 / 110540, seen: T0 - 4 * 3600_000 }] };
  await open();
  await gps(1); await layout();
  const marks = () => screen.queryAllByTestId('layer-hotspot-marks', { includeHiddenElements: true });
  expect(marks()).toHaveLength(1); // the job map
  await go(); await layout();
  const maps = screen.getAllByTestId('map', { includeHiddenElements: true });
  expect(maps).toHaveLength(1);
  expect(within(maps[0]).getByTestId('layer-hotspot-marks', { includeHiddenElements: true })).toBeTruthy();
  await fireEvent.press(screen.getByRole('tab', { name: 'Job' })); await settle(10);
  await fireEvent.press(screen.getByTestId('glance-fires')); await settle(10);
  expect(screen.getByText(/^2 within 5 km in the last 12 hours\. Nearest 800 m from the job: NOAA-21, 40 min ago, within about 400 m\.$/)).toBeTruthy();
  expect(screen.getByText(/not to use hotspots for safety-of-life decisions/)).toBeTruthy();
});

const tapJob = async (lat: number, lon: number, how: 'onPress' | 'onLongPress' = 'onPress') => { await act(async () => { screen.getByTestId('map').props[how]({ nativeEvent: { lngLat: [lon, lat] } }); }); await settle(10); };

test('D112: an empty spot tapped or held on the job map is marked, with Directions there; the job stays the job', async () => {
  await open();
  await gps(1); await layout();
  const at = { lat: end.lat + 500 / 110540, lon: end.lon };
  await tapJob(at.lat, at.lon);
  const strip = screen.getByTestId('spot-strip');
  expect(within(strip).getByText('500 m N of the job, in a straight line')).toBeTruthy();
  expect(within(strip).queryByText('Mark here')).toBeNull();
  expect(screen.getByTestId('spot-mark')).toBeTruthy();
  await tapJob(at.lat, at.lon); // a second tap puts it away, and opens nothing
  expect(screen.queryByTestId('spot-strip')).toBeNull();
  expect(screen.queryByTestId('spot-mark')).toBeNull();
  await tapJob(at.lat, at.lon, 'onLongPress');
  await fireEvent.press(within(screen.getByTestId('spot-strip')).getByText('Directions to the spot')); await settle(10);
  await gps(2);
  expect(screen.queryByTestId('spot-strip')).toBeNull();
  expect(onDirections()).toBe(true);
  const last = JSON.stringify(mockS.asked.at(-1));
  expect(last).toContain(String(at.lat).slice(0, 8));
});

test('D112: a tap in a warning area on the job map is a spot that names it, with its full words', async () => {
  const d = 0.02, ring = [[end.lon - d, end.lat - d], [end.lon + d, end.lat - d], [end.lon + d, end.lat + d], [end.lon - d, end.lat + d], [end.lon - d, end.lat - d]];
  mockS.warnings = readWarnings({ features: [{ properties: { feedType: 'warning', id: '1', category1: 'Watch and Act', action: 'Stay Informed', location: 'Place 1', updated: new Date(T0).toISOString(), text: 'Made up words.', cap: { event: 'Grass Fire' } },
    geometry: { type: 'GeometryCollection', geometries: [{ type: 'Point', coordinates: [end.lon, end.lat] }, { type: 'Polygon', coordinates: [ring] }] } }] }, T0) as never;
  await open();
  await gps(1); await layout();
  expect(screen.getByTestId('source-warning-areas').props.onPress).toBeUndefined();
  await tapJob(end.lat + 0.005, end.lon);
  const strip = within(screen.getByTestId('spot-strip'));
  expect(strip.getByText('Inside a Watch and Act area: Place 1')).toBeTruthy();
  await fireEvent.press(strip.getByText('Full warning')); await settle(10);
  expect(screen.getByText('Made up words.')).toBeTruthy();
});

test('D112: while directions are being found, a bump on the job map opens nothing', async () => {
  // No position comes: the job map stands in, and directions can still take over.
  await render(<Host marker="arrow" at={end} sound going />); await settle(30_000); await layout();
  expect(onDirections()).toBe(false);
  await tapJob(end.lat + 0.005, end.lon);
  await tapJob(end.lat + 0.005, end.lon, 'onLongPress');
  expect(screen.queryByTestId('spot-strip')).toBeNull();
  await gps(1);
  expect(onDirections()).toBe(true);
});

test('D112: a deployment mark on the job map has Directions', async () => {
  const { addMark, start } = require('../../src/deployment.ts');
  const { setDeploymentMarks } = require('../../src/markedWaterStore.ts');
  const marks = addMark(start(T0), 'staging', { lat: end.lat + 0.004, lon: end.lon }, T0, 'placed').after.marks;
  setDeploymentMarks(marks);
  try {
    await open();
    await gps(1); await layout();
    await fireEvent.press(screen.getByTestId(`tag-${marks[0].id}`)); await settle(400);
    await fireEvent.press(within(screen.getByTestId('dep-mark-strip')).getByLabelText('Directions to Staging')); await settle(10);
    await gps(2);
    expect(onDirections()).toBe(true);
  } finally { setDeploymentMarks([]); }
});

test('D20: a hotspot feed that has stopped shows none, and says so', async () => {
  mockS.hot = { fetched: T0, newest: T0 - 3 * 3600_000, items: [{ lat: end.lat, lon: end.lon + 0.01, satellite: 'HIMAWARI-9', seen: T0 - 3600_000, accuracy: '± 2km' }] };
  await open();
  await gps(1); await layout();
  expect(screen.queryAllByTestId('layer-hotspot-marks', { includeHiddenElements: true })).toHaveLength(0);
  await go();
  await fireEvent.press(screen.getByRole('tab', { name: 'Job' })); await settle(10);
  await fireEvent.press(screen.getByTestId('glance-fires')); await settle(10);
  expect(screen.getByText(/^No satellite hotspots have come in since .*They may have stopped coming, so none are shown\.$/)).toBeTruthy();
});

test('D20 step 2: hotspots near the route are one warning, said, and gone around only on a tap', async () => {
  const k = Math.floor(route.points.length / 3), p = route.points[k];
  const near = (dLat: number, mins: number) => ({ lat: p.lat + dLat, lon: p.lon, satellite: 'HIMAWARI-9', seen: T0 - mins * 60_000, accuracy: '± 2km' });
  mockS.hot = { fetched: T0, newest: T0, items: [near(0.004, 40), near(0.0045, 25)] };
  await open();
  await gps(1); await go();
  expect(screen.getByText(/^Satellite hotspots in [\d.]+.(m|km), [\d.]+.(m|km) off the road$/)).toBeTruthy();
  expect(screen.getByText('Estimate. Himawari-9, 25 min ago')).toBeTruthy();
  expect(mockS.asked).toHaveLength(1); // flagged, not kept off
  let s = 2;
  while (!spoken.some((t) => /^Satellite hotspots/.test(t)) && s < route.time) await gps(s++);
  expect(spoken.filter((t) => /^Satellite hotspot/.test(t))).toHaveLength(1);
  if (!screen.queryByText('Go around it')) await windCard();
  await tap('Go around it');
  expect(mockS.asked.at(-1)!.exclude_locations).toHaveLength(2);
});

test('D20 step 2: a hotspot tapped on the job map says what it is, as an estimate', async () => {
  mockS.hot = { fetched: T0, newest: T0, items: [{ lat: end.lat + 800 / 110540, lon: end.lon, satellite: 'NOAA 21', seen: T0 - 40 * 60_000, accuracy: '± 0.375km' }] };
  await open();
  await gps(1); await layout();
  await fireEvent(screen.getByTestId('source-hotspots', { includeHiddenElements: true }), 'press', { nativeEvent: { features: [{ properties: { i: 0 } }], lngLat: [end.lon, end.lat] } });
  await settle(10);
  expect(screen.getByText('Satellite hotspot')).toBeTruthy();
  expect(screen.getByText('A satellite saw heat here 40 min ago, somewhere in a square about 375 m across. A fire could be anywhere in it, and smaller. 800 m N of the job. An estimate, from NOAA-21. DEA Hotspots, Geoscience Australia.')).toBeTruthy();
  // Close in, the same hotspot is a square of the ground its pixel covered (F45), and tapping that says the same.
  expect(screen.getByTestId('layer-hotspot-fill', { includeHiddenElements: true })).toBeTruthy();
  await fireEvent(screen.getByTestId('source-hotspot-squares', { includeHiddenElements: true }), 'press', { nativeEvent: { features: [{ properties: { i: 0 } }], lngLat: [end.lon, end.lat] } });
  await settle(10);
  expect(screen.getByText(/^A satellite saw heat here .*in a square about 375 m across/)).toBeTruthy();
  expect(screen.getByText('Not for safety-of-life decisions.')).toBeTruthy();
  expect(screen.queryByText(/^Directions to/)).toBeNull(); // somewhere hot is not somewhere to go
  await fireEvent.press(screen.getByLabelText('Close')); await settle(10);
  expect(screen.queryByText('Satellite hotspot')).toBeNull();
});

test('D21: Overhead is flat and north up, following you; Ahead is tilted again; the choice is kept', async () => {
  await open();
  await gps(1); await go(); await layout();
  await gps(3);
  expect(mockCam.at(-1)).toMatchObject({ pitch: 50 });
  await use(/^Overhead/);
  expect(views).toEqual(['overhead']);
  await gps(4);
  expect(mockCam.at(-1)).toMatchObject({ pitch: 0, bearing: 0 });
  expect(screen.getByLabelText(/^Ahead/)).toBeTruthy();
  await use(/^Ahead/);
  await gps(5);
  expect(views).toEqual(['overhead', 'ahead']);
  expect(mockCam.at(-1)).toMatchObject({ pitch: 50 });
});

test('D21: turned by hand, a compass shows; tapping it puts north back up', async () => {
  await open();
  await gps(1); await go(); await layout();
  expect(screen.queryByLabelText('Compass. Put north up')).toBeNull();
  await fireEvent(screen.getAllByTestId('map')[0], 'regionWillChange', { nativeEvent: { center: [end.lon, end.lat], zoom: 15, bearing: 40, userInteraction: true } });
  await settle(10);
  await fireEvent.press(screen.getByLabelText('Compass. Put north up')); await settle(10);
  expect(mockCam.at(-1)).toMatchObject({ bearing: 0 });
  expect(screen.queryByLabelText('Compass. Put north up')).toBeNull();
  // The job map turns with two fingers too, with the same compass.
  await swap(); await settle(10);
  const map = screen.getAllByTestId('map').find((m) => m.props.touchRotate === true)!;
  expect(map).toBeTruthy();
  await fireEvent(map, 'regionIsChanging', { nativeEvent: { center: [end.lon, end.lat], zoom: 16, bearing: 300, userInteraction: true } });
  await settle(10);
  await fireEvent.press(screen.getByLabelText('Compass. Put north up')); await settle(10);
  expect(mockCam.at(-1)).toMatchObject({ bearing: 0 });
  expect(screen.queryByLabelText('Compass. Put north up')).toBeNull();
});

test('D21: Wind arrows in the layers turns the streaks off and on, on the job map and on the way; the dot stays', async () => {
  const H = 3600_000, h = { t: T0, speed: 30, gust: 45, dir: 315, temp: 30, rh: 20 };
  mockS.forecast = { area: end, fetchedAt: T0, now: h, hours: Array.from({ length: 12 }, (_, i) => ({ ...h, t: T0 + (i + 1) * H })) };
  await open();
  await gps(1); await layout();
  const streaks = () => screen.queryAllByTestId('layer-wind-arrows', { includeHiddenElements: true });
  expect(streaks()).toHaveLength(1);
  await fireEvent.press(screen.getByLabelText('Map layers')); await settle(10); await fireEvent.press(screen.getByTestId('stack-wind')); await settle(10); await fireEvent.press(screen.getByTestId('stack-shade')); await settle(10);
  expect(streaks()).toHaveLength(0);
  expect(screen.getByTestId('wind-dot')).toBeTruthy();
  await go(); await layout();
  expect(streaks()).toHaveLength(0); // kept on the way
  await fireEvent.press(screen.getByLabelText('Map layers')); await settle(10); await fireEvent.press(screen.getByTestId('stack-wind')); await settle(10); await fireEvent.press(screen.getByTestId('stack-shade')); await settle(10);
  expect(streaks()).toHaveLength(1);
  expect(screen.getByTestId('wind-dot')).toBeTruthy();
  expect(views).toEqual(['arrows off', 'arrows on']);
});

test('D21, D23: on the way, the menu and Job are in the strip; the Job page goes over the directions, which keep going', async () => {
  await open();
  await gps(1); await go();
  expect(screen.queryByLabelText('More')).toBeNull();
  expect(screen.getByLabelText('Menu')).toBeTruthy();
  await fireEvent.press(screen.getByRole('tab', { name: 'Job' })); await settle(10);
  expect(screen.getByText('Conditions')).toBeTruthy();
  expect(screen.getByRole('tab', { name: 'Job' }).props.accessibilityState.selected).toBe(true);
  expect(screen.queryByLabelText('Map layers')).toBeNull(); // the map's is not reachable
  await gps(2);
  await fireEvent.press(screen.getByRole('tab', { name: 'Map' })); await settle(10);
  expect(onDirections()).toBe(true); // still on the way, not back at the job map
});

test('the menu has Warnings and incidents: one list, CFA\'s incidents near the job under VicEmergency\'s warnings (`docs/warnings-spec.md` (not in the public copy))', async () => {
  mockS.feed = { fetched: T0, items: [{ id: '42', type: 'GRASS', status: 'Going', size: 'SMALL', lat: end.lat + 0.01, lon: end.lon, updated: T0 }] };
  await open();
  await gps(1);
  await use('Menu');
  await fireEvent.press(screen.getByLabelText('Warnings and incidents. Near the job')); await settle(10);
  expect(screen.getByRole('header', { name: 'Warnings and incidents' })).toBeTruthy();
  expect(screen.getByLabelText(/^Grass fire, going\. 1\.1 km N/)).toBeTruthy();
  // No read of the warnings on this phone: never an empty list that looks like none.
  expect(screen.getByText("Couldn't load warnings. There may be some Sizeup isn't showing.")).toBeTruthy();
  await fireEvent.press(screen.getByText('Open VicEmergency'));
  expect(opened).toEqual(['https://emergency.vic.gov.au/respond/']);
});

test('D22: with a job open the feed is read, and incidents are on the job map; one tapped says what it is in CFA\'s words; on the directions map too', async () => {
  mockS.feed = { fetched: T0, items: [{ id: '7', type: 'STRUCTURE', status: 'Under Control', size: 'SMALL', lat: end.lat + 600 / 111_320, lon: end.lon, updated: T0, kind: 'fire', road: 'TEST ST', locality: 'TESTVILLE' }] };
  await open();
  expect(mockS.incOn).toBe(true); // before directions start
  await gps(1); await layout();
  await fireEvent(screen.getByTestId('source-incidents', { includeHiddenElements: true }), 'press', { nativeEvent: { features: [{ properties: { i: 0 } }], lngLat: [end.lon, end.lat] } });
  await settle(10);
  expect(screen.getByText('Structure fire')).toBeTruthy();
  expect(screen.getByText(/^Test St, Testville, 600 m N · updated \d\d:\d\d$/)).toBeTruthy();
  expect(screen.getByText(/^CFA · loaded /)).toBeTruthy();
  expect(screen.getByText('Directions to the incident')).toBeTruthy(); // D77; which one it is, beside the job's own (D112)
  await fireEvent.press(screen.getByLabelText('Close')); await settle(10);
  expect(screen.queryByText('Structure fire')).toBeNull();
  await go();
  expect(screen.getByTestId('source-incidents', { includeHiddenElements: true })).toBeTruthy();
});

test('D22: the marker is small on the job map and full size on the directions map', async () => {
  await open('arrow');
  for (let s = 0; s < 4; s++) await gps(s);
  const width = () => StyleSheet.flatten(screen.getByTestId('you-arrow', { includeHiddenElements: true }).props.style).width;
  expect(width()).toBe(26);
  await go(); await layout(); await gps(4);
  expect(width()).toBe(52);
});

test('D23: Ahead and Overhead put the dot at the same spot on the screen, so only the map moves; the arrow turns with the map as it turns', async () => {
  await open();
  for (let s = 1; s < 4; s++) await gps(s);
  await go(); await layout();
  await gps(4);
  const ahead = (mockCam.at(-1) as unknown as { padding: unknown }).padding;
  const dotTop = () => StyleSheet.flatten(screen.getByTestId('you-arrow', { includeHiddenElements: true }).parent!.parent!.props.style).top;
  const top = dotTop();
  await use(/^Overhead/);
  await gps(5);
  expect((mockCam.at(-1) as unknown as { padding: unknown }).padding).toEqual(ahead);
  expect(dotTop()).toBe(top);
  // Half way through the map turning to north up, the arrow is turned by what the map shows, not where it is going.
  const rot = () => StyleSheet.flatten(screen.getByTestId('you-arrow', { includeHiddenElements: true }).props.style).transform[0].rotate;
  await fireEvent(screen.getAllByTestId('map')[0], 'regionIsChanging', { nativeEvent: { center: [end.lon, end.lat], zoom: 16, bearing: 30, userInteraction: false } });
  await settle(10);
  const halfway = rot();
  await fireEvent(screen.getAllByTestId('map')[0], 'regionDidChange', { nativeEvent: { center: [end.lon, end.lat], zoom: 16, bearing: 0, userInteraction: false } });
  await settle(10);
  expect(Number(halfway.replace('deg', '')) + 30).toBeCloseTo(Number(rot().replace('deg', '')), 0);
});

test('D33: Map and Job slide side by side under a strip that stays put, and the Job page goes once it is off the screen', async () => {
  // In tests the native animation doesn't run, so this checks where each is sent.
  const { Animated } = require('react-native');
  const timing = jest.spyOn(Animated, 'timing');
  await open();
  await gps(1); await layout();
  const job = () => screen.queryByTestId('slide-job', { includeHiddenElements: true });
  expect(job()).toBeNull();
  timing.mockClear();
  await fireEvent.press(screen.getByRole('tab', { name: 'Job' })); await settle(0);
  expect(job()).toBeTruthy();
  expect(timing.mock.calls.map((c) => c[1])).toContainEqual(expect.objectContaining({ toValue: 1, duration: 250 }));
  timing.mockClear();
  await fireEvent.press(screen.getByRole('tab', { name: 'Map' })); await settle(0);
  expect(timing.mock.calls.map((c) => c[1])).toContainEqual(expect.objectContaining({ toValue: 0, duration: 250 }));
  expect(screen.queryByText('Conditions')).toBeNull(); // on its way out, and not reachable
  await settle(300);
  expect(job()).toBeNull();
  timing.mockRestore();
});

/** A finger along the strip, as Android reports it: down, moves, and up. */
const swipe = async (dx: number, up = true) => {
  const strip = screen.getByTestId('page-strip').props;
  const ev = (x: number, t: number, was: number) => ({ nativeEvent: { touches: [{}], changedTouches: [], pageX: x, pageY: 700 }, persist: () => {}, touchHistory: { numberActiveTouches: 1, indexOfSingleActiveTouch: 0, mostRecentTimeStamp: t,
    touchBank: [{ touchActive: true, startPageX: 200, startPageY: 700, startTimeStamp: 1, currentPageX: x, currentPageY: 700, currentTimeStamp: t, previousPageX: was, previousPageY: 700, previousTimeStamp: t - 100 }] } });
  let took = false;
  await act(async () => {
    strip.onStartShouldSetResponderCapture(ev(200, 1, 200));
    took = strip.onMoveShouldSetResponderCapture(ev(200 + dx, 200, 200));
    if (!took) return;
    strip.onResponderGrant(ev(200 + dx, 200, 200));
    strip.onResponderMove(ev(200 + dx * 2, 400, 200 + dx));
    if (up) strip.onResponderRelease(ev(200 + dx * 2, 400, 200 + dx));
  });
  await settle(10);
  return took;
};
const here = () => screen.getAllByRole('tab').find((t) => t.props.accessibilityState.selected)!.props.accessibilityLabel;

test('D33: a swipe along the strip changes the page both ways; the wrong way, or a tap that wobbles, does not', async () => {
  await open();
  await gps(1); await layout();
  expect(await swipe(4)).toBe(false);
  await swipe(60); // right, from the map: nothing that way
  expect(here()).toBe('Map');
  await swipe(-60);
  expect(here()).toBe('Job');
  expect(screen.getByText('Conditions')).toBeTruthy();
  await swipe(60);
  expect(here()).toBe('Map');
  await settle(300);
  await swipe(-60, false); // held part way: the Job page is there to be seen, not yet to be used
  expect(screen.getByTestId('slide-job', { includeHiddenElements: true })).toBeTruthy();
  expect(here()).toBe('Map');
});

const HYD = (id: number, m: number) => ({ id, kind: 'hydrant', lat: end.lat + m / 111_320, lon: end.lon, verified: '2025-03-01', substance: null, line: m, bearing: 0, road: { metres: m + 20, seconds: 60 } });

test('D33: a hydrant tapped is ringed, its distance and directions take the bar, and a tap on the map or Back puts it back', async () => {
  mockS.hydrants = [HYD(1, 100), HYD(2, 200)];
  const handlers: (() => boolean)[] = [];
  const spy = jest.spyOn(BackHandler, 'addEventListener').mockImplementation((_e, fn) => { handlers.push(fn as never); return { remove: () => { handlers.splice(handlers.indexOf(fn as never), 1); } }; });
  await open();
  await gps(1); await layout();
  const ring = () => screen.queryByTestId('source-picked', { includeHiddenElements: true });
  const chip = (n: number) => screen.getByLabelText(new RegExp(`^Hydrant ${n}: `));
  const sel = (n: number) => chip(n).props.accessibilityState.selected;
  const map = () => screen.getAllByTestId('map')[0];
  expect(ring()).toBeNull(); expect(sel(1)).toBe(false);
  await fireEvent.press(chip(1)); await settle(10);
  expect(ring()).toBeTruthy(); expect([sel(1), sel(2)]).toEqual([true, false]);
  expect(screen.getByText('Hydrant 1. 120 m by road, 1 min')).toBeTruthy();
  expect(screen.getByText('Directions to the hydrant')).toBeTruthy();
  expect(screen.queryByText(/^(Go|Directions)$/)).toBeNull(); // one main button at a time
  // The bar it lies over keeps its place, so the map stays the same size and doesn't move.
  expect(screen.getByText(/^(Go|Directions)$/, { includeHiddenElements: true })).toBeTruthy();
  // The same tap, heard by the map as well, is not a tap away.
  await fireEvent(map(), 'press', { nativeEvent: {} }); await settle(400);
  expect(ring()).toBeTruthy();
  await fireEvent(map(), 'press', { nativeEvent: {} }); await settle(10);
  expect(ring()).toBeNull(); expect(sel(1)).toBe(false);
  expect(screen.getByText(/^(Go|Directions)$/)).toBeTruthy();
  // Back clears it too.
  await fireEvent.press(chip(2)); await settle(10);
  expect(ring()).toBeTruthy();
  await act(async () => { for (const h of [...handlers].reverse()) if (h()) return; }); await settle(10);
  expect(ring()).toBeNull();
  spy.mockRestore();
  // The same on the Job page's map, and changing page clears it.
  await fireEvent.press(screen.getByRole('tab', { name: 'Job' })); await settle(300);
  await fireEvent.press(screen.getByLabelText('Hydrant 2: 220 m by road')); await settle(10);
  expect(screen.getByText('Hydrant 2. 220 m by road, 1 min')).toBeTruthy();
  await fireEvent.press(screen.getByRole('tab', { name: 'Map' })); await settle(300);
  expect(screen.queryByText('Directions to the hydrant')).toBeNull();
});

const names = () => screen.queryAllByTestId(/^stack-(?!open|close|shade)/).map((b) => b.props.accessibilityLabel);

test('D46: the directions stack holds only layers and controls; switches leave it open and say their state', async () => {
  await open();
  await gps(1); await go(); await layout();
  expect(names()).toEqual([]);
  await fireEvent.press(screen.getByLabelText('Map layers')); await settle(10);
  expect(names()).toEqual(['Job map', 'Spoken turns', 'Road hazards', 'Height and load limits, fords', 'Warnings', 'Wind arrows', 'Contours and tracks', 'Satellite']);
  expect(screen.getByText('Spoken turns: on')).toBeTruthy();
  expect(screen.getByTestId('stack-close')).toBeTruthy(); // the same spot becomes Close
  await fireEvent.press(screen.getByTestId('stack-wind')); await settle(10);
  expect(views).toContain('arrows off');
  expect(screen.getByText('Wind arrows: off')).toBeTruthy(); // still open
  await fireEvent.press(screen.getByTestId('stack-shade')); await settle(10);
  expect(names()).toEqual([]);
  // Back closes it before anything else.
  await fireEvent.press(screen.getByLabelText('Map layers')); await settle(10);
  const backs: (() => boolean)[] = [];
  const spy = jest.spyOn(BackHandler, 'addEventListener').mockImplementation((_e, fn) => { backs.push(fn as never); return { remove: () => { backs.splice(backs.indexOf(fn as never), 1); } }; });
  await fireEvent.press(screen.getByTestId('stack-close')); await settle(10);
  await fireEvent.press(screen.getByLabelText('Map layers')); await settle(10);
  expect(names()).toHaveLength(8);
  await act(async () => { for (const h of [...backs].reverse()) if (h()) return; }); await settle(10);
  spy.mockRestore();
  expect(names()).toEqual([]);
  expect(onDirections()).toBe(true);
  // The menu closes it as it opens.
  await fireEvent.press(screen.getByLabelText('Map layers')); await settle(10);
  await fireEvent.press(screen.getByLabelText('Menu')); await settle(10);
  expect(screen.getByRole('header', { name: 'Menu' })).toBeTruthy();
  await fireEvent.press(screen.getByLabelText('Menu')); await settle(10);
  expect(names()).toEqual([]);
  // No sound switch or view switch left on the screen itself.
  expect(screen.queryByText('Menu')).toBeNull();
  expect(screen.queryByText(/^(Ahead|Overhead)$/)).toBeNull();
});

test('D23: the location button swaps Ahead and Overhead when on you, and re-centres once the map is moved', async () => {
  await open();
  await gps(1); await go(); await layout();
  expect(screen.getByTestId('locate-overhead')).toBeTruthy();
  await fireEvent.press(screen.getByTestId('locate-overhead')); await settle(10);
  expect(views).toEqual(['overhead']);
  expect(screen.getByTestId('locate-ahead')).toBeTruthy();
  await fireEvent(screen.getAllByTestId('map')[0], 'regionWillChange', { nativeEvent: { center: [0, 0], zoom: 15, bearing: 0, userInteraction: true } });
  await settle(10);
  expect(screen.getByTestId('locate-centre')).toBeTruthy();
  await fireEvent.press(screen.getByTestId('locate-centre')); await settle(10);
  expect(views).toEqual(['overhead']); // re-centred, not swapped
  expect(screen.getByTestId('locate-ahead')).toBeTruthy();
});

test('D46: the job map stack has only layers, no actions, and the Job page none, and the location button once moved', async () => {
  await open();
  await gps(1); await layout();
  await fireEvent.press(screen.getByLabelText('Map layers')); await settle(10);
  expect(names()).toEqual(['Road hazards', 'Height and load limits, fords', 'Warnings', 'Wind arrows', 'Contours and tracks', 'Satellite']);
  await fireEvent.press(screen.getByTestId('stack-close')); await settle(10);
  expect(screen.queryByTestId('locate-job')).toBeNull();
  await fireEvent(screen.getAllByTestId('map')[0], 'regionDidChange', { nativeEvent: { center: [end.lon + 0.01, end.lat], zoom: 15, bearing: 0, userInteraction: true } });
  await settle(10);
  expect(screen.getByLabelText('Back to the job')).toBeTruthy();
  // The Job page's close map has no layers to switch.
  await fireEvent.press(screen.getByRole('tab', { name: 'Job' })); await settle(300);
  expect(screen.queryByLabelText('Map layers')).toBeNull();
  expect(screen.getByText('Conditions')).toBeTruthy();
});

test('D23, D75: the wind dot opens to say how old the forecast is and the wind change, on the job map and on the way', async () => {
  const H = 3600_000, h = { t: T0, speed: 30, gust: 45, dir: 0, temp: 30, rh: 20 };
  mockS.forecast = { area: end, fetchedAt: T0 - 3 * 60_000, now: h, hours: Array.from({ length: 12 }, (_, i) => ({ ...h, t: T0 + (i + 1) * H, dir: i > 2 ? 225 : 0 })) };
  await open();
  await gps(1); await layout();
  expect(screen.queryByText(/^SW 30, \d\d:\d\d to /)).toBeNull(); // folded: the spot only
  expect(screen.getByLabelText('Wind from N, 30 kilometres an hour, gusts 45. A change is forecast. Open')).toBeTruthy();
  await windCard();
  expect(screen.getAllByText(/^SW 30, \d\d:\d\d to /)).toHaveLength(1); // in the card, not as a note too
  expect(screen.getByText('Open-Meteo forecast, 3 min ago')).toBeTruthy();
  await go(); await layout();
  expect(screen.getByLabelText('Wind from N, 30 kilometres an hour, gusts 45. A change is forecast. Open')).toBeTruthy();
  await windCard();
  expect(screen.getAllByText(/^SW 30, \d\d:\d\d to /)).toHaveLength(1);
});

test('D23: the map credit shows in full, then shrinks to an i after 5 seconds or a touch; the i shows it again', async () => {
  await open();
  await gps(1); await layout();
  expect(screen.getByText('© OpenStreetMap contributors, Protomaps')).toBeTruthy();
  await settle(5100);
  expect(screen.queryByText('© OpenStreetMap contributors, Protomaps')).toBeNull();
  await fireEvent.press(screen.getByLabelText('Map data credit')); await settle(10);
  await fireEvent.press(screen.getByLabelText(/^Map data ©/)); await settle(10);
  expect(opened).toContain('https://www.openstreetmap.org/copyright');
  await fireEvent(screen.getAllByTestId('map')[0], 'regionDidChange', { nativeEvent: { center: [end.lon + 0.01, end.lat], zoom: 15, bearing: 0, userInteraction: true } });
  await settle(10);
  expect(screen.getByLabelText('Map data credit')).toBeTruthy();
  // And on the directions map, beside the stack.
  await go(); await layout();
  expect(screen.getByText('© OpenStreetMap contributors, Protomaps')).toBeTruthy();
  for (const m of screen.getAllByTestId('map', { includeHiddenElements: true })) expect(m.props.attribution).toBe(false);
});

test('D24, D46: Stop directions, beside the time, ends the spoken turns and keeps the job on the job map', async () => {
  await open();
  await gps(1); await go(); await layout();
  expect(onDirections()).toBe(true);
  await use('Stop directions');
  expect(onDirections()).toBe(false);
  expect(screen.getByRole('tab', { name: 'Job' })).toBeTruthy(); // the job is still open
  const n = spoken.length;
  for (let s = 2; s < route.time; s++) await gps(s);
  expect(spoken.length).toBe(n); // unlike Job map, nothing more is said
  expect(screen.getByText(/^(Go|Directions)$/)).toBeTruthy(); // and they can be started again
});

test('F27, D95: Move the pin and Finish job are on the job map before directions and on scene, not while driving', async () => {
  await open();
  expect(screen.getByTestId('job-links')).toBeTruthy();
  await gps(1); await go(); await layout();
  expect(screen.queryByTestId('job-links')).toBeNull(); // the drive bar has Stop only
  await use('Stop directions');
  await use('Move the pin');
  expect(views).toContain('move'); // straight to the move map, no page between
  await use('Finish job. Asks first');
  expect(views).toContain('finish'); // App asks Finish this job? first

});

test('F17 (D58): while the way is found the button is the wait, with Stop beside it, and after 10 s it says how long', async () => {
  await open();
  await go();
  expect(screen.getByTestId('finding')).toBeTruthy();
  expect(screen.queryByText(/^(Go|Directions)$/)).toBeNull(); // nothing that looks as if it wasn't pressed
  expect(screen.queryByText(/Still working it out/)).toBeNull();
  await settle(11_000);
  expect(screen.getByText(/^Still working it out: 1[01] s$/)).toBeTruthy();
  await use('Stop finding the way');
  expect(screen.queryByTestId('finding')).toBeNull();
  expect(screen.getByText(/^(Go|Directions)$/)).toBeTruthy();
});

test('F18 (D58): the job map has one layout, before directions and after Stop: the address in the bar under it, with a smaller Directions', async () => {
  await open();
  const bar = () => within(screen.getByTestId('job-bar')).getByRole('header', { name: '1 Test Road' });
  expect(bar()).toBeTruthy();
  expect(screen.getAllByRole('header')).toHaveLength(1); // nothing at the top (D95, U11)
  await gps(1); await go(); await layout();
  await use('Stop directions');
  expect(bar()).toBeTruthy();
  expect(screen.getAllByRole('header')).toHaveLength(1);
  await use(/^(Go|Directions)$/);
  await gps(2);
  expect(onDirections()).toBe(true);
  expect(screen.queryByTestId('job-bar')).toBeNull();
});

test('D36: Topo is off until switched on in the stack, then on both maps, always under the route', async () => {
  await open();
  await gps(1); await layout();
  const seen = () => screen.getAllByTestId(/^layer-topo-/, { includeHiddenElements: true }).map((l) => l.props.layout.visibility);
  expect(new Set(seen())).toEqual(new Set(['none']));
  await fireEvent.press(screen.getByLabelText('Map layers')); await settle(10);
  await fireEvent.press(screen.getByTestId('stack-topo')); await settle(10);
  expect(screen.getByText('Contours and tracks: on')).toBeTruthy(); // the stack stays open
  expect(new Set(seen())).toEqual(new Set(['visible']));
  await fireEvent.press(screen.getByTestId('stack-close')); await settle(10);
  await go(); await layout();
  expect(new Set(seen())).toEqual(new Set(['visible']));
  // Drawn first, so nothing of it covers the route, whenever it is switched on.
  const drawn = screen.getAllByTestId(/^layer-(topo-|route-)/, { includeHiddenElements: true }).map((l) => String(l.props.testID));
  expect(drawn.findIndex((id) => id.startsWith('layer-route-'))).toBe(drawn.filter((id) => id.startsWith('layer-topo-')).length);
});

test('N22: a closure on the route is drawn on the directions map, and a tap says so with Go around it', async () => {
  const p = route.points[Math.floor(route.points.length / 2)];
  mockS.roads = { fetched: T0, snapshot: { format: 1, fetched: T0, source: '', items: [{ id: 'x', road: 'TEST ROAD', type: 'Crash', subtype: 'Vehicle Collision', status: 'Active', impact: 'Road closed', description: 'Both directions.', updated: null, at: [[p.lon, p.lat]] }] } };
  mockS.blocks = [{ id: 'cx', at: route.length / 2, text: 'Road closed', say: 'Road closed', road: 'TEST ROAD', off: [p] }];
  await open();
  await gps(1); await go(); await layout();
  const src = screen.getByTestId('source-road-marks');
  await act(async () => { (src.props.onPress as (e: unknown) => void)({ nativeEvent: { features: [{ geometry: { type: 'Point' }, properties: { id: 'cx' } }] } }); });
  const bar = within(screen.getByTestId('mark-bar'));
  expect(bar.getByText('Road closed: vehicle collision')).toBeTruthy();
  expect(bar.getByText(/On the route Sizeup is giving$/)).toBeTruthy();
  const asked = mockS.asked.length;
  await fireEvent.press(bar.getByText('Go around it')); await settle(50);
  expect(mockS.asked.length).toBe(asked + 1);
  expect(mockS.asked.at(-1)!.exclude_locations).toHaveLength(1);
});

test('parked well off the road: directions are found and said once, and the warning stays put', async () => {
  const p = route.points[Math.floor(route.points.length / 2)];
  mockS.blocks = [{ id: 'cx', at: route.length / 2, text: 'Road closed', say: 'Road closed', road: 'TEST ROAD', off: [p] }];
  await open();
  const yard = { point: { lat: route.points[0].lat + 90 / 110540, lon: route.points[0].lon + 90 / 87500 }, speed: 0, heading: null };
  await gps(1, 0, yard); await go();
  for (let s = 2; s < 40; s++) { await gps(s, 0, yard); expect(screen.queryByText(/^Road closed in /) ?? screen.getByLabelText(/Road closed in /)).toBeTruthy(); }
  expect(mockS.asked).toHaveLength(1);
  expect(spoken.filter((t) => t.includes(route.depart))).toHaveLength(1);
  expect(screen.queryByText(/Off the route/)).toBeNull();
});

test('Go around it, given the same way again, keeps the route and says there is no other', async () => {
  const p = route.points[Math.floor(route.points.length / 2)];
  mockS.blocks = [{ id: 'cx', at: route.length / 2, text: 'Changed conditions', say: 'Changed conditions', road: 'TEST ROAD', off: [p] }];
  await open(); await gps(1); await go();
  const said = spoken.length;
  await tap('Go around it');
  expect(mockS.asked).toHaveLength(2);
  expect(screen.getByText('No other way found')).toBeTruthy();
  expect(spoken).toHaveLength(said); // the same route isn't said again
});

test('a warning with no room under the wind goes in a band above the map', async () => {
  mockS.blocks = [{ id: 'x', at: 1200, text: 'Road closed', say: 'Road closed', road: 'Test Street', off: [{ lat: 1, lon: 2 }] }];
  await open(); await gps(1); await go();
  expect(screen.queryByTestId('warning-band')).toBeNull();
  const size = async (el: { parent: unknown }, height: number) => { await fireEvent(el as never, 'layout', { nativeEvent: { layout: { width: 390, height } } }); await settle(10); };
  await size(screen.getByTestId('warning-box') as never, 220);                        // the warning's own box
  await size(screen.getByTestId('directions-room') as never, 700); // plenty
  expect(screen.queryByTestId('warning-band')).toBeNull();
  await size(screen.getByTestId('directions-room') as never, 280); // a small phone
  const band = within(screen.getByTestId('warning-band'));
  expect(band.getByText(/^Road closed in /)).toBeTruthy();
  expect(band.getByText('Go around it')).toBeTruthy();
});

// VicEmergency's warnings on a job (`docs/warnings-spec.md` (not in the public copy)). Made-up warnings, shaped like the feed's.
const box = (p: { lat: number; lon: number }, d: number) => [[p.lon - d, p.lat - d], [p.lon + d, p.lat - d], [p.lon + d, p.lat + d], [p.lon - d, p.lat + d], [p.lon - d, p.lat - d]];
const warningsAt = (p: { lat: number; lon: number }, d = 0.01, level = 'Watch and Act') => readWarnings({ properties: { lastUpdated: new Date(T0).toISOString() }, features: [{
  properties: { feedType: 'warning', id: '9001', category1: level, action: 'Leave Now', location: 'Madeup, Nowhere', updated: new Date(T0 - 600_000).toISOString(), text: 'WATCH AND ACT - GRASS FIRE - Leave Now\nMade-up words.', cap: { event: 'Grass Fire', contact: 'someone@example.invalid' } },
  geometry: { type: 'GeometryCollection', geometries: [{ type: 'Point', coordinates: [p.lon, p.lat] }, { type: 'Polygon', coordinates: [box(p, d)] }] },
}] }, T0);

test('warnings: a job inside an area says so on the job map, then folds; the area tapped, the strip has the action line in quote marks, and Full warning the whole wording', async () => {
  mockS.warnings = warningsAt(end);
  await open();
  await gps(1); await layout();
  expect(screen.getByTestId('message-warning')).toBeTruthy();
  expect(screen.queryByText(/Leave Now/)).toBeNull(); // not on the map's line: it would read as an order to the crew
  await settle(10_000);
  expect(screen.queryByTestId('message-warning')).toBeNull();
  expect(screen.getByLabelText(/Job is inside a Watch and Act area.*Open$/)).toBeTruthy();
  await fireEvent(screen.getByTestId('source-warning-points', { includeHiddenElements: true }), 'press', { nativeEvent: { features: [{ properties: { id: '9001' } }], lngLat: [end.lon, end.lat] }, stopPropagation() {} }); await settle(10);
  const strip = within(screen.getByTestId('warning-strip'));
  expect(strip.getByText('Watch and Act: grass fire')).toBeTruthy();
  expect(strip.getByText('To the public: "Leave Now"')).toBeTruthy();
  expect(strip.getByText('The job is inside it')).toBeTruthy();
  expect(strip.getByText(/^VicEmergency, updated \d\d:\d\d, loaded \d\d:\d\d$/)).toBeTruthy();
  await fireEvent.press(strip.getByText('Full warning')); await settle(10);
  expect(screen.getByText('WATCH AND ACT - GRASS FIRE - Leave Now\nMade-up words.')).toBeTruthy();
  await fireEvent.press(screen.getByText('Open VicEmergency'));
  expect(opened).toEqual(['https://emergency.vic.gov.au/respond/#!/warning/9001/moreinfo']);
});

test('warnings: no line for a job outside every area, and a quiet line when they have never been read', async () => {
  mockS.warnings = warningsAt({ lat: end.lat + 0.1, lon: end.lon });
  await open();
  await gps(1); await layout();
  expect(screen.queryByTestId('message-warning')).toBeNull();
  expect(screen.queryByText(/outside/i)).toBeNull();
  expect(screen.queryByText("Warnings couldn't load")).toBeNull();
  mockS.warnings = null;
  await open();
  expect(screen.getAllByText("Warnings couldn't load").length).toBeGreaterThan(0);
});

test('warnings: the Job page has a Warnings row, first when the job is inside one', async () => {
  mockS.warnings = warningsAt(end);
  await open();
  await gps(1); await go(); await layout();
  await fireEvent.press(screen.getByRole('tab', { name: 'Job' })); await settle(10);
  const rows = screen.getAllByTestId(/^glance-/, { includeHiddenElements: true }).map((e) => e.props.testID);
  expect(rows.indexOf('glance-warnings')).toBeLessThan(rows.indexOf('glance-water'));
  expect(screen.getByLabelText(/^Warnings\. Job is inside a Watch and Act area\. Madeup, Nowhere · VicEmergency, loaded/)).toBeTruthy();
});

test('warnings: on the way, an area the route crosses is said once ahead, quietly, never spoken and with no Go around it', async () => {
  const i = route.along.findIndex((a) => a > 1500);
  mockS.warnings = warningsAt(route.points[i], 0.002);
  await open();
  await gps(1);
  await go(); await layout(); await gps(2);
  expect(within(screen.getByTestId('warning-ahead')).getByText(/^Watch and Act area in \d/)).toBeTruthy();
  expect(screen.queryByText('Go around it')).toBeNull();
  expect(spoken.join(' ')).not.toMatch(/watch and act/i);
});

test('planned works on the way (D81): one quiet line ahead, never spoken, no Go around it; a closed bridge is a full warning', async () => {
  const i = route.along.findIndex((a) => a > 1500), p = route.points[i];
  mockS.blocks = [{ id: 'cw', at: route.along[i], text: 'Entry ramp closed (planned works 20:00 to 05:00)', say: 'Planned works, entry ramp closed', road: 'EXAMPLE FWY', off: [p], quiet: true }];
  await open();
  await gps(1);
  await go(); await layout(); await gps(2);
  expect(within(screen.getByTestId('works-ahead')).getByText(/^Entry ramp closed \(planned works 20:00 to 05:00\) in \d/)).toBeTruthy();
  expect(screen.queryByText('Go around it')).toBeNull();
  expect(spoken.join(' ')).not.toMatch(/planned works|ramp/i);
});

test('fire danger: the Job page has the rating and ban for the job\'s district, after water and the wind, in CFA\'s words, with the days to come', async () => {
  const midnight = (n: number) => new Date(new Date(T0).setHours(24 * n, 0, 0, 0)).toISOString(); // each day's local midnight, as the feed gives it
  const day = (n: number, r: string, ban: boolean) => ({ date: midnight(n), fdr: { Central: r }, tfb: { Central: ban ? 'YES - TOTAL FIRE BAN IN FORCE' : 'NO - RESTRICTIONS MAY APPLY' } });
  mockS.warnings = readWarnings({ features: [], properties: { lastUpdated: new Date(T0).toISOString(), conditions: { forecasts: [day(0, 'EXTREME', true), day(1, 'HIGH', false)] } } }, T0);
  await open();
  await gps(1); await go(); await layout();
  await fireEvent.press(screen.getByRole('tab', { name: 'Job' })); await settle(10);
  const rows = screen.getAllByTestId(/^glance-/, { includeHiddenElements: true }).map((e) => e.props.testID);
  expect(rows.filter((r) => ['glance-water', 'glance-wind', 'glance-danger', 'glance-roads'].includes(r))).toEqual(['glance-water', 'glance-wind', 'glance-danger', 'glance-roads']);
  expect(screen.getByText('TOTAL FIRE BAN')).toBeTruthy();
  expect(screen.getByLabelText(/^Fire danger\. Fire danger today: EXTREME · Total Fire Ban\. Central district · CFA, through VicEmergency, loaded/)).toBeTruthy();
  await fireEvent.press(screen.getByTestId('glance-danger')); await settle(10);
  expect(screen.getByText('Today, Total Fire Ban')).toBeTruthy();
  expect(screen.getByText('Tomorrow')).toBeTruthy();
});

test('D80: a public building tapped on the job map gives Directions to it, as to a hydrant: the job stays the job', async () => {
  const { places } = require('../../src/placeRows.ts');
  const i = places().list.findIndex((p: { name: string }) => p.name === 'Drysdale Fire Station');
  await open();
  await gps(1); await layout();
  await fireEvent(screen.getByTestId('source-places', { includeHiddenElements: true }), 'press', { nativeEvent: { features: [{ properties: { i } }], lngLat: [end.lon, end.lat] } });
  await settle(10);
  expect(screen.getByTestId('place-strip')).toBeTruthy();
  expect(screen.getByText(/^Fire station\. Vicmap Features of Interest/)).toBeTruthy();
  const fs = places().list[i].point;
  await fireEvent.press(screen.getByTestId('place-directions'));
  await gps(2);
  expect(screen.queryByTestId('place-strip')).toBeNull();
  expect(mockS.asked.at(-1)!.locations[1]).toEqual({ lat: fs.lat, lon: fs.lon });
});

test('data points plan, step 3: the Job page lists the way in order, one road in first, a level crossing quiet and not a stop', async () => {
  mockS.roads = { summary: { access: null, notes: [], gates: 'x', wayIn: { one: true, text: 'One road in. It is a no through road for 1.4 km from Main Road.', line: null } } } as never;
  mockS.blocks = [
    { id: 'x1', at: 1200, text: 'Level crossing', say: 'Level crossing', quiet: true, road: null, off: [{ lat: 1, lon: 2 }] },
    { id: 'f2', at: 3100, text: 'Ford', say: 'Ford', road: 'Creek Road', off: [{ lat: 1, lon: 3 }] },
  ] as never;
  await open();
  await gps(1); await go();
  await fireEvent.press(screen.getByRole('tab', { name: 'Job' })); await settle(10);
  const page = screen.getByTestId('slide-job');
  const lines = () => within(page).getAllByText(/^(One road in\. .*Main Road\.$|Level crossing in|Ford in)/).map((t) => String(t.props.children));
  expect(lines()).toEqual(['Ford in 3.1 km']); // U1: the row starts closed, on the first thing that can stop the truck
  expect(within(page).getByText('Creek Road · One road in · 1 more')).toBeTruthy();
  await fireEvent.press(within(page).getByTestId('glance-way')); await settle(10);
  expect(lines()).toEqual(['Ford in 3.1 km', 'One road in. It is a no through road for 1.4 km from Main Road.', 'Level crossing in 1.2 km', 'Ford in 3.1 km, Creek Road']);
  // The ford is a stop box, the level crossing plain text.
  const parentStyle = (t: string) => JSON.stringify(within(page).getAllByText(t).at(-1)!.parent?.parent?.props.style ?? null);
  expect(parentStyle('Ford in 3.1 km, Creek Road')).not.toEqual(parentStyle('Level crossing in 1.2 km'));
  expect(within(page).getAllByText('Ford in 3.1 km, Creek Road').at(-1)!.parent?.parent?.type).toBe('View');
  expect(within(page).getByText(/^These are in the order you reach them.*Boom gates, private gates and anything not reported won.t show/)).toBeTruthy();
  mockS.roads = undefined as never;
});

test('data points plan, step 4: a job near the Murray says the feeds stop at the NSW line, under Fires nearby', async () => {
  await open('arrow', { lat: -36.13, lon: 144.75 }); // Echuca
  await fireEvent.press(screen.getByRole('tab', { name: 'Job' })); await settle(10);
  const page = screen.getByTestId('slide-job');
  await fireEvent.press(within(page).getByText('Fires nearby now')); await settle(10);
  expect(within(page).getByText(/^Near the NSW border\. Sizeup reads Victoria's incident and warning feeds only/)).toBeTruthy();
});

test('near the border the closed rows say what may be missing, only once each has loaded', async () => {
  const echuca = { lat: -36.13, lon: 144.75 };
  Object.assign(mockS, { feed: { items: [], fetched: T0 }, warnings: warningsAt({ lat: -37.5, lon: 144.75 }), roads: { closures: [], fetched: T0 } });
  await open('arrow', echuca);
  await fireEvent.press(screen.getByRole('tab', { name: 'Job' })); await settle(10);
  const page = screen.getByTestId('slide-job');
  for (const [row, what] of [['fires', 'Incidents'], ['warnings', 'Warnings'], ['roads', 'Closures']]) {
    expect(within(page).getByTestId(`glance-${row}`).props.accessibilityLabel).toContain(`${what} over the border may be missing`);
  }
  await screen.unmount();
  Object.assign(mockS, { feed: null, warnings: null, roads: {} });
  await open('arrow', echuca);
  await fireEvent.press(screen.getByRole('tab', { name: 'Job' })); await settle(10);
  expect(within(screen.getByTestId('slide-job')).queryByText(/over the border may be missing/)).toBeNull();
});

test('data points plan, step 4: a job well inside Victoria says nothing about a border', async () => {
  await open();
  await fireEvent.press(screen.getByRole('tab', { name: 'Job' })); await settle(10);
  const page = screen.getByTestId('slide-job');
  await fireEvent.press(within(page).getByText('Fires nearby now')); await settle(10);
  expect(within(page).queryByText(/border/)).toBeNull();
});

// ---- N27, D94: tablets ----

/** A made-up hydrant this far away by road. */
const hyd = (id: number, metres: number) => ({ id, kind: 'hydrant', lat: end.lat + id / 1000, lon: end.lon, verified: '2026-08-01', substance: null, line: metres - 10, bearing: 0, road: { metres, seconds: 60 } });

test('N27: which windows get the tablet layout, by the room there is', () => {
  for (const [w, h] of [[412, 860], [600, 390], [600, 700], [820, 590], [390, 844]]) expect([w, h, tabletFor(w, h)]).toEqual([w, h, null]);
  expect(tabletFor(960, 528)).toMatchObject({ side: true, panel: 360 });
  // A phone on its side in a browser: the map had 74 of 360 (R7).
  for (const [w, h] of [[780, 360], [860, 412], [932, 430]]) expect(tabletFor(w, h)).toMatchObject({ side: true, panel: 320 });
  expect(tabletFor(600, 888)).toMatchObject({ side: false });
  expect(tabletFor(1280, 800)).toMatchObject({ side: true, panel: 440 });
  expect(tabletFor(1180, 750)).toMatchObject({ side: true, panel: 440 });
  expect(tabletFor(820, 1180)).toMatchObject({ side: false });
  expect(tabletFor(960, 528)).toBe(tabletFor(960, 560)); // the same object, so nothing is worked out again
});

test('N27: sideways, the turn, the closure and the hydrants are in the panel, with no tabs; tanks are never among them (D8)', async () => {
  setWindow([960, 600]);
  mockS.hydrants = [hyd(1, 90), hyd(2, 140), hyd(3, 300)];
  mockS.blocks = [{ id: 'x', at: 1200, text: 'Height limit 2.7 m', say: 'Height limit 2.7 metres', road: 'Test Street', off: [{ lat: 1, lon: 2 }] }];
  await open(); await gps(1);
  expect(screen.queryAllByRole('tab')).toHaveLength(0);
  // Not started: three hydrants listed, and a tap rings one and gives its words in the panel.
  const list = () => within(screen.getByTestId('panel-hydrants'));
  expect(list().getAllByRole('button')).toHaveLength(3);
  await fireEvent.press(list().getByLabelText('Hydrant 2: 140 m by road, 1 min')); await settle(10);
  expect(within(screen.getByTestId('panel')).getByText('Hydrant 2. 140 m by road, 1 min')).toBeTruthy();
  await use('Close');
  await go();
  const panel = within(screen.getByTestId('panel'));
  expect(panel.getByTestId('turn')).toBeTruthy();
  expect(within(panel.getByTestId('panel-stop')).getByText(/^Height limit 2\.7 m in 1\.\d km$/)).toBeTruthy();
  expect(list().getAllByRole('button')).toHaveLength(2);
  expect(screen.queryByTestId('warning-band')).toBeNull();
  expect(screen.getAllByText('Go around it')).toHaveLength(1);
  await tap('Go around it');
  expect(mockS.asked.at(-1)!.exclude_locations).toEqual([{ lat: 1, lon: 2 }]);
});

test('N27: turning the tablet keeps directions going on the same map; the menu opens and closes from the panel', async () => {
  setWindow([960, 600]);
  await open(); await gps(1); await go();
  const n = mockS.asked.length, said = spoken.length, map = screen.getAllByTestId('map')[0];
  await act(async () => { setWindow([600, 960]); }); await settle(10);
  expect(onDirections()).toBe(true);
  expect(screen.getAllByTestId('turn')).toHaveLength(1);
  expect(screen.getAllByTestId('map')[0]).toBe(map);
  expect(mockS.asked).toHaveLength(n); expect(spoken).toHaveLength(said);
  await act(async () => { setWindow([960, 600]); }); await settle(10);
  expect(onDirections()).toBe(true);
  await fireEvent.press(screen.getByLabelText('Menu')); await settle(10);
  expect(StyleSheet.flatten(screen.getByTestId('menu-over').props.style)).toMatchObject({ width: 360 });
  expect(screen.getByText('For warnings, check VicEmergency.')).toBeTruthy();
});

test('N27: water comes first in the panel, unless the job is inside a warning: then the warning does', async () => {
  setWindow([960, 600]);
  mockS.hydrants = [hyd(1, 90)];
  const keys = () => screen.getAllByTestId(/^glance-/).map((e) => e.props.testID);
  await open(); await gps(1);
  expect(keys().slice(0, 3)).toEqual(['glance-water', 'glance-wind', 'glance-roads']);
  await screen.unmount();
  mockS.warnings = warningsAt(end);
  await open(); await gps(1);
  expect(keys().slice(0, 2)).toEqual(['glance-warnings', 'glance-water']);
});

test('U1, U2: power lines never lead On the way, and are one count that opens', async () => {
  const line = (at: number) => ({ id: `k${at}`, at, text: '66 kV power line crosses', say: '', quiet: true, power: true, road: null, off: [{ lat: 1, lon: 2 }], detail: 'Made Up to Example' });
  mockS.blocks = [line(300), line(600), { id: 'c1', at: 900, text: 'Road closed', say: 'Road closed', road: 'TEST STREET - DRYSDALE', off: [{ lat: 1, lon: 2 }] }, line(1200)] as never;
  await open();
  await gps(1); await go();
  await fireEvent.press(screen.getByRole('tab', { name: 'Job' })); await settle(10);
  const page = within(screen.getByTestId('slide-job'));
  expect(page.getByText('Road closed in 900 m')).toBeTruthy();
  expect(page.getByText('Test Street - Drysdale · 3 power lines cross the route')).toBeTruthy(); // U3: which road
  expect(page.queryByText(/^66 kV/)).toBeNull();
  await fireEvent.press(page.getByTestId('glance-way')); await settle(10);
  expect(page.getByText('Road closed in 900 m, Test Street - Drysdale')).toBeTruthy();
  expect(page.queryByText(/^66 kV/)).toBeNull();
  await fireEvent.press(page.getByTestId('power-lines')); await settle(10);
  expect(page.getAllByText(/^66 kV power line crosses in .*Made Up to Example$/)).toHaveLength(3);
});

test('a district on the way that is not on the phone is said, on the closed row and in full when open (X5)', async () => {
  mockS.blocks = []; mockS.gap = { districts: ['06'], outside: false };
  try {
    await open();
    await gps(1); await go();
    await fireEvent.press(screen.getByRole('tab', { name: 'Job' })); await settle(10);
    const page = within(screen.getByTestId('slide-job'));
    expect(page.getByText('Limits not checked in District 6')).toBeTruthy(); // a row of its own, with nothing else on the way
    await fireEvent.press(page.getByTestId('glance-way')); await settle(10);
    expect(page.getByText("Low bridges, load limits, fords and gates in District 6 won't show. Download District 6 in Offline maps.")).toBeTruthy();
  } finally { mockS.gap = null; }
});

test('U1: with only power lines on the way, the job map gives no warning', async () => {
  mockS.from = { name: 'Station', point: route.points[0], station: true };
  mockS.blocks = [{ id: 'k1', at: 900, text: '66 kV power line crosses', say: '', quiet: true, power: true, road: null, off: [{ lat: 1, lon: 2 }] }] as never;
  await open();
  await settle(16_000);
  expect(screen.getByText('From your station, not where you are')).toBeTruthy();
  expect(screen.queryByText(/^On the way:/)).toBeNull();
});

// D95: the messages fold into the wind dot, Show me, and Dismiss.
const shutAt = (at: number, more: object = {}): Block => ({ id: 'cx', at, text: 'Road closed', say: 'Road closed', road: 'TEST ROAD', off: [route.points[Math.floor(route.points.length / 2)]], sig: 'cx|1', ...more });
const mid = route.points[Math.floor(route.points.length / 2)];
const DTP = { fetched: T0, snapshot: { format: 1, fetched: T0, source: '', items: [{ id: 'x', road: 'TEST ROAD', type: 'Crash', subtype: 'Fallen tree', status: 'Active', impact: 'Road closed', description: 'Seek an alternate route.', updated: null, at: [[mid.lon, mid.lat], [mid.lon + 0.002, mid.lat]] }] } };
/** Seconds until the closure is this close. */
const until = (at: number, near: number) => { let s = 2; while (s < route.time && at - along(s) > near) s++; return s; };
const along = (s: number) => route.along[route.points.reduce((b, p, i) => { const q = pretend(route, s, T0).point; const d = (x: { lat: number; lon: number }) => (x.lat - q.lat) ** 2 + (x.lon - q.lon) ** 2; return d(p) < d(route.points[b]) ? i : b; }, 0)];

test('D95: the road message shows for 10 seconds, folds, and opens again within 1 km with Dismiss', async () => {
  const at = route.length * 0.8;
  mockS.blocks = [shutAt(at)];
  await open(); await gps(1); await go(); await layout();
  expect(screen.getByText('Show me')).toBeTruthy();
  expect(screen.queryByLabelText(/^Dismiss\. Road closed/)).toBeNull();
  await settle(10_000);
  expect(screen.queryByText(/^Road closed in /)).toBeNull();
  expect(screen.getByTestId('fold-road', { includeHiddenElements: true })).toBeTruthy();
  expect(screen.getByLabelText(/^Road closed in .*Open$/)).toBeTruthy();
  for (let s = until(at, 900); s < until(at, 850) + 2; s++) await gps(s);
  expect(screen.getByText(/^Road closed in /)).toBeTruthy();
  expect(screen.queryByTestId('fold-road', { includeHiddenElements: true })).toBeNull(); // not twice
  await settle(20_000);
  expect(screen.getByText(/^Road closed in /)).toBeTruthy(); // it stays
  const said = spoken.filter((t) => /^Road closed/.test(t)).length;
  await use('Dismiss. Road closed');
  expect(screen.queryByText(/^Road closed in /)).toBeNull();
  expect(screen.getByText('Closure dismissed for this drive')).toBeTruthy();
  await gps(until(at, 700)); await gps(until(at, 600));
  expect(spoken.filter((t) => /^Road closed/.test(t))).toHaveLength(said);
  await settle(5000);
  expect(screen.queryByTestId('dismiss-undo')).toBeNull();
});

test('D115: the X on a road message folds it before its time, still in the wind dot; near it, it opens again', async () => {
  const at = route.length * 0.8;
  mockS.blocks = [shutAt(at)];
  await open(); await gps(1); await go(); await layout();
  await use('Close. Road closed');
  expect(screen.queryByText(/^Road closed in /)).toBeNull();
  expect(screen.queryByTestId('dismiss-undo')).toBeNull(); // folded, not dismissed
  expect(screen.getByTestId('fold-road', { includeHiddenElements: true })).toBeTruthy();
  for (let s = until(at, 900); s < until(at, 850) + 2; s++) await gps(s);
  expect(screen.getByText(/^Road closed in /)).toBeTruthy();
});

test('D115: a power line ahead is never a notice over the drive; a level crossing is, and its X takes it away', async () => {
  const line = { id: 'k1', at: 700, text: '66 kV power line crosses', say: '', quiet: true, power: true, road: null, off: [{ lat: 1, lon: 2 }] };
  mockS.blocks = [line] as never;
  await open(); await gps(1); await go(); await layout();
  expect(screen.queryByTestId('works-ahead')).toBeNull();
  mockS.blocks = [line, { id: 'x1', at: 900, text: 'Level crossing', say: 'Level crossing', quiet: true, road: 'Test Street', off: [{ lat: 1, lon: 2 }] }] as never;
  await gps(2);
  expect(screen.getByText(/^Level crossing in /)).toBeTruthy();
  expect(screen.queryByText(/power line/)).toBeNull();
  await use('Dismiss. Level crossing');
  expect(screen.queryByTestId('works-ahead')).toBeNull();
});

test('D115: directions say about when they arrive, from the time left, and not once there', async () => {
  await open(); await gps(1); await go();
  const at = () => screen.getByTestId('arrival').props.children as string;
  const mins = Number(/^(\d+) min/.exec(screen.getByText(/^\d+ min, /).props.children)![1]);
  const [h, m] = /^Arrive about (\d\d):(\d\d)$/.exec(at())!.slice(1).map(Number), now = new Date(Date.now());
  expect(Math.abs((((h * 60 + m - now.getHours() * 60 - now.getMinutes()) % 1440) + 1440) % 1440 - mins)).toBeLessThanOrEqual(1);
  for (let s = 2; s < route.time + 5; s++) await gps(s);
  expect(screen.queryByTestId('arrival')).toBeNull();
});

test('D95: a dismissed closure is not spoken, still on the Job page, comes back with Undo, when DTP updates it, and on the next drive', async () => {
  mockS.blocks = [shutAt(3000)];
  await open(); await gps(1); await layout();
  await fireEvent.press(screen.getByTestId('message-road')); await settle(10); // the message itself opens the card
  await tap('Dismiss'); await tap('Undo');
  expect(screen.getByTestId('folder-road')).toBeTruthy();
  await tap('Dismiss');
  expect(screen.queryByTestId('folder-road')).toBeNull();
  await fireEvent.press(screen.getByRole('tab', { name: 'Job' })); await settle(300);
  expect(screen.getByLabelText(/^On the way\. Road closed in/)).toBeTruthy();
  await fireEvent.press(screen.getByRole('tab', { name: 'Map' })); await settle(300);
  await go();
  for (let s = 2; s < 12; s++) await gps(s);
  expect(spoken.some((t) => /^Road closed/.test(t))).toBe(false);
  mockS.blocks = [shutAt(3000, { sig: 'cx|2' })]; // DTP updated it
  await gps(12);
  expect(screen.getByText(/^Road closed in /)).toBeTruthy();
  await tap('Go around it'); // it has the same buttons as before
  await settle(10_000);
  await windCard(); await tap('Dismiss');
  await tap('Stop'); await settle(300); // the drive is over
  expect(screen.getByLabelText(/Road closed in .*Open$/)).toBeTruthy();
});

test('D95: Show me has the place, everything DTP gives in its own words, the way round with its time, and goes back before the turn', async () => {
  const at = route.length * 0.8;
  mockS.roads = DTP; mockS.blocks = [shutAt(at)];
  await open(); await gps(1); await go(); await layout();
  await tap('Show me'); await settle(50);
  const page = within(screen.getByTestId('show-me'));
  expect(page.getByText('Fallen tree')).toBeTruthy();
  expect(page.getByText('"Seek an alternate route."')).toBeTruthy(); // DTP's advice, only ever as DTP's
  expect(page.getByText(/^Department of Transport and Planning/)).toBeTruthy();
  // The router here gives the same way back: that is no way round, and it says so.
  expect(page.getByText('No other way found')).toBeTruthy();
  expect(mockS.asked.at(-1)!.exclude_locations!.length).toBeGreaterThan(0);
  expect(screen.getByTestId('turn')).toBeTruthy(); // the turn stays above it
  const n = route.steps.findIndex((_, i) => i > 0 && i < route.steps.length - 1);
  expect(n).toBeGreaterThan(0);
  let s = 2;
  while (screen.queryByTestId('show-me') && s < route.time) await gps(s++);
  expect(s).toBeLessThan(route.time);
  expect(screen.getByLabelText(/^In .*Tap to hear it\.$/)).toBeTruthy();
});

test('D95: a warning is dismissed for the drive, stays in the warnings list, and comes back when its level changes, not for a new time', async () => {
  mockS.warnings = warningsAt(end);
  await open(); await gps(1); await go(); await layout();
  expect(screen.getByTestId('message-warning')).toBeTruthy();
  await settle(10_000);
  await windCard();
  await tap('Dismiss');
  expect(screen.queryByTestId('folder-warning')).toBeNull();
  expect(screen.getByText('Warning dismissed for this drive')).toBeTruthy();
  const again = warningsAt(end)!;
  mockS.warnings = { ...again, items: again.items.map((w) => ({ ...w, id: '9002', updated: T0 })) }; // reissued with only a new time
  await gps(12);
  expect(screen.queryByTestId('folder-warning')).toBeNull();
  await fireEvent.press(screen.getByRole('tab', { name: 'Job' })); await settle(300);
  expect(screen.getByLabelText(/^Warnings\. Job is inside a Watch and Act area/)).toBeTruthy();
  await fireEvent.press(screen.getByRole('tab', { name: 'Map' })); await settle(300);
  mockS.warnings = warningsAt(end, 0.01, 'Emergency Warning');
  await gps(13);
  expect(screen.getByTestId('folder-warning')).toBeTruthy();
});

test('a job opened as Sizeup comes to the front still asks for a position: the message that it came forward can be missed', async () => {
  const was = AppState.currentState;
  // In the background as the screen is drawn, in front by the time it listens, and no message of it after.
  const spy = jest.spyOn(AppState, 'addEventListener').mockImplementation(() => { AppState.currentState = 'active'; return { remove: () => {} } as never; });
  AppState.currentState = 'background';
  try {
    await open();
    expect(phone.listeners).toHaveLength(1);
    await gps(1);
    expect(mockS.asked).toHaveLength(1);
  } finally { spy.mockRestore(); AppState.currentState = was; }
});

test('a new place to go with no position says so, not Finding the way for good', async () => {
  const { rerender } = await render(<JobAt at={end} />);
  await settle(1000);
  await rerender(<JobAt at={{ lat: end.lat + 0.001, lon: end.lon }} />);
  await settle(20_000);
  expect(screen.getByText(/^No GPS yet/)).toBeTruthy();
});
function JobAt({ at }: { at: { lat: number; lon: number } }) {
  const [job] = useState(() => ({ ...makeJob('', 'typed'), title: '1 Test Road', locating: false }));
  return <JobScreen from={null} onStart={() => {}} job={{ ...job, point: at, original: at }} now={Date.now()} onMove={() => {}} onAddress={() => {}} onPick={() => {}} onFinish={() => {}} driving onDriving={() => {}} marker="arrow" sound={false} onSound={() => {}} />;
}
