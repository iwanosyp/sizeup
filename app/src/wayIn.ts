// One way in (`docs/situational-awareness-plan.md` (not in the public copy), item 4; D74): whether the job is on roads that only one
// road joins to the rest of the network, worked out on the phone from the roads already in the pack, so
// no pack rebuild and nothing sent. The roads within RADIUS_M are made into a graph, joined where their
// ends meet (Vicmap's roads are noded at junctions). Everything past OUT_M is taken as the rest of the
// network. A road that is the only link between the job and the rest (a bridge, in graph terms) makes it
// one road in; the one nearest the rest is where the no through road starts. Seasonal tracks while closed,
// trails and paths are left out; 4WD tracks are tried second, so a track that joins is said as one. A fact
// about the mapped roads, never advice. Pure.
import type { Point } from './location.ts';
import { decodeLine, type Road, seasonallyClosed, type Spot } from './roads.ts';

/** The roads read round the job. */
export const RADIUS_M = 4000;
/** Past this, a road is taken to go on into the rest of the network. */
export const OUT_M = 3500;
/** The job's own road: as roads.ts ACCESS_M. */
export const OWN_M = 150;
/** A shorter dead end is not said: a court, or a rural address's own driveway off the road it's on. */
export const SHORT_M = 300;
/** A gate or barrier this close to a road is on it. */
export const GATE_M = 15;

export type WayIn = {
  /** One road joins the job's roads to the rest. */
  one: boolean;
  /** "One road in. It is a no through road for 2.4 km from Smith Road, 1.1 km of it unsealed." */
  text: string;
  /** The single way, from the job to where it joins, for the map: [lon, lat]. */
  line: [number, number][] | null;
};

type Edge = { a: number; b: number; len: number; road: Road; pts: [number, number][]; track: boolean; gated: boolean };

const kxy = (lat: number) => [111320 * Math.cos((lat * Math.PI) / 180), 110540] as const;
function lenOf(pts: [number, number][], kx: number, ky: number): number {
  let m = 0;
  for (let i = 1; i < pts.length; i++) m += Math.hypot((pts[i][0] - pts[i - 1][0]) * kx, (pts[i][1] - pts[i - 1][1]) * ky);
  return m;
}
const key = (c: [number, number]) => `${Math.round(c[0] * 1e6)},${Math.round(c[1] * 1e6)}`;

