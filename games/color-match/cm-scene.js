/**
 * «طابق اللون» — مشهد شاشة البث ثلاثي الأبعاد (Three.js 0.160).
 *
 * مرسم دافي: أرضية خشب عليها بقع ألوان، وجدار طوب ورا عليه لوحات ونوافذ، ولمبات معلّقة.
 * كل لاعب واقف عند حامل رسم (easel) فيه لوحته، لابس لبس رسّام فوق شخصيته: مريلة ملطّخة
 * ألوان، وبيريه، وبقع ألوان على يديه وخده، وفرشاة بيمينه ولوحة ألوان بيساره.
 *
 * الشخصيات: شخصيات البروفايل المشتركة (docs/CHARACTERS.md — makeVrmRig) بالشكل المحفوظ
 * بحساب كل لاعب (p.cl من الخادم)، واللي بدون حساب شكل ثابت من اسمه. لبس الرسّام ينضاف فوقها.
 *
 * اللوحة اللي قدام كل لاعب ما تعرض الشعار أبداً (الشعارات بجوالات اللاعبين بس):
 *   وقت التلوين ضربات فرشاة بعدد الأجزاء اللي لوّنها (ألوان عشوائية مو ألوان الشعار)،
 *   وعلامة ✓ لما يخلص، وبالكشف نسبة التطابق، وبالنهاية المركز والمجموع.
 *
 * createStage(container, getFrame) — getFrame() يرجع كل فريم {G, room}:
 *   G = نسخة المذيع من حالة المباراة (null باللوبي) · room = الغرفة
 * المشهد عرض بس: يقرأ الحالة ويحرّك الشخصيات واللوحات. يرجع { dispose() }
 */
import * as THREE from 'three';
import { makeVrmRig, seededLook, CHAR_SIZE } from '../../js/agp-vrm-characters.js';
import { loadClips } from '../birthday-party/rig3d.js';
try { Promise.resolve(loadClips(new URL('../birthday-party/anims/', import.meta.url).href)).catch(() => {}); } catch (e) { }

const TAU = Math.PI * 2;
const FONT = '"IBM Plex Sans Arabic", "Segoe UI", Tahoma, sans-serif';
const PAINTS = ['#ef4444', '#f59e0b', '#facc15', '#22c55e', '#06b6d4', '#3b82f6', '#8b5cf6', '#ec4899', '#f97316', '#14b8a6'];
const BERETS = ['#b91c1c', '#1f2937', '#6d28d9', '#1e3a8a', '#9a3412', '#065f46', '#be185d'];

