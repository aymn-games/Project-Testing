// روبوت التنظيف — منطق اللعبة (النموذج المبدئي).
// أرضية السوبر ماركت كلها مغطاة وساخة بنية. المذيع يقود الروبوت من كاميرا علوية،
// وأي مكان يمر عليه ينشفط فوراً. العدّاد DIRT LEFT = كمية الوساخة الباقية.
// كل هدية من المشاهدين = تخريب: سطل طين يطيح ويوسّخ جزء من المحل ويزيد العدّاد.
import { mountStore } from './store3d.js';
import { levelLayout, nextLevel, loadLevel, saveLevel, clearLevel, LEVELS } from './robo-levels.js';
import { LEAF_CAP } from './yard3d.js';
import { playCinematic } from './robo-cinematic.js';
import { mountSettings } from './robo-settings.js';
import { giftImg, defaultCfg, loadCfg, repriceGifts, saveCfg as storeCfg } from './robo-config.js';
import { play, vacuum, sound } from './robo-sound.js';
import { runTour } from './robo-tour.js';

const $ = (id) => document.getElementById(id);
const RADIUS = 0.5;        // نصف قطر جسم الروبوت (للتصادم)
const CLEAN_R = 1.1;       // مدى الشفط (الجسم + الفرش الجانبية)
const MAX_LAYER = 4;       // أقصى سماكة طين (كل هدية تزيد طبقة)
const MAX_V = 8.0;         // السرعة (متر/ث)
const TURN = 3.6;          // سرعة اللف (راديان/ث)
const NAMES = ['أبو فهد', 'نوره', 'سلطان', 'ريم', 'خالد', 'جود', 'تركي', 'لمى', 'عبدالله', 'سارة', 'ماجد', 'هيا'];

// الليفل النشط: حدوده وعوائقه ونقطة بدايته (السوبر ماركت أو الباحة)
let level = 'supermarket', B = levelLayout(level);
let round = 0;   // رقم الجولة: صور المخرّبين تختفي مع جولة جديدة
let store = null, M = null, grid = null, dirtLeft = 0, won = false, startedAt = 0;
// العدّاد يبدأ من مليون بالضبط: كل خلية وسخة = (مليون ÷ عدد خلايا الأرضية) نقطة
let unit = 1, baseCells = 1;   // baseCells: خلايا الوساخة ببداية الجولة (رقم العدّاد الإجمالي ÷ عليها = قيمة الخلية)
const shownCount = (cells) => Math.round(cells * unit);
// رصيد المساعدين: لو المساعد أكبر من الوساخة الباقية، الزيادة تنحفظ والعدّاد ينزل تحت الصفر (بالسالب).
// أي تخريب بعدها ياكل من الرصيد أول، وما ينرش طين إلا اللي زاد عليه. (بالخلايا مثل dirtLeft)
let credit = 0;
const leftCells = () => dirtLeft - credit;   // الرقم اللي يطلع بالعدّاد
const S = { x: B.start.x, z: B.start.z, yaw: B.startYaw, v: 0, w: 0, vx: 0, vz: 0 };
const keys = new Set();
const joy = { x: 0, y: 0 };

// -------------------------------------------------------------- شبكة الوساخة
// grid: 0 = مكان ما يوصله الروبوت (تحت الرفوف…)، 1 = نظيف، 2..(1+MAX_LAYER) = وسخ بعدد طبقات
// DIRT LEFT = مجموع الطبقات. الشفط يشيل كل الطبقات فوراً، والهدية تزيد طبقة على أي أرضية.
function hitsCollider(x, z, rad) {
  const b = B.bounds;
  if (x < b.x0 + rad || x > b.x1 - rad || z < b.z0 + rad || z > b.z1 - rad) return true;
  for (const c of B.colliders) {
    const dx = x - Math.max(c.x0, Math.min(c.x1, x)), dz = z - Math.max(c.z0, Math.min(c.z1, z));
    if (dx * dx + dz * dz < rad * rad) return true;
  }
  return false;
}
function buildGrid() {
  const { W, H, RES } = M, N = W * H;
  const cx = (c) => B.bounds.x0 + (c + 0.5) / RES, cz = (r) => B.bounds.z0 + (r + 0.5) / RES;
  // 1) الأماكن اللي يقدر مركز الروبوت يوقف فيها، ومتصلة بنقطة البداية
  const ok = new Uint8Array(N);
  for (let r = 0; r < H; r++) for (let c = 0; c < W; c++) ok[r * W + c] = hitsCollider(cx(c), cz(r), RADIUS + 0.02) ? 0 : 1;
  const reach = new Uint8Array(N), stack = [Math.floor((B.start.z - B.bounds.z0) * RES) * W + Math.floor((B.start.x - B.bounds.x0) * RES)];
  while (stack.length) {
    const i = stack.pop(); if (reach[i] || !ok[i]) continue; reach[i] = 1;
    const c = i % W, r = (i - c) / W;
    if (c > 0) stack.push(i - 1); if (c < W - 1) stack.push(i + 1); if (r > 0) stack.push(i - W); if (r < H - 1) stack.push(i + W);
  }
  // 2) كل خلية ضمن مدى الشفط من مكان يوصله الروبوت = أرضية قابلة للتوسيخ
  grid = new Uint8Array(N);
  const k = Math.floor((CLEAN_R - 0.08) * RES), k2 = ((CLEAN_R - 0.08) * RES) ** 2;
  for (let r = 0; r < H; r++) for (let c = 0; c < W; c++) {
    const i0 = r * W + c; if (!reach[i0]) continue;
    grid[i0] = 1;
    // خلايا الداخل تكفي نفسها؛ التمدد بس من حواف المنطقة (أسرع بكثير)
    if (c > 0 && c < W - 1 && r > 0 && r < H - 1 && reach[i0 - 1] && reach[i0 + 1] && reach[i0 - W] && reach[i0 + W]) continue;
    for (let dr = -k; dr <= k; dr++) { const rr = r + dr; if (rr < 0 || rr >= H) continue;
      for (let dc = -k; dc <= k; dc++) { const cc = c + dc; if (cc < 0 || cc >= W || dr * dr + dc * dc > k2) continue; grid[rr * W + cc] = 1; } }
  }
  // 3) الأرضية اللي لاصقة بالرفوف والجدران (أقل من HARD_GAP متر): صعبة توصلها المكنسة، فتنظف لحالها لما تمر المكنسة قريب منها
  hard = new Uint8Array(N); addT = new Float32Array(N); sweepMark = new Int32Array(N); sweepBuf = new Int32Array(N); sweepStack = new Int32Array(N);
  for (let r = 0; r < H; r++) for (let c = 0; c < W; c++) { const i = r * W + c; if (grid[i] && hitsCollider(cx(c), cz(r), HARD_GAP)) hard[i] = 1; }
}
// -------------------------------------------------------------- التنظيف التلقائي للوساخة الصغيرة
// (1) الأرضية اللاصقة بالرفوف والجدران تنظف لحالها لما تمر المكنسة جنبها (ما تحتاج تلصق بالرف)
// (2) أي بقعة وساخة صغيرة لحالها (أصغر من SMALL_CELLS) تختفي تدريجياً، سواء لعب تلقائي أو المذيع يقود
const HARD_GAP = 0.6, HARD_REACH = 2.4, SMALL_CELLS = 150, FRESH_S = 8;
let hard = null, addT = null, sweepMark = null, sweepBuf = null, sweepStack = null, sweepGen = 0, sweepT = 0;
function cleanHardNear(x, z, rad) {
  const { W, H, RES } = M; let n = 0;
  const c0 = Math.max(0, Math.floor((x - rad - B.bounds.x0) * RES)), c1 = Math.min(W - 1, Math.floor((x + rad - B.bounds.x0) * RES));
  const r0 = Math.max(0, Math.floor((z - rad - B.bounds.z0) * RES)), r1 = Math.min(H - 1, Math.floor((z + rad - B.bounds.z0) * RES));
  const now = performance.now() / 1000;
  for (let r = r0; r <= r1; r++) { const dz = B.bounds.z0 + (r + .5) / RES - z;
    for (let c = c0; c <= c1; c++) { const i = r * W + c; if (!hard[i] || grid[i] < 2 || now - addT[i] < FRESH_S) continue;
      const dx = B.bounds.x0 + (c + .5) / RES - x; if (dx * dx + dz * dz > rad * rad) continue;
      n += grid[i] - 1; grid[i] = 1; paint(i, r, c); } }
  if (n) { dirtLeft -= n; M.touch(c0, r0, c1, r1); }
  return n;
}
function sweepSmall() {
  if (won || !grid || waves.some(w => w.add || w.sweep)) return;   // رش طين شغال أو تنظيف تلقائي لسا ما خلص
  const { W, H } = M, N = W * H, now = performance.now() / 1000, gen = ++sweepGen;
  let out = 0, easy = 0;
  for (let i0 = 0; i0 < N; i0++) {
    if (grid[i0] < 2 || hard[i0] || sweepMark[i0] === gen) continue;
    let sp = 0, n = 0, fresh = false; sweepStack[sp++] = i0; sweepMark[i0] = gen;
    const start = out;
    while (sp) {
      const i = sweepStack[--sp]; if (out + n < N) sweepBuf[out + n] = i; n++;
      if (now - addT[i] < FRESH_S) fresh = true;
      const c = i % W;
      const nb = [c > 0 ? i - 1 : -1, c < W - 1 ? i + 1 : -1, i >= W ? i - W : -1, i < N - W ? i + W : -1];
      for (const j of nb) if (j >= 0 && grid[j] >= 2 && !hard[j] && sweepMark[j] !== gen) { sweepMark[j] = gen; sweepStack[sp++] = j; }
    }
    easy += n;
    if (n < SMALL_CELLS && !fresh) out = start + n; else out = start;   // البقعة الصغيرة تنضاف للتنظيف، والكبيرة نتجاهلها
  }
  // ما بقى إلا وساخة صغيرة ولاصقة بالرفوف (وما فيه تخريب جاي)؟ تنظف كلها عشان ما تعلّق الجولة
  if (easy === out && pendingDrops === 0) for (let i = 0; i < N; i++) if (hard[i] && grid[i] >= 2 && now - addT[i] >= FRESH_S) sweepBuf[out++] = i;
  if (!out) return;
  const cells = sweepBuf.slice(0, out); let left = 0; for (const i of cells) left += grid[i] - 1;
  waves.push({ cells, pos: 0, left, rate: Math.max(400, left / 1.2), sweep: true });
}
const texIdx = (r, c) => ((M.H - 1 - r) * M.W + c) * 2; // صف 0 بالقماشة = z1 (حافة الليفل البعيدة)
function paint(i, r, c) {
  const t = texIdx(r, c), lv = grid[i] - 1;
  if (lv <= 0) { M.data[t] = 0; M.data[t + 1] = 0; return; }
  M.data[t] = 255; M.data[t + 1] = Math.round(255 * (lv - 1) / (MAX_LAYER - 1));
}
// حجم الوساخة (من الإعدادات): نسبة الأرضية الوسخة ببداية الجولة، ببقع طبيعية من ضجيج ناعم
function dirtyAll() {
  dirtLeft = 0;
  const cov = Math.max(5, Math.min(100, cfg.coverage)) / 100, { W, H, RES } = M;
  let nz = null, thr = Infinity;
  if (cov < 1) {
    const p = [0, 0, 0, 0, 0, 0].map(() => Math.random() * 7);
    nz = new Float32Array(W * H); const vals = [];
    for (let r = 0; r < H; r++) for (let c = 0; c < W; c++) {
      const i = r * W + c; if (!grid[i]) continue;
      const x = c / RES, z = r / RES;
      const n = Math.sin(x * 0.31 + p[0]) * Math.sin(z * 0.27 + p[1]) + 0.6 * Math.sin(x * 0.13 + z * 0.17 + p[2])
        + 0.45 * Math.sin(x * 0.73 - z * 0.61 + p[3]) * Math.sin(z * 0.52 + p[4]) + 0.25 * Math.sin(x * 1.9 + p[5]) * Math.sin(z * 2.1 + p[0]);
      nz[i] = n; vals.push(n);
    }
    const sorted = Float32Array.from(vals).sort(); thr = sorted[Math.max(0, Math.floor(cov * sorted.length) - 1)];
  }
  for (let r = 0; r < H; r++) for (let c = 0; c < W; c++) {
    const i = r * W + c;
    if (grid[i]) { if (!nz || nz[i] <= thr) { grid[i] = 2; dirtLeft++; } else grid[i] = 1; }
    paint(i, r, c);
  }
  // مكان الروبوت بالبداية نظيف من الأول: عشان العدّاد يبدأ من الرقم بالضبط (مليون) وما ينقص قبل ما يتحرك
  { const r0 = Math.ceil(CLEAN_R * RES) + 1, c0 = Math.floor((S.x - B.bounds.x0) * RES), q0 = Math.floor((S.z - B.bounds.z0) * RES);
    for (let r = q0 - r0; r <= q0 + r0; r++) for (let c = c0 - r0; c <= c0 + r0; c++) {
      if (r < 0 || r >= H || c < 0 || c >= W || (r - q0) ** 2 + (c - c0) ** 2 > r0 * r0) continue;
      const i = r * W + c; if (grid[i] >= 2) { dirtLeft -= grid[i] - 1; grid[i] = 1; paint(i, r, c); } } }
  baseCells = Math.max(1, dirtLeft); unit = cfg.startCount / baseCells;
  M.touch();
}
// يمسح دائرة: يرجع عدد الخلايا اللي انشفطت
function cleanAt(x, z, rad) {
  const { W, H, RES } = M; let n = 0, touched = false;
  const R2 = rad + 1 / RES; // حلقة رفيعة حول الدائرة: تنعيم بصري للحافة (anti-alias)
  const c0 = Math.max(0, Math.floor((x - R2 - B.bounds.x0) * RES)), c1 = Math.min(W - 1, Math.floor((x + R2 - B.bounds.x0) * RES));
  const r0 = Math.max(0, Math.floor((z - R2 - B.bounds.z0) * RES)), r1 = Math.min(H - 1, Math.floor((z + R2 - B.bounds.z0) * RES));
  for (let r = r0; r <= r1; r++) { const dz = B.bounds.z0 + (r + .5) / RES - z;
    for (let c = c0; c <= c1; c++) { const i = r * W + c; if (grid[i] < 2) continue; const dx = B.bounds.x0 + (c + .5) / RES - x;
      const d2 = dx * dx + dz * dz;
      if (d2 <= rad * rad) { n += grid[i] - 1; grid[i] = 1; paint(i, r, c); }
      else if (d2 < R2 * R2) { // الخلية لسا وسخة بالعدّاد، بس نخفّف شفافيتها حسب قربها من الحافة
        const t = texIdx(r, c), cov = Math.round(255 * Math.min(1, 0.5 + (Math.sqrt(d2) - rad) * RES));
        if (cov < M.data[t]) { M.data[t] = cov; touched = true; } } } }
  if (n) dirtLeft -= n;
  if (n || touched) M.touch(c0, r0, c1, r1);
  return n;
}
// بقعة طين غير منتظمة: يرجع عدد الخلايا اللي توسّخت من جديد
// -------------------------------------------------------------- مكان سطل التخريب
function freeSpotNear(minD, maxD) {
  // قدّام المكنسة (داخل مجال الرؤية) وبدون رف بينهم عشان المذيع يشوف التخريب؛ لو ما فيه مكان نقرّب شوي
  for (const k of [1, 0.75, 0.5]) for (let i = 0; i < 60; i++) {
    const a = S.yaw + (Math.random() - .5) * 1.0, d = (minD + Math.random() * (maxD - minD)) * k, x = S.x + Math.sin(a) * d, z = S.z + Math.cos(a) * d;
    if (!hitsCollider(x, z, 0.8) && (!navOk || los(S.x, S.z, x, z))) return { x, z }; }
  for (let i = 0; i < 80; i++) {
    const a = S.yaw + (Math.random() - .5) * 1.0, d = minD + Math.random() * (maxD - minD), x = S.x + Math.sin(a) * d, z = S.z + Math.cos(a) * d; if (!hitsCollider(x, z, 0.8)) return { x, z }; }
  return { x: S.x, z: S.z };
}
// -------------------------------------------------------------- رقم الزيادة/النقص تحت العدّاد
// يطلع تحت DIRT LEFT ويصعد لين يختفي ورا الرقم الأساسي. كثرت مع بعض؟ تتوزع يمين ويسار شوي وما تتكدس فوق بعض
let dltN = 0;
function floatDelta(text, kind) {
  const box = $('dlts'), cnt = $('count'); if (!box || !cnt) return;
  while (box.children.length > 7) box.firstChild.remove();
  const el = document.createElement('span'); el.className = 'dlt ' + kind; el.textContent = text;
  const b = box.getBoundingClientRect(), c = cnt.getBoundingClientRect();
  el.style.setProperty('--rise', Math.round(b.top - (c.top + c.height * 0.45)) + 'px');   // لين نص الرقم الأساسي
  const k = dltN++ % 5; el.style.setProperty('--dx', [0, -130, 130, -65, 65][k] + 'px');
  el.addEventListener('animationend', () => el.remove());
  box.appendChild(el);
}

