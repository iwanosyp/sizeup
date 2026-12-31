// The offline map: the downloaded district pack that holds the point (N3), else the
// state map carried inside the app (D119).
import { Platform } from 'react-native';
import { builtIn, piecesOf } from './builtIn.ts';
import type { Point } from './location.ts';
import { type District, districtNear, districtOf, holderFor, nameAreas, packFor } from './packs.ts';
import { fetchManifest, fileOf, hostOf, type Installed, installed, loadState } from './packStore.ts';
import { type Photo, photoPlace, UNDER_ROADS, withPhoto } from './satellite.ts';
import type { Mode } from './theme.ts';
import { TOPO, TOPO_FORMAT, topoSource } from './topo.ts';

const styles: Record<Mode, object> = { night: require('../assets/map/style.json'), day: require('../assets/map/style-day.json') };
export const districts: District[] = require('../assets/districts.json').districts;
nameAreas(districts);

/** The map for a point: which file, and a key that changes when the file does. */
export type MapSource = { key: string; pack: Installed | null; /** No offline map holds the point: the district to download. */ missing: string | null; /** Nowhere near a Victorian district: there is no map to download. */ outside: boolean };

export const inBox = (p: Point, [x0, y0, x1, y1]: number[]) => p.lon >= x0 && p.lon <= x1 && p.lat >= y0 && p.lat <= y1;

/** More than about 2 km from every district: interstate, or well out to sea. A jetty or a river bank is not. */
export const outside = (p: Point) => [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]].every(([y, x]) => !districtOf(districts, { lat: p.lat + y * 0.018, lon: p.lon + x * 0.023 }));
/**
 * Whether any district shows in a box [west, south, east, north]: a 9 x 9 grid of points over it
 * (F41). With the middle of the map over the bay or the sea, the coast round it still counts, so
 * the map doesn't say "outside Victoria" over Port Phillip.
 */
export function landIn([x0, y0, x1, y1]: number[]): boolean {
  for (let i = 0; i <= 8; i++) for (let j = 0; j <= 8; j++) {
    if (districtOf(districts, { lat: y0 + ((y1 - y0) * i) / 8, lon: x0 + ((x1 - x0) * j) / 8 })) return true;
  }
  return false;
}
/**
 * Water with Victoria round it on at least three sides within about 50 km: Port Phillip, Western
 * Port, the Gippsland Lakes. Close in over the middle of the bay, no district is on the screen,
 * but it is not outside Victoria (F41). Open sea south of the coast has land only to the north.
 */
export function enclosed(p: Point): boolean {
  const sides = [[1, 0], [-1, 0], [0, 1], [0, -1]].filter(([y, x]) => {
    for (let k = 1; k <= 25; k++) if (districtOf(districts, { lat: p.lat + y * k * 0.018, lon: p.lon + x * k * 0.023 })) return true;
    return false;
  });
  return sides.length >= 3;
}
/** Victoria on the screen, or the map over its bays: never "outside Victoria" then. */
export const victoriaHere = (p: Point, box: number[]) => landIn(box) || enclosed(p);
/** After "No water data on the phone for this place.": what to do about it, if anything. */
export const whereToGet = (p: Point) => (districtOf(districts, p) ? 'Download its district in Offline maps.' : outside(p) ? 'Sizeup covers Victoria only.' : "It is just over Victoria's border or coast.");

export async function mapSource(point: Point | null): Promise<MapSource> {
  const packs = await installed();
  const pack = point ? holderFor(packs, districts, point) : packFor(packs, districts, null, null);
  const d = point ? districtOf(districts, point) : null;
  const held = !point || !!pack;
  // A point no district on the phone holds has a key of its own, so its map is never taken for another's.
  const key = pack ? `${pack.district}:${pack.version}` : held ? 'none' : d ? `missing:${d}` : 'outside';
  return { key, pack, missing: held ? null : d, outside: !held && !d && outside(point!) };
}

type Style = { sources: Record<string, object>; layers: { id: string; type: string; source?: string; minzoom?: number; maxzoom?: number }[] };
/** The state map's closest zoom (packs/state.py). Closer in, its tiles are drawn larger, so rough. */
const STATE_ZOOM = 9;

