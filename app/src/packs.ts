// District packs (roadmap N3, spike S17): which district a place is in, and what a
// new manifest means for the files on the phone. Pure: downloading and swapping
// files is in packStore.ts.
import type { Point } from './location.ts';

/** Where district packs are served from: the sizeup-maps R2 bucket (D32). A host set in Offline maps wins. */
export const PACKS_URL = 'https://maps.sizeup.au';
/** Where live files such as closures.json are served from: the sizeup-live R2 bucket (D32). A host set in Offline maps wins, for testing. */
export const LIVE_URL = 'https://live.sizeup.au';
/**
 * The light lock's label (N21, D38): the same on every phone, and nothing about the person, phone or job.
 * Only for Sizeup's own two hosts, so a host set in Offline maps, or a look-alike, never gets it.
 */
export function labelFor(url: string): Record<string, string> {
  return [PACKS_URL, LIVE_URL].some((h) => url.startsWith(`${h}/`)) ? { 'X-Sizeup-App': '1' } : {};
}
/** The pack format this app reads (packs/build.py FORMAT). */
export const FORMAT = 6;
/** The oldest it can still use: format 5 is the same but for its topo, which the map leaves out (TOPO_FORMAT). */
export const OLDEST = 5;
export const FILES = ['basemap.pmtiles', 'addresses.sqlite', 'water.sqlite', 'routing.tar', 'roads.sqlite', 'topo.pmtiles'] as const;
export type PackFile = (typeof FILES)[number];
/** A pack older than this is flagged on the card. */
export const OLD_MS = 30 * 24 * 3600_000;
/** How often the app asks the pack host for a newer manifest. */
export const CHECK_MS = 24 * 3600_000;

export type Manifest = {
  format: number;
  district: string;
  version: string;
  built: string;
  bounds: [number, number, number, number];
  /** path: the file's name on the pack host. */
  files: Record<PackFile, { size: number; sha256: string; path: string }>;
  sources: Record<string, string>;
};

type Ring = number[][];
type Outline = { type: 'Polygon'; coordinates: Ring[] } | { type: 'MultiPolygon'; coordinates: Ring[][] };
export type District = { id: string; bounds: [number, number, number, number]; outline: Outline };

function inRing(x: number, y: number, ring: Ring): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i], [xj, yj] = ring[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

function inPolygon(x: number, y: number, rings: Ring[]) {
  return inRing(x, y, rings[0]) && !rings.slice(1).some((h) => inRing(x, y, h));
}

export function contains(d: District, p: Point): boolean {
  const [x0, y0, x1, y1] = d.bounds;
  if (p.lon < x0 || p.lon > x1 || p.lat < y0 || p.lat > y1) return false;
  const o = d.outline;
  return o.type === 'Polygon' ? inPolygon(p.lon, p.lat, o.coordinates) : o.coordinates.some((r) => inPolygon(p.lon, p.lat, r));
}

/** The CFA district a place is in, or null outside them all. */
export function districtOf(ds: District[], p: Point): string | null {
  return ds.find((d) => contains(d, p))?.id ?? null;
}

export const label = (id: string) => `District ${Number(id)}`;

/** Is the manifest one this app can use? An error message if not. */
export function checkManifest(m: unknown, district: string): string | null {
  const x = m as Partial<Manifest> | null;
  if (!x || typeof x !== 'object') return 'The pack list could not be read.';
  if (!(x.format! <= FORMAT)) return 'This pack needs a newer version of Sizeup.';
  if (x.format! < OLDEST) return 'This pack is too old for this version of Sizeup.';
  if (x.district !== district) return 'The pack host sent the wrong district.';
  for (const f of FILES) {
    const e = x.files?.[f];
    if (!e || !(e.size > 0) || !/^[0-9a-f]{64}$/.test(e.sha256) || !/^[\w.-]+$/.test(e.path ?? '')) return `The pack list is missing ${f}.`;
  }
  return null;
}

/** The files to download to go from what is on the phone to the new manifest. */
export function changed(have: Manifest | null, next: Manifest): PackFile[] {
  return FILES.filter((f) => !have || have.files[f]?.sha256 !== next.files[f].sha256);
}

export const bytes = (have: Manifest | null, next: Manifest) => changed(have, next).reduce((n, f) => n + next.files[f].size, 0);

export const mb = (n: number) => `${n < 10e6 ? (n / 1e6).toFixed(1) : Math.round(n / 1e6)} MB`;

/** The pack whose district holds p, else the home pack, else null. */
export function packFor<T extends { district: string }>(packs: T[], ds: District[], p: Point | null, home: string | null): T | null {
  const d = p ? districtOf(ds, p) : null;
  return packs.find((k) => k.district === d) ?? packs.find((k) => k.district === home) ?? packs[0] ?? null;
}

export const builtAt = (m: Manifest) => new Date(m.built + 'T00:00:00').getTime();
