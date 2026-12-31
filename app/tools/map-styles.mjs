// Writes the two offline map styles in assets/map: style.json (night) and style-day.json.
// Both are Protomaps' own colours with the roads and names made easier to read: lighter
// at night, darker by day for bright sun. Both must keep the same layer ids.
//
//   npm install --no-save @protomaps/basemaps@5.7.2 && node tools/map-styles.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import { layers, namedFlavor } from '@protomaps/basemaps';

const dir = new URL('../assets/map/', import.meta.url);

/** A Protomaps flavour with every key that matches a pattern recoloured, later ones winning. */
function flavour(name, patterns, colours) {
  const f = { ...namedFlavor(name) };
  for (const [re, colour] of patterns) for (const k of Object.keys(f)) if (typeof f[k] === 'string' && re.test(k)) f[k] = colour;
  return { ...f, ...colours };
}

// M2 (D21): land lifted from near black to a dark grey, with roads and names brighter, so
// the map reads at a glance but stays easy on the eyes at night. test/mapStyle.test.ts
// measures the contrasts.
const night = flavour('dark', [
  [/^(bridges_)?(other|minor_service)$/, '#777b81'],
  [/^(bridges_)?minor(_a|_b)?$/, '#7f848a'],
  [/^(bridges_)?(link|major)$/, '#a7abb1'],
  [/^(bridges_)?highway$/, '#bfc3c8'],
  [/^tunnel_/, '#45484d'],
  [/_casing/, '#1f2123'],
  [/_halo$/, '#1f2123'],
  [/^(park_a|park_b)$/, '#2b3a2f'],
  [/^(wood_a|wood_b|scrub_a|scrub_b|zoo)$/, '#303733'],
  [/^(hospital|school|industrial|military|pedestrian|aerodrome|glacier)$/, '#35383d'],
  [/^(sand|beach)$/, '#3b3b3d'],
  [/^(runway|pier)$/, '#4a4d52'],
], {
  // Where there is no map the ground is near black, not the blue of the sea, which is drawn as water.
  earth: '#2e3134', background: '#070707', water: '#2f6f8c', buildings: '#383b3f', railway: '#16181b',
  roads_label_minor: '#e4e6e8', roads_label_major: '#eeeeee',
  subplace_label: '#e4e6e8', city_label: '#ffffff', state_label: '#c8cbcf', country_label: '#c8cbcf',
  address_label: '#c8cbcf', ocean_label: '#a9c7d4',
});

const day = flavour('light', [
  [/_casing/, '#a3a09a'],
  [/_label.*_halo$/, '#ffffff'],
  [/^(other|minor_service|minor_a|bridges_other)$/, '#ffffff'],
], {
  background: '#e2dfda',
  buildings: '#c4c1bb',
  water: '#8fd0e8',
  roads_label_minor: '#3c3c3c', roads_label_major: '#262626',
  subplace_label: '#3c3c3c', city_label: '#1c1c1c', state_label: '#4a4a4a', country_label: '#4a4a4a',
  address_label: '#4a4a4a', ocean_label: '#1f5a73',
});

/**
 * Only places that help find a job keep their names: no cafes or shops (N10, step 2).
 * Names without icons. The symbols the map does draw (arrows, route numbers) are in assets/map/sprites, in both sizes.
 */
// Schools, hospitals and colleges come from Vicmap instead, drawn by PlaceLayer.tsx (D80), so none is named twice.
const KEEP = ['park', 'aerodrome', 'station', 'stadium'];
function places(all) {
  const p = all.find((l) => l.id === 'pois');
  p.filter = ['all', ['in', ['get', 'kind'], ['literal', KEEP]], p.filter[2]];
  delete p.layout['icon-image'];
}

/**
 * Names as the map has them. Protomaps' style shows name:en for a name in Latin letters, but
 * these tiles carry only name for nearly every creek, river and road here, so nothing showed.
 */
const NAME = ['coalesce', ['get', 'name:en'], ['get', 'name']];
function names(all) {
  // Street names from zoom 14, where the tiles first hold them (D79).
  all.find((l) => l.id === 'roads_labels_minor').minzoom = 14;
  for (const l of all) {
    const t = l.layout?.['text-field'];
    if (!t || !JSON.stringify(t).includes('"name:en"')) continue;
    l.layout['text-field'] = l.id === 'places_region' ? ['step', ['zoom'], ['coalesce', ['get', 'ref:en'], ['get', 'ref']], 6, NAME] : NAME;
  }
}

const base = JSON.parse(readFileSync(new URL('style.json', dir), 'utf8'));
for (const [file, f] of [['style.json', night], ['style-day.json', day]]) {
  // The app's font folders have no spaces in their names.
  const made = JSON.parse(JSON.stringify(layers('protomaps', f, { lang: 'en' })).replace(/Noto Sans (Regular|Medium|Italic)/g, 'NotoSans$1'));
  places(made);
  names(made);
  // The road number signs are white in both looks, so their numbers are dark in both.
  made.find((l) => l.id === 'roads_shields').paint['text-color'] = '#262626';
  writeFileSync(new URL(file, dir), JSON.stringify({ ...base, layers: made }));
}
