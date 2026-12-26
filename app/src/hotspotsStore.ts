// DEA Hotspots, read when a job opens and every 10 minutes while one is open and Sizeup is on
// the screen (docs/hotspots.md). Kept in memory only.
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { fetchHotspots, type HotspotFeed } from './hotspots.ts';

export const EVERY_MS = 10 * 60_000;

export function useHotspots(on: boolean): HotspotFeed | null {
  const [feed, setFeed] = useState<HotspotFeed | null>(null);
  const [awake, setAwake] = useState(AppState.currentState !== 'background');
  const live = useRef(true);
  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => { if (s === 'active') setAwake(true); else if (s === 'background') setAwake(false); });
    return () => { live.current = false; sub.remove(); };
  }, []);
  const get = useCallback(async () => { const f = await fetchHotspots().catch(() => null); if (f && live.current) setFeed(f); }, []);
  useEffect(() => {
    if (!on || !awake) return;
    get();
    const t = setInterval(get, EVERY_MS);
    return () => clearInterval(t);
  }, [on, awake, get]);
  return feed;
}
