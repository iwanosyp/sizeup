// Strike team marks (N17, docs/strike-team-plan.md, D25 to D30): one deployment at a time, its
// marks and the water the crew marked empty. Pure: no files, no clock of its own. The file is
// deploymentStore.ts. What is kept is only what the plan lists: a version, when it started,
// the marks (kind, point, time, at the truck or placed), the water notes, and since version 2
// each mark and note as it was before it was moved, replaced or removed (N24, D51,
// docs/deployment-history.md). Nothing from a page (G5, D27).
import type { Point } from './location.ts';
import { ago, when } from './time.ts';
import type { Kind } from './water.ts';

/** 2: `gone` (N24). A version 1 file still opens, with nothing in it: an update never loses an open deployment. */
export const VERSION = 2;

export type MarkKind = 'working' | 'staging' | 'fill' | 'gate' | 'hazard' | 'front' | 'flank' | 'team';
export const KINDS: readonly MarkKind[] = ['working', 'staging', 'fill', 'gate', 'hazard', 'front', 'flank', 'team'];

/** The words for each kind. "Your marks" wording: never one that reads as official. */
export const LABEL: Record<MarkKind, string> = {
  working: 'Working', staging: 'Staging', fill: 'Fill point', gate: 'Gate', hazard: 'Hazard',
  front: 'Fire front', flank: 'Fire flank', team: 'Strike team',
};

/** These have one current mark: a new one replaces the old, and Undo puts the old one back. */
export const ONE_ONLY: readonly MarkKind[] = ['working', 'staging', 'team'];
/** These show as old after 10 minutes (D26); the others after an hour. */
export const FIRE: readonly MarkKind[] = ['front', 'flank'];
export const FIRE_OLD_MS = 10 * 60_000;
export const OTHER_OLD_MS = 60 * 60_000;
/** Nothing marked for this long: opening the app asks "Still on this deployment?". */
export const LEFT_OPEN_MS = 24 * 60 * 60_000;

export type Mark = {
  id: string;
  kind: MarkKind;
  point: Point;
  /** When it was made or last moved, on the phone's clock (ms). */
  at: number;
  /** Made at the truck's position, or placed on the map by hand. */
  how: 'truck' | 'placed';
};

export type WaterState = 'empty' | 'cant-use';
export const WATER_LABEL: Record<WaterState, string> = { empty: 'Empty', 'cant-use': "Can't use" };

export type WaterNote = {
  /** The water point's Vicmap ID and kind, so the note follows it through a pack update.
   * Both: hydrants, tanks and dams are numbered separately, so a hydrant and a dam can share an ID. */
  id: number;
  kind: Kind;
  point: Point;
  state: WaterState;
  at: number;
};

/**
 * A mark or water note as it was, when it stopped being so, and why: for the timeline of a past
 * deployment (N24). Never drawn on the open map or counted in any list. `replaced` is a newer
 * mark of a kind that has only one (Staging), or a newer note on the same water. Undo leaves none.
 */
export type Gone =
  | { what: 'mark'; was: Mark; why: 'moved' | 'replaced' | 'removed'; at: number }
  | { what: 'water'; was: WaterNote; why: 'replaced' | 'removed'; at: number };

export type Deployment = {
  v: typeof VERSION;
  started: number;
  marks: Mark[];
  water: WaterNote[];
  /** In the order it happened. */
  gone: Gone[];
};

export function start(now: number): Deployment {
  return { v: VERSION, started: now, marks: [], water: [], gone: [] };
}

/** A new mark's id: its time, and a count if two are made in the same millisecond. Never one a removed mark had. */
function newId(d: Deployment, at: number): string {
  const base = `m${at.toString(36)}`;
  let id = base;
  const taken = new Set([...d.marks.map((m) => m.id), ...d.gone.flatMap((g) => (g.what === 'mark' ? [g.was.id] : []))]);
  for (let n = 1; taken.has(id); n++) id = `${base}-${n}`;
  return id;
}

/** What a change did, so Undo can say it and put the deployment back as it was. */
export type Change = { before: Deployment; after: Deployment; said: string };

