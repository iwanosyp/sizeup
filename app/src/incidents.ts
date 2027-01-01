// CFA's public incidents feed (D19): fires and washaways near the route (docs/truck-routing.md),
// flagged, never avoided by themselves; and every incident for the incidents map
// (docs/pages-wind-map.md, D21). Points only, with CFA's own type, status and time. Pure.
import type { Point } from './location.ts';
import { metresBetween, offset, type Route, sayDistance, showDistance } from './nav/route.ts';
import type { Block } from './nav/way.ts';
import { nice } from './job.ts';
import { ago, clock, when } from './time.ts';
import { bearing } from './water.ts';
import { compass } from './weather.ts';

export const FEED_URL = 'https://data.emergency.vic.gov.au/Show?pageId=getIncidentJSON';
/** The same feed passed on by Sizeup's Worker, for the browser version, which CFA's site doesn't allow to read it (S28). */
export const RELAY_URL = 'https://live.sizeup.au/incidents.json';
/** CFA's own page for its incidents, linked from Sources and about. */
export const CFA_URL = 'https://www.cfa.vic.gov.au/warnings-restrictions/warnings-and-incidents';

export type Incident = {
  id: string;
  /** CFA's words, as they come: "GRASS", "Under Control", "SMALL". */
  type: string; status: string; size: string;
  lat: number; lon: number;
  /** When CFA last updated it, ms. */
  updated: number;
  /** A fire, a washaway, or anything else CFA attends: missing means a fire. */
  kind?: 'fire' | 'washaway' | 'other';
  /** CFA's road and locality, as they come: "DOHERTYS RD", "MOUNT COTTRELL". */
  road?: string; locality?: string;
  /** CFA's count of resources on it (resourceCount): crews, trucks, aircraft, other agencies' too (D77). */
  resources?: number;
  /** When it started (originDateTime), ms. */
  started?: number;
};
export type IncidentFeed = { items: Incident[]; fetched: number };

/** A fetch older than this is not used: the fires may have moved on. */
export const FEED_STALE_MS = 30 * 60_000;
/** Flagged when this close to the route ahead: a fire, whatever size CFA gives it (D82), or a washaway. */
export const FIRE_M = 2000, WASHAWAY_M = 500;
/** Within this of the end of the route it is most likely the job itself. */
export const JOB_M = 300;

/** One plain request for the whole state's feed; null with no signal or a bad answer. */
export async function fetchIncidents(fetchFn: typeof fetch = fetch, timeoutMs = 10_000, now = Date.now, url = FEED_URL): Promise<IncidentFeed | null> {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), timeoutMs);
  try {
    const res = await fetchFn(url, { signal: ctl.signal });
    if (!res.ok) return null;
    const json = await res.json();
    // An answer without its list is a failed read, not "no incidents" (R5).
    if (!Array.isArray((json as { results?: unknown } | null)?.results)) return null;
    // The relayed copy says when the Worker read it, so its age is the feed's, not this request's.
    const at = Number((json as { sizeupFetched?: unknown } | null)?.sizeupFetched);
    return { items: readAll(json), fetched: Number.isFinite(at) && at > 0 ? Math.min(at, now()) : now() };
  } catch {
    return null; // no signal: the last one stays, until it is too old
  } finally {
    clearTimeout(timer);
  }
}

/** "29/12/2026 14:37:00", a time on CFA's clock with no zone, as ms by UTC's clock. */
function wall(v: unknown): number | null {
  const m = typeof v === 'string' ? /^(\d{1,2})\/(\d{1,2})\/(\d{4}) (\d{1,2}):(\d{2})(?::(\d{2}))?$/.exec(v.trim()) : null;
  return m ? Date.UTC(+m[3], +m[2] - 1, +m[1], +m[4], +m[5], +(m[6] ?? 0)) : null;
}
/**
 * When it started, from originDateTime. That has no zone, so it is read on the same clock as the
 * update time beside it, whose real time the feed also gives (lastUpdatedDt): Melbourne's.
 */
export function startOf(x: Record<string, unknown>): number | null {
  const at = wall(x.originDateTime), upWall = wall(x.lastUpdateDateTime), up = Number(x.lastUpdatedDt);
  if (at === null || upWall === null || !Number.isFinite(up) || up <= 0) return null;
  const off = Math.round((upWall - up) / 900_000) * 900_000; // whole quarter hours: 11 h in summer
  return Math.abs(off) <= 14 * 3600_000 ? at - off : null;
}

