// روبوت التنظيف — المشهد ثلاثي الأبعاد (سوبر ماركت كبير + الروبوت + الأوساخ).
// هذا الملف «عرض» فقط: يبني المحل ويرسمه ويعطي اللعبة واجهة صغيرة.
// منطق اللعب (الحركة، التصادم، البطارية، النقاط) في robo-game.js.
import * as THREE from 'three';

const FONT = '"IBM Plex Sans Arabic", "Cairo", sans-serif';
export const HX = 48, HZ = 32;               // المحل: x من -48 لـ48، z من -32 لـ32 (96×64 متر)
export const DOCK = { x: 40, z: 30.2, yaw: Math.PI }; // قاعدة الشحن (ملاصقة للجدار الأمامي)

function rng(seed) {
  let s = seed >>> 0;
  return () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

const CATS = [
  ['مشروبات', '#2f80ed', 'bottle'], ['ألبان وأجبان', '#4fc3f7', 'box'], ['مخبوزات', '#d9a55b', 'box'],
  ['معلبات', '#e05555', 'can'], ['حلويات وسناك', '#f2994a', 'box'], ['منظفات', '#27ae60', 'bottle'],
  ['عناية شخصية', '#bb6bd9', 'bottle'], ['أرز وبهارات', '#c0843d', 'box'], ['قهوة وشاي', '#7a4b2a', 'box'],
  ['حبوب الإفطار', '#f2c94c', 'box'], ['مياه وعصائر', '#56ccf2', 'bottle'], ['مستلزمات أطفال', '#ff8fb1', 'box'],
  ['زيوت وصلصات', '#9bbf3a', 'bottle'], ['مجمدات', '#8ecae6', 'box'], ['أدوات منزلية', '#9aa5b1', 'box'],
  ['معكرونة', '#e9c46a', 'box'],
];

// ---------------------------------------------------------------- المخطط
export function buildLayout() {
  const colliders = []; // {x0,x1,z0,z1}
  const box = (cx, cz, hx, hz) => colliders.push({ x0: cx - hx, x1: cx + hx, z0: cz - hz, z1: cz + hz });
  const shelves = [];
  for (let i = 0; i < 8; i++) shelves.push({ x: -40 + i * 4.6 });
  for (let i = 0; i < 8; i++) shelves.push({ x: 7.8 + i * 4.6 });
  shelves.forEach((s, i) => { s.z0 = -20; s.z1 = 6; s.cat = CATS[i % CATS.length]; box(s.x, -7, 0.65, 13); });
  const wallShelf = { x: 46.6, z0: -22, z1: 8 }; box(46.6, -7, 0.6, 15); // رف جداري يمين
  const fridges = { z: -31.2, x0: -44, x1: 44 }; box(0, -31.2, 44, 0.8);
  const counters = []; for (let i = 0; i < 7; i++) { const c = { x: -36 + i * 7, z: 19 }; counters.push(c); box(c.x, c.z, 0.55, 2.1); }
  const bins = []; for (let i = 0; i < 5; i++) { const b = { x: -44.6, z: -17 + i * 5 }; bins.push(b); box(b.x, b.z, 1.25, 1.25); }
  const pillars = [[0, -14], [0, -2], [-24, 13], [0, 13], [24, 13], [-24, -25], [24, -25], [-24, 26], [0, 26]];
  pillars.forEach(([x, z]) => box(x, z, 0.4, 0.4));
  const carts = [[10, 28.6, 0], [10.9, 28.6, 0], [11.8, 28.6, 0], [12.7, 28.6, 0], [-18.2, -2, 0.3], [21.5, 1, -0.4], [-30, 10, 1.2], [33, -24, 2]];
  carts.forEach(([x, z, r]) => { const c = Math.abs(Math.cos(r)), s = Math.abs(Math.sin(r)); box(x, z, 0.35 * c + 0.55 * s, 0.55 * c + 0.35 * s); });
  const signs = [[-4, 10], [4, -24.5], [30, 14], [-12, 22]];
  signs.forEach(([x, z]) => box(x, z, 0.3, 0.3));
  box(DOCK.x, DOCK.z + 0.6, 0.45, 0.3);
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
      const sh = 228 + Math.floor(R() * 12);
      g.fillStyle = `rgb(${sh},${sh - 3},${sh - 9})`; g.fillRect(tx * 256 + 3, ty * 256 + 3, 250, 250);
      for (let k = 0; k < 260; k++) { g.fillStyle = `rgba(${R() < .5 ? '120,110,100' : '255,255,255'},${0.05 + R() * 0.07})`; g.fillRect(tx * 256 + R() * 256, ty * 256 + R() * 256, 2 + R() * 3, 2 + R() * 3); }
    }
    g.fillStyle = '#b8b2a6'; g.fillRect(0, 0, w, 3); g.fillRect(0, 254, w, 4); g.fillRect(0, 0, 3, h); g.fillRect(254, 0, 4, h);
  });
}
function productTex() {
  return cvs(64, 128, (g) => {
    g.fillStyle = '#fff'; g.fillRect(0, 0, 64, 128);
    g.fillStyle = '#cfcfcf'; g.fillRect(0, 44, 64, 40);
    g.fillStyle = '#f4f4f4'; g.beginPath(); g.arc(32, 64, 15, 0, 7); g.fill();
    g.fillStyle = '#a9a9a9'; g.fillRect(0, 108, 64, 6); g.fillRect(8, 20, 48, 6);
  });
}
function fridgeTex() {
  const R = rng(3), cols = ['#ffffff', '#ffd54f', '#e57373', '#81d4fa', '#aed581', '#ffb74d', '#ce93d8'];
  return cvs(256, 256, (g) => {
    g.fillStyle = '#cfe9ff'; g.fillRect(0, 0, 256, 256);
    for (let r = 0; r < 4; r++) {
      const y = 20 + r * 60; g.fillStyle = '#9fb9cc'; g.fillRect(0, y + 44, 256, 5);
      for (let x = 4; x < 252;) { const bw = 10 + R() * 14; g.fillStyle = cols[Math.floor(R() * cols.length)]; g.fillRect(x, y + 44 - (22 + R() * 18), bw, 40); x += bw + 3; }
    }
    g.fillStyle = 'rgba(255,255,255,.35)'; g.fillRect(0, 0, 256, 256);
    g.fillStyle = '#7d8a96'; g.fillRect(0, 0, 6, 256); g.fillRect(250, 0, 6, 256);
  });
}
function blobPath(g, cx, cy, r, R, n = 14, j = 0.35) {
  g.beginPath();
  const pts = []; for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2; const rr = r * (1 - j / 2 + R() * j); pts.push([cx + Math.cos(a) * rr, cy + Math.sin(a) * rr]); }
  for (let i = 0; i <= n; i++) { const p = pts[i % n], q = pts[(i + 1) % n]; const mx = (p[0] + q[0]) / 2, my = (p[1] + q[1]) / 2; i ? g.quadraticCurveTo(p[0], p[1], mx, my) : g.moveTo(mx, my); }
  g.closePath();
}
function dirtTex(kind) {
  const R = rng(kind.length * 99);
  return cvs(128, 128, (g) => {
    if (kind === 'mud') {
      g.fillStyle = 'rgba(92,64,38,.85)'; blobPath(g, 64, 64, 40, R, 16, .5); g.fill();
      for (let i = 0; i < 10; i++) { g.fillStyle = `rgba(70,46,26,${.5 + R() * .4})`; blobPath(g, 30 + R() * 68, 30 + R() * 68, 5 + R() * 12, R, 9, .6); g.fill(); }
      for (let i = 0; i < 12; i++) { g.fillStyle = 'rgba(92,64,38,.8)'; g.beginPath(); g.arc(10 + R() * 108, 10 + R() * 108, 2 + R() * 4, 0, 7); g.fill(); }
    } else if (kind === 'spill') {
      const gr = g.createRadialGradient(64, 64, 6, 64, 64, 56); gr.addColorStop(0, 'rgba(255,170,30,.85)'); gr.addColorStop(1, 'rgba(230,120,10,.65)');
      g.fillStyle = gr; blobPath(g, 64, 64, 48, R, 18, .45); g.fill();
      g.fillStyle = 'rgba(255,255,255,.55)'; g.beginPath(); g.ellipse(48, 46, 14, 5, -.6, 0, 7); g.fill();
      for (let i = 0; i < 6; i++) { g.fillStyle = 'rgba(240,140,20,.75)'; g.beginPath(); g.arc(8 + R() * 112, 8 + R() * 112, 2 + R() * 5, 0, 7); g.fill(); }
    } else if (kind === 'crumbs') {
      for (let i = 0; i < 90; i++) { const a = R() * 7, d = Math.sqrt(R()) * 52; g.fillStyle = ['#b07a3e', '#d9a55b', '#8a5a2b', '#f0d29a'][i % 4]; g.beginPath(); g.ellipse(64 + Math.cos(a) * d, 64 + Math.sin(a) * d, 2 + R() * 3, 1.5 + R() * 2, R() * 3, 0, 7); g.fill(); }
    } else { // paper: أوراق وأغلفة
      const cols = ['#ffffff', '#ffe082', '#ef9a9a', '#90caf9'];
      for (let i = 0; i < 6; i++) {
        g.save(); g.translate(20 + R() * 88, 20 + R() * 88); g.rotate(R() * 7);
        g.fillStyle = cols[i % 4]; g.beginPath(); g.moveTo(-14, -10); g.lineTo(12 + R() * 6, -12); g.lineTo(14, 9); g.lineTo(-10, 12 + R() * 4); g.closePath(); g.fill();
        g.strokeStyle = 'rgba(0,0,0,.25)'; g.lineWidth = 1.5; g.stroke(); g.restore();
      }
    }
  });
}
function labelCanvas(text, bg, fg = '#fff', w = 512, h = 128, size = 62) {
  return cvs(w, h, (g) => {
    g.fillStyle = bg; const r = 26; g.beginPath(); g.roundRect(4, 4, w - 8, h - 8, r); g.fill();
    g.strokeStyle = 'rgba(255,255,255,.85)'; g.lineWidth = 5; g.stroke();
    g.direction = 'rtl'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = fg;
    g.font = `700 ${size}px ${FONT}`; g.fillText(text, w / 2, h / 2 + 4, w - 40);
  });
}