/** Two ways or one, from the roads round the job; null when the job has no road within OWN_M, or the roads don't reach the rest. */
export function wayIn(job: Point, roads: Road[], now: Date, spots: Spot[] | null = null): WayIn | null {
  const [kx, ky] = kxy(job.lat);
  const usable = roads.filter((r) => r.class !== 9 && r.feature !== 'trail' && seasonallyClosed(r.close_md, r.open_md, now) !== true);
  const lines = usable.map((r) => ({ r, pts: decodeLine(r.line) })).filter((x) => x.pts.length >= 2);
  if (!lines.length) return null;

  // Nodes: every end of a line; a line is cut where another's end lies on one of its points.
  const ends = new Set<string>();
  for (const { pts } of lines) { ends.add(key(pts[0])); ends.add(key(pts[pts.length - 1])); }
  const ids = new Map<string, number>(), at: [number, number][] = [];
  const node = (c: [number, number]) => { const k = key(c); let i = ids.get(k); if (i === undefined) { i = at.length; ids.set(k, i); at.push(c); } return i; };
  const gates = (spots ?? []).filter((s) => s.kind === 'gate' || s.kind === 'barrier');
  const edges: Edge[] = [];
  const add = (r: Road, pts: [number, number][]) => {
    if (pts.length < 2) return;
    const a = node(pts[0]), b = node(pts[pts.length - 1]);
    if (a === b) return; // a closed loop on itself joins nothing
    edges.push({ a, b, len: lenOf(pts, kx, ky), road: r, pts, track: r.class === 7, gated: false });
  };
  for (const { r, pts } of lines) {
    let from = 0;
    for (let i = 1; i < pts.length - 1; i++) if (ends.has(key(pts[i]))) { add(r, pts.slice(from, i + 1)); from = i; }
    add(r, pts.slice(from));
  }

  // The job joins its own road where it is nearest to it.
  let best: { e: number; seg: number; t: number; m: number } | null = null;
  edges.forEach((e, ei) => {
    if (e.track) return;
    for (let i = 0; i + 1 < e.pts.length; i++) {
      const ax = (e.pts[i][0] - job.lon) * kx, ay = (e.pts[i][1] - job.lat) * ky, bx = (e.pts[i + 1][0] - job.lon) * kx, by = (e.pts[i + 1][1] - job.lat) * ky;
      const dx = bx - ax, dy = by - ay, L = dx * dx + dy * dy, t = L ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / L)) : 0;
      const m = Math.hypot(ax + t * dx, ay + t * dy);
      if (!best || m < best.m) best = { e: ei, seg: i, t, m };
    }
  });
  const own = best as { e: number; seg: number; t: number; m: number } | null;
  if (!own || own.m > OWN_M) return null;
  const J = at.length;
  {
    const e = edges[own.e], p = e.pts[own.seg], q = e.pts[own.seg + 1];
    const mid: [number, number] = [p[0] + own.t * (q[0] - p[0]), p[1] + own.t * (q[1] - p[1])];
    at.push(mid);
    const left = [...e.pts.slice(0, own.seg + 1), mid], right = [mid, ...e.pts.slice(own.seg + 1)];
    edges.splice(own.e, 1,
      { ...e, b: J, pts: left, len: lenOf(left, kx, ky) },
      { ...e, a: J, pts: right, len: lenOf(right, kx, ky) });
  }
  // The rest of the network: one node joined to every node past OUT_M.
  const O = at.length + 1;
  const far = at.map((c, i) => (Math.hypot((c[0] - job.lon) * kx, (c[1] - job.lat) * ky) > OUT_M ? i : -1)).filter((i) => i >= 0);
  if (!far.length) return null;

  const roadsOnly = (e: Edge) => !e.track, withTracks = () => true, ungated = (e: Edge) => !e.track && !e.gated;
  const byRoad = cut(edges, far, O, J, roadsOnly);
  if (!byRoad) return null;
  if (byRoad.through) {
    if (gates.length) {
      const padLon = GATE_M / kx, padLat = GATE_M / ky;
      for (const e of edges) {
        if (e.track) continue;
        let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
        for (const pt of e.pts) { if (pt[0] < x0) x0 = pt[0]; if (pt[0] > x1) x1 = pt[0]; if (pt[1] < y0) y0 = pt[1]; if (pt[1] > y1) y1 = pt[1]; }
        e.gated = gates.some((g) => g.lon >= x0 - padLon && g.lon <= x1 + padLon && g.lat >= y0 - padLat && g.lat <= y1 + padLat && near(g, e.pts, kx, ky) <= GATE_M);
      }
    }
    const gateNote = gates.length && !cut(edges, far, O, J, ungated)?.through ? ' A mapped gate or barrier is on one of them.' : '';
    return { one: false, text: `More than one way in, by the roads within ${km(OUT_M)}.${gateNote}`, line: null };
  }
  // One road in: where it joins, how far along it, and how much of that is unsealed.
  const { bridge, outer } = byRoad;
  const way = path(edges, J, outer, byRoad.side, bridge);
  if (way.metres < SHORT_M) return null;
  const unsealed = way.edges.reduce((m, e) => m + (e.road.seal === 2 ? e.len : 0), 0);
  const joins = edges.filter((e, i) => i !== bridge && (e.a === outer || e.b === outer) && !byRoad.side.has(e.a === outer ? e.b : e.a) && !e.track)
    .map((e) => e.road.name).filter((n): n is string => !!n && !/^unnamed$/i.test(n.trim()));
  const deadEnd = new Set(way.edges.map((e) => e.road.name));
  const other = joins.find((n) => !deadEnd.has(n)) ?? joins[0];
  const from = other ? `from ${titleCase(other)}` : 'from the nearest through road';
  const track = cut(edges, far, O, J, withTracks)?.through ? ' A 4WD track also joins.' : '';
  return {
    one: true,
    text: `One road in. It is a no through road for ${km(way.metres)} ${from}${unsealed >= way.metres * 0.95 ? ', all unsealed' : unsealed >= 50 ? `, ${km(unsealed)} of it unsealed` : ''}.${track}`,
    line: way.line,
  };
}

function near(s: Spot, pts: [number, number][], kx: number, ky: number): number {
  let best = Infinity;
  for (let i = 0; i + 1 < pts.length; i++) {
    const ax = (pts[i][0] - s.lon) * kx, ay = (pts[i][1] - s.lat) * ky, bx = (pts[i + 1][0] - s.lon) * kx, by = (pts[i + 1][1] - s.lat) * ky;
    const dx = bx - ax, dy = by - ay, L = dx * dx + dy * dy, t = L ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / L)) : 0;
    best = Math.min(best, Math.hypot(ax + t * dx, ay + t * dy));
  }
  return best;
}

type Cut = { through: true } | { through: false; bridge: number; outer: number; side: Set<number> };

/**
 * Whether the job is joined to the rest by two separate ways (in the same 2-edge-connected part as it);
 * if not, the bridge nearest the rest, the node where it joins the rest, and every node on the job's side.
 * Null when the job doesn't reach the rest at all.
 */
