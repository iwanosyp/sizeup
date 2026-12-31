// The short words on the job map (docs/directions-first.md): the job's own road, and the strip for one water point. Facts only. Pure.
import type { RoadSummary } from './roads.ts';
import { checkedText, dist, kindLabel, metresTo, mins, PARTIAL, roadOf, type Ranked, type WaterPoint } from './water.ts';
import type { WaterState } from './waterStore.ts';
import { compass } from './weather.ts';

/** Is this road access ordinary: a sealed road at the job? Then the map says nothing about it. */
const ordinary = (text: string) => /\bsealed\b/.test(text) && !/\bunsealed\b/.test(text);

/** The job's own road, when it is worth knowing about. Closures and limits are drawn where they are (roadMarks.ts). */
export const NO_ROAD = 'No road mapped within 150 m';
export function accessNote(r: RoadSummary | null): string | null {
  if (!r) return null;
  if (!r.access) return NO_ROAD;
  const one = r.wayIn?.one ? r.wayIn.text : null;
  return [ordinary(r.access.text) ? null : r.access.text, one].filter(Boolean).join('. ') || null;
}

const byRoad = (w: WaterPoint | Ranked) => ('road' in w ? roadOf(w) : null);

/** The label on a numbered hydrant, and which way it was measured. */
export const hydrantDistance = (w: Ranked) => dist(metresTo(w));
export const hydrantHow = (w: Ranked) => `${hydrantDistance(w)} ${byRoad(w) ? 'by road' : 'in a straight line'}`;

export type Picked = { point: WaterPoint | Ranked; /** Hydrant 1 or 2, when it has a number. */ n?: number; line: number; bearing: number };

/** One water point in words, for the strip above the bar. */
export function strip({ point: w, n, line, bearing }: Picked): { title: string; how: string; source: string } {
  const road = byRoad(w);
  const how = road ? `${dist(road.metres)} by road, ${mins(road.seconds)}` : `${dist(line)} ${compass(bearing)}, in a straight line`;
  if (w.kind !== 'hydrant') return { title: `Unverified ${kindLabel[w.kind].toLowerCase()}`, how, source: 'Vicmap, mapped from aerial photos and never checked. It may be dry, private or have no access.' };
  const checked = checkedText(w.verified);
  return { title: n ? `Hydrant ${n}` : 'Hydrant', how, source: `Vicmap${checked ? `, ${checked}` : ''}. Check it works.` };
}

/** What the bar says about water, when the map alone does not say it. */
export function waterNote({ result: r, busy, problem }: WaterState): string | null {
  if (problem) return problem;
  if (!r) return busy ? 'Finding hydrants...' : null;
  if (!r.hydrants.length) return r.partial ? 'Finding hydrants...' : 'No hydrant in the data within 30 km.';
  if (r.partial) return PARTIAL;
  return r.by === 'line' ? 'Hydrant distances are in a straight line, not by road.' : null;
}

/**
 * What an unverified tank or dam is, and where it comes from (F42): Vicmap's own layer and
 * feature number, so anyone can look it up, and the pack it was read from once known.
 */
export function aboutWater(w: { id: number; kind: WaterPoint['kind'] }, from: string | null): { what: string; source: string } {
  const what = w.kind === 'tank'
    ? 'Vicmap maps this as a water tank, from aerial photos. Nobody has checked it is there, has water, or that a truck can reach it or draw from it.'
    : 'Vicmap maps this as a dam, from aerial photos. Nobody has checked it holds water, or that a truck can reach it.';
  const layer = w.kind === 'tank' ? 'water structures' : 'water points';
  return { what, source: `Vicmap Hydro, © State of Victoria (CC BY 4.0): ${layer}, feature ${w.id}.${from ? ` ${from}.` : ''}` };
}
