/// <reference types="jest" />
// Speed plan step 8, P19: the small warnings file is read first, so the warnings come in quickly,
// and the larger one with the burn areas after it. Made-up feeds only.
import { act, renderHook, waitFor } from '@testing-library/react-native';
import * as fs from './fs.ts';

jest.mock('expo-file-system', () => require('./fs.ts'));

import { OSOM_URL, WARNINGS_URL } from '../../src/warnings.ts';
import { resetWarnings, useWarnings } from '../../src/warningsStore.ts';

const empty = { type: 'FeatureCollection', properties: { lastUpdated: new Date().toISOString() }, features: [] };
const answer = (body: unknown) => ({ ok: true, json: async () => body }) as unknown as Response;

beforeEach(() => { fs.disk.clear(); });

test('the small file shows while the large one is still coming', async () => {
  const asked: string[] = [];
  let big: (r: Response) => void = () => {};
  resetWarnings((async (url: string) => {
    asked.push(url);
    return url === OSOM_URL ? new Promise<Response>((ok) => { big = ok; }) : answer(empty);
  }) as unknown as typeof fetch);
  const { result, unmount } = await renderHook(() => useWarnings(true));
  await waitFor(() => expect(result.current.feed).not.toBeNull());
  expect(asked).toEqual([WARNINGS_URL, OSOM_URL]);
  expect(result.current.feed?.areasFetched ?? null).toBeNull(); // no burn areas yet
  big(answer(empty));
  await waitFor(() => expect(result.current.feed?.areasFetched).toBeTruthy());
  await unmount();
});

test('the large file failing still leaves the warnings', async () => {
  resetWarnings((async (url: string) => (url === OSOM_URL ? { ok: false } : answer(empty))) as unknown as typeof fetch);
  const { result, unmount } = await renderHook(() => useWarnings(true));
  await waitFor(() => expect(result.current.feed).not.toBeNull());
  await waitFor(() => expect(result.current.reading).toBe(false));
  expect(result.current.failed).toBe(false);
  await unmount();
});

test('both failing says so', async () => {
  resetWarnings((async () => ({ ok: false })) as unknown as typeof fetch);
  const { result, unmount } = await renderHook(() => useWarnings(true));
  await waitFor(() => expect(result.current.failed).toBe(true));
  expect(result.current.feed).toBeNull();
  await unmount();
});

test('warnings go at 24 hours though Sizeup stays open with no signal (X15)', async () => {
  jest.useFakeTimers();
  try {
    let ok = true;
    resetWarnings((async () => (ok ? answer({ ...empty, properties: { lastUpdated: new Date().toISOString() } }) : { ok: false })) as unknown as typeof fetch);
    const { result, unmount } = await renderHook(() => useWarnings(true));
    await act(async () => { await jest.advanceTimersByTimeAsync(10); });
    expect(result.current.feed).not.toBeNull();
    ok = false;
    jest.setSystemTime(Date.now() + 23 * 3600_000);
    await act(async () => { await jest.advanceTimersByTimeAsync(2 * 60_000); });
    expect(result.current.feed).not.toBeNull();
    jest.setSystemTime(Date.now() + 3600_000);
    await act(async () => { await jest.advanceTimersByTimeAsync(2 * 60_000); });
    expect(result.current.feed).toBeNull();
    expect(result.current.failed).toBe(true);
    await unmount();
  } finally { jest.useRealTimers(); }
});