function cut(edges: Edge[], far: number[], O: number, J: number, use: (e: Edge) => boolean): Cut | null {
  // Edges to the rest are virtual: one per far node, never a bridge on their own count (each far node gets two).
  type A = { to: number; id: number };
  const adj = new Map<number, A[]>();
  const link = (u: number, v: number, id: number) => { (adj.get(u) ?? adj.set(u, []).get(u)!).push({ to: v, id }); (adj.get(v) ?? adj.set(v, []).get(v)!).push({ to: u, id }); };
  edges.forEach((e, i) => { if (use(e)) link(e.a, e.b, i); });
  far.forEach((n, k) => { link(n, O, -1 - 2 * k); link(n, O, -2 - 2 * k); });
  if (!adj.has(J)) return null;

  // Bridges, by Tarjan's low-link, without recursion.
  const disc = new Map<number, number>(), low = new Map<number, number>(), bridges = new Set<number>();
  let t = 0;
  const stack: { v: number; via: number; i: number }[] = [{ v: J, via: NaN, i: 0 }];
  disc.set(J, t); low.set(J, t++);
  while (stack.length) {
    const top = stack[stack.length - 1], list = adj.get(top.v)!;
    if (top.i < list.length) {
      const { to, id } = list[top.i++];
      if (id === top.via) continue;
      if (!disc.has(to)) { disc.set(to, t); low.set(to, t++); stack.push({ v: to, via: id, i: 0 }); }
      else low.set(top.v, Math.min(low.get(top.v)!, disc.get(to)!));
    } else {
      stack.pop();
      if (stack.length) {
        const up = stack[stack.length - 1];
        low.set(up.v, Math.min(low.get(up.v)!, low.get(top.v)!));
        if (low.get(top.v)! > disc.get(up.v)!) bridges.add(top.via);
      }
    }
  }
  if (!disc.has(O)) return null;

  // The job's side of each bridge on the way to the rest: walk from the rest without crossing bridges, then cross one at a time.
  const comp = (from: number) => {
    const seen = new Set([from]), q = [from];
    while (q.length) for (const { to, id } of adj.get(q.pop()!)!) if (!bridges.has(id) && !seen.has(to)) { seen.add(to); q.push(to); }
    return seen;
  };
  const rest = comp(O);
  if (rest.has(J)) return { through: true };
  // The bridge out of the rest's part that leads to the job: its far end is where the no through road starts.
  for (const v of rest) for (const { to, id } of adj.get(v)!) {
    if (!bridges.has(id) || rest.has(to)) continue;
    // Everything reached from `to` without coming back over this bridge.
    const side = new Set([to]), q = [to];
    while (q.length) for (const n of adj.get(q.pop()!)!) if (n.id !== id && !side.has(n.to)) { side.add(n.to); q.push(n.to); }
    if (side.has(J)) return { through: false, bridge: id, outer: v, side };
  }
  return null;
}

/** The shortest way from the job to where the no through road joins, on the job's side and over the bridge. */
function path(edges: Edge[], from: number, to: number, side: Set<number>, bridge: number): { metres: number; edges: Edge[]; line: [number, number][] } {
  const dist = new Map<number, number>([[from, 0]]), prev = new Map<number, number>(), done = new Set<number>();
  const ok = (e: Edge, i: number) => !e.track && (i === bridge || (side.has(e.a) && side.has(e.b)));
  const adj = new Map<number, number[]>();
  edges.forEach((e, i) => { if (!ok(e, i)) return; for (const n of [e.a, e.b]) (adj.get(n) ?? adj.set(n, []).get(n)!).push(i); });
  for (;;) {
    let u = -1, du = Infinity;
    for (const [n, d] of dist) if (!done.has(n) && d < du) { u = n; du = d; }
    if (u < 0 || u === to) break;
    done.add(u);
    for (const i of adj.get(u) ?? []) {
      const e = edges[i], v = e.a === u ? e.b : e.a, d = du + e.len;
      if (d < (dist.get(v) ?? Infinity)) { dist.set(v, d); prev.set(v, i); }
    }
  }
  const back: number[] = [];
  for (let v = to; v !== from && prev.has(v);) { const i = prev.get(v)!; back.push(i); v = edges[i].a === v ? edges[i].b : edges[i].a; }
  const used: Edge[] = [], line: [number, number][] = [];
  let cur = from;
  for (const i of back.reverse()) {
    const e = edges[i], pts = e.a === cur ? e.pts : [...e.pts].reverse();
    line.push(...(line.length ? pts.slice(1) : pts));
    used.push(e);
    cur = e.a === cur ? e.b : e.a;
  }
  return { metres: dist.get(to) ?? 0, edges: used, line };
}

const km = (m: number) => (m < 1000 ? `${Math.round(m / 10) * 10} m` : `${(m / 1000).toFixed(1)} km`);
const titleCase = (s: string) => s.toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase());
