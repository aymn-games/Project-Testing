// اختبارات روبوت التنظيف بالمتصفح (Playwright): node games/robo-cleaner/tests/e2e.mjs
// تشغّل سيرفر ملفات صغير من جذر المستودع وتفتح game.html بدون المنصة (بدون بث).
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.mp3': 'audio/mpeg', '.glb': 'model/gltf-binary', '.vrm': 'model/gltf-binary' };

let server, base, browser;
async function boot() {
  if (browser) return;
  server = http.createServer((req, res) => {
    const p = path.join(ROOT, decodeURIComponent(new URL(req.url, 'http://x').pathname));
    if (!p.startsWith(ROOT) || !fs.existsSync(p) || fs.statSync(p).isDirectory()) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { 'content-type': TYPES[path.extname(p)] || 'application/octet-stream' });
    fs.createReadStream(p).pipe(res);
  });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${server.address().port}`;
  browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
}
after(async () => { if (browser) await browser.close(); if (server) server.close(); });

const NOISE = /audio|decode/i;
// يفتح صفحة اللعبة. storage: مفاتيح localStorage إضافية، cfg: إعدادات تندمج فوق الافتراضي،
// setup: دالة تنشغّل بالصفحة قبل سكربتاتها، page: 'game.html' أو 'index.html'.
export async function withGame(fn, o = {}) {
  await boot();
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const page = await ctx.newPage();
  if (o.block) await ctx.route(o.block, r => r.abort());   // ملف ما يتحمّل (اختبار السقوط الآمن)
  const errors = [];
  page.on('pageerror', e => { if (!NOISE.test(String(e))) errors.push(String(e)); });
  await page.addInitScript(([storage, cfg, setupSrc]) => {
    if (!sessionStorage.getItem('__init')) {
      sessionStorage.setItem('__init', '1');
      localStorage.setItem('robo-tour-game', '1'); localStorage.setItem('robo-tour-settings', '1');
      localStorage.setItem('robo-cleaner-quality', '0');
      for (const [k, v] of Object.entries(storage || {})) localStorage.setItem(k, typeof v === 'string' ? v : JSON.stringify(v));
      if (cfg) localStorage.setItem('robo-cleaner-settings', JSON.stringify(cfg));
    }
    if (setupSrc) (0, eval)('(' + setupSrc + ')')();
  }, [o.storage || null, o.cfg || null, o.setup ? String(o.setup) : null]);
  await page.goto(`${base}/games/robo-cleaner/${o.page || 'game.html'}${o.query || ''}`);
  if ((o.page || 'game.html') === 'game.html') await page.waitForFunction(() => window.__robo && window.__robo.store, null, { timeout: 60000 });
  try { await fn(page, errors); } finally { await ctx.close(); }
  assert.deepEqual(errors, [], 'page errors');
}

// إعدادات أساسية مع مفتاح الإصدار (v:2)، فوقها أي تعديل
export const cfgWith = (extra) => ({ v: 2, ...extra });

const wait = (ms) => new Promise(r => setTimeout(r, ms));
export { wait };

// ---------------------------------------------------------------- الاختبارات
test('supermarket loads with default count', async () => {
  await withGame(async (page) => {
    assert.equal(await page.evaluate(() => __robo.shown), 1000000);
  });
});

test('store switches level', async () => {
  await withGame(async (page) => {
    await page.evaluate(() => __robo.store.setLevel('yard'));
    const r = await page.evaluate(() => ({ W: __robo.store.mask.W, H: __robo.store.mask.H, lv: __robo.store.level, smW: __robo.store.masks.supermarket.W }));
    assert.deepEqual(r, { W: 880, H: 256, lv: 'yard', smW: 720 });
  });
});

test('yard: start level resets counter', async () => {
  await withGame(async (page) => {
    await page.evaluate(() => __robo.startLevel('yard'));
    const r = await page.evaluate(() => ({ shown: __robo.shown, lv: __robo.level, x: __robo.S.x, z: __robo.S.z }));
    assert.deepEqual(r, { shown: 1000000, lv: 'yard', x: 20, z: 27 });
  });
});

test('yard: driving cleans', async () => {
  await withGame(async (page) => {
    await page.evaluate(() => __robo.startLevel('yard'));
    const before = await page.evaluate(() => __robo.shown);
    await page.keyboard.down('ArrowUp'); await wait(1500); await page.keyboard.up('ArrowUp');
    const r = await page.evaluate(() => ({ shown: __robo.shown, z: __robo.S.z }));
    assert.ok(r.shown < before, `shown ${r.shown} < ${before}`);
    assert.ok(r.z > 24.4 && r.z < 50, `z ${r.z}`);
  });
});

test('yard: auto play moves', async () => {
  await withGame(async (page) => {
    await page.evaluate(() => __robo.startLevel('yard'));
    const a = await page.evaluate(() => ({ x: __robo.S.x, z: __robo.S.z, shown: __robo.shown }));
    await page.keyboard.press('KeyT'); await wait(6000);
    const b = await page.evaluate(() => ({ x: __robo.S.x, z: __robo.S.z, shown: __robo.shown }));
    assert.ok(Math.hypot(b.x - a.x, b.z - a.z) > 5, `moved ${JSON.stringify([a, b])}`);
    assert.ok(b.shown < a.shown);
  });
});

test('supermarket still works', async () => {
  await withGame(async (page) => {
    await page.evaluate(() => { __robo.startLevel('yard'); __robo.startLevel('supermarket'); });
    assert.equal(await page.evaluate(() => __robo.shown), 1000000);
    await page.keyboard.down('ArrowUp'); await wait(3000); await page.keyboard.up('ArrowUp');
    const x = await page.evaluate(() => __robo.S.x), z = await page.evaluate(() => __robo.S.z);
    assert.ok(x >= -36 && x <= 36 && z >= -24 && z <= 24, `pos ${x},${z}`);
  });
});

test('yard: leaves scattered, sucked, capped on low tier', async () => {
  await withGame(async (page) => {
    await page.evaluate(() => __robo.startLevel('yard'));
    const n0 = await page.evaluate(() => __robo.store.yard.leaves.count());
    assert.ok(n0 > 300 && n0 <= 600, `leaves ${n0}`);
    await page.keyboard.down('ArrowUp'); await wait(2000); await page.keyboard.up('ArrowUp');
    const n1 = await page.evaluate(() => __robo.store.yard.leaves.count());
    assert.ok(n1 < n0, `${n1} < ${n0}`);
  });
});

// ---------------------------------------------------------------- تدفّق الليفلات والنقاط والحفظ
// نقاط وهمية: تعدّ استدعاءات reportMatchPoints بالصفحة (auth-client.js ما يقدر يستبدلها)
function fakeAuth() {
  window.__reports = 0;
  const fake = { reportMatchPoints() { window.__reports++; return Promise.resolve(null); }, reportRoundCompletion() { return Promise.resolve(null); } };
  Object.defineProperty(window, 'AGPAuth', { configurable: true, get: () => fake, set: () => {} });
}
const FLOW = { cfg: cfgWith({ winWait: 5 }), setup: fakeAuth };
const addPlayer = (page) => page.evaluate(() => window.__roboMatch.players.set('tiktok:a', { id: 'tiktok:a', name: 'a', helped: true }));
const cleanAll = (page) => page.evaluate(() => { const b = __robo.store.levelLayout.bounds; __robo.cleanAt((b.x0 + b.x1) / 2, (b.z0 + b.z1) / 2, 200); });
const waitWon = (page) => page.waitForFunction(() => __robo.won, null, { timeout: 60000 });
const waitLevel = (page, id) => page.waitForFunction((id) => __robo.level === id && !__robo.won, id, { timeout: 60000 });

test('flow: supermarket win → yard, reload keeps yard', async () => {
  await withGame(async (page) => {
    await addPlayer(page); await cleanAll(page); await waitWon(page);
    assert.match(await page.textContent('#winNext'), /الباحة/);
    await waitLevel(page, 'yard');
    assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('robo-cleaner-level')).level), 'yard');
    assert.equal(await page.evaluate(() => window.__reports), 1);
    await page.reload(); await page.waitForFunction(() => window.__robo && window.__robo.store, null, { timeout: 60000 });
    assert.equal(await page.evaluate(() => __robo.level), 'yard');
    assert.equal(await page.evaluate(() => window.__reports), 0);
  }, FLOW);
});

test('flow: reload during transition', async () => {
  await withGame(async (page) => {
    await addPlayer(page); await cleanAll(page); await waitWon(page);
    assert.equal(await page.evaluate(() => __robo.level), 'supermarket');
    await page.reload(); await page.waitForFunction(() => window.__robo && window.__robo.store, null, { timeout: 60000 });
    assert.equal(await page.evaluate(() => __robo.level), 'yard');
    assert.equal(await page.evaluate(() => window.__reports), 0);
    assert.equal(await page.evaluate(() => __robo.shown), 1000000);
  }, FLOW);
});

test('flow: stale save in yard starts a fresh yard', async () => {
  const old = Date.now() - 4 * 3600e3;
  await withGame(async (page) => {
    assert.equal(await page.evaluate(() => __robo.level), 'yard');
    assert.equal(await page.evaluate(() => __robo.shown), 1000000);
  }, { storage: { 'robo-cleaner-level': { level: 'yard' }, 'robo-cleaner-save-meta': { v: 1, id: 'x', t: old, map: 'supermarket', level: 'yard', W: 880, H: 256, shown: 5 } } });
});

test('flow: legacy save without level', async () => {
  await withGame(async (page) => {
    assert.equal(await page.evaluate(() => __robo.level), 'supermarket');
  }, { storage: { 'robo-cleaner-save-meta': { v: 1, id: 'x', t: Date.now(), map: 'supermarket', W: 720, H: 480, shown: 5 } } });
});

test('flow: final win in yard', async () => {
  await withGame(async (page) => {
    assert.equal(await page.evaluate(() => __robo.level), 'yard');
    await addPlayer(page); await cleanAll(page); await waitWon(page);
    assert.equal(await page.isVisible('#win'), true);
    assert.match(await page.textContent('#win'), /خلصت الليفلين/);
    assert.equal(await page.evaluate(() => window.__reports), 1);
    await page.click('#again');
    assert.equal(await page.evaluate(() => __robo.level), 'supermarket');
    assert.equal(await page.evaluate(() => localStorage.getItem('robo-cleaner-level')), null);
  }, { ...FLOW, storage: { 'robo-cleaner-level': { level: 'yard' } } });
});

// ---------------------------------------------------------------- المشهد السينمائي
const waitCine = (page) => page.waitForFunction(() => __robo.store.camOverride !== null, null, { timeout: 15000 });

test('cine: plays and ends in yard', async () => {
  await withGame(async (page) => {
    await addPlayer(page); await cleanAll(page); await waitWon(page);
    await waitCine(page);
    assert.equal(await page.isVisible('#skipCine'), true);
    await waitLevel(page, 'yard');
    assert.equal(await page.evaluate(() => __robo.store.camOverride), null);
    assert.equal(await page.isVisible('#skipCine'), false);
  }, FLOW);
});

test('cine: skip with Space', async () => {
  await withGame(async (page) => {
    await addPlayer(page); await cleanAll(page); await waitWon(page); await waitCine(page);
    await page.keyboard.press('Space');
    await page.waitForFunction(() => __robo.level === 'yard' && !__robo.won, null, { timeout: 3000 });
  }, FLOW);
});

test('cine: gift during cinematic applied after', async () => {
  await withGame(async (page) => {
    await addPlayer(page); await cleanAll(page); await waitWon(page); await waitCine(page);
    await page.evaluate(() => roboGift({ id: 'tiktok:b', name: 'x', giftName: 'Hand Hearts' }));
    await waitLevel(page, 'yard');
    await page.waitForFunction(() => __robo.shown > 1000000, null, { timeout: 15000 });
  }, FLOW);
});

// ---------------------------------------------------------------- شاشة الإعدادات
test('settings: level chip and restart from level 1', async () => {
  await withGame(async (page) => {
    await page.waitForSelector('#levelChip', { state: 'visible', timeout: 20000 });
    assert.match(await page.textContent('#levelChip'), /الباحة/);
    await page.click('#restartLvl');
    assert.equal(await page.isVisible('#levelChip'), false);
    assert.equal(await page.evaluate(() => localStorage.getItem('robo-cleaner-level')), null);
  }, { page: 'index.html', storage: { 'robo-cleaner-level': { level: 'yard' } } });
});

test('settings: no level chip without progress', async () => {
  await withGame(async (page) => {
    await page.waitForSelector('#page .rs-map, #page section, #foot button', { timeout: 20000 });
    assert.equal(await page.isVisible('#levelChip'), false);
  }, { page: 'index.html' });
});

// ---------------------------------------------------------------- إصلاحات المراجعة (وقت الانتقال بين الليفلين)
test('fix: viewer who gifts during the cinematic counts in the yard match', async () => {
  await withGame(async (page) => {
    await addPlayer(page); await cleanAll(page); await waitWon(page); await waitCine(page);
    await page.evaluate(() => roboGift({ id: 'tiktok:late', name: 'late', giftName: 'Rose' }));
    await waitLevel(page, 'yard');
    assert.equal(await page.evaluate(() => window.__roboMatch.players.has('tiktok:late')), true);
  }, FLOW);
});

test('fix: settings opened during the cinematic keep the game paused', async () => {
  await withGame(async (page) => {
    await addPlayer(page); await cleanAll(page); await waitWon(page); await waitCine(page);
    await page.click('#setBtn');
    await waitLevel(page, 'yard');
    await wait(500);
    assert.equal(await page.evaluate(() => __robo.paused), true);
  }, FLOW);
});

test('fix: R during the win screen does not restart the supermarket', async () => {
  await withGame(async (page) => {
    await addPlayer(page); await cleanAll(page); await waitWon(page);
    await page.keyboard.press('KeyR');
    await waitLevel(page, 'yard');
    assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('robo-cleaner-level')).level), 'yard');
  }, FLOW);
});

test('fix: game works and reaches the yard when the character file fails to load', async () => {
  await withGame(async (page) => {
    await addPlayer(page); await cleanAll(page); await waitWon(page);
    await waitLevel(page, 'yard');
    assert.equal(await page.evaluate(() => __robo.store.camOverride), null);
  }, { ...FLOW, block: '**/agp-vrm-characters.js' });
});

test('fix: yard countdown text says the yard is clean', async () => {
  await withGame(async (page) => {
    await page.evaluate(() => __robo.startLevel('yard'));
    assert.match(await page.evaluate(() => document.querySelector('#cd span').textContent), /الباحة/);
    await page.evaluate(() => __robo.startLevel('supermarket'));
    assert.match(await page.evaluate(() => document.querySelector('#cd span').textContent), /المحل/);
  });
});
