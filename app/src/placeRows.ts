// Named places as rows in the address list (F7, D61): "Drysdale Fire Station" finds the station.
import type { Row } from './addressPack.ts';
import { type Opened, suggestPacks } from './addressSearch.ts';
import type { Point } from './location.ts';
import { findPlaces, KIND, saysKind, placeAt, type Place, type PlaceKind, placeSource, type Places, readPlaces } from './places.ts';

let carried: Places | null = null;
/** The places carried in the app, read once. */
export const places = (): Places => (carried ??= readPlaces(require('../assets/places.json')));

/** A name that already says what it is needs no note. */
const says = (p: Place) => KIND[p.kind].toUpperCase().split(' ').some((w) => w !== 'STATION' && w !== 'UNIT' && p.name.toUpperCase().includes(w));

export function placeRow(p: Place): Row {
  return {
    key: `named|${p.kind}|${p.point.lat},${p.point.lon}`, kind: 'named', street: p.name.toUpperCase(), suburb: '',
    note: says(p) ? null : KIND[p.kind].toLowerCase(), cost: 0, far: 0,
    match: async () => ({ level: 'place', point: { lat: p.point.lat, lon: p.point.lon }, label: p.name, how: `${KIND[p.kind]} as mapped in ${placeSource(p)}. It marks the place, not its gate or driveway.`, others: [], source: placeSource(p) }),
  };
}

export const placeRows = (all: Places, text: string, near: Point | null, only?: PlaceKind[]) => findPlaces(all, text, near, 6, only).map(placeRow);

/**
 * Places first when the words say a kind ("fire", "school") or nothing else fits, else after the
 * streets and addresses: with every child care centre and church in the list (D80), a street must
 * not drop below a kindergarten that shares its first letters.
 */
export function withPlaces(rows: Row[], named: Row[], kind = false): Row[] {
  if (!named.length) return rows;
  return kind || !rows.length ? [...named, ...rows] : [...rows, ...named];
}

/** A station kept as bare coordinates, from before stations had names (V7), is shown by the station there. */
export const stationName = (s: { name: string; point: Point }) =>
  /^-?\d+\.\d+, ?-?\d+\.\d+$/.test(s.name.trim()) ? placeAt(places(), s.point, ['fire'])?.name ?? s.name : s.name;

/** The list under the address field: the addresses in the packs, and the named places (D61). */
export async function suggestAll(all: Opened[], text: string, area: string | null, here: Point | null = null): Promise<Row[]> {
  const rows = await suggestPacks(all, text, area, here);
  const near = here ?? (area ? all.map((o) => o.pack.centre(area)).find(Boolean) ?? null : null);
  return withPlaces(rows, placeRows(places(), text, near), saysKind(text));
}