// -------------------------------------------------------------- المخرّبين: فولو وهدايا توسّخ بكمية محددة
// الكمية بنفس وحدات العدّاد (من مليون). الهدية تطيح سطل طين قدّام المكنسة ويتمدد منه الطين.
let pendingDrops = 0;
const pendingAdds = [], recentAdds = [];
// حمّام إفرنجي يطلع قدّام المكنسة ويرش طين: بقعة رئيسية بأشعة متعرجة + قطرات متناثرة حولها
function dirtAdd(amount, who, label, img = '', opt = {}) {
  if (won || !grid) return;
  if (ban) ban.fill(0);
  const { W, H, RES } = M;
  let target = Math.max(1, Math.round(amount / unit));
  // فيه رصيد بالسالب؟ التخريب ياكل منه أول (إلا لو هذا تخريب راجع من الحفظ وانخصم من قبل)
  if (!opt.replay && credit > 0) { const a = Math.min(credit, target); credit -= a; target -= a; shown = -1; hud(true); saveSoon(); }
  const net = target * unit, showAmt = opt.show != null ? opt.show : amount;
  const Rt = Math.sqrt(target / Math.PI);                    // نصف قطر البقعة (بالخلايا)
  const size = Math.min(1.5, 0.55 + 0.4 * Math.log10(Math.max(1, amount / 1000)));   // أصغر، ويكبر مع قيمة الهدية
  const reachM = Math.max(1.3, Math.min(14, Rt * 1.25 / RES));
  const p = freeSpotNear(3.2 + size * 0.8, 4.2 + size * 1.2);   // قدّام المكنسة بمسافة
  // صورة المخرّب تبقى لين تنشفط كل الوساخة اللي أضافها
  let mine = null, mineW = null, ptr = 0; const rnd = round;
  const real = target > 0;   // انخصم كله من الرصيد؟ الحمّام يطلع بس ما يرش طين ولا يلغي العد التنازلي
  if (real) pendingDrops++;
  const pend = { k: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), amount: showAmt, net, who, label, img }; if (real) pendingAdds.push(pend);   // للحفظ: لو انقطعت الصفحة قبل الرش يرجع يطلع
  if (!opt.replay) floatDelta('+' + Math.round(showAmt).toLocaleString('en-US'), 'bad');
  play('announce-bad', { gap: 250, vol: 0.75 }); play('toilet-up', { gap: 150, vol: 0.9, jitter: 0.1 });
  const fxd = store.toilet(p.x, p.z, size, reachM, () => {
    if (real) { pendingDrops--; const pi = pendingAdds.indexOf(pend); if (pi >= 0) pendingAdds.splice(pi, 1); pend.at = Date.now(); recentAdds.push(pend); }   // لين تنحفظ الأرضية بعد الرش
    if (won) return;
    if (!real) { mine = new Int32Array(0); play('splat', { gap: 120, vol: 0.5, jitter: 0.12 }); return; }
    play('splat', { gap: 120, vol: 1, jitter: 0.12 }); play('flush', { gap: 400, vol: 0.55 });
    const c0x = Math.floor((p.x - B.bounds.x0) * RES), c0z = Math.floor((p.z - B.bounds.z0) * RES);
    const ph = [0, 0, 0, 0].map(() => Math.random() * 7);
    // قطرات حول البقعة: كل وحدة دائرة صغيرة على مسافة 1.2–2.3 من نصف القطر
    const drops = []; for (let j = 0; j < 14; j++) { const a = Math.random() * 7, d = Rt * (1.15 + Math.random() * 1.1); drops.push(c0x + Math.cos(a) * d, c0z + Math.sin(a) * d, Rt / Math.max(1, Rt * (0.08 + Math.random() * 0.16))); }
    let R = Math.ceil(Rt * 2.6) + 6, cells = null;
    for (;;) {               // نوسّع لين نلقى أرض تتحمّل طبقة زيادة كافية
      const list = [];
      const r0 = Math.max(0, c0z - R), r1 = Math.min(H - 1, c0z + R), q0 = Math.max(0, c0x - R), q1 = Math.min(W - 1, c0x + R);
      for (let r = r0; r <= r1; r++) for (let c = q0; c <= q1; c++) {
        const i = r * W + c; if (!grid[i] || grid[i] > MAX_LAYER) continue;
        const dr = r - c0z, dc = c - c0x, a = Math.atan2(dr, dc);
        // أشعة التناثر: نتوءات حادة بزوايا عشوائية
        const k = 1 + 0.12 * Math.sin(3 * a + ph[0]) + 0.55 * Math.pow(Math.max(0, Math.sin(7 * a + ph[1])), 8) + 0.35 * Math.pow(Math.max(0, Math.sin(11 * a + ph[2])), 10);
        let sc = Math.sqrt(dr * dr + dc * dc) / k;
        for (let j = 0; j < drops.length; j += 3) { const ex = c - drops[j], ez = r - drops[j + 1], ds = Math.sqrt(ex * ex + ez * ez) * drops[j + 2]; if (ds < sc) sc = ds; }
        list.push(i, sc);
      }
      const whole = r0 === 0 && q0 === 0 && r1 === H - 1 && q1 === W - 1;
      if (list.length / 2 >= target || whole) {
        const n = list.length / 2, idx = new Uint32Array(n), d = new Float64Array(n);
        for (let j = 0; j < n; j++) { idx[j] = j; d[j] = list[j * 2 + 1]; }
        idx.sort((a, b) => d[a] - d[b]);
        cells = new Int32Array(Math.min(n, target)); for (let j = 0; j < cells.length; j++) cells[j] = list[idx[j] * 2];
        break;
      }
      R *= 2;
    }
    mine = cells;
    if (cells.length) { mineW = { cells, pos: 0, left: cells.length, rate: cells.length / 0.8, add: true }; waves.push(mineW); const lv = leaves(); if (lv) lv.addAt(cells, M); }
  });
  tagFollow({ get x() { return p.x; }, get z() { return p.z; }, y: size * 1.0 + 0.15, until: () => { const end = (() => {
    if (won || rnd !== round) return true;
    if (!fxd.sprayed || !mine || (mineW && waves.includes(mineW))) return false;
    // نفحص كل ربع ثانية: لو انشفط تقريباً كل طينه (يسمح بحبيبات قليلة جداً) يختفي
    const now = performance.now(); if (now - ptr < 250) return false; ptr = now;
    let left = 0; for (let j = 0; j < mine.length; j++) if (grid[mine[j]] >= 2) left++;
    return left <= Math.max(3, Math.floor(mine.length * 0.04)); })();
    if (end) fxd.hold = false;   // الحمّام يختفي مع صورة المخرّب
    return end;
  } }, who, 'bad', img, '+' + Math.round(showAmt).toLocaleString('en-US'));
}

// -------------------------------------------------------------- المساعدين: هدايا ولايكات تنظّف
// الكمية بنفس وحدات العدّاد (من مليون). الأسد ينظف المحل كامل.
const OTHER_MIN = 1000;   // أي هدية مو بالقائمتين تساعد: كل عملة تشيل (قيمة العملة من الإعدادات، 1,000 افتراضياً) وأقل شي 1,000

let cfg = loadCfg();
let SABOTAGE = [], HELP = [];
const SHAPES = ['bot', 'mop', 'scrubber', 'purple', 'blue', 'gold'];
function applyCfg() {
  const entry = (g) => ({ id: 'g' + g.gid, ids: [g.gid], label: g.label, amount: g.kind === 'bad' && g.amount === 'all' ? 100000 : g.amount,
    img: g.img, url: g.url, names: g.names && g.names.length ? g.names : [g.label],
    shape: g.shape || (g.amount === 'all' ? 'gold' : SHAPES[Math.min(4, Math.floor(Math.log10(Math.max(1, g.amount / 1000)) * 1.6))]) });
  SABOTAGE = cfg.gifts.filter(g => g.kind === 'bad').map(entry);
  HELP = cfg.gifts.filter(g => g.kind === 'good').map(entry);
  if (grid) { unit = cfg.startCount / baseCells; shown = -1; hud(true); }
  buildLegend();
}
function saveCfg() { storeCfg(cfg); applyCfg(); }
// تطبيع اسم الهدية: إنجليزي/عربي، بدون مسافات ورموز، أ/إ/آ ← ا، ة ← ه
const giftKey = (x) => String(x == null ? '' : x).toLowerCase().replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/[^\p{L}\p{N}]/gu, '');
// يرجع { g, kind } للهدية: kind = 'bad' مخرّب، 'good' مساعد. الرقم أولاً، وبعدها الاسم.
function matchGift(p) {
  const id = Number(p && p.giftId);
  if (id) for (const [list, kind] of [[SABOTAGE, 'bad'], [HELP, 'good']]) { const g = list.find(x => x.ids.includes(id)); if (g) return { g, kind }; }
  const k = giftKey(p && p.giftName);
  if (!k || (id && k === 'handheart')) return null;   // «Hand Heart» بدون رقم صحيح = ما نعرف أي وحدة
  for (const [list, kind] of [[SABOTAGE, 'bad'], [HELP, 'good']]) { const g = list.find(x => giftKey(x.id) === k || x.names.some(n => giftKey(n) === k)); if (g) return { g, kind }; }
  return null;
}

