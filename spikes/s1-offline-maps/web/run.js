const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  for (const [label, throttle] of [['desktop', 1], ['phone-like (CPU x4 slower)', 4]]) {
    const ctx = await b.newContext({ viewport: { width: 412, height: 860 }, deviceScaleFactor: 1 });
    let blocked = 0;
    await ctx.route('**/*', r => r.request().url().startsWith('http://localhost:8123/') ? r.continue() : (blocked++, r.abort()));
    const page = await ctx.newPage();
    const cdp = await ctx.newCDPSession(page); await cdp.send('Emulation.setCPUThrottlingRate', { rate: throttle });
    page.on('pageerror', e => console.log('pageerror', e.message));
    await page.goto('http://localhost:8123/index.html');
    await page.waitForFunction(() => window.start);
    await page.evaluate(() => window.start('/bellarine.pmtiles', [144.575, -38.18], 12));
    const first = await page.evaluate(() => window.firstMs);
    const z15 = await page.evaluate(() => window.zoomTo([144.5707, -38.1734], 15));
    const z17 = await page.evaluate(() => window.zoomTo([144.5707, -38.1734], 17));
    const errs = await page.evaluate(() => window.errs || []);
    console.log(label, 'first map', Math.round(first), 'ms; jump to z15', Math.round(z15), 'ms; z17 (overzoom)', Math.round(z17), 'ms; outside requests blocked', blocked, 'errors', errs.slice(0, 3));
    if (throttle === 1) {
      await page.evaluate(() => window.zoomTo([144.575, -38.18], 12)); await page.screenshot({ path: '../shot-z12.png' });
      await page.evaluate(() => window.zoomTo([144.5707, -38.1734], 15)); await page.screenshot({ path: '../shot-z15.png' });
    }
    await ctx.close();
  }
  await b.close();
})();
