// The member's own settings, kept on this phone only.
import { File, Paths } from 'expo-file-system';
import type { Look } from './theme.ts';
import { inVictoria, type Point } from './location.ts';
import { checkTruck, type Truck } from './truck.ts';

/** What marks the truck on the maps. */
export type Marker = 'arrow' | 'dot';

/** The directions map: tilted and turning with the truck, or flat and north up (D21). */
export type View = 'ahead' | 'overhead';

export type Settings = {
  /** The locality the member's brigade covers, for "nearest your area first". */
  area: string | null;
  /** The member's station (D54): offered as a start when the phone gives no position (D113), and what their area comes from. */
  station: { name: string; point: Point } | null;
  /** The version of the first-launch notice last read. */
  notice: number;
  /** The version of the setup steps last seen (F4): truck, station, maps. */
  setup: number;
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
  /** Vicmap's aerial photo on every map (N26). Off unless turned on: map requests leave the phone while it is on (D85). */
  satellite: boolean;
  /** Its first-time line has been shown. */
  satelliteTold: boolean;
  /** Send a crash report when Sizeup closes by itself (B17). On unless switched off (D107). */
  crashReports: boolean;
  /** Opt-in push alerts for new CFA incidents in the response area (B40, D125). Off by default. */
  incidentAlerts: boolean;
  /** The truck, for limits it can't use (D18), or null: then every limit is only flagged. */
  truck: Truck | null;
};

/** Bump to show the setup steps again, to everyone who has not seen this version. */
export const SETUP = 1;

/** Bump when the notice's wording changes enough to show again. */
// 2: location, for directions. 3: the first-launch disclaimer, with the map's small print (D23). 4: location also orders the address list (D29).
// 5: location on a deployment, and the forecast's rounded area (N17, D28, D30).
// 6: a mark's place is kept until you delete it, not until the deployment ends (N24, D51).
// 7: "unofficial" and "not a warning service" dropped; it says warnings aren't shown yet (D68).
// 8: it shows VicEmergency's warnings, which can be late or missing (`docs/warnings-spec.md` (not in the public copy)).
// 9: location also shows where you are on Map, and Map asks for the forecast there (N29, W1).
// 10: how a pager message gets in, the check of what was last copied, how long it is kept, and what goes to Google. And crash reports (B17), before 10 went out.
export const NOTICE = 10;
export const DEFAULTS: Settings = { area: null, station: null, notice: 0, setup: 0, look: 'night', marker: 'arrow', view: 'ahead', sound: true, arrows: true, contours: false, satellite: false, satelliteTold: false, crashReports: true, incidentAlerts: false, truck: null };
const checkStation = (s: Settings['station']) => (s && typeof s.name === 'string' && Number.isFinite(s.point?.lat) && Number.isFinite(s.point?.lon) && inVictoria(s.point) ? { name: s.name, point: { lat: s.point.lat, lon: s.point.lon } } : null);
const file = () => new File(Paths.document, 'settings.json');

export async function loadSettings(): Promise<Settings> {
  try {
    const f = file();
    if (f.exists) {
      // Older builds kept Go and Topo, since taken out (D21): they are dropped here.
      const { go: _go, topo: _topo, ...st } = { ...DEFAULTS, ...JSON.parse(await f.text()) } as Settings & { go?: unknown; topo?: unknown };
      // Early test builds could keep a fire truck, since taken out (D17).
      return { ...st, station: checkStation(st.station), marker: st.marker === 'dot' ? 'dot' : 'arrow', view: st.view === 'overhead' ? 'overhead' : 'ahead', arrows: st.arrows !== false, contours: st.contours === true, satellite: st.satellite === true, satelliteTold: st.satelliteTold === true, crashReports: st.crashReports !== false, incidentAlerts: st.incidentAlerts === true, truck: checkTruck(st.truck) };
    }
  } catch { /* a broken file: start again */ }
  return { ...DEFAULTS };
}

export async function saveSettings(s: Settings): Promise<void> {
  await file().write(JSON.stringify(s));
}
