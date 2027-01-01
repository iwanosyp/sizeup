// District packs on the phone (roadmap N3, spike S17): download from the pack host,
// check each file's size and SHA-256, then swap it in. A pack's manifest.json is
// written last, so a pack with a manifest is always whole; an interrupted update
// leaves the old pack in use.
import { Directory, File, Paths } from 'expo-file-system';
import * as Network from 'expo-network';
import { Platform } from 'react-native';
import { BAD_LIST, bytes, changed, CHECK_MS, checkManifest, EXTRAS, filesIn, label, labelFor, type Manifest, type PackFile, LIVE_URL, PACKS_URL } from './packs.ts';

export type Installed = Manifest & { dir: string };

const root = () => new Directory(Paths.document, 'packs');
const dirOf = (district: string) => new Directory(root(), `d${district}`);
const stateFile = () => new File(root(), 'state.json');

type State = { lastCheck: number; host: string | null };

async function readJson<T>(f: File): Promise<T | null> {
  try { return f.exists ? (JSON.parse(await f.text()) as T) : null; } catch { return null; }
}

async function writeJson(f: File, v: unknown) {
  const tmp = new File(f.parentDirectory, f.name + '.tmp');
  if (tmp.exists) tmp.delete();
  await tmp.write(JSON.stringify(v));
  if (f.exists) f.delete();
  tmp.moveSync(f);
}

function ensure(d: Directory) { if (!d.exists) d.create({ intermediates: true }); }

let stateKept: Promise<State> | null = null;
export async function loadState(): Promise<State> {
  if (!stateKept) {
    const read = readJson<State>(stateFile()).then((s) => ({ lastCheck: 0, host: null, ...s }));
    stateKept = read;
    read.catch(() => { if (stateKept === read) stateKept = null; });
  }
  return { ...(await stateKept) };
}
export async function saveState(s: State) { ensure(root()); await writeJson(stateFile(), s); stateKept = Promise.resolve({ ...s }); }
export const hostOf = (s: State) => (s.host ?? PACKS_URL).replace(/\/+$/, '');
/** Where live files come from: the host set in Offline maps if there is one, otherwise live.sizeup.au. */
export const liveOf = (s: State) => (s.host ?? LIVE_URL).replace(/\/+$/, '');

// Listeners, so the map and address search reopen after a pack changes.
const listeners = new Set<() => void>();
export function onPacksChanged(fn: () => void) { listeners.add(fn); return () => { listeners.delete(fn); }; }
const beforeListeners = new Set<() => Promise<void> | void>();
export function onBeforePacksChange(fn: () => Promise<void> | void) { beforeListeners.add(fn); return () => { beforeListeners.delete(fn); }; }
async function beforeChange() {
  await Promise.all([...beforeListeners].map((fn) => Promise.resolve().then(fn).catch(() => {})));
}
// The packs on the phone, read once and kept (speed plan, P5): every map, water, roads and address lookup
// asks, and each read lists the folder, opens each manifest and sizes every file. Forgotten before
// anything is told the packs changed, and whenever an install starts or fails part way, so a pack
// that isn't whole is never kept as one.
let kept: Promise<Installed[]> | null = null;
let vicKept: Promise<{ file: File; m: RoutingManifest } | null> | null = null;
/** Also for tests, which wipe the files without an install. */
export const forgetPacks = () => { kept = null; vicKept = null; stateKept = null; };
const forget = forgetPacks;
const changedNow = () => { forget(); listeners.forEach((f) => f()); };

const whole = (d: Directory, m: Manifest, f: PackFile) => { const x = new File(d, f); return x.exists && x.size === m.files[f]!.size; };

/**
 * A pack's manifest, less any extra (the aerial photo) that isn't there. A Sizeup from before the
 * photo saves the list without fetching it. The district must still work, and the photo must still
 * be fetched, so the version is made to differ from the host's.
 */
