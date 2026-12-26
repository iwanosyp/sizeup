// The short words on the job map (docs/directions-first.md): warnings that change what the
// crew does, and the strip for one water point. Facts only. Pure.
import { away, closureTitle, type NearClosure, type RoadSummary } from './roads.ts';
import { clock } from './time.ts';
import { checkedText, dist, kindLabel, mins, PARTIAL, type Ranked, type WaterPoint } from './water.ts';
import type { WaterState } from './waterStore.ts';
import { compass, type Forecast, windChange } from './weather.ts';

export type MapNote = { key: string; text: string; /** Solid: it changes what you do. */ stop: boolean };

/** Is this road access ordinary: a sealed road at the job? Then the map says nothing about it. */
const ordinary = (text: string) => /\bsealed\b/.test(text) && !/\bunsealed\b/.test(text);

/** Warnings, most pressing first. Anything normal says nothing. The full lists are on the Job page. */
export function mapNotes(f: Forecast | null, roads: { summary: RoadSummary | null; closures: NearClosure[] | null }): MapNote[] {
  const out: MapNote[] = [];
  const change = f ? windChange(f) : null;
  if (change) out.push({ key: 'wind', text: `${compass(change.to)} ${change.speed} at ${clock(change.t)}`, stop: true });
  for (const x of roads.closures ?? []) out.push({ key: `c${x.id}`, text: `${closureTitle(x)}, ${away(x.metres)}`, stop: true });
  const r = roads.summary;
  for (const n of r?.notes ?? []) if (n.warn) out.push({ key: n.key, text: `${n.text}, ${away(n.metres)}`, stop: false });
  if (r?.access && !ordinary(r.access.text)) out.push({ key: 'access', text: r.access.text, stop: false });
  if (r && !r.access) out.push({ key: 'access', text: 'No road mapped within 150 m', stop: false });
  return out;
}

/**
 * Routing starts at the nearest road, so for a job well off the road "by road" can come out
 * shorter than the straight line. Then the straight line is the honest distance.
 */
const byRoad = (w: WaterPoint | Ranked) => ('road' in w && w.road && dist(w.road.metres) === dist(Math.max(w.road.metres, w.line)) ? w.road : null);

/** The label on a numbered hydrant, and which way it was measured. */
export const hydrantDistance = (w: Ranked) => dist(byRoad(w)?.metres ?? w.line);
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
