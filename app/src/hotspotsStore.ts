// DEA Hotspots, read while a job, a deployment or Map is open and Sizeup is on the screen, every
// 10 minutes (docs/hotspots.md). One read for every screen, and the last one kept on the phone for
// 24 hours (D103, keptFeed.ts), with only the fields hotspots.ts reads.
import { fetchHotspots, type HotspotFeed } from './hotspots.ts';
import { type FeedState, keptFeed } from './keptFeed.ts';

export const EVERY_MS = 10 * 60_000;
export const FILE = 'hotspots.json';

/** The last feed read, and whether the last try failed. */
export type HotspotsState = FeedState<HotspotFeed>;

const store = keptFeed<HotspotFeed>(FILE, EVERY_MS, () => fetchHotspots());
const OFF: HotspotsState = { feed: null, failed: false };

/** The hotspots, read while `on` and Sizeup is on the screen. Every screen shares one read. */
export function useHotspots(on: boolean): HotspotsState {
  const s = store.use(on);
  return on ? s : OFF;
}

/** For tests: start again, with this read. */
export const resetHotspots = (get?: () => Promise<HotspotFeed | null>) => store.reset(get);