function hash(s) { let h = 2166136261; s = String(s); for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
function rng(seed) { let x = hash(seed) || 1; return () => { x ^= x << 13; x >>>= 0; x ^= x >>> 17; x ^= x << 5; x >>>= 0; return (x % 100000) / 100000; }; }

// ---------------------------------------------------------------- خامات ونسيج مرسوم بالكود
const MATS = new Map();
function M(color, o) {
    const key = color + JSON.stringify(o || {});
    let m = MATS.get(key);
    if (!m) { m = new THREE.MeshStandardMaterial(Object.assign({ color, roughness: 0.75 }, o || {})); MATS.set(key, m); }
    return m;
}
function canvasTex(w, h, draw, repeat) {
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    draw(c.getContext('2d'), w, h);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
    if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(repeat[0], repeat[1]); }
    return t;
}
/** بقعة لون (دائرة غير منتظمة ونقاط متطايرة حولها) */
function splat(g, x, y, r, color, R) {
    g.fillStyle = color; g.beginPath();
    const k = 9 + Math.floor(R() * 5);
    for (let i = 0; i <= k; i++) { const a = i / k * TAU, rr = r * (0.7 + R() * 0.5); const px = x + Math.cos(a) * rr, py = y + Math.sin(a) * rr; i ? g.lineTo(px, py) : g.moveTo(px, py); }
    g.closePath(); g.fill();
    for (let i = 0; i < 7; i++) { const a = R() * TAU, d = r * (1.2 + R() * 1.4); g.beginPath(); g.arc(x + Math.cos(a) * d, y + Math.sin(a) * d, r * (0.06 + R() * 0.14), 0, TAU); g.fill(); }
    if (R() < 0.5) { g.fillRect(x - r * 0.08, y, r * 0.16, r * (1 + R() * 1.6)); g.beginPath(); g.arc(x, y + r * (1 + R()), r * 0.12, 0, TAU); g.fill(); }   // سيلان
}
let FLOOR_T = null, APRON_T = null, BRICK_T = null;
function floorTex() {
    return FLOOR_T || (FLOOR_T = canvasTex(1024, 1024, (g, w, h) => {
        const R = rng('floor');
        for (let i = 0; i < 8; i++) { const y = i * h / 8; g.fillStyle = ['#8a5a36', '#7d5030', '#93603a', '#86563a'][i % 4]; g.fillRect(0, y, w, h / 8); g.fillStyle = 'rgba(0,0,0,.25)'; g.fillRect(0, y, w, 3);
            for (let j = 0; j < 3; j++) { const x = R() * w; g.fillRect(x, y, 3, h / 8); }
            g.strokeStyle = 'rgba(40,20,10,.12)'; g.lineWidth = 2; for (let j = 0; j < 6; j++) { g.beginPath(); const yy = y + R() * h / 8; g.moveTo(0, yy); g.bezierCurveTo(w * .3, yy + 6, w * .6, yy - 6, w, yy); g.stroke(); } }
        g.globalAlpha = 0.85; for (let i = 0; i < 26; i++) splat(g, R() * w, R() * h, 10 + R() * 34, PAINTS[i % PAINTS.length], R); g.globalAlpha = 1;
    }, [3, 3]));
}
function apronTex() {
    return APRON_T || (APRON_T = canvasTex(256, 256, (g, w, h) => {
        g.fillStyle = '#eee3cc'; g.fillRect(0, 0, w, h);
        g.strokeStyle = 'rgba(120,100,70,.18)'; for (let i = 0; i < w; i += 4) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i, h); g.stroke(); }
        const R = rng('apron'); for (let i = 0; i < 16; i++) splat(g, R() * w, R() * h, 6 + R() * 16, PAINTS[(i * 3) % PAINTS.length], R);
        g.strokeStyle = '#c8b48d'; g.lineWidth = 3; g.strokeRect(w * .3, h * .55, w * .4, h * .25);   // جيب
    }));
}
function brickTex() {
    return BRICK_T || (BRICK_T = canvasTex(512, 512, (g, w, h) => {
        g.fillStyle = '#5b3a33'; g.fillRect(0, 0, w, h); const R = rng('brick');
        for (let r = 0; r < 16; r++) for (let c = -1; c < 8; c++) { const x = c * 64 + (r % 2 ? 32 : 0), y = r * 32; g.fillStyle = ['#a0523d', '#94493a', '#a85d44', '#8c4434'][Math.floor(R() * 4)]; g.fillRect(x + 2, y + 2, 60, 28); }
    }, [6, 2]));
}
/** لوحة تجريدية للجدار */
function artTex(seed) {
    return canvasTex(256, 200, (g, w, h) => {
        const R = rng(seed); g.fillStyle = ['#fef3c7', '#e0f2fe', '#fce7f3', '#ecfccb'][Math.floor(R() * 4)]; g.fillRect(0, 0, w, h);
        for (let i = 0; i < 7; i++) { g.fillStyle = PAINTS[Math.floor(R() * PAINTS.length)]; g.globalAlpha = 0.85;
            if (R() < 0.5) { g.beginPath(); g.arc(R() * w, R() * h, 18 + R() * 50, 0, TAU); g.fill(); } else g.fillRect(R() * w, R() * h, 30 + R() * 90, 20 + R() * 70); }
        g.globalAlpha = 1;
    });
}

// ---------------------------------------------------------------- الشكل (نفس قاعدة «برا السالفة»)
const Looks = () => window.MafiaLooks;
function lookOf(p) {
    const L = Looks(), seed = p.name || p.id || 'x';
    if (p.cl) return L && L.fitGender ? L.fitGender(JSON.parse(JSON.stringify(p.cl))) : p.cl;   // شكله المحفوظ بالبروفايل كما هو
    return seededLook('cm:' + seed, hash(seed) % 2 === 1);
}
/** راسه مغطى (كاب، شماغ، غترة، قبعة كاوبوي): ما نلبّسه بيريه فوقها */
function headCovered(lk) { const L = Looks(); return !!(lk && ((L && L.isCapped && L.isCapped(lk.hair)) || (lk.outfit | 0) === 16)); }

// ---------------------------------------------------------------- لبس الرسّام فوق الشخصية
function worldBox(objs) { const b = new THREE.Box3(); objs.forEach(o => b.expandByObject(o)); return b; }
function directMeshes(bone) { return bone.children.filter(o => o.isMesh || (o.isGroup && !o.isBone)); }
/** يركّب قطعة على عظمة بمكانها بالعالم (attach يحافظ على المكان) */
function attachAt(bone, obj, pos, rot) { obj.position.copy(pos); if (rot) obj.rotation.copy(rot); obj.updateMatrixWorld(true); bone.attach(obj); return obj; }

