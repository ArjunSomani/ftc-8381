const { chromium } = require('playwright');
const PORT = process.env.PORT || '4020';
const MODE = process.argv[2] || '3d';
(async () => {
  const b = await chromium.launch({ args: ['--no-sandbox','--use-gl=swiftshader','--enable-unsafe-swiftshader'] });
  const pg = await b.newPage({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 2 });
  const errs = [];
  pg.on('pageerror', e => errs.push(String(e).split('\n')[0]));
  await pg.goto(`http://localhost:${PORT}/practice`, { waitUntil: 'domcontentloaded' });
  await pg.waitForTimeout(1500);
  const pw = pg.locator('input[type="password"]');
  if (await pw.count()) { await pw.fill('go8381'); await pw.press('Enter'); await pg.waitForTimeout(1500); }
  await pg.locator('button:has-text("Start")').first().click({ force: true });
  await pg.waitForTimeout(3000);
  if (MODE === '2d') {
    const btn = pg.locator('button:has-text("Top-down")').first();
    if (await btn.count()) { await btn.click({ force: true }); await pg.waitForTimeout(1500); }
    else {
      const alt = pg.locator('button').filter({ hasText: /2D|Top/ }).first();
      if (await alt.count()) { await alt.click({ force: true }); await pg.waitForTimeout(1500); }
    }
  }
  await pg.locator('canvas').first().screenshot({ path: process.env.SP + `/v-${MODE}.png` });
  console.log('ok', errs.length ? errs.slice(0,2) : '');
  await b.close();
})().catch(e => { console.error(String(e).split('\n')[0]); process.exit(1); });
