// VicEmergency's warnings for every screen at once (`docs/warnings-spec.md` (not in the public copy)): read every 2 minutes
// while Sizeup is on the screen and something that shows them is open (a job, a deployment, the
// map, the address screen: D71), the same awake rule as incidentsStore.ts. One whole-state
// request; nothing about the job is sent. The last read is kept on the phone for 24 hours (D72),
// so opening Sizeup with no signal still shows it, with its read time. Every 15 minutes the larger
// file, which also carries DEECA's mapped burn areas (fireDanger.ts), is read after the smaller one. Only the fields
// warnings.ts reads are in that file: public information, and never the feed's contact field.
import { File, Paths } from 'expo-file-system';
import { useEffect, useSyncExternalStore } from 'react';
import { AppState } from 'react-native';
import { fetchWarnings, forDisk, fromDisk, KEEP_MS, readAt, type WarningFeed } from './warnings.ts';

export const EVERY_MS = 2 * 60_000;
/** The larger file, with DEECA's burn areas, is read after the smaller one this often. */
export const AREAS_MS = 15 * 60_000;
export const FILE = 'warnings.json';

export type WarningsState = {
  feed: WarningFeed | null;
  /** The first read since the app opened hasn't answered yet. */
  reading: boolean;
  /** The last try failed: no signal, or a bad answer. */
  failed: boolean;
};

let state: WarningsState = { feed: null, reading: false, failed: false };
const subs = new Set<() => void>();
const set = (s: Partial<WarningsState>) => { state = { ...state, ...s }; for (const f of subs) f(); };

let users = 0, timer: ReturnType<typeof setInterval> | null = null, loaded = false, asking: Promise<void> | null = null;
let awake = AppState.currentState !== 'background';
let fetcher: typeof fetch = (...a) => fetch(...a);

const file = () => new File(Paths.document, FILE);

async function load() {
  if (loaded) return;
  loaded = true;
  try {
    const f = file();
    const kept = f.exists ? fromDisk(await f.text(), Date.now()) : null;
    if (kept && !state.feed) set({ feed: kept });
  } catch { /* a broken file: as if none */ }
}

function read(): Promise<void> {
  // Past 24 hours it goes, though Sizeup stayed open (X15). The burn areas have a time of their own.
  if (state.feed && Date.now() - readAt(state.feed) > KEEP_MS) set({ feed: null });
  if (asking) return asking;
  if (!state.feed) set({ reading: true });
  asking = (async () => {
    await load();
    const was = state.feed;
    const due = !was?.areasFetched || Date.now() - was.areasFetched >= AREAS_MS;
    const keep = async (f: WarningFeed) => {
      set({ feed: f, failed: false, reading: false });
      try { const k = file(); if (k.exists) k.delete(); await k.write(forDisk(f)); } catch { /* the read still shows */ }
    };
    // The smaller file first, so the warnings come in quickly (speed plan step 8, P19), with the
    // last burn areas kept on it. Then, when they are due, the larger file with DEECA's burn areas.
    let f = await fetchWarnings(fetcher);
    if (f && was?.areas && Date.now() - (was.areasFetched ?? 0) <= KEEP_MS) f = { ...f, areas: was.areas, areasFetched: was.areasFetched, deeca: was.deeca ?? null };
    if (f) await keep(f);
    const big = due ? await fetchWarnings(fetcher, 20_000, Date.now, true) : null;
    if (big) await keep(big);
    if (!f && !big) set({ failed: true, reading: false });
  })().finally(() => { asking = null; });
  return asking;
}

function run() {
  const want = users > 0 && awake;
  if (want && !timer) { read(); timer = setInterval(read, EVERY_MS); }
  if (!want && timer) { clearInterval(timer); timer = null; }
}

AppState.addEventListener?.('change', (s) => {
  if (s === 'active') awake = true; else if (s === 'background') awake = false;
  run();
});

const subscribe = (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; };
const snapshot = () => state;

/** The warnings, read while `on` and Sizeup is on the screen. Every screen shares one read. */
export function useWarnings(on: boolean): WarningsState {
  useEffect(() => {
    if (!on) return;
    users++;
    load();
    run();
    return () => { users--; run(); };
  }, [on]);
  return useSyncExternalStore(subscribe, snapshot, snapshot);
}

/** For tests: start again, with this fetch. */
export function resetWarnings(f: typeof fetch = (...a) => fetch(...a)) {
  if (timer) clearInterval(timer);
  timer = null; users = 0; loaded = false; asking = null; fetcher = f; awake = true;
  state = { feed: null, reading: false, failed: false };
}
