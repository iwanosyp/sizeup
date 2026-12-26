// Conditions for the job card (roadmap N2, spike S8): an Open-Meteo forecast for
// the area around the job. Pure: fetching and keeping the last forecast are in
// weatherStore.ts.
import type { Point } from './location.ts';

/** Forecasts are asked for the job rounded to this many degrees (about 10 km), so
 * the job's exact point never leaves the phone. The models' own grids are 9 to 15 km. */
export const AREA_STEP = 0.1;

export type Hour = { t: number; speed: number; gust: number; dir: number; temp: number; rh: number };
export type Forecast = {
  /** The rounded point the forecast is for. */
  area: Point;
  fetchedAt: number;
  now: Hour;
  hours: Hour[];
};
export type Change = { t: number; from: number; to: number; speed: number; gust: number };

export function areaOf(p: Point): Point {
  const r = (v: number) => Math.round(v / AREA_STEP) * AREA_STEP;
  return { lat: +r(p.lat).toFixed(2), lon: +r(p.lon).toFixed(2) };
}

const VARS = 'wind_speed_10m,wind_gusts_10m,wind_direction_10m,temperature_2m,relative_humidity_2m';

export function forecastUrl(p: Point): string {
  const a = areaOf(p);
  return `https://api.open-meteo.com/v1/forecast?latitude=${a.lat}&longitude=${a.lon}`
    + `&current=${VARS}&hourly=${VARS}&forecast_hours=13&wind_speed_unit=kmh&timeformat=unixtime&timezone=auto`;
}

type Raw = {
  current?: Record<string, number>;
  hourly?: Record<string, number[]>;
  error?: boolean;
  reason?: string;
};

/** Open-Meteo's answer to a Forecast, or an error message. */
export function parseForecast(raw: Raw, area: Point, fetchedAt: number): Forecast | string {
  if (raw.error) return raw.reason ?? 'The forecast service said no.';
  const c = raw.current, h = raw.hourly;
  if (!c || !h?.time) return 'The forecast came back empty.';
  const hour = (src: Record<string, number> | Record<string, number[]>, i?: number): Hour => {
    const g = (k: string) => (i === undefined ? (src as Record<string, number>)[k] : (src as Record<string, number[]>)[k]?.[i]);
    return {
      t: g('time') * 1000, speed: Math.round(g('wind_speed_10m')), gust: Math.round(g('wind_gusts_10m')),
      dir: g('wind_direction_10m'), temp: Math.round(g('temperature_2m')), rh: Math.round(g('relative_humidity_2m')),
    };
  };
  const hours = h.time.map((_, i) => hour(h, i)).filter((x) => Number.isFinite(x.speed) && Number.isFinite(x.dir));
  const now = hour(c);
  if (!Number.isFinite(now.speed)) return 'The forecast came back without wind.';
  return { area, fetchedAt, now, hours };
}

const POINTS = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW'];
/** Where the wind comes from, as a compass point ("NW"). */
export const compass = (deg: number) => POINTS[Math.round((((deg % 360) + 360) % 360) / 22.5) % 16];

export const turn = (a: number, b: number) => Math.abs(((b - a + 540) % 360) - 180);

/**
 * A wind change: the first hour, after now, where the wind has swung 45 degrees or
 * more from now and is still swung the hour after, with at least 10 km/h (so calm
 * hours, when direction means little, do not count).
 */
export function windChange(f: Forecast, within = 12 * 3600_000): Change | null {
  const ahead = f.hours.filter((h) => h.t > f.now.t && h.t <= f.now.t + within);
  for (let i = 0; i + 1 < ahead.length; i++) {
    const h = ahead[i], next = ahead[i + 1];
    if (h.speed < 10 || f.now.speed < 5) continue;
    if (turn(f.now.dir, h.dir) >= 45 && turn(f.now.dir, next.dir) >= 45) {
      return { t: h.t, from: f.now.dir, to: h.dir, speed: h.speed, gust: Math.max(h.gust, next.gust) };
    }
  }
  return null;
}

/** The strongest gust in the next hours. */
export function topGust(f: Forecast, within = 6 * 3600_000): Hour | null {
  const ahead = f.hours.filter((h) => h.t >= f.now.t && h.t <= f.now.t + within);
  return ahead.reduce<Hour | null>((m, h) => (!m || h.gust > m.gust ? h : m), null);
}

/** Hourly steps to show, from the next whole hour. */
export const nextHours = (f: Forecast, n = 6) => f.hours.filter((h) => h.t > f.now.t).slice(0, n);

/** Is this forecast for the area around p? */
export const covers = (f: Forecast, p: Point) => {
  const a = areaOf(p);
  return Math.abs(a.lat - f.area.lat) < 1e-6 && Math.abs(a.lon - f.area.lon) < 1e-6;
};

/** Older than this, the card greys the forecast out. */
export const STALE_MS = 3 * 3600_000;