/** Every incident in the feed that isn't Safe or a false alarm. Anything that doesn't read is left out. */
export function readAll(json: unknown): Incident[] {
  const rows = (json as { results?: unknown[] } | null)?.results;
  if (!Array.isArray(rows)) return [];
  const out: Incident[] = [];
  const text = (v: unknown) => (typeof v === 'string' ? v.trim() : '');
  for (const x of rows as Record<string, unknown>[]) {
    const lat = Number(x.latitude), lon = Number(x.longitude), updated = Number(x.lastUpdatedDt);
    const washaway = x.incidentType === 'WASHAWAY' || x.category2 === 'Washaway';
    if (x.category2 === 'False Alarm' || x.incidentType === 'FALSE ALARM' || x.incidentStatus === 'Safe') continue;
    if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) continue;
    out.push({ id: String(x.incidentNo ?? `${lat},${lon}`), type: String(x.incidentType ?? 'FIRE'), status: String(x.incidentStatus ?? ''),
      size: String(x.incidentSize ?? ''), lat, lon, updated: Number.isFinite(updated) ? updated : 0,
      kind: washaway ? 'washaway' : x.category1 === 'Fire' ? 'fire' : 'other', road: text(x.name), locality: text(x.incidentLocation),
      ...(Number.isInteger(x.resourceCount) && (x.resourceCount as number) >= 0 ? { resources: x.resourceCount as number } : {}),
      ...(startOf(x) !== null ? { started: startOf(x)! } : {}) });
  }
  return out;
}

/** Fires and washaways from the feed, the ones that matter on the way. */
export const readFeed = (json: unknown): Incident[] => readAll(json).filter((x) => x.kind !== 'other');

const NAMES: Record<string, string> = { GRASS: 'Grass fire', SCRUB: 'Scrub fire', FOREST: 'Forest fire', STRUCTURE: 'Structure fire', 'NON STRUCTURE': 'Non-structure fire', 'PLANNED BURN': 'Planned burn', WASHAWAY: 'Washaway' };
/** "Grass fire", from CFA's "GRASS". */
export function fireName(type: string): string {
  const t = type.trim().toUpperCase();
  if (NAMES[t]) return NAMES[t];
  const w = t.toLowerCase().replace(/^./, (c) => c.toUpperCase());
  return /fire|burn/i.test(t) ? w : `${w} fire`;
}

/** How far p is from the route, and how far along the route that is. */
function nearest(route: Route, p: Point): { d: number; at: number; on: Point } {
  let best = { d: Infinity, at: 0, on: route.points[0] };
  for (let i = 1; i < route.points.length; i++) {
    const a = route.points[i - 1], b = route.points[i];
    const [ax, ay] = offset(p, a), [bx, by] = offset(p, b), dx = bx - ax, dy = by - ay, L = dx * dx + dy * dy;
    const t = L ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / L)) : 0, d = Math.hypot(ax + t * dx, ay + t * dy);
    if (d < best.d) best = { d, at: route.along[i - 1] + t * (route.along[i] - route.along[i - 1]), on: { lat: a.lat + t * (b.lat - a.lat), lon: a.lon + t * (b.lon - a.lon) } };
  }
  return best;
}

/** Fires near the route, as warnings: "Grass fire", 400 m off the road, with its status and time from CFA under it. */
export function firesOn(route: Route, feed: IncidentFeed | null, now: number): Block[] {
  if (!feed || now - feed.fetched > FEED_STALE_MS || route.points.length < 2) return [];
  const end = route.points[route.points.length - 1];
  let s = Infinity, n = -Infinity, w = Infinity, e = -Infinity;
  for (const pt of route.points) {
    if (pt.lat < s) s = pt.lat; if (pt.lat > n) n = pt.lat;
    if (pt.lon < w) w = pt.lon; if (pt.lon > e) e = pt.lon;
  }
  const padLat = FIRE_M / 110540, padLon = FIRE_M / (111320 * Math.cos(((s + n) * 0.5 * Math.PI) / 180));
  const out: Block[] = [];
  for (const f of feed.items) {
    if (f.kind === 'other') continue; // a medical call or a rescue is no reason to slow down
    if (f.lat < s - padLat || f.lat > n + padLat || f.lon < w - padLon || f.lon > e + padLon) continue;
    const p = { lat: f.lat, lon: f.lon };
    if (metresBetween(p, end) < JOB_M) continue;
    const hit = nearest(route, p);
    if (hit.d > (f.kind === 'washaway' ? WASHAWAY_M : FIRE_M)) continue;
    const name = fireName(f.type), on = hit.d < 50;
    out.push({
      id: `i${f.id}`, at: hit.at, road: null, off: [hit.on],
      text: on ? `${name} on the road` : name, say: on ? `${name} on the road` : name,
      ...(!on && { beside: { text: `${showDistance(hit.d)} off the road`, say: `${sayDistance(hit.d)} off the road` } }),
      sig: [`i${f.id}`, f.type, f.status, f.size, on].join('|'),
      detail: `${[f.status, f.updated ? `updated ${when(f.updated)}` : ''].filter(Boolean).join(', ')} (CFA)`.trim(),
    });
  }
  return out.sort((a, b) => a.at - b.at);
}

