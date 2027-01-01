// Satellite hotspots from DEA Hotspots, Geoscience Australia (docs/hotspots.md, D20). A
// hotspot is a spot a satellite saw as hot: an estimate, never a fire edge or a warning.
// One request for the whole of Victoria, and one tiny one to see that the feed is working.
// Nothing about the job is sent. Pure.
import type { Point } from './location.ts';
import { metresBetween, offset, type Route, sayDistance, showDistance } from './nav/route.ts';
import type { Block } from './nav/way.ts';
import { bearing } from './water.ts';
import { compass } from './weather.ts';

const WFS = 'https://hotspots.dea.ga.gov.au/geoserver/wfs?service=WFS&version=2.0.0&request=GetFeature&typeNames=public:hotspots_three_days&outputFormat=application/json';
/** Victoria, with a margin into NSW and SA. The same box for every job. */
const BOX = 'latitude BETWEEN -39.3 AND -33.8 AND longitude BETWEEN 140.8 AND 150.1';
/** Hours of hotspots kept, and at most how many. */
export const HOURS = 12, MOST = 5000;
export const LIST_URL = `${WFS}&count=${MOST}&propertyName=latitude,longitude,satellite,sensor,product,start_dt,accuracy&CQL_FILTER=${encodeURIComponent(`hours_since_hotspot < ${HOURS} AND ${BOX}`)}`;
export const NEWEST_URL = `${WFS}&count=1&propertyName=load_dt&sortBy=load_dt+D`;

export type Hotspot = {
  lat: number; lon: number; satellite: string; /** When the satellite saw it, ms. */ seen: number; /** "± 2km", as DEA gives it. */ accuracy: string;
  /** "VIIRS", "MODIS", "AHI"; and DEA's product, such as "AFIMG" or "AFMOD". Empty if not given. */
  sensor?: string; product?: string;
};
export type HotspotFeed = {
  items: Hotspot[]; fetched: number;
  /** When the feed last loaded anything, anywhere in Australia, ms, or null if unknown. */
  newest: number | null;
};

/** Older than this, a hotspot is drawn as an outline. */
export const NEW_MS = 3 * 3600_000;
/** The feed loads something somewhere every few minutes: nothing for this long, it may have stopped. */
export const STOPPED_MS = 60 * 60_000;
/** A read older than this is not used. */
export const READ_STALE_MS = 30 * 60_000;
export const NEAR_JOB_M = 5000;

export function readHotspots(json: unknown, now: number): Hotspot[] {
  const rows = (json as { features?: { properties?: Record<string, unknown> }[] } | null)?.features;
  if (!Array.isArray(rows)) return [];
  const out: Hotspot[] = [];
  for (const f of rows) {
    const p = f?.properties ?? {}, lat = Number(p.latitude), lon = Number(p.longitude), seen = Date.parse(String(p.start_dt));
    if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180 || !Number.isFinite(seen)) continue;
    if (now - seen > HOURS * 3600_000) continue;
    out.push({ lat, lon, satellite: String(p.satellite ?? '').trim(), seen, accuracy: String(p.accuracy ?? '').trim(), sensor: String(p.sensor ?? '').trim(), product: String(p.product ?? '').trim() });
  }
  return oneEach(out);
}

/**
 * The pixel the satellite saw, across, in metres (F45, `docs/mockups/f45-hotspots.html` (not in the public copy)): from the
 * product where DEA's accuracy field would mislead (VIIRS AFMOD is the 750 m M band, still
 * labelled ± 0.375 km), else the accuracy field (VIIRS 375 m, MODIS 1 km, Himawari 2 km).
 * Null when neither says.
 */
export function pixelM(h: Hotspot): number | null {
  if (/VIIRS/i.test(h.sensor ?? '') && /AFMOD/i.test(h.product ?? '')) return 750;
  const km = Number(/([\d.]+)\s*km/i.exec(h.accuracy)?.[1]);
  return Number.isFinite(km) && km > 0 ? km * 1000 : null;
}

/** The same pass often comes twice, from NASA's processing and from Landgate's: this close in time, from one sensor on one satellite, with the centres inside each other's pixel, it is one. */
export const SAME_PASS_MS = 10 * 60_000;

