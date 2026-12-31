// Files carried in the app, now only the rough map of the whole state (D119): copied out to the phone's
// documents once, and again when the app carries a different one. One copy at a time per
// file, so two screens asking at once don't trip over each other's half-copied file.
import { Asset } from 'expo-asset';
import { File, Paths } from 'expo-file-system';
import { Platform } from 'react-native';
import { downloadQueue, ORDER } from './queue.ts';

const copying = new Map<string, Promise<File>>();
const heard = new Set<() => void>();
/** Whether any carried file, or the routing engine, is downloading or waiting its turn. */
export const carriedBusy = () => copying.size > 0 || others > 0;
/** Called when a carried file starts or ends. Returns the way to stop. */
export function onCarried(f: () => void): () => void { heard.add(f); return () => { heard.delete(f); }; }

export function builtIn(name: string, mod: number): Promise<File> {
  let p = copying.get(name);
  if (!p) {
    p = copy(name, mod);
    copying.set(name, p);
    heard.forEach((f) => f());
    p.catch(() => {}).finally(() => { copying.delete(name); heard.forEach((f) => f()); });
  }
  return p;
}

async function copy(name: string, mod: number): Promise<File> {
  const dest = new File(Paths.document, name);
  const asset = await Asset.fromModule(mod).downloadAsync();
  const src = new File(asset.localUri!);
  if (!dest.exists || dest.size !== src.size) {
    const tmp = new File(Paths.document, name + '.tmp');
    if (tmp.exists) tmp.delete();
    const done = await turn(name);
    try { await src.copy(tmp); } finally { done(); }
    if (dest.exists) dest.delete();
    tmp.moveSync(dest);
  }
  return dest;
}

// In the browser on a first visit, each file is a download: one at a time, in order (queue.ts, P10).
// On a phone they are copies, not downloads.
const order = downloadQueue(ORDER);
const turn = (name: string): Promise<() => void> => (Platform.OS === 'web' ? order.turn(name) : Promise.resolve(() => {}));
let others = 0;
/** In the browser, waits for a download's place in the order (queue.ts) and gives the way to end it; on a phone at once. */
export async function inOrder(name: string): Promise<() => void> {
  others++; heard.forEach((f) => f());
  const done = await turn(name);
  let ended = false;
  return () => { if (ended) return; ended = true; done(); others--; heard.forEach((f) => f()); };
}

/**
 * In the browser, a carried map file not yet saved, read in pieces from the app's own server while
 * the whole of it downloads (speed plan step 4): its address, if the server answers in parts. Null
 * once it is saved, on a phone (where it is copied from the app), and with no signal. Asked once a
 * visit: without parts, the whole file is waited for, as before.
 */
const parts = new Map<string, Promise<string | null>>();
export function piecesOf(name: string, mod: number): Promise<string | null> {
  if (Platform.OS !== 'web' || new File(Paths.document, name).exists) return Promise.resolve(null);
  let p = parts.get(name);
  if (!p) {
    const uri = new URL(Asset.fromModule(mod).uri, location.href).href;
    p = (async () => {
      const ctl = new AbortController(), stop = setTimeout(() => ctl.abort(), 3000);
      try {
        const r = await fetch(uri, { headers: { Range: 'bytes=0-0' }, signal: ctl.signal });
        void r.body?.cancel();
        return r.status === 206 ? uri : null;
      } finally { clearTimeout(stop); }
    })().catch(() => null);
    parts.set(name, p);
  }
  return p.then((u) => (u && !new File(Paths.document, name).exists ? u : null));
}

/**
 * Until D119 the app carried District 7 as well, and copied its files out here. Nothing reads
 * them any more, so an updated app takes them off the phone: about 55 MB.
 */
const OLD_COPIES = ['addresses.sqlite', 'water.sqlite', 'routing.tar', 'roads.sqlite', 'basemap.pmtiles', 'topo.pmtiles', 'aerial.pmtiles'];
export function dropOldCopies() {
  for (const name of OLD_COPIES) for (const n of [name, name + '.tmp']) {
    try { const f = new File(Paths.document, n); if (f.exists) f.delete(); } catch { /* tried again next time */ }
  }
}
