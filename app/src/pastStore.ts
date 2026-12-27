// Past deployments on the phone (N24, docs/deployment-history.md): one file each, named from when
// the deployment started, so doing a step again after a crash writes the same file.
//
// Finishing writes the past file, reads it back, and only then ends the open one. Stopped
// anywhere, the deployment is still open, or kept, or both: finishing again puts it right.
// Carrying on goes the other way: open first, and only then is the past file deleted.
import type { Disk, Store } from './deploymentStore.ts';
import type { Deployment } from './deployment.ts';
import { isEmpty, type Past, PAST_VERSION, readPast, writePast } from './pastDeployment.ts';

const NAME = /^past-(\d+)\.json$/, HALF = /^past-(\d+)\.tmp\.json$/;
export const pastFile = (started: number) => `past-${started}.json`;
const tmpFile = (started: number) => `past-${started}.tmp.json`;

/** `past` is null when the file can't be read: it is still listed, so it can be deleted. */
export type Kept = { started: number; past: Past | null };

/** kept: false when there was nothing to keep. */
export type Finished = { state: 'done'; kept: boolean } | { state: 'not-kept' } | { state: 'not-closed' };

export type PastStore = {
  /** Newest first. */
  list(): Promise<Kept[]>;
  finish(name: string | null, now: number): Promise<Finished>;
  /** A new name, or a line deleted. False if it isn't on the disk: then don't show it. */
  save(p: Past): Promise<boolean>;
  /** Leaves no file behind. False if one is left. */
  remove(started: number): Promise<boolean>;
  /** The deployment, open again, or null if it couldn't be, or another one is open. */
  carryOn(started: number): Promise<Deployment | null>;
};

export function pastStore(disk: Disk, open: Store): PastStore {
  let queue: Promise<unknown> = Promise.resolve();
  const inTurn = <T>(job: () => Promise<T>): Promise<T> => {
    const run = queue.then(job, job);
    queue = run.catch(() => undefined);
    return run;
  };
  const read = async (name: string) => { try { const t = await disk.read(name); return t === null ? null : readPast(t); } catch { return null; } };

  async function put(p: Past): Promise<boolean> {
    const started = p.deployment.started, text = writePast(p);
    try {
      await disk.write(tmpFile(started), text);
      if ((await disk.read(tmpFile(started))) !== text || !readPast(text)) return false;
      await disk.move(tmpFile(started), pastFile(started));
      return (await disk.read(pastFile(started))) === text;
    } catch { return false; }
  }
  async function drop(started: number): Promise<boolean> {
    let ok = true;
    for (const name of [tmpFile(started), pastFile(started)]) {
      try { await disk.remove(name); if ((await disk.read(name)) !== null) ok = false; } catch { ok = false; }
    }
    return ok;
  }

  return {
    list: () => inTurn(async () => {
      const names = await disk.list();
      // A change that stopped between its steps: the new file is whole and the old one may be gone.
      for (const name of names) {
        const m = HALF.exec(name);
        if (!m || names.includes(pastFile(Number(m[1])))) continue;
        if (await read(name)) { try { await disk.move(name, pastFile(Number(m[1]))); names.push(pastFile(Number(m[1]))); } catch { /* next time */ } }
      }
      const started = names.flatMap((x) => { const m = NAME.exec(x); return m ? [Number(m[1])] : []; }).sort((a, b) => b - a);
      return Promise.all(started.map(async (s) => ({ started: s, past: await read(pastFile(s)) })));
    }),

    finish: (name, now) => inTurn(async (): Promise<Finished> => {
      // From the disk, after any save still being written.
      const cur = await open.load();
      if (cur.state === 'none') return { state: 'done', kept: false };
      if (cur.state === 'unreadable') return { state: 'not-kept' };
      const d = cur.deployment, kept = !isEmpty(d);
      if (kept && !(await put({ v: PAST_VERSION, finished: now, name, deployment: d }))) return { state: 'not-kept' };
      return (await open.end()) ? { state: 'done', kept } : { state: 'not-closed' };
    }),

    save: (p) => inTurn(() => put(p)),
    remove: (started) => inTurn(() => drop(started)),

    carryOn: (started) => inTurn(async () => {
      const p = await read(pastFile(started));
      if (!p || (await open.load()).state !== 'none' || !(await open.save(p.deployment))) return null;
      await drop(started); // one left behind is written over when this is finished again
      return p.deployment;
    }),
  };
}
