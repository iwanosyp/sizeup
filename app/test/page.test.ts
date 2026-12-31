/// <reference types="node" />
// Pages in SAS's layout (spike S19). Every place, number and code here is made up.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readPage } from '../src/address.ts';
import { AddressPack } from '../src/addressPack.ts';
import { suggestPacks } from '../src/addressSearch.ts';

function line(pts: [number, number][]): Uint8Array {
  const b = new Uint8Array(pts.length * 8), v = new DataView(b.buffer);
  let px = 0, py = 0;
  pts.forEach(([lon, lat], i) => {
    const x = Math.round(lon * 1e6), y = Math.round(lat * 1e6);
    v.setInt32(i * 8, x - px, true); v.setInt32(i * 8 + 4, y - py, true); px = x; py = y;
  });
  return b;
}

// Roads run east, except the cross streets, which run north and meet every road in their place.
const PLACES = ['PELICAN GROVE', 'GULL HEADS', 'EASTCLIFF', 'BANKSIA'];
const ROADS: { name: string; type: string; place: number; numbers?: number[]; cross?: boolean }[] = [
  { name: 'WATTLE', type: 'ROAD', place: 1, numbers: [12, 1234] },
  { name: 'HERON', type: 'STRIP', place: 1, cross: true },
  { name: 'TERN', type: 'CIRCUIT', place: 1, cross: true },
  { name: 'GULL HEADS', type: 'ROAD', place: 2, numbers: [8, 1234] },
  { name: 'GULL HEADS-PELICAN GROVE', type: 'ROAD', place: 1, numbers: [20] },
  { name: 'IBIS', type: 'STREET', place: 3, numbers: [1, 60] },
  { name: 'EGRET', type: 'STREET', place: 3, cross: true },
  { name: 'FARMSTEAD', type: 'AVENUE', place: 4, numbers: [7] },
  { name: 'CURLEW BRIDGE', type: 'ROAD', place: 4 },
  { name: 'STILTS', type: 'ROAD', place: 4, cross: true },
];

function pack() {
  const db = new DatabaseSync(':memory:');
  db.exec(`CREATE TABLE locality (id INTEGER PRIMARY KEY, name TEXT, lon INTEGER, lat INTEGER);
    CREATE TABLE road (id INTEGER PRIMARY KEY, name TEXT, type TEXT, sfx TEXT, locality INTEGER);
    CREATE TABLE address (road INTEGER, n1 INTEGER, n2 INTEGER, sfx TEXT, unit TEXT, rural INTEGER, lon INTEGER, lat INTEGER);
    CREATE TABLE road_line (road INTEGER, line BLOB);`);
  PLACES.forEach((n, i) => db.prepare('INSERT INTO locality VALUES (?, ?, ?, ?)').run(i + 1, n, 144500000 + i * 50000, -38200000));
  ROADS.forEach((r, i) => {
    const x = 144.5 + (r.place - 1) * 0.05, y = -38.2 + i * 0.001;
    db.prepare('INSERT INTO road VALUES (?, ?, ?, ?, ?)').run(i + 1, r.name, r.type, '', r.place);
    for (const n of r.numbers ?? []) db.prepare('INSERT INTO address VALUES (?, ?, ?, ?, ?, ?, ?, ?)').run(i + 1, n, 0, null, null, 0, Math.round((x + n * 1e-5) * 1e6), Math.round(y * 1e6));
    db.prepare('INSERT INTO road_line VALUES (?, ?)').run(i + 1, line(r.cross ? [[x + 0.003, -38.21], [x + 0.003, -38.18]] : [[x, y], [x + 0.02, y]]));
  });
  const q = <T,>(sql: string, params: (string | number)[]) => Promise.resolve(db.prepare(sql).all(...params) as T[]);
  return new AddressPack(q).init();
}

