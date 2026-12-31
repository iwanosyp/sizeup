// Makes the public buildings' map images (D80) from src/iconPaths.ts:
// assets/place/<group>{,@2x,@3x}.png. Run by hand after changing a shape: node tools/place-icons.mjs
// Needs Playwright and its Chromium, which are not in package.json: the images are committed.
import { mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { PLACE_GLYPHS, placeSvg } from '../src/iconPaths.ts';

const { chromium } = createRequire(import.meta.url)('playwright');
const out = new URL('../assets/place/', import.meta.url).pathname;
mkdirSync(out, { recursive: true });
const browser = await chromium.launch();
for (const scale of [1, 2, 3]) {
  const page = await browser.newPage({ deviceScaleFactor: scale });
  for (const g of Object.keys(PLACE_GLYPHS)) {
    await page.setContent(`<body style="margin:0;background:transparent">${placeSvg(g)}</body>`);
    await page.locator('svg').screenshot({ path: `${out}${g}${scale > 1 ? `@${scale}x` : ''}.png`, omitBackground: true });
  }
  await page.close();
}
await browser.close();
console.log('wrote', out);
