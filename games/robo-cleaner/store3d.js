// روبوت التنظيف — المشهد ثلاثي الأبعاد (سوبر ماركت كبير + الروبوت + طبقة الوساخة).
// هذا الملف «عرض» فقط: يبني المحل ويرسمه ويعطي اللعبة واجهة صغيرة.
// منطق اللعب (الحركة، التصادم، عدّ الوساخة، الهدايا) في robo-game.js.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

const FONT = '"IBM Plex Sans Arabic", "Cairo", sans-serif';
export const HX = 36, HZ = 24;               // المحل: x من -36 لـ36، z من -24 لـ24 (72×48 متر)
export const START = { x: 20, z: 20 };       // الروبوت يبدأ عند المدخل
const START_YAW = Math.PI;
const WH = 3.2;                              // ارتفاع الجدران (منخفض عشان الكاميرا العلوية تشوف فوقه)

function rng(seed) {
  let s = seed >>> 0;
  return () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

// [الاسم، اللون، نوع العبوة]
const CATS = [
  ['مشروبات غازية', '#d62828', 'can'], ['ألبان وأجبان', '#2a9df4', 'box'], ['مخبوزات', '#c98a3c', 'box'],
  ['معلبات', '#e76f51', 'can'], ['حلويات وسناك', '#f4a261', 'box'], ['منظفات', '#2a9d8f', 'bottle'],
  ['عناية شخصية', '#9b5de5', 'bottle'], ['أرز وبهارات', '#b5651d', 'box'], ['قهوة وشاي', '#6f4518', 'box'],
  ['حبوب الإفطار', '#f9c74f', 'box'], ['مياه وعصائر', '#48cae4', 'bottle'], ['مستلزمات أطفال', '#ff8fab', 'box'],
  ['زيوت وصلصات', '#90be6d', 'bottle'], ['مجمدات', '#4d96ff', 'box'], ['أدوات منزلية', '#8d99ae', 'box'],
  ['معكرونة', '#e9c46a', 'box'],
];
const BRANDS = ['نخلة', 'ربيع', 'لذيذ', 'صفاء', 'ندى', 'واحة', 'سنبلة', 'بريق', 'نقاء', 'زهرة', 'دانة', 'غيمة', 'ZESTY', 'MILKO', 'SUNNA', 'KRISP', 'NOORA', 'BLISS', 'VITA', 'GOLDY'];

// ---------------------------------------------------------------- المخطط
export function buildLayout() {
  const colliders = []; // {x0,x1,z0,z1}
  const box = (cx, cz, hx, hz) => colliders.push({ x0: cx - hx, x1: cx + hx, z0: cz - hz, z1: cz + hz });
  const shelves = [];
  for (let i = 0; i < 6; i++) shelves.push({ x: -28.6 + i * 4.6 });
  for (let i = 0; i < 6; i++) shelves.push({ x: 5.6 + i * 4.6 });
  shelves.forEach((s, i) => { s.z0 = -14.5; s.z1 = 4.5; s.cat = CATS[i % CATS.length]; box(s.x, -5, 0.65, 9.5); });
  const wallShelf = { x: HX - 1.4, z0: -17, z1: 5.5 }; colliders.push({ x0: HX - 2, x1: HX, z0: -17, z1: 5.5 });
  const fridges = { z: -HZ + 0.8, x0: -HX + 4, x1: HX - 4 }; box(0, -HZ + 0.8, HX - 4, 0.8);
  const counters = []; for (let i = 0; i < 7; i++) { const c = { x: -27 + i * 5.4, z: 14 }; counters.push(c); box(c.x, c.z, 0.55, 2.1); }
  const bins = []; for (let i = 0; i < 5; i++) { const b = { x: -HX + 3.4, z: -13 + i * 4.6 }; bins.push(b); box(b.x, b.z, 1.25, 1.25); }
  const pillars = [[0, -11.8], [0, -1.7], [-20.4, 9], [0, 9], [20.4, 9], [-20.4, -18.5], [20.4, -18.5], [-20.4, 19.5], [0, 19.5]];
  pillars.forEach(([x, z]) => box(x, z, 0.4, 0.4));
  const carts = [[8.5, 21.4, 0], [8.95, 21.4, 0], [9.4, 21.4, 0], [9.85, 21.4, 0], [-17.1, -2, 0.3], [21.7, 0.8, -0.4], [-25.5, 8.2, 1.2], [28, -18.3, 2]];
  colliders.push({ x0: 8.1, x1: 10.25, z0: 20.8, z1: 22.0 });
  carts.slice(4).forEach(([x, z, r]) => { const c = Math.abs(Math.cos(r)), s = Math.abs(Math.sin(r)); box(x, z, 0.35 * c + 0.55 * s, 0.55 * c + 0.35 * s); });
  const signs = [[-3.4, 8], [3.4, -18.5], [25.5, 10], [-10.2, 18.8]];
  signs.forEach(([x, z]) => box(x, z, 0.3, 0.3));
  return { colliders, shelves, wallShelf, fridges, counters, bins, pillars, carts, signs };
}

// ---------------------------------------------------------------- خامات مرسومة
function cvs(w, h, draw) { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); return c; }
function tex(c, rep) {
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  if (rep) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rep[0], rep[1]); }
  return t;
}
function floorTex() {
  const R = rng(7);
  return cvs(512, 512, (g, w, h) => {
    g.fillStyle = '#e9e6df'; g.fillRect(0, 0, w, h);
    for (let ty = 0; ty < 2; ty++) for (let tx = 0; tx < 2; tx++) {
      const sh = 232 + Math.floor(R() * 10);
      g.fillStyle = `rgb(${sh},${sh - 2},${sh - 7})`; g.fillRect(tx * 256 + 3, ty * 256 + 3, 250, 250);
      for (let k = 0; k < 200; k++) { g.fillStyle = `rgba(${R() < .5 ? '120,110,100' : '255,255,255'},${0.04 + R() * 0.06})`; g.fillRect(tx * 256 + R() * 256, ty * 256 + R() * 256, 2 + R() * 3, 2 + R() * 3); }
    }
    g.fillStyle = '#c4beb2'; g.fillRect(0, 0, w, 3); g.fillRect(0, 254, w, 4); g.fillRect(0, 0, 3, h); g.fillRect(254, 0, 4, h);
  });
}
// لون الوساخة البنية (يتكرر على الأرضية، والقناع يحدد وين موجودة)
function grimeTex() {
  const R = rng(11);
  return cvs(512, 512, (g, w, h) => {
    g.fillStyle = '#6b4a2c'; g.fillRect(0, 0, w, h);
    const blot = (x, y, r, c) => { for (const dx of [-w, 0, w]) for (const dy of [-h, 0, h]) { const gr = g.createRadialGradient(x + dx, y + dy, 0, x + dx, y + dy, r); gr.addColorStop(0, c); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.fillRect(x + dx - r, y + dy - r, r * 2, r * 2); } };
    for (let i = 0; i < 70; i++) blot(R() * w, R() * h, 40 + R() * 120, R() < .5 ? 'rgba(70,45,24,.22)' : 'rgba(135,98,60,.2)');
    for (let i = 0; i < 2500; i++) { g.fillStyle = `rgba(${R() < .5 ? '40,25,12' : '150,112,70'},${0.15 + R() * 0.35})`; g.fillRect(R() * w, R() * h, 1 + R() * 3, 1 + R() * 3); }
    g.strokeStyle = 'rgba(45,28,14,.18)'; g.lineWidth = 2;
    for (let i = 0; i < 10; i++) { g.beginPath(); let x = R() * w, y = R() * h; g.moveTo(x, y); for (let k = 0; k < 5; k++) { x += (R() - .5) * 80; y += (R() - .5) * 80; g.lineTo(x, y); } g.stroke(); }
  });
}
function priceTex() {
  return cvs(256, 32, (g) => {
    g.fillStyle = '#f7f7f7'; g.fillRect(0, 0, 256, 32);
    g.fillStyle = '#e8e8e8'; g.fillRect(0, 26, 256, 6);
    [[8, '#ffffff', '#d62828'], [136, '#ffd60a', '#111']].forEach(([x, bg, fg]) => {
      g.fillStyle = bg; g.fillRect(x, 3, 52, 22); g.strokeStyle = '#bbb'; g.lineWidth = 1; g.strokeRect(x + .5, 3.5, 51, 21);
      g.fillStyle = fg; g.font = '700 15px Arial'; g.textAlign = 'center'; g.fillText(x < 100 ? '9.95' : '4.50', x + 26, 20);
    });
  });
}
function fridgeTex() {
  const R = rng(3), cols = ['#ffffff', '#ffd54f', '#e57373', '#81d4fa', '#aed581', '#ffb74d', '#ce93d8'];
  return cvs(256, 256, (g) => {
    g.fillStyle = '#d6ecff'; g.fillRect(0, 0, 256, 256);
    for (let r = 0; r < 4; r++) {
      const y = 20 + r * 60; g.fillStyle = '#9fb9cc'; g.fillRect(0, y + 44, 256, 5);
      for (let x = 4; x < 252;) { const bw = 10 + R() * 14; const c = cols[Math.floor(R() * cols.length)]; const hh = 22 + R() * 18; g.fillStyle = c; g.fillRect(x, y + 44 - hh, bw, hh); g.fillStyle = 'rgba(255,255,255,.5)'; g.fillRect(x + 2, y + 44 - hh + 2, 2, hh - 4); x += bw + 3; }
    }
    g.fillStyle = 'rgba(255,255,255,.3)'; g.fillRect(0, 0, 256, 256);
    g.fillStyle = '#7d8a96'; g.fillRect(0, 0, 6, 256); g.fillRect(250, 0, 6, 256);
  });
}
// أطلس تغليف المنتجات: 8×8 تصاميم (4 لكل قسم). نوعين: علب كرتون، وملصقات قوارير/علب معدن.
const AT = 8, CELL = 192;
function drawAtlas(kind) {
  return cvs(AT * CELL, AT * CELL, (g) => {
    for (let i = 0; i < AT * AT; i++) {
      const R = rng(i * 31 + (kind === 'box' ? 1 : 7));
      const cat = CATS[Math.floor(i / 4) % CATS.length], x = (i % AT) * CELL, y = Math.floor(i / AT) * CELL, S = CELL;
      const base = new THREE.Color(cat[1]).offsetHSL((R() - .5) * .14, (R() - .5) * .2, (R() - .5) * .25);
      const baseS = '#' + base.getHexString(), dark = '#' + base.clone().offsetHSL(0, 0, -.18).getHexString(), light = '#' + base.clone().offsetHSL(0, 0, .22).getHexString();
      const brand = BRANDS[Math.floor(R() * BRANDS.length)], acc = ['#ffffff', '#ffd60a', '#111111', '#e63946'][Math.floor(R() * 4)];
      g.save(); g.beginPath(); g.rect(x, y, S, S); g.clip();
      g.direction = 'rtl'; g.textAlign = 'center'; g.textBaseline = 'middle';
      const noise = (a) => { for (let k = 0; k < 140; k++) { g.fillStyle = `rgba(${R() < .5 ? '0,0,0' : '255,255,255'},${a * R()})`; g.fillRect(x + R() * S, y + R() * S, 1 + R() * 2, 1 + R() * 2); } };
      const lines = (lx, ly, lw, n, col) => { g.fillStyle = col; for (let k = 0; k < n; k++) g.fillRect(lx, ly + k * S * .028, lw * (0.55 + R() * 0.45), S * .012); };
      const barcode = (bx, by, bw, bh) => { g.fillStyle = '#fff'; g.fillRect(bx, by, bw, bh); g.fillStyle = '#111'; for (let k = 2; k < bw - 2;) { const t = 1 + Math.floor(R() * 2.5); g.fillRect(bx + k, by + 2, t, bh - 4); k += t + 1 + Math.floor(R() * 2); } };
      const photo = (cx, cy, r) => {   // صورة منتج: صحن/فاكهة بتظليل كروي
        const t = (i + Math.floor(R() * 3)) % 4;
        if (t === 0) { const pg = g.createRadialGradient(cx - r * .2, cy - r * .3, r * .1, cx, cy, r); pg.addColorStop(0, '#ffffff'); pg.addColorStop(1, '#d9d4c8'); g.fillStyle = pg; g.beginPath(); g.ellipse(cx, cy, r, r * .62, 0, 0, 7); g.fill();
          for (let k = 0; k < 14; k++) { const fx = cx + (R() - .5) * r * 1.2, fy = cy + (R() - .5) * r * .6; const fg = g.createRadialGradient(fx - 2, fy - 2, 1, fx, fy, r * .16); fg.addColorStop(0, '#ffe6a8'); fg.addColorStop(1, '#c98a2e'); g.fillStyle = fg; g.beginPath(); g.arc(fx, fy, r * .14, 0, 7); g.fill(); } }
        else { const fc = [['#ff8a7a', '#b3261e'], ['#ffd36e', '#e07b00'], ['#c9f07a', '#4c8b1a'], ['#f7a8d0', '#9c2766']][t];
          for (let k = 0; k < 3; k++) { const fx = cx + (k - 1) * r * .55, fy = cy + (k === 1 ? -r * .12 : r * .08), fr = r * (k === 1 ? .48 : .4); const fg = g.createRadialGradient(fx - fr * .35, fy - fr * .4, fr * .08, fx, fy, fr); fg.addColorStop(0, fc[0]); fg.addColorStop(1, fc[1]); g.fillStyle = fg; g.beginPath(); g.arc(fx, fy, fr, 0, 7); g.fill(); g.fillStyle = 'rgba(255,255,255,.5)'; g.beginPath(); g.ellipse(fx - fr * .35, fy - fr * .4, fr * .18, fr * .1, -.6, 0, 7); g.fill(); }
          g.fillStyle = '#3f7d2a'; g.beginPath(); g.ellipse(cx + r * .1, cy - r * .62, r * .22, r * .09, -.5, 0, 7); g.fill(); }
      };
      if (kind === 'box') {
        // علبة كرتون: خلفية متدرجة + شريط الماركة + صورة المنتج + معلومات وباركود
        const gr = g.createLinearGradient(x, y, x, y + S); gr.addColorStop(0, light); gr.addColorStop(.6, baseS); gr.addColorStop(1, dark);
        g.fillStyle = gr; g.fillRect(x, y, S, S);
        const sw = g.createRadialGradient(x + S * .5, y + S * .55, S * .05, x + S * .5, y + S * .55, S * .7); sw.addColorStop(0, 'rgba(255,255,255,.28)'); sw.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = sw; g.fillRect(x, y, S, S);
        g.fillStyle = dark; g.fillRect(x, y, 8, S);
        // شريط الماركة المائل
        g.save(); g.translate(x + S / 2, y + S * .2); g.rotate(-0.06);
        g.fillStyle = acc === '#ffffff' ? '#fdfbf6' : acc; g.beginPath(); g.roundRect(-S * .46, -S * .11, S * .92, S * .22, S * .05); g.fill();
        g.strokeStyle = 'rgba(0,0,0,.15)'; g.lineWidth = 2; g.stroke();
        g.fillStyle = acc === '#ffffff' || acc === '#ffd60a' ? dark : '#fff'; g.font = `900 ${S * .15}px ${FONT}`; g.fillText(brand, 0, S * .01, S * .82);
        g.restore();
        photo(x + S * .5, y + S * .56, S * .26);
        g.fillStyle = '#e63946'; g.beginPath(); g.arc(x + S * .83, y + S * .42, S * .085, 0, 7); g.fill();
        g.fillStyle = '#fff'; g.font = `800 ${S * .055}px ${FONT}`; g.fillText('جديد', x + S * .83, y + S * .425, S * .14);
        g.fillStyle = 'rgba(255,255,255,.94)'; g.beginPath(); g.roundRect(x + S * .08, y + S * .8, S * .58, S * .13, S * .04); g.fill();
        g.fillStyle = '#2b2b2b'; g.font = `700 ${S * .075}px ${FONT}`; g.fillText(cat[0], x + S * .37, y + S * .868, S * .52);
        barcode(x + S * .7, y + S * .8, S * .22, S * .13);
        noise(0.06);
        const sh = g.createLinearGradient(x, y, x + S, y); sh.addColorStop(0, 'rgba(0,0,0,.12)'); sh.addColorStop(.12, 'rgba(0,0,0,0)'); sh.addColorStop(.85, 'rgba(255,255,255,0)'); sh.addColorStop(.92, 'rgba(255,255,255,.16)'); sh.addColorStop(1, 'rgba(0,0,0,.1)');
        g.fillStyle = sh; g.fillRect(x, y, S, S);
      } else {
        // u حول القارورة، v من تحت لفوق (أعلى القماشة = فوق): غطاء محزّز، سائل، ملصق ملفوف
        const liq = [['#eaf6ff', '#b8d8ee'], ['#ffd27a', '#e08a12'], ['#fdfcf7', '#e7e1d2'], ['#5a2a14', '#2a1208'], ['#9be27a', '#3f9a2a'], ['#ff8fa8', '#c2264a']][Math.floor(R() * 6)];
        const lg = g.createLinearGradient(x, y + S * .1, x, y + S); lg.addColorStop(0, liq[0]); lg.addColorStop(1, liq[1]);
        g.fillStyle = lg; g.fillRect(x, y, S, S);
        const cg = g.createLinearGradient(x, y, x, y + S * .12); cg.addColorStop(0, dark); cg.addColorStop(1, baseS); g.fillStyle = cg; g.fillRect(x, y, S, S * .12);
        g.fillStyle = 'rgba(0,0,0,.25)'; for (let k = 0; k < S; k += 5) g.fillRect(x + k, y, 2, S * .1);
        // الملصق
        const L0 = y + S * .42, LH = S * .42;
        const lb = g.createLinearGradient(x, L0, x, L0 + LH); lb.addColorStop(0, light); lb.addColorStop(1, baseS); g.fillStyle = lb; g.fillRect(x, L0, S, LH);
        g.fillStyle = 'rgba(255,255,255,.92)'; g.fillRect(x, L0 + LH * .22, S, LH * .5);
        g.fillStyle = dark; g.fillRect(x, L0, S, LH * .06); g.fillRect(x, L0 + LH * .94, S, LH * .06);
        g.fillStyle = dark; g.font = `900 ${S * .12}px ${FONT}`;
        g.fillText(brand, x + S * .25, L0 + LH * .47, S * .44); g.fillText(brand, x + S * .75, L0 + LH * .47, S * .44);
        g.save(); g.beginPath(); g.rect(x, L0, S, LH); g.clip(); photo(x + S * .5, L0 + LH * .5, LH * .22); g.restore();
        lines(x + S * .06, L0 + LH * .74, S * .3, 3, 'rgba(0,0,0,.35)'); lines(x + S * .56, L0 + LH * .74, S * .3, 3, 'rgba(0,0,0,.35)');
        barcode(x + S * .42, L0 + LH * .74, S * .14, LH * .18);
        // لمعة البلاستيك/الزجاج
        const hl = g.createLinearGradient(x, y, x + S, y);
        for (const [o, a] of [[0, 0], [.08, .0], [.12, .35], [.16, 0], [.6, 0], [.63, .18], [.66, 0], [1, 0]]) hl.addColorStop(o, `rgba(255,255,255,${a})`);
        g.fillStyle = hl; g.fillRect(x, y + S * .12, S, S * .88);
      }
      g.restore();
    }
  });
}
function atlasMat(map, extra = {}) {
  const m = new THREE.MeshStandardMaterial({ map, roughness: 0.45, ...extra });
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 aAtlas;')
      .replace('#include <uv_vertex>', '#include <uv_vertex>\n#ifdef USE_MAP\nvMapUv = aAtlas + (0.006 + vMapUv * 0.988) * 0.125;\n#endif');
  };
  return m;
}
function labelCanvas(text, bg, fg = '#fff', w = 512, h = 128, size = 62) {
  return cvs(w, h, (g) => {
    g.fillStyle = bg; g.beginPath(); g.roundRect(4, 4, w - 8, h - 8, 26); g.fill();
    g.strokeStyle = 'rgba(255,255,255,.85)'; g.lineWidth = 5; g.stroke();
    g.direction = 'rtl'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = fg;
    g.font = `700 ${size}px ${FONT}`; g.fillText(text, w / 2, h / 2 + 4, w - 40);
  });
}

