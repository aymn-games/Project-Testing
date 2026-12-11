// روبوت التنظيف — منطق اللعبة (النموذج المبدئي).
// أرضية السوبر ماركت كلها مغطاة وساخة بنية. المذيع يقود الروبوت من كاميرا علوية،
// وأي مكان يمر عليه ينشفط فوراً. العدّاد DIRT LEFT = كمية الوساخة الباقية.
// كل هدية من المشاهدين = تخريب: سطل طين يطيح ويوسّخ جزء من المحل ويزيد العدّاد.
import { mountStore, buildLayout, HX, HZ, START } from './store3d.js';

const $ = (id) => document.getElementById(id);
const RADIUS = 0.5;        // نصف قطر جسم الروبوت (للتصادم)
const CLEAN_R = 0.78;      // مدى الشفط (الجسم + الفرش الجانبية)
const MAX_LAYER = 4;       // أقصى سماكة طين (كل هدية تزيد طبقة)
const MAX_V = 4.2;         // السرعة (متر/ث)
const TURN = 2.4;          // سرعة اللف (راديان/ث)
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
const SABOTAGE = [
  { id: 'tiktok', label: 'تيك توك 🎵', amount: 1000, names: ['TikTok', 'تيك توك'] },
  { id: 'hand-hearts', label: 'قلب وأيادي 🫰', amount: 20000, names: ['Hand Hearts', 'Hand Heart', 'قلب وايادي', 'قلب وأيادي', 'قلب بالايادي', 'قلب باليدين'] },
  { id: 'money-gun', label: 'بندقية المال 💸', amount: 50000, names: ['Money Gun', 'بندقية المال', 'بندق المال'] },
  { id: 'jellyfish', label: 'قنديل البحر 🪼', amount: 100000, names: ['Jellyfish', 'Jelly Fish', 'قنديل البحر', 'بنديل البحر'] },
  { id: 'future-encounter', label: 'لقاء المستقبل 🚀', amount: 150000, names: ['Future Encounter', 'Meet the Future', 'لقاء المستقبل'] },
];
let pendingDrops = 0;
const FOLLOW_AMOUNT = 1000;   // كل متابعة جديدة تزيد 1,000
function dirtAdd(amount, name, label) {
  if (won || !grid) return;
  const big = amount >= 50000, p = freeSpotNear(big ? 5 : 3, big ? 8 : 6.5);
  pendingDrops++;
  store.drop(p.x, p.z, name + ' — ' + label, big, () => {
    pendingDrops--;
    if (won) return;
    const { W, H, RES } = M, target = Math.max(1, Math.round(amount / unit));
    const c0x = Math.floor((p.x + HX) * RES), c0z = Math.floor((p.z + HZ) * RES);
    const p1 = Math.random() * 7, p2 = Math.random() * 7, p3 = Math.random() * 7;
    let R = Math.ceil(Math.sqrt(target / Math.PI) * 1.5) + 6, cells = null, units = 0;
    for (;;) {               // نوسّع لين نلقى أرض تتحمّل طبقة زيادة كافية
      const list = [];
      const r0 = Math.max(0, c0z - R), r1 = Math.min(H - 1, c0z + R), q0 = Math.max(0, c0x - R), q1 = Math.min(W - 1, c0x + R);
      for (let r = r0; r <= r1; r++) for (let c = q0; c <= q1; c++) {
        const i = r * W + c; if (!grid[i] || grid[i] > MAX_LAYER) continue;
        const dr = r - c0z, dc = c - c0x, a = Math.atan2(dr, dc);
        const k = 1 + 0.22 * Math.sin(3 * a + p1) + 0.14 * Math.sin(5 * a + p2) + 0.08 * Math.sin(11 * a + p3);   // حواف متعرجة
        list.push(i, (dr * dr + dc * dc) / (k * k));
      }
      const whole = r0 === 0 && q0 === 0 && r1 === H - 1 && q1 === W - 1;
      if (list.length / 2 >= target || whole) {
        const n = list.length / 2, idx = new Uint32Array(n), d = new Float64Array(n);
        for (let j = 0; j < n; j++) { idx[j] = j; d[j] = list[j * 2 + 1]; }
        idx.sort((a, b) => d[a] - d[b]);
        cells = new Int32Array(Math.min(n, target)); for (let j = 0; j < cells.length; j++) cells[j] = list[idx[j] * 2];
        units = cells.length; break;
      }
      R *= 2;
    }
    if (!units) return;
    const dur = Math.min(2.4, 0.4 + Math.sqrt(units) / 240);
    waves.push({ cells, pos: 0, left: units, rate: units / dur, add: true });
    showAlert(name, 'أرسل ' + label + ' ووسّخ المحل!', '+' + shownCount(units).toLocaleString('en-US'), big ? 'big' : 'medium');
  });
}

