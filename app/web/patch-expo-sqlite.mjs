// expo-sqlite's browser worker returns each BLOB as a view into the database's memory, so by
// the time the rows arrive every BLOB in a result is the last one read (seen 26 Dec 2026 on
// expo-sqlite 58.0.20: three road lines, the same bytes). Copy it instead. Run on install
// (package.json postinstall) and by web/build.sh. Fails loudly if the line moves, so an upgrade
// is checked rather than quietly broken. Only the browser build uses this file.
import fs from 'node:fs';
const f = new URL('../node_modules/expo-sqlite/web/worker.ts', import.meta.url);
if (!fs.existsSync(f)) process.exit(0);
const s = fs.readFileSync(f, 'utf8');
const bad = 'value = sqlite3.column_blob(stmt, index);', good = 'value = sqlite3.column_blob(stmt, index).slice(); // copied (Sizeup web/patch-expo-sqlite.mjs)';
if (s.includes(good)) process.exit(0);
if (!s.includes(bad)) { console.error('patch-expo-sqlite: the line has changed; check BLOBs in the browser build (address road lines)'); process.exit(1); }
fs.writeFileSync(f, s.replace(bad, good));
console.log('patch-expo-sqlite: BLOBs copied');
