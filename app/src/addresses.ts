// Opens the address packs on the phone: each downloaded district pack (N3). With none on the
// phone there are no addresses to find, and that is said, never left to look like a wrong address (D119).
import type { File } from 'expo-file-system';
import * as SQLite from 'expo-sqlite';
import type { Match } from './address.ts';
import { AddressPack } from './addressPack.ts';
import type { Row } from './addressPack.ts';
import { allLocalities, type Opened, searchPacks } from './addressSearch.ts';
import { fileOf, installed, onBeforePacksChange, onPacksChanged } from './packStore.ts';
import { label } from './packs.ts';
import { suggestAll } from './placeRows.ts';
import { NoMaps } from './trouble.ts';

export type { Opened };

const handles = new Set<SQLite.SQLiteDatabase>();
async function closeDbs() {
  opening = null;
  const list = [...handles];
  handles.clear();
  await Promise.all(list.map((db) => db.closeAsync?.().catch(() => {})));
}

async function openAt(file: File): Promise<AddressPack> {
  const dir = file.parentDirectory.uri.replace(/^file:\/\//, '');
  const db = await SQLite.openDatabaseAsync(file.name, { useNewConnection: true }, dir);
  handles.add(db);
  return new AddressPack((sql, params) => db.getAllAsync(sql, params)).init();
}

async function open(): Promise<Opened[]> {
  const packs = await installed();
  return Promise.all(packs.map(async (p) => ({ district: p.district, pack: await openAt(fileOf(p, 'addresses.sqlite')), source: `${label(p.district)} map, ${p.built}` })));
}

let opening: Promise<Opened[]> | null = null;
onBeforePacksChange?.(closeDbs);
onPacksChanged(() => { void closeDbs(); });

/** The address packs, opened once (again after a pack changes). */
export function addressPacks(): Promise<Opened[]> {
  if (!opening) opening = open().catch((e) => { opening = null; throw e; });
  return opening;
}

/** Every locality in the packs, for "Your area". */
export async function localities(): Promise<string[]> {
  return allLocalities(await addressPacks());
}

/** The list under the address field for what is typed so far. */
export async function suggest(text: string, area: string | null, here: { lat: number; lon: number } | null = null): Promise<Row[]> {
  return suggestAll(await addressPacks(), text, area, here);
}

/** Look for the job in every pack on the phone (see addressSearch.ts). */
export async function findAddress(text: string, area: string | null, exact = false): Promise<Match> {
  const packs = await addressPacks();
  if (!packs.length) throw new NoMaps();
  return searchPacks(packs, text, area, exact);
}

/** The nearest locality in any pack on the phone, or null when none is near enough to say. */
export async function nearestLocality(p: { lat: number; lon: number }): Promise<string | null> {
  let best: { name: string; m: number } | null = null;
  for (const o of await addressPacks()) {
    const n = o.pack.nearestLocality(p);
    if (n && (!best || n.m < best.m)) best = n;
  }
  return best?.name ?? null;
}
