// A past deployment (N24, D51, docs/deployment-history.md): what is kept once one is finished,
// and its timeline. Pure: no files, no clock of its own. The files are pastStore.ts. Nothing
// here is ever read by a job or an open deployment.
import { asDeployment, type Deployment, type Gone, type Mark, markName, type MarkKind, type Note, WATER_LABEL, type WaterNote } from './deployment.ts';
import type { Point } from './location.ts';
import { SEEN } from './marks.ts';
import { clock, dated, dayOf } from './time.ts';
import { kindLabel } from './water.ts';

export const PAST_VERSION = 1;
export type Past = {
  v: typeof PAST_VERSION;
  finished: number;
  /** The nearest place when it was finished, or what the member typed. Null if no place was found. */
  name: string | null;
  deployment: Deployment;
};

/** One finished by mistake can be carried on for this long. A starting figure. */
export const CARRY_ON_MS = 24 * 60 * 60_000;
export const canCarryOn = (p: Past, now: number) => now - p.finished < CARRY_ON_MS;
export const NAME_MAX = 40;
export const nameOf = (p: Past) => p.name ?? 'Deployment';

/** Nothing was ever marked or noted: there is nothing to look back at, so it isn't kept. */
export const isEmpty = (d: Deployment) => !d.marks.length && !d.water.length && !d.gone.length && !d.notes.length;

/** Where it is named after: Staging, else the first mark, else water, else something since removed. */
export function placeOf(d: Deployment): Point | null {
  return (d.marks.find((m) => m.kind === 'staging') ?? d.marks[0] ?? d.water[0] ?? d.gone[0]?.was)?.point ?? null;
}

const n = (c: number, w: string) => `${c} ${w}${c === 1 ? '' : 's'}`;
/** Something to count: marks and marked water still on the map, or notes. */
export const hasAny = (d: Deployment) => !!(d.marks.length || d.water.length || d.notes.length);
/** "4 marks, 1 water note, 2 notes", for what is on the final map, and the general notes. */
export function countOf(d: Deployment): string {
  const parts = [d.marks.length ? n(d.marks.length, 'mark') : '', d.water.length ? n(d.water.length, 'water note') : '', d.notes.length ? n(d.notes.length, 'note') : ''].filter(Boolean);
  return parts.join(', ') || 'Nothing left on the map';
}

/** "27 Dec, 11:40 to 17:25", with the second day when it isn't the same one. */
export function spanOf(p: Past, now: number): string {
  const a = p.deployment.started, b = p.finished;
  return `${dated(a, now)} to ${dayOf(a, now) === dayOf(b, now) ? clock(b) : dated(b, now)}`;
}

/** One line of the timeline: something marked, moved, removed or written, and where. */
export type Line = {
  /** Holds until a line is deleted. */
  key: string;
  at: number;
  words: string;
  kind: MarkKind | 'water' | 'note';
  /** Null for a general note, which has no place. */
  point: Point | null;
  /** What it is about: the mark or note as it was then. */
  mark: Mark | null;
  water: WaterNote | null;
  /** The general note (N30), whose words are the line's. */
  note: Note | null;
  /** On the final map, as this line left it. */
  still: boolean;
  /** This line is the removal itself. */
  off: boolean;
  /** When and how it stopped being so, or null if it didn't. */
  end: { at: number; word: 'Moved' | 'Changed' | 'Removed' } | null;
};

const waterName = (w: WaterNote) => (w.kind === 'hydrant' ? 'Hydrant' : `Unverified ${kindLabel[w.kind].toLowerCase()}`);

/**
 * Everything in the order it happened, by the phone's clock. A mark is "moved" when an earlier
 * one of it, or of a kind that has only one, ended as it began.
 */
