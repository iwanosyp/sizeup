// Nearest water for the job card (roadmap N4, spikes S2, S11, S13): take the nearest
// points in a straight line, then rank them by driving time on the phone. Hydrants
// and mapped water (tanks and dams, never checked) are always kept apart (D8).
// Pure: the packs and the routing engine are in waterStore.ts.
import { compass } from './weather.ts';
import type { Point } from './location.ts';

export type Kind = 'hydrant' | 'tank' | 'dam';
export type WaterPoint = {
  id: number; kind: Kind; lat: number; lon: number; verified: string | null; substance: string | null;
  /** Larger dams and small lakes, from their outline (D84): mapped area in m², and the name Vicmap gives. Not in older packs. */
  area?: number | null; name?: string | null;
};
export type Ranked = WaterPoint & {
  /** Straight line from the job, metres. */
  line: number;
  /** Bearing from the job, degrees. */
  bearing: number;
  /** By road, when routing worked: metres and seconds (times x 1.25, D100). */
  road: { metres: number; seconds: number } | null;
};
export type WaterResult = {
  hydrants: Ranked[];
  mapped: Ranked[];
  /** 'road' when ranked by driving time, 'line' when routing was not possible. */
  by: 'road' | 'line';
  why: string | null;
  /** True while hydrants further out are still being checked: the order may change. */
  partial?: boolean;
  /** Mapped hydrants within 500 m in a straight line: a count of points, nothing about mains or flow. */
  within500?: number;
  /** How many the crew marked empty or can't use on a deployment were left out (N17), of each list. */
  left?: { hydrants: number; mapped: number };
};

/**
 * Leaves marked water out of a search (N17 step 4), and counts each point left out once, however
 * many times the search asks: hydrants are looked for further out until enough are found.
 */
export function leavingOut(marked: (w: WaterPoint) => boolean) {
  const seen = new Set<string>();
  return {
    keep: (list: WaterPoint[]) => list.filter((w) => { if (!marked(w)) return true; seen.add(`${w.kind}:${w.id}`); return false; }),
    count: (kind: 'hydrants' | 'mapped') => [...seen].filter((k) => (kind === 'hydrants') === k.startsWith('hydrant:')).length,
  };
}

/** How many of the nearest in a straight line go to the routing engine first. Enough in towns; searchHydrants looks further when it has to. */
export const CANDIDATES = 50;
/** The furthest a hydrant is looked for, in a straight line. */
export const HYDRANT_MAX_M = 30000;
/** The second look tries one hydrant in each block this wide, this many blocks at a time. */
const BLOCK_M = 800, BATCH = 100;
/** Then every hydrant in the quickest blocks: those within this many seconds (after TIME_FACTOR) of the third best, up to so many hydrants. */
const BLOCK_SLACK_S = 130, REFINE = 600;
/** No road is quicker than this: the 110 km/h limit, in metres a second. */
const TOP_SPEED = 110 / 3.6;
export const SHOW = 3;
/** Valhalla runs faster than Google: a median 0.80 of its time on sealed roads (S11), and x1.15 still ran short on real drives (D100). */
export const TIME_FACTOR = 1.25;
/** Mapped water further than this in a straight line is not worth listing. */
export const MAPPED_MAX_M = 5000;

const R = 6371008.8;
const rad = (d: number) => (d * Math.PI) / 180;

