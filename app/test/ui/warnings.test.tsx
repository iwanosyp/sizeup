/// <reference types="jest" />
// Warnings and incidents, the list (`docs/warnings-spec.md` (not in the public copy), The list, When it can't be read).
// Made-up warnings only.
import { fireEvent, render, screen } from '@testing-library/react-native';
import { Linking } from 'react-native';
import { readWarnings, type WarningFeed } from '../../src/warnings.ts';
import { WarningsList } from '../../src/WarningsList.tsx';

jest.mock('@maplibre/maplibre-react-native', () => ({ Map: () => null, Camera: () => null, Marker: () => null, GeoJSONSource: () => null, Layer: () => null, Images: () => null }));
jest.mock('expo-file-system', () => require('./fs.ts'));

const NOW = new Date(2026, 11, 29, 14, 12).getTime();
const job = { lat: -38.1, lon: 144.05 };
const box = (lon: number, lat: number, d = 0.01) => [[lon - d, lat - d], [lon + d, lat - d], [lon + d, lat + d], [lon - d, lat + d], [lon - d, lat - d]];
const w = (id: string, level: string, dLon: number, places: string) => ({
  properties: { feedType: 'warning', id, category1: level, action: 'Stay Informed', location: places, updated: new Date(NOW - 600_000).toISOString(), text: `${level.toUpperCase()} - made up`, cap: { event: 'Grass Fire' } },
  geometry: { type: 'Polygon', coordinates: [box(job.lon + dLon, job.lat)] },
});
const feed = (...f: unknown[]): WarningFeed => readWarnings({ features: f }, NOW - 60_000)!;
const list = (f: WarningFeed | null, o: { reading?: boolean; from?: typeof job | null } = {}) => render(
  <WarningsList from={o.from === undefined ? job : o.from} fromName="the job" warnings={{ feed: f, reading: !!o.reading, failed: !f && !o.reading }} incidents={{ feed: { items: [], fetched: NOW }, failed: false }} now={NOW} onBack={() => {}} />,
);

test('within 30 km: the one the job is inside first, then nearest edge; All Victoria: highest first', async () => {
  await list(feed(w('a', 'Advice', 0.2, 'Mid'), w('b', 'Advice', 0, 'Here'), w('c', 'Emergency Warning', 2, 'Far')));
  const rows = () => screen.getAllByRole('button').map((b) => b.props.accessibilityLabel).filter((l: string) => /^(Advice|Emergency)/.test(l));
  expect(rows()).toEqual(['Advice: grass fire. Here', 'Advice: grass fire. Mid']);
  expect(screen.getByText('The job is inside it · updated 14:02')).toBeTruthy();
  await fireEvent.press(screen.getByRole('tab', { name: 'All Victoria' }));
  expect(rows()[0]).toBe('Emergency Warning: grass fire. Far');
});

test('tapping one opens Full warning, in its own words', async () => {
  await list(feed(w('b', 'Watch and Act', 0, 'Here')));
  await fireEvent.press(screen.getByLabelText('Watch and Act: grass fire. Here'));
  expect(screen.getByText('WATCH AND ACT - made up')).toBeTruthy();
});

test('the state while reading', async () => {
  await list(null, { reading: true });
  expect(screen.getAllByText(/Loading VicEmergency/).length).toBeGreaterThan(0);
});

test('read, none near: never all clear', async () => {
  await list(feed(w('c', 'Advice', 2, 'Far')));
  expect(screen.getByText('No warnings loaded within 30 km.')).toBeTruthy();
  expect(screen.getByText('There can be a fire before there is a warning. Check VicEmergency.')).toBeTruthy();
});

test('no read at all is the box, never an empty list', async () => {
  const open = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
  await list(null);
  expect(screen.getByText("Couldn't load warnings. There may be some Sizeup isn't showing.")).toBeTruthy();
  await fireEvent.press(screen.getByText('Open VicEmergency'));
  expect(open).toHaveBeenCalledWith('https://emergency.vic.gov.au/respond/');
});

test('an old read is said quietly, with how long ago, and a warning that cannot be read is counted', async () => {
  const f = { ...feed(w('b', 'Advice', 0, 'Here'), { properties: { feedType: 'warning', id: 'x', category1: 'Advice', updated: 'never' } }), fetched: NOW - 52 * 60_000 };
  await list(f);
  expect(screen.getByText(/VicEmergency, loaded 52 min ago\./)).toBeTruthy();
  expect(screen.getByText("1 more on VicEmergency that Sizeup can't show.")).toBeTruthy();
});

test('near the border, within 30 km says what may be missing; All Victoria and a place well inside do not', async () => {
  const line = 'Warnings and incidents over the border may be missing.';
  await list(feed(), { from: { lat: -36.13, lon: 144.75 } }); // Echuca
  expect(screen.getByText(line)).toBeTruthy();
  await fireEvent.press(screen.getByRole('tab', { name: 'All Victoria' }));
  expect(screen.queryByText(line)).toBeNull();
  await screen.unmount();
  await list(feed());
  expect(screen.queryByText(line)).toBeNull();
});
