// What is on the way that can stop a truck (docs/directions-first.md, Directions): closures,
// height and load limits, fords, gates, barriers and tracks closed for the season. The route
// is made from the same Vicmap lines as the roads, so it lies right on top of them. Pure.
import type { Point } from '../location.ts';
import { current, works, type Closure, type ClosureSnapshot, dayLabel, decodeLine, LOW_M, type Road, seasonallyClosed, type Spot } from '../roads.ts';
import { snap } from './follow.ts';
import { metresBetween, offset, type Route, sayDistance, showDistance } from './route.ts';
import { tooMuch, type Truck } from '../truck.ts';

export type Block = {
  id: string;
  /** Metres from the start of the route. */
  at: number;
  /** "Height limit 2.7 m" */
  text: string;
  /** The same, to be spoken. */
  say: string;
  road: string | null;
  /** Points for the router to keep off. */
  off: Point[];
  /** The truck can't use it, and why: "Too heavy for it (truck 15 t)". Kept off by itself (D18). */
  keep?: string;
  /** Beside the road, not on it: "450 m off the road", said after how far ahead it is. */
  beside?: { text: string; say: string };
  /** A line under it, such as CFA's own words for a fire. */
  detail?: string;
  /** Planned works (D81) and level crossings (D84): a quiet line on the way, never spoken, no Go around. */
  quiet?: true;
  /** What a dismissal is known by (D95), when the words alone don't show a change. */
  sig?: string;
  /** The map a limit, ford or gate came from, with its date. */
  source?: string;
  /** A power line (D93): the Job page counts these together. */
  power?: true;
};

/** Metres from p to the piece a to b, how far along the piece, and which way it runs (radians). */
function toPiece(p: Point, a: Point, b: Point) {
  const [ax, ay] = offset(p, a), [bx, by] = offset(p, b), dx = bx - ax, dy = by - ay, L = dx * dx + dy * dy;
  const t = L ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / L)) : 0;
  return { d: Math.hypot(ax + t * dx, ay + t * dy), dir: Math.atan2(dy, dx), t };
}

type Chunk = { s: number; n: number; w: number; e: number; from: number; to: number };
const CHUNK = 32;
const chunkCache = new WeakMap<Route, { s: number; n: number; w: number; e: number; chunks: Chunk[] }>();
function routeChunks(route: Route) {
  let c = chunkCache.get(route);
  if (c) return c;
  const chunks: Chunk[] = [];
  let rs = Infinity, rn = -Infinity, rw = Infinity, re = -Infinity;
  for (let i = 1; i < route.points.length; i += CHUNK) {
    const to = Math.min(route.points.length, i + CHUNK);
    let s = Infinity, n = -Infinity, w = Infinity, e = -Infinity;
    for (let j = i - 1; j < to; j++) {
      const p = route.points[j];
      if (p.lat < s) s = p.lat; if (p.lat > n) n = p.lat;
      if (p.lon < w) w = p.lon; if (p.lon > e) e = p.lon;
    }
    chunks.push({ s, n, w, e, from: i, to });
    if (s < rs) rs = s; if (n > rn) rn = n; if (w < rw) rw = w; if (e > re) re = e;
  }
  c = { s: rs, n: rn, w: rw, e: re, chunks };
  chunkCache.set(route, c);
  return c;
}

/** Where on the route p is, or null. dir: the way the route must run there. */
function place(route: Route, p: Point, within: number, dir: number | null, degrees: number): number | null {
  const rc = routeChunks(route);
  const padLat = within / 110540, padLon = within / (111320 * Math.cos((p.lat * Math.PI) / 180));
  if (p.lat < rc.s - padLat || p.lat > rc.n + padLat || p.lon < rc.w - padLon || p.lon > rc.e + padLon) return null;
  let best = within, at: number | null = null;
  const same = Math.cos((degrees * Math.PI) / 180);
  for (const ch of rc.chunks) {
    if (p.lat < ch.s - padLat || p.lat > ch.n + padLat || p.lon < ch.w - padLon || p.lon > ch.e + padLon) continue;
    for (let i = ch.from; i < ch.to; i++) {
      const { d, t, dir: way } = toPiece(p, route.points[i - 1], route.points[i]);
      if (d <= best && (dir === null || Math.abs(Math.cos(way - dir)) >= same)) { best = d; at = route.along[i - 1] + t * (route.along[i] - route.along[i - 1]); }
    }
  }
  return at;
}