// -------------------------------------------------------------- المساعدين: هدايا ولايكات تنظّف
// الكمية بنفس وحدات العدّاد (من مليون). الأسد ينظف المحل كامل.
const HELP = [
  { id: 'rose', label: 'وردة 🌹', amount: 1000, names: ['Rose', 'وردة'] },
  { id: 'heart-in-your-hands', label: 'قلبي بين يديك 🫶', amount: 30000, names: ['Heart In Your Hands', 'Heart in Your Hand', 'قلبي بين يديك'] },
  { id: 'giraffe', label: 'زرافة 🦒', amount: 100000, names: ['Giraffe', 'زرافة'] },
  { id: 'galaxy', label: 'مجرة 🌌', amount: 100000, names: ['Galaxy', 'مجرة'] },
  { id: 'diving-with-whales', label: 'الغوص مع الحيتان 🐋', amount: 210000, names: ['Diving with Whales', 'Whale Diving', 'الغوص مع الحيتان'], coins: 2150 },
  { id: 'lion', label: 'أسد 🦁', amount: 'all', names: ['Lion', 'أسد'], coins: 29999 },
];
const LIKES_PER_HELP = 100, LIKE_HELP_AMOUNT = 1000;   // كل 100 تكبيسة = تشيل 1,000
// تطبيع اسم الهدية: إنجليزي/عربي، بدون مسافات ورموز، أ/إ/آ ← ا، ة ← ه
const giftKey = (x) => String(x == null ? '' : x).toLowerCase().replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/[^\p{L}\p{N}]/gu, '');
function findHelp(giftName, giftValue) {
  const k = giftKey(giftName);
  if (k) for (const h of HELP) if (giftKey(h.id) === k || h.names.some(n => giftKey(n) === k)) return h;
  // احتياط بالسعر للهدايا اللي سعرها ما يتكرر (أسماء تيك توك أحياناً تختلف)
  const v = Number(giftValue);
  return HELP.find(h => h.coins && h.coins === v) || null;
}