/** One per sensor, pass and place, so the map doesn't show more heat than was seen. The sharper pixel is kept. */
export function oneEach(items: Hotspot[]): Hotspot[] {
  const byKey = new Map<string, { h: Hotspot; w: number }[]>();
  const kept = new Set<Hotspot>();
  const sharp = items.map((h) => ({ h, w: pixelM(h) })).sort((a, b) => (a.w ?? 1e9) - (b.w ?? 1e9));
  for (const { h, w } of sharp) {
    if (w === null) { kept.add(h); continue; }
    const k = `${h.satellite}|${h.sensor ?? ''}`;
    let bucket = byKey.get(k);
    if (!bucket) { bucket = []; byKey.set(k, bucket); }
    const dup = bucket.some((x) => Math.abs(x.h.seen - h.seen) <= SAME_PASS_MS && metresBetween(x.h, h) < Math.max(w, x.w) / 2);
    if (!dup) { bucket.push({ h, w }); kept.add(h); }
  }
  return items.filter((h) => kept.has(h)); // in the feed's own order
}

/** Both requests; null when the list can't be read. */
export async function fetchHotspots(fetchFn: typeof fetch = fetch, timeoutMs = 15_000, now = Date.now): Promise<HotspotFeed | null> {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), timeoutMs);
  const json = async (u: string) => { const r = await fetchFn(u, { signal: ctl.signal }); if (!r.ok) throw new Error(String(r.status)); return r.json(); };
  try {
    const [list, newest] = await Promise.all([json(LIST_URL), json(NEWEST_URL).catch(() => null)]);
    if (!Array.isArray((list as { features?: unknown } | null)?.features)) return null;
    const t = Date.parse(String(newest?.features?.[0]?.properties?.load_dt));
    return { items: readHotspots(list, now()), fetched: now(), newest: Number.isFinite(t) ? t : null };
  } catch {
    return null; // no signal: the last read stays until it is too old
  } finally {
    clearTimeout(timer);
  }
}

/** "Himawari-9", "NOAA-21", "Aqua". */
export function satelliteName(s: string): string {
  const t = s.toUpperCase();
  if (t.startsWith('HIMAWARI')) return t.replace('HIMAWARI', 'Himawari');
  if (t.startsWith('NOAA')) return t.replace(/^NOAA\s*/, 'NOAA-');
  return t.charAt(0) + t.slice(1).toLowerCase();
}
/** "within about 2 km", from DEA's "± 2km" or "± 0.375km". */
export function within(accuracy: string): string {
  const km = Number(/([\d.]+)\s*km/i.exec(accuracy)?.[1]);
  if (!Number.isFinite(km)) return 'position not known';
  return km < 1 ? `within about ${Math.round((km * 1000) / 50) * 50} m` : `within about ${km} km`;
}
/** "40 min ago", "3 h 10 min ago". */
export function age(ms: number): string {
  const m = Math.max(0, Math.round(ms / 60_000));
  return m < 60 ? `${m} min ago` : `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ''} ago`;
}

/** Usable now, or why not. */
export function feedState(f: HotspotFeed | null, now: number): 'ok' | 'none' | 'old' | 'stopped' {
  if (!f) return 'none';
  if (now - f.fetched > READ_STALE_MS) return 'old';
  if (f.newest !== null && now - f.newest > STOPPED_MS) return 'stopped';
  return 'ok';
}

/** For the maps: a point feature for each, marked new or old. */
export function hotspotShapes(f: HotspotFeed | null, now: number) {
  const items = feedState(f, now) === 'ok' ? f!.items : [];
  return { type: 'FeatureCollection' as const, features: items.map((h, i) => ({
    type: 'Feature' as const, id: i, geometry: { type: 'Point' as const, coordinates: [h.lon, h.lat] },
    properties: { old: now - h.seen > NEW_MS, i },
  })) };
}

/** For the maps close in: each hotspot as the square of ground its pixel covered (F45), biggest first so the sharper ones are drawn on top, newest last. */
export function hotspotSquares(f: HotspotFeed | null, now: number) {
  const items = feedState(f, now) === 'ok' ? f!.items : [];
  const rows = items.map((h, i) => ({ h, i, w: pixelM(h) })).filter((x): x is { h: Hotspot; i: number; w: number } => x.w !== null)
    .sort((a, b) => b.w - a.w || a.h.seen - b.h.seen);
  return { type: 'FeatureCollection' as const, features: rows.map(({ h, i, w }) => {
    const n = (w / 2) / 111_320, e = n / Math.cos((h.lat * Math.PI) / 180);
    const ring = [[h.lon - e, h.lat - n], [h.lon + e, h.lat - n], [h.lon + e, h.lat + n], [h.lon - e, h.lat + n], [h.lon - e, h.lat - n]];
    return { type: 'Feature' as const, id: i, geometry: { type: 'Polygon' as const, coordinates: [ring] }, properties: { old: now - h.seen > NEW_MS, i } };
  }) };
}

