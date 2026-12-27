/// <reference types="jest" />
// N10 step 3: directions on the real job screen, on a real route (spike S18), with the
// phone's GPS, routing and voice stood in.
import { press } from './stack.ts';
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
import { parseRoute, type Route } from '../../src/nav/route.ts';
import type { Block } from '../../src/nav/way.ts';
import type { Marker } from '../../src/settings.ts';

const raw = JSON.parse(readFileSync(join(__dirname, '../routes.json'), 'utf8'));
const route = parseRoute(raw[13]) as Route;
const end = route.points[route.points.length - 1];
const T0 = Date.UTC(2026, 11, 24, 1, 0);
const mockS = {
  incOn: false as boolean,
  asked: [] as { locations: { lat: number; lon: number; heading?: number }[]; exclude_locations?: unknown[] }[], fail: false,
  blocks: [] as Block[], feed: null as unknown, hot: null as unknown, forecast: null as unknown, files: true, from: null as null | { name: string; point: { lat: number; lon: number }; station: boolean }, hydrants: [] as unknown[], roads: {} as object,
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
  useOnWay: (r: unknown) => (r ? (typeof mockS.blocks === 'function' ? (mockS.blocks as () => unknown)() : mockS.blocks) : undefined),
}));
const mockRefresh = () => {};
jest.mock('../../src/weatherStore.ts', () => ({ useForecast: () => ({ forecast: mockS.forecast, busy: false, problem: null, refresh: () => {} }) }));
jest.mock('../../src/hotspotsStore.ts', () => ({ useHotspots: (on: boolean) => (on ? mockS.hot : null) }));
jest.mock('../../src/incidentsStore.ts', () => ({ useIncidents: (on: boolean) => { mockS.incOn = on; return { feed: on ? mockS.feed : null, failed: false }; } }));
jest.mock('../../src/packStore.ts', () => ({ onPacksChanged: () => () => {} }));
jest.mock('../../src/basemap.ts', () => ({ mapSource: async () => ({ key: 'b', pack: null, missing: null }), mapStyle: async () => ({ version: 8, sources: { 'topo-lines': {} }, layers: [] }) }));
const mockCam: { bearing?: number; center: number[] }[] = [];
jest.mock('@maplibre/maplibre-react-native', () => {
  const React = require('react');
  const { View } = require('react-native');
  return {
    Map: (p: { onDidFinishLoadingMap?: () => void; children?: unknown }) => { React.useEffect(() => { p.onDidFinishLoadingMap?.(); }, []); return React.createElement(View, { ...p, testID: 'map' }, p.children); },
    Camera: React.forwardRef((_p: unknown, ref: unknown) => { React.useImperativeHandle(ref, () => { const f = (o: never) => { mockCam.push(o); }; return { easeTo: f, jumpTo: f }; }); return null; }),
    Marker: (p: { id: string; children?: unknown }) => React.createElement(View, { ...p, testID: 'marker-' + p.id }, p.children),
    GeoJSONSource: (p: { id: string; children?: unknown; onPress?: unknown }) => React.createElement(View, { testID: 'source-' + p.id, onPress: p.onPress }, p.children), Layer: (p: { id: string; layout?: object }) => React.createElement(View, { ...p, testID: 'layer-' + p.id }), Images: () => null,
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
function Host({ marker, at, sound, truck = null }: { marker: Marker; at: { lat: number; lon: number }; sound: boolean; truck?: Truck | null }) {
  const [driving, setDriving] = useState(false), [page, setPage] = useState<'drive' | 'job'>('drive'), [menu, setMenu] = useState<MenuPage | null>(null), [view, setView] = useState<'ahead' | 'overhead'>('ahead'), [arrows, setArrows] = useState(true), [topo, setTopo] = useState(false);
  const [job] = useState(() => { const p = at; return { ...makeJob('', 'typed'), title: '1 Test Road', point: p, original: p, locating: false }; });
  return <JobScreen from={mockS.from} onStart={() => views.push('start')} job={job} now={Date.now()} onMove={() => {}} onReset={() => {}} onAddress={() => {}} onPick={() => {}} onFinish={() => {}}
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
  Object.assign(mockS, { asked: [], fail: false, blocks: [], feed: null, hot: null, forecast: null, files: true, from: null, hydrants: [], roads: {} });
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
  expect(screen.queryByText(/Unofficial|turn bans/)).toBeNull(); // no small print on the map (D23)
  for (let s = 2; s < route.time + 5; s++) await gps(s);
  for (const st of route.steps.slice(0, -1)) expect(spoken.some((t) => t.includes(st.street))).toBe(true);
  expect(screen.getByText(/^(The job is|At the job)/)).toBeTruthy();
  expect(mockS.asked).toHaveLength(1);
});

test('Go before there is a position: the job map stays, says Finding the way, then directions show', async () => {
  await open();
  await go();
  expect(screen.getByText('Finding the way...')).toBeTruthy();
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

test('D54: no position: the way from the station, said to be from there and never spoken or followed, until there is one', async () => {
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
  expect(screen.getByText('On the way: Road closed in 900 m')).toBeTruthy();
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
  expect(screen.getByText('No GPS. You may not be where this shows.')).toBeTruthy();
  await gps(15);
  expect(screen.queryByText('No GPS. You may not be where this shows.')).toBeNull();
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
  expect(screen.queryByText(/No GPS/)).toBeNull();
  expect(mockS.asked).toHaveLength(1);
});

test('something on the way shows above the stack, with the wind change in the wind box (D23); Go around it only when tapped', async () => {
  const H = 3600_000, h = { t: T0, speed: 30, gust: 45, dir: 0, temp: 30, rh: 20 };
  mockS.forecast = { area: end, fetchedAt: T0, now: h, hours: Array.from({ length: 12 }, (_, i) => ({ ...h, t: T0 + (i + 1) * H, dir: i > 2 ? 225 : 0 })) };
  mockS.blocks = [{ id: 'x', at: 1200, text: 'Height limit 2.7 m', say: 'Height limit 2.7 metres', road: 'Test Street', off: [{ lat: 1, lon: 2 }] }];
  await open();
  await gps(1); await go();
  expect(screen.getByText(/^Height limit 2\.7 m in 1\.\d km$/)).toBeTruthy();
  expect(screen.getByText(/^SW 30 at/)).toBeTruthy();
  expect(mockS.asked[0].exclude_locations).toBeUndefined();
  await tap('Go around it');
  expect(mockS.asked[1].exclude_locations).toEqual([{ lat: 1, lon: 2 }]);
  mockS.fail = true;
  await tap('Go around it');
  expect(screen.getByText('No other way found')).toBeTruthy();
  mockS.fail = false;
  let s = 2;
  while (screen.queryByText(/^Height limit/) && s < route.time) await gps(s++);
  expect(s).toBeLessThan(route.time);
  expect(screen.getByText(/^SW 30 at/)).toBeTruthy();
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
  const near = route.points[Math.floor(route.points.length / 2)];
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
  expect(screen.getByText('Finding the way...')).toBeTruthy();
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
  expect(screen.getAllByText('Kept off: load limit 10 t, Creek Road (truck 15 t)').length).toBeGreaterThan(0); // in On the way's line, and open under it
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
  expect(screen.queryByText(/^Grass fire/)).toBeNull(); // the job map doesn't read the feed
  await go();
  expect(screen.getByText(/^Grass fire [\d.]+.(m|km) off the road in /)).toBeTruthy();
  expect(screen.getByText(/^CFA: GRASS, Under Control, /)).toBeTruthy();
  expect(mockS.asked).toHaveLength(1); // flagged, not kept off
  let s = 2;
  while (!spoken.some((t) => /^Grass fire/.test(t)) && s < route.time) await gps(s++);
  expect(spoken.find((t) => /^Grass fire/.test(t))).toMatch(/^Grass fire \d+ metres off the road in /);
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

test('D20: a hotspot feed that has stopped shows none, and says so', async () => {
  mockS.hot = { fetched: T0, newest: T0 - 3 * 3600_000, items: [{ lat: end.lat, lon: end.lon + 0.01, satellite: 'HIMAWARI-9', seen: T0 - 3600_000, accuracy: '± 2km' }] };
  await open();
  await gps(1); await layout();
  expect(screen.queryAllByTestId('layer-hotspot-marks', { includeHiddenElements: true })).toHaveLength(0);
  await go();
  await fireEvent.press(screen.getByRole('tab', { name: 'Job' })); await settle(10);
  await fireEvent.press(screen.getByTestId('glance-fires')); await settle(10);
  expect(screen.getByText(/^The hotspot feed hasn't loaded anything since .*It may have stopped, so none are shown\.$/)).toBeTruthy();
});

test('D20 step 2: hotspots near the route are one warning, said, and gone around only on a tap', async () => {
  const k = Math.floor(route.points.length / 3), p = route.points[k];
  const near = (dLat: number, mins: number) => ({ lat: p.lat + dLat, lon: p.lon, satellite: 'HIMAWARI-9', seen: T0 - mins * 60_000, accuracy: '± 2km' });
  mockS.hot = { fetched: T0, newest: T0, items: [near(0.004, 40), near(0.0045, 25)] };
  await open();
  await gps(1); await go();
  expect(screen.getByText(/^Satellite hotspots [\d.]+.(m|km) off the road in /)).toBeTruthy();
  expect(screen.getByText('Estimate. Himawari-9, 25 min ago')).toBeTruthy();
  expect(mockS.asked).toHaveLength(1); // flagged, not kept off
  let s = 2;
  while (!spoken.some((t) => /^Satellite hotspots/.test(t)) && s < route.time) await gps(s++);
  expect(spoken.filter((t) => /^Satellite hotspot/.test(t))).toHaveLength(1);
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
  expect(screen.getByText('Estimate, within about 400 m. 800 m N of the job. NOAA-21, 40 min ago. DEA Hotspots, Geoscience Australia.')).toBeTruthy();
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

test('D21: tapping the wind box turns the streaks off and on, on the job map and on the way; the box stays', async () => {
  const H = 3600_000, h = { t: T0, speed: 30, gust: 45, dir: 315, temp: 30, rh: 20 };
  mockS.forecast = { area: end, fetchedAt: T0, now: h, hours: Array.from({ length: 12 }, (_, i) => ({ ...h, t: T0 + (i + 1) * H })) };
  await open();
  await gps(1); await layout();
  const streaks = () => screen.queryAllByTestId('layer-wind-arrows', { includeHiddenElements: true });
  expect(streaks()).toHaveLength(1);
  await fireEvent.press(screen.getByRole('switch', { name: /Wind arrows$/ })); await settle(10);
  expect(streaks()).toHaveLength(0);
  expect(screen.getByText('Arrows off')).toBeTruthy();
  expect(screen.getByRole('switch', { name: /Wind arrows$/ }).props.accessibilityState.checked).toBe(false);
  await go(); await layout();
  expect(streaks()).toHaveLength(0); // kept on the way
  await fireEvent.press(screen.getByRole('switch', { name: /Wind arrows$/ })); await settle(10);
  expect(streaks()).toHaveLength(1);
  expect(screen.queryByText('Arrows off')).toBeNull();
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

test('D21: the menu has the incidents map, which reads the feed while open, and Warnings, which says it can\'t show them yet', async () => {
  mockS.feed = { fetched: T0, items: [{ id: '42', type: 'GRASS', status: 'Going', size: 'SMALL', lat: end.lat + 0.01, lon: end.lon, updated: T0 }] };
  await open();
  await gps(1);
  expect(screen.queryByText(/^Grass fire/)).toBeNull(); // not read on the job map
  await use('Menu');
  await fireEvent.press(screen.getByLabelText('Incidents map. Live CFA incidents near the job')); await settle(10);
  expect(screen.getByRole('header', { name: 'Incidents map' })).toBeTruthy();
  expect(screen.getByRole('button', { name: /^Grass fire, going · small\. 1\.1 km N/ })).toBeTruthy();
  await fireEvent.press(screen.getByText('Back')); await settle(10);
  await fireEvent.press(screen.getByLabelText('Warnings. Near the job')); await settle(10);
  expect(screen.getByText('Warnings come from VicEmergency. Sizeup can\'t show them yet. Check VicEmergency.')).toBeTruthy();
  await fireEvent.press(screen.getByText('Open VicEmergency'));
  expect(opened).toEqual(['https://emergency.vic.gov.au/']);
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
  expect(screen.getByText(/^CFA feed · read /)).toBeTruthy();
  expect(screen.queryByText(/^Directions to/)).toBeNull();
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
  expect(names()).toEqual(['Job map', 'Spoken turns', 'Road hazards', 'Limits and fords', 'Wind arrows', 'Topo']);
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
  expect(names()).toHaveLength(6);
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
  expect(names()).toEqual(['Road hazards', 'Limits and fords', 'Wind arrows', 'Topo']);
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

test('D23: the wind box says how old the forecast is and the wind change, with no chip beside it', async () => {
  const H = 3600_000, h = { t: T0, speed: 30, gust: 45, dir: 0, temp: 30, rh: 20 };
  mockS.forecast = { area: end, fetchedAt: T0 - 3 * 60_000, now: h, hours: Array.from({ length: 12 }, (_, i) => ({ ...h, t: T0 + (i + 1) * H, dir: i > 2 ? 225 : 0 })) };
  await open();
  await gps(1); await layout();
  expect(screen.getAllByText(/^SW 30 at/)).toHaveLength(1); // the job map: in the box, not as a note too
  expect(screen.getByText('3 min ago')).toBeTruthy();
  await go(); await layout();
  expect(screen.getAllByText(/^SW 30 at/)).toHaveLength(1);
  expect(screen.getByLabelText(/^Wind from N, 30 kilometres an hour, gusts 45\. Forecast 3 min ago\. Change to SW 30 at .*\. Wind arrows$/)).toBeTruthy();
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

test('D36: Topo is off until switched on in the stack, then on both maps, always under the route', async () => {
  await open();
  await gps(1); await layout();
  const seen = () => screen.getAllByTestId(/^layer-topo-/, { includeHiddenElements: true }).map((l) => l.props.layout.visibility);
  expect(new Set(seen())).toEqual(new Set(['none']));
  await fireEvent.press(screen.getByLabelText('Map layers')); await settle(10);
  await fireEvent.press(screen.getByTestId('stack-topo')); await settle(10);
  expect(screen.getByText('Topo: on')).toBeTruthy(); // the stack stays open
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
  for (let s = 2; s < 40; s++) { await gps(s, 0, yard); expect(screen.getByText(/^Road closed in /)).toBeTruthy(); }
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
  const words = screen.getByText(/^Road closed in /);
  await size(words.parent as never, 220);                        // the warning's own box
  await size(screen.getByTestId('directions-room') as never, 700); // plenty
  expect(screen.queryByTestId('warning-band')).toBeNull();
  await size(screen.getByTestId('directions-room') as never, 280); // a small phone
  const band = within(screen.getByTestId('warning-band'));
  expect(band.getByText(/^Road closed in /)).toBeTruthy();
  expect(band.getByText('Go around it')).toBeTruthy();
});
