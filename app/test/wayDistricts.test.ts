import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { withGap } from '../src/glance.ts';
import type { Route } from '../src/nav/route.ts';
import type { District } from '../src/packs.ts';
import { gapNote, gapWords, isGap, wayNeeds } from '../src/wayDistricts.ts';

const ds = JSON.parse(readFileSync(new URL('../assets/districts.json', import.meta.url), 'utf8')).districts as District[];
const line = (...points: { lat: number; lon: number }[]) => ({ points, along: points.map((_, i) => i * 1000) }) as unknown as Route;
const WEST = { lat: -38.34, lon: 143.58 }, GEELONG = { lat: -38.17, lon: 144.35 }; // Districts 6 and 7

test('a route from one district to another reads both, and nothing is missing (X5)', () => {
  const n = wayNeeds(line(WEST, GEELONG), ds, ['06', '07']);
  assert.deepEqual([...n.read].sort(), ['06', '07']);
  assert.equal(isGap(n.gap), false);
});

test('a district on the way that is not on the phone is named, never passed over', () => {
  const n = wayNeeds(line(WEST, GEELONG), ds, ['07']);
  assert.deepEqual(n.read, ['07']);
  assert.deepEqual(n.gap, { districts: ['06'], outside: false });
  assert.equal(gapNote(n.gap), 'Limits not checked in District 6');
  assert.equal(gapWords(n.gap), "Low bridges, load limits, fords and gates in District 6 won't show. Download District 6 in Offline maps.");
});

test('a route inside one district needs only that one', () => {
  const n = wayNeeds(line(GEELONG, { lat: -38.2, lon: 144.4 }), ds, ['07']);
  assert.deepEqual(n, { read: ['07'], gap: { districts: [], outside: false } });
});

test('far outside every district is said too', () => {
  const n = wayNeeds(line({ lat: -35.3, lon: 149.1 }, { lat: -35.3, lon: 149.2 }), ds, ['07']);
  assert.deepEqual(n, { read: [], gap: { districts: [], outside: true } });
  assert.equal(gapNote(n.gap), 'Limits not checked on part of the way');
  assert.equal(gapWords(n.gap), "Low bridges, load limits, fords and gates on part of the way won't show. Sizeup has no map there.");
});

test('the Job page row: beside what is on the way, or a row of its own', () => {
  assert.deepEqual(withGap({ big: 'Ford in 2 km', small: '1 more' }, 'Limits not checked in District 6'), { big: 'Ford in 2 km', small: '1 more · Limits not checked in District 6' });
  assert.deepEqual(withGap(null, 'Limits not checked in District 6'), { big: 'Limits not checked in District 6', small: null });
  assert.equal(withGap(null, null), null);
});
