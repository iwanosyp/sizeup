/// <reference types="node" />
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { bytes, changed, checkManifest, type District, districtOf, FORMAT, labelFor, type Manifest, mb, OLDEST, packFor } from '../src/packs.ts';

const ds: District[] = JSON.parse(readFileSync(new URL('../assets/districts.json', import.meta.url), 'utf8')).districts;
const f = (c: string) => ({ size: 10, sha256: c.repeat(64), path: `d07-x.${c.repeat(12)}.bin` });
const man = (over: Partial<Manifest> = {}): Manifest => ({
  format: FORMAT, district: '07', version: 'v1', built: '2026-12-24', bounds: [143.8, -38.6, 144.7, -37.8],
  files: { 'basemap.pmtiles': f('a'), 'addresses.sqlite': f('b'), 'water.sqlite': f('d'), 'routing.tar': f('e'), 'roads.sqlite': f('9'), 'topo.pmtiles': f('7') }, sources: {}, ...over,
});

test('the app carries all 21 CFA districts', () => {
  assert.equal(ds.length, 21);
  assert.ok(ds.every((d) => /^\d\d$/.test(d.id)));
});

test('places are in the right district', () => {
  assert.equal(districtOf(ds, { lat: -38.17, lon: 144.57 }), '07'); // Drysdale
  assert.equal(districtOf(ds, { lat: -34.19, lon: 142.16 }), '18'); // Mildura
  assert.equal(districtOf(ds, { lat: -37.83, lon: 147.63 }), '11'); // Bairnsdale
  assert.equal(districtOf(ds, { lat: -33.87, lon: 151.21 }), null); // Sydney
});

test('a manifest is checked before it is used', () => {
  assert.equal(checkManifest(man(), '07'), null);
  assert.match(checkManifest(man({ format: FORMAT + 1 }), '07')!, /newer version/);
  assert.match(checkManifest(man({ format: undefined }), '07')!, /newer version/);
  assert.equal(checkManifest(man({ format: OLDEST }), '07'), null); // still usable: only its topo is left out
  assert.match(checkManifest(man({ format: OLDEST - 1 }), '07')!, /too old/);
  assert.match(checkManifest(man(), '08')!, /wrong district/);
  assert.match(checkManifest({ ...man(), files: { 'basemap.pmtiles': f('a') } } as never, '07')!, /addresses/);
  assert.match(checkManifest(man({ files: { ...man().files, 'basemap.pmtiles': { ...f('a'), path: '../../etc' } } }), '07')!, /basemap/);
  assert.match(checkManifest(null, '07')!, /could not be read/);
});

test('only changed files are downloaded', () => {
  const now = man();
  const next = man({ version: 'v2', files: { ...man().files, 'basemap.pmtiles': f('c') } });
  assert.deepEqual(changed(null, next), ['basemap.pmtiles', 'addresses.sqlite', 'water.sqlite', 'routing.tar', 'roads.sqlite', 'topo.pmtiles']);
  assert.deepEqual(changed(now, next), ['basemap.pmtiles']);
  assert.deepEqual(changed(now, now), []);
  assert.equal(bytes(now, next), 10);
  assert.equal(mb(22_400_000), '22 MB');
  assert.equal(mb(2_300_000), '2.3 MB');
});

test('the map pack is the one whose district holds the point', () => {
  const packs = [{ district: '07' }, { district: '15' }];
  assert.equal(packFor(packs, ds, { lat: -38.17, lon: 144.57 }, null)?.district, '07');
  assert.equal(packFor(packs, ds, { lat: -37.56, lon: 143.85 }, null)?.district, '15'); // Ballarat
  assert.equal(packFor(packs, ds, { lat: -34.19, lon: 142.16 }, '15')?.district, '15'); // none holds it: home
  assert.equal(packFor([], ds, { lat: -38.17, lon: 144.57 }, null), null);
});

test('the Sizeup label goes only to Sizeup\'s own two hosts', () => {
  for (const u of ['https://maps.sizeup.au/d07-manifest.json', 'https://live.sizeup.au/closures.json']) assert.deepEqual(labelFor(u), { 'X-Sizeup-App': '1' });
  for (const u of ['https://maps.sizeup.au.example/d07', 'http://maps.sizeup.au/d07', 'https://sizeup.au/', 'https://packs.example/d07', '/d07']) assert.deepEqual(labelFor(u), {});
});