type Line = { points: Point[]; along: number[] };
function measured(points: Point[]): Line {
  const along = [0];
  for (let i = 1; i < points.length; i++) along.push(along[i - 1] + metresBetween(points[i - 1], points[i]));
  return { points, along };
}

/** Points every step along a line, with the way it runs there. */
function walk({ points, along }: Line, step: number): { p: Point; at: number; dir: number }[] {
  const out: { p: Point; at: number; dir: number }[] = [], end = along[along.length - 1];
  for (let i = 1, at = Math.min(step, end) / 2; at < end; at += step) {
    while (i < points.length - 1 && along[i] < at) i++;
    const a = points[i - 1], b = points[i], t = along[i] > along[i - 1] ? (at - along[i - 1]) / (along[i] - along[i - 1]) : 0;
    const [x, y] = offset(a, b);
    out.push({ p: { lat: a.lat + t * (b.lat - a.lat), lon: a.lon + t * (b.lon - a.lon) }, at, dir: Math.atan2(y, x) });
  }
  return out;
}
const lineOf = (c: [number, number][]) => measured(c.map(([lon, lat]) => ({ lon, lat })));

const ROAD_M = 6, CLOSURE_M = 25;

/** Where the route starts along this line, or null when it does not go along it: only crossing it does not count. */
function goesAlong(route: Route, line: Line, within: number, degrees: number, enough: number): number | null {
  const len = line.along[line.along.length - 1], step = Math.max(5, len / 200);
  const on = walk(line, step).map((x) => place(route, x.p, within, x.dir, degrees)).filter((x) => x !== null);
  return on.length && on.length * step >= Math.min(enough, len / 2) ? Math.min(...on) : null;
}

/** Points on a closed length for the router to keep off, but not at its ends, where other roads join. */
export function keepOff(line: Line, most = 40): Point[] {
  const len = line.along[line.along.length - 1];
  if (len < 1) return [line.points[0]];
  if (len < 40) return [walk(line, len)[0]?.p ?? line.points[0]];
  return walk(line, Math.max(30, len / most)).filter((s) => s.at > 12 && s.at < len - 12).map((s) => s.p);
}

function closuresOn(route: Route, items: Closure[], now: number): Block[] {
  const rc = routeChunks(route), m = 0.001;
  const [s, n, w, e] = [rc.s - m, rc.n + m, rc.w - m, rc.e + m];
  const out: Block[] = [];
  for (const c of items) {
    if (!current(c, now) || !c.at.length) continue;
    const x = c.at.map((p) => p[0]), y = c.at.map((p) => p[1]);
    if (Math.max(...y) < s || Math.min(...y) > n || Math.max(...x) < w || Math.min(...x) > e) continue;
    const line = lineOf(c.at), len = line.along[line.along.length - 1];
    const at = len < 10 ? place(route, line.points[0], CLOSURE_M, null, 0) : goesAlong(route, line, CLOSURE_M, 35, 80);
    if (at === null) continue;
    const what = c.impact || c.subtype || c.type || 'Disruption', text = c.planned ? `${what} (planned works${c.hours ? ` ${c.hours}` : ''})` : what;
    out.push({ id: `c${c.id}`, at, text, say: c.planned ? `Planned works, ${what.toLowerCase()}` : what, ...(works(c) && { quiet: true as const }), road: c.road, off: keepOff(line),
      sig: [`c${c.id}`, c.impact, c.subtype, c.description, c.updated, c.hours, c.until].join('|') });
  }
  return out;
}

