/// <reference types="jest" />
// N2: conditions on the job card, with Open-Meteo faked and the phone's files in memory.
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { Linking } from 'react-native';
import { Conditions, FDR_URL } from '../../src/Conditions.tsx';

const mockFiles = new Map<string, string>();
jest.mock('expo-file-system', () => ({
  Paths: { document: '/doc' },
  File: class {
    name: string;
    constructor(_d: string, n: string) { this.name = n; }
    get exists() { return mockFiles.has(this.name); }
    async text() { return mockFiles.get(this.name)!; }
    async write(t: string) { mockFiles.set(this.name, t); }
  },
}));

const T0 = Math.floor(new Date('2026-12-24T03:00:00Z').getTime() / 1000);
function answer(now: [number, number, number], hours: [number, number, number][]) {
  const time = hours.map((_, i) => T0 + (i + 1) * 3600);
  return {
    current: { time: T0 + 600, wind_direction_10m: now[0], wind_speed_10m: now[1], wind_gusts_10m: now[2], temperature_2m: 36.2, relative_humidity_2m: 9 },
    hourly: {
      time, wind_direction_10m: hours.map((h) => h[0]), wind_speed_10m: hours.map((h) => h[1]), wind_gusts_10m: hours.map((h) => h[2]),
      temperature_2m: hours.map(() => 35), relative_humidity_2m: hours.map(() => 10),
    },
  };
}
const HOT_DAY = answer([315, 38, 62], [[320, 40, 65], [315, 42, 70], [225, 45, 85], [230, 35, 60], [225, 30, 50], [220, 25, 40]]);
const CALM = answer([90, 8, 15], [[100, 9, 15], [90, 8, 14], [80, 10, 16], [95, 9, 15], [90, 8, 14], [85, 7, 12]]);
const job = { lat: -38.19406, lon: 144.47178 };
const NOW = (T0 + 900) * 1000;

let opened: string[] = [];
let calls: string[] = [];
const respond = (body: unknown) => {
  global.fetch = jest.fn(async (u: string) => { calls.push(u); return { json: async () => body }; }) as never;
};
const noSignal = () => { global.fetch = jest.fn(async (u: string) => { calls.push(u); throw new Error('offline'); }) as never; };

beforeEach(() => {
  mockFiles.clear(); opened = []; calls = [];
  jest.spyOn(Date, 'now').mockReturnValue(NOW);
  jest.spyOn(Linking, 'openURL').mockImplementation(async (u: string) => { opened.push(u); });
});
afterEach(() => jest.restoreAllMocks());

const clockOf = (s: number) => { const d = new Date(s * 1000); return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };

test('wind now, gusts, temperature and humidity, marked as a forecast', async () => {
  respond(HOT_DAY);
  await render(<Conditions point={job} now={NOW} />);
  expect(await screen.findByText('From NW 38 km/h')).toBeTruthy();
  expect(screen.getByText('Gusts 62 km/h')).toBeTruthy();
  expect(screen.getByText('36°C · humidity 9%')).toBeTruthy();
  // Worked out on the phone, nothing sent (plan item 1).
  expect(screen.getByText(/^Sunset \d\d:\d\d · last light about \d\d:\d\d$/)).toBeTruthy();
  expect(screen.getByText(/^Forecast · /)).toBeTruthy();
  expect(screen.getByText(/Wind on the fireground can be very different/)).toBeTruthy();
  expect(calls).toEqual([expect.stringMatching(/latitude=-38\.2&longitude=144\.5&/)]);
});

test('a wind change is called out with its time', async () => {
  respond(HOT_DAY);
  await render(<Conditions point={job} now={NOW} />);
  expect(await screen.findByText(`Wind change between ${clockOf(T0 + 2 * 3600)} and ${clockOf(T0 + 3 * 3600)}: from NW to SW, 45 km/h, gusts 85`)).toBeTruthy();
  expect(screen.getByText(`Strongest gusts 85 km/h about ${clockOf(T0 + 3 * 3600)}.`)).toBeTruthy();
});

test('a steady day says there is no change', async () => {
  respond(CALM);
  await render(<Conditions point={job} now={NOW} />);
  expect(await screen.findByText('No wind change in the next 12 hours of the forecast.')).toBeTruthy();
  expect(screen.queryByText(/Strongest gusts/)).toBeNull();
});

test('no signal and nothing kept: says so, and can try again', async () => {
  noSignal();
  await render(<Conditions point={job} now={NOW} />);
  expect(await screen.findByText(/There may be no signal/)).toBeTruthy();
  respond(CALM);
  await fireEvent.press(screen.getByText('Get a new forecast'));
  expect(await screen.findByText('From E 8 km/h')).toBeTruthy();
});

test('the last forecast is kept for no signal, and greyed and warned when old', async () => {
  respond(HOT_DAY);
  const first = await render(<Conditions point={job} now={NOW} />);
  await screen.findByText('From NW 38 km/h');
  await act(async () => { await first.unmount(); });

  noSignal();
  calls = [];
  (Date.now as jest.Mock).mockReturnValue(NOW + 4 * 3600_000);
  await render(<Conditions point={{ lat: -38.21, lon: 144.52 }} now={NOW + 4 * 3600_000} />); // same area, 4 hours on
  expect(await screen.findByText('From SW 35 km/h')).toBeTruthy(); // the hour that has come, not the one it was fetched in (R2)
  expect(await screen.findByText(/Old forecast, from 4 h 0 min ago/)).toBeTruthy();
  expect(await screen.findByText(/Showing the last forecast/)).toBeTruthy();
});

test('a kept forecast for another area is not shown', async () => {
  respond(HOT_DAY);
  const first = await render(<Conditions point={job} now={NOW} />);
  await screen.findByText('From NW 38 km/h');
  await act(async () => { await first.unmount(); });
  noSignal();
  await render(<Conditions point={{ lat: -37.81, lon: 144.96 }} now={NOW} />);
  expect(await screen.findByText(/There may be no signal/)).toBeTruthy();
  expect(screen.queryByText('From NW 38 km/h')).toBeNull();
});

test('a fresh kept forecast is used without asking again', async () => {
  respond(HOT_DAY);
  const first = await render(<Conditions point={job} now={NOW} />);
  await screen.findByText('From NW 38 km/h');
  await act(async () => { await first.unmount(); });
  calls = [];
  await render(<Conditions point={job} now={NOW} />);
  expect(await screen.findByText('From NW 38 km/h')).toBeTruthy();
  await act(async () => {});
  expect(calls).toEqual([]);
});

test('the service saying no is said in our words, not its own (W19)', async () => {
  respond({ error: true, reason: 'Daily API request limit exceeded. Please try again tomorrow.' });
  await render(<Conditions point={job} now={NOW} />);
  expect(await screen.findByText(/^Couldn't load the forecast\. Sizeup will try again soon\./)).toBeTruthy();
  expect(screen.queryByText(/Daily API/)).toBeNull();
});

test('credit link and the fire danger link', async () => {
  respond(CALM);
  await render(<Conditions point={job} now={NOW} />);
  await screen.findByText('From E 8 km/h');
  await fireEvent.press(screen.getByText('Weather data by Open-Meteo.com'));
  await fireEvent.press(screen.getByText(/Fire Danger Rating and Total Fire Ban/));
  expect(opened).toEqual(['https://open-meteo.com/', FDR_URL]);
});

test('nothing shows when there is no point yet', async () => {
  respond(CALM);
  await render(<Conditions point={null} now={NOW} />);
  expect(screen.queryByText('Conditions')).toBeNull();
  expect(calls).toEqual([]);
});
