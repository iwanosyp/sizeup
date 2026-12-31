// F7, D61: named places from Vicmap Features of Interest, carried in the app.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { findPlaces, nearestPlaces, placeAt, readPlaces } from '../src/places.ts';
import { outsideVictoria } from '../src/border.ts';
import { checkPoint } from '../src/check.ts';
import { useDistricts } from '../src/fireDanger.ts';

useDistricts(JSON.parse(readFileSync(new URL('../assets/tfb-districts.json', import.meta.url), 'utf8')));

const all = readPlaces(JSON.parse(readFileSync(new URL('../assets/places.json', import.meta.url), 'utf8')));
const DRYSDALE = { lat: -38.1715, lon: 144.5705 };

test('the carried places cover the state, with every CFA and FRV station', () => {
  const n = (k: string) => all.list.filter((p) => p.kind === k).length;
  assert.ok(n('fire') >= 1250, `fire ${n('fire')}`);
  for (const k of ['police', 'ambulance', 'ses', 'hospital', 'school']) assert.ok(n(k) > 100, k);
  assert.match(all.source, /CC BY 4\.0/);
  for (const p of all.list) assert.ok(p.point.lat < -33.9 && p.point.lat > -39.3 && p.point.lon > 140.9 && p.point.lon < 150.1, p.name);
});

test('none of the carried places, in every corner of the state, reads as outside Victoria', () => {
  assert.deepEqual(all.list.filter((p) => outsideVictoria(p.point)).map((p) => p.name), []);
});

test('found by name: the kind word picks the kind, the place word the name, the nearest first', () => {
  assert.equal(findPlaces(all, 'drysdale fire station')[0].name, 'Drysdale Fire Station');
  assert.equal(findPlaces(all, 'drysdale cfa')[0].name, 'Drysdale Fire Station');
  assert.equal(findPlaces(all, 'drysdale police')[0].name, 'Drysdale Police Station');
  assert.ok(findPlaces(all, 'geelong hosp').some((p) => p.kind === 'hospital'));
  assert.deepEqual(findPlaces(all, 'fire'), []); // a kind alone is not a name
  assert.deepEqual(findPlaces(all, 'd'), []);
  const near = findPlaces(all, 'fire station', DRYSDALE);
  assert.deepEqual(near, []);
  assert.equal(nearestPlaces(all, DRYSDALE, ['fire'], 1)[0].name, 'Drysdale Fire Station');
});

test('a point on the map near a station is named after it (V7), but not one a long way off', () => {
  assert.equal(placeAt(all, { lat: -38.1735, lon: 144.5711 }, ['fire'])?.name, 'Drysdale Fire Station');
  assert.equal(placeAt(all, { lat: -38.19, lon: 144.62 }, ['fire']), null);
});

test('a named place is never taken as an exact address: the card asks for a check', () => {
  const c = checkPoint({ point: DRYSDALE, original: DRYSDALE, source: 'typed', match: { level: 'place', point: DRYSDALE, label: 'Drysdale Fire Station', how: 'x', others: [] } } as never);
  assert.equal(c?.text, 'Named place, not an address. Check it.');
});

test('D80: every kind carried has words and a group, the more kinds are in, and Neighbourhood Safer Places', async () => {
  const { GROUP, KIND, FROM_ZOOM, saysKind } = await import('../src/places.ts');
  const kinds = new Set(all.list.map((p) => p.kind));
  for (const k of kinds) { assert.ok(KIND[k], k); assert.ok(FROM_ZOOM[GROUP[k]] >= 12, k); }
  for (const k of ['aged', 'childcare', 'worship', 'library', 'camp', 'safer', 'college', 'court']) assert.ok(kinds.has(k as never), k);
  assert.ok(all.list.filter((p) => p.kind === 'safer').length >= 250);
  assert.ok(all.list.length > 18000 && all.list.length < 30000, String(all.list.length));
  assert.equal(GROUP.fire, 'emergency'); assert.equal(GROUP.safer, 'safer'); assert.equal(GROUP.hospital, 'health');
  assert.ok(FROM_ZOOM.emergency < FROM_ZOOM.community);
  assert.equal(saysKind('drysdale church'), true); assert.equal(saysKind('high st'), false);
});
