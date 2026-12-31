// The state behind messages.ts (D95): which messages are in their first seconds, and which the crew
// has dismissed. The first is kept across the maps of one job, so opening another map doesn't say it again.
import { useCallback, useEffect, useRef, useState } from 'react';
import { MESSAGE_MS, UNDO_MS } from './messages.ts';

const first = new Map<string, number>();
/** A new job or deployment: every message shows again. Called before the first render, never while one is being timed. */
export const forgetMessages = () => first.clear();

const heard = new Set<() => void>();
/** When this message folds by itself, and how long it has in all: for the ring round its X (D115). */
export const messageEnds = (key: string) => ({ at: (first.get(key) ?? Date.now()) + MESSAGE_MS, of: MESSAGE_MS });
/** Fold it now: its X, or a swipe. */
export const foldMessage = (key: string) => { first.set(key, 0); heard.forEach((f) => f()); };

/** Of these, the ones still in their first seconds. One that goes away and comes back shows again. */
export function useFresh(keys: string[]): (key: string) => boolean {
  const [, tick] = useState(0);
  const before = useRef<string[]>([]);
  const all = keys.join('\n');
  useEffect(() => { const f = () => tick((n) => n + 1); heard.add(f); return () => { heard.delete(f); }; }, []);
  useEffect(() => {
    for (const k of before.current) if (!keys.includes(k)) first.delete(k);
    before.current = keys;
    const now = Date.now();
    for (const k of keys) if (!first.has(k)) first.set(k, now);
    const timers = keys.map((k) => first.get(k)! + MESSAGE_MS - now).filter((ms) => ms > 0).map((ms) => setTimeout(() => tick((n) => n + 1), ms));
    return () => timers.forEach(clearTimeout);
  }, [all]); // eslint-disable-line react-hooks/exhaustive-deps
  return (k) => { const t = first.get(k); return t === undefined || Date.now() - t < MESSAGE_MS; };
}

export type Dismissed = {
  has: (sig: string) => boolean;
  dismiss: (sigs: string[], words: string) => void;
  /** Said for a few seconds, with Undo, in case of a bump. */
  undo: { words: string; go: () => void } | null;
  clear: () => void;
};
/** most: enough for any deployment, so the list can't grow for ever. */
const MOST = 100;

/** saved and save: on a deployment, kept with it, so they last until it is finished. */
export function useDismissed(saved?: readonly string[], save?: (sigs: string[]) => void): Dismissed {
  const [gone, setGone] = useState<readonly string[]>(saved ?? []);
  const [undo, setUndo] = useState<{ words: string; before: readonly string[] } | null>(null);
  const keep = useRef(save);
  keep.current = save;
  useEffect(() => { if (!undo) return; const t = setTimeout(() => setUndo(null), UNDO_MS); return () => clearTimeout(t); }, [undo]);
  const put = (list: readonly string[]) => { setGone(list); keep.current?.([...list]); };
  return {
    has: useCallback((s: string) => gone.includes(s), [gone]),
    dismiss: (list, words) => { setUndo({ words, before: gone }); put([...new Set([...gone, ...list])].slice(-MOST)); },
    undo: undo && { words: undo.words, go: () => { put(undo.before); setUndo(null); } },
    clear: useCallback(() => { setGone((g) => (g.length ? [] : g)); setUndo(null); }, []),
  };
}
