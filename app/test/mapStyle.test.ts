// The night map (D21, M2): lighter than before, and every thing on it still stands out.
// Contrast as WCAG measures it: 3 to 1 for shapes, 4.5 to 1 for words.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { palettes } from '../src/theme.ts';

const colours = palettes.night;

const read = (f: string) => JSON.parse(readFileSync(new URL(`../assets/map/${f}`, import.meta.url), 'utf8')) as { layers: { id: string; paint?: Record<string, unknown> }[] };
const night = read('style.json'), day = read('style-day.json');

const lum = (h: string) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const ratio = (a: string, b: string) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
/** A layer's colour: the plain one, or the last in a zoom ramp. */
function colour(id: string, key: string): string {
  const v = night.layers.find((l) => l.id === id)?.paint?.[key];
  const flat = JSON.stringify(v).match(/#[0-9a-fA-F]{6}/g);
  assert.ok(flat, `${id} ${key}`);
  return flat.at(-1)!;
}

const land = colour('earth', 'fill-color');

test('the land is a dark grey now, not near black', () => {
  assert.ok(lum(land) > lum('#1f1f1f') * 1.5);
  assert.ok(ratio(land, colours.black) < 2, 'still a night map: close to the page');
});

test('roads stand out from the land, and keep their order: highway, major, minor', () => {
  const [minor, major, highway] = ['roads_minor', 'roads_major', 'roads_highway'].map((id) => colour(id, 'line-color'));
  for (const [id, c] of [['minor', minor], ['service', colour('roads_minor_service', 'line-color')], ['major', major], ['highway', highway]]) {
    assert.ok(ratio(c, land) >= 3, `${id} ${ratio(c, land).toFixed(2)}`);
  }
  assert.ok(lum(highway) > lum(major) && lum(major) > lum(minor));
});

test('road names and addresses read against their halo', () => {
  for (const id of ['roads_labels_minor', 'roads_labels_major', 'address_label']) {
    const c = colour(id, 'text-color'), h = colour(id, 'text-halo-color');
    assert.ok(ratio(c, h) >= 4.5, `${id} ${ratio(c, h).toFixed(2)}`);
  }
});

test('what Sizeup draws on top stands out from the land: wind streaks, hydrants, the route edge, the hotspot edge, the first-point ring', () => {
  for (const [what, c] of [['streaks', colours.white], ['hydrants', colours.turquoise], ['route edge', colours.white], ['hotspot edge at night', colours.white], ['the ring where a point was first put', colours.quiet]] as const) {
    assert.ok(ratio(c, land) >= 3, `${what} ${ratio(c, land).toFixed(2)}`);
  }
});

test('night and day have the same layers, in the same order', () => {
  assert.deepEqual(night.layers.map((l) => l.id), day.layers.map((l) => l.id));
});

test('no map is not drawn as sea, and the road number signs, which are white, have dark numbers', () => {
  assert.notEqual(colour('background', 'background-color'), colour('water', 'fill-color'));
  for (const st of [night, day]) assert.ok(ratio(st.layers.find((l) => l.id === 'roads_shields')!.paint!['text-color'] as string, '#ffffff') > 4.5);
});

test('creeks, rivers and roads are named from name when the map has no English name tag', () => {
  for (const st of [night, day]) for (const id of ['water_waterway_label', 'roads_labels_minor', 'roads_labels_major', 'places_locality']) {
    const l = st.layers.find((x) => x.id === id) as unknown as { layout: Record<string, unknown> };
    assert.deepEqual(l.layout['text-field'], ['coalesce', ['get', 'name:en'], ['get', 'name']], id);
  }
});

test('D79, D80: street names from zoom 14, and schools and hospitals named by Vicmap, not twice', () => {
  for (const s of [night, day]) {
    const l = s.layers as unknown as { id: string; minzoom?: number; filter?: unknown }[];
    assert.equal(l.find((x) => x.id === 'roads_labels_minor')!.minzoom, 14);
    const kinds = JSON.stringify(l.find((x) => x.id === 'pois')!.filter);
    for (const k of ['school', 'hospital', 'university', 'college']) assert.ok(!kinds.includes(`"${k}"`), k);
    assert.ok(kinds.includes('"park"'));
  }
});

test('the map symbols come in both sizes: a sharp screen asks for @2x, and without it draws no one-way arrows or route numbers', () => {
  const at = (f: string) => readFileSync(new URL(`../assets/map/sprites/${f}`, import.meta.url));
  const one = JSON.parse(at('light.json').toString()), two = JSON.parse(at('light@2x.json').toString());
  assert.deepEqual(Object.keys(two).sort(), Object.keys(one).sort());
  for (const k of ['arrow', 'townspot', ...[1, 2, 3, 4, 5].map((n) => `generic_shield-${n}char`)]) assert.equal(two[k]?.pixelRatio, 2, k);
  // A PNG keeps its width and height at bytes 16 and 20.
  const big = at('light@2x.png'), small = at('light.png');
  for (const b of [16, 20]) assert.equal(big.readUInt32BE(b), 2 * small.readUInt32BE(b));
});
