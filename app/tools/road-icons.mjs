// Makes the road marks' map images (N22, D46) from src/iconPaths.ts: assets/road/<kind>{,@2x,@3x}.png.
// Run by hand after changing a shape: node tools/road-icons.mjs
// Needs Playwright and its Chromium, which are not in package.json: the images are committed.
import { mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { ROAD_KEY_SVG, ROAD_MARK, ROAD_SVG } from '../src/iconPaths.ts';

const { chromium } = createRequire(import.meta.url)('playwright');
const out = new URL('../assets/road/', import.meta.url).pathname;
mkdirSync(out, { recursive: true });
const browser = await chromium.launch();
for (const scale of [1, 2, 3]) {
  const page = await browser.newPage({ deviceScaleFactor: scale });
  for (const [kind, shapes] of Object.entries({ ...ROAD_SVG, ...ROAD_KEY_SVG })) {
    await page.setContent(`<body style="margin:0;background:transparent"><svg xmlns="http://www.w3.org/2000/svg" width="${ROAD_MARK}" height="${ROAD_MARK}" viewBox="0 0 ${ROAD_MARK} ${ROAD_MARK}" style="display:block">${shapes}</svg>`);
    await page.locator('svg').screenshot({ path: `${out}${kind}${scale > 1 ? `@${scale}x` : ''}.png`, omitBackground: true });
  }
  await page.close();
}
await browser.close();
console.log('wrote', out);
