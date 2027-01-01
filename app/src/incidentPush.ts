// Response-area incident alert helpers (Stage 5, B40, D125).
// Uses the same coarse ~20 km grid topic as worker/src/push.ts (no accounts, never exact GPS)
// and parses sizeup://incident?... deep links straight into directions.
import { inVictoria, type Point } from './location.ts';

/** False until a phone can really get these alerts: Firebase in the app, and its keys on the Worker. Until then Settings has no switch for them, and the privacy policy says nothing of them. */
export const ALERTS_READY: boolean = false;

/** Matches TOPIC_STEP in worker/src/push.ts (0.2 degrees, ~20 km). */
export const TOPIC_STEP = 0.2;

export type IncidentLaunch = {
  point: Point;
  title: string;
  source: string;
};

/** Coarse FCM topic name for a Victorian response area, e.g. "area_m191_723". */
export function areaTopicFor(p: Point): string {
  const rLat = Math.round(p.lat / TOPIC_STEP);
  const rLon = Math.round(p.lon / TOPIC_STEP);
  const fmt = (n: number) => (n < 0 ? `m${Math.abs(n)}` : `${n}`);
  return `area_${fmt(rLat)}_${fmt(rLon)}`;
}

export function incidentLinkUrl(point: Point, title: string, source = 'cfa'): string {
  const params = new URLSearchParams({
    lat: point.lat.toFixed(5),
    lon: point.lon.toFixed(5),
    title,
    source,
  });
  return `sizeup://incident?${params.toString()}`;
}

/** Parse a sizeup://incident?... deep link from an incident alert notification (B40). */
export function parseIncidentLink(url: string | null | undefined): IncidentLaunch | null {
  if (!url || !url.startsWith('sizeup://incident')) return null;
  const q = url.indexOf('?');
  if (q < 0) return null;
  const params = new URLSearchParams(url.slice(q + 1));
  const lat = Number(params.get('lat'));
  const lon = Number(params.get('lon'));
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;
  const point: Point = { lat, lon };
  if (!inVictoria(point)) return null;
  const title = (params.get('title') ?? '').trim() || 'Incident';
  const source = (params.get('source') ?? 'cfa').trim() || 'cfa';
  return { point, title, source };
}
