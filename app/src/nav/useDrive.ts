// Runs the directions while a job is open: watches the phone's position, finds the route,
// follows the truck along it, finds a new one when it leaves it, and speaks. Without
// `guide` it does the same quietly, for the time and distance on the job map.
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Linking } from 'react-native';
import type { Point } from '../location.ts';
import { again, begin, type Fix, follow, MAX_ACCURACY, type Progress } from './follow.ts';
import { type Access, ask, mayUse, watch } from './gps.ts';
import { joined, phrase, type Route, sayDistance } from './route.ts';
import { findRoute } from './routing.ts';
import { hush, readyVoice, speak } from './voice.ts';
import { ahead, type Block, warn } from './way.ts';

/** Where the marker goes. heading: null until the truck has moved. */
export type You = { point: Point; heading: number | null };
/** Why there are no directions: location not allowed, no position yet, or no way there. */
export type Trouble = 'location' | 'gps' | 'route';

type State = {
  key: string; route: Route | null; progress: Progress | null; you: You | null; trouble: Trouble | null;
  rerouting: boolean; /** No position for a while: the marker may be wrong. */ lost: boolean;
};
type Live = {
  route: Route | null; p: Progress | null; fix: Fix | null; heading: number | null; lastFix: number;
  busy: boolean; retryAt: number; avoid: Point[]; told: Set<string>;
};
const nothing = (key: string): State => ({ key, route: null, progress: null, you: null, trouble: null, rerouting: false, lost: false });
const fresh = (): Live => ({ route: null, p: null, fix: null, heading: null, lastFix: 0, busy: false, retryAt: 0, avoid: [], told: new Set() });

export const LOST_MS = 10_000;
/** No position at all for this long after opening is worth saying. */
const NO_FIX_MS = 15_000;
const RETRY_MS = 5000;
/** Slower than this (metres a second), the direction the phone gives means little. */
const MOVING = 2;

type Options = { to: Point | null; /** "the job" or "the hydrant" */ what: string; guide: boolean; sound: boolean };

