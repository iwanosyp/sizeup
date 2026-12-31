// F41: the bay is not "outside Victoria", the open sea and interstate still are.
import { enclosed, outside, victoriaHere } from '../../src/basemap.ts';
import { boundsOf } from '../../src/mapView.ts';

const size = { w: 400, h: 700 };
const at = (lat: number, lon: number, zoom: number) => ({ lat, lon, zoom, bearing: 0 });

test('over Port Phillip and Western Port, close in or zoomed out, is Victoria', () => {
  for (const [lat, lon] of [[-38.12, 144.88], [-38.0, 144.95], [-38.36, 145.3]]) {
    const v = at(lat, lon, 13);
    if (lat === -38.12) expect(outside(v)).toBe(true); // the old check, from the middle alone, said outside mid-bay
    expect(victoriaHere(v, boundsOf(v, size))).toBe(true);
    const wide = at(lat, lon, 7);
    expect(victoriaHere(wide, boundsOf(wide, size))).toBe(true);
  }
});

test('Bass Strait close in, and Sydney, are not', () => {
  const sea = at(-39.6, 145.5, 12), nsw = at(-33.87, 151.21, 12);
  expect(enclosed(sea)).toBe(false);
  expect(victoriaHere(sea, boundsOf(sea, size))).toBe(false);
  expect(victoriaHere(nsw, boundsOf(nsw, size))).toBe(false);
});
