// Roads on the phone (roadmap N5): access details from the pack that holds the job,
// and the latest closures snapshot from the pack host (the Worker keeps it; the DTP
// key never reaches phones). The snapshot is the whole state, so fetching it says
// nothing about where the job is.
import { File, Paths } from 'expo-file-system';
import * as SQLite from 'expo-sqlite';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { districts, inBuiltIn, whereToGet } from './basemap.ts';
import type { Point } from './location.ts';
import type { Route } from './nav/route.ts';
import { type Block, blocksOn } from './nav/way.ts';
import type { Truck } from './truck.ts';
import { labelFor, packFor } from './packs.ts';
import { fileOf, installed, liveOf, loadState, onPacksChanged } from './packStore.ts';
import { checkSnapshot, CLOSURE_M, type ClosureSnapshot, closuresNear, CLOSURES_STALE_MS, NEAR_M, type NearClosure, type Road, type RoadSummary, type Spot, summarise } from './roads.ts';
import { boxAround } from './water.ts';
import { builtIn } from './waterStore.ts';

export type RoadQuery = <T>(sql: string, params: number[]) => Promise<T[]>;

const dbs: Record<string, Promise<RoadQuery>> = {};
onPacksChanged(() => { for (const k of Object.keys(dbs)) delete dbs[k]; });

