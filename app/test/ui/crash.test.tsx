/// <reference types="jest" />
// Crash reports on the phone (B17, D107): noted as Sizeup stops, sent at the next opening. Made-up errors only.
import { fireEvent, render, screen } from '@testing-library/react-native';
import { File, Paths } from 'expo-file-system';
import { Platform, Text } from 'react-native';
import * as fs from './fs.ts';

const mockPhone = { device: 'Pixel 8', os: '16', notes: [] as object[], broken: false };
jest.mock('expo-file-system', () => require('./fs.ts'));
jest.mock('@maplibre/maplibre-react-native', () => ({}));
jest.mock('../../modules/sizeup-crash', () => ({ takeCrashes: () => { if (mockPhone.broken) throw new Error('x'); const { device, os, notes } = mockPhone; mockPhone.notes = []; return { device, os, notes }; } }));

import { CrashNote, MOST_WAITING, noteCrash, real, REPORT_URL, sendCrashes, watchCrashes } from '../../src/crashStore.ts';
import { loadSettings } from '../../src/settings.ts';
import { SettingsScreen } from '../../src/SettingsScreen.tsx';

const NOTE = 'file:///doc/crash-app.json', WAITING = 'file:///doc/crash-waiting.json';
let sent: { url: string; body: Record<string, unknown> }[], answer: () => number;
beforeEach(() => {
  jest.replaceProperty(Platform, 'OS', 'android');
  fs.reset(); real.on = true; sent = []; answer = () => 204;
  Object.assign(mockPhone, { notes: [], broken: false });
  global.fetch = jest.fn(async (url: string, o: { body: string }) => { const status = answer(); sent.push({ url, body: JSON.parse(o.body) }); return { ok: status < 300, status }; }) as never;
});
const boom = (words = 'secret page words') => new TypeError(words);
const android = { at: Date.UTC(2027, 0, 5, 3, 20), kind: 'android', name: 'java.lang.ClassCastException', frames: ['a.B.setIconPadding B.kt:1610'] };

test('an error is noted without its words, and sent once at the next opening', async () => {
  noteCrash(boom());
  expect(fs.disk.get(NOTE)!.toString()).not.toContain('secret');
  await sendCrashes(true);
  expect(sent).toHaveLength(1);
  expect(sent[0].url).toBe(REPORT_URL);
  expect(sent[0].body).toMatchObject({ build: 'android', device: 'Pixel 8', os: '16', kind: 'app', name: 'TypeError' });
  expect(Object.keys(sent[0].body).sort()).toEqual(['app', 'at', 'build', 'device', 'frames', 'kind', 'name', 'os']);
  expect(JSON.stringify(sent)).not.toContain('secret');
  await sendCrashes(true);
  expect(sent).toHaveLength(1);
  expect(fs.disk.size).toBe(0);
});

test('a crash in Android\'s side is sent; one that is only Sizeup\'s own error passed on is not sent twice', async () => {
  mockPhone.notes = [android];
  await sendCrashes(true);
  expect(sent[0].body).toMatchObject({ kind: 'android', name: 'java.lang.ClassCastException', at: '2027-01-05T03', frames: android.frames });
  noteCrash(boom());
  mockPhone.notes = [{ ...android, name: 'com.facebook.react.common.JavascriptException' }];
  await sendCrashes(true);
  noteCrash(boom());
  mockPhone.notes = [{ ...android, kind: 'ios', name: 'RCTFatalException' }];
  await sendCrashes(true);
  expect(sent.map((s) => s.body.kind)).toEqual(['android', 'app', 'app']);
});

test('switched off, nothing is sent and what was noted is deleted', async () => {
  noteCrash(boom());
  await new File(Paths.document, 'crash-waiting.json').write('[]');
  mockPhone.notes = [android];
  await sendCrashes(false);
  await sendCrashes(true);
  expect(sent).toHaveLength(0);
  expect(fs.disk.size).toBe(0);
});

test('with no signal, or the server down, it waits; at most five wait; one the server refuses is dropped', async () => {
  answer = () => { throw new Error('no signal'); };
  for (let i = 0; i < MOST_WAITING + 3; i++) { mockPhone.notes = [{ ...android, name: `Made${i}` }]; await sendCrashes(true); }
  expect(JSON.parse(fs.disk.get(WAITING)!.toString()).map((r: { name: string }) => r.name)).toEqual(['Made3', 'Made4', 'Made5', 'Made6', 'Made7']);
  answer = () => 503;
  await sendCrashes(true);
  expect(fs.disk.has(WAITING)).toBe(true);
  sent = []; let n = 0; answer = () => (n++ ? 204 : 400);
  await sendCrashes(true);
  expect(sent.map((s) => s.body.name)).toEqual(['Made3', 'Made4', 'Made5', 'Made6', 'Made7']);
  expect(fs.disk.has(WAITING)).toBe(false);
});

test('a broken note, or a fault in the phone\'s part, never stops Sizeup or its own report', async () => {
  fs.disk.set(NOTE, Buffer.from('{'));
  await sendCrashes(true);
  expect(sent).toHaveLength(0);
  mockPhone.broken = true;
  noteCrash(boom());
  await sendCrashes(true);
  expect(sent[0].body).toMatchObject({ device: 'unknown', name: 'TypeError' });
  expect(() => { noteCrash(null); noteCrash('words'); }).not.toThrow();
});

test('only errors that close Sizeup are noted, and what Android does with them is unchanged', () => {
  const g = globalThis as unknown as { ErrorUtils: { getGlobalHandler(): (e: unknown, f?: boolean) => void; setGlobalHandler(h: unknown): void } }, was = g.ErrorUtils;
  const passed: unknown[] = [];
  let h: (e: unknown, f?: boolean) => void = (e, f) => { passed.push([e, f]); };
  g.ErrorUtils = { getGlobalHandler: () => h, setGlobalHandler: (x) => { h = x as typeof h; } };
  watchCrashes();
  const a = boom(), b = boom();
  h(a, false);
  expect(fs.disk.has(NOTE)).toBe(false);
  h(b, true);
  expect(fs.disk.has(NOTE)).toBe(true);
  expect(passed).toEqual([[a, false], [b, true]]);
  g.ErrorUtils = was;
});

test('an error while drawing a screen is noted, and still closes Sizeup as before', async () => {
  const quiet = jest.spyOn(console, 'error').mockImplementation(() => {});
  const Bad = (): never => { throw boom('drawn words'); };
  await expect((async () => { await render(<CrashNote><Bad /></CrashNote>); })()).rejects.toThrow('drawn words');
  expect(JSON.parse(fs.disk.get(NOTE)!.toString())).toMatchObject({ kind: 'app', name: 'TypeError' });
  quiet.mockRestore();
  await render(<CrashNote><Text>fine</Text></CrashNote>);
  expect(screen.getByText('fine')).toBeTruthy();
});

test('on unless switched off, with a switch in Settings', async () => {
  expect((await loadSettings()).crashReports).toBe(true);
  await new File(Paths.document, 'settings.json').write(JSON.stringify({ area: null }));
  expect((await loadSettings()).crashReports).toBe(true); // settings from before there was a switch
  await new File(Paths.document, 'settings.json').write(JSON.stringify({ crashReports: false }));
  expect((await loadSettings()).crashReports).toBe(false);
  const got: boolean[] = [];
  await render(<SettingsScreen area={null} look="night" onLook={() => {}} marker="arrow" onMarker={() => {}} onCrashReports={(x) => got.push(x)} onBack={() => {}} />);
  await fireEvent.press(screen.getByRole('switch', { name: 'Crash reports' }));
  expect(got).toEqual([false]);
});
