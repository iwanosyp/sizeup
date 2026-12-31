// Roads near the job (roadmap N5, spike S9): what Vicmap says about access, and road
// closures from DTP's feed. Pure functions; the phone side is in roadsStore.ts.
import type { Point } from './location.ts';

/** A road record from a pack's roads.sqlite (packs/water_routing.py roads()). */
export type Road = {
  id: number; name: string | null; class: number | null; seal: number | null; feature: string | null;
  close_md: string | null; open_md: string | null; load: number | null; height: number | null; line: Uint8Array;
  /** The map it came from, with its date, when a route reads several districts. */
  source?: string;
};

/** A gate, a barrier or something with a limit, from a pack's roads.sqlite. updated: when Vicmap last changed the record (YYYY-MM-DD). */
export type Spot = {
  id: number; kind: string; name: string | null; height: number | null; load: number | null; lon: number; lat: number; updated: string | null;
  source?: string;
};

/** How far round the job to look for things worth knowing. */
export const NEAR_M = 2000;
/** The job's own road: the nearest vehicle road within this. */
export const ACCESS_M = 150;
/** Closures this far from the job are listed. */
export const CLOSURE_M = 15000;
/** A closures snapshot older than this is not shown: it could be wrong either way. */
export const CLOSURES_STALE_MS = 3 * 3600_000;
/** Closures are asked for again this often while a job or a deployment is open: one file for the whole state. */
export const CLOSURES_MS = 5 * 60_000;
export const SHOW_NOTES = 6;
/** Height limits from this up are left out: trucks without a permit are 4.3 m at most. */
export const LOW_M = 4.6;

/** Vicmap class_code, in words. Codes 0 to 4 are numbered roads, 9 is a trail. */
export function classLabel(k: number | null): string {
  if (k === null) return 'road';
  if (k <= 1) return 'highway';
  if (k <= 4) return 'main road';
  if (k === 5) return 'local road';
  if (k === 6) return 'minor road or track';
  if (k === 7) return '4WD track';
  if (k === 9) return 'trail, not for vehicles';
  return 'road';
}
export const sealLabel = (s: number | null) => (s === 1 ? 'sealed' : s === 2 ? 'unsealed' : null);

/** Line coordinates from int32 little-endian microdegree deltas. */
export function decodeLine(b: Uint8Array): [number, number][] {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const out: [number, number][] = [];
  let x = 0, y = 0;
  for (let i = 0; i + 8 <= b.byteLength; i += 8) {
    x += v.getInt32(i, true); y += v.getInt32(i + 4, true);
    out.push([x / 1e6, y / 1e6]);
  }
  return out;
}

/** Metres from a point to a line, on a flat local projection (fine at these distances). */
export function metresToLine(p: Point, line: [number, number][]): number {
  const kx = 111320 * Math.cos((p.lat * Math.PI) / 180), ky = 110540;
  let best = Infinity;
  for (let i = 0; i < line.length; i++) {
    const ax = (line[i][0] - p.lon) * kx, ay = (line[i][1] - p.lat) * ky;
    if (i === line.length - 1) { if (line.length === 1) best = Math.hypot(ax, ay); break; }
    const bx = (line[i + 1][0] - p.lon) * kx, by = (line[i + 1][1] - p.lat) * ky;
    const dx = bx - ax, dy = by - ay, len = dx * dx + dy * dy;
    const t = len ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / len)) : 0;
    best = Math.min(best, Math.hypot(ax + t * dx, ay + t * dy));
  }
  return best;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const md = (d: Date) => `${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export const dayLabel = (m: string) => `${Number(m.slice(3))} ${MONTHS[Number(m.slice(0, 2)) - 1]}`;

/** Seasonal tracks close from close_md and open again on open_md, every year. */
export function seasonallyClosed(close: string | null, open: string | null, now: Date): boolean | null {
  if (!close || !open) return null;
  const t = md(now);
  return close <= open ? t >= close && t < open : t >= close || t < open;
}

export type Note = { key: string; text: string; metres: number; warn: boolean };
export type Access = { name: string | null; text: string; metres: number };
export type RoadSummary = {
  access: Access | null; notes: Note[];
  /** About the mapped gates and barriers near the job, or null when the pack has none of these, nor most limits. */
  gates: string | null;
  /** One way in or more (wayIn.ts, D74); undefined until worked out, null when there is nothing to say. */
  wayIn?: import('./wayIn.ts').WayIn | null;
};

const count = (n: number, what: string) => `${n} ${what}${n === 1 ? '' : 's'}`;

/** The mapped gates and barriers within 2 km, in words. Many records are old, and none says if one can be opened. */
export function gatesText(job: Point, spots: Spot[]): string {
  const near = spots.filter((s) => s.kind === 'gate' || s.kind === 'barrier')
    .map((s) => ({ s, m: metresToLine(job, [[s.lon, s.lat]]) })).filter((x) => x.m <= NEAR_M).sort((a, b) => a.m - b.m);
  if (!near.length) return 'No gates or barriers mapped within 2 km. Some may be missing from the data.';
  const gates = near.filter((x) => x.s.kind === 'gate').length, barriers = near.length - gates;
  const what = [gates && count(gates, 'gate'), barriers && count(barriers, 'barrier')].filter(Boolean).join(' and ');
  const { s, m } = near[0];
  const which = near.length === 1 ? away(m) : `the nearest a ${s.kind} ${away(m)}`;
  return `${what} mapped within 2 km, ${which}${s.updated ? `, record from ${s.updated.slice(0, 4)}` : ''}. The data doesn't say if one is locked, and some may be missing.`;
}

