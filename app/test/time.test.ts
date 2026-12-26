// Times on screen (D31): each source's time becomes an instant, then shows on the phone's own clock.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fromMelbourne, when } from '../src/time.ts';

test("DTP's Melbourne times become the right instant, across daylight saving", () => {
  assert.equal(fromMelbourne('2026-11-24T08:32:11'), Date.UTC(2026, 10, 23, 21, 32, 11)); // AEDT, UTC+11
  assert.equal(fromMelbourne('2026-07-01T08:00:00'), Date.UTC(2026, 5, 30, 22, 0)); // AEST, UTC+10
  // 2026: daylight saving ends 3 am Sunday 5 April, starts 2 am Sunday 4 October.
  assert.equal(fromMelbourne('2026-04-05T01:59:00'), Date.UTC(2026, 3, 4, 14, 59));
  assert.equal(fromMelbourne('2026-04-05T03:00:00'), Date.UTC(2026, 3, 4, 17, 0));
  assert.equal(fromMelbourne('2026-10-04T01:59:00'), Date.UTC(2026, 9, 3, 15, 59));
  assert.equal(fromMelbourne('2026-10-04T03:00:00'), Date.UTC(2026, 9, 3, 16, 0));
  assert.equal(fromMelbourne('2026-12-24 11:40'), Date.UTC(2026, 11, 24, 0, 40));
  assert.equal(fromMelbourne('soon'), null);
  assert.equal(fromMelbourne('2026-13-01T00:00:00'), null);
});

test("times show on the phone's own clock, with the day once it isn't today", () => {
  const was = process.env.TZ;
  try {
    process.env.TZ = 'Australia/Melbourne';
    const now = Date.UTC(2026, 11, 25, 22, 0); // 9 am, 26 Dec, Melbourne
    const t = fromMelbourne('2026-12-26T08:54:50')!;
    assert.equal(when(t, now), '08:54');
    assert.equal(when(fromMelbourne('2026-12-25T21:40:00')!, now), 'yesterday, 21:40');
    assert.equal(when(fromMelbourne('2026-11-24T08:32:11')!, now), '24 Nov, 08:32');
    assert.equal(when(fromMelbourne('2025-03-01T17:05:00')!, now), '1 Mar 2025, 17:05');
    // A phone in Perth (UTC+8, no daylight saving) shows the same moment on its own clock.
    process.env.TZ = 'Australia/Perth';
    assert.equal(when(t, now), '05:54');
    assert.equal(when(fromMelbourne('2026-11-24T08:32:11')!, now), '24 Nov, 05:32');
  } finally {
    if (was === undefined) delete process.env.TZ; else process.env.TZ = was;
  }
});