function dressPainter(rig, seed, beretOn) {
    const R = rng('dress:' + seed), B = rig.bones;
    rig.root.updateMatrixWorld(true);
    // البيريه: قرص منفوخ مايل على راسه وفوقه ذيل صغير
    const head = worldBox(directMeshes(B.Head)), hc = head.getCenter(new THREE.Vector3()), hs = head.getSize(new THREE.Vector3());
    const beret = new THREE.Group(), bc = BERETS[Math.floor(R() * BERETS.length)];
    const disk = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 12), M(bc, { roughness: 0.9 })); disk.scale.set(hs.x * 0.43, hs.y * 0.1, hs.z * 0.46); beret.add(disk);
    const nub = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.018, 0.05, 6), M(bc)); nub.position.y = hs.y * 0.13; beret.add(nub);
    if (beretOn) attachAt(B.Head, beret, new THREE.Vector3(hc.x - hs.x * 0.04, head.max.y - hs.y * 0.1, hc.z - hs.z * 0.04), new THREE.Euler(-0.1, 0, 0.18));
    // بقعة لون على الخد
    const cheek = new THREE.Mesh(new THREE.SphereGeometry(1, 10, 8), M(PAINTS[Math.floor(R() * PAINTS.length)], { roughness: 0.4 }));
    cheek.scale.set(hs.x * 0.07, hs.x * 0.05, hs.x * 0.03);
    attachAt(B.Head, cheek, new THREE.Vector3(hc.x - hs.x * 0.26, head.min.y + hs.y * 0.33, head.max.z - hs.z * 0.12));
    // المريلة: صدر (على Spine2) وتنورة (على Hips)، منحنية على الجسم، وبقع ألوان عليها
    const amat = new THREE.MeshStandardMaterial({ map: apronTex(), roughness: 0.95, side: THREE.DoubleSide });
    const torso = worldBox(directMeshes(B.Spine2)), hips = worldBox(directMeshes(B.Hips));
    const curved = (w, h, depth) => { const th = 1.5, r = Math.max(w / th, depth * 0.55); return { g: new THREE.CylinderGeometry(r, r, h, 14, 1, true, -th / 2, th), r }; };
    const tw = (torso.max.x - torso.min.x) * 0.78, td = torso.max.z - torso.min.z;
    const bibH = (torso.max.y - torso.min.y) * 0.62;
    const bib = curved(tw * 0.8, bibH, td);
    attachAt(B.Spine2, new THREE.Mesh(bib.g, amat), new THREE.Vector3((torso.min.x + torso.max.x) / 2, torso.max.y - bibH * 0.62, torso.max.z + 0.012 - bib.r));
    const hw = Math.max(tw, (hips.max.x - hips.min.x) * 0.9), hd = hips.max.z - hips.min.z, skH = (torso.max.y - torso.min.y) * 0.95;
    const sk = curved(hw, skH, hd);
    attachAt(B.Hips, new THREE.Mesh(sk.g, amat), new THREE.Vector3(0, hips.max.y - skH * 0.38, Math.max(hips.max.z, torso.max.z) + 0.014 - sk.r));
    // بقع ألوان على الساعدين
    for (const S of ['Left', 'Right']) {
        const fa = B[S + 'ForeArm']; if (!fa) continue;
        const fb = worldBox(directMeshes(fa)); if (fb.isEmpty()) continue;
        for (let i = 0; i < 3; i++) {
            const d = new THREE.Mesh(new THREE.SphereGeometry(1, 8, 6), M(PAINTS[Math.floor(R() * PAINTS.length)], { roughness: 0.4 }));
            const s = (fb.max.y - fb.min.y) * (0.12 + R() * 0.08); d.scale.set(s, s * 0.5, s);
            attachAt(fa, d, new THREE.Vector3(fb.min.x + (fb.max.x - fb.min.x) * (0.2 + R() * 0.6), fb.max.y - s * 0.2, (fb.min.z + fb.max.z) / 2 + (R() - 0.5) * (fb.max.z - fb.min.z) * 0.6));
        }
    }
    // الفرشاة باليمين (طرفها مغموس بلون) ولوحة الألوان باليسار
    const tipC = PAINTS[Math.floor(R() * PAINTS.length)];
    const brush = new THREE.Group();
    const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.01, 0.34, 6), M('#8b5a2b')); brush.add(handle);
    const fer = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.014, 0.05, 6), M('#c0c4cc', { metalness: 0.7, roughness: 0.3 })); fer.position.y = 0.19; brush.add(fer);
    const tip = new THREE.Mesh(new THREE.ConeGeometry(0.018, 0.06, 6), M(tipC, { roughness: 0.4 })); tip.position.y = 0.245; brush.add(tip);
    const rh = new THREE.Vector3(); B.RightHand.getWorldPosition(rh);
    attachAt(B.RightHand, brush, rh.clone().add(new THREE.Vector3(-0.04, 0, 0.03)), new THREE.Euler(Math.PI / 2, 0, 0));
    const palette = new THREE.Group();
    const pshape = new THREE.Shape(); pshape.absellipse(0, 0, 0.17, 0.12, 0, TAU, false, 0);
    const hole = new THREE.Path(); hole.absarc(-0.09, 0.02, 0.025, 0, TAU, true); pshape.holes.push(hole);
    const pm = new THREE.Mesh(new THREE.ExtrudeGeometry(pshape, { depth: 0.012, bevelEnabled: false }), M('#c9955c', { roughness: 0.6 }));
    pm.rotation.x = -Math.PI / 2; palette.add(pm);
    for (let i = 0; i < 6; i++) { const a = 0.4 + i * 0.72; const blob = new THREE.Mesh(new THREE.SphereGeometry(0.022, 8, 6), M(PAINTS[(i * 2 + Math.floor(R() * 3)) % PAINTS.length], { roughness: 0.35 })); blob.scale.y = 0.45; blob.position.set(Math.cos(a) * 0.11 + 0.02, 0.014, Math.sin(a) * 0.07); palette.add(blob); }
    const lh = new THREE.Vector3(); B.LeftHand.getWorldPosition(lh);
    attachAt(B.LeftHand, palette, lh.clone().add(new THREE.Vector3(0.1, -0.03, 0.02)));
    return { brush, palette };
}

