// Closures, hazards, limits and fords for the deployment map (N17, D47). There is no job to
// measure from, so distances and the count are from the truck, else the Staging mark. The map
// is moved about more than a job's, so limits are read where it is looking as well as round the
// truck. Nothing about where the truck is leaves the phone: DTP's file is for the whole state.
import { useEffect, useMemo, useRef } from 'react';
import { metres, type Point } from './location.ts';
import { metresPer, type Size, type View } from './mapView.ts';
import { closureMarks, joinMarks, limitMarks, type RoadMark } from './roadMarks.ts';
import { CLOSURE_M, CLOSURES_MS, CLOSURES_STALE_MS } from './roads.ts';
import { useLimits, useRoads } from './roadsStore.ts';
import type { Truck } from './truck.ts';

/** The last point given, until the new one is this far from it: a moving truck doesn't start everything again. */
export function useHeld(p: Point | null, far: number): Point | null {
  const held = useRef<Point | null>(null);
  if (p && (!held.current || metres(held.current, p) > far)) held.current = { lat: p.lat, lon: p.lon };
  return held.current;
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
  const roads = useRoads(near), there = useLimits(looking);
  const { refresh } = roads;
  useEffect(() => { const t = setInterval(refresh, CLOSURES_MS); return () => clearInterval(t); }, [refresh]);

  const old = !roads.fetched || now - roads.fetched > CLOSURES_STALE_MS, day = new Date(now).toDateString();
  const reported = useMemo(() => (hazards && !old ? closureMarks(at, roads.snapshot?.items ?? [], now) : []),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [at, hazards, old, roads.snapshot, day]);
  const mapped = useMemo(() => (limits ? joinMarks(
    limitMarks(at, roads.limits?.roads ?? [], roads.limits?.spots ?? [], now, truck, roads.source),
    limitMarks(at, there.limits?.roads ?? [], there.limits?.spots ?? [], now, truck, there.source)) : []),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [at, limits, roads.limits, roads.source, there.limits, there.source, truck, day]);
  const marks = useMemo(() => [...mapped, ...reported], [mapped, reported]);
  // No marks because there is nothing to go by is not the same as nothing there: the map says which.
  const notes = [hazards && old && (roads.fetched || roads.closureNote) ? 'Road closures not loaded' : null, limits && there.missing ? 'Limits and fords not loaded' : null].filter((t) => t !== null);
  return { marks, notes, zoomIn: limits && !there.missing && pastLimits(looking, view, size) };
}
