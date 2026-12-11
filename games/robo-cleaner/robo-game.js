// روبوت التنظيف — منطق اللعبة (النموذج المبدئي).
// أرضية السوبر ماركت كلها مغطاة وساخة بنية. المذيع يقود الروبوت من كاميرا علوية،
// وأي مكان يمر عليه ينشفط فوراً. العدّاد DIRT LEFT = كمية الوساخة الباقية.
// كل هدية من المشاهدين = تخريب: سطل طين يطيح ويوسّخ جزء من المحل ويزيد العدّاد.
import { mountStore, buildLayout, HX, HZ, START } from './store3d.js';

const $ = (id) => document.getElementById(id);
const RADIUS = 0.5;        // نصف قطر جسم الروبوت (للتصادم)
const CLEAN_R = 0.78;      // مدى الشفط (الجسم + الفرش الجانبية)
const MAX_LAYER = 4;       // أقصى سماكة طين (كل هدية تزيد طبقة)
const MAX_V = 8.0;         // السرعة (متر/ث)
const TURN = 3.6;          // سرعة اللف (راديان/ث)
const NAMES = ['أبو فهد', 'نوره', 'سلطان', 'ريم', 'خالد', 'جود', 'تركي', 'لمى', 'عبدالله', 'سارة', 'ماجد', 'هيا'];

const LAYOUT = buildLayout();
let store = null, M = null, grid = null, dirtLeft = 0, won = false, startedAt = 0;
// العدّاد يبدأ من مليون بالضبط: كل خلية وسخة = (مليون ÷ عدد خلايا الأرضية) نقطة
const START_COUNT = 1000000;
let unit = 1;
const shownCount = (cells) => Math.round(cells * unit);
const S = { x: START.x, z: START.z, yaw: Math.PI, v: 0, w: 0, vx: 0, vz: 0 };
const keys = new Set();
const joy = { x: 0, y: 0 };

