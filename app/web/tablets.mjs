// Every main screen at tablet sizes (N27, D91): node web/tablets.mjs OUT [DIST] [1|2] [SIZE]. Walks a made-up job
// and deployment in Chromium at each size at once, saves a picture of each screen to OUT, and
// writes OUT/found.json (found1 or found2 for a half): controls off the screen or under 44 points, and the longest lines.
// DIST is a finished `web/build.sh` build; without it, one is made first (about 15 seconds), and needs District 7 (tools/test-maps.sh).
// 1 or 2 runs only that half, up to two minutes each; SIZE, such as android8-side, only that size.
// The wind is made up; closures, incidents and warnings are read live once with curl and shared, so
// the screens are full. Not part of scripts/check.mjs: it finds what to look at, it doesn't pass or fail.
import { execFile, execFileSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import { createRequire } from 'node:module';
import path from 'node:path';
import { getDistrict7, HAVE, NEED, serveMaps } from './testMaps.mjs';

const [out, given, half, only] = process.argv.slice(2);
if (!out) { console.log('usage: node web/tablets.mjs OUT [DIST]'); process.exit(2); }
const app = path.join(path.dirname(new URL(import.meta.url).pathname), '..');
let chromium;
for (const from of [import.meta.url, path.join(execFileSync('npm', ['root', '-g']).toString().trim(), 'x')]) {
  try { ({ chromium } = createRequire(from)('playwright')); break; } catch { /* next */ }
}
if (!chromium) { console.log('not run: no Playwright here'); process.exit(3); }
if (!HAVE) { console.log(NEED); process.exit(3); }
const dist = path.resolve(given ?? path.join(out, 'dist'));
if (!given) execFileSync('bash', [path.join(app, 'web/build.sh'), dist], { cwd: app, stdio: 'inherit' });
fs.mkdirSync(out, { recursive: true });

// Points, not pixels. The 8 inch Android size is a guess at a rugged truck tablet: check on a real one.
const SIZES = {
  phone: [412, 860],
  'phone-side': [780, 360], 'phone-side-small': [667, 375], // a browser tab only: the app is kept upright on a phone (R7, D117)
  'android8-side': [960, 600], 'android10-side': [1280, 800],
  'android8-up': [600, 960], 'ipad-up': [820, 1180], // a 10 inch Android upright is 800x1280, and an iPad sideways 1180x820
};
const TYPES = { html: 'text/html', js: 'text/javascript', mjs: 'text/javascript', wasm: 'application/wasm', css: 'text/css', json: 'application/json', png: 'image/png', ttf: 'font/ttf' };
const server = http.createServer((q, r) => {
  let p = path.join(dist, decodeURIComponent(q.url.split('?')[0]));
  if (!p.startsWith(dist) || !fs.existsSync(p) || fs.statSync(p).isDirectory()) p = path.join(dist, 'index.html');
  r.writeHead(200, { 'Content-Type': TYPES[p.split('.').pop()] ?? 'application/octet-stream', 'Cross-Origin-Opener-Policy': 'same-origin', 'Cross-Origin-Embedder-Policy': 'require-corp' });
  fs.createReadStream(p).pipe(r);
}).listen(0, '127.0.0.1');
await new Promise((ok) => server.on('listening', ok));
const url = `http://127.0.0.1:${server.address().port}/`;

const asked = new Map();
const live = (u) => { if (!asked.has(u)) asked.set(u, new Promise((ok) => execFile('curl', ['-sSf', '--compressed', '-m', '15', '-H', 'X-Sizeup-App: 1', u], { maxBuffer: 6e7, encoding: 'buffer' }, (e, b) => ok(e ? null : b)))); return asked.get(u); };
const hours = Array.from({ length: 13 }, (_, i) => Math.floor(Date.now() / 3600e3 + i) * 3600), all = (v) => hours.map(() => v);
const wind = { utc_offset_seconds: 39600, current: { time: hours[0], wind_speed_10m: 40, wind_gusts_10m: 62, wind_direction_10m: 315, temperature_2m: 34, relative_humidity_2m: 18 },
  hourly: { time: hours, wind_speed_10m: all(40), wind_gusts_10m: all(62), wind_direction_10m: hours.map((_, i) => (i < 5 ? 315 : 225)), temperature_2m: all(34), relative_humidity_2m: all(18) } };
const OK = /^https:\/\/(live\.sizeup\.au|(www\.)?emergency\.vic\.gov\.au|data\.emergency\.vic\.gov\.au)\//;

const measure = () => {
  const W = innerWidth, H = innerHeight, seen = (e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(e).visibility !== 'hidden' ? r : null; };
  const name = (e) => (e.getAttribute('aria-label') || e.innerText || '').replace(/\s+/g, ' ').slice(0, 60);
  const off = [], small = [], wide = [];
  for (const e of document.querySelectorAll('button,[role=button],[role=tab],[role=switch],[role=link],[role=radio]')) {
    const r = seen(e); if (!r || r.left >= W || r.right <= 0) continue;
    let scrolls = false; for (let q = e.parentElement; q; q = q.parentElement) if (/auto|scroll/.test(getComputedStyle(q).overflowY)) scrolls = true;
    if (r.right > W + 1 || r.left < -1 || (!scrolls && (r.bottom > H + 1 || r.top < -1))) off.push(name(e));
    if (r.height < 44 || r.width < 44) small.push(`${name(e)} ${Math.round(r.width)}x${Math.round(r.height)}`);
    if (r.width > 600 && r.width > W * 0.7) wide.push(`${name(e)} ${Math.round(r.width)}`);
  }
  // Characters on the longest line, for text of more than one line's worth.
  let chars = 0, line = '';
  for (const e of document.querySelectorAll('div[dir=auto],span')) {
    if (e.children.length || !e.innerText || !seen(e)) continue;
    const s = getComputedStyle(e), r = e.getBoundingClientRect(), rows = Math.round(r.height / parseFloat(s.lineHeight));
    const c = rows > 1 ? Math.round(e.innerText.length / rows) : e.innerText.length;
    if (c > chars) { chars = c; line = e.innerText.slice(0, 60); }
  }
  const c = [...document.querySelectorAll('canvas')].map((e) => seen(e)).filter((r) => r && r.left < W && r.right > 0).sort((a, b) => b.width * b.height - a.width * a.height)[0];
  return { off, small, wide, chars, line, map: c ? `${Math.round(c.width)}x${Math.round(c.height)}, ${Math.round((100 * c.width * c.height) / (W * H))}%` : null };
};

const b = await chromium.launch(), found = {};
async function walk(size, [width, height], more) {
  const c = await b.newContext({ viewport: { width, height }, hasTouch: true, geolocation: { latitude: -38.18, longitude: 144.56, accuracy: 8 }, permissions: ['geolocation'] });
  await c.route(/^https?:\/\/(?!127\.0\.0\.1)/, async (r) => {
    const u = r.request().url(), body = u.startsWith('https://api.open-meteo.com/') ? JSON.stringify(wind) : OK.test(u) ? await live(u) : null;
    return body ? r.fulfill({ body, headers: { 'access-control-allow-origin': '*', 'cross-origin-resource-policy': 'cross-origin', 'content-type': 'application/json' } }) : r.abort();
  });
  await serveMaps(c);
  const q = await c.newPage(), got = (found[size] ??= { errors: [], missed: [] });
  q.on('pageerror', (e) => got.errors.push(String(e).slice(0, 200)));
  q.setDefaultTimeout(12000);
  const shot = async (n, wait = 700) => { await q.waitForTimeout(wait); await q.screenshot({ path: path.join(out, `${size}-${n}.png`) }); got[n] = await q.evaluate(measure); };
  const step = async (n, f) => { try { await f(); } catch (e) { got.missed.push(`${n}: ${String(e).split('\n')[0].slice(0, 140)}`); await q.screenshot({ path: path.join(out, `${size}-missed-${n}.png`) }); } };
  // On a tablet the map and the job are both on the screen, and the menu is in the panel's foot (D94).
  const tablet = width !== 412, open = () => (tablet ? q.getByTestId('panel') : q.getByRole('tab', { name: 'Job' })).waitFor({ timeout: 25000 });
  const menu = () => (tablet ? q.getByRole('button', { name: 'Menu', exact: true }).last() : q.getByTestId('strip-menu')).click();
  const T = (id) => q.getByTestId(id), X = (t) => q.getByText(t, { exact: true }).first();
  const fresh = async () => { await q.goto(url); await q.locator('textarea, input').first().waitFor({ timeout: 30000 }); };
  const first = async () => {
    await step('setup', async () => {
      await q.getByText('I understand').waitFor({ timeout: 40000 }); await shot('01-notice');
      await q.getByText('I understand').click();
      await T('setup-tab').waitFor(); await shot('01b-setup-install'); await T('setup-tab').click();
      await q.getByText('Setup, step 1 of 3').waitFor(); await shot('02-setup-truck'); await X('Next').click();
      await q.getByText('Setup, step 2 of 3').waitFor(); await shot('03-setup-station'); await T('setup-later').click();
      await q.getByText('Setup, step 3 of 3').waitFor(); await shot('04-setup-maps'); await getDistrict7(q, 90000);
    });
    await step('address', async () => {
      await shot('05-address', 1500);
      await q.locator('textarea, input').first().fill('12 Hancock Street Drysdale'); await q.getByText('12 Hancock Street').first().waitFor({ timeout: 25000 }); await shot('06-address-list');
    });
    await step('job', async () => {
      await q.getByText('12 Hancock Street').first().click();
      await open(); await shot('07-directions', 8000);
      await T('stack-open').first().click(); await shot('08-directions-layers'); await q.getByTestId(/^stack-(close|open)$/).first().click();
      if (tablet) await T('panel-rows').evaluate((e) => { e.scrollTop = e.scrollHeight; }); else await q.getByRole('tab', { name: 'Job' }).click();
      await shot('09-job-page', 3000);
    });
    await step('job-menu', async () => {
      await menu(); await shot('10-job-menu');
      await q.getByLabel(/^Offline maps/).first().click(); await shot('11-offline-maps', 1500); await X('Back').click();
      await q.getByLabel(/^Settings/).first().click(); await shot('12-settings'); await X('Back').click();
      await q.getByLabel(/^Sources and about/).first().click(); await shot('13-sources'); await X('Back').click();
      await q.getByLabel(/^Move the pin/).first().click(); await shot('15-move-pin', 2500);
    });
    await step('look', async () => {
      await fresh(); await T('address-menu').click(); await shot('16-menu');
      await T('menu-map').click(); await T('deployment-map').waitFor(); await shot('17-map', 3500);
      await q.getByLabel('List of warnings and incidents').click(); await shot('18-warnings-list', 1500);
    });
    await step('deployment', async () => {
      await fresh(); await T('address-menu').click(); await X('Start a deployment').click();
      await T('deployment-map').waitFor(); await shot('19-deployment', 3500);
      await T('deployment-map').click({ button: 'right' }); await q.getByText('Where you held the map.', { exact: false }).waitFor(); await shot('20-mark');
      await X('Staging').click(); await q.getByText(/saved on this (phone|tablet)/).waitFor(); await shot('21-marked');
      if (tablet) { await q.getByTestId(/^list-/).first().click(); await shot('21b-mark-from-list', 1200); await q.getByLabel('Close', { exact: true }).first().click(); }
      await menu(); await shot('22-deployment-menu');
    });
    await step('past', async () => {
      await X('Finish deployment').click(); await X('Finish').click(); await T('just-finished').waitFor(); await T('just-finished').click();
      await shot('23-past', 2500);
    });
    // Turned while a job is open, as when a tablet comes out of its dock.
    await step('turn', async () => {
      await fresh(); await q.locator('textarea, input').first().fill('12 Hancock Street Drysdale'); await q.getByText('12 Hancock Street').first().click({ timeout: 25000 });
      await open(); await q.waitForTimeout(4000);
      await q.setViewportSize({ width: height, height: width }); await shot('24-turned', 2500);
      got.turned = await q.getByTestId('directions-room').count() ? 'the job is still open' : 'THE JOB WENT';
    });
  };
  const second = async () => {
    await q.getByText('I understand').click({ timeout: 40000 });
    await T('setup-tab').click(); await X('Next').click(); await q.getByText('Setup, step 2 of 3').waitFor(); await T('setup-later').click(); await T('setup-continue').click();
    // A keyboard takes about 300 points of a sideways tablet: an estimate, since Chromium has none.
    await step('keyboard', async () => {
      await q.locator('textarea, input').first().fill('High Street'); await q.waitForTimeout(2500);
      await q.setViewportSize({ width, height: height - 300 }); await shot('30-keyboard'); await q.setViewportSize({ width, height });
    });
    await step('job-more', async () => {
      await q.locator('textarea, input').first().fill('12 Hancock Street Drysdale'); await q.getByText('12 Hancock Street').first().click({ timeout: 25000 });
      await q.getByText(/^\d+ min, [\d.]+ km$/).first().waitFor({ timeout: 25000 }); await q.waitForTimeout(1500);
      await T('stack-open').first().click(); await q.getByLabel('Job map').click(); await shot('31-job-map', 3000);
      await q.getByLabel(/^Hydrant 1/).first().click(); await shot('32-hydrant'); await q.getByLabel('Close', { exact: true }).first().click();
      await T('wind-dot').first().click(); await shot('33-wind'); await T('wind-fold').first().click();
      await menu(); await q.getByLabel(/^Finish job/).last().click(); await shot('34-finish-job'); await X('Keep the job').click();
    });
    await step('settings', async () => {
      await fresh(); await T('address-menu').click(); await X('Settings').click();
      await q.getByLabel(/^Your station/).click(); await shot('35-station');
      await fresh(); await T('address-menu').click(); await X('Settings').click(); await q.getByLabel(/^Your area/).click(); await shot('36-area', 1500);
    });
    await step('grid', async () => {
      await fresh(); await T('address-menu').click(); await X('Start a deployment').click(); await T('deployment-map').waitFor(); await q.waitForTimeout(2500);
      await T('deployment-map').click({ button: 'right' }); await q.getByText('Where you held the map.', { exact: false }).waitFor(); await X('Staging').click(); await q.getByText(/saved on this (phone|tablet)/).waitFor();
      await q.getByRole('button', { name: 'Find a place' }).click(); await q.locator('textarea, input').first().fill('860 740'); await q.waitForTimeout(1500); await shot('37-grid-list');
      await q.getByText(/ km (north|south|east|west)[a-z-]* of the truck$/).first().click(); await T('grid-where').waitFor(); await shot('38-grid', 1500);
    });
    await step('past-more', async () => {
      await q.goto(url); await T('deployment-map').waitFor(); await menu();
      await X('Finish deployment').click(); await shot('39-finish-deployment'); await X('Finish').click(); await T('just-finished').click();
      await q.getByTestId(/^past-\d/).click(); await T('past-map').waitFor(); await shot('40-past-map', 2500);
      await q.getByRole('tab', { name: 'Timeline' }).click(); await shot('41-timeline');
    });
  };
  await q.goto(url);
  try { await (more ? second() : first()); } catch (e) { got.missed.push(String(e).split('\n')[0]); }
  await c.close();
}
// Four at a time: with more, the maps draw too slowly and come out blank.
const jobs = Object.entries(SIZES).flatMap(([k, v]) => [[k, v, false], [k, v, true]]).filter((j) => !half || j[2] === (half === '2')).filter((j) => !only || j[0] === only);
await Promise.all([1, 2, 3, 4].map(async () => { while (jobs.length) await walk(...jobs.shift()); }));
fs.writeFileSync(path.join(out, `found${half ?? ''}${only ?? ''}.json`), JSON.stringify(found, null, 1));
for (const [k, v] of Object.entries(found)) console.log(k, `${Object.keys(v).length - 2} screens`, v.errors.length ? `errors: ${v.errors.slice(0, 2).join(' | ')}` : '', v.missed.length ? `missed: ${v.missed.join(' | ')}` : '');
await b.close(); server.close();
