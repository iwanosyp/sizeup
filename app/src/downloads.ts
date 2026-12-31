// The district downloads, one queue for the whole app (F31): started from Offline maps, setup or a
// map's Download button, they carry on while the member does something else, and any screen can
// show how far along they are. One district after another; Stop ends the queue.
import { useEffect, useState } from 'react';
import { label, type Manifest } from './packs.ts';
import { install, installRouting, isRouting, type Progress, type RoutingManifest } from './packStore.ts';

export type Downloads = {
  /** The district being downloaded, null when the queue has finished. */ district: string | null;
  at: number; of: number; progress: Progress | null;
  /** How the last queue ended, for the screen that shows it. */ said: string | null; failed: boolean;
  /** Districts in this queue, finished or not. */ districts: string[];
};

const IDLE: Downloads = { district: null, at: 0, of: 0, progress: null, said: null, failed: false, districts: [] };
let now: Downloads = IDLE;
let abort: AbortController | null = null;
const seen = new Set<(d: Downloads) => void>();
const set = (d: Downloads) => { now = d; for (const f of seen) f(d); };

export const downloads = () => now;
export const downloading = () => now.district !== null;

/** Download these, one after another; ignored while a queue is running. Resolves when it ends. */
export async function startDownloads(host: string, todo: (Manifest | RoutingManifest)[]): Promise<void> {
  if (downloading() || !todo.length) return;
  abort = new AbortController();
  const districts = todo.map((m) => m.district), some = todo.filter((m) => !isRouting(m));
  let done = 0;
  try {
    for (const m of todo) {
      set({ district: m.district, at: done + 1, of: todo.length, progress: null, said: null, failed: false, districts });
      const on = (p: Progress) => set({ ...now, progress: p });
      await (isRouting(m) ? installRouting(host, m, on, abort.signal) : install(host, m, on, abort.signal));
      done++;
    }
    set({ ...IDLE, districts, said: todo.length === 1 ? `${nameOf(todo[0].district)} ${isRouting(todo[0]) ? 'are' : 'is'} on the phone and ready offline.` : `${some.length === 1 ? label(some[0].district) : `${some.length} districts`}${todo.some(isRouting) ? ' and directions for all of Victoria' : ''} are on the phone and ready offline.` });
  } catch (e) {
    set({ ...IDLE, districts, failed: true, said: `${done ? `${done} of ${todo.length} downloaded. ` : ''}${typeof e === 'string' ? e : 'The download failed. Try again.'}` });
  }
}

/** "District 5", or what the statewide routing file is (D78). */
export const nameOf = (id: string) => (id === 'vic' ? 'Directions for all of Victoria' : label(id));

export function stopDownloads() { abort?.abort(); }

/** Clear what the last queue said. */
export const forgetDownloads = () => { if (!downloading()) set(IDLE); };

export function useDownloads(): Downloads {
  const [d, setD] = useState(now);
  useEffect(() => { seen.add(setD); setD(now); return () => { seen.delete(setD); }; }, []);
  return d;
}

/** One line for screens outside Offline maps: "Downloading District 5, 3 of 10: 40%". */
export function downloadLine(d: Downloads): string | null {
  if (!d.district) return null;
  const pct = d.progress && d.progress.total ? `: ${Math.round((d.progress.done / d.progress.total) * 100)}%` : '';
  return `Downloading ${nameOf(d.district)}${d.of > 1 ? `, ${d.at} of ${d.of}` : ''}${pct}`;
}