// ---------------------------------------------------------------- التركيب
function detectTier() {
  let gpu = '';
  try { const c = document.createElement('canvas'), gl = c.getContext('webgl2') || c.getContext('webgl'), ext = gl.getExtension('WEBGL_debug_renderer_info');
    gpu = ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER); const lose = gl.getExtension('WEBGL_lose_context'); if (lose) lose.loseContext(); } catch (e) {}
  const mobile = /Android|iPhone|iPad|Mobile/i.test(navigator.userAgent) || matchMedia('(pointer: coarse)').matches;
  const ipad = /iPad/i.test(navigator.userAgent) || (/Macintosh/i.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
  let tier = 3;                                                      // 0 ضعيف جداً … 4 فائق
  if (/swiftshader|llvmpipe|software|basic render/i.test(gpu)) tier = 0;
  else if (ipad) tier = 3;                                           // الآيباد قوي: جودة عالية مع تنعيم وظلال ناعمة
  else if (mobile) tier = /Apple GPU|Adreno \(TM\) (7[3-9]|[89])|Mali-G7[1-9]|Immortalis/i.test(gpu) ? 2 : 1;
  else if (/RTX|GTX 1[06-9]|Radeon RX|Radeon Pro|Apple M[1-9]|Arc /i.test(gpu)) tier = 4;
  else if (/Intel/i.test(gpu) && !/Iris|Xe/i.test(gpu)) tier = 1;
  if (ipad) return { tier, gpu };
  if ((navigator.deviceMemory || 8) <= 2 || (navigator.hardwareConcurrency || 8) <= 2) tier = Math.min(tier, 0);
  else if ((navigator.deviceMemory || 8) <= 4 || (navigator.hardwareConcurrency || 8) <= 4) tier = Math.min(tier, 1);
  return { tier, gpu };
}

