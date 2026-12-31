// A driving route as Sizeup uses it, read from Valhalla's answer. Pure.
import type { Point } from '../location.ts';
import { TIME_FACTOR } from '../water.ts';

export type Turn = 'straight' | 'left' | 'right' | 'slight left' | 'slight right' | 'sharp left' | 'sharp right'
  | 'u-turn' | 'roundabout' | 'arrive';

export type Step = {
  turn: Turn;
  /** The road you go into. */
  street: string;
  /** Roundabouts: which exit, counting from where you come in. */
  exit?: number;
  /** Roundabouts: the way out against the way in, degrees clockwise from straight on: -90 is out to the left. */
  bend?: number;
  /** Which side the job is on, when arriving. */
  side?: 'left' | 'right';
  /** Arriving: what is there, when it isn't the job ("the hydrant"). */
  to?: string;
  /** Arriving: metres from the end of the route to the job, when it is well off the road. */
  off?: number;
  /** Metres from the start of the route to this turn. */
  at: number;
};

export type Route = {
  points: Point[];
  /** Metres from the start to each point. */
  along: number[];
  /** Seconds from the start to each point, already scaled (see TIME_FACTOR). */
  secs: number[];
  /** What to do first ("Drive south on Princess Street"). */
  depart: string;
  steps: Step[];
  length: number;
  time: number;
};

/** Two turns this close are spoken together. */
export const JOIN_M = 80;
const BEND_M = 30;
/** A job this far from the end of the route is off the road. */
export const OFF_ROAD_M = 60;

type Manoeuvre = {
  type: number; instruction: string; street_names?: string[]; begin_street_names?: string[];
  begin_shape_index: number; end_shape_index: number; length: number; time: number; roundabout_exit_count?: number;
};

export function decode(shape: string): Point[] {
  const out: Point[] = [];
  let i = 0, lat = 0, lon = 0;
  const next = () => {
    let shift = 0, r = 0, b: number;
    do { b = shape.charCodeAt(i++) - 63; r |= (b & 31) << shift; shift += 5; } while (b >= 32);
    return r & 1 ? ~(r >> 1) : r >> 1;
  };
  while (i < shape.length) { lat += next(); lon += next(); out.push({ lat: lat / 1e6, lon: lon / 1e6 }); }
  return out;
}

/** Flat metres east and north of a, good over a few kilometres. */
export function offset(a: Point, b: Point): [number, number] {
  return [(b.lon - a.lon) * 111320 * Math.cos((a.lat * Math.PI) / 180), (b.lat - a.lat) * 110540];
}
export const metresBetween = (a: Point, b: Point) => Math.hypot(...offset(a, b));

const TURNS: Record<number, Turn> = {
  9: 'slight right', 10: 'right', 11: 'sharp right', 12: 'u-turn', 13: 'u-turn', 14: 'sharp left', 15: 'left', 16: 'slight left',
  18: 'slight right', 19: 'slight left', 20: 'slight right', 21: 'slight left', 23: 'slight right', 24: 'slight left',
  25: 'straight', 37: 'slight right', 38: 'slight left',
};