function openDb(file: File): Promise<RoadQuery> {
  return (dbs[file.uri] ??= (async () => {
    const dir = file.parentDirectory.uri.replace(/^file:\/\//, '');
    const db = await SQLite.openDatabaseAsync(file.name, { useNewConnection: true }, dir);
    return <T,>(sql: string, params: number[]) => db.getAllAsync<T>(sql, params);
  })());
}

async function roadsFile(p: Point): Promise<{ file: File; source: string } | null> {
  const pack = packFor(await installed(), districts, p, null);
  if (pack && pack.files['roads.sqlite']) return { file: fileOf(pack, 'roads.sqlite'), source: `District ${Number(pack.district)} pack, ${pack.built}` };
  if (inBuiltIn(p)) return { file: await builtIn('roads.sqlite', require('../assets/map/roads.sqlite')), source: 'Geelong and Bellarine test area, carried in the app' };
  return null;
}

const SQL = 'SELECT id, name, class, seal, feature, close_md, open_md, load, height, line FROM road WHERE y0 <= ? AND y1 >= ? AND x0 <= ? AND x1 >= ?';
const SPOTS = 'SELECT id, kind, name, height, load, lon / 1e6 AS lon, lat / 1e6 AS lat, updated FROM spot WHERE lat BETWEEN ? AND ? AND lon BETWEEN ? AND ?';

export async function findRoads(job: Point, q: RoadQuery, now: Date): Promise<RoadSummary> {
  const [x0, y0, x1, y1] = boxAround(job, NEAR_M);
  const roads = await q<Road>(SQL, [y1, y0, x1, x0]);
  // Packs built before 25 Dec 2026 have no spot table.
  const has = (await q<{ name: string }>("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'spot'", [])).length > 0;
  const spots = has ? await q<Spot>(SPOTS, [y0, y1, x0, x1]) : null;
  return summarise(job, roads, now, spots);
}

/** The limits, fords and seasonal tracks as far round the job as closures are listed, for the map (N22). */
export async function findLimits(job: Point, q: RoadQuery): Promise<Limits> {
  const [x0, y0, x1, y1] = boxAround(job, CLOSURE_M);
  const roads = await q<Road>(`${SQL} AND (feature = 'ford' OR height IS NOT NULL OR load IS NOT NULL OR close_md IS NOT NULL)`, [y1, y0, x1, x0]);
  const has = (await q<{ name: string }>("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'spot'", [])).length > 0;
  return { roads, spots: has ? await q<Spot>(`${SPOTS} AND (height IS NOT NULL OR load IS NOT NULL)`, [y0, y1, x0, x1]) : [] };
}

/** What the pack says is on the way: limits, fords, gates, and tracks closed for the season. */
export async function findOnWay(route: Route, q: RoadQuery): Promise<{ roads: Road[]; spots: Spot[] }> {
  const e6 = (d: number) => Math.round(d * 1e6), lats = route.points.map((p) => p.lat), lons = route.points.map((p) => p.lon), m = 0.001;
  const x0 = e6(Math.min(...lons) - m), x1 = e6(Math.max(...lons) + m), y0 = e6(Math.min(...lats) - m), y1 = e6(Math.max(...lats) + m);
  const box = [y1, y0, x1, x0];
  const roads = await q<Road>(`${SQL} AND (feature = 'ford' OR height IS NOT NULL OR load IS NOT NULL OR close_md IS NOT NULL)`, box);
  const has = (await q<{ name: string }>("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'spot'", [])).length > 0;
  const spots = has ? await q<Spot>(SPOTS, [y0, y1, x0, x1]) : [];
  // The roads a limit is on, to tell the road under a bridge from the road over it.
  for (const s of spots.filter((x) => x.name && (x.height || x.load))) {
    const X = e6(s.lon), Y = e6(s.lat);
    for (const r of await q<Road>(SQL, [Y + 100, Y - 100, X + 100, X - 100])) if (r.name === s.name && !roads.some((o) => o.id === r.id)) roads.push(r);
  }
  return { roads, spots };
}

/** Things on the route that can stop a truck, nearest first. undefined while looking, null when there is no road data. */
export function useOnWay(route: Route | null, job: Point | null, snap: ClosureSnapshot | null, now: number, truck: Truck | null = null): Block[] | null | undefined {
  const [got, setGot] = useState<{ route: Route; data: { roads: Road[]; spots: Spot[] } | null } | null>(null);
  useEffect(() => {
    if (!route || !job) return;
    let live = true;
    (async () => { const f = await roadsFile(job); return f && findOnWay(route, await openDb(f.file)); })().catch(() => null)
      .then((data) => { if (live) setGot({ route, data }); });
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [route]);
  const data = got && got.route === route ? got.data : undefined;
  const fresh = snap && now - snap.fetched <= CLOSURES_STALE_MS ? snap : null, day = new Date(now).toDateString();
  return useMemo(() => {
    if (!route || data === undefined) return undefined;
    const list = blocksOn(route, data?.roads ?? [], data?.spots ?? [], fresh, new Date(now), truck);
    return !data && !list.length ? null : list;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [route, data, fresh, day, truck]);
}

// ---- Closures snapshot ----

const kept = () => new File(Paths.document, 'closures.json');
/** A kept snapshot younger than this is used without asking again. */
export const FRESH_MS = 5 * 60_000;

export async function loadSnapshot(): Promise<ClosureSnapshot | null> {
  try {
    const f = kept();
    if (f.exists) { const s = checkSnapshot(JSON.parse(await f.text())); if (typeof s !== 'string') return s; }
  } catch { /* broken: fetch again */ }
  return null;
}

export async function fetchSnapshot(host: string, fetchFn: typeof fetch = fetch, timeoutMs = 10_000): Promise<ClosureSnapshot | string> {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), timeoutMs);
  try {
    const url = `${host}/closures.json`;
    const res = await fetchFn(url, { signal: ctl.signal, headers: labelFor(url) });
    if (!res.ok) return `No closures from the host (HTTP ${res.status}).`;
    const s = checkSnapshot(await res.json());
    if (typeof s !== 'string') await kept().write(JSON.stringify(s));
    return s;
  } catch {
    return 'No closures: probably no signal.';
  } finally {
    clearTimeout(timer);
  }
}

/** Roads and spots with a limit, a ford or a season, as the pack has them. */
export type Limits = { roads: Road[]; spots: Spot[] };

export type RoadsState = {
  summary: RoadSummary | null; source: string | null; problem: string | null;
  /** null: not set up, or too old to show. */
  closures: NearClosure[] | null; fetched: number | null;
  closureNote: string | null; busy: boolean; refresh: () => void;
  /** Every closure in the state, for the way there. null: none, or too old to use. */
  snapshot: ClosureSnapshot | null;
  /** For the map (N22). */
  limits: Limits | null;
};

/** The limits, fords and seasonal tracks round one place, for a map that is moved away from the truck (N17). null: none known yet. missing: no road data on the phone there. */
export function useLimits(p: Point | null): { limits: Limits | null; source: string | null; missing: boolean } {
  const [st, setSt] = useState<{ limits: Limits | null; source: string | null; missing: boolean }>({ limits: null, source: null, missing: false });
  const [gen, setGen] = useState(0);
  useEffect(() => onPacksChanged(() => setGen((g) => g + 1)), []);
  const at = p ? `${p.lat.toFixed(5)},${p.lon.toFixed(5)}` : '';
  useEffect(() => {
    if (!p) return;
    let live = true;
    (async () => { const f = await roadsFile(p); return f && { limits: await findLimits(p, await openDb(f.file)), source: f.source, missing: false }; })().catch(() => null)
      .then((r) => { if (live) setSt(r ?? { limits: null, source: null, missing: true }); });
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [at, gen]);
  return st;
}

export function useRoads(p: Point | null): RoadsState {
  const [st, setSt] = useState<Omit<RoadsState, 'refresh'>>({ summary: null, source: null, problem: null, closures: null, fetched: null, closureNote: null, busy: false, snapshot: null, limits: null });
  const [gen, setGen] = useState(0);
  useEffect(() => onPacksChanged(() => setGen((g) => g + 1)), []);
  const at = p ? `${p.lat.toFixed(5)},${p.lon.toFixed(5)}` : '';
  const run = useRef(0);

  useEffect(() => {
    if (!p) return;
    let live = true;
    (async () => {
      const f = await roadsFile(p);
      if (!f) return { limits: null, summary: null, source: null, problem: `No road data on the phone for this place. ${whereToGet(p)}` };
      const db = await openDb(f.file);
      return { summary: await findRoads(p, db, new Date()), limits: await findLimits(p, db), source: f.source, problem: null };
    })().then(
      (r) => { if (live) setSt((s) => ({ ...s, ...r })); },
      (e) => { if (live) setSt((s) => ({ ...s, summary: null, limits: null, problem: `Could not read the road data: ${String(e)}` })); },
    );
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [at, gen]);

  const closures = useCallback(async (force: boolean) => {
    if (!p) return;
    const id = ++run.current;
    const show = (snap: ClosureSnapshot | null, note: string | null, busy = false) => {
      if (id !== run.current) return;
      const list = snap ? closuresNear(p, snap, Date.now()) : null;
      setSt((s) => ({ ...s, closures: list, snapshot: list ? snap : null, fetched: snap?.fetched ?? null, busy,
        closureNote: note ?? (snap && !list ? 'The last closures we have are over 3 hours old, so they are not shown. Check VicTraffic.' : null) }));
    };
    const host = liveOf(await loadState());
    let snap = await loadSnapshot();
    if (!host) { show(null, 'Road closures are not set up yet: the closures feed has no host. Check VicTraffic.'); return; }
    if (!force && snap && Date.now() - snap.fetched < FRESH_MS) { show(snap, null); return; }
    show(snap, null, true);
    const got = await fetchSnapshot(host);
    if (typeof got === 'string') show(snap, snap ? null : `${got} Check VicTraffic.`);
    else { snap = got; show(snap, null); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [at]);

  useEffect(() => { closures(false); return () => { run.current++; }; }, [closures]);
  return { ...st, refresh: () => closures(true) };
}