export function timeline(d: Deployment): Line[] {
  const out: Line[] = [];
  const follows = (m: Mark) => d.gone.some((g) => g.what === 'mark' && g.at === m.at
    && ((g.why === 'moved' && g.was.id === m.id && g.was !== m) || (g.why === 'replaced' && g.was.kind === m.kind && g.was !== m)));
  const mark = (key: string, m: Mark, g: Gone | null) => {
    out.push({
      key, at: m.at, words: `${markName(m)} ${follows(m) ? 'moved' : SEEN.includes(m.kind) ? 'seen' : 'marked'}`, kind: m.kind, point: m.point,
      mark: m, water: null, note: null, still: !g, off: false, end: g && { at: g.at, word: g.why === 'removed' ? 'Removed' : 'Moved' },
    });
  };
  const water = (key: string, w: WaterNote, g: Gone | null) => {
    out.push({
      key, at: w.at, words: w.state === 'has-water' ? `${waterName(w)}: has water` : `${waterName(w)} marked ${WATER_LABEL[w.state].toLowerCase()}`, kind: 'water', point: w.point,
      mark: null, water: w, note: null, still: !g, off: false, end: g && { at: g.at, word: g.why === 'removed' ? 'Removed' : 'Changed' },
    });
  };
  d.gone.forEach((g, i) => (g.what === 'mark' ? mark(`gone-${i}`, g.was, g) : water(`gone-${i}`, g.was, g)));
  d.marks.forEach((m, i) => mark(`mark-${i}`, m, null));
  d.water.forEach((w, i) => water(`water-${i}`, w, null));
  d.gone.forEach((g, i) => {
    if (g.why !== 'removed') return;
    out.push({
      key: `gone-${i}-off`, at: g.at, words: g.what === 'mark' ? `${markName(g.was)} removed` : `${waterName(g.was)}: note taken off`,
      kind: g.what === 'mark' ? g.was.kind : 'water', point: g.was.point, mark: g.what === 'mark' ? g.was : null, water: g.what === 'water' ? g.was : null, note: null, still: false, off: true, end: null,
    });
  });
  d.notes.forEach((x, i) => out.push({ key: `note-${i}`, at: x.at, words: x.text, kind: 'note', point: null, mark: null, water: null, note: x, still: false, off: false, end: null }));
  return out.sort((a, b) => a.at - b.at); // stable: a removal comes after what it removed
}

/**
 * Delete a line for good. Something marked and later removed is one record, so its two lines go
 * together: a removal deleted alone would read as if the mark had stayed. `gone` is every line
 * that goes, for the question asked first.
 */
export function deleteLine(d: Deployment, key: string): { after: Deployment; lines: Line[] } | null {
  const [what, at] = key.split('-'), i = Number(at), base = `${what}-${at}`;
  const lines = timeline(d).filter((l) => l.key === base || l.key === `${base}-off`);
  if (!lines.length) return null;
  const without = <T>(a: T[]) => a.filter((_, j) => j !== i);
  const after = what === 'mark' ? { ...d, marks: without(d.marks) } : what === 'water' ? { ...d, water: without(d.water) } : what === 'note' ? { ...d, notes: without(d.notes) } : { ...d, gone: without(d.gone) };
  return { after, lines };
}

/** When it was, and what came of it: under a tapped line's name on the map. */
export function lineWords(l: Line, now: number): string[] {
  const end = l.end && `${l.end.word} ${dayOf(l.end.at, now) === dayOf(l.at, now) ? `at ${clock(l.end.at)}` : dated(l.end.at, now)}.`;
  return [
    `${dated(l.at, now)}.${l.mark && !l.off ? (l.mark.how === 'truck' ? ' Marked at the truck.' : ' Placed on the map.') : ''}`,
    ...(l.mark?.note && !l.off ? [`Your note: ${l.mark.note}`] : []),
    ...(l.off ? ['This is where it was.'] : end ? [end] : []),
  ];
}

export function writePast(p: Past): string {
  return JSON.stringify({ v: p.v, finished: p.finished, name: p.name, deployment: p.deployment });
}

/** Null for anything that isn't exactly a past deployment. */
export function readPast(text: string): Past | null {
  let v: unknown;
  try { v = JSON.parse(text); } catch { return null; }
  if (typeof v !== 'object' || v === null) return null;
  const o = v as Record<string, unknown>;
  if (o.v !== PAST_VERSION || typeof o.finished !== 'number' || !Number.isFinite(o.finished) || o.finished <= 0) return null;
  if (o.name !== null && (typeof o.name !== 'string' || !o.name)) return null;
  const deployment = asDeployment(o.deployment);
  return deployment && { v: PAST_VERSION, finished: o.finished, name: o.name, deployment };
}