/** "Started 14:10 · 17 resources", what CFA says of it beyond its place and update (D77); '' if nothing. */
export function incidentMore(i: Incident, now = Date.now()): string {
  return [i.started ? `started ${when(i.started, now)}` : '', i.resources !== undefined ? `${i.resources} ${i.resources === 1 ? 'resource' : 'resources'}` : '']
    .filter(Boolean).join(' · ').replace(/^./, (c) => c.toUpperCase());
}

/** What directions to it call it: "Grass fire, Glenelg Hwy". */
export function incidentName(i: Incident): string {
  const w = incidentWords(i, i);
  return [w.name, i.road ? nice(i.road) : i.locality ? nice(i.locality) : ''].filter(Boolean).join(', ');
}

/** What an incident's square and row say: "Grass fire", "going", "Bellarine Hwy, 4.2 km NW · updated 05:02". */
export function incidentWords(i: Incident, job: Point, now = Date.now()): { name: string; how: string; where: string } {
  const t = i.type.trim().toUpperCase();
  const name = i.kind !== 'other' ? fireName(i.type) : t === 'OTHER' || !t ? 'Other incident' : t[0] + t.slice(1).toLowerCase();
  // CFA's feed says SMALL of big fires too (D82), so that word is never shown.
  const how = [i.status, /small/i.test(i.size) ? '' : i.size].map((x) => x.trim().toLowerCase()).filter(Boolean).join(' · ');
  const place = [i.road, i.locality].map((x) => (x ? nice(x) : '')).filter(Boolean);
  const d = metresBetween(job, i);
  const off = d < 100 ? 'at the job' : `${showDistance(d)} ${compass(bearing(job, i))}`;
  return { name, how, where: [[...new Set(place), off].join(', '), i.updated ? `updated ${when(i.updated, now)}` : ''].filter(Boolean).join(' · ') };
}

/** The icon an incident gets on the maps (D22, docs/map-icons.md). */
export type IncidentIcon = 'fire' | 'building' | 'vehicle' | 'medical' | 'washaway' | 'other';
/** From CFA's own type. One Sizeup doesn't know is a flame if CFA files it under Fire, else the dot. */
export function iconOf(i: Incident): IncidentIcon {
  const t = i.type.trim().toUpperCase();
  if (i.kind === 'washaway') return 'washaway';
  if (i.kind === 'other') return /MEDICAL|ASSIST OTHER AGENCY|AMBULANCE/.test(t) ? 'medical' : 'other';
  if (t === 'STRUCTURE' || t === 'BUILDING') return 'building';
  if (/\b(CAR|VEHICLE|TRUCK|BUS)\b/.test(t)) return 'vehicle';
  return 'fire';
}
/** Filled while going: anything CFA hasn't called under control, contained or safe. */
export const going = (i: Incident) => /not yet/i.test(i.status) || !/under control|contained|safe/i.test(i.status);
/** Drawn bigger when CFA calls it large. */
export const large = (i: Incident) => /large/i.test(i.size);

/** When the feed was read, for the map's strip and the incidents map: old ones say so. */
export function feedRead(feed: IncidentFeed, now: number): { text: string; old: boolean } {
  const old = now - feed.fetched > FEED_STALE_MS;
  return { old, text: old ? `CFA · loaded ${clock(feed.fetched)}, ${ago(feed.fetched, now)}. It may be out of date.` : `CFA · loaded ${ago(feed.fetched, now)}` };
}

/** The incidents as map points (D22): each with its image, bigger when large, going ones drawn on top. */
export function incidentShapes(feed: IncidentFeed | null) {
  return {
    type: 'FeatureCollection' as const,
    features: (feed?.items ?? []).map((x, i) => ({
      type: 'Feature' as const, id: i,
      properties: { i, image: `incident-${iconOf(x)}-${going(x) ? 'going' : 'held'}`, size: large(x) ? 32 / 26 : 1, top: going(x) ? 1 : 0 },
      geometry: { type: 'Point' as const, coordinates: [x.lon, x.lat] },
    })),
  };
}

/** The incidents in a box, nearest the job first. */
export function incidentsIn(feed: IncidentFeed | null, job: Point, box: [west: number, south: number, east: number, north: number] | null): Incident[] {
  if (!feed) return [];
  const inside = (i: Incident) => !box || (i.lat >= box[1] && i.lat <= box[3] && i.lon >= box[0] && i.lon <= box[2]);
  return feed.items.filter(inside).sort((a, b) => metresBetween(job, a) - metresBetween(job, b));
}
