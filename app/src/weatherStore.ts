// Getting the forecast for the job card, and keeping the last ones on the phone so
// the card still shows something (with its age) when there is no signal.
import { File, Paths } from 'expo-file-system';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { Point } from './location.ts';
import { areaOf, covers, type Forecast, forecastUrl, parseForecast } from './weather.ts';

const KEEP = 6;
/** A kept forecast younger than this is shown without asking again. */
export const FRESH_MS = 30 * 60_000;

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

export async function fetchForecast(p: Point, fetchFn: typeof fetch = fetch, timeoutMs = 10_000): Promise<Forecast | string> {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), timeoutMs);
  try {
    const res = await fetchFn(forecastUrl(p), { signal: ctl.signal });
    const fc = parseForecast(await res.json(), areaOf(p), Date.now());
    if (typeof fc !== 'string') await keep(fc).catch(() => {});
    return fc;
  } catch {
    return 'No forecast: probably no signal.';
  } finally {
    clearTimeout(timer);
  }
}

export type ForecastState = { forecast: Forecast | null; busy: boolean; problem: string | null; refresh: () => void };

/** The forecast for the area around p: a kept one straight away, then a new one when there is signal. */
export function useForecast(p: Point | null): ForecastState {
  const [forecast, setForecast] = useState<Forecast | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const area = p ? areaOf(p) : null;
  const key = area ? `${area.lat},${area.lon}` : '';
  const run = useRef(0);

  const get = useCallback(async (force: boolean) => {
    if (!p) return;
    const id = ++run.current;
    const kept = (await loadKept()).find((k) => covers(k, p)) ?? null;
    if (id !== run.current) return;
    setForecast(kept);
    if (!force && kept && Date.now() - kept.fetchedAt < FRESH_MS) { setProblem(null); return; }
    setBusy(true);
    const fc = await fetchForecast(p);
    if (id !== run.current) return;
    setBusy(false);
    if (typeof fc === 'string') setProblem(fc);
    else { setForecast(fc); setProblem(null); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  useEffect(() => {
    setForecast(null); setProblem(null);
    get(false);
    return () => { run.current++; };
  }, [get]);

  return { forecast, busy, problem, refresh: () => get(true) };
}
