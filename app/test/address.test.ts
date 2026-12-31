/// <reference types="node" />
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { AddressPack, decodeLine } from '../src/addressPack.ts';

// A tiny made-up pack in the same format as spikes/s10-locating/build_pack.py.
function line(pts: [number, number][]): Uint8Array {
  const b = new Uint8Array(pts.length * 8), v = new DataView(b.buffer);
  let px = 0, py = 0;
  pts.forEach(([lon, lat], i) => {
    const x = Math.round(lon * 1e6), y = Math.round(lat * 1e6);
    v.setInt32(i * 8, x - px, true); v.setInt32(i * 8 + 4, y - py, true); px = x; py = y;
  });
  return b;
}

function tinyPack() {
  const db = new DatabaseSync(':memory:');
  db.exec(`CREATE TABLE locality (id INTEGER PRIMARY KEY, name TEXT, lon INTEGER, lat INTEGER);
    CREATE TABLE road (id INTEGER PRIMARY KEY, name TEXT, type TEXT, sfx TEXT, locality INTEGER);
    CREATE TABLE address (road INTEGER, n1 INTEGER, n2 INTEGER, sfx TEXT, unit TEXT, rural INTEGER, lon INTEGER, lat INTEGER);
    CREATE TABLE road_line (road INTEGER, line BLOB);`);
  db.prepare('INSERT INTO locality VALUES (?, ?, ?, ?)').run(1, 'WALLINGTON', 144500000, -38200000);
  db.prepare('INSERT INTO locality VALUES (?, ?, ?, ?)').run(2, 'NEWTOWN (GEELONG)', 144330000, -38150000);
  const road = db.prepare('INSERT INTO road VALUES (?, ?, ?, ?, ?)');
  road.run(1, 'BANKS', 'ROAD', '', 1);   // runs east from 144.50
  road.run(2, 'WATTLE', 'COURT', '', 1); // crosses Banks Rd at 144.51
  road.run(3, 'BANKS', 'ROAD', '', 2);   // a second Banks Rd, in another place
  const addr = db.prepare('INSERT INTO address VALUES (?, ?, ?, ?, ?, ?, ?, ?)');
  addr.run(1, 100, 0, null, null, 1, 144511000, -38200100); // 100 x 10 m = 1 km along
  addr.run(1, 300, 0, null, null, 1, 144533000, -38200100);
  addr.run(3, 5, 0, null, null, 0, 144330000, -38150000);
  const rl = db.prepare('INSERT INTO road_line VALUES (?, ?)');
  rl.run(1, line([[144.5, -38.2], [144.55, -38.2]]));
  rl.run(2, line([[144.51, -38.19], [144.51, -38.21]]));
  const q = <T,>(sql: string, params: (string | number)[]) => Promise.resolve(db.prepare(sql).all(...params) as T[]);
  return new AddressPack(q).init();
}

test('road lines decode', () => {
  assert.deepEqual(decodeLine(line([[144.5, -38.2], [144.51, -38.21]])), [{ lon: 144.5, lat: -38.2 }, { lon: 144.51, lat: -38.21 }]);
});

test('address point, abbreviated and lower case', async () => {
  const p = await tinyPack();
  const m = await p.locate('100 banks rd wallington');
  assert.equal(m.level, 'address');
  assert.deepEqual(m.point, { lon: 144.511, lat: -38.2001 });
  assert.match(m.how, /property entrance/);
});

test('number between two known numbers is estimated', async () => {
  const p = await tinyPack();
  const m = await p.locate('200 BANKS RD WALLINGTON');
  assert.equal(m.level, 'nearby number');
  assert.ok(Math.abs(m.point!.lon - 144.522) < 1e-5, String(m.point!.lon));
  assert.ok(Math.abs(m.point!.lat + 38.2001) < 1e-5, String(m.point!.lat));
  assert.match(m.how, /along the road/);
});

test('road and cross street', async () => {
  const p = await tinyPack();
  const m = await p.locate('BANKS RD & WATTLE CT WALLINGTON');
  assert.equal(m.level, 'cross street');
  assert.ok(Math.abs(m.point!.lon - 144.51) < 1e-6);
});

test('locality belongs to the cross street, not the first road', async () => {
  const p = await tinyPack();
  const m = await p.locate('BANKS RD & WATTLE CT NEWTOWN (GEELONG)');
  // Wattle Ct is only in Wallington here, and meets the Wallington Banks Rd.
  assert.equal(m.level, 'cross street');
});

test('no locality and two places: says so and offers the other', async () => {
  const p = await tinyPack();
  const m = await p.locate('100 BANKS RD');
  assert.equal(m.level, 'address');
  assert.deepEqual(m.others, ['100 BANKS ROAD, NEWTOWN (GEELONG)']);
  const other = await p.locate('5 BANKS ROAD, NEWTOWN (GEELONG)');
  assert.equal(other.level, 'address');
});

test('no suburb, and the number only in the second place: that place is named, and the first offered (R4)', async () => {
  const p = await tinyPack();
  const m = await p.locate('5 BANKS RD');
  assert.equal(m.label, '5 BANKS ROAD, NEWTOWN (GEELONG)');
  assert.deepEqual(m.others, ['5 BANKS ROAD, WALLINGTON']);
  assert.match(m.how, /picked NEWTOWN \(GEELONG\), where the number is/);
  assert.doesNotMatch(m.how, /picked WALLINGTON/);

  const pasted = await p.find('CAR FIRE 5 BANKS RD');
  assert.equal(pasted.label, '5 BANKS ROAD, NEWTOWN (GEELONG)');
});

test('several places: the one nearest the member\'s area is picked first', async () => {
  const p = await tinyPack();
  assert.equal((await p.locate('BANKS RD')).label, 'BANKS ROAD, WALLINGTON');
  const m = await p.locate('BANKS RD', p.centre('NEWTOWN (GEELONG)'));
  assert.equal(m.label, 'BANKS ROAD, NEWTOWN (GEELONG)');
  assert.deepEqual(m.others, ['BANKS ROAD, WALLINGTON']);
  assert.match(m.how, /nearest your area/);
});

test('finds the address inside page text', async () => {
  const p = await tinyPack();
  const m = await p.find('GRASS AND SCRUB FIRE\nF2612240001 100 BANKS RD WALLINGTON /WATTLE CT');
  assert.equal(m.level, 'address');
  const j = await p.find('STRUCTURE FIRE BANKS RD WALLINGTON');
  assert.equal(j.level, 'road');
});

test('nothing recognised', async () => {
  const p = await tinyPack();
  assert.equal((await p.find('GRASS FIRE')).level, 'none');
});

// The real District 7, when it has been fetched (tools/test-maps.sh; it is not committed).
const maps = new URL('../test-maps/', import.meta.url), list = new URL('d07-manifest.json', maps);
test('real District 7 pack opens and answers', { skip: !existsSync(list) }, async () => {
  const real = new URL(JSON.parse(readFileSync(list, 'utf8')).files['addresses.sqlite'].path, maps);
  const db = new DatabaseSync(real.pathname, { readOnly: true });
  const p = await new AddressPack(<T,>(sql: string, params: (string | number)[]) => Promise.resolve(db.prepare(sql).all(...params) as T[])).init();
  const t0 = performance.now();
  const m = await p.find('1 HIGH ST DRYSDALE');
  assert.notEqual(m.level, 'none');
  assert.ok(performance.now() - t0 < 2000);
});
