// Following a Google Maps short link (maps.app.goo.gl) to the place it points to.
// Needs signal. Only the link itself is sent, to Google, which made it.
import { findLocation, parseMapUrl, type Found } from './location.ts';

export type Resolved = Found | { kind: 'failed'; reason: string };

export async function resolveShortLink(url: string, timeoutMs = 8000, fetchFn: typeof fetch = fetch): Promise<Resolved> {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), timeoutMs);
  try {
    const res = await fetchFn(url, { redirect: 'follow', signal: ctl.signal, headers: { 'Accept-Language': 'en-AU' } });
    // Usually the redirect target holds the place.
    const fromUrl = parseMapUrl(res.url);
    if (fromUrl.kind === 'point' || fromUrl.kind === 'address') return fromUrl;
    // Otherwise look in the page for the place's coordinates.
    const body = (await res.text()).slice(0, 400_000);
    const place = /!3d(-?\d+\.\d+)!4d(-?\d+\.\d+)/.exec(body);
    const found = place ?? /center=(-?\d+\.\d+)%2C(-?\d+\.\d+)/.exec(body);
    if (found) {
      const f = findLocation(`${found[1]},${found[2]}`);
      if (f.kind === 'point') return { ...f, via: 'Google Maps link', note: place ? undefined : 'Taken from where the shared map was centred.' };
    }
    return { kind: 'failed', reason: "The link didn't include a location." };
  } catch {
    return { kind: 'failed', reason: ctl.signal.aborted ? 'The link took too long to open. There may be no signal.' : "Couldn't open the link. There may be no signal." };
  } finally {
    clearTimeout(timer);
  }
}
