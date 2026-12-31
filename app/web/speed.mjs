// How fast the maps come up (`docs/speed-plan.md` (not in the public copy), step 1): node web/speed.mjs [DIST] [slow].
// Rebuilds the speed review's runs (`docs/speed-review-2026-12-30.md` (not in the public copy), How it was measured) in Chromium at 412 x 860,
// with a made-up job at 12 Hancock Street, Drysdale, in District 7, downloaded in setup from testMaps.mjs at full speed:
// - Stored: a first visit saves everything, then the network goes off and the page's processor is slowed 4 times,
//   as a stand-in for a phone. Five jobs, each timed from the tap: address rows after typing, map showing
//   (its style loaded) and map finished (its last quiet moment, with nothing more to draw). Then Menu, Map.
// - slow: a first visit with District 7 downloaded but the app itself not saved, at 10 Mbps with 60 ms delay and 4 Mbps with 150 ms: rows and map showing.
//   Up to a minute and a half a run.
// Also counts the maps built for each job, which doesn't vary between machines as times do.
// - first (step 8): a first visit at 10 and 4 Mbps, the time until the first screen shows and what it waited for.
// - smooth (step 6): with the processor slowed 4 times, the directions map open on a stored job and a made-up
//   north-westerly forecast, the main thread's script time, React's re-renders and the frames over 50 ms:
//   standing still with the wind calm and at 30 km/h, dragging the map, and a drive with a fix each second.
// DIST is a finished `web/build.sh` build; without it, one is made first. For looking at, not a pass or fail:
// times change too much between machines for scripts/check.mjs. Outside services are blocked, so there is no
// wind, closures or incidents on the map. Not a real phone, Android, Safari or real mobile signal.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { getDistrict7, HAVE, NEED, serveMaps } from './testMaps.mjs';

const args = process.argv.slice(2), slow = args.includes('slow'), smooth = args.includes('smooth'), first = args.includes('first');
const given = args.find((a) => !['slow', 'smooth', 'first'].includes(a));
let chromium;
for (const from of [import.meta.url, path.join(execFileSync('npm', ['root', '-g']).toString().trim(), 'x')]) {
  try { ({ chromium } = createRequire(from)('playwright')); break; } catch { /* next */ }
}
if (!chromium) { console.log('not run: no Playwright here'); process.exit(3); }
if (!HAVE) { console.log(NEED); process.exit(3); }
const app = path.join(path.dirname(new URL(import.meta.url).pathname), '..');
const dist = given ? path.resolve(given) : fs.mkdtempSync(path.join(os.tmpdir(), 'sizeup-speed-'));
if (!given) execFileSync('bash', [path.join(app, 'web/build.sh'), dist], { cwd: app, stdio: ['ignore', 'ignore', 'inherit'] });

const TYPES = { html: 'text/html', js: 'text/javascript', mjs: 'text/javascript', wasm: 'application/wasm', css: 'text/css', json: 'application/json', png: 'image/png', ttf: 'font/ttf' };
// The link is slowed here, in the server, as one link shared by every file: the browser's own slowing
// misses what the service worker fetches. link.bps 0 is full speed.
const link = { bps: 0, delay: 0, free: 0 };
/** A name with a content hash in it, such as index-598c…5f.js: its contents never change. */
const HASHED = /[.-][0-9a-f]{32}(@\dx)?\.[a-z0-9]+$/;

