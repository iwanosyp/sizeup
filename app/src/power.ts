// Power lines of 66 kV and up (data points plan, step 11), carried in the app from Geoscience
// Australia's Electricity Infrastructure (packs/power.py): drawn on the maps close in, and where one
// crosses the route, a quiet line on the way. Lines under 66 kV, most of what a truck meets, are not
// in the data, so nothing here ever says "no power lines". Pure.
import type { Point } from './location.ts';
import type { Block } from './nav/way.ts';
import { metresBetween, type Route } from './nav/route.ts';

export type PowerLine = { kv: number; name: string; overhead: boolean; points: Point[]; box: [number, number, number, number] };
export type Power = { built: string; edited: string; source: string; lines: PowerLine[] };

/** The file as carried: [kv, name, overhead, flat lon, lat, ...]. */
export function readPower(raw: { built?: string; edited?: string; source?: string; lines?: [number, string, number, number[]][] }): Power {
  const lines = (raw.lines ?? []).map(([kv, name, overhead, flat]) => {
    const points: Point[] = [];
    for (let i = 0; i + 1 < flat.length; i += 2) points.push({ lon: flat[i], lat: flat[i + 1] });
    const lons = points.map((p) => p.lon), lats = points.map((p) => p.lat);
    return { kv, name, overhead: overhead === 1, points, box: [Math.min(...lons), Math.min(...lats), Math.max(...lons), Math.max(...lats)] as [number, number, number, number] };
  }).filter((l) => l.points.length > 1);
  return { built: raw.built ?? '', edited: raw.edited ?? '', source: raw.source ?? '', lines };
}

/** "66 kV power line crosses". */
export const crossText = (l: PowerLine) => `${l.kv} kV power line crosses`;

/** Where the pieces a to b and c to d cross: how far along a to b (0 to 1), or null. Flat, fine for a few km. */
export function cross(a: Point, b: Point, c: Point, d: Point): number | null {
  const k = Math.cos((a.lat * Math.PI) / 180);
  const ax = a.lon * k, ay = a.lat, bx = b.lon * k, by = b.lat, cx = c.lon * k, cy = c.lat, dx = d.lon * k, dy = d.lat;
  const rx = bx - ax, ry = by - ay, sx = dx - cx, sy = dy - cy, den = rx * sy - ry * sx;
  if (!den) return null;
  const t = ((cx - ax) * sy - (cy - ay) * sx) / den, u = ((cx - ax) * ry - (cy - ay) * rx) / den;
  return t >= 0 && t <= 1 && u >= 0 && u <= 1 ? t : null;
}

/** Each power line the route goes under, in order, once per line within 300 m. Quiet: never spoken, no Go around. */
export function crossingsOn(route: Route, power: Power | null): Block[] {
  if (!power || route.points.length < 2) return [];
  const lons = route.points.map((p) => p.lon), lats = route.points.map((p) => p.lat);
  const pad = 0.001, rb = [Math.min(...lons) - pad, Math.min(...lats) - pad, Math.max(...lons) + pad, Math.max(...lats) + pad];
  const out: Block[] = [];
  power.lines.forEach((l, n) => {
    if (l.box[0] > rb[2] || l.box[2] < rb[0] || l.box[1] > rb[3] || l.box[3] < rb[1]) return;
    let last = -Infinity;
    for (let i = 1; i < route.points.length; i++) {
      const a = route.points[i - 1], b = route.points[i];
      for (let j = 1; j < l.points.length; j++) {
        const t = cross(a, b, l.points[j - 1], l.points[j]);
        if (t === null) continue;
        const at = route.along[i - 1] + t * (route.along[i] - route.along[i - 1]);
        if (at - last < 300) continue;
        last = at;
        const p = { lat: a.lat + t * (b.lat - a.lat), lon: a.lon + t * (b.lon - a.lon) };
        out.push({ id: `k${n}-${Math.round(at)}`, at, text: crossText(l), say: crossText(l), quiet: true, power: true, road: null, off: [p], ...(l.name && { detail: `${l.name}${l.overhead ? '' : ', partly underground'}` }) });
      }
    }
  });
  return out.sort((x, y) => x.at - y.at);
}

/** The lines as map features, made once. */
export function powerShapes(power: Power) {
  return {
    type: 'FeatureCollection' as const,
    features: power.lines.map((l, i) => ({ type: 'Feature' as const, properties: { i, kv: `${l.kv} kV` }, geometry: { type: 'LineString' as const, coordinates: l.points.map((p) => [p.lon, p.lat]) } })),
  };
}

/** The nearest mapped line to a point, in metres, for tests and checks. */
export function nearestLine(power: Power, p: Point): number {
  let best = Infinity;
  for (const l of power.lines) for (const q of l.points) best = Math.min(best, metresBetween(p, q));
  return best;
}
