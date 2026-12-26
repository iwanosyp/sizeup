// CFA's incidents feed, asked for while directions run or the incidents map is open, and
// Sizeup is on the screen (D19, D21).
// One plain request for the whole state: nothing about the job, the truck or where it is is
// sent. Kept in memory only.
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Platform } from 'react-native';
import { FEED_URL, fetchIncidents, type IncidentFeed, RELAY_URL } from './incidents.ts';

export const EVERY_MS = 2 * 60_000;

/** The last feed read, and whether the last try failed (no signal, or a bad answer). */
export type IncidentsState = { feed: IncidentFeed | null; failed: boolean };

export function useIncidents(on: boolean): IncidentsState {
  const [feed, setFeed] = useState<IncidentFeed | null>(null);
  const [failed, setFailed] = useState(false);
  const [awake, setAwake] = useState(AppState.currentState !== 'background');
  const live = useRef(true);
  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => { if (s === 'active') setAwake(true); else if (s === 'background') setAwake(false); });
    return () => { live.current = false; sub.remove(); };
  }, []);
  const get = useCallback(async () => {
    const f = await fetchIncidents(fetch, 10_000, Date.now, Platform.OS === 'web' ? RELAY_URL : FEED_URL);
    if (!live.current) return;
    if (f) setFeed(f);
    setFailed(!f);
  }, []);
  useEffect(() => {
    if (!on || !awake) return;
    get();
    const t = setInterval(get, EVERY_MS);
    return () => clearInterval(t);
  }, [on, awake, get]);
  return { feed, failed };
}
