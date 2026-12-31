// Satellite (N26, D85 to D89): the photo's place in the map, its words, and the same on every map.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { changed, checkManifest, filesIn, FILES, type Manifest } from '../src/packs.ts';
import { NO_PHOTO, NO_SIGNAL, photoOf, photoPlace, photoWords, SHARP_TOP, TOLD, UNDER_ROADS, WIDE_TOP, withPhoto } from '../src/satellite.ts';
import { topoLayers } from '../src/topo.ts';

const read = (f: string) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
const photo = { wide: 'pmtiles://file:///w', sharp: 'https://maps.sizeup.au/s/{z}/{x}/{y}.webp' };

test('the photo sits over the ground, water and buildings, and under every road, name and contour, night and day', () => {
  for (const f of ['style.json', 'style-day.json']) {
    const raw = JSON.parse(read(`assets/map/${f}`)) as { layers: { id: string; type: string }[] };
    const ids = photoPlace(raw).layers.map((l) => l.id), at = (id: string) => ids.indexOf(id);
    assert.equal(at(SHARP_TOP), at(WIDE_TOP) + 1, 'sharp over wide, whichever is added last');
    assert.equal(at(UNDER_ROADS), at(SHARP_TOP) + 1);
    for (const l of raw.layers) {
      const ground = l.id === 'buildings' || raw.layers.indexOf(l) < raw.layers.findIndex((x) => x.id === UNDER_ROADS);
      assert.equal(at(l.id) < at(WIDE_TOP), ground, l.id);
    }
    // Nothing lost or added but the two empty holders.
    assert.deepEqual(ids.filter((i) => i !== WIDE_TOP && i !== SHARP_TOP).sort(), raw.layers.map((l) => l.id).sort());
    for (const l of topoLayers('night')) assert.ok(at((l as { beforeId: string }).beforeId) > at(SHARP_TOP), l.id);
  }
});

test('every screen with a map has the photo layer, straight after the camera or topo, and the credit that speaks for it', () => {
  const maps = readdirSync(new URL('../src/', import.meta.url)).filter((f) => f.endsWith('.tsx') && /<Map [^>]*mapStyle=/s.test(read(`src/${f}`)));
  assert.deepEqual(maps.sort(), ['DeploymentMap.tsx', 'Directions.tsx', 'GridScreen.tsx', 'JobMap.tsx', 'PastMap.tsx', 'PlaceMark.tsx', 'PlacePoint.tsx', 'ShowMe.tsx']);
  for (const f of maps) {
    const s = read(`src/${f}`);
    assert.equal(s.match(/<SatelliteLayer style=\{style\} \/>/g)?.length, 1, f);
    assert.match(s, /<MapCredit map=\{style\}/, f);
    assert.ok(s.indexOf('<SatelliteLayer') < s.indexOf('<PlaceLayer'), f);
  }
});

test('its words: none when off; no photo, the first-time line, then only no signal', () => {
  const w = { on: true, told: true, photo, online: true };
  assert.equal(photoWords(w), null);
  assert.equal(photoWords({ ...w, on: false, photo: null, online: false }), null);
  assert.equal(photoWords({ ...w, online: false }), NO_SIGNAL);
  assert.equal(photoWords({ ...w, told: false }), TOLD);
  assert.equal(photoWords({ ...w, photo: null, told: false }), NO_PHOTO);
});

test('the photo goes with the style', () => {
  assert.equal(photoOf({ layers: [] }), null);
  assert.equal(photoOf(null), null);
  assert.deepEqual(photoOf(withPhoto({ layers: [] }, photo)), photo);
});

test('a pack may have the photo or not; a broken one is refused', () => {
  const e = (c: string) => ({ size: 5, sha256: c.repeat(64), path: 'x' });
  const m = { format: 6, district: '07', version: 'v', built: '2026-12-30', bounds: [0, 0, 1, 1], files: Object.fromEntries(FILES.map((f) => [f, e('a')])), sources: {} } as unknown as Manifest;
  const more = { ...m, files: { ...m.files, 'aerial.pmtiles': e('b') }, sharp: 'aerial/2026' };
  assert.equal(checkManifest(m, '07'), null);
  assert.equal(checkManifest(more, '07'), null);
  assert.deepEqual(filesIn(m), [...FILES]);
  assert.deepEqual(changed(m, more), ['aerial.pmtiles']);
  assert.deepEqual(changed(more, m), []);
  for (const sharp of ['https://elsewhere/x', '../x', '/x', 'x/', '']) assert.match(checkManifest({ ...more, sharp }, '07')!, /^Couldn't read the list of maps/);
  assert.match(checkManifest({ ...more, files: { ...more.files, 'aerial.pmtiles': { ...e('b'), sha256: '' } } }, '07')!, /^Couldn't read the list of maps/);
});
