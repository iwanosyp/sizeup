// expo-file-system's File, Directory and Paths for the browser build (S28, D44), on IndexedDB.
// Every file is a Blob under its path. The list of paths and sizes is kept in memory, so the
// app's sync calls (exists, size, list, delete, moveSync) work; changes are written to
// IndexedDB in order, and every read waits for the writes before it.
// Paths look like the phone's: file:///doc/packs/d07/water.sqlite.

const DB = 'sizeup-files', STORE = 'files';
const sizes = new Map<string, number>();
let db: IDBDatabase | null = null;
let queue: Promise<unknown> = Promise.resolve();

const req = <T>(r: IDBRequest<T>) => new Promise<T>((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
const store = (mode: IDBTransactionMode) => db!.transaction(STORE, mode).objectStore(STORE);
const later = (job: () => Promise<unknown>) => { queue = queue.then(job, job); return queue; };
const settled = () => queue.then(() => undefined, () => undefined);

/** Open the store and read the list of files. Called once, before the app starts. */
export async function openFiles(): Promise<void> {
  if (db) return;
  db = await new Promise<IDBDatabase>((ok, no) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(STORE);
    r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error);
  });
  // Names and sizes in one read, so a write landing between two reads can't put them out of step.
  await new Promise<void>((ok, no) => {
    const r = store('readonly').openCursor();
    r.onsuccess = () => { const c = r.result; if (!c) { ok(); return; } sizes.set(String(c.key), (c.value as Blob | undefined)?.size ?? 0); c.continue(); };
    r.onerror = () => no(r.error);
  });
  // Ask the browser not to clear the maps when space runs low (S28, flight mode question).
  try { await navigator.storage?.persist?.(); } catch { /* not offered */ }
}

/** The Blob of a file, for the map and the routing engine. */
export async function blobOf(uri: string): Promise<Blob | null> {
  await settled();
  return ((await req(store('readonly').get(keyOf(uri)))) as Blob | undefined) ?? null;
}

