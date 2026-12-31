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
/** Files a pack may have: the district's wide aerial photo (N26), which only some have so far. */
export const EXTRAS = ['aerial.pmtiles'] as const;
export type PackFile = (typeof FILES)[number] | (typeof EXTRAS)[number];
type Entry = { size: number; sha256: string; path: string };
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
  files: Record<(typeof FILES)[number], Entry> & Partial<Record<(typeof EXTRAS)[number], Entry>>;
  /** The district's sharp aerial photo (N26): the folder on the pack host its tiles come from, one at a time, as z/x/y.webp. */
  sharp?: string;
  sources: Record<string, string>;
};

type Ring = number[][];
type Outline = { type: 'Polygon'; coordinates: Ring[] } | { type: 'MultiPolygon'; coordinates: Ring[][] };
/** An area with its own map. id: '07' for a CFA district; elsewhere a state and a place, 'tas-north', with the name to show. */
export type District = { id: string; name?: string; bounds: [number, number, number, number]; outline: Outline };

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

const isNumber = (id: string) => /^\d+$/.test(id);
const areaNames = new Map<string, string>();
/** Take the names areas carry (assets/districts.json), once, as the list is loaded. A CFA district needs none. */
export function nameAreas(ds: District[]) { for (const d of ds) if (d.name) areaNames.set(d.id, d.name); }
/** An area's name on screen: "District 7", or the name it carries. Every screen goes through here, or short and labels. */
export const label = (id: string) => areaNames.get(id) ?? (isNumber(id) ? `District ${Number(id)}` : id);
/** The same where there is only room for a word, on the picker map: "7". */
export const short = (id: string) => areaNames.get(id) ?? (isNumber(id) ? String(Number(id)) : id);
/** Several at once: "District 7", "Districts 7, 14 and 15", or by name when any isn't a numbered district. */
export function labels(ids: string[]): string {
  const together = ids.length > 1 && ids.every((d) => isNumber(d) && !areaNames.has(d));
  const each = ids.map(together ? short : label);
  return `${together ? 'Districts ' : ''}${each.length > 1 ? `${each.slice(0, -1).join(', ')} and ${each[each.length - 1]}` : each[0] ?? ''}`;
}

/** The files this pack has. */
export const filesIn = (m: Manifest): PackFile[] => [...FILES, ...EXTRAS.filter((f) => m.files[f])];

const okEntry = (e?: Entry) => !!e && e.size > 0 && /^[0-9a-f]{64}$/.test(e.sha256) && /^[\w.-]+$/.test(e.path ?? '');

/** The manifest is broken, or isn't the one asked for. Nothing the member can fix. */
export const BAD_LIST = "Couldn't read the list of maps. Try again later.";

/** Is the manifest one this app can use? An error message if not. */
export function checkManifest(m: unknown, district: string): string | null {
  const x = m as Partial<Manifest> | null;
  if (!x || typeof x !== 'object') return BAD_LIST;
  if (!(x.format! <= FORMAT)) return 'These maps need a newer version of Sizeup. Update Sizeup first.';
  if (x.format! < OLDEST) return 'These maps are too old for this version of Sizeup. Try again later.';
  if (x.district !== district) return BAD_LIST;
  for (const f of FILES) {
    if (!okEntry(x.files?.[f])) return BAD_LIST;
  }
  for (const f of EXTRAS) if (x.files?.[f] && !okEntry(x.files[f])) return BAD_LIST;
  if (x.sharp !== undefined && !/^[\w-]+(\/[\w-]+)*$/.test(x.sharp)) return BAD_LIST;
  return null;
}

/** The files to download to go from what is on the phone to the new manifest. */
export function changed(have: Manifest | null, next: Manifest): PackFile[] {
  return filesIn(next).filter((f) => !have || have.files[f]?.sha256 !== next.files[f]!.sha256);
}

export const bytes = (have: Manifest | null, next: Manifest) => changed(have, next).reduce((n, f) => n + next.files[f]!.size, 0);

export const mb = (n: number) => n >= 999.5e6 ? `${(n / 1e9).toFixed(1)} GB` : `${n < 10e6 ? (n / 1e6).toFixed(1) : Math.round(n / 1e6)} MB`;

/** About 1 km, in degrees: how far past its district's edge a pack's roads and addresses reach. Its water goes about 20 km (D116). */
export const NEAR = [[0.009, 0], [-0.009, 0], [0, 0.0115], [0, -0.0115], [0.0064, 0.0081], [0.0064, -0.0081], [-0.0064, 0.0081], [-0.0064, -0.0081]];

/** The district a place is in, else one within about 1 km of it (a jetty, a river bank, the coast), which its pack still covers. */
export function districtNear(ds: District[], p: Point): string | null {
  return districtOf(ds, p) ?? NEAR.map(([y, x]) => districtOf(ds, { lat: p.lat + y, lon: p.lon + x })).find((d) => d) ?? null;
}

/**
 * Where a place's water, roads and map come from (R1): the downloaded pack for its district, else
 * nothing. Never another district's pack, which would say "no hydrants" where the phone simply
 * has no data. The app carries no district of its own (D119).
 */
export function holderFor<T extends { district: string }>(packs: T[], ds: District[], p: Point): T | null {
  const d = districtNear(ds, p);
  return (d && packs.find((k) => k.district === d)) || null;
}

/** The pack whose district holds p, else the home pack, else any. Only where no place is known: for a place, use holderFor. */
export function packFor<T extends { district: string }>(packs: T[], ds: District[], p: Point | null, home: string | null): T | null {
  const d = p ? districtOf(ds, p) : null;
  return packs.find((k) => k.district === d) ?? packs.find((k) => k.district === home) ?? packs[0] ?? null;
}

export const builtAt = (m: Manifest) => new Date(m.built + 'T00:00:00').getTime();

const rings = (o: Outline): Ring[] => (o.type === 'Polygon' ? [o.coordinates[0]] : o.coordinates.map((p) => p[0]));

/**
 * The districts that share a border with this one, or come within about km of it: what
 * "Around my area" downloads with it (F22). From the simplified outlines the app carries.
 */
export function neighbours(ds: District[], id: string, km = 3): string[] {
  const me = ds.find((d) => d.id === id);
  if (!me) return [];
  const gy = km / 111.32, gx = km / (111.32 * Math.cos(((me.bounds[1] + me.bounds[3]) / 2) * (Math.PI / 180)));
  const mine = rings(me.outline).flat();
  return ds.filter((d) => d.id !== id && d.bounds[0] - gx <= me.bounds[2] && d.bounds[2] + gx >= me.bounds[0] && d.bounds[1] - gy <= me.bounds[3] && d.bounds[3] + gy >= me.bounds[1])
    .filter((d) => rings(d.outline).flat().some(([x, y]) => mine.some(([a, b]) => Math.abs(a - x) <= gx && Math.abs(b - y) <= gy)))
    .map((d) => d.id);
}

/** The outlines' rings, for drawing a district on the picker map. */
export const outlineRings = rings;

/** One short line for the menu (F34): how many districts are on the phone, and from when. */
export function packSummary(ps: { district: string; built: string }[]): string | null {
  if (!ps.length) return null;
  const dates = ps.map((p) => p.built).sort();
  const when = dates[0] === dates[dates.length - 1] ? `from ${dates[0]}` : `from ${dates[0]} to ${dates[dates.length - 1]}`;
  return ps.length === 1 ? `${label(ps[0].district)} on this phone, ${when}` : `${ps.length} districts on this phone, ${when}`;
}
