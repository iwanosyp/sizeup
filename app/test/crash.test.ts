// What a crash report can hold (B17, G5). Made-up errors only.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { browserOf, clean, framesOf, hourOf, MOST_FRAMES } from '../src/crash.ts';

const good = { app: '0.4.0', build: 'android', device: 'Pixel 8', os: '16', at: '2027-01-05T03', kind: 'app', name: 'TypeError', frames: ['JobMap:1:23456'] };

test('a stack gives code names and positions, from Hermes, Chrome and Safari', () => {
  assert.deepEqual(framesOf({ message: 'x', stack: 'TypeError: x\n    at JobMap (address at index.android.bundle:1:23456)\n    at anonymous (address at index.android.bundle:1:9)\n    at forEach (native)' }), ['JobMap:1:23456', 'anonymous:1:9']);
  assert.deepEqual(framesOf({ message: 'x', stack: 'TypeError: x\n    at Dt.go (https://app.sizeup.au/_expo/static/js/web/index-ab.js:12:34)\n    at https://app.sizeup.au/_expo/static/js/web/index-ab.js:5:6' }), ['Dt.go:12:34', 'anonymous:5:6']);
  assert.deepEqual(framesOf({ message: 'x', stack: 'draw@https://app.sizeup.au/index-ab.js:12:34\n@https://app.sizeup.au/index-ab.js:5:6\n[native code]' }), ['draw:12:34', 'anonymous:5:6']);
  assert.deepEqual(framesOf({ message: 'x', stack: 'Error: x\n    at x (x.js:1:2)' }), ['x:1:2']);
  assert.equal(framesOf({ stack: 'at a (b.js:1:2)\n'.repeat(99) }).length, MOST_FRAMES);
  assert.deepEqual(framesOf({}), []);
});

test('the error\'s own words never get in, even over several lines or shaped like a place in the code', () => {
  const message = 'No match: 12 Made Up Street\n    at Drysdale (page.js:144:37)\nG&S1 made-up page 10:30:20';
  assert.deepEqual(framesOf({ message, stack: `Error: ${message}\n    at find (index.android.bundle:1:2)` }), ['find:1:2']);
});

test('clean keeps only what is allowed', () => {
  assert.deepEqual(clean(good), good);
  const got = clean({ ...good, message: '12 Made Up Street', job: { lat: -38.17 }, name: 'at 12 Made Up Street', device: 'x\ny', os: '<b>', frames: ['12 Made Up Street', '-38.17,144.57', 'ok:1:2', 7] });
  assert.deepEqual(got, { ...good, name: 'Error', device: 'unknown', os: 'unknown', frames: ['ok:1:2'] });
  for (const bad of [null, 'x', [], { ...good, app: '1' }, { ...good, at: '2027-01-05T03:20' }, { ...good, build: 'other' }, { ...good, kind: 'x' }]) assert.equal(clean(bad), null);
});

test('Android and iPhone places in the code come through', () => {
  const frames = ['org.maplibre.reactnative.components.layer.style.MLRNStyleFactory.setIconPadding MLRNStyleFactory.kt:1610', 'a.b$c.<init> -:0', 'Sizeup:123456', 'Sizeup.-_MLRNStyle_setIconPadding__:312'];
  assert.deepEqual(clean({ ...good, frames })!.frames, frames);
  assert.deepEqual(clean({ ...good, build: 'ios', kind: 'ios', device: 'iPhone17,2', os: '26.1', name: 'Signal11' })!.device, 'iPhone17,2');
});

test('only the hour, and the browser by name', () => {
  assert.equal(hourOf(Date.UTC(2027, 0, 5, 3, 59, 59)), '2027-01-05T03');
  assert.deepEqual(browserOf('Mozilla/5.0 (iPhone; CPU iPhone OS 26_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.1 Mobile/15E148 Safari/604.1'), { device: 'Safari on iPhone', os: '26' });
  assert.deepEqual(browserOf('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36'), { device: 'Chrome on a computer', os: '143' });
  assert.equal(browserOf('odd').device, 'Another browser on a computer');
});
