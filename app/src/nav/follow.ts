// Following a route: where the truck is along it, whether it has left it, and
// what to say when. Pure: each GPS fix goes in, the new state comes out.
import type { Point } from '../location.ts';
import { joined, metresBetween, offset, phrase, type Route, sayDistance } from './route.ts';

export type Fix = {
  point: Point; t: number;
  /** Metres either way; the phone's own estimate. */
  accuracy: number;
  /** Metres a second, and degrees from north, when the phone knows them. */
  speed: number | null; heading: number | null;
};

export type Progress = {
  /** Metres along the route. */
  along: number;
  /** The truck on the route line, and which way the route runs there. */
  at: Point; bearing: number;
  /** Next step's place in route.steps, or null when there is none left. */
  next: number | null;
  toNext: number;
  metresLeft: number; secsLeft: number;
  arrived: boolean;
  /** Fixes in a row that were off the route, and when the first was. */
  offCount: number; offSince: number | null;
  offRoute: boolean;
  /** Where the truck was when this route was found, until it is first on it: a yard or a paddock can be well off the road. */
  from: Point | null;
  /** Not on the route yet, and too far off it to be drawn there. */
  away: boolean;
  t: number;
  /** What has been said: "3:far", "3:near". */
  said: string[];
  /** To say now, if anything. */
  say: string | null;
};

/** Worse than this and a fix is ignored. */
export const MAX_ACCURACY = 75;
const OFF_M = 35, ARRIVE_M = 30;

type Hit = { along: number; d: number; at: Point; bearing: number };

/** Nearest place on the route between two distances along it. */
export function snap(r: Route, p: Point, from = 0, to = Infinity): Hit | null {
  let best: Hit | null = null;
  for (let i = 1; i < r.points.length; i++) {
    if (r.along[i] < from || r.along[i - 1] > to) continue;
    const a = r.points[i - 1], b = r.points[i];
    const [bx, by] = offset(a, b), [px, py] = offset(a, p), len2 = bx * bx + by * by;
    if (!len2) continue;
    const k = Math.max(0, Math.min(1, (px * bx + py * by) / len2));
    const d = Math.hypot(px - k * bx, py - k * by);
    if (!best || d < best.d - 0.01) {
      best = {
        along: r.along[i - 1] + k * (r.along[i] - r.along[i - 1]), d,
        at: { lat: a.lat + k * (b.lat - a.lat), lon: a.lon + k * (b.lon - a.lon) },
        bearing: ((Math.atan2(bx, by) * 180) / Math.PI + 360) % 360,
      };
    }
  }
  return best;
}

function secsAt(r: Route, along: number): number {
  let i = r.along.findIndex((v) => v >= along);
  if (i < 0) i = r.along.length - 1;
  if (i === 0) return 0;
  const span = r.along[i] - r.along[i - 1];
  return r.secs[i - 1] + (span ? (along - r.along[i - 1]) / span : 1) * (r.secs[i] - r.secs[i - 1]);
}

export const angle = (a: number, b: number) => Math.abs(((a - b + 540) % 360) - 180);

/** from: where the truck is, which can be some way from the road the route starts on. */
export function begin(r: Route, t: number, from: Point | null = null): Progress {
  const s = snap(r, r.points[0])!, p = finish(r, { ...s, along: 0 }, null, t, 0, r.depart);
  return from && metresBetween(from, r.points[0]) > OFF_M ? { ...p, from, away: true } : p;
}

/** The same place on the route, with everything to say again: directions were just turned on. */
export function again(r: Route, p: Progress, t: number): Progress {
  return { ...finish(r, { along: p.along, at: p.at, bearing: p.bearing, d: 0 }, { ...p, said: [], arrived: false }, t, 0, p.along < 50 ? r.depart : null), from: p.from, away: p.away };
}

