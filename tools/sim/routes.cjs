const { chromium } = require('playwright');
const PORT = process.env.PORT || '4020';
const ROUTES = ['/', '/matches', '/stats', '/league', '/norcal', '/scoring', '/scouting', '/telemetry', '/practice'];
(async () => {
  const b = await chromium.launch({ args: ['--no-sandbox','--use-gl=swiftshader','--enable-unsafe-swiftshader'] });
  let bad = 0;
  for (const r of ROUTES) {
    const pg = await b.newPage();
    const errs = [], f404 = [];
    pg.on('pageerror', e => errs.push(String(e).split('\n')[0]));
    pg.on('response', res => { if (res.status() >= 400 && !res.url().includes('_vercel')) f404.push(res.status() + ' ' + res.url()); });
    await pg.goto(`http://localhost:${PORT}${r}`, { waitUntil: 'domcontentloaded' });
    await pg.waitForTimeout(2200);
    if (errs.length || f404.length) { bad++; console.log(r, 'ERRORS', errs.slice(0,2), f404.slice(0,2)); }
    await pg.close();
  }
  console.log(bad ? `${bad} ROUTES WITH PROBLEMS` : 'ALL ROUTES CLEAN');
  await b.close();
})().catch(e => { console.error(String(e).split('\n')[0]); process.exit(1); });
