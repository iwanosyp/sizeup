// CFA's incidents feed, asked for while directions run or the incidents map is open, and
// Sizeup is on the screen (D19, D21). One plain request for the whole state: nothing about the
// job, the truck or where it is is sent. One read for every screen, and the last one kept on the
// phone for 24 hours (D103, keptFeed.ts), with only the fields incidents.ts reads.
import { Platform } from 'react-native';
import { FEED_URL, fetchIncidents, type IncidentFeed, RELAY_URL } from './incidents.ts';
import { type FeedState, keptFeed } from './keptFeed.ts';

export const EVERY_MS = 2 * 60_000;
export const FILE = 'incidents.json';

/** The last feed read, and whether the last try failed (no signal, or a bad answer). */
export type IncidentsState = FeedState<IncidentFeed>;

const read = () => fetchIncidents(fetch, 10_000, Date.now, Platform.OS === 'web' ? RELAY_URL : FEED_URL);
const store = keptFeed<IncidentFeed>(FILE, EVERY_MS, read);
const OFF: IncidentsState = { feed: null, failed: false };

/** The incidents, read while `on` and Sizeup is on the screen. Every screen shares one read. */
export function useIncidents(on: boolean): IncidentsState {
  const s = store.use(on);
  return on ? s : OFF;
}

/** For tests: start again, with this read. */
export const resetIncidents = (get?: () => Promise<IncidentFeed | null>) => store.reset(get);
