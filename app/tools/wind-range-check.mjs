// Plan step 7's check: what the five models said on a known change day, by the app's own rule.
//   node tools/wind-range-check.mjs 2026-12-29 -38.03 144.47 [from-hour]
// Reads Open-Meteo's historical forecast service (each model's forecast as it stood on the day,
// stitched from its runs), starting at from-hour local time (default 9), and prints each model's
// change and the range the card would show. Compare it with what was observed.
import { changeRange, MODELS, rangeWords, windChange } from '../src/weather.ts';

const [day, lat, lon, from = '9'] = process.argv.slice(2);
if (!day || !lat || !lon) { console.error('usage: node tools/wind-range-check.mjs YYYY-MM-DD lat lon [from-hour]'); process.exit(1); }
const url = `https://historical-forecast-api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}`
  + `&hourly=wind_speed_10m,wind_direction_10m&models=${MODELS.join(',')}&start_date=${day}&end_date=${day}`
  + '&wind_speed_unit=kmh&timeformat=unixtime&timezone=Australia%2FMelbourne';
const raw = await (await fetch(url)).json();
if (raw.error) { console.error(raw.reason); process.exit(1); }
const h = raw.hourly, off = raw.utc_offset_seconds * 1000;
const local = (t) => new Date(t + off).toISOString().slice(11, 16);
const start = h.time.findIndex((t) => new Date(t * 1000 + off).getUTCHours() === Number(from));
const models = MODELS.map((m) => ({ model: m, hours: h.time.map((t, i) => ({ t: t * 1000, speed: Math.round(h[`wind_speed_10m_${m}`]?.[i]), dir: h[`wind_direction_10m_${m}`]?.[i] })).filter((x) => Number.isFinite(x.speed) && Number.isFinite(x.dir)) }))
  .filter((m) => m.hours.length > 3);
const t0 = h.time[start] * 1000;
for (const m of models) {
  const now = m.hours.find((x) => x.t === t0) ?? m.hours[0];
  const asHour = (x) => ({ ...x, gust: x.speed, temp: 0, rh: 0 });
  const c = windChange({ area: { lat: +lat, lon: +lon }, fetchedAt: t0, now: asHour(now), hours: m.hours.map(asHour) });
  const at3 = m.hours.find((x) => new Date(x.t + off).getUTCHours() === 15);
  console.log(m.model.padEnd(14), c ? `change ${local(c.t)} to ${c.to}°` : 'no change', at3 ? `· 3 pm ${at3.speed} km/h from ${at3.dir}°` : '');
}
const now = { t: t0, speed: 20, gust: 20, dir: 0, temp: 0, rh: 0 };
const r = changeRange({ area: { lat: +lat, lon: +lon }, fetchedAt: t0, now, hours: [], models });
console.log(r ? rangeWords(r, local) : 'no models');
