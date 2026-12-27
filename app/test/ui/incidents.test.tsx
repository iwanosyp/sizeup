/// <reference types="jest" />
// The incidents map (D21, docs/pages-wind-map.md, Incidents map). Made-up incidents only.
import { fireEvent, render, screen, within } from '@testing-library/react-native';
import { IncidentsMap } from '../../src/IncidentsMap.tsx';
import type { Incident } from '../../src/incidents.ts';
import { LookProvider } from '../../src/ui.tsx';

const mockCam: unknown[] = [];
jest.mock('@maplibre/maplibre-react-native', () => {
  const React = require('react');
  const { View } = require('react-native');
  return {
    Map: (p: { children?: unknown }) => React.createElement(View, { testID: 'map' }, p.children),
    Camera: React.forwardRef((_p: unknown, ref: unknown) => { React.useImperativeHandle(ref, () => ({ easeTo: (o: unknown) => mockCam.push(o), jumpTo: () => {} })); return null; }),
    Marker: (p: { id: string; children?: unknown }) => React.createElement(View, { testID: 'marker-' + p.id }, p.children),
  };
});
jest.mock('../../src/mapParts.tsx', () => ({ ...jest.requireActual('../../src/mapParts.tsx'), useMapStyle: () => ({ style: {}, error: null, src: null }) }));

const T = Date.UTC(2026, 11, 25, 3);
const job = { lat: -38.17, lon: 144.57 };
const inc = (id: string, north: number, more: Partial<Incident> = {}): Incident => ({
  id, type: 'GRASS', status: 'Going', size: 'SMALL', lat: job.lat + north / 111_320, lon: job.lon, updated: T - 10 * 60_000, kind: 'fire', road: 'BELLARINE HWY', locality: 'DRYSDALE', ...more,
});
const show = (state: { feed: { items: Incident[]; fetched: number } | null; failed: boolean }, now = T) =>
  render(<LookProvider value="night"><IncidentsMap job={job} now={now} state={state} onBack={() => {}} /></LookProvider>);
const tileIn = (id: string) => within(screen.getByTestId(`marker-inc${id}`, { includeHiddenElements: true })).getByTestId(/^tile-/, { includeHiddenElements: true }).props.testID;

beforeEach(() => { mockCam.length = 0; });

test('every incident is an icon on the map (D22); the ones in view are listed nearest the job first', async () => {
  const feed = { fetched: T - 2 * 60_000, items: [inc('far', 6000), inc('near', -1500), inc('med', 3000, { kind: 'other', type: 'ASSIST OTHER AGENCY', status: 'Under Control', size: '' }), inc('state', 300_000)] };
  await show({ feed, failed: false });
  expect(screen.getByText('CFA feed · read 2 min ago')).toBeTruthy();
  expect(screen.getAllByTestId(/^marker-inc/, { includeHiddenElements: true })).toHaveLength(4); // the whole state on the map
  expect(tileIn('near')).toBe('tile-fire'); // a grass fire, going
  expect(tileIn('med')).toBe('tile-medical-held'); // an ambulance assist, under control
  expect(screen.getByTestId('marker-job', { includeHiddenElements: true })).toBeTruthy();
  const rows = screen.getAllByRole('button').map((b) => String(b.props.accessibilityLabel)).filter((l) => / · updated /.test(l));
  expect(rows).toEqual([
    expect.stringMatching(/^Grass fire, going · small\. Bellarine Hwy, Drysdale, 1\.5 km S · updated \d\d:\d\d$/),
    expect.stringMatching(/^Assist other agency, under control\. Bellarine Hwy, Drysdale, 3\.0 km N · /),
    expect.stringMatching(/^Grass fire, going · small\. .*, 6\.0 km N · /),
  ]); // not the one 300 km away: it is out of view
});

test('tapping one centres the map on it', async () => {
  await show({ feed: { fetched: T, items: [inc('a', 2000)] }, failed: false });
  await fireEvent.press(screen.getByRole('button', { name: /^Grass fire/ }));
  expect(mockCam.at(-1)).toMatchObject({ center: [job.lon, job.lat + 2000 / 111_320] });
});

test('not read yet, no signal, no signal with a last read, an old read, and none near', async () => {
  const a = await show({ feed: null, failed: false });
  expect(screen.getByText('Reading the CFA feed...')).toBeTruthy();
  await a.rerender(<LookProvider value="night"><IncidentsMap job={job} now={T} state={{ feed: null, failed: true }} onBack={() => {}} /></LookProvider>);
  expect(screen.getByText('Can\'t read the CFA feed. No signal?')).toBeTruthy();
  const feed = { fetched: T - 40 * 60_000, items: [] };
  await a.rerender(<LookProvider value="night"><IncidentsMap job={job} now={T} state={{ feed, failed: true }} onBack={() => {}} /></LookProvider>);
  expect(screen.getByText(/^CFA feed · read \d\d:\d\d, 40 min ago\. It may be out of date\.$/)).toBeTruthy();
  expect(screen.getByText(/Showing the last read/)).toBeTruthy();
  expect(screen.getByText('No incidents in the CFA feed in this view.')).toBeTruthy();
});

test('D22: the icons: building, vehicle, washaway, anything else; large ones bigger on the map but not in the list', async () => {
  const items = [inc('h', 1000, { type: 'STRUCTURE', status: 'Under Control' }), inc('c', 2000, { type: 'CAR', status: 'Contained' }), inc('w', 3000, { kind: 'washaway', type: 'WASHAWAY' }),
    inc('r', 4000, { kind: 'other', type: 'RESCUE', status: 'Responding' }), inc('l', 5000, { type: 'SCRUB', size: 'LARGE', status: 'Not Yet Under Control' })];
  await show({ feed: { fetched: T, items }, failed: false });
  expect(['h', 'c', 'w', 'r', 'l'].map(tileIn)).toEqual(['tile-building-held', 'tile-vehicle-held', 'tile-washaway', 'tile-other', 'tile-fire-big']);
  const listed = screen.getAllByTestId(/^tile-/, { includeHiddenElements: true }).map((t) => t.props.testID).slice(items.length);
  expect(listed).toEqual(['tile-building-held', 'tile-vehicle-held', 'tile-washaway', 'tile-other', 'tile-fire']);
});
