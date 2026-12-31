// Crash reports (B17): noted as Sizeup stops, sent the next time it opens with signal. On unless
// switched off in Settings; off, anything noted is deleted. Nothing here may slow or stop a job:
// it is never waited for, and a fault in it is swallowed.
import { File, Paths } from 'expo-file-system';
import { Component, type ReactNode } from 'react';
import { Platform } from 'react-native';
import { type Taken, takeCrashes } from '../modules/sizeup-crash';
import { clean, framesOf, hourOf, type Kind, type Report } from './crash.ts';
import { VERSION } from './feedback.ts';

export const REPORT_URL = 'https://report.sizeup.au/';
/** At most this many wait for signal: a phone that crashes at every opening doesn't pile them up. */
export const MOST_WAITING = 5;
type Note = { at: number; kind: Kind; name: string; frames: string[] };

const WEB = Platform.OS === 'web';
/** Only the real app reports: not one being worked on, nor the browser check on localhost. */
export const real = { on: WEB ? typeof location !== 'undefined' && location.hostname === 'app.sizeup.au' : !__DEV__ };
const noteFile = () => new File(Paths.document, 'crash-app.json');
const waitingFile = () => new File(Paths.document, 'crash-waiting.json');

const seen = new WeakSet<object>();
/** Write down an error Sizeup is about to stop for. On a phone it must be written before this returns. */
export function noteCrash(e: unknown, kind: Kind = WEB ? 'page' : 'app') {
  try {
    if (e && typeof e === 'object') { if (seen.has(e)) return; seen.add(e); }
    const err = (e && typeof e === 'object' ? e : {}) as { name?: unknown; message?: unknown; stack?: unknown };
    const text = JSON.stringify({ at: Date.now(), kind, name: typeof err.name === 'string' ? err.name : 'Error', frames: framesOf(err) } satisfies Note);
    if (WEB) void Promise.resolve(noteFile().write(text)).catch(() => {});
    else noteFile().writeSync(text);
  } catch { /* the crash itself matters more */ }
}

const OPEN = 'sizeup-open';
let stopped: Note | null = null;
/**
 * A browser can close a page that uses too much memory, and Safari on an iPhone does it soonest: no error
 * is raised, and the page just loads again. So the tab carries a mark while Sizeup is on the screen, taken
 * off when it is hidden, left or reloaded. A mark still there at the start means the last one was stopped.
 */
function pageStopped(): Note | null {
  try {
    const was = Number(sessionStorage.getItem(OPEN));
    const mark = () => { try { if (document.visibilityState === 'visible') sessionStorage.setItem(OPEN, String(Date.now())); else sessionStorage.removeItem(OPEN); } catch { /* storage is shut */ } };
    mark();
    document.addEventListener('visibilitychange', mark);
    window.addEventListener('pageshow', mark);
    window.addEventListener('pagehide', () => { try { sessionStorage.removeItem(OPEN); } catch { /* storage is shut */ } });
    return was > 0 ? { at: was, kind: 'closed', name: 'PageStopped', frames: [] } : null;
  } catch { return null; }
}

/** Listen for errors nothing else catches. Called once, before the app (index.ts). */
export function watchCrashes() {
  if (WEB) {
    // Only this page's own code: a browser extension's faults aren't Sizeup's.
    window.addEventListener('error', (ev) => { if (ev.error && ev.filename.startsWith(location.origin)) noteCrash(ev.error); });
    stopped = pageStopped();
    return;
  }
  const utils = (globalThis as { ErrorUtils?: { getGlobalHandler(): (e: unknown, fatal?: boolean) => void; setGlobalHandler(h: (e: unknown, fatal?: boolean) => void): void } }).ErrorUtils;
  if (!utils) return;
  const before = utils.getGlobalHandler();
  utils.setGlobalHandler((e, fatal) => { if (fatal) noteCrash(e); before(e, fatal); });
}

/** Notes an error while drawing a screen, which React hands to nothing else, then lets it go on as before. */
export class CrashNote extends Component<{ children: ReactNode }, { error: unknown; failed: boolean }> {
  state = { error: null as unknown, failed: false };
  static getDerivedStateFromError(error: unknown) { noteCrash(error); return { error, failed: true }; }
  render() { if (this.state.failed) throw this.state.error; return this.props.children; }
}

async function read<T>(f: File): Promise<T | null> { try { return f.exists ? JSON.parse(await f.text()) as T : null; } catch { return null; } }
const drop = (f: File) => { try { if (f.exists) f.delete(); } catch { /* gone already */ } };

/** The phone's own notes. A fault here mustn't lose Sizeup's. */
const fromPhone = (): Taken => { try { return takeCrashes(); } catch { return { device: 'unknown', os: 'unknown', notes: [] }; } };

let busy = false;
/** Take what was noted and send it, one report at a time. What can't be sent waits for the next opening. */
export async function sendCrashes(on: boolean): Promise<void> {
  if (busy) return;
  busy = true;
  try {
    const taken = fromPhone(), note = await read<Note>(noteFile());
    drop(noteFile());
    if (!on || !real.on) { stopped = null; drop(waitingFile()); return; }
    // An error in Sizeup's own code reaches Android or iOS as well, under a name of theirs: one crash, one report.
    const theirs = [...(taken.notes as Note[]), ...(stopped ? [stopped] : [])].filter((n) => !(note && /(^|\.)JavascriptException$|^RCTFatalException$/.test(n.name)));
    const fresh = [...(note ? [note] : []), ...theirs].map((n) => clean({ app: VERSION, build: WEB ? 'browser' : Platform.OS === 'ios' ? 'ios' : 'android', device: taken.device, os: taken.os, at: hourOf(n.at), kind: n.kind, name: n.name, frames: n.frames }));
    stopped = null;
    const kept = await read<unknown[]>(waitingFile());
    let waiting = [...(Array.isArray(kept) ? kept.map(clean) : []), ...fresh].filter((r): r is Report => r !== null).slice(-MOST_WAITING);
    const save = async () => { if (waiting.length) await waitingFile().write(JSON.stringify(waiting)); else drop(waitingFile()); };
    if (fresh.length) await save(); // before the network is tried: it may close again
    while (waiting.length) {
      // As plain text, so a browser doesn't ask first. 4xx: the server won't ever take this one.
      const r = await fetch(REPORT_URL, { method: 'POST', body: JSON.stringify(waiting[0]), headers: { 'Content-Type': 'text/plain' }, credentials: 'omit' });
      if (!r.ok && (r.status < 400 || r.status >= 500 || r.status === 429)) break;
      waiting = waiting.slice(1);
      await save();
    }
  } catch { /* no signal: next time */ } finally { busy = false; }
}
