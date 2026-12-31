// One read of a whole-state public feed for every screen at once, kept on the phone for 24 hours
// (D103, as warnings are, D72): CFA's incidents and DEA's satellite hotspots. Read while Sizeup is
// on the screen and something that shows it is open, every `every` ms. Opening a job or Map shows
// the last read at once, with its read time, while a fresh one comes in. A read past its use says
// so where it shows (FEED_STALE_MS, READ_STALE_MS). Only the fields Sizeup reads are in the file:
// public information.
import { File, Paths } from 'expo-file-system';
import { useEffect, useSyncExternalStore } from 'react';
import { AppState } from 'react-native';

export const KEEP_MS = 24 * 3600_000;

export type FeedState<F> = { feed: F | null; failed: boolean };

export type KeptFeed<F> = {
  use(on: boolean): FeedState<F>;
  /** For tests: start again, with this read. */
  reset(get?: () => Promise<F | null>): void;
};

export function keptFeed<F extends { items: unknown[]; fetched: number }>(name: string, every: number, read: () => Promise<F | null>): KeptFeed<F> {
  let state: FeedState<F> = { feed: null, failed: false };
  const subs = new Set<() => void>();
  const set = (s: Partial<FeedState<F>>) => { state = { ...state, ...s }; for (const f of subs) f(); };
  let users = 0, timer: ReturnType<typeof setInterval> | null = null, loaded = false, asking: Promise<void> | null = null;
  let awake = AppState.currentState !== 'background', get = read;
  const file = () => new File(Paths.document, name);

  /** Past 24 hours it goes, though Sizeup stayed open (X15). */
  const drop = () => { if (state.feed && Date.now() - state.feed.fetched > KEEP_MS) set({ feed: null }); };
  async function load() {
    if (loaded) return;
    loaded = true;
    try {
      const f = file();
      if (!f.exists) return;
      const kept = JSON.parse(await f.text()) as F;
      const fits = Array.isArray(kept?.items) && typeof kept.fetched === 'number' && Date.now() - kept.fetched <= KEEP_MS;
      if (fits && !state.feed) set({ feed: kept });
    } catch { /* a broken file: as if none */ }
  }
  function ask(): Promise<void> {
    drop();
    if (asking) return asking;
    asking = (async () => {
      await load();
      const f = await get().catch(() => null);
      if (!f) { set({ failed: true }); return; }
      set({ feed: f, failed: false });
      try { const k = file(); if (k.exists) k.delete(); await k.write(JSON.stringify(f)); } catch { /* the read still shows */ }
    })().finally(() => { asking = null; });
    return asking;
  }
  function run() {
    const want = users > 0 && awake;
    if (want && !timer) { ask(); timer = setInterval(ask, every); }
    if (!want && timer) { clearInterval(timer); timer = null; }
  }
  AppState.addEventListener?.('change', (s) => {
    if (s === 'active') awake = true; else if (s === 'background') awake = false;
    run();
  });
  const subscribe = (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; };
  const snapshot = () => state;
  return {
    use(on) {
      useEffect(() => {
        if (!on) return;
        users++;
        load();
        run();
        return () => { users--; run(); };
      }, [on]);
      return useSyncExternalStore(subscribe, snapshot, snapshot);
    },
    reset(g = read) {
      if (timer) clearInterval(timer);
      timer = null; users = 0; loaded = false; asking = null; get = g; awake = true;
      state = { feed: null, failed: false };
    },
  };
}
