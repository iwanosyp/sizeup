// Reading a job location out of whatever the member hands Sizeup:
// a geo: link, a shared or copied map link, coordinates in text, or an address.
// Pure functions, no network: short links are only recognised here (see shortlink.ts).

export type Point = { lat: number; lon: number };

export type Via = 'geo link' | 'coordinates' | 'Google Maps link' | 'Waze link' | 'Apple Maps link';

export type Found =
  | { kind: 'point'; point: Point; via: Via; label?: string; note?: string }
  | { kind: 'shortlink'; url: string }
  | { kind: 'address'; query: string }
  | { kind: 'none' };

const NUM = String.raw`[-+]?\d{1,3}(?:\.\d+)?`;

/** A box round Victoria, with a little margin. It takes in much of southern NSW: for a job's point, use outsideVictoria (border.ts). */
export function inVictoria(p: Point): boolean {
  return p.lat >= -39.3 && p.lat <= -33.9 && p.lon >= 140.9 && p.lon <= 150.1;
}

function valid(lat: number, lon: number): boolean {
  return Number.isFinite(lat) && Number.isFinite(lon) && Math.abs(lat) <= 90 && Math.abs(lon) <= 180 && !(lat === 0 && lon === 0);
}

function round(p: Point): Point {
  return { lat: Math.round(p.lat * 1e6) / 1e6, lon: Math.round(p.lon * 1e6) / 1e6 };
}

/** "lat,lon" or "lat lon", nothing else around it (after trimming). */
function pair(s: string): Point | null {
  const m = new RegExp(String.raw`^\s*(${NUM})\s*[, ]\s*(${NUM})\s*$`).exec(s);
  if (!m) return null;
  const lat = parseFloat(m[1]), lon = parseFloat(m[2]);
  return valid(lat, lon) ? round({ lat, lon }) : null;
}

function decode(s: string): string {
  try { return decodeURIComponent(s.replace(/\+/g, ' ')); } catch { return s.replace(/\+/g, ' '); }
}