// المساعد: مكنسة صغيرة تطلع جنب المكنسة وتمشي معها، وتشفط أقرب وساخة لين تشيل كميتها وتختفي
const waves = [];
const bots = [], MAX_BOTS = 6;
const SLOTS = [[1.1, 2.8], [-1.1, 2.8], [2.1, 3.5], [-2.1, 3.5], [0, 4.4], [1.2, 5.2]];   // [يمين/يسار، قدّام] نسبة للمكنسة — قدّامها بمسافة عشان تبان صورة المساعد
function helpClean(amount, who, label, img = '', shape = 'bot', opt = {}) {
  if (won || !grid) return;
  const all = amount === 'all';
  if (all) play('lion', { gap: 500 }); else { play('bot-spawn', { gap: 150, vol: 0.8, jitter: 0.1 }); play('announce-good', { gap: 250, vol: 0.7 }); }
  const amt = all ? 'الكل' : '-' + Math.round(amount).toLocaleString('en-US');
  if (!opt.replay) floatDelta(all ? 'تنظيف الكل' : amt, 'good');
  let units = all ? Infinity : Math.max(1, Math.round(amount / unit));
  if (!all && !opt.replay) {
    // أكبر من الوساخة الباقية (بعد اللي حاجزينه المساعدين الثانيين)؟ الزيادة رصيد بالسالب
    if (bots.some(b => b.all)) { credit += units; units = 0; }
    else {
      const avail = Math.max(0, dirtLeft - bots.reduce((t, b) => t + Math.max(0, b.left), 0));
      if (units > avail) { credit += units - avail; units = avail; }
    }
    shown = -1; hud(true); saveSoon();
  }
  // كثرت المكانس؟ نضيف الكمية لأقلها شغل بدل مكنسة جديدة
  if (bots.length >= MAX_BOTS && !all) {
    const b = bots.reduce((m, x) => (x.left < m.left ? x : m), bots[0]);
    b.left += units; b.rate = Math.max(b.rate, b.left / 10);
    tagFollow({ get x() { return b.x; }, get z() { return b.z; }, get y() { return b.h.tagY || 0.35; }, until: () => b.done }, who, 'good', img, amt); return;
  }
  const used = new Set(bots.map(b => b.slot)); let slot = 0; while (used.has(slot) && slot < SLOTS.length - 1) slot++;
  const dur = all ? 12 : Math.min(20, Math.max(5, 3.5 + Math.sqrt(units) / 25));
  const [ox, oz] = SLOTS[slot], sn = Math.sin(S.yaw), cs = Math.cos(S.yaw);
  let sx = S.x - cs * ox + sn * oz, sz = S.z + sn * ox + cs * oz;   // تطلع قدّام المكنسة مباشرة
  if (hitsCollider(sx, sz, 0.3)) { sx = S.x - cs * ox; sz = S.z + sn * ox; }
  const b = { meta: { who, label, img, shape }, slot, left: units, all, rate: all ? Math.max(1, dirtLeft) / dur : units / dur, x: sx, z: sz, yaw: S.yaw, rs: 0, t: 0,
    h: store.miniBot(sx, sz, shape) };
  b.tag = tagFollow({ get x() { return b.x; }, get z() { return b.z; }, get y() { return b.h.tagY || 0.35; }, until: () => b.done }, who, 'good', img, amt);
  bots.push(b);
}
// إزاحات الخلايا مرتبة بالبعد الحقيقي (دائرة مو مربع) لين نصف قطر 220 خلية (22م)
const OFF_R = 220, OFFS = (() => {
  const l = [];
  for (let dr = -OFF_R; dr <= OFF_R; dr++) for (let dc = -OFF_R; dc <= OFF_R; dc++) { const d = dr * dr + dc * dc; if (d <= OFF_R * OFF_R) l.push([d, dr, dc]); }
  l.sort((a, b) => a[0] - b[0]);
  const o = new Int16Array(l.length * 2), d2 = new Int32Array(l.length);
  l.forEach((x, j) => { o[j * 2] = x[1]; o[j * 2 + 1] = x[2]; d2[j] = x[0]; });
  return { o, d2, n: l.length };
})();
// يشيل لين budget من أقرب خلايا وسخة حول المكنسة الصغيرة
function suckAround(b, budget) {
  const { W, H, RES } = M, cx = Math.floor((b.x - B.bounds.x0) * RES), cz = Math.floor((b.z - B.bounds.z0) * RES);
  let got = 0, minR = 1e9, maxRr = -1, minC = 1e9, maxC = -1;
  const take = (r, c) => {
    if (r < 0 || r >= H || c < 0 || c >= W) return;
    const i = r * W + c; if (grid[i] < 2) return;
    const lv = grid[i] - 1; grid[i] = 1; paint(i, r, c); got += lv;
    if (r < minR) minR = r; if (r > maxRr) maxRr = r; if (c < minC) minC = c; if (c > maxC) maxC = c;
  };
  // نبدأ قبل آخر مكان لقينا فيه وساخة بشوي (المكنسة تتحرك)
  let j = 0; const back = Math.max(0, b.rs - 6); if (back > 0) { let lo = 0, hi = OFFS.n; while (lo < hi) { const m = (lo + hi) >> 1; if (OFFS.d2[m] < back * back) lo = m + 1; else hi = m; } j = lo; }
  let first = -1;
  for (; j < OFFS.n && got < budget; j++) { const before = got; take(cz + OFFS.o[j * 2], cx + OFFS.o[j * 2 + 1]); if (first < 0 && got > before) first = j; }
  b.rs = first >= 0 ? Math.sqrt(OFFS.d2[first]) : OFF_R;
  let exhausted = false;
  if (got < budget && j >= OFFS.n) {   // خلصت الوساخة القريبة: نروح لأقرب وساخة بالمحل (للأسد والكميات الكبيرة)
    let best = -1, bd = Infinity;
    // نمر كل خليتين أول (أسرع)، ولو ما لقينا نمر على كل الخلايا: خلية وسخة وحدة بمكان فردي كانت تعلّق المكنسة والعدّاد
    for (let step = 2; step >= 1 && best < 0; step--)
      for (let r = 0; r < H; r += step) for (let c = 0; c < W; c += step) { if (grid[r * W + c] >= 2) { const d = (r - cz) ** 2 + (c - cx) ** 2; if (d < bd) { bd = d; best = r * W + c; } } }
    if (best < 0) { exhausted = true; if (dirtLeft > 0) dirtLeft = 0; }   // مسحنا كل الخلايا وما فيه وساخة: العدّاد صفر
    else { const br = (best / W) | 0, bc = best - br * W; for (let k = 0; k < OFFS.n && got < budget; k++) take(br + OFFS.o[k * 2], bc + OFFS.o[k * 2 + 1]); }
  }
  if (got) { dirtLeft -= got; M.touch(minC, minR, maxC, maxRr); }
  return { got, exhausted };
}
function stepBots(dt) {
  for (let i = bots.length - 1; i >= 0; i--) {
    const b = bots[i]; b.t += dt;
    // مكانها: جنب المكنسة مع تمايل بسيط يمين ويسار كأنها تمسح
    const [ox, oz] = SLOTS[b.slot], wig = Math.sin(b.t * 1.3 + b.slot) * 0.35;
    const sn = Math.sin(S.yaw), cs = Math.cos(S.yaw);
    let tx = S.x - cs * (ox + wig) + sn * oz, tz = S.z + sn * (ox + wig) + cs * oz;
    if (hitsCollider(tx, tz, 0.3)) { tx = S.x - sn * 1.1; tz = S.z - cs * 1.1; }   // جنبها رف؟ تمشي وراها
    const k = 1 - Math.exp(-dt * 4), px = b.x, pz = b.z;
    b.x += (tx - b.x) * k; b.z += (tz - b.z) * k;
    const mv = Math.hypot(b.x - px, b.z - pz);
    if (mv > 0.004) { let dy = Math.atan2(b.x - px, b.z - pz) - b.yaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy)); b.yaw += dy * Math.min(1, dt * 10); }
    b.h.set(b.x, b.z, b.yaw, mv / Math.max(dt, 1e-3));
    if (won || b.done) continue;
    const budget = b.all ? Math.max(1, b.rate * dt, dirtLeft * dt / 2.5) : Math.min(b.left, Math.max(1, b.rate * dt));   // الكل: يلحق على أي تخريب نزل بعده
    const r = budget > 0 ? suckAround(b, budget) : { got: 0, exhausted: dirtLeft <= 0 };
    if (r.got) { hud(); if (Math.random() < 0.5) store.puff(b.x, b.z, 2, 0.4, 0.4); }
    if (!b.all) b.left -= r.got;
    // مكنسة «الكل» (الأسد) ما تمشي وفيه تخريب بالطريق (سطل نازل أو طين ينتشر): تنتظره وتنظفه بعد
    const incoming = pendingDrops > 0 || waves.length > 0;
    if (!b.all && b.left > 0 && (r.exhausted || dirtLeft <= 0)) { credit += b.left; b.left = 0; shown = -1; hud(true); }   // ما لقى وساخة كفاية: الباقي رصيد
    if ((!b.all && b.left <= 0 && b.t > 1.2) || (b.all ? (r.exhausted || dirtLeft <= 0) && !incoming : r.exhausted || dirtLeft <= 0) && (b.all || b.t > 1.2)) { b.done = true; b.h.remove(); bots.splice(i, 1); play('bot-done', { gap: 200, vol: 0.6 }); }
  }
}
function stepWaves(dt) {
  if (!waves.length) return;
  const { W } = M, nowS = performance.now() / 1000; let minR = 1e9, maxR = -1, minC = 1e9, maxC = -1, removed = 0;
  for (let w = waves.length - 1; w >= 0; w--) {
    const wv = waves[w]; let budget = Math.max(1, wv.rate * dt);
    while (budget > 0 && wv.left > 0 && wv.pos < wv.cells.length) {
      const i = wv.cells[wv.pos++];
      if (wv.add) {           // موجة تخريب: طبقة طين زيادة
        if (!grid[i] || grid[i] > MAX_LAYER) continue;
        const r = (i / W) | 0, c = i - r * W;
        grid[i]++; paint(i, r, c); budget -= 1; wv.left -= 1; removed -= 1; addT[i] = nowS;
        if (r < minR) minR = r; if (r > maxR) maxR = r; if (c < minC) minC = c; if (c > maxC) maxC = c;
        continue;
      }
      if (grid[i] < 2) continue;
      const lv = grid[i] - 1, r = (i / W) | 0, c = i - r * W;
      grid[i] = 1; paint(i, r, c); budget -= lv; wv.left -= lv; removed += lv;
      if (r < minR) minR = r; if (r > maxR) maxR = r; if (c < minC) minC = c; if (c > maxC) maxC = c;
    }
    if (wv.left <= 0 || wv.pos >= wv.cells.length) waves.splice(w, 1);
  }
  if (removed || maxR >= 0) { dirtLeft -= removed; M.touch(minC, minR, maxC, maxR); hud(); }
}
// الدعم ما يضيع أبداً: لو وصل قبل ما يجهز المحل أو أثناء شاشة الفوز ينحفظ ويتطبق أول الجولة الجديدة،
// وأي خطأ في هدية وحدة ما يوقف اللي بعدها
const pendingEv = [];
function safeRun(fn) {
  if (!grid || !store || won || paused) { pendingEv.push(fn); if (pendingEv.length > 500) pendingEv.shift(); return; }
  try { fn(); } catch (e) { console.error(e); }
}
function flushEv() { if (!grid || !store || won || paused) return; const l = pendingEv.splice(0); for (const fn of l) { try { fn(); } catch (e) { console.error(e); } } }
let likeBank = 0, likeName = null;
// المتابعة واللايكات والمشاركة: كل وحدة مساعد أو مخرّب حسب الإعدادات
const interact = (kind, amount, v, label, img) => (kind === 'bad' ? dirtAdd(amount, v, label, img) : helpClean(amount, v, label, img));
function onLikes(count, p) {
  if (dupe(p, 'l' + count)) return;
  const L = cfg.likes; if (!L.on) { likeBank = 0; return; }
  notePlayer(p, L.kind);
  likeBank += Math.max(0, Number(count) || 0); if (p) likeName = p;
  const k = Math.floor(likeBank / L.per);
  if (k > 0) { likeBank -= k * L.per; play('likes', { gap: 200, vol: 0.8 }); const v = viewer(likeName, 'المشاهدين'), kind = L.kind, amt = k * L.amount; safeRun(() => interact(kind, amt, v, (k * L.per) + ' تكبيسة ❤️')); }
}
function onFollow(p) { if (dupe(p, 'f')) return; const F = cfg.follow; if (!F.on) return; notePlayer(p, F.kind); const v = viewer(p, 'متابع جديد'), kind = F.kind, amt = F.amount; safeRun(() => interact(kind, amt, v, 'متابعة ➕')); }
function onShare(p) { if (dupe(p, 's')) return; const S2 = cfg.share; if (!S2.on) return; notePlayer(p, S2.kind); const v = viewer(p, 'مشارك'), kind = S2.kind, amt = S2.amount; safeRun(() => interact(kind, amt, v, 'مشاركة البث 🔁')); }
// -------------------------------------------------------------- المشاركين ونهاية المباراة (نقاط المنصة وساعات الستريمر)
// كل مشاهد يتفاعل (هدية، متابعة، تكبيس، مشاركة) ينحسب مشارك. id من محوّل البث: «tiktok:<يوزر>».
// الفايزين لما ينظف المحل: اللي ساعدوا بالتنظيف. التقرير عبر AGPAuth.reportMatchPoints (CLAUDE.md)،
// والخادم يسجّل من نفس الطلب وقت المباراة بساعات الستريمر (backend/points/streamer-hours.js).
const match = { players: new Map(), reported: false };
function notePlayer(p, kind) {
  const id = p && p.id != null ? String(p.id) : '';
  if (!id || id === 'test') return;
  const e = match.players.get(id) || { id, name: (p.name || p.nickname || p.uniqueId || id), helped: false };
  if (kind === 'good') e.helped = true;
  match.players.set(id, e);
  if (transitioning) late.set(id, e);   // تفاعل وقت الانتقال: ينحسب بمباراة الليفل الجاي
}
// الانتقال بين الليفلين (شاشة الفوز + المشهد السينمائي): اللي يتفاعلون وقتها ينحسبون بالليفل الجاي
let transitioning = false;
const late = new Map();
const MIN_REPORT_MS = 60000;   // جولة أقل من دقيقة وانقطعت (إعادة/خروج) ما تنرسل
function reportMatch(isWin) {
  if (match.reported || !startedAt) return Promise.resolve(null);
  const dur = Date.now() - startedAt - (paused ? Date.now() - pausedAt : 0);
  if (!isWin && dur < MIN_REPORT_MS) return Promise.resolve(null);
  match.reported = true;
  return sendReport([...match.players.values()], isWin, dur);
}
function sendReport(list, isWin, dur) {
  const A = window.AGPAuth; if (!A) return Promise.resolve(null);
  const players = list.map(e => ({ id: e.id, name: e.name }));
  const winnerIds = isWin ? list.filter(e => e.helped).map(e => e.id) : [];
  try {
    if (players.length && typeof A.reportMatchPoints === 'function') return A.reportMatchPoints({ players, winnerIds, teamGame: false, durationMs: dur });
    // بدون مشاركين: نرسل الجولة فاضية عشان وقتها ينحسب بساعات الستريمر (reportMatchPoints ما ترسل شي بدون لاعبين)
    if (typeof A.reportRoundCompletion === 'function') return Promise.resolve(A.reportRoundCompletion([], dur)).catch(() => null);
  } catch (e) {}
  return Promise.resolve(null);
}
window.__roboMatch = match;
const viewer = (p, def) => ({ name: (p && (p.name || p.nickname || p.uniqueId)) || def || 'مشاهد', avatar: (p && (p.avatarUrl || p.profilePictureUrl)) || '' });
// هدايا الكومبو بتيك توك (الوردة ×10…) توصل كذا مرة بعدد تراكمي: نطبّق الفرق بس عشان ما تنحسب مرتين ولا تضيع
// نفس الحدث وصل مرتين من البث (نفس msgId ونفس العدد)؟ ينحسب مرة وحدة
const seenEv = new Set();
function dupe(p, extra) {
  const id = p && (p.msgId ?? p.msg_id ?? p.eventId);
  if (id == null || id === '') return false;
  const k = id + '|' + (extra ?? '');
  if (seenEv.has(k)) return true;
  seenEv.add(k); if (seenEv.size > 3000) seenEv.delete(seenEv.values().next().value);
  return false;
}
const combos = new Map();
function giftTimes(p) {
  const n = Math.max(1, Math.min(999, Number(p.repeatCount ?? p.repeat_count ?? p.giftCount) || 1));
  // خادم المنصة يرسل حدث واحد نهائي لكل كومبو بعدده الكامل (بدون repeatEnd): نطبّق العدد كامل.
  // التجميع بالفرق للأحداث الخام اللي توصل بالتسلسل (فيها repeatEnd) بس، وإلا كومبو ثاني خلال 10 ثواني كان ينحسب ناقص
  if (p.repeatEnd === undefined && p.repeat_end === undefined) return n;
  const end = !!(p.repeatEnd ?? p.repeat_end), now = performance.now();
  if (combos.size > 2000) combos.clear();
  const key = [p.userId ?? p.uniqueId ?? p.name, p.giftId ?? giftKey(p.giftName), p.groupId ?? ''].join('|'), last = combos.get(key), prev = last && now - last.t < 10000 ? last.n : 0;
  // العدد كبر = نطبّق الزيادة بس؛ نفس العدد مع نهاية الكومبو = تأكيد؛ غير كذا = إرسال جديد
  const d = n > prev ? n - prev : n === prev && end ? 0 : n;
  if (end) combos.delete(key); else combos.set(key, { n, t: now });
  return d;
}
function onGift(p) {
  if (!p) return;
  const q = Object.assign({}, p, { giftId: p.giftId ?? p.gift_id ?? (p.gift && p.gift.id), giftName: p.giftName ?? p.gift_name ?? (p.gift && p.gift.name) });
  if (dupe(q, 'g' + (q.repeatCount ?? q.repeat_count ?? ''))) return;
  let m = matchGift(q);
  if (!m) {   // هدية مو بالقائمتين: تساعد حسب قيمتها بالعملات (لو مفعّلة بالإعدادات)
    if (!cfg.other.on) return;
    const coins = Number(q.giftValue ?? q.diamondCount ?? q.diamond_count ?? (q.gift && (q.gift.diamondCount ?? q.gift.diamond_count)) ?? q.coins) || 0;   // giftValue = سعر الهدية الواحدة من خادم المنصة
    const pic = [q.giftPictureUrl, q.giftImageUrl, q.giftImage, q.gift && q.gift.image].find(u => typeof u === 'string' && /^https?:/.test(u)) || '';
    m = { kind: 'good', g: { label: String(q.giftName || 'هدية'), amount: Math.max(OTHER_MIN, coins * cfg.coinValue), shape: 'bot', pic } };
  }
  const times = giftTimes(q); if (!times) return;
  notePlayer(q, m.kind);
  const lbl = m.g.label + (times > 1 ? ' ×' + times : ''), img = giftImg(m.g) || m.g.pic || '', v = viewer(q);
  safeRun(() => {
    if (m.kind === 'bad') dirtAdd(m.g.amount * times, v, lbl, img);
    else helpClean(m.g.amount === 'all' ? 'all' : m.g.amount * times, v, lbl, img, m.g.shape);
  });
}
// تبويب الهدايا بجهتين: يُبنى من نفس الإعدادات عشان يبقى مطابق للعبة، ويتحدث مع أي تعديل
const IC_FOLLOW = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="9" cy="8" r="4"/><path d="M2 21c0-3.9 3.1-7 7-7s7 3.1 7 7"/><path d="M19 8v6M16 11h6"/></svg>';
const IC_SHARE = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 5l7 7-7 7M21 12H9a6 6 0 0 0-6 6v1"/></svg>';
const IC_GIFT = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="8" width="18" height="4" rx="1"/><path d="M5 12v8h14v-8M12 8v12M12 8c-1.5-3-5-3-5-1s3 1 5 1zM12 8c1.5-3 5-3 5-1s-3 1-5 1z"/></svg>';
function buildLegend() {
  const row = (img, ic, label, amt) => {
    const li = document.createElement('li');
    if (img) { const im = new Image(); im.className = 'gi'; im.alt = ''; im.referrerPolicy = 'no-referrer'; im.onerror = () => im.remove(); im.src = img; li.appendChild(im); }
    else { const s = document.createElement('span'); s.className = 'ic'; if (ic.startsWith('<svg')) s.innerHTML = ic; else s.textContent = ic; li.appendChild(s); }
    const b = document.createElement('b'); b.textContent = label; li.appendChild(b);
    const em = document.createElement('em'); em.textContent = amt; li.appendChild(em);
    return li;
  };
  const fmt = (n) => Math.round(n).toLocaleString('en-US');
  const good = document.querySelector('#helpers ul'), bad = document.querySelector('#saboteurs ul');
  if (!good || !bad) return;
  good.textContent = ''; bad.textContent = '';
  const ul = (k) => (k === 'bad' ? bad : good), sg = (k) => (k === 'bad' ? '+' : '-');
  if (cfg.likes.on) ul(cfg.likes.kind).appendChild(row('', '♥', cfg.likes.per + ' تكبيسة', sg(cfg.likes.kind) + fmt(cfg.likes.amount)));
  if (cfg.follow.on) ul(cfg.follow.kind).appendChild(row('', IC_FOLLOW, 'متابعة', sg(cfg.follow.kind) + fmt(cfg.follow.amount)));
  if (cfg.share.on) ul(cfg.share.kind).appendChild(row('', IC_SHARE, 'مشاركة البث', sg(cfg.share.kind) + fmt(cfg.share.amount)));
  HELP.forEach(g => { const all = g.amount === 'all', li = row(giftImg(g), '', g.label, all ? 'ينظّف الكل' : '-' + fmt(g.amount)); if (all) li.classList.add('all'); good.appendChild(li); });
  if (cfg.other.on) { const li = row('', IC_GIFT, 'أي هدية ثانية', '-' + fmt(cfg.coinValue) + '/عملة'); li.classList.add('other'); good.appendChild(li); }
  SABOTAGE.forEach(g => bad.appendChild(row(giftImg(g), '', g.label, '+' + fmt(g.amount))));
}
applyCfg();
window.roboGift = onGift;      // للتجربة: roboGift({ name, giftName: 'Rose', repeatCount: 5 })
window.roboLikes = onLikes;
window.roboFollow = onFollow;
window.roboShare = onShare;   // للتجربة: roboShare({ name })

