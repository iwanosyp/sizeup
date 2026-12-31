/// <reference types="jest" />
// The quieter deployment map (D75): the wind as a dot, the notices about missing data tucked
// behind it once they have shown, both on one card from a tap; fire danger as a chip in the header.
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { View } from 'react-native';
import { forgetToasts, TOAST_MS } from '../../src/Toast.tsx';
import { justClosed, touched } from '../../src/anyTap.ts';
import { forgetMessages } from '../../src/useMessages.ts';
import { NO_WIND, WindDot } from '../../src/WindDot.tsx';
import { RISE_MS, useDangerChip } from '../../src/FireDangerLine.tsx';
import { readWarnings } from '../../src/warnings.ts';
import type { Forecast } from '../../src/weather.ts';

const later = async (ms: number) => { await act(async () => { await jest.advanceTimersByTimeAsync(ms); }); };
beforeEach(() => { jest.useFakeTimers(); forgetToasts(); });
afterEach(() => jest.useRealTimers());

const T0 = Date.parse('2027-01-10T01:00:00Z');
const hour = (h: number, dir: number, speed: number) => ({ t: T0 + h * 3600_000, speed, gust: speed * 2, dir, temp: 33, rh: 34 });
const fc = (speed: number, change = false): Forecast => ({
  area: { lat: -38.1, lon: 144.1 }, fetchedAt: T0 - 8 * 60_000, now: hour(0, 0, speed),
  hours: [hour(0, 0, speed), hour(1, 0, speed), ...(change ? [hour(2, 290, 39), hour(3, 290, 39)] : [hour(2, 0, speed), hour(3, 0, speed)])],
});

test('the wind is a dot with its speed; a tap opens the card with the wind in full, and the arrow folds it', async () => {
  await render(<WindDot f={fc(32, true)} busy={false} now={T0} notes={[]} />);
  expect(screen.getByLabelText(/^Wind from N, 32 kilometres an hour, gusts 64\. A change is forecast\. Open$/)).toBeTruthy();
  expect(screen.queryByText('gusts 64')).toBeNull();
  await fireEvent.press(screen.getByTestId('wind-dot'));
  expect(screen.getByText('gusts 64')).toBeTruthy();
  expect(screen.getByText(/^WNW 39, \d\d:\d\d to /)).toBeTruthy();
  expect(screen.queryByText('Not shown on this map')).toBeNull();
  await fireEvent.press(screen.getByTestId('wind-fold'));
  expect(screen.getByTestId('wind-dot')).toBeTruthy();
});

test('D115: opened by hand, the wind goes with the next tap anywhere, and that tap is not also one on the map; a tap on the card is its own', async () => {
  await render(<WindDot f={fc(32, true)} busy={false} now={T0} notes={[]} />);
  await fireEvent.press(screen.getByTestId('wind-dot'));
  expect(justClosed()).toBe(false);
  touched(); screen.getByTestId('wind-card').props.onStartShouldSetResponderCapture(); await later(1); // a finger down on the card: nothing yet
  expect(screen.getByTestId('wind-card')).toBeTruthy();
  touched(); await later(1); // on the map
  expect(screen.queryByTestId('wind-card')).toBeNull();
  expect(justClosed()).toBe(true);
  await later(1000);
  expect(justClosed()).toBe(false);
  await fireEvent.press(screen.getByTestId('wind-dot'));
  await fireEvent.press(screen.getByTestId('wind-card-in')); // the words on the card
  expect(screen.queryByTestId('wind-card')).toBeNull();
});

test('D115: the X on the wind change folds it into the dot; the X on a notice puts it in the circle', async () => {
  forgetMessages();
  await render(<WindDot f={fc(32, true)} busy={false} now={T0} notes={['Road closures not loaded']} />);
  expect(screen.getByText(/^Wind change to /)).toBeTruthy();
  await fireEvent.press(screen.getByLabelText('Close. Wind change'));
  expect(screen.queryByText(/^Wind change to /)).toBeNull();
  expect(screen.queryByTestId('notice-dot')).toBeNull();
  await fireEvent.press(screen.getByLabelText('Close. Road closures not loaded'));
  expect(screen.queryByText('Road closures not loaded')).toBeNull();
  expect(screen.getByTestId('notice-dot')).toBeTruthy();
});

