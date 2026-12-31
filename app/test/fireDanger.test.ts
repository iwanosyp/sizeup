// Fire danger, Total Fire Bans and burn areas (`docs/situational-awareness-plan.md` (not in the public copy), items 2 and 3).
// Made-up feeds shaped like VicEmergency's; the real carried district outlines.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { burnAt, burnLine, dangerDays, dangerLine, districtAt, useDistricts } from '../src/fireDanger.ts';
import { dayKey, forDisk, fromDisk, readWarnings } from '../src/warnings.ts';

process.env.TZ = 'Australia/Melbourne'; // the phone's own clock, in Victoria
useDistricts(JSON.parse(readFileSync(new URL('../assets/tfb-districts.json', import.meta.url), 'utf8')));

const NOW = new Date(2026, 11, 29, 14, 12).getTime();
// The feed gives each day as its local midnight in UTC: 13:00 the day before under daylight saving.
const at = (y: number, m: number, d: number) => new Date(Date.UTC(y, m, d - 1, 13)).toISOString();
const DISTRICTS = ['Central', 'North Central', 'Northern Country', 'South West', 'Wimmera', 'Mallee', 'North East', 'East Gippsland', 'West and South Gippsland'];
const all = (r: string) => Object.fromEntries(DISTRICTS.map((d) => [d, r]));
const conditions = {
  forecasts: [
    { date: at(2026, 11, 29), fdr: { ...all('HIGH'), Central: 'EXTREME', 'North Central': 'catastrophic' }, tfb: { ...all('NO - RESTRICTIONS MAY APPLY'), Central: 'YES - TOTAL FIRE BAN IN FORCE' } },
    { date: at(2026, 11, 30), fdr: { ...all('MODERATE'), Central: 'CATASTROPHIC' }, tfb: all('NO - RESTRICTIONS MAY APPLY') },
    { date: at(2026, 11, 31), fdr: all('MODERATE'), tfb: all('NO') },
  ],
};
const feed = (c: unknown = conditions, extra: unknown[] = []) => readWarnings({ features: extra, properties: { lastUpdated: new Date(NOW - 5 * 60_000).toISOString(), conditions: c } }, NOW - 60_000, true)!;

const MELBOURNE = { lat: -37.8136, lon: 144.9631 }, CASTLEMAINE = { lat: -37.064, lon: 144.217 }, BENDIGO = { lat: -36.757, lon: 144.2794 }, MILDURA = { lat: -34.2087, lon: 142.1311 }, SALE = { lat: -38.1, lon: 147.065 };

test('the carried districts: known towns land in the right one; out at sea is none', () => {
  assert.equal(districtAt(MELBOURNE)!.name, 'Central');
  assert.equal(districtAt(CASTLEMAINE)!.name, 'North Central');
  assert.equal(districtAt(BENDIGO)!.name, 'Northern Country');
  assert.equal(districtAt(MILDURA)!.name, 'Mallee');
  assert.equal(districtAt(SALE)!.name, 'West and South Gippsland');
  assert.equal(districtAt({ lat: -39.5, lon: 145 }), null);
});

test('the feed\'s days are read onto the phone\'s calendar, in capitals, a ban only for YES', () => {
  const f = feed();
  assert.deepEqual(f.days!.map((d) => d.day), ['2026-12-29', '2026-12-30', '2026-12-31']);
  assert.equal(f.days![0].fdr['North Central'], 'CATASTROPHIC');
  assert.equal(f.days![0].tfb.Central, true);
  assert.equal(f.days![2].tfb.Central, false);
  assert.equal(dayKey(Date.parse('2026-06-14T14:00:00.000Z')), '2026-06-15'); // standard time: 14:00 the day before
});

test('the line: today\'s rating in CFA\'s words, the ban, the district, and tomorrow only when higher', () => {
  const l = dangerLine(feed(), MELBOURNE, NOW)!;
  assert.equal(l.big, 'Fire danger today: EXTREME · Total Fire Ban');
  assert.match(l.small, /^Central district · tomorrow CATASTROPHIC · CFA, through VicEmergency, loaded 14:07$/);
  const b = dangerLine(feed(), CASTLEMAINE, NOW)!;
  assert.equal(b.big, 'Fire danger today: CATASTROPHIC');
  assert.doesNotMatch(b.small, /tomorrow/);
});

test('no line with no read, no ratings, a kept read with no day for today, or outside the districts', () => {
  assert.equal(dangerLine(null, MELBOURNE, NOW), null);
  assert.equal(dangerLine(feed({}), MELBOURNE, NOW), null);
  assert.equal(dangerLine(feed(), MELBOURNE, NOW + 3 * 86400_000), null);
  assert.equal(dangerLine(feed(), { lat: -39.5, lon: 145 }, NOW), null);
});

test('near a district line both are named, with the higher rating on top', () => {
  // North from Melbourne along 144.6: the first point named with a second district is on Central's edge.
  let p = null as null | { lat: number; lon: number };
  for (let lat = -37.6; lat < -36.8 && !p; lat += 0.0005) { const d = districtAt({ lat, lon: 144.6 }); if (d?.also.length) p = { lat, lon: 144.6 }; }
  assert.ok(p, 'found a point on the line');
  const d = districtAt(p!)!;
  assert.deepEqual([d.name, ...d.also].sort(), ['Central', 'North Central']);
  const l = dangerLine(feed(), p!, NOW)!;
  assert.equal(l.big, 'Fire danger today: CATASTROPHIC · Total Fire Ban');
  assert.match(l.small, /^On the edge of (Central \(EXTREME, Total Fire Ban\) and North Central \(CATASTROPHIC\)|North Central \(CATASTROPHIC\) and Central \(EXTREME, Total Fire Ban\)) · CFA/);
});

test('the days for the Job page: Today, Tomorrow, then the day', () => {
  assert.deepEqual(dangerDays(feed(), MELBOURNE, NOW).map((d) => `${d.label} ${d.rating}${d.tfb ? ' TFB' : ''}`), ['Today EXTREME TFB', 'Tomorrow CATASTROPHIC', 'Thu 31 Dec MODERATE']);
});

const sq = (lon: number, lat: number, d: number) => [[lon - d, lat - d], [lon + d, lat - d], [lon + d, lat + d], [lon - d, lat + d], [lon - d, lat - d]];
const burn = (id: string, name: string, day: string, d = 0.01) => ({ type: 'Feature', properties: { feedType: 'burn-area', id, category1: 'Burn Area', location: name, updated: `${day}T00:00:00.000Z` }, geometry: { type: 'Polygon', coordinates: [sq(143.8, -37.8, d)] } });

test('burn areas: read only from the larger file, named and dated, newest first, kept with the read', () => {
  const f = feed(conditions, [burn('a', 'Enfield - Grubbed Rd', '2026-12-22'), burn('b', 'Old one', '2026-10-01', 0.05)]);
  assert.equal(f.areas!.length, 2);
  assert.equal(burnLine(f, { lat: -37.8, lon: 143.8 }), 'Inside the mapped burn area Enfield - Grubbed Rd, dated 22 Dec (and 1 more)');
  assert.equal(burnAt(f, { lat: -37.8, lon: 143.84 })[0].id, 'b');
  assert.equal(burnLine(f, { lat: -37.5, lon: 143.8 }), null);
  assert.equal(readWarnings({ features: [burn('a', 'X', '2026-12-22')] }, NOW)!.areas, null); // the smaller file: not read
  assert.equal(fromDisk(forDisk(f), NOW)!.areas!.length, 2);
});