/** Valhalla's answer to a Route, or a reason there isn't one. */
export function parseRoute(raw: unknown, job?: Point, to?: string): Route | string {
  const trip = (raw as { trip?: { legs?: { shape: string; maneuvers: Manoeuvre[] }[] } } | null)?.trip;
  const leg = trip?.legs?.[0];
  if (!leg) return 'No route found.';
  const points = decode(leg.shape);
  if (points.length < 2) return 'No route found.';
  const along = [0];
  for (let i = 1; i < points.length; i++) along.push(along[i - 1] + metresBetween(points[i - 1], points[i]));

  const ms = leg.maneuvers;
  const secs = points.map(() => 0);
  let t = 0;
  for (const m of ms) {
    const from = along[m.begin_shape_index], len = along[m.end_shape_index] - from;
    for (let i = m.begin_shape_index; i <= m.end_shape_index; i++) secs[i] = t + (len ? ((along[i] - from) / len) * m.time * TIME_FACTOR : 0);
    t += m.time * TIME_FACTOR;
  }

  // How far round it goes: the road's direction over the last 30 m before the roundabout, and the first 30 m after.
  const bend = (i: number, o: number) => {
    let a = i, b = o;
    while (a > 0 && along[i] - along[a] < BEND_M) a--;
    while (b < points.length - 1 && along[b] - along[o] < BEND_M) b++;
    const way = (p: Point, q: Point) => { const [x, y] = offset(p, q); return (Math.atan2(x, y) * 180) / Math.PI; };
    return a === i || b === o ? 0 : Math.round((((way(points[o], points[b]) - way(points[a], points[i])) % 360) + 540) % 360 - 180);
  };
  const name = (m?: Manoeuvre) => (m?.begin_street_names ?? m?.street_names)?.[0] ?? '';
  let depart = ms[0].instruction.replace(/\.$/, '');
  const steps: Step[] = [];
  for (let i = 1; i < ms.length; i++) {
    const m = ms[i], at = along[m.begin_shape_index];
    if (i === 1 && (m.type === 12 || m.type === 13) && at < 50) {
      // Leaving a station through a gap in the median: a few metres, then a U-turn.
      depart = `Cross the median and turn ${m.type === 12 ? 'right' : 'left'} into ${name(m) || 'the road'}`;
    } else if (m.type === 26) {
      const out = ms[i + 1]?.type === 27 ? ms[i + 1] : undefined;
      steps.push({ turn: 'roundabout', street: name(out) || name(m), exit: m.roundabout_exit_count ?? 1, bend: bend(m.begin_shape_index, out?.begin_shape_index ?? m.end_shape_index), at });
    } else if (m.type >= 4 && m.type <= 6) {
      const off = job ? metresBetween(points[points.length - 1], job) : 0;
      steps.push({ turn: 'arrive', street: '', ...(to && { to }), ...(off > OFF_ROAD_M && { off }), side: m.type === 5 ? 'right' : m.type === 6 ? 'left' : undefined, at });
    } else if (TURNS[m.type]) {
      steps.push({ turn: TURNS[m.type], street: name(m), at });
    } // the rest (a road changing its name, carrying on) need nothing from the driver
  }
  return { points, along, secs, depart, steps, length: along[along.length - 1], time: t };
}

const ORD = ['', 'first', 'second', 'third', 'fourth', 'fifth', 'sixth'];

/** "turn left into Andersons Road" */
export function phrase(s: Step): string {
  const into = s.street ? ` into ${s.street}` : '';
  switch (s.turn) {
    case 'arrive': {
      const it = s.to ?? 'the job';
      return s.off ? `${it} is about ${sayDistance(s.off)} off the road${s.side ? `, on the ${s.side}` : ''}` : s.side ? `${it} is on the ${s.side}` : `you are at ${it}`;
    }
    case 'roundabout': return `at the roundabout, take the ${ORD[s.exit ?? 1] ?? `${s.exit}th`} exit${into}`;
    case 'u-turn': return `make a U-turn${s.street ? ` on ${s.street}` : ''}`;
    case 'straight': return `keep going${s.street ? ` on ${s.street}` : ''}`;
    case 'slight left': return `bear left${into}`;
    case 'slight right': return `bear right${into}`;
    case 'sharp left': return `turn sharp left${into}`;
    case 'sharp right': return `turn sharp right${into}`;
    default: return `turn ${s.turn}${into}`;
  }
}

/** The step straight after step i, when it follows too closely to be said on its own. */
export function joined(r: Route, i: number): Step | null {
  const a = r.steps[i], b = r.steps[i + 1];
  return a && b && b.turn !== 'arrive' && b.at - a.at <= JOIN_M ? b : null;
}

/** The turn's words for the screen: the road, or what to do when it has no name. */
export function headline(s: Step): string {
  const cap = (t: string) => t[0].toUpperCase() + t.slice(1);
  if (s.turn === 'arrive') return cap(s.side ? `${s.to ?? 'the job'} on the ${s.side}` : s.to ?? 'the job');
  return s.street || cap(phrase(s));
}

/** Rounded the way a person would say it. */
export function sayDistance(m: number): string {
  if (m >= 950) { const km = Math.round(m / 100) / 10; return `${km} kilometre${km === 1 ? '' : 's'}`; }
  return `${m >= 475 ? Math.round(m / 100) * 100 : Math.max(50, Math.round(m / 50) * 50)} metres`;
}
export function showDistance(m: number): string {
  if (m >= 950) return `${(m / 1000).toFixed(1)} km`;
  return `${m >= 200 ? Math.round(m / 50) * 50 : Math.max(0, Math.round(m / 10) * 10)} m`;
}