test('notices show as toasts, then go into the circle behind the wind; a tap on either opens both', async () => {
  await render(<WindDot f={fc(45)} busy={false} now={T0} notes={['Road closures not loaded']} />);
  expect(screen.getByText('Road closures not loaded')).toBeTruthy(); // the toast
  expect(screen.queryByTestId('notice-dot')).toBeNull();
  await later(TOAST_MS + 10);
  expect(screen.queryByText('Road closures not loaded')).toBeNull();
  expect(screen.getByLabelText('1 notice: Road closures not loaded. Open')).toBeTruthy();
  await fireEvent.press(screen.getByTestId('notice-dot'));
  expect(screen.getByText('Not shown on this map')).toBeTruthy();
  expect(screen.getByText('Road closures not loaded')).toBeTruthy();
  expect(screen.getByText('gusts 90')).toBeTruthy();
});

test('with no forecast, the circle stands alone and says so with the rest', async () => {
  await render(<WindDot f={null} busy={false} now={T0} notes={['Road closures not loaded']} />);
  await later(TOAST_MS + 10);
  expect(screen.queryByTestId('wind-dot')).toBeNull();
  await fireEvent.press(screen.getByLabelText(`2 notices: ${NO_WIND}. Road closures not loaded. Open`));
  expect(screen.getByText(NO_WIND)).toBeTruthy();
});

test('a notice that stops applying leaves the circle', async () => {
  const r = await render(<WindDot f={fc(20)} busy={false} now={T0} notes={['Road closures not loaded']} />);
  await later(TOAST_MS + 10);
  expect(screen.getByTestId('notice-dot')).toBeTruthy();
  await r.rerender(<WindDot f={fc(20)} busy={false} now={T0} notes={[]} />);
  await later(10);
  expect(screen.queryByTestId('notice-dot')).toBeNull();
});

const midnight = (n: number) => new Date(new Date(T0).setHours(24 * n, 0, 0, 0)).toISOString();
const feed = (r: string, ban: boolean) => readWarnings({ features: [], properties: { lastUpdated: new Date(T0).toISOString(), conditions: { forecasts: [{ date: midnight(0), fdr: { Central: r }, tfb: { Central: ban ? 'YES - TOTAL FIRE BAN IN FORCE' : 'NO - RESTRICTIONS MAY APPLY' } }] } } }, T0);
function Head({ r, ban }: { r: string; ban: boolean }) {
  const d = useDangerChip(feed(r, ban), { lat: -38.15, lon: 144.36 }, T0); // Geelong: Central
  return <View>{d.chip}{d.line}</View>;
}

test('fire danger is a chip in the header; a tap gives the full line, and a higher rating or a new ban opens it for a while', async () => {
  const r = await render(<Head r="HIGH" ban={false} />);
  expect(screen.getByLabelText('Fire danger today: HIGH. Open')).toBeTruthy();
  expect(screen.queryByTestId('fire-danger')).toBeNull();
  await fireEvent.press(screen.getByTestId('fire-danger-chip'));
  expect(screen.getByTestId('fire-danger')).toBeTruthy();
  await fireEvent.press(screen.getByTestId('fire-danger-chip'));
  expect(screen.queryByTestId('fire-danger')).toBeNull();
  await r.rerender(<Head r="EXTREME" ban />);
  await later(10);
  expect(screen.getByText('TFB')).toBeTruthy();
  expect(screen.getByText('Fire danger today: EXTREME · Total Fire Ban')).toBeTruthy();
  await later(RISE_MS + 10);
  expect(screen.queryByTestId('fire-danger')).toBeNull();
});

test('a notice put away with its own button says it once on the card', async () => {
  const { Text } = require('react-native');
  await render(<WindDot f={fc(20)} busy={false} now={T0} notes={['No offline map here. Download District 15.']} extra={<Text>Download District 15</Text>} extraNote="No offline map here. Download District 15." />);
  await later(TOAST_MS + 10);
  await fireEvent.press(screen.getByTestId('notice-dot'));
  expect(screen.queryByText('No offline map here. Download District 15.')).toBeNull();
  expect(screen.getByText('Download District 15')).toBeTruthy();
});