/** Everything on this route worth a warning, in the order the truck meets it. */
export function blocksOn(route: Route, roads: Road[], spots: Spot[], snap: ClosureSnapshot | null, now: Date, truck: Truck | null = null): Block[] {
  const out = closuresOn(route, snap?.items ?? [], now.getTime());
  type From = { source?: string };
  const of = (x: From): From => (x.source ? { source: x.source } : {});
  const limit = (id: string, at: number, height: number | null, load: number | null, road: string | null, p: Point, from: From) => {
    const low = tooMuch(truck, null, height), heavy = tooMuch(truck, load, null);
    if (height && (height < LOW_M || low)) out.push({ id: `${id}h`, at, text: `Height limit ${height} m`, say: `Height limit ${height} metres`, road, off: [p], ...(low && { keep: low }), ...from });
    if (load) out.push({ id: `${id}l`, at, text: `Load limit ${load} t`, say: `Load limit ${load} tonnes`, road, off: [p], ...(heavy && { keep: heavy }), ...from });
  };

  const rc = routeChunks(route), pad = 0.0002;
  const lines = roads.map((r) => ({ r, line: lineOf(decodeLine(r.line)) }));
  for (const { r, line } of lines) {
    const closed = seasonallyClosed(r.close_md, r.open_md, now) === true, ford = r.feature === 'ford';
    if (!closed && !ford && !r.load && !(r.height && (r.height < LOW_M || tooMuch(truck, null, r.height)))) continue;
    let inBox = false;
    for (const pt of line.points) {
      if (pt.lat >= rc.s - pad && pt.lat <= rc.n + pad && pt.lon >= rc.w - pad && pt.lon <= rc.e + pad) { inBox = true; break; }
    }
    if (!inBox) continue;
    const at = goesAlong(route, line, ROAD_M, 25, 20);
    if (at === null) continue;
    const mid = walk(line, line.along[line.along.length - 1] || 1)[0]?.p ?? line.points[0];
    if (closed) out.push({ id: `s${r.id}`, at, text: `Closed until ${dayLabel(r.open_md!)}`, say: `Seasonal closure until ${dayLabel(r.open_md!)}`, road: r.name, off: keepOff(line), ...of(r) });
    if (ford) out.push({ id: `f${r.id}`, at, text: 'Ford', say: 'Ford', road: r.name, off: [mid], ...of(r) });
    limit(`r${r.id}`, at, r.height, r.load, r.name, mid, of(r));
  }
  for (const s of spots) {
    const p = { lat: s.lat, lon: s.lon }, at = place(route, p, ROAD_M, null, 0);
    if (at === null) continue;
    // A level crossing (D84) is only said to be mapped: whether it has boom gates is not open data.
    if (s.kind === 'level_crossing') {
      out.push({ id: `x${s.id}`, at, text: 'Level crossing', say: 'Level crossing', quiet: true, road: s.name, off: [p], ...of(s) });
      continue;
    }
    if (s.kind === 'gate' || s.kind === 'barrier') {
      const what = s.kind === 'gate' ? 'Gate' : 'Barrier';
      out.push({ id: `g${s.id}`, at, text: what, say: what, road: s.name, off: [p], ...of(s) });
      continue;
    }
    // A limit belongs to one road. Going over that road on another one does not count.
    const own = s.name ? lines.filter((x) => x.r.name === s.name).map((x) => walk(x.line, 5).filter((w) => metresBetween(w.p, p) < 12)).filter((ws) => ws.length > 0) : [];
    if (own.length && !own.some((ws) => ws.some((w) => place(route, w.p, ROAD_M, w.dir, 25) !== null))) continue;
    limit(`p${s.id}`, at, s.height, s.load, s.name, p, of(s));
  }
  // The same thing is often drawn as several points close together: say it once, but keep off all of them.
  const once: Block[] = [];
  for (const b of out.sort((x, y) => x.at - y.at)) {
    const same = once.find((o) => o.text === b.text && o.road === b.road && !b.id.startsWith('c') && b.at - o.at < 200);
    if (same) same.off.push(...b.off); else once.push(b);
  }
  return once;
}