export function addMark(d: Deployment, kind: MarkKind, point: Point, at: number, how: Mark['how']): Change {
  const mark: Mark = { id: newId(d, at), kind, point, at, how };
  const old = ONE_ONLY.includes(kind) ? d.marks.find((m) => m.kind === kind) : undefined;
  const marks = [...d.marks.filter((m) => m !== old), mark];
  const gone: Gone[] = old ? [...d.gone, { what: 'mark', was: old, why: 'replaced', at }] : d.gone;
  return { before: d, after: { ...d, marks, gone }, said: old ? `${LABEL[kind]} moved here` : `${LABEL[kind]} marked` };
}

/** Moving a mark gives it a new time: it says where the crew last put it. */
export function moveMark(d: Deployment, id: string, point: Point, at: number): Change | null {
  const m = d.marks.find((x) => x.id === id);
  if (!m) return null;
  const moved: Mark = { ...m, point, at, how: 'placed' };
  return { before: d, after: { ...d, marks: d.marks.map((x) => (x === m ? moved : x)), gone: [...d.gone, { what: 'mark', was: m, why: 'moved', at }] }, said: `${LABEL[m.kind]} moved` };
}

/** Off the map, but kept as removed for the timeline. A mark made by mistake is undone instead. */
export function removeMark(d: Deployment, id: string, at: number): Change | null {
  const m = d.marks.find((x) => x.id === id);
  if (!m) return null;
  return { before: d, after: { ...d, marks: d.marks.filter((x) => x !== m), gone: [...d.gone, { what: 'mark', was: m, why: 'removed', at }] }, said: `${LABEL[m.kind]} removed` };
}

type WaterRef = { id: number; kind: Kind };
const same = (a: WaterRef, b: WaterRef) => a.id === b.id && a.kind === b.kind;
const WATER_NAME: Record<Kind, string> = { hydrant: 'Hydrant', tank: 'Tank', dam: 'Dam' };

/** Empty or Can't use, against the water point's Vicmap ID and kind. Marking it again replaces the note. */
export function markWater(d: Deployment, w: WaterRef & { point: Point }, state: WaterState, at: number): Change {
  const water = [...d.water.filter((x) => !same(x, w)), { id: w.id, kind: w.kind, point: { lat: w.point.lat, lon: w.point.lon }, state, at }];
  const old = waterNote(d.water, w);
  const gone: Gone[] = old ? [...d.gone, { what: 'water', was: old, why: 'replaced', at }] : d.gone;
  return { before: d, after: { ...d, water, gone }, said: `${WATER_NAME[w.kind]} marked ${WATER_LABEL[state].toLowerCase()}` };
}

export function clearWater(d: Deployment, w: WaterRef, at: number): Change | null {
  const old = waterNote(d.water, w);
  if (!old) return null;
  return { before: d, after: { ...d, water: d.water.filter((x) => x !== old), gone: [...d.gone, { what: 'water', was: old, why: 'removed', at }] }, said: `${WATER_NAME[w.kind]} note taken off` };
}

export function waterNote(notes: WaterNote[] | null, w: WaterRef): WaterNote | null {
  return notes?.find((x) => same(x, w)) ?? null;
}

/**
 * A nearest-water list with the points the crew marked left out, and how many: the list
 * then says "2 you marked empty, not listed".
 */
export function leaveOutMarked<T extends WaterRef>(list: T[], notes: WaterNote[] | null): { kept: T[]; left: number } {
  if (!notes || notes.length === 0) return { kept: list, left: 0 };
  const kept = list.filter((p) => !notes.some((n) => same(n, p)));
  return { kept, left: list.length - kept.length };
}

export function leftOutLine(left: number): string | null {
  return left === 0 ? null : `${left} you marked empty or can't use, not listed`;
}

export type Age = {
  /** "4 min ago", or null when the phone's clock is behind the mark's time: then only the time shows. */
  ago: string | null;
  /** The time it was made, on the phone's clock. Always shown. */
  time: string;
  /** Drawn as an outline: a fire mark after 10 minutes, the rest after an hour, and any mark with no age. */
  old: boolean;
};