// ربط البث: نفس اتصال مكتبة الألعاب المحفوظ (games.html)، مثل شد الحبل
(function connectStream() {
  const AGP = window.AymanGamesPlatform;
  if (!AGP || !AGP.events || typeof AGP.events.on !== 'function') return;   // الصفحة مفتوحة بدون المنصة (تجربة)
  const guard = (fn) => (p) => { if (!p) return; try { fn(p); } catch (e) { console.error(e); } };
  AGP.events.on('stream:giftReceived', guard(onGift));
  AGP.events.on('stream:followReceived', guard(onFollow));
  AGP.events.on('stream:likeReceived', guard((p) => onLikes(p.count ?? p.likeCount ?? 1, p)));
  // مشاركة البث: تحتاج الخادم يمرّرها للعبة (stream:shareReceived)
  AGP.events.on('stream:shareReceived', guard(onShare));
  let saved = null;
  try { saved = JSON.parse(localStorage.getItem('agp:agp-stream-connection') || 'null'); } catch (e) {}
  if (saved && saved.username && AGP.streamConnector && typeof AGP.streamConnector.connect === 'function') AGP.streamConnector.connect('tiktok', { username: saved.username });
})();

// -------------------------------------------------------------- اللعب التلقائي: يروح للأماكن اللي فيها وساخة أكثر، بحركة ناعمة
// كثافة الوساخة لكل خلية تنقّل (نص متر) مجموعة على مربع 2.5م. الهدف = أكثف مكان قريب (مع تفضيل اللي قدّامه)،
// ويثبت على هدفه لين ينظف أو يلقى مكان أحسن منه بكثير. الوساخة الصغيرة واللاصقة بالرفوف ما تهمه (تنظف لحالها).
const NR = 2;
let NW = 0, NH = 0;   // مقاس شبكة التنقّل: يتحسب مع كل ليفل (buildNav)
let dist = null, auto = false, navOk = null, mass = null, dens = null, integ = null, ban = null, prev = null, queue = null;
let path = [], pathI = 0, planT = 0, stuckT = 0, stuckX = 0, stuckZ = 0, tgt = -1, banT = 0;
const ac = { thr: 0, turn: 0 };   // أوامر اللعب التلقائي بعد التنعيم
const ncx = (c) => B.bounds.x0 + (c + 0.5) / NR, ncz = (r) => B.bounds.z0 + (r + 0.5) / NR;
function buildNav() {
  NW = Math.round((B.bounds.x1 - B.bounds.x0) * NR); NH = Math.round((B.bounds.z1 - B.bounds.z0) * NR);
  const N = NW * NH; dist = new Int32Array(N); navOk = new Uint8Array(N); mass = new Int32Array(N); dens = new Float32Array(N); integ = new Int32Array((NW + 1) * (NH + 1)); ban = new Uint8Array(N); prev = new Int32Array(N); queue = new Int32Array(N);
  for (let r = 0; r < NH; r++) for (let c = 0; c < NW; c++) navOk[r * NW + c] = hitsCollider(ncx(c), ncz(r), RADIUS + 0.08) ? 0 : 1;
}
const DENS_R = 2, MIN_DENS = 40;   // نصف عرض مربع الكثافة (بخلايا التنقّل)، وأقل كثافة تستاهل يروح لها
function plan() {
  planT = 1.2;
  const { W, H, RES } = M, F = RES / NR;
  mass.fill(0);
  for (let r = 0; r < H; r++) { const ro = ((r / F) | 0) * NW, rw = r * W; for (let c = 0; c < W; c++) { const i = rw + c; if (grid[i] >= 2 && !hard[i]) mass[ro + ((c / F) | 0)] += grid[i] - 1; } }
  // مجموع الكثافة على مربع حول كل خلية (صورة تراكمية)
  const IW = NW + 1;
  for (let r = 0; r < NH; r++) { let row = 0; for (let c = 0; c < NW; c++) { row += mass[r * NW + c]; integ[(r + 1) * IW + c + 1] = integ[r * IW + c + 1] + row; } }
  for (let r = 0; r < NH; r++) { const ra = Math.max(0, r - DENS_R), rb = Math.min(NH, r + DENS_R + 1);
    for (let c = 0; c < NW; c++) { const ca = Math.max(0, c - DENS_R), cb = Math.min(NW, c + DENS_R + 1);
      dens[r * NW + c] = integ[rb * IW + cb] - integ[ra * IW + cb] - integ[rb * IW + ca] + integ[ra * IW + ca]; } }
  const c0 = Math.max(0, Math.min(NW - 1, Math.floor((S.x - B.bounds.x0) * NR))), r0 = Math.max(0, Math.min(NH - 1, Math.floor((S.z - B.bounds.z0) * NR)));
  let s = r0 * NW + c0;
  if (!navOk[s]) { let best = -1, bd = 1e9;
    for (let dr = -2; dr <= 2; dr++) for (let dc = -2; dc <= 2; dc++) { const rr = r0 + dr, cc = c0 + dc; if (rr < 0 || rr >= NH || cc < 0 || cc >= NW || !navOk[rr * NW + cc]) continue; const d = dr * dr + dc * dc; if (d < bd) { bd = d; best = rr * NW + cc; } }
    if (best < 0) { path = []; return; } s = best; }
  // كل الأماكن اللي يوصلها (بدون ما يدخل بالرفوف)
  prev.fill(-1); prev[s] = s; dist[s] = 0; let h = 0, t = 0; queue[t++] = s;
  while (h < t) { const i = queue[h++], c = i % NW, r = (i - c) / NW;
    for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) { if (!dr && !dc) continue;
      const rr = r + dr, cc = c + dc; if (rr < 0 || rr >= NH || cc < 0 || cc >= NW) continue;
      const j = rr * NW + cc; if (prev[j] >= 0 || !navOk[j]) continue;
      if (dr && dc && (!navOk[r * NW + cc] || !navOk[rr * NW + c])) continue;
      prev[j] = i; dist[j] = dist[i] + 1; queue[t++] = j; } }
  const hx = Math.sin(S.yaw), hz = Math.cos(S.yaw);
  const score = (j) => { const jc = j % NW, dx = ncx(jc) - S.x, dz = ncz((j - jc) / NW) - S.z, L = Math.hypot(dx, dz) || 1;
    const f = 0.5 + 0.5 * (dx * hx + dz * hz) / L;
    return dens[j] / (dist[j] / NR + 4) * (0.3 + f * f); };   // كثافة أعلى، أقرب، وقدّامه أحسن بكثير من جنبه أو وراه (يمشي خطوط مستقيمة)
  let best = -1, bs = 0;
  for (let k = 0; k < t; k++) { const j = queue[k]; if (dist[j] < 6 || ban[j] || dens[j] < MIN_DENS || !mass[j]) continue; const sc = score(j); if (sc > bs) { bs = sc; best = j; } }
  // يثبت على هدفه الحالي إلا لو لقى مكان أحسن منه بوضوح (عشان ما يتردد يمين ويسار)
  if (tgt >= 0 && prev[tgt] >= 0 && dist[tgt] >= 2 && !ban[tgt] && mass[tgt] && dens[tgt] >= MIN_DENS && best >= 0 && bs < score(tgt) * 2) best = tgt;
  tgt = best; path = []; pathI = 0;
  if (best >= 0) { for (let i = best; i !== s; i = prev[i]) path.push(i); path.reverse(); }
}
function autoDrive(dt) {
  planT -= dt; stuckT += dt; banT -= dt;
  if (banT <= 0) { ban.fill(0); banT = 20; }
  if (stuckT > 1.5) { if (tgt >= 0 && Math.hypot(S.x - stuckX, S.z - stuckZ) < 0.25) { ban[tgt] = 1; tgt = -1; planT = 0; } stuckT = 0; stuckX = S.x; stuckZ = S.z; }
  while (pathI < path.length && Math.hypot(ncx(path[pathI] % NW) - S.x, ncz((path[pathI] / NW) | 0) - S.z) < 0.6) pathI++;
  if (path.length && pathI >= path.length) { planT = 0; }
  if (planT <= 0) plan();
  let thr = 0, turn = 0;
  if (pathI < path.length) {
    // يقصد أبعد نقطة بالمسار يشوفها بخط مستقيم بدون رف بالنص (يقص الزوايا بدل ما يمشي درج)
    let k2 = pathI;
    for (let k = Math.min(path.length - 1, pathI + 30); k > pathI; k--) { const q = path[k]; if (los(S.x, S.z, ncx(q % NW), ncz((q / NW) | 0))) { k2 = k; break; } }
    const wp = path[k2], tx = ncx(wp % NW), tz = ncz((wp / NW) | 0);
    let err = Math.atan2(tx - S.x, tz - S.z) - S.yaw; err = Math.atan2(Math.sin(err), Math.cos(err));
    const a = Math.abs(err);
    // لف مع تخميد (يطرح سرعة اللف الحالية) عشان ما يتمايل يمين ويسار حول خط المسار
    turn = Math.max(-0.8, Math.min(0.8, err * 1.1 - (S.w / TURN) * 0.7));
    thr = a > 1.6 ? 0.22 : 0.3 + 0.48 * Math.max(0, Math.cos(err));   // يخفف مع اللفة بدل ما يوقف ويدور حول نفسه
  }
  // تنعيم: السرعة واللف يتغيرون بالتدريج
  ac.thr += (thr - ac.thr) * (1 - Math.exp(-dt * 3));
  ac.turn += (turn - ac.turn) * (1 - Math.exp(-dt * 14));
  return { thr: ac.thr, turn: ac.turn };
}
function los(x0, z0, x1, z1) {
  const d = Math.hypot(x1 - x0, z1 - z0), n = Math.max(1, Math.ceil(d * NR * 3));
  for (let k = 1; k <= n; k++) { const t = k / n; if (t * d < 0.35) continue;
    const c = Math.floor((x0 + (x1 - x0) * t - B.bounds.x0) * NR), r = Math.floor((z0 + (z1 - z0) * t - B.bounds.z0) * NR);
    if (c < 0 || r < 0 || c >= NW || r >= NH || !navOk[r * NW + c]) return false; }
  return true;
}
// المنظور: خلف الروبوت (الأساسي)، واسع، أوسع — زر تحت أو حرف V، وينحفظ للمرة الجاية
const VIEWS = ['خلف الروبوت', 'واسع', 'أوسع'];
function setView(n) {
  if (!store || !store.setView) return;
  store.setView(n);
  $('camBtn').textContent = 'المنظور: ' + VIEWS[store.view];
}
function setAuto(on) { auto = on; const b = $('autoBtn'); b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); path = []; planT = 0; tgt = -1; ac.thr = ac.turn = 0; }


