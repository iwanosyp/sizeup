// Closures, hazards, limits and fords for the deployment map (N17, D47). There is no job to
// measure from, so distances and the count are from the truck, else the Staging mark. The map
// is moved about more than a job's, so limits are read where it is looking as well as round the
// truck. Nothing about where the truck is leaves the phone: DTP's file is for the whole state.
import { useEffect, useMemo, useRef } from 'react';
import { metres, type Point } from './location.ts';
import { boundsOf, metresPer, type Size, type View } from './mapView.ts';
import { closureMarks, joinMarks, limitMarks, type RoadMark } from './roadMarks.ts';
import { CLOSURE_M, CLOSURES_MS, CLOSURES_STALE_MS, ended } from './roads.ts';
import { useLimits, useRoads } from './roadsStore.ts';
import { districts, victoriaHere } from './basemap.ts';
import { districtNear, label } from './packs.ts';
import type { Truck } from './truck.ts';

/** The last point given, until the new one is this far from it: a moving truck doesn't start everything again. */
export function useHeld(p: Point | null, far: number): Point | null {
  const held = useRef<Point | null>(null);
  if (p && (!held.current || metres(held.current, p) > far)) held.current = { lat: p.lat, lon: p.lon };
  return held.current;
}

/**
 * Why there are no limits where the map is looking: a district not on the phone, or none at all (V1).
 * Nothing when the middle is over water but Victoria is on the screen: a bay has no roads (F41).
 */
/** How the note starts, so a map already saying the district is missing can leave it out (one notice for one cause). */
export const NO_LIMITS = 'No limits or fords here';

export function noLimits(p: Point, box: number[]): string | null {
  const d = districtNear(districts, p);
  return d ? `${NO_LIMITS}: ${label(d)} isn't on this phone` : victoriaHere(p, box) ? null : `${NO_LIMITS}: outside Victoria`;
}

/** The screen shows further than limits were read from `at`, so some may be missing at its edges. */
export const pastLimits = (at: Point, v: View, s: Size) => metres(at, v) + (Math.hypot(s.w, s.h) / 2) * metresPer(v.lat, v.zoom) > CLOSURE_M;

type Ask = {
  /** The truck, else the Staging mark; null when neither is known. */
  from: Point | null;
  /** Where the map is, once it has stopped. */
  view: View; size: Size;
  hazards: boolean; limits: boolean;
  truck: Truck | null; now: number;
};

export function useDeploymentRoads({ from, view, size, hazards, limits, truck, now }: Ask): { marks: RoadMark[]; notes: string[]; zoomIn: boolean } {
  const looking = useHeld(view, 4000)!, near = useHeld(from, 2000) ?? looking, at = useHeld(from, 100) ?? looking;
  const same = looking === near;
  const roads = useRoads(near, true), there = useLimits(same ? null : looking);
  const { refresh } = roads;
  useEffect(() => { const t = setInterval(refresh, CLOSURES_MS); return () => clearInterval(t); }, [refresh]);

  const old = !roads.fetched || now - roads.fetched > CLOSURES_STALE_MS, day = new Date(now).toDateString();
  const reported = useMemo(() => (hazards && !old ? closureMarks(at, roads.snapshot?.items ?? [], now) : []),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [at, hazards, old, roads.snapshot, ended(roads.snapshot?.items, now), day]);
  const mapped = useMemo(() => (limits ? joinMarks(
    limitMarks(at, roads.limits?.roads ?? [], roads.limits?.spots ?? [], now, truck, roads.source),
    limitMarks(at, there.limits?.roads ?? [], there.limits?.spots ?? [], now, truck, there.source)) : []),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [at, limits, roads.limits, roads.source, there.limits, there.source, truck, day]);
  const marks = useMemo(() => [...mapped, ...reported], [mapped, reported]);
  const missing = (same && !roads.limits && !!roads.problem) || there.missing;
  // No marks because there is nothing to go by is not the same as nothing there: the map says which.
  const notes = [hazards && old && (roads.fetched || roads.closureNote) ? 'Road closures not loaded' : null, limits && missing ? noLimits(view, boundsOf(view, size)) : null].filter((t) => t !== null);
  return { marks, notes, zoomIn: limits && !missing && pastLimits(looking, view, size) };
}
