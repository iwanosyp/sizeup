// Which districts' road files a route needs (review of 31 Dec 2026, X5). Directions go across districts
// (D78), so its limits, fords and gates come from every district it passes, and a district with no road
// data on the phone is said, never left to look like none. Pure.
import type { Point } from './location.ts';
import { metresBetween, type Route } from './nav/route.ts';
import { contains, type District, districtNear, labels, NEAR } from './packs.ts';

/** What part of the way has no limits, fords or gates to go by: districts not on the phone, or no map at all. */
export type Gap = { districts: string[]; outside: boolean };

/** How often the route is looked at. A district's files reach about 1 km past its edge, so nothing falls between. */
const STEP_M = 500;
/** Outside every district for less than this is only the outlines being rough. */
const OUTSIDE = 3;

/** Points along the route every STEP_M, with both its ends. */
function along(route: Route): Point[] {
  const ps = route.points, out = ps.slice(0, 1);
  let left = STEP_M;
  for (let i = 1; i < ps.length; i++) {
    const a = ps[i - 1], b = ps[i], d = metresBetween(a, b);
    let at = left;
    for (; at < d; at += STEP_M) { const t = at / d; out.push({ lat: a.lat + t * (b.lat - a.lat), lon: a.lon + t * (b.lon - a.lon) }); }
    left = at - d;
  }
  if (ps.length > 1) out.push(ps[ps.length - 1]);
  return out;
}

/** In a district, or near enough to its edge that its files have the roads there. */
export const reaches = (d: District, p: Point) => contains(d, p) || NEAR.some(([y, x]) => contains(d, { lat: p.lat + y, lon: p.lon + x }));

/** The districts to read, of those with road data on the phone (have), and what is missing. */
export function wayNeeds(route: Route, ds: District[], have: string[]): { read: string[]; gap: Gap } {
  const held = ds.filter((d) => have.includes(d.id)), read = new Set<string>(), missing = new Set<string>();
  let none = 0;
  for (const p of along(route)) {
    const by = held.filter((d) => reaches(d, p));
    for (const d of by) read.add(d.id);
    if (by.length) continue;
    const d = districtNear(ds, p);
    if (d) missing.add(d); else none++;
  }
  return { read: [...read], gap: { districts: [...missing].sort(), outside: none >= OUTSIDE } };
}

export const isGap = (g: Gap | null | undefined): g is Gap => !!g && (g.districts.length > 0 || g.outside);
const where = (g: Gap) => (g.districts.length && !g.outside ? `in ${labels(g.districts)}` : 'on part of the way');

/** Short, for the map's notices and the Job page's row. */
export const gapNote = (g: Gap) => `Limits not checked ${where(g)}`;
/** In full, when the row is open. */
export function gapWords(g: Gap): string {
  const what = `Low bridges, load limits, fords and gates ${where(g)} won't show.`;
  return g.districts.length ? `${what} Download ${labels(g.districts)} in Offline maps.` : `${what} Sizeup has no map there.`;
}