// -------------------------------------------------------------- حفظ الجولة (تحديث الصفحة / انقطاع النت / إغلاق بالغلط)
// كل ثانيتين + لما الصفحة تختفي: الأرضية والعدّاد ومكان المكنسة والمشاركين والمساعدين والتخريب اللي بالطريق.
// IndexedDB لأن الأرضية ~600KB. انقطاع اتصال البث نفسه ما يمسح شي: المحوّل يرجع يتصل لحاله والجولة شغالة.
const SAVE_DB = 'robo-cleaner', SAVE_ST = 'round', SAVE_META = 'robo-cleaner-save-meta', STALE_MS = 3 * 3600e3;
let dbRef = null, dbP = null;
function openDb() {
  if (!dbP) dbP = new Promise((ok) => {
    try { const r = indexedDB.open(SAVE_DB, 1); r.onupgradeneeded = () => r.result.createObjectStore(SAVE_ST); r.onsuccess = () => { dbRef = r.result; ok(dbRef); }; r.onerror = () => ok(null); }
    catch (e) { ok(null); }
  });
  return dbP;
}
function dbDo(mode, fn) {
  const run = (d) => new Promise((ok) => { if (!d) return ok(null); try { const t = d.transaction(SAVE_ST, mode), q = fn(t.objectStore(SAVE_ST)); t.oncomplete = () => ok(q && q.result); t.onerror = t.onabort = () => ok(null); } catch (e) { ok(null); } });
  return dbRef ? run(dbRef) : openDb().then(run);   // بعد ما تنفتح: المعاملة تبدأ على طول (مهم وقت إغلاق الصفحة)
}
// الأرضية (كبيرة) بـIndexedDB كل ثانيتين، والباقي (صغير) بـlocalStorage — يكتب فوراً حتى وقت إغلاق الصفحة،
// لأن كتابة IndexedDB وقت التحديث ممكن ما تكمل. عند الرجوع: العدّاد ينحسب من الأرضية نفسها عشان يطابقها.
let roundId = '';
function snapshot() {
  if (!grid || !startedAt || won) return null;
  const now = Date.now();
  return {
    v: 1, id: roundId, t: now, map: cfg.map, level, W: M.W, H: M.H, grid, dirtLeft, credit, baseCells, round,
    elapsed: now - startedAt - (paused ? now - pausedAt : 0),
    S: { x: S.x, z: S.z, yaw: S.yaw },
    players: [...match.players.values()], likeBank, likeName,
    bots: bots.filter(b => !b.done).map(b => ({ meta: b.meta, left: b.all ? 'all' : b.left })),
    waves: waves.map(w => ({ cells: w.cells.slice(w.pos), left: w.left, add: !!w.add, rate: w.rate })),
    adds: pendingAdds.map(a => ({ ...a })),
    recent: recentAdds.map(a => ({ ...a })),   // رُشّت بعد آخر حفظ للأرضية: لو رجعت الصفحة يعاد رشها
  };
}
let saveT = 0;
function saveMeta(sv) {
  const { grid: _g, waves: _w, ...meta } = sv;
  try { localStorage.setItem(SAVE_META, JSON.stringify({ ...meta, shown: shownCount(leftCells()) })); } catch (e) {}
}
function saveNow(metaOnly) {
  const sv = snapshot(); if (!sv) return;
  saveMeta(sv);
  if (!metaOnly) { const t = sv.t; dbDo('readwrite', (st) => st.put(sv, 'cur')).then(() => { for (let i = recentAdds.length - 1; i >= 0; i--) if (recentAdds[i].at <= t) recentAdds.splice(i, 1); }); }
}
function saveSoon() { clearTimeout(saveT); saveT = setTimeout(saveNow, 300); }
function clearSave() { clearTimeout(saveT); dbDo('readwrite', (st) => st.delete('cur')); try { localStorage.removeItem(SAVE_META); } catch (e) {} }
async function restoreRound() {
  const qs = new URLSearchParams(location.search), fresh = qs.has('new');
  if (fresh) history.replaceState(null, '', location.pathname);
  await openDb();
  const sv = await dbDo('readonly', (st) => st.get('cur'));
  let lm = null; try { lm = JSON.parse(localStorage.getItem(SAVE_META) || 'null'); } catch (e) {}
  // الأحدث من localStorage (نفس الجولة): مكان المكنسة والمشاركين والمساعدين والتخريب اللي بالطريق
  if (sv && lm && lm.id && lm.id === sv.id && lm.t > sv.t) {
    const { grid: g, waves: w, baseCells: bc } = sv, seen = new Set(), adds = [];
    // التخريب: اللي ما وصل الأرض بأي نسخة، أو انرش بعد حفظ الأرضية = يعاد
    for (const a of [...(sv.adds || []), ...(lm.adds || []), ...(lm.recent || []).filter(a => a.at > sv.t)]) if (a && !seen.has(a.k)) { seen.add(a.k); adds.push(a); }
    Object.assign(sv, lm, { grid: g, waves: w, baseCells: bc, adds });
  }
  const valid = !!(sv && sv.v === 1 && sv.W === M.W && sv.H === M.H && sv.grid && sv.grid.length === grid.length && sv.map === cfg.map && (sv.level || 'supermarket') === level);
  const stale = valid && Date.now() - sv.t > STALE_MS;
  if (!valid || fresh || stale) {
    // جولة قديمة ما كمّلها أحد: تنرسل الحين عشان وقتها ينحسب بساعات الستريمر
    if (valid && sv.elapsed >= MIN_REPORT_MS) sendReport(sv.players || [], false, sv.elapsed);
    start(); return false;
  }
  try {
    const { W, H } = M;
    grid.set(sv.grid);
    for (let r = 0, i = 0; r < H; r++) for (let c = 0; c < W; c++, i++) paint(i, r, c);
    M.touch(); resetLeaves();
    baseCells = sv.baseCells || 1; unit = cfg.startCount / baseCells;
    dirtLeft = 0; for (let i = 0; i < grid.length; i++) if (grid[i] >= 2) dirtLeft += grid[i] - 1;
    credit = Math.max(0, Number(sv.credit) || 0);
    roundId = sv.id || roundId;
    round = (sv.round || 0) + 1; won = false; $('win').hidden = true; cd = -1; $('cd').hidden = true;
    Object.assign(S, { x: sv.S.x, z: sv.S.z, yaw: sv.S.yaw, v: 0, w: 0, vx: 0, vz: 0 });
    match.players.clear(); (sv.players || []).forEach(e => match.players.set(e.id, e)); match.reported = false;
    likeBank = sv.likeBank || 0; likeName = sv.likeName || null;
    startedAt = Date.now() - (sv.elapsed || 0);
    for (const w of sv.waves || []) if (w.cells && w.cells.length) waves.push({ cells: w.cells, pos: 0, left: w.left, rate: w.rate, add: w.add });
    store.snapCamera();
    shown = -1; hud(true);
    // المساعدين اللي ما خلصوا، والتخريب اللي ما وصل الأرض: يرجعون يكمّلون
    for (const b of sv.bots || []) { const m = b.meta || {}; helpClean(b.left === 'all' ? 'all' : b.left * unit, m.who || { name: 'مساعد' }, m.label || '', m.img || '', m.shape || 'bot', { replay: true }); }
    for (const a of sv.adds || []) dirtAdd(a.net != null ? a.net : a.amount, a.who || { name: 'مخرّب' }, a.label || '', a.img || '', { replay: a.net != null, show: a.amount });
    const el = $('qnote'); if (el) { el.textContent = 'رجعت الجولة المحفوظة ✓'; el.classList.add('on'); setTimeout(() => el.classList.remove('on'), 2600); }
    flushEv();
    return true;
  } catch (e) { console.error(e); start(); return false; }
}
window.__roboSave = { saveNow, clearSave, snapshot };

// -------------------------------------------------------------- البداية
// زر الإيقاف المؤقت (يسار فوق): يوقف كل شي ويتحول لاستئناف
const PAUSE_IC = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><rect x="6" y="5" width="4" height="14" rx="1"/><rect x="14" y="5" width="4" height="14" rx="1"/></svg>';
const PLAY_IC = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M7 4.5v15l12-7.5z"/></svg>';
let paused = false, pausedAt = 0;
function setPause(on, force) {
  if (on === paused) return;
  if (on && transitioning && !force) return;   // ما فيه إيقاف وسط الانتقال (إلا شاشة الإعدادات)
  paused = on; if (store) store.setPaused(on); keys.clear();
  if (on) pausedAt = Date.now(); else startedAt += Date.now() - pausedAt;
  const b = $('pauseBtn'); b.innerHTML = (on ? PLAY_IC : PAUSE_IC) + (on ? 'استئناف' : 'إيقاف'); b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on));
  $('pz').hidden = !on;
  if (!pausedBySettings || !on) play(on ? 'pause' : 'resume', { gap: 150, vol: 0.7 });
  if (on) vacuum(0, false, false);
  if (!on) flushEv();   // الدعم اللي وصل وقت الإيقاف ينطبق مع الاستئناف
}
$('pauseBtn').innerHTML = PAUSE_IC + 'إيقاف';
$('pauseBtn').onclick = (e) => { setPause(!paused); e.currentTarget.blur(); };

// يبدّل الليفل النشط: المشهد (القناع والتصادم والكاميرا)، وشبكة الوساخة والتنقّل.
// الشبكة الثابتة لكل ليفل تنبني مرة وحدة وتنحفظ، عشان الرجوع لليفل يكون سريع.
const gridCache = {};
// أوراق الشجر: بالباحة بس
const leaves = () => (level === 'yard' && store && store.yard ? store.yard.leaves : null);
function resetLeaves() {
  if (!store || !store.yard) return;
  const lv = leaves();
  if (lv) lv.scatter(grid, M, LEAF_CAP[Math.max(0, store.quality.tier)]); else store.yard.leaves.clear();
}
function startLevel(id, { fresh = true } = {}) {
  level = id; B = levelLayout(id);
  store.setLevel(id); M = store.mask;
  { const t = document.querySelector('#cd span'); if (t) t.textContent = id === 'yard' ? 'الباحة نظيفة! الفوز بعد' : 'المحل نظيف! الفوز بعد'; }
  const g = gridCache[id];
  if (g) ({ grid, hard, addT, sweepMark, sweepBuf, sweepStack } = g);
  else { buildGrid(); gridCache[id] = { grid, hard, addT, sweepMark, sweepBuf, sweepStack }; }
  buildNav();
  Object.assign(S, { x: B.start.x, z: B.start.z, yaw: B.startYaw, v: 0, w: 0, vx: 0, vz: 0 });
  if (fresh) start();
}

