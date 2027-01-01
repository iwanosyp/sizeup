// Local notifications for active directions (B38) and deployment wind changes (B39).
// Pure formatters live here so they are covered by unit tests; native posting goes through modules/sizeup-notify.
import { phrase, showDistance } from './nav/route.ts';
import type { Drive } from './nav/useDrive.ts';
import { clock } from './time.ts';
import { changeWindow, compass, type Forecast, gustWords, windChange } from './weather.ts';

export type Notice = { title: string; body: string };
export type WindNotice = Notice & {
  /** Deduplication key for this forecast change window so the same change never notifies twice. */
  key: string;
  /** Milliseconds until the notification should fire (0 means fire now). */
  delayMs: number;
};

/** How far ahead of a forecast wind change window to notify while a deployment is backgrounded (30 minutes). */
export const WIND_LEAD_MS = 30 * 60_000;

const mins = (secs: number) => {
  const m = Math.max(1, Math.round(secs / 60));
  return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60} min`;
};

export type DriveNoticeInput = {
  progress: { arrived: boolean; offRoute: boolean; secsLeft: number; metresLeft: number } | null;
  step: Drive['step'];
  lost: boolean;
};

/**
 * Quiet ongoing notification while directions are running (B38): destination in the title,
 * next turn and arrival time (or time left) in the body. Returns null once arrived or without a route.
 */
export function directionsNotice(destination: string, drive: DriveNoticeInput, now: number): Notice | null {
  const p = drive.progress;
  if (!p || p.arrived) return null;
  const title = destination.trim() || 'Directions';
  const raw = drive.step ? phrase(drive.step) : null;
  const next = raw ? raw[0].toUpperCase() + raw.slice(1) : null;
  const when = !p.offRoute && !drive.lost ? `Arrive about ${clock(now + p.secsLeft * 1000)}` : `${mins(p.secsLeft)}, ${showDistance(p.metresLeft)}`;
  const body = [next, when].filter(Boolean).join(', ') || 'Directions running';
  return { title, body };
}

/**
 * Forecast wind change notification during an open deployment (B39).
 * Returns null if there is no wind change in the next 12 hours or the change window has already passed.
 * When delayMs is 0, the change window is within leadMs (or already under way) and should notify immediately.
 */
export function windChangeNotice(forecast: Forecast | null, now: number, leadMs = WIND_LEAD_MS): WindNotice | null {
  if (!forecast) return null;
  const c = windChange(forecast);
  if (!c) return null;
  const [start, end] = changeWindow(forecast, c, now);
  if (end <= now) return null;
  const to = compass(c.to);
  const when = start < end ? `between ${clock(start)} and ${clock(end)}` : `about ${clock(end)}`;
  const delayMs = Math.max(0, start - leadMs - now);
  return {
    key: `${c.t}:${to}`,
    delayMs,
    title: `Wind change to ${to}`,
    body: `Forecast ${when}, ${c.speed} km/h${gustWords(c.gust)} (Open-Meteo).`,
  };
}