// ---------------------------------------------------------------- حامل الرسم ولوحته
function makeEasel() {
    const G = new THREE.Group(), wood = M('#8a5a33', { roughness: 0.8 });
    const leg = (x, z, rx, rz) => { const m = new THREE.Mesh(new THREE.BoxGeometry(0.05, 2.1, 0.05), wood); m.position.set(x, 1.0, z); m.rotation.set(rx, 0, rz); m.castShadow = true; G.add(m); };
    leg(-0.42, 0.05, 0.06, -0.12); leg(0.42, 0.05, 0.06, 0.12); leg(0, -0.42, -0.34, 0);
    const shelf = new THREE.Mesh(new THREE.BoxGeometry(1.05, 0.04, 0.12), wood); shelf.position.set(0, 0.86, 0.12); G.add(shelf);
    const c = document.createElement('canvas'); c.width = 384; c.height = 384;
    const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
    const board = new THREE.Mesh(new THREE.BoxGeometry(1.06, 1.06, 0.04), [M('#f1ece2'), M('#f1ece2'), M('#f1ece2'), M('#f1ece2'), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.9 }), M('#d8d0c0')]);
    board.position.set(0, 1.45, 0.13); board.rotation.x = -0.07; board.castShadow = true; G.add(board);
    G.userData = { c, tex, key: '' };
    return G;
}
/** رسم اللوحة حسب حالة اللاعب (ما فيها الشعار أبداً) */
function paintBoard(E, p, ctx) {
    const st = ctx.stage, key = [st, ctx.round, p.painted || 0, p.done ? 1 : 0, p.last, p.total, ctx.rank || 0, ctx.win ? 1 : 0, ctx.n].join('|');
    const u = E.userData; if (u.key === key) return; u.key = key;
    const g = u.c.getContext('2d'), w = u.c.width, h = u.c.height;
    // قماش أبيض بخامة خفيفة
    g.fillStyle = '#fbf8f1'; g.fillRect(0, 0, w, h);
    g.strokeStyle = 'rgba(160,140,110,.08)'; g.lineWidth = 1; for (let i = 0; i < w; i += 6) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i, h); g.stroke(); }
    const R = rng(p.id + ':' + ctx.round);
    if (st === 'memo') { g.strokeStyle = 'rgba(80,70,60,.35)'; g.lineWidth = 3; g.setLineDash([10, 8]); g.beginPath(); g.arc(w / 2, h / 2, w * 0.3, 0, TAU); g.stroke(); g.setLineDash([]); }
    // ضربات فرشاة بعدد الأجزاء اللي تلوّنت (ألوان عشوائية)
    const strokes = st === 'paint' ? Math.round((p.painted || 0) / Math.max(1, ctx.n) * 7) : (st === 'reveal' || st === 'final') ? 7 : 0;
    for (let i = 0; i < strokes; i++) {
        g.strokeStyle = PAINTS[Math.floor(R() * PAINTS.length)]; g.lineCap = 'round'; g.lineWidth = 26 + R() * 26; g.globalAlpha = 0.9;
        const y = h * (0.2 + R() * 0.6), x0 = w * (0.12 + R() * 0.2), x1 = w * (0.65 + R() * 0.22);
        g.beginPath(); g.moveTo(x0, y); g.bezierCurveTo(w * 0.4, y - 40 + R() * 80, w * 0.6, y - 40 + R() * 80, x1, y + (R() - 0.5) * 60); g.stroke();
    }
    g.globalAlpha = 1;
    g.direction = 'rtl'; g.textAlign = 'center'; g.textBaseline = 'middle';
    if (st === 'paint' && p.done) {
        g.fillStyle = '#16a34a'; g.beginPath(); g.arc(w - 62, 62, 44, 0, TAU); g.fill();
        g.strokeStyle = '#fff'; g.lineWidth = 12; g.lineCap = 'round'; g.beginPath(); g.moveTo(w - 84, 62); g.lineTo(w - 68, 80); g.lineTo(w - 40, 44); g.stroke();
    }
    if ((st === 'reveal' && p.last != null) || st === 'final') {
        g.fillStyle = 'rgba(15,12,25,.72)'; g.fillRect(0, h * 0.24, w, h * 0.52);
        const v = st === 'final' ? p.total : p.last;
        const col = st === 'final' ? (ctx.win ? '#fcd34d' : '#e9e3ff') : v >= 80 ? '#4ade80' : v >= 50 ? '#facc15' : '#f87171';
        g.fillStyle = col; g.font = '800 92px ' + FONT;
        g.fillText(st === 'final' ? fmt(v) : fmt(v) + '%', w / 2, h * 0.47);
        g.fillStyle = '#d8d2ec'; g.font = '700 30px ' + FONT;
        g.fillText(st === 'final' ? (ctx.win ? '👑 الفائز' : 'المركز ' + ctx.rank) : 'المجموع ' + fmt(p.total), w / 2, h * 0.65);
    }
    if (st === 'final' && ctx.win) { g.strokeStyle = '#f5c542'; g.lineWidth = 18; g.strokeRect(9, 9, w - 18, h - 18); }
    u.tex.needsUpdate = true;
}
function fmt(v) { return (Math.round((v || 0) * 10) / 10).toFixed(1).replace(/\.0$/, ''); }

