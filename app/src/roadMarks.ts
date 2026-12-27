// Closures, hazards, limits and fords as marks on the maps (N22, D46). Closures and hazards are
// DTP's; height and load limits, fords and tracks closed for the season are Vicmap's. A closed
// length is drawn along its road. Each says what it is in the source's words. Facts only. Pure.
import { nice } from './job.ts';
import type { Point } from './location.ts';
import type { Block } from './nav/way.ts';
import { away, type Closure, CLOSURE_M, current, dayLabel, decodeLine, LOW_M, metresToLine, NEAR_M, type Road, seasonallyClosed, type Spot, roadClosed } from './roads.ts';
import { fromMelbourne, when } from './time.ts';
import { tooMuch, type Truck } from './truck.ts';

export type RoadKind = 'closed' | 'hazard' | 'height' | 'load' | 'ford';
export type RoadMark = {
  /** The same as its Block's, when it is on the route. */
  id: string;
  kind: RoadKind;
  at: [number, number];
  /** The closed length, or null for one spot. */
  line: [number, number][] | null;
  /** "Road closed: flood on road", "Height limit 2.7 m" */
  title: string;
  road: string | null;
  /** The source's own words, or why the truck can't use it. */
  detail: string | null;
  /** The source, with its date. */
  source: string;
  /** From the job. */
  metres: number;
  /** Near enough to the job to be counted on the map. */
  near: boolean;
  /** Under the mark: "2.7 m". */
  label: string;
};

/** The middle of a line by its length, which is where its mark goes. */
export function middle(line: [number, number][]): [number, number] {
  const k = Math.cos((line[0][1] * Math.PI) / 180);
  const len = line.slice(1).map((b, i) => Math.hypot((b[0] - line[i][0]) * k, b[1] - line[i][1]));
  let left = len.reduce((a, b) => a + b, 0) / 2;
  for (let i = 0; i < len.length; i++) {
    if (left <= len[i] && len[i] > 0) { const t = left / len[i], a = line[i], b = line[i + 1]; return [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])]; }
    left -= len[i];
  }
  return line[0];
}

/** DTP's closures and hazards. Closed only when DTP says the road is closed. */
export function closureMarks(job: Point, items: Closure[], now: number): RoadMark[] {
  return items.filter((c) => current(c) && c.at.length).map((c) => {
    const what = c.impact || c.subtype || c.type || 'Disruption', why = c.impact ? c.subtype || c.type : null;
    const at = c.updated ? fromMelbourne(c.updated) : null, metres = metresToLine(job, c.at);
    return {
      id: `c${c.id}`, kind: roadClosed(c) ? 'closed' : 'hazard', at: c.at.length > 1 ? middle(c.at) : c.at[0], line: c.at.length > 1 ? c.at : null,
      title: why && why.toLowerCase() !== what.toLowerCase() ? `${what}: ${why.toLowerCase()}` : what, road: c.road && nice(c.road), detail: c.description,
      source: `DTP${c.updated ? `, updated ${at === null ? c.updated : when(at, now)}` : ''}`, metres, near: metres <= CLOSURE_M, label: '',
    };
  });
}

/** Two of the same limit this close together are one thing, drawn as several points. */
const SAME_M = 200;
const add = (out: RoadMark[], m: RoadMark) => {
  const at = { lon: m.at[0], lat: m.at[1] };
  if (!out.some((o) => o.title === m.title && o.road === m.road && metresToLine(at, o.line ?? [o.at]) < SAME_M)) out.push(m);
};

/** Vicmap's limits, fords and tracks closed for the season. pack: the road data they are from, with its date. */
export function limitMarks(job: Point, roads: Road[], spots: Spot[], now: number, truck: Truck | null, pack: string | null): RoadMark[] {
  const all: RoadMark[] = [];
  const put = (id: string, kind: RoadKind, line: [number, number][], drawn: boolean, title: string, road: string | null, label: string, bad: string | null = null, updated: string | null = null) => {
    const metres = metresToLine(job, line);
    all.push({ id, kind, at: line.length > 1 ? middle(line) : line[0], line: drawn && line.length > 1 ? line : null, title, road: road && nice(road), detail: bad && yours(bad),
      source: `Vicmap${updated ? `, record from ${updated.slice(0, 4)}` : pack ? `, ${pack}` : ''}`, metres, near: metres <= NEAR_M, label });
  };
  const limits = (id: string, line: [number, number][], height: number | null, load: number | null, road: string | null, updated: string | null) => {
    const low = tooMuch(truck, null, height);
    if (height && (height < LOW_M || low)) put(`${id}h`, 'height', line, false, `Height limit ${height} m`, road, `${height} m`, low, updated);
    if (load) put(`${id}l`, 'load', line, false, `Load limit ${load} t`, road, `${load} t`, tooMuch(truck, load, null), updated);
  };
  for (const r of roads) {
    const closed = seasonallyClosed(r.close_md, r.open_md, new Date(now)) === true, ford = r.feature === 'ford';
    if (!closed && !ford && !r.load && !r.height) continue;
    const line = decodeLine(r.line);
    if (!line.length) continue;
    if (closed) put(`s${r.id}`, 'closed', line, true, `Seasonal closure until ${dayLabel(r.open_md!)}`, r.name, '');
    if (ford) put(`f${r.id}`, 'ford', line, false, 'Ford', r.name, 'Ford');
    limits(`r${r.id}`, line, r.height, r.load, r.name, null);
  }
  for (const s of spots) if (s.kind !== 'gate' && s.kind !== 'barrier') limits(`p${s.id}`, [[s.lon, s.lat]], s.height, s.load, s.name, s.updated);
  const out: RoadMark[] = [];
  for (const m of all.sort((a, b) => a.metres - b.metres)) add(out, m);
  return out;
}
const yours = (t: string) => t.replace(/for it \(truck (.*)\)/, 'for your truck ($1)');

