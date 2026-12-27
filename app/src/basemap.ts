// The offline map: the downloaded district pack that holds the point (N3), else the
// Geelong and Bellarine test area carried inside the app.
import { builtIn } from './builtIn.ts';
import type { Point } from './location.ts';
import { type District, districtOf, packFor } from './packs.ts';
import { fileOf, type Installed, installed } from './packStore.ts';
import type { Mode } from './theme.ts';
import { TOPO, TOPO_FORMAT, topoSource } from './topo.ts';

const styles: Record<Mode, object> = { night: require('../assets/map/style.json'), day: require('../assets/map/style-day.json') };
export const districts: District[] = require('../assets/districts.json').districts;

/** The map for a point: which file, and a key that changes when the file does. */
export type MapSource = { key: string; pack: Installed | null; /** No offline map holds the point: the district to download. */ missing: string | null; /** Nowhere near a Victorian district: there is no map to download. */ outside: boolean };

/** The Geelong and Bellarine test area carried inside the app: the box the files in assets/map are built for (README, Build). */
export const BUILT_IN = [144.20, -38.40, 144.75, -38.02];
export const inBox = (p: Point, [x0, y0, x1, y1]: number[]) => p.lon >= x0 && p.lon <= x1 && p.lat >= y0 && p.lat <= y1;
/** Whether the files carried in the app hold a place: in the box, and in district 7. The box's corners reach into districts 8 and 15, which the files may not cover. */
export const inBuiltIn = (p: Point) => inBox(p, BUILT_IN) && districtOf(districts, p) === '07';

/** More than about 2 km from every district: interstate, or well out to sea. A jetty or a river bank is not. */
export const outside = (p: Point) => [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]].every(([y, x]) => !districtOf(districts, { lat: p.lat + y * 0.018, lon: p.lon + x * 0.023 }));
/** After "No water data on the phone for this place.": what to do about it, if anything. */
export const whereToGet = (p: Point) => (districtOf(districts, p) ? 'Download its district in Offline maps.' : outside(p) ? 'Sizeup covers Victoria only.' : "It is just over Victoria's border or coast.");

export async function mapSource(point: Point | null): Promise<MapSource> {
  const packs = await installed();
  const pack = packFor(packs, districts, point, null);
  const d = point ? districtOf(districts, point) : null;
  const held = !point || (pack ? pack.district === d : inBuiltIn(point));
  return { key: pack ? `${pack.district}:${pack.version}` : 'built-in', pack, missing: held ? null : d, outside: !held && !d && outside(point!) };
}

type Style = { sources: Record<string, object>; layers: { id: string; type: string; source?: string; minzoom?: number; maxzoom?: number }[] };
/** The state map's closest zoom (packs/state.py). Closer in, its tiles are drawn larger, so rough. */
const STATE_ZOOM = 9;

/**
 * A district's style with the whole state under it: zoomed out, the state's tiles, which are the
 * same ones; closer in, the district's own over them. Only place names stay from the state then.
 */
export function overState(st: Style, url: string): Style {
  const [ground, ...rest] = st.layers, from = STATE_ZOOM + 1;
  const mine = rest.filter((l) => l.source === 'protomaps' && !((l.minzoom ?? 0) >= from && l.type === 'symbol'));
  const state = mine.map((l) => ({ ...l, id: `state-${l.id}`, source: 'state', ...(l.type === 'symbol' && !l.id.startsWith('places_') ? { maxzoom: Math.min(l.maxzoom ?? from, from) } : {}) }));
  const near = rest.map((l) => (l.source === 'protomaps' ? { ...l, minzoom: Math.max(l.minzoom ?? 0, from) } : l));
  return { ...st, sources: { ...st.sources, state: { ...st.sources.protomaps, url } }, layers: [ground, ...state, ...near] };
}

/** The offline map with the rest of Victoria round it, for the incidents map: CFA's feed covers the state. */
export async function stateStyle(src: MapSource, mode: Mode): Promise<object> {
  const [st, file] = await Promise.all([mapStyle(src, mode), builtIn('state.pmtiles', require('../assets/map/state.pmtiles'))]);
  return overState(st as Style, 'pmtiles://' + file.uri);
}

export async function mapStyle(src: MapSource, mode: Mode): Promise<object> {
  const p = src.pack;
  const file = p ? fileOf(p, 'basemap.pmtiles') : await builtIn('basemap.pmtiles', require('../assets/map/basemap.pmtiles'));
  const st = JSON.parse(JSON.stringify(styles[mode]).replace('PMTILES_URL', 'pmtiles://' + file.uri)) as { sources: Record<string, object> };
  if (!p || p.format >= TOPO_FORMAT) {
    const lines = p ? fileOf(p, 'topo.pmtiles') : await builtIn('topo.pmtiles', require('../assets/map/topo.pmtiles'));
    st.sources[TOPO] = topoSource('pmtiles://' + lines.uri);
  }
  return st;
}
