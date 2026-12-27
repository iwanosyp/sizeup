// The Job page's glance rows (D24, docs/job-card.md): one big line and one small line each,
// in the order water, roads, conditions, fires nearby. Facts only, each saying how old it is
// when that matters.
import { feedState, type HotspotFeed, nearJob } from './hotspots.ts';
import { FEED_STALE_MS, type Incident, type IncidentFeed, incidentWords } from './incidents.ts';
import type { Point } from './location.ts';
import { ago as agoRoads, type NearClosure, roadClosed, type RoadSummary } from './roads.ts';
import { ago, clock } from './time.ts';
import { bearing, dist, metresBetween, metresTo, mins, roadOf, type WaterResult } from './water.ts';
import { compass, type Forecast, STALE_MS, windChange } from './weather.ts';

export type Line = {
  big: string;
  small: string | null;
  /** A wind change or a closure: said in magenta, as on the map (D23). */
  stop?: string | null;
};

/** Fires nearby now: within this of the job. */
export const FIRES_M = 5000;

export function waterLine(r: WaterResult | null, busy: boolean, problem: string | null, mapped: boolean): Line {
  if (!r) return { big: busy ? 'Finding the nearest hydrants...' : problem ?? 'Water not found yet', small: null };
  const h = r.hydrants;
  if (!h.length) return { big: 'No hydrants within 30 km', small: 'In the water data on this phone' };
  const w = h[0];
  const road = roadOf(w);
  const big = road ? `${dist(road.metres)} by road, ${mins(road.seconds)}` : `${dist(w.line)} ${compass(w.bearing)}, straight line`;
  const far = h.slice(0, 3).reduce((m, x) => Math.max(m, metresTo(x)), 0);
  const count = Math.min(3, h.length);
  const tank = mapped && r.mapped[0] ? ` · ${r.mapped[0].kind} ${dist(r.mapped[0].line)}, unverified` : '';
  return { big, small: `${count === 1 ? '1 hydrant' : `${count} hydrants`} within ${dist(far)}${tank}` };
}

export function roadsLine(r: RoadSummary | null, closures: NearClosure[] | null, fetched: number | null, note: string | null, now: number): Line {
  const big = r ? (r.access ? r.access.text : 'No road within 150 m in the data') : 'Roads not read yet';
  const warns = r ? r.notes.filter((n) => n.warn).length : 0;
  const near = closures?.[0];
  const shut = closures === null ? (note ?? 'Closures not read yet')
    : !closures.length ? `No closures within 15 km${fetched ? `, read ${agoRoads(now - fetched)}` : ''}`
    : null;
  // In the same words as the count on the map: a hazard is not a closed road.
  const shutN = closures?.filter(roadClosed).length ?? 0, hazards = (closures?.length ?? 0) - shutN;
  const count = [shutN ? `${shutN} closed` : null, hazards ? `${hazards} hazard${hazards === 1 ? '' : 's'}` : null].filter(Boolean).join(', ');
  const stop = near ? `${count}, nearest ${dist(near.metres)}` : null;
  const small = [warns ? `${warns} to know within 2 km` : null, shut].filter(Boolean).join(' · ') || null;
  return { big, small, stop };
}

export function windLine(f: Forecast | null, busy: boolean, problem: string | null, now: number): Line {
  if (!f) return { big: busy ? 'Getting the forecast...' : 'No forecast yet', small: problem ? 'Get a new forecast once there is signal' : null };
  const old = now - f.fetchedAt > STALE_MS;
  const c = windChange(f, 6 * 3600_000);
  const big = `${compass(f.now.dir)} ${f.now.speed}, gusts ${f.now.gust}`;
  const small = [`${f.now.temp}°C, ${f.now.rh}%`, old ? `forecast ${ago(f.fetchedAt, now)}, old` : `forecast ${ago(f.fetchedAt, now)}`].join(' · ');
  return { big, small, stop: c ? `Change ${clock(c.t)} to ${compass(c.to)} ${c.speed}, gusts ${c.gust}` : null };
}

/** CFA's incidents within 5 km, nearest first. */
export function firesNear(feed: IncidentFeed | null, job: Point): (Incident & { metres: number })[] {
  if (!feed) return [];
  return feed.items.map((i) => ({ ...i, metres: metresBetween(job, i) })).filter((i) => i.metres <= FIRES_M).sort((a, b) => a.metres - b.metres);
}

export function firesLine(feed: IncidentFeed | null, spots: HotspotFeed | null, job: Point, now: number): Line {
  const near = firesNear(feed, job);
  const old = feed ? now - feed.fetched > FEED_STALE_MS : false;
  const big = !feed ? "CFA's incidents not read yet"
    : near.length ? `${incidentWords(near[0], job).name}, ${dist(near[0].metres)} ${compass(bearing(job, near[0]))}`
    : 'No incidents within 5 km';
  const more = near.length > 1 ? `${near.length - 1} more within 5 km` : null;
  const state = feedState(spots, now), { count } = nearJob(spots, job, now);
  const hot = state !== 'ok' ? 'Hotspots not read' : count ? `${count === 1 ? '1 hotspot' : `${count} hotspots`} within 5 km (estimates)` : 'No hotspots within 5 km';
  return { big, small: [more, old ? `CFA read ${ago(feed!.fetched, now)}` : null, hot].filter(Boolean).join(' · ') };
}
