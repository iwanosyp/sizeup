// The app's screens for the front page of sizeup.au: node web/site-screens.mjs DIST [OUT]. OUT: ../site/static/screens.
// Walks a made-up job at a public hall in Chromium and saves each screen as a WebP. Run it again when a screen changes.
// DIST is a finished `web/build.sh` build. The wind is made up, and no real incident or warning is shown: those feeds
// are answered empty. The map, addresses and hydrants are District 7's real ones, downloaded in setup (tools/test-maps.sh first). Needs Playwright, and Python with Pillow.
import { execFile, execFileSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { getDistrict7, HAVE, NEED, serveMaps } from './testMaps.mjs';

const here = path.dirname(new URL(import.meta.url).pathname);
const [given, out = path.join(here, '../../site/static/screens')] = process.argv.slice(2);
if (!given) { console.log('usage: node web/site-screens.mjs DIST [OUT]'); process.exit(2); }
const dist = path.resolve(given), tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'sizeup-screens-'));
let chromium;
for (const from of [import.meta.url, path.join(execFileSync('npm', ['root', '-g']).toString().trim(), 'x')]) {
  try { ({ chromium } = createRequire(from)('playwright')); break; } catch { /* next */ }
}
if (!chromium) { console.log('not run: no Playwright here'); process.exit(3); }
if (!HAVE) { console.log(NEED); process.exit(3); }

const TYPES = { html: 'text/html', js: 'text/javascript', mjs: 'text/javascript', wasm: 'application/wasm', css: 'text/css', json: 'application/json', png: 'image/png', ttf: 'font/ttf' };
const server = http.createServer((q, r) => {
  let p = path.join(dist, decodeURIComponent(q.url.split('?')[0]));
  if (!p.startsWith(dist) || !fs.existsSync(p) || fs.statSync(p).isDirectory()) p = path.join(dist, 'index.html');
  r.writeHead(200, { 'Content-Type': TYPES[p.split('.').pop()] ?? 'application/octet-stream', 'Cross-Origin-Opener-Policy': 'same-origin', 'Cross-Origin-Embedder-Policy': 'require-corp' });
  fs.createReadStream(p).pipe(r);
}).listen(0, '127.0.0.1');
await new Promise((ok) => server.on('listening', ok));
const url = `http://127.0.0.1:${server.address().port}/`;

const hours = Array.from({ length: 13 }, (_, i) => Math.floor(Date.now() / 3600e3 + i) * 3600), all = (v) => hours.map(() => v);
const wind = { utc_offset_seconds: 39600, current: { time: hours[0], wind_speed_10m: 24, wind_gusts_10m: 38, wind_direction_10m: 315, temperature_2m: 27, relative_humidity_2m: 34 },
  hourly: { time: hours, wind_speed_10m: all(24), wind_gusts_10m: all(38), wind_direction_10m: hours.map((_, i) => (i < 4 ? 315 : 225)), temperature_2m: all(27), relative_humidity_2m: all(34) } };
const curl = (u) => new Promise((ok) => execFile('curl', ['-sSf', '--compressed', '-m', '15', u], { maxBuffer: 6e7, encoding: 'buffer' }, (e, b) => ok(e ? null : b)));
const none = JSON.stringify({ type: 'FeatureCollection', features: [], results: [], incidents: [] });
const answer = (u) => (u.startsWith('https://api.open-meteo.com/') ? JSON.stringify(wind) : /live\.sizeup\.au\/closures/.test(u) ? curl(u) : /incident|geojson/i.test(u) ? none : null);

