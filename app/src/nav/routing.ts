// Routes worked out on the phone, from the routing file in the pack that holds the job.
import Routing from '../../modules/sizeup-routing';
import type { Point } from '../location.ts';
import { filesFor } from '../waterStore.ts';
import { metresBetween, parseRoute, type Route } from './route.ts';
import { startFrom } from './start.ts';

/** A start further than this from any road in the pack is outside the area. */
const START_MAX_M = 1000;

/**
 * A route, or null when there isn't one. what: "the job" or "the hydrant". heading: which way
 * the truck is going, when it is moving. avoid: points on roads to keep off.
 */
export async function findRoute(from: Point, to: Point, what: string, heading: number | null = null, avoid: Point[] = []): Promise<Route | null> {
  try {
    const f = await filesFor(to);
    if (!f) return null;
    await Routing.open(f.routing.uri.replace(/^file:\/\//, ''));
    const a = startFrom(from), start = heading === null ? a : { ...a, heading: Math.round(heading) % 360, heading_tolerance: 60 };
    const ask = { locations: [start, { lat: to.lat, lon: to.lon }], costing: 'auto', units: 'kilometers', ...(avoid.length ? { exclude_locations: avoid } : {}) };
    const r = parseRoute(JSON.parse(await Routing.route(JSON.stringify(ask))), to, what === 'the job' ? undefined : what);
    return typeof r === 'string' || metresBetween(a, r.points[0]) > START_MAX_M ? null : r;
  } catch {
    return null; // Valhalla says no by throwing: no road near one end, or no way through
  }
}