// ---------------------------------------------------------------- لافتة الاسم
function nameTag() {
    const c = document.createElement('canvas'); c.width = 512; c.height = 112;
    const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false, transparent: true }));
    sp.renderOrder = 10; sp.scale.set(1.5, 1.5 * 112 / 512, 1); sp.userData = { c, tex, key: '' };
    return sp;
}
function drawTag(sp, name, state) {
    const u = sp.userData, key = name + '|' + state; if (u.key === key) return; u.key = key;
    const g = u.c.getContext('2d'), w = u.c.width, h = u.c.height; g.clearRect(0, 0, w, h);
    g.font = '700 46px ' + FONT; g.direction = 'rtl'; g.textAlign = 'center'; g.textBaseline = 'middle';
    let txt = name; while (g.measureText(txt).width > w - 90 && txt.length > 2) txt = txt.slice(0, -1);
    if (txt !== name) txt += '…';
    const tw = Math.min(w - 16, g.measureText(txt).width + 70), x = (w - tw) / 2;
    g.fillStyle = state === 'done' ? 'rgba(22,101,52,.88)' : 'rgba(20,16,32,.78)';
    g.beginPath(); g.roundRect(x, 10, tw, h - 20, (h - 20) / 2); g.fill();
    g.strokeStyle = state === 'done' ? '#4ade80' : 'rgba(205,191,251,.6)'; g.lineWidth = 3; g.stroke();
    g.fillStyle = '#fff'; g.fillText(txt, w / 2, h / 2 + 2);
    u.tex.needsUpdate = true;
}

// ---------------------------------------------------------------- توزيع الحوامل
// صفوف مثل المدرّج: الصف الخلفي أعلى شوي، وكل صف بالنص
const SPX = 3.1, SPZ = 3.6, RISE = 0.42;
function layoutFor(n) {
    const cols = n <= 4 ? Math.max(1, n) : n <= 10 ? Math.ceil(n / 2) : n <= 24 ? 6 : n <= 40 ? 8 : 10;
    const rows = Math.max(1, Math.ceil(n / cols)), out = [];
    for (let i = 0; i < n; i++) {
        const r = Math.floor(i / cols), inRow = r === rows - 1 ? n - r * cols : cols, c = i - r * cols;
        out.push({ x: (c - (inRow - 1) / 2) * SPX + (r % 2 ? SPX * 0.25 : 0), z: -r * SPZ, y: r * RISE });
    }
    return { pos: out, cols, rows, w: (cols - 1) * SPX + 3, d: (rows - 1) * SPZ };
}

