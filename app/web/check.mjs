// The browser build, in a real browser (S28): node web/check.mjs. Builds it, serves it as
// app.sizeup.au does (cross-origin isolated), and runs made-up jobs in District 7, downloaded in setup as a member does (testMaps.mjs):
// a numbered address and a street-only one (whose point comes from the road's line, stored as a
// BLOB: the expo-sqlite fix in patch-expo-sqlite.mjs), one outside the old Geelong and Bellarine
// box, and one in a district with no data on the phone. Then the same with the network off.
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
import { getDistrict7, HAVE, NEED, serveMaps } from './testMaps.mjs';

let chromium;
for (const from of [import.meta.url, path.join(execFileSync('npm', ['root', '-g']).toString().trim(), 'x')]) {
  try { ({ chromium } = createRequire(from)('playwright')); break; } catch { /* next */ }
}
if (!chromium) { console.log('not run: no Playwright here'); process.exit(3); }
if (!HAVE) { console.log(NEED); process.exit(3); }

/** The notice, then setup (F4): the browser's own install page, then truck, station, maps, each left for later unless maps are asked for. */
const agree = async (q, maps = false) => {
  await q.getByText('I understand').click({ timeout: 20000 });
  await q.getByTestId('setup-tab').click({ timeout: 20000 });
  await q.getByText('Setup, step 1 of 3').waitFor({ timeout: 20000 });
  await q.getByText('Next', { exact: true }).click();
  await q.getByText('Setup, step 2 of 3').waitFor({ timeout: 10000 });
  await q.getByTestId('setup-later').click();
  await q.getByText('Setup, step 3 of 3').waitFor({ timeout: 10000 });
  if (maps) await getDistrict7(q); else await q.getByTestId('setup-continue').click();
};
const app = path.join(path.dirname(new URL(import.meta.url).pathname), '..');
const out = fs.mkdtempSync(path.join(os.tmpdir(), 'sizeup-web-'));
execFileSync('bash', [path.join(app, 'web/build.sh'), out], { cwd: app, stdio: ['ignore', 'ignore', 'inherit'] });

const TYPES = { html: 'text/html', js: 'text/javascript', mjs: 'text/javascript', wasm: 'application/wasm', css: 'text/css', json: 'application/json', png: 'image/png', ttf: 'font/ttf' };
// A map file asked for in part answers with that part, as app.sizeup.au does (web/worker.ts).
const partOf = (q, p) => {
  const m = /^bytes=(\d+)-(\d*)$/.exec(q.headers.range ?? '');
  if (!m || !p.endsWith('.pmtiles')) return null;
  const size = fs.statSync(p).size, start = Number(m[1]), end = Math.min(m[2] ? Number(m[2]) : size - 1, size - 1);
  return start <= end ? { start, end, size } : null;
};
const server = http.createServer((q, r) => {
  let p = path.join(out, decodeURIComponent(q.url.split('?')[0]));
  if (!p.startsWith(out) || !fs.existsSync(p) || fs.statSync(p).isDirectory()) p = path.join(out, 'index.html');
  const part = partOf(q, p);
  r.writeHead(part ? 206 : 200, { 'Content-Type': TYPES[p.split('.').pop()] ?? 'application/octet-stream', 'Cross-Origin-Opener-Policy': 'same-origin', 'Cross-Origin-Embedder-Policy': 'require-corp',
    ...(part && { 'Content-Range': `bytes ${part.start}-${part.end}/${part.size}`, 'Content-Length': part.end - part.start + 1 }) });
  fs.createReadStream(p, part ? { start: part.start, end: part.end } : {}).pipe(r);
}).listen(0, '127.0.0.1');
await new Promise((ok) => server.on('listening', ok));
const url = `http://127.0.0.1:${server.address().port}/`;

const b = await chromium.launch();
const ctx = await b.newContext({ viewport: { width: 412, height: 860 } });
// Live services stay out of the test: wind, closures and incidents are simply unavailable. Maps come from testMaps.mjs.
await ctx.route(/^https?:\/\/(?!127\.0\.0\.1)/, (r) => r.abort());
await serveMaps(ctx);
const p = await ctx.newPage(), errors = [];
p.on('pageerror', (e) => errors.push(String(e)));
const text = async () => (await p.innerText('body')).replace(/\s+/g, ' ');
const fail = (why) => { console.log(`FAIL: ${why}`); process.exitCode = 1; };

