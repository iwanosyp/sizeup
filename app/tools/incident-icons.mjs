// Makes the incident icons' map images (D22, docs/map-icons.md) from src/iconPaths.ts, the
// same shapes the screens draw: assets/incident/<icon>-<going|held>{,@2x,@3x}.png.
// Run by hand after changing a shape: node tools/incident-icons.mjs
// Needs Playwright and its Chromium, which are not in package.json: the images are committed.
import { mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { GLYPHS, TILE, tileSvg } from '../src/iconPaths.ts';

const { chromium } = createRequire(import.meta.url)('playwright');
const out = new URL('../assets/incident/', import.meta.url).pathname;
mkdirSync(out, { recursive: true });
const browser = await chromium.launch();
for (const scale of [1, 2, 3]) {
  const page = await browser.newPage({ deviceScaleFactor: scale });
  for (const g of Object.keys(GLYPHS)) for (const held of [false, true]) {
    await page.setContent(`<body style="margin:0;background:transparent">${tileSvg(g, held, TILE)}</body>`);
    await page.locator('svg').screenshot({ path: `${out}${g}-${held ? 'held' : 'going'}${scale > 1 ? `@${scale}x` : ''}.png`, omitBackground: true });
  }
  await page.close();
}
await browser.close();
console.log('wrote', out);
