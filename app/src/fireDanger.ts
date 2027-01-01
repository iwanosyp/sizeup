// The fire danger rating and Total Fire Ban for the district a job or the truck is in, and DEECA's
// mapped burn areas (`docs/situational-awareness-plan.md` (not in the public copy), items 2 and 3). Both come in the VicEmergency
// read warningsStore.ts already makes, so nothing more leaves the phone. Which district a point is in
// comes from Vicmap's nine Total Fire Ban districts, carried in the app (packs/tfb.py, D73), simplified to
// about 100 m: within EDGE_M of a line both districts are named. The rating is in CFA's own words, with a
// colour drawn for Sizeup beside it, never alone. Facts only: what is declared, never what to do. Pure.
import type { Point } from './location.ts';
import { type BurnArea, dayKey, edgeMetres, inside, type Part, readWords, type Shape, today, type WarningFeed } from './warnings.ts';

/** Near a district line, by the carried outline: both are named. */
export const EDGE_M = 300;

type District = Shape & { name: string };
let districts: District[] | null = null;

function polys(g: { type: string; coordinates: unknown }): Part[] {
  if (g.type === 'Polygon') return [g.coordinates as Part];
  if (g.type === 'MultiPolygon') return g.coordinates as Part[];
  return [];
}
type Carried = { districts: { name: string; outline: { type: string; coordinates: unknown } }[] };
/** For the node tests, which can't require JSON: hand in the carried file. */
export function useDistricts(file: Carried) { districts = file.districts.map((d) => ({ name: d.name, parts: polys(d.outline) })); }
function all(): District[] {
  // Loaded on first use: 240 KB, read only when a rating is asked for.
  districts ??= (require('../assets/tfb-districts.json') as { districts: { name: string; outline: { type: string; coordinates: unknown } }[] })
    .districts.map((d) => ({ name: d.name, parts: polys(d.outline) }));
  return districts;
}

/** The district a point is in, and any other within EDGE_M of it; null outside Victoria's districts. */
export function districtAt(p: Point): { name: string; also: string[] } | null {
  const ds = all();
  const home = ds.find((d) => inside(p, d));
  const near = ds.filter((d) => d !== home && edgeMetres(p, d, EDGE_M) <= EDGE_M).map((d) => d.name);
  if (!home) return near.length ? { name: near[0], also: near.slice(1) } : null;
  return { name: home.name, also: near };
}

/** Lowest to highest, as CFA sets them since 2022. One Sizeup doesn't know sorts under Moderate. */
export const RATINGS = ['NO RATING', 'MODERATE', 'HIGH', 'EXTREME', 'CATASTROPHIC'] as const;
export const ratingRank = (r: string | null | undefined) => (r ? (RATINGS as readonly string[]).indexOf(r) : -1);

/** Drawn for Sizeup, close to the system's own, always with the rating written beside it. */
export function ratingColour(r: string | null): { fill: string; text: string } {
  switch (r) {
    case 'MODERATE': return { fill: '#3F9C35', text: '#FFFFFF' };
    case 'HIGH': return { fill: '#FEDD3A', text: '#000000' };
    case 'EXTREME': return { fill: '#F78100', text: '#000000' };
    case 'CATASTROPHIC': return { fill: '#AD0000', text: '#FFFFFF' };
    default: return { fill: '#8A8F94', text: '#FFFFFF' };
  }
}

export type DangerLine = {
  /** "Fire danger today: EXTREME · Total Fire Ban" */
  big: string;
  /** "Central district · tomorrow HIGH · CFA, by way of VicEmergency, read 14:07" */
  small: string;
  /** The small line where the rating shows as labels, so it says the day: "Today, Central district · CFA, ...". */
  under: string;
  /** Today's rating for the line's colour (the highest, on an edge). */
  rating: string | null;
  tfb: boolean;
};

