// expo-sqlite for the browser build (S28): the app only reads its databases, so each is read
// from browser storage into memory. Everything else is expo-sqlite's own web version.
export * from 'expo-sqlite';
import { deserializeDatabaseAsync, type SQLiteDatabase } from 'expo-sqlite';
import { onBeforePacksChange, onPacksChanged } from '../src/packStore.ts';
import { File } from './fileSystem.ts';

const open = new Map<string, Promise<SQLiteDatabase>>();

async function closeAll() {
  const list = [...open.values()];
  open.clear();
  await Promise.all(list.map((p) => p.then((db) => db.closeAsync?.()).catch(() => {})));
}
onBeforePacksChange?.(closeAll);
onPacksChanged(() => { void closeAll(); });

export function openDatabaseAsync(name: string, _options?: object, directory?: string): Promise<SQLiteDatabase> {
  const f = new File('file://' + (directory ?? '/doc'), name);
  let db = open.get(f.uri);
  if (!db) {
    db = f.bytes().then((b) => deserializeDatabaseAsync(b));
    db.catch(() => open.delete(f.uri));
    open.set(f.uri, db);
  }
  return db;
}
