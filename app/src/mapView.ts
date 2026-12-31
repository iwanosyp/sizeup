// Where things sit on the job map's screen (docs/directions-first.md, Job map): the opening
// zoom, which side of its hydrant a label goes, and labels for hydrants off the screen.
// Pure, for a flat map, north up or turned by two fingers (`bearing`). Sizes are in screen points.
import type { Point } from './location.ts';

/** `bearing`: the compass direction at the top of the screen, once the map is turned (0 or left out is north). */
export type View = { lat: number; lon: number; zoom: number; bearing?: number };
export type Size = { w: number; h: number };
export type Box = { x0: number; y0: number; x1: number; y1: number };
export type XY = { x: number; y: number };

/** MapLibre's world is 512 points wide at zoom 0. */
const WORLD = 512, EQUATOR = 40075016.686;
const rad = (d: number) => (d * Math.PI) / 180;

/** Metres in one screen point. */
export const metresPer = (lat: number, zoom: number) => (EQUATOR * Math.cos(rad(lat))) / (WORLD * 2 ** zoom);

const world = (p: Point): XY => ({ x: (p.lon + 180) / 360, y: (1 - Math.asinh(Math.tan(rad(p.lat))) / Math.PI) / 2 });

const latOf = (y: number) => (Math.atan(Math.sinh(Math.PI * (1 - 2 * y))) * 180) / Math.PI;

export function toScreen(v: View, s: Size, p: Point): XY {
  const k = WORLD * 2 ** v.zoom, a = world(v), b = world(p);
  const dx = (b.x - a.x) * k, dy = (b.y - a.y) * k, t = -rad(v.bearing ?? 0), c = Math.cos(t), n = Math.sin(t);
  return { x: s.w / 2 + dx * c - dy * n, y: s.h / 2 + dx * n + dy * c };
}

/** The box around the view, as [west, south, east, north]. A turned map takes a bigger box. */
export function boundsOf(v: View, s: Size): [number, number, number, number] {
  const k = WORLD * 2 ** v.zoom, a = world(v), t = rad(v.bearing ?? 0), c = Math.abs(Math.cos(t)), n = Math.abs(Math.sin(t));
  const dx = (s.w / 2 * c + s.h / 2 * n) / k, dy = (s.w / 2 * n + s.h / 2 * c) / k;
  return [(a.x - dx) * 360 - 180, latOf(a.y + dy), (a.x + dx) * 360 - 180, latOf(a.y - dy)];
}

/** The map opens about this far across, or wider to take in the nearest hydrant. */
export const ACROSS_M = 370;
const MIN_ZOOM = 10;

/**
 * How far below the middle the job sits when the map opens, so that the warnings in the
 * corner (this far down the screen) never cover the pin.
 */
export const dropFor = (notes: number, s: Size) => Math.max(0, Math.min(notes + 90, s.h - 30) - s.h / 2);

/** The view that puts the job `drop` below the middle of the screen. */
export function viewOf(job: Point, zoom: number, drop: number): View {
  const y = world(job).y - drop / (WORLD * 2 ** zoom);
  return { lat: latOf(y), lon: job.lon, zoom };
}

/** The zoom at which `metres` fit across `w` screen points at this latitude. */
export const zoomAcross = (lat: number, w: number, metres: number) => Math.log2((EQUATOR * Math.cos(rad(lat)) * w) / (WORLD * metres));

/** base: the zoom to start from, before zooming out for the hydrant. */
export function startZoom(job: Point, hydrant: Point | null, s: Size, drop = 0, base?: number): number {
  let z = base ?? Math.log2((EQUATOR * Math.cos(rad(job.lat)) * s.w) / (WORLD * ACROSS_M));
  if (hydrant) {
    const at = toScreen({ ...job, zoom: z }, s, hydrant);
    // Room for the hydrant's label too.
    const down = at.y - s.h / 2;
    const over = Math.max(Math.abs(at.x - s.w / 2) / (s.w / 2 - 64), Math.abs(down) / Math.max(20, down > 0 ? s.h / 2 - 40 - drop : s.h / 2 - 40 + drop));
    if (over > 1) z -= Math.log2(over);
  }
  return Math.max(MIN_ZOOM, z);
}

/** The view that fits all of these on the screen, clear of `top` and `foot`, and no closer than `most`. */
export function fitView(points: Point[], s: Size, top: number, foot: number, most = 16): View {
  const at = points.map(world), xs = at.map((p) => p.x), ys = at.map((p) => p.y), side = 36;
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  const zoom = Math.min(most, Math.log2(Math.min(Math.max(40, s.w - side * 2) / Math.max(1e-12, x1 - x0), Math.max(40, s.h - top - foot) / Math.max(1e-12, y1 - y0)) / WORLD));
  return { lat: latOf((y0 + y1) / 2 - (top - foot) / 2 / (WORLD * 2 ** zoom)), lon: ((x0 + x1) / 2) * 360 - 180, zoom };
}

