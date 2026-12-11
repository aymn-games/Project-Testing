// روبوت التنظيف — منطق اللعبة (النموذج المبدئي).
// المذيع يقود الروبوت (أسهم/WASD أو عصا اللمس)، ينظف أرضية السوبر ماركت قبل
// ما يخلص الوقت، ويرجع لقاعدة الشحن يشحن البطارية ويفضي خزان الأوساخ.
// المشاهدين (هنا بأزرار محاكاة) يرمون أوساخ بتعليقاتهم ويعطون تيربو بهداياهم.
import { mountStore, buildLayout, HX, HZ, DOCK } from './store3d.js';

const $ = (id) => document.getElementById(id);
const RADIUS = 0.44;
const KINDS = {
  mud: { pts: 10, hp: 1.2, bin: 2.2, size: [0.6, 1.1], color: '#6b4a2b', name: 'طين' },
  spill: { pts: 15, hp: 1.8, bin: 1.6, size: [0.9, 1.7], color: '#ff9f1a', name: 'عصير مسكوب' },
  crumbs: { pts: 5, hp: 0.6, bin: 1.2, size: [0.45, 0.85], color: '#d9a55b', name: 'فتات' },
  paper: { pts: 8, hp: 0.8, bin: 1.8, size: [0.4, 0.65], color: '#ffffff', name: 'أوراق' },
};
const KIND_LIST = Object.keys(KINDS);
const NAMES = ['أبو فهد', 'نوره', 'سلطان', 'ريم', 'خالد', 'جود', 'تركي', 'لمى', 'عبدالله', 'سارة', 'ماجد', 'هيا'];

const settings = { duration: 300, amount: 'mid' };
const AMOUNTS = { low: 160, mid: 260, high: 400 };

let store = null, phase = 'menu';
const S = {};
const keys = new Set();
const joy = { x: 0, y: 0 };

// -------------------------------------------------------------- مساحة المشي
const LAYOUT = buildLayout();
function blocked(x, z, pad) {
  if (x < -HX + pad || x > HX - pad || z < -HZ + pad || z > HZ - pad) return true;
  for (const c of LAYOUT.colliders) if (x > c.x0 - pad && x < c.x1 + pad && z > c.z0 - pad && z < c.z1 + pad) return true;
  return Math.hypot(x - DOCK.x, z - DOCK.z) < 2.2;
}
function randomFloorPoint(near, minD = 0, maxD = 999) {
  for (let i = 0; i < 200; i++) {
    let x, z;
    if (near) { const a = Math.random() * 7, d = minD + Math.random() * (maxD - minD); x = near.x + Math.cos(a) * d; z = near.z + Math.sin(a) * d; }
    else { x = (Math.random() * 2 - 1) * (HX - 1); z = (Math.random() * 2 - 1) * (HZ - 1); }
    if (!blocked(x, z, 0.7)) return { x, z };
  }
  return null;
}

// -------------------------------------------------------------- الأوساخ
function spawnDirt(kind, x, z, size) {
  const K = KINDS[kind];
  size = size || K.size[0] + Math.random() * (K.size[1] - K.size[0]);
  const h = store.dirt.add(kind, x, z, size, Math.random() * 7);
  if (!h) return null;
  const hp = K.hp * (0.6 + size * 0.6);
  const d = { h, kind, x, z, size, hp, max: hp };
  S.dirt.push(d); S.totalHp += hp;
  return d;
}
function initialDirt(n) {
  // تجمعات: الأوساخ تتكوّم قرب الكاشير والمدخل والممرات، مو منثورة بالتساوي
  const hot = [{ x: 26, z: 27, w: 7 }, { x: -15, z: 22, w: 14 }, { x: -44, z: -6, w: 5 }, { x: 0, z: -26, w: 20 }];
  for (let i = 0; i < n; i++) {
    const kind = KIND_LIST[Math.random() < .35 ? 2 : Math.floor(Math.random() * 4)];
    let p = null;
    if (Math.random() < 0.3) { const h = hot[i % hot.length]; p = randomFloorPoint(h, 0, h.w); } else p = randomFloorPoint(null);
    if (p) spawnDirt(kind, p.x, p.z);
  }
}

