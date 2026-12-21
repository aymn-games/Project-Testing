// يصوّر جولة كاملة من اللعبة الحقيقية (games/wolf/) إطار بإطار، 30 إطار/ث، 1080×1920.
// اللوبي ← اختيار الألوان ← وصول الذيب ← الأغنية واختيار اللون ← المطاردة ← النتيجة، وبعدها مشهد الفايز.
// التشغيل: سيرفر من جذر المستودع (python3 -m http.server 8765) ثم: node shoot-game.js <مجلد الإطارات> [seed] [--lobby-only]
const { open } = require('./capture');
const OUT = process.argv[2], SEED = +(process.argv[3] || 7), LOBBY_ONLY = process.argv.includes('--lobby-only');
const NAMES = ['سارة', 'فهد', 'نورة', 'خالد', 'ريم', 'سلطان', 'لمى', 'تركي', 'هيا', 'بدر', 'جود'];
const RED = ['فهد', 'نورة', 'خالد']; // مع «أنت» يختارون الأحمر، والذيب يختاره
const FAST = 'نورة'; // ينجو مع «أنت». الباقين يمسكهم الذيب

(async () => {
  const R = await open('http://localhost:8765/games/wolf/index.html', { out: OUT, seed: SEED, extraCss: '#addBots{visibility:hidden!important}' }); // زر التجربة ما يطلع بالإعلان
  const p = R.page;
  await R.until(() => !!window.WolfGame && document.body.classList.contains('ready'));
  await p.evaluate(() => { Object.assign(WolfGame.CFG, { pick: 10, demo: false, me: true, level: 1 }); document.querySelector('#toLobby').click(); });
  await R.run(.6);

  let phase = '', big = '';
  const watch = async () => { // يسجّل تغيّر المرحلة والعناوين الكبيرة (للمونتاج)
    const s = await p.evaluate(() => [document.body.dataset.phase, document.querySelector('#big').className.includes('show') ? document.querySelector('#big').textContent : '', !document.querySelector('#wolfpick').hidden]);
    if (s[0] !== phase) { phase = s[0]; R.mark('phase:' + phase); }
    if (s[1] !== big) { big = s[1]; if (big) R.mark('big:' + big); }
    return s;
  };

  // المشاهدين بمعرّفات v:… (مو bot): اللعبة ما تختار ولا تكبّس عنهم، والسكربت يتحكم فيهم بالكامل
  R.rec(true); R.mark('lobby');
  for (const n of NAMES) { await p.evaluate(n => WolfGame.join('v:' + n, n), n); await R.run(.3, watch); }
  await R.run(1.2, watch);
  if (LOBBY_ONLY) { R.mark('end'); return R.close(); }
  R.mark('start'); await p.evaluate(() => { document.querySelector('#start').click(); });

  // اختيار الألوان: كل واحد يكتب رقم لونه بالشات بوقت مختلف. «أنت» والمجموعة الحمراء على الأحمر
  const plan = [['me', 1]]; let k = 0;
  for (const n of NAMES) plan.push(['v:' + n, RED.includes(n) ? 1 : 2 + (k++ * 3) % 9]);
  const order = plan.map((x, i) => [x, .9 + i * .48 + (i % 3) * .07]);
  let tp = 0;
  for (const [[id, c], at] of order) { await R.run(Math.max(0, at - tp), watch); tp = at; await p.evaluate(([id, c]) => WolfGame.pick(id, c), [id, c]); }
  R.mark('all-picked');

  // لين يطلب من الذيب يختار اللون
  for (let i = 0; i < 60 * 30; i++) { const s = await watch(); if (s[2]) break; await R.run(1 / 30); }
  R.mark('wolfpick'); await R.run(1.1, watch);
  await p.evaluate(() => { document.querySelectorAll('#wpTiles .tile')[0].click(); }); R.mark('wolf-chose-red');

  // المطاردة: «أنت» يكبّس 9 مرات بالثانية
  for (let i = 0; i < 60 * 30; i++) { const s = await watch(); if (s[0] === 'chase') break; await R.run(1 / 30); }
  // التكبيس: «أنت» و FAST ينجون (9 بالثانية)، والباقين بطيئين فيمسكهم الذيب
  const rates = await p.evaluate(fast => WolfGame.chase.runners.map(r => [r.p.id, r.p.me || r.p.name === fast ? 9 : 1.6]), FAST);
  console.log('runners', JSON.stringify(rates));
  const acc = rates.map(() => Math.random());
  for (let i = 0; i < 90 * 30; i++) {
    const s = await watch(); if (phase === 'pick' || phase === 'win') break;
    const taps = []; rates.forEach(([id, r], j) => { acc[j] += r / 30; if (acc[j] >= 1) { acc[j]--; taps.push(id); } });
    if (taps.length) await p.evaluate(ids => ids.forEach(id => WolfGame.like(id, 1)), taps);
    await R.run(1 / 30);
  }
  R.mark('round-over');

  // مشهد الفايز
  await p.evaluate(() => { WolfGame.play('win'); }); R.mark('win');
  await R.run(7, watch);
  R.mark('end');
  await R.close();
})().catch(e => { console.error(e); process.exit(1); });
