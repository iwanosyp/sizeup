// B10: Strike team Fill and Last spot helpers (docs/strike-team.md).
// Fill lists the crew's own fill points first, separate from hydrants and unverified water (D8).
// Last spot points back to the current Working mark, always showing its time and any nearby fire marks.
import { ageOf, FIRE, type Mark, markName } from './deployment.ts';
import type { Point } from './location.ts';
import { metresBetween } from './nav/route.ts';
import { clock } from './time.ts';
import { bearing, dist } from './water.ts';
import { compass } from './weather.ts';

/** Fire marks within this distance of the Working mark are flagged on Last spot. */
export const NEAR_FIRE_M = 2000;

export type FillMark = { mark: Mark; metres: number | null; bearing: number | null; age: string; old: boolean };

/** The crew's own Fill point marks, nearest first when `from` is known. */
export function fillPoints(marks: readonly Mark[], from: Point | null, now: number): FillMark[] {
  return marks
    .filter((m) => m.kind === 'fill')
    .map((mark) => {
      const a = ageOf(mark, now);
      return {
        mark,
        metres: from ? metresBetween(from, mark.point) : null,
        bearing: from ? bearing(from, mark.point) : null,
        age: a.ago ?? a.time,
        old: a.old,
      };
    })
    .sort((a, b) => (a.metres ?? Infinity) - (b.metres ?? Infinity) || b.mark.at - a.mark.at);
}

export type NearbyFire = { mark: Mark; metres: number; bearing: number; age: string; text: string };
export type LastSpotInfo = {
  mark: Mark;
  title: string;
  metres: number | null;
  bearing: number | null;
  away: string | null;
  fires: NearbyFire[];
};

/** The current Working mark as "Where you were, HH:MM", plus any fire marks near it. */
export function lastSpot(marks: readonly Mark[], from: Point | null, now: number): LastSpotInfo | null {
  const work = marks.find((m) => m.kind === 'working');
  if (!work) return null;
  const m = from ? metresBetween(from, work.point) : null;
  const b = from ? bearing(from, work.point) : null;
  const fires: NearbyFire[] = marks
    .filter((x) => FIRE.includes(x.kind))
    .map((mark) => {
      const d = metresBetween(work.point, mark.point);
      const dir = bearing(work.point, mark.point);
      const a = ageOf(mark, now);
      const age = a.ago ?? a.time;
      return {
        mark,
        metres: d,
        bearing: dir,
        age,
        text: `${markName(mark)} seen ${clock(mark.at)} (${age}), ${dist(d)} ${compass(dir)} of that spot.`,
      };
    })
    .filter((x) => x.metres <= NEAR_FIRE_M)
    .sort((a, b2) => a.metres - b2.metres);
  return {
    mark: work,
    title: `Where you were, ${clock(work.at)}`,
    metres: m,
    bearing: b,
    away: m !== null && b !== null ? `${dist(m)} ${compass(b)} in a straight line` : null,
    fires,
  };
}