function start({ keepDirt = false } = {}) {
  // وسط الانتقال لليفل الجاي: جولة جديدة (R أو من الإعدادات) تتخطى المشهد بس، والانتقال يكمل
  if (transitioning && !keepDirt) { skipCine(); return; }
  if (startedAt && !won) reportMatch(false);   // جولة انقطعت بإعادة: وقتها ينحسب
  match.players.clear(); match.reported = false;
  if (keepDirt) late.forEach((e, id) => match.players.set(id, e));
  late.clear(); transitioning = false;
  // الإعدادات مفتوحة (فتحها المذيع وقت المشهد): اللعبة تبقى موقفة لين يقفلها
  if (paused && !(settings && settings.isOpen)) setPause(false);
  won = false; $('win').hidden = true; cd = -1; $('cd').hidden = true;
  Object.assign(S, { x: B.start.x, z: B.start.z, yaw: B.startYaw, v: 0, w: 0, vx: 0, vz: 0 });
  waves.length = 0; round++;
  if (ban) ban.fill(0); path = []; planT = 0; tgt = -1;
  while (bots.length) { const b = bots.pop(); b.done = true; b.h.remove(); }
  credit = 0; if (!keepDirt) { dirtyAll(); resetLeaves(); } shown = -1; hud(true);   // keepDirt: الليفل تجهّز وقت المشهد السينمائي
  store.snapCamera();
  startedAt = Date.now(); roundId = startedAt.toString(36) + Math.random().toString(36).slice(2, 6);
  mileMark = -1;
  play('round-start', { gap: 500, vol: 0.8 });
  saveSoon(true);
  flushEv();
}

// -------------------------------------------------------------- كل إطار
function tick(dt) {
  // تحكم منظور أول: فوق/تحت = قدّام/ورا، يمين/يسار = لف
  let thr = 0, turn = 0;
  if (keys.has('ArrowUp') || keys.has('KeyW')) thr += 1;
  if (keys.has('ArrowDown') || keys.has('KeyS')) thr -= 0.6;
  if (keys.has('ArrowLeft') || keys.has('KeyA')) turn += 1;
  if (keys.has('ArrowRight') || keys.has('KeyD')) turn -= 1;
  if (pad.thr || pad.turn) { thr = pad.thr; turn = pad.turn; }   // يد التحكم
  kbHint(!!(thr || turn));
  // عصا اللمس: منطقة ميتة، تثبيت على الخط المستقيم، ولف ناعم عند الميلان الخفيف
  // العصا: قدّام/ورا بس — اللف من سحب الجهة اليسار
  if (Math.hypot(joy.x, joy.y) > 0.15) {
    let jx = joy.x; if (Math.abs(jx) < Math.abs(joy.y) * 0.36) jx = 0;   // قريب من العمودي = مستقيم بدون لف
    const ax = Math.max(0, (Math.abs(jx) - 0.08) / 0.92);
    const jy = joy.y, ay = Math.max(0, (Math.abs(jy) - 0.08) / 0.92);
    thr = -Math.sign(jy) * ay * (jy > 0 ? 0.6 : 1);
    turn = -Math.sign(jx) * Math.pow(ax, 1.8) * 0.3;   // لف خفيف جداً من العصا
  }
  if (auto && navOk && !won && !thr && !turn) ({ thr, turn } = autoDrive(dt));
  S.v += (thr * MAX_V - S.v) * (1 - Math.exp(-dt * 6));
  S.w += (turn * TURN - S.w) * (1 - Math.exp(-dt * 12));
  S.yaw += S.w * dt;
  S.vx = Math.sin(S.yaw) * S.v; S.vz = Math.cos(S.yaw) * S.v;
  const sp = Math.abs(S.v);

  // حركة على خطوات صغيرة عشان الشفط ما يترك فراغات + تصادم دائرة/مستطيل
  const steps = Math.max(1, Math.ceil(sp * dt / 0.15));
  let cleaned = 0, hit = false;
  for (let s = 0; s < steps; s++) {
    let nx = S.x + S.vx * dt / steps, nz = S.z + S.vz * dt / steps;
    for (let it = 0; it < 2; it++) for (const c of B.colliders) {
      const px = Math.max(c.x0, Math.min(c.x1, nx)), pz = Math.max(c.z0, Math.min(c.z1, nz));
      const dx = nx - px, dz = nz - pz, d2 = dx * dx + dz * dz;
      if (d2 < RADIUS * RADIUS) { const d = Math.sqrt(d2) || 1e-4; nx += dx / d * (RADIUS - d); nz += dz / d * (RADIUS - d); hit = true; }
    }
    nx = Math.max(B.bounds.x0 + RADIUS, Math.min(B.bounds.x1 - RADIUS, nx)); nz = Math.max(B.bounds.z0 + RADIUS, Math.min(B.bounds.z1 - RADIUS, nz));
    S.x = nx; S.z = nz;
    if (!won) cleaned += cleanAt(S.x, S.z, CLEAN_R);
  }
  if (!won) cleaned += cleanHardNear(S.x, S.z, HARD_REACH);
  sweepT -= dt; if (sweepT <= 0) { sweepT = 1; sweepSmall(); }
  if (hit && sp > 2.5 && !auto) { store.bump(0.06); S.v *= 0.5; }
  vacuum(Math.min(1, sp / MAX_V), cleaned > 0, !won && !paused);
  if (cleaned) { store.puff(S.x + Math.sin(S.yaw) * 0.3, S.z + Math.cos(S.yaw) * 0.3, Math.min(5, 1 + cleaned / 15), 0.55); hud(); }
  stepWaves(dt);
  { const lv = leaves(); if (lv) lv.update(dt, grid, S); }
  stepBots(dt);
  stepTags();
  hud();   // كل فريم: آخر تنظيف ما يضيع بسبب حد التحديث (60ms) ويعلق العدّاد فوق الصفر
  if (!won) stepCountdown(dt);

  store.pose.x = S.x; store.pose.z = S.z; store.pose.yaw = S.yaw; store.pose.speed = Math.min(1, sp / MAX_V);
}

// شرح أزرار الكيبورد مكان العصا: يختفي مع الحركة ويرجع شفاف لما يوقف
let kbMoving = false;
function kbHint(mv) {
  if (mv === kbMoving) return; kbMoving = mv;
  const el = $('kb'); if (!el) return;
  el.classList.toggle('moving', mv); if (mv) el.classList.add('idle');
}

// -------------------------------------------------------------- الواجهة: عدّاد + تنبيهات التخريب فقط
let shown = -1, hudT = 0;
function hud(force) {
  const now = performance.now(); if (!force && now - hudT < 60) return; hudT = now;
  const val = shownCount(leftCells());
  if (val === shown) return;
  const el = $('count');
  if (shown >= 0 && val > shown) { el.classList.remove('up'); void el.offsetWidth; el.classList.add('up'); }
  shown = val; el.textContent = val.toLocaleString('en-US');
  el.classList.toggle('neg', val < 0);   // بالسالب = لصالحه
  // كل 50,000 تنقص من العدّاد: صوت عملات
  const m = Math.floor(Math.max(0, val) / 50000);
  if (mileMark >= 0 && m < mileMark && !won) play('milestone', { gap: 400, vol: 0.7 });
  mileMark = m;
}
let mileMark = -1;
// إعلان بنص الشاشة (بدون كرت): أحمر للمخرّب وأخضر للمساعد، واحد ورا الثاني
const annQ = []; let annBusy = false;
function avatarEl(v, cls) {
  const d = document.createElement('span'); d.className = 'av ' + cls;
  d.textContent = (v.name || '؟').trim().charAt(0);
  if (v.avatar) { const im = new Image(); im.referrerPolicy = 'no-referrer'; im.alt = ''; im.onload = () => { d.textContent = ''; d.appendChild(im); }; im.src = v.avatar; }
  return d;
}
function announce(kind, v, text, amount, img = '') {
  annQ.push({ kind, v, text, amount, img });
  if (annQ.length > 12) annQ.splice(0, annQ.length - 12);   // زحمة؟ نتخطى القديم
  if (!annBusy) nextAnn();
}
function nextAnn() {
  const it = annQ.shift(); if (!it) { annBusy = false; return; }
  annBusy = true;
  const el = document.createElement('div'); el.className = 'ann ' + it.kind;
  el.appendChild(avatarEl(it.v, it.kind));
  const tx = document.createElement('div'); tx.className = 'tx';
  tx.innerHTML = '<b></b><span></span>';
  tx.querySelector('b').textContent = it.v.name; tx.querySelector('span').textContent = it.text;
  el.appendChild(tx);
  if (it.img) { const gi = new Image(); gi.className = 'gi'; gi.alt = ''; gi.src = it.img; el.appendChild(gi); }
  const em = document.createElement('em'); em.textContent = it.amount; el.appendChild(em);
  $('ann').appendChild(el);
  const hold = annQ.length > 3 ? 1100 : 2200;   // لو الطابور طويل نسرّع
  setTimeout(() => el.classList.add('out'), hold);
  setTimeout(() => { el.remove(); nextAnn(); }, hold + 320);
}
// صورة واسم المشاهد فوق الحمّام أو المكنسة الصغيرة
const tags = [];
function tagFollow(target, v, kind, img = '', amount = '') {
  const el = document.createElement('div'); el.className = 'tag ' + kind;
  const row = document.createElement('div'); row.className = 'row'; row.appendChild(avatarEl(v, kind));
  if (img) { const gi = new Image(); gi.className = 'gi'; gi.alt = ''; gi.referrerPolicy = 'no-referrer'; gi.onerror = () => gi.remove(); gi.src = img; row.appendChild(gi); }
  el.appendChild(row); const n = document.createElement('b'); n.textContent = v.name; el.appendChild(n);
  if (amount) { const em = document.createElement('em'); em.textContent = amount; el.appendChild(em); }
  $('tags').appendChild(el);
  const t = { el, target }; tags.push(t); return t;
}
function stepTags() {
  for (let i = tags.length - 1; i >= 0; i--) {
    const t = tags[i];
    if (t.target.until()) { t.el.remove(); tags.splice(i, 1); continue; }
    const p = store.toScreen(t.target.x, t.target.y, t.target.z);
    t.el.style.display = p.on ? '' : 'none';
    t.el.style.transform = `translate(${p.x}px, ${p.y}px) translate(-50%, ${t.target.below ? '8px' : '-100%'})`;
  }
}
// تنبيه صغير يختفي، بس لما المذيع يغيّر الجرافيك يدوياً (التلقائي صامت)
let qnoteT = 0, qnoteReady = false;
// أسفل الشاشة: الرسومات حسب قوة الجهاز + مستواها الحالي
function gfxFooter(tier, manual) {
  const el = $('gfx'); if (!el) return;
  const names = ['ضعيف جداً', 'منخفض', 'متوسط', 'عالي', 'فائق'];
  el.textContent = ''; el.append(manual ? 'الرسومات مضبوطة يدوياً · المستوى: ' : 'الرسومات حسب قوة جهازك · المستوى: ');
  const b = document.createElement('b'); b.textContent = names[tier] || '…'; b.dataset.tier = tier; el.appendChild(b);
}
function qualityNote(tier, manual) {
  gfxFooter(tier, manual);
  if (!qnoteReady) return;
  const el = $('qnote'), names = ['ضعيف جداً', 'منخفض', 'متوسط', 'عالي', 'فائق'];
  el.textContent = 'الجرافيك: ' + (manual ? names[tier] : 'تلقائي (' + names[tier] + ')');
  el.classList.add('on'); clearTimeout(qnoteT); qnoteT = setTimeout(() => el.classList.remove('on'), 1800);
}
// بعد ما يخلص التنظيف: عد تنازلي 45 ثانية، وأي تخريب يلغيه
const winWait = () => Math.max(5, Math.min(600, Number(cfg.winWait) || 45)); let cd = -1, cdShown = -1;
function stepCountdown(dt) {
  const clean = dirtLeft <= 0 && pendingDrops === 0 && !waves.length;
  if (!clean) { if (cd >= 0) { cd = -1; $('cd').hidden = true; play('cancel', { gap: 400, vol: 0.7 }); } return; }
  if (cd < 0) { cd = winWait(); cdShown = -1; $('cd').hidden = false; }
  cd -= dt;
  const s = Math.max(0, Math.ceil(cd));
  if (s !== cdShown) { cdShown = s; $('cdNum').textContent = s; if (s > 0 && s <= 10) play('tick', { gap: 300, vol: s <= 3 ? 1 : 0.7, rate: s <= 3 ? 1.15 : 1 }); }
  if (cd <= 0) win();
}
function win() {
  won = true; cd = -1; $('cd').hidden = true;
  const s = Math.round((Date.now() - startedAt) / 1000);
  $('winTime').textContent = Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
  $('win').hidden = false;
  vacuum(0, false, false);
  play('win', { gap: 1000 }); setTimeout(() => play('cheer', { gap: 1000, vol: 0.6 }), 450);
  reportMatch(true);   // كل ليفل مباراة لحالها بنقاطها
  clearSave();
  const next = nextLevel(level), name = (LEVELS.find(l => l.id === level) || {}).name || '';
  $('winWhere').textContent = name;
  if (next) {
    // الليفل الجاي ينحفظ قبل أي شي: لو انقطعت الصفحة وسط الانتقال، ترجع على الليفل الجاي ونقاط هذا ما تنرسل مرتين
    saveLevel(next); transitioning = true;
    $('winTitle').textContent = '✨ المحل يلمع!';
    $('winNext').textContent = 'ننتقل لل' + ((LEVELS.find(l => l.id === next) || {}).name || '') + '…'; $('winNext').hidden = false;
    $('again').hidden = true;
    goNextLevel(next);
  } else {
    $('winTitle').textContent = '🌳 الباحة تلمع!';
    $('winNext').textContent = 'خلصت الليفلين'; $('winNext').hidden = false;
    $('again').hidden = false;
  }
}
// الانتقال لليفل الجاي: ثانيتين شاشة الفوز، وبعدها المشهد السينمائي (العامل يطلع بالمكنسة)، وبعده الليفل.
// الهدايا وقتها تنحفظ (safeRun: اللعبة «فايزة») وتنطبق أول ما يبدأ الليفل الجاي.
let nextT = 0, cine = null;
function goNextLevel(next) {
  clearTimeout(nextT);
  nextT = setTimeout(() => {
    if (!won || level === next) return;
    const L2 = levelLayout(next);
    $('win').hidden = true; $('skipCine').hidden = false; vacuum(0, false, false);
    cine = playCinematic(store, { from: { x: S.x, z: S.z, yaw: S.yaw }, door: { x: 20, z: 24.2 }, to: { ...L2.start, yaw: L2.startYaw }, free: (x, z) => !hitsCollider(x, z, 0.6) });
    // الليفل الجاي يجهز من أول المشهد (الوساخة والأوراق تبان والعامل طالع)، واللعب واقف (won) لين يخلص المشهد
    startLevel(next, { fresh: false }); dirtyAll(); resetLeaves(); shown = -1; hud(true);
    cine.done.then(() => { cine = null; $('skipCine').hidden = true; if (won && level === next) start({ keepDirt: true }); });
  }, 2000);
}
const skipCine = () => { if (cine) { cine.skip(); return true; } return false; };
$('skipCine').onclick = (e) => { e.currentTarget.blur(); skipCine(); };

