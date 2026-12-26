// District packs on the phone (roadmap N3, spike S17): download from the pack host,
// check each file's size and SHA-256, then swap it in. A pack's manifest.json is
// written last, so a pack with a manifest is always whole; an interrupted update
// leaves the old pack in use.
import { Directory, File, Paths } from 'expo-file-system';
import * as Network from 'expo-network';
import { bytes, changed, CHECK_MS, checkManifest, FILES, labelFor, type Manifest, type PackFile, LIVE_URL, PACKS_URL } from './packs.ts';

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

export async function loadState(): Promise<State> {
  return { lastCheck: 0, host: null, ...(await readJson<State>(stateFile())) };
}
export async function saveState(s: State) { ensure(root()); await writeJson(stateFile(), s); }
export const hostOf = (s: State) => (s.host ?? PACKS_URL).replace(/\/+$/, '');
/** Where live files come from: the host set in Offline maps if there is one, otherwise live.sizeup.au. */
export const liveOf = (s: State) => (s.host ?? LIVE_URL).replace(/\/+$/, '');

// Listeners, so the map and address search reopen after a pack changes.
const listeners = new Set<() => void>();
export function onPacksChanged(fn: () => void) { listeners.add(fn); return () => { listeners.delete(fn); }; }
const changedNow = () => listeners.forEach((f) => f());

/** Packs on the phone that are whole: a manifest, and every file at its size. */
export async function installed(): Promise<Installed[]> {
  const r = root();
  if (!r.exists) return [];
  const out: Installed[] = [];
  for (const d of r.list()) {
    if (!(d instanceof Directory) || !/^d\d\d$/.test(d.name)) continue;
    const m = await readJson<Manifest>(new File(d, 'manifest.json'));
    if (!m) continue;
    if (FILES.every((f) => { const x = new File(d, f); return x.exists && x.size === m.files[f].size; })) out.push({ ...m, dir: d.uri });
  }
  return out.sort((a, b) => a.district.localeCompare(b.district));
}

export const fileOf = (p: Installed, f: PackFile) => new File(new Directory(p.dir), f);

export async function onWifi(): Promise<boolean> {
  return (await network()) === 'wifi';
}

/** Wi-Fi, something else, or not known: a browser never says (S28). */
export async function network(): Promise<'wifi' | 'other' | 'unknown'> {
  try {
    const t = (await Network.getNetworkStateAsync()).type;
    return t === Network.NetworkStateType.WIFI ? 'wifi' : t === Network.NetworkStateType.UNKNOWN ? 'unknown' : 'other';
  } catch { return 'unknown'; }
}

/** The newest manifest for a district, or an error message. */
export async function fetchManifest(host: string, district: string, fetchFn: typeof fetch = fetch): Promise<Manifest | string> {
  if (!host) return 'No pack host is set yet.';
  try {
    const url = `${host}/d${district}-manifest.json`;
    const res = await fetchFn(url, { headers: { 'Cache-Control': 'no-cache', ...labelFor(url) } });
    if (!res.ok) return res.status === 404 ? `There is no pack for district ${Number(district)} yet.` : `The pack host answered ${res.status}.`;
    const m = await res.json();
    return checkManifest(m, district) ?? (m as Manifest);
  } catch {
    return 'Could not reach the pack host: probably no signal.';
  }
}

export type Progress = { file: PackFile; done: number; total: number };

/**
 * Bring a district's pack up to the manifest: download the files that changed, check
 * them, then swap them in and write the manifest. Throws a message on any failure,
 * leaving the pack as it was.
 */
export async function install(host: string, m: Manifest, onProgress?: (p: Progress) => void, signal?: AbortSignal): Promise<void> {
  const dir = dirOf(m.district);
  ensure(dir);
  const have = await readJson<Manifest>(new File(dir, 'manifest.json'));
  const todo = changed(have, m);
  const total = todo.reduce((n, f) => n + m.files[f].size, 0);
  let before = 0;
  const fresh: [PackFile, File][] = [];
  try {
    for (const f of todo) {
      const e = m.files[f];
      const tmp = new File(dir, f + '.new');
      if (tmp.exists) tmp.delete();
      const url = `${host}/${e.path}`;
      const task = File.createDownloadTask(url, tmp, {
        headers: labelFor(url),
        signal,
        onProgress: ({ bytesWritten }) => onProgress?.({ file: f, done: before + bytesWritten, total }),
      });
      try { await task.downloadAsync(); } catch { throw signal?.aborted ? 'Download stopped.' : 'The download did not finish: check the signal and try again.'; }
      if (!tmp.exists || tmp.size !== e.size) throw `${f} came down the wrong size. Try again later.`;
      if ((await tmp.digest('SHA-256')) !== e.sha256) throw `${f} did not match its checksum. Try again later.`;
      fresh.push([f, tmp]);
      before += e.size;
    }
  } catch (err) {
    for (const [, t] of fresh) if (t.exists) t.delete();
    const t = todo.map((f) => new File(dir, f + '.new')).find((x) => x.exists);
    if (t) t.delete();
    throw typeof err === 'string' ? err : 'The download failed.';
  }
  // All files are here and checked: take the old manifest away, swap, write the new one.
  const mf = new File(dir, 'manifest.json');
  if (mf.exists) mf.delete();
  for (const [f, t] of fresh) {
    const dest = new File(dir, f);
    if (dest.exists) dest.delete();
    t.moveSync(dest);
  }
  await writeJson(mf, m);
  changedNow();
}

export async function remove(district: string) {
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
  const net = await network();
  if (!packs.length || net === 'other') return null;
  await saveState({ ...st, lastCheck: now });
  const done: string[] = [], ready: string[] = [];
  for (const p of packs) {
    const m = await fetchManifest(host, p.district, fetchFn);
    if (typeof m === 'string' || m.version === p.version) continue;
    if (net === 'unknown') { ready.push(`District ${Number(p.district)} (${Math.max(1, Math.round(bytes(p, m) / 1e6))} MB)`); continue; }
    try { await install(host, m); done.push(`District ${Number(p.district)}`); } catch { /* try again tomorrow */ }
  }
  if (ready.length) return `Map update ready: ${ready.join(', ')}. Get it in Offline maps.`;
  return done.length ? `Offline maps updated: ${done.join(', ')}.` : null;
}