export function mountStore(el, opts = {}) {
  const accent = new THREE.Color(opts.accent || '#2ee6c5');
  const L = buildLayout();
  const W = () => el.clientWidth || innerWidth, H = () => el.clientHeight || innerHeight;
  // نكشف قوة الجهاز قبل إنشاء الرسّام: التنعيم (antialias) ما ينطفي بعدين، فنشغله بس للأجهزة القوية
  const detected = detectTier();
  try { const saved = localStorage.getItem('robo-cleaner-quality'); if (saved !== null && saved !== 'auto') detected.manual = +saved; } catch (e) {}
  const startTier = detected.manual !== undefined ? detected.manual : detected.tier;
  const r = new THREE.WebGLRenderer({ antialias: startTier >= 3, powerPreference: 'high-performance' });
  r.setSize(W(), H(), false);
  r.outputColorSpace = THREE.SRGBColorSpace; r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 1.0;
  r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFSoftShadowMap;
  Object.assign(r.domElement.style, { width: '100%', height: '100%', display: 'block' });
  el.appendChild(r.domElement);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0xc9ccd1);
  scene.fog = new THREE.Fog(0xc9ccd1, 45, 130);
  const pmrem = new THREE.PMREMGenerator(r);
  const envRT = pmrem.fromScene(new RoomEnvironment(r), 0.04); scene.environment = envRT.texture; pmrem.dispose();
  const cam = new THREE.PerspectiveCamera(62, W() / H(), 0.05, 300);

  scene.add(new THREE.HemisphereLight(0xfff8ee, 0x8a8478, 0.55));
  const sun = new THREE.DirectionalLight(0xfff4e2, 1.6);
  sun.castShadow = true; sun.shadow.mapSize.set(1024, 1024); sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.02;
  Object.assign(sun.shadow.camera, { left: -16, right: 16, top: 16, bottom: -16, near: 1, far: 60 });
  scene.add(sun, sun.target);

  // الأرضية النظيفة (لامعة) + طبقة الوساخة فوقها
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(HX * 2, HZ * 2),
    new THREE.MeshStandardMaterial({ map: tex(floorTex(), [HX, HZ]), roughness: 0.18, metalness: 0.0, envMapIntensity: 0.7 }));
  floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; scene.add(floor);

  // قناع الوساخة: R = موجود/لا (smoothstep بالشيدر يخلي حواف المسح ناعمة ومدوّرة)، G = سماكة الطبقة (كل هدية تزيد طبقة أغمق)
  const RES = opts.dirtRes || 10, GW = HX * 2 * RES, GH = HZ * 2 * RES;
  const maskData = new Uint8Array(GW * GH * 2);
  const mask = new THREE.DataTexture(maskData, GW, GH, THREE.RGFormat, THREE.UnsignedByteType);
  mask.magFilter = mask.minFilter = THREE.LinearFilter; mask.generateMipmaps = false; mask.needsUpdate = true;
  const grime = tex(grimeTex(), [HX / 4, HZ / 4]);
  const dirtMat = new THREE.MeshStandardMaterial({ map: grime, alphaMap: mask, transparent: true, depthWrite: false, roughness: 1, envMapIntensity: 0.2 });
  dirtMat.onBeforeCompile = (s) => { s.fragmentShader = s.fragmentShader.replace('#include <alphamap_fragment>', '#ifdef USE_ALPHAMAP\n vec2 dm = texture2D( alphaMap, vAlphaMapUv ).rg;\n diffuseColor.a *= smoothstep( 0.2, 0.8, dm.r ) * 0.94;\n diffuseColor.rgb *= ( 1.0 - 0.8 * sqrt( dm.g ) ) * vec3( 1.0, 0.92, 0.85 ) + vec3( 0.0, 0.08, 0.15 ) * ( 1.0 - dm.g );\n#endif'); };
  const dirtPlane = new THREE.Mesh(new THREE.PlaneGeometry(HX * 2, HZ * 2), dirtMat);
  dirtPlane.rotation.x = -Math.PI / 2; dirtPlane.position.y = 0.01; dirtPlane.receiveShadow = true; dirtPlane.renderOrder = 1; scene.add(dirtPlane);

  // الجدران
  const wallMat = new THREE.MeshStandardMaterial({ color: 0xf1ede4, roughness: 0.9 });
  // خط الجدار: تدرّج ناعم من ألوان هوية ألعاب أيمن (تنقرى من صورة الشعار، ولين تتحمّل ألوان ناعمة مؤقتة)
  let brand = ['#a8e6dc', '#c7bdf3', '#f6c1d6'];
  const gradCanvas = (cols) => cvs(512, 4, (g, w, h) => { const seq = cols.concat(cols.slice(0, -1).reverse()), gr = g.createLinearGradient(0, 0, w, 0); seq.forEach((c, i) => gr.addColorStop(i / (seq.length - 1), c)); g.fillStyle = gr; g.fillRect(0, 0, w, h); });
  const stripeTex = tex(gradCanvas(brand)); stripeTex.wrapS = THREE.RepeatWrapping;
  const stripeMat = new THREE.MeshStandardMaterial({ map: stripeTex, roughness: 0.6 });
  stripeMat.onBeforeCompile = (sh) => { sh.vertexShader = sh.vertexShader.replace('#include <uv_vertex>', `#include <uv_vertex>
    #ifdef USE_MAP
    { vec4 wpS = modelMatrix * vec4( position, 1.0 ); vMapUv = vec2( ( wpS.x + wpS.z ) / 30.0, 0.5 ); }
    #endif`); };
  const addWall = (cx, cz, sx, sz) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(sx, WH, sz), wallMat); m.position.set(cx, WH / 2, cz); m.receiveShadow = true; scene.add(m);
    const s = new THREE.Mesh(new THREE.BoxGeometry(sx + 0.02, 0.3, sz + 0.02), stripeMat); s.position.set(cx, 1.0, cz); scene.add(s);
  };
  // نعلات (وزرة) داكنة أسفل الجدران
  const skirtMat = new THREE.MeshStandardMaterial({ color: 0x4a4f57, roughness: 0.5 });
  // جدار فيه نوافذ زجاجية: wins = [[من، لين]] على طول الجدار. along = 'x' (الجدار الأمامي/الخلفي) أو 'z' (اليمين/اليسار)
  // inward: اتجاه داخل المحل (+1/-1) على المحور الثاني
  const SILL = 0.75, HEAD = 2.65, panes = [], mull = [];
  const frameMat = new THREE.MeshStandardMaterial({ color: 0x3b4048, roughness: 0.35, metalness: 0.7 });
  const winGlass = new THREE.MeshPhysicalMaterial({ color: 0xd8ecff, transparent: true, opacity: 0.16, roughness: 0.04, metalness: 0.1, envMapIntensity: 1.6, depthWrite: false, side: THREE.DoubleSide });
  const wallRun = (along, c, inward, a0, a1, wins) => {
    const box = (p0, p1, y0, y1, mat, thick = 0.4, off = 0) => {
      const len = p1 - p0, mid = (p0 + p1) / 2, h = y1 - y0;
      const m = new THREE.Mesh(new THREE.BoxGeometry(along === 'x' ? len : thick, h, along === 'x' ? thick : len), mat);
      m.position.set(along === 'x' ? mid : c + off, y0 + h / 2, along === 'x' ? c + off : mid); m.receiveShadow = true; scene.add(m); return m;
    };
    const solid = (p0, p1) => { if (p1 - p0 < 0.01) return; box(p0, p1, 0, WH, wallMat); box(p0, p1, 0.85, 1.15, stripeMat, 0.42); box(p0, p1, 0, 0.12, skirtMat, 0.44); };
    let cur = a0;
    for (const [w0, w1] of wins) {
      solid(cur, w0);
      box(w0, w1, 0, SILL, wallMat); box(w0, w1, 0, 0.12, skirtMat, 0.44); box(w0, w1, HEAD, WH, wallMat);
      box(w0, w1, SILL - 0.03, SILL + 0.02, new THREE.MeshStandardMaterial({ color: 0xe8e4dc, roughness: 0.4 }), 0.52, inward * 0.05);
      const g = box(w0, w1, SILL, HEAD, winGlass, 0.03); g.receiveShadow = false; g.renderOrder = 5;
      const n = Math.max(1, Math.round((w1 - w0) / 1.8));
      for (let k = 0; k <= n; k++) mull.push({ along, c, p: w0 + (w1 - w0) * k / n, v: true });
      mull.push({ along, c, p0: w0, p1: w1, y: SILL }, { along, c, p0: w0, p1: w1, y: HEAD }, { along, c, p0: w0, p1: w1, y: 1.85 });
      panes.push({ along, c: c - inward * 0.2 + inward * 0.2, face: c + inward * 0.2, inward, w0, w1, n });
      cur = w1;
    }
    solid(cur, a1);
  };
  addWall(0, -HZ - 0.2, HX * 2 + 0.8, 0.4);                                                           // الخلفي (الثلاجات)
  wallRun('z', -HX - 0.2, 1, -HZ, HZ, [[-22, -15], [-12.5, -5.5], [-3, 3.5], [6, 11.5]]);              // اليسار: نوافذ (الشعار عند z=17)
  wallRun('z', HX + 0.2, -1, -HZ, HZ, [[7, 12], [16.2, 22.5]]);                                          // اليمين: بعد رف الجدار
  wallRun('x', HZ + 0.2, -1, -HX - 0.4, 13, [[-34, -15], [-9, 10]]);                                    // الأمامي: الشعار عند x=-12
  addWall(31.7, HZ + 0.2, 9.4, 0.4);
  const glass = new THREE.Mesh(new THREE.BoxGeometry(14, WH, 0.1), winGlass);
  glass.position.set(20, WH / 2, HZ + 0.2); glass.renderOrder = 5; scene.add(glass);
  for (let k = 0; k <= 4; k++) mull.push({ along: 'x', c: HZ + 0.2, p: 13 + k * 3.5, v: true, y0: 0, y1: WH });
  mull.push({ along: 'x', c: HZ + 0.2, p0: 13, p1: 27, y: 2.55 });
  { const mm = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), frameMat, mull.length), M4 = new THREE.Matrix4(), V = new THREE.Vector3(), S3 = new THREE.Vector3(), Q0 = new THREE.Quaternion();
    mull.forEach((f, i) => {
      if (f.v) { const y0 = f.y0 ?? SILL, y1 = f.y1 ?? HEAD; V.set(f.along === 'x' ? f.p : f.c, (y0 + y1) / 2, f.along === 'x' ? f.c : f.p); S3.set(f.along === 'x' ? 0.08 : 0.14, y1 - y0, f.along === 'x' ? 0.14 : 0.08); }
      else { V.set(f.along === 'x' ? (f.p0 + f.p1) / 2 : f.c, f.y, f.along === 'x' ? f.c : (f.p0 + f.p1) / 2); S3.set(f.along === 'x' ? f.p1 - f.p0 : 0.14, 0.07, f.along === 'x' ? 0.14 : f.p1 - f.p0); }
      M4.compose(V, Q0, S3); mm.setMatrixAt(i, M4);
    });
    mm.castShadow = true; scene.add(mm); }
  // عتبة المدخل
  { const m = new THREE.Mesh(new THREE.BoxGeometry(14, 0.12, 0.44), skirtMat); m.position.set(20, 0.06, HZ + 0.2); scene.add(m); }

  // ---------------------------------------------------------------- الخارج: سماء، شوارع، مباني، شجر، سيارات
  // اتجاه أشعة الشمس (من فوق يسار-قدّام المحل لداخله): تدخل من النوافذ اليسار والأمامية
  const SUN_D = new THREE.Vector3(0.62, -0.58, -0.53).normalize();
  scene.background = (() => {
    const t = new THREE.CanvasTexture(cvs(1024, 512, (g, w, h) => {
      const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, '#3f7fd0'); gr.addColorStop(0.32, '#7fb0e6'); gr.addColorStop(0.49, '#e3edf5'); gr.addColorStop(0.5, '#d9e0e6'); gr.addColorStop(1, '#9aa3ab');
      g.fillStyle = gr; g.fillRect(0, 0, w, h);
      const sd = SUN_D.clone().negate(), u = Math.atan2(sd.z, sd.x) / (2 * Math.PI) + 0.5, vv = Math.asin(sd.y) / Math.PI + 0.5;
      const sx = u * w, sy = (1 - vv) * h, glow = g.createRadialGradient(sx, sy, 0, sx, sy, 160);
      glow.addColorStop(0, 'rgba(255,255,240,1)'); glow.addColorStop(0.06, 'rgba(255,250,220,.95)'); glow.addColorStop(0.25, 'rgba(255,236,190,.35)'); glow.addColorStop(1, 'rgba(255,230,180,0)');
      g.fillStyle = glow; g.fillRect(0, 0, w, h);
      const R = rng(5); for (let i = 0; i < 26; i++) { const cx = R() * w, cy = h * (0.12 + R() * 0.3), rw = 60 + R() * 140; for (let k = 0; k < 6; k++) { const c = g.createRadialGradient(cx + k * rw * 0.2, cy + (R() - .5) * 14, 0, cx + k * rw * 0.2, cy, rw * 0.35); c.addColorStop(0, 'rgba(255,255,255,.55)'); c.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = c; g.fillRect(cx - rw, cy - rw, rw * 3, rw * 2); } }
    }));
    t.mapping = THREE.EquirectangularReflectionMapping; t.colorSpace = THREE.SRGBColorSpace; return t;
  })();
  scene.fog.color.set(0xd6dde4);
  const outside = new THREE.Group(); scene.add(outside);
  { // أرض الخارج: رصيف حول المحل + إسفلت (حلقة حول المحل عشان ما تتداخل مع الأرضية)
    const asphalt = new THREE.MeshStandardMaterial({ map: tex(cvs(256, 256, (g, w, h) => { const Rr = rng(9); g.fillStyle = '#4b4f55'; g.fillRect(0, 0, w, h); for (let i = 0; i < 4000; i++) { g.fillStyle = `rgba(${Rr() < .5 ? '30,32,36' : '120,124,130'},${0.25 * Rr()})`; g.fillRect(Rr() * w, Rr() * h, 2, 2); } g.fillStyle = 'rgba(240,240,230,.85)'; for (let x = 0; x < w; x += 64) g.fillRect(x + 4, h / 2 - 3, 36, 6); }), [60, 60]), roughness: 0.9 });
    const walk = new THREE.MeshStandardMaterial({ map: tex(cvs(128, 128, (g, w, h) => { g.fillStyle = '#c9c4ba'; g.fillRect(0, 0, w, h); g.fillStyle = '#b3ad a2'.replace(' ', ''); g.fillRect(0, 0, w, 3); g.fillRect(0, 0, 3, h); }), [40, 30]), roughness: 0.85 });
    // حلقة مستطيلة بين مستطيل داخلي ix×iz ومستطيل خارجي ox×oz (أنصاف أطوال)
    const ring = (mat, ix, iz, ox, oz, y) => { const pr = [[0, (iz + oz) / 2, ox * 2, oz - iz], [0, -(iz + oz) / 2, ox * 2, oz - iz], [(ix + ox) / 2, 0, ox - ix, iz * 2], [-(ix + ox) / 2, 0, ox - ix, iz * 2]];
      for (const [x, z, w, d] of pr) { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), mat); m.rotation.x = -Math.PI / 2; m.position.set(x, y, z); m.receiveShadow = true; outside.add(m); } };
    ring(walk, HX, HZ, HX + 8, HZ + 8, -0.01);
    ring(asphalt, HX + 8, HZ + 8, HX + 260, HZ + 260, -0.01);
    // مباني: InstancedMesh واحد، الواجهة (نوافذ) تتكرر حسب مقاس كل مبنى (UV من موقع العالم)
    const facade = tex(cvs(256, 256, (g, w, h) => {
      const Rr = rng(21); g.fillStyle = '#d8d2c6'; g.fillRect(0, 0, w, h);
      for (let fy = 0; fy < 2; fy++) for (let fx = 0; fx < 2; fx++) { const x = fx * 128 + 14, y = fy * 128 + 22, lit = Rr() < 0.25;
        const gr = g.createLinearGradient(x, y, x + 100, y + 84); gr.addColorStop(0, lit ? '#ffe9b8' : '#5d7d9c'); gr.addColorStop(1, lit ? '#f3c97a' : '#23384d');
        g.fillStyle = gr; g.fillRect(x, y, 100, 84); g.fillStyle = 'rgba(255,255,255,.18)'; g.fillRect(x, y, 100, 10); g.fillStyle = '#3d434b'; g.fillRect(x + 48, y, 4, 84); g.fillRect(x - 3, y + 84, 106, 5); }
    }));
    facade.wrapS = facade.wrapT = THREE.RepeatWrapping;
    const bMat = new THREE.MeshStandardMaterial({ map: facade, roughness: 0.6, metalness: 0.15, envMapIntensity: 0.8 });
    bMat.onBeforeCompile = (sh) => { sh.vertexShader = sh.vertexShader.replace('#include <uv_vertex>', `#include <uv_vertex>
      #ifdef USE_MAP
      { vec4 wpB = modelMatrix * instanceMatrix * vec4( position, 1.0 ); vMapUv = vec2( ( abs( normal.x ) > 0.5 ? wpB.z : wpB.x ) / 8.0, wpB.y / 7.0 ); }
      #endif`); };
    const Rb = rng(77), blds = [];
    const tryB = (x, z) => { const w = 10 + Rb() * 14, d = 10 + Rb() * 14, h = 8 + Math.pow(Rb(), 1.6) * 55; blds.push({ x, z, w, d, h, c: new THREE.Color().setHSL(0.06 + Rb() * 0.08, 0.12 + Rb() * 0.2, 0.62 + Rb() * 0.22) }); };
    for (let x = -HX - 110; x <= HX + 110; x += 28) for (let z = -HZ - 110; z <= HZ + 110; z += 28) {
      const nx = Math.max(Math.abs(x) - HX, 0), nz = Math.max(Math.abs(z) - HZ, 0);
      if (Math.max(nx, nz) < 30) continue;          // شارع + مواقف حول المحل
      if (Rb() < 0.15) continue; tryB(x + (Rb() - .5) * 6, z + (Rb() - .5) * 6);
    }
    const bm = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), bMat, blds.length), M4 = new THREE.Matrix4(), Q0 = new THREE.Quaternion(), V = new THREE.Vector3(), S3 = new THREE.Vector3();
    blds.forEach((b, i) => { M4.compose(V.set(b.x, b.h / 2, b.z), Q0, S3.set(b.w, b.h, b.d)); bm.setMatrixAt(i, M4); bm.setColorAt(i, b.c); });
    outside.add(bm);
    // شجر على الرصيف + سيارات بالمواقف
    const trees = []; for (let x = -HX - 4; x <= HX + 4; x += 7) trees.push([x, HZ + 6.5], [x, -HZ - 6.5]); for (let z = -HZ; z <= HZ; z += 7) trees.push([-HX - 6.5, z], [HX + 6.5, z]);
    const trunk = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.15, 0.22, 2.6, 7), new THREE.MeshStandardMaterial({ color: 0x6b4f36, roughness: 0.9 }), trees.length);
    const crown = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1.7, 1), new THREE.MeshStandardMaterial({ color: 0x4f8a3c, roughness: 0.85, flatShading: true }), trees.length);
    trees.forEach(([x, z], i) => { M4.compose(V.set(x, 1.3, z), Q0, S3.set(1, 1, 1)); trunk.setMatrixAt(i, M4); M4.compose(V.set(x, 3.6, z), Q0, S3.set(1, 0.85 + (i % 3) * 0.1, 1)); crown.setMatrixAt(i, M4); crown.setColorAt(i, new THREE.Color(0x4f8a3c).offsetHSL((i % 5 - 2) * 0.01, 0, (i % 4 - 1.5) * 0.04)); });
    trunk.castShadow = crown.castShadow = true; outside.add(trunk, crown);
    const cars = [], carCols = [0xffffff, 0x1d1f24, 0xb8bec6, 0xa11c1c, 0x1f4e8c, 0xe8e1d0];
    for (let x = -HX + 2; x <= HX - 2; x += 3.1) { if (Rb() < 0.45) cars.push([x, HZ + 14, 0]); if (Rb() < 0.45) cars.push([x, HZ + 21, Math.PI]); }
    for (let z = -HZ + 3; z <= HZ - 3; z += 3.1) { if (Rb() < 0.4) cars.push([-HX - 14, z, Math.PI / 2]); if (Rb() < 0.4) cars.push([HX + 14, z, -Math.PI / 2]); }
    const carBody = new THREE.InstancedMesh(new THREE.BoxGeometry(1.8, 0.75, 4.3), new THREE.MeshPhysicalMaterial({ roughness: 0.25, clearcoat: 1, clearcoatRoughness: 0.1 }), cars.length);
    const carTop = new THREE.InstancedMesh(new THREE.BoxGeometry(1.6, 0.6, 2.3), new THREE.MeshStandardMaterial({ color: 0x1b2530, roughness: 0.1, metalness: 0.6 }), cars.length);
    cars.forEach(([x, z, ry], i) => { Q0.setFromEuler(new THREE.Euler(0, ry, 0)); M4.compose(V.set(x, 0.62, z), Q0, S3.set(1, 1, 1)); carBody.setMatrixAt(i, M4); carBody.setColorAt(i, new THREE.Color(carCols[i % carCols.length])); M4.compose(V.set(x, 1.28, z), Q0, S3.set(1, 1, 1)); carTop.setMatrixAt(i, M4); });
    carBody.castShadow = true; outside.add(carBody, carTop);
    outside.traverse(o => { if (o.material) o.material.fog = false; });
  }

  // ---------------------------------------------------------------- دخول الشمس: بقع ضوء على الأرض بشكل النوافذ + أشعة خفيفة بالهواء
  { const patchTex = tex(cvs(512, 128, (g, w, h) => {
      g.fillStyle = '#000'; g.fillRect(0, 0, w, h);
      const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, 'rgba(255,255,255,.75)'); gr.addColorStop(0.5, 'rgba(255,255,255,1)'); gr.addColorStop(1, 'rgba(255,255,255,.85)');
      g.fillStyle = gr; g.filter = 'blur(3px)'; g.fillRect(6, 6, w - 12, h - 12);
    }));
    const rayTex = tex(cvs(64, 256, (g, w, h) => { const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, w, h); }));
    const patchMat = new THREE.MeshBasicMaterial({ map: patchTex, color: 0xffdca0, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false });
    const rayMat = new THREE.MeshBasicMaterial({ map: rayTex, color: 0xfff0c8, transparent: true, opacity: 0.07, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
    const toFloor = (P, y = 0.025) => P.clone().addScaledVector(SUN_D, (P.y - y) / -SUN_D.y);
    const quad = (A, B, C, D, mat, uv) => {   // A,B فوق؛ D,C تحت
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([A, B, C, D].flatMap(p => [p.x, p.y, p.z]), 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(uv || [0, 1, 1, 1, 1, 0, 0, 0], 2)); g.setIndex([0, 3, 1, 1, 3, 2]); g.computeVertexNormals();
      const m = new THREE.Mesh(g, mat); m.renderOrder = 2; scene.add(m); return m;
    };
    for (const p of panes) {
      const lit = (p.along === 'z' && p.inward * SUN_D.x > 0) || (p.along === 'x' && p.inward * SUN_D.z > 0);
      if (!lit) continue;
      for (let k = 0; k < p.n; k++) {   // بقعة لكل لوح زجاج (بينها خطوط إطار النافذة)
        const q0 = p.w0 + (p.w1 - p.w0) * k / p.n + 0.06, q1 = p.w0 + (p.w1 - p.w0) * (k + 1) / p.n - 0.06;
        const pt = (q, y) => p.along === 'x' ? new THREE.Vector3(q, y, p.face) : new THREE.Vector3(p.face, y, q);
        for (const [y0, y1] of [[SILL + 0.04, 1.81], [1.89, HEAD - 0.04]]) {
          const A = toFloor(pt(q0, y1)), B = toFloor(pt(q1, y1)), C = toFloor(pt(q1, y0)), D = toFloor(pt(q0, y0));
          quad(A, B, C, D, patchMat).position.y = 0;
        }
        // شعاع: لوحين من حافة النافذة لبقعتها
        quad(pt(q0, HEAD), pt(q1, HEAD), toFloor(pt(q1, HEAD)), toFloor(pt(q0, HEAD)), rayMat, [0, 0, 1, 0, 1, 1, 0, 1]);
        quad(pt(q0, SILL), pt(q1, SILL), toFloor(pt(q1, SILL)), toFloor(pt(q0, SILL)), rayMat, [0, 0, 1, 0, 1, 1, 0, 1]);
      }
    }
  }

  // السقف + ألواح إضاءة (ضروري بالمنظور الأول). ما يلقي ظل، فالشمس توصل للأرض عادي
  const ceil = new THREE.Mesh(new THREE.PlaneGeometry(HX * 2 + 1, HZ * 2 + 1), new THREE.MeshStandardMaterial({ color: 0x8a8f96, roughness: 0.95 }));
  ceil.rotation.x = Math.PI / 2; ceil.position.y = WH; scene.add(ceil);
  { const pts = []; for (let x = -33; x <= 33; x += 6) for (let z = -22; z <= 22; z += 4) pts.push([x, z]);
    const lp = new THREE.InstancedMesh(new THREE.BoxGeometry(0.6, 0.04, 2.4), new THREE.MeshBasicMaterial({ color: 0xfffdf3 }), pts.length);
    const mm = new THREE.Matrix4(); pts.forEach(([x, z], i) => { mm.makeTranslation(x, WH - 0.03, z); lp.setMatrixAt(i, mm); }); scene.add(lp); }

  // كل الأثاث الصلب = InstancedMesh واحد
  const furn = [];
  const F = (x, y, z, sx, sy, sz, color, ry = 0) => furn.push({ x, y, z, sx, sy, sz, color, ry });
  const strips = [];
  const R = rng(42);
  const boxes = [], bottles = [], cans = [];
  const SHELF_Y = [0.14, 0.62, 1.1, 1.58];
  // صف منتجات مرتب: كل منتج يتكرر 3-7 مرات جنب بعض (facings) مثل السوبر ماركت الحقيقي
  const fillSide = (sx, z0, z1, face, catIdx, g) => {
    const cat = CATS[catIdx];
    for (const y of SHELF_Y) {
      for (let z = z0 + 0.12; z < z1 - 0.3;) {
        const design = catIdx * 4 + Math.floor(R() * 4), n = 3 + Math.floor(R() * 5);
        const kind = cat[2] === 'box' ? 'box' : cat[2] === 'can' ? (R() < .8 ? 'can' : 'bottle') : (R() < .85 ? 'bottle' : 'box');
        const atlas = [(design % AT) / AT, 1 - (Math.floor(design / AT) + 1) / AT];
        if (kind === 'box') {
          const w = 0.2 + R() * 0.14, h = 0.24 + R() * 0.18, d = 0.28;
          for (let k = 0; k < n && z + w < z1 - 0.1; k++) {
            boxes.push({ g, x: sx + face * (0.6 - d / 2 - R() * 0.025), y: y + h / 2, z: z + w / 2, sx: d, sy: h, sz: w, atlas, ry: (R() - .5) * 0.07 }); // ميلان بسيط مثل الواقع // صف أمامي بس: اللي وراه ما يبان
            z += w + 0.012;
          }
        } else {
          const can = kind === 'can', rr = can ? 0.055 : 0.06 + R() * 0.02, hh = can ? 0.16 : 0.26 + R() * 0.14;
          for (let k = 0; k < n + 2 && z + rr * 2 < z1 - 0.1; k++) {
            (can ? cans : bottles).push({ g, x: sx + face * (0.6 - rr), y, z: z + rr, r: rr, h: hh, atlas, ry: R() * 7 });
            z += rr * 2 + 0.01;
          }
        }
        z += 0.03;
      }
    }
  };
  L.shelves.forEach((s, i) => {
    const len = s.z1 - s.z0, cz = (s.z0 + s.z1) / 2;
    F(s.x, 0.07, cz, 1.3, 0.14, len, '#2b2f36');
    F(s.x, 1.2, cz, 0.06, 2.2, len, '#e4e6e9');
    for (const y of SHELF_Y.slice(1)) F(s.x, y - 0.02, cz, 1.3, 0.04, len, '#cfd3d8');
    F(s.x, 2.3, cz, 1.3, 0.04, len, '#cfd3d8');
    F(s.x, 2.42, cz, 1.34, 0.2, len, s.cat[1]);
    for (const zz of [s.z0, s.z1]) F(s.x, 1.25, zz, 1.36, 2.5, 0.07, '#8e959e');
    F(s.x, 0.75, s.z1 + 0.06, 1.1, 1.4, 0.06, s.cat[1]);
    for (const y of SHELF_Y) for (const f of [-1, 1]) strips.push({ x: s.x + f * 0.66, y: y - 0.02, z: cz, len });
    fillSide(s.x, s.z0, s.z1, 1, i % CATS.length, i); fillSide(s.x, s.z0, s.z1, -1, i % CATS.length, i);
  });
  { const s = L.wallShelf, len = s.z1 - s.z0, cz = (s.z0 + s.z1) / 2;
    F(s.x + 0.4, 0.07, cz, 1.1, 0.14, len, '#2b2f36'); F(s.x + 1.0, 1.25, cz, 0.06, 2.5, len, '#e4e6e9');
    for (const y of SHELF_Y.slice(1)) F(s.x + 0.4, y - 0.02, cz, 1.1, 0.04, len, '#cfd3d8');
    F(s.x + 0.4, 2.55, cz, 1.14, 0.22, len, '#c98a3c');
    for (const y of SHELF_Y) strips.push({ x: s.x - 0.16, y: y - 0.02, z: cz, len });
    fillSide(s.x + 0.45, s.z0, s.z1, -1, 2, 16); }
  // الثلاجات
  const FR = L.fridges, fridgeN = 16, fw = (FR.x1 - FR.x0) / fridgeN, fridgeGlass = [];
  for (let i = 0; i < fridgeN; i++) {
    const x = FR.x0 + fw * (i + .5);
    F(x, 1.25, FR.z - 0.1, fw - 0.05, 2.5, 1.4, '#eef1f4');
    // الثلاجتين اللي بالنص: واجهة بلون الجدار فوقها عشان شعار ألعاب أيمن يجي على الجدار مباشرة
    if (Math.abs(x) < fw) F(x, (2.49 + WH) / 2, FR.z + 0.2, fw - 0.05 + 0.06, WH - 2.49, 1.2, '#f1ede4');
    else F(x, 2.62, FR.z + 0.2, fw - 0.05, 0.26, 1.2, i % 2 ? '#1e88e5' : '#1565c0');
    fridgeGlass.push({ x, y: 1.25, z: FR.z + 0.62, w: fw - 0.25 });
  }
  // الكاشيرات
  for (const c of L.counters) {
    F(c.x, 0.45, c.z, 1.1, 0.9, 4.2, '#30343b'); F(c.x, 0.92, c.z, 1.2, 0.05, 4.3, '#bfc5cc');
    F(c.x + 0.1, 0.95, c.z - 0.6, 0.9, 0.02, 2.2, '#15171a');
    F(c.x - 0.2, 1.15, c.z + 1.3, 0.3, 0.4, 0.4, '#20232a');
  }
  // صناديق الخضار والفواكه
  const fruitCols = ['#d63031', '#f39c12', '#f1c40f', '#6ab04c', '#e84393'];
  const fruits = [];
  L.bins.forEach((b, i) => {
    F(b.x, 0.4, b.z, 2.4, 0.8, 2.4, '#8d6e4c'); F(b.x, 0.82, b.z, 2.2, 0.04, 2.2, '#5d4630');
    for (let k = 0; k < 110; k++) { const a = R() * 7, d = Math.sqrt(R()) * 0.98; fruits.push({ x: b.x + Math.cos(a) * d, y: 0.93 + (1 - d) * 0.35 + R() * 0.08, z: b.z + Math.sin(a) * d, col: new THREE.Color(fruitCols[i]).offsetHSL(0, 0, (R() - .5) * .15) }); }
  });
  for (const [x, z] of L.pillars) { F(x, WH / 2, z, 0.8, WH, 0.8, '#e2ddd3'); F(x, 1.0, z, 0.82, 0.3, 0.82, '#' + accent.getHexString()); }
  for (const [x, z, ry] of L.carts) {
    F(x, 0.62, z, 0.6, 0.45, 0.95, '#b0b8c1', ry); F(x, 0.25, z, 0.5, 0.05, 0.85, '#7c8590', ry);
    const hx = x + Math.sin(ry) * -0.5, hz = z + Math.cos(ry) * -0.5; F(hx, 0.95, hz, 0.6, 0.05, 0.05, '#e53935', ry);
  }

  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), v = new THREE.Vector3(), sc = new THREE.Vector3(), col = new THREE.Color();
  const furnMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ roughness: 0.5, metalness: 0.1 }), furn.length);
  furn.forEach((f, i) => { q.setFromEuler(e.set(0, f.ry, 0)); m4.compose(v.set(f.x, f.y, f.z), q, sc.set(f.sx, f.sy, f.sz)); furnMesh.setMatrixAt(i, m4); furnMesh.setColorAt(i, col.set(f.color)); });
  furnMesh.castShadow = true; furnMesh.receiveShadow = true; scene.add(furnMesh);
  // أشرطة الأسعار على حواف الرفوف
  const pt = tex(priceTex()); pt.wrapS = THREE.RepeatWrapping; pt.repeat.set(26 / 0.9, 1);
  const stripMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ map: pt, roughness: 0.4 }), strips.length);
  strips.forEach((s, i) => { m4.compose(v.set(s.x, s.y, s.z), q.identity(), sc.set(0.02, 0.07, s.len)); stripMesh.setMatrixAt(i, m4); });
  scene.add(stripMesh);

  // المنتجات
  const boxAtlas = tex(drawAtlas('box')), botAtlas = tex(drawAtlas('bottle'));
  const boxGeo = new THREE.BoxGeometry(1, 1, 1);
  { const uv = boxGeo.attributes.uv; for (let i = 8; i < 24; i++) uv.setXY(i, 0.02, 0.5); } // الوجه الأمامي/الخلفي (±x) فقط يحمل التصميم
  const lathe = (pts, seg) => { const g = new THREE.LatheGeometry(pts.map(([a, b]) => new THREE.Vector2(a, b)), seg); const p = g.attributes.position, uv = g.attributes.uv; for (let i = 0; i < p.count; i++) uv.setY(i, p.getY(i)); return g; };
  // نسختين لكل شكل: مفصّلة للأجهزة القوية، ومبسّطة (مثلث أقل بـ3 مرات) للضعيفة — تتبدل مع الجودة
  const LOD = {
    bottle: [lathe([[1, 0], [1, 0.62], [0.42, 0.84], [0.42, 1], [0, 1]], 6), lathe([[1, 0], [1, 0.62], [0.88, 0.72], [0.45, 0.82], [0.4, 0.88], [0.46, 0.89], [0.46, 1], [0, 1]], 10)],
    can: [lathe([[1, 0], [1, 1], [0, 1]], 6), lathe([[0.86, 0], [1, 0.05], [1, 0.93], [0.86, 1], [0, 1]], 10)],
    fruit: [new THREE.IcosahedronGeometry(0.11, 0), new THREE.IcosahedronGeometry(0.11, 1)],
  };
  const lodMeshes = [];                     // [mesh, kind]
  const bottleGeo = LOD.bottle[0], canGeo = LOD.can[0];
  // كل رف بمجموعة لحاله عشان كرت الشاشة يتخطى الرفوف اللي برا الكاميرا (frustum culling)
  const instAtlas = (geo0, matl, all, place) => {
    const groups = new Map(); all.forEach(p => { if (!groups.has(p.g)) groups.set(p.g, []); groups.get(p.g).push(p); });
    const kind = geo0 === bottleGeo ? 'bottle' : geo0 === canGeo ? 'can' : null;
    for (const list of groups.values()) {
      const geo = geo0.clone(), im = new THREE.InstancedMesh(geo, matl, list.length);
      const at = new Float32Array(list.length * 2);
      list.forEach((p, i) => { place(p); im.setMatrixAt(i, m4); at[i * 2] = p.atlas[0]; at[i * 2 + 1] = p.atlas[1]; });
      geo.setAttribute('aAtlas', new THREE.InstancedBufferAttribute(at, 2));
      im.computeBoundingSphere(); im.receiveShadow = true; scene.add(im);
      if (kind) lodMeshes.push([im, kind]);
    }
    if (!kind) geo0.dispose();
  };
  instAtlas(boxGeo, atlasMat(boxAtlas, { roughness: 0.55 }), boxes, (p) => m4.compose(v.set(p.x, p.y, p.z), q.setFromEuler(e.set(0, p.ry || 0, 0)), sc.set(p.sx, p.sy, p.sz)));
  instAtlas(bottleGeo, atlasMat(botAtlas, { roughness: 0.12, envMapIntensity: 1.3 }), bottles, (p) => m4.compose(v.set(p.x, p.y, p.z), q.setFromEuler(e.set(0, p.ry, 0)), sc.set(p.r, p.h, p.r)));
  instAtlas(canGeo, atlasMat(botAtlas, { roughness: 0.25, metalness: 0.5 }), cans, (p) => m4.compose(v.set(p.x, p.y, p.z), q.setFromEuler(e.set(0, p.ry, 0)), sc.set(p.r, p.h, p.r)));
  // الخطوط تتحمّل متأخر: نعيد رسم الأطلس بعد ما تجهز
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => {
    [[boxAtlas, 'box'], [botAtlas, 'bottle']].forEach(([t, k]) => { t.image = drawAtlas(k); t.needsUpdate = true; });
  });

  const fruitMesh = new THREE.InstancedMesh(LOD.fruit[0].clone(), new THREE.MeshStandardMaterial({ roughness: 0.35 }), fruits.length);
  fruits.forEach((p, i) => { m4.compose(v.set(p.x, p.y, p.z), q.identity(), sc.set(1, 1, 1)); fruitMesh.setMatrixAt(i, m4); fruitMesh.setColorAt(i, p.col); });
  scene.add(fruitMesh); lodMeshes.push([fruitMesh, 'fruit']);
  const glassMesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshStandardMaterial({ map: tex(fridgeTex()), emissive: 0x334455, roughness: 0.08, metalness: 0.2 }), fridgeGlass.length);
  fridgeGlass.forEach((g, i) => { m4.compose(v.set(g.x, g.y, g.z), q.identity(), sc.set(g.w, 2.2, 1)); glassMesh.setMatrixAt(i, m4); });
  scene.add(glassMesh);
  const cone = new THREE.InstancedMesh(new THREE.ConeGeometry(0.28, 0.7, 4), new THREE.MeshStandardMaterial({ color: 0xffd400, roughness: 0.5 }), L.signs.length);
  L.signs.forEach(([x, z], i) => { m4.compose(v.set(x, 0.35, z), q.setFromEuler(e.set(0, i, 0)), sc.set(1, 1, 1)); cone.setMatrixAt(i, m4); });
  cone.castShadow = true; scene.add(cone);
  // شعار ألعاب أيمن (صورة الشعار الرسمية ayman-logo.png) على لوحة بيضاء، فوق الثلاجات
  // يشيل خلفية صورة الشعار لو كانت مصمتة (لون الزوايا) بتعبئة من الحواف، ويقصّها على حدود الشعار نفسه
  function logoCut(img) {
    const sc = Math.min(1, 1400 / Math.max(img.width, img.height)), w = Math.max(1, Math.round(img.width * sc)), h = Math.max(1, Math.round(img.height * sc));
    const c = cvs(w, h, (g) => g.drawImage(img, 0, 0, w, h)), g2 = c.getContext('2d');
    let d; try { d = g2.getImageData(0, 0, w, h); } catch (e) { return { c, x: 0, y: 0, w, h }; }
    const p = d.data, corners = [0, w - 1, (h - 1) * w, h * w - 1];
    let ca = 0, cr = 0, cg = 0, cb = 0; for (const i of corners) { ca += p[i * 4 + 3]; cr += p[i * 4]; cg += p[i * 4 + 1]; cb += p[i * 4 + 2]; }
    if (ca / 4 > 200) {   // الصورة لها خلفية مصمتة: نخليها شفافة (اللون نفسه داخل الشعار ما ينمسح لأنه مو متصل بالحواف)
      const bg = [cr / 4, cg / 4, cb / 4], HARD = 38, SOFT = 80, seen = new Uint8Array(w * h), st = [];
      const diff = (i) => Math.max(Math.abs(p[i * 4] - bg[0]), Math.abs(p[i * 4 + 1] - bg[1]), Math.abs(p[i * 4 + 2] - bg[2]));
      const push = (i) => { if (!seen[i]) { seen[i] = 1; st.push(i); } };
      for (let x = 0; x < w; x++) { push(x); push((h - 1) * w + x); }
      for (let y = 0; y < h; y++) { push(y * w); push(y * w + w - 1); }
      while (st.length) {
        const i = st.pop(), df = diff(i);
        if (df >= SOFT) continue;
        if (df > HARD) {   // حافة الشعار: شفافية جزئية ونشيل أثر لون الخلفية منها عشان ما يطلع إطار فاتح
          const a = (df - HARD) / (SOFT - HARD);
          for (let ch = 0; ch < 3; ch++) p[i * 4 + ch] = Math.max(0, Math.min(255, (p[i * 4 + ch] - bg[ch] * (1 - a)) / a));
          p[i * 4 + 3] = Math.round(p[i * 4 + 3] * a); continue;
        }
        p[i * 4 + 3] = 0;
        const x = i % w; if (x > 0) push(i - 1); if (x < w - 1) push(i + 1); if (i >= w) push(i - w); if (i < w * (h - 1)) push(i + w);
      }
      g2.putImageData(d, 0, 0);
    }
    let x0 = w, y0 = h, x1 = -1, y1 = -1;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (p[(y * w + x) * 4 + 3] > 16) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    return x1 < 0 ? { c, x: 0, y: 0, w, h } : { c, x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 };
  }
  const LOGO_W = 3.6, LOGO_H = 1.17;   // نسبة لوحة الشعار ≈ 3:1 مثل الصورة
  const logoCanvas = (img) => cvs(1024, 333, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    if (img) { const s = logoCut(img), pad = 10, k = Math.min((w - pad * 2) / s.w, (h - pad * 2) / s.h), iw = s.w * k, ih = s.h * k; g.drawImage(s.c, s.x, s.y, s.w, s.h, (w - iw) / 2, (h - ih) / 2, iw, ih); }
  });
  const logoTex = tex(logoCanvas(null));
  { const im = new Image(); im.onload = () => { logoTex.image = logoCanvas(im); logoTex.needsUpdate = true; const b = brandFrom(im); if (b) { brand = b; repaintBrand(); } }; im.src = new URL('./ayman-logo.png', import.meta.url).href; }
  const logo = new THREE.Mesh(new THREE.PlaneGeometry(LOGO_W, LOGO_H), new THREE.MeshStandardMaterial({ map: logoTex, emissive: 0xffffff, emissiveMap: logoTex, emissiveIntensity: 0.12, roughness: 0.6, transparent: true, alphaTest: 0.02, depthWrite: false }));
  logo.position.set(0, WH - 0.08 - LOGO_H / 2, FR.z + 0.84); scene.add(logo);
  // نفس الشعار بنفس الحجم في 4 أماكن ثانية، على ارتفاع يبان من كاميرا المكنسة
  const addLogo = (x, y, z, ry) => { const m = logo.clone(); m.position.set(x, y, z); m.rotation.y = ry; scene.add(m); return m; };
  addLogo(-12, 1.75, HZ - 0.02, Math.PI);            // الجدار الأمامي جنب المدخل
  addLogo(-HX + 0.02, 1.75, 17, Math.PI / 2);        // الجدار اليسار
  addLogo(HX - 0.02, 1.75, 14, -Math.PI / 2);        // الجدار اليمين
  // لوحة معلّقة فوق الممر الأوسط، بوجهين
  addLogo(0, 2.0, -6.8, 0); addLogo(0, 2.0, -6.82, Math.PI);
  // اللي فوق الثلاجات: أصغر عشان يجي كامل على واجهة الجدار بين الثلاجات والسقف (بدون ما يغطي الزجاج)
  { const k = (WH - 2.52) / LOGO_H; logo.scale.setScalar(k); logo.position.y = (2.5 + WH) / 2; }
  { const cableMat = new THREE.MeshStandardMaterial({ color: 0x8e959e, metalness: 0.6, roughness: 0.4 });
    const top = 2.0 + LOGO_H / 2; for (const cx of [-1.5, 1.5]) { const c = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, WH - top, 6), cableMat); c.position.set(cx, (WH + top) / 2, -6.81); scene.add(c); } }
  // ألوان الهوية من الشعار: أكثر 3 درجات ملوّنة فيه، مخففة بالأبيض عشان تكون ناعمة
  function brandFrom(img) {
    let d; try { const s = logoCut(img), c = cvs(64, 64, (g) => g.drawImage(s.c, s.x, s.y, s.w, s.h, 0, 0, 64, 64)); d = c.getContext('2d').getImageData(0, 0, 64, 64).data; } catch (e) { return null; }
    const bins = Array.from({ length: 12 }, (_, k) => ({ k, n: 0, r: 0, g: 0, b: 0 }));
    for (let i = 0; i < d.length; i += 4) {
      if (d[i + 3] < 200) continue;
      const r = d[i] / 255, g = d[i + 1] / 255, b = d[i + 2] / 255, mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2, c = mx - mn;
      if (c < 0.25 || l < 0.15 || l > 0.9) continue;
      let h = mx === r ? ((g - b) / c) % 6 : mx === g ? (b - r) / c + 2 : (r - g) / c + 4; h = (h + 6) % 6;
      const B = bins[Math.floor(h * 2) % 12]; B.n++; B.r += d[i]; B.g += d[i + 1]; B.b += d[i + 2];
    }
    const topB = bins.filter(b => b.n > 15).sort((a, b) => b.n - a.n).slice(0, 3).sort((a, b) => a.k - b.k);
    if (!topB.length) return null;
    const soft = (b, w) => '#' + [b.r, b.g, b.b].map(v => Math.round(v / b.n + (255 - v / b.n) * w).toString(16).padStart(2, '0')).join('');
    const out = topB.map(b => soft(b, 0.42)); if (out.length < 2) out.push(soft(topB[0], 0.7));
    return out;
  }
  // 15 لوحة عروض وتخفيضات متفرقة بالمحل: على الجدران ومعلّقة فوق الممرات
  const PROMOS = ['تخفيضات حتى 50٪', 'اشترِ واحد والثاني مجاناً', 'عروض نهاية الأسبوع', 'وفّر أكثر كل يوم', 'خصم 25٪ على المنظفات', 'الأسعار نزلت!', 'تسوّق بذكاء ووفّر', 'عرض اليوم فقط', 'منتجات طازجة كل يوم', 'خصومات الشتاء بدأت', 'الثاني بنص السعر', 'أقوى العروض عندنا', 'لا تفوّت عروضنا', 'هدية مع كل سلة', 'تسوّق سعيد!'];
  const PROMO_AT = [
    [HX - 0.02, 1.75, -20.5, -Math.PI / 2], [11.5, 1.75, HZ - 0.02, Math.PI], [31.5, 1.75, HZ - 0.02, Math.PI],
    [-HX + 0.02, 1.75, -4.25, Math.PI / 2], [-HX + 0.02, 1.75, 13.3, Math.PI / 2], [-HX + 0.02, 1.75, 21.5, Math.PI / 2],
    [-21.7, 2.0, -5, 0, 1], [-12.5, 2.0, -5, 0, 1], [12.5, 2.0, -5, 0, 1], [21.7, 2.0, -5, 0, 1],
    [-8, 2.0, 7, 0, 1], [12, 2.0, 7, 0, 1], [20, 2.0, 15, 0, 1], [-10, 2.0, -19, 0, 1], [10, 2.0, -19, 0, 1],
  ];
  const promoCanvas = (text, cols) => cvs(1024, 256, (g, w, h) => {
    const gr = g.createLinearGradient(0, 0, w, 0); cols.forEach((c, i) => gr.addColorStop(i / (cols.length - 1), c));
    g.fillStyle = gr; g.beginPath(); g.roundRect(6, 6, w - 12, h - 12, 48); g.fill();
    g.strokeStyle = 'rgba(255,255,255,.9)'; g.lineWidth = 8; g.stroke();
    g.direction = 'rtl'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#2b2f3a';
    g.font = `700 96px ${FONT}`; g.fillText(text, w / 2, h / 2 + 6, w - 90);
  });
  const promoTex = [], SIGN_W = 2.2, SIGN_H = 0.55;
  const signCable = new THREE.MeshStandardMaterial({ color: 0x8e959e, metalness: 0.6, roughness: 0.4 });
  PROMO_AT.forEach(([x, y, z, ry, hang], i) => {
    const t = tex(promoCanvas(PROMOS[i], brand)); promoTex.push([t, PROMOS[i]]);
    const mat = new THREE.MeshStandardMaterial({ map: t, roughness: 0.6, transparent: true, alphaTest: 0.02, emissive: 0xffffff, emissiveMap: t, emissiveIntensity: 0.1 });
    for (const side of hang ? [0, 1] : [0]) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(SIGN_W, SIGN_H), mat), r2 = ry + side * Math.PI;
      m.position.set(x + Math.sin(r2) * 0.01, y, z + Math.cos(r2) * 0.01); m.rotation.y = r2; scene.add(m);
    }
    if (hang) for (const cx of [-0.9, 0.9]) { const top = y + SIGN_H / 2, c = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, WH - top, 6), signCable); c.position.set(x + cx, (WH + top) / 2, z); scene.add(c); }
  });
  function repaintBrand() {
    stripeTex.image = gradCanvas(brand); stripeTex.needsUpdate = true;
    for (const [t, text] of promoTex) { t.image = promoCanvas(text, brand); t.needsUpdate = true; }
  }
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(repaintBrand);
  for (const s of L.shelves) {
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex(labelCanvas(s.cat[0], s.cat[1])), depthWrite: false }));
    sp.scale.set(2.6, 0.65, 1); sp.position.set(s.x, 2.85, (s.z0 + s.z1) / 2); scene.add(sp);
  }

  // ---------------------------------------------------------------- الروبوت
  const robotRoot = new THREE.Group(); scene.add(robotRoot);
  const robot = new THREE.Group(); robot.scale.setScalar(1.15); robotRoot.add(robot);
  // ألوان مصمتة وواضحة: بدون لمعة قوية تبهّت اللون، وبدون توهج ولا وميض
  const pearl = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.42, metalness: 0 });
  const graphite = new THREE.MeshStandardMaterial({ color: 0x15171c, roughness: 0.55, metalness: 0.15 });
  const accSolid = accent.clone().offsetHSL(0, 0.1, -0.12);   // لون المحل أغمق شوي عشان يبان سميك
  // الغطاء العلوي: لون غامق مصمت
  const topGlass = new THREE.MeshStandardMaterial({ color: 0x10141b, roughness: 0.4, metalness: 0.1 });
  // شعار ألعاب أيمن صغير فوق الروبوت، يتقرا صح من الكاميرا اللي ورا
  const badgeTex = tex(cvs(4, 4, () => {}));
  const badge = new THREE.Mesh(new THREE.PlaneGeometry(0.34, 0.12), new THREE.MeshBasicMaterial({ map: badgeTex, transparent: true, depthWrite: false }));
  badge.visible = false;
  { const im = new Image(); im.onload = () => { try {
      const c = logoCut(im), W2 = 512, H2 = Math.round(512 * 0.12 / 0.34), k = Math.min(W2 / c.w, H2 / c.h), iw = c.w * k, ih = c.h * k;
      badgeTex.image = cvs(W2, H2, (g) => g.drawImage(c.c, c.x, c.y, c.w, c.h, (W2 - iw) / 2, (H2 - ih) / 2, iw, ih));
      badgeTex.needsUpdate = true; badge.visible = true; } catch (e) {} };
    im.src = new URL('./ayman-logo.png', import.meta.url).href; }
  const ledMat = new THREE.MeshBasicMaterial({ color: accSolid });
  // الجسم: مقطع مستدير الحواف
  const body = new THREE.Mesh(new THREE.LatheGeometry([[0, 0.02], [0.425, 0.02], [0.44, 0.035], [0.445, 0.08], [0.435, 0.1], [0.415, 0.11], [0, 0.11]].map(([a, b]) => new THREE.Vector2(a, b)), 64), pearl);
  body.castShadow = true; robot.add(body);
  const bumper = new THREE.Mesh(new THREE.CylinderGeometry(0.452, 0.452, 0.052, 64, 1, true, -Math.PI * 0.55, Math.PI * 1.1), new THREE.MeshStandardMaterial({ color: 0x1c1f25, roughness: 0.6, side: THREE.DoubleSide }));
  bumper.position.y = 0.055; robot.add(bumper);
  const band = new THREE.Mesh(new THREE.CylinderGeometry(0.448, 0.448, 0.036, 64, 1, true), new THREE.MeshStandardMaterial({ color: accSolid, roughness: 0.5 }));
  band.position.y = 0.086; robot.add(band);
  const sensor = new THREE.Mesh(new THREE.CylinderGeometry(0.454, 0.454, 0.012, 48, 1, true, -0.5, 1.0), ledMat);
  sensor.position.y = 0.062; robot.add(sensor);
  const top = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.006, 64), topGlass); top.position.y = 0.112; top.rotation.y = Math.PI; robot.add(top);
  badge.rotation.set(-Math.PI / 2, 0, Math.PI); badge.position.set(0, 0.1165, -0.07); badge.renderOrder = 4; robot.add(badge);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.312, 0.018, 10, 72), ledMat); ring.rotation.x = Math.PI / 2; ring.position.y = 0.112; robot.add(ring);
  const lidarG = new THREE.Group(); lidarG.position.set(0, 0.115, 0.15); robot.add(lidarG);
  const lidarBase = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.105, 0.03, 32), graphite); lidarBase.position.y = 0.015; lidarG.add(lidarBase);
  const lidar = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.09, 0.045, 32), pearl); lidar.position.y = 0.05; lidar.castShadow = true; lidarG.add(lidar);
  const lidarWin = new THREE.Mesh(new THREE.CylinderGeometry(0.091, 0.091, 0.014, 32, 1, true), graphite); lidarWin.position.y = 0.05; lidarG.add(lidarWin);
  const lidarDot = new THREE.Mesh(new THREE.SphereGeometry(0.012, 12, 8), ledMat); lidarDot.position.set(0, 0.025, 0.06); lidar.add(lidarDot);
  for (const bx of [-0.06, 0.06]) {
    const b = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 0.008, 24), new THREE.MeshPhysicalMaterial({ color: 0x9aa0a8, roughness: 0.3, clearcoat: 1 }));
    b.position.set(bx, 0.117, -0.235); robot.add(b);
  }
  const statusLed = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.004, 0.012), ledMat); statusLed.position.set(0, 0.118, 0.265); statusLed.scale.x = 0.8; robot.add(statusLed);
  // الفرش الجانبية
  const brushes = [];
  const bristleMat = new THREE.MeshStandardMaterial({ color: 0x3a3d44, roughness: 0.8 });
  for (const sx of [-1, 1]) {
    const b = new THREE.Group(); b.position.set(sx * 0.38, 0.022, 0.32);
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.018, 16), new THREE.MeshStandardMaterial({ color: accSolid, roughness: 0.5 })); b.add(hub);
    for (let k = 0; k < 4; k++) {
      const arm = new THREE.Group(); arm.rotation.y = k * Math.PI / 2; b.add(arm);
      for (let j = -2; j <= 2; j++) { const br = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.009, 0.011), bristleMat); br.position.x = 0.23; br.rotation.y = j * 0.06; arm.add(br); }
    }
    b.userData.dir = sx; robot.add(b); brushes.push(b);
  }
  // ظل تلامس ناعم تحت الروبوت
  const contact = new THREE.Mesh(new THREE.CircleGeometry(0.56, 32), new THREE.MeshBasicMaterial({ map: tex(cvs(128, 128, (g) => { const gr = g.createRadialGradient(64, 64, 20, 64, 64, 64); gr.addColorStop(0, 'rgba(0,0,0,.55)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.fillRect(0, 0, 128, 128); })), transparent: true, depthWrite: false }));
  contact.rotation.x = -Math.PI / 2; contact.position.y = 0.015; contact.renderOrder = 3; robot.add(contact);

  // جزيئات الشفط (مجمّعة)
  const PN = 120, parts = [];
  const partMesh = new THREE.InstancedMesh(new THREE.TetrahedronGeometry(0.03), new THREE.MeshBasicMaterial({ color: 0x5a3c22 }), PN);
  partMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); partMesh.frustumCulled = false; scene.add(partMesh);
  for (let i = 0; i < PN; i++) { parts.push({ life: 0 }); partMesh.setMatrixAt(i, m4.makeScale(0, 0, 0)); }
  let pi = 0;
  function puff(x, z, n = 6, spread = 0.5, up = 1) {
    for (let k = 0; k < n; k++) {
      const p = parts[pi = (pi + 1) % PN]; const a = Math.random() * 7, d = Math.random() * spread, sp = 0.3 + Math.random() * 0.8;
      Object.assign(p, { life: 0.35 + Math.random() * 0.3, x: x + Math.cos(a) * d, y: 0.03, z: z + Math.sin(a) * d, vx: Math.cos(a) * sp, vy: up * (0.5 + Math.random() * 1.5), vz: Math.sin(a) * sp, pull: up <= 1 });
    }
  }
  const fx = [];
  const ringGeo = new THREE.RingGeometry(0.85, 1, 48);
  function shock(x, z, rad, color = 0x8b5a2b, dur = 0.7) {
    const m = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color, transparent: true, depthWrite: false }));
    m.rotation.x = -Math.PI / 2; m.position.set(x, 0.05, z); m.renderOrder = 4; scene.add(m);
    fx.push({ ring: m, t: 0, rad, dur });
  }

  // ---------------------------------------------------------------- رذاذ الطين (تناثر من المخرّب)
  const SN = 360, sprays = [];
  const sprayMesh = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.06, 0), new THREE.MeshStandardMaterial({ color: 0x4a2c14, roughness: 0.35 }), SN);
  sprayMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); sprayMesh.frustumCulled = false; scene.add(sprayMesh);
  for (let i = 0; i < SN; i++) { sprays.push({ life: 0 }); sprayMesh.setMatrixAt(i, m4.makeScale(0, 0, 0)); }
  let si = 0;
  // قطرة تطلع من (x,y,z) وتطيح على بعد dist بزاوية a
  function splash(x, y, z, a, dist, size = 1) {
    const p = sprays[si = (si + 1) % SN], T = 0.35 + Math.random() * 0.25, vy = 1.2 + Math.random() * 1.6;
    const g = 2 * (y + vy * T) / (T * T);   // جاذبية تخلّي القطرة تنزل بالضبط بعد T
    Object.assign(p, { life: T, x, y, z, vx: Math.cos(a) * dist / T, vz: Math.sin(a) * dist / T, vy, g, s: size * (0.7 + Math.random() * 0.9) });
  }

  // ---------------------------------------------------------------- المخرّب: حمّام إفرنجي يطلع من الأرض ويرش طين
  const porcelain = new THREE.MeshPhysicalMaterial({ color: 0xfbfbf8, roughness: 0.18, clearcoat: 1, clearcoatRoughness: 0.05 });
  const chrome = new THREE.MeshStandardMaterial({ color: 0xd9dde3, metalness: 1, roughness: 0.15 });
  const muck = new THREE.MeshStandardMaterial({ color: 0x4a2c14, roughness: 0.25 });
  const TG = {
    base: new THREE.CylinderGeometry(0.15, 0.2, 0.3, 28),
    bowl: new THREE.LatheGeometry([[0.0, 0.3], [0.17, 0.3], [0.25, 0.36], [0.28, 0.44], [0.27, 0.48], [0.22, 0.47], [0.16, 0.38], [0, 0.37]].map(([a, b]) => new THREE.Vector2(a, b)), 36),
    seat: new THREE.TorusGeometry(0.225, 0.035, 10, 36),
    lid: new THREE.CylinderGeometry(0.25, 0.25, 0.025, 32),
    tank: new THREE.BoxGeometry(0.5, 0.42, 0.2),
    tankLid: new THREE.BoxGeometry(0.54, 0.04, 0.24),
    btn: new THREE.CylinderGeometry(0.035, 0.035, 0.02, 16),
    water: new THREE.CircleGeometry(0.2, 24),
  };
  function makeToilet() {
    const g = new THREE.Group(), add = (geo, mat, x, y, z, rx = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.x = rx; m.castShadow = true; g.add(m); return m; };
    add(TG.base, porcelain, 0, 0.15, -0.02);
    add(TG.bowl, porcelain, 0, 0, 0).scale.set(1, 1, 1.22);
    add(TG.seat, porcelain, 0, 0.49, 0, Math.PI / 2).scale.set(1, 1.22, 1);
    add(TG.water, muck, 0, 0.44, 0, -Math.PI / 2).scale.set(1, 1.22, 1);
    const lid = add(TG.lid, porcelain, 0, 0.74, -0.27, -0.25); lid.scale.z = 1.22;
    add(TG.tank, porcelain, 0, 0.66, -0.38);
    add(TG.tankLid, porcelain, 0, 0.89, -0.38);
    add(TG.btn, chrome, 0, 0.915, -0.38);
    g.userData.lid = lid; g.userData.top = 0.55;
    return g;
  }
  // أشكال تخريب ثانية: سطل طين، صندوق زبالة، برميل — كلها ترش طين بنفس الطريقة
  const bucketMat = new THREE.MeshStandardMaterial({ color: 0x1f6fd1, roughness: 0.45, side: THREE.DoubleSide });
  const binMat = new THREE.MeshStandardMaterial({ color: 0x2e7d4f, roughness: 0.55 });
  const barrelMat = new THREE.MeshStandardMaterial({ color: 0xc0392b, roughness: 0.4, metalness: 0.3 });
  const SG = {
    bucket: new THREE.CylinderGeometry(0.27, 0.21, 0.42, 28, 1, true),
    bucketBase: new THREE.CircleGeometry(0.21, 28),
    handle: new THREE.TorusGeometry(0.27, 0.014, 6, 24, Math.PI),
    mud: new THREE.CircleGeometry(1, 28),
    bin: new THREE.CylinderGeometry(0.27, 0.23, 0.72, 24),
    binLid: new THREE.CylinderGeometry(0.29, 0.29, 0.04, 24),
    barrel: new THREE.CylinderGeometry(0.3, 0.3, 0.8, 28),
    barrelLid: new THREE.CylinderGeometry(0.31, 0.31, 0.03, 28),
    hoop: new THREE.TorusGeometry(0.305, 0.018, 6, 32),
  };
  const part = (g, geo, mat, x, y, z, rx = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.x = rx; m.castShadow = true; g.add(m); return m; };
  const hinged = (g, geo, mat, y, r) => { const h = new THREE.Group(); h.position.set(0, y, -r); g.add(h); part(h, geo, mat, 0, 0, r); return h; };
  const mudTop = (g, y, r) => part(g, SG.mud, muck, 0, y, 0, -Math.PI / 2).scale.setScalar(r);
  function makeBucket() {
    const g = new THREE.Group();
    part(g, SG.bucket, bucketMat, 0, 0.21, 0); part(g, SG.bucketBase, bucketMat, 0, 0.005, 0, -Math.PI / 2);
    mudTop(g, 0.37, 0.25);
    g.userData.lid = part(g, SG.handle, chrome, 0, 0.42, 0); g.userData.top = 0.45;
    return g;
  }
  function makeBin() {
    const g = new THREE.Group();
    part(g, SG.bin, binMat, 0, 0.36, 0); mudTop(g, 0.71, 0.25);
    g.userData.lid = hinged(g, SG.binLid, binMat, 0.74, 0.28); g.userData.top = 0.75;
    return g;
  }
  function makeBarrel() {
    const g = new THREE.Group();
    part(g, SG.barrel, barrelMat, 0, 0.4, 0);
    for (const y of [0.14, 0.66]) part(g, SG.hoop, chrome, 0, y, 0, Math.PI / 2);
    mudTop(g, 0.79, 0.28);
    g.userData.lid = hinged(g, SG.barrelLid, chrome, 0.815, 0.3); g.userData.top = 0.8;
    return g;
  }
  // شكل عشوائي كل مرة، بدون ما يتكرر نفس الشكل مرتين ورا بعض
  const SHAPES = [makeToilet, makeBucket, makeBin, makeBarrel]; let lastShape = -1;
  function pickShape() { let i; do i = Math.floor(Math.random() * SHAPES.length); while (i === lastShape); lastShape = i; return SHAPES[i](); }
  // size: حجم الحمّام، reach: لين وين يوصل الرش (متر). onSpray يبدأ مع أول رشة.
  function toilet(x, z, size, reach, onSpray) {
    const g = pickShape(); g.position.set(x, 0, z); g.scale.setScalar(0.001);
    g.rotation.y = Math.atan2(pose.x - x, pose.z - z);   // وجهه للمكنسة
    scene.add(g);
    puff(x, z, 24, 0.8 * size, 2.5); shock(x, z, 1.6 * size, 0x6b4421, 0.5);
    const d = { toilet: g, t: 0, size, reach, onSpray, sprayed: false, x, z, emit: 0, hold: true };
    fx.push(d);
    return d;
  }

  // ---------------------------------------------------------------- المساعد: مكنسة صغيرة تمشي مع المكنسة
  const minis = [];
  // أشكال المساعدين حسب الهدية: مكنسة روبوت (بألوان وأحجام)، ممسحة دوّارة، وماكينة تنظيف أرضيات
  const tintBot = (hex, extra = {}) => () => { const m = robot.clone(true), mat = pearl.clone(); mat.color.set(hex); Object.assign(mat, extra); m.traverse(o => { if (o.material === pearl) o.material = mat; }); return m; };
  const mopMat = new THREE.MeshStandardMaterial({ color: 0xeef6ff, roughness: 0.9 });
  const poleMat = new THREE.MeshStandardMaterial({ color: accent, roughness: 0.4, metalness: 0.3 });
  const yellowMat = new THREE.MeshPhysicalMaterial({ color: 0xf4c430, roughness: 0.35, clearcoat: 0.8 });
  const tankMat = new THREE.MeshPhysicalMaterial({ color: 0x4aa8ff, roughness: 0.2, transparent: true, opacity: 0.85, clearcoat: 1 });
  const HG = {
    pad: new THREE.CylinderGeometry(0.26, 0.28, 0.06, 24), strand: new THREE.BoxGeometry(0.06, 0.02, 0.16),
    pole: new THREE.CylinderGeometry(0.022, 0.022, 1.2, 10), grip: new THREE.SphereGeometry(0.045, 12, 8),
    body: new THREE.BoxGeometry(0.62, 0.42, 0.78), top: new THREE.BoxGeometry(0.5, 0.06, 0.5), tank: new THREE.CylinderGeometry(0.16, 0.16, 0.3, 20),
    post: new THREE.BoxGeometry(0.04, 0.5, 0.04), bar: new THREE.CylinderGeometry(0.025, 0.025, 0.5, 10),
    disk: new THREE.CylinderGeometry(0.26, 0.26, 0.04, 24), wheel: new THREE.CylinderGeometry(0.08, 0.08, 0.06, 16),
  };
  const put = (p, geo, mat, x, y, z, rx = 0, rz = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.x = rx; m.rotation.z = rz; m.castShadow = true; p.add(m); return m; };
  function makeMop() {
    const g = new THREE.Group(), head = new THREE.Group(); head.userData.dir = 1; g.add(head);
    put(head, HG.pad, mopMat, 0, 0.03, 0);
    for (let k = 0; k < 12; k++) { const a = k / 12 * Math.PI * 2, s = put(head, HG.strand, mopMat, Math.cos(a) * 0.3, 0.012, Math.sin(a) * 0.3); s.rotation.y = Math.PI / 2 - a; }
    const th = -0.3, dy = Math.cos(th), dz = Math.sin(th);
    put(g, HG.pole, poleMat, 0, 0.06 + 0.6 * dy, 0.6 * dz, th);
    put(g, HG.grip, poleMat, 0, 0.06 + 1.2 * dy, 1.2 * dz);
    return g;
  }
  function makeScrubber() {
    const g = new THREE.Group();
    put(g, HG.body, yellowMat, 0, 0.27, 0); put(g, HG.top, graphite, 0, 0.51, -0.05); put(g, HG.tank, tankMat, 0, 0.69, -0.1);
    for (const sx of [-0.22, 0.22]) put(g, HG.post, graphite, sx, 0.72, -0.42);
    put(g, HG.bar, graphite, 0, 0.97, -0.42, 0, Math.PI / 2);
    for (const sx of [-0.33, 0.33]) put(g, HG.wheel, graphite, sx, 0.08, -0.28, 0, Math.PI / 2);
    const br = new THREE.Group(); br.position.set(0, 0.03, 0.38); br.userData.dir = 1; g.add(br);
    put(br, HG.disk, bristleMat, 0, 0, 0);
    for (let k = 0; k < 4; k++) { const s = put(br, HG.strand, poleMat, 0, 0.025, 0); s.rotation.y = k * Math.PI / 4; s.scale.set(0.6, 1, 3); }
    return g;
  }
  const HELPER = {
    bot: { make: () => robot.clone(true), size: 0.42, tagY: 0.35 },
    mop: { make: makeMop, size: 0.8, tagY: 1.05 },
    scrubber: { make: makeScrubber, size: 0.75, tagY: 0.85 },
    purple: { make: tintBot(0x7c4dff), size: 0.5, tagY: 0.4 },
    blue: { make: tintBot(0x1e90ff), size: 0.6, tagY: 0.45 },
    gold: { make: tintBot(0xffb300, { metalness: 0.35, roughness: 0.35 }), size: 0.75, tagY: 0.5 },
  };
  function miniBot(x, z, shape = 'bot') {
    const sp = HELPER[shape] || HELPER.bot, m = sp.make(); m.scale.setScalar(0.001);
    const root = new THREE.Group(); root.add(m); root.position.set(x, 0, z); scene.add(root);
    const brs = []; m.traverse(o => { if (o.userData.dir) brs.push(o); });
    const h = { root, body: m, brs, t: 0, out: -1, size: sp.size, tagY: sp.tagY,
      set(px, pz, yaw, speed) { root.position.set(px, 0, pz); root.rotation.y = yaw; h.speed = speed; },
      remove() { if (h.out < 0) { h.out = 0; puff(root.position.x, root.position.z, 14, 0.4, 2); shock(root.position.x, root.position.z, 1.4, accent.getHex(), 0.5); } } };
    minis.push(h);
    shock(x, z, 2, accent.getHex(), 0.6); puff(x, z, 16, 0.4, 2);
    return h;
  }
  const projV = new THREE.Vector3();
  function toScreen(x, y, z) {
    projV.set(x, y, z).project(cam);
    return { x: (projV.x + 1) / 2 * W(), y: (1 - projV.y) / 2 * H(), on: projV.z < 1 && projV.z > -1 };
  }

  // ---------------------------------------------------------------- الكاميرا (من فوق، تتبع الروبوت)
  const camPos = new THREE.Vector3(), camLook = new THREE.Vector3(), camFol = new THREE.Vector3(START.x, 0, START.z);
  const CAM_BACK = 1.75, CAM_UP = 1.05;
  let camYaw = START_YAW, camDist = CAM_BACK;
  let view = 0;   // المنظور: 0 خلف الروبوت، 1 واسع، 2 أوسع (الكاميرا أبعد وأعلى)
  const VIEW_K = [{ b: 1, u: 1, a: 2.4 }, { b: 1.9, u: 1.8, a: 3.2 }, { b: 3, u: 2.7, a: 4.2 }];
  const blockedAt = (x, z) => {
    if (x < -HX + 0.2 || x > HX - 0.2 || z < -HZ + 0.2 || z > HZ - 0.2) return true;
    for (const c of L.colliders) if (x > c.x0 - 0.15 && x < c.x1 + 0.15 && z > c.z0 - 0.15 && z < c.z1 + 0.15) return true;
    return false;
  };
  let shake = 0, maskDirty = false;
  // نرفع لكرت الشاشة الجزء اللي تغيّر من قناع الوساخة بس (بدل 1.2 ميغا كل فريم)
  const dirtyRect = { x0: 1e9, y0: 1e9, x1: -1, y1: -1 };
  let maskFull = true;
  function uploadMask() {
    maskDirty = false;
    const gl = r.getContext(), tp = r.properties.get(mask);
    if (maskFull || !tp.__webglTexture || typeof WebGL2RenderingContext === 'undefined' || !(gl instanceof WebGL2RenderingContext)) { mask.needsUpdate = true; maskFull = false; }
    else {
      const { x0, y0, x1, y1 } = dirtyRect;
      r.state.activeTexture(gl.TEXTURE0); r.state.bindTexture(gl.TEXTURE_2D, tp.__webglTexture);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
      gl.pixelStorei(gl.UNPACK_ROW_LENGTH, GW); gl.pixelStorei(gl.UNPACK_SKIP_PIXELS, x0); gl.pixelStorei(gl.UNPACK_SKIP_ROWS, y0);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, x0, y0, x1 - x0 + 1, y1 - y0 + 1, gl.RG, gl.UNSIGNED_BYTE, maskData);
      gl.pixelStorei(gl.UNPACK_ROW_LENGTH, 0); gl.pixelStorei(gl.UNPACK_SKIP_PIXELS, 0); gl.pixelStorei(gl.UNPACK_SKIP_ROWS, 0);
    }
    dirtyRect.x0 = dirtyRect.y0 = 1e9; dirtyRect.x1 = dirtyRect.y1 = -1;
  }
  const pose = { x: START.x, z: START.z, yaw: START_YAW, speed: 0 };

  const clock = new THREE.Clock();
  let raf = 0, t = 0, paused = false;
  function frame() {
    raf = requestAnimationFrame(frame);
    if (cap) { const now = performance.now(); if (now - lastDraw < 1000 / cap - 3) return; lastDraw = now; }
    const raw = clock.getDelta(), dt = Math.min(raw, 0.05);
    if (paused) { r.render(scene, cam); return; }
    t += dt;
    autoQuality(raw);
    if (opts.onTick) opts.onTick(dt);
    if (maskDirty) uploadMask();

    robotRoot.position.set(pose.x, 0, pose.z); robotRoot.rotation.y = pose.yaw; robotRoot.visible = true;
    brushes.forEach(b => b.rotation.y += b.userData.dir * dt * (10 + 25 * pose.speed));
    lidar.rotation.y += dt * 7;

    for (let i = 0; i < PN; i++) {
      const p = parts[i]; if (p.life <= 0) continue;
      p.life -= dt; p.vy -= 5 * dt; p.x += p.vx * dt; p.y = Math.max(0.02, p.y + p.vy * dt); p.z += p.vz * dt;
      if (p.pull) { p.x += (pose.x - p.x) * dt * 6; p.z += (pose.z - p.z) * dt * 6; }
      partMesh.setMatrixAt(i, p.life > 0 ? m4.compose(v.set(p.x, p.y, p.z), q.setFromEuler(e.set(t * 5, t * 3, 0)), sc.setScalar(Math.max(.2, p.life * 2))) : m4.makeScale(0, 0, 0));
    }
    partMesh.instanceMatrix.needsUpdate = true;
    for (let i = fx.length - 1; i >= 0; i--) {
      const d = fx[i]; d.t += dt;
      if (d.ring) {
        const k = d.t / (d.dur || 0.7); d.ring.scale.setScalar(0.3 + k * d.rad); d.ring.material.opacity = Math.max(0, 1 - k);
        if (k >= 1) { scene.remove(d.ring); d.ring.material.dispose(); fx.splice(i, 1); }
        continue;
      }
      if (d.toilet) {
        const g = d.toilet, k = d.size;
        if (d.t < 0.3) { const u = d.t / 0.3; g.scale.setScalar(k * (u < 0.7 ? u / 0.7 * 1.15 : 1.15 - 0.15 * (u - 0.7) / 0.3)); g.position.y = -0.3 * k * (1 - u); }
        else if (d.t < 1.5) {
          g.scale.setScalar(k); g.position.y = 0;
          g.rotation.z = Math.sin(d.t * 38) * 0.05; g.userData.lid.rotation.x = -0.25 - Math.abs(Math.sin(d.t * 19)) * 0.35;
          if (!d.sprayed) { d.sprayed = true; d.onSpray && d.onSpray(); shake = Math.max(shake, Math.min(0.35, 0.08 + k * 0.05)); }
          // رش طين من الكرسي بكل الاتجاهات (أكثر قدّام)
          d.emit += dt * (110 + 70 * k);
          while (d.emit >= 1) { d.emit--; const a = Math.random() * Math.PI * 2; splash(d.x, (g.userData.top || 0.55) * k, d.z, a, (0.3 + Math.pow(Math.random(), 0.6) * 0.95) * d.reach, Math.min(1.1, 0.55 + k * 0.2)); }
        } else if (d.hold) {   // يبقى واقف لين تنشفط الوساخة اللي رشها
          g.scale.setScalar(k); g.position.y = 0; g.rotation.z = 0; g.userData.lid.rotation.x = -0.25; d.t = 1.5;
        } else {
          const u = Math.min(1, (d.t - 1.5) / 0.25); g.scale.setScalar(k * (1 - u)); g.position.y = -0.3 * k * u; g.rotation.z = 0;
          if (u >= 1) { scene.remove(g); fx.splice(i, 1); }
        }
        continue;
      }
    }
    // قطرات الطين
    for (let i = 0; i < SN; i++) {
      const p = sprays[i]; if (p.life <= 0) continue;
      p.life -= dt; p.vy -= p.g * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
      if (p.life <= 0 || p.y <= 0.02) { p.life = 0; sprayMesh.setMatrixAt(i, m4.makeScale(0, 0, 0)); continue; }
      sprayMesh.setMatrixAt(i, m4.compose(v.set(p.x, p.y, p.z), q.setFromEuler(e.set(t * 7, t * 5, 0)), sc.set(p.s, p.s * (1 + Math.abs(p.vy) * 0.15), p.s)));
    }
    sprayMesh.instanceMatrix.needsUpdate = true;
    // المكانس الصغيرة
    for (let i = minis.length - 1; i >= 0; i--) {
      const h = minis[i]; h.t += dt;
      h.brs.forEach(b => b.rotation.y += b.userData.dir * dt * 30);
      if (h.out >= 0) { h.out += dt; const u = Math.min(1, h.out / 0.35); h.body.scale.setScalar(h.size * (1 - u)); h.root.position.y = u * 0.3; if (u >= 1) { scene.remove(h.root); minis.splice(i, 1); } }
      else h.body.scale.setScalar(h.size * Math.min(1, h.t / 0.3) * (1 + 0.15 * Math.max(0, 1 - h.t / 0.5)));
    }

    // كاميرا قريبة ورا المكنسة (المكنسة تبان كاملة)، تلحق لفّتها بنعومة
    let dy = pose.yaw - camYaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy));
    camYaw += dy * (1 - Math.exp(-dt * 4.5));
    // الكاميرا تلحق مكان المكنسة بنعومة (مرنة) بدل ما تكون ملصوقة فيها
    { const kf = 1 - Math.exp(-dt * 9); camFol.x += (pose.x - camFol.x) * kf; camFol.z += (pose.z - camFol.z) * kf; }
    const fX = Math.sin(camYaw), fZ = Math.cos(camYaw);
    // لو ورا المكنسة رف أو جدار، تقرب الكاميرا بدل ما تدخل فيه
    { const VK = VIEW_K[view], B = CAM_BACK * VK.b;
    let back = B;
    while (back > 0.35 && blockedAt(camFol.x - fX * back, camFol.z - fZ * back)) back -= 0.1;
    camDist += (back - camDist) * (back < camDist ? 1 : 1 - Math.exp(-dt * 3));
    camPos.set(camFol.x - fX * camDist, CAM_UP * VK.u * (0.55 + 0.45 * camDist / B), camFol.z - fZ * camDist);
    camLook.set(pose.x + fX * VK.a, 0.12, pose.z + fZ * VK.a);
    }
    cam.position.copy(camPos);
    if (shake > 0) { cam.position.x += (Math.random() - .5) * shake * 0.4; cam.position.y += (Math.random() - .5) * shake * 0.3; shake = Math.max(0, shake - dt * 0.8); }
    cam.lookAt(camLook);
    sun.position.set(pose.x - SUN_D.x * 30, -SUN_D.y * 30, pose.z - SUN_D.z * 30); sun.target.position.set(pose.x, 0, pose.z);
    r.render(scene, cam);
  }
  const ro = new ResizeObserver(() => { r.setSize(W(), H(), false); cam.aspect = W() / H(); cam.updateProjectionMatrix(); });
  ro.observe(el);
  const onVis = () => { if (document.hidden) { cancelAnimationFrame(raf); raf = 0; } else if (!raf) { clock.getDelta(); perf.n = perf.sum = 0; raf = requestAnimationFrame(frame); } };

  // ---------------------------------------------------------------- الجرافيك حسب قوة الجهاز
  // 0 ضعيف جداً، 1 منخفض، 2 متوسط، 3 عالي، 4 فائق. نخمّن البداية من نوع الجهاز وكرت الشاشة،
  // وبعدها نراقب الفريمات: لو نزلت نخفّض، ولو الجهاز مرتاح نرفع (بدون ما يتأرجح).
  const QUALITY = [
    { pr: 0.5, shadow: 0, far: 40, cap: 30 },              // ضعيف جداً: دقة نص، بدون ظلال، 30 فريم ثابتة
    { pr: 0.75, shadow: 0, far: 60 },
    { pr: 1, shadow: 1024, far: 110 },
    { pr: 1.5, shadow: 2048, far: 200, soft: true },
    { pr: 2, shadow: 4096, far: 300, soft: true },
  ];
  let tier = -1, ceiling = 3, manual = detected.manual !== undefined, cap = 0, lastDraw = 0;
  function setQuality(n) {
    n = Math.max(0, Math.min(4, n)); if (n === tier) return; const Q = QUALITY[n];
    const wasShadow = tier >= 0 && QUALITY[tier].shadow > 0, wasSoft = tier >= 0 && !!QUALITY[tier].soft;
    tier = n;
    r.setPixelRatio(Q.pr < 1 ? Q.pr : Math.min(devicePixelRatio || 1, Q.pr));
    r.setSize(W(), H(), false);
    r.shadowMap.enabled = Q.shadow > 0; r.shadowMap.type = Q.soft ? THREE.PCFSoftShadowMap : THREE.PCFShadowMap;
    sun.castShadow = Q.shadow > 0;
    if (Q.shadow) { sun.shadow.mapSize.set(Q.shadow, Q.shadow); if (sun.shadow.map) { sun.shadow.map.dispose(); sun.shadow.map = null; } }
    if (wasShadow !== Q.shadow > 0 || wasSoft !== !!Q.soft) scene.traverse(o => [].concat(o.material || []).forEach(m => { m.needsUpdate = true; }));
    cap = Q.cap || 0;
    const lod = n >= 3 ? 1 : 0;
    for (const [im, kind] of lodMeshes) {
      if (im.userData.lod === lod) continue; im.userData.lod = lod;
      const old = im.geometry, g = LOD[kind][lod].clone();
      if (old.getAttribute('aAtlas')) g.setAttribute('aAtlas', old.getAttribute('aAtlas'));
      im.geometry = g; old.dispose(); im.computeBoundingSphere();
    }
    cam.far = Q.far; cam.updateProjectionMatrix(); scene.fog.far = Q.far * 0.95; scene.fog.near = Q.far * 0.35;
    if (opts.onQuality) opts.onQuality(n, manual);
  }
  const perf = { n: 0, sum: 0, good: 0, wait: 0 };
  function autoQuality(raw) {
    if (manual || raw > 0.5) return;                          // تبويب رجع من الخلفية: نتجاهل
    perf.sum += raw; perf.n++;
    if (perf.sum < 2) return;
    const fps = perf.n / perf.sum; perf.n = perf.sum = 0;
    if (perf.wait > 0) { perf.wait--; return; }               // نعطي وقت بعد كل تغيير
    const target = cap ? cap - 2 : 45;
    if (fps < target && tier > 0) { const down = fps < 25 && tier > 1 ? 2 : 1; ceiling = tier - down; setQuality(tier - down); perf.good = 0; perf.wait = 1; }
    else if (!cap && fps > 57) { if (++perf.good >= 3 && tier < ceiling) { setQuality(tier + 1); perf.good = 0; perf.wait = 1; } }
    else perf.good = 0;
  }
  ceiling = manual ? 4 : Math.min(4, detected.tier + 1);
  setQuality(startTier);
  document.addEventListener('visibilitychange', onVis);
  raf = requestAnimationFrame(frame); // بعد ما يرجع mountStore عشان اللعبة تملك store

  return {
    layout: L, pose, puff, toilet, miniBot, toScreen, shock, logoCut,
    mask: { data: maskData, W: GW, H: GH, RES,
      // c/r بإحداثيات الشبكة (صف 0 = z سالب)؛ بدون أرقام = القناع كامل
      touch(c0, r0, c1, r1) {
        maskDirty = true;
        if (c0 === undefined) { maskFull = true; return; }
        const y0 = GH - 1 - r1, y1 = GH - 1 - r0;
        dirtyRect.x0 = Math.min(dirtyRect.x0, Math.max(0, c0)); dirtyRect.x1 = Math.max(dirtyRect.x1, Math.min(GW - 1, c1));
        dirtyRect.y0 = Math.min(dirtyRect.y0, Math.max(0, y0)); dirtyRect.y1 = Math.max(dirtyRect.y1, Math.min(GH - 1, y1));
      } },
    stats() { return { calls: r.info.render.calls, triangles: r.info.render.triangles, tier, cap }; },
    bump(a = 0.12) { shake = Math.max(shake, a); },
    setPaused(p) { paused = !!p; },
    get view() { return view; },
    setView(n) { view = ((Math.round(n) || 0) % 3 + 3) % 3; },
    snapCamera() { camYaw = pose.yaw; camDist = CAM_BACK; camFol.set(START.x, 0, START.z); },
    quality: { get tier() { return tier; }, get manual() { return manual; }, gpu: detected.gpu,
      // يدوي (زر G): يدور بين تلقائي ← منخفض ← متوسط ← عالي ← فائق
      cycle() {
        const order = ['auto', 0, 1, 2, 3, 4], cur = manual ? tier + 1 : 0, next = order[(cur + 1) % order.length];
        try { localStorage.setItem('robo-cleaner-quality', String(next)); } catch (e) {}
        if (next === 'auto') { manual = false; ceiling = Math.min(4, detectTier().tier + 1); perf.good = perf.n = perf.sum = 0; const d = detectTier().tier; tier = -1; setQuality(d); }
        else { manual = true; setQuality(next); }
      },
      // من شاشة الإعدادات: 'auto' أو رقم المستوى 0..4
      set(mode) {
        try { localStorage.setItem('robo-cleaner-quality', String(mode)); } catch (e) {}
        if (mode === 'auto') { manual = false; ceiling = Math.min(4, detectTier().tier + 1); perf.good = perf.n = perf.sum = 0; tier = -1; setQuality(detectTier().tier); }
        else { manual = true; ceiling = 4; const n = Math.max(0, Math.min(4, +mode)); if (n === tier && opts.onQuality) opts.onQuality(n, true); setQuality(n); }
      } },
    stop() {
      cancelAnimationFrame(raf); ro.disconnect(); document.removeEventListener('visibilitychange', onVis);
      scene.traverse(o => { o.geometry?.dispose(); [].concat(o.material || []).forEach(m => { for (const k in m) if (m[k]?.isTexture) m[k].dispose(); m.dispose(); }); });
      Object.values(LOD).flat().forEach(g => g.dispose()); envRT.dispose(); r.dispose(); r.domElement.remove();
    },
  };
}
