// Shared widget snapshot model and pure builders for Stage 5 Android widgets (B42, B43, B44; D126).
// Mock-ups: `docs/mockups/widgets.html` (not in the public copy) (#1, #3, #5, #6, #7, #9).
// Keeps hydrants and Unverified water strictly separate (D8) and hides nearby counts past 15 minutes.
import type { Deployment } from './deployment.ts';
import type { IncidentFeed } from './incidents.ts';
import type { Point } from './location.ts';
import { showDistance } from './nav/route.ts';
import type { DriveNoticeInput } from './notify.ts';
import { clock } from './time.ts';
import { type WarningFeed } from './warnings.ts';
import { metresBetween, type WaterResult } from './water.ts';
import { airWords, changeWindow, compass, type Forecast, gustWords, windChange } from './weather.ts';

/** Nearby incidents and warnings counts hide once older than 15 minutes (B42, D126). */
export const NEARBY_STALE_MS = 15 * 60_000;
/** Conditions forecast is marked stale after 3 hours (B43, N2). */
export const FORECAST_STALE_MS = 3 * 3600_000;
/** Radius for nearby incidents and warnings snapshot (30 km, matching D71). */
export const NEARBY_RADIUS_M = 30_000;

export type WidgetAction = 'paste' | 'find' | 'map' | 'job' | 'deployment' | 'mark';

export const widgetActionUrl = (action: WidgetAction) => `sizeup://widget/${action}`;

