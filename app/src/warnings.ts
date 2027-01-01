// VicEmergency's warnings (L2, `docs/warnings-spec.md` (not in the public copy), D67 to D72): their levels, areas and words,
// whether a job is inside one, how far the nearest edge is, and where a route crosses into one.
// One plain request for the whole state; nothing about the job is sent. Only features with
// feedType "warning" are read, and only the fields below: cap.contact (a named person's email)
// is never read into memory. Pure.
import type { Point } from './location.ts';
import { offset, type Route, sayDistance, showDistance } from './nav/route.ts';
import type { Block } from './nav/way.ts';
import { cross } from './power.ts';

export const WARNINGS_URL = 'https://emergency.vic.gov.au/public/events-geojson.json';
/** The same feed with DEECA's mapped burn areas as well: about 80 KB, so read every 15 minutes, not every 2. */
export const OSOM_URL = 'https://emergency.vic.gov.au/public/osom-geojson.json';
/** VicEmergency's own map, for Open VicEmergency. */
export const VICEMERGENCY_URL = 'https://emergency.vic.gov.au/respond/';
/** EMV's Emergency data notice, whose terms the feed is used under (D69). */
export const EMV_NOTICE_URL = 'https://www.emv.vic.gov.au/responsibilities/victorias-warning-system/emergency-data';

export type Ring = [number, number][]; // [lon, lat], as GeoJSON has them
/** One part of an area: its outer ring, then any holes. */
export type Part = Ring[];

export type Warning = {
  id: string;
  /** VicEmergency's words: "Emergency Warning", "Watch and Act", "Advice", "Community Update", or one Sizeup doesn't know. */
  level: string;
  /** "Grass Fire", "Bushfire", "Flood". */
  what: string;
  /** VicEmergency's line to the public: "Leave Now". Shown in quote marks, never as Sizeup's. */
  action: string | null;
  places: string;
  /** ms */
  updated: number;
  /** The full wording, plain text, unchanged. */
  text: string;
  /** Empty when the warning gives no area. */
  parts: Part[];
  /** The warning's own point, for its triangle; null with none. */
  at: Point | null;
};

export type WarningFeed = {
  items: Warning[];
  /** Warnings in the feed that Sizeup couldn't read: counted, never dropped in silence. */
  unreadable: number;
  /** When Sizeup read it, ms. */
  fetched: number;
  /** The feed's own lastUpdated, ms, if it gave one. */
  feedTime: number | null;
  /** Burn areas, from the larger file: null until it has been read. */
  areas?: BurnArea[] | null;
  /** When the burn areas were read, ms. */
  areasFetched?: number | null;
  /** DEECA's fires, from the larger file: null until it has been read (plan step 2). */
  deeca?: DeecaFire[] | null;
  /** Today's and the next days' ratings and bans; empty if the feed gave none. */
  days?: DangerDay[];
};

export const LEVELS = ['Emergency Warning', 'Watch and Act', 'Advice', 'Community Update'] as const;
/** Highest first. A level Sizeup doesn't know sorts just under Emergency Warning. */
export function rank(level: string): number {
  const i = (LEVELS as readonly string[]).indexOf(level);
  return i === 0 ? 0 : i > 0 ? i + 1 : 1;
}
export const known = (level: string) => (LEVELS as readonly string[]).includes(level);
/** DEECA's mapped burn area, from the same feed: a fire's mapped extent or a planned burn, with its name and the date it was mapped. */
export type BurnArea = { id: string; name: string; mapped: number; parts: Part[] };
/** A DEECA fire from the same feed: its name ("Drumborg - Sinclair Settlement Road"), status, resources and hectares, as DEECA gives them. */
export type DeecaFire = { id: string; name: string; status: string; resources: number | null; ha: number | null; lat: number; lon: number; started: number | null; updated: number | null };

/** A DEECA fire, or null for anything else. Planned burns are left out: they are not fires on the way. */
export function readDeeca(f: unknown): DeecaFire | null {
  const p = (f as { properties?: Record<string, unknown> } | null)?.properties, g = (f as { geometry?: { type?: string; coordinates?: unknown } } | null)?.geometry;
  if (!p || p.feedType !== 'incident' || p.sourceOrg !== 'VIC/DEECA' || p.category1 !== 'Fire') return null;
  const c = g?.type === 'Point' && Array.isArray(g.coordinates) ? g.coordinates as number[] : null;
  if (!c || !Number.isFinite(c[0]) || !Number.isFinite(c[1])) return null;
  const num = (v: unknown) => { const n = Number(v); return v === null || v === undefined || v === '' || !Number.isFinite(n) ? null : n; };
  const t = (v: unknown) => { const n = Date.parse(str(v)); return Number.isFinite(n) ? n : null; };
  return { id: String(p.id ?? p.sourceId ?? ''), name: str(p.sourceTitle), status: str(p.status), resources: num(p.resources), ha: num(p.size), lon: c[0], lat: c[1], started: t(p.created), updated: t(p.updated) };
}