// -------------------------------------------------------------- البداية والنهاية
function startGame() {
  $('menu').hidden = true; $('end').hidden = true; $('hud').hidden = false;
  Object.assign(S, {
    x: DOCK.x, z: DOCK.z - 1.6, yaw: Math.PI, v: 0, battery: 100, bin: 0, turboUntil: 0,
    time: settings.duration, score: 0, cleaned: 0, totalHp: 0, dirt: [], bumps: 0, startedAt: Date.now(), t: 0, lastWarn: 0,
  });
  if (store) store.stop();
  store = mountStore($('stage'), { accent: getComputedStyle(document.body).getPropertyValue('--agp-accent').trim(), onTick: tick });
  store.snapCamera();
  initialDirt(AMOUNTS[settings.amount]);
  phase = 'play';
  toast('🧹 يلا نظّف المحل! الأسهم للقيادة — C للكاميرا', 3500);
}
function endGame(reason) {
  if (phase !== 'play') return;
  phase = 'end';
  const clean = cleanliness();
  const stars = clean >= 90 ? 3 : clean >= 65 ? 2 : clean >= 35 ? 1 : 0;
  $('endTitle').textContent = reason === 'clean' ? '✨ المحل يلمع! نظّفته كامل' : '⏰ خلص الوقت';
  $('endStars').textContent = '★'.repeat(stars) + '☆'.repeat(3 - stars);
  $('endScore').textContent = S.score;
  $('endClean').textContent = clean + '%';
  $('endCount').textContent = S.cleaned;
  $('end').hidden = false;
  // ملاحظة: نقاط المنصة (reportMatchPoints) تنربط لما تنضاف مشاركة المشاهدين الحقيقية من البث.
}
function cleanliness() {
  const rem = S.dirt.reduce((a, d) => a + d.hp, 0);
  return S.totalHp ? Math.round(100 * (1 - rem / S.totalHp)) : 100;
}