/** "about 375 m across", "about 2 km across". */
export function across(m: number): string {
  return m < 1000 ? `about ${Math.round(m / 25) * 25} m across` : `about ${Math.round(m / 100) / 10} km across`;
}

/** What the Job page says about hotspots near the job. */
export function nearJob(f: HotspotFeed | null, job: Point, now: number): { count: number; nearest: (Hotspot & { metres: number }) | null } {
  if (feedState(f, now) !== 'ok') return { count: 0, nearest: null };
  const near = f!.items.map((h) => ({ ...h, metres: metresBetween(job, h) })).filter((h) => h.metres <= NEAR_JOB_M).sort((a, b) => a.metres - b.metres);
  return { count: near.length, nearest: near[0] ?? null };
}

/** Flagged when this close to the route ahead; hotspots this close along the route are one warning. */
export const ROUTE_M = 1000, GROUP_M = 1000;
/** Within this of the end of the route, it is most likely the job itself. */
export const END_M = 300;

/** Hotspots near the route, grouped, as warnings: "Satellite hotspots", 600 m off the road. Never kept off by themselves. */
export function hotspotsOn(route: Route, f: HotspotFeed | null, now: number): Block[] {
  if (feedState(f, now) !== 'ok' || route.points.length < 2) return [];
  const end = route.points[route.points.length - 1];
  let s = Infinity, n = -Infinity, w = Infinity, e = -Infinity;
  for (const pt of route.points) {
    if (pt.lat < s) s = pt.lat; if (pt.lat > n) n = pt.lat;
    if (pt.lon < w) w = pt.lon; if (pt.lon > e) e = pt.lon;
  }
  const padLat = ROUTE_M / 110540, padLon = ROUTE_M / (111320 * Math.cos(((s + n) * 0.5 * Math.PI) / 180));
  const near = f!.items
    .filter((h) => h.lat >= s - padLat && h.lat <= n + padLat && h.lon >= w - padLon && h.lon <= e + padLon && metresBetween(h, end) >= END_M)
    .map((h) => ({ h, ...nearest(route, h) })).filter((x) => x.d <= ROUTE_M).sort((a, b) => a.at - b.at);
  const groups: (typeof near)[] = [];
  for (const x of near) { const g = groups.at(-1); if (g && x.at - g.at(-1)!.at <= GROUP_M) g.push(x); else groups.push([x]); }
  return groups.map((g) => {
    const close = g.reduce((a, b) => (b.d < a.d ? b : a)), newest = g.reduce((a, b) => (b.h.seen > a.h.seen ? b : a));
    const what = g.length > 1 ? 'Satellite hotspots' : 'Satellite hotspot', on = close.d < 50;
    return {
      id: `sat${Math.round(g[0].at / 250)}`, at: g[0].at, road: null, off: g.slice(0, 10).map((x) => x.on),
      text: on ? `${what} at the road` : what, say: on ? `${what} at the road` : what,
      ...(!on && { beside: { text: `${showDistance(close.d)} off the road`, say: `${sayDistance(close.d)} off the road` } }),
      // With its place, so dismissing one group never hides another seen on the same pass (X8). The same whichever way the route runs.
      sig: `sat|${g.length}|${newest.h.seen}|${Math.min(...g.map((x) => x.h.lat)).toFixed(3)},${Math.min(...g.map((x) => x.h.lon)).toFixed(3)}`,
      detail: `Estimate. ${satelliteName(newest.h.satellite)}, ${age(now - newest.h.seen)}`,
    };
  });
}

/** How far p is from the route, how far along the route that is, and the point on it. */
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

/** One tapped on the map, in words. */
export function hotspotWords(h: Hotspot, job: Point | null, now: number): { title: string; how: string } {
  const where = job ? ` ${showDistance(metresBetween(job, h))} ${compass(bearing(job, h))} of the job.` : '';
  const w = pixelM(h), by = `${h.sensor ? `${h.sensor} on ` : ''}${satelliteName(h.satellite)}`;
  if (w === null) return { title: 'Satellite hotspot', how: `Estimate, ${within(h.accuracy)}.${where} ${satelliteName(h.satellite)}, ${age(now - h.seen)}. DEA Hotspots, Geoscience Australia.` };
  return { title: 'Satellite hotspot', how: `A satellite saw heat here ${age(now - h.seen)}, somewhere in a square ${across(w)}. A fire could be anywhere in it, and smaller.${where} An estimate, from ${by}. DEA Hotspots, Geoscience Australia.` };
}
