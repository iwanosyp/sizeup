// When the point must be checked before going (docs/directions-first.md).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import type { Match } from '../src/address.ts';
import { checkPoint, startsByItself } from '../src/check.ts';
import { useDistricts } from '../src/fireDanger.ts';
import { makeJob, withMatch } from '../src/job.ts';
import { decode } from '../src/nav/route.ts';

useDistricts(JSON.parse(readFileSync(new URL('../assets/tfb-districts.json', import.meta.url), 'utf8')));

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
  // D76: directions start by themselves for an estimate too, since the route must end within
  // 1 km of it; not for a street in several places, a point placed or moved, outside Victoria or a suburb.
  assert.deepEqual(all.map(startsByItself), [true, true, true, false, true, true, true, true, true, false, false, false, false]);
  assert.equal(startsByItself(typed({})), true);
});

test('a route line is read to six places', () => {
  const enc = (n: number) => { let v = n < 0 ? ~(n << 1) : n << 1, s = ''; while (v >= 32) { s += String.fromCharCode((32 | (v & 31)) + 63); v >>= 5; } return s + String.fromCharCode(v + 63); };
  const pts = [[-38199500, 144598000], [-38200100, 144601000]];
  assert.deepEqual(decode(enc(pts[0][0]) + enc(pts[0][1]) + enc(pts[1][0] - pts[0][0]) + enc(pts[1][1] - pts[0][1])), pts.map(([a, b]) => ({ lat: a / 1e6, lon: b / 1e6 })));
});

test('a link to a place over the border says so and never starts by itself; Victorian border towns and the coast do not', () => {
  const link = (lat: number, lon: number) => makeJob(`geo:${lat},${lon}`, 'link');
  for (const [name, lat, lon] of [['Albury', -36.08, 146.916], ['Moama', -36.105, 144.76], ['Corowa', -35.998, 146.39], ['Wentworth', -34.106, 141.918],
    ['Wagga Wagga', -35.11, 147.37], ['Canberra', -35.28, 149.13], ['Eden', -37.06, 149.9], ['Mount Gambier', -37.83, 140.78], ['Launceston', -41.44, 147.14]] as const) {
    assert.equal(checkPoint(link(lat, lon))?.text, 'Outside Victoria. Check it.', name);
    assert.equal(startsByItself(link(lat, lon)), false, name);
  }
  for (const [name, lat, lon] of [['Wodonga', -36.121, 146.888], ['Echuca', -36.13, 144.75], ['Mildura', -34.19, 142.16], ['Nelson', -38.05, 141.01],
    ['Mallacoota', -37.56, 149.75], ['Melbourne', -37.8136, 144.9631], ['Port Phillip', -38.0, 144.95], ['a jetty at Lorne', -38.547, 143.99]] as const) {
    assert.equal(checkPoint(link(lat, lon)), null, name);
    assert.equal(startsByItself(link(lat, lon)), true, name);
  }
});
