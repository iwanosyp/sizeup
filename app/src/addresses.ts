// Opens the address packs on the phone: each downloaded district pack (N3), else the
// Geelong and Bellarine test area's pack carried inside the app.
import { File, Paths } from 'expo-file-system';
import * as SQLite from 'expo-sqlite';
import { builtIn } from './builtIn.ts';
import type { Match } from './address.ts';
import { AddressPack } from './addressPack.ts';
import type { Row } from './addressPack.ts';
import { allLocalities, type Opened, searchPacks, suggestPacks } from './addressSearch.ts';
import { fileOf, installed, onPacksChanged } from './packStore.ts';

export type { Opened };

async function openAt(file: File): Promise<AddressPack> {
  const dir = file.parentDirectory.uri.replace(/^file:\/\//, '');
  const db = await SQLite.openDatabaseAsync(file.name, { useNewConnection: true }, dir);
  return new AddressPack((sql, params) => db.getAllAsync(sql, params)).init();
}

async function open(): Promise<Opened[]> {
  const packs = await installed();
  if (!packs.length) return [{ district: null, pack: await openAt(await builtIn('addresses.sqlite', require('../assets/map/addresses.sqlite'))), source: 'Geelong and Bellarine test area, carried in the app' }];
  return Promise.all(packs.map(async (p) => ({ district: p.district, pack: await openAt(fileOf(p, 'addresses.sqlite')), source: `District ${Number(p.district)} pack, ${p.built}` })));
}

let opening: Promise<Opened[]> | null = null;
onPacksChanged(() => { opening = null; });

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
  return suggestPacks(await addressPacks(), text, area, here);
}

/** Look for the job in every pack on the phone (see addressSearch.ts). */
export async function findAddress(text: string, area: string | null, exact = false): Promise<Match> {
  return searchPacks(await addressPacks(), text, area, exact);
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
