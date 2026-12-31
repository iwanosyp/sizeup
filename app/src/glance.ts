// The Job page's glance rows (D24, docs/job-card.md): one big line and one small line each,
// in the order water, roads, conditions, fires nearby. Facts only, each saying how old it is
// when that matters.
import { feedState, type HotspotFeed, nearJob } from './hotspots.ts';
import { FEED_STALE_MS, type Incident, type IncidentFeed, incidentWords } from './incidents.ts';
import type { Point } from './location.ts';
import { ago as agoRoads, type NearClosure, roadClosed, type RoadSummary, works } from './roads.ts';
import { ago, clock } from './time.ts';
import { bearing, checkedText, dist, metresBetween, metresTo, mins, roadOf, type WaterResult } from './water.ts';
import { changeBetween, airWords, compass, type Forecast, gustWords, STALE_MS, windChange } from './weather.ts';

export type Line = {
  big: string;
  small: string | null;
  /** A wind change or a closure: said in magenta, as on the map (D23). */
  stop?: string | null;
};

/** One thing on the way, for the Job page: text "Road closed in 500 m", and apart from it the road's name and the rest. */
export type OnWay = { text: string; road: string | null; more: string | null; quiet: boolean; power: boolean };
/** All of one, in a line: "Road closed in 500 m, High Street, Drysdale". */
export const wayText = (w: OnWay) => `${w.text}${w.road ? `, ${w.road}` : ''}${w.more ? `. ${w.more}` : ''}`;
/** Power lines are one count from two of them up: a rural drive can go under twenty (U2). */
export const powerCount = (list: OnWay[]) => { const n = list.filter((w) => w.power).length; return n > 1 ? `${n} power lines cross the route` : null; };

/** The icon beside On the way: what its big line is about (D95, U6). */
export const wayIcon = (big: string): 'closed' | 'flame' | 'road' => (/^(road )?closed/i.test(big) ? 'closed' : /fire|hotspot/i.test(big) ? 'flame' : 'road');

/** On the way (U1): the first thing that can stop the truck, never a power line or a crossing ahead of it. Null when there is nothing. */
export function wayLine(list: OnWay[], keptOff: string[], oneIn: boolean): Line | null {
  const lines = powerCount(list), rest = lines ? list.filter((w) => !w.power) : list;
  const first = rest.find((w) => !w.quiet), quiet = rest.find((w) => w.quiet);
  const big = first?.text ?? keptOff[0] ?? quiet?.text ?? lines;
  if (!big) return null;
  const more = rest.length + keptOff.length - (big === lines ? 0 : 1);
  const road = first ? first.road : keptOff.length ? null : quiet?.road;
  return { big, small: [road, oneIn ? 'One road in' : null, more > 0 ? `${more} more` : null, big === lines ? null : lines].filter(Boolean).join(' · ') || null };
}

/** On the way, with the part there is no road data for (X5): said on the closed row, and a row of its own when nothing else is on the way. */
export const withGap = (line: Line | null, note: string | null): Line | null => (!note ? line : line ? { ...line, small: [line.small, note].filter(Boolean).join(' · ') } : { big: note, small: null });

/** Fires nearby now: within this of the job. */
export const FIRES_M = 5000;

export function waterLine(r: WaterResult | null, busy: boolean, problem: string | null, mapped: boolean): Line {
  if (!r) return { big: busy ? 'Finding the nearest hydrants...' : problem ?? 'Water not found yet', small: null };
  const h = r.hydrants;
  if (!h.length) return { big: 'No hydrant mapped within 30 km', small: 'In the water data on this phone' };
  const w = h[0];
  const road = roadOf(w);
  const big = road ? `${dist(road.metres)} by road, ${mins(road.seconds)}` : `${dist(w.line)} ${compass(w.bearing)}, straight line`;
  const far = h.slice(0, 3).reduce((m, x) => Math.max(m, metresTo(x)), 0);
  const count = Math.min(3, h.length);
  const tank = mapped && r.mapped[0] ? ` · ${r.mapped[0].kind} ${dist(r.mapped[0].line)}, unverified` : '';
  // A count of mapped points near the job (D84 plan step 1): nothing about mains, pressure or flow.
  const n = r.within500 ?? 0;
  const many = n ? `${n} mapped hydrant${n === 1 ? '' : 's'} within 500 m` : `${count === 1 ? '1 hydrant' : `${count} hydrants`} within ${dist(far)}`;
  const seen = checkedText(w.verified);
  return { big, small: `${many}${seen ? ` · ${seen}` : ''}${tank}` };
}

