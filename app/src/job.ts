// A job as Sizeup holds it. Kept in memory only: nothing from the page is saved or sent.
import type { Match } from './address.ts';
import { findLocation, type Found, type Point } from './location.ts';

export type Source = 'link' | 'shared' | 'clipboard' | 'typed' | 'map';

export type Job = {
  receivedAt: number;
  source: Source;
  text: string;
  title: string;
  found: Found;
  /** Where the point came in, and where it is now (after a nudge). */
  original: Point | null;
  point: Point | null;
  address: string | null;
  shortlink: string | null;
  /** Shown under the point: how it was read, warnings, a short link being followed. */
  note: string | null;
  resolving: boolean;
  /** Looking for the address in the area's address pack. */
  locating: boolean;
  /** What the address pack found, if it was asked. */
  match: Match | null;
};

export const sourceLabel: Record<Source, string> = {
  link: 'From a map link',
  shared: 'Shared to Sizeup',
  clipboard: 'From the clipboard',
  typed: 'Typed in',
  map: 'Picked on the map',
};

/** A readable first line, unless it is only a link or coordinates. */
function titleFrom(text: string, found: Found): string {
  if (found.kind === 'point' && found.label) return found.label;
  const first = text.split(/\r?\n/).map((l) => l.trim()).find(Boolean) ?? '';
  if (!first || /^(geo:|https?:)/i.test(first) || findLocation(first).kind === 'point') return 'Job';
  const t = first.length > 60 ? first.slice(0, 57) + '...' : first;
  return t === t.toUpperCase() ? t.charAt(0) + t.slice(1).toLowerCase() : t;
}

export function makeJob(text: string, source: Source, now = Date.now()): Job {
  const found = findLocation(text);
  const point = found.kind === 'point' ? found.point : null;
  return {
    receivedAt: now,
    source,
    text,
    title: titleFrom(text, found),
    found,
    original: point,
    point,
    address: found.kind === 'address' ? found.query : null,
    shortlink: found.kind === 'shortlink' ? found.url : null,
    note: found.kind === 'point' ? found.note ?? null : null,
    resolving: found.kind === 'shortlink',
    locating: !point && found.kind !== 'shortlink' && !!text.trim(),
    match: null,
  };
}

/** "120 PORTARLINGTON ROAD, DRYSDALE" -> "120 Portarlington Road, Drysdale". */
export function nice(label: string): string {
  return label.toLowerCase().replace(/(^|[\s(\/-])([a-z])/g, (_, a, b) => a + b.toUpperCase()).replace(/ And /g, ' and ');
}

/** Is the matched point good enough to put on the card and Go to? A locality's centre is not. */
export const usable = (m: Match | null) => !!m?.point && m.level !== 'locality' && m.level !== 'none';

/** Put what the address pack found on the job. */
export function withMatch(j: Job, m: Match): Job {
  const p = usable(m) ? { lat: m.point!.lat, lon: m.point!.lon } : null;
  return {
    ...j,
    locating: false,
    match: m,
    point: p ?? j.point,
    original: p ?? j.original,
    address: j.address ?? (p ? nice(m.label) : null),
  };
}

const ROAD = /\w\s+(?:ST|RD|AVE?|CT|DR|HWY|LN|CRES|PDE|TCE|WAY|PL|GR|CL|ROAD|STREET|AVENUE|DRIVE|COURT|HIGHWAY|LANE|CRESCENT|PARADE|TERRACE|PLACE|GROVE|CLOSE|TRACK|ESPLANADE)\b/i;

/** The line of a page that looks most like the address. */
function addressLine(text: string): string {
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  return lines.find((l) => /^\d+[A-Z]?(?:-\d+)?\s+[A-Z]/i.test(l))
    ?? lines.find((l) => ROAD.test(l))
    ?? lines[0] ?? text.trim();
}

/** Does the clipboard hold something to go on: a point, a map link, or a line with a road in it? */
export function readsAsJob(text: string): boolean {
  const k = findLocation(text).kind;
  return k !== 'none' || text.split(/\r?\n/).some((l) => ROAD.test(l));
}

/** What the Paste button would use: "12 High St Drysdale". Read out by TalkBack. */
export function preview(text: string): string {
  const f = findLocation(text);
  const place = f.kind === 'point' ? (f.label ?? `a point (${f.via})`)
    : f.kind === 'shortlink' ? 'a Google Maps link'
    : addressLine(text);
  const short = place.length > 48 ? place.slice(0, 45) + '...' : place;
  return short === short.toUpperCase() ? nice(short) : short;
}
