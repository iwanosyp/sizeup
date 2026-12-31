// Sunset and last light, worked out on the phone from the date and place (plan item 1,
// `docs/situational-awareness-plan.md` (not in the public copy)). No data and nothing sent. Last light is the end of civil
// twilight, the sun 6° below the horizon: about 25 to 35 minutes after sunset in Victoria.
// The NOAA solar equations, good to about a minute, which is all a crew needs. Pure.
import type { Point } from './location.ts';

const RAD = Math.PI / 180;

/** The time, ms, the sun's centre crosses `altitude` degrees going down on the phone's calendar day of `day` (D31), or null if it doesn't that day. */
function setting(day: number, p: Point, altitude: number): number | null {
  // That calendar day's date, at about this place's noon, then refined once.
  const d = new Date(day), d0 = Date.UTC(d.getFullYear(), d.getMonth(), d.getDate());
  let t = d0 + (12 - p.lon / 15) * 3600_000;
  for (let i = 0; i < 2; i++) {
    const jc = (t / 86400_000 + 2440587.5 - 2451545) / 36525;
    const L0 = (280.46646 + jc * (36000.76983 + jc * 0.0003032)) % 360;
    const M = 357.52911 + jc * (35999.05029 - 0.0001537 * jc);
    const e = 0.016708634 - jc * (0.000042037 + 0.0000001267 * jc);
    const C = Math.sin(M * RAD) * (1.914602 - jc * (0.004817 + 0.000014 * jc)) + Math.sin(2 * M * RAD) * (0.019993 - 0.000101 * jc) + Math.sin(3 * M * RAD) * 0.000289;
    const lambda = L0 + C - 0.00569 - 0.00478 * Math.sin((125.04 - 1934.136 * jc) * RAD);
    const eps = 23 + (26 + (21.448 - jc * (46.815 + jc * (0.00059 - jc * 0.001813))) / 60) / 60 + 0.00256 * Math.cos((125.04 - 1934.136 * jc) * RAD);
    const dec = Math.asin(Math.sin(eps * RAD) * Math.sin(lambda * RAD));
    const y = Math.tan((eps / 2) * RAD) ** 2;
    const eqt = 4 / RAD * (y * Math.sin(2 * L0 * RAD) - 2 * e * Math.sin(M * RAD) + 4 * e * y * Math.sin(M * RAD) * Math.cos(2 * L0 * RAD) - 0.5 * y * y * Math.sin(4 * L0 * RAD) - 1.25 * e * e * Math.sin(2 * M * RAD));
    const cosH = (Math.sin(altitude * RAD) - Math.sin(p.lat * RAD) * Math.sin(dec)) / (Math.cos(p.lat * RAD) * Math.cos(dec));
    if (cosH < -1 || cosH > 1) return null;
    const H = Math.acos(cosH) / RAD;
    const noon = d0 + (720 - 4 * p.lon - eqt) * 60_000;
    t = noon + H * 4 * 60_000;
  }
  return t;
}

/** Sunset (the sun's top edge, with the air's bending) and last light at `p`, on the phone's own day of `now` (D31). */
export function sunDown(p: Point, now: number): { sunset: number; lastLight: number } | null {
  const sunset = setting(now, p, -0.833), lastLight = setting(now, p, -6);
  return sunset !== null && lastLight !== null ? { sunset, lastLight } : null;
}
