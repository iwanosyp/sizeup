// Grid references (N17 step 5, docs/strike-team-plan.md, "Finding a place"): the Map Grid of
// Australia (MGA), zones 54 and 55, which meet at 144 degrees east in Victoria. Pure.
//
// The conversion is transverse Mercator on the GRS80 ellipsoid, by Kruger's series to the sixth
// power of n (as in the GDA2020 Technical Manual). It is good to well under a millimetre here.
// MGA94 and MGA2020 use the same formulas; their points differ by under 2 m, far less than a
// grid square.
//
// A short reference (six or eight digits) gives the square, not the 100 km block it is in, so
// the same digits fit several places. Every one in Victoria is listed and none is picked.
import { inVictoria, type Point } from './location.ts';
import { direction } from './marks.ts';
import { showDistance } from './nav/route.ts';
import { bearing, metresBetween } from './water.ts';

const A = 6378137;
const F = 1 / 298.257222101;
const K0 = 0.9996;
const FE = 500000;
const FN = 10000000;

const N = F / (2 - F);
const N2 = N * N, N3 = N2 * N, N4 = N3 * N, N5 = N4 * N, N6 = N5 * N;
/** The rectifying radius. */
const RA = (A / (1 + N)) * (1 + N2 / 4 + N4 / 64 + N6 / 256);
const ALPHA = [
  N / 2 - (2 / 3) * N2 + (5 / 16) * N3 + (41 / 180) * N4 - (127 / 288) * N5 + (7891 / 37800) * N6,
  (13 / 48) * N2 - (3 / 5) * N3 + (557 / 1440) * N4 + (281 / 630) * N5 - (1983433 / 1935360) * N6,
  (61 / 240) * N3 - (103 / 140) * N4 + (15061 / 26880) * N5 + (167603 / 181440) * N6,
  (49561 / 161280) * N4 - (179 / 168) * N5 + (6601661 / 7257600) * N6,
  (34729 / 80640) * N5 - (3418889 / 1995840) * N6,
  (212378941 / 319334400) * N6,
];
const BETA = [
  N / 2 - (2 / 3) * N2 + (37 / 96) * N3 - (1 / 360) * N4 - (81 / 512) * N5 + (96199 / 604800) * N6,
  (1 / 48) * N2 + (1 / 15) * N3 - (437 / 1440) * N4 + (46 / 105) * N5 - (1118711 / 3870720) * N6,
  (17 / 480) * N3 - (37 / 840) * N4 - (209 / 4480) * N5 + (5569 / 90720) * N6,
  (4397 / 161280) * N4 - (11 / 504) * N5 - (830251 / 7257600) * N6,
  (4583 / 161280) * N5 - (108847 / 3991680) * N6,
  (20648693 / 638668800) * N6,
];
const E = Math.sqrt(F * (2 - F));
const RAD = Math.PI / 180;

export type Zone = 54 | 55;
export const ZONES: Zone[] = [54, 55];
export type Grid = { zone: Zone; e: number; n: number };

const meridian = (z: Zone) => z * 6 - 183;
/** The zone a point's longitude falls in, of the two that cover Victoria. */
export const zoneOf = (p: Point): Zone => (p.lon < 144 ? 54 : 55);

/** A point to its grid coordinates in a zone (its own, unless one is given). */
export function toGrid(p: Point, zone: Zone = zoneOf(p)): Grid {
  const phi = p.lat * RAD, dl = (p.lon - meridian(zone)) * RAD;
  // Conformal latitude.
  const t = Math.tan(phi);
  const s = Math.sinh(E * Math.atanh((E * t) / Math.sqrt(1 + t * t)));
  const tc = t * Math.sqrt(1 + s * s) - s * Math.sqrt(1 + t * t);
  const xi1 = Math.atan2(tc, Math.cos(dl));
  const eta1 = Math.asinh(Math.sin(dl) / Math.sqrt(tc * tc + Math.cos(dl) ** 2));
  let xi = xi1, eta = eta1;
  ALPHA.forEach((a, i) => {
    const k = 2 * (i + 1);
    xi += a * Math.sin(k * xi1) * Math.cosh(k * eta1);
    eta += a * Math.cos(k * xi1) * Math.sinh(k * eta1);
  });
  return { zone, e: FE + K0 * RA * eta, n: FN + K0 * RA * xi };
}

/** Grid coordinates (south of the equator) back to a point. */
export function fromGrid({ zone, e, n }: Grid): Point {
  const eta = (e - FE) / (K0 * RA), xi = (n - FN) / (K0 * RA);
  let xi1 = xi, eta1 = eta;
  BETA.forEach((b, i) => {
    const k = 2 * (i + 1);
    xi1 -= b * Math.sin(k * xi) * Math.cosh(k * eta);
    eta1 -= b * Math.cos(k * xi) * Math.sinh(k * eta);
  });
  const tc = Math.sin(xi1) / Math.sqrt(Math.sinh(eta1) ** 2 + Math.cos(xi1) ** 2);
  // Newton's method from the conformal latitude back to the latitude.
  let t = tc;
  for (let i = 0; i < 8; i++) {
    const s = Math.sinh(E * Math.atanh((E * t) / Math.sqrt(1 + t * t)));
    const tci = t * Math.sqrt(1 + s * s) - s * Math.sqrt(1 + t * t);
    const dt = ((tc - tci) / Math.sqrt(1 + tci * tci)) * ((1 + (1 - E * E) * t * t) / ((1 - E * E) * Math.sqrt(1 + t * t)));
    t += dt;
    if (Math.abs(dt) < 1e-14) break;
  }
  const dl = Math.atan2(Math.sinh(eta1), Math.cos(xi1));
  return { lat: Math.atan(t) / RAD, lon: meridian(zone) + dl / RAD };
}

