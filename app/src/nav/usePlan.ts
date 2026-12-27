// A route from somewhere other than the phone (D54): the member's station, or a start they chose,
// for when the phone gives no position. Only to look at, with its time and distance: nothing is
// spoken and no truck is drawn. Directions take over as soon as there is a position.
import { useCallback, useEffect, useRef, useState } from 'react';
import type { Point } from '../location.ts';
import type { Route } from './route.ts';
import { findRoute } from './routing.ts';
import { sameWay } from './way.ts';

/** station: from Settings. Otherwise chosen for this job. */
export type Start = { name: string; point: Point; station: boolean };
export type Plan = { from: Start; to: Point; /** Null when there is no way from there on the maps on this phone. */ route: Route | null };
type Live = { plan: Plan | null; avoid: Point[]; busy: boolean };

export function usePlan(from: Start | null, to: Point | null) {
  const [plan, setPlan] = useState<Plan | null>(null);
  const live = useRef<Live>({ plan: null, avoid: [], busy: false });
  const key = from && to ? [from.point.lat, from.point.lon, from.station, from.name, to.lat, to.lon].join() : '';
  useEffect(() => {
    const l: Live = { plan: null, avoid: [], busy: true };
    live.current = l;
    setPlan(null);
    if (!from || !to) return;
    findRoute(from.point, to, 'the job').then((route) => {
      if (live.current !== l) return;
      l.busy = false; l.plan = { from, to, route };
      setPlan(l.plan);
    });
    return () => { live.current = { plan: null, avoid: [], busy: true }; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  /** As in useDrive: null when it wasn't tried, false when there is no other way. */
  const goAround = useCallback(async (off: Point[]): Promise<boolean | null> => {
    const l = live.current, p = l.plan;
    if (!p?.route || l.busy) return null;
    l.busy = true;
    const avoid = [...l.avoid, ...off].slice(-50), route = await findRoute(p.from.point, p.to, 'the job', null, avoid);
    l.busy = false;
    if (live.current !== l) return null;
    if (!route || sameWay(p.route, route, off)) return false;
    l.avoid = avoid; l.plan = { ...p, route };
    setPlan(l.plan);
    return true;
  }, []);
  return { plan: key ? plan : null, goAround };
}