// -------------------------------------------------------------- الأحداث
function testKeys() {
  if (/[?&]test\b/.test(location.search)) return true;
  try { const c = JSON.parse(localStorage.getItem('agp:agp-stream-connection') || 'null'); return !(c && c.username); } catch (e) { return true; }
}
addEventListener('keydown', (e) => {
  if (settings && settings.isOpen) return;   // شاشة الإعدادات مفتوحة: الكيبورد للكتابة بس
  if (e.target && e.target.closest && e.target.closest('#sndPop')) return;   // شريط الصوت: الأسهم تغيّر المستوى
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
  if (cine && (e.code === 'Space' || e.code === 'Enter' || e.code === 'NumpadEnter')) { skipCine(); return; }
  keys.add(e.code);
  // أزرار التجربة (هدايا وهمية وR جولة جديدة) تشتغل بس بدون بث مربوط (أو ?test بالرابط)، وبدون تكرار ضغطة مطوّلة:
  // ضغطة بالغلط أثناء البث كانت تطلّع أسد وهمي أو تصفّر الجولة
  if (e.repeat || !testKeys()) { if (e.code === 'KeyP' && !e.repeat) setPause(!paused); if (e.code === 'KeyT' && !e.repeat) setAuto(!auto); if (e.code === 'KeyV' && !e.repeat && store) setView(store.view + 1); if (e.code === 'KeyG' && !e.repeat) store.quality.cycle(); return; }
  // تجربة بدون بث: 1 وردة، 2 قلبي بين يديك، 3 زرافة، 4 مجرة، 5 الغوص مع الحيتان، 6 أسد، 7 = 100 تكبيسة
  // المخرّبين: 8 فولو، 9 تيك توك، 0 قلب وأيادي، - بندقية المال، = قنديل البحر، Backspace لقاء المستقبل
  const test = { Digit1: 'Rose', Digit2: 'Heart In Your Hands', Digit3: 'Giraffe', Digit4: 'Galaxy', Digit5: 'Diving with Whales', Digit6: 'Lion' }[e.code];
  if (test) onGift({ id: 'test', name: NAMES[Math.floor(Math.random() * NAMES.length)], giftName: test });
  if (e.code === 'Digit7') onLikes(100, { name: NAMES[Math.floor(Math.random() * NAMES.length)] });
  const who = () => NAMES[Math.floor(Math.random() * NAMES.length)];
  if (e.code === 'Digit8') onFollow({ name: who() });
  const bad = { Digit9: 'TikTok', Digit0: 'Hand Hearts', Minus: 'Money Gun', Equal: 'Jellyfish', Backspace: 'Future Encounter' }[e.code];
  if (bad) onGift({ id: 'test', name: who(), giftName: bad });
  if (e.code === 'KeyR') start();
  if (e.code === 'KeyP') setPause(!paused);
  if (e.code === 'KeyT') setAuto(!auto);
  if (e.code === 'KeyV' && store) setView(store.view + 1);
  if (e.code === 'KeyG') store.quality.cycle(); // الجرافيك: تلقائي/ضعيف جداً/منخفض/متوسط/عالي/فائق
});
addEventListener('keyup', (e) => keys.delete(e.code));
addEventListener('blur', () => keys.clear());
// جولة جديدة بعد الفوز النهائي: من أول ليفل
$('again').onclick = () => { clearLevel(); startLevel(LEVELS[0].id); };
// زر الخروج: يرجع للصفحة اللي قبل (مكتبة الألعاب)، ولو ما فيه صفحة قبل يفتح المكتبة
// يسأل قبل الخروج عشان ضغطة بالغلط أثناء البث ما تضيّع الجولة
const exitAsk = $('exitAsk');
const leave = () => { leaving = true; clearSave(); const go = () => { location.href = 'index.html'; }; Promise.race([reportMatch(false), new Promise(r => setTimeout(r, 1500))]).then(go, go); };
// تحديث الصفحة أو انقطاعها: الجولة تنحفظ وترجع زي ما هي (ما تنرسل كمنتهية). تنرسل بالخروج أو جولة جديدة،
// أو لو رجع المذيع بعد وقت طويل (انظر restoreRound)
let leaving = false;
addEventListener('pagehide', () => { if (!leaving) saveNow(true); });
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden' && !leaving) saveNow(); });
function askExit(on) { exitAsk.hidden = !on; if (on) $('exitNo').focus(); else $('exitBtn').blur(); }
$('exitBtn').onclick = () => askExit(true);
$('exitYes').onclick = leave;
$('exitNo').onclick = () => askExit(false);
exitAsk.addEventListener('pointerdown', (e) => { if (e.target === exitAsk) askExit(false); });
addEventListener('keydown', (e) => { if (e.code === 'Escape' && !$('sndPop').hidden) { $('sndPop').hidden = true; $('sndBtn').setAttribute('aria-expanded', 'false'); return; } if (e.code === 'Escape' && !(settings && settings.isOpen)) askExit(exitAsk.hidden); });
$('autoBtn').onclick = (e) => { setAuto(!auto); e.currentTarget.blur(); };
$('camBtn').onclick = (e) => { setView(store ? store.view + 1 : 0); e.currentTarget.blur(); };
// صوت نقرة لأزرار الواجهة (الإيقاف والإعدادات لها أصواتها)
document.addEventListener('click', (e) => { const b = e.target.closest && e.target.closest('button, .rs-pill, .rs-toggle, .rs-chip'); if (b && !b.closest('#pauseBtn, #setBtn')) play('click', { gap: 60, vol: 0.6 }); }, true);
// زر تجربة التخريب (للآيباد والجوال بدون كيبورد): كل ضغطة هدية أكبر من اللي قبلها


// زر تجربة المساعدة: كل ضغطة هدية مساعدة أكبر (بدون الأسد عشان ما تنتهي الجولة)


// عصا اللمس (اتجاهات الشاشة مباشرة)
(() => {
  // الجهة كلها تشتغل: أي لمسة فيها تنقل العصا تحت الإصبع وتبدأ الحركة من هناك
  const zone = $('joyZone'), pad = $('joy'), knob = $('knob'); let id = null, cx = 0, cy = 0; const R = 58;
  zone.addEventListener('pointerdown', (e) => {
    if (id !== null) return; id = e.pointerId; zone.setPointerCapture(id);
    // العصا تبقى بمكانها وحجمها: لمسة عليها = من مركزها، ولمسة فوقها = تبدأ من مكان الإصبع
    const r = pad.getBoundingClientRect();
    const onPad = e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom;
    cx = onPad ? r.left + r.width / 2 : e.clientX; cy = onPad ? r.top + r.height / 2 : e.clientY;
    move(e);
  });
  zone.addEventListener('pointermove', (e) => { if (e.pointerId === id) move(e); });
  const end = (e) => { if (e.pointerId !== id) return; id = null; joy.x = joy.y = 0; knob.style.transform = ''; };
  zone.addEventListener('pointerup', end); zone.addEventListener('pointercancel', end);
  function move(e) { let dx = e.clientX - cx, dy = e.clientY - cy; const d = Math.hypot(dx, dy); if (d > R) { dx *= R / d; dy *= R / d; } joy.x = dx / R; joy.y = dy / R; knob.style.transform = `translate(${dx}px,${dy}px)`; }
})();

// قائمتي المساعدين والمخرّبين مرنة: ضغطة عليها = تعديل، تتمدد بالعرض والارتفاع (الحافة الجانبية، الحافة تحت، أو الزاوية)،
// والصفوف والخط والصور تتناسب مع الحجم فما يختفي ولا صف. ✕ (أو Esc) يثبّتها، والحجم ينحفظ بالمتصفح.
(() => {
  // التبويبين بنفس الطول: الأقصر (عادة المخرّبين) يتمدد لطول الثاني وصفوفه تتوزع عليه، إلا لو المذيع غيّر حجم واحد منهم بإيده
  const matchSides = () => {
    const els = ['helpers', 'saboteurs'].map($).filter(Boolean); if (els.length < 2) return;
    els.forEach((el) => { el.style.minHeight = ''; el.classList.remove('matched'); });
    if (els.some((el) => el.classList.contains('sized'))) return;
    const h = Math.max(...els.map((el) => el.getBoundingClientRect().height));
    els.forEach((el) => { if (el.getBoundingClientRect().height < h - 1) { el.style.minHeight = h + 'px'; el.classList.add('matched'); } });
  };
  const KEY = 'robo-side-size', ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3v18M3 12h18M12 3l-3 3M12 3l3 3M12 21l-3-3M12 21l3-3M3 12l3-3M3 12l3 3M21 12l-3-3M21 12l-3 3"/></svg>';
  let saved = {}; try { saved = JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch (e) {}
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(saved)); } catch (e) {} };
  for (const id of ['helpers', 'saboteurs']) {
    const el = $(id); if (!el) continue;
    const right = id === 'helpers';   // المساعدين لاصقين يمين (يتمددون لليسار)، والمخرّبين يسار (لليمين)
    const st = saved[id] = Object.assign({ w: 0, h: 0, locked: false }, typeof saved[id] === 'object' ? saved[id] : {});
    const h2 = el.querySelector('h2'), ul = el.querySelector('ul');
    const hint = document.createElement('span'); hint.className = 'sz-hint'; hint.innerHTML = ICON; hint.title = 'تقدر تكبّرها وتصغّرها';
    h2.appendChild(hint);
    const x = document.createElement('button'); x.type = 'button'; x.className = 'sz-x'; x.textContent = '✕'; x.title = 'تثبيت الحجم'; x.setAttribute('aria-label', 'تثبيت الحجم');
    const hc = document.createElement('span'); hc.className = 'sz-h c'; hc.innerHTML = ICON; hc.title = 'اسحب للعرض والارتفاع';
    const he = document.createElement('span'); he.className = 'sz-h e'; he.title = 'اسحب للعرض';
    const hs = document.createElement('span'); hs.className = 'sz-h s'; hs.title = 'اسحب للارتفاع';
    const tip = document.createElement('small'); tip.className = 'sz-tip'; tip.textContent = 'اسحب الحواف أو الزاوية، و✕ للتثبيت';
    el.append(x, hc, he, hs, tip);
    el.classList.toggle('locked', !!st.locked);
    const rows = () => Math.max(1, ul.children.length);
    // أصغر وأكبر حجم: كل صف ياخذ 13 بكسل على الأقل، والعرض لين نص الشاشة، والارتفاع لين آخر الشاشة
    const lim = () => {
      const top = el.getBoundingClientRect().top;
      // ما تنزل تحت أزرار أسفل الشاشة (المنظور، لعب تلقائي، شرح الرسومات)
      let bottom = innerHeight - 12;
      for (const q of document.querySelectorAll('#tools, #gfx')) { const r = q.getBoundingClientRect(); if (r.height && r.top > top + 80) bottom = Math.min(bottom, r.top - 10); }
      return { wMin: 110, wMax: Math.max(96, innerWidth * 0.48), hMin: 34 + rows() * 18, hMax: Math.max(60, bottom - top) };
    };
    function fit() {
      if (!el.classList.contains('sized')) {
        // الحجم الأصلي: لو كلمة طويلة ما وسعت، نصغّر خط هالصف بس
        for (const li of ul.children) {
          li.style.fontSize = ''; let f = parseFloat(getComputedStyle(li).fontSize) || 12;
          const t = li.querySelector('b');
          for (let i = 0; i < 20 && f > 7 && t && t.scrollWidth > t.clientWidth; i++) { f -= 0.5; li.style.fontSize = f + 'px'; }
        }
        return;
      }
      for (const li of ul.children) li.style.fontSize = '';
      const n = rows(), W = el.clientWidth, H = el.clientHeight;
      const head = 30, gap = Math.max(1, Math.min(5, H / n * 0.06));
      const rowH = Math.max(10, (H - head - 16 - gap * (n - 1)) / n);
      let fs = Math.max(7, Math.min(rowH * 0.46, W * 0.085, 30));
      const apply = () => {
        el.style.setProperty('--fs', fs.toFixed(1) + 'px');
        el.style.setProperty('--hs', Math.max(9, Math.min(fs * 1.15, rowH * 0.7, 34)).toFixed(1) + 'px');
        el.style.setProperty('--ic', Math.max(10, Math.min(rowH * 0.82, fs * 2.4)).toFixed(1) + 'px');
        el.style.setProperty('--gap', gap.toFixed(1) + 'px');
      };
      apply();
      // لو الاسم أو الرقم ما وسع بالعرض: نصغّر الخط لين يوسع
      const over = () => [...ul.querySelectorAll('li b, li em')].some((t) => t.scrollWidth > t.clientWidth + 1) || [...ul.children].some((li) => li.scrollHeight > li.clientHeight) || ul.scrollHeight > ul.clientHeight + 1;
      for (let i = 0; i < 40 && fs > 7 && over(); i++) { fs -= 0.5; apply(); }
    }
    let refit = 0;
    function setSize(w, h) {
      const L = lim();
      st.w = Math.round(Math.min(L.wMax, Math.max(L.wMin, w))); st.h = Math.round(Math.min(L.hMax, Math.max(L.hMin, h)));
      el.classList.add('sized'); el.style.setProperty('--w', st.w + 'px'); el.style.setProperty('--h', st.h + 'px');
      fit(); matchSides(); cancelAnimationFrame(refit); refit = requestAnimationFrame(fit);   // مرة ثانية بعد ما يستقر التخطيط
    }
    const refresh = () => { if (st.w && st.h) setSize(st.w, st.h); else fit(); matchSides(); };
    requestAnimationFrame(refresh);
    new MutationObserver(refresh).observe(ul, { childList: true });   // القائمة تتغير من الإعدادات
    addEventListener('resize', refresh);
    const lock = () => { el.classList.remove('editing'); st.locked = true; el.classList.add('locked'); save(); };
    el.addEventListener('click', (e) => { if (e.target.closest('.sz-x, .sz-h')) return; if (!el.classList.contains('editing')) { el.classList.add('editing'); el.classList.remove('locked'); st.locked = false; save(); } });
    x.addEventListener('click', (e) => { e.stopPropagation(); lock(); x.blur(); });
    for (const [h, ax] of [[hc, 'wh'], [he, 'w'], [hs, 'h']]) {
      let pid = null, x0 = 0, y0 = 0, w0 = 0, h0 = 0;
      h.addEventListener('pointerdown', (e) => {
        e.preventDefault(); e.stopPropagation(); pid = e.pointerId; h.setPointerCapture(pid);
        const r = el.getBoundingClientRect(); x0 = e.clientX; y0 = e.clientY; w0 = r.width; h0 = r.height;
      });
      h.addEventListener('pointermove', (e) => {
        if (e.pointerId !== pid) return;
        const dx = (e.clientX - x0) * (right ? -1 : 1), dy = e.clientY - y0;
        setSize(ax.includes('w') ? w0 + dx : w0, ax.includes('h') ? h0 + dy : h0);
      });
      const up = (e) => { if (e.pointerId !== pid) return; pid = null; save(); };
      h.addEventListener('pointerup', up); h.addEventListener('pointercancel', up);
      h.addEventListener('click', (e) => e.stopPropagation());
    }
  }
  // Esc يثبّت القوائم المفتوحة قبل أي شي ثاني
  addEventListener('keydown', (e) => {
    if (e.code !== 'Escape') return;
    const open = document.querySelectorAll('.side.editing'); if (!open.length) return;
    open.forEach((el) => el.querySelector('.sz-x').click()); e.stopImmediatePropagation();
  }, true);
})();

