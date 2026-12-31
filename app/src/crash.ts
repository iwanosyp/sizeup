// A crash report (B17, `docs/crash-alerts.md` (not in the public copy)): what it holds, and the only shape anything may leave the
// phone in. The Worker that takes them (worker/reports/) reads this same file, so neither side can
// carry a field the other doesn't know. Never the error's own words: they can hold what was typed or
// shared (G5). No job, address, place, name, or id for the phone.

export type Kind = 'app' | 'android' | 'ios' | 'closed' | 'page';
export type Report = {
  /** Sizeup's version, such as 0.4.0. */
  app: string;
  build: 'android' | 'ios' | 'browser';
  /** The phone's model, or the browser's name and the kind of device. */
  device: string;
  /** Android's or iOS's version, or the browser's. */
  os: string;
  /** The hour it happened, UTC: 2026-12-31T02. */
  at: string;
  /** Sizeup's own code, Android's or Apple's side of it, closed from outside with no error, or the browser version's page. */
  kind: Kind;
  /** The kind of error, such as TypeError. */
  name: string;
  /** Where in the code it stopped: names and line numbers. */
  frames: string[];
};

export const MOST_FRAMES = 30;
const NAME = /^[\w.$]{1,120}$/, FRAME = /^[\w.$<>-]{1,160}(?: [\w.$-]{1,60})?(?::\d{1,8}){1,2}$/;

/** The hour, UTC: enough to match a crash with a release, not with a job. */
export const hourOf = (t: number) => new Date(t).toISOString().slice(0, 13);

/** A report with only what is allowed, or null. Anything else in it, or in the wrong form, is dropped. */
export function clean(x: unknown): Report | null {
  const r = (x ?? {}) as Record<string, unknown>;
  const s = (v: unknown, ok: RegExp) => (typeof v === 'string' && ok.test(v) ? v : null);
  const app = s(r.app, /^\d{1,3}\.\d{1,3}\.\d{1,3}$/), build = s(r.build, /^(android|ios|browser)$/), at = s(r.at, /^20\d\d-[01]\d-[0-3]\dT[0-2]\d$/);
  const kind = s(r.kind, /^(app|android|ios|closed|page)$/);
  if (!app || !build || !at || !kind) return null;
  return {
    app, build: build as Report['build'], at, kind: kind as Kind,
    device: s(r.device, /^[\w .,()+/-]{1,40}$/) ?? 'unknown', os: s(r.os, /^[\w. -]{1,20}$/) ?? 'unknown', name: s(r.name, NAME) ?? 'Error',
    frames: (Array.isArray(r.frames) ? r.frames : []).filter((f): f is string => typeof f === 'string' && FRAME.test(f)).slice(0, MOST_FRAMES),
  };
}

/** The code names and positions in an error's stack. The message at its top is taken off first, and only lines that name a script file are read. */
export function framesOf(e: { message?: unknown; stack?: unknown }): string[] {
  if (typeof e.stack !== 'string') return [];
  const said = typeof e.message === 'string' ? e.message : '', at = said ? e.stack.indexOf(said) : -1;
  // Safari leaves the message out, and a short one could match a file's name further down.
  const top = at >= 0 && /^[\w.$ ]*(?:: )?$/.test(e.stack.slice(0, at));
  const lines = (top ? e.stack.slice(at + said.length) : e.stack).split('\n');
  return lines.flatMap((l) => {
    const where = /^\s*(?:at (?:async |new )?(?:([\w.$<>]+)(?: \[as \w+\])? )?\(?|([\w.$<>]*)@)(?:address at )?[^\s]*\.(?:js|bundle|hbc)(?:\?[^\s:]*)?:(\d+):(\d+)\)?\s*$/.exec(l);
    return where ? [`${where[1] || where[2] || 'anonymous'}:${where[3]}:${where[4]}`] : [];
  }).slice(0, MOST_FRAMES);
}

/** The browser, the kind of device and the browser's main version, from what it calls itself. An iPad calls itself a Mac. */
export function browserOf(ua: string): { device: string; os: string } {
  const on = /iPhone/.test(ua) ? ' on iPhone' : /iPad/.test(ua) ? ' on iPad' : /Android/.test(ua) ? ' on Android' : ' on a computer';
  for (const [name, re] of [['Edge', /Edg\w*\/(\d+)/], ['Samsung Internet', /SamsungBrowser\/(\d+)/], ['Firefox', /(?:Firefox|FxiOS)\/(\d+)/], ['Chrome', /(?:Chrome|CriOS)\/(\d+)/], ['Safari', /Version\/(\d+).*Safari/]] as const) {
    const m = re.exec(ua);
    if (m) return { device: name + on, os: m[1] };
  }
  return { device: 'Another browser' + on, os: 'unknown' };
}
