// When the point must be checked before going (docs/directions-first.md).
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Match } from '../src/address.ts';
import { checkPoint } from '../src/check.ts';
import { makeJob, withMatch } from '../src/job.ts';
import { decode } from '../src/nav/route.ts';

const P = { lat: -38.17, lon: 144.57 };
const m = (x: Partial<Match>): Match => ({ level: 'address', point: P, label: '12 HIGH STREET, DRYSDALE', how: 'Address point.', others: [], ...x } as Match);
const typed = (x: Partial<Match>) => withMatch(makeJob('12 high st', 'typed'), m(x));

test('only an exact address tapped in the list, or a link with exact coordinates in Victoria, goes without a check', () => {
  assert.equal(checkPoint(typed({})), null);
  assert.equal(checkPoint(makeJob('geo:-38.19406,144.47178', 'link')), null);
  const all = [
    typed({ level: 'nearby number' }), typed({ level: 'road' }), typed({ level: 'cross street' }), typed({ others: ['12 HIGH STREET, LARA'] }),
    typed({ fromText: true }), withMatch(makeJob('12 high st', 'shared'), m({})), withMatch(makeJob('12 high st', 'clipboard'), m({})),
    makeJob('-38.2051, 144.6062', 'clipboard'), makeJob('-38.2051, 144.6062', 'typed'),
    { ...makeJob('', 'map'), point: P, original: P }, { ...typed({}), point: { lat: -38.171, lon: 144.57 } },
    makeJob('geo:-33.86,151.21', 'link'), withMatch(makeJob('leopold', 'typed'), m({ level: 'locality' })),
  ];
  for (const j of all) assert.ok(checkPoint(j), JSON.stringify(j));
  assert.equal(checkPoint(all[11])!.stop, true);
  assert.equal(checkPoint(all[12])!.place, true);
});

test('a route line is read to six places', () => {
  const enc = (n: number) => { let v = n < 0 ? ~(n << 1) : n << 1, s = ''; while (v >= 32) { s += String.fromCharCode((32 | (v & 31)) + 63); v >>= 5; } return s + String.fromCharCode(v + 63); };
  const pts = [[-38199500, 144598000], [-38200100, 144601000]];
  assert.deepEqual(decode(enc(pts[0][0]) + enc(pts[0][1]) + enc(pts[1][0] - pts[0][0]) + enc(pts[1][1] - pts[0][1])), pts.map(([a, b]) => ({ lat: a / 1e6, lon: b / 1e6 })));
});
