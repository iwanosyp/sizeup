// Topo (D36): its lines read on both maps, sit where they should, and are not the roads' grey.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import type { Mode } from '../src/theme.ts';
import { colours, topoLayers } from '../src/topo.ts';

const file = { night: 'style.json', day: 'style-day.json' };
const style = (m: Mode) => JSON.parse(readFileSync(new URL(`../assets/map/${file[m]}`, import.meta.url), 'utf8')) as { layers: { id: string; paint?: Record<string, unknown> }[] };
const rgb = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const lum = (h: string) => { const [r, g, b] = rgb(h).map((v) => v / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
const ratio = (a: string, b: string) => { const [x, y] = [lum(a), lum(b)]; return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
const land = (m: Mode) => JSON.stringify(style(m).layers.find((l) => l.id === 'earth')!.paint).match(/#[0-9a-f]{6}/i)![0];

for (const m of ['night', 'day'] as const) {
  test(`${m}: the 50 m lines and every word stand out, the lines between are fainter`, () => {
    const k = colours[m];
    assert.ok(ratio(k.major, land(m)) >= 4.5 && ratio(k.ink, land(m)) >= 4.5);
    assert.ok(ratio(k.major, k.halo) >= 4.5 && ratio(k.ink, k.halo) >= 4.5);
    assert.ok(ratio(k.minor, land(m)) >= 2 && ratio(k.minor, land(m)) < ratio(k.major, land(m)));
  });

  test(`${m}: contours are green, never a grey that could be a road`, () => {
    for (const c of [colours[m].minor, colours[m].major]) { const [r, g, b] = rgb(c); assert.ok(g - r >= 20 && g > b, c); }
  });

  test(`${m}: contours under the roads, tracks and words over them, each beside a layer the map has`, () => {
    const ids = style(m).layers.map((l) => l.id), roads = ids.indexOf('roads_minor');
    for (const l of topoLayers(m)) {
      const at = ids.indexOf(l.beforeId);
      assert.ok(at >= 0, l.beforeId);
      assert.equal(at < roads, /^topo-(fine|minor|major)$/.test(l.id), l.id);
    }
  });
}

test('zoomed out only the 50 m contours show, so the roads still read', () => {
  const from = (id: string) => (topoLayers('night').find((l) => l.id === id) as { minzoom?: number }).minzoom ?? 0;
  assert.equal(from('topo-major'), 0);
  assert.equal(from('topo-minor'), 14);
  assert.ok(from('topo-fine') > from('topo-minor'));
});

test('solid lines only: no shading, no see-through', () => {
  for (const l of topoLayers('day')) { assert.ok(l.type === 'line' || l.type === 'symbol'); assert.doesNotMatch(JSON.stringify(l.paint), /opacity|rgba/); }
});