export function metresBetween(a: Point, b: Point): number {
  const dLat = rad(b.lat - a.lat), dLon = rad(b.lon - a.lon);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

export function bearing(a: Point, b: Point): number {
  const y = Math.sin(rad(b.lon - a.lon)) * Math.cos(rad(b.lat));
  const x = Math.cos(rad(a.lat)) * Math.sin(rad(b.lat)) - Math.sin(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.cos(rad(b.lon - a.lon));
  return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
}

/** A box around p, in microdegrees, about `m` metres each way: for the SQL query. */
export function boxAround(p: Point, m: number): [number, number, number, number] {
  const dLat = m / 111320, dLon = m / (111320 * Math.cos(rad(p.lat)));
  return [Math.round((p.lon - dLon) * 1e6), Math.round((p.lat - dLat) * 1e6), Math.round((p.lon + dLon) * 1e6), Math.round((p.lat + dLat) * 1e6)];
}

/** The n nearest in a straight line, nearest first. */
export function nearest(job: Point, pts: WaterPoint[], n: number): Ranked[] {
  return pts.map((w) => ({ ...w, line: metresBetween(job, w), bearing: bearing(job, w), road: null }))
    .sort((a, b) => a.line - b.line).slice(0, n);
}

/** The Valhalla request: job to each candidate. */
export const matrixRequest = (job: Point, c: Ranked[]) =>
  JSON.stringify({ sources: [{ lat: job.lat, lon: job.lon }], targets: c.map((w) => ({ lat: w.lat, lon: w.lon })), costing: 'auto', units: 'kilometers' });

type Cell = { to_index: number; time: number | null; distance: number | null };

/** Put Valhalla's answer on the candidates; those it cannot reach keep road = null. */
export function withRoads(c: Ranked[], answer: string): Ranked[] {
  const m = JSON.parse(answer) as { sources_to_targets?: Cell[][] | Cell[] };
  const raw = m.sources_to_targets;
  const row = (Array.isArray(raw?.[0]) ? (raw as Cell[][])[0] : (raw as Cell[] | undefined)) ?? [];
  const out = c.map((w) => ({ ...w }));
  for (const cell of row) {
    const w = out[cell.to_index];
    if (w && cell.time != null && cell.distance != null) w.road = { metres: cell.distance * 1000, seconds: cell.time * TIME_FACTOR };
  }
  return out;
}

/**
 * Routing starts at the nearest road, so for a job well off the road "by road" can come out
 * shorter than the straight line. Then the straight line is the honest distance, everywhere it is shown.
 */
export const roadOf = (w: Ranked) => (w.road && dist(w.road.metres) === dist(Math.max(w.road.metres, w.line)) ? w.road : null);
/** How far a water point is, as shown: by road, or in a straight line where that is all there is to say. */
export const metresTo = (w: Ranked) => roadOf(w)?.metres ?? w.line;

/** Driving times this close together are the same: the nearer goes first. */
const SAME_S = 10;
const slot = (s: number) => Math.floor(s / SAME_S);
/** By driving time; anything routing could not reach goes after, by straight line. */
export function byRoad(c: Ranked[]): Ranked[] {
  return [...c].sort((a, b) => (a.road && b.road ? slot(a.road.seconds) - slot(b.road.seconds) || metresTo(a) - metresTo(b) : a.road ? -1 : b.road ? 1 : a.line - b.line));
}

/** Driving times from the job to each of these, or null when routing is not possible. */
export type Legs = (c: Ranked[]) => Promise<Ranked[] | null>;

/**
 * The hydrants nearest by road. The nearest 50 in a straight line are often all in one
 * town while another is quicker to drive to, or all across a river. A hydrant can only
 * beat the third best if a truck could reach it in time at 110 km/h in a straight line,
 * so everything inside that circle is looked at: one hydrant in each 800 m block, nearest
 * blocks first, then all the hydrants in the quickest blocks. In towns the circle is
 * small and there is little or nothing more to do.
 * within: hydrants at least out to so many metres from the job. onFirst: the nearest 50
 * ranked by road, when there is further to look, so the card need not wait. If routing
 * stops part way, the answer is the straight-line order, as when it never started.
 */
export async function searchHydrants(job: Point, within: (m: number) => Promise<WaterPoint[]>, legs: Legs, onFirst?: (list: Ranked[]) => void): Promise<{ list: Ranked[]; ok: boolean }> {
  let pts: WaterPoint[] = [];
  for (const m of [3000, 10000, HYDRANT_MAX_M]) {
    pts = await within(m);
    if (pts.length >= CANDIDATES) break;
  }
  const first = nearest(job, pts, CANDIDATES);
  if (!first.length) return { list: first, ok: true };
  const got = await legs(first);
  if (!got?.some((w) => w.road)) return { list: first, ok: false };

  let list = byRoad(got);
  const third = () => list[SHOW - 1]?.road?.seconds ?? Infinity;
  const reach = () => Math.min((third() / TIME_FACTOR) * TOP_SPEED, HYDRANT_MAX_M);
  const seen = new Set(first.map((w) => w.id));
  const blocks = new Map<string, Ranked[]>();
  const kx = 111320 * Math.cos(rad(job.lat));
  const limit = reach();
  for (const w of nearest(job, await within(limit), Infinity)) {
    if (seen.has(w.id) || w.line > limit) continue;
    const key = `${Math.floor((w.lat * 111320) / BLOCK_M)},${Math.floor((w.lon * kx) / BLOCK_M)}`;
    const b = blocks.get(key);
    if (b) b.push(w); else blocks.set(key, [w]);
  }
  const all = [...blocks.values()]; // nearest block first: each starts at its nearest hydrant
  if (all.length) onFirst?.(list);
  const timed: { block: Ranked[]; seconds: number }[] = [];
  for (let i = 0; i < all.length && all[i][0].line <= reach(); i += BATCH) {
    const some = all.slice(i, i + BATCH);
    const r = await legs(some.map((b) => b[0]));
    if (!r) return { list: first, ok: false };
    r.forEach((w, j) => { if (w.road) timed.push({ block: some[j].slice(1), seconds: w.road.seconds }); });
    list = byRoad([...list, ...r.filter((w) => w.road)]);
  }
  const rest = timed.sort((a, b) => a.seconds - b.seconds).filter((b) => b.seconds <= third() + BLOCK_SLACK_S)
    .flatMap((b) => b.block).filter((w) => w.line <= reach()).slice(0, REFINE);
  for (let i = 0; i < rest.length; i += BATCH) {
    const r = await legs(rest.slice(i, i + BATCH));
    if (!r) return { list: first, ok: false };
    list = byRoad([...list, ...r.filter((w) => w.road)]);
  }
  return { list, ok: true };
}

/** Shown while hydrants further out are still being checked. */
export const PARTIAL = 'Still checking hydrants further out. The order may change.';

/** Text for a distance: "350 m", "1.4 km", "12 km". */
export function dist(m: number): string {
  if (m < 950) return `${Math.max(10, Math.round(m / 10) * 10)} m`;
  return m < 9950 ? `${(m / 1000).toFixed(1)} km` : `${Math.round(m / 1000)} km`;
}

export const mins = (s: number) => (s < 90 ? '1 min' : `${Math.round(s / 60)} min`);

export const kindLabel: Record<Kind, string> = { hydrant: 'Hydrant', tank: 'Tank', dam: 'Dam' };

/** "Blue Lake, mapped area about 5.1 ha", "mapped area about 6,000 m²", or null for a dam mapped as a point. Never depth. */
export function areaWords(w: WaterPoint): string | null {
  if (!w.area || !(w.area > 0)) return null;
  const a = w.area < 10000 ? `about ${(Math.max(100, Math.round(w.area / 100) * 100)).toLocaleString('en-AU')} m²` : `about ${(w.area / 10000).toFixed(1)} ha`;
  const name = w.name ? w.name.toLowerCase().replace(/\b[a-z]/g, (c) => c.toUpperCase()) : null;
  return [name, `mapped area ${a}`].filter(Boolean).join(', ');
}

/** One line for a water point: "1.2 km by road, 3 min · 600 m NE". */
export function describe(w: Ranked): string {
  const line = `${dist(w.line)} ${compass(w.bearing)}`;
  const road = roadOf(w);
  return road ? `${dist(road.metres)} by road, ${mins(road.seconds)} · ${line} in a straight line` : `${line} in a straight line`;
}

/** "checked Mar 2025", for the strip on the map, or null. */
export const checkedText = (v: string | null) => verifiedText(v)?.replace(/^.*, /, '') ?? null;

/** "Verified by the water corporation Aug 2026", or null. */
export function verifiedText(v: string | null): string | null {
  const m = v && /^(\d{4})-(\d{2})/.exec(v);
  if (!m) return null;
  const month = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][Number(m[2]) - 1];
  return `Listed by the water corporation, checked ${month} ${m[1]}`;
}
