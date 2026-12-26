// The member's own settings, kept on this phone only.
import { File, Paths } from 'expo-file-system';
import type { Look } from './theme.ts';
import { checkTruck, type Truck } from './truck.ts';

/** What marks the truck on the maps. */
export type Marker = 'arrow' | 'dot';

/** The directions map: tilted and turning with the truck, or flat and north up (D21). */
export type View = 'ahead' | 'overhead';

export type Settings = {
  /** The locality the member's brigade covers, for "nearest your area first". */
  area: string | null;
  /** The version of the "unofficial, not a warning service" notice last read. */
  notice: number;
  /** Night, day, or the same as the phone. */
  look: Look;
  marker: Marker;
  view: View;
  /** Turns are spoken. */
  sound: boolean;
  /** Wind streaks on the maps (D21). The wind box always shows. */
  arrows: boolean;
  /** Topo: contours and tracks on the maps (D36). Off unless turned on. Not called topo: older builds kept one (D21). */
  contours: boolean;
  /** The truck, for limits it can't use (D18), or null: then every limit is only flagged. */
  truck: Truck | null;
};

/** Bump when the notice's wording changes enough to show again. */
export const NOTICE = 4; // 2: location, for directions. 3: the first-launch disclaimer, with the map's small print (D23). 4: location also orders the address list (D29)
export const DEFAULTS: Settings = { area: null, notice: 0, look: 'night', marker: 'arrow', view: 'ahead', sound: true, arrows: true, contours: false, truck: null };
const file = () => new File(Paths.document, 'settings.json');

export async function loadSettings(): Promise<Settings> {
  try {
    const f = file();
    if (f.exists) {
      // Older builds kept Go and Topo, since taken out (D21): they are dropped here.
      const { go: _go, topo: _topo, ...st } = { ...DEFAULTS, ...JSON.parse(await f.text()) } as Settings & { go?: unknown; topo?: unknown };
      // Early test builds could keep a fire truck, since taken out (D17).
      return { ...st, marker: st.marker === 'dot' ? 'dot' : 'arrow', view: st.view === 'overhead' ? 'overhead' : 'ahead', arrows: st.arrows !== false, contours: st.contours === true, truck: checkTruck(st.truck) };
    }
  } catch { /* a broken file: start again */ }
  return { ...DEFAULTS };
}

export async function saveSettings(s: Settings): Promise<void> {
  await file().write(JSON.stringify(s));
}
