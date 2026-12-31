// Getting the forecast for the job card, and keeping the last ones on the phone so
// the card still shows something (with its age) when there is no signal.
import { File, Paths } from 'expo-file-system';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import type { Point } from './location.ts';
import { areaOf, asOf, covers, type Forecast, forecastUrl, type ModelHours, modelsUrl, parseForecast, parseModels, WIND_RANGE } from './weather.ts';

const KEEP = 6;
/** A kept forecast younger than this is shown without asking again. */
export const FRESH_MS = 30 * 60_000;
/** After a failed ask, how soon to try again: signal often comes back within minutes. */
export const RETRY_MS = 5 * 60_000;
/** How often the shown forecast moves on to the next hour, without asking again. */
const TICK_MS = 60_000;

// One forecast per area for the whole app (R2): the map and the Job page show the same one, and
// two screens asking at once make one request.
const asking = new Map<string, Promise<Forecast | string>>();
const heard = new Set<(fc: Forecast) => void>();
function ask(p: Point): Promise<Forecast | string> {
  const a = areaOf(p), k = `${a.lat},${a.lon}`;
  let q = asking.get(k);
  if (!q) {
    q = fetchForecast(p).then((fc) => {
      if (typeof fc === 'string') return fc;
      for (const h of heard) h(fc);
      // The models come after, so the card never waits for the larger answer.
      if (WIND_RANGE) fetchModels(p).then((models) => {
        if (!models) return;
        const both = { ...fc, models };
        keep(both).catch(() => {});
        for (const h of heard) h(both);
      });
      return fc;
    });
    asking.set(k, q);
    q.finally(() => asking.delete(k));
  }
  return q;
}

const file = () => new File(Paths.document, 'weather.json');

export async function loadKept(): Promise<Forecast[]> {
  try {
    const f = file();
    if (f.exists) return JSON.parse(await f.text());
  } catch { /* a broken file: start again */ }
  return [];
}

async function keep(fc: Forecast) {
  const all = (await loadKept()).filter((k) => !covers(k, fc.area));
  await file().write(JSON.stringify([fc, ...all].slice(0, KEEP)));
}

/** The five models' wind for the change as a range, or null. Nothing more about the job than the main forecast sends. */
export async function fetchModels(p: Point, fetchFn: typeof fetch = fetch, timeoutMs = 15_000): Promise<ModelHours[] | null> {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), timeoutMs);
  try {
    return parseModels(await (await fetchFn(modelsUrl(p), { signal: ctl.signal })).json());
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export async function fetchForecast(p: Point, fetchFn: typeof fetch = fetch, timeoutMs = 10_000): Promise<Forecast | string> {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), timeoutMs);
  try {
    const res = await fetchFn(forecastUrl(p), { signal: ctl.signal });
    const fc = parseForecast(await res.json(), areaOf(p), Date.now());
    if (typeof fc !== 'string') await keep(fc).catch(() => {});
    return fc;
  } catch {
    return "Couldn't load the forecast. There may be no signal.";
  } finally {
    clearTimeout(timer);
  }
}

export type ForecastState = { forecast: Forecast | null; busy: boolean; problem: string | null; refresh: () => void };

/**
 * The forecast for the area around p: a kept one straight away, then a new one when there is
 * signal. Asked again every 30 minutes while it is open, when Sizeup comes back on the screen,
 * and 5 minutes after a failed ask (R2). The same rounded area is sent each time.
 */
export function useForecast(p: Point | null): ForecastState {
  const [raw, setForecast] = useState<Forecast | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [clock, setClock] = useState(() => Date.now());
  const area = p ? areaOf(p) : null;
  const key = area ? `${area.lat},${area.lon}` : '';
  const run = useRef(0);
  const failed = useRef(false);

  const get = useCallback(async (force: boolean) => {
    if (!p) return;
    const id = ++run.current;
    const kept = (await loadKept()).find((k) => covers(k, p)) ?? null;
    if (id !== run.current) return;
    if (kept) setForecast((f) => (f && f.fetchedAt > kept.fetchedAt ? f : kept));
    if (!force && kept && Date.now() - kept.fetchedAt < FRESH_MS) { setProblem(null); failed.current = false; return; }
    setBusy(true);
    const fc = await ask(p);
    if (id !== run.current) return;
    setBusy(false);
    failed.current = typeof fc === 'string';
    if (typeof fc === 'string') setProblem(fc);
    else { setForecast(fc); setProblem(null); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  useEffect(() => {
    setForecast(null); setProblem(null); failed.current = false;
    get(false);
    // A new forecast fetched by another screen for this area shows here too.
    const hear = (fc: Forecast) => { if (p && covers(fc, p)) { setForecast(fc); setProblem(null); failed.current = false; } };
    heard.add(hear);
    let last = Date.now();
    const t = setInterval(() => {
      const now = Date.now();
      setClock(now);
      if (now - last >= (failed.current ? RETRY_MS : FRESH_MS)) { last = now; get(false); }
    }, TICK_MS);
    const sub = AppState.addEventListener?.('change', (st) => { if (st === 'active') { last = Date.now(); setClock(last); get(false); } });
    return () => { run.current++; heard.delete(hear); clearInterval(t); sub?.remove(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [get]);

  const forecast = raw && asOf(raw, Math.max(clock, raw.fetchedAt));
  return { forecast, busy, problem, refresh: () => get(true) };
}