const END = ' M 123 F10 (123456) F CAAAA CBBBB P01B P02 F260100001';
const PAGES: [string, string, string, string][] = [
  ['cross streets and a building name', 'ALERT 01234 ALARC1 ASE - INSIDE FIP FRONT ENTRY, INPUT - FRONT FOYER ENT EXAMPLE RETIRE VILL 12 WATTLE RD PELICAN GROVE /HERON STRP //TERN CCT', 'address', '12 WATTLE ROAD, PELICAN GROVE'],
  ['no cross streets', 'ALERT 01234 STRUC1 FIRE ALARM OPERATING 12 WATTLE RD PELICAN GROVE', 'address', '12 WATTLE ROAD, PELICAN GROVE'],
  ['one cross street', 'ALERT BANK2 ALARC1 FARMSTEAD INPUT - FRONT FOYER ENT 7 FARMSTEAD AV BANKSIA /STILTS RD', 'address', '7 FARMSTEAD AVENUE, BANKSIA'],
  ['no number, road named after its suburb', 'ALERT GULL1 NOSTC1 BOAT FIRE GULL HEADS RD GULL HEADS', 'road', 'GULL HEADS ROAD, GULL HEADS'],
  ['no number, digits for the area', 'ALERT 01234 NOSTC1 BOAT FIRE GULL HEADS RD GULL HEADS', 'road', 'GULL HEADS ROAD, GULL HEADS'],
  ['no number, a count in the words', 'ALERT 01234 RESCC1 * VEHICLE ACCIDENT - 8 CARS GULL HEADS RD GULL HEADS', 'road', 'GULL HEADS ROAD, GULL HEADS'],
  ['road named after two suburbs', 'ALERT 01234 RESCC1 * VEHICLE ACCIDENT - POSS PERSON TRAPPED GULL HEADS-PELICAN GROVE RD PELICAN GROVE', 'road', 'GULL HEADS-PELICAN GROVE ROAD, PELICAN GROVE'],
  ['corner', 'ALERT BANK7 G&SC1 GRASS AND SCRUB FIRE - SPREADING CNR CURLEW BRIDGE RD/STILTS RD BANKSIA', 'cross street', 'CURLEW BRIDGE ROAD and STILTS ROAD, BANKSIA'],
];

for (const [name, text, level, label] of PAGES) test(`page: ${name}`, async () => {
  const p = await pack();
  // Whole; trimmed part way through the map page, as a notification may be; and wrapped over lines.
  for (const t of [text + END, text + END.replace('M 123 F10', 'SVC 1234 E14'), `${text} M 123 F10`, `${text} M 12...`, text, `EMERGENCY\nGULL HEADS BRIGADE ALL\n${(text + END).replace(/ (\S+ \S+ \S+) /g, ' $1\n')}`]) {
    const m = await p.find(t);
    assert.equal(m.level, level, t);
    assert.equal(m.label, label, t);
  }
});

test('page: a number missing from the data is estimated from itself, not from another number', async () => {
  const m = await (await pack()).find('ALERT STRIKE TEAM 0101 CODE 1 AAAAT1 BBBBFC ST0101 ASSEMBLE AT EASTCLIFF CFA STATION 56 IBIS ST EASTCLIFF /EGRET ST' + END);
  assert.equal(m.level, 'nearby number');
  assert.equal(m.label, '56 IBIS STREET, EASTCLIFF');
  assert.match(m.how, /^The pager message says to assemble here/);
});

test('page: a cancellation or a roster finds no address', async () => {
  const p = await pack();
  for (const t of ['RE: EVENT F260100001 - CANCEL RESPONSE NOT REQUIRED', 'Duty tankers for the week from midnight Sunday are Gull Heads, Eastcliff and Banksia. Duty Officer is A Person on 03 5550 0000.']) {
    assert.ok(['none', 'locality'].includes((await p.find(t)).level), t);
  }
});

test('page put in the address field is offered as one row to check', async () => {
  const all = [{ district: null, pack: await pack() }];
  for (const [name, text, , label] of PAGES) {
    const rows = await suggestPacks(all, text + END, null);
    assert.equal(rows.length, 1, name);
    assert.equal(rows[0].kind, 'check', name);
    assert.equal(`${rows[0].street}, ${rows[0].suburb}`.replace(/, (BANKSIA at STILTS ROAD)$/, ', $1'), label, name);
  }
});

test('corners outside a page', async () => {
  const p = await pack();
  for (const t of ['CNR CURLEW BRIDGE RD & STILTS RD BANKSIA', 'cnr Curlew Bridge Rd/Stilts Rd Banksia', 'CORNER OF CURLEW BRIDGE RD AND STILTS RD BANKSIA', 'CURLEW BRIDGE RD CNR STILTS RD BANKSIA', 'CURLEW BRIDGE RD & STILTS RD BANKSIA']) {
    assert.equal((await p.find(t)).level, 'cross street', t);
  }
});

test('ordinary text is not taken for a page', () => {
  for (const t of ['12 WATTLE RD PELICAN GROVE', 'UNIT 3 12 WATTLE RD PELICAN GROVE', 'STRUCTURE FIRE BANKS RD', 'M 123 WATTLE RD']) assert.equal(readPage(t), null, t);
});