/** The limits, fords and seasonal closures on the route, which can be further from the job than the rest. */
export function withRoute(job: Point, marks: RoadMark[], blocks: Block[] | null | undefined, pack: string | null): RoadMark[] {
  const out = [...marks];
  for (const b of blocks ?? []) {
    const id = /^([rp])\d+([hl])$|^([fs])\d+$/.exec(b.id), p = b.off[Math.floor(b.off.length / 2)];
    if (!id || !p || marks.some((m) => m.id === b.id)) continue;
    const kind: RoadKind = id[2] === 'h' ? 'height' : id[2] === 'l' ? 'load' : id[3] === 'f' ? 'ford' : 'closed';
    const at: [number, number] = [p.lon, p.lat], metres = metresToLine(job, [at]);
    add(out, { id: b.id, kind, at, line: null, title: kind === 'closed' ? b.say : b.text, road: b.road && nice(b.road), detail: b.keep ? yours(b.keep) : null, source: `Vicmap${pack ? `, ${pack}` : ''}`,
      metres, near: false, label: kind === 'ford' ? 'Ford' : /[\d.]+ (m|t)$/.exec(b.text)?.[0] ?? '' });
  }
  return out;
}

/** "2 closed, 1 hazard, 1 limit", for those near the job, or null when there are none. */
export function countWords(marks: RoadMark[]): string | null {
  const n = (...k: RoadKind[]) => marks.filter((m) => m.near && k.includes(m.kind)).length;
  const some = (x: number, one: string) => (x ? `${x} ${one}${x === 1 ? '' : 's'}` : null);
  return [n('closed') ? `${n('closed')} closed` : null, some(n('hazard'), 'hazard'), some(n('height', 'load'), 'limit'), some(n('ford'), 'ford')].filter(Boolean).join(', ') || null;
}

/** The points to fit on the screen to see them all, with the job. A long closure counts only where it is near. */
export function reach(job: Point, marks: RoadMark[]): Point[] {
  const near = marks.filter((m) => m.near).flatMap((m) => [m.at, ...(m.line ?? [])]).filter((p) => metresToLine(job, [p]) <= CLOSURE_M);
  return [job, ...near.map(([lon, lat]) => ({ lon, lat }))];
}

/** Two lists as one: the limits round the truck and those round where the map is looking (N17). An id is only unique within one pack. */
export function joinMarks(a: RoadMark[], b: RoadMark[]): RoadMark[] {
  const same = (x: RoadMark, y: RoadMark) => x.id === y.id && x.at[0] === y.at[0] && x.at[1] === y.at[1];
  return [...a, ...b.filter((m) => !a.some((x) => same(x, m))).map((m) => (a.some((x) => x.id === m.id) ? { ...m, id: `${m.id}b` } : m))];
}

/** A mark in words, for the bar. from: what the distance is from, or null when it would mean nothing. */
export function markWords(m: RoadMark, onRoute: boolean, from: 'the job' | 'the truck' | 'Staging' | null = 'the job'): { title: string; where: string; detail: string | null; source: string } {
  const far = from && (m.metres < 50 ? `at ${from}` : away(m.metres).replace(/away$/, `from ${from}`));
  const at = !far ? m.road ?? '' : m.road ? `${m.road}, ${far}` : far.replace(/^at/, 'At');
  return { title: m.title, where: `${at}${onRoute ? '. On the route Sizeup is giving' : ''}`, detail: m.detail, source: m.source };
}

const TOP: Record<RoadKind, number> = { ford: 0, load: 1, height: 1, hazard: 2, closed: 3 };
/** The marks for the map: a line for each closed length, and a point for every mark. */
export const markShapes = (marks: RoadMark[]) => ({
  type: 'FeatureCollection',
  features: marks.flatMap((m) => {
    const properties = { id: m.id, image: `road-${m.kind}`, label: m.label, top: TOP[m.kind], closed: m.kind === 'closed' };
    return [...(m.line ? [{ type: 'Feature', properties, geometry: { type: 'LineString', coordinates: m.line } }] : []), { type: 'Feature', properties, geometry: { type: 'Point', coordinates: m.at } }];
  }),
});
