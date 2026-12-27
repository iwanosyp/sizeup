/// <reference types="node" />
// The address list as the crew types (docs/directions-first.md, Address). Made-up roads.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { numberOn, type Addr } from '../src/address.ts';
import { suggestPacks } from '../src/addressSearch.ts';
import { enough, entry, fit, PART, readTyped, TYPO, WHOLE, WRONG_TYPE } from '../src/typeahead.ts';
import { makePack } from './ui/pack.ts';

const road = (name: string, type: string, loc: string, sfx = '') => entry({ name, type, sfx, loc });
const w = (s: string) => readTyped(s).sides[0];
const list = async (text: string, area: string | null = null) =>
  (await suggestPacks([{ district: null, pack: await makePack() }], text, area)).map((r) => `${r.kind}: ${r.street}, ${r.suburb}`);

test('reads units, numbers, corners, VIC and postcodes', () => {
  assert.deepEqual(readTyped('3/12a High St'), { unit: '3', n1: 12, n2: null, sfx: 'A', sides: [['HIGH', 'ST']] });
  assert.equal(readTyped('Unit 3, 12 High St').unit, '3');
  assert.equal(readTyped('Unit 3, 12 High St').n1, 12);
  assert.deepEqual(w('high st, drysdale VIC 3222'), ['HIGH', 'ST', 'DRYSDALE']);
  for (const t of ['cnr High St & Smith St', 'high st / smith st', 'High St and Smith St']) assert.deepEqual(readTyped(t).sides, [['HIGH', 'ST'], ['SMITH', 'ST']]);
  // SAS puts the cross streets after the address: the address is what counts.
  assert.deepEqual(readTyped('12 HIGH ST /SMITH ST //JETTY RD').sides, [['HIGH', 'ST']]);
});

test('starts at two letters', () => {
  assert.equal(enough(w('h')), false);
  assert.equal(enough(w('12 h')), false);
  assert.equal(enough(w('12')), false);
  assert.equal(enough(w('hi')), true);
});

test('fits part of a name, a short or missing type, and part of a suburb', () => {
  const e = road('HIGH', 'STREET', 'ST LEONARDS');
  assert.equal(fit(w('hig'), e), PART);
  for (const t of ['high', 'high s', 'high st', 'high street', 'high st st leo', 'high st leonards', 'high saint leonards']) assert.equal(fit(w(t), e), WHOLE, t);
  assert.equal(fit(w('high rd'), e), WRONG_TYPE);
  assert.equal(fit(w('high st drysdale'), e), null);
  assert.equal(fit(w('hihg st'), e), null);
  assert.equal(fit(w('hihg st'), e, true), TYPO);
  assert.equal(fit(w('mt duneed'), road('MOUNT DUNEED', 'ROAD', 'X')), WHOLE);
  assert.equal(fit(w('esplanade'), road('THE ESPLANADE', '', 'X')), WHOLE);
  assert.equal(fit(w('portarlington rd'), road('GEELONG-PORTARLINGTON', 'ROAD', 'X')), PART);
});

test('every suburb with the street has its own row, nearest the area first', async () => {
  assert.deepEqual(await list('12 high', 'NEWCOMB'), ['address: 12 HIGH STREET, NEWCOMB', 'address: 12 HIGH STREET, LEOPOLD', 'address: 12 HIGH STREET, DRYSDALE']);
  assert.deepEqual(await list('12 high st leo'), ['address: 12 HIGH STREET, LEOPOLD']);
});

test('exact numbers come before estimates, and a number that does not fit is a road only', async () => {
  assert.deepEqual(await list('5 smith st'), ['address: 5 SMITH STREET, DRYSDALE']);
  assert.deepEqual(await list('7 smith st'), ['check: 7 SMITH STREET, DRYSDALE']);
  assert.deepEqual(await list('9000 smith st'), ['road: SMITH STREET, DRYSDALE']);
});

