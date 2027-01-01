// Roads on the phone (roadmap N5): access details from the pack that holds the job,
// and the latest closures snapshot from the pack host (the Worker keeps it; the DTP
// key never reaches phones). The snapshot is the whole state, so fetching it says
// nothing about where the job is.
import { File, Paths } from 'expo-file-system';
import * as SQLite from 'expo-sqlite';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { districts, whereToGet } from './basemap.ts';
import type { Point } from './location.ts';
import type { Route } from './nav/route.ts';
import { type Block, blocksOn } from './nav/way.ts';
import { nearBorder, oneInOver } from './border.ts';
import { RADIUS_M, wayIn } from './wayIn.ts';
import type { Truck } from './truck.ts';
import { holderFor, label, labelFor } from './packs.ts';
import { fileOf, type Installed, installed, liveOf, loadState, onBeforePacksChange, onPacksChanged } from './packStore.ts';
import { checkSnapshot, CLOSURE_M, type ClosureSnapshot, closuresNear, CLOSURES_STALE_MS, ended, NEAR_M, type NearClosure, type Road, type RoadSummary, type Spot, summarise } from './roads.ts';
import { boxAround } from './water.ts';
import { type Gap, wayNeeds } from './wayDistricts.ts';
import { NO_LIMITS_OPEN, NO_ROADS_OPEN } from './trouble.ts';

export type RoadQuery = <T>(sql: string, params: number[]) => Promise<T[]>;

const dbs: Record<string, Promise<RoadQuery>> = {};
const handles = new Set<SQLite.SQLiteDatabase>();
async function closeDbs() {
  for (const k of Object.keys(dbs)) delete dbs[k];
  const open = [...handles];
  handles.clear();
  await Promise.all(open.map((db) => db.closeAsync?.().catch(() => {})));
}
onBeforePacksChange?.(closeDbs);
onPacksChanged(() => { void closeDbs(); });

