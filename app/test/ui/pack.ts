// A small made-up address pack for the screen tests, in the format of
// spikes/s10-locating/build_pack.py. Places are real locality names; roads,
// numbers and points are invented.
import { DatabaseSync } from 'node:sqlite';
import { AddressPack } from '../../src/addressPack.ts';

type P = [number, number]; // lon, lat

const M_LAT = 1 / 111320;
const mLon = (lat: number) => 1 / (111320 * Math.cos((lat * Math.PI) / 180));
/** A point so many metres east and north of p. */
export const offset = ([lon, lat]: P, east: number, north: number): P => [lon + east * mLon(lat), lat + north * M_LAT];

function blob(pts: P[]): Uint8Array {
  const b = new Uint8Array(pts.length * 8), v = new DataView(b.buffer);
  let px = 0, py = 0;
  pts.forEach(([lon, lat], i) => {
    const x = Math.round(lon * 1e6), y = Math.round(lat * 1e6);
    v.setInt32(i * 8, x - px, true); v.setInt32(i * 8 + 4, y - py, true); px = x; py = y;
  });
  return b;
}

/** The L-shaped rural road: 1 km east, then 1 km south. */
export const BANKS_START: P = [144.5, -38.2];
export const BANKS_CORNER = offset(BANKS_START, 1000, 0);
const BANKS_END = offset(BANKS_CORNER, 0, -1000);

export function makePack() {
  const db = new DatabaseSync(':memory:');
  db.exec(`CREATE TABLE locality (id INTEGER PRIMARY KEY, name TEXT, lon INTEGER, lat INTEGER);
    CREATE TABLE road (id INTEGER PRIMARY KEY, name TEXT, type TEXT, sfx TEXT, locality INTEGER);
    CREATE TABLE address (road INTEGER, n1 INTEGER, n2 INTEGER, sfx TEXT, unit TEXT, rural INTEGER, lon INTEGER, lat INTEGER);
    CREATE TABLE road_line (road INTEGER, line BLOB);`);
  const e6 = (v: number) => Math.round(v * 1e6);
  const locs: [string, P][] = [
    ['DRYSDALE', [144.57, -38.17]], ['CLIFTON SPRINGS', [144.56, -38.15]], ['WALLINGTON', [144.5, -38.22]],
    ['LEOPOLD', [144.47, -38.19]], ['NEWCOMB', [144.39, -38.17]],
  ];
  locs.forEach(([n, [lon, lat]], i) => db.prepare('INSERT INTO locality VALUES (?, ?, ?, ?)').run(i + 1, n, e6(lon), e6(lat)));
  const locId = (n: string) => locs.findIndex(([x]) => x === n) + 1;
  let roadId = 0;
  const road = (name: string, type: string, loc: string, line: P[], addrs: [number, P, boolean?][]) => {
    const id = ++roadId;
    db.prepare('INSERT INTO road VALUES (?, ?, ?, ?, ?)').run(id, name, type, '', locId(loc));
    db.prepare('INSERT INTO road_line VALUES (?, ?)').run(id, blob(line));
    for (const [n, [lon, lat], rural] of addrs) db.prepare('INSERT INTO address VALUES (?, ?, 0, NULL, NULL, ?, ?, ?)').run(id, n, rural ? 1 : 0, e6(lon), e6(lat));
  };
  // High Street in three towns (Drysdale first, as the pack happens to list it).
  road('HIGH', 'STREET', 'DRYSDALE', [[144.565, -38.171], [144.575, -38.171]], [[12, [144.571, -38.1712]]]);
  road('HIGH', 'STREET', 'LEOPOLD', [[144.465, -38.191], [144.475, -38.191]], [[12, [144.471, -38.1912]]]);
  road('HIGH', 'STREET', 'NEWCOMB', [[144.385, -38.171], [144.395, -38.171]], [[12, [144.391, -38.1712]]]);
  // Tower Road crosses High Street, Newcomb.
  road('TOWER', 'ROAD', 'NEWCOMB', [[144.39, -38.165], [144.39, -38.175]], []);
  // Smith Street: odd numbers 20 m north of the road, even numbers 20 m south.
  const smith: P = [144.56, -38.175];
  road('SMITH', 'STREET', 'DRYSDALE', [smith, offset(smith, 1000, 0)], [
    [5, offset(smith, 200, 20)], [9, offset(smith, 400, 20)], [6, offset(smith, 220, -20)], [8, offset(smith, 380, -20)],
  ]);
  // Jetty Road, Clifton Springs.
  const jetty: P = [144.555, -38.15];
  road('JETTY', 'ROAD', 'CLIFTON SPRINGS', [jetty, offset(jetty, 0, 1000)], [[1, offset(jetty, 15, 10)], [99, offset(jetty, 15, 990)]]);
  // Banks Road, Wallington: rural numbers, gates 15 m off the road.
  road('BANKS', 'ROAD', 'WALLINGTON', [BANKS_START, BANKS_CORNER, BANKS_END], [
    [51, offset(BANKS_START, 500, 15), true], [151, offset(BANKS_CORNER, 15, -500), true],
  ]);
  return new AddressPack(<T,>(sql: string, params: (string | number)[]) => Promise.resolve(db.prepare(sql).all(...params) as T[])).init();
}

export function metres(a: { lat: number; lon: number }, b: { lat: number; lon: number }) {
  const k = Math.cos(((a.lat + b.lat) / 2) * Math.PI / 180);
  return Math.hypot((a.lon - b.lon) * k, a.lat - b.lat) * 111320;
}
