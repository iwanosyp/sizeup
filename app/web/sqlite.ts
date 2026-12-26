// expo-sqlite for the browser build (S28): the app only reads its databases, so each is read
// from browser storage into memory. Everything else is expo-sqlite's own web version.
export * from 'expo-sqlite';
import { deserializeDatabaseAsync, type SQLiteDatabase } from 'expo-sqlite';
import { File } from './fileSystem.ts';

const open = new Map<string, Promise<SQLiteDatabase>>();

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
