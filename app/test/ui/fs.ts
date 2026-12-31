// A stand-in for expo-file-system in the screen tests: files in memory, downloads
// served from `server`, and real SHA-256 digests.
import { createHash } from 'node:crypto';

export const disk = new Map<string, Buffer>();
export const dirs = new Set<string>(['file:///doc']);
/** url to bytes, or a function that can fail. */
export const server = new Map<string, Buffer | (() => Buffer)>();
export const fetched: string[] = [];
/** While set, downloads wait on it: for a test to look while one is running. */
export const gate: { hold: Promise<void> | null } = { hold: null };

const join = (parts: (string | { uri: string })[]) =>
  'file://' + parts.map((p) => (typeof p === 'string' ? p : p.uri)).join('/').replace(/^file:\/\//, '').replace(/\/+/g, '/').replace(/\/$/, '');

export class Directory {
  uri: string;
  constructor(...parts: (string | { uri: string })[]) { this.uri = join(parts); }
  get name() { return this.uri.split('/').pop()!; }
  get exists() { return dirs.has(this.uri); }
  create() { let u = ''; for (const seg of this.uri.split('/')) { u = u ? `${u}/${seg}` : seg; if (u.length > 7) dirs.add(u); } }
  delete() {
    for (const k of [...disk.keys()]) if (k.startsWith(this.uri + '/')) disk.delete(k);
    for (const k of [...dirs]) if (k === this.uri || k.startsWith(this.uri + '/')) dirs.delete(k);
  }
  list() {
    const kids = new Set<string>();
    for (const k of [...disk.keys(), ...dirs]) if (k.startsWith(this.uri + '/')) kids.add(k.slice(this.uri.length + 1).split('/')[0]);
    return [...kids].map((n) => (dirs.has(`${this.uri}/${n}`) ? new Directory(this.uri, n) : new File(this.uri, n)));
  }
}

/** The headers sent with each download, in step with `fetched`. */
export const labels: Record<string, string>[] = [];

export class File {
  uri: string;
  constructor(...parts: (string | { uri: string })[]) { this.uri = join(parts); }
  get name() { return this.uri.split('/').pop()!; }
  get parentDirectory() { return new Directory(this.uri.slice(0, this.uri.lastIndexOf('/'))); }
  get exists() { return disk.has(this.uri); }
  get size() { return disk.get(this.uri)?.length ?? 0; }
  async text() { return disk.get(this.uri)!.toString('utf8'); }
  async write(t: string) { disk.set(this.uri, Buffer.from(t)); }
  writeSync(t: string) { disk.set(this.uri, Buffer.from(t)); }
  delete() { disk.delete(this.uri); }
  moveSync(to: File) { disk.set(to.uri, disk.get(this.uri)!); disk.delete(this.uri); this.uri = to.uri; }
  async copy(to: File) { disk.set(to.uri, disk.get(this.uri)!); }
  async digest(_a: string) { return createHash('sha256').update(disk.get(this.uri)!).digest('hex'); }
  static createDownloadTask(url: string, dest: File, opts: { onProgress?: (p: { bytesWritten: number; totalBytes: number }) => void; signal?: AbortSignal; headers?: Record<string, string> }) {
    return {
      async downloadAsync() {
        fetched.push(url);
        labels.push(opts.headers ?? {});
        const body = server.get(url);
        if (!body) throw new Error('404');
        const b = typeof body === 'function' ? body() : body;
        const half = Math.floor(b.length / 2);
        opts.onProgress?.({ bytesWritten: half, totalBytes: b.length });
        await new Promise((r) => setTimeout(r, 0));
        if (gate.hold) await gate.hold;
        if (opts.signal?.aborted) throw new Error('aborted');
        disk.set(dest.uri, b);
        opts.onProgress?.({ bytesWritten: b.length, totalBytes: b.length });
        return dest;
      },
    };
  }
}

export const Paths = { document: new Directory('file:///doc') };

export function reset() { require('../../src/packStore.ts').forgetPacks?.(); gate.hold = null; disk.clear(); dirs.clear(); dirs.add('file:///doc'); server.clear(); fetched.length = 0; labels.length = 0; }

export const sha = (b: Buffer) => createHash('sha256').update(b).digest('hex');
