// The wind moving on the maps (docs/directions-first.md, Wind, and docs/pages-wind-map.md,
// W2). Pure: which way the streaks point and move, how fast, where they are at each moment,
// and when they stay still or don't show. It is one forecast for an area about 10 km across,
// so the streaks are the same everywhere and start from nowhere in particular: they can't
// read as smoke or a plume from the job.
import type { Point } from './location.ts';
import { metresPer } from './mapView.ts';
import { type Forecast, STALE_MS } from './weather.ts';

/** Under this (km/h) it says "Light wind" and there are no arrows. */
export const LIGHT = 5;
/** Screen points a second, in four steps: under 20, 20 to 39, 40 to 59, 60 and over. The number stays the reading. */
export const PACE = [12, 22, 34, 48];
export const paceOf = (kmh: number) => PACE[kmh < 20 ? 0 : kmh < 40 ? 1 : kmh < 60 ? 2 : 3];

/**
 * How the arrows look at a speed (D55): fewer and fainter in light wind, more and brighter as it
 * rises, yellow from 40 km/h. Never closer than one per 50 points, so the map always shows
 * through. `cell`: one arrow for about every cell by cell screen points; `a`: how solid, times
 * the arrow's own; `strong`: drawn yellow; `size`: how big.
 */
export type Look = { cell: number; a: number; strong: boolean; size: number };
export const LOOKS: { from: number; look: Look }[] = [
  { from: 60, look: { cell: 50, a: 1, strong: true, size: 1.3 } },
  { from: 40, look: { cell: 60, a: 0.9, strong: true, size: 1.15 } },
  { from: 20, look: { cell: 80, a: 0.8, strong: false, size: 1 } },
  { from: LIGHT, look: { cell: 120, a: 0.6, strong: false, size: 1 } },
];
export const lookOf = (kmh: number): Look => (LOOKS.find((l) => kmh >= l.from) ?? LOOKS[LOOKS.length - 1]).look;

export type Flow = { to: number; pace: number; moving: boolean; look: Look } | null;

/** What the arrows do: nothing with no forecast or light wind, still when it's old or the phone asks for less motion. */
export function flowOf(f: Forecast | null, now: number, still: boolean): Flow {
  if (!f || f.now.speed < LIGHT) return null;
  return { to: (f.now.dir + 180) % 360, pace: paceOf(f.now.speed), moving: !still && now - f.fetchedAt <= STALE_MS, look: lookOf(f.now.speed) };
}

/** The wind box's arrow, which is drawn pointing the way the wind goes when `from` is where it comes from: on a map turned by `bearing`. */
export const boxAngle = (dir: number, bearing: number) => (((dir - bearing) % 360) + 360) % 360;

/** Which way an arrow on the map points on the screen, for a map turned by `bearing`. */
export const screenAngle = (to: number, bearing: number) => (((to - bearing) % 360) + 360) % 360;

const rad = (d: number) => (d * Math.PI) / 180;
const frac = (x: number) => x - Math.floor(x);
/** The same number in [0, 1) for the same inputs, and no pattern a crew would see. */
const hash = (a: number, b: number, c: number) => frac(Math.sin(a * 12.9898 + b * 78.233 + c * 37.719) * 43758.5453);

/** At least this far apart, in screen points, whatever the wind (D55): the closest LOOKS allows. */
export const CELL = 50;
/** How long each streak lives: it fades in, drifts with the wind, fades out, and starts again somewhere else. */
export const LIFE_MS = 2600;
/** The part of its life spent fading in, and the same fading out. */
const FADE = 0.2;
/** No more than this many at once, so a big tilted map stays light on the phone: past it they spread out. */
export const MOST = 700;

export type Streak = { /** The same streak from one moment to the next. */ id: string; lat: number; lon: number; /** How solid it is, 0 to 1. */ a: number; /** Which of its lives this is. */ round: number };

/**
 * Where the streaks are at `ms`, around `centre`, far enough to cover `reach` screen points
 * at this zoom. Each has its own clock, so they never all start again at once: there is no
 * reset to see. They are on a grid lined up with the wind and fixed to `anchor` (the job), so
 * a new set for a moved map has the same streaks in the same places; the ones that come and
 * go are past the edge of the screen. Still (an old forecast, or the phone set to reduce
 * motion): every streak solid, where it starts.
 */
export function streaks(anchor: Point, centre: Point, zoom: number, to: number, reach: number, ms: number, pace: number, moving: boolean, spacing = CELL): Streak[] {
  const m = metresPer(anchor.lat, zoom);
  const cell = Math.max(CELL, spacing, Math.sqrt((Math.PI * reach * reach) / MOST)) * m;
  const s = Math.sin(rad(to)), c = Math.cos(rad(to));
  const perLat = 111_320, perLon = 111_320 * Math.cos(rad(anchor.lat));
  const e = (centre.lon - anchor.lon) * perLon, n = (centre.lat - anchor.lat) * perLat;
  const u0 = e * s + n * c, v0 = e * c - n * s, r = reach * m;
  // Streaks born up-wind of the view drift into it, so the grid reaches back that far.
  const drift = moving ? (LIFE_MS / 1000) * pace * m : 0;
  const out: Streak[] = [];
  for (let j = Math.floor((v0 - r) / cell); j <= Math.ceil((v0 + r) / cell); j++) {
    for (let i = Math.floor((u0 - r - drift) / cell); i <= Math.ceil((u0 + r) / cell); i++) {
      const t = moving ? ms / LIFE_MS + hash(i, j, 0) : 0, round = Math.floor(t), age = moving ? t - round : 0.5;
      const u = (i + hash(i, j, round + 1)) * cell + age * drift, v = (j + hash(j, i, round + 7)) * cell;
      if (Math.hypot(u - u0, v - v0) > r) continue;
      const a = moving ? Math.max(0, Math.min(1, age / FADE, (1 - age) / FADE)) : 1;
      if (a <= 0) continue;
      out.push({ id: `${i},${j}`, round, lat: anchor.lat + (u * c - v * s) / perLat, lon: anchor.lon + (u * s + v * c) / perLon, a: Math.round(a * 100) / 100 });
    }
  }
  return out;
}
