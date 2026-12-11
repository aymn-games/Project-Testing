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
const GIFTS = { small: ['وردة 🌹', 1], medium: ['قبعة 🎩', 99], big: ['أسد 🦁', 29999] };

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
function splat(x, z, rad) {
  const { W, H, RES } = M; let n = 0;
  const p1 = Math.random() * 7, p2 = Math.random() * 7, p3 = Math.random() * 7, R = rad * 1.35;
  const c0 = Math.max(0, Math.floor((x - R + HX) * RES)), c1 = Math.min(W - 1, Math.floor((x + R + HX) * RES));
  const r0 = Math.max(0, Math.floor((z - R + HZ) * RES)), r1 = Math.min(H - 1, Math.floor((z + R + HZ) * RES));
  for (let r = r0; r <= r1; r++) { const dz = -HZ + (r + .5) / RES - z;
    for (let c = c0; c <= c1; c++) { const i = r * W + c; if (!grid[i] || grid[i] > MAX_LAYER) continue; const dx = -HX + (c + .5) / RES - x;
      const a = Math.atan2(dz, dx), edge = rad * (1 + 0.18 * Math.sin(3 * a + p1) + 0.12 * Math.sin(5 * a + p2) + 0.08 * Math.sin(9 * a + p3));
      if (dx * dx + dz * dz <= edge * edge) { grid[i]++; paint(i, r, c); n++; } } }
  if (n) { dirtLeft += n; M.touch(c0, r0, c1, r1); }
  return n;
}
function splatter(x, z, rad) {
  let n = splat(x, z, rad);
  const k = 6 + Math.floor(rad * 4);
  for (let i = 0; i < k; i++) { const a = Math.random() * 7, d = rad * (1.1 + Math.random() * 0.8); n += splat(x + Math.cos(a) * d, z + Math.sin(a) * d, rad * (0.1 + Math.random() * 0.22)); }
  return n;
}
function trail(x, z, len) {
  let n = 0; const a = Math.random() * 7, dx = Math.cos(a), dz = Math.sin(a);
  for (let s = 0, side = 1; s < len; s += 0.55, side = -side) {
    const px = x + dx * s - dz * 0.22 * side, pz = z + dz * s + dx * 0.22 * side;
    if (!hitsCollider(px, pz, 0.1)) n += splat(px, pz, 0.24);
  }
  return n;
}

// -------------------------------------------------------------- الهدايا = تخريب
function freeSpotNear(minD, maxD) {
  for (let i = 0; i < 80; i++) { // قدّام المكنسة (داخل مجال الرؤية) عشان المذيع يشوف التخريب
    const a = S.yaw + (Math.random() - .5) * 1.0, d = minD + Math.random() * (maxD - minD), x = S.x + Math.sin(a) * d, z = S.z + Math.cos(a) * d; if (!hitsCollider(x, z, 0.8)) return { x, z }; }
  return { x: S.x, z: S.z };
}
function gift(tier, name, giftName) {
  if (won) return;
  name = name || NAMES[Math.floor(Math.random() * NAMES.length)];
  giftName = giftName || GIFTS[tier][0];
  const big = tier === 'big', p = freeSpotNear(big ? 5 : 3, big ? 8 : 6.5);
  store.drop(p.x, p.z, name + ' — ' + giftName, big, () => {
    let n = 0;
    if (tier === 'small') n = splatter(p.x, p.z, 1.3 + Math.random() * 0.5);
    else if (tier === 'medium') n = splatter(p.x, p.z, 2.2) + trail(p.x, p.z, 9 + Math.random() * 5);
    else { n = splatter(p.x, p.z, 6); for (let i = 0; i < 3; i++) n += trail(p.x, p.z, 14); }
    sabotage(name, giftName, n, tier);
    hud(true);
  });
}
// من AGP لاحقاً: stream:giftReceived ← roboGift({ name, giftName, coins })
window.roboGift = ({ name, giftName, coins = 1 } = {}) => gift(coins >= 1000 ? 'big' : coins >= 30 ? 'medium' : 'small', name, giftName);

// -------------------------------------------------------------- البداية
function start() {
  won = false; $('win').hidden = true;
  Object.assign(S, { x: START.x, z: START.z, yaw: Math.PI, v: 0, w: 0, vx: 0, vz: 0 });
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
function sabotage(name, giftName, n, tier) {
  const t = document.createElement('div'); t.className = 'alert ' + tier;
  t.innerHTML = '<b></b><span></span><em></em>';
  t.querySelector('b').textContent = name;
  t.querySelector('span').textContent = 'أرسل ' + giftName + ' ووسّخ المحل!';
  t.querySelector('em').textContent = '+' + shownCount(n).toLocaleString('en-US');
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
  if (e.code === 'Digit1') gift('small'); if (e.code === 'Digit2') gift('medium'); if (e.code === 'Digit3') gift('big');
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
  window.__robo = { S, gift, start, get dirtLeft() { return dirtLeft; }, get shown() { return shownCount(dirtLeft); }, cleanAt, store };
} catch (err) {
  console.error(err);
  $('fail').hidden = false;
}
