/// <reference types="jest" />
// The wind on the map, as the map is told to draw it (docs/directions-first.md, Wind).
import { act, render } from '@testing-library/react-native';
import { AccessibilityInfo } from 'react-native';
import { LookProvider } from '../../src/ui.tsx';
import type { Forecast } from '../../src/weather.ts';
import { WindLayer } from '../../src/WindLayer.tsx';

const mockLayers: { layout: Record<string, unknown>; paint: Record<string, unknown> }[] = [];
type Shapes = { features: { properties: { a: number }; geometry: { coordinates: number[] } }[] };
const mockData: Shapes[] = [];
jest.mock('@maplibre/maplibre-react-native', () => ({
  GeoJSONSource: ({ children, data }: { children: unknown; data: Shapes }) => { mockData.push(data); return children; },
  Images: () => null,
  Layer: (p: { layout: Record<string, unknown>; paint: Record<string, unknown> }) => { mockLayers.push(require('./androidLayer.ts').asAndroid(p)); return null; },
}));

const T = Date.UTC(2026, 11, 25, 3);
const job = { lat: -38.17, lon: 144.57 };
const f = (speed: number, ageH = 0): Forecast => ({ area: job, fetchedAt: T - ageH * 3600_000, now: { t: T, speed, gust: speed + 10, dir: 315, temp: 30, rh: 20 }, hours: [] } as unknown as Forecast);
const draw = async (fc: Forecast | null, mode: 'night' | 'day' = 'night', on = true) => {
  await render(<LookProvider value={mode}><WindLayer f={fc} now={T} anchor={job} centre={job} zoom={16} reach={400} on={on} /></LookProvider>);
  await act(async () => { await Promise.resolve(); });
};
const last = () => mockLayers.at(-1)!;
const where = () => JSON.stringify(mockData.at(-1)!.features.map((x) => x.geometry.coordinates));
const later = async (ms: number) => { await act(async () => { await jest.advanceTimersByTimeAsync(ms); }); };

beforeEach(() => { jest.useFakeTimers({ now: T }); mockLayers.length = 0; mockData.length = 0; jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(false); });
afterEach(() => { jest.useRealTimers(); jest.restoreAllMocks(); });

test('a north-westerly: streaks turned to the south-east, with the map, each as solid as its own clock says', async () => {
  await draw(f(30));
  expect(last().layout).toMatchObject({ 'icon-image': 'wind-night', 'icon-rotate': 135, 'icon-rotation-alignment': 'map', 'icon-allow-overlap': true });
  expect(last().paint).toEqual({ 'icon-opacity': ['get', 'a'] }); // no sliding the whole layer, so nothing to snap back
  const a = mockData.at(-1)!.features.map((x) => x.properties.a);
  expect(a.length).toBeGreaterThan(50);
  expect(new Set(a).size).toBeGreaterThan(3); // fading in and out at different times
});

test('they move by themselves, about 12 times a second (D110)', async () => {
  await draw(f(30));
  const before = where(), n = mockData.length;
  for (let i = 0; i < 12; i++) await later(84);
  expect(mockData.length - n).toBeGreaterThanOrEqual(11);
  expect(mockData.length - n).toBeLessThanOrEqual(13);
  expect(where()).not.toBe(before);
});

test('an old forecast and the phone set to reduce motion: still streaks', async () => {
  await draw(f(30, 4));
  const a = where();
  await later(2000);
  expect(where()).toBe(a);
  expect(mockData.at(-1)!.features.every((x) => x.properties.a === 0.8)).toBe(true); // every one as solid as 30 km/h draws them (D55)
  mockData.length = 0;
  jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(true);
  await draw(f(30));
  const b = where();
  await later(2000);
  expect(where()).toBe(b);
});

test('light wind, no forecast, or the Wind arrows switch off: no streaks', async () => {
  await draw(f(4));
  await draw(null);
  await draw(f(30), 'night', false);
  expect(mockLayers).toHaveLength(0);
});

test('by day the streaks are black with a white edge', async () => {
  await draw(f(30), 'day');
  expect(last().layout['icon-image']).toBe('wind-day');
});
