// Where the truck is, for the deployment map (N17): watched only while the map is open and
// Sizeup is on the screen, never in the background (D28). Kept in memory, never sent, saved or
// logged; a mark saves a point only when the crew makes one (step 3).
import { useCallback, useEffect, useState } from 'react';
import { AppState } from 'react-native';
import type { Fix } from './nav/follow.ts';
import { type Access, ask, mayUse, watch } from './nav/gps.ts';
import type { You } from './nav/useDrive.ts';

/** Slower than this (metres a second), the phone's direction means little. */
const MOVING = 2;

export type Here = { fix: Fix | null; you: You | null; access: Access | null; allow: () => void };

/** A position this recent is shown straight away when the map comes back (V2): kept in memory only, never saved. */
const KEEP_MS = 2 * 60_000;
let last: { fix: Fix; heading: number | null } | null = null;
/** For tests: forget the kept position. */
export const forgetHere = () => { last = null; };
const recent = () => (last && Date.now() - last.fix.t <= KEEP_MS ? last : null);

export function useHere(on: boolean): Here {
  const [fix, setFix] = useState<Fix | null>(() => recent()?.fix ?? null);
  const [heading, setHeading] = useState<number | null>(() => recent()?.heading ?? null);
  const [access, setAccess] = useState<Access | null>(null);
  const [awake, setAwake] = useState(AppState.currentState !== 'background');
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => { if (s === 'active') setAwake(true); else if (s === 'background') setAwake(false); });
    setAwake(AppState.currentState !== 'background'); // it can have changed since the first drawing, as in useDrive
    return () => sub.remove();
  }, []);
  useEffect(() => {
    if (!on || !awake) return;
    let live = true, stop: (() => void) | null = null;
    (async () => {
      const a = await mayUse();
      if (!live) return;
      setAccess(a);
      if (a !== 'yes') return;
      const s = await watch((f) => {
        if (!live) return;
        setFix(f);
        const moving = f.heading !== null && (f.speed ?? 0) >= MOVING;
        if (moving) setHeading(f.heading);
        last = { fix: f, heading: moving ? f.heading : last?.heading ?? null };
      }, () => { mayUse().then((x) => { if (live) setAccess(x); }, () => {}); });
      if (live) stop = s; else s();
    })().catch(() => {});
    return () => { live = false; stop?.(); };
  }, [on, awake, retry]);
  const allow = useCallback(() => { ask().then((a) => { setAccess(a); setRetry((n) => n + 1); }, () => {}); }, []);
  return { fix, you: fix ? { point: fix.point, heading } : null, access, allow };
}