// ---------------------------------------------------------------- التركيب
export function mountStore(el, opts = {}) {
  const accent = new THREE.Color(opts.accent || '#2ee6c5');
  const L = buildLayout();
  const W = () => el.clientWidth || innerWidth, H = () => el.clientHeight || innerHeight;
  const r = new THREE.WebGLRenderer({ antialias: true });
  r.setPixelRatio(Math.min(devicePixelRatio, 1.5));
  r.setSize(W(), H(), false);
  r.outputColorSpace = THREE.SRGBColorSpace; r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 1.05;
  r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFSoftShadowMap;
  Object.assign(r.domElement.style, { width: '100%', height: '100%', display: 'block' });
  el.appendChild(r.domElement);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x2a2f38);
  scene.fog = new THREE.Fog(0x2a2f38, 40, 120);
  const cam = new THREE.PerspectiveCamera(55, W() / H(), 0.05, 300);
  cam.position.set(40, 6, 24);

  scene.add(new THREE.HemisphereLight(0xfff8ee, 0x8a8478, 1.35));
  const sun = new THREE.DirectionalLight(0xffffff, 1.6);
  sun.castShadow = true; sun.shadow.mapSize.set(1024, 1024); sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.02;
  Object.assign(sun.shadow.camera, { left: -16, right: 16, top: 16, bottom: -16, near: 1, far: 60 });
  scene.add(sun, sun.target);

  // الأرضية
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(HX * 2, HZ * 2),
    new THREE.MeshStandardMaterial({ map: tex(floorTex(), [HX, HZ]), roughness: 0.32, metalness: 0.05 }));
  floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; scene.add(floor);
  // دواسة المدخل
  const mat = new THREE.Mesh(new THREE.PlaneGeometry(14, 3), new THREE.MeshStandardMaterial({ color: 0x3b3f46, roughness: 1 }));
  mat.rotation.x = -Math.PI / 2; mat.position.set(26, 0.004, 30.4); mat.receiveShadow = true; scene.add(mat);

  // الجدران
  const wallMat = new THREE.MeshStandardMaterial({ color: 0xf1ede4, roughness: 0.9 });
  const stripeMat = new THREE.MeshStandardMaterial({ color: accent, roughness: 0.6, emissive: accent, emissiveIntensity: 0.15 });
  const WH = 5.5;
  const addWall = (cx, cz, sx, sz) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(sx, WH, sz), wallMat); m.position.set(cx, WH / 2, cz); m.receiveShadow = true; scene.add(m);
    const s = new THREE.Mesh(new THREE.BoxGeometry(sx + 0.02, 0.35, sz + 0.02), stripeMat); s.position.set(cx, 1.1, cz); scene.add(s);
  };
  addWall(0, -HZ - 0.2, HX * 2 + 0.8, 0.4); addWall(-HX - 0.2, 0, 0.4, HZ * 2); addWall(HX + 0.2, 0, 0.4, HZ * 2);
  addWall(-15, HZ + 0.2, 66.4, 0.4); addWall(41.5, HZ + 0.2, 13.4, 0.4);
  const glass = new THREE.Mesh(new THREE.BoxGeometry(16, WH, 0.1), new THREE.MeshStandardMaterial({ color: 0x9fd4ff, transparent: true, opacity: 0.25, roughness: 0.05 }));
  glass.position.set(26.9, WH / 2, HZ + 0.2); scene.add(glass);
  const entry = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex(labelCanvas('المدخل', '#1f7a5a')), depthWrite: false }));
  entry.scale.set(4, 1, 1); entry.position.set(26.9, 4.6, HZ - 0.4); scene.add(entry);

  // كل الأثاث الصلب = InstancedMesh واحد (مكعب بلون لكل نسخة)
  const furn = [];
  const F = (x, y, z, sx, sy, sz, color, ry = 0) => furn.push({ x, y, z, sx, sy, sz, color, ry });
  const R = rng(42);
  const products = [], bottles = [];
  const fillSide = (x0, x1z, face, cat, levels, along) => {
    // along: 'z' (رف عمودي) — نصف الرف المواجه لـ face (+1/-1 على x)
    const [z0, z1] = x1z; const ys = levels;
    const base = new THREE.Color(cat[1]);
    for (const y of ys) {
      for (let z = z0 + 0.2; z < z1 - 0.2;) {
        const w = 0.22 + R() * 0.18, h = 0.2 + R() * 0.24, d = 0.28;
        const col = base.clone().offsetHSL((R() - .5) * .12, (R() - .5) * .3, (R() - .5) * .3);
        if (R() < 0.18) col.setHSL(R(), .55, .5);
        const kind = cat[2];
        const px = x0 + face * 0.32;
        if (kind === 'bottle' || (kind === 'can' && R() < .9)) {
          const rr = kind === 'can' ? 0.08 : 0.07 + R() * 0.04, hh = kind === 'can' ? 0.16 : 0.24 + R() * 0.16;
          for (let k = 0; k < 2 && z < z1 - 0.2; k++) { bottles.push({ x: px, y: y + hh / 2, z: z + rr, r: rr, h: hh, col }); z += rr * 2 + 0.03; }
        } else { products.push({ x: px, y: y + h / 2, z: z + w / 2, sx: d, sy: h, sz: w, col }); z += w + 0.03; }
      }
    }
  };
  const SHELF_Y = [0.12, 0.6, 1.08, 1.56];
  for (const s of L.shelves) {
    const len = s.z1 - s.z0, cz = (s.z0 + s.z1) / 2;
    F(s.x, 0.06, cz, 1.3, 0.12, len, '#3a3f47');            // القاعدة
    F(s.x, 1.15, cz, 0.08, 2.1, len, '#d8d8d8');             // اللوح الخلفي
    for (const y of SHELF_Y.slice(1)) F(s.x, y - 0.02, cz, 1.3, 0.04, len, '#c9ccd1');
    F(s.x, 2.2, cz, 1.3, 0.04, len, '#c9ccd1');
    F(s.x, 2.32, cz, 1.34, 0.2, len, s.cat[1]);             // شريط الفئة فوق الرف
    for (const zz of [s.z0, s.z1]) F(s.x, 1.2, zz, 1.34, 2.4, 0.08, '#9aa1aa'); // أطراف
    // واجهة طرفية (End cap) ملونة
    F(s.x, 0.7, s.z1 + 0.05, 1.0, 1.3, 0.06, s.cat[1]);
    fillSide(s.x, [s.z0, s.z1], 1, s.cat, SHELF_Y); fillSide(s.x, [s.z0, s.z1], -1, s.cat, SHELF_Y);
  }
  { const s = L.wallShelf, len = s.z1 - s.z0, cz = (s.z0 + s.z1) / 2;
    F(s.x, 0.06, cz, 1.1, 0.12, len, '#3a3f47'); F(s.x + 0.5, 1.2, cz, 0.08, 2.4, len, '#d8d8d8');
    for (const y of SHELF_Y.slice(1)) F(s.x, y - 0.02, cz, 1.1, 0.04, len, '#c9ccd1');
    F(s.x, 2.45, cz, 1.14, 0.25, len, '#d9a55b');
    fillSide(s.x + 0.3, [s.z0, s.z1], -1, ['مخبوزات', '#d9a55b', 'box'], SHELF_Y); }
  // الثلاجات
  const FR = L.fridges, fridgeN = 22, fw = (FR.x1 - FR.x0) / fridgeN;
  const fridgeGlass = [];
  for (let i = 0; i < fridgeN; i++) {
    const x = FR.x0 + fw * (i + .5);
    F(x, 1.25, FR.z - 0.1, fw - 0.05, 2.5, 1.4, '#eef1f4');
    F(x, 2.62, FR.z + 0.2, fw - 0.05, 0.26, 1.2, i % 2 ? '#1e88e5' : '#1565c0');
    fridgeGlass.push({ x, y: 1.25, z: FR.z + 0.62, w: fw - 0.25 });
  }
  // الكاشيرات
  for (const c of L.counters) {
    F(c.x, 0.45, c.z, 1.1, 0.9, 4.2, '#30343b'); F(c.x, 0.92, c.z, 1.2, 0.05, 4.3, '#bfc5cc');
    F(c.x + 0.1, 0.95, c.z - 0.6, 0.9, 0.02, 2.2, '#15171a');                 // سير
    F(c.x - 0.2, 1.15, c.z + 1.3, 0.3, 0.4, 0.4, '#20232a');                  // شاشة
    F(c.x, 2.1, c.z + 2.0, 0.08, 2.4, 0.08, '#9aa1aa'); F(c.x, 3.3, c.z + 2.0, 0.5, 0.5, 0.1, '#ffffff');
  }
  // صناديق الخضار والفواكه
  const fruitCols = ['#d63031', '#f39c12', '#f1c40f', '#6ab04c', '#e84393'];
  const fruits = [];
  L.bins.forEach((b, i) => {
    F(b.x, 0.4, b.z, 2.4, 0.8, 2.4, '#8d6e4c'); F(b.x, 0.82, b.z, 2.2, 0.04, 2.2, '#5d4630');
    for (let k = 0; k < 90; k++) { const a = R() * 7, d = Math.sqrt(R()) * 0.95; fruits.push({ x: b.x + Math.cos(a) * d, y: 0.92 + (1 - d) * 0.35 + R() * 0.08, z: b.z + Math.sin(a) * d, col: new THREE.Color(fruitCols[i]).offsetHSL(0, 0, (R() - .5) * .15) }); }
  });
  // الأعمدة
  for (const [x, z] of L.pillars) { F(x, WH / 2, z, 0.8, WH, 0.8, '#e2ddd3'); F(x, 1.1, z, 0.82, 0.35, 0.82, '#' + accent.getHexString()); }
  // عربات التسوق
  for (const [x, z, ry] of L.carts) {
    F(x, 0.62, z, 0.6, 0.45, 0.95, '#b0b8c1', ry); F(x, 0.25, z, 0.5, 0.05, 0.85, '#7c8590', ry);
    const hx = x + Math.sin(ry) * -0.5, hz = z + Math.cos(ry) * -0.5; F(hx, 0.95, hz, 0.6, 0.05, 0.05, '#e53935', ry);
    for (const [ox, oz] of [[-.22, -.35], [.22, -.35], [-.22, .35], [.22, .35]]) {
      const c = Math.cos(ry), s = Math.sin(ry); F(x + ox * c + oz * s, 0.06, z - ox * s + oz * c, 0.06, 0.12, 0.12, '#222', ry);
    }
  }
  // قاعدة الشحن
  F(DOCK.x, 0.25, DOCK.z + 0.6, 0.9, 0.5, 0.35, '#20232a');
  F(DOCK.x, 0.02, DOCK.z - 0.1, 1.2, 0.02, 1.2, '#2b2f36');

  const furnMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ roughness: 0.6, metalness: 0.15 }), furn.length);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), v = new THREE.Vector3(), sc = new THREE.Vector3(), col = new THREE.Color();
  furn.forEach((f, i) => { q.setFromEuler(e.set(0, f.ry, 0)); m4.compose(v.set(f.x, f.y, f.z), q, sc.set(f.sx, f.sy, f.sz)); furnMesh.setMatrixAt(i, m4); furnMesh.setColorAt(i, col.set(f.color)); });
  furnMesh.castShadow = true; furnMesh.receiveShadow = true; scene.add(furnMesh);

  const pTex = tex(productTex());
  const prodMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ map: pTex, roughness: 0.55 }), products.length);
  products.forEach((p, i) => { m4.compose(v.set(p.x, p.y, p.z), q.identity(), sc.set(p.sx, p.sy, p.sz)); prodMesh.setMatrixAt(i, m4); prodMesh.setColorAt(i, p.col); });
  prodMesh.receiveShadow = true; scene.add(prodMesh);
  const botMesh = new THREE.InstancedMesh(new THREE.CylinderGeometry(1, 1, 1, 10), new THREE.MeshStandardMaterial({ map: pTex, roughness: 0.3 }), bottles.length);
  bottles.forEach((p, i) => { m4.compose(v.set(p.x, p.y, p.z), q.identity(), sc.set(p.r, p.h, p.r)); botMesh.setMatrixAt(i, m4); botMesh.setColorAt(i, p.col); });
  botMesh.receiveShadow = true; scene.add(botMesh);
  const fruitMesh = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.11, 1), new THREE.MeshStandardMaterial({ roughness: 0.35 }), fruits.length);
  fruits.forEach((p, i) => { m4.compose(v.set(p.x, p.y, p.z), q.identity(), sc.set(1, 1, 1)); fruitMesh.setMatrixAt(i, m4); fruitMesh.setColorAt(i, p.col); });
  scene.add(fruitMesh);
  const glassMesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshStandardMaterial({ map: tex(fridgeTex()), emissive: 0xffffff, emissiveMap: null, emissiveIntensity: 0.0, roughness: 0.08, metalness: 0.2 }), fridgeGlass.length);
  glassMesh.material.emissive = new THREE.Color(0x335566);
  fridgeGlass.forEach((g, i) => { m4.compose(v.set(g.x, g.y, g.z), q.identity(), sc.set(g.w, 2.2, 1)); glassMesh.setMatrixAt(i, m4); });
  scene.add(glassMesh);
  // إضاءات السقف (ألواح مضيئة)
  const lights = [];
  for (let x = -40; x <= 40; x += 8) for (let z = -26; z <= 26; z += 6.5) lights.push([x, z]);
  const lightMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(0.5, 0.08, 3.5), new THREE.MeshBasicMaterial({ color: 0xfffbe8 }), lights.length);
  lights.forEach(([x, z], i) => { m4.compose(v.set(x, 5.6, z), q.identity(), sc.set(1, 1, 1)); lightMesh.setMatrixAt(i, m4); });
  scene.add(lightMesh);
  // لافتات تنبيه «أرضية مبللة»
  const cone = new THREE.InstancedMesh(new THREE.ConeGeometry(0.28, 0.7, 4), new THREE.MeshStandardMaterial({ color: 0xffd400, roughness: 0.5 }), L.signs.length);
  L.signs.forEach(([x, z], i) => { m4.compose(v.set(x, 0.35, z), q.setFromEuler(e.set(0, i, 0)), sc.set(1, 1, 1)); cone.setMatrixAt(i, m4); });
  cone.castShadow = true; scene.add(cone);
  // لافتات الأقسام المعلّقة
  const signSprites = [];
  for (const s of L.shelves) {
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex(labelCanvas(s.cat[0], s.cat[1])), depthWrite: false }));
    sp.scale.set(3.6, 0.9, 1); sp.position.set(s.x, 3.4, (s.z0 + s.z1) / 2); scene.add(sp); signSprites.push(sp);
  }
  [['ثلاجات', -20, -29.5, '#1565c0'], ['خضار وفواكه', -44.6, 9, '#2e7d32'], ['الكاشير', -15, 23, '#30343b'], ['مخبز', 46, 9, '#a0522d']].forEach(([t, x, z, c]) => {
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex(labelCanvas(t, c)), depthWrite: false })); sp.scale.set(3.6, 0.9, 1); sp.position.set(x, 3.6, z); scene.add(sp);
  });
  const dockSign = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex(labelCanvas('⚡ الشحن', '#0f9d8a')), depthWrite: false }));
  dockSign.scale.set(2.2, 0.55, 1); dockSign.position.set(DOCK.x, 1.4, DOCK.z + 0.6); scene.add(dockSign);
  const dockGlow = new THREE.Mesh(new THREE.RingGeometry(0.7, 0.85, 40), new THREE.MeshBasicMaterial({ color: accent, transparent: true, opacity: 0.7 }));
  dockGlow.rotation.x = -Math.PI / 2; dockGlow.position.set(DOCK.x, 0.035, DOCK.z - 0.1); scene.add(dockGlow);

  // ---------------------------------------------------------------- الروبوت
  const robot = new THREE.Group(); scene.add(robot);
  const white = new THREE.MeshStandardMaterial({ color: 0xf5f6f8, roughness: 0.25, metalness: 0.1 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x1d2026, roughness: 0.15, metalness: 0.3 });
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.44, 0.11, 48), white); body.position.y = 0.075; body.castShadow = true; robot.add(body);
  const top = new THREE.Mesh(new THREE.CylinderGeometry(0.37, 0.37, 0.015, 48), dark); top.position.y = 0.135; robot.add(top);
  const bumper = new THREE.Mesh(new THREE.CylinderGeometry(0.447, 0.447, 0.07, 40, 1, true, -Math.PI / 2, Math.PI), new THREE.MeshStandardMaterial({ color: 0x3a3f47, roughness: 0.6, side: THREE.DoubleSide }));
  bumper.position.y = 0.065; robot.add(bumper);
  const lidar = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.095, 0.06, 24), white); lidar.position.set(0, 0.17, -0.12); robot.add(lidar);
  const lidarTop = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.012, 24), dark); lidarTop.position.set(0, 0.205, -0.12); robot.add(lidarTop);
  const ledMat = new THREE.MeshBasicMaterial({ color: accent });
  const led = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.011, 6, 48), ledMat); led.rotation.x = Math.PI / 2; led.position.y = 0.145; robot.add(led);
  const eye = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.02, 0.02), ledMat); eye.position.set(0, 0.1, 0.443); robot.add(eye);
  const brushes = [];
  for (const sx of [-1, 1]) {
    const b = new THREE.Group(); b.position.set(sx * 0.3, 0.015, 0.3);
    for (let k = 0; k < 3; k++) { const br = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.006, 0.012), new THREE.MeshStandardMaterial({ color: 0x2a2a2a })); br.rotation.y = k * Math.PI / 3; b.add(br); }
    b.userData.dir = sx; robot.add(b); brushes.push(b);
  }
  const zone = new THREE.Mesh(new THREE.RingGeometry(0.62, 0.7, 48), new THREE.MeshBasicMaterial({ color: accent, transparent: true, opacity: 0.35, depthWrite: false }));
  zone.rotation.x = -Math.PI / 2; zone.position.y = 0.02; robot.add(zone);
  const arrow = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.42, 4), new THREE.MeshBasicMaterial({ color: 0xffd400 }));
  arrow.rotation.x = Math.PI / 2; const arrowWrap = new THREE.Group(); arrowWrap.add(arrow); arrow.position.z = 0.2; scene.add(arrowWrap); arrowWrap.visible = false;
  const nameSp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex(labelCanvas('روبو 🤖', '#0f9d8a', '#fff', 384, 112, 56)), depthWrite: false }));
  nameSp.scale.set(0.95, 0.28, 1); nameSp.position.y = 0.62; robot.add(nameSp);

  // ---------------------------------------------------------------- الأوساخ
  const DIRT_KINDS = ['mud', 'spill', 'crumbs', 'paper'];
  const CAP = 500;
  const dirtMesh = {}, free = {}, plane = new THREE.PlaneGeometry(1, 1); plane.rotateX(-Math.PI / 2);
  DIRT_KINDS.forEach((k, i) => {
    const mtl = new THREE.MeshStandardMaterial({ map: tex(dirtTex(k)), transparent: true, depthWrite: false, roughness: k === 'spill' ? 0.08 : 0.9, metalness: k === 'spill' ? 0.2 : 0, polygonOffset: true, polygonOffsetFactor: -1 - i, polygonOffsetUnits: -1 - i });
    const im = new THREE.InstancedMesh(plane, mtl, CAP); im.receiveShadow = true; im.renderOrder = 1 + i;
    im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    const zero = new THREE.Matrix4().makeScale(0, 0, 0);
    for (let j = 0; j < CAP; j++) im.setMatrixAt(j, zero);
    im.frustumCulled = false; scene.add(im); dirtMesh[k] = im; free[k] = Array.from({ length: CAP }, (_, j) => CAP - 1 - j);
  });
  const dirt = {
    add(kind, x, z, size, rot) {
      const idx = free[kind].pop(); if (idx === undefined) return null;
      const h = { kind, idx, x, z, size, rot }; dirt.set(h, 1); return h;
    },
    set(h, k) {
      const s = h.size * (0.3 + 0.7 * k);
      m4.compose(v.set(h.x, 0.008, h.z), q.setFromEuler(e.set(0, h.rot, 0)), sc.set(s, 1, s));
      dirtMesh[h.kind].setMatrixAt(h.idx, m4); dirtMesh[h.kind].instanceMatrix.needsUpdate = true;
    },
    remove(h) { dirtMesh[h.kind].setMatrixAt(h.idx, m4.makeScale(0, 0, 0)); dirtMesh[h.kind].instanceMatrix.needsUpdate = true; free[h.kind].push(h.idx); },
  };

  // جزيئات الشفط (مجمّعة)
  const PN = 80, parts = [];
  const partMesh = new THREE.InstancedMesh(new THREE.TetrahedronGeometry(0.035), new THREE.MeshBasicMaterial({ color: 0xffffff }), PN);
  partMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); partMesh.frustumCulled = false; scene.add(partMesh);
  for (let i = 0; i < PN; i++) { parts.push({ life: 0 }); partMesh.setMatrixAt(i, m4.makeScale(0, 0, 0)); }
  let pi = 0;
  function puff(x, z, color, n = 14) {
    for (let k = 0; k < n; k++) {
      const p = parts[pi = (pi + 1) % PN]; const a = Math.random() * 7, sp = 0.6 + Math.random() * 1.6;
      Object.assign(p, { life: 0.7 + Math.random() * 0.4, x, y: 0.05, z, vx: Math.cos(a) * sp, vy: 1 + Math.random() * 2, vz: Math.sin(a) * sp });
      partMesh.setColorAt(pi, col.set(color)); partMesh.instanceColor.needsUpdate = true;
    }
  }
  // أشياء تطيح من فوق (رميات المشاهدين) + اسم المشاهد
  const drops = [];
  const dropGeo = new THREE.BoxGeometry(0.22, 0.3, 0.22);
  function drop(x, z, color, label, onLand) {
    const m = new THREE.Mesh(dropGeo, new THREE.MeshStandardMaterial({ color })); m.position.set(x, 4.5, z); m.castShadow = true; scene.add(m);
    let sp = null;
    if (label) { sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex(labelCanvas(label, 'rgba(20,22,28,.85)', '#ffd54f', 640, 128, 54)), depthWrite: false })); sp.scale.set(3.2, 0.64, 1); sp.position.set(x, 2.9, z); scene.add(sp); }
    drops.push({ m, sp, vy: 0, t: 0, onLand, landed: false });
  }

  // ---------------------------------------------------------------- الكاميرا
  let camMode = 'chase';
  const camPos = new THREE.Vector3(), camLook = new THREE.Vector3(), tgtPos = new THREE.Vector3(), tgtLook = new THREE.Vector3();
  let shake = 0, snapCam = true;
  const pose = { x: DOCK.x, z: DOCK.z - 1.5, yaw: Math.PI };

  // ---------------------------------------------------------------- الحلقة
  const clock = new THREE.Clock();
  let raf = 0, t = 0, fx = { spin: 0, turbo: false, state: 'ok', arrowTo: null };
  function frame() {
    raf = requestAnimationFrame(frame);
    const dt = Math.min(clock.getDelta(), 0.05); t += dt;
    if (opts.onTick) opts.onTick(dt);

    robot.position.set(pose.x, 0, pose.z); robot.rotation.y = pose.yaw;
    brushes.forEach(b => b.rotation.y += b.userData.dir * dt * (8 + 22 * fx.spin));
    lidar.rotation.y += dt * 6;
    const lc = fx.state === 'lowbat' ? (Math.sin(t * 8) > 0 ? 0xff3b3b : 0x551111) : fx.state === 'full' ? 0xff9800 : fx.state === 'charging' ? (Math.sin(t * 3) > 0 ? 0x4cff7a : 0x1d6b33) : fx.turbo ? 0xff40ff : accent.getHex();
    ledMat.color.setHex(lc);
    zone.material.color.setHex(lc); zone.material.opacity = 0.25 + 0.15 * Math.sin(t * 4) + (fx.turbo ? 0.2 : 0);
    zone.scale.setScalar(fx.turbo ? 1.35 : 1);
    dockGlow.material.opacity = 0.45 + 0.35 * Math.sin(t * 3);
    if (fx.arrowTo) {
      arrowWrap.visible = true; arrowWrap.position.set(pose.x, 0.9 + Math.sin(t * 5) * 0.08, pose.z);
      arrowWrap.rotation.y = Math.atan2(fx.arrowTo.x - pose.x, fx.arrowTo.z - pose.z);
    } else arrowWrap.visible = false;

    // جزيئات
    for (let i = 0; i < PN; i++) {
      const p = parts[i]; if (p.life <= 0) continue;
      p.life -= dt; p.vy -= 6 * dt; p.x += p.vx * dt; p.y = Math.max(0.02, p.y + p.vy * dt); p.z += p.vz * dt;
      // تنسحب نحو الروبوت
      p.x += (pose.x - p.x) * dt * 3; p.z += (pose.z - p.z) * dt * 3;
      partMesh.setMatrixAt(i, p.life > 0 ? m4.compose(v.set(p.x, p.y, p.z), q.setFromEuler(e.set(t * 5, t * 3, 0)), sc.setScalar(Math.max(.2, p.life))) : m4.makeScale(0, 0, 0));
    }
    partMesh.instanceMatrix.needsUpdate = true;
    // رميات
    for (let i = drops.length - 1; i >= 0; i--) {
      const d = drops[i]; d.t += dt;
      if (!d.landed) {
        d.vy -= 14 * dt; d.m.position.y += d.vy * dt; d.m.rotation.x += dt * 6; d.m.rotation.z += dt * 4;
        if (d.m.position.y <= 0.15) { d.landed = true; d.m.visible = false; d.onLand && d.onLand(); shake = Math.max(shake, 0.05); }
      }
      if (d.sp) d.sp.material.opacity = Math.min(1, 3.2 - d.t);
      if (d.t > 3.2) { scene.remove(d.m); d.m.material.dispose(); if (d.sp) { scene.remove(d.sp); d.sp.material.map.dispose(); d.sp.material.dispose(); } drops.splice(i, 1); }
    }

    lightMesh.visible = camMode === 'chase'; // من فوق تبان ألواح السقف كأنها خطوط بالأرض
    // الكاميرا
    const fwdX = Math.sin(pose.yaw), fwdZ = Math.cos(pose.yaw);
    if (camMode === 'chase') { tgtPos.set(pose.x - fwdX * 3.3, 2.7, pose.z - fwdZ * 3.3); tgtLook.set(pose.x + fwdX * 2.2, 0.2, pose.z + fwdZ * 2.2); }
    else if (camMode === 'top') { tgtPos.set(pose.x, 13, pose.z + 6); tgtLook.set(pose.x, 0, pose.z); }
    else { tgtPos.set(0, 62, 52); tgtLook.set(0, 0, 2); }
    tgtPos.x = Math.max(-HX + 0.6, Math.min(HX - 0.6, tgtPos.x)); tgtPos.z = Math.max(-HZ + 0.6, Math.min(camMode === 'overview' ? 80 : HZ - 0.6, tgtPos.z));
    const k = snapCam ? 1 : 1 - Math.exp(-dt * (camMode === 'chase' ? 4.5 : 3));
    camPos.lerp(tgtPos, k); camLook.lerp(tgtLook, snapCam ? 1 : 1 - Math.exp(-dt * 7)); snapCam = false;
    cam.position.copy(camPos);
    if (shake > 0) { cam.position.x += (Math.random() - .5) * shake; cam.position.y += (Math.random() - .5) * shake; shake = Math.max(0, shake - dt * 0.6); }
    cam.lookAt(camLook);
    // الظل يتبع الروبوت
    const fx0 = camMode === 'overview' ? 0 : pose.x, fz0 = camMode === 'overview' ? 0 : pose.z;
    sun.position.set(fx0 + 9, 22, fz0 + 7); sun.target.position.set(fx0, 0, fz0);
    sun.shadow.camera.left = sun.shadow.camera.bottom = camMode === 'overview' ? -55 : -16;
    sun.shadow.camera.right = sun.shadow.camera.top = camMode === 'overview' ? 55 : 16; sun.shadow.camera.updateProjectionMatrix();
    r.render(scene, cam);
  }
  const ro = new ResizeObserver(() => { r.setSize(W(), H(), false); cam.aspect = W() / H(); cam.updateProjectionMatrix(); });
  ro.observe(el);
  const onVis = () => { if (document.hidden) { cancelAnimationFrame(raf); raf = 0; } else if (!raf) { clock.getDelta(); raf = requestAnimationFrame(frame); } };
  document.addEventListener('visibilitychange', onVis);
  raf = requestAnimationFrame(frame); // بعد ما يرجع mountStore عشان اللعبة تملك store

  return {
    layout: L,
    pose, dirt, puff, drop,
    setFx(o) { Object.assign(fx, o); },
    bump(a = 0.12) { shake = Math.max(shake, a); },
    setCameraMode(m) { camMode = m; },
    getCameraMode() { return camMode; },
    snapCamera() { snapCam = true; },
    stop() {
      cancelAnimationFrame(raf); ro.disconnect(); document.removeEventListener('visibilitychange', onVis);
      scene.traverse(o => { o.geometry?.dispose(); [].concat(o.material || []).forEach(m => { for (const k in m) if (m[k]?.isTexture) m[k].dispose(); m.dispose(); }); });
      r.dispose(); r.domElement.remove();
    },
  };
}
