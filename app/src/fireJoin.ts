// One fire, one row (`docs/data-points-plan.md` (not in the public copy) step 2): CFA's incident, DEECA's fire and DEECA's
// mapped burn area of the same fire, joined by a strict rule, each part keeping its own source and
// time. When a match is unsure the parts stay as rows of their own. Pure.
import type { Incident } from './incidents.ts';
import type { Point } from './location.ts';
import { metresBetween } from './water.ts';
import { type BurnArea, type DeecaFire, edgeMetres, inside } from './warnings.ts';

/** Shown on the card only once checked over several days of both feeds, a storm day among them. */
export const FIRE_JOIN = false;
/** DEECA and CFA share no id: both fires, this close, started this close in time. */
export const JOIN_M = 1000, JOIN_MS = 30 * 60_000;
/** A burn area: the same name or road this close, or the fire's point inside it. */
export const AREA_M = 3000;

export type FireRow = { at: Point; cfa: Incident | null; deeca: DeecaFire | null; area: BurnArea | null };

const isFire = (i: Incident) => (i.kind ?? 'fire') === 'fire';

/** "SINCLAIR SETTLEMENT ROAD" and "Sinclair Settlement Rd" alike: lower case, road words shortened, no punctuation. */
export function plain(s: string): string {
  return s.toLowerCase().replace(/[^a-z0-9 ]+/g, ' ')
    .replace(/\broad\b/g, 'rd').replace(/\bstreet\b/g, 'st').replace(/\btrack\b/g, 'tk').replace(/\bhighway\b/g, 'hwy').replace(/\blane\b/g, 'ln')
    .replace(/\s+/g, ' ').trim();
}
/** The parts of a DEECA or burn area name, "Enfield - Grubbed Rd": the place and the road. */
const parts = (name: string) => name.split(/\s+-\s+/).map(plain).filter((x) => x.length > 2);

/** The one candidate that fits, or null when none or more than one does: two that fit is a match that is unsure. */
function only<T>(xs: T[]): T | null {
  return xs.length === 1 ? xs[0] : null;
}

/** Does this burn area belong to the fire at p, named so? */
function areaFits(a: BurnArea, p: Point, names: string[]): boolean {
  if (inside(p, a)) return true;
  if (edgeMetres(p, a) > AREA_M) return false;
  const own = parts(a.name);
  return names.some((n) => own.includes(n));
}

/**
 * Every fire as one row. A CFA fire and a DEECA fire join when both are fires, within 1 km and
 * started within 30 minutes of each other, and neither fits another as well. A burn area joins the
 * row whose point is inside it, or that shares a name part within 3 km, and only one row. Resource
 * counts are never added: each part keeps its own.
 */
export function joinFires(cfa: Incident[], deeca: DeecaFire[], areas: BurnArea[]): FireRow[] {
  const fires = cfa.filter(isFire);
  const fits = (c: Incident, d: DeecaFire) =>
    metresBetween(c, d) <= JOIN_M && c.started != null && d.started != null && Math.abs(c.started - d.started) <= JOIN_MS;
  const rows: FireRow[] = [];
  const usedD = new Set<string>();
  for (const c of fires) {
    const d = only(deeca.filter((x) => fits(c, x)));
    // The DEECA fire must fit no other CFA fire either.
    if (d && fires.filter((x) => fits(x, d)).length === 1) { usedD.add(d.id); rows.push({ at: { lat: c.lat, lon: c.lon }, cfa: c, deeca: d, area: null }); }
    else rows.push({ at: { lat: c.lat, lon: c.lon }, cfa: c, deeca: null, area: null });
  }
  for (const d of deeca) if (!usedD.has(d.id)) rows.push({ at: { lat: d.lat, lon: d.lon }, cfa: null, deeca: d, area: null });
  const namesOf = (r: FireRow) => [...(r.deeca ? parts(r.deeca.name) : []), ...(r.cfa?.road ? [plain(r.cfa.road)] : [])];
  for (const a of areas) {
    const r = only(rows.filter((x) => areaFits(a, x.at, namesOf(x))));
    if (r && !r.area) r.area = a;
  }
  return rows;
}

/** How far a point is from the fire: to the edge of its mapped area when it has one (0 inside), else to its point. */
export function metresToFire(p: Point, r: FireRow): number {
  return r.area ? (inside(p, r.area) ? 0 : edgeMetres(p, r.area)) : metresBetween(p, r.at);
}

/**
 * The row's parts in words, each with its own source and time, never added together:
 * ["CFA: Not Yet Under Control, 4 resources, 14:52", "DEECA: 12 ha, 9 resources, 14:58"].
 */
export function rowParts(r: FireRow, clock: (t: number) => string): string[] {
  const out: string[] = [];
  const res = (n: number | null | undefined) => (n == null ? null : `${n} resource${n === 1 ? '' : 's'}`);
  if (r.cfa) out.push(`CFA: ${[r.cfa.status, res(r.cfa.resources), clock(r.cfa.updated)].filter(Boolean).join(', ')}`);
  if (r.deeca) out.push(`DEECA: ${[r.deeca.status, r.deeca.ha != null ? `${r.deeca.ha} ha` : null, res(r.deeca.resources), r.deeca.updated ? clock(r.deeca.updated) : null].filter(Boolean).join(', ')}`);
  if (r.area) out.push(`Mapped burn area ${r.area.name}`);
  return out;
}