/** One day's fire danger ratings and Total Fire Bans, by district, as CFA sets them and the feed carries them. */
export type DangerDay = {
  /** The day it is for, on the phone's calendar: "2026-12-29". */
  day: string;
  /** District name to rating, in CFA's own words: "EXTREME". */
  fdr: Record<string, string>;
  /** District name to whether a Total Fire Ban is declared. */
  tfb: Record<string, boolean>;
};

/** Community Update is not a warning level: listed, but not counted or drawn until tapped. */
export const isWarning = (w: Warning) => w.level !== 'Community Update';

/** The national colours, drawn for Sizeup. An unknown level is drawn white-edged, in grey. */
export function colour(level: string): { fill: string; edge: string } {
  switch (level) {
    case 'Emergency Warning': return { fill: '#E0202F', edge: '#FFFFFF' };
    case 'Watch and Act': return { fill: '#FF8A1F', edge: '#000000' };
    case 'Advice': return { fill: '#FBE032', edge: '#000000' };
    case 'Community Update': return { fill: '#5B7A99', edge: '#000000' };
    default: return { fill: '#8A8F94', edge: '#FFFFFF' };
  }
}

/** A read older than this is said quietly (D70). */
export const OLD_MS = 30 * 60_000;
/** A kept read older than this counts as no read (D72). */
export const KEEP_MS = 24 * 3600_000;
/** Near: measured to the nearest edge. */
export const NEAR_M = 30_000;
/** Within this of an edge, either side, a job is "on the edge": the point and the edge aren't exact enough to say more. */
export const EDGE_M = 100;
/** On the way: said from this far before the route crosses into an area. */
export const AHEAD_M = 2000;

const str = (v: unknown) => (typeof v === 'string' ? v.trim() : '');

function ring(v: unknown): Ring | null {
  if (!Array.isArray(v) || v.length < 4) return null;
  const out: Ring = [];
  for (const c of v) {
    if (!Array.isArray(c) || typeof c[0] !== 'number' || typeof c[1] !== 'number' || !Number.isFinite(c[0]) || !Number.isFinite(c[1])) return null;
    out.push([c[0], c[1]]);
  }
  return out;
}

/** Every polygon in a geometry, a GeometryCollection included. */
function partsOf(g: unknown, out: Part[] = [], points: Point[] = []): { parts: Part[]; points: Point[] } {
  const o = g as { type?: unknown; coordinates?: unknown; geometries?: unknown } | null;
  if (!o || typeof o !== 'object') return { parts: out, points };
  if (o.type === 'GeometryCollection' && Array.isArray(o.geometries)) for (const x of o.geometries) partsOf(x, out, points);
  else if (o.type === 'Polygon' && Array.isArray(o.coordinates)) { const p = (o.coordinates as unknown[]).map(ring); if (p[0]) out.push(p.filter((r): r is Ring => !!r)); }
  else if (o.type === 'MultiPolygon' && Array.isArray(o.coordinates)) for (const poly of o.coordinates as unknown[]) { if (!Array.isArray(poly)) continue; const p = poly.map(ring); if (p[0]) out.push(p.filter((r): r is Ring => !!r)); }
  else if (o.type === 'Point' && Array.isArray(o.coordinates)) { const [lon, lat] = o.coordinates as number[]; if (Number.isFinite(lat) && Number.isFinite(lon)) points.push({ lat, lon }); }
  return { parts: out, points };
}

/** One feature, or null if it isn't a warning; 'broken' if it is one Sizeup can't read. */
function readOne(f: unknown): Warning | null | 'broken' {
  const p = (f as { properties?: Record<string, unknown> } | null)?.properties;
  if (!p || p.feedType !== 'warning') return null;
  const level = str(p.category1), id = str(p.id) || str(p.sourceId);
  const updated = Date.parse(str(p.updated) || str(p.created));
  if (!level || !id || !Number.isFinite(updated)) return 'broken';
  const cap = p.cap as { event?: unknown } | undefined; // only cap.event is read: never cap.contact
  const { parts, points } = partsOf((f as { geometry?: unknown }).geometry);
  return {
    id, level, what: str(cap?.event) || str(p.category2) || '', action: str(p.action) || null,
    places: str(p.location), updated, text: str(p.text), parts, at: points[0] ?? (parts[0] ? middle(parts[0][0]) : null),
  };
}