test('a row gives its own point', async () => {
  const rows = await suggestPacks([{ district: null, pack: await makePack(), source: 'Test' }], '12 high st', null);
  const m = await rows.find((r) => r.suburb === 'LEOPOLD')!.match();
  assert.deepEqual([m.level, m.label, m.point, m.others, m.source], ['address', '12 HIGH STREET, LEOPOLD', { lon: 144.471, lat: -38.1912 }, [], 'Test']);
});

test('page text in the field is read, but never as an exact address', async () => {
  assert.deepEqual(await list('STRUCTURE FIRE 12 HIGH ST LEOPOLD'), ['check: 12 HIGH STREET, LEOPOLD']);
});

test('nothing that fits gives no rows', async () => {
  assert.deepEqual(await list('8 nowhere lane'), []);
  assert.deepEqual(await list('grass fire'), []);
});

const at = (n1: number, east = 0, more: Partial<Addr> = {}): Addr => ({ n1, n2: 0, sfx: '', unit: '', rural: false, id: '', p: { lon: 144.5 + east / 87500, lat: -38.2 }, ...more });
const q = (n1: number, sfx = '', unit = '') => ({ n1, n2: null, sfx, unit });

test('a number inside a range is only on its own side of the road', () => {
  const l = [at(10, 0, { n2: 14 })];
  assert.equal(numberOn(l, q(12))?.sure, true);
  assert.equal(numberOn(l, q(11)), null);
  assert.equal(numberOn([at(10, 0, { n2: 13 })], q(11))?.sure, true); // a range that takes in both sides
});

test('the same number in two places on a road is never sure', () => {
  const hit = numberOn([at(465), at(465, 1700)], q(465))!;
  assert.equal(hit.sure, false);
  assert.match(hit.how, /1\.7 km apart/);
  assert.equal(numberOn([at(465), at(465, 40)], q(465))?.sure, true);
});

test('12A is not 12, and a missing unit says so', () => {
  assert.equal(numberOn([at(12)], q(12, 'A')), null);
  assert.match(numberOn([at(12)], q(12, '', '3'))!.how, /Unit 3 is not in the data/);
});

test('a corner is where the two roads meet, and one that is not there is not found', async () => {
  const all = [{ district: null, pack: await makePack() }];
  const [r, ...more] = await suggestPacks(all, 'cnr tower rd & high st', null);
  assert.equal(more.length, 0);
  assert.deepEqual([r.kind, r.street, r.suburb], ['corner', 'TOWER ROAD and HIGH STREET', 'NEWCOMB']);
  const m = await r.match();
  assert.equal(m.level, 'cross street');
  assert.ok(Math.abs(m.point!.lon - 144.39) < 1e-6 && Math.abs(m.point!.lat + 38.171) < 1e-6);
  for (const t of ['high st & smith st', 'high st drysdale & smith st drysdale']) assert.deepEqual(await suggestPacks(all, t, null), [], t);
});

test('a big site says how far its units are, and a unit missing from it is not sure', () => {
  const l = [at(101), at(101, 900, { unit: '7' })];
  assert.match(numberOn(l, q(101))!.how, /big site: units are up to 900 m/i);
  assert.equal(numberOn(l, q(101))!.sure, true);
  assert.deepEqual([numberOn(l, q(101, '', '7'))!.sure, numberOn(l, q(101, '', '7'))!.p], [true, l[1].p]);
  assert.equal(numberOn(l, q(101, '', '8'))!.sure, false);
});

test('a map book reference is never offered as a road', async () => {
  for (const t of ['VICROADS 455 D3', 'M 228 C5', 'SVC 6432 B7', 'Melway map 228 C5']) assert.deepEqual(await list(t), [], t);
  assert.ok((await list('12 high st')).length > 0);
  assert.deepEqual(await list('12 high st M 228 C5'), await list('12 high st')); // the address beside one still counts
});
