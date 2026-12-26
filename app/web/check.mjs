// The browser build, in a real browser (S28): node web/check.mjs. Builds it, serves it as
// app.sizeup.au does (cross-origin isolated), and runs made-up jobs in the built-in test area:
// a numbered address and a street-only one (whose point comes from the road's line, stored as a
// BLOB: the expo-sqlite fix in patch-expo-sqlite.mjs). Then the same with the network off.
// Needs Playwright with Chromium; without it, says so and exits 3 (not run).
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';

let chromium;
for (const from of [import.meta.url, path.join(execFileSync('npm', ['root', '-g']).toString().trim(), 'x')]) {
  try { ({ chromium } = createRequire(from)('playwright')); break; } catch { /* next */ }
}
if (!chromium) { console.log('not run: no Playwright here'); process.exit(3); }

const app = path.join(path.dirname(new URL(import.meta.url).pathname), '..');
const out = fs.mkdtempSync(path.join(os.tmpdir(), 'sizeup-web-'));
execFileSync('bash', [path.join(app, 'web/build.sh'), out], { cwd: app, stdio: ['ignore', 'ignore', 'inherit'] });

const TYPES = { html: 'text/html', js: 'text/javascript', mjs: 'text/javascript', wasm: 'application/wasm', css: 'text/css', json: 'application/json', png: 'image/png', ttf: 'font/ttf' };
const server = http.createServer((q, r) => {
  let p = path.join(out, decodeURIComponent(q.url.split('?')[0]));
  if (!p.startsWith(out) || !fs.existsSync(p) || fs.statSync(p).isDirectory()) p = path.join(out, 'index.html');
  r.writeHead(200, { 'Content-Type': TYPES[p.split('.').pop()] ?? 'application/octet-stream', 'Cross-Origin-Opener-Policy': 'same-origin', 'Cross-Origin-Embedder-Policy': 'require-corp' });
  fs.createReadStream(p).pipe(r);
}).listen(0, '127.0.0.1');
await new Promise((ok) => server.on('listening', ok));
const url = `http://127.0.0.1:${server.address().port}/`;

const b = await chromium.launch();
const ctx = await b.newContext({ viewport: { width: 412, height: 860 } });
// Live services stay out of the test: wind, closures and incidents are simply unavailable.
await ctx.route(/^https?:\/\/(?!127\.0\.0\.1)/, (r) => r.abort());
const p = await ctx.newPage(), errors = [];
p.on('pageerror', (e) => errors.push(String(e)));
const text = async () => (await p.innerText('body')).replace(/\s+/g, ' ');
const fail = (why) => { console.log(`FAIL: ${why}`); process.exitCode = 1; };

async function job(typed, pick, want) {
  await p.locator('textarea, input').first().fill(typed);
  await p.getByText(pick).first().click({ timeout: 15000 });
  await p.getByText('Job', { exact: true }).click({ timeout: 20000 });
  await p.waitForFunction(() => /by road|straight line|No hydrants/.test(document.body.innerText), null, { timeout: 30000 });
  const t = await text(), m = t.match(/Water (\d+) m by road/);
  if (!m) fail(`${typed}: no driving distance to water (${t.slice(t.indexOf('Water'), t.indexOf('Water') + 80)})`);
  else if (+m[1] > want) fail(`${typed}: nearest hydrant ${m[1]} m by road, expected under ${want} m`);
  else console.log(`${typed}: nearest hydrant ${m[1]} m by road`);
  await p.goto(url);
}

try {
  await p.goto(url);
  await p.getByText('I understand').click({ timeout: 20000 });
  await job('12 Hancock Street Drysdale', '12 Hancock Street', 100);
  await job('Shell Road Ocean Grove', 'Shell Road', 400);
  await ctx.setOffline(true);
  await job('12 Hancock Street Drysdale', '12 Hancock Street', 100); // the app and its files from storage
} catch (e) { fail(String(e).split('\n')[0]); }
if (errors.length) fail(`errors on the page: ${errors.slice(0, 3).join(' | ')}`);
await b.close(); server.close(); fs.rmSync(out, { recursive: true, force: true });
