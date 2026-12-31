import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { labelSpot } from '../src/labelSpot.ts';
import { type District, outlineRings, short } from '../src/packs.ts';

test('a square with a busy coast down one side still has its number in the middle', () => {
  const coast = Array.from({ length: 200 }, (_, i) => [1 + (i % 2) * 0.01, i / 200]);
  const { at } = labelSpot([[[0, 0], ...coast, [1, 1], [0, 1]]], 1, 0.1);
  assert.ok(Math.abs(at[0] - 0.5) < 0.03 && Math.abs(at[1] - 0.5) < 0.03, String(at));
});

test('a U whose middle is outside it has its number on the ground', () => {
  const { at, room } = labelSpot([[[0, 0], [3, 0], [3, 3], [2, 3], [2, 1], [1, 1], [1, 3], [0, 3]]], 1, 0.4);
  assert.ok(at[1] < 1 || at[0] < 1 || at[0] > 2, String(at));
  assert.ok(room >= 0.4);
});

test('every district has room for its number on a narrow phone, and no two numbers touch', () => {
  const ds: District[] = JSON.parse(readFileSync(new URL('../assets/districts.json', import.meta.url), 'utf8')).districts;
  const x0 = Math.min(...ds.map((d) => d.bounds[0])), W = (Math.max(...ds.map((d) => d.bounds[2])) - x0) * 0.8;
  const px = 300, all = ds.map((d) => {
    const wide = short(d.id).length > 1 ? 1.5 : 0.8;
    const { at, room } = labelSpot(outlineRings(d.outline).map((r) => r.map(([x, y]) => [((x - x0) * 0.8) / W, -y / W])), wide, 11 / px);
    const size = Math.max(10, Math.min(14, room * px * 1.7));
    assert.ok(room * px > 3.4, // half the height of a figure at the smallest size, 10
      `District ${d.id}: ${(room * px).toFixed(1)}`);
    return { id: d.id, x: at[0] * px, y: at[1] * px, w: size * 0.6 * short(d.id).length, h: size * 0.75 };
  });
  for (const a of all) for (const b of all) if (a.id < b.id) {
    assert.ok(Math.abs(a.x - b.x) > (a.w + b.w) / 2 || Math.abs(a.y - b.y) > (a.h + b.h) / 2, `${a.id} and ${b.id} touch`);
  }
});
