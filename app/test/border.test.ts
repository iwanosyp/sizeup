import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { borderNear, borderWords, nearBorder, overBorder } from '../src/border.ts';

const ds = JSON.parse(readFileSync(join(import.meta.dirname, '../assets/districts.json'), 'utf8')).districts;
const at = (lat: number, lon: number) => nearBorder(ds, { lat, lon });

test('data points plan, step 4: towns near the NSW and SA lines are near the border', () => {
  assert.equal(at(-34.19, 142.16), 'NSW'); // Mildura
  assert.equal(at(-36.13, 144.75), 'NSW'); // Echuca
  assert.equal(at(-36.12, 146.89), 'NSW'); // Wodonga
  assert.equal(at(-37.56, 149.75), 'NSW'); // Mallacoota, by the line to Cape Howe
  assert.equal(at(-38.05, 141.01), 'SA'); // Nelson
  assert.equal(at(-36.97, 141.08), 'SA'); // Apsley
});

test('the coast, Melbourne\'s own area and towns well inside are not', () => {
  for (const [lat, lon] of [[-37.81, 144.96], [-37.6, 144.94], [-37.5, 145.0], [-38.34, 141.6], [-37.88, 147.98], [-38.61, 145.59], [-37.58, 141.4], [-36.76, 144.28], [-37.95, 143.34]]) {
    assert.equal(at(lat, lon), null, `${lat}, ${lon}`);
  }
});

test('a route that runs near the line counts, though the job is well inside', () => {
  const job = { lat: -36.76, lon: 144.28 }; // Bendigo
  assert.equal(borderNear(ds, job), null);
  assert.equal(borderNear(ds, job, [{ lat: -36.5, lon: 144.5 }, { lat: -36.13, lon: 144.75 }]), 'NSW');
  assert.match(borderWords('NSW'), /^Near the NSW border\. Sizeup reads Victoria's incident and warning feeds only/);
});

test('a closed row near the border says what may be missing, after what it already says', () => {
  const l = { big: 'No incidents within 5 km', small: 'No hotspots within 5 km' };
  assert.deepEqual(overBorder(l, 'Incidents', true), { ...l, small: 'No hotspots within 5 km · Incidents over the border may be missing' });
  assert.equal(overBorder({ small: 'There can be a fire.' }, 'Warnings', true).small, 'There can be a fire · Warnings over the border may be missing');
  assert.equal(overBorder({ small: null }, 'Closures', true).small, 'Closures over the border may be missing');
  assert.equal(overBorder(l, 'Incidents', false), l);
});

test('warnings are counted out to 30 km, so the border is looked for that far', () => {
  const p = { lat: -36.36, lon: 144.7 }; // Rochester, about 25 km south of the Murray
  assert.equal(nearBorder(ds, p), null);
  assert.equal(nearBorder(ds, p, 30_000), 'NSW');
});