export function useDrive({ to, what, guide, sound }: Options) {
  const key = to ? `${to.lat.toFixed(6)},${to.lon.toFixed(6)}` : '';
  const [kept, setKept] = useState<State>(() => nothing(key));
  const st = kept.key === key ? kept : nothing(key); // never the last job's directions
  const [access, setAccess] = useState<Access | null>(null);
  const [awake, setAwake] = useState(AppState.currentState !== 'background');
  const [around, setAround] = useState<'finding' | 'none' | null>(null);
  const [retry, setRetry] = useState(0);

  // The live values, for answers that come back after a render. `live` is replaced when the
  // place changes, so a late answer about the old place is dropped.
  const live = useRef<Live>(fresh());
  const opts = useRef({ guide, sound, what });
  opts.current = { guide, sound, what };
  const at = useRef(key);

  const put = useCallback((k: string, part: Partial<State>) => setKept((s) => ({ ...(s.key === k ? s : nothing(k)), ...part })), []);
  const say = useCallback((text: string | null, after = false) => {
    if (text && opts.current.guide && opts.current.sound) speak(text, after);
  }, []);

  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => { if (s === 'active') setAwake(true); else if (s === 'background') setAwake(false); });
    return () => sub.remove();
  }, []);

  const show = useCallback((l: Live, k: string) => {
    // Once it has arrived the truck may move on, to a hydrant say: then it is where the phone is.
    const off = !!l.p?.offRoute || !!l.p?.arrived, moving = l.fix !== null && (l.fix.speed ?? 0) >= MOVING;
    const point = l.p && !off ? l.p.at : l.fix?.point;
    // On the route, the road's direction is steadier than the phone's.
    if (moving) l.heading = l.p && !off ? l.p.bearing : l.fix!.heading ?? l.heading;
    put(k, { route: l.route, progress: l.p, you: point ? { point, heading: l.heading } : null });
  }, [put]);

  const find = useCallback(async (l: Live, k: string, avoid = l.avoid): Promise<boolean> => {
    if (!to || !l.fix) return false;
    l.busy = true;
    const f = l.fix;
    const r = await findRoute(f.point, to, opts.current.what, (f.speed ?? 0) > 3 ? f.heading : null, avoid);
    l.busy = false;
    if (live.current !== l) return false;
    if (!r) { l.retryAt = Date.now() + RETRY_MS; return false; }
    l.avoid = avoid;
    l.route = r;
    l.p = begin(r, f.t);
    put(k, { rerouting: false, trouble: null });
    show(l, k);
    say(l.p.say);
    return true;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, put, say, show]);

  const onFix = useCallback(async (f: Fix) => {
    const l = live.current, k = at.current;
    if (f.accuracy > MAX_ACCURACY) return;
    l.fix = f;
    l.lastFix = Date.now();
    put(k, { lost: false });
    if (!l.route || !l.p) {
      show(l, k);
      setKept((x) => (x.key === k && x.trouble === 'gps' ? { ...x, trouble: null } : x));
      if (!l.busy && Date.now() >= l.retryAt && !(await find(l, k)) && live.current === l) put(k, { trouble: 'route' });
      return;
    }
    l.p = follow(l.route, l.p, f);
    show(l, k);
    say(l.p.say);
    if (l.p.arrived || !l.p.offRoute) { put(k, { rerouting: false }); return; }
    put(k, { rerouting: true });
    // Without an answer the old route stays on screen, and it tries again.
    if (!l.busy && Date.now() >= l.retryAt) await find(l, k);
  }, [find, put, say, show]);

  // A new place to go: start again.
  useEffect(() => {
    at.current = key;
    live.current = fresh();
    setAround(null);
    return () => { live.current = fresh(); hush(); };
  }, [key]);

  // Only while there is somewhere to go and Sizeup is on the screen. Going away pauses it.
  useEffect(() => {
    if (!key || !awake) return;
    let on = true, stop: (() => void) | null = null;
    const since = Date.now(), k = key;
    readyVoice();
    (async () => {
      const a = await mayUse();
      if (!on) return;
      setAccess(a);
      if (a !== 'yes') { put(k, { trouble: 'location' }); return; }
      setKept((x) => (x.key === k && x.trouble === 'location' ? { ...x, trouble: null } : x));
      const s = await watch((f) => { if (on) onFix(f); });
      if (on) stop = s; else s();
    })().catch(() => { if (on) put(k, { trouble: 'gps' }); }); // location switched off on the phone
    const timer = setInterval(() => {
      const l = live.current, now = Date.now();
      if (l.lastFix && now - Math.max(l.lastFix, since) > LOST_MS) put(k, { lost: true });
      if (!l.lastFix && now - since > NO_FIX_MS) {
        setKept((x) => (x.key === k && !x.trouble ? { ...x, trouble: 'gps' } : x));
        if (!stop) setRetry((n) => n + 1);
      }
    }, 2000);
    return () => { on = false; stop?.(); clearInterval(timer); hush(); };
  }, [key, awake, retry, onFix, put]);

  // Directions turned on: say where to start, or the next turn when already on the way.
  useEffect(() => {
    if (!guide) { hush(); return; }
    const l = live.current;
    if (!l.route || !l.p) return;
    l.told.clear();
    if (l.p.arrived) { find(l, at.current); return; } // the truck may have been moved since
    l.p = again(l.route, l.p, l.p.t);
    show(l, at.current);
    say(l.p.say);
  }, [guide, find, say, show]);
  useEffect(() => { if (!sound) hush(); }, [sound]);

  const allow = useCallback(async () => {
    if (access === 'settings') { Linking.openSettings().catch(() => {}); return; } // checked again on the way back
    const a = await ask().catch((): Access => 'settings');
    setAccess(a);
    if (a === 'yes') setRetry((n) => n + 1);
  }, [access]);

  /** Directions asked for again after arriving: the truck may have moved since. */
  const restart = useCallback(() => { const l = live.current; if (l.p?.arrived && !l.busy) find(l, at.current); }, [find]);

  /** Finds a way that keeps off these points as well. The route on screen stays if there isn't one. */
  const goAround = useCallback(async (off: Point[]): Promise<boolean | null> => {
    const l = live.current;
    if (!l.route || l.busy) return null; // not tried
    setAround('finding');
    const ok = await find(l, at.current, [...l.avoid, ...off].slice(-50)); // Valhalla takes at most 50
    if (live.current === l) setAround(ok ? null : 'none');
    return ok;
  }, [find]);

  const { route, progress: p } = st, next = p && p.next !== null ? route!.steps[p.next] : null;
  return {
    ...st, access, around, goAround, allow, restart,
    step: next, then: p && p.next !== null ? joined(route!, p.next) : null,
    /** Say the next turn again. */
    repeat: () => { if (p && next) speak(`In ${sayDistance(p.toNext)}, ${phrase(next)}.`); },
    /** Speaks a warning about what is ahead, when one is due. */
    warnOf: useCallback((blocks: Block[] | null | undefined) => {
      const l = live.current;
      if (!l.p || l.p.arrived || l.p.offRoute || !opts.current.guide) return;
      say(warn(blocks, l.p.along, l.p.toNext, l.told), true);
    }, [say]),
    ahead: (blocks: Block[] | null | undefined) => (p && !p.arrived ? ahead(blocks, p.along) : []),
  };
}
export type Drive = ReturnType<typeof useDrive>;
