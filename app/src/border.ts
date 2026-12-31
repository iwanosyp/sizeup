// Near the border (data points plan, step 4): Sizeup reads Victoria's incident and warning feeds only,
// so near NSW or SA an empty map over the line is not quiet, only unread. Worked out from the district
// outlines the app already carries. Pure.
import { districtAt } from './fireDanger.ts';
import { inVictoria, type Point } from './location.ts';
import { type District, districtOf } from './packs.ts';

/** How near the line counts, in metres. */
export const BORDER_M = 20_000;
/** Outside every district at or north of this, it is NSW (the Murray and the line to Cape Howe). */
const NSW_LAT = -37.51;
/** Outside every district at or west of this, it is SA (the 141st meridian, give or take). */
const SA_LON = 140.99;

let last: { lat: number; lon: number; out: boolean } | null = null;
/**
 * Whether a job's point is over the border, or far out to sea. By the Total Fire Ban districts the app
 * carries, which cover all of Victoria to about 100 m, Melbourne too. The CFA districts are too rough for
 * this: they are out by up to 1 km and leave gaps between them. Within 300 m of the line counts as Victoria
 * (EDGE_M), and so does the sea off its coast, for a jetty or a beach. The last answer is kept, as screens
 * ask on every draw.
 */
export function outsideVictoria(p: Point): boolean {
  if (last?.lat !== p.lat || last.lon !== p.lon) {
    last = { lat: p.lat, lon: p.lon, out: !inVictoria(p) || ((p.lat >= NSW_LAT || p.lon <= SA_LON) && !districtAt(p)) };
  }
  return last.out;
}

const step = (p: Point, east: number, north: number): Point => ({
  lat: p.lat + north / 111_320,
  lon: p.lon + east / (111_320 * Math.cos((p.lat * Math.PI) / 180)),
});

/** Carrying on from q the same way, the path never comes back into Victoria: a gap closed in on every side, such as Melbourne's own area, does not count. */
function leaves(ds: District[], q: Point, east: number, north: number): boolean {
  for (let r = 10_000; r <= 400_000; r += 10_000) if (districtOf(ds, step(q, east * r, north * r))) return false;
  return true;
}

/**
 * Which state is within BORDER_M of p over a land border, or null. Melbourne's own area and the sea
 * are outside every district too: Melbourne's area is closed in, and the sea lies south of NSW_LAT and east of SA_LON.
 */
export function nearBorder(ds: District[], p: Point, within = BORDER_M): 'NSW' | 'SA' | null {
  for (const r of [within / 4, within / 2, (within * 3) / 4, within]) {
    for (let a = 0; a < 16; a++) {
      const q = step(p, r * Math.sin((a * Math.PI) / 8), r * Math.cos((a * Math.PI) / 8));
      if (districtOf(ds, q) || !leaves(ds, q, Math.sin((a * Math.PI) / 8), Math.cos((a * Math.PI) / 8))) continue;
      if (q.lon <= SA_LON) return 'SA';
      if (q.lat >= NSW_LAT) return 'NSW';
    }
  }
  return null;
}

/** For a job and, if there is one, the route to it: the first state the line is near, or null. */
export function borderNear(ds: District[], job: Point, route: Point[] = []): 'NSW' | 'SA' | null {
  const at = nearBorder(ds, job);
  if (at) return at;
  let last: Point | null = null;
  for (const p of route) {
    if (last && Math.abs(p.lat - last.lat) < 0.02 && Math.abs(p.lon - last.lon) < 0.025) continue; // about every 2 km
    last = p;
    const s = nearBorder(ds, p);
    if (s) return s;
  }
  return null;
}

export const borderWords = (s: 'NSW' | 'SA') => `Near the ${s} border. Sizeup reads Victoria's incident and warning feeds only: nothing over the line is shown.`;

/** One road in (D74) by Victoria's roads alone, near the border: not a fact about the place (X20). */
export const oneInOver = (s: 'NSW' | 'SA') => `Only one road in by Victoria's mapped roads. Roads over the ${s} border aren't in the data, so there may be another.`;

/**
 * A closed row near the border: its small line also says what may be missing. "No incidents within 5 km"
 * is Victoria's alone there. Only on a row with something loaded: the rest already say what is missing.
 */
export function overBorder<T extends { small: string | null }>(line: T, what: 'Incidents' | 'Warnings' | 'Closures', near: boolean): T {
  return near ? { ...line, small: [line.small?.replace(/\.$/, ''), `${what} over the border may be missing`].filter(Boolean).join(' · ') } : line;
}
