// Grid references (N17 step 5). The conversion is checked against the GDA Technical Manual's
// worked examples, which are figured separately from this code: Flinders Peak in zone 55 and
// Buninyong in zone 54, either side of 144 degrees east. Public survey marks, never a page.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fits, fromGrid, readAs, readGrid, toGrid } from '../src/grid.ts';
import { metres } from '../src/location.ts';

const dms = (d: number, m: number, s: number) => -(d + m / 60 + s / 3600);
const FLINDERS = { lat: dms(37, 57, 3.7203), lon: -dms(144, 25, 29.5244) };
const BUNINYONG = { lat: dms(37, 39, 10.1561), lon: -dms(143, 55, 35.3839) };

test('the conversion matches the GDA Technical Manual in both zones, to the millimetre', () => {
  const f = toGrid(FLINDERS);
  assert.equal(f.zone, 55);
  assert.ok(Math.abs(f.e - 273741.297) < 0.002, `${f.e}`);
  assert.ok(Math.abs(f.n - 5796489.777) < 0.002, `${f.n}`);
  const b = toGrid(BUNINYONG);
  assert.equal(b.zone, 54);
  assert.ok(Math.abs(b.e - 758173.797) < 0.002, `${b.e}`);
  assert.ok(Math.abs(b.n - 5828674.340) < 0.002, `${b.n}`);
  // And back again.
  for (const p of [FLINDERS, BUNINYONG]) assert.ok(metres(fromGrid(toGrid(p)), p) < 0.001);
  // Across Victoria, from the border to Mallacoota, there and back.
  for (const p of [{ lat: -34.1, lon: 141.0 }, { lat: -36.5, lon: 143.999 }, { lat: -36.5, lon: 144.001 }, { lat: -37.6, lon: 149.9 }, { lat: -39.1, lon: 146.4 }]) {
    assert.ok(metres(fromGrid(toGrid(p)), p) < 0.001, JSON.stringify(p));
  }
});

test('the forms a grid reference is given in, and what is not one', () => {
  assert.deepEqual(readGrid('456 128'), { kind: 'short', e: 45600, n: 12800, size: 100, text: '456 128' });
  assert.deepEqual(readGrid('456128'), { kind: 'short', e: 45600, n: 12800, size: 100, text: '456 128' });
  assert.deepEqual(readGrid('GR 4561 1280'), { kind: 'short', e: 45610, n: 12800, size: 10, text: '4561 1280' });
  assert.deepEqual(readGrid('55 273741 5796489'), { kind: 'full', e: 273741, n: 5796489, zone: 55, text: '273741 5796489' });
  assert.deepEqual(readGrid('Zone 54 758173 5828674'), { kind: 'full', e: 758173, n: 5828674, zone: 54, text: '758173 5828674' });
  assert.deepEqual(readGrid('55H 273741 5796489'), { kind: 'full', e: 273741, n: 5796489, zone: 55, text: '273741 5796489' });
  assert.deepEqual(readGrid('273741E 5796489N'), { kind: 'full', e: 273741, n: 5796489, zone: null, text: '273741 5796489' });
  for (const no of ['12 Smith St', '0412 345 678', '45 612', '1234567', '-37.9, 144.4', '56 273741 5796489', '', 'Geelong']) {
    assert.equal(readGrid(no), null, no);
  }
});

test('a full reference with its zone is one point, with no guessing', () => {
  const f = fits(readGrid('55 273741 5796489')!);
  assert.equal(f.length, 1);
  assert.ok(metres(f[0].middle, FLINDERS) < 1);
  assert.equal(f[0].corners, null);
  // In the wrong zone, it is not in Victoria, or not in its own zone: no fit at all.
  assert.equal(fits(readGrid('54 273741 5796489')!).length, 0);
});

test('a short reference lists every place in Victoria it fits, in both zones, each a square', () => {
  // Flinders Peak's 100 m square: 737 964 (east 273 7xx, north 5 796 4xx).
  const r = readGrid('737 964')!;
  const f = fits(r);
  assert.ok(f.length > 1, 'more than one place');
  assert.ok(f.some((x) => x.zone === 54) && f.some((x) => x.zone === 55), 'in both zones');
  const right = f.find((x) => metres(x.middle, FLINDERS) < 100);
  assert.ok(right, 'Flinders Peak is one of them');
  assert.equal(right.zone, 55);
  // The others repeat every 100 km.
  for (const x of f) if (x !== right && x.zone === 55) assert.ok(metres(x.middle, FLINDERS) > 90000);
  // A square: four corners, 100 m apart on the grid.
  const g = right.corners!.map((p) => toGrid(p, 55));
  assert.ok(Math.abs(g[1].e - g[0].e - 100) < 0.01 && Math.abs(g[3].n - g[0].n - 100) < 0.01);
  assert.match(readAs(r, f.length), /^Read as a grid reference, to 100 m\. It fits \d+ places in Victoria\.$/);
  // Eight digits: a 10 m square, and Buninyong's is in zone 54.
  const b = fits(readGrid('5817 2867')!).find((x) => metres(x.middle, BUNINYONG) < 15);
  assert.ok(b);
  assert.equal(b.zone, 54);
  assert.equal(b.size, 10);
});

test('every fit is in Victoria and in its own zone', () => {
  for (const t of ['000 000', '999 999', '500 500', '123 456']) {
    for (const x of fits(readGrid(t)!)) {
      assert.ok(x.middle.lat > -39.3 && x.middle.lat < -33.9 && x.middle.lon > 140.9 && x.middle.lon < 150.1, t);
      assert.equal(x.middle.lon < 144 ? 54 : 55, x.zone, t);
    }
  }
});
