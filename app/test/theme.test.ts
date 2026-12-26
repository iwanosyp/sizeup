// Night and day (docs/style-guide.html): which one shows, and that text can be read in both.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { modeFor, palettes, themed } from '../src/theme.ts';

const lum = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a: string, b: string) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };

test('night unless day is chosen, or the phone is light and is being followed', () => {
  assert.equal(modeFor('night', 'light'), 'night');
  assert.equal(modeFor('day', 'dark'), 'day');
  assert.equal(modeFor('phone', 'light'), 'day');
  assert.equal(modeFor('phone', 'dark'), 'night');
  assert.equal(modeFor('phone', null), 'night');
  assert.equal(modeFor(undefined as never, 'light'), 'night');
});

test('text and markers stand out from what is behind them in both looks', () => {
  for (const c of Object.values(palettes)) {
    assert.ok(contrast(c.ink, c.page) >= 7);
    assert.ok(contrast(c.quiet, c.page) >= 7);
    assert.ok(contrast(c.white, c.azure) >= 4.5);
    assert.ok(contrast(c.white, c.magenta) >= 4.5);
    assert.ok(contrast(c.black, c.turquoise) >= 7);
    assert.ok(contrast(c.magenta, c.page) >= 3);
    assert.ok(contrast(c.azure, c.page) >= 3);
  }
});

test('styles are made once for each look', () => {
  let n = 0;
  const s = themed((c) => ({ n: ++n, page: c.page }));
  assert.equal(s('night'), s('night'));
  assert.notEqual(s('day').page, s('night').page);
  assert.equal(n, 2);
});
