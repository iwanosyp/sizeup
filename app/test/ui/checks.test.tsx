/// <reference types="jest" />
// The N1 phone checks, run against the real screens with the phone's parts stood in:
// the map reports a centre the test picks, links and the clipboard are captured,
// fetch is faked, and addresses come from a small made-up pack (pack.ts).
import { LIST_URL, NEWEST_URL } from '../../src/hotspots.ts';
import { press } from './stack.ts';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { AppState, BackHandler, Linking, StyleSheet } from 'react-native';
import { phone, resetPhone } from '../../__mocks__/expo-location.ts';
import App from '../../App.tsx';
import { BANKS_CORNER, metres, offset } from './pack.ts';
import * as fs from './fs.ts';

const mockState = {
  clip: '',
  launch: null as null | { action: string | null; data: string | null; text: string | null },
  centre: [0, 0] as [number, number],
  eased: [] as { center: number[]; zoom: number }[],
  water: null as unknown,
  inView: { list: [] as unknown[], tooMany: false },
  roads: { summary: null as unknown, closures: null as unknown },
  settings: { station: undefined as unknown, area: null as string | null, notice: 1, view: 'ahead' as 'ahead' | 'overhead', look: 'night' as 'night' | 'day' | 'phone', marker: 'arrow' as 'arrow' | 'dot', sound: true },
};

jest.mock('@expo-google-fonts/atkinson-hyperlegible', () => ({ useFonts: () => [true], AtkinsonHyperlegible_400Regular: 1, AtkinsonHyperlegible_700Bold: 2 }));
jest.mock('expo-clipboard', () => ({ getStringAsync: jest.fn(async () => mockState.clip) }));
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
jest.mock('../../src/roadsStore.ts', () => ({ useRoads: () => ({ source: null, problem: null, fetched: null, closureNote: null, busy: false, snapshot: null, limits: null, refresh: () => {}, ...mockState.roads }), useOnWay: () => undefined }));
jest.mock('../../modules/sizeup-routing', () => ({}));
const mockNoLines: never[] = [];
jest.mock('../../src/waterStore.ts', () => ({
  useWater: () => ({ result: mockState.water, busy: false, problem: null, source: null }),
  useHydrantsIn: () => mockState.inView,
  useRoadLines: () => mockNoLines,
  filesFor: async () => null,
}));
jest.mock('../../src/packStore.ts', () => ({ installed: async () => [], onPacksChanged: () => () => {}, dailyUpdate: async () => null }));
jest.mock('../../src/addresses.ts', () => {
  let p: Promise<unknown> | null = null;
  const { searchPacks, suggestPacks, allLocalities } = require('../../src/addressSearch.ts');
  const packs = () => (p ??= require('./pack.ts').makePack().then((pack: unknown) => [{ district: null, pack, source: 'Test pack, 2026-12-24' }]));
  return {
    addressPacks: packs,
    localities: async () => allLocalities(await packs()),
    suggest: async (t: string, a: string | null, h?: unknown) => suggestPacks(await packs(), t, a, h),
    findAddress: async (t: string, a: string | null, e?: boolean) => searchPacks(await packs(), t, a, e),
  };
});
jest.mock('../../src/settings.ts', () => ({
  DEFAULTS: { area: null, notice: 0, view: 'ahead', look: 'night', marker: 'arrow', sound: true }, NOTICE: 1,
  loadSettings: async () => ({ ...mockState.settings }),
  saveSettings: async (s: typeof mockState.settings) => { mockState.settings = { ...s }; },
}));
jest.mock('@maplibre/maplibre-react-native', () => {
  const React = require('react');
  const { View } = require('react-native');
  const Map = React.forwardRef((props: { children?: unknown }, ref: unknown) => {
    React.useImperativeHandle(ref, () => ({ getCenter: async () => mockState.centre }));
    return React.createElement(View, { ...props, testID: 'map' }, props.children);
  });
  const Camera = React.forwardRef((_p: unknown, ref: unknown) => {
    React.useImperativeHandle(ref, () => { const move = (o: { center: number[]; zoom: number }) => { mockState.eased.push(o); }; return { easeTo: move, jumpTo: move }; });
    return null;
  });
  return {
    Map, Camera,
    Marker: (p: { id: string; children?: unknown }) => React.createElement(View, { ...p, testID: 'marker-' + p.id }, p.children),
    GeoJSONSource: (p: { id: string; children?: unknown }) => React.createElement(View, { ...p, testID: 'source-' + p.id }, p.children),
    Layer: (p: { id: string }) => React.createElement(View, { testID: 'layer-' + p.id }),
    Images: () => null,
  };
});

// Back button: the app's handlers, newest first, as Android calls them.
type Back = (e: never) => boolean | null | undefined;
let backs: Back[] = [];
let appState: ((s: string) => void)[] = [];
let opened: string[] = [];

beforeEach(() => {
  mockState.clip = '';
  mockState.launch = null;
  mockState.settings = { station: null, area: null, notice: 1, view: 'ahead', look: 'night', marker: 'arrow', sound: true };
  opened = [];
  mockState.eased = [];
  mockState.water = null;
  mockState.inView = { list: [], tooMany: false };
  mockState.roads = { summary: null, closures: null };
  fs.reset();
  resetPhone(); phone.granted = true;
  backs = [];
  appState = [];
  jest.spyOn(Linking, 'openURL').mockImplementation(async (u: string) => { opened.push(u); });
  jest.spyOn(BackHandler, 'addEventListener').mockImplementation((_e: string, fn: Back) => {
    backs.push(fn);
    return { remove: () => { backs = backs.filter((x) => x !== fn); } };
  });
  jest.spyOn(AppState, 'addEventListener').mockImplementation((_e: string, fn: unknown) => {
    appState.push(fn as (s: string) => void);
    return { remove: () => {} } as never;
  });
  global.fetch = jest.fn(() => Promise.reject(new Error('no signal'))) as never;
});

afterEach(() => jest.restoreAllMocks());

const pressBack = () => act(() => { for (const h of [...backs].reverse()) if (h({} as never)) return; });

/** The point the job is on, where directions go: read from the job's pin on the map. */
function goTarget(): { lat: number; lon: number } {
  const [lon, lat] = screen.getAllByTestId('marker-job', { includeHiddenElements: true }).at(-1)!.props.lngLat;
  return { lat, lon };
}