/** The line for a point, or null with no read, no day for today in it (a kept read from yesterday), or outside the districts. */
export function dangerLine(f: WarningFeed | null, p: Point | null, now: number): DangerLine | null {
  if (!f?.days?.length || !p) return null;
  const at = districtAt(p);
  if (!at) return null;
  const key = today(now);
  const day = f.days.find((d) => d.day === key);
  if (!day) return null;
  const next = f.days.find((d) => d.day === dayKey(new Date(now).setHours(24, 0, 0, 0)));
  const names = [at.name, ...at.also];
  const one = (n: string) => ({ n, r: day.fdr[n] ?? null, ban: !!day.tfb[n], next: next?.fdr[n] ?? null });
  const each = names.map(one);
  const top = each.reduce((a, b) => (ratingRank(b.r) > ratingRank(a.r) ? b : a));
  const ban = each.some((e) => e.ban);
  const big = `Fire danger today: ${top.r ?? 'not given'}${ban ? ' · Total Fire Ban' : ''}`;
  const where = each.length === 1
    ? `${at.name} district`
    : `On the edge of ${each.map((e) => `${e.n} (${[e.r ?? 'not given', e.ban ? 'Total Fire Ban' : null].filter(Boolean).join(', ')})`).join(' and ')}`;
  const higher = each.map((e) => e.next).filter((r): r is string => ratingRank(r) > ratingRank(top.r)).sort((a, b) => ratingRank(b) - ratingRank(a))[0];
  const small = [where, higher ? `tomorrow ${higher}` : null, `CFA, through VicEmergency, ${readWords(f, now)}`].filter(Boolean).join(' · ');
  return { big, small, under: `Today, ${small.replace(/^On/, 'on')}`, rating: top.r, tfb: ban };
}

// Burn areas.

/** The burn areas a point is inside, newest mapped first. */
export function burnAt(f: WarningFeed | null, p: Point): BurnArea[] {
  return (f?.areas ?? []).filter((a) => inside(p, a)).sort((a, b) => (b.mapped || 0) - (a.mapped || 0));
}

/** "dated 22 Dec" from the date alone: DEECA gives the day, not the hour. It is the record's date, not when the
 * ground was mapped: on 29 Dec 2026 the capture was later than it for 86 of 153 fires, by up to 26 days (D83). */
export function mappedWords(a: BurnArea): string {
  if (!Number.isFinite(a.mapped)) return 'date not given';
  const d = new Date(a.mapped);
  return `dated ${d.getDate()} ${['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][d.getMonth()]}`;
}

/** "Inside the mapped burn area Enfield - Grubbed Rd, dated 22 Dec", or null. */
export function burnLine(f: WarningFeed | null, p: Point): string | null {
  const a = burnAt(f, p);
  if (!a.length) return null;
  return `Inside the mapped burn area ${a[0].name}, ${mappedWords(a[0])}${a.length > 1 ? ` (and ${a.length - 1} more)` : ''}`;
}

/** For the map: one feature per area, with its name and date for a label. */
export function burnShapes(f: WarningFeed | null) {
  return {
    type: 'FeatureCollection' as const,
    features: (f?.areas ?? []).map((a) => ({
      type: 'Feature' as const, properties: { id: a.id, name: a.name },
      geometry: { type: 'MultiPolygon' as const, coordinates: a.parts },
    })),
  };
}

/** The district's days in the feed, from today: "Today", "Tomorrow", "Thu 31 Dec". The highest on an edge. */
export function dangerDays(f: WarningFeed | null, p: Point, now: number): { day: string; label: string; rating: string | null; tfb: boolean }[] {
  const at = districtAt(p);
  if (!f?.days || !at) return [];
  const names = [at.name, ...at.also], key = today(now), next = dayKey(new Date(now).setHours(24, 0, 0, 0));
  return f.days.filter((d) => d.day >= key).map((d) => {
    const r = names.map((n) => d.fdr[n] ?? null).reduce((a, b) => (ratingRank(b) > ratingRank(a) ? b : a), null as string | null);
    const [y, m, dd] = d.day.split('-').map(Number), dt = new Date(y, m - 1, dd);
    const label = d.day === key ? 'Today' : d.day === next ? 'Tomorrow'
      : `${['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][dt.getDay()]} ${dd} ${['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][m - 1]}`;
    return { day: d.day, label, rating: r, tfb: names.some((n) => d.tfb[n]) };
  });
}