function finish(r: Route, h: Hit, prev: Progress | null, t: number, speed: number, first: string | null = null): Progress {
  const i = r.steps.findIndex((s) => s.at > h.along + 5 || (s.turn === 'arrive' && s.at > h.along - 1000));
  const next = i < 0 ? null : i;
  const toNext = next === null ? 0 : Math.max(0, r.steps[next].at - h.along);
  const metresLeft = Math.max(0, r.length - h.along);
  const arrived = (prev?.arrived ?? false) || metresLeft <= ARRIVE_M;
  const said = prev ? [...prev.said] : [];
  let say: string | null = first ? `${first}.` : null;

  if (arrived) {
    if (!said.includes('arrived')) { said.push('arrived'); say = `${cap(phrase(r.steps[r.steps.length - 1]))}.`; }
  } else if (next !== null) {
    const step = r.steps[next], then = joined(r, next);
    const text = phrase(step) + (then ? `, then straight away ${phrase(then)}` : '');
    const near = Math.max(45, speed * 7), far = Math.max(250, speed * 25);
    const key = (k: string) => `${next}:${k}`;
    if (toNext <= near && !said.includes(key('near'))) {
      said.push(key('far'), key('near'));
      say = step.turn === 'arrive' ? say : say ? `${say} Then ${text}.` : `${cap(text)}.`;
    } else if (toNext <= far && toNext > near * 1.5 && !said.includes(key('far'))) {
      said.push(key('far'));
      const ahead = `In ${sayDistance(toNext)}, ${step.turn === 'arrive' ? `you reach ${step.to ?? 'the job'}` : text}.`;
      say = say ? `${say} ${ahead}` : ahead;
    }
  }
  return {
    along: h.along, at: h.at, bearing: h.bearing, next, toNext, metresLeft, secsLeft: Math.max(0, r.time - secsAt(r, h.along)),
    arrived, offCount: 0, offSince: null, offRoute: false, from: null, away: false, t, said, say,
  };
}

const cap = (s: string) => s[0].toUpperCase() + s.slice(1);

export function follow(r: Route, prev: Progress, fix: Fix): Progress {
  if (fix.accuracy > MAX_ACCURACY) return { ...prev, say: null };
  const speed = fix.speed ?? 0, dt = Math.max(0, (fix.t - prev.t) / 1000);
  // Look near where the truck was: a route can pass the same place twice.
  const h = snap(r, fix.point, prev.along - 60, prev.along + 200 + Math.max(speed, 15) * dt * 1.5);
  const allowed = OFF_M + Math.min(fix.accuracy, 40);
  const wrongWay = !!h && speed > 4 && fix.heading !== null && angle(fix.heading, h.bearing) > 120;
  // Still where the route was found, off the road: it hasn't left the route, it hasn't got to it. Once it
  // moves off some other way, a new route is found from there.
  if (prev.from && (!h || h.d > allowed) && metresBetween(prev.from, fix.point) <= allowed) {
    return { ...prev, offCount: 0, offSince: null, offRoute: false, away: true, say: null };
  }
  if (!h || h.d > allowed || wrongWay) {
    const offCount = prev.offCount + 1, offSince = prev.offSince ?? fix.t;
    return { ...prev, offCount, offSince, offRoute: offCount >= 3 && fix.t - offSince >= 2000, say: null };
  }
  // GPS wander while stopped must not walk the truck backwards.
  const hit = h.along < prev.along && speed < 2 ? { ...h, along: prev.along, at: prev.at, bearing: prev.bearing } : h;
  return finish(r, hit, prev, fix.t, speed);
}

/** Where a truck driving the route would be after some seconds. For tests, and looking at the screens. */
export function pretend(r: Route, secs: number, t: number): Fix {
  let i = r.secs.findIndex((v) => v >= secs);
  if (i < 0) i = r.secs.length - 1;
  i = Math.max(1, i);
  const span = r.secs[i] - r.secs[i - 1], k = span ? Math.min(1, Math.max(0, (secs - r.secs[i - 1]) / span)) : 1;
  const a = r.points[i - 1], b = r.points[i], [x, y] = offset(a, b);
  return {
    point: { lat: a.lat + k * (b.lat - a.lat), lon: a.lon + k * (b.lon - a.lon) }, t, accuracy: 5,
    speed: span ? metresBetween(a, b) / span : 0, heading: ((Math.atan2(x, y) * 180) / Math.PI + 360) % 360,
  };
}
