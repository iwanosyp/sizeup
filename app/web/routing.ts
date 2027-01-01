// The routing module for the browser build (S28, D44): Valhalla 3.9.3 compiled to WebAssembly
// (app/modules/sizeup-routing/web), with the same open, matrix, route and close as on Android.
// The engine is served beside the app at /routing/ and loaded the first time it is needed.
import { inOrder } from '../src/builtIn.ts';
import { blobOf } from './fileSystem.ts';

type Engine = { FS: { mkdir(p: string): void; writeFile(p: string, d: Uint8Array): void; unlink(p: string): void };
  open(config: string): boolean; route(j: string): string; matrix(j: string): string; close(): void };

let engine: Promise<Engine> | null = null;
let opened: string | null = null;
// Kept out of the bundler's reach: the engine is a file of its own.
const load = new Function('u', 'return import(u)') as (u: string) => Promise<{ default: (o?: object) => Promise<Engine> }>;

function start() {
  return (engine ??= (async () => {
    // 5.9 MB on a first visit: it takes its place in the order (queue.ts), after the rough state map.
    const done = await inOrder('sizeup-routing.wasm');
    try {
      const m = await (await load('/routing/sizeup-routing.mjs')).default({ print: () => {}, printErr: () => {} });
      m.FS.mkdir('/t');
      return m;
    } finally { done(); }
  })().catch((e) => { engine = null; throw e; }));
}

function answer(json: string) {
  const r = JSON.parse(json) as { error?: string };
  if (r.error) throw new Error(r.error);
  return json;
}

// One call at a time, as on the phone: the directions and the water list both open the tiles.
let turn: Promise<unknown> = Promise.resolve();
const inTurn = <T>(job: () => Promise<T>): Promise<T> => { const r = turn.then(job, job); turn = r.catch(() => {}); return r; };

export default {
  /** Load the engine now, so directions don't wait for it (speed plan step 5). Not on Android. */
  warm: () => { start().catch(() => {}); },
  /** Open the tiles: a path such as /doc/packs/d07/routing.tar, or a built-in file's web address. */
  open: (tarPath: string) => inTurn(() => openTiles(tarPath)),
  matrix: (json: string) => inTurn(async () => answer((await start()).matrix(json))),
  route: (json: string) => inTurn(async () => answer((await start()).route(json))),
  close: () => inTurn(async () => {
    if (!opened) return;
    opened = null;
    const m = await start();
    m.close();
    try { m.FS.unlink('/t/routing.tar'); } catch { /* already gone */ }
  }),
};

async function openTiles(tarPath: string): Promise<boolean> {
  if (opened === tarPath) return true;
  const m = await start();
  const blob = tarPath.startsWith('/doc') ? await blobOf('file://' + tarPath) : await (await fetch(tarPath)).blob();
  if (!blob) throw new Error(`No routing file at ${tarPath}`);
  if (opened) {
    opened = null;
    m.close();
    try { m.FS.unlink('/t/routing.tar'); } catch { /* already gone */ }
  }
  m.FS.writeFile('/t/routing.tar', new Uint8Array(await blob.arrayBuffer()));
  const config = await (await fetch('/routing/config.json')).text();
  if (!m.open(config)) throw new Error(`Could not open routing file at ${tarPath}`);
  opened = tarPath;
  return true;
}
