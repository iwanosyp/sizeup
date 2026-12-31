import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { CONTACT, PRIVACY_LEAD, PRIVACY_PARTS, runs } from '../../app/src/policy.ts';
import { CANT, CHANGED, DOWNLOADS, HOW_DOWNLOADS, HOW_PARTS, STAYS, WHAT, WHO_PARTS } from '../../app/src/about.ts';
import { SOURCES } from '../../app/src/sources.ts';
import { serve } from '../serve.mjs';
import { blanks, build, securityTxt } from '../build.mjs';
import { esc, PAGES, SCREENS, SITEMAP } from '../pages.mjs';

const out = mkdtempSync(join(tmpdir(), 'sizeup-site-'));
after(() => rmSync(out, { recursive: true, force: true }));
build(out);
const read = (f) => readFileSync(join(out, f), 'utf8');
const html = readdirSync(out).filter((f) => f.endsWith('.html'));

test('every page is built, and every link and file on it exists', () => {
  assert.equal(html.length, PAGES.length);
  for (const f of html) for (const [, , to] of read(f).matchAll(/(href|src)="([^"]*)"/g)) {
    if (/^(https:|mailto:|#)/.test(to)) continue;
    assert.ok(to.startsWith('/'), `${f}: ${to}`);
    assert.ok(existsSync(join(out, to === '/' ? 'index.html' : /\.\w+$/.test(to) ? to : `${to}.html`)), `${f} points to ${to}, which is not there`);
  }
  for (const [, to] of read('site.css').matchAll(/url\(([^)]+)\)/g)) assert.ok(existsSync(join(out, to)), to);
});

test('every page says who it is not from, and points to VicEmergency for warnings (G3, D68)', () => {
  for (const f of html) {
    assert.match(read(f), /For warnings, check VicEmergency\./, f);
    assert.match(read(f), /is not from CFA or EMV/, f);
    assert.doesNotMatch(read(f), /unofficial|not a warning service/i, f);
  }
});

test('the privacy and sources pages carry all of the app\'s own lists', () => {
  assert.ok(read('privacy.html').includes(esc(PRIVACY_LEAD)));
  for (const s of PRIVACY_PARTS) for (const r of s.p.flat().flatMap(runs)) assert.ok(read('privacy.html').includes(esc(r.text)), `${s.h}: ${r.text}`);
  assert.doesNotMatch(read('privacy.html'), /\*\*/);
  for (const [what, from] of SOURCES) assert.ok(read('data.html').includes(esc(from)), what);
});