// -------------------------------------------------------------- كل إطار
function tick(dt) {
  if (phase !== 'play') { store.pose.x = S.x; store.pose.z = S.z; store.pose.yaw = S.yaw; return; }
  S.t += dt;
  S.time -= dt;
  if (S.time <= 0) { S.time = 0; endGame('time'); }

  // الإدخال
  let thr = 0, turn = 0;
  if (keys.has('ArrowUp') || keys.has('KeyW')) thr += 1;
  if (keys.has('ArrowDown') || keys.has('KeyS')) thr -= 0.6;
  if (keys.has('ArrowLeft') || keys.has('KeyA')) turn += 1;
  if (keys.has('ArrowRight') || keys.has('KeyD')) turn -= 1;
  if (Math.abs(joy.y) > 0.08) thr = -joy.y; if (Math.abs(joy.x) > 0.08) turn = -joy.x;

  const turbo = S.t < S.turboUntil;
  const dead = S.battery <= 0;
  const maxV = dead ? 0.7 : turbo ? 5.6 : 3.4;
  S.v += (thr * maxV - S.v) * (1 - Math.exp(-dt * 5));
  S.yaw += turn * (2.5 - Math.min(1, Math.abs(S.v) / 6)) * dt;
  let nx = S.x + Math.sin(S.yaw) * S.v * dt, nz = S.z + Math.cos(S.yaw) * S.v * dt;

  // التصادم (دائرة مع مستطيلات)
  let hit = 0;
  for (let it = 0; it < 2; it++) for (const c of LAYOUT.colliders) {
    const cx = Math.max(c.x0, Math.min(c.x1, nx)), cz = Math.max(c.z0, Math.min(c.z1, nz));
    const dx = nx - cx, dz = nz - cz, d2 = dx * dx + dz * dz;
    if (d2 < RADIUS * RADIUS) {
      const d = Math.sqrt(d2) || 0.0001, push = RADIUS - d;
      if (d2 === 0) { nz += RADIUS; } else { nx += dx / d * push; nz += dz / d * push; }
      hit = Math.max(hit, push);
    }
  }
  const lim = (v, a) => Math.max(-a, Math.min(a, v));
  const bx = lim(nx, HX - RADIUS), bz = lim(nz, HZ - RADIUS);
  if (bx !== nx || bz !== nz) hit = Math.max(hit, 0.05);
  nx = bx; nz = bz;
  if (hit > 0.01 && Math.abs(S.v) > 1.2) { store.bump(Math.min(0.2, Math.abs(S.v) * 0.04)); S.v *= -0.25; S.bumps++; }
  S.x = nx; S.z = nz;

  // البطارية والشحن
  const atDock = Math.hypot(S.x - DOCK.x, S.z - (DOCK.z - 0.1)) < 1.1;
  if (atDock) {
    S.battery = Math.min(100, S.battery + 14 * dt);
    if (S.bin > 0) S.bin = Math.max(0, S.bin - 30 * dt);
  } else {
    S.battery = Math.max(0, S.battery - (0.22 + 0.2 * Math.abs(S.v) / 3.4 + (turbo ? 0.3 : 0)) * dt);
  }

  // التنظيف
  const full = S.bin >= 100;
  if (!full && !dead) {
    const bxp = S.x + Math.sin(S.yaw) * 0.15, bzp = S.z + Math.cos(S.yaw) * 0.15;
    const reach = turbo ? 0.95 : 0.7, rate = turbo ? 2.6 : 1.5;
    for (let i = S.dirt.length - 1; i >= 0; i--) {
      const d = S.dirt[i];
      if (Math.abs(d.x - bxp) > 2 || Math.abs(d.z - bzp) > 2) continue;
      if (Math.hypot(d.x - bxp, d.z - bzp) > reach + d.size * 0.4) continue;
      d.hp -= rate * dt;
      if (Math.random() < dt * 10) store.puff(d.x, d.z, KINDS[d.kind].color, 2);
      if (d.hp <= 0) {
        d.hp = 0; store.dirt.remove(d.h); S.dirt.splice(i, 1);
        S.score += KINDS[d.kind].pts + (turbo ? 5 : 0); S.cleaned++;
        S.bin = Math.min(100, S.bin + KINDS[d.kind].bin);
        store.puff(d.x, d.z, KINDS[d.kind].color, 10);
        popScore('+' + (KINDS[d.kind].pts + (turbo ? 5 : 0)));
      } else store.dirt.set(d.h, d.hp / d.max);
    }
  }
  if (!S.dirt.length) endGame('clean');

  const state = atDock && (S.battery < 99.5 || S.bin > 0) ? 'charging' : dead || S.battery < 15 ? 'lowbat' : full ? 'full' : 'ok';
  const needDock = !atDock && (S.battery < 20 || S.bin >= 90);
  store.setFx({ spin: Math.min(1, Math.abs(S.v) / 3.4), turbo, state, arrowTo: needDock ? { x: DOCK.x, z: DOCK.z } : null });
  store.pose.x = S.x; store.pose.z = S.z; store.pose.yaw = S.yaw;
  if (needDock && S.t - S.lastWarn > 8) { S.lastWarn = S.t; toast(full || S.bin >= 90 ? '🗑️ الخزان امتلأ! ارجع لقاعدة الشحن تفضّيه' : '🔋 البطارية ضعيفة! ارجع للشحن', 3000); }
  hud(state, turbo);
}

