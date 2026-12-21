// يصوّر مشهد البداية (scenes/intro.html) إطار بإطار، 30 إطار/ث، 1080×1920.
// التشغيل: سيرفر من جذر المستودع (python3 -m http.server 8765) ثم: node shoot-intro.js <مجلد الإطارات> [مدة] [--stills t1,t2,...]
const { open } = require('./capture');
const OUT = process.argv[2], DUR = +(process.argv[3] || 7.5), si = process.argv.indexOf('--stills');
(async () => {
  const R = await open('http://localhost:8765/promo/wolf-ad/scenes/intro.html', { out: OUT, patch: false });
  await R.until(() => !!window.INTRO_READY);
  if (si > 0) { // صور ثابتة للمراجعة
    for (const t of process.argv[si + 1].split(',').map(Number)) { await R.run(1 / 30); await R.page.evaluate(t => seek(t - 1 / 30), t); await R.run(1 / 30); await R.shot(); R.mark('t' + t); }
  } else { await R.run(1 / 30); R.rec(true); R.mark('intro'); await R.page.evaluate(() => seek(-1 / 30)); await R.run(DUR); R.mark('end'); }
  await R.close();
})().catch(e => { console.error(e); process.exit(1); });
