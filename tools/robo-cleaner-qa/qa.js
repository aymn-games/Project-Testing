// فحص شامل للعبة «روبوت التنظيف» بمتصفح حقيقي (Playwright) قبل رفعها للموقع.
// التشغيل من أي مكان (يشغّل خادم ملفات محلي بنفسه ويقفله بعد الفحص):
//   node tools/robo-cleaner-qa/qa.js [اسم الفحص ...]
// أو على خادم شغال: QA_URL=http://localhost:8799 node tools/robo-cleaner-qa/qa.js
// يطبع PASS/FAIL لكل فحص، ويحفظ صور الفشل في tools/robo-cleaner-qa/out/
const { chromium, devices } = require('playwright');
const fs = require('fs'), path = require('path');

const http = require('http');
const ROOT = path.resolve(__dirname, '..', '..');
let BASE = process.env.QA_URL ? process.env.QA_URL.replace(/\/$/, '') + '/games/robo-cleaner/' : null;

// خادم ملفات بسيط من جذر المشروع (أثبت من python http.server اللي كان يعلق بنص الفحص)
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif', '.svg': 'image/svg+xml', '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg', '.wav': 'audio/wav', '.glb': 'model/gltf-binary', '.vrm': 'application/octet-stream', '.woff2': 'font/woff2', '.ico': 'image/x-icon' };
function serve() {
  return new Promise((resolve) => {
    const srv = http.createServer((req, res) => {
      let rel; try { rel = decodeURIComponent(new URL(req.url, 'http://x').pathname); } catch (e) { res.writeHead(400); return res.end(); }
      let f = path.join(ROOT, path.normalize(rel));
      if (!f.startsWith(ROOT)) { res.writeHead(403); return res.end(); }
      fs.stat(f, (err, st) => {
        if (!err && st.isDirectory()) { f = path.join(f, 'index.html'); try { st = fs.statSync(f); } catch (e) { err = e; } }
        if (err) { res.writeHead(404); return res.end('not found'); }
        const type = TYPES[path.extname(f).toLowerCase()] || 'application/octet-stream';
        const range = /bytes=(\d*)-(\d*)/.exec(req.headers.range || '');
        if (range) {   // الصوت يطلب أجزاء من الملف
          const start = range[1] ? +range[1] : 0, end = range[2] ? +range[2] : st.size - 1;
          res.writeHead(206, { 'Content-Type': type, 'Content-Range': 'bytes ' + start + '-' + end + '/' + st.size, 'Content-Length': end - start + 1, 'Accept-Ranges': 'bytes' });
          return fs.createReadStream(f, { start, end }).pipe(res);
        }
        res.writeHead(200, { 'Content-Type': type, 'Content-Length': st.size, 'Accept-Ranges': 'bytes', 'Cache-Control': 'no-store' });
        if (req.method === 'HEAD') return res.end();
        fs.createReadStream(f).pipe(res);
      });
    });
    srv.listen(0, '127.0.0.1', () => resolve(srv));
  });
}
let server = null;
const OUT = path.join(__dirname, 'out'); fs.mkdirSync(OUT, { recursive: true });
const ONLY = process.argv.slice(2);
const results = [];
let browser;

