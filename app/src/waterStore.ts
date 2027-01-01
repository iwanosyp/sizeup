// Nearest water on the phone (roadmap N4): water points from the pack that holds the
// job, ranked by driving time with Valhalla on the same pack's routing tiles. Falls
// back to a straight line, said as such, if routing is not possible.
import { File } from 'expo-file-system';
import * as SQLite from 'expo-sqlite';
import { useEffect, useState } from 'react';
import Routing from '../modules/sizeup-routing';
import { districts, whereToGet } from './basemap.ts';
import type { Point } from './location.ts';
import { decode } from './nav/route.ts';
import { holderFor, label } from './packs.ts';
import { fileOf, installed, onBeforePacksChange, onPacksChanged, vicRouting } from './packStore.ts';
import { boxAround, byRoad, leavingOut, MAPPED_MAX_M, matrixRequest, metresBetween, nearest, type Ranked, searchHydrants, SHOW, type WaterPoint, type WaterResult, withRoads } from './water.ts';
import { leaveOutMarked, type WaterNote } from './deployment.ts';
import { useMarkedWater } from './markedWaterStore.ts';

export type Query = (sql: string, params: number[]) => Promise<WaterPoint[]>;
export type Engine = { open(tar: string): Promise<unknown>; matrix(json: string): Promise<string>; route?(json: string): Promise<string> };

const dbs: Record<string, Promise<Query>> = {};
const handles = new Set<SQLite.SQLiteDatabase>();
async function closeDbs() {
  for (const k of Object.keys(dbs)) delete dbs[k];
  const open = [...handles];
  handles.clear();
  await Promise.all(open.map((db) => db.closeAsync?.().catch(() => {})));
}
onBeforePacksChange?.(closeDbs);
onPacksChanged(() => { void closeDbs(); });