const titled = (r: Road) => r.name ?? `An unnamed ${classLabel(r.class)}`;

/** What the card says about the roads at and around the job. */
export function summarise(job: Point, roads: Road[], now: Date, spots: Spot[] | null = null): RoadSummary {
  const near = roads.map((r) => ({ r, m: metresToLine(job, decodeLine(r.line)) })).filter((x) => x.m <= NEAR_M).sort((a, b) => a.m - b.m);
  const own = near.find((x) => x.m <= ACCESS_M && x.r.class !== 9 && x.r.feature !== 'trail');
  const access = own ? {
    name: own.r.name,
    text: [titled(own.r), [classLabel(own.r.class), sealLabel(own.r.seal)].filter(Boolean).join(', ')].join(': '),
    metres: own.m,
  } : null;

  // One line per road: what is worth knowing about it, nearest point first.
  const byRoad = new Map<string, { title: string; m: number; bits: string[]; warn: boolean }>();
  const limits: Note[] = [];
  for (const { r, m } of near) {
    const bits: string[] = [];
    let warn = false;
    if (r.class === 7) bits.push('4WD track');
    const closed = seasonallyClosed(r.close_md, r.open_md, now);
    if (closed === true) { bits.push(`seasonal closure, closed until ${dayLabel(r.open_md!)}`); warn = true; }
    else if (closed === false) bits.push(`seasonal track, open until ${dayLabel(r.close_md!)}`);
    if (r.feature === 'ford') { bits.push('ford (crosses a waterway)'); warn = true; }
    if (r.load) limits.push({ key: `load:${r.id}`, text: `${r.feature === 'bridge' ? 'Bridge' : 'Structure'} on ${titled(r)}: load limit ${r.load} t`, metres: m, warn: true });
    if (r.height && r.height < LOW_M) limits.push({ key: `height:${r.id}`, text: `${r.feature === 'tunnel' ? 'Tunnel or underpass' : 'Structure'} on ${titled(r)}: height limit ${r.height} m`, metres: m, warn: true });
    if (!bits.length) continue;
    const key = r.name ?? `#${r.id}`;
    const e = byRoad.get(key) ?? { title: titled(r), m, bits: [], warn: false };
    for (const b of bits) if (!e.bits.includes(b)) e.bits.push(b);
    e.warn ||= warn;
    byRoad.set(key, e);
  }
  // The same limit is often several points, or on the road record too: say it once, at its nearest.
  for (const s of spots ?? []) {
    const m = metresToLine(job, [[s.lon, s.lat]]);
    if (m > NEAR_M) continue;
    const what = s.kind === 'tunnel' ? 'Tunnel or underpass' : s.kind === 'bridge' ? 'Bridge' : 'Structure';
    const on = `${what} on ${s.name ?? 'an unnamed road'}`;
    if (s.load) limits.push({ key: `load:s${s.id}`, text: `${on}: load limit ${s.load} t`, metres: m, warn: true });
    if (s.height && s.height < LOW_M) limits.push({ key: `height:s${s.id}`, text: `${on}: height limit ${s.height} m`, metres: m, warn: true });
  }
  const said = new Set<string>();
  const once = limits.sort((a, b) => a.metres - b.metres).filter((l) => {
    if (/ on an unnamed /i.test(l.text)) return true; // could be different roads
    const same = l.text.slice(l.text.indexOf(' on ')); // the road and its limit
    return !said.has(same) && said.add(same);
  });
  const notes: Note[] = [...byRoad.entries()].map(([k, e]) => ({ key: `road:${k}`, text: `${e.title}: ${e.bits.join(', ')}`, metres: e.m, warn: e.warn }));
  return {
    access,
    gates: spots && gatesText(job, spots),
    notes: [...notes, ...once].sort((a, b) => Number(b.warn) - Number(a.warn) || a.metres - b.metres).slice(0, SHOW_NOTES),
  };
}

