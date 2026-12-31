/// <reference types="node" />
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { bytes, changed, checkManifest, type District, districtOf, FORMAT, labelFor, type Manifest, mb, OLDEST, packFor, holderFor, districtNear, neighbours, packSummary, label, labels, nameAreas, short } from '../src/packs.ts';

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
  assert.match(checkManifest(man(), '08')!, /^Couldn't read the list of maps/);
  assert.match(checkManifest({ ...man(), files: { 'basemap.pmtiles': f('a') } } as never, '07')!, /^Couldn't read the list of maps/);
  assert.match(checkManifest(man({ files: { ...man().files, 'basemap.pmtiles': { ...f('a'), path: '../../etc' } } }), '07')!, /^Couldn't read the list of maps/);
  assert.match(checkManifest(null, '07')!, /^Couldn't read the list of maps/);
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

test('water and roads come only from the pack that holds the place, and with none there is none (R1, D119)', () => {
  const d02 = { district: '02' }, d07 = { district: '07' };
  const bendigo = { lat: -36.757, lon: 144.279 }, drysdale = { lat: -38.17, lon: 144.57 }, lorne = { lat: -38.54, lon: 143.97 };
  assert.equal(holderFor([d07], ds, bendigo), null); // another district's pack never answers for it
  assert.equal(holderFor([d02], ds, drysdale), null); // District 7 with only District 2 downloaded
  assert.equal(holderFor([], ds, lorne), null); // nothing downloaded: the app carries no district
  assert.equal(holderFor([d02, d07], ds, drysdale), d07); // its own pack once downloaded
  assert.equal(holderFor([d07], ds, { lat: -33.87, lon: 151.21 }), null); // Sydney
});

test('a place just off a district, on a jetty or the coast, counts as in it', () => {
  assert.equal(districtNear(ds, { lat: -38.17, lon: 144.57 }), '07');
  const pier = { lat: -38.142, lon: 144.361 }; // Geelong waterfront
  assert.equal(districtNear(ds, pier), '07');
  assert.equal(districtNear(ds, { lat: -38.7, lon: 144.3 }), null); // well out in Bass Strait
});

test('the Sizeup label goes only to Sizeup\'s own two hosts', () => {
  for (const u of ['https://maps.sizeup.au/d07-manifest.json', 'https://live.sizeup.au/closures.json']) assert.deepEqual(labelFor(u), { 'X-Sizeup-App': '1' });
  for (const u of ['https://maps.sizeup.au.example/d07', 'http://maps.sizeup.au/d07', 'https://sizeup.au/', 'https://packs.example/d07', '/d07']) assert.deepEqual(labelFor(u), {});
});

test('neighbours: the districts touching one, both ways, for Around my area (F22)', () => {
  assert.deepEqual(neighbours(ds, '07'), ['06', '14', '15']);
  assert.deepEqual(neighbours(ds, '11'), ['10', '24']);
  for (const d of ds) for (const n of neighbours(ds, d.id)) assert.ok(neighbours(ds, n).includes(d.id), `${d.id} and ${n}`);
  assert.deepEqual(neighbours(ds, '99'), []);
});

test('F34: the menu says how many districts are on the phone and from when, not each one', () => {
  assert.equal(packSummary([]), null);
  assert.equal(packSummary([{ district: '07', built: '2026-12-26' }]), 'District 7 on this phone, from 2026-12-26');
  assert.equal(packSummary(['02', '04', '07'].map((district) => ({ district, built: '2026-12-26' }))), '3 districts on this phone, from 2026-12-26');
  assert.equal(packSummary([{ district: '02', built: '2026-12-19' }, { district: '04', built: '2026-12-26' }]), '2 districts on this phone, from 2026-12-19 to 2026-12-26');
});

test('areas: a CFA district is its number, any other the name it carries, never "District NaN"', () => {
  assert.equal(label('07'), 'District 7');
  assert.equal(short('07'), '7');
  assert.equal(labels(['07']), 'District 7');
  assert.equal(labels(['07', '14']), 'Districts 7 and 14');
  assert.equal(labels(['06', '07', '14']), 'Districts 6, 7 and 14');
  assert.equal(label('zz-made-up'), 'zz-made-up'); // no name yet: its id, not a wrong number
  nameAreas([{ id: 'zz-made-up', name: 'Made Up Coast', bounds: [0, 0, 0, 0], outline: { type: 'Polygon', coordinates: [] } }]);
  assert.equal(label('zz-made-up'), 'Made Up Coast');
  assert.equal(short('zz-made-up'), 'Made Up Coast');
  assert.equal(labels(['07', '14', 'zz-made-up']), 'District 7, District 14 and Made Up Coast');
  assert.equal(packSummary([{ district: 'zz-made-up', built: '2026-12-29' }]), 'Made Up Coast on this phone, from 2026-12-29');
  for (const d of ds) assert.equal(label(d.id), `District ${Number(d.id)}`);
});

test('no screen makes its own area name from the id: they go through label, short and labels', () => {
  const src = new URL('../src/', import.meta.url);
  const own = readdirSync(src, { recursive: true, encoding: 'utf8' }).filter((f) => /\.tsx?$/.test(f) && f !== 'packs.ts')
    .filter((f) => /District \$\{Number|Number\([\w.]*district\)/.test(readFileSync(new URL(f, src), 'utf8')));
  assert.deepEqual(own, []);
});
