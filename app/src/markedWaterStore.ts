// The water the crew marked empty or can't use on the open deployment (N17 step 4), for every
// map and every nearest list while it is open, a job's included. The app sets it from the
// deployment's file when it opens and after each change, and empties it when the deployment ends.
// In memory only: the file is deploymentStore.ts.
import { useSyncExternalStore } from 'react';
import type { Deployment, Mark, WaterNote } from './deployment.ts';

let notes: WaterNote[] = [];
const subs = new Set<() => void>();

export function setMarkedWater(next: WaterNote[]) {
  if (next === notes) return;
  notes = next;
  for (const f of subs) f();
}

export const markedWater = () => notes;

// The open deployment's marks, the same way, for a job's maps and Drop a pin (F39).
let marks: Mark[] = [];
const markSubs = new Set<() => void>();
export function setDeploymentMarks(next: Mark[]) {
  if (next === marks) return;
  marks = next;
  for (const f of markSubs) f();
}
const deploymentMarks = () => marks;
const subscribeMarks = (f: () => void) => { markSubs.add(f); return () => { markSubs.delete(f); }; };
export const useDeploymentMarks = (): Mark[] => useSyncExternalStore(subscribeMarks, deploymentMarks, deploymentMarks);

// How a job's map changes the open deployment (F40: Remove, with Undo): the deployment as it
// stands, and the app's own save, which keeps it on the phone before it shows.
type Edit = { now: () => Deployment | null; change: (d: Deployment) => Promise<boolean> };
let edit: Edit | null = null;
export const setDeploymentEdit = (e: Edit | null) => { edit = e; };
export const deploymentEdit = () => edit;

const subscribe = (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; };
export function useMarkedWater(): WaterNote[] {
  return useSyncExternalStore(subscribe, markedWater, markedWater);
}