/**
 * A district's style with the whole state under it: zoomed out, the state's tiles, which are the
 * same ones; closer in, the district's own over them. Only place names stay from the state then.
 * Zoomed out, the state's roads and names go over the photo's place (N26), or it would hide them.
 */
export function overState(st: Style, url: string): Style {
  const [ground, ...rest] = st.layers, from = STATE_ZOOM + 1;
  const mine = rest.filter((l) => l.source === 'protomaps' && !((l.minzoom ?? 0) >= from && l.type === 'symbol'));
  const state = mine.map((l) => ({ ...l, id: `state-${l.id}`, source: 'state', ...(l.type === 'symbol' && !l.id.startsWith('places_') ? { maxzoom: Math.min(l.maxzoom ?? from, from) } : {}) }));
  const split = rest.findIndex((l) => l.id === UNDER_ROADS), roads = new Set(rest.slice(Math.max(0, split)).map((l) => `state-${l.id}`));
  const under = split < 0 ? state : state.flatMap((l) => (!roads.has(l.id) ? [l] : (l.maxzoom ?? 24) > from ? [{ ...l, minzoom: Math.max(l.minzoom ?? 0, from) }] : []));
  const over = split < 0 ? [] : state.filter((l) => roads.has(l.id) && (l.minzoom ?? 0) < from).map((l) => ({ ...l, id: l.id.replace('state-', 'state-far-'), maxzoom: Math.min(l.maxzoom ?? from, from) }));
  const near = rest.map((l) => (l.source === 'protomaps' ? { ...l, minzoom: Math.max(l.minzoom ?? 0, from) } : l));
  return { ...st, sources: { ...st.sources, state: { ...st.sources.protomaps, url } }, layers: [ground, ...under, ...near.slice(0, Math.max(0, split)), ...over, ...near.slice(Math.max(0, split))] };
}

/** Copies the carried state map out once at launch, on a phone, so the first job's map has it ready (V3). */
export function warmState() {
  if (Platform.OS !== 'web') builtIn('state.pmtiles', require('../assets/map/state.pmtiles')).catch(() => {});
}

const stateFile = () => builtIn('state.pmtiles', require('../assets/map/state.pmtiles'));
/**
 * The state map's address for a style. In the browser on a first visit, read in pieces from the
 * app's own server while the whole of it saves, so no map waits for its 6 MB (step 4).
 */
async function stateUrl(): Promise<{ url: string; pieces: boolean }> {
  const piece = await piecesOf('state.pmtiles', require('../assets/map/state.pmtiles'));
  if (piece) { stateFile().catch(() => {}); return { url: 'pmtiles://' + piece, pieces: true }; }
  return { url: 'pmtiles://' + (await stateFile()).uri, pieces: false };
}
/** Marks a style as reading carried files in pieces, to be made again once they are saved (stateLater). */
const withPieces = <T extends object>(st: T, pieces: boolean): T => (pieces ? { ...st, metadata: { ...(st as { metadata?: object }).metadata, sizeupPieces: true } } : st);

/**
 * A district that isn't stored, read in pieces over the internet (speed plan step 4, D96): the
 * addresses of its street map and contours on the pack host, from its manifest. Asked for only when
 * the district isn't on the phone; a stored district never asks. Kept an hour, as files are named
 * by checksum and kept a month; no answer is tried again after half a minute. Null with no signal.
 */
