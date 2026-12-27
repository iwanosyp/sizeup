// Three changes to expo-sqlite's browser worker, for the browser build only. Run on install
// (package.json postinstall) and by web/build.sh. Fails loudly if a line moves, so an upgrade is
// checked rather than quietly broken. Seen on expo-sqlite 58.0.20, 26 Dec 2026:
// - It returns each BLOB as a view into the database's memory, so by the time the rows arrive every
//   BLOB in a result is the last one read (three road lines, the same bytes). Copied instead.
// - It locks a set of storage files as soon as it starts, needed or not, and only one tab can hold
//   them: a second Sizeup tab said "No modification allowed" and had no addresses. Sizeup's databases
//   are all in memory (sqlite.ts), so the files are never opened, and memory is the default.
import fs from 'node:fs';
const f = new URL('../node_modules/expo-sqlite/web/worker.ts', import.meta.url);
if (!fs.existsSync(f)) process.exit(0);
const MARK = '(Sizeup web/patch-expo-sqlite.mjs)';
const changes = [
  ['BLOBs in the browser build (address road lines)', 'value = sqlite3.column_blob(stmt, index);', `value = sqlite3.column_blob(stmt, index).slice(); // copied ${MARK}`],
  ['a second tab in the browser build', '  if (_vfs == null) {\n    const vfs = await AccessHandlePoolVFS.create(', `  if (false as boolean) { // no storage files ${MARK}\n    const vfs = await AccessHandlePoolVFS.create(`],
  ['a second tab in the browser build', 'sqlite3.vfs_register(_vfsMemory, false);', `sqlite3.vfs_register(_vfsMemory, true); // the default ${MARK}`],
  ['a second tab in the browser build', 'return { sqlite3, vfs: _vfs, vfsMemory: _vfsMemory };', `return { sqlite3, vfs: _vfs!, vfsMemory: _vfsMemory }; // none ${MARK}`],
];
let s = fs.readFileSync(f, 'utf8');
const before = s;
for (const [check, bad, good] of changes) {
  if (s.includes(good)) continue;
  if (s.split(bad).length !== 2) { console.error(`patch-expo-sqlite: a line has changed; check ${check}`); process.exit(1); }
  s = s.replace(bad, () => good);
}
if (s !== before) { fs.writeFileSync(f, s); console.log('patch-expo-sqlite: done'); }