const overlap = (a: Box, b: Box) => Math.max(0, Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0)) * Math.max(0, Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0));

/** An Unverified ring and its word, as drawn on the maps: about this wide and tall. */
export const RING_W = 84, RING_H = 56;

/**
 * Of these points, in order of how much they matter, the ones whose rings don't sit on one already
 * kept (V8). The rest come back as the map is zoomed in. `others` are left out, not moved.
 */
export function apart<T extends Point>(points: T[], v: View, s: Size, w = RING_W, h = RING_H): { kept: T[]; others: number } {
  const kept: { p: T; at: XY }[] = [];
  for (const p of points) {
    const at = toScreen(v, s, p);
    if (!kept.some((k) => Math.abs(k.at.x - at.x) < w && Math.abs(k.at.y - at.y) < h)) kept.push({ p, at });
  }
  return { kept: kept.map((k) => k.p), others: points.length - kept.length };
}

export const LABEL_H = 48;
/** About how wide a label is, from its words. */
export const labelWidth = (text: string) => 64 + text.length * 12;
/** From the hydrant's dot to its label. The longer one is for a hydrant right beside the job, to clear the pin. */
export const GAPS = [10, 44];

export type Side = 'right' | 'left' | 'below' | 'above';
/** On the map beside its hydrant, or at the edge of the screen it is past, with an arrow (degrees, 0 is up). */
export type Placed = { on: true; side: Side; gap: number } | { on: false; x: number; y: number; angle: number };

const beside = (p: XY, w: number, side: Side, GAP: number): Box => {
  if (side === 'right') return { x0: p.x + GAP, x1: p.x + GAP + w, y0: p.y - LABEL_H / 2, y1: p.y + LABEL_H / 2 };
  if (side === 'left') return { x0: p.x - GAP - w, x1: p.x - GAP, y0: p.y - LABEL_H / 2, y1: p.y + LABEL_H / 2 };
  return side === 'below'
    ? { x0: p.x - w / 2, x1: p.x + w / 2, y0: p.y + GAP, y1: p.y + GAP + LABEL_H }
    : { x0: p.x - w / 2, x1: p.x + w / 2, y0: p.y - GAP - LABEL_H, y1: p.y - GAP };
};

/** Room outside a label at the edge for its arrow. */
const ARROW = 18;
/** Where the arrow's middle goes, from the middle of a label this wide: just outside it, the way it points. */
export function arrowAt(angle: number, w: number): XY {
  const dx = Math.sin(rad(angle)), dy = -Math.cos(rad(angle));
  const t = Math.min((w / 2 + 9) / Math.max(1e-6, Math.abs(dx)), (LABEL_H / 2 + 9) / Math.max(1e-6, Math.abs(dy)));
  return { x: dx * t, y: dy * t };
}

const SIDES: Side[] = ['right', 'left', 'below', 'above'];

/**
 * Where each numbered hydrant's label goes. Every way of placing the ones on the screen is
 * tried together, and the best keeps them off the job pin, each other, each other's dots,
 * `taken` (the boxes already on the map) and the edge of the screen. One off the screen goes
 * at the edge it is past, clear of the rest.
 */