/** Small differences between clocks are not a clock gone backwards. */
const CLOCK_SLACK_MS = 60_000;

export function ageOf(m: { kind: MarkKind; at: number }, now: number): Age {
  const time = when(m.at, now);
  if (now < m.at - CLOCK_SLACK_MS) return { ago: null, time, old: true };
  const limit = FIRE.includes(m.kind) ? FIRE_OLD_MS : OTHER_OLD_MS;
  return { ago: ago(Math.min(m.at, now), now), time, old: now - m.at >= limit };
}

/** The last time the crew marked anything, or the start. */
export function lastActivity(d: Deployment): number {
  return Math.max(d.started, ...d.marks.map((m) => m.at), ...d.water.map((w) => w.at));
}

/** Ask "Still on this deployment?" when nothing has been marked for 24 hours. Never ends it. */
export function leftOpen(d: Deployment, now: number): boolean {
  return now - lastActivity(d) >= LEFT_OPEN_MS;
}

// Reading the file back. Anything that isn't exactly a deployment is refused whole, so the store
// falls back to the one before rather than showing half of one.

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isTime = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v > 0;

function isPoint(v: unknown): v is Point {
  return isObj(v) && typeof v.lat === 'number' && typeof v.lon === 'number'
    && Math.abs(v.lat) <= 90 && Math.abs(v.lon) <= 180;
}

function isMark(v: unknown): v is Mark {
  return isObj(v) && typeof v.id === 'string' && v.id !== '' && KINDS.includes(v.kind as MarkKind)
    && isPoint(v.point) && isTime(v.at) && (v.how === 'truck' || v.how === 'placed');
}

function isNote(v: unknown): v is WaterNote {
  return isObj(v) && Number.isInteger(v.id) && (v.kind === 'hydrant' || v.kind === 'tank' || v.kind === 'dam') && isPoint(v.point) && isTime(v.at)
    && (v.state === 'empty' || v.state === 'cant-use');
}

function isGone(v: unknown): v is Gone {
  if (!isObj(v) || !isTime(v.at)) return false;
  if (v.what === 'mark') return isMark(v.was) && (v.why === 'moved' || v.why === 'replaced' || v.why === 'removed');
  return v.what === 'water' && isNote(v.was) && (v.why === 'replaced' || v.why === 'removed');
}

// Only the fields listed, whatever else a file holds.
const mark = ({ id, kind, point, at, how }: Mark): Mark => ({ id, kind, point: { lat: point.lat, lon: point.lon }, at, how });
const note = ({ id, kind, point, state, at }: WaterNote): WaterNote => ({ id, kind, point: { lat: point.lat, lon: point.lon }, state, at });

export function readDeployment(text: string): Deployment | null {
  try { return asDeployment(JSON.parse(text)); } catch { return null; }
}

/** What was read from a file, as a deployment, or null if it isn't exactly one. A past one is held the same way (N24). */
export function asDeployment(v: unknown): Deployment | null {
  if (!isObj(v) || (v.v !== 1 && v.v !== VERSION) || !isTime(v.started)) return null;
  if (!Array.isArray(v.marks) || !v.marks.every(isMark)) return null;
  if (!Array.isArray(v.water) || !v.water.every(isNote)) return null;
  const was = v.v === 1 ? [] : v.gone; // version 1 kept none
  if (!Array.isArray(was) || !was.every(isGone)) return null;
  const gone = was.map((g): Gone => (g.what === 'mark' ? { what: 'mark', was: mark(g.was), why: g.why, at: g.at } : { what: 'water', was: note(g.was), why: g.why, at: g.at }));
  return { v: VERSION, started: v.started, marks: v.marks.map(mark), water: v.water.map(note), gone };
}

export function writeDeployment(d: Deployment): string {
  return JSON.stringify({ v: d.v, started: d.started, marks: d.marks, water: d.water, gone: d.gone });
}
