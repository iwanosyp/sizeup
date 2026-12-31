// The messages over the maps that fold into the wind dot, and Show me (D95, U5). When each shows,
// what counts as a change after it is dismissed, and the words for a place on the way. Facts only,
// in the source's own words. Pure.
import type { Incident } from './incidents.ts';
import { incidentMore } from './incidents.ts';
import { nice } from './job.ts';
import { showDistance } from './nav/route.ts';
import type { Block } from './nav/way.ts';
import type { Point } from './location.ts';
import { type Closure, works } from './roads.ts';
import { clock, fromMelbourne, when } from './time.ts';
import type { Truck } from './truck.ts';
import { isWarning, type Warning, type WarningFeed } from './warnings.ts';
import { metresBetween } from './water.ts';

/** Each message shows this long, then folds. */
export const MESSAGE_MS = 10_000;
/** Undo, after dismissing one. */
export const UNDO_MS = 5000;
/** A road message that isn't dismissed opens again this close, and stays until the truck is past. */
export const REOPEN_M = 1000;
/** Show me goes back to the drive by itself this far before the next turn. */
export const BACK_M = 300;

function hash(s: string): string {
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h * 33) ^ s.charCodeAt(i)) >>> 0;
  return `${h.toString(36)}${s.length.toString(36)}`;
}
const sigs = new WeakMap<Warning, string>();
/** What a dismissed warning is known by: its level, kind and area. A new time or number on the same warning is no change; a new level or area is. */
export function warningSig(w: Warning): string {
  let s = sigs.get(w);
  if (!s) sigs.set(w, s = `w${hash(JSON.stringify([w.level, w.what, w.parts]))}`);
  return s;
}
/** The same for something on the way: a closure DTP updates is a change. */
export const blockSig = (b: Block) => `b${b.sig ?? `${b.id}|${b.text}`}`;

/** A warning area ahead on the way, dismissed as a notice only: being inside it is still said. */
export const areaSig = (b: Block) => `a${b.id}|${b.text}`;

/** The feed without the warnings dismissed. The maps' areas and the lists keep them all. */
export function without(f: WarningFeed | null, gone: (sig: string) => boolean): WarningFeed | null {
  if (!f) return null;
  const items = f.items.filter((w) => !isWarning(w) || !gone(warningSig(w)));
  return items.length === f.items.length ? f : { ...f, items };
}

/** Whether the road message is open: for its first seconds, and near it. */
export const openNow = (b: Block, along: number, fresh: boolean) => fresh || b.at - along <= REOPEN_M;

/** The kind of thing, for its icon and for what a dismissal says. */
export type BlockKind = 'closed' | 'hazard' | 'height' | 'load' | 'ford' | 'fire' | 'hotspot';
export function kindOf(b: Block): BlockKind {
  if (b.id.startsWith('sat')) return 'hotspot';
  if (b.id.startsWith('i')) return 'fire';
  if (/^height/i.test(b.text)) return 'height';
  if (/^load/i.test(b.text)) return 'load';
  if (/^ford/i.test(b.text)) return 'ford';
  return /closed/i.test(b.text) ? 'closed' : 'hazard';
}
export const KIND_WORDS: Record<BlockKind, string> = { closed: 'Closure', hazard: 'Road message', height: 'Height limit', load: 'Load limit', ford: 'Ford', fire: 'Fire', hotspot: 'Hotspot' };

/** Where it is: the closed length when there is one, and the point the map goes to. */
export function placeOf(b: Block, closure: Closure | null, incident: Incident | null): { line: Point[] | null; at: Point } {
  const line = closure && closure.at.length > 1 ? closure.at.map(([lon, lat]) => ({ lon, lat })) : null;
  const at = incident ? { lat: incident.lat, lon: incident.lon } : line ? line[Math.floor(line.length / 2)]
    : closure?.at[0] ? { lon: closure.at[0][0], lat: closure.at[0][1] } : b.off[Math.floor(b.off.length / 2)];
  return { line, at };
}

/** Everything known about it, a row each. DTP's own words are in quotes: they can hold advice, which is DTP's and not Sizeup's. */
export function about(b: Block, { closure, incident, truck, now, read, pack }: { closure: Closure | null; incident: Incident | null; truck: Truck | null; now: number; /** When the feed it is from was read. */ read: number | null; /** The road data on the phone, with its date. */ pack: string | null }): [string, string][] {
  const seen = read ? `, loaded ${clock(read)}` : '';
  const rows: [string, string | null | undefined][] = [];
  if (closure) {
    const line = closure.at, metres = line.slice(1).reduce((m, p, i) => m + metresBetween({ lon: line[i][0], lat: line[i][1] }, { lon: p[0], lat: p[1] }), 0);
    const t = closure.updated ? fromMelbourne(closure.updated) : null;
    rows.push(['Why', closure.subtype ?? closure.type], ['Length', metres >= 10 ? showDistance(metres) : null], ['Direction', closure.direction && (/^both$/i.test(closure.direction) ? 'Both directions' : closure.direction)],
      ['Works hours', closure.planned ? closure.hours : null],
      ['DTP says', closure.description && `"${closure.description}"`],
      ['Updated', closure.updated ? `${t === null ? closure.updated : when(t, now)}${seen}` : null],
      ['Source', `Department of Transport and Planning${works(closure) ? ', planned works' : ''}`]);
  } else if (incident) {
    rows.push(['Status', [incident.status, /small/i.test(incident.size) ? '' : incident.size].map((x) => x.trim()).filter(Boolean).join(', ')],
      ['Where', [incident.road, incident.locality].map((x) => (x ? nice(x) : '')).filter(Boolean).join(', ')], ['Details', incidentMore(incident, now)],
      ['Updated', incident.updated ? `${when(incident.updated, now)}${seen}` : null], ['Source', 'CFA incidents']);
  } else if (kindOf(b) === 'hotspot') {
    rows.push(['Seen', b.detail], ['Source', 'Geoscience Australia. Not for safety-of-life decisions']);
  } else {
    const k = kindOf(b);
    rows.push(['Your truck', truck && k === 'height' ? `${truck.metres} m high, as set in Settings` : truck && k === 'load' ? `${truck.tonnes} t, as set in Settings` : null],
      ['Source', `Vicmap Transport${b.source ?? pack ? `, ${b.source ?? pack}` : ''}`]);
  }
  return rows.filter((r): r is [string, string] => !!r[1]);
}

/** "1 min longer", from the seconds the way round adds. */
export function longer(secs: number): string {
  const m = Math.round(Math.abs(secs) / 60);
  return m === 0 ? 'about the same time' : `${m} min ${secs > 0 ? 'longer' : 'shorter'}`;
}
