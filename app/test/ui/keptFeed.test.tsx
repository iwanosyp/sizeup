/// <reference types="jest" />
// Speed plan step 8, P18 (D103): CFA's incidents and the satellite hotspots are read once for every
// screen, and the last read is kept on the phone for 24 hours. Made-up feeds only.
import { act, renderHook, waitFor } from '@testing-library/react-native';
import * as fs from './fs.ts';

jest.mock('expo-file-system', () => require('./fs.ts'));

import { resetHotspots, useHotspots } from '../../src/hotspotsStore.ts';
import { resetIncidents, useIncidents } from '../../src/incidentsStore.ts';
import type { IncidentFeed } from '../../src/incidents.ts';

const feed = (fetched: number, id = 'a'): IncidentFeed => ({ fetched, items: [{ id, type: 'GRASS', status: 'Going', size: 'SMALL', lat: -38.18, lon: 144.56, updated: fetched }] });
const FILE = 'file:///doc/incidents.json';

beforeEach(() => { fs.disk.clear(); });

test('two screens open at once share one read, and it is saved', async () => {
  let reads = 0;
  resetIncidents(async () => { reads++; return feed(Date.now()); });
  const a = await renderHook(() => useIncidents(true));
  const b = await renderHook(() => useIncidents(true));
  await waitFor(() => expect(a.result.current.feed?.items[0].id).toBe('a'));
  expect(b.result.current.feed?.items[0].id).toBe('a');
  expect(reads).toBe(1);
  expect(JSON.parse(fs.disk.get(FILE)!.toString()).items[0].id).toBe('a');
  await a.unmount(); await b.unmount();
});

test('opening Sizeup shows the kept read at once, then the fresh one', async () => {
  const kept = feed(Date.now() - 3600_000, 'kept');
  fs.disk.set(FILE, Buffer.from(JSON.stringify(kept)));
  let answer: (f: IncidentFeed) => void = () => {};
  resetIncidents(() => new Promise((ok) => { answer = ok; }));
  const { result, unmount } = await renderHook(() => useIncidents(true));
  await waitFor(() => expect(result.current.feed?.items[0].id).toBe('kept'));
  expect(result.current.feed?.fetched).toBe(kept.fetched); // with its own read time, so it says it is old
  answer(feed(Date.now(), 'fresh'));
  await waitFor(() => expect(result.current.feed?.items[0].id).toBe('fresh'));
  await unmount();
});

test('a read over 24 hours old counts as none', async () => {
  fs.disk.set(FILE, Buffer.from(JSON.stringify(feed(Date.now() - 25 * 3600_000, 'stale'))));
  resetIncidents(async () => null);
  const { result, unmount } = await renderHook(() => useIncidents(true));
  await waitFor(() => expect(result.current.failed).toBe(true));
  expect(result.current.feed).toBeNull();
  await unmount();
});

test('off: nothing, though another screen has read it', async () => {
  resetIncidents(async () => feed(Date.now()));
  const on = await renderHook(() => useIncidents(true));
  const off = await renderHook(() => useIncidents(false));
  await waitFor(() => expect(on.result.current.feed).not.toBeNull());
  expect(off.result.current.feed).toBeNull();
  await on.unmount(); await off.unmount();
});

test('hotspots are kept the same way', async () => {
  resetHotspots(async () => ({ items: [], fetched: Date.now(), newest: Date.now() }));
  const { result, unmount } = await renderHook(() => useHotspots(true));
  await waitFor(() => expect(result.current.feed).not.toBeNull());
  expect(fs.disk.has('file:///doc/hotspots.json')).toBe(true);
  await unmount();
});

test('a read goes at 24 hours though Sizeup stays open with no signal (X15)', async () => {
  jest.useFakeTimers();
  try {
    let reads = 0;
    resetIncidents(async () => (reads++ ? null : feed(Date.now())));
    const { result, unmount } = await renderHook(() => useIncidents(true));
    await act(async () => { await jest.advanceTimersByTimeAsync(10); });
    expect(result.current.feed).not.toBeNull();
    jest.setSystemTime(Date.now() + 23 * 3600_000);
    await act(async () => { await jest.advanceTimersByTimeAsync(2 * 60_000); });
    expect(result.current.feed).not.toBeNull();
    jest.setSystemTime(Date.now() + 3600_000);
    await act(async () => { await jest.advanceTimersByTimeAsync(2 * 60_000); });
    expect(result.current).toEqual({ feed: null, failed: true });
    await unmount();
  } finally { jest.useRealTimers(); }
});