const ONLINE_KEEP_MS = 60 * 60 * 1000, ONLINE_RETRY_MS = 30 * 1000, ONLINE_WAIT_MS = 6000;
type Online = { basemap: string; topo: string | null };
const online = new Map<string, { at: number; got: Promise<Online | null> }>();
export function forgetOnline() { online.clear(); }
export async function onlineFiles(district: string, fetchFn: typeof fetch = fetch): Promise<Online | null> {
  const kept = online.get(district);
  if (kept && Date.now() - kept.at < ONLINE_KEEP_MS) {
    const v = await kept.got;
    if (v || Date.now() - kept.at < ONLINE_RETRY_MS) return v;
  }
  const got = (async () => {
    const host = hostOf(await loadState());
    if (!/^https:\/\//.test(host)) return null;
    const timeout = new Promise<null>((ok) => setTimeout(() => ok(null), ONLINE_WAIT_MS));
    const m = await Promise.race([fetchManifest(host, district, fetchFn), timeout]);
    if (!m || typeof m === 'string') return null;
    return { basemap: `${host}/${m.files['basemap.pmtiles'].path}`, topo: m.files['topo.pmtiles'] ? `${host}/${m.files['topo.pmtiles'].path}` : null };
  })().catch(() => null);
  online.set(district, { at: Date.now(), got });
  return got;
}

/** The district a style reads over the internet (onlineStyle), or null. */
export const onlineIn = (style: object | null): string | null => ((style as { metadata?: { sizeupOnline?: string } } | null)?.metadata?.sizeupOnline ?? null);

/**
 * The street map of a district that isn't stored, over the internet, with the state map under it so
 * weak signal leaves a rough map, not a blank one. In the shape of roughStyle(mode, true), so the
 * rough map shown first becomes this one on the same map. Null with no signal.
 */
async function onlineStyle(district: string, mode: Mode): Promise<object | null> {
  const [files, state] = await Promise.all([onlineFiles(district), stateUrl()]);
  if (!files) return null;
  const st = JSON.parse(JSON.stringify(styles[mode]).replace('PMTILES_URL', 'pmtiles://' + files.basemap)) as Style & { metadata?: object };
  if (files.topo) st.sources[TOPO] = topoSource('pmtiles://' + files.topo);
  st.metadata = { ...st.metadata, sizeupOnline: district };
  return withPieces(overState(photoPlace(st), state.url), state.pieces);
}

/** The shape of the rough map shown first: the state's, wherever the street map may come over the internet. */
export const roughShape = (src: MapSource, state: boolean) => state || (!src.pack && !!src.missing);
/** No street map on the phone: over the internet if it can be had, else the rough state map alone. */
async function notStored(src: MapSource, mode: Mode, state: boolean): Promise<object> {
  const shape = roughShape(src, state);
  return (src.missing && !src.pack ? await onlineStyle(src.missing, mode) : null) ?? roughStyle(mode, shape);
}

/**
 * The rough state map in the shape of the map's own style (speed plan, P13): the same layers, with
 * the state map's file for every one, and no contours or photo. Shown while the street map is still
 * to come, and alone where no district on the phone holds the point (P11). `state`: in the shape of stateStyle's.
 */
export async function roughStyle(mode: Mode, state = false): Promise<object> {
  const { url, pieces } = await stateUrl();
  // With the photo's places, as every full style has them: the satellite layers go before them.
  const st = photoPlace(JSON.parse(JSON.stringify(styles[mode]).replace('PMTILES_URL', url)) as Style);
  return withPieces(state ? overState(st, url) : st, pieces);
}

/** The offline map with the rest of Victoria round it, for the incidents map: CFA's feed covers the state. */
export async function stateStyle(src: MapSource, mode: Mode): Promise<object> {
  if (!src.pack) return notStored(src, mode, true);
  const [st, state] = await Promise.all([mapStyle(src, mode), stateUrl()]);
  return withPieces(overState(st as Style, state.url), state.pieces);
}

/**
 * When a map whose state map was read in pieces can be made again with the saved one, or null if it
 * has it: in the browser, on a first visit (step 4).
 */
export function stateLater(style: object): Promise<unknown> | null {
  return (style as { metadata?: { sizeupPieces?: boolean } }).metadata?.sizeupPieces ? stateFile() : null;
}

export async function mapStyle(src: MapSource, mode: Mode): Promise<object> {
  const p = src.pack;
  if (!p) return notStored(src, mode, false);
  const st = JSON.parse(JSON.stringify(styles[mode]).replace('PMTILES_URL', 'pmtiles://' + fileOf(p, 'basemap.pmtiles').uri)) as Style;
  if (p.format >= TOPO_FORMAT) st.sources[TOPO] = topoSource('pmtiles://' + fileOf(p, 'topo.pmtiles').uri);
  return photoPlace(withPhoto(st, await photoIn(p)));
}

/** The aerial photo for a pack. Null: the pack has none, or it is the browser version. */
async function photoIn(p: Installed): Promise<Photo | null> {
  if (Platform.OS === 'web' || !p.files['aerial.pmtiles']) return null;
  return { wide: 'pmtiles://' + fileOf(p, 'aerial.pmtiles').uri, sharp: p.sharp ? `${hostOf(await loadState())}/${p.sharp}/{z}/{x}/{y}.webp` : null };
}
