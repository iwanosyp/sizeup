// The open deployment's file on the phone (N17 step 1, docs/strike-team-plan.md, "What is saved").
//
// Each save is written whole to deployment.tmp.json, then the current file becomes
// deployment.prev.json and the new one takes its place. So a flat battery mid-write never leaves
// half a file in use, and the one before is always kept.
//
// Reading back: the current file, else the new one if a save stopped between its steps, else the
// one before. If files are there but none can be read, it says so and never quietly starts again,
// as settings do. A save that fails says so, and the caller must not show the change as saved.
//
// The disk is passed in, so this runs in the tests; the phone's is deploymentDisk.ts.
import { readDeployment, writeDeployment, type Deployment } from './deployment.ts';

export const FILE = 'deployment.json';
export const PREV = 'deployment.prev.json';
export const TMP = 'deployment.tmp.json';

export type Disk = {
  /** The file's text, or null if there is no such file. May throw if it can't be read. */
  read(name: string): Promise<string | null>;
  write(name: string, text: string): Promise<void>;
  /** Replace `to` with `from`. Nothing if `from` is missing. */
  move(from: string, to: string): Promise<void>;
  /** The names of the files in the app's own folder. */
  list(): Promise<string[]>;
  /** Nothing if it is missing. */
  remove(name: string): Promise<void>;
};

export type Loaded =
  | { state: 'none' }
  /** `note` when what is shown is not the last save: say it on the map. */
  | { state: 'open'; deployment: Deployment; note: string | null }
  /** Files are there but none can be read: say so, and offer to delete it. Never start again by itself. */
  | { state: 'unreadable' };

export const FELL_BACK = "Couldn't read the last save of this deployment. Showing the one before: check your last few marks.";
export const UNREADABLE = "Couldn't read this deployment's marks. Delete it to start a new one.";
export const NOT_SAVED = 'Not saved. Is the phone full?';

async function tryRead(disk: Disk, name: string): Promise<{ there: boolean; d: Deployment | null }> {
  try {
    const text = await disk.read(name);
    return text === null ? { there: false, d: null } : { there: true, d: readDeployment(text) };
  } catch {
    return { there: true, d: null };
  }
}

export type Store = {
  load(): Promise<Loaded>;
  /** Resolves true once the change is on the disk, false if it isn't: then show NOT_SAVED. */
  save(d: Deployment): Promise<boolean>;
  /**
   * Deletes the open deployment's files. False if any is left. Finishing keeps a past copy first (N24,
   * pastStore.ts). The current file goes last: stopped partway, what opens again is whole, never the one before.
   */
  end(): Promise<boolean>;
};

export function deploymentStore(disk: Disk): Store {
  // One write at a time, in order: a quick second mark never overtakes the first.
  let queue: Promise<unknown> = Promise.resolve();
  const inTurn = <T>(job: () => Promise<T>): Promise<T> => {
    const run = queue.then(job, job);
    queue = run.catch(() => undefined);
    return run;
  };

  return {
    load: () => inTurn(async () => {
      const cur = await tryRead(disk, FILE);
      if (cur.d) return { state: 'open', deployment: cur.d, note: null };
      // A save that stopped after moving the current file aside: the new one is whole and newest.
      const tmp = cur.there ? { there: false, d: null } : await tryRead(disk, TMP);
      if (tmp.d) return { state: 'open', deployment: tmp.d, note: null };
      const prev = await tryRead(disk, PREV);
      if (prev.d) return { state: 'open', deployment: prev.d, note: FELL_BACK };
      return cur.there || tmp.there || prev.there ? { state: 'unreadable' } : { state: 'none' };
    }),

    save: (d) => inTurn(async () => {
      try {
        const text = writeDeployment(d);
        await disk.write(TMP, text);
        // Check what was written reads back as this deployment, before it replaces anything.
        const back = await disk.read(TMP);
        if (back !== text) throw new Error("written file doesn't match");
        if ((await tryRead(disk, FILE)).d) await disk.move(FILE, PREV);
        await disk.move(TMP, FILE);
        return true;
      } catch {
        return false;
      }
    }),

    end: () => inTurn(async () => {
      let ok = true;
      for (const name of [PREV, TMP, FILE]) {
        try { await disk.remove(name); } catch { return false; }
      }
      for (const name of [FILE, TMP, PREV]) {
        try { if ((await disk.read(name)) !== null) ok = false; } catch { ok = false; }
      }
      return ok;
    }),
  };
}