// ------------------------------------------------------------------ أدوات
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
async function waitFor(p, fn, arg, { timeout = 20000, every = 200 } = {}) {
  const t0 = Date.now(); let v;
  while (Date.now() - t0 < timeout) { v = await p.evaluate(fn, arg); if (v) return v; await sleep(every); }
  return v;
}
function near(a, b, tol) { return Math.abs(a - b) <= tol; }
// صفحة جديدة: تجمع أخطاء الكونسول والطلبات الفاشلة، وتبدأ بإعدادات نظيفة
async function page({ url = 'game.html?new=1', cfg = null, device = null, keepStorage = null } = {}) {
  const ctx = keepStorage || await browser.newContext(device ? { ...devices[device] } : { viewport: { width: 1280, height: 720 } });
  if (!keepStorage) {
    // الفحص ما يكلّم أي خادم برا (لا خادم المنصة ولا تيك توك): بس الخادم المحلي ومكتبة الرسم (three.js)
    const local = new URL(BASE).host;
    await ctx.route('**/*', (r) => { const h = new URL(r.request().url()).host; return h === local || h === 'cdn.jsdelivr.net' ? r.continue() : r.abort('blockedbyclient'); });
    if (ctx.routeWebSocket) await ctx.routeWebSocket(/.*/, (ws) => ws.close());
  }
  const p = await ctx.newPage();
  const errors = [], bad = [];
  p.on('pageerror', e => errors.push('pageerror: ' + e.message));
  p.on('console', m => { if (m.type() === 'error' && !/ERR_BLOCKED_BY_CLIENT|WebSocket connection to|ERR_FAILED/.test(m.text())) errors.push('console: ' + m.text()); });   // اللي حجبناه نحن (خوادم برا) مو خطأ باللعبة
  p.on('requestfailed', r => { const u = r.url(); if (new URL(u).host === new URL(BASE).host && !/favicon/.test(u)) bad.push('failed ' + u + ' ' + (r.failure() || {}).errorText); });
  p.on('response', r => { if (r.status() >= 400 && !/favicon|\/api\//.test(r.url())) bad.push(r.status() + ' ' + r.url()); });
  if (!keepStorage) await ctx.addInitScript((c) => {
    if (sessionStorage.getItem('qa-init')) return; sessionStorage.setItem('qa-init', '1');
    localStorage.clear();
    // بدون شرح أول مرة وبدون صوت (أسرع وأثبت)
    localStorage.setItem('robo-tour-game', '1'); localStorage.setItem('robo-tour-settings', '1');
    localStorage.setItem('robo-cleaner-sound', JSON.stringify({ on: false, vol: 0 }));
    if (c) localStorage.setItem('robo-cleaner-settings', JSON.stringify(c));
  }, cfg);
  try { await p.goto(BASE + url, { waitUntil: 'load' }); } catch (e) { await sleep(2000); await p.goto(BASE + url, { waitUntil: 'load', timeout: 60000 }); }
  if (url.startsWith('game')) {
    const ok = await waitFor(p, () => !!(window.__robo && window.__robo.store), null, { timeout: 60000 });
    if (!ok) throw new Error('اللعبة ما اشتغلت خلال 60 ثانية');
    await p.evaluate(() => { try { window.__robo.store.quality.set(0); } catch (e) {} });   // أخف رسومات = فحص أسرع
    await sleep(500);
  }
  return { p, ctx, errors, bad };
}
const shown = (p) => p.evaluate(() => window.__robo.shown);
const idle = (p, timeout = 30000) => waitFor(p, () => !window.__robo.busy, null, { timeout });
const fullCfg = async (p) => p.evaluate(async () => { const m = await import('./robo-config.js'); return m.defaultCfg(); });

async function test(name, fn) {
  if (ONLY.length && !ONLY.some(o => name.includes(o))) return;
  const t0 = Date.now(); let ctx = null;
  try {
    const r = await fn((c) => { ctx = c; return c; });
    results.push({ name, ok: true, ms: Date.now() - t0, note: r || '' });
    console.log('PASS', name, r ? '— ' + r : '');
  } catch (e) {
    results.push({ name, ok: false, ms: Date.now() - t0, note: e.message });
    console.log('FAIL', name, '—', e.message);
    if (ctx && ctx.p) { try { await ctx.p.screenshot({ path: path.join(OUT, name.replace(/[^\w-]+/g, '_') + '.png') }); } catch (x) {} }
  } finally { if (ctx && ctx.ctx) await ctx.ctx.close().catch(() => {}); }
}
function assert(c, msg) { if (!c) throw new Error(msg); }
function clean(c, what = '') { const e = [...c.errors, ...c.bad]; assert(!e.length, (what ? what + ': ' : '') + e.slice(0, 4).join(' | ')); }

// ------------------------------------------------------------------ الفحوص
(async () => {
  if (!BASE) { server = await serve(); BASE = 'http://127.0.0.1:' + server.address().port + '/games/robo-cleaner/'; }
  browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] });

  await test('settings: تفتح بدون أخطاء وكل الأقسام والصور موجودة', async (keep) => {
    const c = keep(await page({ url: 'index.html' }));
    await sleep(1500);
    const info = await c.p.evaluate(() => ({
      secs: [...document.querySelectorAll('#page .rs-sec')].map(s => (s.querySelector('h2,h3,b') || {}).textContent),
      broken: [...document.images].filter(i => i.complete && i.naturalWidth === 0 && i.src).map(i => i.src),
      dir: getComputedStyle(document.body).direction,
      overflow: document.documentElement.scrollWidth > innerWidth + 1,
    }));
    assert(info.secs.length >= 6, 'عدد الأقسام ' + info.secs.length);
    assert(!info.broken.length, 'صور مكسورة: ' + info.broken.join(', '));
    assert(info.dir === 'rtl', 'الاتجاه ' + info.dir);
    assert(!info.overflow, 'فيه تمرير أفقي');
    clean(c);
    return info.secs.length + ' أقسام';
  });

  await test('settings: قاعدة الصفوف (العنوان يمين والتحكم يسار)', async (keep) => {
    const c = keep(await page({ url: 'index.html' }));
    await sleep(1000);
    const badRows = await c.p.evaluate(() => [...document.querySelectorAll('.rs-row')].filter(r => r.offsetParent).map(r => {
      const lab = r.querySelector('.rs-label'), ctl = [...r.children].find(x => x !== lab);
      if (!lab || !ctl || !lab.textContent.trim()) return null;
      const R = r.getBoundingClientRect(), L = lab.getBoundingClientRect(), C = ctl.getBoundingClientRect();
      const st = getComputedStyle(r);
      const sameLine = Math.abs((L.top + L.bottom) / 2 - (C.top + C.bottom) / 2) < Math.max(L.height, C.height);
      const okSides = L.right > C.right && (R.right - L.right) < 40 && (C.left - R.left) < 60;
      return (st.display === 'flex' && okSides) || !sameLine ? null : (lab.textContent.trim().slice(0, 30));
    }).filter(Boolean));
    assert(!badRows.length, 'صفوف مخالفة: ' + badRows.join('، '));
  });

  await test('settings: تعديل الرقم يوصل للعبة، و«ابدأ اللعب» يفتحها', async (keep) => {
    const c = keep(await page({ url: 'index.html' }));
    await sleep(800);
    await c.p.click('text=500 ألف');
    await sleep(300);
    await Promise.all([c.p.waitForURL(/game\.html/), c.p.click('#rsGo')]);
    await waitFor(c.p, () => !!(window.__robo && window.__robo.store), null, { timeout: 60000 });
    await sleep(800);
    const n = await shown(c.p);
    assert(near(n, 500000, 2), 'العدّاد ' + n);
    const txt = await c.p.textContent('#count');
    assert(txt.replace(/,/g, '') == String(n), 'المكتوب ' + txt + ' والرقم ' + n);
    clean(c);
  });

  await test('settings: إعدادات محفوظة خربانة ما تكسر اللعبة', async (keep) => {
    const junk = { v: 1, startCount: -5, coverage: 'abc', winWait: 99999, gifts: [{ gid: 'x' }, null, { gid: 5655, label: 'وردة', amount: -1, kind: 'weird' }], likes: { on: true, per: 0, amount: 'NaN' }, follow: null, share: 7 };
    const c = keep(await page({ cfg: junk }));
    await sleep(1200);
    const n = await shown(c.p);
    assert(n === 1000000, 'العدّاد ' + n);
    await c.p.evaluate(() => roboLikes(500, { id: 'tiktok:l', name: 'l' })); await sleep(500);
    clean(c);
  });

  await test('game: تفتح والعدّاد مليون وما فيه أخطاء أو ملفات ناقصة', async (keep) => {
    const c = keep(await page());
    await sleep(1500);
    const n = await shown(c.p);
    assert(n === 1000000, 'العدّاد يبدأ من ' + n);
    clean(c);
  });

  await test('game: كل ملفات الأصوات والصور موجودة', async (keep) => {
    const c = keep(await page());
    const miss = await c.p.evaluate(async () => {
      const list = [...new Set([...document.querySelectorAll('img')].map(i => i.src).filter(u => u.startsWith(location.origin)))];
      const m = await import('./robo-config.js');
      for (const g of [...m.DEF_SABOTAGE, ...m.DEF_HELP]) list.push(m.giftImg(g));
      const snd = ['vacuum','bump','round-start','milestone','announce-bad','toilet-up','splat','flush','announce-good','bot-spawn','bot-done','lion','likes','tick','cancel','win','cheer','pause','resume','settings','click'];
      for (const s of snd) list.push(new URL('sounds/' + s + '.mp3', location.href).href);
      const out = [];
      for (const u of list) { try { const r = await fetch(u, { method: 'HEAD' }); if (!r.ok) out.push(r.status + ' ' + u); } catch (e) { out.push('ERR ' + u); } }
      return out;
    });
    assert(!miss.length, miss.join(' | '));
  });

  await test('game: القيادة تنظف والعدّاد ينقص', async (keep) => {
    const c = keep(await page());
    const a = await shown(c.p);
    await c.p.keyboard.down('ArrowUp'); await sleep(2500); await c.p.keyboard.up('ArrowUp');
    await sleep(300);
    const b = await shown(c.p);
    assert(b < a - 500, 'قبل ' + a + ' بعد ' + b);
    clean(c);
    return '-' + (a - b).toLocaleString('en-US');
  });

  await test('gifts: كل مساعد ينقص كميته بالضبط', async (keep) => {
    const c = keep(await page());
    const cfg = await fullCfg(c.p); const out = [];
    for (const g of cfg.gifts.filter(x => x.kind === 'good' && x.amount !== 'all')) {
      await idle(c.p); const a = await shown(c.p);
      await c.p.evaluate((g) => roboGift({ id: 'tiktok:u-' + g.gid, name: 'فاحص', giftId: g.gid, giftName: g.names[0] }), g);
      await sleep(300); await idle(c.p, 40000);
      const d = a - await shown(c.p);
      assert(near(d, g.amount, Math.max(40, g.amount * 0.003)), g.label + ': نقص ' + d + ' والمفروض ' + g.amount);
      out.push(g.label + ' ✓');
    }
    clean(c);
    return out.join('، ');
  });

  await test('gifts: كل مخرّب يزيد كميته', async (keep) => {
    const c = keep(await page());
    const cfg = await fullCfg(c.p); const out = [];
    // نبدأ من أرض نظيفة عشان الطين يبان ويتحسب كامل
    await c.p.evaluate(() => roboGift({ name: 'م', giftName: 'Lion' }));
    await waitFor(c.p, () => window.__robo.shown === 0, null, { timeout: 60000 }); await idle(c.p);
    for (const g of cfg.gifts.filter(x => x.kind === 'bad')) {
      await idle(c.p); const a = await shown(c.p);
      await c.p.evaluate((g) => roboGift({ id: 'tiktok:b-' + g.gid, name: 'مخرّب', giftId: g.gid, giftName: g.names[0] }), g);
      await sleep(400); await idle(c.p, 40000);
      const d = await shown(c.p) - a;
      // جزء صغير ممكن يطيح تحت الروبوت فينشفط على طول
      assert(d <= g.amount + 20 && d >= g.amount * 0.97 - 600, g.label + ': زاد ' + d + ' والمفروض ' + g.amount);
      out.push(g.label + ' +' + d.toLocaleString('en-US'));
    }
    clean(c);
    return out.join('، ');
  });

  await test('gifts: التعرّف بالاسم بدون رقم الهدية (عربي وإنجليزي)', async (keep) => {
    const c = keep(await page());
    const names = ['وردة', 'Rose', 'Galaxy', 'مجرة', 'زرافة', 'Heart In Your Hands', 'قلبي بين يديك', 'Whale Diving', 'الغوص مع الحيتان', 'TikTok', 'Money Gun', 'Glowing Jellyfish', 'Future Encounter', 'Hand Hearts', 'قلب وأيادي'];
    // نتحقق إن كل اسم حرّك العدّاد بالاتجاه الصح
    const cfg = await fullCfg(c.p); const bad = [];
    for (const n of names) {
      const g = cfg.gifts.find(x => x.names.some(y => y.toLowerCase() === n.toLowerCase()));
      assert(g, 'الاسم «' + n + '» مو بالقائمة');
      await idle(c.p); const a = await shown(c.p);
      await c.p.evaluate((n) => roboGift({ id: 'tiktok:n-' + n, name: 'x', giftName: n }), n);
      await sleep(400); await idle(c.p, 40000);
      const d = await shown(c.p) - a;
      if (g.kind === 'good' ? d >= 0 : d <= 0) bad.push(n + ' (' + d + ')');
    }
    assert(!bad.length, 'ما اشتغلت: ' + bad.join('، '));
    clean(c);
  });

  await test('gifts: الكومبو (×1 ثم ×3) ينحسب 3 بس، والتكرار بنفس msgId ينحسب مرة', async (keep) => {
    const c = keep(await page());
    await idle(c.p); let a = await shown(c.p);
    // خادم المنصة: حدث واحد نهائي لكل كومبو بعدده الكامل. كومبو ×5 ثم ×7 من نفس المشاهد = 12 وردة
    await c.p.evaluate(() => { roboGift({ id: 'tiktok:combo', name: 'c', giftId: 5655, giftName: 'Rose', giftValue: 1, repeatCount: 5 }); roboGift({ id: 'tiktok:combo', name: 'c', giftId: 5655, giftName: 'Rose', giftValue: 1, repeatCount: 7 }); });
    await sleep(300); await idle(c.p);
    let d = a - await shown(c.p);
    assert(near(d, 12000, 60), 'كومبو ×5 ثم ×7 نقص ' + d + ' والمفروض 12,000');
    // أحداث خام بالتسلسل (فيها repeatEnd): ×1 ثم ×3 ثم النهاية = 3 بس
    a = await shown(c.p);
    await c.p.evaluate(() => { roboGift({ id: 'tiktok:raw', name: 'r', giftId: 5655, giftName: 'Rose', repeatCount: 1, repeatEnd: false }); roboGift({ id: 'tiktok:raw', name: 'r', giftId: 5655, giftName: 'Rose', repeatCount: 3, repeatEnd: false }); roboGift({ id: 'tiktok:raw', name: 'r', giftId: 5655, giftName: 'Rose', repeatCount: 3, repeatEnd: true }); });
    await sleep(300); await idle(c.p);
    d = a - await shown(c.p);
    assert(near(d, 3000, 40), 'التسلسل الخام نقص ' + d + ' والمفروض 3000');
    a = await shown(c.p);
    await c.p.evaluate(() => { const ev = { id: 'tiktok:dup', name: 'd', giftId: 5655, giftName: 'Rose', msgId: 'm-1' }; roboGift(ev); roboGift(ev); });
    await sleep(300); await idle(c.p);
    d = a - await shown(c.p);
    assert(near(d, 1000, 40), 'التكرار نقص ' + d + ' والمفروض 1000');
    clean(c);
  });

  await test('gifts: هدية مو بالقائمة تساعد حسب سعرها', async (keep) => {
    const c = keep(await page());
    await idle(c.p); const a = await shown(c.p);
    await c.p.evaluate(() => roboGift({ id: 'tiktok:o', name: 'o', giftId: 999999, giftName: 'Some New Gift', giftValue: 20 }));
    await sleep(300); await idle(c.p);
    const d = a - await shown(c.p);
    assert(near(d, 2000, 40), 'نقص ' + d + ' والمفروض 20×100=2000');
    clean(c);
  });

  await test('stream: اللايكات (100 = -1000) والمتابعة (+1000) والمشاركة مقفلة افتراضياً', async (keep) => {
    const c = keep(await page());
    await c.p.evaluate(() => roboGift({ name: 'م', giftName: 'Lion' }));
    await waitFor(c.p, () => window.__robo.shown === 0, null, { timeout: 60000 }); await idle(c.p);
    // نوسّخ شوي عشان اللايكات تلقى شي تنظفه
    await c.p.evaluate(() => roboGift({ id: 'tiktok:s', name: 's', giftId: 8972, giftName: 'Glowing Jellyfish' })); await sleep(400); await idle(c.p);
    let a = await shown(c.p);
    await c.p.evaluate(() => { roboLikes(60, { id: 'tiktok:l1', name: 'l1' }); roboLikes(30, { id: 'tiktok:l2', name: 'l2' }); });
    await sleep(500); await idle(c.p);
    assert(await shown(c.p) === a, '90 تكبيسة غيّرت العدّاد');
    await c.p.evaluate(() => roboLikes(15, { id: 'tiktok:l3', name: 'l3' }));
    await sleep(500); await idle(c.p);
    let d = a - await shown(c.p);
    assert(near(d, 1000, 40), '105 تكبيسة نقصت ' + d);
    a = await shown(c.p);
    await c.p.evaluate(() => roboFollow({ id: 'tiktok:f1', name: 'f1' })); await sleep(400); await idle(c.p);
    d = await shown(c.p) - a;
    assert(d > 600 && d <= 1020, 'المتابعة زادت ' + d);
    a = await shown(c.p);
    await c.p.evaluate(() => roboShare({ id: 'tiktok:sh', name: 'sh' })); await sleep(600); await idle(c.p);
    assert(await shown(c.p) === a, 'المشاركة غيّرت العدّاد وهي مقفلة');
    clean(c);
  });

  await test('stream: الأحداث من نظام البث بالمنصة (stream:*) توصل للعبة', async (keep) => {
    const c = keep(await page());
    const has = await c.p.evaluate(() => !!(window.AymanGamesPlatform && window.AymanGamesPlatform.events && window.AymanGamesPlatform.events.emit));
    assert(has, 'AGP.events.emit مو موجود');
    await idle(c.p); const a = await shown(c.p);
    await c.p.evaluate(() => window.AymanGamesPlatform.events.emit('stream:giftReceived', { id: 'tiktok:e1', nickname: 'ح', giftId: 11046, giftName: 'Galaxy', repeatCount: 1 }));
    await sleep(400); await idle(c.p);
    const d = a - await shown(c.p);
    assert(near(d, 100000, 300), 'المجرة من البث نقصت ' + d);
    clean(c);
  });

  await test('win: الأسد يصفّر، العد يبدأ، التخريب يلغيه، وبعدها فوز وتقرير مرة وحدة', async (keep) => {
    const base = await (async () => { const c = await page(); const d = await fullCfg(c.p); await c.ctx.close(); return d; })();
    base.winWait = 5;
    const c = keep(await page({ cfg: base }));
    await c.p.evaluate(() => { window.__reports = []; if (window.AGPAuth) { window.AGPAuth.reportMatchPoints = (x) => { window.__reports.push(x); return Promise.resolve({ ok: true }); }; window.AGPAuth.reportRoundCompletion = (l, d) => { window.__reports.push({ empty: true, d }); return Promise.resolve(null); }; } });
    await c.p.evaluate(() => roboGift({ id: 'tiktok:lion', name: 'أسد', giftId: 6369, giftName: 'Lion' }));
    const z = await waitFor(c.p, () => window.__robo.shown === 0 && !document.getElementById('cd').hidden, null, { timeout: 60000 });
    assert(z, 'العدّاد ما وصل صفر أو العد ما بدأ (' + await shown(c.p) + ')');
    await c.p.evaluate(() => roboGift({ id: 'tiktok:bad', name: 'x', giftId: 5269, giftName: 'TikTok' }));
    const canceled = await waitFor(c.p, () => document.getElementById('cd').hidden, null, { timeout: 5000 });
    assert(canceled, 'التخريب ما ألغى العد');
    await c.p.evaluate(() => roboGift({ id: 'tiktok:lion', name: 'أسد', giftId: 6369, giftName: 'Lion' }));
    const won = await waitFor(c.p, () => !document.getElementById('win').hidden, null, { timeout: 70000 });
    assert(won, 'ما طلعت شاشة الفوز');
    await sleep(800);
    const reps = await c.p.evaluate(() => window.__reports);
    assert(reps.length === 1, 'التقرير انرسل ' + reps.length + ' مرات');
    assert(reps[0].players && reps[0].players.length === 2, 'المشاركين ' + JSON.stringify(reps[0].players));
    assert(reps[0].winnerIds && reps[0].winnerIds.length === 1 && reps[0].winnerIds[0] === 'tiktok:lion', 'الفايزين ' + JSON.stringify(reps[0].winnerIds));
    // بعد الفوز: الهدايا ما تغيّر شي
    const a = await shown(c.p);
    await c.p.evaluate(() => roboGift({ id: 'tiktok:late', name: 'x', giftId: 10668, giftName: 'Future Encounter' })); await sleep(1500);
    assert(await shown(c.p) === a, 'هدية بعد الفوز غيّرت العدّاد');
    clean(c);
    return 'وقت الفوز 5ث';
  });

  await test('credit: المساعد الأكبر من الباقي ينزّل العدّاد بالسالب، والتخريب ياكل من الرصيد أول', async (keep) => {
    const c = keep(await page());
    const g = (name, n = 1) => c.p.evaluate(([name, n]) => roboGift({ id: 'tiktok:cr', name: 'cr', giftName: name, repeatCount: n }), [name, n]);
    const cdOn = () => c.p.evaluate(() => !document.getElementById('cd').hidden);
    await g('Lion'); await idle(c.p, 120000); await sleep(400);
    await g('TikTok'); await idle(c.p); await sleep(400);          // الباقي تقريباً 1,000
    const a = await shown(c.p); assert(a > 0 && a < 2000, 'المفروض الباقي ~1,000: ' + a);
    await g('Giraffe'); await idle(c.p); await sleep(400);         // -100,000 => تقريباً -99,000
    const b = await shown(c.p); assert(b < -97000 && b > -100500, 'الزرافة المفروض تنزّله لـ-99,000 تقريباً: ' + b);
    assert(await cdOn(), 'العد التنازلي المفروض شغال والعدّاد بالسالب');
    await g('Money Gun'); await idle(c.p); await sleep(400);        // +50,000 ياكل من الرصيد => تقريباً -49,000
    const d = await shown(c.p); assert(near(d, b + 50000, 600), 'بندقية المال المفروض +50,000 من الرصيد: ' + b + ' => ' + d);
    assert(await cdOn(), 'تخريب انخصم كله من الرصيد ما المفروض يلغي العد التنازلي');
    clean(c);
    return a.toLocaleString('en-US') + ' => ' + b.toLocaleString('en-US') + ' => ' + d.toLocaleString('en-US');
  });

  await test('save: تحديث الصفحة يرجّع نفس الجولة، و?new=1 يبدأ جديدة', async (keep) => {
    const c = keep(await page());
    await c.p.keyboard.down('ArrowUp'); await sleep(2000); await c.p.keyboard.up('ArrowUp');
    await c.p.evaluate(() => roboGift({ id: 'tiktok:s1', name: 's', giftId: 7168, giftName: 'Money Gun' }));
    await sleep(500); await idle(c.p); await sleep(2600);   // الحفظ كل ثانيتين
    const a = await shown(c.p);
    await c.p.reload({ waitUntil: 'load' });
    await waitFor(c.p, () => !!(window.__robo && window.__robo.store), null, { timeout: 60000 }); await sleep(1500);
    const b = await shown(c.p);
    assert(near(a, b, Math.max(1500, a * 0.004)), 'قبل التحديث ' + a + ' بعده ' + b);
    const players = await c.p.evaluate(() => window.__roboMatch && window.__roboMatch.players ? window.__roboMatch.players.size : -1);
    assert(players >= 1, 'المشاركين ما رجعوا (' + players + ')');
    await c.p.goto(BASE + 'game.html?new=1', { waitUntil: 'load' });
    await waitFor(c.p, () => !!(window.__robo && window.__robo.store), null, { timeout: 60000 }); await sleep(1200);
    assert(await shown(c.p) === 1000000, 'الجولة الجديدة ما بدأت من مليون');
    clean(c);
    return 'قبل ' + a.toLocaleString('en-US') + ' بعد ' + b.toLocaleString('en-US');
  });

  await test('pause: الإيقاف يوقف الهدايا، والاستئناف يطبّقها', async (keep) => {
    const c = keep(await page());
    await idle(c.p); const a = await shown(c.p);
    await c.p.keyboard.press('KeyP'); await sleep(300);
    await c.p.evaluate(() => roboGift({ id: 'tiktok:p', name: 'p', giftId: 11491, giftName: 'Giraffe' }));
    await sleep(2000);
    const mid = await shown(c.p);
    await c.p.keyboard.press('KeyP');
    await sleep(500); await idle(c.p, 40000);
    const d = a - await shown(c.p);
    assert(near(d, 100000, 300), 'بعد الاستئناف نقص ' + d + ' (وقت الإيقاف ' + (a - mid) + ')');
    clean(c);
    return 'وقت الإيقاف تغيّر ' + (a - mid);
  });

  await test('game: زر الإعدادات أثناء اللعب يفتح ويقفل', async (keep) => {
    const c = keep(await page());
    await c.p.click('#setBtn'); await sleep(600);
    const open = await c.p.evaluate(() => !!document.querySelector('.rs-card, .rs-modal, #rsModal') && [...document.querySelectorAll('.rs-card')].some(e => e.offsetParent));
    assert(open, 'الإعدادات ما انفتحت');
    await c.p.keyboard.press('Escape'); await sleep(400);
    let still = await c.p.evaluate(() => [...document.querySelectorAll('.rs-card')].some(e => e.offsetParent));
    if (still) { const x = await c.p.$('.rs-x'); if (x) await x.click(); await sleep(400); still = await c.p.evaluate(() => [...document.querySelectorAll('.rs-card')].some(e => e.offsetParent)); }
    assert(!still, 'الإعدادات ما تقفلت');
    clean(c);
  });

  await test('gamepad: يد التحكم تقود وتلف، وStart يوقف، وY المنظور، وBack/B نافذة الخروج', async (keep) => {
    const c = keep(await page());
    await c.p.evaluate(() => {
      const pad = { id: 'QA pad', index: 0, connected: true, mapping: 'standard', axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })) };
      window.__qaPad = pad; navigator.getGamepads = () => [window.__qaPad, null, null, null];
      dispatchEvent(new Event('gamepadconnected'));
    });
    const get = () => c.p.evaluate(() => { const q = (s) => document.querySelector(s); return { x: window.__robo.S.x, z: window.__robo.S.z, yaw: window.__robo.S.yaw, paused: q('#pauseBtn').getAttribute('aria-pressed') === 'true', view: window.__robo.store.view, exit: !q('#exitAsk').hidden }; });
    const tap = async (i) => { await c.p.evaluate((i) => { window.__qaPad.buttons[i] = { pressed: true, value: 1 }; }, i); await sleep(200); await c.p.evaluate((i) => { window.__qaPad.buttons[i] = { pressed: false, value: 0 }; }, i); await sleep(300); };
    const s0 = await get();
    await c.p.evaluate(() => { window.__qaPad.axes[1] = -1; }); await sleep(1500); await c.p.evaluate(() => { window.__qaPad.axes[1] = 0; }); await sleep(400);
    const s1 = await get(); const moved = Math.hypot(s1.x - s0.x, s1.z - s0.z);
    assert(moved > 2, 'العصا اليسار ما حرّكت الروبوت (' + moved.toFixed(2) + ' م)');
    await c.p.evaluate(() => { window.__qaPad.axes[2] = 1; }); await sleep(700); await c.p.evaluate(() => { window.__qaPad.axes[2] = 0; }); await sleep(300);
    const s2 = await get(); assert(Math.abs(s2.yaw - s1.yaw) > 0.5, 'العصا اليمين ما لفّت');
    await tap(9); const s3 = await get(); assert(s3.paused, 'Start ما أوقف');
    await c.p.evaluate(() => { window.__qaPad.axes[1] = -1; }); await sleep(700); await c.p.evaluate(() => { window.__qaPad.axes[1] = 0; });
    const s4 = await get(); assert(Math.hypot(s4.x - s3.x, s4.z - s3.z) < 0.01, 'الروبوت تحرك وهو موقف');
    await tap(9); assert(!(await get()).paused, 'Start ما استأنف');
    await tap(3); assert((await get()).view !== s0.view, 'Y ما غيّر المنظور');
    await tap(8); assert((await get()).exit, 'Back ما فتح نافذة الخروج');
    await tap(1); assert(!(await get()).exit, 'B ما سكّر نافذة الخروج');
    clean(c);
    return 'مشى ' + moved.toFixed(1) + ' م';
  });

  await test('keys: أزرار التجربة تشتغل بدون بث، وتنقفل لما البث مربوط', async (keep) => {
    const c = keep(await page());
    await idle(c.p); let a = await shown(c.p);
    await c.p.keyboard.press('Digit1'); await sleep(400); await idle(c.p);
    assert(a - await shown(c.p) > 500, 'بدون بث: زر 1 (وردة) ما اشتغل');
    // نربط بث وهمي (نفس مفتاح مكتبة الألعاب) ونعيد التحميل
    await c.p.evaluate(() => localStorage.setItem('agp:agp-stream-connection', JSON.stringify({ platform: 'tiktok', username: 'qa_fake_user' })));
    await c.p.reload({ waitUntil: 'load' }); await waitFor(c.p, () => !!(window.__robo && window.__robo.store), null, { timeout: 60000 }); await sleep(1000);
    await idle(c.p); a = await shown(c.p);
    for (const k of ['Digit6', 'Backspace', 'KeyR', 'Digit8']) { await c.p.keyboard.press(k); await sleep(200); }
    await sleep(1500);
    assert(await shown(c.p) === a, 'مع بث مربوط: أزرار التجربة غيّرت العدّاد');
    await c.p.keyboard.press('KeyP'); await sleep(200);
    assert(await c.p.evaluate(() => !document.getElementById('pz').hidden), 'زر P ما أوقف اللعبة');
    // أخطاء الاتصال بالبث الوهمي متوقعة هنا (ما فيه خادم)، فما نفحص الكونسول
  });

  await test('mobile: الجوال (iPhone) بدون أخطاء وعصا التحكم موجودة', async (keep) => {
    const c = keep(await page({ device: 'iPhone 13' }));
    await sleep(1500);
    const info = await c.p.evaluate(() => ({ joy: !!document.getElementById('joy') && getComputedStyle(document.getElementById('joy')).display !== 'none', ov: document.documentElement.scrollWidth > innerWidth + 1, count: document.getElementById('count').getBoundingClientRect() }));
    assert(info.joy, 'عصا التحكم مو ظاهرة');
    assert(!info.ov, 'فيه تمرير أفقي');
    assert(info.count.top >= 0 && info.count.right <= 390 + 1, 'العدّاد طالع برا الشاشة');
    clean(c);
  });

  await test('mobile: شاشة الإعدادات على الآيباد', async (keep) => {
    const c = keep(await page({ url: 'index.html', device: 'iPad (gen 7)' }));
    await sleep(1200);
    const ov = await c.p.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1);
    assert(!ov, 'فيه تمرير أفقي');
    clean(c);
  });

  await test('stress: 300 حدث عشوائي بسرعة بدون أخطاء، والمكانس والأسماء تنظف بعدها', async (keep) => {
    const c = keep(await page());
    await c.p.evaluate(() => {
      const ids = [5655, 5660, 11491, 11046, 6820, 5269, 5924, 7168, 8972, 10668];
      for (let i = 0; i < 300; i++) {
        const r = i % 7;
        if (r === 0) roboLikes(1 + (i % 40), { id: 'tiktok:L' + i, name: 'L' });
        else if (r === 1) roboFollow({ id: 'tiktok:F' + i, name: 'F' + i });
        else roboGift({ id: 'tiktok:G' + (i % 23), name: 'لاعب ' + (i % 23), giftId: ids[i % ids.length], repeatCount: 1 + (i % 3), msgId: 'x' + i });
      }
    });
    const maxBots = await c.p.evaluate(() => window.__robo.bots.length);
    assert(maxBots <= 6, 'المكانس ' + maxBots);
    await idle(c.p, 180000);
    await sleep(3000);
    const left = await c.p.evaluate(() => ({ bots: window.__robo.bots.length, tags: document.querySelectorAll('#tags .tag').length, heap: performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1e6) : -1 }));
    assert(left.bots === 0, 'باقي مكانس ' + left.bots);
    assert(left.tags <= 2, 'باقي أسماء على الشاشة ' + left.tags);
    clean(c);
    return 'heap ' + left.heap + 'MB';
  });

  await browser.close();
  if (server) server.close();
  const fail = results.filter(r => !r.ok);
  fs.writeFileSync(path.join(OUT, 'report.json'), JSON.stringify(results, null, 2));
  console.log('\n' + (results.length - fail.length) + '/' + results.length + ' نجحت');
  process.exit(fail.length ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });
