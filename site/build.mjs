// Builds sizeup.au into site/dist: plain HTML, one stylesheet, one script, and files.js, which the Worker carries.
//   node build.mjs            every page
//   node build.mjs --live     the same, but stops while something is still to settle
//   node build.mjs --preview  one self-contained file, dist-preview/index.html, to look at before it is live
import { copyFileSync, cpSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SHORT } from '../app/src/safety.ts';
import * as config from './config.mjs';
import { esc, PAGES, SITEMAP, UNDER_ABOUT } from './pages.mjs';

const here = dirname(fileURLToPath(import.meta.url)), app = join(here, '../app');
const atkinson = join(app, 'node_modules/@expo-google-fonts/atkinson-hyperlegible');
const FONTS = {
  'gentium-bold.ttf': join(app, 'assets/fonts/GentiumBookPlus-Bold.ttf'),
  'atkinson-regular.ttf': join(atkinson, '400Regular/AtkinsonHyperlegible_400Regular.ttf'),
  'atkinson-bold.ttf': join(atkinson, '700Bold/AtkinsonHyperlegible_700Bold.ttf'),
};
const LICENCES = { 'gentium-OFL.txt': join(app, 'assets/fonts/GentiumBookPlus-OFL.txt'), 'atkinson-OFL.txt': join(atkinson, 'LICENSE_FONT') };

/** What still has to be settled before the site can go live. */
export function blanks(c = config) {
  return [
    !c.CONTACT_WORKS && `CONTACT_WORKS: send a test email to ${c.CONTACT} and ${c.PRIVACY_CONTACT}, and see both arrive`,
  ].filter(Boolean);
}

const mark = () => readFileSync(join(app, 'assets/icon.svg'), 'utf8').replace(/<!--.*?-->\s*/s, '');
const nav = (id) => `<nav aria-label="Pages">${PAGES.filter((p) => p.nav).map((p) => `<a href="${p.id}.html"${p.id === id ? ' aria-current="page"' : p.id === 'about' && UNDER_ABOUT.includes(id) ? ' aria-current="true"' : ''}>${p.nav}</a>`).join('')}</nav>`;
const under = (id) => (UNDER_ABOUT.includes(id) ? `<nav class="under" aria-label="About">${UNDER_ABOUT.map((i) => PAGES.find((p) => p.id === i)).map((p) => `<a href="${p.id}.html"${p.id === id ? ' aria-current="page"' : ''}>${p.foot}</a>`).join('')}</nav>` : '');
const bar = (id) => `<div class="bar"><a class="mark" href="index.html"><img src="icon.svg" alt="" width="44" height="44"><span><b>Sizeup</b><small>${SHORT}</small></span></a>${nav(id)}</div>`;
/** Every page, in the same groups, on every page. */
const foot = (id) => `<footer><nav class="map" aria-label="All pages">${SITEMAP.map(([h, ids]) => `<div><h2>${h}</h2><ul>${ids.map((i) => PAGES.find((p) => p.id === i)).map((p) => `<li><a href="${p.id}.html"${p.id === id ? ' aria-current="page"' : ''}>${p.foot ?? p.nav}</a></li>`).join('')}</ul></div>`).join('')}</nav><p>Sizeup is made by a volunteer and is not from CFA or EMV. For warnings, check <a href="https://emergency.vic.gov.au/">VicEmergency</a>. In an emergency, call 000.</p></footer>`;

export function page(p) {
  const url = `${config.SITE}/${p.id === 'index' ? '' : p.id}`;
  let html = `<!DOCTYPE html>
<html lang="en-AU"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(p.title)}</title><meta name="description" content="${esc(p.about)}">
${p.id === '404' ? '<meta name="robots" content="noindex">' : `<link rel="canonical" href="${url}"><meta property="og:title" content="${esc(p.title)}"><meta property="og:description" content="${esc(p.about)}"><meta property="og:url" content="${url}">`}
<link rel="icon" href="icon.svg"><link rel="stylesheet" href="site.css"></head>
<body><a class="skip" href="#main">Skip to the page</a>${bar(p.id)}<main id="main">${under(p.id)}${p.body()}</main>${foot(p.id)}${p.id === 'index' ? '<script src="demo.js"></script><script src="screens.js"></script>' : ''}</body></html>
`;
  // Clean addresses, from the root, so the 404 page works at any depth.
  html = html.replace(/href="index\.html"/g, 'href="/"').replace(/href="(\w+)\.html"/g, 'href="/$1"').replace(/(href|src)="(site\.css|icon\.svg|demo\.js|screens\.js|screens\/\w+\.webp)"/g, '$1="/$2"');
  return html;
}

export function securityTxt(now = new Date()) {
  const until = new Date(now); until.setUTCMonth(until.getUTCMonth() + 11);
  return `Contact: mailto:${config.CONTACT}\nExpires: ${until.toISOString().slice(0, 10)}T00:00:00.000Z\nPreferred-Languages: en\nCanonical: ${config.SITE}/.well-known/security.txt\nPolicy: ${config.SITE}/security\n`;
}

