// Pulling up: which side of the job a truck is on for the wind. Kept from the branch
// claude/upbeat-knuth-0gcc5z (26 Dec 2026) so that branch can go. Not used by the app yet; its screen is app/kept/Park.tsx.txt.
// "Pulling up" (roadmap N8, D10): where the truck is against the job and the wind.
// Facts about the spot the crew picked, never a better spot. Pure.
import type { Point } from '../location.ts';
import { turn } from '../weather.ts';
import { metresBetween } from './route.ts';

/** Upwind and downwind each reach this far either side of the wind; the rest is side on. */
export const HALF_CONE = 60;
/** Nearer than this, the job pin and the GPS are not exact enough to say which side. */
export const TOO_CLOSE_M = 30;
/** Slower than this, the wind's direction means little. */
export const LIGHT_KMH = 5;

export type Side = 'Upwind' | 'Side on' | 'Downwind' | 'Light wind' | 'At the job';

export function bearingTo(a: Point, b: Point): number {
  const x = (b.lon - a.lon) * Math.cos((a.lat * Math.PI) / 180), y = b.lat - a.lat;
  return ((Math.atan2(x, y) * 180) / Math.PI + 360) % 360;
}

/** Which side of the job the truck is on, for a wind blowing from dir. */
export function sideOf(job: Point, truck: Point, dir: number, speed: number): Side {
  if (metresBetween(job, truck) < TOO_CLOSE_M) return 'At the job';
  if (speed < LIGHT_KMH) return 'Light wind';
  const off = turn(dir, bearingTo(job, truck)); // 0: the truck is where the wind comes from
  return off <= HALF_CONE ? 'Upwind' : off >= 180 - HALF_CONE ? 'Downwind' : 'Side on';
}

/** The downwind side of the job as a shape for the map, r metres long. */
export function downwindCone(job: Point, dir: number, r: number): object {
  const at = (b: number) => [
    job.lon + (r * Math.sin((b * Math.PI) / 180)) / (111320 * Math.cos((job.lat * Math.PI) / 180)),
    job.lat + (r * Math.cos((b * Math.PI) / 180)) / 110540,
  ];
  const arc = Array.from({ length: 13 }, (_, i) => at(dir + 180 - HALF_CONE + (i * HALF_CONE) / 6));
  const o = [job.lon, job.lat];
  return { type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [[o, ...arc, o]] } };
}
