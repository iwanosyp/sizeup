/// <reference types="node" />
// Run with: npm test (node's own test runner; no extra packages).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { findLocation, inVictoria, metres, googleMapsUrl, type Found, tooCoarse } from '../src/location.ts';

const pt = (f: Found) => {
  assert.equal(f.kind, 'point', JSON.stringify(f));
  return f.kind === 'point' ? f : (null as never);
};

test('geo: links', () => {
  assert.deepEqual(pt(findLocation('geo:-38.19406,144.47178')).point, { lat: -38.19406, lon: 144.47178 });
  assert.deepEqual(pt(findLocation('geo:-38.1,144.5,12;u=35')).point, { lat: -38.1, lon: 144.5 });
  const q = pt(findLocation('geo:0,0?q=-38.2050,144.6060(Grass fire)'));
  assert.deepEqual(q.point, { lat: -38.205, lon: 144.606 });
  assert.equal(q.label, 'Grass fire');
  assert.equal(pt(findLocation('geo:0,0?q=-38.205%2C144.606')).point.lat, -38.205);
  assert.deepEqual(findLocation('geo:0,0?q=12+Collins+St+Drysdale'), { kind: 'address', query: '12 Collins St Drysdale' });
});

test('Google Maps links', () => {
  const place = 'https://www.google.com/maps/place/Drysdale+VIC/@-38.17,144.56,15z/data=!3m1!4b1!4m6!3m5!1s0x0:0x0!8m2!3d-38.17344!4d144.57071';
  const f = pt(findLocation(place));
  assert.deepEqual(f.point, { lat: -38.17344, lon: 144.57071 });
  assert.equal(f.note, undefined);
  assert.equal(pt(findLocation('https://www.google.com/maps/search/?api=1&query=-38.2,144.6')).point.lon, 144.6);
  assert.equal(pt(findLocation('https://maps.google.com/?q=-38.21,144.61')).point.lat, -38.21);
  assert.equal(pt(findLocation('https://www.google.com/maps/dir/?api=1&destination=-38.22%2C144.62')).point.lat, -38.22);
  const at = pt(findLocation('https://www.google.com.au/maps/@-38.25,144.65,17z'));
  assert.equal(at.point.lat, -38.25);
  assert.ok(at.note);
  assert.deepEqual(findLocation('https://www.google.com/maps/search/?api=1&query=Ocean+Grove+fire+station'), { kind: 'address', query: 'Ocean Grove fire station' });
});

test('Google consent page wraps the real link', () => {
  const u = 'https://consent.google.com/m?continue=' + encodeURIComponent('https://www.google.com/maps/place/x/data=!3d-38.3!4d144.5') + '&gl=AU';
  assert.equal(pt(findLocation(u)).point.lat, -38.3);
});

test('short links are recognised, not read', () => {
  assert.deepEqual(findLocation('Dropped pin\nNear Drysdale VIC\nhttps://maps.app.goo.gl/AbC123xyz'), { kind: 'shortlink', url: 'https://maps.app.goo.gl/AbC123xyz' });
  assert.equal(findLocation('https://goo.gl/maps/abc').kind, 'shortlink');
  // Coordinates in the same text win over a short link.
  assert.equal(findLocation('Dropped pin -38.205, 144.606 https://maps.app.goo.gl/x').kind, 'point');
});

test('Waze and Apple Maps links', () => {
  assert.equal(pt(findLocation('https://waze.com/ul?ll=-38.2%2C144.6&navigate=yes')).via, 'Waze link');
  assert.equal(pt(findLocation('https://www.waze.com/ul?ll=-38.2,144.6')).point.lon, 144.6);
  assert.equal(pt(findLocation('https://maps.apple.com/?ll=-38.2,144.6&q=Job')).via, 'Apple Maps link');
});

test('coordinates in text', () => {
  assert.deepEqual(pt(findLocation('-38.17344, 144.57071')).point, { lat: -38.17344, lon: 144.57071 });
  assert.deepEqual(pt(findLocation('GRASS FIRE PORTARLINGTON RD DRYSDALE -38.2050 144.6060 SVSE 123')).point, { lat: -38.205, lon: 144.606 });
  assert.deepEqual(pt(findLocation('38.205° S, 144.606° E')).point, { lat: -38.205, lon: 144.606 });
  const dms = pt(findLocation(`38°10'24.4"S 144°34'14.6"E`));
  assert.ok(Math.abs(dms.point.lat + 38.17344) < 1e-4 && Math.abs(dms.point.lon - 144.57072) < 1e-4);
  const noMinus = pt(findLocation('38.205, 144.606'));
  assert.equal(noMinus.point.lat, -38.205);
  assert.ok(noMinus.note);
});

test('things that are not locations', () => {
  assert.equal(findLocation('').kind, 'none');
  assert.equal(findLocation('GRASS AND SCRUB FIRE PORTARLINGTON RD DRYSDALE').kind, 'none');
  assert.equal(findLocation('Call 0412 345 678 at 14:52').kind, 'none');
  assert.equal(findLocation('version 1.2.3').kind, 'none');
  assert.equal(findLocation('https://example.com/?q=-38.2,144.6').kind, 'none');
  assert.equal(findLocation('geo:0,0').kind, 'none');
});

test('helpers', () => {
  assert.ok(inVictoria({ lat: -38.2, lon: 144.6 }));
  assert.ok(!inVictoria({ lat: -33.87, lon: 151.21 }));
  const d = metres({ lat: -38.17344, lon: 144.57071 }, { lat: -38.19406, lon: 144.47178 });
  assert.ok(d > 8900 && d < 9000, String(d));
  assert.match(googleMapsUrl({ lat: -38.2, lon: 144.6 }), /destination=-38.2,144.6&travelmode=driving/);
  assert.match(googleMapsUrl('12 Collins St, Drysdale'), /destination=12%20Collins%20St%2C%20Drysdale/);
});

test('coordinates too rough to be a place are never read as one, and say how far out they are', () => {
  for (const [t, far] of [['-38.17,144.56', 'about 1 km'], ['38.17 144.56', 'about 1 km'], ['-38.2, 144.561', 'about 10 km'], ['-38, 144.5612', 'about 100 km']]) {
    assert.equal(findLocation(t).kind, 'none', t);
    assert.equal(tooCoarse(t), far, t);
  }
  for (const t of ['-38.171, 144.561', '12 High St', '38 144', '12.50, 100.25', '737 964', '']) assert.equal(tooCoarse(t), null, t);
});

test('a letter after the number needs no degree sign', () => {
  const f = findLocation('38.17123S 144.56123E');
  assert.deepEqual(f.kind === 'point' && f.point, { lat: -38.17123, lon: 144.56123 });
});
