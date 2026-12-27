// The browser build, in a real browser (S28): node web/check.mjs. Builds it, serves it as
// app.sizeup.au does (cross-origin isolated), and runs made-up jobs in the built-in test area:
// a numbered address and a street-only one (whose point comes from the road's line, stored as a
// BLOB: the expo-sqlite fix in patch-expo-sqlite.mjs). Then the same with the network off.
// Then location, as Firefox on Android answers it: the permission list says "prompt" even once it
// is allowed, so one tap on Allow must be enough, on the next visit too.
// And two tabs at once: only one can hold expo-sqlite's storage files, so it must not want them.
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
  const t = await text(), m = t.match(/Water (\d+) m (by road|[NESW]+, straight line)/);
  // One right outside can be nearer by road than in a straight line, and then says the straight line.
  if (!m || !/Nearest by road.* m by road, \d+ min/.test(t)) fail(`${typed}: no driving distance to water (${t.slice(t.indexOf('Water'), t.indexOf('Water') + 80)})`);
  else if (+m[1] > want) fail(`${typed}: nearest hydrant ${m[1]} m, expected under ${want} m`);
  else console.log(`${typed}: nearest hydrant ${m[1]} m ${m[2]}`);
  await p.goto(url);
}

// Two Sizeup tabs at once, on a narrow phone: the second has its addresses too, and Clear is on the screen.
async function twoTabs() {
  const c = await b.newContext({ viewport: { width: 320, height: 640 } });
  await c.route(/^https?:\/\/(?!127\.0\.0\.1)/, (r) => r.abort());
  for (const tab of ['first', 'second']) {
    const q = await c.newPage();
    q.on('pageerror', (e) => errors.push(String(e)));
    await q.goto(url);
    if (tab === 'first') await q.getByText('I understand').click({ timeout: 20000 });
    await q.locator('textarea, input').first().fill('12 Hancock Street Drysdale');
    await q.getByText('12 Hancock Street').first().waitFor({ timeout: 15000 }).catch(() => fail(`${tab} tab: no addresses`));
    const box = await q.getByText('Clear', { exact: true }).boundingBox();
    if (!box || box.x + box.width > 320) fail(`${tab} tab: Clear is off the screen`);
  }
  if (!process.exitCode) console.log('two tabs: both find addresses');
  await c.close();
}

// The browser's Back with a job open: asks first, twice in a row too, and keeps the job.
async function backAsks() {
  const c = await b.newContext({ viewport: { width: 412, height: 860 } });
  await c.route(/^https?:\/\/(?!127\.0\.0\.1)/, (r) => r.abort());
  const q = await c.newPage(), asks = q.getByText('Finish this job?');
  q.on('pageerror', (e) => errors.push(String(e)));
  await q.goto(url);
  await q.getByText('I understand').click({ timeout: 20000 });
  await q.locator('textarea, input').first().fill('12 Hancock Street Drysdale');
  await q.getByText('12 Hancock Street').first().click({ timeout: 15000 });
  await q.getByRole('tab', { name: 'Map' }).waitFor({ timeout: 20000 });
  const back = () => q.evaluate(() => history.back());
  await back(); await asks.waitFor({ timeout: 5000 }).catch(() => fail('Back: did not ask before finishing the job'));
  await back(); await asks.waitFor({ state: 'detached', timeout: 5000 }).catch(() => fail('Back: the question did not close'));
  if (!(await q.getByRole('tab', { name: 'Map' }).count())) fail('Back: the job was lost');
  if (!process.exitCode) console.log('Back: asks before finishing a job');
  await c.close();
}