const keyOf = (uri: string) => '/' + uri.replace(/^file:\/\//, '').replace(/^\/+/, '').replace(/\/+$/, '');
// The size of a file on the web is known once it has been copied in. Built-in files' addresses
// carry their hash, so a changed file has a new address and is copied again.
const REMOTE = 'sizeup-remote-sizes';
const remote: Record<string, number> = (() => { try { return JSON.parse(localStorage.getItem(REMOTE) ?? '{}'); } catch { return {}; } })();
const sawRemote = (url: string, size: number) => { remote[url] = size; try { localStorage.setItem(REMOTE, JSON.stringify(remote)); } catch { /* full */ } };
const join = (...p: (string | { uri: string })[]) => p.map((x) => (typeof x === 'string' ? x : x.uri)).join('/');

function put(key: string, blob: Blob) {
  sizes.set(key, blob.size);
  return later(() => req(store('readwrite').put(blob, key)));
}
function drop(key: string) {
  sizes.delete(key);
  return later(() => req(store('readwrite').delete(key)));
}

async function hex(buf: ArrayBuffer) {
  return [...new Uint8Array(await crypto.subtle.digest('SHA-256', buf))].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export class File {
  readonly uri: string;
  constructor(...parts: (string | File | Directory)[]) {
    const u = join(...parts);
    // A path of the app's own starts file:// (from Paths); anything else is a web address, such as a built-in file.
    this.uri = u.startsWith('file:') ? 'file://' + keyOf(u) : u;
  }
  private get key() { return keyOf(this.uri); }
  private get remote() { return !this.uri.startsWith('file://'); }
  get name() { return this.uri.split('/').pop()!; }
  get parentDirectory() { return new Directory(this.uri.slice(0, this.uri.lastIndexOf('/'))); }
  get exists() { return this.remote || sizes.has(this.key); }
  /** Size in bytes; a file on the web has none until it is copied in. */
  get size(): number { return this.remote ? remote[this.uri] ?? -1 : sizes.get(this.key) ?? 0; }
  /** onProgress: for a web address, how much of it has come (speed plan step 5: the address file says how far along it is). */
  async blob(onProgress?: (done: number, total: number) => void): Promise<Blob> {
    if (this.remote) {
      const r = await fetch(this.uri);
      if (!r.ok) throw new Error(`${this.uri}: ${r.status}`);
      let b: Blob;
      if (onProgress && r.body) {
        const total = Number(r.headers.get('Content-Length')) || 0, reader = r.body.getReader(), parts: Uint8Array[] = [];
        let n = 0;
        for (;;) { const { done, value } = await reader.read(); if (done) break; parts.push(value); n += value.length; onProgress(n, total); }
        b = new Blob(parts as BlobPart[]);
      } else b = await r.blob();
      sawRemote(this.uri, b.size);
      return b;
    }
    const b = await blobOf(this.uri); if (!b) throw new Error(`No file ${this.uri}`); return b;
  }
  async text() { return (await this.blob()).text(); }
  async bytes() { return new Uint8Array(await (await this.blob()).arrayBuffer()); }
  async write(content: string | Uint8Array) { await put(this.key, new Blob([content as BlobPart])); }
  delete() { void drop(this.key); }
  async copy(to: File | Directory, onProgress?: (done: number, total: number) => void) { const dest = to instanceof Directory ? new File(to, this.name) : to; await put(keyOf(dest.uri), await this.blob(onProgress)); }
  moveSync(to: File | Directory) {
    const dest = to instanceof Directory ? new File(to, this.name) : to, from = this.key, k = keyOf(dest.uri);
    sizes.set(k, sizes.get(from) ?? 0); sizes.delete(from);
    void later(async () => { const b = await req(store('readonly').get(from)); await req(store('readwrite').put(b, k)); await req(store('readwrite').delete(from)); });
    (this as { uri: string }).uri = dest.uri;
  }
  async digest(_alg: 'SHA-256') { return hex(await (await this.blob()).arrayBuffer()); }

  /** A download into this file, with progress; the same shape as on the phone. */
  static createDownloadTask(url: string, to: File, o: { headers?: Record<string, string>; signal?: AbortSignal; onProgress?: (p: { bytesWritten: number }) => void } = {}) {
    return {
      async downloadAsync() {
        const res = await fetch(url, { headers: o.headers, signal: o.signal });
        if (!res.ok || !res.body) throw new Error(`${url}: ${res.status}`);
        const reader = res.body.getReader(), parts: Uint8Array[] = [];
        let n = 0;
        for (;;) { const { done, value } = await reader.read(); if (done) break; parts.push(value); n += value.length; o.onProgress?.({ bytesWritten: n }); }
        await put(keyOf(to.uri), new Blob(parts as BlobPart[]));
        return to;
      },
    };
  }
}

export class Directory {
  readonly uri: string;
  constructor(...parts: (string | File | Directory)[]) { this.uri = 'file://' + keyOf(join(...parts)); }
  private get key() { return keyOf(this.uri); }
  get name() { return this.uri.split('/').pop()!; }
  get exists() { const k = this.key + '/'; for (const p of sizes.keys()) if (p.startsWith(k)) return true; return made.has(this.key); }
  create(_o?: { intermediates?: boolean }) { made.add(this.key); }
  delete() { const k = this.key + '/'; for (const p of [...sizes.keys()]) if (p.startsWith(k)) void drop(p); made.delete(this.key); }
  /** What is directly in this folder. */
  list(): (File | Directory)[] {
    const k = this.key + '/', seen = new Map<string, File | Directory>();
    for (const p of sizes.keys()) {
      if (!p.startsWith(k)) continue;
      const rest = p.slice(k.length), cut = rest.indexOf('/');
      const name = cut < 0 ? rest : rest.slice(0, cut);
      if (!seen.has(name)) seen.set(name, cut < 0 ? new File(this, name) : new Directory(this, name));
    }
    return [...seen.values()];
  }
}
const made = new Set<string>();

export const Paths = { document: new Directory('file:///doc'), cache: new Directory('file:///cache') };