const b = await chromium.launch(), missed = [];
const c = await b.newContext({ viewport: { width: 390, height: 780 }, deviceScaleFactor: 2, hasTouch: true, colorScheme: 'dark', timezoneId: 'Australia/Melbourne', geolocation: { latitude: -38.1885, longitude: 144.5562, accuracy: 6 }, permissions: ['geolocation'] });
await c.route(/^https?:\/\/(?!127\.0\.0\.1)/, async (r) => {
  const body = await answer(r.request().url());
  return body ? r.fulfill({ body, headers: { 'access-control-allow-origin': '*', 'cross-origin-resource-policy': 'cross-origin', 'content-type': 'application/json' } }) : r.abort();
});
await serveMaps(c);
const q = await c.newPage(), T = (id) => q.getByTestId(id), X = (t) => q.getByText(t, { exact: true }).first();
q.setDefaultTimeout(20000);
// A still position goes stale and shows as GPS lost, so it is given again every second.
let n = 0;
const gps = setInterval(() => c.setGeolocation({ latitude: -38.1885 + (n++ % 2) * 1e-6, longitude: 144.5562, accuracy: 6 }).catch(() => {}), 1000);
const shot = async (n, wait = 1500) => { await q.waitForTimeout(wait); await q.screenshot({ path: path.join(tmp, `${n}.png`) }); };
const step = async (n, f) => { try { await f(); } catch (e) { missed.push(`${n}: ${String(e).split('\n')[0]}`); await shot(`missed-${n}`, 0); } };
const fresh = async () => { await q.goto(url); await q.locator('textarea, input').first().waitFor(); };

await q.goto(url);
await q.getByText('I understand').click({ timeout: 40000 });
await T('setup-tab').click(); await X('Next').click(); await q.getByText('Setup, step 2 of 3').waitFor(); await T('setup-later').click(); await getDistrict7(q);
// Only now, so setup doesn't fetch the 216 MB: Offline maps then offers it, as it does on a phone.
const vic = await curl('https://maps.sizeup.au/vic-routing-manifest.json');
if (vic) await c.route('https://maps.sizeup.au/vic-routing-manifest.json', (r) => r.fulfill({ body: vic, headers: { 'access-control-allow-origin': '*', 'cross-origin-resource-policy': 'cross-origin', 'content-type': 'application/json' } }));
await step('address', async () => { await q.locator('textarea, input').first().fill('Drysdale Public Hall'); await shot('address', 4000); });
await step('directions', async () => {
  await q.getByText('Drysdale Public Hall').first().click();
  await q.getByText(/^\d+ min, [\d.]+ km$/).first().waitFor({ timeout: 30000 }); await shot('directions', 5000);
});
await step('job', async () => { await q.getByRole('tab', { name: 'Job' }).click(); await shot('job', 4000); });
await step('map', async () => {
  await q.getByRole('tab', { name: 'Map' }).click(); await T('stack-open').first().click(); await q.getByLabel('Job map').click(); await q.waitForTimeout(4000);
  await q.getByLabel(/^Hydrant 1/).first().click(); await shot('hydrant', 2500);
});
await step('wind', async () => { await q.getByLabel('Close', { exact: true }).first().click(); await T('wind-dot').first().click(); await shot('wind', 2000); });
await step('maps', async () => { await fresh(); await T('address-menu').click(); await shot('menu', 800); await X('Offline maps').click(); await q.waitForTimeout(1500);
  await q.mouse.move(195, 500); await q.mouse.wheel(0, 512); await shot('offline', 2000);
}); // scrolled past the note only a browser tab has
clearInterval(gps); await b.close(); server.close();

fs.mkdirSync(out, { recursive: true });
const keep = (process.env.ALL ? fs.readdirSync(tmp) : ['address.png', 'directions.png', 'job.png', 'hydrant.png', 'wind.png', 'offline.png']).filter((f) => fs.existsSync(path.join(tmp, f)));
execFileSync('python3', ['-c', 'import sys\nfrom PIL import Image\nfor a,b in zip(sys.argv[1::2],sys.argv[2::2]): Image.open(a).convert("RGB").save(b,"WEBP",quality=82,method=6)', ...keep.flatMap((f) => [path.join(tmp, f), path.join(out, f.replace('.png', '.webp'))])]);
for (const f of keep) console.log(f, `${Math.round(fs.statSync(path.join(out, f.replace('.png', '.webp'))).size / 1024)} KB`);
fs.rmSync(tmp, { recursive: true });
if (missed.length) { console.log(`missed: ${missed.join(' | ')}`); process.exitCode = 1; }