export function placeLabels(v: View, s: Size, job: Point, hydrants: (Point & { text: string })[], taken: Box[] = []): Placed[] {
  const pin = toScreen(v, s, job);
  const pinBox: Box = { x0: pin.x - 21, x1: pin.x + 21, y0: pin.y - 45, y1: pin.y + 4 };
  const screen: Box = { x0: 0, y0: 0, x1: s.w, y1: s.h };
  const at = hydrants.map((h) => ({ p: toScreen(v, s, h), w: labelWidth(h.text) }));
  const on = at.filter(({ p }) => p.x >= 0 && p.x <= s.w && p.y >= 0 && p.y <= s.h);
  const dot = ({ x, y }: XY): Box => ({ x0: x - 9, x1: x + 9, y0: y - 9, y1: y + 9 });

  let best: { spots: { side: Side; gap: number }[]; boxes: Box[]; bad: number } = { spots: [], boxes: [], bad: Infinity };
  const attempt = (spots: { side: Side; gap: number }[], boxes: Box[], bad: number) => {
    if (bad >= best.bad) return;
    const i = spots.length;
    if (i === on.length) { best = { spots, boxes, bad }; return; }
    const { p, w } = on[i];
    for (const gap of GAPS) for (const side of SIDES) {
      const box = beside(p, w, side, gap);
      const away = side === 'right' ? p.x >= pin.x : side === 'left' ? p.x < pin.x : side === 'below' ? p.y >= pin.y : p.y < pin.y;
      // With nothing in the way: away from the job, and beside rather than above or below.
      const taste = (away ? 0 : 2) + (side === 'right' || side === 'left' ? 0 : 1) + (gap === GAPS[0] ? 0 : 4);
      const dots = on.reduce((n, o, k) => n + (k === i ? 0 : overlap(box, dot(o.p))), 0);
      // Covering the job is the worst thing a label can do, then covering the other label.
      const over = overlap(box, pinBox) * 100 + boxes.reduce((n, b) => n + overlap(box, b) * 10, 0) + taken.reduce((n, b) => n + overlap(box, b), 0) + dots + w * LABEL_H - overlap(box, screen);
      attempt([...spots, { side, gap }], [...boxes, box], bad + taste + over);
    }
  };
  attempt([], [], 0);

  const used = [...best.boxes, ...taken];
  let k = 0;
  return at.map(({ p, w }) => {
    if (on.some((o) => o.p === p)) return { on: true, ...best.spots[k++] };
    const hw = w / 2 + ARROW, hh = LABEL_H / 2 + ARROW;
    let x = Math.min(Math.max(p.x, hw), s.w - hw), y = Math.min(Math.max(p.y, hh), s.h - hh);
    const box = (): Box => ({ x0: x - hw, x1: x + hw, y0: y - hh, y1: y + hh });
    // Slide down past anything in the way, or up when there is no room below.
    const clear = () => used.find((b) => overlap(box(), b) > 0);
    for (let i = 0, b = clear(); b && i < 4; i++, b = clear()) y = b.y1 + hh * 2 <= s.h ? b.y1 + hh : b.y0 - hh;
    used.push(box());
    return { on: false, x, y, angle: ((Math.atan2(p.x - x, y - p.y) * 180) / Math.PI + 360) % 360 };
  });
}

/** The widest the small map gets, to take in a hydrant: past this its roads mean nothing. */
const SMALL_ACROSS_M = 3000;
/** Half a number's disc on the small map. */
export const DISC = 13;
const NUDGES: [number, number][] = [[0, 0], [22, 0], [-22, 0], [0, 20], [16, 16], [-16, 16], [28, -14], [-28, -14], [0, -44]];

/**
 * The small map on the directions screen: it never moves, so everything on it has one place.
 * The job is in the middle. A hydrant too far to fit is left out (null), never drawn at the
 * edge as if it were there. `at` is the hydrant, `disc` its number, moved off the pin when close.
 */
export function smallMap(job: Point, hydrants: Point[], s: Size): { view: View; marks: ({ at: XY; disc: XY } | null)[] } {
  const zoomFor = (m: number) => Math.log2((EQUATOR * Math.cos(rad(job.lat)) * s.w) / (WORLD * m));
  let zoom = zoomFor(ACROSS_M);
  const widest = zoomFor(SMALL_ACROSS_M), edge = DISC + 5;
  const fits = hydrants.map((h) => {
    const p = toScreen({ ...job, zoom }, s, h);
    const over = Math.max(Math.abs(p.x - s.w / 2) / (s.w / 2 - edge), Math.abs(p.y - s.h / 2) / (s.h / 2 - edge));
    const z = over > 1 ? zoom - Math.log2(over) : zoom;
    if (z < widest) return false;
    zoom = z;
    return true;
  });
  const view = { lat: job.lat, lon: job.lon, zoom };
  const around = (p: XY, r: number): Box => ({ x0: p.x - r, x1: p.x + r, y0: p.y - r, y1: p.y + r });
  const taken: Box[] = [{ x0: s.w / 2 - 14, x1: s.w / 2 + 14, y0: s.h / 2 - 32, y1: s.h / 2 + 3 }]; // the pin
  const screen: Box = { x0: 2, y0: 2, x1: s.w - 2, y1: s.h - 2 };
  const marks = hydrants.map((h, i) => {
    if (!fits[i]) return null;
    const at = toScreen(view, s, h);
    let best = at, bad = Infinity;
    for (const [dx, dy] of NUDGES) {
      const p = { x: at.x + dx, y: at.y + dy }, box = around(p, DISC);
      const cost = taken.reduce((n, b) => n + overlap(box, b), 0) + (2 * DISC) ** 2 - overlap(box, screen);
      if (cost < bad - 0.01) { best = p; bad = cost; }
    }
    taken.push(around(best, DISC));
    return { at, disc: best };
  });
  return { view, marks };
}