async function located() {
  const c = await b.newContext({ viewport: { width: 412, height: 860 }, geolocation: { latitude: -38.18, longitude: 144.56, accuracy: 10 } });
  await c.route(/^https?:\/\/(?!127\.0\.0\.1)/, (r) => r.abort());
  await c.addInitScript(() => { navigator.permissions.query = async () => ({ state: 'prompt' }); });
  const q = await c.newPage(), asks = q.getByText('Sizeup needs your location for directions'), time = q.getByText(/^\d+ min, [\d.]+ km$/);
  q.on('pageerror', (e) => errors.push(String(e)));
  const open = async () => { await q.locator('textarea, input').first().fill('12 Hancock Street Drysdale'); await q.getByText('12 Hancock Street').first().click({ timeout: 15000 }); };
  await q.goto(url);
  await q.getByText('I understand').click({ timeout: 20000 });
  await open();
  await asks.waitFor({ timeout: 20000 }); // refused at the disclaimer
  await c.grantPermissions(['geolocation']);
  await q.getByText('Allow', { exact: true }).click();
  await time.waitFor({ timeout: 20000 }).catch(() => fail('location: allowed, and no directions'));
  await q.goto(url);
  await open();
  await time.waitFor({ timeout: 20000 }).catch(() => fail('location: asked again on the next visit'));
  if (!process.exitCode) console.log('location: one Allow is enough, on the next visit too');
  await c.close();
}

// A past deployment: finished, then found again after a restart, with taps going both ways (N24).
async function pastDeployment() {
  const c = await b.newContext({ viewport: { width: 412, height: 860 }, geolocation: { latitude: -38.18, longitude: 144.56, accuracy: 8 }, permissions: ['geolocation'] });
  await c.route(/^https?:\/\/(?!127\.0\.0\.1)/, (r) => r.abort());
  const q = await c.newPage(), menu = q.getByTestId('address-menu'), map = q.getByTestId('past-map');
  q.on('pageerror', (e) => errors.push(String(e)));
  await q.goto(url);
  await q.getByText('I understand').click({ timeout: 20000 });
  await menu.click(); await q.getByText('Start a deployment').click();
  await q.getByTestId('marker-you').or(q.locator('.sz-marker')).first().waitFor({ timeout: 20000 });
  await q.getByLabel('Mark', { exact: true }).click(); await q.getByText('Staging', { exact: true }).click();
  await q.getByText('Saved on this phone.').waitFor({ timeout: 8000 });
  await q.getByTestId('strip-menu').click(); await q.getByText('Finish deployment').click(); await q.getByText('Finish', { exact: true }).click();
  await q.getByTestId('just-finished').waitFor({ timeout: 8000 });
  await q.reload();
  await menu.click(); await q.getByText('Past deployments', { exact: true }).click();
  await q.getByTestId(/^past-\d/).click(); await map.waitFor({ timeout: 8000 });
  await q.getByRole('tab', { name: 'Timeline' }).click(); await q.getByLabel(/, Staging marked$/).click();
  await q.getByTestId('past-strip').waitFor({ timeout: 5000 });
  await q.getByLabel(/, Staging marked$/).waitFor({ state: 'detached', timeout: 5000 });
  await q.getByLabel(/^Staging, /).click();
  // The timeline is only there while it is showing.
  await q.getByLabel(/, Staging marked$/).waitFor({ timeout: 5000 }).catch(() => fail('past deployment: a tapped mark did not go to its line'));
  if (!process.exitCode) console.log('past deployment: kept after a restart, and taps go both ways');
  await c.close();
}

try {
  await p.goto(url);
  await p.getByText('I understand').click({ timeout: 20000 });
  await job('12 Hancock Street Drysdale', '12 Hancock Street', 100);
  await job('Shell Road Ocean Grove', 'Shell Road', 400);
  await twoTabs();
  await located();
  await backAsks();
  await pastDeployment();
  await ctx.setOffline(true);
  await job('12 Hancock Street Drysdale', '12 Hancock Street', 100); // the app and its files from storage
} catch (e) { fail(String(e).split('\n')[0]); }
if (errors.length) fail(`errors on the page: ${errors.slice(0, 3).join(' | ')}`);
await b.close(); server.close(); fs.rmSync(out, { recursive: true, force: true });