async function manifestIn(d: Directory): Promise<Manifest | null> {
  const m = await readJson<Manifest>(new File(d, 'manifest.json'));
  const gone = m ? EXTRAS.filter((f) => m.files[f] && !whole(d, m, f)) : [];
  if (!m || !gone.length) return m;
  const files = { ...m.files };
  for (const f of gone) delete files[f];
  return { ...m, files, version: `${m.version} less ${gone.join(', ')}` };
}

/** Packs on the phone that are whole: a manifest, and every file at its size. */
export async function installed(): Promise<Installed[]> {
  if (!kept) { const read = readInstalled(); kept = read; read.catch(() => { if (kept === read) forget(); }); }
  return [...(await kept)];
}

async function readInstalled(): Promise<Installed[]> {
  const r = root();
  if (!r.exists) return [];
  const out: Installed[] = [];
  for (const d of r.list()) {
    if (!(d instanceof Directory) || !/^d[a-z0-9-]+$/.test(d.name)) continue;
    const m = await manifestIn(d);
    if (!m) continue;
    if (filesIn(m).every((f) => whole(d, m, f))) out.push({ ...m, dir: d.uri });
  }
  return out.sort((a, b) => a.district.localeCompare(b.district));
}

export const fileOf = (p: Installed, f: PackFile) => new File(new Directory(p.dir), f);

/** What a browser says it is on. Chrome on Android says; Safari and most others don't. */
const browserSays = (): string | undefined => (globalThis.navigator as { connection?: { type?: string } } | undefined)?.connection?.type;

/** Wi-Fi, something else, or not known, as in most browsers (S28, D111). */
export async function network(): Promise<'wifi' | 'other' | 'unknown'> {
  try {
    const t = (await Network.getNetworkStateAsync()).type;
    if (Platform.OS === 'web' && t === Network.NetworkStateType.UNKNOWN) {
      const b = browserSays();
      return b === 'wifi' || b === 'ethernet' ? 'wifi' : b === 'cellular' ? 'other' : 'unknown';
    }
    return t === Network.NetworkStateType.WIFI ? 'wifi' : t === Network.NetworkStateType.UNKNOWN ? 'unknown' : 'other';
  } catch { return 'unknown'; }
}

/** The wrong size, or not the file its checksum says. The copy already on the phone stays. */
const DAMAGED = 'The download was damaged. Try again.';

/** The map server didn't answer at all. */
export const NO_ANSWER = "Couldn't download the maps. There may be no signal.";

/** The newest manifest for a district, or an error message. */
export async function fetchManifest(host: string, district: string, fetchFn: typeof fetch = fetch): Promise<Manifest | string> {
  if (!host) return "This version of Sizeup can't download maps.";
  try {
    const url = `${host}/d${district}-manifest.json`;
    const res = await fetchFn(url, { headers: { 'Cache-Control': 'no-cache', ...labelFor(url) } });
    if (!res.ok) return res.status === 404 ? `There are no offline maps for ${label(district)} yet.` : 'The map server has a problem. Try again later.';
    const m = await res.json();
    return checkManifest(m, district) ?? (m as Manifest);
  } catch {
    return NO_ANSWER;
  }
}

export type Progress = { file: PackFile; done: number; total: number };

/**
 * Bring a district's pack up to the manifest: download the files that changed, check
 * them, then swap them in and write the manifest. Throws a message on any failure,
 * leaving the pack as it was.
 */
export async function install(host: string, m: Manifest, onProgress?: (p: Progress) => void, signal?: AbortSignal): Promise<void> {
  forget();
  try { await installing(host, m, onProgress, signal); } finally { forget(); }
}