// -------------------------------------------------------------- الواجهة
let hudT = 0;
function hud(state, turbo) {
  if (performance.now() - hudT < 90) return; hudT = performance.now();
  const m = Math.floor(S.time / 60), s = Math.floor(S.time % 60);
  $('hTime').textContent = m + ':' + String(s).padStart(2, '0');
  $('hTime').classList.toggle('warn', S.time < 30);
  $('hScore').textContent = S.score;
  $('hClean').textContent = cleanliness() + '%';
  $('hLeft').textContent = S.dirt.length;
  $('batFill').style.width = S.battery + '%';
  $('batFill').style.background = S.battery < 20 ? '#ff4d4d' : S.battery < 45 ? '#ffb020' : '#3ee07a';
  $('batTxt').textContent = Math.round(S.battery) + '%';
  $('binFill').style.width = S.bin + '%';
  $('binFill').style.background = S.bin >= 90 ? '#ff7a1a' : '#8ab4ff';
  $('binTxt').textContent = Math.round(S.bin) + '%';
  $('status').textContent = state === 'charging' ? '⚡ يشحن ويفضّي الخزان…' : turbo ? '🚀 تيربو! ' + Math.ceil(S.turboUntil - S.t) + 'ث' : state === 'full' ? '🗑️ الخزان ممتلئ' : S.battery <= 0 ? '🪫 البطارية خلصت — زحف بطيء' : '';
  drawMinimap();
}
let mini = null;
function drawMinimap() {
  const c = $('minimap'), g = c.getContext('2d'), W = c.width, H = c.height, sx = W / (HX * 2), sz = H / (HZ * 2);
  const X = (x) => (x + HX) * sx, Z = (z) => (z + HZ) * sz;
  if (!mini) {
    mini = document.createElement('canvas'); mini.width = W; mini.height = H; const m = mini.getContext('2d');
    m.fillStyle = '#e9e6df'; m.fillRect(0, 0, W, H);
    m.fillStyle = '#59606b'; for (const b of LAYOUT.colliders) m.fillRect(X(b.x0), Z(b.z0), Math.max(1, (b.x1 - b.x0) * sx), Math.max(1, (b.z1 - b.z0) * sz));
    m.fillStyle = '#0f9d8a'; m.fillRect(X(18.9), H - 3, (34.9 - 18.9) * sx, 3);
  }
  g.drawImage(mini, 0, 0);
  for (const d of S.dirt) { g.fillStyle = KINDS[d.kind].color === '#ffffff' ? '#8a8a8a' : KINDS[d.kind].color; g.fillRect(X(d.x) - 1.5, Z(d.z) - 1.5, 3, 3); }
  g.fillStyle = '#16c784'; g.beginPath(); g.arc(X(DOCK.x), Z(DOCK.z), 4, 0, 7); g.fill();
  g.save(); g.translate(X(S.x), Z(S.z)); g.rotate(-S.yaw + Math.PI);
  g.fillStyle = '#ff2d75'; g.beginPath(); g.moveTo(0, -7); g.lineTo(5, 5); g.lineTo(-5, 5); g.closePath(); g.fill(); g.restore();
}
function toast(text, ms = 2500) {
  const t = document.createElement('div'); t.className = 'toast'; t.textContent = text; $('toasts').appendChild(t);
  setTimeout(() => t.classList.add('out'), ms); setTimeout(() => t.remove(), ms + 400);
  while ($('toasts').children.length > 4) $('toasts').firstChild.remove();
}
function popScore(txt) {
  const p = document.createElement('div'); p.className = 'pop'; p.textContent = txt; $('pops').appendChild(p);
  setTimeout(() => p.remove(), 900);
}

// -------------------------------------------------------------- تفاعل المشاهدين (محاكاة)
// لاحقاً تنربط بـ AGP.events: stream:commentReceived / stream:giftReceived / stream:likeReceived
function viewerAction(kind, name) {
  if (phase !== 'play') return;
  name = name || NAMES[Math.floor(Math.random() * NAMES.length)];
  if (kind === 'comment') {
    const dk = Math.random() < 0.5 ? 'spill' : 'mud';
    const p = randomFloorPoint({ x: S.x, z: S.z }, 4, 14); if (!p) return;
    const label = name + (dk === 'spill' ? ' كبّ عصير! 🧃' : ' دخل بجزمة طين! 🥾');
    store.drop(p.x, p.z, KINDS[dk].color, label, () => { spawnDirt(dk, p.x, p.z, KINDS[dk].size[1] * 1.1); store.puff(p.x, p.z, KINDS[dk].color, 12); });
    toast('💬 ' + label);
  } else if (kind === 'like') {
    for (let i = 0; i < 3; i++) { const p = randomFloorPoint({ x: S.x, z: S.z }, 3, 12); if (p) store.drop(p.x, p.z, '#d9a55b', i ? null : name + ' رمى بسكويت 🍪', () => spawnDirt('crumbs', p.x, p.z)); }
    toast('❤️ ' + name + ' سوّى لايكات — فتات بالأرض!');
  } else if (kind === 'gift') {
    S.turboUntil = Math.max(S.turboUntil, S.t) + 10; S.battery = Math.min(100, S.battery + 10);
    toast('🎁 ' + name + ' أرسل هدية — تيربو 10 ثواني + شحن!', 3000);
  } else if (kind === 'bigGift') {
    let n = 0;
    for (let i = S.dirt.length - 1; i >= 0; i--) { const d = S.dirt[i]; if (Math.hypot(d.x - S.x, d.z - S.z) < 6) { store.puff(d.x, d.z, KINDS[d.kind].color, 6); store.dirt.remove(d.h); d.hp = 0; S.dirt.splice(i, 1); S.score += KINDS[d.kind].pts; S.cleaned++; n++; } }
    store.bump(0.25);
    toast('🦁 ' + name + ' أرسل هدية كبيرة — شفط عملاق نظّف ' + n + ' بقعة!', 3500);
  }
}