// -------------------------------------------------------------- شبكة الوساخة
// grid: 0 = مكان ما يوصله الروبوت (تحت الرفوف…)، 1 = نظيف، 2..(1+MAX_LAYER) = وسخ بعدد طبقات
// DIRT LEFT = مجموع الطبقات. الشفط يشيل كل الطبقات فوراً، والهدية تزيد طبقة على أي أرضية.
function hitsCollider(x, z, rad) {
  if (x < -HX + rad || x > HX - rad || z < -HZ + rad || z > HZ - rad) return true;
  for (const c of LAYOUT.colliders) {
    const dx = x - Math.max(c.x0, Math.min(c.x1, x)), dz = z - Math.max(c.z0, Math.min(c.z1, z));
    if (dx * dx + dz * dz < rad * rad) return true;
  }
  return false;
}
function buildGrid() {
  const { W, H, RES } = M, N = W * H;
  const cx = (c) => -HX + (c + 0.5) / RES, cz = (r) => -HZ + (r + 0.5) / RES;
  // 1) الأماكن اللي يقدر مركز الروبوت يوقف فيها، ومتصلة بنقطة البداية
  const ok = new Uint8Array(N);
  for (let r = 0; r < H; r++) for (let c = 0; c < W; c++) ok[r * W + c] = hitsCollider(cx(c), cz(r), RADIUS + 0.02) ? 0 : 1;
  const reach = new Uint8Array(N), stack = [Math.floor((START.z + HZ) * RES) * W + Math.floor((START.x + HX) * RES)];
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
}
const texIdx = (r, c) => ((M.H - 1 - r) * M.W + c) * 2; // صف 0 بالقماشة = z=+HZ
function paint(i, r, c) {
  const t = texIdx(r, c), lv = grid[i] - 1;
  if (lv <= 0) { M.data[t] = 0; M.data[t + 1] = 0; return; }
  M.data[t] = 255; M.data[t + 1] = Math.round(255 * (lv - 1) / (MAX_LAYER - 1));
}
function dirtyAll() {
  dirtLeft = 0;
  for (let r = 0; r < M.H; r++) for (let c = 0; c < M.W; c++) {
    const i = r * M.W + c;
    if (grid[i]) { grid[i] = 2; dirtLeft++; }
    paint(i, r, c);
  }
  unit = START_COUNT / dirtLeft;
  M.touch();
}
// يمسح دائرة: يرجع عدد الخلايا اللي انشفطت
function cleanAt(x, z, rad) {
  const { W, H, RES } = M; let n = 0, touched = false;
  const R2 = rad + 1 / RES; // حلقة رفيعة حول الدائرة: تنعيم بصري للحافة (anti-alias)
  const c0 = Math.max(0, Math.floor((x - R2 + HX) * RES)), c1 = Math.min(W - 1, Math.floor((x + R2 + HX) * RES));
  const r0 = Math.max(0, Math.floor((z - R2 + HZ) * RES)), r1 = Math.min(H - 1, Math.floor((z + R2 + HZ) * RES));
  for (let r = r0; r <= r1; r++) { const dz = -HZ + (r + .5) / RES - z;
    for (let c = c0; c <= c1; c++) { const i = r * W + c; if (grid[i] < 2) continue; const dx = -HX + (c + .5) / RES - x;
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
  for (let i = 0; i < 80; i++) { // قدّام المكنسة (داخل مجال الرؤية) عشان المذيع يشوف التخريب
    const a = S.yaw + (Math.random() - .5) * 1.0, d = minD + Math.random() * (maxD - minD), x = S.x + Math.sin(a) * d, z = S.z + Math.cos(a) * d; if (!hitsCollider(x, z, 0.8)) return { x, z }; }
  return { x: S.x, z: S.z };
}
// -------------------------------------------------------------- المخرّبين: فولو وهدايا توسّخ بكمية محددة
// الكمية بنفس وحدات العدّاد (من مليون). الهدية تطيح سطل طين قدّام المكنسة ويتمدد منه الطين.
// ربط الهدايا: أولاً برقم الهدية بتيك توك (giftId — ما يتكرر)، وبعدها بالاسم العربي/الإنجليزي.
// ليش الرقم؟ تيك توك يسمّي «قلبي بين يديك» (5660) و«قلب وأيادي» (5924) بنفس الاسم الإنجليزي «Hand Heart».
// الأرقام والصور من قائمة هدايا تيك توك العامة (نفس مصدر كتالوج فيرو veyro-server/platforms/tiktok/gift-catalog.js).
// img: صورة الهدية الرسمية (gifts/*.webp).
const SABOTAGE = [
  { id: 'tiktok', ids: [5269], label: 'تيك توك', amount: 1000, img: 'tiktok', names: ['TikTok', 'تيك توك'] },
  { id: 'hand-hearts', ids: [5924], label: 'قلب وأيادي', amount: 20000, img: 'hand-hearts', names: ['قلب وأيادي', 'قلب وايادي', 'Hand Hearts'] },
  { id: 'money-gun', ids: [7168], label: 'بندقية المال', amount: 50000, img: 'money-gun', names: ['Money Gun', 'بندقية المال', 'بندق المال'] },
  { id: 'jellyfish', ids: [8972], label: 'قنديل البحر', amount: 100000, img: 'glowing-jellyfish', names: ['Glowing Jellyfish', 'قنديل البحر المتألق', 'Jellyfish', 'قنديل البحر', 'بنديل البحر'] },
  { id: 'future-encounter', ids: [10668], label: 'لقاء المستقبل', amount: 150000, img: 'future-encounter', names: ['Future Encounter', 'لقاء المستقبل'] },
];
const giftImg = (g) => g && g.img ? new URL('./gifts/' + g.img + '.webp', import.meta.url).href : '';
let pendingDrops = 0;
const FOLLOW_AMOUNT = 1000;   // كل متابعة جديدة تزيد 1,000
// حمّام إفرنجي يطلع قدّام المكنسة ويرش طين: بقعة رئيسية بأشعة متعرجة + قطرات متناثرة حولها
function dirtAdd(amount, who, label, img = '') {
  if (won || !grid) return;
  if (ban) ban.fill(0);
  const { W, H, RES } = M, target = Math.max(1, Math.round(amount / unit));
  const Rt = Math.sqrt(target / Math.PI);                    // نصف قطر البقعة (بالخلايا)
  const size = Math.min(2.4, 1.1 + 0.45 * Math.log10(Math.max(1, amount / 1000)));
  const reachM = Math.max(1.3, Math.min(14, Rt * 1.25 / RES));
  const p = freeSpotNear(2.4 + size * 0.8, 3.4 + size * 1.3);
  announce('bad', who, 'أرسل ' + label + ' ووسّخ المحل!', '+' + Math.round(amount).toLocaleString('en-US'), img);
  pendingDrops++;
  const fxd = store.toilet(p.x, p.z, size, reachM, () => {
    pendingDrops--;
    if (won) return;
    const c0x = Math.floor((p.x + HX) * RES), c0z = Math.floor((p.z + HZ) * RES);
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
    if (cells.length) waves.push({ cells, pos: 0, left: cells.length, rate: cells.length / 0.8, add: true });
  });
  tagFollow({ get x() { return p.x; }, get z() { return p.z; }, y: 0, below: true, until: () => fxd.t > 1.7 }, who, 'bad', img);
}

// -------------------------------------------------------------- المساعدين: هدايا ولايكات تنظّف
// الكمية بنفس وحدات العدّاد (من مليون). الأسد ينظف المحل كامل.
const HELP = [
  { id: 'rose', ids: [5655], label: 'وردة', amount: 1000, img: 'rose', names: ['Rose', 'وردة'] },
  { id: 'heart-in-your-hands', ids: [5660], label: 'قلبي بين يديك', amount: 30000, img: 'heart-in-your-hands', names: ['قلبي بين يديك', 'Heart In Your Hands', 'heart-in-your-hands-a', 'heart-in-your-hands-b'] },
  { id: 'giraffe', ids: [11491], label: 'زرافة', amount: 100000, img: 'giraffe', names: ['Giraffe', 'زرافة'] },
  { id: 'galaxy', ids: [11046], label: 'مجرة', amount: 100000, img: 'galaxy', names: ['Galaxy', 'مجرة'] },
  { id: 'diving-with-whales', ids: [6820], label: 'الغوص مع الحيتان', amount: 210000, img: 'whale-diving', names: ['Whale Diving', 'Diving with Whales', 'الغوص مع الحيتان'] },
  { id: 'lion', ids: [6369], label: 'أسد', amount: 'all', img: 'lion', names: ['Lion', 'أسد'] },
];
const LIKES_PER_HELP = 100, LIKE_HELP_AMOUNT = 1000;   // كل 100 تكبيسة = تشيل 1,000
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
const SLOTS = [[1.2, 1.6], [-1.2, 1.6], [2.3, 2.8], [-2.3, 2.8], [0, 3.6], [1.1, 4.4]];   // [يمين/يسار، قدّام] نسبة للمكنسة — قدّامها عشان تبان
function helpClean(amount, who, label, img = '') {
  if (won || !grid) return;
  const all = amount === 'all';
  announce('good', who, all ? 'أرسل ' + label + ' ونظّف المحل كامل!' : 'أرسل ' + label + ' وساعد بالتنظيف!', all ? 'الكل' : '-' + Math.round(amount).toLocaleString('en-US'), img);
  const units = all ? Infinity : Math.max(1, Math.round(amount / unit));
  // كثرت المكانس؟ نضيف الكمية لأقلها شغل بدل مكنسة جديدة
  if (bots.length >= MAX_BOTS && !all) {
    const b = bots.reduce((m, x) => (x.left < m.left ? x : m), bots[0]);
    b.left += units; b.rate = Math.max(b.rate, b.left / 6); return;
  }
  const used = new Set(bots.map(b => b.slot)); let slot = 0; while (used.has(slot) && slot < SLOTS.length - 1) slot++;
  const dur = all ? 7 : Math.min(12, Math.max(3, 2.2 + Math.sqrt(units) / 40));
  const sx = S.x + Math.cos(S.yaw) * SLOTS[slot][0] * -1, sz = S.z - Math.sin(S.yaw) * SLOTS[slot][0] * -1;
  const b = { slot, left: units, all, rate: all ? Math.max(1, dirtLeft) / dur : units / dur, x: sx, z: sz, yaw: S.yaw, rs: 0, t: 0,
    h: store.miniBot(sx, sz) };
  b.tag = tagFollow({ get x() { return b.x; }, get z() { return b.z; }, y: 0.35, until: () => b.done }, who, 'good', img);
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
  const { W, H, RES } = M, cx = Math.floor((b.x + HX) * RES), cz = Math.floor((b.z + HZ) * RES);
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
    const step = 2; let best = -1, bd = Infinity;
    for (let r = 0; r < H; r += step) for (let c = 0; c < W; c += step) { if (grid[r * W + c] >= 2) { const d = (r - cz) ** 2 + (c - cx) ** 2; if (d < bd) { bd = d; best = r * W + c; } } }
    if (best < 0) exhausted = dirtLeft <= 0 || !anyDirt();
    else { const br = (best / W) | 0, bc = best - br * W; for (let k = 0; k < OFFS.n && got < budget; k++) take(br + OFFS.o[k * 2], bc + OFFS.o[k * 2 + 1]); }
  }
  if (got) { dirtLeft -= got; M.touch(minC, minR, maxC, maxRr); }
  return { got, exhausted };
}
function anyDirt() { for (let i = 0; i < grid.length; i++) if (grid[i] >= 2) return true; return false; }
function stepBots(dt) {
  for (let i = bots.length - 1; i >= 0; i--) {
    const b = bots[i]; b.t += dt;
    // مكانها: جنب المكنسة مع تمايل بسيط يمين ويسار كأنها تمسح
    const [ox, oz] = SLOTS[b.slot], wig = Math.sin(b.t * 2.3 + b.slot) * 0.45;
    const sn = Math.sin(S.yaw), cs = Math.cos(S.yaw);
    let tx = S.x - cs * (ox + wig) + sn * oz, tz = S.z + sn * (ox + wig) + cs * oz;
    if (hitsCollider(tx, tz, 0.3)) { tx = S.x - sn * 1.1; tz = S.z - cs * 1.1; }   // جنبها رف؟ تمشي وراها
    const k = 1 - Math.exp(-dt * 4), px = b.x, pz = b.z;
    b.x += (tx - b.x) * k; b.z += (tz - b.z) * k;
    const mv = Math.hypot(b.x - px, b.z - pz);
    if (mv > 0.004) { let dy = Math.atan2(b.x - px, b.z - pz) - b.yaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy)); b.yaw += dy * Math.min(1, dt * 10); }
    b.h.set(b.x, b.z, b.yaw, mv / Math.max(dt, 1e-3));
    if (won || b.done) continue;
    const budget = b.all ? Math.max(1, b.rate * dt) : Math.min(b.left, Math.max(1, b.rate * dt));
    const r = suckAround(b, budget);
    if (r.got) { hud(); if (Math.random() < 0.5) store.puff(b.x, b.z, 2, 0.4, 0.4); }
    if (!b.all) b.left -= r.got;
    if ((!b.all && b.left <= 0) || r.exhausted || dirtLeft <= 0) { b.done = true; b.h.remove(); bots.splice(i, 1); }
  }
}
function stepWaves(dt) {
  if (!waves.length) return;
  const { W } = M; let minR = 1e9, maxR = -1, minC = 1e9, maxC = -1, removed = 0;
  for (let w = waves.length - 1; w >= 0; w--) {
    const wv = waves[w]; let budget = Math.max(1, wv.rate * dt);
    while (budget > 0 && wv.left > 0 && wv.pos < wv.cells.length) {
      const i = wv.cells[wv.pos++];
      if (wv.add) {           // موجة تخريب: طبقة طين زيادة
        if (!grid[i] || grid[i] > MAX_LAYER) continue;
        const r = (i / W) | 0, c = i - r * W;
        grid[i]++; paint(i, r, c); budget -= 1; wv.left -= 1; removed -= 1;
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
let likeBank = 0, likeName = null;
function onLikes(count, p) {
  likeBank += Math.max(0, Number(count) || 0); if (p) likeName = p;
  const k = Math.floor(likeBank / LIKES_PER_HELP);
  if (k > 0) { likeBank -= k * LIKES_PER_HELP; helpClean(k * LIKE_HELP_AMOUNT, viewer(likeName, 'المشاهدين'), (k * LIKES_PER_HELP) + ' تكبيسة ❤️'); }
}
function onFollow(p) { dirtAdd(FOLLOW_AMOUNT, viewer(p, 'متابع جديد'), 'متابعة ➕'); }
const viewer = (p, def) => ({ name: (p && p.name) || def || 'مشاهد', avatar: (p && (p.avatarUrl || p.profilePictureUrl)) || '' });
function onGift(p) {
  const m = matchGift(p); if (!m) return;
  const times = Math.max(1, Math.min(999, Number(p.repeatCount) || 1)), lbl = m.g.label + (times > 1 ? ' ×' + times : ''), img = giftImg(m.g);
  if (m.kind === 'bad') dirtAdd(m.g.amount * times, viewer(p), lbl, img);
  else helpClean(m.g.amount === 'all' ? 'all' : m.g.amount * times, viewer(p), lbl, img);
}
window.roboGift = onGift;      // للتجربة: roboGift({ name, giftName: 'Rose', repeatCount: 5 })
window.roboLikes = onLikes;
window.roboFollow = onFollow;

// ربط البث: نفس اتصال مكتبة الألعاب المحفوظ (games.html)، مثل شد الحبل
(function connectStream() {
  const AGP = window.AymanGamesPlatform;
  if (!AGP || !AGP.events || typeof AGP.events.on !== 'function') return;   // الصفحة مفتوحة بدون المنصة (تجربة)
  AGP.events.on('stream:giftReceived', (p) => { if (p && p.id) onGift(p); });
  AGP.events.on('stream:followReceived', (p) => { if (p && p.id) onFollow(p); });
  AGP.events.on('stream:likeReceived', (p) => { if (p && p.id) onLikes(p.count, p); });
  let saved = null;
  try { saved = JSON.parse(localStorage.getItem('agp:agp-stream-connection') || 'null'); } catch (e) {}
  if (saved && saved.username && AGP.streamConnector && typeof AGP.streamConnector.connect === 'function') AGP.streamConnector.connect('tiktok', { username: saved.username });
})();

// -------------------------------------------------------------- اللعب التلقائي: يروح لأقرب وساخة بمسار يتفادى الرفوف
const NR = 2, NW = HX * 2 * NR, NH = HZ * 2 * NR;
let dist = null, auto = false, navOk = null, dirtyC = null, rawC = null, ban = null, prev = null, queue = null;
let path = [], pathI = 0, planT = 0, stuckT = 0, stuckX = 0, stuckZ = 0;
const ncx = (c) => -HX + (c + 0.5) / NR, ncz = (r) => -HZ + (r + 0.5) / NR;
function buildNav() {
  const N = NW * NH; dist = new Int32Array(N); navOk = new Uint8Array(N); dirtyC = new Uint8Array(N); rawC = new Uint8Array(N); ban = new Uint8Array(N); prev = new Int32Array(N); queue = new Int32Array(N);
  for (let r = 0; r < NH; r++) for (let c = 0; c < NW; c++) navOk[r * NW + c] = hitsCollider(ncx(c), ncz(r), RADIUS + 0.08) ? 0 : 1;
}
function plan() {
  path = []; pathI = 0; planT = 0.8;
  const { W, H, RES } = M, F = RES / NR;
  rawC.fill(0);
  for (let r = 0; r < H; r++) { const ro = ((r / F) | 0) * NW, rw = r * W; for (let c = 0; c < W; c++) if (grid[rw + c] >= 2) rawC[ro + ((c / F) | 0)] = 1; }
  dirtyC.fill(0);
  for (let r = 0; r < NH; r++) for (let c = 0; c < NW; c++) { if (!rawC[r * NW + c]) continue;
    for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) { const rr = r + dr, cc = c + dc; if (rr >= 0 && rr < NH && cc >= 0 && cc < NW) dirtyC[rr * NW + cc] = 1; } }
  const c0 = Math.max(0, Math.min(NW - 1, Math.floor((S.x + HX) * NR))), r0 = Math.max(0, Math.min(NH - 1, Math.floor((S.z + HZ) * NR)));
  let s = r0 * NW + c0;
  if (!navOk[s]) { let best = -1, bd = 1e9;
    for (let dr = -2; dr <= 2; dr++) for (let dc = -2; dc <= 2; dc++) { const rr = r0 + dr, cc = c0 + dc; if (rr < 0 || rr >= NH || cc < 0 || cc >= NW || !navOk[rr * NW + cc]) continue; const d = dr * dr + dc * dc; if (d < bd) { bd = d; best = rr * NW + cc; } }
    if (best < 0) return; s = best; }
  const hx = Math.sin(S.yaw), hz = Math.cos(S.yaw);
  for (let pass = 0; pass < 2; pass++) {
    prev.fill(-1); prev[s] = s; dist[s] = 0; let h = 0, t = 0, found = -1, best = Infinity, limit = Infinity; queue[t++] = s;
    while (h < t) { const i = queue[h++];
      if (dist[i] > limit) break;
      if (dirtyC[i] && !ban[i]) { if (i === s) ban[i] = 1; else {
        // نفضّل الوساخة اللي قدّامه عشان يكمل بخط مستقيم بدل ما يلف ويرجع
        if (limit === Infinity) limit = dist[i] + 10;
        const ic = i % NW, dx = ncx(ic) - S.x, dz = ncz((i - ic) / NW) - S.z, L = Math.hypot(dx, dz) || 1;
        const sc = dist[i] + (1 - (dx * hx + dz * hz) / L) * 6;
        if (sc < best) { best = sc; found = i; } } }
      const c = i % NW, r = (i - c) / NW;
      for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) { if (!dr && !dc) continue;
        const rr = r + dr, cc = c + dc; if (rr < 0 || rr >= NH || cc < 0 || cc >= NW) continue;
        const j = rr * NW + cc; if (prev[j] >= 0 || !navOk[j]) continue;
        if (dr && dc && (!navOk[r * NW + cc] || !navOk[rr * NW + c])) continue;
        prev[j] = i; dist[j] = dist[i] + 1; queue[t++] = j; } }
    if (found >= 0) { for (let i = found; i !== s; i = prev[i]) path.push(i); path.reverse(); return; }
    ban.fill(0);
  }
}
function autoDrive(dt) {
  planT -= dt; stuckT += dt;
  if (stuckT > 1.2) { if (path.length && Math.hypot(S.x - stuckX, S.z - stuckZ) < 0.15) { ban[path[path.length - 1]] = 1; planT = 0; } stuckT = 0; stuckX = S.x; stuckZ = S.z; }
  while (pathI < path.length && Math.hypot(ncx(path[pathI] % NW) - S.x, ncz((path[pathI] / NW) | 0) - S.z) < 0.4) pathI++;
  if (path.length && pathI >= path.length) { ban[path[path.length - 1]] = 1; path = []; planT = 0; }
  if (planT <= 0) plan();
  if (pathI >= path.length) return { thr: 0.5, turn: 0.8 };   // ما لقى مسار: يكمل يلف بدل ما يوقف
  // يقصد أبعد نقطة بالمسار يشوفها بخط مستقيم بدون رف بالنص
  let tgt = pathI;
  for (let k = Math.min(path.length - 1, pathI + 24); k > pathI; k--) { const q = path[k]; if (los(S.x, S.z, ncx(q % NW), ncz((q / NW) | 0))) { tgt = k; break; } }
  const wp = path[tgt], tx = ncx(wp % NW), tz = ncz((wp / NW) | 0);
  let err = Math.atan2(tx - S.x, tz - S.z) - S.yaw; err = Math.atan2(Math.sin(err), Math.cos(err));
  const a = Math.abs(err);
  return { thr: a < 0.35 ? 1 : a < 0.9 ? 0.7 : 0.4, turn: Math.max(-1, Math.min(1, err * 2.5)) };   // ما يوقف أبداً: يخفف ويلف
}
function los(x0, z0, x1, z1) {
  const d = Math.hypot(x1 - x0, z1 - z0), n = Math.max(1, Math.ceil(d * NR * 3));
  for (let k = 1; k <= n; k++) { const t = k / n; if (t * d < 0.35) continue;
    const c = Math.floor((x0 + (x1 - x0) * t + HX) * NR), r = Math.floor((z0 + (z1 - z0) * t + HZ) * NR);
    if (c < 0 || r < 0 || c >= NW || r >= NH || !navOk[r * NW + c]) return false; }
  return true;
}
function setAuto(on) { auto = on; const b = $('autoBtn'); b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); path = []; planT = 0; }

// -------------------------------------------------------------- البداية
function start() {
  won = false; $('win').hidden = true; cd = -1; $('cd').hidden = true;
  Object.assign(S, { x: START.x, z: START.z, yaw: Math.PI, v: 0, w: 0, vx: 0, vz: 0 });
  waves.length = 0; likeBank = 0;
  if (ban) ban.fill(0); path = []; planT = 0;
  while (bots.length) { const b = bots.pop(); b.done = true; b.h.remove(); }
  dirtyAll(); shown = -1; hud(true);
  store.snapCamera();
  startedAt = Date.now();
}

// -------------------------------------------------------------- كل إطار
function tick(dt) {
  // تحكم منظور أول: فوق/تحت = قدّام/ورا، يمين/يسار = لف
  let thr = 0, turn = 0;
  if (keys.has('ArrowUp') || keys.has('KeyW')) thr += 1;
  if (keys.has('ArrowDown') || keys.has('KeyS')) thr -= 0.6;
  if (keys.has('ArrowLeft') || keys.has('KeyA')) turn += 1;
  if (keys.has('ArrowRight') || keys.has('KeyD')) turn -= 1;
  // عصا اللمس: منطقة ميتة، تثبيت على الخط المستقيم، ولف ناعم عند الميلان الخفيف
  if (Math.hypot(joy.x, joy.y) > 0.15) {
    let jx = joy.x, jy = joy.y;
    if (Math.abs(jx) < Math.abs(jy) * 0.36) jx = 0;          // قريب من العمودي = قدّام/ورا مستقيم بدون لف
    if (Math.abs(jy) < Math.abs(jx) * 0.36) jy = 0;          // قريب من الأفقي = لف بمكانه
    const ax = Math.max(0, (Math.abs(jx) - 0.08) / 0.92), ay = Math.max(0, (Math.abs(jy) - 0.08) / 0.92);
    thr = -Math.sign(jy) * ay * (jy > 0 ? 0.6 : 1);
    turn = -Math.sign(jx) * Math.pow(ax, 1.8) * (1 - 0.3 * Math.abs(thr));   // ميلان خفيف = تعديل بسيط بالاتجاه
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
    for (let it = 0; it < 2; it++) for (const c of LAYOUT.colliders) {
      const px = Math.max(c.x0, Math.min(c.x1, nx)), pz = Math.max(c.z0, Math.min(c.z1, nz));
      const dx = nx - px, dz = nz - pz, d2 = dx * dx + dz * dz;
      if (d2 < RADIUS * RADIUS) { const d = Math.sqrt(d2) || 1e-4; nx += dx / d * (RADIUS - d); nz += dz / d * (RADIUS - d); hit = true; }
    }
    nx = Math.max(-HX + RADIUS, Math.min(HX - RADIUS, nx)); nz = Math.max(-HZ + RADIUS, Math.min(HZ - RADIUS, nz));
    S.x = nx; S.z = nz;
    if (!won) cleaned += cleanAt(S.x, S.z, CLEAN_R);
  }
  if (hit && sp > 2.5 && !auto) { store.bump(0.06); S.v *= 0.5; }
  if (cleaned) { store.puff(S.x + Math.sin(S.yaw) * 0.3, S.z + Math.cos(S.yaw) * 0.3, Math.min(5, 1 + cleaned / 15), 0.55); hud(); }
  stepWaves(dt);
  stepBots(dt);
  stepTags();
  if (!won) stepCountdown(dt);

  store.pose.x = S.x; store.pose.z = S.z; store.pose.yaw = S.yaw; store.pose.speed = Math.min(1, sp / MAX_V);
}

// -------------------------------------------------------------- الواجهة: عدّاد + تنبيهات التخريب فقط
let shown = -1, hudT = 0;
function hud(force) {
  const now = performance.now(); if (!force && now - hudT < 60) return; hudT = now;
  const val = shownCount(dirtLeft);
  if (val === shown) return;
  const el = $('count');
  if (shown >= 0 && val > shown) { el.classList.remove('up'); void el.offsetWidth; el.classList.add('up'); }
  shown = val; el.textContent = val.toLocaleString('en-US');
}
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
function tagFollow(target, v, kind, img = '') {
  const el = document.createElement('div'); el.className = 'tag ' + kind;
  const row = document.createElement('div'); row.className = 'row'; row.appendChild(avatarEl(v, kind));
  if (img) { const gi = new Image(); gi.className = 'gi'; gi.alt = ''; gi.src = img; row.appendChild(gi); }
  el.appendChild(row); const n = document.createElement('b'); n.textContent = v.name; el.appendChild(n);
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
function qualityNote(tier, manual) {
  if (!qnoteReady) return;
  const el = $('qnote'), names = ['ضعيف جداً', 'منخفض', 'متوسط', 'عالي', 'فائق'];
  el.textContent = 'الجرافيك: ' + (manual ? names[tier] : 'تلقائي (' + names[tier] + ')');
  el.classList.add('on'); clearTimeout(qnoteT); qnoteT = setTimeout(() => el.classList.remove('on'), 1800);
}
// بعد ما يخلص التنظيف: عد تنازلي 45 ثانية، وأي تخريب يلغيه
const WIN_WAIT = 45; let cd = -1, cdShown = -1;
function stepCountdown(dt) {
  const clean = dirtLeft <= 0 && pendingDrops === 0 && !waves.length;
  if (!clean) { if (cd >= 0) { cd = -1; $('cd').hidden = true; } return; }
  if (cd < 0) { cd = WIN_WAIT; cdShown = -1; $('cd').hidden = false; }
  cd -= dt;
  const s = Math.max(0, Math.ceil(cd));
  if (s !== cdShown) { cdShown = s; $('cdNum').textContent = s; }
  if (cd <= 0) win();
}
function win() {
  won = true; cd = -1; $('cd').hidden = true;
  const s = Math.round((Date.now() - startedAt) / 1000);
  $('winTime').textContent = Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
  $('win').hidden = false;
}

// -------------------------------------------------------------- الأحداث
addEventListener('keydown', (e) => {
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
  keys.add(e.code);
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
  if (e.code === 'KeyT') setAuto(!auto);
  if (e.code === 'KeyG') store.quality.cycle(); // الجرافيك: تلقائي/ضعيف جداً/منخفض/متوسط/عالي/فائق
});
addEventListener('keyup', (e) => keys.delete(e.code));
addEventListener('blur', () => keys.clear());
$('again').onclick = start;
$('autoBtn').onclick = (e) => { setAuto(!auto); e.currentTarget.blur(); };
// زر تجربة التخريب (للآيباد والجوال بدون كيبورد): كل ضغطة هدية أكبر من اللي قبلها
let sabI = 0;
$('sabBtn').onclick = (e) => { const g = SABOTAGE[sabI++ % SABOTAGE.length]; onGift({ id: 'test', name: NAMES[Math.floor(Math.random() * NAMES.length)], giftName: g.names[0], giftId: g.ids[0] }); e.currentTarget.blur(); };

// زر تجربة المساعدة: كل ضغطة هدية مساعدة أكبر (بدون الأسد عشان ما تنتهي الجولة)
let helpI = 0;
const HELP_TEST = HELP.filter(h => h.amount !== 'all');
$('helpBtn').onclick = (e) => { const g = HELP_TEST[helpI++ % HELP_TEST.length]; onGift({ id: 'test', name: NAMES[Math.floor(Math.random() * NAMES.length)], giftName: g.names[0], giftId: g.ids[0] }); e.currentTarget.blur(); };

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

try {
  store = mountStore($('stage'), { accent: getComputedStyle(document.body).getPropertyValue('--agp-accent').trim(), onTick: tick, onQuality: qualityNote });
  M = store.mask;
  qnoteReady = true;
  buildGrid();
  buildNav();
  start();
  // عرض تجريبي للتخريب مرة وحدة بس على هذا الجهاز
  try { if (!localStorage.getItem('robo-sabotage-demo-2')) { localStorage.setItem('robo-sabotage-demo-2', '1'); setTimeout(() => onGift({ id: 'test', name: 'تجربة', giftName: 'Money Gun' }), 1500); } } catch (e) {}
  window.__robo = { S, start, bots, get dirtLeft() { return dirtLeft; }, get shown() { return shownCount(dirtLeft); }, get busy() { return pendingDrops > 0 || waves.length > 0 || bots.length > 0; }, cleanAt, store };
} catch (err) {
  console.error(err);
  $('fail').hidden = false;
}