async function installing(host: string, m: Manifest, onProgress?: (p: Progress) => void, signal?: AbortSignal): Promise<void> {
  const dir = dirOf(m.district);
  ensure(dir);
  const have = await manifestIn(dir);
  const todo = changed(have, m);
  const total = todo.reduce((n, f) => n + m.files[f]!.size, 0);
  let before = 0;
  const fresh: [PackFile, File][] = [];
  try {
    for (const f of todo) {
      const e = m.files[f]!;
      const tmp = new File(dir, f + '.new');
      if (tmp.exists) tmp.delete();
      const url = `${host}/${e.path}`;
      const task = File.createDownloadTask(url, tmp, {
        headers: labelFor(url),
        signal,
        onProgress: ({ bytesWritten }) => onProgress?.({ file: f, done: before + bytesWritten, total }),
      });
      try { await task.downloadAsync(); } catch { throw signal?.aborted ? 'Download stopped.' : "The download didn't finish. Check your signal and the space on this phone, then try again."; }
      if (!tmp.exists || tmp.size !== e.size) throw DAMAGED;
      if ((await tmp.digest('SHA-256')) !== e.sha256) throw DAMAGED;
      fresh.push([f, tmp]);
      before += e.size;
    }
  } catch (err) {
    for (const [, t] of fresh) if (t.exists) t.delete();
    const t = todo.map((f) => new File(dir, f + '.new')).find((x) => x.exists);
    if (t) t.delete();
    throw typeof err === 'string' ? err : 'The download failed. Try again.';
  }
  // All files are here and checked: release open routing/SQLite handles, take the old manifest away, swap, write the new one.
  await beforeChange();
  const mf = new File(dir, 'manifest.json');
  if (mf.exists) mf.delete();
  for (const [f, t] of fresh) {
    const dest = new File(dir, f);
    if (dest.exists) dest.delete();
    t.moveSync(dest);
  }
  // The host no longer offers it: off the phone too.
  for (const f of EXTRAS) { const old = new File(dir, f); if (!m.files[f] && old.exists) old.delete(); }
  await writeJson(mf, m);
  changedNow();
}

export async function remove(district: string) {
  await beforeChange();
  const d = dirOf(district);
  if (d.exists) d.delete();
  changedNow();
}

/**
 * The daily check (S17): when Sizeup opens with no job, at most once a day, update
 * the packs on the phone, on Wi-Fi only. Returns what it did, for the address screen.
 * Where the network can't be told, as in a browser, it only checks, and says what is
 * ready and how big, so the download is the member's choice (S28).
 */
export async function dailyUpdate(now = Date.now(), fetchFn: typeof fetch = fetch): Promise<string | null> {
  const st = await loadState();
  const host = hostOf(st);
  if (!host || now - st.lastCheck < CHECK_MS) return null;
  const packs = await installed();
  // In a browser it only ever checks, even where the browser says it is on Wi-Fi (S28).
  const net = Platform.OS === 'web' ? 'unknown' : await network();
  if (!packs.length || net === 'other') return null;
  await saveState({ ...st, lastCheck: now });
  const done: string[] = [], ready: string[] = [];
  let answered = false;
  for (const p of packs) {
    const m = await fetchManifest(host, p.district, fetchFn);
    if (m !== NO_ANSWER) answered = true;
    if (typeof m === 'string' || m.version === p.version) continue;
    if (net === 'unknown') { ready.push(`${label(p.district)} (${Math.max(1, Math.round(bytes(p, m) / 1e6))} MB)`); continue; }
    try { await install(host, m); done.push(label(p.district)); } catch { /* try again tomorrow */ }
  }
  // No signal is no check: the day isn't used up, and the next time Sizeup opens it looks again (X17).
  if (!answered) { await saveState({ ...(await loadState()), lastCheck: st.lastCheck }); return null; }
  const vic = await vicRouting();
  if (vic) {
    const m = await fetchRouting(host, fetchFn);
    if (typeof m !== 'string' && m.version !== vic.m.version) {
      if (net === 'unknown') ready.push(`directions for all of Victoria (${Math.max(1, Math.round(m.files['routing.tar'].size / 1e6))} MB)`);
      else try { await installRouting(host, m); done.push('directions for all of Victoria'); } catch { /* try again tomorrow */ }
    }
  }
  if (ready.length) return `Map update ready: ${ready.join(', ')}. Get it in Offline maps.`;
  return done.length ? `Offline maps updated: ${done.join(', ')}.` : null;
}

/**
 * Directions across all of Victoria (D78): one routing file for the whole state, so a route can
 * start in one district and end in another. Kept apart from the districts, in packs/vic, with its
 * own manifest on the pack host. Once on the phone every route uses it.
 */
