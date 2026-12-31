// S32: the same map in Chromium, with a photo host that is quick, then slow, then failing, then off.
// Zooms and moves, takes a picture about every quarter second, and counts pink: ground where nothing
// was drawn. 'today' is the map with no photo, to compare with. It shows how the browser's map behaves, not Android's.
//   node browser-check.cjs OUT MAPLIBRE_DIST PMTILES_JS [today|photo|views]
const { chromium } = require('playwright');
const fs = require('fs'), http = require('http'), path = require('path');
const { stripTypeScriptTypes } = require('module');
const [out, gl, pm] = process.argv.slice(2).map((p) => path.resolve(p));
const map = path.join(__dirname, 'app/assets/map');
const types = { '.mjs': 'text/javascript', '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html', '.json': 'application/json', '.webp': 'image/webp', '.png': 'image/png' };
let host = 'quick';
const page = `<!doctype html><link rel=stylesheet href=/gl/maplibre-gl.css><style>html,body,#m{margin:0;height:100%}</style><div id=m></div>
<script src=/pm.js></script><script type=module>
import * as gl from '/gl/maplibre-gl.mjs';
gl.setWorkerUrl(location.origin + '/gl/maplibre-gl-worker.mjs');
gl.addProtocol('pmtiles', new pmtiles.Protocol().tile);
import { layered, UNDER_ROADS } from '/style.js';
const o = location.origin, st = JSON.parse(JSON.stringify(layered(await (await fetch('/map/style.json')).json(), 'pmtiles://' + o + '/map/basemap.pmtiles', 'pmtiles://' + o + '/map/state.pmtiles', '#FF00C8')).replaceAll('asset://', o + '/map/'));
const mode = new URLSearchParams(location.search).get('mode');
const at = st.layers.findIndex((l) => l.id === UNDER_ROADS);
st.sources.wide = { type: 'raster', url: 'pmtiles://' + o + '/map/wide.pmtiles', tileSize: 256 };
st.sources.sharp = { type: 'raster', tiles: [o + '/tiles/{z}/{x}/{y}.webp'], tileSize: 256, minzoom: 14, maxzoom: 17 };
if (mode !== 'today') st.layers.splice(at, 0, { id: 'wide', type: 'raster', source: 'wide', paint: { 'raster-fade-duration': 0 } }, { id: 'sharp', type: 'raster', source: 'sharp', paint: { 'raster-fade-duration': 0 } });
window.m = new gl.Map({ container: 'm', style: st, center: [144.15, -38.25], zoom: 14, attributionControl: false });
m.on('error', () => {});
</script>`;
const server = http.createServer(async (q, r) => {
  const u = decodeURIComponent(q.url.split('?')[0]);
  if (u === '/style.js') { r.setHeader('content-type', 'text/javascript'); return r.end(stripTypeScriptTypes(fs.readFileSync(path.join(__dirname, 'app/style.ts'), 'utf8'))); }
  if (u === '/') { r.setHeader('content-type', 'text/html'); return r.end(page); }
  const t = u.match(/^\/tiles\/(\d+)\/(\d+)\/(\d+)\.webp$/);
  if (t) {
    if (host === 'off') return q.socket.destroy();
    if (host === 'slow') await new Promise((w) => setTimeout(w, 1500 + Math.random() * 2500));
    if (host === 'failing' && Math.random() < 0.5) { r.statusCode = 503; return r.end(); }
  }
  const f = t ? path.join(out, 'tiles', `${t[1]}-${t[2]}-${t[3]}.webp`) : u === '/pm.js' ? pm : u.startsWith('/gl/') ? path.join(gl, u.slice(4)) : path.join(map, u.slice(5));
  if (!fs.existsSync(f)) { r.statusCode = 404; return r.end(); }
  r.setHeader('content-type', types[path.extname(f)] ?? 'application/octet-stream');
  const all = fs.readFileSync(f), g = /bytes=(\d+)-(\d+)/.exec(q.headers.range ?? '');
  if (!g) return r.end(all);
  const b = all.subarray(+g[1], +g[2] + 1);
  r.statusCode = 206; r.setHeader('content-range', `bytes ${g[1]}-${+g[1] + b.length - 1}/${all.length}`); r.end(b);
});
const moves = [[0, 0, 17, 700], [0.012, 0.018, 17, 500], [0.012, 0.018, 12, 700], [-0.03, -0.02, 17, 900], [0.03, 0.02, 17, 0], [0, 0, 10, 700], [-0.02, 0.025, 18.5, 900]];
const only = process.argv[5];
// Where Alex's first recording went blank: outside the district, over the sea, zoomed far out.
const views = { state: [146, -37.5, 6], district: [144.2, -38.25, 8.5], 'near-10': [144.2, -38.2, 10.2], bannockburn: [144.17, -38.05, 12.5], 'bannockburn-close': [144.17, -38.05, 16.5], bay: [144.7, -38.27, 11], patch: [144.15, -38.25, 15] };
(async () => {
  await new Promise((r) => server.listen(0, r));
  const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const p = await b.newPage({ viewport: { width: 412, height: 860 } });
  const pixels = await b.newPage();
  const pink = (png) => pixels.evaluate(async (s) => {
    const i = new Image(); i.src = 'data:image/png;base64,' + s; await i.decode();
    const c = document.createElement('canvas'); c.width = i.width; c.height = i.height; const x = c.getContext('2d'); x.drawImage(i, 0, 0);
    const d = x.getImageData(0, 0, c.width, c.height).data; let n = 0;
    for (let k = 0; k < d.length; k += 4) if (d[k] > 230 && d[k + 1] < 40 && d[k + 2] > 170) n++;
    return n / (d.length / 4);
  }, png.toString('base64'));
  if (only === 'views') {
    for (const mode of ['today', 'photo']) {
      host = 'quick';
      await p.goto(`http://localhost:${server.address().port}/?mode=${mode}`);
      await p.waitForFunction(() => window.m?.loaded(), null, { timeout: 30000 });
      for (const [name, [lon, lat, zoom]] of Object.entries(views)) {
        await p.evaluate(([x, y, z]) => m.jumpTo({ center: [x, y], zoom: z }), [lon, lat, zoom]);
        await p.waitForTimeout(300);
        await p.waitForFunction(() => m.loaded() && m.areTilesLoaded(), null, { timeout: 15000 });
        const png = await p.screenshot();
        fs.writeFileSync(path.join(out, `view-${mode}-${name}.png`), png);
        console.log(mode, name, `${((await pink(png)) * 100).toFixed(1)}% pink`);
      }
    }
    await b.close(); server.close(); process.exit(0);
  }
  for (const [mode, h] of [['today', 'off'], ['photo', 'quick'], ['photo', 'slow'], ['photo', 'failing'], ['photo', 'off']]) {
    if (only && only !== mode) continue;
    host = h;
    await p.goto(`http://localhost:${server.address().port}/?mode=${mode}`);
    await p.waitForFunction(() => window.m?.loaded(), null, { timeout: 30000 });
    await p.waitForTimeout(2500);
    let worst = 0, n = 0, some = 0, at = 'opening'; const by = {};
    const look = async (name) => { const png = await p.screenshot(); n++; const f = await pink(png); if (f > 0.005) { some++; by[at] = Math.max(by[at] ?? 0, Math.round(f * 100)); } if (f > worst) { worst = f; fs.writeFileSync(path.join(out, `worst-${mode}-${host}.png`), png); } if (name) fs.writeFileSync(path.join(out, name), png); };
    for (const [dy, dx, zoom, ms] of moves) {
      at = `to zoom ${zoom}`;
      await p.evaluate(([y, x, z, d]) => { const to = { center: [144.15 + x, -38.25 + y], zoom: z }; d ? m.easeTo({ ...to, duration: d }) : m.jumpTo(to); }, [dy, dx, zoom, ms]);
      const end = Date.now() + ms + 700;
      while (Date.now() < end) { await look(); await p.waitForTimeout(100); }
    }
    await look(`end-${mode}-${host}.png`);
    console.log(`${mode}, host ${host}: ${n} pictures, ${some} with pink, most ${(worst * 100).toFixed(1)}%`, JSON.stringify(by));
  }
  await b.close(); server.close(); process.exit(0);
})();
