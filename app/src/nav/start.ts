// Where a route starts, when the truck's own position gives a bad start.
import type { Point } from '../location.ts';
import { metresBetween } from './route.ts';

/** Wallington station: just before the gap in the median outside (trucks can cross it: Alex, 24 Dec 2026). */
const WAYS_OUT = [{ station: { lat: -38.21903, lon: 144.52823 }, leaveBy: { lat: -38.21903, lon: 144.52835 } }];

export function startFrom(p: Point): Point {
  return WAYS_OUT.find((s) => metresBetween(s.station, p) < 40)?.leaveBy ?? p;
}
