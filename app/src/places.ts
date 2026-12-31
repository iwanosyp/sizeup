// Named places across Victoria (F7, D61, D80): emergency services, hospitals and health, care,
// schools, halls, places of worship, camp grounds, Neighbourhood Safer Places and other public
// buildings, from Vicmap Features of Interest, carried in the app so they work in every district
// with nothing downloaded, and drawn on every map (PlaceLayer.tsx). Built by packs/places.py. Pure.
import { metresBetween } from './nav/route.ts';
import type { Point } from './location.ts';

export type PlaceKind = 'fire' | 'police' | 'ambulance' | 'ses' | 'ecc' | 'hospital' | 'school' | 'hall' | 'council' | 'coastguard'
  | 'lifesaving' | 'lookout' | 'safer' | 'refuge' | 'health' | 'aged' | 'care' | 'childcare' | 'college' | 'library' | 'museum'
  | 'venue' | 'pool' | 'club' | 'camp' | 'worship' | 'court' | 'prison' | 'office' | 'info' | 'barracks';
export type Place = { name: string; kind: PlaceKind; point: Point; /** When its supplier last checked it, YYYY-MM-DD, or null. */ checked: string | null };
export type Places = { built: string; source: string; list: Place[] };

export const KIND: Record<PlaceKind, string> = {
  fire: 'Fire station', police: 'Police station', ambulance: 'Ambulance station', ses: 'SES unit', ecc: 'Emergency centre',
  hospital: 'Hospital', school: 'School', hall: 'Hall', council: 'Council office', coastguard: 'Coast guard',
  lifesaving: 'Lifesaving club', lookout: 'Fire lookout', safer: 'Neighbourhood Safer Place', refuge: 'Bushfire refuge',
  health: 'Health centre', aged: 'Aged care', care: 'Care home', childcare: 'Child care', college: 'TAFE or university',
  library: 'Library', museum: 'Museum or gallery', venue: 'Entertainment centre', pool: 'Swimming pool', club: 'Club house',
  camp: 'Camp ground', worship: 'Place of worship', court: 'Court', prison: 'Prison', office: 'Service centre',
  info: 'Tourist information', barracks: 'Barracks',
};

/** The groups drawn on the maps (D80), each with its own glyph. */
export type PlaceGroup = 'emergency' | 'safer' | 'health' | 'education' | 'community' | 'government' | 'camp';
export const GROUP: Record<PlaceKind, PlaceGroup> = {
  fire: 'emergency', police: 'emergency', ambulance: 'emergency', ses: 'emergency', ecc: 'emergency', coastguard: 'emergency',
  lifesaving: 'emergency', lookout: 'emergency', safer: 'safer', refuge: 'safer',
  hospital: 'health', health: 'health', aged: 'health', care: 'health',
  school: 'education', childcare: 'education', college: 'education',
  hall: 'community', library: 'community', museum: 'community', venue: 'community', pool: 'community', club: 'community', worship: 'community',
  council: 'government', court: 'government', prison: 'government', office: 'government', info: 'government', barracks: 'government',
  camp: 'camp',
};
/** The zoom a kind is drawn from: emergency services, hospitals and safer places first (D80). */
export const FROM_ZOOM: Record<PlaceGroup, number> = { emergency: 12, safer: 12, health: 13, education: 13, community: 14, government: 14, camp: 13 };
/** Which kinds win a crowded spot: lower first. */
export const RANK: Record<PlaceGroup, number> = { emergency: 0, safer: 0, health: 1, education: 2, camp: 3, government: 4, community: 5 };
export const placeGoTo = (p: Place) => (p.kind === 'hospital' ? 'the hospital' : `the ${KIND[p.kind].toLowerCase()}`);

type Raw = { built: string; source: string; places: [string, PlaceKind, number, number, string][] };
export function readPlaces(raw: Raw): Places {
  return { built: raw.built, source: raw.source, list: raw.places.map(([name, kind, lat, lon, checked]) => ({ name, kind, point: { lat, lon }, checked: checked || null })) };
}

const words = (s: string) => s.toUpperCase().replace(/[^A-Z0-9 ]+/g, ' ').split(' ').filter(Boolean);
/** Words a member types that say the kind, not the name: "drysdale fire station" is Drysdale's. */
const KIND_WORDS: Partial<Record<string, PlaceKind>> = { FIRE: 'fire', CFA: 'fire', FRV: 'fire', BRIGADE: 'fire', POLICE: 'police', COPS: 'police', AMBULANCE: 'ambulance', AMBO: 'ambulance', SES: 'ses', HOSPITAL: 'hospital', SCHOOL: 'school', HALL: 'hall', COUNCIL: 'council', CHURCH: 'worship', LIBRARY: 'library', KINDER: 'childcare', KINDERGARTEN: 'childcare', TAFE: 'college', POOL: 'pool', NSP: 'safer' };
const FILLER = new Set(['STATION', 'THE', 'OF', 'AND']);
/** Do the words typed say a kind of place: "fire", "school", "church"? */
export const saysKind = (typed: string) => words(typed).some((w) => !!KIND_WORDS[w]);

/**
 * The places whose name holds every word typed, each as the start of a word in the name, or a
 * word that says the kind. Fewest extra words first, then the nearest. Empty for one letter.
 */
export function findPlaces(all: Places, typed: string, near: Point | null = null, most = 8, only?: PlaceKind[]): Place[] {
  const t = words(typed).filter((w) => !FILLER.has(w));
  if (!t.length || t.join('').length < 2) return [];
  const kinds = new Set(t.map((w) => KIND_WORDS[w]).filter(Boolean));
  const rest = t.filter((w) => !KIND_WORDS[w]);
  if (!rest.length) return [];
  const out: { p: Place; extra: number; m: number }[] = [];
  for (const p of all.list) {
    if ((kinds.size && !kinds.has(p.kind)) || (only && !only.includes(p.kind))) continue;
    const n = words(p.name);
    if (!rest.every((w) => n.some((x) => x.startsWith(w)))) continue;
    out.push({ p, extra: n.filter((x) => !FILLER.has(x) && !KIND_WORDS[x]).length - rest.length, m: near ? metresBetween(near, p.point) : 0 });
  }
  return out.sort((a, b) => a.extra - b.extra || a.m - b.m || a.p.name.localeCompare(b.p.name)).slice(0, most).map((x) => x.p);
}

/** The nearest place of these kinds within max metres of a point: what a station picked on the map is called (V7). */
export function placeAt(all: Places, p: Point, kinds: PlaceKind[], max = 150): Place | null {
  let best: { p: Place; m: number } | null = null;
  for (const x of all.list) {
    if (!kinds.includes(x.kind) || Math.abs(x.point.lat - p.lat) > 0.01 || Math.abs(x.point.lon - p.lon) > 0.013) continue;
    const m = metresBetween(p, x.point);
    if (m <= max && (!best || m < best.m)) best = { p: x, m };
  }
  return best?.p ?? null;
}

/** Where a place came from, for its row and the card: "Vicmap, checked 2026-10-27". */
export const placeSource = (p: Place) => `Vicmap Features of Interest${p.checked ? `, checked by its supplier ${p.checked}` : ''}`;

/** The nearest places of these kinds to a point, nearest first: the list of stations to pick from (F7). */
export function nearestPlaces(all: Places, p: Point, kinds: PlaceKind[], most = 6): Place[] {
  return all.list.filter((x) => kinds.includes(x.kind)).map((x) => ({ x, m: metresBetween(p, x.point) })).sort((a, b) => a.m - b.m).slice(0, most).map((y) => y.x);
}
