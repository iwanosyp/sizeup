// The phone's position for the browser build (S28), with the same calls as expo-location, which
// gets three things wrong in a browser. It believes only the browser's permission list, and some
// browsers go on answering "prompt" after location is allowed, so the job map asked for ever.
// It reads "no position yet" as not allowed. And it never asks for the GPS, only a rough position.
// Here a position that came through is the proof. Only "it was allowed" is kept, never a position.
type Options = { accuracy?: number; maxAge?: number };
type Place = { timestamp: number; coords: GeolocationCoordinates };
type Answer = { granted: boolean; canAskAgain: boolean; android?: { accuracy?: string } };
export type LocationObject = Place;
export type LocationPermissionResponse = Answer;
export const Accuracy = { Balanced: 3, BestForNavigation: 6 };

/** No position for this long: ask for one. For this long: start the watch again. */
const QUIET_MS = 4000, AGAIN_MS = 20_000;
const KEY = 'sizeup-location-allowed', DENIED = 1; // GeolocationPositionError.PERMISSION_DENIED
/** Allowed since the page was opened: asking for a position now shows no question. */
let seen = false;
let last: Place | null = null;

const before = () => { try { return localStorage.getItem(KEY) === '1'; } catch { return false; } };
const remember = (yes: boolean) => {
  seen = yes;
  try { if (yes) localStorage.setItem(KEY, '1'); else localStorage.removeItem(KEY); } catch { /* storage off: only until the page closes */ }
};
const keep = (p: Place): Place => { if (!seen) remember(true); return (last = { timestamp: p.timestamp, coords: p.coords }); };
const refused = (e: unknown) => { const no = (e as { code?: number })?.code === DENIED; if (no) remember(false); return no; };

/** What the browser's own list says; null where it has none. */
async function listed(): Promise<PermissionState | null> {
  try { return (await navigator.permissions.query({ name: 'geolocation' })).state; } catch { return null; }
}
const answer = (granted: boolean): Answer => ({ granted, canAskAgain: true });
const once = (o: PositionOptions) => new Promise<Place>((ok, no) => navigator.geolocation.getCurrentPosition((p) => ok(keep(p)), no, o));

/** Asks nothing. Allowed on an earlier visit counts: if it no longer holds, the watch says so. */
export async function getForegroundPermissionsAsync(): Promise<Answer> {
  const l = await listed();
  if (l === 'denied') remember(false);
  return answer(l === 'granted' || (l !== 'denied' && (seen || before())));
}

/** Only from a tap. A rough or old position will do: this is for the yes, not the place. */
export async function requestForegroundPermissionsAsync(): Promise<Answer> {
  try { await once({ maximumAge: Infinity, timeout: 10_000 }); return answer(true); }
  // Any other failure is no position yet, not a no. The watch goes on trying.
  catch (e) { if (refused(e)) return answer(false); seen = true; return answer(true); }
}

export async function getLastKnownPositionAsync({ maxAge = Infinity }: Options = {}): Promise<Place | null> {
  return last && Date.now() - last.timestamp <= maxAge ? last : null;
}

/** For the address list, which must never bring up the browser's question (D29). */
export async function getCurrentPositionAsync(_o: Options = {}): Promise<Place> {
  if (!seen && (await listed()) !== 'granted') throw new Error('Would ask');
  return once({ maximumAge: 30 * 60_000, timeout: 10_000 });
}

export async function watchPositionAsync(o: Options, on: (p: Place) => void, failed?: (why: string) => void) {
  const high = (o.accuracy ?? 0) > Accuracy.Balanced;
  let live = true, id = 0, got = false, heard = Date.now(), began = heard, asking = false;
  const take = (p: Place) => { if (live) { got = true; heard = Date.now(); on(p); } };
  const start = () => {
    began = Date.now();
    id = navigator.geolocation.watchPosition((p) => take(keep(p)), (e) => { if (refused(e) && live) failed?.(e.message); }, { enableHighAccuracy: high, maximumAge: 1000 });
  };
  start();
  // Some browsers leave a watch silent: indoors with no GPS, while parked, or for no reason given.
  // So after a few quiet seconds it asks outright, taking a position from Wi-Fi and phone towers
  // when the GPS has none, and after longer starts the watch again.
  const timer = setInterval(async () => {
    const now = Date.now();
    if (asking || now - heard < QUIET_MS) return;
    asking = true;
    if (now - Math.max(heard, began) >= AGAIN_MS) { navigator.geolocation.clearWatch(id); start(); }
    const ask = (enableHighAccuracy: boolean) => once({ enableHighAccuracy, maximumAge: 0, timeout: 5000 });
    try { take(await (got && high ? ask(true).catch((e) => { if (refused(e)) throw e; return ask(false); }) : ask(false))); }
    catch (e) { if (refused(e) && live) failed?.('refused'); }
    asking = false;
  }, 1000);
  return { remove: () => { live = false; clearInterval(timer); navigator.geolocation.clearWatch(id); } };
}
