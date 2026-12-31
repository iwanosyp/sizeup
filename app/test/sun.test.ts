// Sunset and last light (plan item 1). Checked against published times for Melbourne.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { sunDown } from '../src/sun.ts';

const near = (got: number, want: number, min = 3) => assert.ok(Math.abs(got - want) <= min * 60_000, `${new Date(got).toISOString()} not within ${min} min of ${new Date(want).toISOString()}`);
const MELB = { lat: -37.81, lon: 144.96 };

test('Melbourne on 29 Dec: sunset about 20:45, last light about 21:17, summer time', () => {
  const s = sunDown(MELB, new Date(2026, 11, 29, 13, 0).getTime())!;
  near(s.sunset, Date.UTC(2026, 11, 29, 9, 45));
  near(s.lastLight, Date.UTC(2026, 11, 29, 10, 17));
});

test('Melbourne on 21 Jun: sunset about 17:08, last light about 17:37', () => {
  const s = sunDown(MELB, new Date(2026, 5, 21, 13, 0).getTime())!;
  near(s.sunset, Date.UTC(2026, 5, 21, 7, 8));
  near(s.lastLight, Date.UTC(2026, 5, 21, 7, 37));
});

test('the same day whatever the hour: early morning and late evening give that day', () => {
  const a = sunDown(MELB, new Date(2026, 11, 29, 1, 0).getTime())!; // 01:00 on the phone's 29th
  const b = sunDown(MELB, new Date(2026, 11, 29, 23, 0).getTime())!; // 23:00 the same day
  near(a.sunset, b.sunset, 1);
});

test('Mildura, further west, sets later than Melbourne', () => {
  const m = sunDown({ lat: -34.19, lon: 142.16 }, new Date(2026, 11, 29, 13, 0).getTime())!;
  assert.ok(m.sunset > sunDown(MELB, new Date(2026, 11, 29, 13, 0).getTime())!.sunset);
});