/** What was typed, read as a grid reference. */
export type Read =
  /** Six or eight digits: a square, `size` metres across, in a 100 km block not given. */
  | { kind: 'short'; e: number; n: number; size: 100 | 10; text: string }
  /** A full easting and northing, with the zone if it was given. */
  | { kind: 'full'; e: number; n: number; zone: Zone | null; text: string };

/**
 * Reads "456 128", "456128", "4561 1280", "GR 456 128", and full references such as
 * "55 273741 5796489", "273741E 5796489N", "55H 273741 5796489" or "Zone 54 758173 5828674".
 * Anything else, a street number or a phone number among them, is not a grid reference.
 */
export function readGrid(input: string): Read | null {
  let s = input.trim().toUpperCase().replace(/^(GR|GRID( REF(ERENCE)?)?|MGA)\s*:?\s*/, '').replace(/[,]/g, ' ').trim();
  let zone: Zone | null = null;
  const z = /^(?:ZONE\s*)?(54|55)\s*[A-Z]?\s+(?=\d{6})/.exec(s);
  if (z) { zone = Number(z[1]) as Zone; s = s.slice(z[0].length); }
  const full = /^(\d{6})(?:\.\d+)?\s*(?:M?E)?\s+(\d{7})(?:\.\d+)?\s*(?:M?N)?$/.exec(s);
  if (full) return { kind: 'full', e: Number(full[1]), n: Number(full[2]), zone, text: `${full[1]} ${full[2]}` };
  if (zone) return null;
  const short = /^(\d{3})\s?(\d{3})$|^(\d{4})\s?(\d{4})$/.exec(s);
  if (!short) return null;
  if (short[1]) return { kind: 'short', e: Number(short[1]) * 100, n: Number(short[2]) * 100, size: 100, text: `${short[1]} ${short[2]}` };
  return { kind: 'short', e: Number(short[3]) * 10, n: Number(short[4]) * 10, size: 10, text: `${short[3]} ${short[4]}` };
}

/** One place a grid reference fits. `middle` is where directions go. */
export type Fit = { zone: Zone; middle: Point; corners: Point[] | null; size: number | null };

/**
 * Every place in Victoria a grid reference fits. A short one is tried in every 100 km block of
 * both zones; a full one without a zone in both. Each is kept only where it falls in its own zone.
 */
export function fits(r: Read): Fit[] {
  const out: Fit[] = [];
  const keep = (zone: Zone, e: number, n: number, size: number | null) => {
    const middle = fromGrid({ zone, e: e + (size ?? 0) / 2, n: n + (size ?? 0) / 2 });
    if (!inVictoria(middle) || zoneOf(middle) !== zone) return;
    const corners = size === null ? null : [[0, 0], [size, 0], [size, size], [0, size]].map(([de, dn]) => fromGrid({ zone, e: e + de, n: n + dn }));
    out.push({ zone, middle: round(middle), corners, size });
  };
  for (const zone of r.kind === 'full' && r.zone ? [r.zone] : ZONES) {
    if (r.kind === 'full') { keep(zone, r.e, r.n, null); continue; }
    // Victoria lies between about 100 000 and 900 000 east, and 5 600 000 and 6 300 000 north.
    for (let be = 100000; be < 900000; be += 100000) {
      for (let bn = 5600000; bn < 6300000; bn += 100000) keep(zone, be + r.e, bn + r.n, r.size);
    }
  }
  return out;
}

function round(p: Point): Point {
  return { lat: Math.round(p.lat * 1e6) / 1e6, lon: Math.round(p.lon * 1e6) / 1e6 };
}

/** How a reference was read, for the line under the field. */
export function readAs(r: Read, count: number): string {
  const what = r.kind === 'full' ? (r.zone ? `a full grid reference in zone ${r.zone}` : 'a full grid reference')
    : `a grid reference, to ${r.size} m`;
  if (count === 0) return `Read as ${what}. It fits no place in Victoria.`;
  if (count === 1) return `Read as ${what}. It fits 1 place in Victoria.`;
  return `Read as ${what}. It fits ${count} places in Victoria.`;
}

/** What the list is measured from: the truck, else the Staging mark, else the member's area. */
export type From = { point: Point; name: 'the truck' | 'your Staging mark' | 'your area' } | null;
export type Listed = Fit & { m: number | null; words: string | null };

/** The fits, nearest first when there is something to measure from, and the line that says so. */
export function listFits(f: Fit[], from: From): { list: Listed[]; order: string } {
  if (!from) {
    return { list: f.map((x) => ({ ...x, m: null, words: null })), order: 'No GPS position, Staging mark or area to measure from, so these are in no order.' };
  }
  const list = f.map((x) => {
    const m = metresBetween(from.point, x.middle);
    return { ...x, m, words: m < 50 ? `At ${from.name}` : `${showDistance(m)} ${direction(bearing(from.point, x.middle))} of ${from.name}` };
  }).sort((a, b) => a.m - b.m);
  return { list, order: f.length > 1 ? `Nearest to ${from.name} first.` : '' };
}

/** How exact the place is: "within 100 m" for a square, nothing for a full reference. */
export const within = (x: Fit) => (x.size ? `within ${x.size} m` : null);