/** The same points, on the route itself where it runs past them: a reported point can sit nearer a side road, and the router would keep off that instead. */
export const onRoute = (route: Route, off: Point[]): Point[] => off.map((p) => { const h = snap(route, p); return h && h.d <= CLOSURE_M ? h.at : p; });

/** Does a new route still go the old one's way past what it was asked to keep off? Crossing that road is not going along it. */
export function sameWay(was: Route, now: Route, off: Point[]): boolean {
  const hits = off.map((p) => snap(was, p)).filter((h) => h !== null && h.d <= CLOSURE_M);
  // snap's bearing is from north; place wants the angle from east.
  const still = hits.filter((h) => place(now, h!.at, ROAD_M, ((90 - h!.bearing) * Math.PI) / 180, 25) !== null);
  return hits.length > 0 && still.length * 2 >= hits.length;
}

/** Valhalla takes at most this many points to keep off. */
export const AVOID_MOST = 50;
/**
 * The points to send, from every place kept off so far. Past the limit each place gives up some of its
 * points, spread along it, and none is dropped whole (X18) until there are more than 50 places.
 */
export function fitAvoid(places: Point[][], most = AVOID_MOST): Point[] {
  const all = places.filter((p) => p.length).slice(-most);
  if (all.reduce((n, p) => n + p.length, 0) <= most) return all.flat();
  // Share evenly; what a small place doesn't need goes to the bigger ones.
  const share = new Map<Point[], number>();
  let left = most, to = all.length;
  for (const p of [...all].sort((a, b) => a.length - b.length)) { const n = Math.min(p.length, Math.floor(left / to)); share.set(p, n); left -= n; to--; }
  return all.flatMap((p) => { const n = share.get(p)!; return Array.from({ length: n }, (_, i) => p[Math.floor(((i + 0.5) * p.length) / n)]); });
}

/** With points given up, the router could go back down a road it was kept off before. True when the new route does and the old one didn't. */
export function backOn(was: Route, now: Route, places: Point[][]): boolean {
  if (places.reduce((n, p) => n + p.length, 0) <= AVOID_MOST) return false;
  const on = (r: Route, p: Point[]) => p.filter((x) => place(r, x, ROAD_M, null, 0) !== null).length * 2 >= p.length;
  return places.some((p) => p.length > 0 && on(now, p) && !on(was, p));
}

/** Still ahead, or only just passed. */
const PASSED_M = 30;
export const ahead = (blocks: Block[] | null | undefined, along: number) => (blocks ?? []).filter((b) => b.at > along - PASSED_M);
/** "Height limit 2.7 m in 800 m", "Grass fire in 750 m, 450 m off the road". Level with it, "Grass fire 450 m off the road here": it is not on the road. */
export function blockText(b: Block, along: number): string {
  const far = b.at - along;
  if (far <= 30) return `${b.text}${b.beside ? ` ${b.beside.text}` : ''} here`;
  return `${b.text} in ${showDistance(far)}${b.beside ? `, ${b.beside.text}` : ''}`;
}

/** First heard of closer than SOON_M, it is said once, not again at NEAR_M. */
const FAR_M = 5000, SOON_M = 1500, NEAR_M = 1000;
/**
 * What to say about what is ahead, if anything: once within 5 km and again within 1 km, and
 * not over a turn that is close. told: what has been said, changed here.
 */
export function warn(blocks: Block[] | null | undefined, along: number, toNext: number, told: Set<string>): string | null {
  if (toNext < 150) return null;
  for (const b of ahead(blocks, along)) {
    if (b.quiet) continue; // shown, never spoken
    const far = b.at - along, near = far <= NEAR_M;
    if (far > FAR_M || told.has(`${b.id}:near`) || (!near && told.has(b.id))) continue;
    told.add(b.id);
    if (far <= SOON_M) told.add(`${b.id}:near`);
    const where = far > 30 ? ` in ${sayDistance(far)}${b.beside ? `, ${b.beside.say}` : ''}` : `${b.beside ? ` ${b.beside.say}` : ''} here`;
    return `${b.say}${where}${b.road ? `, ${b.road}` : ''}.`;
  }
  return null;
}