// On the Job page, a keyboard never lands on the map it slid over (R8).
async function focusStays(typed) {
  await p.waitForTimeout(600); // the slide
  for (let i = 0; i < 40; i++) {
    await p.keyboard.press('Tab');
    const on = await p.evaluate(() => { const e = document.activeElement; return e?.closest('[data-testid=slide-drive]') ? e.getAttribute('aria-label') || e.innerText || e.tagName : null; });
    if (on) { fail(`${typed}: the Tab key reached "${on}" on the hidden map`); return; }
  }
}

async function job(typed, pick, want) {
  await p.locator('textarea, input').first().fill(typed);
  await p.getByText(pick).first().click({ timeout: 15000 });
  await p.getByText('Job', { exact: true }).click({ timeout: 20000 });
  await focusStays(typed);
  await p.waitForFunction(() => /by road|straight line|No hydrants/.test(document.body.innerText), null, { timeout: 30000 });
  const m = (await text()).match(/Water (\d+) m (by road|[NESW]+, straight line)/);
  await p.getByTestId('glance-water').click(); // the rows start closed (D95)
  await p.waitForFunction(() => /Nearest .* m by road, \d+ min/.test(document.body.innerText.replace(/\s+/g, ' ')), null, { timeout: 10000 }).catch(() => {});
  const t = await text();
  // One right outside can be nearer by road than in a straight line, and then says the straight line.
  if (!m || !/Nearest .* m by road, \d+ min/.test(t)) fail(`${typed}: no driving distance to water (${t.slice(t.indexOf('Water'), t.indexOf('Water') + 80)})`);
  else if (+m[1] > want) fail(`${typed}: nearest hydrant ${m[1]} m, expected under ${want} m`);
  else console.log(`${typed}: nearest hydrant ${m[1]} m ${m[2]}`);
  await p.goto(url);
}