function readArea(f: unknown): BurnArea | null {
  const p = (f as { properties?: Record<string, unknown> } | null)?.properties;
  if (!p || p.feedType !== 'burn-area') return null;
  const id = str(p.id) || str(p.sourceId), mapped = Date.parse(str(p.updated) || str(p.created));
  const { parts } = partsOf((f as { geometry?: unknown }).geometry);
  if (!id || !parts.length) return null;
  return { id, name: str(p.location) || str(p.sourceTitle) || 'Unnamed', mapped: Number.isFinite(mapped) ? mapped : NaN, parts };
}

/** The phone's calendar day of a time, as "2026-12-29". The feed gives each day as its local midnight in UTC
 * (13:00 or 14:00 the day before), so two hours are added first: the same day under daylight saving or not. */
export function dayKey(t: number): string {
  const d = new Date(t + 2 * 3600_000);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
export const today = (now: number) => dayKey(new Date(now).setHours(0, 0, 0, 0));

function readDays(c: unknown): DangerDay[] {
  const list = (c as { forecasts?: unknown } | null)?.forecasts;
  if (!Array.isArray(list)) return [];
  const out: DangerDay[] = [];
  for (const x of list) {
    const o = x as { date?: unknown; fdr?: unknown; tfb?: unknown } | null;
    const t = Date.parse(str(o?.date));
    if (!Number.isFinite(t)) continue;
    const fdr: Record<string, string> = {}, tfb: Record<string, boolean> = {};
    for (const [k, v] of Object.entries((o?.fdr ?? {}) as Record<string, unknown>)) if (str(v)) fdr[k.trim()] = str(v).toUpperCase();
    for (const [k, v] of Object.entries((o?.tfb ?? {}) as Record<string, unknown>)) if (str(v)) tfb[k.trim()] = /^YES\b/i.test(str(v));
    out.push({ day: dayKey(t), fdr, tfb });
  }
  return out;
}

function middle(r: Ring): Point {
  let x = 0, y = 0;
  for (const [lon, lat] of r) { x += lon; y += lat; }
  return { lat: y / r.length, lon: x / r.length };
}

/** The feed's answer, or null if it isn't one: an answer without its features list is a failed read, not "no warnings". withAreas: the larger file, whose burn areas are read too (none there is a read of none). */
export function readWarnings(json: unknown, now: number, withAreas = false): WarningFeed | null {
  const fs = (json as { features?: unknown } | null)?.features;
  if (!Array.isArray(fs)) return null;
  const items: Warning[] = [], areas: BurnArea[] = [], deeca: DeecaFire[] = [];
  let unreadable = 0;
  for (const f of fs) {
    const w = readOne(f);
    if (w === 'broken') unreadable++;
    else if (w) items.push(w);
    else if (withAreas) { const a = readArea(f); if (a) areas.push(a); else { const d = readDeeca(f); if (d) deeca.push(d); } }
  }
  const props = (json as { properties?: { lastUpdated?: unknown; conditions?: unknown } }).properties;
  const t = Date.parse(str(props?.lastUpdated));
  return { items, unreadable, fetched: now, feedTime: Number.isFinite(t) ? t : null, areas: withAreas ? areas : null, areasFetched: withAreas ? now : null, ...(withAreas && { deeca }), days: readDays(props?.conditions) };
}

export async function fetchWarnings(fetchFn: typeof fetch = fetch, timeoutMs = 15_000, now = Date.now, withAreas = false): Promise<WarningFeed | null> {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), timeoutMs);
  try {
    const res = await fetchFn(withAreas ? OSOM_URL : WARNINGS_URL, { signal: ctl.signal });
    if (!res.ok) return null;
    return readWarnings(await res.json(), now(), withAreas);
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/** When the warnings were last known: the older of Sizeup's read and the feed's own time, so a feed that has stopped shows its true age. */
export const readAt = (f: WarningFeed) => Math.min(f.fetched, f.feedTime ?? f.fetched);

// Geometry. Flat metres around the point asked about: good over the tens of kilometres that matter here.

function inRing(p: Point, r: Ring): boolean {
  let inside = false;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const [xi, yi] = r[i], [xj, yj] = r[j];
    if (yi > p.lat !== yj > p.lat && p.lon < ((xj - xi) * (p.lat - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

/** Anything with an area: a warning, a burn area, a district. */
export type Shape = { parts: Part[] };
/** The box around an area, [west, south, east, north], worked out once per area. */
const boxes = new WeakMap<Shape, [number, number, number, number]>();
function boxOf(w: Shape): [number, number, number, number] {
  let b = boxes.get(w);
  if (!b) {
    b = [Infinity, Infinity, -Infinity, -Infinity];
    for (const part of w.parts) for (const [x, y] of part[0]) { b[0] = Math.min(b[0], x); b[1] = Math.min(b[1], y); b[2] = Math.max(b[2], x); b[3] = Math.max(b[3], y); }
    boxes.set(w, b);
  }
  return b;
}

/** Inside the warning's area: inside an outer ring and not in one of its holes, in any part. */
export function inside(p: Point, w: Shape): boolean {
  const b = boxOf(w);
  if (p.lon < b[0] || p.lon > b[2] || p.lat < b[1] || p.lat > b[3]) return false;
  return w.parts.some((part) => inRing(p, part[0]) && !part.slice(1).some((h) => inRing(p, h)));
}

/** Metres from p to the nearest edge of the area (outer rings and holes); Infinity with no area. Flat metres around p. */
export function edgeMetres(p: Point, w: Shape, maxM = Infinity): number {
  const kx = 111320 * Math.cos((p.lat * Math.PI) / 180), ky = 110540;
  if (maxM < Infinity && w.parts.length) {
    const b = boxOf(w);
    const bx = p.lon < b[0] ? (b[0] - p.lon) * kx : p.lon > b[2] ? (p.lon - b[2]) * kx : 0;
    const by = p.lat < b[1] ? (b[1] - p.lat) * ky : p.lat > b[3] ? (p.lat - b[3]) * ky : 0;
    if (bx * bx + by * by > maxM * maxM) return Infinity;
  }
  let best = Infinity;
  for (const part of w.parts) for (const r of part) {
    let ax = (r[0][0] - p.lon) * kx, ay = (r[0][1] - p.lat) * ky;
    for (let i = 1; i < r.length; i++) {
      const bx2 = (r[i][0] - p.lon) * kx, by2 = (r[i][1] - p.lat) * ky;
      const dx = bx2 - ax, dy = by2 - ay, L = dx * dx + dy * dy;
      const t = L ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / L)) : 0;
      const ex = ax + t * dx, ey = ay + t * dy, d2 = ex * ex + ey * ey;
      if (d2 < best) best = d2;
      ax = bx2; ay = by2;
    }
  }
  return Math.sqrt(best);
}

/** 0 inside, else the distance to the nearest edge. */
export const metresTo = (p: Point, w: Warning) => (inside(p, w) ? 0 : edgeMetres(p, w));

export type Near = Warning & { metres: number; in: boolean };

/** Warnings and Community Updates, with how far each is from p. Within 30 km: those p is inside first, then nearest edge. All: highest first, then nearest. */
export function listed(f: WarningFeed | null, p: Point | null, all: boolean): Near[] {
  if (!f) return [];
  const cap = all ? Infinity : NEAR_M;
  const out = f.items.map((w) => {
    const i = p ? inside(p, w) : false;
    return { ...w, in: i, metres: !p ? Infinity : i ? 0 : w.parts.length ? edgeMetres(p, w, cap) : w.at ? Math.hypot(...offset(p, w.at)) : Infinity };
  });
  if (all) return out.sort((a, b) => rank(a.level) - rank(b.level) || a.metres - b.metres);
  return out.filter((w) => w.metres <= NEAR_M).sort((a, b) => Number(b.in) - Number(a.in) || a.metres - b.metres || rank(a.level) - rank(b.level));
}

/** The line on a job: inside, or on the edge, of the highest-level area. Null when not inside or near: Sizeup never says a job is outside the warnings. */
export function jobLine(f: WarningFeed | null, job: Point | null, name = 'Job'): { text: string; warning: Warning; more: number; all: Warning[] } | null {
  if (!f || !job) return null;
  const hits = f.items.filter(isWarning).filter((w) => w.parts.length).map((w) => ({ w, in: inside(job, w), edge: edgeMetres(job, w) }))
    .filter((x) => x.in || x.edge <= EDGE_M)
    .sort((a, b) => rank(a.w.level) - rank(b.w.level) || Number(b.in) - Number(a.in));
  if (!hits.length) return null;
  const top = hits[0], onEdge = top.edge <= EDGE_M;
  const more = hits.length - 1;
  return { all: hits.map((x) => x.w), text: `${name} is ${onEdge ? 'on the edge of' : 'inside'} ${article(top.w.level)} ${top.w.level} area${more ? ` and ${more} more` : ''}`, warning: top.w, more };
}

const article = (level: string) => (/^[AEIOU]/i.test(level) ? 'an' : 'a');

/** What the warning is, in a few words: "Watch and Act: grass fire". */
export function title(w: Warning): string {
  return w.what ? `${w.level}: ${w.what.toLowerCase()}` : w.level;
}

/** The time in words, with the day once it isn't today's (D70). */
export function dayTime(t: number, now: number): string {
  const d = new Date(t), n = new Date(now);
  const hm = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  const day = (x: Date) => Math.floor(Date.UTC(x.getFullYear(), x.getMonth(), x.getDate()) / 86400_000);
  const gap = day(n) - day(d);
  if (gap === 0) return hm;
  if (gap === 1) return `yesterday ${hm}`;
  return `${d.getDate()} ${['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][d.getMonth()]} ${hm}`;
}

/** "read 14:12", or "read 52 min ago" once old: said quietly, never as a fault (D70). */
export function readWords(f: WarningFeed, now: number): string {
  const at = readAt(f), age = now - at;
  if (age <= OLD_MS) return `loaded ${dayTime(at, now)}`;
  const min = Math.round(age / 60_000);
  return min < 120 ? `loaded ${min} min ago` : `loaded ${Math.round(min / 60)} h ago`;
}

/** The line over the list, and under the box: whose feed, how many and when. */
export function stateWords(f: WarningFeed | null, reading: boolean, near: Near[], now: number): { line: string; none: boolean } {
  if (!f) return { line: reading ? 'Loading VicEmergency...' : "Couldn't load warnings. There may be some Sizeup isn't showing.", none: !reading };
  const old = now - readAt(f) > OLD_MS;
  if (!near.length) return { line: old ? `No warnings within 30 km when they were loaded, ${readWords(f, now).replace(/^loaded /, '')}.` : 'No warnings loaded within 30 km.', none: false };
  return { line: `VicEmergency, ${readWords(f, now)}`, none: false };
}

/** Where the route crosses into a warning area, as notices on the way: "Watch and Act area in 900 m". Never avoided, never spoken (the crew may be going there on purpose). Areas the route starts inside give none. */
export function crossings(route: Route, f: WarningFeed | null): Block[] {
  if (!f || route.points.length < 2) return [];
  const start = route.points[0];
  const out: Block[] = [];
  const lats = route.points.map((p) => p.lat), lons = route.points.map((p) => p.lon);
  const [w0, s0, e0, n0] = [Math.min(...lons), Math.min(...lats), Math.max(...lons), Math.max(...lats)];
  for (const w of f.items.filter(isWarning)) {
    if (!w.parts.length || inside(start, w)) continue;
    const b = boxOf(w);
    if (b[2] < w0 || b[0] > e0 || b[3] < s0 || b[1] > n0) continue;
    // The first piece of the route that meets the area's edge, so one between two points counts too (X9).
    for (let i = 1; i < route.points.length; i++) {
      const p = route.points[i - 1], q = route.points[i];
      if (Math.max(p.lon, q.lon) < b[0] || Math.min(p.lon, q.lon) > b[2] || Math.max(p.lat, q.lat) < b[1] || Math.min(p.lat, q.lat) > b[3]) continue;
      let t = inside(q, w) ? 1 : Infinity;
      for (const part of w.parts) for (const ring of part) for (let j = 1; j < ring.length; j++) {
        const c = cross(p, q, { lon: ring[j - 1][0], lat: ring[j - 1][1] }, { lon: ring[j][0], lat: ring[j][1] });
        if (c !== null && c < t) t = c;
      }
      if (t > 1) continue;
      const at = route.along[i - 1] + t * (route.along[i] - route.along[i - 1]);
      out.push({ id: `warn${w.id}`, at, road: null, off: [], text: `${w.level} area`, say: '', detail: w.places });
      break;
    }
  }
  return out.sort((a, b) => a.at - b.at);
}

/** "Watch and Act area in 900 m", for the notice on the way. */
export const crossingText = (b: Block, along: number) => `${b.text} in ${showDistance(Math.max(0, b.at - along))}`;
export const crossingSay = (b: Block, along: number) => `${b.text} in ${sayDistance(Math.max(0, b.at - along))}`;

/** GeoJSON for the map: the areas, highest level drawn last (on top), and a point for each triangle. Community Updates only when picked. */
export function warningShapes(f: WarningFeed | null, picked: string | null) {
  const items = (f?.items ?? []).filter((w) => isWarning(w) || w.id === picked).sort((a, b) => rank(b.level) - rank(a.level));
  return {
    areas: {
      type: 'FeatureCollection' as const,
      features: items.filter((w) => w.parts.length).map((w) => ({
        type: 'Feature' as const, id: w.id,
        properties: { id: w.id, fill: colour(w.level).fill, edge: colour(w.level).edge, picked: w.id === picked ? 1 : 0 },
        geometry: { type: 'MultiPolygon' as const, coordinates: w.parts },
      })),
    },
    points: {
      type: 'FeatureCollection' as const,
      features: items.filter((w) => w.at).map((w) => ({
        type: 'Feature' as const, id: w.id,
        properties: { id: w.id, fill: colour(w.level).fill, edge: colour(w.level).edge },
        geometry: { type: 'Point' as const, coordinates: [w.at!.lon, w.at!.lat] },
      })),
    },
  };
}

/** For the store: keep only what Sizeup reads, so the file on the phone holds nothing else (D72). */
export function forDisk(f: WarningFeed): string {
  return JSON.stringify(f);
}
export function fromDisk(text: string | null, now: number): WarningFeed | null {
  if (!text) return null;
  try {
    const f = JSON.parse(text) as WarningFeed;
    if (!Array.isArray(f?.items) || typeof f.fetched !== 'number') return null;
    return now - readAt(f) > KEEP_MS ? null : f;
  } catch {
    return null;
  }
}

/** The Job page's Warnings row: the level and distance of the nearest within 30 km, or the read state. */
export function warningsLine(f: WarningFeed | null, reading: boolean, job: Point, now: number): { big: string; small: string | null; stop: string | null; inside: boolean } {
  if (!f) return { big: reading ? 'Loading VicEmergency...' : "Couldn't load warnings", small: reading ? null : "There may be some Sizeup isn't showing. Check VicEmergency.", stop: null, inside: false };
  const near = listed(f, job, false).filter(isWarning);
  const line = jobLine(f, job);
  const read = readWords(f, now);
  if (line) return { big: line.text, small: `${line.warning.places ? `${line.warning.places} · ` : ''}VicEmergency, ${read}`, stop: null, inside: true };
  if (!near.length) return { big: 'No warnings loaded within 30 km', small: `VicEmergency, ${read}. There can be a fire before there is a warning.`, stop: null, inside: false };
  const w = near[0];
  const more = near.length - 1;
  return { big: `${w.level} ${showDistance(w.metres)} away`, small: `${[w.places, more ? `${more} more within 30 km` : null].filter(Boolean).join(' · ')} · VicEmergency, ${read}`, stop: null, inside: false };
}

/** The address screen's line (D71): "2 warnings, 3 incidents", then "Within 30 km of Drysdale. Highest is Watch and Act. Loaded 14:12". Null when nothing is within 30 km (Community Updates aren't counted), or with no read. */
export function nearLine(f: WarningFeed | null, incidents: { lat: number; lon: number }[] | null, from: Point, name: string, now: number): { big: string; small: string } | null {
  const ws = f ? listed(f, from, false).filter(isWarning) : [];
  const incs = (incidents ?? []).filter((i) => Math.hypot(...offset(from, i)) <= NEAR_M).length;
  if (!f && incidents === null) return null;
  if (!ws.length && !incs) return null;
  const big = [ws.length ? `${ws.length} warning${ws.length === 1 ? '' : 's'}` : null, incs ? `${incs} incident${incs === 1 ? '' : 's'}` : null].filter(Boolean).join(', ');
  const top = [...ws].sort((a, b) => rank(a.level) - rank(b.level))[0];
  const read = f ? readWords(f, now) : null;
  return { big, small: [`Within 30 km of ${name}`, top ? `Highest is ${top.level}` : null, read ? read[0].toUpperCase() + read.slice(1) : null].filter(Boolean).join('. ') };
}
