// Strike team marks, step 3 (N17): when a mark saves in one tap, what tags say, and crowding.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addMark, noteMark, start, type Deployment } from '../src/deployment.ts';
import { COMMON, crowd, direction, fixProblem, fromTruck, markWords, namesToOffer, shortAge, tagLines, TILES } from '../src/marks.ts';
import { viewOf } from '../src/mapView.ts';

const T0 = Date.UTC(2027, 0, 10, 2, 0);
const MIN = 60_000;
const A = { lat: -37.5, lon: 144.6 };
const fix = (age: number, accuracy: number) => ({ point: A, t: T0 - age, accuracy, speed: null, heading: null });

test('a poor or old fix never saves by itself', () => {
  assert.equal(fixProblem(fix(2000, 8), T0), null);
  assert.equal(fixProblem(fix(15_000, 30), T0), null, 'the limits themselves still save');
  assert.match(fixProblem(null, T0)!, /No GPS position yet/);
  assert.match(fixProblem(fix(16_000, 8), T0)!, /16 seconds old/);
  assert.match(fixProblem(fix(1000, 31), T0)!, /only good to 31 m/);
  assert.match(fixProblem(fix(60_000, 200), T0)!, /Place it on the map/);
});

test('tags say the time and a short age, and only the time with the clock gone backwards', () => {
  const was = process.env.TZ;
  try {
    process.env.TZ = 'Australia/Melbourne';
    assert.equal(shortAge(T0, T0 + 20_000), 'now');
    assert.equal(shortAge(T0, T0 + 12 * MIN), '12 min');
    assert.equal(shortAge(T0, T0 + 80 * MIN), '1 h 20');
    assert.equal(shortAge(T0, T0 + 120 * MIN), '2 h');
    assert.equal(shortAge(T0, T0 + 50 * 60 * MIN), '2 days');
    assert.equal(shortAge(T0, T0 - 30 * MIN), null);
    const m = addMark(start(T0), 'front', A, T0, 'placed').after.marks[0];
    assert.deepEqual(tagLines(m, T0 + 12 * MIN), { name: 'Front', time: '13:00, 12 min' });
    assert.deepEqual(tagLines(m, T0 - 30 * MIN), { name: 'Front', time: '13:00' });
  } finally { process.env.TZ = was; }
});

test('a tapped mark says how old it is and that a fire mark will have moved', () => {
  const m = addMark(start(T0), 'front', { lat: -37.494, lon: 144.6 }, T0, 'placed').after.marks[0];
  const fresh = markWords(m, A, T0 + 5 * MIN), old = markWords(m, A, T0 + 11 * MIN);
  assert.equal(fresh.title, 'Fire front');
  assert.ok(fresh.lines[0].startsWith('Placed on the map'));
  assert.ok(!fresh.lines.some((l) => /moved/.test(l)));
  assert.ok(old.lines.includes('Over 10 minutes old. The fire will have moved.'));
  assert.ok(old.lines.includes('650 m north of the truck.'));
  assert.ok(!markWords(m, null, T0).lines.some((l) => /truck/.test(l)), 'no position, no distance');
});

test('distance and direction from the truck, or nothing with no position', () => {
  assert.equal(fromTruck(null, A), null);
  assert.equal(fromTruck(A, A), 'At the truck');
  assert.equal(fromTruck(A, { lat: -37.494, lon: 144.6 }), '650 m north of the truck');
  assert.equal(direction(225), 'south-west');
  assert.equal(direction(-10), 'north');
});

test('crowded tags keep every mark visible, the newest with its words', () => {
  let d: Deployment = start(T0);
  for (let i = 0; i < 5; i++) d = addMark(d, 'hazard', { lat: -37.5 + i * 1e-6, lon: 144.6 }, T0 + i * MIN, 'truck').after;
  const v = viewOf(A, 13, 0), size = { w: 400, h: 700 };
  const all = crowd(d.marks, v, size, T0 + 10 * MIN);
  assert.equal(all.length, 5);
  assert.deepEqual(all.map((t) => t.id), d.marks.map((m) => m.id), 'every mark, in the same order');
  assert.deepEqual(all.filter((t) => t.words).map((t) => t.id), [d.marks[4].id], 'only the newest keeps its words');
  assert.deepEqual(all[4].under, [3, 2, 1, 0].map((i) => d.marks[i].id), 'the ones behind it go in its tag');
  assert.deepEqual(all.map((t) => t.held), [true, true, true, true, false]);
  // Far apart, every tag keeps its words.
  let far: Deployment = start(T0);
  for (let i = 0; i < 4; i++) far = addMark(far, 'gate', { lat: -37.5 + i * 0.01, lon: 144.6 }, T0 + i, 'truck').after;
  assert.ok(crowd(far.marks, v, size, T0).every((t) => t.words && !t.held && !t.under.length));
});

test('N30: a named mark says its own name on its tag and when tapped, and as your mark', () => {
  const m = addMark(start(T0), 'other', A, T0, 'placed', '  Bridge out ').after.marks[0];
  assert.equal(m.name, 'Bridge out');
  assert.equal(tagLines(m, T0).name, 'Bridge out');
  const w = markWords(m, null, T0);
  assert.equal(w.title, 'Bridge out');
  assert.ok(w.lines.includes('Your mark, on this phone only.'));
  assert.equal(TILES.at(-1), 'other');
  assert.equal(new Set(TILES).size, 10);
});

test('N30: names used on this deployment are offered first, once each, and none calls a place safe (D26)', () => {
  let d = start(T0);
  for (const [i, n] of ['Bridge out', 'tree down', 'Bridge out', 'Fuel'].entries()) d = addMark(d, 'other', A, T0 + i, 'placed', n).after;
  assert.deepEqual(namesToOffer(d.marks), ['Fuel', 'Bridge out', 'tree down', 'Powerline down', 'Track blocked', 'Turnaround']);
  assert.deepEqual(namesToOffer([]), [...COMMON]);
  assert.ok(![...COMMON].some((n) => /safe|refuge|escape|way out/i.test(n)));
});

test('N30: a note makes the tag wider, so tags still never overlap', () => {
  const d = noteMark(addMark(start(T0), 'gate', A, T0, 'truck').after, addMark(start(T0), 'gate', A, T0, 'truck').after.marks[0].id, 'Locked')!.after;
  assert.equal(d.marks[0].note, 'Locked');
  assert.equal(crowd(d.marks, viewOf(A, 13, 0), { w: 400, h: 700 }, T0)[0].words, true);
});
