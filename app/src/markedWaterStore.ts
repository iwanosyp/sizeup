// The water the crew marked empty or can't use on the open deployment (N17 step 4), for every
// map and every nearest list while it is open, a job's included. The app sets it from the
// deployment's file when it opens and after each change, and empties it when the deployment ends.
// In memory only: the file is deploymentStore.ts.
import { useSyncExternalStore } from 'react';
import type { WaterNote } from './deployment.ts';

let notes: WaterNote[] = [];
const subs = new Set<() => void>();

export function setMarkedWater(next: WaterNote[]) {
  if (next === notes) return;
  notes = next;
  for (const f of subs) f();
}

export const markedWater = () => notes;

const subscribe = (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; };
export function useMarkedWater(): WaterNote[] {
  return useSyncExternalStore(subscribe, markedWater, markedWater);
}