export const VIC = 'vic';
export type RoutingManifest = { format: number; district: typeof VIC; version: string; built: string; files: { 'routing.tar': { size: number; sha256: string; path: string } }; sources: Record<string, string> };
const vicDir = () => new Directory(root(), VIC);
export const isRouting = (m: { district: string }): m is RoutingManifest => m.district === VIC;

/** Is it one this app can use? An error message if not. */
export function checkRouting(m: unknown): string | null {
  const x = m as Partial<RoutingManifest> | null;
  const e = x?.files?.['routing.tar'];
  if (!x || x.district !== VIC || !(x.format! >= 1 && x.format! <= 1)) return BAD_LIST;
  return e && e.size > 0 && /^[0-9a-f]{64}$/.test(e.sha256) && /^[\w.-]+$/.test(e.path ?? '') ? null : BAD_LIST;
}

/** The statewide routing file and its manifest, if it is on the phone whole. */
export async function vicRouting(): Promise<{ file: File; m: RoutingManifest } | null> {
  if (!vicKept) {
    const read = (async () => {
      const d = vicDir();
      if (!d.exists) return null;
      const m = await readJson<RoutingManifest>(new File(d, 'manifest.json'));
      const f = new File(d, 'routing.tar');
      return m && f.exists && f.size === m.files['routing.tar'].size ? { file: f, m } : null;
    })();
    vicKept = read;
    read.catch(() => { if (vicKept === read) vicKept = null; });
  }
  return vicKept;
}

export async function fetchRouting(host: string, fetchFn: typeof fetch = fetch): Promise<RoutingManifest | string> {
  if (!host) return "This version of Sizeup can't download maps.";
  try {
    const url = `${host}/vic-routing-manifest.json`;
    const res = await fetchFn(url, { headers: { 'Cache-Control': 'no-cache', ...labelFor(url) } });
    if (!res.ok) return res.status === 404 ? "Directions for all of Victoria aren't ready to download yet." : 'The map server has a problem. Try again later.';
    const m = await res.json();
    return checkRouting(m) ?? (m as RoutingManifest);
  } catch {
    return "Couldn't download the maps. There may be no signal.";
  }
}

/** The statewide routing file to download with a district: null when it is on the phone, or can't be had now. */
export async function vicOffer(host: string): Promise<RoutingManifest | null> {
  if (await vicRouting()) return null;
  const m = await fetchRouting(host);
  return typeof m === 'string' ? null : m;
}

/** Download, check and swap in the statewide routing file, as install does a district's. */
export async function installRouting(host: string, m: RoutingManifest, onProgress?: (p: Progress) => void, signal?: AbortSignal): Promise<void> {
  const dir = vicDir();
  ensure(dir);
  const e = m.files['routing.tar'];
  const have = await vicRouting();
  if (have?.m.files['routing.tar'].sha256 === e.sha256) return;
  const tmp = new File(dir, 'routing.tar.new');
  if (tmp.exists) tmp.delete();
  const url = `${host}/${e.path}`;
  try {
    const task = File.createDownloadTask(url, tmp, { headers: labelFor(url), signal, onProgress: ({ bytesWritten }) => onProgress?.({ file: 'routing.tar', done: bytesWritten, total: e.size }) });
    try { await task.downloadAsync(); } catch { throw signal?.aborted ? 'Download stopped.' : "The download didn't finish. Check your signal and the space on this phone, then try again."; }
    if (!tmp.exists || tmp.size !== e.size) throw DAMAGED;
    if ((await tmp.digest('SHA-256')) !== e.sha256) throw DAMAGED;
  } catch (err) {
    if (tmp.exists) tmp.delete();
    throw typeof err === 'string' ? err : 'The download failed. Try again.';
  }
  await beforeChange();
  const mf = new File(dir, 'manifest.json');
  if (mf.exists) mf.delete();
  const dest = new File(dir, 'routing.tar');
  if (dest.exists) dest.delete();
  tmp.moveSync(dest);
  await writeJson(mf, m);
  changedNow();
}
