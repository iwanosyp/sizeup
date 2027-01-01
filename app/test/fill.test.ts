// Unit tests for B10 (Fill and Last spot).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addMark, start } from '../src/deployment.ts';
import { fillPoints, lastSpot } from '../src/fill.ts';

const T0 = Date.UTC(2027, 0, 10, 4, 10);
const A = { lat: -37.5, lon: 144.6 };
const B = { lat: -37.505, lon: 144.6 }; // ~550 m south
const C = { lat: -37.52, lon: 144.6 };  // ~2.2 km south

test('B10: fillPoints lists crew fill marks nearest first', () => {
  let d = start(T0);
  d = addMark(d, 'fill', C, T0 + 1000, 'placed').after;
  d = addMark(d, 'fill', B, T0 + 2000, 'placed').after;
  d = addMark(d, 'staging', A, T0 + 3000, 'truck').after;
  const list = fillPoints(d.marks, A, T0 + 60_000);
  assert.equal(list.length, 2);
  assert.deepEqual(list[0].mark.point, B);
  assert.deepEqual(list[1].mark.point, C);
});

test('B10: lastSpot returns Working mark as Where you were and flags nearby fire marks only', () => {
  let d = start(T0);
  assert.equal(lastSpot(d.marks, A, T0), null);
  d = addMark(d, 'working', A, T0, 'truck').after;
  d = addMark(d, 'front', B, T0 + 60_000, 'placed').after; // ~550 m away: flagged
  d = addMark(d, 'flank', C, T0 + 120_000, 'placed').after; // ~2.2 km away: outside 2 km
  const info = lastSpot(d.marks, B, T0 + 180_000);
  assert.ok(info);
  assert.match(info.title, /^Where you were, \d\d:\d\d$/);
  assert.equal(info.fires.length, 1);
  assert.match(info.fires[0].text, /Fire front seen/);
});
