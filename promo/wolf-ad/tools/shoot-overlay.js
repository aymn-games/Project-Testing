// يصوّر طبقة الكلام والخاتمة (scenes/overlay.html) بخلفية شفافة، PNG إطار بإطار، 1080×1920.
// التشغيل: node shoot-overlay.js <مجلد الإطارات> <المدة> [--stills t1,t2,...]
const { open } = require('./capture');
const OUT = process.argv[2], DUR = +process.argv[3], si = process.argv.indexOf('--stills');
(async () => {
  const R = await open('http://localhost:8765/promo/wolf-ad/scenes/overlay.html', { out: OUT, patch: false, transparent: true });
  await R.until(() => !!window.OVERLAY_READY);
  if (si > 0) { for (const t of process.argv[si + 1].split(',').map(Number)) { await R.run(1 / 30); await R.page.evaluate(t => seek(t - 1 / 30), t); await R.run(1 / 30); await R.shot(); R.mark('t' + t); } }
  else { await R.run(1 / 30); R.rec(true); await R.page.evaluate(() => seek(-1 / 30)); await R.run(DUR); }
  await R.close();
})().catch(e => { console.error(e); process.exit(1); });