export function build(out = join(here, 'dist')) {
  rmSync(out, { recursive: true, force: true });
  mkdirSync(join(out, 'fonts'), { recursive: true });
  mkdirSync(join(out, '.well-known'));
  cpSync(join(here, 'static'), out, { recursive: true });
  for (const [to, from] of Object.entries({ ...FONTS, ...LICENCES })) copyFileSync(from, join(out, 'fonts', to));
  writeFileSync(join(out, 'icon.svg'), mark());
  for (const p of PAGES) writeFileSync(join(out, `${p.id}.html`), page(p));
  writeFileSync(join(out, '.well-known/security.txt'), securityTxt());
  writeFileSync(join(out, 'sitemap.txt'), PAGES.filter((p) => p.id !== '404').map((p) => `${config.SITE}/${p.id === 'index' ? '' : p.id}\n`).join(''));
  carry(out);
}

const TYPES = { html: 'text/html; charset=utf-8', css: 'text/css; charset=utf-8', js: 'text/javascript; charset=utf-8', svg: 'image/svg+xml', txt: 'text/plain; charset=utf-8', ttf: 'font/ttf', webp: 'image/webp' };

/** The Worker's list of what it serves: text inside the file, fonts and pictures imported beside it. */
export function carry(out = join(here, 'dist')) {
  const files = readdirSync(out, { recursive: true, withFileTypes: true }).filter((f) => f.isFile() && f.name !== 'files.js').map((f) => relative(out, join(f.parentPath, f.name))).sort();
  const imports = [];
  const rows = files.map((f) => {
    const type = JSON.stringify(TYPES[f.split('.').pop()]);
    const path = JSON.stringify(f === 'index.html' ? '/' : `/${f.replace(/\.html$/, '')}`);
    if (!/\.(ttf|webp)$/.test(f)) return `  ${path}: [${JSON.stringify(readFileSync(join(out, f), 'utf8'))}, ${type}],`;
    imports.push(`import f${imports.length} from './${f}';`);
    return `  ${path}: [f${imports.length - 1}, ${type}],`;
  });
  writeFileSync(join(out, 'files.js'), `// Written by build.mjs.\n${imports.join('\n')}\nexport default {\n${rows.join('\n')}\n};\n`);
}

/** Every page in one file, switched by the part of the link after #. Fonts and the icon are carried inside. */
export function preview(out = join(here, 'dist-preview')) {
  const data = (f, type) => `data:${type};base64,${readFileSync(f).toString('base64')}`;
  let css = readFileSync(join(here, 'static/site.css'), 'utf8');
  for (const [name, from] of Object.entries(FONTS)) css = css.replace(`fonts/${name}`, data(from, 'font/ttf'));
  const icon = `data:image/svg+xml;base64,${Buffer.from(mark()).toString('base64')}`;
  const pages = PAGES.filter((p) => p.id !== '404').map((p) => `<div data-page="${p.id}"${p.id === 'index' ? '' : ' hidden'}>${bar(p.id)}<main>${under(p.id)}${p.body()}</main></div>`).join('\n');
  const html = `<!DOCTYPE html>
<html lang="en-AU"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Sizeup website draft</title>
<meta name="claude:search" content="A draft of the Sizeup website, for an app for fire crews. A landing page with a phone to tap through a made-up job, then pages for getting the app, data sources, privacy, security and reporting a problem. Black and platinum, with blue, turquoise and magenta.">
<style>${css}</style></head><body><p class="draft">Draft, not live. Email links and the policy wording aren't final.</p>${pages}${foot()}
<script>${readFileSync(join(here, 'static/demo.js'), 'utf8')}</script><script>${readFileSync(join(here, 'static/screens.js'), 'utf8')}</script>
<script>{const all=[...document.querySelectorAll('[data-page]')];const show=()=>{const h=location.hash.slice(1)||'index';if(!all.some(p=>p.dataset.page===h))return;all.forEach(p=>{p.hidden=p.dataset.page!==h});scrollTo(0,0)};addEventListener('hashchange',show);show()}</script>
</body></html>`.replace(/href="(\w+)\.html"/g, 'href="#$1"').replaceAll('src="icon.svg"', `src="${icon}"`).replace(/src="(screens\/\w+\.webp)"/g, (_, f) => `src="${data(join(here, 'static', f), 'image/webp')}"`);
  mkdirSync(out, { recursive: true });
  writeFileSync(join(out, 'index.html'), html);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const left = blanks();
  if (process.argv.includes('--live') && left.length) {
    console.error(`Not built. Still to settle in config.mjs:\n${left.map((b) => `  ${b}`).join('\n')}`);
    process.exit(1);
  }
  if (process.argv.includes('--preview')) preview(); else build();
  console.log(left.length ? `Built, not ready to go live:\n${left.map((b) => `  ${b}`).join('\n')}` : 'Built.');
}
