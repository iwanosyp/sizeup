// Conditions for the job card (roadmap N2, spike S8): an Open-Meteo forecast for
// the area around the job. Pure: fetching and keeping the last forecast are in
// weatherStore.ts.
import type { Point } from './location.ts';

/** Forecasts are asked for the job rounded to this many degrees (about 10 km), so
 * the job's exact point never leaves the phone. The models' own grids are 9 to 15 km. */
export const AREA_STEP = 0.1;

/** gust, temp and rh are null when the forecast left them out: never shown as 0 (X10). */
export type Hour = { t: number; speed: number; gust: number | null; dir: number; temp: number | null; rh: number | null };
export type Forecast = {
  /** The rounded point the forecast is for. */
  area: Point;
  fetchedAt: number;
  now: Hour;
  hours: Hour[];
  /** The same hours from five forecast models, asked for after the main forecast (plan step 7), for the change as a range. */
  models?: ModelHours[];
};
export type ModelHours = { model: string; hours: { t: number; speed: number; dir: number }[] };
export type Change = { t: number; from: number; to: number; speed: number; gust: number | null };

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

/** Shown on the card only once checked against known change days (`docs/data-points-plan.md` (not in the public copy) step 7). */
export const WIND_RANGE = false;
/** ECMWF, ICON, UK Met Office, GFS and GEM, through the same Open-Meteo service and for the same rounded area. */
export const MODELS = ['ecmwf_ifs025', 'icon_seamless', 'ukmo_seamless', 'gfs_seamless', 'gem_seamless'] as const;

export function modelsUrl(p: Point): string {
  const a = areaOf(p);
  return `https://api.open-meteo.com/v1/forecast?latitude=${a.lat}&longitude=${a.lon}`
    + `&hourly=wind_speed_10m,wind_direction_10m&models=${MODELS.join(',')}&forecast_hours=13&wind_speed_unit=kmh&timeformat=unixtime&timezone=auto`;
}

/** Each model's hours, leaving out a model the answer has no wind for. */
export function parseModels(raw: Raw): ModelHours[] | null {
  const h = raw.hourly;
  if (raw.error || !h?.time) return null;
  const out: ModelHours[] = [];
  for (const m of MODELS) {
    const sp = h[`wind_speed_10m_${m}`], dr = h[`wind_direction_10m_${m}`];
    if (!sp || !dr) continue;
    const hours = h.time.map((t, i) => ({ t: t! * 1000, speed: round(sp[i]) ?? NaN, dir: dr[i] ?? NaN })).filter((x) => Number.isFinite(x.speed) && Number.isFinite(x.dir));
    if (hours.length >= 3) out.push({ model: m, hours });
  }
  return out.length ? out : null;
}

export type ChangeRange = { show: number; of: number; first: number | null; last: number | null; to: number | null };

/**
 * The wind change in each model by the same rule as windChange, from its own hour at the forecast's now:
 * how many show one, and the earliest and latest. Agreeing models can all be wrong, so this is said as a count.
 */
export function changeRange(f: Forecast, within = 12 * 3600_000): ChangeRange | null {
  if (!f.models?.length) return null;
  const got: Change[] = [];
  let of = 0;
  for (const m of f.models) {
    const start = [...m.hours].reverse().find((h) => h.t <= f.now.t) ?? m.hours[0];
    if (!start) continue;
    of++;
    const asHour = (h: { t: number; speed: number; dir: number }): Hour => ({ ...h, gust: h.speed, temp: 0, rh: 0 });
    const c = windChange({ ...f, now: asHour(start), hours: m.hours.map(asHour) }, within);
    if (c) got.push(c);
  }
  if (!of) return null;
  const ts = got.map((c) => c.t).sort((a, b) => a - b), tos = got.map((c) => c.to).sort((a, b) => a - b);
  // The earliest starts the hour before, as a single change does (D88).
  return { show: got.length, of, first: ts.length ? Math.max(ts[0] - CHANGE_LEAD_MS, f.now.t) : null, last: ts[ts.length - 1] ?? null, to: tos.length ? tos[Math.floor(tos.length / 2)] : null };
}

/** "Wind change to SW between 4 pm and 6 pm. 4 of 5 forecasts show it." Never "certain". */
export function rangeWords(r: ChangeRange, clock: (t: number) => string): string {
  if (!r.show) return `None of ${r.of} forecasts shows a wind change in the next 12 hours.`;
  const when = `between ${clock(r.first!)} and ${clock(r.last!)}`;
  const not = r.of - r.show;
  return `Wind change to ${compass(r.to!)} ${when}. ${r.show} of ${r.of} forecasts show it${not ? `, ${not} ${not === 1 ? "doesn't" : "don't"}` : ''}.`;
}