// يد التحكم (إكس بوكس / بلايستيشن / أي يد بالترتيب القياسي للمتصفح)
// القيادة: العصا اليسار (فوق/تحت قدّام وورا، يمين/يسار لف)، أو RT قدّام و LT ورا، والعصا اليمين تلف بعد، والأسهم (D-pad) مثل الكيبورد.
// الأزرار: Start إيقاف، Y المنظور، X لعب تلقائي، Back/Select خروج. نافذة الخروج: A تأكيد و B إلغاء. بعد الفوز: A جولة جديدة.
const pad = { thr: 0, turn: 0 };
(() => {
  if (!navigator.getGamepads) return;
  const DZ = 0.18, prev = {};
  const dz = (v) => Math.abs(v) < DZ ? 0 : Math.sign(v) * (Math.abs(v) - DZ) / (1 - DZ);
  const val = (b) => !b ? 0 : (typeof b === 'object' ? (b.value || (b.pressed ? 1 : 0)) : b);
  let any = false;
  const setOpen = () => { try { return !!(settings && settings.isOpen); } catch (e) { return true; } };   // قبل ما تجهز شاشة الإعدادات
  function note(t) { const el = $('qnote'); if (!el) return; el.textContent = t; el.classList.add('on'); clearTimeout(qnoteT); qnoteT = setTimeout(() => el.classList.remove('on'), 2200); }
  addEventListener('gamepadconnected', () => {
    note('🎮 يد التحكم متصلة');
    const k = document.querySelector('#kb small'); if (k) k.textContent = 'تحرّك بالأسهم أو W A S D أو يد التحكم';
  });
  addEventListener('gamepaddisconnected', () => { pad.thr = pad.turn = 0; if (![...navigator.getGamepads()].some(Boolean)) note('انفصلت يد التحكم'); });
  function press(i) {   // ضغطة جديدة (مو ضغط مستمر)
    if (setOpen()) return;
    if (!exitAsk.hidden) { if (i === 0) leave(); else if (i === 1 || i === 8) askExit(false); return; }
    if (cine) { if (i === 0) skipCine(); return; }
    if (won) { if ((i === 0 || i === 9) && !$('again').hidden) $('again').click(); return; }
    if (i === 9) setPause(!paused);
    else if (i === 3 && store) setView(store.view + 1);
    else if (i === 2) setAuto(!auto);
    else if (i === 8) askExit(true);
  }
  function poll() {
    requestAnimationFrame(poll);
    let thr = 0, turn = 0, seen = false;
    for (const g of navigator.getGamepads()) {
      if (!g || !g.connected) continue; seen = true;
      const b = g.buttons, a = g.axes;
      const fwd = Math.max(dz(-(a[1] || 0)), val(b[7]) > 0.05 ? val(b[7]) : 0, val(b[12]) ? 1 : 0);
      const back = Math.max(dz(a[1] || 0), val(b[6]) > 0.05 ? val(b[6]) : 0, val(b[13]) ? 1 : 0);
      const sx = dz(a[0] || 0), rx = dz(a[2] || 0);
      const st = Math.abs(rx) > Math.abs(sx) ? rx : sx;
      let t = -Math.sign(st) * Math.pow(Math.abs(st), 1.6);   // لف ناعم بالميلان الخفيف
      if (val(b[14])) t = 1; if (val(b[15])) t = -1;
      if (Math.abs(fwd - back * 0.6) > Math.abs(thr)) thr = fwd - back * 0.6;
      if (Math.abs(t) > Math.abs(turn)) turn = t;
      const key = g.index;
      const was = prev[key] || [];
      b.forEach((x, i) => { const on = !!(x && (x.pressed || x.value > 0.5)); if (on && !was[i] && i !== 6 && i !== 7 && (i < 12 || i > 15)) press(i); was[i] = on; });
      prev[key] = was;
    }
    if (!seen && !any) return;
    any = seen;
    const block = setOpen() || !exitAsk.hidden;
    pad.thr = block ? 0 : thr; pad.turn = block ? 0 : turn;
  }
  requestAnimationFrame(poll);
})();

// الجهة اليسار باللمس: سحب يمين/يسار يلف الروبوت والشاشة معه
(() => {
  const zone = $('lookZone'); if (!zone) return; let id = null, lx = 0;
  zone.addEventListener('pointerdown', (e) => { if (id !== null) return; id = e.pointerId; lx = e.clientX; zone.setPointerCapture(id); });
  zone.addEventListener('pointermove', (e) => {
    if (e.pointerId !== id) return; const dx = e.clientX - lx; lx = e.clientX;
    if (paused || won || (settings && settings.isOpen)) return;
    S.yaw -= dx * 0.007;
  });
  const end = (e) => { if (e.pointerId === id) id = null; };
  zone.addEventListener('pointerup', end); zone.addEventListener('pointercancel', end);
})();

// -------------------------------------------------------------- شاشة الإعدادات + زرها جنب زر الإيقاف
let pausedBySettings = false;
const settings = mountSettings({
  cfg: () => cfg,
  save: () => saveCfg(),
  reset: () => { cfg = defaultCfg(); saveCfg(); },
  giftImg,
  reprice: () => repriceGifts(cfg),
  onStart: () => start(),
  onNewRound: () => start(),
  quality: { mode: () => (store && store.quality.manual ? store.quality.tier : 'auto'), set: (m) => store && store.quality.set(m) },
  sound: { get on() { return sound.on; }, get vol() { return sound.vol; }, set: (o) => sound.set(o), test: () => play('click', { gap: 0 }) },
  onOpen: (on) => {
    document.body.classList.toggle('settings-open', on);
    if (on) play('settings', { gap: 200, vol: 0.8 });
    if (on) { pausedBySettings = !paused; setPause(true, true); }
    else { sndSync(); if (pausedBySettings) setPause(false); pausedBySettings = false; $('setBtn').focus({ preventScroll: true }); $('setBtn').blur(); }
  },
});
$('setBtn').innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/></svg>الإعدادات';
$('setBtn').onclick = () => { $('sndPop').hidden = true; $('sndBtn').setAttribute('aria-expanded', 'false'); settings.open('live'); };
// زر الصوت فوق: يفتح شريط المستوى + زر كتم
const SND_ON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M11 5L6 9H3v6h3l5 4z"/><path d="M15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13"/></svg>';
const SND_OFF = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M11 5L6 9H3v6h3l5 4z"/><path d="M22 9l-6 6M16 9l6 6"/></svg>';
function sndSync() {
  const on = sound.on && sound.vol > 0, ic = on ? SND_ON : SND_OFF;
  $('sndBtn').innerHTML = ic; $('sndBtn').classList.toggle('muted', !on);
  $('sndMute').innerHTML = ic; $('sndMute').classList.toggle('muted', !on); $('sndMute').setAttribute('aria-label', on ? 'كتم الصوت' : 'تشغيل الصوت');
  $('sndRange').value = Math.round(sound.vol * 100); $('sndOut').textContent = (on ? $('sndRange').value : 0) + '%';
}
$('sndBtn').onclick = (e) => { sndSync(); const p = $('sndPop'); p.hidden = !p.hidden; $('sndBtn').setAttribute('aria-expanded', String(!p.hidden)); e.currentTarget.blur(); };
$('sndRange').oninput = () => { const v = $('sndRange').value / 100; sound.set({ vol: v, on: v > 0 }); sndSync(); };
$('sndRange').onchange = () => play('click', { gap: 0 });
$('sndRange').addEventListener('pointerup', () => $('sndRange').blur());
$('sndMute').onclick = () => { const on = sound.on && sound.vol > 0; sound.set(on ? { on: false } : { on: true, vol: sound.vol > 0 ? sound.vol : 0.8 }); sndSync(); if (!on) play('click', { gap: 0 }); };
document.addEventListener('pointerdown', (e) => { const p = $('sndPop'); if (!p.hidden && !(e.target.closest && e.target.closest('#sndPop, #sndBtn'))) { p.hidden = true; $('sndBtn').setAttribute('aria-expanded', 'false'); } });
sndSync();

try {
  store = mountStore($('stage'), { accent: getComputedStyle(document.body).getPropertyValue('--agp-accent').trim(), onTick: tick, onQuality: qualityNote });
  M = store.mask;
  setView(0);   // كل جولة تبدأ بالمنظور الأساسي: خلف الروبوت
  qnoteReady = true;
  // شعار الزاوية بدون خلفية: نفس معالجة شعار الجدار
  { const im = document.querySelector('#topbar img');
    const fix = () => { if (!im || !im.naturalWidth || im.dataset.cut) return; im.dataset.cut = '1';
      try { const s = store.logoCut(im), c = document.createElement('canvas'); c.width = s.w; c.height = s.h; c.getContext('2d').drawImage(s.c, s.x, s.y, s.w, s.h, 0, 0, s.w, s.h); im.src = c.toDataURL('image/png'); } catch (e) {} };
    if (im) { if (im.complete) fix(); else im.addEventListener('load', fix, { once: true }); } }
  startLevel(loadLevel(), { fresh: false });   // يكمل من الليفل اللي وصله المذيع
  await restoreRound();
  setInterval(() => saveNow(), 2000);
  gfxFooter(store.quality.tier, store.quality.manual);
  // شرح أول مرة لشاشة اللعب: اللعبة توقف لين يخلص أو يغلقه، والهدايا اللي توصل وقتها تنطبق بعده
  { const pc = matchMedia('(pointer: coarse)').matches, k = (t) => (pc ? '' : ' أو حرف ' + t + '.');
    let mine = false;
    setTimeout(() => runTour('robo-tour-game', [
      { el: '#counter', title: 'عدّاد الوساخة', text: () => 'هذا الباقي من الوساخة. نظّف لين يوصل صفر، وتفوز بعد ' + winWait() + ' ثانية لو ما خرّب أحد.' },
      { el: pc ? '#joy' : '#kb', title: 'الحركة', text: pc ? 'العصا تحت: اسحبها لقدّام وورا. واسحب بالجهة اليسار من الشاشة عشان تلف.' : 'الأسهم أو W A S D: فوق قدّام، تحت ورا، يمين ويسار تلف. أي مكان تمر عليه ينظف.' },
      { el: '#helpers', title: 'المساعدين', text: 'هدايا وتفاعلات تطلّع مكانس صغيرة تنظّف معك، والرقم كم تشيل من الوساخة.' },
      { el: '#saboteurs', title: 'المخرّبين', text: 'هدايا تطلّع حمّام يرش طين قدّامك، والرقم كم تزيد الوساخة.' },
      { el: '#pauseBtn', title: 'الإيقاف المؤقت', text: 'يوقف اللعبة كلها، والهدايا اللي توصل وقتها تنطبق مع الاستئناف.' + k('P') },
      { el: '#setBtn', title: 'الإعدادات', text: 'عدّل الهدايا والكميات وأنت تلعب، والتعديل يتطبق على طول.' },
      { el: '#sndBtn', title: 'الصوت', text: 'يفتح شريط مستوى الصوت وزر الكتم.' },
      { el: '#autoBtn', title: 'لعب تلقائي', text: 'الروبوت ينظّف لحاله ويروح لأقرب وساخة.' + k('T') },
      { el: '#camBtn', title: 'المنظور', text: 'يبدّل الكاميرا بين خلف الروبوت وواسع وأوسع.' + k('V') },
      { el: '#exitBtn', title: 'خروج', text: 'يرجعك لشاشة الإعدادات، والجولة الحالية تنتهي.' },
    ], { onStart: () => { if (!paused) { mine = true; setPause(true); } }, onEnd: () => { if (mine && !(settings && settings.isOpen)) setPause(false); mine = false; } }), 700); }
  // شاشة الإعدادات الأساسية صارت صفحة منفصلة (index.html) تفتح قبل اللعبة
  // عرض تجريبي للتخريب مرة وحدة بس على هذا الجهاز
  window.__robo = { S, start, bots, get dirtLeft() { return dirtLeft; }, get shown() { return shownCount(leftCells()); }, get credit() { return credit; }, get busy() { return pendingDrops > 0 || waves.length > 0 || bots.length > 0; }, cleanAt, store, startLevel, get level() { return level; }, get won() { return won; }, get cine() { return cine; }, get paused() { return paused; } };
} catch (err) {
  console.error(err);
  $('fail').hidden = false;
}
