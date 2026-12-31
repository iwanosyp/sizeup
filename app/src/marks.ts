// Strike team marks, step 3 (N17, docs/strike-team-plan.md, "Mark at the truck" to "Crowding").
// Pure: whether a GPS fix is good enough to save a mark in one tap, what a tag says, how far a
// placed mark is from the truck, and which tags keep their words when they would overlap.
import { ageOf, LABEL, type Mark, markName, type MarkKind } from './deployment.ts';
import type { Point } from './location.ts';
import type { Fix } from './nav/follow.ts';
import { type Size, toScreen, type View } from './mapView.ts';
import { showDistance } from './nav/route.ts';
import { dated, when } from './time.ts';
import { bearing, metresBetween } from './water.ts';
import { compass } from './weather.ts';

/** Starting figures, to check on a phone: a fix this fresh and this close saves in one tap. */
export const FIX_MAX_AGE_MS = 15_000;
export const FIX_MAX_ACCURACY_M = 30;

/** The Mark screen, as in the mock-up: what is marked at the truck, and what is seen from it. */
export const AT_TRUCK: readonly MarkKind[] = ['working', 'staging', 'meet', 'fill', 'gate', 'hazard'];
export const SEEN: readonly MarkKind[] = ['front', 'flank', 'team'];
/** Every tile, in order: Other, which the crew names, is last (N30). */
export const TILES: readonly MarkKind[] = [...AT_TRUCK, ...SEEN, 'other'];

/** Common names for an Other mark, one tap each. What is there, never that a place is safe (D26). */
export const COMMON: readonly string[] = ['Tree down', 'Powerline down', 'Track blocked', 'Turnaround'];
/** The names to offer: the crew's own on this deployment, newest first, then the common ones. */
export function namesToOffer(marks: readonly Mark[], most = 6): string[] {
  const used = [...marks].filter((m) => m.kind === 'other' && m.name).sort((a, b) => b.at - a.at).map((m) => m.name!);
  const out: string[] = [];
  for (const n of [...used, ...COMMON]) if (!out.some((x) => x.toLowerCase() === n.toLowerCase())) out.push(n);
  return out.slice(0, most);
}
/** On the Mark tiles: Working is said as the crew would. */
export const TILE: Record<MarkKind, string> = { ...LABEL, working: 'Working here' };
/** On the map's tags: short, to fit. */
export const SHORT: Record<MarkKind, string> = { ...LABEL, front: 'Front', flank: 'Flank', fill: 'Fill' };
const shortName = (m: Mark) => m.name ?? SHORT[m.kind];

/**
 * Why the truck's position isn't good enough to save a mark without placing it, or null if it is.
 * A mark in the wrong place is worse than one more tap.
 */
export function fixProblem(fix: Fix | null, now: number): string | null {
  if (!fix) return 'No GPS position yet. Place it on the map.';
  const age = now - fix.t;
  if (age > FIX_MAX_AGE_MS) return `The last GPS position is ${Math.round(age / 1000)} seconds old. Place it on the map.`;
  if (fix.accuracy > FIX_MAX_ACCURACY_M) return `GPS is only good to ${Math.round(fix.accuracy)} m here. Place it on the map.`;
  return null;
}

/** "now", "12 min", "1 h 20", "2 h", "3 days"; null when the phone's clock is behind the mark. */
export function shortAge(at: number, now: number): string | null {
  const a = ageOf({ kind: 'gate', at }, now);
  if (a.ago === null) return null;
  const m = Math.floor(Math.max(0, now - at) / 60_000);
  if (m < 1) return 'now';
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60);
  if (h < 24) return m % 60 ? `${h} h ${m % 60}` : `${h} h`;
  const d = Math.floor(h / 24);
  return d === 1 ? '1 day' : `${d} days`;
}

/** A tag's two lines: "Front" and "14:10, 12 min". Only the time when there is no age. */
export function tagLines(m: Mark, now: number): { name: string; time: string } {
  const age = shortAge(m.at, now);
  const t = when(m.at, now);
  return { name: shortName(m), time: age ? `${t}, ${age}` : t };
}

/** On a past deployment (N24): the day and time, never an age. */
export const pastTagLines = (m: Mark, now: number) => ({ name: shortName(m), time: dated(m.at, now) });

const WORDS = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'];
export const direction = (deg: number) => WORDS[Math.round((((deg % 360) + 360) % 360) / 45) % 8];

/** "650 m north of the truck", "at the truck", or null with no position. */
export function fromTruck(truck: Point | null, p: Point): string | null {
  if (!truck) return null;
  const d = metresBetween(truck, p);
  return d < 15 ? 'At the truck' : `${showDistance(d)} ${direction(bearing(truck, p))} of the truck`;
}

/** The same, short, for a row in a list: "650 m N". */
export function fromTruckShort(truck: Point | null, p: Point): string | null {
  if (!truck) return null;
  const d = metresBetween(truck, p);
  return d < 15 ? 'at the truck' : `${showDistance(d)} ${compass(bearing(truck, p))}`;
}