type Raw = {
  current?: Record<string, number | null>;
  hourly?: Record<string, (number | null)[]>;
  error?: boolean;
  reason?: string;
};

/** Open-Meteo said no, or sent something without wind in it. Asked again by itself in 5 minutes. */
const NO_FORECAST = "Couldn't load the forecast. Sizeup will try again soon.";

/** A whole number, or null when there is none: Math.round(null) is 0, which reads as calm, freezing or bone dry. */
const round = (n: number | null | undefined) => (typeof n === 'number' && Number.isFinite(n) ? Math.round(n) : null);
/** ", gusts 62", or nothing when the forecast has none. */
export const gustWords = (g: number | null) => (g === null ? '' : `, gusts ${g}`);
/** "31°C, 18%", or only the one there is. */
export const airWords = (h: Hour) => [h.temp === null ? null : `${h.temp}°C`, h.rh === null ? null : `${h.rh}%`].filter(Boolean).join(', ');
/** The same, spoken. */
export const airSay = (h: Hour) => [h.temp === null ? null : `${h.temp} degrees`, h.rh === null ? null : `humidity ${h.rh} percent`].filter(Boolean).join(', ');

/** Open-Meteo's answer to a Forecast, or an error message. */
export function parseForecast(raw: Raw, area: Point, fetchedAt: number): Forecast | string {
  if (raw.error) return NO_FORECAST;
  const c = raw.current, h = raw.hourly;
  if (!c || !h?.time) return NO_FORECAST;
  const hour = (g: (k: string) => number | null | undefined): Hour => {
    return {
      t: g('time')! * 1000, speed: round(g('wind_speed_10m')) ?? NaN, gust: round(g('wind_gusts_10m')),
      dir: g('wind_direction_10m') ?? NaN, temp: round(g('temperature_2m')), rh: round(g('relative_humidity_2m')),
    };
  };
  const hours = h.time.map((_, i) => hour((k) => h[k]?.[i])).filter((x) => Number.isFinite(x.speed) && Number.isFinite(x.dir));
  const now = hour((k) => c[k]);
  if (!Number.isFinite(now.speed) || !Number.isFinite(now.dir)) return NO_FORECAST;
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
      return { t: h.t, from: f.now.dir, to: h.dir, speed: h.speed, gust: h.gust === null || next.gust === null ? h.gust ?? next.gust : Math.max(h.gust, next.gust) };
    }
  }
  return null;
}

/**
 * When a change may come (D88): from the hour before the first hour already swung, as the swing
 * happened somewhere in between, to that hour; never before now. On 29 Dec 2026 a change seen at
 * Avalon about 17:30 was 18:00 by the hour.
 */
export const CHANGE_LEAD_MS = 3600_000;
export function changeWindow(f: Forecast, c: Change, now: number): [number, number] {
  // By the clock, not the forecast's own hour, which can be most of an hour ago (X11).
  return [Math.min(c.t, Math.max(c.t - CHANGE_LEAD_MS, f.now.t, now)), c.t];
}
/** "17:00 and 18:00", for "between ..." */
export function changeBetween(f: Forecast, c: Change, clock: (t: number) => string, now: number): string {
  const [a, b] = changeWindow(f, c, now);
  return `${clock(a)} and ${clock(b)}`;
}

/** The strongest gust in the next hours. */
export function topGust(f: Forecast, within = 6 * 3600_000): (Hour & { gust: number }) | null {
  const ahead = f.hours.filter((h): h is Hour & { gust: number } => h.gust !== null && h.t >= f.now.t && h.t <= f.now.t + within);
  return ahead.reduce<(Hour & { gust: number }) | null>((m, h) => (!m || h.gust > m.gust ? h : m), null);
}

/** Hourly steps to show, from the next whole hour. */
export const nextHours = (f: Forecast, n = 6) => f.hours.filter((h) => h.t > f.now.t).slice(0, n);

/**
 * The forecast as it stands at `at` (R2): once an hour in it has come, that hour is "now", so a
 * change whose time has passed is no longer shown as coming, and the next hours move on.
 * The time it was fetched stays, so its age is still said.
 */
export function asOf(f: Forecast, at: number): Forecast {
  const past = f.hours.filter((h) => h.t > f.now.t && h.t <= at);
  return past.length ? { ...f, now: past[past.length - 1] } : f;
}

/** Is this forecast for the area around p? */
export const covers = (f: Forecast, p: Point) => {
  const a = areaOf(p);
  return Math.abs(a.lat - f.area.lat) < 1e-6 && Math.abs(a.lon - f.area.lon) < 1e-6;
};

/** Older than this, the card greys the forecast out. */
export const STALE_MS = 3 * 3600_000;