/** "2 roads closed", as the count on the map says it. */
export const closedWords = (n: number) => `${n} road${n === 1 ? '' : 's'} closed`;

export function roadsLine(r: RoadSummary | null, closures: NearClosure[] | null, fetched: number | null, note: string | null, now: number, problem: string | null = null): Line {
  const big = r ? (r.access ? r.access.text : 'No road within 150 m in the data') : problem ?? 'Loading roads';
  const warns = r ? r.notes.filter((n) => n.warn).length : 0;
  // Planned works (D81) are counted apart and never make the line a stop: they mostly let emergency vehicles through.
  const real = closures?.filter((c) => !works(c)) ?? null, planned = closures?.filter(works) ?? [];
  const near = real?.[0], read = fetched ? `, loaded ${agoRoads(now - fetched)}` : '';
  // DTP has only what was reported to it, so none on record is not the same as none.
  const shut = closures === null ? (note ?? 'Loading closures')
    : !real!.length ? `${planned.length ? `${planned.length} planned works` : 'None reported to DTP'} within 15 km${read}. Council closures may be missing`
    : null;
  // In the same words as the count on the map: a hazard is not a closed road.
  const shutN = real?.filter(roadClosed).length ?? 0, hazards = (real?.length ?? 0) - shutN;
  const count = [shutN ? closedWords(shutN) : null, hazards ? `${hazards} hazard${hazards === 1 ? '' : 's'}` : null].filter(Boolean).join(', ');
  const stop = near ? `${count}, nearest ${dist(near.metres)}` : null;
  const also = near && planned.length ? `${planned.length} planned works` : null;
  const small = [r?.wayIn?.one ? r.wayIn.text : null, warns ? `${warns} to know within 2 km` : null, also, shut].filter(Boolean).join(' · ') || null;
  return { big, small, stop };
}

export function windLine(f: Forecast | null, busy: boolean, problem: string | null, now: number): Line {
  if (!f) return { big: busy ? 'Loading the forecast...' : 'No forecast yet', small: problem ? 'Get a new forecast once there is signal' : null };
  const old = now - f.fetchedAt > STALE_MS;
  const c = windChange(f, 6 * 3600_000);
  const big = `${compass(f.now.dir)} ${f.now.speed} km/h${gustWords(f.now.gust)}`;
  const small = [airWords(f.now), old ? `forecast ${ago(f.fetchedAt, now)}, old` : `forecast ${ago(f.fetchedAt, now)}`].filter(Boolean).join(' · ');
  return { big, small, stop: c ? `Change between ${changeBetween(f, c, clock, now)}, to ${compass(c.to)} ${c.speed}${gustWords(c.gust)}` : null };
}

/** Whether the last try at each feed failed. Until the first try ends it is loading, not missing (U13). */
export type Failed = { fires?: boolean; hotspots?: boolean };

/** CFA's incidents within 5 km, nearest first. */
export function firesNear(feed: IncidentFeed | null, job: Point): (Incident & { metres: number })[] {
  if (!feed) return [];
  return feed.items.map((i) => ({ ...i, metres: metresBetween(job, i) })).filter((i) => i.metres <= FIRES_M).sort((a, b) => a.metres - b.metres);
}

export function firesLine(feed: IncidentFeed | null, spots: HotspotFeed | null, job: Point, now: number, failed: Failed = {}): Line {
  const near = firesNear(feed, job);
  const old = feed ? now - feed.fetched > FEED_STALE_MS : false;
  const big = !feed ? (failed.fires ? "CFA's incidents couldn't load" : "Loading CFA's incidents")
    : near.length ? `${incidentWords(near[0], job).name}, ${dist(near[0].metres)} ${compass(bearing(job, near[0]))}`
    // An old read can't say there are none now (R5).
    : old ? `CFA's incidents loaded ${ago(feed.fetched, now)}`
    : 'No incidents within 5 km';
  const more = near.length > 1 ? `${near.length - 1} more within 5 km` : null;
  const state = feedState(spots, now), { count } = nearJob(spots, job, now);
  const hot = state === 'none' ? (failed.hotspots ? "Satellite hotspots couldn't load" : 'Loading satellite hotspots') : state !== 'ok' ? 'Satellite hotspots out of date' : count ? `${count === 1 ? '1 hotspot' : `${count} hotspots`} within 5 km (estimates)` : 'No hotspots within 5 km';
  return { big, small: [more, old && near.length ? `incidents loaded ${ago(feed!.fetched, now)}` : null, hot].filter(Boolean).join(' · ') };
}