function openDb(file: File): Promise<RoadQuery> {
  if (!dbs[file.uri]) {
    const p = (async () => {
      const dir = file.parentDirectory.uri.replace(/^file:\/\//, '');
      const db = await SQLite.openDatabaseAsync(file.name, { useNewConnection: true }, dir);
      handles.add(db);
      return <T,>(sql: string, params: number[]) => db.getAllAsync<T>(sql, params);
    })();
    p.catch(() => { if (dbs[file.uri] === p) delete dbs[file.uri]; });
    dbs[file.uri] = p;
  }
  return dbs[file.uri];
}

type RoadsFile = { file: File; source: string };
async function roadsFile(p: Point): Promise<RoadsFile | null> { return fileIn(holderFor(await installed(), districts, p)); }
async function fileIn(pack: Installed | null): Promise<RoadsFile | null> {
  if (pack && pack.files['roads.sqlite']) return { file: fileOf(pack, 'roads.sqlite'), source: `${label(pack.district)} map, ${pack.built}` };
  return null;
}

const SQL = 'SELECT id, name, class, seal, feature, close_md, open_md, load, height, line FROM road WHERE y0 <= ? AND y1 >= ? AND x0 <= ? AND x1 >= ?';
const SPOTS = 'SELECT id, kind, name, height, load, lon / 1e6 AS lon, lat / 1e6 AS lat, updated FROM spot WHERE lat BETWEEN ? AND ? AND lon BETWEEN ? AND ?';

// Packs built before 25 Dec 2026 have no spot table; check once per opened database (B32).
const hasSpotCache = new WeakMap<RoadQuery, Promise<boolean>>();
function hasSpot(q: RoadQuery): Promise<boolean> {
  let p = hasSpotCache.get(q);
  if (!p) {
    p = q<{ name: string }>("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'spot'", []).then((r) => r.length > 0);
    p.catch(() => hasSpotCache.delete(q));
    hasSpotCache.set(q, p);
  }
  return p;
}

export async function findRoads(job: Point, q: RoadQuery, now: Date): Promise<RoadSummary> {
  // Query RADIUS_M (4 km) once: summarise filters to NEAR_M (2 km), and wayIn uses the full 4 km (B32).
  const [a0, b0, a1, b1] = boxAround(job, RADIUS_M);
  const has = await hasSpot(q);
  const [wide, wideSpots] = await Promise.all([
    q<Road>(SQL, [b1, b0, a1, a0]),
    has ? q<Spot>(SPOTS, [b0, b1, a0, a1]) : Promise.resolve(null),
  ]);
  const sum = summarise(job, wide, now, wideSpots);
  // One way in (D74): the roads further round, from the same file.
  try {
    const way = wayIn(job, wide, now, wideSpots);
    // Only Victoria's roads are in the data, so near the border another way out may not be (X20).
    const over = way?.one ? nearBorder(districts, job, RADIUS_M + 1000) : null;
    sum.wayIn = over ? { one: false, text: oneInOver(over), line: null } : way;
  } catch { sum.wayIn = null; }
  return sum;
}

/** The limits, fords and seasonal tracks as far round the job as closures are listed, for the map (N22). */
export async function findLimits(job: Point, q: RoadQuery): Promise<Limits> {
  const [x0, y0, x1, y1] = boxAround(job, CLOSURE_M);
  const roads = await q<Road>(`${SQL} AND (feature = 'ford' OR height IS NOT NULL OR load IS NOT NULL OR close_md IS NOT NULL)`, [y1, y0, x1, x0]);
  const has = await hasSpot(q);
  return { roads, spots: has ? await q<Spot>(`${SPOTS} AND (height IS NOT NULL OR load IS NOT NULL)`, [y0, y1, x0, x1]) : [] };
}

/** Fast check: is p within ~50 m of any segment of route? Avoids N+1 SQLite queries for far spots (B32). */
function nearRoute(route: Route, p: Point): boolean {
  const pad = 0.0006; // ~65 m
  for (let i = 1; i < route.points.length; i++) {
    const a = route.points[i - 1], b = route.points[i];
    if (p.lat < Math.min(a.lat, b.lat) - pad || p.lat > Math.max(a.lat, b.lat) + pad) continue;
    if (p.lon < Math.min(a.lon, b.lon) - pad || p.lon > Math.max(a.lon, b.lon) + pad) continue;
    return true;
  }
  return false;
}

/** What the pack says is on the way: limits, fords, gates, and tracks closed for the season. */
export async function findOnWay(route: Route, q: RoadQuery): Promise<{ roads: Road[]; spots: Spot[] }> {
  const e6 = (d: number) => Math.round(d * 1e6), lats = route.points.map((p) => p.lat), lons = route.points.map((p) => p.lon), m = 0.001;
  const x0 = e6(Math.min(...lons) - m), x1 = e6(Math.max(...lons) + m), y0 = e6(Math.min(...lats) - m), y1 = e6(Math.max(...lats) + m);
  const box = [y1, y0, x1, x0];
  const roads = await q<Road>(`${SQL} AND (feature = 'ford' OR height IS NOT NULL OR load IS NOT NULL OR close_md IS NOT NULL)`, box);
  const has = await hasSpot(q);
  const spots = has ? await q<Spot>(SPOTS, [y0, y1, x0, x1]) : [];
  // The roads a limit is on, to tell the road under a bridge from the road over it (only for spots near the route).
  const seen = new Set(roads.map((r) => r.id));
  for (const s of spots) {
    if (!s.name || (!s.height && !s.load) || !nearRoute(route, s)) continue;
    const X = e6(s.lon), Y = e6(s.lat);
    for (const r of await q<Road>(SQL, [Y + 100, Y - 100, X + 100, X - 100])) {
      if (r.name === s.name && !seen.has(r.id)) { seen.add(r.id); roads.push(r); }
    }
  }
  return { roads, spots };
}

type WayData = { roads: Road[]; spots: Spot[] };

/**
 * The same from every district the route passes that is on the phone, not only the job's (X5), each thing
 * once and with its own district's date. gap: the districts there is no road data for. data: null for none at all.
 */
export async function readWay(route: Route): Promise<{ data: WayData | null; gap: Gap }> {
  const packs = await installed();
  const { read, gap } = wayNeeds(route, districts, packs.filter((k) => k.files['roads.sqlite']).map((k) => k.district));
  const roads = new Map<number, Road>(), spots = new Map<number, Spot>(), failed: string[] = [];
  await Promise.all(read.map(async (d) => {
    try {
      const f = (await fileIn(packs.find((k) => k.district === d) ?? null))!;
      const got = await findOnWay(route, await openDb(f.file));
      // Roads near a line between districts are in both files, under the same Vicmap number.
      for (const r of got.roads) if (!roads.has(r.id)) roads.set(r.id, { ...r, source: f.source });
      for (const s of got.spots) if (!spots.has(s.id)) spots.set(s.id, { ...s, source: f.source });
    } catch { failed.push(d); }
  }));
  return { data: read.length > failed.length ? { roads: [...roads.values()], spots: [...spots.values()] } : null,
    gap: { ...gap, districts: [...new Set([...gap.districts, ...failed])].sort() } };
}

/** blocks: things on the route that can stop a truck, nearest first; undefined while looking, null when there is no road data. gap: what part of the way has none. */
export type OnWayState = { blocks: Block[] | null | undefined; gap: Gap | null };

export function useOnWay(route: Route | null, snap: ClosureSnapshot | null, now: number, truck: Truck | null = null): OnWayState {
  const [got, setGot] = useState<{ route: Route; data: WayData | null; gap: Gap | null } | null>(null);
  // Read again when a district arrives, so a gap goes once it is filled.
  const [gen, setGen] = useState(0);
  useEffect(() => onPacksChanged(() => setGen((g) => g + 1)), []);
  useEffect(() => {
    if (!route) return;
    let live = true;
    readWay(route).catch(() => ({ data: null, gap: null })).then((r) => { if (live) setGot({ route, ...r }); });
    return () => { live = false; };
  }, [route, gen]);
  const data = got && got.route === route ? got.data : undefined, gap = got && got.route === route ? got.gap : null;
  const fresh = snap && now - snap.fetched <= CLOSURES_STALE_MS ? snap : null, day = new Date(now).toDateString(), over = ended(fresh?.items, now);
  const blocks = useMemo(() => {
    if (!route || data === undefined) return undefined;
    const list = blocksOn(route, data?.roads ?? [], data?.spots ?? [], fresh, new Date(now), truck);
    return !data && !list.length ? null : list;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [route, data, fresh, day, over, truck]);
  return { blocks, gap };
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
    if (!res.ok) return "Couldn't load road closures.";
    const s = checkSnapshot(await res.json());
    if (typeof s !== 'string') await kept().write(JSON.stringify(s));
    return s;
  } catch {
    return "Couldn't load road closures. There may be no signal.";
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
    if (!p) { setSt({ limits: null, source: null, missing: false }); return; }
    let live = true;
    (async () => { const f = await roadsFile(p); return f && { limits: await findLimits(p, await openDb(f.file)), source: f.source, missing: false }; })().catch(() => null)
      .then((r) => { if (live) setSt(r ?? { limits: null, source: null, missing: true }); });
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [at, gen]);
  return st;
}

export function useRoads(p: Point | null, skipSummary = false): RoadsState {
  const [st, setSt] = useState<Omit<RoadsState, 'refresh'>>({ summary: null, source: null, problem: null, closures: null, fetched: null, closureNote: null, busy: false, snapshot: null, limits: null });
  const [gen, setGen] = useState(0);
  useEffect(() => onPacksChanged(() => setGen((g) => g + 1)), []);
  const at = p ? `${p.lat.toFixed(5)},${p.lon.toFixed(5)}` : '';
  const run = useRef(0);

  useEffect(() => {
    setSt((s) => ({ ...s, summary: null, limits: null, source: null, problem: null }));
    if (!p) return;
    let live = true;
    (async () => {
      const f = await roadsFile(p);
      if (!f) return { limits: null, summary: null, source: null, problem: `No road data on the phone for this place. ${whereToGet(p)}` };
      const db = await openDb(f.file);
      // The road list shows as soon as it is worked out, and the limits after it (speed plan step 8, P17).
      const summary = skipSummary ? null : await findRoads(p, db, new Date());
      if (live && summary) setSt((s) => ({ ...s, summary, source: f.source, problem: null }));
      // A fault in the limits never takes the road list away (X14): the limits are said to be missing.
      const limits = await findLimits(p, db).catch(() => null);
      return { summary, limits, source: f.source, problem: limits ? null : NO_LIMITS_OPEN };
    })().then(
      (r) => { if (live) setSt((s) => ({ ...s, ...r })); },
      () => { if (live) setSt((s) => ({ ...s, summary: null, limits: null, problem: NO_ROADS_OPEN })); },
    );
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [at, gen, skipSummary]);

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
    if (!host) { show(null, "This version of Sizeup can't load road closures. Check VicTraffic."); return; }
    if (!force && snap && Date.now() - snap.fetched < FRESH_MS) { show(snap, null); return; }
    show(snap, null, true);
    const got = await fetchSnapshot(host);
    if (typeof got === 'string') show(snap, snap ? null : `${got} Check VicTraffic.`);
    else { snap = got; show(snap, null); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [at]);

  useEffect(() => { closures(false); return () => { run.current++; }; }, [closures]);
  // The same function from one draw to the next: screens set their 5 minute timer by it (X2).
  const refresh = useCallback(() => { closures(true); }, [closures]);
  return { ...st, refresh };
}
