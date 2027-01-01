// Measures the practice sim's robot in its own frame.
// Modes: dump | clash | ext | shots
const { chromium } = require('playwright');
const fs = require('fs');
const PORT = process.env.PORT || '4020';
const MODE = process.argv[2] || 'dump';

(async () => {
  const b = await chromium.launch({
    args: ['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader'],
  });
  const pg = await b.newPage({ viewport: { width: 1280, height: 900 } });
  const errs = [];
  pg.on('pageerror', e => errs.push(String(e).split('\n')[0]));
  await pg.goto(`http://localhost:${PORT}/practice`, { waitUntil: 'domcontentloaded' });
  await pg.waitForTimeout(1500);
  const pw = pg.locator('input[type="password"]');
  if (await pw.count()) { await pw.fill('go8381'); await pw.press('Enter'); await pg.waitForTimeout(1500); }
  await pg.locator('button:has-text("Start")').first().click({ force: true });
  await pg.waitForTimeout(2600);

  const out = await pg.evaluate((mode) => {
    const tf = window.__tf;
    if (!tf || !tf.robot) return { error: 'no debug hook' };
    const r = tf.robot;
    const keepR = r.rotation.y, keepP = r.position.clone();
    const keepT = tf.turret ? tf.turret.rotation.y : 0;
    r.rotation.y = 0; r.position.set(0, 0, 0);
    if (tf.turret) tf.turret.rotation.y = 0;
    r.updateMatrixWorld(true);

    const THREE = tf.THREE || window.THREE;
    const items = [];
    r.traverse(o => {
      if (!o.isMesh || !o.geometry) return;
      o.geometry.computeBoundingBox();
      const bb = o.geometry.boundingBox.clone();
      bb.applyMatrix4(o.matrixWorld);
      items.push({
        t: o.geometry.type,
        n: o.name || '',
        b: [bb.min.x, bb.max.x, bb.min.y, bb.max.y, bb.min.z, bb.max.z],
      });
    });

    r.rotation.y = keepR; r.position.copy(keepP);
    if (tf.turret) tf.turret.rotation.y = keepT;
    r.updateMatrixWorld(true);

    if (mode === 'ext') {
      const x = [Infinity, -Infinity], z = [Infinity, -Infinity];
      let top = -Infinity; const over = [];
      for (const m of items) {
        x[0] = Math.min(x[0], m.b[0]); x[1] = Math.max(x[1], m.b[1]);
        z[0] = Math.min(z[0], m.b[4]); z[1] = Math.max(z[1], m.b[5]);
        top = Math.max(top, m.b[3]);
        if (m.b[0] < -8.74 - 0.02 || m.b[1] > 8.74 + 0.02
          || m.b[4] < -7.96 - 0.02 || m.b[5] > 7.96 + 0.02) over.push(m);
      }
      return { x, z, top: +top.toFixed(2), nOver: over.length, over: over.slice(0, 6) };
    }

    if (mode === 'clash') {
      const hits = [];
      const ov = (a, b2, i) => Math.min(a[2*i+1], b2[2*i+1]) - Math.max(a[2*i], b2[2*i]);
      for (let i = 0; i < items.length; i++) for (let j = i + 1; j < items.length; j++) {
        const A = items[i].b, B = items[j].b;
        const o = [ov(A, B, 0), ov(A, B, 1), ov(A, B, 2)];
        // A tolerance-sized overlap is modelling slop, not a part passing
        // through another. Only count ones with real volume to them.
        const vol = o[0] * o[1] * o[2];
        if (o[0] > 0.1 && o[1] > 0.1 && o[2] > 0.1 && vol > 1.0) {
          hits.push({ v: vol, o, A: items[i], B: items[j] });
        }
      }
      hits.sort((p, q) => q.v - p.v);
      return { meshes: items.length, clashes: hits.length, top: hits.slice(0, 6) };
    }
    return { meshes: items.length, items };
  }, MODE);

  if (out.items) {
    fs.writeFileSync(process.env.SP + '/meshes.json', JSON.stringify(out.items));
    console.log('meshes', out.meshes);
  } else if (MODE === 'clash') {
    console.log('meshes', out.meshes, 'clashes', out.clashes);
    for (const h of out.top) {
      console.log('  vol', h.v.toFixed(1), 'ov', h.o.map(v => v.toFixed(2)).join(','));
      console.log('    A', h.A.t, JSON.stringify(h.A.b.map(v => +v.toFixed(2))));
      console.log('    B', h.B.t, JSON.stringify(h.B.b.map(v => +v.toFixed(2))));
    }
  } else {
    console.log(JSON.stringify(out));
  }
  if (errs.length) console.log('PAGE ERRORS:', errs.slice(0, 3));
  await b.close();
})().catch(e => { console.error(String(e).split('\n')[0]); process.exit(1); });