/** geo:lat,lon[;u=..][?q=...] (RFC 5870, plus Android's q= form). */
export function parseGeo(uri: string): Found {
  const m = /^geo:([^?;#]*)[^?#]*(?:\?([^#]*))?/i.exec(uri.trim());
  if (!m) return { kind: 'none' };
  const params = new Map<string, string>();
  for (const kv of (m[2] ?? '').split('&')) {
    const i = kv.indexOf('=');
    if (i > 0) params.set(kv.slice(0, i).toLowerCase(), decode(kv.slice(i + 1)));
  }
  const q = params.get('q');
  if (q) {
    // q=lat,lon(label) beats the path, which is often 0,0.
    const qm = new RegExp(String.raw`^\s*(${NUM})\s*,\s*(${NUM})\s*(?:\((.*)\))?\s*$`).exec(q);
    if (qm && valid(parseFloat(qm[1]), parseFloat(qm[2]))) {
      return { kind: 'point', point: round({ lat: parseFloat(qm[1]), lon: parseFloat(qm[2]) }), via: 'geo link', label: qm[3]?.trim() || undefined };
    }
  }
  // lat,lon[,altitude]: the altitude is ignored.
  const parts = m[1].split(',');
  const p = parts.length >= 2 ? pair(`${parts[0]},${parts[1]}`) : null;
  if (p) return { kind: 'point', point: p, via: 'geo link' };
  if (q && q.trim()) return { kind: 'address', query: q.trim() };
  return { kind: 'none' };
}

/** A map link from Google Maps, Waze or Apple Maps. */
export function parseMapUrl(raw: string): Found {
  let u: URL;
  try { u = new URL(raw); } catch { return { kind: 'none' }; }
  const host = u.hostname.toLowerCase();
  const path = decode(u.pathname);

  if (host === 'maps.app.goo.gl' || (host === 'goo.gl' && path.startsWith('/maps')) || host === 'g.co') {
    return { kind: 'shortlink', url: raw };
  }
  // A consent page wraps the real link.
  if (host.startsWith('consent.google.') && u.searchParams.get('continue')) {
    return parseMapUrl(u.searchParams.get('continue')!);
  }

  const isGoogle = /(^|\.)google\.[a-z.]+$/.test(host) && (path.startsWith('/maps') || host.startsWith('maps.'));
  if (isGoogle) {
    // !3d..!4d.. is the place itself; @lat,lon is only where the map was centred.
    const full = decode(raw);
    const place = new RegExp(String.raw`!3d(${NUM})!4d(${NUM})`).exec(full);
    if (place && valid(parseFloat(place[1]), parseFloat(place[2]))) {
      return { kind: 'point', point: round({ lat: parseFloat(place[1]), lon: parseFloat(place[2]) }), via: 'Google Maps link' };
    }
    for (const k of ['destination', 'query', 'q', 'daddr', 'll', 'center']) {
      const v = u.searchParams.get(k);
      if (!v) continue;
      const p = pair(v.replace(/^loc:/, ''));
      if (p) return { kind: 'point', point: p, via: 'Google Maps link' };
    }
    const at = new RegExp(String.raw`/@(${NUM}),(${NUM})`).exec(path);
    if (at && valid(parseFloat(at[1]), parseFloat(at[2]))) {
      return { kind: 'point', point: round({ lat: parseFloat(at[1]), lon: parseFloat(at[2]) }), via: 'Google Maps link', note: 'Taken from where the map was centred, which may not be the exact place.' };
    }
    const search = /\/maps\/(?:search|place)\/([^/@]+)/.exec(path);
    const q = u.searchParams.get('query') ?? u.searchParams.get('q') ?? u.searchParams.get('destination') ?? search?.[1];
    if (q && q.trim()) {
      const p = pair(q);
      return p ? { kind: 'point', point: p, via: 'Google Maps link' } : { kind: 'address', query: q.trim() };
    }
    return { kind: 'none' };
  }

  if (host === 'waze.com' || host.endsWith('.waze.com')) {
    const ll = u.searchParams.get('ll');
    const p = ll ? pair(ll) : null;
    if (p) return { kind: 'point', point: p, via: 'Waze link' };
    const q = u.searchParams.get('q');
    return q ? { kind: 'address', query: q.trim() } : { kind: 'none' };
  }

  if (host === 'maps.apple.com' || host === 'maps.apple') {
    for (const k of ['ll', 'coordinate', 'daddr', 'q']) {
      const v = u.searchParams.get(k);
      const p = v ? pair(v) : null;
      if (p) return { kind: 'point', point: p, via: 'Apple Maps link' };
    }
    const q = u.searchParams.get('q') ?? u.searchParams.get('address');
    return q ? { kind: 'address', query: q.trim() } : { kind: 'none' };
  }
  return { kind: 'none' };
}

/** 38°10'24.4"S 144°34'14.6"E, as Google Maps sometimes shows. */
function dms(text: string): Point | null {
  const part = String.raw`(\d{1,3})\s*°\s*(\d{1,2})\s*['′]\s*(\d{1,2}(?:\.\d+)?)\s*(?:"|″|'')?\s*([NSEW])`;
  const m = new RegExp(part + String.raw`[\s,]+` + part, 'i').exec(text);
  if (!m) return null;
  const val = (d: string, mi: string, s: string, h: string) => {
    const v = parseInt(d) + parseInt(mi) / 60 + parseFloat(s) / 3600;
    return /[SW]/i.test(h) ? -v : v;
  };
  let a = val(m[1], m[2], m[3], m[4]), b = val(m[5], m[6], m[7], m[8]);
  if (/[EW]/i.test(m[4])) [a, b] = [b, a];
  return valid(a, b) ? round({ lat: a, lon: b }) : null;
}

/** Decimal coordinates anywhere in text, such as "-38.17344, 144.57071". */
function decimals(text: string): { point: Point; note?: string } | null {
  const re = /(?<![\d.])([-+]?\d{1,2}\.\d{3,})\s*(?:°?\s*([NS])\b)?\s*[,\s]\s*([-+]?\d{1,3}\.\d{3,})\s*(?:°?\s*([EW])\b)?(?![\d.])/gi;
  for (const m of text.matchAll(re)) {
    let lat = parseFloat(m[1]), lon = parseFloat(m[3]);
    if (m[2] && /s/i.test(m[2])) lat = -Math.abs(lat);
    if (m[4] && /w/i.test(m[4])) lon = -Math.abs(lon);
    if (!valid(lat, lon)) continue;
    // Typed without the minus sign, but plainly in south-east Australia.
    if (!m[2] && lat > 0 && lat >= 33 && lat <= 40 && lon >= 140 && lon <= 151) {
      return { point: round({ lat: -lat, lon }), note: 'The latitude had no minus sign; read as south.' };
    }
    return { point: round({ lat, lon }) };
  }
  return null;
}

/** Coordinates in or near Victoria with too few decimal places to be a place, typed alone: how far out they could be. Never used as the point. */
export function tooCoarse(text: string): string | null {
  const m = /^\s*(-?\d{2}(?:\.(\d+))?)\s*(?:°?\s*S)?\s*[,\s]\s*(1\d{2}(?:\.(\d+))?)\s*(?:°?\s*E)?\s*$/i.exec(text);
  if (!m || (!m[2] && !m[4]) || !inVictoria({ lat: -Math.abs(parseFloat(m[1])), lon: parseFloat(m[3]) })) return null;
  const places = Math.min(m[2]?.length ?? 0, m[4]?.length ?? 0);
  return places >= 3 ? null : ['about 100 km', 'about 10 km', 'about 1 km'][places];
}

/** Everything Sizeup can be handed, in order of how exact it is. */
export function findLocation(input: string | null | undefined): Found {
  const text = (input ?? '').trim();
  if (!text) return { kind: 'none' };

  const geo = /geo:[^\s"'<>(]+(?:\([^)]*\))?/i.exec(text);
  if (geo) {
    const f = parseGeo(geo[0]);
    if (f.kind !== 'none') return f;
  }

  let shortlink: Found | null = null;
  for (const m of text.matchAll(/https?:\/\/[^\s"'<>]+/gi)) {
    const f = parseMapUrl(m[0].replace(/[),.;]+$/, ''));
    if (f.kind === 'point') return f;
    if (f.kind === 'shortlink' && !shortlink) shortlink = f;
    if (f.kind === 'address' && !shortlink) shortlink = f;
  }

  const d = dms(text);
  if (d) return { kind: 'point', point: d, via: 'coordinates' };
  const dec = decimals(text.replace(/https?:\/\/[^\s]+/gi, ' '));
  if (dec) return { kind: 'point', point: dec.point, via: 'coordinates', note: dec.note };

  return shortlink ?? { kind: 'none' };
}

/** Straight-line distance in metres. */
export function metres(a: Point, b: Point): number {
  const r = 6371008.8, rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad, dLon = (b.lon - a.lon) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLon / 2) ** 2;
  return 2 * r * Math.asin(Math.sqrt(h));
}

export function formatPoint(p: Point): string {
  return `${p.lat.toFixed(5)}, ${p.lon.toFixed(5)}`;
}

/** Links that open turn-by-turn navigation in the member's own app. */
export function googleMapsUrl(to: Point | string): string {
  const dest = typeof to === 'string' ? encodeURIComponent(to) : `${to.lat},${to.lon}`;
  return `https://www.google.com/maps/dir/?api=1&destination=${dest}&travelmode=driving&dir_action=navigate`;
}

