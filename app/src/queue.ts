// The order the carried files download in, in the browser on a first visit (speed plan, P10).
// All at once they share the signal, so one at a time, in this order: the rough state map, which the
// first map needs, then the routing engine, which does nothing until a district is on the phone (D119).
// A file waiting that comes before the one downloading may start beside it.
export const ORDER = ['state.pmtiles', 'sizeup-routing.wasm'];

/** With nothing downloading, how long asks are gathered before the first starts: the files for a job are asked for within a few moments of each other. */
export const GATHER_MS = 50;

export function downloadQueue(order: string[], gather = GATHER_MS) {
  const rank = (name: string) => { const i = order.indexOf(name); return i < 0 ? order.length : i; };
  const running: number[] = [];
  const waiting: { r: number; go: () => void }[] = [];
  const mayStart = (r: number) => !running.length || (running.length < 2 && r < Math.min(...running));
  let soon: ReturnType<typeof setTimeout> | null = null;
  const pump = () => {
    soon = null;
    waiting.sort((a, b) => a.r - b.r);
    while (waiting.length && mayStart(waiting[0].r)) { const w = waiting.shift()!; running.push(w.r); w.go(); }
  };
  return {
    /** Waits for this file's turn to download; call what it gives back when the download ends, however it ends. */
    async turn(name: string): Promise<() => void> {
      const r = rank(name);
      await new Promise<void>((go) => { waiting.push({ r, go }); if (!soon) soon = setTimeout(pump, running.length ? 0 : gather); });
      let ended = false;
      return () => { if (ended) return; ended = true; running.splice(running.indexOf(r), 1); if (!soon) soon = setTimeout(pump, 0); };
    },
  };
}
