// Pulling up (park.ts), kept from claude/upbeat-knuth-0gcc5z (26 Dec 2026). Not used by the app yet.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { bearingTo, downwindCone, sideOf } from '../src/nav/park.ts';

const JOB = { lat: -38.2, lon: 144.5 };
const go = (b: number, m: number) => ({ lat: JOB.lat + (m * Math.cos((b * Math.PI) / 180)) / 110540, lon: JOB.lon + (m * Math.sin((b * Math.PI) / 180)) / (111320 * Math.cos((JOB.lat * Math.PI) / 180)) });

test('which side of the job, all the way round, for any wind', () => {
  for (const dir of [0, 45, 200, 350]) for (let b = 7; b < 360; b += 10) {
    const off = Math.abs(((b - dir + 540) % 360) - 180);
    assert.equal(sideOf(JOB, go(b, 200), dir, 30), off <= 60 ? 'Upwind' : off >= 120 ? 'Downwind' : 'Side on', `${dir} ${b}`);
  }
});

test('says so when it can not tell: light wind, or on top of the job', () => {
  assert.equal(sideOf(JOB, go(0, 200), 0, 4), 'Light wind');
  assert.equal(sideOf(JOB, go(0, 20), 0, 40), 'At the job');
});

test('the shading is on the downwind side', () => {
  const ring = (downwindCone(JOB, 270, 300) as { geometry: { coordinates: number[][][] } }).geometry.coordinates[0];
  for (const [lon, lat] of ring.slice(1, -1)) assert.equal(sideOf(JOB, { lat, lon: lon }, 270, 30) !== 'Upwind' && bearingTo(JOB, { lat, lon }) < 180, true);
  assert.deepEqual(ring[0], ring[ring.length - 1]);
});