export function parseWidgetAction(url: string | null | undefined): WidgetAction | null {
  if (!url || !url.startsWith('sizeup://widget/')) return null;
  const action = url.slice('sizeup://widget/'.length).split(/[?#]/)[0];
  if (action === 'paste' || action === 'find' || action === 'map' || action === 'job' || action === 'deployment' || action === 'mark') {
    return action;
  }
  return null;
}

export type QuickLaunchWidget = {
  deploymentActive: boolean;
  deploymentName: string | null;
};

export type ActiveJobWidget = {
  destination: string;
  /** When these were right. Sizeup gets no position off the screen, so the widget says so, and drops the arrival time after 15 minutes. */
  at: number;
  eta: string | null;
  nearestHydrant: string | null;
  hazard: string | null;
};

export type NearbyWidget = {
  fetchedAt: number;
  stale: boolean;
  staleText: string | null;
  warnings: number;
  incidents: number;
  topTitle: string | null;
  footer: string;
};

export type ConditionsWidget = {
  areaName: string | null;
  fetchedAt: number;
  stale: boolean;
  wind: string;
  air: string;
  change: string | null;
  /** After this the change has passed, and the widget takes it off. */
  changeEnds: number | null;
  source: string;
};

export type DeploymentWidget = {
  name: string;
  /** The widget works out how long it has been open. */
  startedAt: number;
  marks: number;
  wind: string | null;
  windAt: number | null;
  change: string | null;
  changeEnds: number | null;
};

export type NearestWaterWidget = {
  jobActive: boolean;
  hydrants: { label: string; dist: string }[];
  unverified: { label: string; dist: string }[];
};

export type WidgetSnapshot = {
  updatedAt: number;
  look: 'night' | 'day';
  quickLaunch: QuickLaunchWidget;
  activeJob: ActiveJobWidget | null;
  nearby: NearbyWidget | null;
  conditions: ConditionsWidget | null;
  deployment: DeploymentWidget | null;
  nearestWater: NearestWaterWidget;
};

/** What the widgets read. Missing details are left out: Android reads a null as the word "null", and would show it. */
export const snapshotJson = (snap: WidgetSnapshot): string => JSON.stringify(snap, (_key, v) => (v === null ? undefined : v));

/** #6: Active job mini card (B42). No next turn: the widget is only seen once Sizeup has left the screen, and its turn would already be wrong. */
export function buildActiveJobWidget(
  destination: string,
  drive: DriveNoticeInput | null,
  water: WaterResult | null,
  hazard: string | null,
  now: number,
): ActiveJobWidget | null {
  const dest = destination.trim();
  if (!dest) return null;
  const p = drive?.progress ?? null;
  const eta = p && !p.arrived
    && !p.offRoute && !drive?.lost ? `Arrive about ${clock(now + p.secsLeft * 1000)}` : null;
  const h0 = water?.hydrants[0];
  const nearestHydrant = h0 ? `Hydrant ${showDistance(h0.road?.metres ?? h0.line)}` : null;
  return { destination: dest, at: now, eta, nearestHydrant, hazard: hazard?.trim() || null };
}

/** #7: Nearby incidents and warnings snapshot (B42). Hides counts past 15 minutes. */
export function buildNearbyWidget(
  warnings: WarningFeed | null,
  incidents: IncidentFeed | null,
  area: Point | null,
  now: number,
): NearbyWidget | null {
  // Both lists and a place, or nothing: a list that hasn't loaded would read as none. The older of the two sets the age.
  if (!warnings?.fetched || !incidents?.fetched || !area) return null;
  const fetchedAt = Math.min(warnings.fetched, incidents.fetched);
  const ageMs = Math.max(0, now - fetchedAt);
  const stale = ageMs > NEARBY_STALE_MS;
  const footer = 'For warnings, check VicEmergency.';
  if (stale) {
    const ageMin = Math.max(15, Math.round(ageMs / 60_000));
    return {
      fetchedAt,
      stale: true,
      staleText: `Not updated for ${ageMin} min. Tap to check.`,
      warnings: 0,
      incidents: 0,
      topTitle: null,
      footer,
    };
  }
  const nearWarnings = warnings.items.filter((w) => !w.at || metresBetween(area, w.at) <= NEARBY_RADIUS_M);
  const nearIncidents = incidents.items.filter((i) => metresBetween(area, { lat: i.lat, lon: i.lon }) <= NEARBY_RADIUS_M);
  const w0 = nearWarnings[0];
  const topTitle = w0 ? `${w0.level}: ${w0.what}` : nearIncidents[0]?.type ?? null;
  return {
    fetchedAt,
    stale: false,
    staleText: null,
    warnings: nearWarnings.length,
    incidents: nearIncidents.length,
    topTitle,
    footer,
  };
}

/** #3: Local conditions and wind change widget (B43). */
export function buildConditionsWidget(
  forecast: Forecast | null,
  areaName: string | null,
  now: number,
): ConditionsWidget | null {
  if (!forecast) return null;
  const stale = now - forecast.fetchedAt > FORECAST_STALE_MS;
  const wind = `${compass(forecast.now.dir)} ${forecast.now.speed} km/h${gustWords(forecast.now.gust)}`;
  const air = airWords(forecast.now);
  const c = windChange(forecast);
  let change: string | null = null, changeEnds: number | null = null;
  if (c) {
    const [start, end] = changeWindow(forecast, c, now);
    if (end > now) {
      const when = start < end ? `${clock(start)} to ${clock(end)}` : `about ${clock(end)}`;
      change = `Wind change to ${compass(c.to)} ${when}`;
      changeEnds = end;
    }
  }
  return {
    areaName,
    fetchedAt: forecast.fetchedAt,
    stale,
    wind,
    air,
    change,
    changeEnds,
    source: 'Open-Meteo',
  };
}

/** #5: Active deployment companion widget (B44). */
export function buildDeploymentWidget(
  deployment: Deployment | null,
  forecast: Forecast | null,
  now: number,
): DeploymentWidget | null {
  if (!deployment) return null;
  const cond = buildConditionsWidget(forecast, null, now);
  const label = deployment.brief?.team?.trim() || deployment.brief?.sector?.trim() || 'Deployment';
  return {
    name: label,
    startedAt: deployment.started,
    marks: deployment.marks.length,
    wind: cond?.wind ?? null,
    windAt: cond?.fetchedAt ?? null,
    change: cond?.change ?? null,
    changeEnds: cond?.changeEnds ?? null,
  };
}

/** #9: Nearest water / Quick map widget (B44). Never mixes hydrants and Unverified water (D8). */
export function buildNearestWaterWidget(
  jobActive: boolean,
  water: WaterResult | null,
): NearestWaterWidget {
  if (!jobActive || !water) return { jobActive: false, hydrants: [], unverified: [] };
  const hydrants = water.hydrants.slice(0, 2).map((h, i) => ({
    label: `Hydrant ${i + 1}`,
    dist: showDistance(h.road?.metres ?? h.line),
  }));
  const unverified = water.mapped.slice(0, 1).map((m) => ({
    label: `Unverified ${m.kind}`,
    dist: showDistance(m.line),
  }));
  return { jobActive: true, hydrants, unverified };
}
