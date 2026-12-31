// The phone's position: while a job is open and Sizeup is on the screen, for directions; and
// once on the address screen, to put the nearest places first (D29). Never sent, saved or logged.
import * as Location from 'expo-location';
import type { Fix } from './follow.ts';

/** `settings`: the phone will not ask again, so it has to be allowed in its settings. */
export type Access = 'yes' | 'no' | 'settings';

// "Approximate" is out by up to 2 km, which is no use for directions.
const read = (p: Location.LocationPermissionResponse): Access =>
  p.granted && p.android?.accuracy !== 'coarse' ? 'yes' : p.canAskAgain ? 'no' : 'settings';

export const mayUse = async (): Promise<Access> => read(await Location.getForegroundPermissionsAsync());
export const ask = async (): Promise<Access> => read(await Location.requestForegroundPermissionsAsync());

const known = (v: number | null) => (v !== null && v >= 0 ? v : null);
const toFix = (l: Location.LocationObject): Fix => ({
  point: { lat: l.coords.latitude, lon: l.coords.longitude }, t: l.timestamp, accuracy: l.coords.accuracy ?? 50,
  speed: known(l.coords.speed), heading: known(l.coords.heading),
});

/** The last fix from any watch, kept in memory only, so the next map starts from it. */
let last: Fix | null = null;
/** A fix seen by any map in the last maxAge ms, if there is one: a job opened from a deployment starts from the truck. */
export const recentFix = (maxAge = 120_000, now = Date.now()): Fix | null => (last && now - last.t <= maxAge ? last : null);
/** For tests. */
export const keepFix = (f: Fix | null) => { last = f; };

/** `failed`: the phone or browser stopped giving positions, because location was turned off, say. */
export async function watch(on: (f: Fix) => void, failed: () => void): Promise<() => void> {
  const sub = await Location.watchPositionAsync(
    { accuracy: Location.Accuracy.BestForNavigation, timeInterval: 1000, distanceInterval: 0 }, (l) => { const f = toFix(l); last = f; on(f); }, failed);
  return () => sub.remove();
}

/** Where the phone is now, roughly, for the address list (D29): null if location isn't allowed or not known. Asks nothing. */
export async function roughlyHere(): Promise<{ lat: number; lon: number } | null> {
  try {
    if (!(await Location.getForegroundPermissionsAsync()).granted) return null;
    const l = (await Location.getLastKnownPositionAsync({ maxAge: 30 * 60_000 })) ?? (await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }));
    return l ? { lat: l.coords.latitude, lon: l.coords.longitude } : null;
  } catch { return null; }
}
