// تشغيل المتصفح وتصوير إطار بإطار بالوقت الافتراضي (vtime.js).
// الصفحة 540×960 و deviceScaleFactor 2 ← كل إطار 1080×1920.
const { chromium } = require('playwright');
const path = require('path'), fs = require('fs');
const { routes } = require('./common');

const FPS = 30, W = 540, H = 960, DSF = 2;

async function open(url, { seed = 1, out, extraCss = '', patch = true, transparent = false } = {}) {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--ignore-gpu-blocklist', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'] });
  const ctx = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: DSF });
  await routes(ctx);
  if (patch) {
    // للتصوير بس (ما يتغيّر ملف اللعبة): الرسم بدقة الشاشة كاملة، وبدون نزول الجودة التلقائي
    // (بالوقت الافتراضي كل إطار 1/30 ث، فاللعبة تحسب الجهاز بطيء وتنزّل الجودة)
    await ctx.route(/games\/wolf\/wolf-scene\.js/, async r => {
      const res = await r.fetch(); let s = await res.text();
      s = s.replace('Math.min(devicePixelRatio, 1.5)', 'devicePixelRatio').replace('q.sum / q.n > .029', 'q.sum / q.n > 99');
      r.fulfill({ body: s, contentType: 'application/javascript' });
    });
  }
  await ctx.addInitScript({ path: path.join(__dirname, 'vtime.js') });
  await ctx.addInitScript(`(() => { let a = ${seed} >>> 0; Math.random = () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; })();`);
  const page = await ctx.newPage();
  page.on('pageerror', e => console.log('ERR', e.message));
  page.on('console', m => { if (m.type() === 'error' || m.type() === 'warning') console.log('C', m.type(), m.text().slice(0, 200)); });
  await page.goto(url);
  // الوضع الإعلاني: أزرار التجربة مخفية (#jump)
  await page.addStyleTag({ content: `#jump{display:none!important}` + extraCss }).catch(() => { });
  const cdp = await ctx.newCDPSession(page);
  // طبقة شفافة (الكلام والخاتمة): PNG بقناة ألفا
  if (transparent) await cdp.send('Emulation.setDefaultBackgroundColorOverride', { color: { r: 0, g: 0, b: 0, a: 0 } });
  const fmt = transparent ? { format: 'png' } : { format: 'jpeg', quality: 95 }, ext = transparent ? 'png' : 'jpg';
  if (out) fs.mkdirSync(out, { recursive: true });
  let frame = 0, rec = false; const log = [];
  const R = {
    page, browser, cdp, log,
    get frame() { return frame; },
    get t() { return frame / FPS; },
    /** يقدّم sec ثانية: لو التصوير شغّال يصوّر كل إطار */
    async run(sec, each) {
      const n = Math.round(sec * FPS);
      for (let i = 0; i < n; i++) {
        await page.evaluate(ms => window.__vt.step(ms), 1000 / FPS);
        if (each) await each(i);
        if (rec) await R.shot();
      }
    },
    async shot() {
      const { data } = await cdp.send('Page.captureScreenshot', { ...fmt, clip: { x: 0, y: 0, width: W, height: H, scale: DSF } });
      fs.writeFileSync(path.join(out, `f${String(frame).padStart(5, '0')}.${ext}`), Buffer.from(data, 'base64')); frame++;
    },
    rec(on) { rec = on; },
    mark(name) { log.push({ name, frame }); console.log('mark', name, frame, (frame / FPS).toFixed(2) + 's'); },
    /** يقدّم الوقت لين يصير الشرط صحيح (بدون تصوير لو rec مقفول) */
    async until(fn, arg, max = 120) { for (let i = 0; i < max * FPS; i++) { if (await page.evaluate(fn, arg)) return true; await R.run(1 / FPS); } throw new Error('until timeout: ' + fn); },
    async close() { if (out) fs.writeFileSync(path.join(out, 'marks.json'), JSON.stringify(log, null, 1)); await browser.close(); },
  };
  return R;
}
module.exports = { open, FPS, W, H, DSF };