const send = async (r, p, part) => {
  const read = (o) => fs.createReadStream(p, { ...o, ...(part && { start: part.start, end: part.end }) });
  if (!link.bps) { read({}).pipe(r); return; }
  await new Promise((ok) => setTimeout(ok, link.delay));
  for await (const chunk of read({ highWaterMark: 16384 })) {
    // Each piece takes its turn on the link, after whatever was sent before it.
    if (!link.bps) { r.write(chunk); continue; } // the run that slowed it has ended
    const at = Math.max(Date.now(), link.free); link.free = at + (chunk.length * 8 * 1000) / link.bps;
    await new Promise((ok) => setTimeout(ok, link.free - Date.now()));
    if (!r.write(chunk)) await new Promise((ok) => r.once('drain', ok));
    if (r.destroyed) return;
  }
  r.end();
};
// A map file asked for in part answers with that part, as app.sizeup.au does (web/worker.ts).
const partOf = (q, p) => {
  const m = /^bytes=(\d+)-(\d*)$/.exec(q.headers.range ?? '');
  if (!m || !p.endsWith('.pmtiles')) return null;
  const size = fs.statSync(p).size, start = Number(m[1]), end = Math.min(m[2] ? Number(m[2]) : size - 1, size - 1);
  return start <= end ? { start, end, size } : null;
};
const server = http.createServer((q, r) => {
  let p = path.join(dist, decodeURIComponent(q.url.split('?')[0]));
  if (!p.startsWith(dist) || !fs.existsSync(p) || fs.statSync(p).isDirectory()) p = path.join(dist, 'index.html');
  const part = partOf(q, p);
  // SPEED_LOG=1: each request on the slowed link, with when it started and ended.
  if (process.env.SPEED_LOG && link.bps) { const t0 = Date.now(), name = path.basename(p); r.on('finish', () => console.error(`${String(t0 % 1e6).padStart(7)} ${String(Date.now() - t0).padStart(6)} ms ${name}${part ? ` ${part.start}-${part.end}` : ''}`)); }
  // Kept by the browser as app.sizeup.au says (web/worker.ts): a hashed name for good, the rest checked each time.
  const st = fs.statSync(p), tag = `"${st.size}-${st.mtimeMs}"`;
  if (!part && q.headers['if-none-match'] === tag) { r.writeHead(304, { ETag: tag }); r.end(); return; }
  r.writeHead(part ? 206 : 200, { 'Content-Type': TYPES[p.split('.').pop()] ?? 'application/octet-stream', 'Cross-Origin-Opener-Policy': 'same-origin', 'Cross-Origin-Embedder-Policy': 'require-corp',
    'Cache-Control': HASHED.test(p) ? 'public, max-age=31536000, immutable' : 'no-cache', ETag: tag, 'Content-Length': st.size,
    ...(part && { 'Content-Range': `bytes ${part.start}-${part.end}/${part.size}`, 'Content-Length': part.end - part.start + 1 }) });
  send(r, p, part).catch(() => r.destroy());
}).listen(0, '127.0.0.1');
await new Promise((ok) => server.on('listening', ok));
const url = `http://127.0.0.1:${server.address().port}/`;

const b = await chromium.launch();
const ADDRESS = '12 Hancock Street Drysdale', ROW = '12 Hancock Street';
const s = (ms) => (ms / 1000).toFixed(2);

/** A page that records each map it builds (web/maplibre.tsx), with outside services blocked. */
async function page() {
  const c = await b.newContext({ viewport: { width: 412, height: 860 }, geolocation: { latitude: -38.18, longitude: 144.56, accuracy: 8 }, permissions: ['geolocation'] });
  await c.route(/^https?:\/\/(?!127\.0\.0\.1)/, (r) => r.abort());
  await serveMaps(c);
  await c.addInitScript(() => { globalThis.__sizeupMaps = []; });
  const q = await c.newPage();
  q.setDefaultTimeout(300000);
  return { c, q, cdp: await c.newCDPSession(q) };
}
/** The notice, then setup, passed over step by step, as web/check.mjs does. */
const agree = async (q) => {
  await q.getByText('I understand').click();
  await q.getByTestId('setup-tab').click();
  await q.getByText('Setup, step 1 of 3').waitFor(); await q.getByText('Next', { exact: true }).click();
  await q.getByText('Setup, step 2 of 3').waitFor(); await q.getByTestId('setup-later').click();
  await q.getByText('Setup, step 3 of 3').waitFor(); await getDistrict7(q, 240000);
};
const now = (q) => q.evaluate(() => performance.now());
/** The maps built since t, once drawing has been quiet for 2 s (or `most` ms have passed). */
async function settled(q, t, most = slow ? 240000 : 30000) {
  const end = Date.now() + most;
  for (;;) {
    const m = await q.evaluate((t) => globalThis.__sizeupMaps.filter((x) => x.made >= t), t);
    // Building or throwing away a map counts as drawing. A map thrown away before it loaded is
    // counted as built, but not waited for; one that is still up must have loaded.
    const last = Math.max(0, ...m.flatMap((x) => [x.made, x.load ?? 0, x.gone ?? 0, ...x.idles]));
    const at = await now(q);
    const up = m.filter((x) => !x.gone);
    if ((up.length && up.every((x) => x.load) && at - last > 2000) || Date.now() > end) return m;
    await q.waitForTimeout(250);
  }
}
/** Rows, showing, finished and maps built, for one job typed from the address screen. */
async function job(q) {
  const field = q.locator('textarea, input').first();
  await field.waitFor();
  const typed = await now(q);
  await field.fill(ADDRESS);
  await q.getByText(ROW).first().waitFor();
  const rows = (await now(q)) - typed;
  const t = await now(q);
  // When directions, the nearest water and the rough map's notice first show, watched in the page.
  await q.evaluate(() => {
    const seen = (globalThis.__sizeupSeen = {}), mark = (k, yes) => { if (yes && !seen[k]) seen[k] = performance.now(); };
    clearInterval(globalThis.__sizeupWatch);
    globalThis.__sizeupWatch = setInterval(() => {
      mark('directions', document.querySelector('[data-testid^="locate-"]'));
      const r = !!document.querySelector('[data-testid="rough"]') || document.body.innerText.includes('Rough map only');
      mark('rough', r); if (seen.rough && !r) mark('street', true);
    }, 50);
  });
  await q.getByText(ROW).first().click();
  let m = await settled(q, t);
  // On a slow link the rough map can go quiet long before the rest: wait for directions, and the
  // street map over the rough one, then for the map to go quiet again.
  if (slow) {
    await q.waitForFunction(() => { const x = globalThis.__sizeupSeen; return x.directions && (!x.rough || x.street); }, null, { timeout: 240000, polling: 200 }).catch(() => {});
    m = await settled(q, t);
  }
  const seen = await q.evaluate(() => globalThis.__sizeupSeen);
  const at = (k) => (seen[k] ? seen[k] - t : null);
  // Showing: the first map to load, even one thrown away later. Finished: the last quiet moment of the maps still up.
  const shown = Math.min(...m.map((x) => x.load ?? Infinity)) - t;
  const done = Math.max(...m.filter((x) => !x.gone).flatMap((x) => [x.load ?? 0, ...x.idles])) - t;
  return { rows, shown, done, maps: m.length, directions: at('directions'), rough: at('rough'), street: at('street') };
}

/** A made-up Open-Meteo answer: the same wind every hour, from the north-west. */
function forecast(speed) {
  const t0 = Math.floor(Date.now() / 3600e3) * 3600, n = 13, all = (v) => Array(n).fill(v);
  const one = { time: t0, wind_speed_10m: speed, wind_gusts_10m: speed + 10, wind_direction_10m: 315, temperature_2m: 30, relative_humidity_2m: 20 };
  return JSON.stringify({ current: one, hourly: { time: all(0).map((_, i) => t0 + i * 3600), ...Object.fromEntries(Object.entries(one).filter(([k]) => k !== 'time').map(([k, v]) => [k, all(v)])) } });
}

/** Script time, re-renders and slow frames on the page over `ms`, while `act` runs. */
async function measure(q, cdp, ms, act = async () => {}) {
  const metric = async () => Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map((m) => [m.name, m.value]));
  await q.evaluate(() => {
    globalThis.__sizeupFrames = []; let last = performance.now();
    const f = (t) => { globalThis.__sizeupFrames.push(t - last); last = t; globalThis.__sizeupRaf = requestAnimationFrame(f); };
    globalThis.__sizeupRaf = requestAnimationFrame(f); globalThis.__sizeupCommits = 0;
  });
  await cdp.send('Profiler.enable'); await cdp.send('Profiler.start');
  const a = await metric(), t = Date.now();
  await Promise.all([act(), q.waitForTimeout(ms)]);
  const b = await metric(), took = (Date.now() - t) / 1000;
  // Where the script time went: the app (with React), or the map library.
  const { profile } = await cdp.send('Profiler.stop'), dt = new Map();
  profile.samples.forEach((id, i) => dt.set(id, (dt.get(id) ?? 0) + (profile.timeDeltas[i] ?? 0)));
  const by = { app: 0, map: 0 };
  for (const n of profile.nodes) { const u = n.callFrame.url; const k = /maplibre/.test(u) ? 'map' : /_expo|index-/.test(u) ? 'app' : null; if (k) by[k] += (dt.get(n.id) ?? 0) / 1e6; }
  const { frames, commits } = await q.evaluate(() => { cancelAnimationFrame(globalThis.__sizeupRaf); return { frames: globalThis.__sizeupFrames, commits: globalThis.__sizeupCommits }; });
  return { app: by.app / took, map: by.map / took, script: (b.ScriptDuration - a.ScriptDuration) / took, task: (b.TaskDuration - a.TaskDuration) / took, commits: commits / took, slow: frames.filter((x) => x > 50).length / took, worst: Math.max(...frames) };
}
const said = (name, m) => console.log(`${name.padEnd(30)} script ${(m.script * 100).toFixed(0).padStart(3)}% of the time (app ${(m.app * 100).toFixed(0)}%, map ${(m.map * 100).toFixed(0)}%), all work ${(m.task * 100).toFixed(0).padStart(3)}%, ${m.commits.toFixed(1).padStart(5)} re-renders a second, ${m.slow.toFixed(1)} frames over 50 ms a second (worst ${m.worst.toFixed(0)} ms)`);

const row = (name, xs) => console.log(`${name.padEnd(36)} ${xs.length ? `${s(Math.min(...xs))} to ${s(Math.max(...xs))} s` : 'none'}  (${xs.length} runs)`);
try {
  if (first) {
    console.log('First screen, first visit (the notice on show):');
    for (const [mbps, latency] of [[10, 60], [4, 150], [1.5, 300]]) {
      const { c, q } = await page();
      Object.assign(link, { bps: mbps * 1e6, delay: latency, free: 0 });
      const got = [];
      q.on('requestfinished', (r) => got.push(r.url().split('/').pop().split('?')[0]));
      const start = Date.now();
      await q.goto(url);
      await q.getByText('I understand').waitFor();
      const at = Date.now() - start;
      const fonts = got.filter((n) => n.endsWith('.ttf'));
      console.log(`  ${String(mbps).padStart(4)} Mbps: ${s(at)} s, after ${got.length} files, fonts among them: ${fonts.map((n) => n.replace(/\.[0-9a-f]{32}/, '')).join(', ') || 'none'}`);
      await c.close();
      Object.assign(link, { bps: 0, delay: 0, free: 0 });
    }
  } else if (smooth) {
    console.log('Directions map, stored job, processor slowed 4 times:');
    // Each wind in its own browser: a forecast is kept for 30 minutes.
    for (const wind of [0, 30]) {
      const { c, q, cdp } = await page();
      await c.route(/api\.open-meteo\.com/, (r) => r.fulfill({ status: 200, contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*' }, body: forecast(wind) }));
      // React reports each re-render of the screen to a developer tool, if one is there: this counts them.
      await c.addInitScript(() => { globalThis.__REACT_DEVTOOLS_GLOBAL_HOOK__ = { supportsFiber: true, isDisabled: false, renderers: new Map(), inject: () => 1, checkDCE: () => {}, onScheduleFiberRoot: () => {}, onCommitFiberUnmount: () => {}, onPostCommitFiberRoot: () => {}, onCommitFiberRoot: () => { globalThis.__sizeupCommits = (globalThis.__sizeupCommits ?? 0) + 1; } }; });
      await q.goto(url); await agree(q);
      await job(q); // saves District 7
      await cdp.send('Performance.enable');
      await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
      const open = async () => { await c.setGeolocation({ latitude: -38.18, longitude: 144.56, accuracy: 8 }); await q.goto(url); await job(q); await q.waitForTimeout(3000); };
      const w = wind ? `wind ${wind} km/h` : 'calm';
      await open(); said(`Still, ${w}`, await measure(q, cdp, 8000));
      const box = await q.locator('canvas').first().boundingBox(), mx = box.x + box.width / 2, my = box.y + box.height / 2;
      said(`Dragging, ${w}`, await measure(q, cdp, 4000, async () => {
        await q.mouse.move(mx, my); await q.mouse.down();
        for (let i = 0; i < 60; i++) { await q.mouse.move(mx + Math.sin(i / 6) * 120, my + Math.cos(i / 9) * 160); await q.waitForTimeout(16); }
        await q.mouse.up();
      }));
      // The job map, after Stop: P6 says each drag re-runs the screen.
      await q.getByText('Stop', { exact: true }).click(); await q.waitForTimeout(3000);
      said(`Job map dragging, ${w}`, await measure(q, cdp, 4000, async () => {
        await q.mouse.move(mx, my); await q.mouse.down();
        for (let i = 0; i < 60; i++) { await q.mouse.move(mx + Math.sin(i / 6) * 120, my + Math.cos(i / 9) * 160); await q.waitForTimeout(16); }
        await q.mouse.up();
      }));
      // The deployment map, as Menu, Map shows it (LookMap).
      await q.goto(url); await q.getByTestId('address-menu').click(); await q.getByTestId('menu-map').click(); await q.waitForTimeout(4000);
      said(`Map from the menu dragging, ${w}`, await measure(q, cdp, 4000, async () => {
        await q.mouse.move(mx, my); await q.mouse.down();
        for (let i = 0; i < 60; i++) { await q.mouse.move(mx + Math.sin(i / 6) * 120, my + Math.cos(i / 9) * 160); await q.waitForTimeout(16); }
        await q.mouse.up();
      }));
      // A drive towards the job from 3 km north, a fix a second at about 60 km/h.
      await open();
      said(`Driving, ${w}`, await measure(q, cdp, 12000, async () => {
        for (let i = 0; i < 12; i++) { await c.setGeolocation({ latitude: -38.15 + i * 0.00015, longitude: 144.57, accuracy: 8 }); await q.waitForTimeout(1000); }
      }));
      await c.close();
    }
  } else {
  // Stored.
  const { c, q, cdp } = await page();
  await q.goto(url); await agree(q);
  await job(q); // District 7 is in storage already
  // The app kept for no signal: the service worker waits for the first map's files, then stores it.
  await q.evaluate(() => Promise.race([navigator.serviceWorker.ready, new Promise((ok) => setTimeout(ok, 90000))]));
  await q.waitForFunction(() => !!navigator.serviceWorker.controller, null, { timeout: 90000 }).catch(() => {});
  await c.setOffline(true);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  const runs = [];
  for (let i = 0; i < 5; i++) { await q.goto(url); runs.push(await job(q)); }
  // Menu, Map, from the address screen.
  const look = [];
  for (let i = 0; i < 3; i++) {
    await q.goto(url); await q.getByTestId('address-menu').click();
    const t = await now(q); await q.getByTestId('menu-map').click();
    const m = await settled(q, t);
    look.push({ done: Math.max(...m.filter((x) => !x.gone).flatMap((x) => [x.load ?? 0, ...x.idles])) - t, maps: m.length });
  }
  console.log('Stored, no network, processor slowed 4 times:');
  row('Address rows after typing', runs.map((r) => r.rows));
  row('Address tapped to map showing', runs.map((r) => r.shown));
  row('Address tapped to map finished', runs.map((r) => r.done));
  row('Menu to Map, map finished', look.map((r) => r.done));
  console.log(`${'Maps built per job'.padEnd(36)} ${[...new Set(runs.map((r) => r.maps))].join(', ')}`);
  console.log(`${'Maps built per opening of Map'.padEnd(36)} ${[...new Set(look.map((r) => r.maps))].join(', ')}`);
  await c.close();

  if (slow) {
    console.log('Not stored, first visit:');
    for (const [mbps, latency] of [[10, 60], [4, 150]]) {
      const { c, q } = await page();
      Object.assign(link, { bps: mbps * 1e6, delay: latency, free: 0 });
      const start = Date.now();
      await q.goto(url); await agree(q);
      const typedAt = Date.now() - start;
      const r = await job(q);
      const or = (v) => (v === null ? 'not seen' : `${s(v)} s`);
      console.log(`  ${mbps} Mbps: address typed at ${s(typedAt)} s; rows ${s(r.rows)} s after typing. After the tap: map showing ${s(r.shown)} s, finished ${s(r.done)} s, ${r.maps} maps;`
        + ` rough map ${or(r.rough)}, street map over it ${or(r.street)}, directions ${or(r.directions)}`);
      await c.close();
      Object.assign(link, { bps: 0, delay: 0, free: 0 });
    }
  }
  }
} finally {
  await b.close(); server.close();
  if (!given) fs.rmSync(dist, { recursive: true, force: true });
}