// ---------------------------------------------------------------- المشهد
export function createStage(container, getFrame) {
    const r = new THREE.WebGLRenderer({ antialias: true });
    r.setPixelRatio(Math.min(devicePixelRatio, 1.5));
    r.outputColorSpace = THREE.SRGBColorSpace; r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 1.08;
    r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(r.domElement);
    const scene = new THREE.Scene(), BG = '#2a1d22';
    scene.background = new THREE.Color(BG); scene.fog = new THREE.Fog(BG, 26, 70);
    const cam = new THREE.PerspectiveCamera(36, 16 / 9, 0.1, 200);

    // الإضاءة: سماء دافية + شمس من النوافذ بظل واحد + ضوء خلفي بنفسجي
    scene.add(new THREE.HemisphereLight('#ffe9c9', '#3b2a2a', 1.15));
    const sun = new THREE.DirectionalLight('#fff1d6', 2.1); sun.position.set(-8, 14, 10); sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024); Object.assign(sun.shadow.camera, { left: -22, right: 22, top: 18, bottom: -18, near: 1, far: 60 }); sun.shadow.bias = -0.0005;
    scene.add(sun); scene.add(sun.target);
    const rim = new THREE.DirectionalLight('#b9a8f5', 0.8); rim.position.set(6, 6, -14); scene.add(rim);

    // الأرضية والجدار
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(120, 80), new THREE.MeshStandardMaterial({ map: floorTex(), roughness: 0.85 }));
    floor.rotation.x = -Math.PI / 2; floor.position.z = -10; floor.receiveShadow = true; scene.add(floor);
    const wall = new THREE.Mesh(new THREE.PlaneGeometry(120, 26), new THREE.MeshStandardMaterial({ map: brickTex(), roughness: 0.95 }));
    scene.add(wall);
    // درجات المدرّج (تتبني مع عدد الصفوف)
    const risers = new THREE.Group(); scene.add(risers);
    // لوحات ونوافذ على الجدار، ولمبات معلّقة، وسطول ألوان
    const deco = new THREE.Group(); scene.add(deco);
    function buildDeco(L) {
        deco.clear(); risers.clear();
        const backZ = -L.d - 13; wall.position.set(0, 12, backZ);
        for (let i = 1; i < L.rows; i++) { const st = new THREE.Mesh(new THREE.BoxGeometry(L.w + 6, i * RISE, SPZ), M('#6b4630')); st.position.set(0, i * RISE / 2, -i * SPZ); st.receiveShadow = true; risers.add(st); }
        const span = Math.max(24, L.w + 14);
        for (let i = 0; i < 7; i++) {
            const x = (i - 3) * span / 6, isWin = i % 3 === 1;
            if (isWin) {
                const win = new THREE.Mesh(new THREE.PlaneGeometry(4.2, 5.2), new THREE.MeshBasicMaterial({ color: '#ffe2b0', toneMapped: false })); win.position.set(x, 6.4, backZ + 0.05); deco.add(win);
                const fr = new THREE.Mesh(new THREE.BoxGeometry(4.5, 0.18, 0.2), M('#3b2a22')); fr.position.set(x, 6.4, backZ + 0.12); deco.add(fr);
                const fr2 = fr.clone(); fr2.scale.set(0.04, 1, 1); fr2.geometry = new THREE.BoxGeometry(4.5, 5.4, 0.2); fr2.scale.set(0.04, 1, 1); deco.add(fr2);
            } else {
                const art = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 2.5), new THREE.MeshStandardMaterial({ map: artTex('art' + i), roughness: 0.9 })); art.position.set(x, 6.2 + (i % 2) * 0.8, backZ + 0.08); deco.add(art);
                const fr = new THREE.Mesh(new THREE.BoxGeometry(3.5, 2.8, 0.1), M('#c49a52', { metalness: 0.4, roughness: 0.5 })); fr.position.set(x, art.position.y, backZ + 0.03); deco.add(fr);
            }
        }
        for (let i = 0; i < 5; i++) {
            const x = (i - 2) * span / 4.5, z = -L.d / 2 - 1;
            const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 4, 4), M('#222')); cord.position.set(x, 10, z); deco.add(cord);
            const shade = new THREE.Mesh(new THREE.ConeGeometry(0.6, 0.5, 14, 1, true), M('#2f2a26', { side: THREE.DoubleSide })); shade.position.set(x, 7.9, z); deco.add(shade);
            const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.2, 10, 8), new THREE.MeshBasicMaterial({ color: '#ffe7b0', toneMapped: false })); bulb.position.set(x, 7.68, z); deco.add(bulb);
        }
        const R = rng('buckets');
        for (let i = 0; i < 6; i++) {
            const side = i % 2 ? 1 : -1, x = side * (L.w / 2 + 2 + R() * 2), z = -R() * (L.d + 2);
            const b = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.27, 0.55, 14), M('#d1d5db', { metalness: 0.5, roughness: 0.4 })); b.position.set(x, 0.28 + (Math.floor(-z / SPZ + 0.5)) * 0, z); b.castShadow = true; deco.add(b);
            const top = new THREE.Mesh(new THREE.CircleGeometry(0.3, 14), M(PAINTS[i * 2 % PAINTS.length], { roughness: 0.3 })); top.rotation.x = -Math.PI / 2; top.position.set(x, 0.53, z); deco.add(top);
        }
    }

    // ---- اللاعبين: Map من id لشخصيته وحامله
    const actors = new Map();
    let layoutKey = '', L = layoutFor(1);
    const _q = new THREE.Quaternion(), _qa = new THREE.Quaternion(), _qb = new THREE.Quaternion(), _v1 = new THREE.Vector3(), _v2 = new THREE.Vector3(), _e = new THREE.Euler();
    const REST_R = new THREE.Vector3(-1, 0, 0), REST_L = new THREE.Vector3(1, 0, 0);
    // توجيه عظمة الذراع باتجاه بإحداثيات جسم الشخصية (نفس aimBone بـ rps-scene.js)
    function aimBone(a, name, dx, dy, dz) {
        const b = a.rig.bones[name]; if (!b || !b.parent) return;
        _q.setFromEuler(_e.set(0, a.yaw, 0)); b.parent.getWorldQuaternion(_qa);
        _v1.copy(name.startsWith('Left') ? REST_L : REST_R).applyQuaternion(_q);
        _v2.set(dx, dy, dz).normalize().applyQuaternion(_q);
        _qb.setFromUnitVectors(_v1, _v2).multiply(_q);
        b.quaternion.copy(_qa.invert()).multiply(_qb);
    }

    function addActor(p, lite) {
        const lk = lookOf(p);
        const rig = makeVrmRig(null, { n: hash(p.id), look: lk, lite });
        const G = new THREE.Group(); G.add(rig.root);
        rig.root.traverse(o => { if (o.isMesh) o.castShadow = true; });
        const props = dressPainter(rig, p.id, !headCovered(lk));
        const easel = makeEasel(); scene.add(easel);
        const tag = nameTag(); tag.position.y = 2.25 * CHAR_SIZE / 1.265 + 0.25; G.add(tag);
        scene.add(G);
        const a = { id: p.id, G, rig, easel, tag, props, yaw: 0, look: JSON.stringify(p.cl || null) + p.name, phase: Math.random() * TAU, clip: -1, mood: '' };
        actors.set(p.id, a); return a;
    }
    function removeActor(a) {
        scene.remove(a.G); scene.remove(a.easel);
        try { a.rig.dispose(); } catch (e) { }
        disposeTree(a.G); disposeTree(a.easel);
        actors.delete(a.id);
    }

    // ---- الكاميرا: تأطير كل الحوامل، وحركة هادية
    const camPos = new THREE.Vector3(0, 5, 14), camLook = new THREE.Vector3(0, 1.4, 0), wantPos = camPos.clone(), wantLook = camLook.clone();
    function frameCamera(aspect) {
        const hfov = 2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(cam.fov / 2)) * aspect);
        const halfW = L.w / 2 + 1.6, dist = Math.max(10, (halfW / Math.tan(hfov / 2)) * 1.05 + L.d * 0.5, (L.d + 5) * 1.25);
        const cz = -L.d / 2;
        wantLook.set(0, 1.2 + L.rows * RISE * 0.4, cz);
        wantPos.set(0, 2.6 + dist * 0.42, cz + dist);
    }

    // ---- الحالة كل فريم
    let t = 0, lastW = 0, lastH = 0, offX = 0;
    function sync(dt) {
        const F = getFrame() || {}, G = F.G, room = F.room;
        const roomById = {}; (room ? room.players : []).forEach(p => { roomById[p.id] = p; });
        let list = G ? G.players.map(p => Object.assign({}, roomById[p.id] || {}, p)) : (room ? room.players : []);
        if (G) list = list.filter(p => roomById[p.id] || p.total > 0 || p.painted);   // اللي طلع قبل ما يلعب ينشال
        const n = list.length, lite = n > 14;
        const key = n + ':' + list.map(p => p.id).join(',');
        if (key !== layoutKey) {
            layoutKey = key; L = layoutFor(Math.max(1, n)); buildDeco(L);
            const seen = new Set(list.map(p => p.id));
            [...actors.values()].forEach(a => { if (!seen.has(a.id)) removeActor(a); });
            list.forEach((p, i) => {
                let a = actors.get(p.id);
                const lk = JSON.stringify(p.cl || null) + p.name;
                if (a && a.look !== lk) { removeActor(a); a = null; }
                if (!a) a = addActor(p, lite);
                a.home = L.pos[i];
                const tk = Math.min(2.2, Math.max(1, L.w / 10)); a.tag.scale.set(1.5 * tk, 1.5 * tk * 112 / 512, 1);   // الغرف الكبيرة: الكاميرا أبعد فالاسم أكبر
            });
            frameCamera(cam.aspect);
            // كل رسّام يطلع جانبي من زاوية الكاميرا (وجهه ويد الفرشاة يبانون)، والحامل قدامه ولوحته مايلة للكاميرا
            list.forEach(p => {
                const a = actors.get(p.id), s = a && a.home; if (!s) return;
                let vx = s.x - wantPos.x, vz = s.z - wantPos.z; const vl = Math.hypot(vx, vz) || 1; vx /= vl; vz /= vl;
                let fx = -vz * 0.92 - vx * 0.4, fz = vx * 0.92 - vz * 0.4; const fl = Math.hypot(fx, fz) || 1; fx /= fl; fz /= fl;
                a.paintSpot = new THREE.Vector3(s.x - fx * 0.5, s.y, s.z - fz * 0.5);
                a.paintYaw = Math.atan2(fx, fz);
                a.faceYaw = Math.atan2(-vx, -vz);
                a.easel.position.set(s.x + fx * 0.5, s.y, s.z + fz * 0.5);
                a.easel.rotation.y = Math.atan2(-fx * 0.55 - vx, -fz * 0.55 - vz);   // وجه اللوحة: بين الرسّام والكاميرا
                // بالكشف يتنحّى عن اللوحة (لورا جهة الكاميرا) عشان النتيجة اللي عليها تبان
                a.faceSpot = new THREE.Vector3(s.x - fx * 0.95 - vx * 0.3, s.y, s.z - fz * 0.95 - vz * 0.3);
                if (!a.placed) { a.G.position.copy(a.paintSpot); a.yaw = a.paintYaw; a.placed = true; }
            });
        }
        const stage = G && G.stage ? G.stage.k : 'lobby';
        const rank = {}; if (G && G.result) { let pos = 0, prev = null; G.result.ranking.forEach((id, i) => { const p = G.players.find(q => q.id === id); const v = p ? p.total : 0; if (v !== prev) { pos = i + 1; prev = v; } rank[id] = pos; }); }
        list.forEach(p => {
            const a = actors.get(p.id); if (!a) return;
            const win = !!(G && G.result && G.result.winners.indexOf(p.id) >= 0);
            paintBoard(a.easel, p, { stage, round: G ? G.round : 0, n: G && G.logo ? G.logo.n : 1, rank: rank[p.id], win });
            // وش يسوي: يرسم وقت التلوين لين يخلص، وبالكشف والنهاية يلف للكاميرا
            const painting = stage === 'paint' && !p.done;
            const facing = stage === 'reveal' || stage === 'final' || (stage === 'paint' && p.done) || stage === 'lobby';
            a.mode = painting ? 'paint' : facing ? 'face' : 'ready';
            a.stage = stage;
            let clip = 0, mood = 'smile';
            if (stage === 'final') { clip = win ? 'win' : 4; mood = win ? 'laugh' : 'smile'; }
            else if (stage === 'reveal' && p.last != null) { clip = p.last >= 80 ? 4 : 0; mood = p.last >= 80 ? 'laugh' : p.last < 40 ? 'sad' : 'smile'; }
            else if (stage === 'memo' || painting) mood = 'focus';
            if (clip !== a.clip) { a.clip = clip; a.rig.play(clip); }
            if (mood !== a.mood) { a.mood = mood; try { a.rig.mood(mood); } catch (e) { } }
            drawTag(a.tag, p.name || '', stage === 'paint' && p.done ? 'done' : (p.online === false ? 'off' : ''));
            a.props.brush.visible = a.props.palette.visible = a.mode !== 'face' || stage === 'lobby' || stage === 'paint';
        });
    }

    function animate(dt) {
        t += dt;
        actors.forEach(a => {
            if (!a.home) return;
            const wantYaw = a.mode === 'face' ? a.faceYaw : a.mode === 'ready' ? a.paintYaw * 0.5 + a.faceYaw * 0.5 : a.paintYaw;
            let d = wantYaw - a.yaw; d = Math.atan2(Math.sin(d), Math.cos(d));
            a.yaw += d * (1 - Math.exp(-dt * 6)); a.G.rotation.y = a.yaw;
            a.G.position.lerp(a.mode === 'face' && a.stage !== 'lobby' ? a.faceSpot : a.paintSpot, 1 - Math.exp(-dt * 4));
            a.rig.update(dt);
            if (a.clip === 0 && a.mode !== 'face') {
                // الفرشاة: ضربات على اللوحة (الذراع اليمين قدام والساعد يروح ويجي)، واللوحة باليسار قدام البطن
                const s = a.mode === 'paint' ? Math.sin(t * 5.2 + a.phase) : 0, c2 = a.mode === 'paint' ? Math.cos(t * 2.6 + a.phase) : 0;
                if (a.mode === 'paint') { aimBone(a, 'RightArm', -0.25 + s * 0.12, 0.05 + c2 * 0.15, 0.95); aimBone(a, 'RightForeArm', -0.05 + s * 0.35, 0.45 + c2 * 0.25, 0.85); }
                else { aimBone(a, 'RightArm', -0.35, -0.75, 0.35); aimBone(a, 'RightForeArm', -0.1, -0.2, 1); }
                aimBone(a, 'LeftArm', 0.45, -0.75, 0.35); aimBone(a, 'LeftForeArm', 0.25, 0.05, 1);
                a.rig.sync();
            }
            a.tag.visible = true;
        });
        const k = 1 - Math.exp(-dt * 1.6);
        camPos.lerp(wantPos, k); camLook.lerp(wantLook, k);
        const sway = Math.sin(t * 0.18) * 0.9;
        cam.position.set(camPos.x + sway, camPos.y + Math.sin(t * 0.23) * 0.15, camPos.z);
        cam.lookAt(camLook);
    }

    // ---- الحلقة
    const clock = new THREE.Clock();
    let raf = 0, alive = true;
    function frame() {
        if (!alive) return;
        raf = requestAnimationFrame(frame);
        const dt = Math.min(clock.getDelta(), 0.05);
        const w = container.clientWidth, h = container.clientHeight;
        if (w && h && (w !== lastW || h !== lastH)) { lastW = w; lastH = h; r.setSize(w, h, false); cam.aspect = w / h; cam.updateProjectionMatrix(); frameCamera(cam.aspect); }
        try { sync(dt); animate(dt); } catch (e) { console.error(e); }
        const F = getFrame() || {}, side = F.side || 0, down = F.top == null ? 0.06 : F.top;
        offX += (side - offX) * (1 - Math.exp(-dt * 4));
        if (lastW) cam.setViewOffset(lastW, lastH, lastW * offX / 2, -lastH * down, lastW, lastH);
        r.render(scene, cam);
    }
    function vis() { if (document.hidden) { cancelAnimationFrame(raf); raf = 0; } else if (!raf && alive) { clock.getDelta(); frame(); } }
    document.addEventListener('visibilitychange', vis);
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => actors.forEach(a => { a.easel.userData.key = ''; a.tag.userData.key = ''; }));
    frame();

    function disposeTree(o) {
        o.traverse(m => {
            if (m.geometry) m.geometry.dispose();
            [].concat(m.material || []).forEach(mt => { if (MATS.has && [...MATS.values()].includes(mt)) return; for (const k in mt) if (mt[k] && mt[k].isTexture && mt[k] !== FLOOR_T && mt[k] !== APRON_T && mt[k] !== BRICK_T) mt[k].dispose(); mt.dispose && mt.dispose(); });
        });
    }
    return {
        dispose() {
            alive = false; cancelAnimationFrame(raf); document.removeEventListener('visibilitychange', vis);
            [...actors.values()].forEach(removeActor);
            scene.traverse(o => { if (o.geometry) o.geometry.dispose(); [].concat(o.material || []).forEach(m => { for (const k in m) if (m[k] && m[k].isTexture) m[k].dispose(); m.dispose(); }); });
            MATS.forEach(m => m.dispose()); MATS.clear(); FLOOR_T = APRON_T = BRICK_T = null;
            r.dispose(); r.domElement.remove();
        }
    };
}