function openDb(file: File): Promise<Query> {
  if (!dbs[file.uri]) {
    const p = (async () => {
      const dir = file.parentDirectory.uri.replace(/^file:\/\//, '');
      const db = await SQLite.openDatabaseAsync(file.name, { useNewConnection: true }, dir);
      handles.add(db);
      return (sql: string, params: number[]) => db.getAllAsync<WaterPoint>(sql, params);
    })();
    p.catch(() => { if (dbs[file.uri] === p) delete dbs[file.uri]; });
    dbs[file.uri] = p;
  }
  return dbs[file.uri];
}

import { builtIn } from './builtIn.ts';
import { NO_WATER_OPENS } from './trouble.ts';

/** The water and routing files for a point, or null if no pack on the phone holds it. */
export async function filesFor(p: Point): Promise<{ water: File; routing: File; source: string } | null> {
  const f = await districtFiles(p);
  // The statewide routing file once it is on the phone (D78): the same one for the directions and
  // the water list, so the tiles are not swapped back and forth (in a browser each swap is a copy).
  const vic = f && await vicRouting();
  return f && vic ? { ...f, routing: vic.file } : f;
}

async function districtFiles(p: Point): Promise<{ water: File; routing: File; source: string } | null> {
  const pack = holderFor(await installed(), districts, p);
  if (pack && pack.files['water.sqlite']) {
    return { water: fileOf(pack, 'water.sqlite'), routing: fileOf(pack, 'routing.tar'), source: `${label(pack.district)} map, ${pack.built}` };
  }
  return null;
}

const SQL = 'SELECT id, kind, lon / 1e6 AS lon, lat / 1e6 AS lat, verified, substance, area, name FROM water WHERE lat BETWEEN ? AND ? AND lon BETWEEN ? AND ?';
/** Packs built before D84 have no area or name. */
const OLD_SQL = SQL.replace(', area, name', '');
const old = new WeakSet<Query>();

async function around(q: Query, p: Point, m: number) {
  const [x0, y0, x1, y1] = boxAround(p, m);
  if (!old.has(q)) {
    try { return await q(SQL, [y0, y1, x0, x1]); } catch (e) { if (!/no such column/i.test(String(e))) throw e; old.add(q); }
  }
  return q(OLD_SQL, [y0, y1, x0, x1]);
}

/** Driving times for these points, or null when routing is not possible. */
async function legs(engine: Engine, tar: string, job: Point, c: Ranked[]): Promise<Ranked[] | null> {
  if (!c.length) return c;
  try {
    await engine.open(tar.replace(/^file:\/\//, ''));
    return withRoads(c, await engine.matrix(matrixRequest(job, c)));
  } catch {
    return null;
  }
}

class Stopped extends Error {}

/**
 * The nearest hydrants and, separately, the nearest mapped water (tanks and dams).
 * onFirst gets a first answer, marked partial, when hydrants further out are still to be
 * checked. live: false once the answer is no longer wanted, so the engine is free for the next job.
 */
export async function findWater(job: Point, q: Query, engine: Engine, tar: string,
  onFirst?: (r: WaterResult) => void, live: () => boolean = () => true, marked: WaterNote[] = []): Promise<WaterResult> {
  const ask = (c: Ranked[]) => { if (!live()) throw new Stopped(); return legs(engine, tar, job, c); };
  // Water the crew marked on a deployment is left out before ranking, so the lists stay full (N17).
  const out = leavingOut((w) => leaveOutMarked([w], marked).left > 0);
  const near = nearest(job, out.keep(await around(q, job, MAPPED_MAX_M)).filter((w) => w.kind !== 'hydrant'), 20).filter((w) => w.line <= MAPPED_MAX_M);
  const m = await ask(near);
  const mOk = !!m && (!near.length || m.some((w) => w.road)); // no road to any: the straight-line order
  const mapped = mOk ? byRoad(m) : near;
  const result = (hydrants: Ranked[], hOk: boolean, partial = false): WaterResult => {
    const ok = hydrants.length ? hOk : mOk; // the heading speaks for the hydrants
    return {
      hydrants: hydrants.slice(0, SHOW),
      mapped: mapped.slice(0, SHOW),
      by: ok ? 'road' : 'line',
      why: ok ? null : 'Driving distances were not possible here, so this is by straight line. The nearest in a straight line is often not the nearest by road.',
      within500: close,
      ...(partial ? { partial } : {}),
      ...(marked.length ? { left: { hydrants: out.count('hydrants'), mapped: out.count('mapped') } } : {}),
    };
  };
  const close = out.keep(await around(q, job, 600)).filter((w) => w.kind === 'hydrant' && metresBetween(job, w) <= 500).length;
  const h = await searchHydrants(job, async (r) => out.keep(await around(q, job, r)).filter((w) => w.kind === 'hydrant'), ask,
    (list) => onFirst?.(result(list, true, true)));
  return result(h.list, h.ok);
}

/** More hydrants than this in view would be a smear of dots: the map asks to zoom in. */
export const DOTS = 600;

/** Every hydrant in a box (west, south, east, north), or null when there are too many to draw. */
export async function hydrantsIn(q: Query, [w, s, e, n]: number[]): Promise<WaterPoint[] | null> {
  const e6 = (d: number) => Math.round(d * 1e6);
  const got = await q(`${OLD_SQL} AND kind = 'hydrant' LIMIT ${DOTS + 1}`, [e6(s), e6(n), e6(w), e6(e)]);
  return got.length > DOTS ? null : got;
}

/** Goes up when a district arrives or goes, so what is on the screen is read again (X12). */
function usePacksGen(): number {
  const [gen, setGen] = useState(0);
  useEffect(() => onPacksChanged(() => setGen((g) => g + 1)), []);
  return gen;
}

/** The hydrants in view, from the pack that holds the job. `tooMany`: zoom in to see them. */
export function useHydrantsIn(job: Point | null, box: number[] | null): { list: WaterPoint[]; tooMany: boolean } {
  const [got, setGot] = useState<{ list: WaterPoint[]; tooMany: boolean }>({ list: [], tooMany: false });
  const key = job && box ? box.map((d) => d.toFixed(4)).join() : '', gen = usePacksGen();
  useEffect(() => {
    if (!job || !box) return;
    let live = true;
    (async () => {
      const f = await districtFiles(job);
      const l = f ? await hydrantsIn(await openDb(f.water), box) : [];
      if (live) setGot({ list: l ?? [], tooMany: !l });
    })().catch(() => { if (live) setGot({ list: [], tooMany: false }); }); // the water card says why
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, gen]);
  return got;
}

/** Every water point in a box, hydrants, tanks and dams, for the deployment map (N17), or null when there are too many. */
export async function waterIn(q: Query, [w, s, e, n]: number[]): Promise<WaterPoint[] | null> {
  const e6 = (d: number) => Math.round(d * 1e6);
  const params = [e6(s), e6(n), e6(w), e6(e)];
  let got: WaterPoint[];
  if (!old.has(q)) {
    try { got = await q(`${SQL} LIMIT ${DOTS + 1}`, params); }
    catch (err) { if (!/no such column/i.test(String(err))) throw err; old.add(q); got = await q(`${OLD_SQL} LIMIT ${DOTS + 1}`, params); }
  } else {
    got = await q(`${OLD_SQL} LIMIT ${DOTS + 1}`, params);
  }
  return got.length > DOTS ? null : got;
}

/** All the water in view, from the pack that holds `at`. Nothing until `box` is given. */
export function useWaterIn(at: Point | null, box: number[] | null): { list: WaterPoint[]; tooMany: boolean } {
  const [got, setGot] = useState<{ list: WaterPoint[]; tooMany: boolean }>({ list: [], tooMany: false });
  const key = at && box ? box.map((d) => d.toFixed(4)).join() : '', gen = usePacksGen();
  useEffect(() => {
    if (!at || !box) { setGot({ list: [], tooMany: false }); return; }
    let live = true;
    (async () => {
      const f = await districtFiles(at);
      const l = f ? await waterIn(await openDb(f.water), box) : [];
      if (live) setGot({ list: l ?? [], tooMany: !l });
    })().catch(() => { if (live) setGot({ list: [], tooMany: false }); });
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, gen]);
  return got;
}

/** A hydrant this close by road needs no line drawn to it. */
const LINE_MIN_M = 30;

export type RoadLine = { id: number; line: Point[] };
/** The way by road from the job to each of these, for the dotted lines. One that can't be worked out is left off, so each says whose it is. */
export async function roadLines(job: Point, to: Ranked[], engine: Engine, tar: string): Promise<RoadLine[]> {
  const out: RoadLine[] = [];
  await engine.open(tar.replace(/^file:\/\//, ''));
  for (const w of to) {
    if (!w.road || w.road.metres <= LINE_MIN_M) continue;
    try {
      const a = JSON.parse(await engine.route!(JSON.stringify({ locations: [{ lat: job.lat, lon: job.lon }, { lat: w.lat, lon: w.lon }], costing: 'auto', units: 'kilometers' })));
      const line = decode(a.trip.legs[0].shape);
      if (line.length > 1) out.push({ id: w.id, line });
    } catch { /* no line for this one */ }
  }
  return out;
}

export function useRoadLines(job: Point | null, to: Ranked[]): RoadLine[] {
  const [lines, setLines] = useState<RoadLine[]>([]);
  const key = job ? `${job.lat},${job.lon}|${to.map((w) => w.id).join()}` : '', gen = usePacksGen();
  useEffect(() => {
    setLines([]);
    if (!job || !to.length) return;
    let live = true;
    (async () => {
      const f = await filesFor(job);
      const l = f ? await roadLines(job, to, Routing, f.routing.uri) : [];
      if (live) setLines(l);
    })().catch(() => {});
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, gen]);
  return lines;
}

export type WaterState = { result: WaterResult | null; busy: boolean; problem: string | null; source: string | null };

export function useWater(p: Point | null): WaterState {
  const [st, setSt] = useState<WaterState>({ result: null, busy: false, problem: null, source: null });
  const marked = useMarkedWater();
  const mk = marked.map((w) => `${w.kind}${w.id}`).sort().join();
  const gen = usePacksGen();
  const at = p ? `${p.lat.toFixed(5)},${p.lon.toFixed(5)}` : '';
  useEffect(() => {
    if (!p) { setSt({ result: null, busy: false, problem: null, source: null }); return; }
    let live = true;
    setSt({ result: null, busy: true, problem: null, source: null }); // never the last job's water
    (async () => {
      const f = await filesFor(p);
      if (!f) return { result: null, busy: false, problem: `No water data on the phone for this place. ${whereToGet(p)}`, source: null };
      return { result: await findWater(p, await openDb(f.water), Routing, f.routing.uri,
        (r) => { if (live) setSt({ result: r, busy: true, problem: null, source: f.source }); }, () => live, marked), busy: false, problem: null, source: f.source };
    })().then(
      (s) => { if (live) setSt(s); },
      () => { if (live) setSt({ result: null, busy: false, problem: NO_WATER_OPENS, source: null }); },
    );
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [at, gen, mk]);
  return st;
}