const field = () => screen.getByLabelText(/^Where's the job/);
async function type(text: string) { await fireEvent.changeText(field(), text); }

/** Type an address and tap the row that reads like this. */
async function find(text: string, row: string) {
  await type(text);
  await fireEvent.press(await screen.findByLabelText(row));
}

/** The rows on screen, top to bottom, as TalkBack reads them. */
const rows = () => screen.getAllByRole('button').map((b) => String(b.props.accessibilityLabel ?? '')).filter((l) => /, /.test(l) && !/^Offline/.test(l));

/** Share text to Sizeup, as a page from SAS would come. */
const share = (text: string) => { mockState.launch = { action: 'android.intent.action.SEND', data: null, text }; };

/** Directions go to the point on the map (D21: there is no Google Maps button to read it from). */
async function go() { await screen.findAllByTestId('marker-job', { includeHiddenElements: true }); }

/** Open the menu's This job page, where the point is moved and the job finished (D21), and close it again. */
async function more() { await screen.findAllByLabelText(/^(Menu|Map layers)$/); await press('Menu'); await fireEvent.press(screen.getByLabelText(/^This job/)); await screen.findByRole('header', { name: 'This job' }); }
async function less() { await fireEvent.press(screen.getByText('Back')); await fireEvent.press(screen.getByLabelText('Menu')); }
/** The Job page: conditions, hydrants in detail, on the way and roads (D21). */
async function jobPage() { await fireEvent.press(await screen.findByRole('tab', { name: 'Job' })); await screen.findByText('Conditions'); }

test('1. a geo: link opens the job card with the point', async () => {
  mockState.launch = { action: 'android.intent.action.VIEW', data: 'geo:-38.19406,144.47178', text: null };
  await render(<App />);
  expect(await screen.findByText('-38.19406, 144.47178')).toBeTruthy();
  expect(await screen.findByTestId('map')).toBeTruthy();
  expect(screen.getByTestId('marker-job').props.lngLat).toEqual([144.47178, -38.19406]);
  await more();
  expect(screen.getByText(/From a map link/)).toBeTruthy();
});

test('2. no Google Maps or Waze, on the job map, the menu or the Job page, when Sizeup can give directions (D21)', async () => {
  mockState.launch = { action: 'android.intent.action.VIEW', data: 'geo:-38.19406,144.47178', text: null };
  await render(<App />);
  await screen.findByText('-38.19406, 144.47178');
  expect(screen.queryByText(/Google Maps|Waze/)).toBeNull();
  await more();
  expect(screen.queryByText(/Google Maps|Waze/)).toBeNull();
  await less();
  await jobPage();
  expect(screen.queryByText(/Google Maps|Waze/)).toBeNull();
  expect(opened).toEqual([]);
});

test('3. moving the point: it says so, Go uses it, and it can be put back', async () => {
  mockState.launch = { action: 'android.intent.action.VIEW', data: 'geo:-38.19406,144.47178', text: null };
  await render(<App />);
  await screen.findByText('-38.19406, 144.47178');
  await more();
  await fireEvent.press(screen.getByText('Move the point'));
  const [lon, lat] = offset([144.47178, -38.19406], 120, 0);
  mockState.centre = [lon, lat];
  await fireEvent.press(await screen.findByText('Done'));
  expect(await screen.findByText('Point moved 120 m by you. Check it.')).toBeTruthy();
  await go();
  expect(metres(goTarget(), { lat, lon })).toBeLessThan(1);
  await more();
  await fireEvent.press(screen.getByText('Put the point back'));
  expect(await screen.findByText('-38.19406, 144.47178')).toBeTruthy();
  expect(screen.queryByText(/Point moved/)).toBeNull();
  expect(screen.getByText('Directions')).toBeTruthy();
});

test('4. clipboard: Paste shows only for something that reads as a job, on open and when Sizeup comes back', async () => {
  mockState.clip = 'see you at training tonight';
  await render(<App />);
  await screen.findByText("Where's the job?");
  expect(screen.queryByText('Paste')).toBeNull();
  mockState.clip = '-38.2051, 144.6062';
  await act(async () => { appState.forEach((f) => f('active')); });
  await fireEvent.press(await screen.findByLabelText('Paste the job: a point (coordinates)'));
  expect(await screen.findByText('-38.20510, 144.60620')).toBeTruthy();
  expect(screen.getByText('Pasted point. Check it.')).toBeTruthy();
});

test('5. a Google Maps share is read when there is signal', async () => {
  global.fetch = jest.fn(async () => ({ url: 'https://www.google.com/maps/place/x/data=!3d-38.2051!4d144.6062', text: async () => '' })) as never;
  mockState.launch = { action: 'android.intent.action.SEND', data: null, text: 'Dropped pin\nhttps://maps.app.goo.gl/abc' };
  await render(<App />);
  expect(await screen.findByText('Dropped pin')).toBeTruthy();
  expect(await screen.findByText('-38.20510, 144.60620')).toBeTruthy();
});

test('6. a share with no signal says so and offers to open the link', async () => {
  mockState.launch = { action: 'android.intent.action.SEND', data: null, text: 'Dropped pin\nhttps://maps.app.goo.gl/abc' };
  await render(<App />);
  expect(await screen.findByText(/probably no signal/)).toBeTruthy();
  await fireEvent.press(screen.getByText('Open in Google Maps'));
  expect(opened).toEqual(['https://maps.app.goo.gl/abc']);
});

test('7. shared text with no location asks for the address, then finds it', async () => {
  share('GRASS FIRE');
  await render(<App />);
  expect(await screen.findByText('Find the job')).toBeTruthy();
  await fireEvent.changeText(screen.getByPlaceholderText('Street and town'), '12 High St Drysdale');
  await fireEvent.press(screen.getByText('Use this address'));
  expect(await screen.findByText('12 High Street')).toBeTruthy();
  expect(screen.getByText('Drysdale')).toBeTruthy();
});

test('8. Back closes the moving map, a menu page, the menu, the Job page, then asks before finishing the job', async () => {
  mockState.launch = { action: 'android.intent.action.VIEW', data: 'geo:-38.19406,144.47178', text: null };
  await render(<App />);
  await screen.findByText('-38.19406, 144.47178');
  await more();
  await fireEvent.press(screen.getByText('Move the point'));
  expect(await screen.findByText('Done')).toBeTruthy();
  await pressBack();
  await more();
  await pressBack(); // the menu page, then the menu
  expect(screen.getByRole('header', { name: 'Menu' })).toBeTruthy();
  await pressBack();
  expect(screen.queryByRole('header', { name: 'Menu' })).toBeNull();
  await jobPage();
  await pressBack(); // Job, back to the map
  expect(screen.queryByText('Conditions')).toBeNull();
  expect(screen.getByText('Directions')).toBeTruthy();
  await pressBack();
  expect(screen.getByText('Finish this job?')).toBeTruthy(); // asks first
  await pressBack();
  expect(screen.queryByText('Finish this job?')).toBeNull(); // Back again keeps it
  await pressBack();
  await fireEvent.press(screen.getByText('Keep the job'));
  expect(screen.getByText('-38.19406, 144.47178')).toBeTruthy();
  await pressBack();
  await fireEvent.press(screen.getAllByText('Finish job').at(-1)!);
  expect(await screen.findByText("Where's the job?")).toBeTruthy();
});

test('9. an address lands on the address point, and Go goes there', async () => {
  await render(<App />);
  await find('12 High St Drysdale', '12 High Street, Drysdale');
  expect(await screen.findByText('Directions')).toBeTruthy();
  expect(screen.queryByText(/Check it/)).toBeNull();
  expect(screen.queryByText('Move it')).toBeNull();
  await go();
  expect(metres(goTarget(), { lat: -38.1712, lon: 144.571 })).toBeLessThan(1);
});

test('10. a number that is not there is estimated on the right side', async () => {
  await render(<App />);
  await find('7 smith st drysdale', '7 Smith Street, estimated, Drysdale');
  expect(await screen.findByText(/Estimated point/)).toBeTruthy();
  expect(screen.getByText(/between 5 and 9/)).toBeTruthy(); // the odd side, not 6 and 8
  await go();
  expect(goTarget().lat).toBeGreaterThan(-38.175); // north of the road, with the odd numbers
});

test('11. page-style text finds the road', async () => {
  share('STRUCTURE FIRE JETTY RD CLIFTON SPRINGS');
  await render(<App />);
  expect(await screen.findByText('Jetty Road')).toBeTruthy();
  expect(screen.getByText(/middle of the road/)).toBeTruthy();
  expect(screen.getByText('Middle of the street. Check it.')).toBeTruthy();
});

test('12. shared text with no locality: offers the other places, and moves when one is tapped', async () => {
  share('12 HIGH ST');
  await render(<App />);
  expect(await screen.findByText('This street is in 3 places. Check it.')).toBeTruthy();
  expect(screen.getByText('Drysdale')).toBeTruthy();
  await fireEvent.press(screen.getByLabelText('12 High Street, Leopold'));
  expect(await screen.findByText('Address read from the job text. Check it.')).toBeTruthy();
  expect(screen.getByText('Leopold')).toBeTruthy();
  await go();
  expect(metres(goTarget(), { lat: -38.1912, lon: 144.471 })).toBeLessThan(1);
});

test('13. addresses are found with no signal, and nothing is sent', async () => {
  await render(<App />);
  await find('12 High St Drysdale', '12 High Street, Drysdale');
  expect(await screen.findByText('Directions')).toBeTruthy();
  expect(opened).toEqual([]);
  // The only calls are the weather forecast, for the area rounded to about 10 km, and,
  // once directions run, CFA's feed for the whole state (D19), and DEA Hotspots for the same box
  // around Victoria whatever the job (D20): nothing about the job in any of them.
  const urls = (global.fetch as jest.Mock).mock.calls.map((c) => String(c[0]));
  expect(urls.every((u) => u.startsWith('https://api.open-meteo.com/v1/forecast?latitude=-38.2&longitude=144.6&') || u === 'https://data.emergency.vic.gov.au/Show?pageId=getIncidentJSON' || u === LIST_URL || u === NEWEST_URL)).toBe(true);
  expect(urls.join(' ')).not.toMatch(/high|drysdale|1712|571/i);
});

test('14. Your area lists the nearest place first, and is kept', async () => {
  await render(<App />);
  await fireEvent.press(await screen.findByText('Set your area to list the nearest first'));
  await fireEvent.press(await screen.findByText('Newcomb'));
  expect(mockState.settings.area).toBe('NEWCOMB');
  await type('12 high');
  await screen.findByLabelText('12 High Street, Newcomb');
  expect(rows()).toEqual(['12 High Street, Newcomb', '12 High Street, Leopold', '12 High Street, Drysdale']);
  // It can be changed in Settings.
  await press('Settings');
  expect(screen.getByLabelText('Your area: Newcomb. Change')).toBeTruthy();
});

test('D54: Your station is set from an address, its pin looked at first, and kept; Clear takes it away', async () => {
  await render(<App />);
  await fireEvent.press(await screen.findByLabelText('Menu'));
  await press('Settings');
  await fireEvent.press(screen.getByLabelText('Your station: not set. Change'));
  await fireEvent.changeText(screen.getByLabelText(/^Your station\. Address/), '12 high st drysdale');
  await fireEvent.press(await screen.findByLabelText('12 High Street, Drysdale'));
  expect(await screen.findByText('Move the map until the pin is on your station.')).toBeTruthy();
  expect(mockState.settings.station ?? null).toBeNull(); // not until the pin is checked
  await fireEvent.press(screen.getByText('Cancel'));
  await fireEvent.press(await screen.findByText('Pick on the map'));
  mockState.centre = [144.6, -38.21];
  await fireEvent.press(await screen.findByText('Done'));
  expect(mockState.settings.station).toEqual({ name: '-38.21000, 144.60000', point: { lat: -38.21, lon: 144.6 } });
  await fireEvent.press(screen.getByLabelText('Your station: -38.21000, 144.60000. Change'));
  await fireEvent.press(await screen.findByText('Clear your station'));
  expect(mockState.settings.station).toBeNull();
  expect(screen.getByLabelText('Your station: not set. Change')).toBeTruthy();
});

test('15. a rural number not in the data follows the road, not a straight line', async () => {
  await render(<App />);
  await find('101 banks rd wallington', '101 Banks Road, estimated, Wallington');
  expect(await screen.findByText(/along the road/)).toBeTruthy();
  await go();
  const [lon, lat] = BANKS_CORNER;
  // 101 is 1 km along: the corner. A straight line between 51 and 151 would be 343 m away.
  expect(metres(goTarget(), { lat, lon })).toBeLessThan(25);
});

// ---- N6: settings and safety ----

const GEO = { action: 'android.intent.action.VIEW', data: 'geo:-38.19406,144.47178', text: null };
test('N6.1 an exact link starts directions in Sizeup, and nothing is handed to another app (D21)', async () => {
  mockState.launch = GEO;
  await render(<App />);
  expect(await screen.findByText('Finding the way...')).toBeTruthy();
  expect(opened).toEqual([]);
  expect(screen.getByText('-38.19406, 144.47178')).toBeTruthy();
});

test('N6.2 nothing skips the card for an address, a short link, typed or clipboard text, or outside Victoria', async () => {
  mockState.launch = { action: 'android.intent.action.SEND', data: null, text: '12 High St Drysdale' };
  const a = await render(<App />);
  expect(await screen.findByText('Address read from the job text. Check it.')).toBeTruthy();
  mockState.launch = { action: 'android.intent.action.SEND', data: null, text: 'Dropped pin\nhttps://maps.app.goo.gl/abc' };
  await act(async () => { await a.unmount(); });
  const b = await render(<App />);
  expect(await screen.findByText('Dropped pin')).toBeTruthy();
  await act(async () => { await b.unmount(); });
  mockState.launch = { action: 'android.intent.action.VIEW', data: 'geo:-33.86,151.21', text: null };
  const c2 = await render(<App />);
  expect(await screen.findByText(/^Outside Victoria/)).toBeTruthy();
  await act(async () => { await c2.unmount(); });
  await render(<App />);
  await type('-38.19406, 144.47178');
  await fireEvent.press(await screen.findByText('Use this point'));
  expect(await screen.findByText('-38.19406, 144.47178')).toBeTruthy();
  expect(opened).toEqual([]);
});

test('N6.3 Settings, then Sources and about: the safety wording, what leaves the phone, and a setting chosen is kept', async () => {
  await render(<App />);
  await screen.findByLabelText('Menu'); await press('Settings');
  expect(screen.getByText(/It is not a warning service/)).toBeTruthy();
  await fireEvent.press(screen.getByLabelText('Sources and about')); // D21: their own page
  expect(screen.getByText('What leaves this phone')).toBeTruthy();
  expect(screen.getByText('What you type, page text, addresses and job points')).toBeTruthy();
  expect(screen.queryByText(/Straight to|Waze/)).toBeNull(); // D21
  expect(screen.getByLabelText('Incident icons: Fire, Building fire, Vehicle fire, Medical, Washaway, Anything else. Filled while going, an outline once under control or contained.')).toBeTruthy(); // D22
  expect(screen.getByText('How did it go?')).toBeTruthy();
  await fireEvent.press(screen.getByText('Privacy policy, sizeup.au/privacy'));
  await fireEvent.press(screen.getByText('Open VicEmergency'));
  expect(opened).toEqual(['https://sizeup.au/privacy', 'https://emergency.vic.gov.au/']);
  await pressBack();
  await fireEvent.press(screen.getByRole('radio', { name: 'Overhead' }));
  expect(mockState.settings.view).toBe('overhead');
  expect(screen.getByRole('radio', { name: 'Overhead' }).props.accessibilityState.checked).toBe(true);
  await pressBack();
  expect(await screen.findByText("Where's the job?")).toBeTruthy();
});

test('N6.4, D23: the disclaimer shows on first launch, before anything else, until agreed', async () => {
  mockState.settings.notice = 0;
  const a = await render(<App />);
  expect(await screen.findByText('Before you use Sizeup')).toBeTruthy();
  expect(screen.getByText(/The point is never sent/)).toBeTruthy();
  expect(screen.getByText(/^Directions don't know traffic, turn bans or every closed road\./)).toBeTruthy();
  expect(screen.getByText(/^Page text stays on this phone\./)).toBeTruthy();
  expect(screen.queryByText("Where's the job?")).toBeNull();
  expect(phone.asked).toBe(0);
  await fireEvent.press(screen.getByText('I understand'));
  expect(screen.queryByText('Before you use Sizeup')).toBeNull();
  expect(mockState.settings.notice).toBe(1);
  expect(phone.asked).toBe(1); // location is asked for here, not on the way to a job
  await act(async () => { await a.unmount(); });
  await render(<App />);
  await screen.findByText("Where's the job?");
  expect(screen.queryByText('Before you use Sizeup')).toBeNull();
});

test('N6.5, D23: unofficial and not a warning service on the address screen, the menu and Sources, never as small print on a map', async () => {
  await render(<App />);
  expect(await screen.findByText('Unofficial. Not a warning service.')).toBeTruthy();
  await find('12 High St Drysdale', '12 High Street, Drysdale');
  await screen.findAllByLabelText('Map layers');
  expect(screen.queryByText(/Unofficial/)).toBeNull();
  await press('Menu');
  expect(screen.getByText('Unofficial. Not a warning service.')).toBeTruthy();
  await fireEvent.press(screen.getByLabelText(/^Sources and about/));
  expect(screen.getByText(/^Sizeup is unofficial\. It is not from CFA or EMV/)).toBeTruthy();
  expect(screen.getByText(/It is not a warning service\. For warnings, use VicEmergency\./)).toBeTruthy();
  expect(screen.getByText(/^This job: Address: /)).toBeTruthy();
  expect(screen.getByText(/^Directions don't know traffic/)).toBeTruthy();
});

test('D23: a job shared before the disclaimer is agreed waits behind it, then opens', async () => {
  mockState.settings.notice = 0;
  mockState.launch = GEO;
  await render(<App />);
  expect(await screen.findByText('Before you use Sizeup')).toBeTruthy();
  expect(screen.queryByLabelText('Map layers')).toBeNull();
  await fireEvent.press(screen.getByText('I understand'));
  expect(await screen.findAllByLabelText('Map layers')).toBeTruthy();
});

test('N6.6 page text stays on the phone: never sent, never written to storage (G5)', async () => {
  const page = 'ALERT F2512345\nSTRUCTURE FIRE RESIDENTIAL\n12 HIGH ST DRYSDALE\nSVC 1234 A5 CDRY1\nCaller Jo Example 0400 000 000';
  mockState.launch = { action: 'android.intent.action.SEND', data: null, text: page };
  await render(<App />);
  // The heading is the address, and the type is not read from the page (D16).
  expect(await screen.findByText('12 High Street')).toBeTruthy();
  expect(screen.queryByText(/structure fire/i)).toBeNull();
  await more();
  await less();
  await go();
  const sent = [...(global.fetch as jest.Mock).mock.calls.map((c) => String(c[0])), ...opened].join(' ');
  const stored = [...fs.disk.values()].map((b) => b.toString('utf8')).join(' ');
  for (const bit of ['F2512345', 'STRUCTURE', 'Jo Example', '0400', 'CDRY1', 'HIGH', 'High']) {
    expect(stored).not.toContain(bit);
    if (bit !== 'HIGH' && bit !== 'High') expect(sent).not.toContain(bit);
  }
  expect(opened).toEqual([]); // nothing is handed to another app (D21)
});

// ---- Topo (D36) ----

test('A pack too old to hold the contours: Topo draws nothing rather than a few lines', async () => {
  mockState.launch = GEO;
  await render(<App />);
  await more();
  await less();
  expect(screen.queryByTestId(/^layer-topo-/)).toBeNull(); // the map here has no topo in it
});

// ---- Night and day ----

const colourOf = (text: string) => StyleSheet.flatten(screen.getByText(text).props.style).color;

test('Night by default; Day swaps the colours at once, on every screen, and is kept', async () => {
  const a = await render(<App />);
  await screen.findByLabelText('Menu'); await press('Settings');
  expect(colourOf('Night or day')).toBe('#EFEFEF');
  expect(screen.getByRole('radio', { name: 'Night' }).props.accessibilityState.checked).toBe(true);
  await fireEvent.press(screen.getByText('Day'));
  expect(colourOf('Night or day')).toBe('#070707');
  expect(mockState.settings.look).toBe('day');
  await act(async () => { await a.unmount(); });
  mockState.launch = GEO;
  await render(<App />);
  await screen.findByText('Directions');
  expect(colourOf('Map')).toBe('#070707'); // the page showing, in ink
  expect(colourOf('Directions')).toBe('#FFFFFF');
});

// ---- N10: directions first, step 1 (docs/directions-first.md, Address) ----

test('N10.1 results start at the second letter, and the same street in three suburbs is three rows', async () => {
  await render(<App />);
  await screen.findByText("Where's the job?");
  await type('h');
  await act(async () => { await new Promise((r) => setTimeout(r, 120)); });
  expect(rows()).toEqual([]);
  expect(screen.queryByText('Not in the maps on this phone.')).toBeNull();
  await type('hi');
  await screen.findByLabelText('High Street, no number, Leopold');
  expect(rows()).toHaveLength(3);
});

test('N10.2 the row tapped is the place used, not the first that fits', async () => {
  await render(<App />);
  await find('12 high st', '12 High Street, Leopold');
  expect(await screen.findByText('Directions')).toBeTruthy();
  expect(screen.getByText('Leopold')).toBeTruthy();
  await go();
  expect(metres(goTarget(), { lat: -38.1912, lon: 144.471 })).toBeLessThan(1);
});

test('N10.3 nothing fits: says so, and sends the words to Google only when tapped', async () => {
  await render(<App />);
  await type('8 Nowhere Lane');
  expect(await screen.findByText('Not in the maps on this phone.')).toBeTruthy();
  expect(opened).toEqual([]);
  expect((global.fetch as jest.Mock).mock.calls).toEqual([]);
  await fireEvent.press(screen.getByText('Try Google Maps'));
  expect(opened).toEqual([expect.stringContaining(encodeURIComponent('8 Nowhere Lane'))]);
});

test('N10.4 Pick on the map: Done opens the job at the pin, and Cancel goes back', async () => {
  await render(<App />);
  await fireEvent.press(await screen.findByText('Pick on the map'));
  await fireEvent.press(await screen.findByText('Cancel'));
  await fireEvent.press(await screen.findByText('Pick on the map'));
  mockState.centre = [144.6, -38.21];
  await fireEvent.press(await screen.findByText('Done'));
  expect(await screen.findByText('-38.21000, 144.60000')).toBeTruthy();
  expect(screen.getByText('Picked on the map')).toBeTruthy();
  expect(screen.getByText('You placed this point. Check it.')).toBeTruthy();
});

test('N10.5 a suburb alone has no Go until the job is placed', async () => {
  await render(<App />);
  await find('leopold', 'Leopold, suburb only');
  expect(await screen.findByText('Only the suburb was found. Place the job.')).toBeTruthy();
  expect(screen.queryByTestId('marker-job')).toBeNull(); // the middle of a suburb is not the job
  expect(screen.queryByText(/^(Go|Directions)$/)).toBeNull();
  await fireEvent.press(screen.getByText('Place the job'));
  mockState.centre = [144.47, -38.19];
  await fireEvent.press(await screen.findByText('Done'));
  expect(await screen.findByText(/^(Go|Directions)$/)).toBeTruthy();
});

test('N10.6 no job type: a page or an address shows the same card, with no type buttons (D16)', async () => {
  await render(<App />);
  await find('12 High St Drysdale', '12 High Street, Drysdale');
  expect(await screen.findByText('Directions')).toBeTruthy();
  expect(screen.queryAllByRole('radio')).toEqual([]);
});

// ---- N8: simpler screens (docs/ux-simple.md, now retired) ----

test('D21: the Job page shows the full wind, water and roads, and Map goes back', async () => {
  mockState.launch = GEO;
  await render(<App />);
  await screen.findByText('Directions');
  expect(screen.queryByText('Conditions')).toBeNull();
  await jobPage();
  expect(screen.getByRole('tab', { name: 'Job' }).props.accessibilityState.selected).toBe(true);
  expect(screen.queryByText('Waze')).toBeNull();
  expect(screen.getByText('Directions')).toBeTruthy(); // the same bar as the map (D33)
  expect(screen.getAllByText('-38.19406, 144.47178')).toHaveLength(1); // nothing beside it can be reached
  await fireEvent.press(screen.getByRole('tab', { name: 'Map' }));
  expect(screen.queryByText('Conditions')).toBeNull();
  expect(screen.getByText('Directions')).toBeTruthy();
});

// ---- N10 step 2: the job map (docs/directions-first.md, Job map and Check the point) ----

const JOB = { lat: -38.19406, lon: 144.47178 };
/** A made-up hydrant this many metres east and north of the job. */
const hyd = (id: number, east: number, north: number, road = Math.hypot(east, north) + 20, kind = 'hydrant') => {
  const [lon, lat] = offset([JOB.lon, JOB.lat], east, north);
  return { id, kind, lat, lon, verified: '2025-03-01', substance: null, line: Math.hypot(east, north), bearing: 90, road: { metres: road, seconds: 60 } };
};
const water = (hydrants: unknown[], mapped: unknown[] = []) => ({ hydrants, mapped, by: 'road', why: null });
const move = (zoom: number, east: number, north: number) => act(async () => {
  const center = offset([JOB.lon, JOB.lat], east, north);
  screen.getByTestId('map').props.onRegionDidChange({ nativeEvent: { center, zoom, userInteraction: true } });
});

test('N10.7 the two nearest hydrants are numbered with a distance, the rest are dots, and a tap opens one strip', async () => {
  mockState.launch = GEO;
  const [a, b, d] = [hyd(1, 60, 20, 90), hyd(2, -80, -40, 140), hyd(3, 20, 120, 300)];
  mockState.water = water([a, b, d]);
  mockState.inView = { list: [a, b, d], tooMany: false };
  await render(<App />);
  expect(await screen.findByLabelText('Hydrant 1: 90 m by road')).toBeTruthy();
  expect(screen.getByLabelText('Hydrant 2: 140 m by road')).toBeTruthy();
  expect(screen.queryByLabelText(/^Hydrant 3/)).toBeNull();
  const source = screen.getByTestId('source-hydrants');
  expect(source.props.data.features).toHaveLength(3);
  await fireEvent.press(screen.getByLabelText('Hydrant 1: 90 m by road'));
  expect(screen.getByText('Hydrant 1. 90 m by road, 1 min')).toBeTruthy();
  expect(screen.getByText('Vicmap, checked Mar 2025. Check it works.')).toBeTruthy();
  // The nearest dot to the finger wins, and the strip changes to it.
  await act(async () => { source.props.onPress({ nativeEvent: { lngLat: [d.lon, d.lat], features: [{ properties: { id: 1 } }, { properties: { id: 3 } }] } }); });
  expect(screen.getByText(/^Hydrant\. /)).toBeTruthy();
  await fireEvent.press(screen.getByLabelText('Close'));
  expect(screen.queryByText('Directions to the hydrant')).toBeNull(); // where it goes: drive.test.tsx
});

test('N10.8 dragging: Back to the job appears and goes back; a hydrant off the screen keeps a label at the edge', async () => {
  mockState.launch = GEO;
  mockState.water = water([hyd(1, 60, 20, 90)]);
  await render(<App />);
  await screen.findByLabelText('Hydrant 1: 90 m by road');
  expect(screen.queryByLabelText('Back to the job')).toBeNull();
  expect(screen.queryByTestId('edge-1')).toBeNull();
  // Moves made before the map had loaded are lost, so it is put right when it has.
  mockState.eased = [];
  await act(async () => { screen.getByTestId('map').props.onDidFinishLoadingMap(); });
  expect(mockState.eased).toHaveLength(1);
  await move(17, 2000, 0);
  expect(screen.getByTestId('edge-1')).toBeTruthy();
  expect(screen.getAllByLabelText('Hydrant 1: 90 m by road')).toHaveLength(1);
  // The map loading late must not pull it back from where the crew is looking.
  mockState.eased = [];
  await act(async () => { screen.getByTestId('map').props.onDidFinishLoadingMap(); });
  expect(mockState.eased).toEqual([]);
  await fireEvent.press(screen.getByLabelText('Back to the job'));
  const [lon, lat] = mockState.eased[0].center;
  expect(metres({ lon, lat }, JOB)).toBeLessThan(0.1);
  expect(screen.queryByLabelText('Back to the job')).toBeNull();
  expect(screen.queryByTestId('edge-1')).toBeNull();
});

test('N10.9 unverified water is off the map until switched on, then never numbered and always says so (D8)', async () => {
  mockState.launch = GEO;
  mockState.water = water([hyd(1, 60, 20, 90)], [hyd(1, 100, 50, 0, 'dam')].map((w) => ({ ...w, road: null })));
  await render(<App />);
  await screen.findByLabelText('Hydrant 1: 90 m by road');
  expect(screen.queryByLabelText('Unverified dam')).toBeNull();
  await jobPage();
  await fireEvent.press(screen.getByRole('switch', { name: 'Unverified water: mapped tanks and dams' }));
  await fireEvent.press(screen.getByRole('tab', { name: 'Map' }));
  await fireEvent.press(screen.getByLabelText('Unverified dam'));
  expect(screen.getByText('Unverified')).toBeTruthy();
  // The dam has the same id as hydrant 1, and must not ring it.
  expect(screen.getByLabelText('Unverified dam').props.accessibilityState.selected).toBe(true);
  expect(screen.getByLabelText('Hydrant 1: 90 m by road').props.accessibilityState.selected).toBe(false);
  expect(screen.getByText(/^Unverified dam\. /)).toBeTruthy();
  expect(screen.getByText(/never checked/)).toBeTruthy();
});

test('N10.10 the job\'s own road is said on the map when it matters, and none within 30 km is said', async () => {
  mockState.launch = GEO;
  mockState.water = water([]);
  mockState.roads = { closures: null, summary: { access: { name: 'Track', text: 'Track Road, unsealed', metres: 10 }, gates: null, notes: [{ key: 'a', text: 'Quiet fact', metres: 800, warn: false }] } };
  await render(<App />);
  expect(await screen.findByText('Track Road, unsealed')).toBeTruthy();
  expect(screen.queryByText(/Quiet fact/)).toBeNull();
  expect(screen.getByText('No hydrant in the data within 30 km.')).toBeTruthy();
  expect(screen.getByText('No wind forecast')).toBeTruthy();
});

// ---- N22: closures and limits on the map (D46) ----

/** Made-up closures and one low bridge near the job, as useRoads gives them. */
const closure = (id: string, east: number, more = {}) => ({ id, road: 'TEST ROAD', type: 'Flooding', subtype: 'Flood On Road', status: 'Active', impact: 'Road closed', description: 'Water over the road.', updated: null, at: [offset([JOB.lon, JOB.lat], east, 0), offset([JOB.lon, JOB.lat], east + 400, 0)], ...more });
const roadsWith = (items: unknown[], fetched = Date.now()) => ({ summary: null, closures: [], fetched, source: 'District 7 pack, 2026-12-01', snapshot: { format: 1, fetched, source: '', items },
  limits: { roads: [], spots: [{ id: 5, kind: 'bridge', name: 'LOW ROAD', height: 2.7, load: null, lon: JOB.lon, lat: JOB.lat + 0.005, updated: '2019-03-01' }] } });
const drawn = () => (screen.queryByTestId('source-road-marks', { includeHiddenElements: true })?.props.data.features ?? []) as { geometry: { type: string }; properties: { id: string; image: string } }[];
const marksOn = () => drawn().filter((f) => f.geometry.type === 'Point').map((f) => f.properties.image).sort();

test('N22.1 closures, hazards and limits are drawn and counted, a tap says what one is, and Show all fits them', async () => {
  mockState.launch = GEO;
  mockState.roads = roadsWith([closure('a', 300), closure('b', 900, { impact: 'Lanes closed', at: [offset([JOB.lon, JOB.lat], 900, 0)] }), closure('gone', 200, { status: 'Reopened' }), closure('far', 60000)]);
  await render(<App />);
  expect(await screen.findByText('1 closed, 1 hazard, 1 limit. Show all')).toBeTruthy();
  expect(marksOn()).toEqual(['road-closed', 'road-closed', 'road-hazard', 'road-height']); // the far one is drawn, not counted; the reopened one is neither
  expect(drawn().filter((f) => f.geometry.type === 'LineString')).toHaveLength(2);
  const tapOn = (id: string) => act(async () => { screen.getByTestId('source-road-marks').props.onPress({ nativeEvent: { features: [{ geometry: { type: 'LineString' }, properties: { id } }] } }); });
  await tapOn('ca');
  expect(screen.getByText('Road closed: flood on road')).toBeTruthy();
  expect(screen.getByText('Test Road, 300 m from the job')).toBeTruthy();
  expect(screen.getByText('Water over the road.')).toBeTruthy();
  await tapOn('p5h');
  expect(screen.getByText('Height limit 2.7 m')).toBeTruthy();
  expect(screen.getByText('Vicmap, record from 2019')).toBeTruthy();
  await pressBack(); // Back closes it, not the job
  expect(screen.queryByTestId('mark-bar')).toBeNull();
  const n = mockState.eased.length;
  await fireEvent.press(screen.getByTestId('road-count'));
  expect(mockState.eased.length).toBe(n + 1);
  await fireEvent.press(screen.getByTestId('road-count')); // now Back to the job
  expect(screen.getByText('1 closed, 1 hazard, 1 limit. Show all')).toBeTruthy();
});

test('N22.2 each switch takes only its own marks off, lasts for the job, and is on again for the next one', async () => {
  mockState.launch = GEO;
  mockState.roads = roadsWith([closure('a', 300)]);
  await render(<App />);
  await screen.findByText('1 closed, 1 limit. Show all');
  await press('Road hazards');
  expect(marksOn()).toEqual(['road-height']);
  expect(screen.getByText('Road hazards: off')).toBeTruthy();
  await press('Limits and fords');
  expect(marksOn()).toEqual([]);
  await fireEvent.press(screen.getByLabelText('Close'));
  // Still off after moving the point: it is the same job.
  await more(); await fireEvent.press(screen.getByText('Move the point')); await fireEvent.press(await screen.findByText('Cancel'));
  await screen.findByText('Directions');
  expect(marksOn()).toEqual([]);
  expect(JSON.stringify(mockState.settings)).not.toMatch(/hazards|limits/); // never kept
  await press(/^Finish job/);
  await fireEvent.press((await screen.findAllByText('Finish job')).at(-1)!);
  await screen.findByText("Where's the job?");
  mockState.clip = '-38.19406, 144.47178';
  await act(async () => { for (const f of appState) f('active'); });
  await fireEvent.press(await screen.findByLabelText(/^Paste/));
  await screen.findByText('1 closed, 1 limit. Show all');
  expect(marksOn()).toEqual(['road-closed', 'road-height']);
});

test('N22.3 closures over 3 hours old are not drawn, and the map says they are not loaded', async () => {
  mockState.launch = GEO;
  mockState.roads = roadsWith([closure('a', 300)], Date.now() - 4 * 3600_000);
  await render(<App />);
  expect(await screen.findByText('Road closures not loaded')).toBeTruthy();
  expect(marksOn()).toEqual(['road-height']);
  await press('Road hazards'); // switched off, there is nothing to say
  expect(screen.queryByText('Road closures not loaded')).toBeNull();
});

test('N22.4 the strip has Map, Job and the menu\'s bars, and stays while the menu is open', async () => {
  mockState.launch = GEO;
  await render(<App />);
  await screen.findByText('Directions');
  await fireEvent.press(screen.getByTestId('strip-menu'));
  await fireEvent.press(screen.getByLabelText(/^Settings\./));
  await fireEvent.press(screen.getByTestId('strip-menu')); // from a page, back to its rows
  expect(screen.getByRole('header', { name: 'Menu' })).toBeTruthy();
  await fireEvent.press(screen.getByRole('tab', { name: 'Job' }));
  expect(screen.queryByRole('header', { name: 'Menu' })).toBeNull();
  expect(screen.getByText('Conditions')).toBeTruthy();
});

test('N10.12 a job well off the road: the straight line is used when "by road" comes out shorter', async () => {
  mockState.launch = GEO;
  mockState.water = water([hyd(1, 2000, 0, 1100)]);
  await render(<App />);
  await fireEvent.press(await screen.findByLabelText('Hydrant 1: 2.0 km in a straight line'));
  expect(screen.getByText('Hydrant 1. 2.0 km E, in a straight line')).toBeTruthy();
});

test('N10.11 outside Victoria is a solid warning, with Move it beside Go', async () => {
  mockState.launch = { action: 'android.intent.action.VIEW', data: 'geo:-33.86,151.21', text: null };
  await render(<App />);
  expect(await screen.findByText('Outside Victoria. Check it.')).toBeTruthy();
  await fireEvent.press(screen.getByText('Move it'));
  expect(await screen.findByText('Done')).toBeTruthy();
});

test('N10.13 You on the map: the marker is picked in Settings and kept; About says what location is for', async () => {
  await render(<App />);
  await screen.findByLabelText('Menu'); await press('Settings');
  expect(screen.getByRole('radio', { name: 'Arrow' }).props.accessibilityState.checked).toBe(true);
  expect(screen.queryByText('Fire truck')).toBeNull();
  await fireEvent.press(screen.getByRole('radio', { name: 'Dot' }));
  expect(screen.getByRole('radio', { name: 'Dot' }).props.accessibilityState.checked).toBe(true);
  expect(mockState.settings.marker).toBe('dot');
  await fireEvent.press(screen.getByLabelText('Sources and about'));
  expect(screen.getByText('Where you are')).toBeTruthy();
});

/** Is the way being found, without Go having been tapped? */
const started = () => screen.queryByText('Finding the way...') !== null;

test('N10.14 directions start by themselves for an exact address tapped in the list and an exact link', async () => {
  const a = await render(<App />);
  await find('12 high st drysdale', '12 High Street, Drysdale');
  expect(await screen.findByText('Finding the way...')).toBeTruthy();
  await act(async () => { await a.unmount(); });
  mockState.launch = GEO;
  await render(<App />);
  expect(await screen.findByText('Finding the way...')).toBeTruthy();
  expect(opened).toEqual([]);
});

test('N10.15 nothing else starts by itself: shared or pasted words, a point outside Victoria, or a moved point', async () => {
  const jobs = [
    { action: 'android.intent.action.SEND', data: null, text: '12 High St Drysdale' },
    { action: 'android.intent.action.VIEW', data: 'geo:-33.86,151.21', text: null },
  ];
  for (const l of jobs) {
    mockState.launch = l;
    const r = await render(<App />);
    expect(await screen.findByText(/Check it\.$/)).toBeTruthy();
    expect(started()).toBe(false);
    await act(async () => { await r.unmount(); });
  }
  mockState.launch = GEO;
  await render(<App />);
  expect(await screen.findByText('Finding the way...')).toBeTruthy();
  await more();
  await fireEvent.press(screen.getByText('Move the point'));
  mockState.centre = [144.4730, -38.1950];
  await fireEvent.press(await screen.findByText('Done'));
  expect(await screen.findByText(/^Point moved .* by you\. Check it\.$/)).toBeTruthy();
  expect(started()).toBe(false);
});

test('N10.16 the Job page is in the order of the spec (D24: water, roads, conditions, fires), and sends every hydrant to directions in Sizeup (D21)', async () => {
  mockState.launch = GEO;
  mockState.water = water([hyd(1, 60, 20, 90), hyd(2, 80, 40, 120), hyd(3, 120, 60, 160), hyd(4, 200, 90, 300)], []);
  await render(<App />);
  await screen.findByLabelText('Hydrant 1: 90 m by road');
  await jobPage();
  const all = JSON.stringify(screen.toJSON()), at = (t: string) => all.indexOf(t);
  const marks = ['glance-water', 'Nearest by road', 'Unverified water: mapped tanks and dams', 'glance-roads', 'glance-wind', 'glance-fires'].map(at);
  expect(marks.every((x, i) => x > 0 && (i === 0 || x > marks[i - 1]))).toBe(true);
  // Water starts open; its row says the nearest by road and how many.
  expect(screen.getByLabelText(/^Water\. 90 m by road, 1 min\. 3 hydrants within 160 m$/)).toBeTruthy();
  expect(screen.getAllByText(/^Hydrant · /)).toHaveLength(3);
  // The close map numbers the nearest three, not two.
  expect(screen.getByLabelText('Hydrant 3: 160 m by road')).toBeTruthy();
  await fireEvent.press(screen.getByLabelText(/^Hydrant 1:.*by road, /));
  await fireEvent.press(screen.getByText('Directions to this hydrant'));
  expect(screen.queryByText('Conditions')).toBeNull(); // back on the map, with directions to it
  expect(opened).toEqual([]);
});

test('D21: the menu has This job, Settings and Sources and about, each with its line, and Close goes back', async () => {
  mockState.launch = GEO;
  await render(<App />);
  await jobPage();
  await press('Menu');
  for (const r of ['This job. Move the point', 'Settings. Truck, wind arrows, look', 'Sources and about. Where each thing comes from']) expect(screen.getByLabelText(r)).toBeTruthy();
  expect(screen.queryByText(/Google Maps|Waze/)).toBeNull();
  await fireEvent.press(screen.getByLabelText(/^Settings\./));
  expect(screen.getByRole('header', { name: 'Settings' })).toBeTruthy();
  expect(screen.getByText(/Change it once this job is finished/)).toBeTruthy(); // no area change mid-job
  await fireEvent.press(screen.getByLabelText('Sources and about'));
  expect(screen.getByText(/^This job: forecast|^This job: no forecast/)).toBeTruthy();
  await pressBack(); // to Settings, where it came from
  expect(screen.getByRole('header', { name: 'Settings' })).toBeTruthy();
  await pressBack();
  await fireEvent.press(screen.getByLabelText('Menu')); // the same bars close it
  expect(screen.getByText('Conditions')).toBeTruthy(); // the page it came from
});

test('N10.17 Finish job clears the job, then offers How did that job go?', async () => {
  mockState.launch = GEO;
  await render(<App />);
  await screen.findByText('-38.19406, 144.47178');
  await press(/^Finish job/);
  await fireEvent.press((await screen.findAllByText('Finish job')).at(-1)!);
  expect(await screen.findByText("Where's the job?")).toBeTruthy();
  await fireEvent.press(screen.getByText('How did that job go? (test group)'));
  expect(screen.getByText('How did it go?')).toBeTruthy();
  await fireEvent.press(screen.getByText('Not now'));
  expect(await screen.findByText("Where's the job?")).toBeTruthy();
  expect(screen.queryByText('How did that job go? (test group)')).toBeNull();
});

test('D24: Finish job in the menu asks first; Keep the job keeps it, Finish job goes to the address screen', async () => {
  mockState.launch = GEO;
  await render(<App />);
  await screen.findByText('-38.19406, 144.47178');
  await press(/^Finish job/);
  expect(await screen.findByRole('header', { name: 'Finish this job?' })).toBeTruthy();
  await fireEvent.press(screen.getByText('Keep the job'));
  expect(screen.queryByRole('header', { name: 'Finish this job?' })).toBeNull();
  expect(screen.getByText('-38.19406, 144.47178')).toBeTruthy();
  await press(/^Finish job/);
  await fireEvent.press((await screen.findAllByText('Finish job')).at(-1)!);
  expect(await screen.findByText("Where's the job?")).toBeTruthy();
});

test('D24: the address screen has the Sizeup mark and notice at the top, and Menu bottom left holds Offline maps, Settings and Sources', async () => {
  await render(<App />);
  expect(await screen.findByLabelText('Sizeup. Unofficial. Not a warning service.')).toBeTruthy();
  expect(screen.queryByLabelText('Settings')).toBeNull(); // not at the top any more
  await fireEvent.press(screen.getByTestId('address-menu'));
  expect(screen.getByRole('header', { name: 'Menu' })).toBeTruthy();
  expect(screen.getByLabelText('Offline maps')).toBeTruthy();
  expect(screen.getByLabelText('Settings')).toBeTruthy();
  await fireEvent.press(screen.getByLabelText('Sources and about'));
  expect(await screen.findByRole('header', { name: /Sources/ })).toBeTruthy();
  await fireEvent.press(screen.getByText('Back'));
  expect(await screen.findByText("Where's the job?")).toBeTruthy();
});

test('D29: with location allowed, the address list puts the nearest place first and says about how far, and nothing is asked', async () => {
  phone.granted = true; phone.here = { lat: -38.17, lon: 144.57 }; // made up: near Drysdale
  await render(<App />);
  await screen.findByText("Where's the job?");
  const asked = phone.asked;
  await type('12 high st');
  const rows = await screen.findAllByLabelText(/^12 High Street, .*, about [\d.]+ (m|km) away$/);
  expect(rows[0].props.accessibilityLabel).toMatch(/^12 High Street, Drysdale, about /);
  expect(phone.asked).toBe(asked);
});