/** A tapped mark, in full: what, when, how it was made and where from the truck. */
export function markWords(m: Mark, truck: Point | null, now: number, on: 'phone' | 'tablet' = 'phone'): { title: string; lines: string[] } {
  const a = ageOf(m, now);
  return {
    title: markName(m),
    lines: [
      `${m.how === 'truck' ? 'Marked at the truck' : 'Placed on the map'}, ${when(m.at, now)}${a.ago ? `, ${a.ago}` : ''}.`,
      ...(a.old ? [m.kind === 'front' || m.kind === 'flank' ? 'Over 10 minutes old. The fire will have moved.' : 'Over an hour old.'] : []),
      ...(fromTruck(truck, m.point) ? [`${fromTruck(truck, m.point)}.`] : []),
      `Your mark, on this ${on} only.`,
    ],
  };
}

/** Roughly how big a tag is on the screen, above its point. */
export const TAG_H = 44;
export const ICON_ONLY = 34;
/** Icons of other marks held in one tag before "+2", and how wide each makes it. */
export const HELD_SHOWN = 3, HELD_W = 25;
const tagWidth = (l: { name: string; time: string }, noted: boolean) => 34 + Math.max(l.name.length, l.time.length) * 8.5 + (noted ? 14 : 0);

/**
 * Which marks keep their words where tags would overlap: the newest first. The others show
 * their icon only. None is ever left out: every mark comes back, in the same order. One whose
 * icon would be behind another tag goes in that tag instead: `under`, on the tag that holds it,
 * and `held` on the mark itself.
 */
export function crowd(marks: Mark[], v: View, s: Size, now: number, past = false): { id: string; words: boolean; under: string[]; held: boolean }[] {
  type B = { id: string; x0: number; y0: number; x1: number; y1: number };
  const overlaps = (a: B, b: B) => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;
  const placed: B[] = [];
  const words = new Set<string>(), under = new globalThis.Map<string, string[]>();
  for (const m of [...marks].sort((a, b) => b.at - a.at)) {
    const p = toScreen(v, s, m.point), w = tagWidth((past ? pastTagLines : tagLines)(m, now), !!m.note);
    const full = { id: m.id, x0: p.x - w / 2, y0: p.y - TAG_H - 8, x1: p.x + w / 2, y1: p.y };
    if (!placed.some((b) => overlaps(b, full))) { words.add(m.id); placed.push(full); }
    else {
      const mid = p.y - 8 - ICON_ONLY / 2, over = placed.find((b) => p.x > b.x0 && p.x < b.x1 && mid > b.y0 && mid < b.y1);
      if (over) {
        const all = [...(under.get(over.id) ?? []), m.id];
        under.set(over.id, all);
        if (all.length <= HELD_SHOWN + 1) { over.x0 -= HELD_W / 2; over.x1 += HELD_W / 2; }
        continue;
      }
      placed.push({ id: m.id, x0: p.x - ICON_ONLY / 2, y0: p.y - ICON_ONLY - 8, x1: p.x + ICON_ONLY / 2, y1: p.y });
    }
  }
  const held = new Set([...under.values()].flat());
  return marks.map((m) => ({ id: m.id, words: words.has(m.id), under: under.get(m.id) ?? [], held: held.has(m.id) }));
}

/** The icons, on a 24 by 24 grid, drawn for Sizeup (as in docs/mockups/strike-team.html). */
export const MARK_PATH: Record<MarkKind, string> = {
  working: 'M12 2a7.5 7.5 0 0 0-7.5 7.5C4.5 15 12 22 12 22s7.5-7 7.5-12.5A7.5 7.5 0 0 0 12 2zm0 4.5a3 3 0 1 1 0 6 3 3 0 0 1 0-6z',
  staging: 'M5 2h2v1h12l-3 4.5 3 4.5H7v10H5z',
  fill: 'M12 2c4 5.5 6.5 8.6 6.5 12.5a6.5 6.5 0 0 1-13 0C5.5 10.6 8 7.5 12 2z',
  gate: 'M2 5h2v3h16V5h2v15h-2v-3H4v3H2zM4 10v1.5h16V10zM4 13.5V15h16v-1.5z',
  hazard: 'M12 2l11 19H1zM11 9v6h2V9zM11 16.5v2h2v-2z',
  front: 'M12.6 2.2c.6 3.6 5.9 5.6 5.9 11.6a6.5 6.5 0 0 1-13 0c0-2.9 1.6-4.9 3-6.6.2 2 1 3.3 2.3 3.6-.5-3.6.2-6.1 1.8-8.6z',
  flank: 'M12.6 2.2c.6 3.6 5.9 5.6 5.9 11.6a6.5 6.5 0 0 1-13 0c0-2.9 1.6-4.9 3-6.6.2 2 1 3.3 2.3 3.6-.5-3.6.2-6.1 1.8-8.6z',
  team: 'M2 6h12v9h2V9h3l3 4v5h-2a2.5 2.5 0 0 1-5 0H9a2.5 2.5 0 0 1-5 0H2z',
  meet: 'M7 3a3 3 0 1 1 0 6 3 3 0 0 1 0-6zM17 3a3 3 0 1 1 0 6 3 3 0 0 1 0-6zM2 20v-5a5 5 0 0 1 10 0 5 5 0 0 1 10 0v5h-9v-4h-2v4z',
  other: 'M12 2l3 6.8 7.4 .7-5.6 4.9 1.7 7.2L12 17.8l-6.5 3.8 1.7-7.2L1.6 9.5 9 8.8z',
};
/** Lines around the flame, so front and flank are told apart without their words (D95, U12): over it for the front, at its sides for a flank. */
export const MARK_LINES: Partial<Record<MarkKind, string>> = { front: 'M3.5 6.5l8.5-4.5 8.5 4.5', flank: 'M3 4v16M21 4v16' };