// Two Sizeup tabs at once, on a narrow phone: the second has its addresses too, and Clear is on the screen.
async function twoTabs() {
  const c = await b.newContext({ viewport: { width: 320, height: 640 } });
  await c.route(/^https?:\/\/(?!127\.0\.0\.1)/, (r) => r.abort());
  await serveMaps(c);
  for (const tab of ['first', 'second']) {
    const q = await c.newPage();
    q.on('pageerror', (e) => errors.push(String(e)));
    await q.goto(url);
    if (tab === 'first') await agree(q, true);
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
  await serveMaps(c);
  const q = await c.newPage(), asks = q.getByText('Finish this job?');
  q.on('pageerror', (e) => errors.push(String(e)));
  await q.goto(url);
  await agree(q, true);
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
  await serveMaps(c);
  await c.addInitScript(() => { navigator.permissions.query = async () => ({ state: 'prompt' }); });
  const q = await c.newPage(), asks = q.getByText('Sizeup needs your location for directions'), time = q.getByText(/^\d+ min, [\d.]+ km$/);
  q.on('pageerror', (e) => errors.push(String(e)));
  const open = async () => { await q.locator('textarea, input').first().fill('12 Hancock Street Drysdale'); await q.getByText('12 Hancock Street').first().click({ timeout: 15000 }); };
  await q.goto(url);
  await agree(q, true);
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

// The map from the menu (F46): nothing started, and a tapped spot has Directions.
async function lookMap() {
  const c = await b.newContext({ viewport: { width: 412, height: 860 }, geolocation: { latitude: -38.18, longitude: 144.56, accuracy: 8 }, permissions: ['geolocation'] });
  await c.route(/^https?:\/\/(?!127\.0\.0\.1)/, (r) => r.abort());
  const q = await c.newPage();
  q.on('pageerror', (e) => errors.push(String(e)));
  await q.goto(url);
  await agree(q);
  // The app carries no district (D119): with none downloaded it says so, and the map still opens.
  await q.getByTestId('no-maps').waitFor({ timeout: 10000 }).catch(() => fail('no maps: the address screen did not say so'));
  // The menu closes the keyboard: nothing is left with the cursor. New job gives it back.
  const typing = () => q.evaluate(() => /^(INPUT|TEXTAREA)$/.test(document.activeElement?.tagName ?? ''));
  await q.locator('textarea, input').first().click(); await q.getByTestId('address-menu').click();
  if (await typing()) fail('menu: the address box kept the cursor, so the keyboard stays up');
  await q.getByRole('button', { name: 'New job', exact: true }).click(); await q.waitForTimeout(400);
  if (!(await typing())) fail('menu: New job did not go back to the address box');
  await q.getByTestId('address-menu').click(); await q.getByTestId('menu-map').click();
  await q.getByTestId('deployment-map').waitFor({ timeout: 20000 }).catch(() => fail('map: did not open from the menu'));
  // Tapped from the moment it opens: before the map is in place a tap does nothing, so the first spot is near where you are.
  const strip = q.getByTestId('spot-strip');
  for (let i = 0; i < 100 && !(await strip.count()); i++) { await q.getByTestId('deployment-map').click({ position: { x: 150, y: 330 } }); await q.waitForTimeout(100); }
  const far = /([\d.]+) (k?m) \S+ of you/.exec(await strip.innerText({ timeout: 2000 }).catch(() => ''));
  if (!far || Number(far[1]) * (far[2] === 'km' ? 1000 : 1) > 3000) fail(`map: an early tap was not near you: ${far?.[0] ?? 'no spot'}`);
  await q.getByLabel('Close', { exact: true }).click().catch(() => {});
  // Back on What the icons mean goes back to the map under it, not to the address screen.
  await q.getByTestId('stack-open').click(); await q.getByTestId('stack-key').click();
  await q.getByTestId('icon-key').waitFor({ timeout: 8000 }).catch(() => fail('map: What the icons mean did not open'));
  await q.goBack().catch(() => {});
  await q.getByTestId('icon-key').waitFor({ state: 'detached', timeout: 8000 }).catch(() => fail('map: Back did not close What the icons mean'));
  if (!(await q.getByTestId('deployment-map').count())) fail('map: Back on What the icons mean left the map');
  await q.waitForTimeout(1500);
  await q.getByTestId('deployment-map').click({ position: { x: 150, y: 330 } }); // off the position marker, and below the messages at the top, which are up to three on a first visit
  await q.getByTestId('spot-strip').waitFor({ timeout: 8000 }).catch(() => fail('map: a tap did not show the spot'));
  await q.getByLabel('Directions to the spot').click();
  await q.getByText("Where's the job?").waitFor({ state: 'detached', timeout: 8000 }).catch(() => fail('map: Directions to a spot did not open a job'));
  if (!process.exitCode) console.log('map: opens from the menu, and directions to a tapped spot open a job there');
  await c.close();
}

// A past deployment: finished, then found again after a restart, with taps going both ways (N24).
async function pastDeployment() {
  const c = await b.newContext({ viewport: { width: 412, height: 860 }, geolocation: { latitude: -38.18, longitude: 144.56, accuracy: 8 }, permissions: ['geolocation'] });
  await c.route(/^https?:\/\/(?!127\.0\.0\.1)/, (r) => r.abort());
  const q = await c.newPage(), menu = q.getByTestId('address-menu'), map = q.getByTestId('past-map');
  q.on('pageerror', (e) => errors.push(String(e)));
  await q.goto(url);
  await agree(q);
  await menu.click(); await q.getByText('Start a deployment').click();
  await q.getByTestId('marker-you').or(q.locator('.sz-marker')).first().waitFor({ timeout: 20000 });
  // A long press on the map (F37); with a mouse, a right click.
  await q.getByTestId('deployment-map').click({ button: 'right' });
  await q.getByText('Where you held the map.', { exact: false }).waitFor({ timeout: 8000 }).catch(() => fail('deployment: a long press did not open Mark'));
  await q.getByText('Staging', { exact: true }).click();
  await q.getByText(/saved on this phone/).waitFor({ timeout: 8000 });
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

// Crash reports (B17), as if at app.sizeup.au, the only address that sends them: an error on the page, a page
// stopped by the browser (as Safari does when short of memory), and neither for a reload or once switched off.
async function crashes() {
  const live = 'https://app.sizeup.au/', c = await b.newContext({ viewport: { width: 412, height: 860 }, serviceWorkers: 'block' }), sent = [];
  await c.route(/^https?:\/\/(?!127\.0\.0\.1)/, (r) => r.abort());
  await c.route(`${live}**`, async (r) => r.fulfill({ response: await r.fetch({ url: r.request().url().replace(live, url) }) }));
  await c.route('https://report.sizeup.au/**', (r) => { sent.push(JSON.parse(r.request().postData())); return r.fulfill({ status: 204, headers: { 'Access-Control-Allow-Origin': 'https://app.sizeup.au' } }); });
  await c.route(`${live}made-up.js`, (r) => r.fulfill({ contentType: 'text/javascript', body: "function madeUp() { throw new TypeError('12 Made Up Street'); }\nmadeUp();" }));
  const q = await c.newPage(), menu = q.getByTestId('address-menu');
  const came = async (n) => { for (let i = 0; i < 80 && sent.length < n; i++) await q.waitForTimeout(100); await q.waitForTimeout(500); return sent.length; };
  await q.addInitScript(() => { if (window.name === 'stopped') { sessionStorage.setItem('sizeup-open', '1767225600000'); window.name = ''; } }); // what a stopped page leaves behind
  const again = async () => { await q.reload(); await menu.waitFor({ timeout: 30000 }); };
  await q.goto(live);
  await agree(q);
  await again();
  if (await came(1) !== 0) fail(`crash reports: a reload sent ${JSON.stringify(sent)}`);
  await q.evaluate(() => { window.name = 'stopped'; }); await again();
  if (await came(1) !== 1 || sent[0]?.name !== 'PageStopped') fail(`crash reports: a stopped page sent ${JSON.stringify(sent)}`);
  const error = async () => { await q.evaluate(() => new Promise((ok) => { const s = document.createElement('script'); s.src = '/made-up.js'; s.onload = ok; document.body.append(s); })); await q.waitForTimeout(500); };
  await error(); await again();
  if (await came(2) !== 2 || sent[1]?.name !== 'TypeError' || !/^madeUp:1:/.test(sent[1]?.frames[0]) || JSON.stringify(sent).includes('Street')) fail(`crash reports: an error sent ${JSON.stringify(sent)}`);
  await menu.click(); await q.getByText('Settings', { exact: true }).click();
  await q.getByRole('switch', { name: 'Crash reports' }).click();
  await error(); await again();
  if (await came(3) !== 2) fail('crash reports: one was sent after they were switched off');
  if (!process.exitCode) console.log('crash reports: sent for an error and a stopped page, not for a reload or once switched off');
  await c.close();
}

// R1: a job in a district with no data on the phone says so, never "No hydrants".
async function noData() {
  await p.locator('textarea, input').first().fill('-36.757, 144.279'); // Bendigo, District 2
  await p.getByText(/-36\.757/).first().click({ timeout: 15000 });
  await p.getByRole('tab', { name: 'Job' }).click({ timeout: 20000 });
  await p.waitForFunction(() => /No water data on the phone|No hydrants/.test(document.body.innerText), null, { timeout: 30000 });
  const t = await text();
  if (/No hydrants within/.test(t)) fail('Bendigo with no District 2: says "No hydrants" for want of data');
  else if (!/No water data on the phone for this place/.test(t)) fail('Bendigo with no District 2: no line saying there is no water data');
  else console.log('Bendigo, no District 2 on the phone: says there is no water data');
  await p.goto(url);
}

try {
  await p.goto(url);
  await agree(p, true);
  await job('12 Hancock Street Drysdale', '12 Hancock Street', 100);
  await job('Shell Road Ocean Grove', 'Shell Road', 400);
  await job('2 Mountjoy Parade Lorne', '2 Mountjoy Parade', 1000); // District 7, outside the old Geelong and Bellarine box (V1)
  await noData();
  await twoTabs();
  await located();
  await backAsks();
  await lookMap();
  await pastDeployment();
  await crashes();
  await ctx.setOffline(true);
  await job('12 Hancock Street Drysdale', '12 Hancock Street', 100); // the app and its files from storage
} catch (e) { fail(String(e).split('\n')[0]); }
if (errors.length) fail(`errors on the page: ${errors.slice(0, 3).join(' | ')}`);
await b.close(); server.close(); fs.rmSync(out, { recursive: true, force: true });