// موجة تنظيف: تبدأ من قدّام المكنسة وتنتشر لأقرب الوساخة لين تشيل الكمية المطلوبة
const waves = [];
function helpClean(amount, name, label) {
  if (won || !grid) return;
  const { W, H, RES } = M, all = amount === 'all';
  const target = all ? Infinity : Math.max(1, Math.round(amount / unit));   // بالخلايا×الطبقات
  const cx = S.x + Math.sin(S.yaw) * 1.2, cz = S.z + Math.cos(S.yaw) * 1.2;
  const c0x = Math.floor((cx + HX) * RES), c0z = Math.floor((cz + HZ) * RES);
  let R = all ? Math.max(W, H) : Math.ceil(Math.sqrt(target / Math.PI) * 1.6) + 4, cells = null;
  for (;;) {               // نوسّع البحث لين نلقى وساخة كافية (أو نغطي المحل كامل)
    const list = []; let sum = 0;
    const r0 = Math.max(0, c0z - R), r1 = Math.min(H - 1, c0z + R), q0 = Math.max(0, c0x - R), q1 = Math.min(W - 1, c0x + R);
    for (let r = r0; r <= r1; r++) for (let c = q0; c <= q1; c++) { const i = r * W + c; if (grid[i] >= 2) { const dr = r - c0z, dc = c - c0x; list.push(i, dr * dr + dc * dc); sum += grid[i] - 1; } }
    const whole = r0 === 0 && q0 === 0 && r1 === H - 1 && q1 === W - 1;
    if (sum >= target || whole) {
      const n = list.length / 2, idx = new Uint32Array(n), d = new Float64Array(n);
      for (let j = 0; j < n; j++) { idx[j] = j; d[j] = list[j * 2 + 1]; }
      idx.sort((a, b) => d[a] - d[b]);
      cells = new Int32Array(n); for (let j = 0; j < n; j++) cells[j] = list[idx[j] * 2];
      break;
    }
    R *= 2;
  }
  const units = all ? dirtLeft : Math.min(target, dirtLeft);
  const dur = all ? 3.2 : Math.min(2.6, 0.6 + Math.sqrt(units) / 220);
  waves.push({ cells, pos: 0, left: units, rate: units / dur });
  let acc = 0, k = 0; while (k < cells.length - 1 && acc < units) acc += grid[cells[k++]] - 1;   // آخر خلية بتوصلها الموجة
  const farCell = cells[k] || 0, fr = Math.floor(farCell / W), fc = farCell % W;
  const reach = Math.hypot(fc - c0x, fr - c0z) / RES;
  store.helper(cx, cz, name + ' — ' + label, Math.max(1.5, reach), dur, S.x + Math.sin(S.yaw) * 4, S.z + Math.cos(S.yaw) * 4);
  showAlert(name, all ? 'أرسل ' + label + ' ونظّف المحل كامل!' : 'أرسل ' + label + ' وساعد بالتنظيف!', '-' + shownCount(units).toLocaleString('en-US'), 'help' + (all ? ' big' : ''));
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
let likeBank = 0, likeName = '';
function onLikes(count, name) {
  likeBank += Math.max(0, Number(count) || 0); likeName = name || likeName;
  const k = Math.floor(likeBank / LIKES_PER_HELP);
  if (k > 0) { likeBank -= k * LIKES_PER_HELP; helpClean(k * LIKE_HELP_AMOUNT, likeName || 'المشاهدين', (k * LIKES_PER_HELP) + ' تكبيسة ❤️'); }
}
function findSabotage(giftName) {
  const k = giftKey(giftName); if (!k) return null;
  return SABOTAGE.find(h => giftKey(h.id) === k || h.names.some(n => giftKey(n) === k)) || null;
}
function onFollow(name) { dirtAdd(FOLLOW_AMOUNT, name || 'متابع جديد', 'متابعة ➕'); }
function onGift(p) {
  const sb = findSabotage(p.giftName);
  if (sb) { const times = Math.max(1, Math.min(999, Number(p.repeatCount) || 1)); dirtAdd(sb.amount * times, p.name || 'مشاهد', sb.label + (times > 1 ? ' ×' + times : '')); return; }
  const h = findHelp(p.giftName, p.giftValue); if (!h) return;
  const times = Math.max(1, Math.min(999, Number(p.repeatCount) || 1));
  helpClean(h.amount === 'all' ? 'all' : h.amount * times, p.name || 'مشاهد', h.label + (times > 1 ? ' ×' + times : ''));
}
window.roboGift = onGift;      // للتجربة: roboGift({ name, giftName: 'Rose', repeatCount: 5 })
window.roboLikes = onLikes;
window.roboFollow = onFollow;

// ربط البث: نفس اتصال مكتبة الألعاب المحفوظ (games.html)، مثل شد الحبل
(function connectStream() {
  const AGP = window.AymanGamesPlatform;
  if (!AGP || !AGP.events || typeof AGP.events.on !== 'function') return;   // الصفحة مفتوحة بدون المنصة (تجربة)
  AGP.events.on('stream:giftReceived', (p) => { if (p && p.id) onGift(p); });
  AGP.events.on('stream:followReceived', (p) => { if (p && p.id) onFollow(p.name); });
  AGP.events.on('stream:likeReceived', (p) => { if (p && p.id) onLikes(p.count, p.name); });
  let saved = null;
  try { saved = JSON.parse(localStorage.getItem('agp:agp-stream-connection') || 'null'); } catch (e) {}
  if (saved && saved.username && AGP.streamConnector && typeof AGP.streamConnector.connect === 'function') AGP.streamConnector.connect('tiktok', { username: saved.username });
})();

// -------------------------------------------------------------- البداية
function start() {
  won = false; $('win').hidden = true;
  Object.assign(S, { x: START.x, z: START.z, yaw: Math.PI, v: 0, w: 0, vx: 0, vz: 0 });
  waves.length = 0; likeBank = 0;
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
  if (Math.abs(joy.y) > 0.12) thr = -joy.y; if (Math.abs(joy.x) > 0.12) turn = -joy.x;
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
  if (hit && sp > 2.5) { store.bump(0.06); S.v *= 0.5; }
  if (cleaned) { store.puff(S.x + Math.sin(S.yaw) * 0.3, S.z + Math.cos(S.yaw) * 0.3, Math.min(5, 1 + cleaned / 15), 0.55); hud(); }
  stepWaves(dt);
  if (!won && dirtLeft <= 0) win();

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
function showAlert(name, text, amount, cls) {
  const t = document.createElement('div'); t.className = 'alert ' + cls;
  t.innerHTML = '<b></b><span></span><em></em>';
  t.querySelector('b').textContent = name;
  t.querySelector('span').textContent = text;
  t.querySelector('em').textContent = amount;
  $('alerts').prepend(t);
  setTimeout(() => t.classList.add('out'), 4200); setTimeout(() => t.remove(), 4700);
  while ($('alerts').children.length > 4) $('alerts').lastChild.remove();
}
// تنبيه صغير يختفي، بس لما المذيع يغيّر الجرافيك يدوياً (التلقائي صامت)
let qnoteT = 0, qnoteReady = false;
function qualityNote(tier, manual) {
  if (!qnoteReady) return;
  const el = $('qnote'), names = ['ضعيف جداً', 'منخفض', 'متوسط', 'عالي', 'فائق'];
  el.textContent = 'الجرافيك: ' + (manual ? names[tier] : 'تلقائي (' + names[tier] + ')');
  el.classList.add('on'); clearTimeout(qnoteT); qnoteT = setTimeout(() => el.classList.remove('on'), 1800);
}
function win() {
  won = true;
  const s = Math.round((Date.now() - startedAt) / 1000);
  $('winTime').textContent = Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
  $('win').hidden = false;
}

// -------------------------------------------------------------- الأحداث
addEventListener('keydown', (e) => {
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
  keys.add(e.code);
  // اختبار بدون بث (مخفي عن الشاشة): 1 هدية صغيرة، 2 متوسطة، 3 كبيرة — R جولة جديدة
  // تجربة بدون بث: 1 وردة، 2 قلبي بين يديك، 3 زرافة، 4 مجرة، 5 الغوص مع الحيتان، 6 أسد، 7 = 100 تكبيسة
  // المخرّبين: 8 فولو، 9 تيك توك، 0 قلب وأيادي، - بندقية المال، = قنديل البحر، Backspace لقاء المستقبل
  const test = { Digit1: 'Rose', Digit2: 'Heart In Your Hands', Digit3: 'Giraffe', Digit4: 'Galaxy', Digit5: 'Diving with Whales', Digit6: 'Lion' }[e.code];
  if (test) onGift({ id: 'test', name: NAMES[Math.floor(Math.random() * NAMES.length)], giftName: test });
  if (e.code === 'Digit7') onLikes(100, NAMES[Math.floor(Math.random() * NAMES.length)]);
  const who = () => NAMES[Math.floor(Math.random() * NAMES.length)];
  if (e.code === 'Digit8') onFollow(who());
  const bad = { Digit9: 'TikTok', Digit0: 'Hand Hearts', Minus: 'Money Gun', Equal: 'Jellyfish', Backspace: 'Future Encounter' }[e.code];
  if (bad) onGift({ id: 'test', name: who(), giftName: bad });
  if (e.code === 'KeyR') start();
  if (e.code === 'KeyG') store.quality.cycle(); // الجرافيك: تلقائي/ضعيف جداً/منخفض/متوسط/عالي/فائق
});
addEventListener('keyup', (e) => keys.delete(e.code));
addEventListener('blur', () => keys.clear());
$('again').onclick = start;

// عصا اللمس (اتجاهات الشاشة مباشرة)
(() => {
  const pad = $('joy'), knob = $('knob'); let id = null, cx = 0, cy = 0; const R = 50;
  pad.addEventListener('pointerdown', (e) => { id = e.pointerId; pad.setPointerCapture(id); const r = pad.getBoundingClientRect(); cx = r.left + r.width / 2; cy = r.top + r.height / 2; move(e); });
  pad.addEventListener('pointermove', (e) => { if (e.pointerId === id) move(e); });
  const end = (e) => { if (e.pointerId !== id) return; id = null; joy.x = joy.y = 0; knob.style.transform = ''; };
  pad.addEventListener('pointerup', end); pad.addEventListener('pointercancel', end);
  function move(e) { let dx = e.clientX - cx, dy = e.clientY - cy; const d = Math.hypot(dx, dy); if (d > R) { dx *= R / d; dy *= R / d; } joy.x = dx / R; joy.y = dy / R; knob.style.transform = `translate(${dx}px,${dy}px)`; }
})();

try {
  store = mountStore($('stage'), { accent: getComputedStyle(document.body).getPropertyValue('--agp-accent').trim(), onTick: tick, onQuality: qualityNote });
  M = store.mask;
  qnoteReady = true;
  buildGrid();
  start();
  window.__robo = { S, start, get dirtLeft() { return dirtLeft; }, get shown() { return shownCount(dirtLeft); }, get busy() { return pendingDrops > 0 || waves.length > 0; }, cleanAt, store };
} catch (err) {
  console.error(err);
  $('fail').hidden = false;
}