export const away = (m: number) => (m < 50 ? 'at the job' : m < 1000 ? `${Math.round(m / 10) * 10} m away` : `${(m / 1000).toFixed(1)} km away`);

// ---- Closures ----

/** One closure or hazard, as the Worker keeps it from DTP's Unplanned (or Planned, D81) Disruptions - Road. */
export type Closure = {
  id: string; road: string | null; type: string | null; subtype: string | null; status: string | null;
  impact: string | null; description: string | null; updated: string | null;
  /** Points along it: one for a point record, several for a length of road. */
  at: [number, number][];
  /** Which directions it is for, in DTP's words. Left out until the Worker sends it (D95). */
  direction?: string | null;
  /** Planned works on now (D81): until when this stint runs (ms), and the hours they keep, as "20:00 to 05:00". */
  planned?: true; until?: number | null; hours?: string | null;
  /** Planned works whose description or road names a bridge. */
  bridge?: true;
};
export type ClosureSnapshot = { format: 1; fetched: number; source: string; items: Closure[] };

export function checkSnapshot(x: unknown): ClosureSnapshot | string {
  const s = x as ClosureSnapshot;
  if (!s || s.format !== 1 || typeof s.fetched !== 'number' || !Array.isArray(s.items)) return "Couldn't load road closures.";
  return s;
}

export type NearClosure = Closure & { metres: number };

/** How many planned closures have ended, so a list worked out before then is worked out again (X13). */
export const ended = (items: Closure[] | undefined, now: number) => (items ?? []).filter((c) => c.planned && c.until && c.until < now).length;
/** Still in force: DTP keeps some for a while after the road has reopened. */
export const current = (c: Closure, now = Date.now()) => c.status !== 'Inactive' && c.status !== 'Reopened' && !(c.planned && c.until && c.until < now);

/** Planned works that close the road at a bridge: a blocker like any closure. Other planned works
 * mostly let emergency vehicles through, so they are shown apart and never stop the way (Alex, 29 Dec 2026). */
export const bridgeOut = (c: Closure) => !!c.planned && !!c.bridge && roadClosed(c);
/** Planned works that are not a bridge out. */
export const works = (c: Closure) => !!c.planned && !bridgeOut(c);

/** "Planned works 20:00 to 05:00", for planned works only. */
export const plannedNote = (c: Closure) => (c.planned ? `Planned works${c.hours ? ` ${c.hours}` : ''}` : null);

/** Current closures near the job, nearest first; null if the snapshot is too old to trust. */
export function closuresNear(job: Point, snap: ClosureSnapshot, now: number): NearClosure[] | null {
  if (now - snap.fetched > CLOSURES_STALE_MS) return null;
  return snap.items
    .filter((c) => current(c, now) && c.at.length)
    .map((c) => ({ ...c, metres: metresToLine(job, c.at) }))
    .filter((c) => c.metres <= CLOSURE_M)
    .sort((a, b) => a.metres - b.metres);
}

/** Closed only when DTP says the road is closed; anything else is a hazard. */
export const roadClosed = (c: Closure) => /^road closed/i.test(c.impact || c.subtype || c.type || '');

export function closureTitle(c: Closure): string {
  const what = c.impact || c.subtype || c.type || 'Disruption', p = plannedNote(c);
  const t = c.road ? `${c.road}: ${what.toLowerCase()}` : what;
  return p ? `${t} (${p.toLowerCase()})` : t;
}

export function ago(ms: number): string {
  const min = Math.round(ms / 60_000);
  if (min < 2) return 'just now';
  if (min < 60) return `${min} min ago`;
  const h = Math.round(min / 60);
  return h < 48 ? `${h} h ago` : `${Math.round(h / 24)} days ago`;
}