test('the front page, How it works and Who makes Sizeup carry the app\'s own words, with links that work here (D121)', () => {
  const has = (f, parts) => { for (const s of parts) for (const r of [s.h, ...s.p.flat()].flatMap(runs)) assert.ok(read(f).includes(esc(r.text)), `${f}: ${r.text}`); };
  has('index.html', [CANT, STAYS]); assert.ok(read('index.html').includes(esc(WHAT)));
  has('how.html', [HOW_DOWNLOADS, ...HOW_PARTS]); for (const t of DOWNLOADS.flat()) assert.ok(read('how.html').includes(esc(t)), t);
  has('about.html', WHO_PARTS);
  assert.ok(read('data.html').includes(esc(CHANGED)));
  for (const f of ['index.html', 'how.html', 'about.html']) assert.doesNotMatch(read(f), /<main.*\*\*|<main.*href="https:\/\/sizeup\.au/s, f);
  assert.match(read('how.html'), /href="\/data">Sources and licences/);
});

test('every page has the same footer, with every page in it once', () => {
  assert.deepEqual(SITEMAP.flatMap(([, ids]) => ids).sort(), PAGES.map((p) => p.id).filter((i) => i !== '404').sort());
  const foot = (f) => read(f).match(/<footer>.*<\/footer>/s)[0].replace(/ aria-current="page"/, '');
  for (const f of html) assert.equal(foot(f), foot('index.html'), f);
});

test('What\'s new and Sources sit under About in the header', () => {
  for (const f of ['about.html', 'new.html', 'data.html']) {
    assert.match(read(f), /<a href="\/about" aria-current="(page|true)">About<\/a>/, f);
    assert.match(read(f), /<nav class="under"/, f);
  }
  assert.doesNotMatch(read('get.html'), /class="under"/);
});

test('the front page has a picture of each screen, with words for it', () => {
  for (const [f, , , alt] of SCREENS) {
    assert.ok(existsSync(join(out, `screens/${f}.webp`)), f);
    assert.ok(alt.length > 20, f);
  }
  assert.match(read('files.js'), /"\/screens\/job\.webp": \[f\d+, "image\/webp"\]/);
});

test('the waitlist is an email the visitor sends, one for each phone, and the privacy policy covers it (D108)', () => {
  const get = read('get.html');
  for (const phone of ['Android', 'iPhone']) assert.ok(get.includes(`href="mailto:${CONTACT}?subject=${encodeURIComponent(`Waitlist: ${phone}`)}&amp;body=`), phone);
  assert.doesNotMatch(get, /<(form|input)/);
  assert.match(read('privacy.html'), /If you join the waitlist/);
});

test('how often each feed is read matches the app', () => {
  const src = (f) => readFileSync(new URL(`../../app/src/${f}`, import.meta.url), 'utf8');
  assert.match(src('incidentsStore.ts'), /EVERY_MS = 2 \* 60_000/);
  assert.match(src('hotspotsStore.ts'), /EVERY_MS = 10 \* 60_000/);
  assert.match(src('warningsStore.ts'), /EVERY_MS = 2 \* 60_000/);
  assert.match(src('warningsStore.ts'), /AREAS_MS = 15 \* 60_000/);
  assert.match(src('warnings.ts'), /KEEP_MS = 24 \* 3600_000/);
  assert.match(src('weatherStore.ts'), /FRESH_MS = 30 \* 60_000/);
  assert.match(src('weather.ts'), /STALE_MS = 3 \* 3600_000/);
  assert.match(src('roads.ts'), /CLOSURES_MS = 5 \* 60_000/);
  assert.match(src('roads.ts'), /CLOSURES_STALE_MS = 3 \* 3600_000/);
  assert.match(src('hotspots.ts'), /HOURS = 12/);
  assert.match(src('packs.ts'), /CHECK_MS = 24 \* 3600_000/);
});

test('nothing loads from another site, and there are no em dashes', () => {
  for (const f of html) {
    assert.doesNotMatch(read(f), /<(script|link|img|iframe)[^>]+(src|href)="https?:(?!\/\/sizeup\.au)/, f);
    assert.doesNotMatch(read(f), /\u2014/, f);
  }
});

test('a live build is refused while the inbox is not settled', () => {
  assert.equal(blanks({ CONTACT_WORKS: false }).length, 1);
  assert.equal(blanks({ CONTACT_WORKS: true }).length, 0);
});

test('security.txt runs out within a year', () => {
  const until = Date.parse(securityTxt(new Date('2026-12-26')).match(/Expires: (.*)/)[1]);
  assert.ok(until > Date.parse('2026-12-26') && until < Date.parse('2027-12-26'));
});

test('the Play listing fits its limits and says it is not from government', () => {
  const md = readFileSync(new URL('../../docs/store-listing.md', import.meta.url), 'utf8');
  const [name, short, full] = [...md.matchAll(/```text\n([\s\S]*?)\n```/g)].map((m) => m[1]);
  assert.ok(name.length <= 30, `name ${name.length}`);
  assert.ok(short.length <= 80, `short ${short.length}`);
  assert.ok(full.length <= 4000, `full ${full.length}`);
  assert.match(full, /not from CFA or EMV/);
  assert.match(full, /for warnings, check VicEmergency/i);
  assert.match(full, /does not represent any government/);
  assert.doesNotMatch(md, /\u2014/);
});

test('the Worker serves the pages, redirects www, and answers 404 for the rest', async () => {
  // The fonts are imported by the Worker's own bundler, so leave them out here.
  const js = read('files.js').replace(/^import .*$/gm, '').replace(/\[f\d+,/g, "['',");
  const files = (await import(`data:text/javascript,${encodeURIComponent(js)}`)).default;
  const get = (path, init) => serve(files, new Request(`https://sizeup.au${path}`, init));
  for (const p of PAGES.filter((x) => x.id !== '404')) {
    const r = get(p.id === 'index' ? '/' : `/${p.id}`);
    assert.equal(r.status, 200, p.id);
    assert.ok((await r.text()).includes(`<title>${esc(p.title)}</title>`), p.id);
  }
  assert.equal(get('/privacy.html').status, 200);
  assert.equal(get('/.well-known/security.txt').headers.get('content-type'), 'text/plain; charset=utf-8');
  for (const bad of ['/nope', '/404', '/constructor', '/files.js']) assert.equal(get(bad).status, 404, bad);
  assert.equal(get('/', { method: 'POST' }).status, 405);
  const www = serve(files, new Request('https://www.sizeup.au/privacy'));
  assert.equal(www.headers.get('location'), 'https://sizeup.au/privacy');
  assert.equal(serve(files, new Request('http://sizeup.au/get')).headers.get('location'), 'https://sizeup.au/get');
  // Without this Cloudflare adds its analytics script to every page.
  assert.match(get('/').headers.get('cache-control'), /no-transform/);
});

test('no inline styles or scripts, which the security header would block', () => {
  for (const f of html) assert.doesNotMatch(read(f), / style="|<style|<script(?! src)| on\w+="/, f);
});

test('the privacy policy gives the privacy address, and reports go to support', () => {
  assert.match(read('privacy.html'), /mailto:privacy@sizeup\.au/);
  assert.doesNotMatch(read('privacy.html'), /support@/);
  assert.match(read('report.html'), /mailto:support@sizeup\.au/);
  assert.match(securityTxt(), /mailto:support@sizeup\.au/);
});