// -------------------------------------------------------------- الأحداث
addEventListener('keydown', (e) => {
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
  keys.add(e.code);
  if (e.code === 'KeyC' && store) { const m = ['chase', 'top', 'overview']; const i = m.indexOf(store.getCameraMode()); setCam(m[(i + 1) % 3]); }
  if (phase === 'play') {
    if (e.code === 'Digit1') viewerAction('comment'); if (e.code === 'Digit2') viewerAction('like');
    if (e.code === 'Digit3') viewerAction('gift'); if (e.code === 'Digit4') viewerAction('bigGift');
  }
});
addEventListener('keyup', (e) => keys.delete(e.code));
addEventListener('blur', () => keys.clear());
function setCam(m) {
  store.setCameraMode(m);
  document.querySelectorAll('[data-cam]').forEach(b => b.classList.toggle('on', b.dataset.cam === m));
}
document.querySelectorAll('[data-cam]').forEach(b => b.onclick = () => store && setCam(b.dataset.cam));
document.querySelectorAll('[data-act]').forEach(b => b.onclick = () => viewerAction(b.dataset.act));
document.querySelectorAll('.agp-pill-group').forEach(gp => gp.addEventListener('click', (e) => {
  const b = e.target.closest('button'); if (!b) return;
  gp.querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b));
  const v = b.dataset.v; settings[gp.dataset.key] = gp.dataset.key === 'duration' ? +v : v;
}));
$('startBtn').onclick = startGame;
$('againBtn').onclick = startGame;
$('menuBtn').onclick = () => { $('end').hidden = true; $('hud').hidden = true; $('menu').hidden = false; phase = 'menu'; };

// عصا التحكم باللمس
(() => {
  const pad = $('joy'), knob = $('knob'); let id = null, cx = 0, cy = 0;
  const R = 50;
  pad.addEventListener('pointerdown', (e) => { id = e.pointerId; pad.setPointerCapture(id); const r = pad.getBoundingClientRect(); cx = r.left + r.width / 2; cy = r.top + r.height / 2; move(e); });
  pad.addEventListener('pointermove', (e) => { if (e.pointerId === id) move(e); });
  const end = (e) => { if (e.pointerId !== id) return; id = null; joy.x = joy.y = 0; knob.style.transform = ''; };
  pad.addEventListener('pointerup', end); pad.addEventListener('pointercancel', end);
  function move(e) {
    let dx = e.clientX - cx, dy = e.clientY - cy; const d = Math.hypot(dx, dy); if (d > R) { dx *= R / d; dy *= R / d; }
    joy.x = dx / R; joy.y = dy / R; knob.style.transform = `translate(${dx}px,${dy}px)`;
  }
})();

// خلفية الشاشة الرئيسية: المحل يتعرض من فوق قبل البداية
try {
  Object.assign(S, { x: DOCK.x, z: DOCK.z - 1.6, yaw: Math.PI });
  store = mountStore($('stage'), { accent: getComputedStyle(document.body).getPropertyValue('--agp-accent').trim(), onTick: tick });
  store.setCameraMode('overview'); store.snapCamera();
  window.__robo = { S, get store() { return store; }, viewerAction, startGame, keys };
} catch (err) {
  console.error(err);
  $('fail').hidden = false;
}
