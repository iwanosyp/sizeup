// Routes worked out on the phone: from the statewide routing file when it is on the phone (D78),
// so a route can cross district lines, else from the routing file in the pack that holds the job.
import Routing from '../../modules/sizeup-routing';
import type { Point } from '../location.ts';
import { onBeforePacksChange, onPacksChanged, vicRouting } from '../packStore.ts';
import { filesFor } from '../waterStore.ts';
import { metresBetween, parseRoute, type Route } from './route.ts';
import { startFrom } from './start.ts';

// Close open Valhalla tiles before or after a pack update/removal so the new routing.tar is loaded (B26).
const closeRouting = () => { return Routing.close().catch(() => {}); };
onBeforePacksChange?.(closeRouting);
onPacksChanged(() => { void closeRouting(); });

/** A start further than this from any road in the pack is outside the area. */
const START_MAX_M = 1000;
/** A route that ends further than this from the place asked for goes somewhere else: no route (D76). */
export const END_MAX_M = 1000;

/**
 * A route, or null when there isn't one. what: "the job" or "the hydrant". heading: which way
 * the truck is going, when it is moving. avoid: points on roads to keep off.
 */
export async function findRoute(from: Point, to: Point, what: string, heading: number | null = null, avoid: Point[] = []): Promise<Route | null> {
  try {
    // filesFor gives the statewide file when it is on the phone; with no district pack for the
    // job, the statewide file alone still finds the way there.
    const tar = (await filesFor(to))?.routing ?? (await vicRouting())?.file;
    if (!tar) return null;
    await Routing.open(tar.uri.replace(/^file:\/\//, ''));
    const a = startFrom(from), start = heading === null ? a : { ...a, heading: Math.round(heading) % 360, heading_tolerance: 60 };
    const ask = { locations: [start, { lat: to.lat, lon: to.lon }], costing: 'auto', units: 'kilometers', ...(avoid.length ? { exclude_locations: avoid } : {}) };
    const r = parseRoute(JSON.parse(await Routing.route(JSON.stringify(ask))), to, what === 'the job' ? undefined : what);
    return typeof r === 'string' || metresBetween(a, r.points[0]) > START_MAX_M || metresBetween(to, r.points[r.points.length - 1]) > END_MAX_M ? null : r;
  } catch {
    return null; // Valhalla says no by throwing: no road near one end, or no way through
  }
}
