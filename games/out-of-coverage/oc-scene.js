/**
 * «خارج التغطية» — مشهد شاشة البث ثلاثي الأبعاد (Three.js 0.160).
 *
 * تراس على سطح ناطحة سحاب وقت «الساعة الزرقاء» بعد الغروب: المدينة حوله، ولوحة شاشة على الطرف بلمبة إشارة
 * وموجات إشارة هادية. المنتظرين بمجموعات صغيرة على أرضيات خشب تحت لمبات دافية،
 * وصاحب الدور يمشي لـ«منطقة الإشارة» الحجرية بالنص ويوقف تحت ضوء ناعم.
 * الشخصيات: شخصيات البروفايل المشتركة (makeVrmRig) بشكل حساب كل لاعب، واللي بدون حساب شكل ثابت.
 *
 * الإخراج (direct): لقطات لها أسماء — قطع مباشر بين وجوه اللاعبين، ودرون بالافتتاحية
 * والتصويت، وبالكشف تطفي المدينة والكشاف يدوّر لين يثبت على المتّهم.
 *
 * createStage(container, getFrame) — getFrame() يرجع كل فريم {G, room, now}:
 *   G = نسخة المذيع من حالة المباراة (null باللوبي) · room = الغرفة · now = وقت الخادم
 * المشهد عرض بس: يقرأ الحالة ويقرر اللقطة والإضاءة وحركة الشخصيات.
 * يرجع { project(id), subject(), dispose() }
 */
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
// شخصيات البروفايل المشتركة (docs/CHARACTERS.md) والحركات المسجّلة
import { makeVrmRig } from '../../js/agp-vrm-characters.js';
import { loadClips } from '../birthday-party/rig3d.js';
try { Promise.resolve(loadClips(new URL('../birthday-party/anims/', import.meta.url).href)).catch(() => {}); } catch (e) { }

const Looks = window.OCLooks;
const TAU = Math.PI * 2;
const clamp01 = (x) => Math.max(0, Math.min(1, x));
const ease = (x) => { x = clamp01(x); return x * x * (3 - 2 * x); };
const span = (u, a, b) => clamp01((u - a) / (b - a));
const FONT = '"IBM Plex Sans Arabic", "Zain", "Segoe UI", Tahoma, sans-serif';
// السطح والبرج ومنطقة الإشارة (وحدات المشهد بالمتر تقريباً)
// السطح ومجموعات الانتظار يكبرون مع عدد اللاعبين (setScale)
const ROOF = { w: 56, d: 42, cz: -2 };
let SF = 1;
const PAD = { x: 0, z: 4, r: 8, h: 0.26 };
const FRONT_GAP = 3.6, WALK_SPEED = 6.5;
// مجموعات الانتظار على جوانب السطح وورا، بعيد عن منطقة الإشارة (لاعبين بكل مجموعة أول، وبعدها تكبر)
/**
 * توزيع مجموعات الانتظار لأي عدد (لين 100): حلقات حول منطقة الإشارة من الجوانب وورا
 * (قدّامها فاضي عشان الكاميرا). المجموعة 2 لين 12 لاعب، 3 لين 36، وبعدها 4.
 * كل ما امتلت حلقة تنضاف حلقة أبعد، والسطح يكبر على قدها.
 */
const ARC0 = 0.87, ARC = 4.54, RING0 = 16.5, RING_GAP = 10, CL_GAP = 9;
function layoutFor(n) {
    const per = n <= 12 ? 2 : n <= 36 ? 3 : 4, C = Math.max(4, Math.ceil(n / per)), rings = [];
    let left = C, R = RING0;
    while (left > 0) { const cap = Math.max(4, Math.floor(R * ARC / CL_GAP)), k = Math.min(cap, left); rings.push([R, k]); left -= k; R += RING_GAP; }
    const clusters = [];
    rings.forEach(([R, k], ri) => { for (let j = 0; j < k; j++) { const th = ARC0 + ((j + 0.5) / k) * ARC + (ri % 2 ? 0.12 : 0); clusters.push([PAD.x + Math.sin(th) * R, PAD.z + Math.cos(th) * R, th]); } });
    const M = 13, Rmax = rings[rings.length - 1][0], back = PAD.z - Rmax - M, front = PAD.z + Math.max(20, Rmax * 0.7 + M);
    return { key: rings.map((r) => r.join('x')).join('|'), clusters, sf: (Rmax + M) / (RING0 + M), roof: { w: 2 * (Rmax + M), d: front - back, cz: (front + back) / 2 } };
}
let CLUSTERS = layoutFor(6).clusters;
const OFFS = [[0, 0], [1.7, 0.9], [-1.6, 1.0], [0.2, -1.6]];
const NIGHT = { fog: '#5d618c', signal: '#c9d6f6' }, SKY = NIGHT;
/** خامة شريط إضاءة (تتوهّج مع الـBloom) */
function ledMat(color, k) { return new THREE.MeshStandardMaterial({ color: '#000000', emissive: color, emissiveIntensity: k || 1, roughness: 0.4 }); }
let RADIAL = null;
function radialTex() {
    if (RADIAL) return RADIAL;
    RADIAL = canvasTex(256, 256, (g, w, h) => { const gr = g.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.55, 'rgba(255,255,255,.45)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, w, h); });
    return RADIAL;
}

// ---------------------------------------------------------------- خامات وأشكال مشتركة
const MATS = new Map(), MATS_SET = new Set();
function M(color, o) {
    const key = color + JSON.stringify(o || {});
    let m = MATS.get(key);
    if (!m) { m = new THREE.MeshStandardMaterial(Object.assign({ color, roughness: 0.55, envMapIntensity: 0.35 }, o || {})); MATS.set(key, m); MATS_SET.add(m); }
    return m;
}
function canvasTex(w, h, draw) {
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    draw(c.getContext('2d'), w, h);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
    return t;
}
function roundRect(ctx, x, y, w, h, r) { ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); }

// ---------------------------------------------------------------- الشخصية: شخصية البروفايل المشتركة
// صاحب الحساب بشكله المحفوظ بالبروفايل، واللي بدون حساب شكل ثابت من اسمه (oc-looks.js) — نفس صورته بالجوال
function add(par, geo, mat, x, y, z) { const m = new THREE.Mesh(geo, mat); m.position.set(x || 0, y || 0, z || 0); m.castShadow = true; par.add(m); return m; }
const RIG_SCALE = 1.3;   // نفس حجم الشخصيات بالمشهد (الطول تقريباً 2.7 وحدة)
function strHash(s) { let h = 2166136261; s = String(s); for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
function lookKey(p) { return p.cl ? 'cl' + JSON.stringify(p.cl) : 's' + (p.name || '') + ':' + (p.look | 0); }
function buildFigure(p, lite) {
    const G = new THREE.Group();
    const rig = makeVrmRig(null, { n: strHash(p.id || p.name), look: Looks.full(p), lite: !!lite });
    rig.root.scale.setScalar(RIG_SCALE); G.add(rig.root);
    rig.root.traverse((o) => { if (o.isMesh) o.castShadow = true; });
    // جوال بيده (يطلع وقت قراءة الكلمة والكتابة والتصويت) — شاشته تضوي على الوجه
    const phone = new THREE.Group(); phone.position.set(0, 1.12, 0.42); phone.rotation.x = -0.9; phone.visible = false; G.add(phone);
    const pm = add(phone, new THREE.BoxGeometry(0.2, 0.34, 0.03), new THREE.MeshStandardMaterial({ color: '#1a1722', roughness: 0.3, metalness: 0.4 }));
    const ps = add(phone, new THREE.PlaneGeometry(0.17, 0.3), new THREE.MeshBasicMaterial({ color: '#cfc2ff', toneMapped: false }), 0, 0, 0.017);
    pm.userData.own = ps.userData.own = true;
    G.userData = { rig, phone, clip: -1 };
    return G;
}

// ---------------------------------------------------------------- لافتات (اسم · حالة · أصوات)
function sprite(w, h, scaleY, order) {
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false, transparent: true }));
    sp.renderOrder = order || 10; sp.userData = { c, tex, key: '' }; sp.scale.set(scaleY * w / h, scaleY, 1);
    return sp;
}
// صور الشخصيات (نفس صورة الجوال من oc-looks.js) للبطاقة فوق الرأس
const AV_IMG = new Map();
function avatarImg(p) {
    const key = lookKey(p);
    let im = AV_IMG.get(key);
    if (!im) {
        let svg = Looks.avatarSvg(p, 128); if (svg.indexOf('xmlns=') < 0) svg = svg.replace('<svg ', '<svg xmlns="http://www.w3.org/2000/svg" ');
        im = new Image(); im.onload = () => { im._ok = true; }; im.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg); AV_IMG.set(key, im);
        if (AV_IMG.size > 300) AV_IMG.delete(AV_IMG.keys().next().value);
    }
    return im._ok ? im : null;
}
/** بطاقة الاسم فوق الرأس: صورة الشخصية بدائرة + الاسم، بخلفية زجاجية ناعمة */
function drawName(sp, name, p, ring, dim) {
    const av = avatarImg(p);
    const key = [name, lookKey(p), ring, dim, FONTS_OK, !!av].join('|'); if (sp.userData.key === key) return; sp.userData.key = key;
    const { c, tex } = sp.userData, ctx = c.getContext('2d'), W = c.width, H = c.height;
    ctx.clearRect(0, 0, W, H);
    ctx.font = '700 42px ' + FONT; ctx.direction = 'rtl';
    const nm = name.length > 14 ? name.slice(0, 13) + '…' : name;
    const tw = Math.min(320, ctx.measureText(nm).width), AV = 64, bw = tw + AV + 58, x = (W - bw) / 2, y = 14, h = 80;
    ctx.globalAlpha = dim ? 0.5 : 1;
    ctx.save(); ctx.shadowColor = 'rgba(0,0,0,.35)'; ctx.shadowBlur = 12; ctx.shadowOffsetY = 3;
    roundRect(ctx, x, y, bw, h, 40); ctx.fillStyle = 'rgba(30,27,46,.82)'; ctx.fill(); ctx.restore();
    ctx.lineWidth = 3; ctx.strokeStyle = ring || 'rgba(255,255,255,.22)'; roundRect(ctx, x, y, bw, h, 40); ctx.stroke();
    // الصورة يمين (RTL)
    const cx = x + bw - 8 - AV / 2, cy = y + h / 2;
    ctx.save(); ctx.beginPath(); ctx.arc(cx, cy, AV / 2, 0, TAU); ctx.closePath(); ctx.clip();
    ctx.fillStyle = '#e9e4f5'; ctx.fillRect(cx - AV / 2, cy - AV / 2, AV, AV);
    if (av) ctx.drawImage(av, cx - AV / 2, cy - AV / 2 + 2, AV, AV);
    ctx.restore();
    ctx.beginPath(); ctx.arc(cx, cy, AV / 2, 0, TAU); ctx.lineWidth = 3; ctx.strokeStyle = ring || 'rgba(255,255,255,.85)'; ctx.stroke();
    ctx.fillStyle = '#fff'; ctx.textAlign = 'right'; ctx.textBaseline = 'middle';
    ctx.fillText(nm, cx - AV / 2 - 14, cy + 2, tw);
    tex.needsUpdate = true;
}
/** بطاقة تلميحات اللاعب فوق اسمه بالتصويت: كل اللي كتبه (كل جولة تلميح) بخط كبير، ولو ما كتب شي «—» */
function drawHints(sp, list, dim) {
    const key = list.join('\u0001') + '|' + dim + '|' + FONTS_OK; if (sp.userData.key === key) return; sp.userData.key = key;
    const { c, tex } = sp.userData, ctx = c.getContext('2d'), W = c.width, H = c.height;
    ctx.clearRect(0, 0, W, H);
    const txt = list.length ? list.join('  ·  ') : '—';
    let fs = 46; ctx.direction = 'rtl';
    do { ctx.font = '700 ' + fs + 'px ' + FONT; } while (ctx.measureText(txt).width > W - 70 && (fs -= 2) > 22);
    const tw = Math.min(W - 70, ctx.measureText(txt).width), bw = Math.max(150, tw + 56), x = (W - bw) / 2, y = 8, h = H - 34;
    ctx.globalAlpha = dim ? 0.55 : 1;
    ctx.save(); ctx.shadowColor = 'rgba(0,0,0,.35)'; ctx.shadowBlur = 12; ctx.shadowOffsetY = 3;
    roundRect(ctx, x, y, bw, h, 30); ctx.fillStyle = list.length ? 'rgba(236,230,255,.96)' : 'rgba(60,55,80,.88)'; ctx.fill();
    // ذيل صغير يأشّر على الاسم تحت
    ctx.beginPath(); ctx.moveTo(W / 2 - 16, y + h - 1); ctx.lineTo(W / 2, y + h + 18); ctx.lineTo(W / 2 + 16, y + h - 1); ctx.closePath(); ctx.fill();
    ctx.restore();
    ctx.lineWidth = 4; ctx.strokeStyle = list.length ? 'rgba(171,152,240,.9)' : 'rgba(255,255,255,.2)'; roundRect(ctx, x, y, bw, h, 30); ctx.stroke();
    ctx.fillStyle = list.length ? '#241a4a' : '#c9c1de'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(txt, W / 2, y + h / 2 + 2, W - 70);
    tex.needsUpdate = true;
}
const BADGE = {
    typing: { bg: '#7c3aed', t: '✍', fs: 64 }, sent: { bg: '#16a34a', t: '✓', fs: 74 }, none: { bg: '#52525b', t: '✕', fs: 64 },
    voted: { bg: '#a78bfa', t: '✓', fs: 74 }, out: { bg: '#e2483d', t: '📵', fs: 60 }, in: { bg: '#2f7de1', t: '📶', fs: 60 }
};
function drawBadge(sp, kind, n) {
    const key = kind + '|' + (n == null ? '' : n); if (sp.userData.key === key) return; sp.userData.key = key;
    const { c, tex } = sp.userData, ctx = c.getContext('2d');
    ctx.clearRect(0, 0, 128, 128);
    if (kind === 'typing') {
        // فقاعة كلام ناعمة فيها ثلاث نقاط تضوي بالتتابع
        roundRect(ctx, 6, 22, 116, 70, 34); ctx.fillStyle = 'rgba(250,248,255,.95)'; ctx.fill();
        ctx.beginPath(); ctx.moveTo(40, 88); ctx.lineTo(30, 112); ctx.lineTo(60, 90); ctx.fill();
        for (let i = 0; i < 3; i++) { ctx.beginPath(); ctx.arc(36 + i * 28, 57, 9, 0, TAU); ctx.fillStyle = i === (n || 0) % 3 ? '#7c5cf0' : 'rgba(124,92,240,.3)'; ctx.fill(); }
        tex.needsUpdate = true; return;
    }
    const B = kind === 'count' ? { bg: n ? '#e2483d' : '#3f3f46', t: String(n), fs: 66 } : BADGE[kind];
    ctx.beginPath(); ctx.arc(64, 64, 54, 0, TAU); ctx.fillStyle = B.bg; ctx.fill();
    ctx.lineWidth = 7; ctx.strokeStyle = 'rgba(255,255,255,.9)'; ctx.stroke();
    ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.font = '800 ' + B.fs + 'px ' + FONT;
    ctx.fillText(B.t, 64, 68);
    tex.needsUpdate = true;
}
let FONTS_OK = 0;
try { document.fonts && document.fonts.ready.then(() => { FONTS_OK = 1; }); } catch (e) { }

// ---------------------------------------------------------------- المسرح
// opts.gfx = إعداد «الرسومات» (auto · low · mid · high)، opts.level = المستوى الفعلي (oc-gfx.js يحسبه لـ auto).
// ضعيف: بدون ظلال ولا توهّج وشخصيات خفيفة · متوازن: الوضع العادي · قوي: دقة أعلى وظلال لأعداد أكبر.
// بس «تلقائي» ينزل لوضع الأداء لحاله لو طاحت الإطارات؛ المستوى اللي يختاره المذيع يثبت.
const GFX = {
    low: { dpr: 1, shadows: false, bloom: false, liteAbove: 0, shadowMax: 0 },
    mid: { dpr: 1.25, shadows: true, bloom: true, liteAbove: 16, shadowMax: 30 },
    high: { dpr: 2, shadows: true, bloom: true, liteAbove: 30, shadowMax: 60 }
};
export function createStage(container, getFrame, opts) {
    opts = opts || {};
    const level = GFX[opts.level] ? opts.level : 'mid', Q = GFX[level], autoGfx = !opts.gfx || opts.gfx === 'auto';
    const r = new THREE.WebGLRenderer({ antialias: level !== 'low', powerPreference: 'high-performance' });
    r.setPixelRatio(Math.min(devicePixelRatio || 1, Q.dpr));
    r.outputColorSpace = THREE.SRGBColorSpace;
    r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 1.15;
    r.shadowMap.enabled = Q.shadows; r.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(r.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(SKY.fog);
    scene.fog = new THREE.FogExp2(SKY.fog, 0.0026);
    try { const pm = new THREE.PMREMGenerator(r); scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture; pm.dispose(); } catch (e) { }
    const cam = new THREE.PerspectiveCamera(42, 1, 0.1, 900); cam.position.set(36, 20, 44);
    const camLook = new THREE.Vector3(0, 2, 0);

    // ---------------------------------------------------------------- السماء: «الساعة الزرقاء» (بعد الغروب) — ألوان هادية بدل الليل الحاد
    const sky = new THREE.Mesh(new THREE.SphereGeometry(600, 32, 16), new THREE.MeshBasicMaterial({ side: THREE.BackSide, fog: false, depthWrite: false, map: canvasTex(8, 512, (g, w, h) => {
        const gr = g.createLinearGradient(0, 0, 0, h);
        gr.addColorStop(0, '#26315e'); gr.addColorStop(0.28, '#3c4a85'); gr.addColorStop(0.43, '#7a7bb0'); gr.addColorStop(0.5, '#d6a6b2'); gr.addColorStop(0.535, '#f0c6aa'); gr.addColorStop(0.56, '#5e5876'); gr.addColorStop(1, '#2c2a3c');
        g.fillStyle = gr; g.fillRect(0, 0, w, h);
    }) }));
    scene.add(sky);
    {
        const n = 260, pos = new Float32Array(n * 3);
        for (let i = 0; i < n; i++) { const a = Math.random() * TAU, e = 0.45 + Math.random() * 1.0, R = 560; pos[i * 3] = Math.cos(a) * Math.cos(e) * R; pos[i * 3 + 1] = Math.sin(e) * R; pos[i * 3 + 2] = Math.sin(a) * Math.cos(e) * R; }
        const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
        scene.add(new THREE.Points(g, new THREE.PointsMaterial({ color: '#eef1ff', size: 1.3, sizeAttenuation: false, fog: false, transparent: true, opacity: 0.55 })));
        const moon = new THREE.Sprite(new THREE.SpriteMaterial({ map: canvasTex(256, 256, (c, w, h) => {
            const gr = c.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2); gr.addColorStop(0, 'rgba(255,250,240,1)'); gr.addColorStop(0.2, 'rgba(255,248,235,.95)'); gr.addColorStop(0.3, 'rgba(230,225,255,.25)'); gr.addColorStop(1, 'rgba(200,200,255,0)'); c.fillStyle = gr; c.fillRect(0, 0, w, h);
        }), fog: false, depthWrite: false, transparent: true }));
        moon.position.set(-200, 190, -420); moon.scale.setScalar(110); scene.add(moon);
    }

    // ---------------------------------------------------------------- الإضاءة: ناعمة ومتوازنة (بدون ظلال قاسية)
    const hemi = new THREE.HemisphereLight('#d4dbf7', '#776a7c', 1.0); scene.add(hemi);
    const moonL = new THREE.DirectionalLight('#ffd8c4', 0.8); moonL.position.set(-30, 34, -40); moonL.target.position.set(0, 0, 0); scene.add(moonL.target);
    moonL.castShadow = true; moonL.shadow.mapSize.set(1024, 1024); moonL.shadow.bias = -0.0006; moonL.shadow.radius = 6;
    Object.assign(moonL.shadow.camera, { left: -34, right: 34, top: 30, bottom: -30, near: 1, far: 120 }); scene.add(moonL);
    const front = new THREE.DirectionalLight('#fff1e2', 0.9); front.position.set(8, 14, 40); scene.add(front);
    const lamps = CLUSTERS.map(([x, z]) => { const l = new THREE.PointLight('#ffc88f', 6, 14, 1.5); l.position.set(x, 3.2, z); scene.add(l); return l; });
    // مصدر مشع: فانوس كبير معلّق فوق السطح — نور دافي ناعم يغطي اللاعبين
    const orb = new THREE.Group(); orb.position.set(0, 13, ROOF.cz + 2); scene.add(orb);
    const orbL = new THREE.PointLight('#ffe6c8', 120, 70, 1.2); orb.add(orbL);
    orb.add(new THREE.Mesh(new THREE.SphereGeometry(0.7, 24, 16), new THREE.MeshBasicMaterial({ color: '#fff4e2', toneMapped: false })));
    const orbHalo = new THREE.Sprite(new THREE.SpriteMaterial({ map: radialTex(), color: '#ffe2bd', transparent: true, opacity: 0.4, blending: THREE.AdditiveBlending, depthWrite: false })); orbHalo.scale.setScalar(8); orb.add(orbHalo);
    const focusL = new THREE.SpotLight('#ffeedd', 0, 44, 0.4, 1, 1.3); focusL.position.set(0, 18, 12); scene.add(focusL); scene.add(focusL.target);

    // ---------------------------------------------------------------- المدينة (أمر رسم واحد) — شبابيك دافية هادية
    const winTex = canvasTex(128, 256, (g, w, h) => {
        g.fillStyle = '#000'; g.fillRect(0, 0, w, h);
        for (let y = 4; y < h - 4; y += 10) for (let x = 4; x < w - 4; x += 9) {
            const on = Math.random(); if (on < 0.5) continue;
            g.fillStyle = on > 0.92 ? '#c9dbff' : on > 0.78 ? '#ffe8c4' : '#ffd29a'; g.globalAlpha = 0.25 + Math.random() * 0.5; g.fillRect(x, y, 5, 6);
        }
        g.globalAlpha = 1;
    });
    winTex.wrapS = winTex.wrapT = THREE.RepeatWrapping; winTex.repeat.set(2, 5);
    const cityMat = new THREE.MeshStandardMaterial({ color: '#4a4f6e', roughness: 0.8, metalness: 0.15, emissive: '#ffffff', emissiveMap: winTex, emissiveIntensity: 0.7, envMapIntensity: 0.4 });
    {
        const bg = new THREE.BoxGeometry(1, 1, 1); bg.translate(0, 0.5, 0);
        const N = 240, city = new THREE.InstancedMesh(bg, cityMat, N), m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3(), ps = new THREE.Vector3();
        let k = 0, guard = 0;
        while (k < N && guard++ < 2000) {
            const a = Math.random() * TAU, d = 70 + Math.pow(Math.random(), 0.7) * 230;
            const x = Math.cos(a) * d, z = Math.sin(a) * d;
            if (z > 25 && Math.abs(x) < 70) continue;
            const tall = Math.random() < 0.18, h = tall ? 95 + Math.random() * 60 : 35 + Math.random() * 60;
            sc.set(9 + Math.random() * 16, h, 9 + Math.random() * 16); ps.set(x, -75, z); q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.random() * 0.6);
            m4.compose(ps, q, sc); city.setMatrixAt(k++, m4);
        }
        city.count = k; scene.add(city);
    }

    // ---------------------------------------------------------------- التراس (ينعاد بناؤه لما يكبر عدد اللاعبين)
    const ledC = document.createElement('canvas'); ledC.width = 1536; ledC.height = 480;
    const ledTex = new THREE.CanvasTexture(ledC); ledTex.colorSpace = THREE.SRGBColorSpace; ledTex.anisotropy = 4;
    const beaconMat = new THREE.MeshBasicMaterial({ color: '#ff8a8a', toneMapped: false });
    const bulbMat = new THREE.MeshBasicMaterial({ color: '#ffd8a0', toneMapped: false });
    const KEEP = new Set([ledTex, beaconMat, bulbMat, cityMat, cityMat.emissiveMap]);
    const bulbs = { mesh: null }, BB = { x: 0, z: 0, y: 4.4 };
    let terrace = null;
    function buildTerrace() {
        if (terrace) {
            scene.remove(terrace);
            terrace.traverse((o) => { if (o.geometry) o.geometry.dispose(); [].concat(o.material || []).forEach((m) => { if (KEEP.has(m) || MATS_SET.has(m)) return; for (const kk in m) if (m[kk] && m[kk].isTexture && !KEEP.has(m[kk])) m[kk].dispose(); m.dispose(); }); });
        }
        const T = terrace = new THREE.Group(); scene.add(T);
        const own = new THREE.Mesh(new THREE.BoxGeometry(ROOF.w, 75, ROOF.d), cityMat); own.position.set(0, -37.8, ROOF.cz); T.add(own);
        // ---------------------------------------------------------------- السطح: تراس كبير — بلاط حجري فاتح، أرضيات خشب، زجاج، نباتات وجلسات
        const hw = ROOF.w / 2, hd = ROOF.d / 2, Z0 = ROOF.cz - hd, Z1 = ROOF.cz + hd;
        const stone = new THREE.MeshStandardMaterial({ color: '#b9b2b4', roughness: 0.85, envMapIntensity: 0.35, map: canvasTex(512, 512, (g, w, h) => {
            g.fillStyle = '#c4bdbf'; g.fillRect(0, 0, w, h);
            for (let y = 0; y < h; y += 64) for (let x = 0; x < w; x += 128) {   // بلاط كبير بتفاوت لوني بسيط
                const o = (y / 64) % 2 ? 64 : 0, v = 186 + Math.floor(Math.random() * 18);
                g.fillStyle = 'rgb(' + v + ',' + (v - 6) + ',' + (v - 3) + ')'; g.fillRect(x + o + 2, y + 2, 124, 60); g.fillRect(x + o - 126, y + 2, 124, 60);
            }
            for (let i = 0; i < 900; i++) { g.fillStyle = 'rgba(80,70,80,' + (Math.random() * 0.05).toFixed(3) + ')'; g.fillRect(Math.random() * w, Math.random() * h, 3, 3); }
        }) });
        stone.map.wrapS = stone.map.wrapT = THREE.RepeatWrapping; stone.map.repeat.set(ROOF.w / 6, ROOF.d / 6);
        const roof = new THREE.Mesh(new THREE.BoxGeometry(ROOF.w, 0.5, ROOF.d), stone); roof.position.set(0, -0.25, ROOF.cz); roof.receiveShadow = true; T.add(roof);
        const curbMat = new THREE.MeshStandardMaterial({ color: '#9c9598', roughness: 0.75 });
        const alu = new THREE.MeshStandardMaterial({ color: '#d9dbe2', roughness: 0.3, metalness: 0.8, envMapIntensity: 0.8 });
        const glass = new THREE.MeshStandardMaterial({ color: '#cfe0ee', roughness: 0.05, metalness: 0.1, transparent: true, opacity: 0.22, envMapIntensity: 1, depthWrite: false });
        // حافة منخفضة + زجاج بدرابزين ألمنيوم (بدل الجدار الخرساني)
        [[0, Z0, ROOF.w, 0.4], [0, Z1, ROOF.w, 0.4], [-hw, ROOF.cz, 0.4, ROOF.d], [hw, ROOF.cz, 0.4, ROOF.d]].forEach(([x, z, w, d]) => {
            add(T, new THREE.BoxGeometry(w, 0.35, d), curbMat, x, 0.17, z).receiveShadow = true;
            const gl = new THREE.Mesh(new THREE.BoxGeometry(Math.max(w - 0.1, 0.06), 1.05, Math.max(d - 0.1, 0.06)), glass); gl.position.set(x, 0.87, z); gl.renderOrder = 2; T.add(gl);
            add(T, new THREE.BoxGeometry(w + 0.05, 0.08, d + 0.05), alu, x, 1.43, z);
        });
        const wood = new THREE.MeshStandardMaterial({ color: '#a88a70', roughness: 0.7, envMapIntensity: 0.3, map: canvasTex(256, 256, (g, w, h) => {
            for (let y = 0; y < h; y += 32) { const v = Math.floor(Math.random() * 20); g.fillStyle = 'rgb(' + (176 + v) + ',' + (128 + v) + ',' + (92 + v) + ')'; g.fillRect(0, y, w, 30); g.fillStyle = 'rgba(70,40,20,.25)'; g.fillRect(0, y + 30, w, 2); }
        }) });
        wood.map.wrapS = wood.map.wrapT = THREE.RepeatWrapping; wood.map.repeat.set(1.5, 1.5);
        // أرضية خشب تحت كل مجموعة انتظار (سميكة بحافة)
        CLUSTERS.forEach(([x, z, th]) => { const dk = new THREE.Mesh(new THREE.BoxGeometry(6.4, 0.14, 5.4), wood); dk.position.set(x, 0.07, z); dk.rotation.y = th; dk.receiveShadow = true; T.add(dk); });
        // أحواض نباتات على الأطراف
        const potMat = new THREE.MeshStandardMaterial({ color: '#8d8385', roughness: 0.8 }), leafMat = new THREE.MeshStandardMaterial({ color: '#7d9a73', roughness: 0.9 }), leaf2 = new THREE.MeshStandardMaterial({ color: '#94ad83', roughness: 0.9 });
        const planter = (x, z, len, rot) => {
            const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = rot || 0; T.add(g);
            add(g, new THREE.BoxGeometry(len, 0.75, 1.1), potMat, 0, 0.375, 0).receiveShadow = true;
            for (let i = 0; i < Math.round(len / 0.9); i++) { const b = add(g, new THREE.SphereGeometry(0.55 + Math.random() * 0.2, 10, 8), i % 2 ? leafMat : leaf2, -len / 2 + 0.5 + i * 0.9, 1.0 + Math.random() * 0.15, (Math.random() - 0.5) * 0.3); b.scale.y = 0.85; }
        };
        planter(-hw + 1.4, ROOF.cz - 4, 9, Math.PI / 2); planter(hw - 1.4, ROOF.cz - 4, 9, Math.PI / 2);
        planter(-hw + 1.4, ROOF.cz + 12, 7, Math.PI / 2); planter(hw - 1.4, ROOF.cz + 12, 7, Math.PI / 2);
        planter(-13, Z0 + 1.3, 8); planter(13, Z0 + 1.3, 8);
        // جلسات خارجية (كنب بمخدات ناعمة) ورا المجموعات
        const sofaMat = new THREE.MeshStandardMaterial({ color: '#e6ddd3', roughness: 0.95 }), cushion = [new THREE.MeshStandardMaterial({ color: '#c9b6e6', roughness: 1 }), new THREE.MeshStandardMaterial({ color: '#f0c9a8', roughness: 1 })];
        [[-hw + 4, ROOF.cz + 3, Math.PI / 2], [hw - 4, ROOF.cz + 3, -Math.PI / 2]].forEach(([x, z, ry], i) => {
            const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = ry; T.add(g);
            add(g, new THREE.BoxGeometry(4, 0.5, 1.4), sofaMat, 0, 0.35, 0); add(g, new THREE.BoxGeometry(4, 0.8, 0.35), sofaMat, 0, 0.8, -0.55);
            [-1.2, 0, 1.2].forEach((cx) => add(g, new THREE.BoxGeometry(0.9, 0.5, 0.18), cushion[i], cx, 0.95, -0.32).rotation.x = -0.25);
        });
        // مظلات
        [[-hw + 6.5, Z0 + 5], [hw - 6.5, Z0 + 5]].forEach(([x, z]) => {
            add(T, new THREE.CylinderGeometry(0.07, 0.07, 3.4, 8), alu, x, 1.7, z);
            add(T, new THREE.ConeGeometry(2.6, 0.8, 16, 1, true), new THREE.MeshStandardMaterial({ color: '#efe6da', roughness: 0.95, side: THREE.DoubleSide }), x, 3.5, z);
        });
        // غرفة الدرج والخزان بالزوايا الخلفية (أنعم وأفتح)
        const wallMat = new THREE.MeshStandardMaterial({ color: '#a7a0a6', roughness: 0.85 });
        {
            const hut = new THREE.Group(); hut.position.set(-hw + 4.5, 0, Z0 + 3); T.add(hut);
            add(hut, new THREE.BoxGeometry(6, 3.2, 4), wallMat, 0, 1.6, 0).receiveShadow = true;
            add(hut, new THREE.BoxGeometry(6.3, 0.2, 4.3), curbMat, 0, 3.3, 0);
            add(hut, new THREE.BoxGeometry(1.3, 2.3, 0.08), new THREE.MeshStandardMaterial({ color: '#6c6470', roughness: 0.6 }), 1.2, 1.15, 2.02);
            add(hut, new THREE.BoxGeometry(0.4, 0.22, 0.2), new THREE.MeshBasicMaterial({ color: '#ffe0b0' }), 1.2, 2.6, 2.1);
            const tank = new THREE.Group(); tank.position.set(hw - 4.5, 0, Z0 + 3); T.add(tank);
            add(tank, new THREE.CylinderGeometry(1.7, 1.7, 3, 28), alu, 0, 3.1, 0); add(tank, new THREE.ConeGeometry(1.75, 0.6, 28), alu, 0, 4.9, 0);
            [[-1.1, -1.1], [1.1, -1.1], [-1.1, 1.1], [1.1, 1.1]].forEach(([x, z]) => add(tank, new THREE.CylinderGeometry(0.09, 0.09, 1.6, 6), curbMat, x, 0.8, z));
        }

        const bulbPts = [];
        // ---- ديكور التراس (على الأطراف، برا حلقات الانتظار وبعيد عن جهة الكاميرا)
        {
            const potM = new THREE.MeshStandardMaterial({ color: '#d8cfc6', roughness: 0.7 }), trunkM = new THREE.MeshStandardMaterial({ color: '#7a5a44', roughness: 0.9 });
            const leafs = ['#7fa073', '#8fb27e', '#6f9468', '#a1bf8c'].map((c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.95 }));
            const tree = (x, z, k) => {
                const g = new THREE.Group(); g.position.set(x, 0, z); g.scale.setScalar(k || 1); T.add(g);
                add(g, new THREE.CylinderGeometry(0.75, 0.6, 1.0, 20), potM, 0, 0.5, 0).receiveShadow = true;
                add(g, new THREE.CylinderGeometry(0.1, 0.14, 1.8, 8), trunkM, 0, 1.8, 0);
                [[0, 3.0, 0, 1.15], [0.55, 2.65, 0.25, 0.85], [-0.5, 2.7, -0.2, 0.9], [0.1, 3.55, -0.1, 0.8]].forEach(([a, b, c, r], i) => add(g, new THREE.SphereGeometry(r, 12, 10), leafs[i % 4], a, b, c));
            };
            // على الأطراف كل 9م تقريباً
            const inset = 3.2, step = 9;
            for (let x = -hw + inset; x <= hw - inset; x += step) {
                if (Math.abs(x) > 11) tree(x, Z0 + inset, 1.1);                 // ورا (بعيد عن اللوحة)
                if (Math.abs(x) > 17) tree(x, Z1 - inset, 1.0);                 // قدّام (الوسط فاضي للكاميرا)
            }
            for (let z = Z0 + inset + step; z <= Z1 - inset - step; z += step) { tree(-hw + inset, z, 1.05); tree(hw - inset, z, 1.05); }
            // برغولة خشب بأضواء معلّقة وجلسة تحتها (الزاوية الأمامية اليسار)
            {
                const g = new THREE.Group(); g.position.set(-hw + 8.5, 0, Z1 - 7.5); T.add(g);
                const beam = new THREE.MeshStandardMaterial({ color: '#c9a786', roughness: 0.75 });
                [[-3.2, -2.4], [3.2, -2.4], [-3.2, 2.4], [3.2, 2.4]].forEach(([a, b]) => add(g, new THREE.BoxGeometry(0.28, 3.6, 0.28), beam, a, 1.8, b));
                [-2.4, 2.4].forEach((b) => add(g, new THREE.BoxGeometry(7, 0.25, 0.3), beam, 0, 3.65, b));
                for (let i = -3; i <= 3; i++) add(g, new THREE.BoxGeometry(0.18, 0.16, 5.4), beam, i, 3.82, 0);
                const rug = new THREE.Mesh(new THREE.CircleGeometry(3, 40), new THREE.MeshStandardMaterial({ color: '#d9c7e8', roughness: 1 })); rug.rotation.x = -Math.PI / 2; rug.position.y = 0.02; g.add(rug);
                const sofa = new THREE.MeshStandardMaterial({ color: '#efe7dd', roughness: 0.95 });
                [[-1.6, Math.PI / 2], [1.6, -Math.PI / 2]].forEach(([a, ry]) => { const sg = new THREE.Group(); sg.position.set(a, 0, 0); sg.rotation.y = ry; g.add(sg); add(sg, new THREE.BoxGeometry(3, 0.5, 1.2), sofa, 0, 0.32, 0); add(sg, new THREE.BoxGeometry(3, 0.7, 0.3), sofa, 0, 0.75, -0.48); });
                add(g, new THREE.CylinderGeometry(0.6, 0.6, 0.08, 24), beam, 0, 0.55, 0); add(g, new THREE.CylinderGeometry(0.08, 0.1, 0.5, 8), beam, 0, 0.27, 0);
                for (let i = -3; i <= 3; i++) for (let j = -2; j <= 2; j += 2) bulbPts.push(new THREE.Vector3(g.position.x + i, 3.45 - Math.random() * 0.25, g.position.z + j));
            }
            // كاونتر قهوة (الزاوية الأمامية اليمين)
            {
                const g = new THREE.Group(); g.position.set(hw - 8, 0, Z1 - 6.5); g.rotation.y = -0.5; T.add(g);
                add(g, new THREE.BoxGeometry(5.2, 1.1, 1.2), new THREE.MeshStandardMaterial({ color: '#e9e1d8', roughness: 0.7 }), 0, 0.55, 0);
                add(g, new THREE.BoxGeometry(5.5, 0.12, 1.5), new THREE.MeshStandardMaterial({ color: '#b48d6a', roughness: 0.6 }), 0, 1.16, 0);
                add(g, new THREE.BoxGeometry(5.2, 0.06, 0.06), new THREE.MeshBasicMaterial({ color: '#ffd9a8', toneMapped: false }), 0, 0.15, 0.62);
                [-1.8, -0.6, 0.6, 1.8].forEach((a) => { add(g, new THREE.CylinderGeometry(0.32, 0.32, 0.08, 16), new THREE.MeshStandardMaterial({ color: '#c9b6e6', roughness: 0.9 }), a, 0.8, 1.15); add(g, new THREE.CylinderGeometry(0.05, 0.05, 0.8, 6), alu, a, 0.4, 1.15); });
                [-1.6, 0, 1.6].forEach((a) => add(g, new THREE.SphereGeometry(0.16, 10, 8), bulbMat, a, 2.4, 0));
                [-1.6, 0, 1.6].forEach((a) => add(g, new THREE.CylinderGeometry(0.01, 0.01, 1.1, 4), alu, a, 2.95, 0));
                add(g, new THREE.BoxGeometry(5.6, 0.1, 0.1), alu, 0, 3.5, 0);
            }
            // حلقة أضواء أرضية دافية حول منطقة الإشارة
            {
                const N = 48, im = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.13, 0.13, 0.05, 10), bulbMat, N), m4 = new THREE.Matrix4();
                for (let i = 0; i < N; i++) { const a = i / N * TAU; m4.makeTranslation(PAD.x + Math.sin(a) * (PAD.r + 1.1), 0.03, PAD.z + Math.cos(a) * (PAD.r + 1.1)); im.setMatrixAt(i, m4); }
                T.add(im);
            }
        }
        // لمبات معلّقة على أسلاك بين أعمدة رفيعة قصيرة على الأطراف
        {
            const posts = [[-hw + 0.6, Z0 + 0.6], [-hw + 0.6, ROOF.cz], [-hw + 0.6, Z1 - 0.6], [hw - 0.6, Z0 + 0.6], [hw - 0.6, ROOF.cz], [hw - 0.6, Z1 - 0.6], [0, Z0 + 0.6]];
            posts.forEach(([x, z]) => add(T, new THREE.CylinderGeometry(0.05, 0.06, 3.4, 8), alu, x, 1.7, z));
            const runs = [[0, 1], [1, 2], [3, 4], [4, 5], [0, 6], [6, 3]];
            const wire = new THREE.LineBasicMaterial({ color: '#6a6470', transparent: true, opacity: 0.6 });
            runs.forEach(([a, b]) => {
                const A = new THREE.Vector3(posts[a][0], 3.3, posts[a][1]), Bp = new THREE.Vector3(posts[b][0], 3.3, posts[b][1]), pts = [];
                for (let i = 0; i <= 18; i++) { const t = i / 18, p = A.clone().lerp(Bp, t); p.y -= Math.sin(t * Math.PI) * 0.8; pts.push(p); if (i % 2 === 1) bulbPts.push(p.clone().add(new THREE.Vector3(0, -0.1, 0))); }
                T.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), wire));
            });
            const bm = new THREE.InstancedMesh(new THREE.SphereGeometry(0.09, 8, 6), bulbMat, bulbPts.length);
            const m4 = new THREE.Matrix4(); bulbPts.forEach((p, i) => { m4.makeTranslation(p.x, p.y, p.z); bm.setMatrixAt(i, m4); });
            T.add(bm); bulbs.mesh = bm;
        }

        // ---- لوحة الشاشة على طرف السطح الخلفي
        BB.z = Z0 + 2.2;
        {
            const g = new THREE.Group(); g.position.set(BB.x, BB.y, BB.z); T.add(g);
            const frameMat = new THREE.MeshStandardMaterial({ color: '#4a4656', roughness: 0.45, metalness: 0.4, envMapIntensity: 0.6 });
            add(g, new THREE.BoxGeometry(15.4, 5.2, 0.6), frameMat, 0, 0, 0);
            const scr = new THREE.Mesh(new THREE.PlaneGeometry(14.6, 4.56), new THREE.MeshBasicMaterial({ map: ledTex, toneMapped: false })); scr.position.z = 0.31; g.add(scr);
            [-5.5, 5.5].forEach((x) => add(g, new THREE.BoxGeometry(0.5, BB.y - 2.6, 0.5), frameMat, x, -2.6 - (BB.y - 2.6) / 2, -0.1));
            add(g, new THREE.CylinderGeometry(0.04, 0.05, 1.6, 6), alu, 6.8, 3.3, 0); add(g, new THREE.SphereGeometry(0.13, 10, 8), beaconMat, 6.8, 4.15, 0);
        }
    }
    buildTerrace();
    const waves = [0, 1, 2].map((i) => {
        const m = new THREE.Mesh(new THREE.TorusGeometry(1, 0.04, 6, 64), new THREE.MeshBasicMaterial({ color: SKY.signal, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
        m.rotation.x = Math.PI / 2; m.position.set(BB.x + 6.8, BB.y + 4.15, BB.z); scene.add(m); return { m, ph: i / 3 };
    });
    let ledKey = '';
    function drawLed(title, sub, tone) {
        const k = title + '|' + sub + '|' + tone + '|' + FONTS_OK; if (k === ledKey) return; ledKey = k;
        const g = ledC.getContext('2d'), W = ledC.width, H = ledC.height;
        const gr = g.createLinearGradient(0, 0, W, H); gr.addColorStop(0, tone === 'red' ? '#4a2a3a' : '#2f3561'); gr.addColorStop(1, tone === 'red' ? '#2a1824' : '#22264a'); g.fillStyle = gr; g.fillRect(0, 0, W, H);
        const bx = W / 2 - 60, by = 150, soft = tone === 'red' ? '#f3b4b4' : '#c3d2f5';
        for (let i = 0; i < 4; i++) { g.fillStyle = i === 3 ? 'rgba(255,255,255,.18)' : soft; roundRect(g, bx + i * 32, by - 26 - i * 22, 22, 26 + i * 22, 6); g.fill(); }
        g.strokeStyle = '#f1a5a5'; g.lineWidth = 9; g.lineCap = 'round'; g.beginPath(); g.moveTo(bx + 94, by - 98); g.lineTo(bx + 138, by - 54); g.moveTo(bx + 138, by - 98); g.lineTo(bx + 94, by - 54); g.stroke();
        g.direction = 'rtl'; g.textAlign = 'center'; g.textBaseline = 'middle';
        g.font = '800 116px ' + FONT; g.fillStyle = '#fbf9ff'; g.fillText(title, W / 2, 262);
        g.font = '600 54px ' + FONT; g.fillStyle = tone === 'red' ? '#f6d2d2' : '#dde5fb'; g.fillText(sub || '', W / 2, 372);
        ledTex.needsUpdate = true;
    }

    // ---------------------------------------------------------------- منطقة الإشارة: منصة دائرية حجرية سميكة بالنص (هنا يوقف صاحب الدور)
    {
        const prof = [[0, 0], [PAD.r + 0.05, 0], [PAD.r + 0.15, 0.06], [PAD.r + 0.15, PAD.h - 0.06], [PAD.r + 0.05, PAD.h], [0, PAD.h]].map((q) => new THREE.Vector2(q[0], q[1]));
        const pad = new THREE.Mesh(new THREE.LatheGeometry(prof, 72), new THREE.MeshStandardMaterial({ color: '#d8d0cc', roughness: 0.6, envMapIntensity: 0.4, map: canvasTex(1024, 1024, (g, w, h) => {
            g.fillStyle = '#d6cfcb'; g.fillRect(0, 0, w, h);
            g.strokeStyle = 'rgba(140,130,160,.45)'; g.lineWidth = 10; g.beginPath(); g.arc(w / 2, h / 2, w / 2 - 50, 0, TAU); g.stroke();
            g.lineWidth = 4; g.beginPath(); g.arc(w / 2, h / 2, w / 2 - 110, 0, TAU); g.stroke();
            g.fillStyle = 'rgba(140,130,170,.18)'; for (let i = 0; i < 4; i++) roundRect(g, w / 2 - 130 + i * 66, h / 2 + 70 - 50 - i * 46, 46, 50 + i * 46, 10), g.fill();
        }) }));
        pad.position.set(PAD.x, 0, PAD.z); pad.receiveShadow = true; scene.add(pad);
        const band = new THREE.Mesh(new THREE.CylinderGeometry(PAD.r + 0.16, PAD.r + 0.16, 0.05, 72, 1, true), new THREE.MeshBasicMaterial({ color: SKY.signal, toneMapped: false, transparent: true, opacity: 0.5 }));
        band.position.set(PAD.x, PAD.h * 0.5, PAD.z); scene.add(band); waves.band = band;
    }
    // ضوء ناعم لكل لاعب بالدفعة: كشاف واسع بحافة ناعمة جداً + هالة خفيفة على الأرض
    const hot = [];
    for (let i = 0; i < 5; i++) {
        const g = new THREE.Group(); g.visible = false; scene.add(g);
        const pool = new THREE.Mesh(new THREE.CircleGeometry(2.2, 40), new THREE.MeshBasicMaterial({ color: '#ffe9d2', transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, map: radialTex() }));
        pool.rotation.x = -Math.PI / 2; pool.position.y = PAD.h + 0.01; g.add(pool);
        const ring = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 0.95, 0.04, 48, 1, true), new THREE.MeshBasicMaterial({ color: SKY.signal, transparent: true, opacity: 0, toneMapped: false }));
        ring.position.y = PAD.h + 0.03; g.add(ring);
        const sl = new THREE.SpotLight('#ffe9d4', 0, 26, 0.55, 1, 1.4); sl.position.set(0, 10, 5); g.add(sl); sl.target.position.set(0, 1.2, 0); g.add(sl.target);
        hot.push({ g, pool, ring, sl, a: 0 });
    }
    function frontSlot(i, n, out) { return out.set(PAD.x + ((n - 1) / 2 - i) * FRONT_GAP, PAD.h, PAD.z); }

    // ---------------------------------------------------------------- كشاف اللحظة (الكشف): من أعلى اللوحة يدوّر بين اللاعبين ويثبت على المتّهم
    const search = new THREE.Group(); search.position.set(BB.x, BB.y + 3, BB.z + 0.6); scene.add(search);
    const searchCone = new THREE.Mesh((() => { const g = new THREE.ConeGeometry(2.6, 30, 32, 1, true); g.translate(0, -15, 0); g.rotateX(-Math.PI / 2); return g; })(), new THREE.MeshBasicMaterial({ color: '#fff2e0', transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false }));
    search.add(searchCone);
    const searchL = new THREE.SpotLight('#fff2e0', 0, 70, 0.16, 0.9, 1); searchL.position.copy(search.position); scene.add(searchL); scene.add(searchL.target);
    const searchAim = new THREE.Vector3(0, 0, 6);
    /** أماكن اللي يعتمد على حجم السطح: موجات الإشارة، الكشاف، لمبات المجموعات، الظلال */
    function relocate() {
        waves.forEach((w) => w.m.position.set(BB.x + 6.8, BB.y + 4.15, BB.z));
        search.position.set(BB.x, BB.y + 3, BB.z + 0.6); searchL.position.copy(search.position);
        lamps.forEach((l, i) => { const c = CLUSTERS[i % CLUSTERS.length]; l.position.set(c[0], 3.2, c[1]); });
        Object.assign(moonL.shadow.camera, { left: -34 * SF, right: 34 * SF, top: 30 * SF, bottom: -30 * SF }); moonL.shadow.camera.updateProjectionMatrix();
    }
    relocate();
    /** يكبّر السطح ويبعّد المجموعات لما يزيد عدد اللاعبين (ويصغّره لما يقل) */
    let layoutKey = '', nNow = 0;
    function setScale(n) {
        const L = layoutFor(Math.max(1, n));
        nNow = n;
        if (L.key === layoutKey) return false;
        layoutKey = L.key; CLUSTERS = L.clusters; SF = L.sf; Object.assign(ROOF, L.roof);
        moonL.castShadow = Q.shadows && !lite && n <= Q.shadowMax;   // أعداد كبيرة: بدون ظلال عشان يبقى خفيف
        buildTerrace(); relocate();
        return true;
    }

    // ---------------------------------------------------------------- ألعاب نارية فوق المدينة
    const FW_N = 4, FW_P = 140, fws = [];
    for (let i = 0; i < FW_N; i++) {
        const pos = new Float32Array(FW_P * 3), g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
        const pts = new THREE.Points(g, new THREE.PointsMaterial({ size: 1.4, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, toneMapped: false, map: radialTex() }));
        pts.frustumCulled = false; scene.add(pts);
        fws.push({ pts, pos, vel: new Float32Array(FW_P * 3), t: -1, c: new THREE.Vector3() });
    }
    let fwNext = 0;
    function launch(center) {
        const f = fws.find((x) => x.t < 0) || fws[0], cols = ['#ffd27a', '#ff9ec7', '#9ec5ff', '#b9f5c9', '#d8c4ff'];
        f.t = 0; f.c.copy(center); f.pts.material.color.set(cols[Math.floor(Math.random() * cols.length)]);
        for (let i = 0; i < FW_P; i++) {
            const u = Math.random() * 2 - 1, a = Math.random() * TAU, s = Math.sqrt(1 - u * u), sp = 9 + Math.random() * 5;
            f.pos[i * 3] = center.x; f.pos[i * 3 + 1] = center.y; f.pos[i * 3 + 2] = center.z;
            f.vel[i * 3] = Math.cos(a) * s * sp; f.vel[i * 3 + 1] = u * sp; f.vel[i * 3 + 2] = Math.sin(a) * s * sp;
        }
    }

    // ---------------------------------------------------------------- توهّج ناعم (Bloom)
    let composer = null;
    if (Q.bloom) {
        try {
            composer = new EffectComposer(r);
            composer.addPass(new RenderPass(scene, cam));
            composer.addPass(new UnrealBloomPass(new THREE.Vector2(512, 288), 0.2, 0.8, 0.93));
            composer.addPass(new OutputPass());
        } catch (e) { composer = null; }
    }

    // ---------------------------------------------------------------- اللاعبين
    const figs = new Map();
    function makeFig(p) {
        const root = new THREE.Group();
        const glow = new THREE.Mesh(new THREE.CircleGeometry(1.3, 40), new THREE.MeshBasicMaterial({ color: NIGHT.signal, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, map: radialTex() }));
        glow.rotation.x = -Math.PI / 2; glow.position.y = 0.02; root.add(glow);
        const ch = buildFigure(p, nNow > Q.liteAbove); root.add(ch);
        const name = sprite(512, 108, 0.85, 10); root.add(name);
        const badge = sprite(128, 128, 0.7, 12); badge.visible = false; root.add(badge);
        const hintTag = sprite(768, 140, 0.95, 11); hintTag.visible = false; root.add(hintTag);
        scene.add(root);
        return { root, glow, ch, name, badge, hintTag, look: lookKey(p), U: ch.userData, acc: 0, idx: figs.size, home: new THREE.Vector3(), podH: 0, hop: -1, ph: Math.random() * 6, scale: 0.001, flash: 0, lastSent: false };
    }
    function dropFig(f) {
        // أجزاء شخصية البروفايل تنظّفها dispose حقها (بعض أشكالها مشتركة بين الشخصيات)
        f.U.rig.dispose();
        scene.remove(f.root);
        f.root.traverse((o) => { if (o.isSprite) { o.material.map.dispose(); o.material.dispose(); } else if (o.isMesh && (o.userData.own || o === f.glow)) { o.geometry.dispose(); o.material.dispose(); } });
    }
    /** مكان كل لاعب: مجموعات صغيرة متفرقة على السطح (2 بكل مجموعة، وبعدها تكبر)، كل واحد يطالع منطقة الإشارة */
    function spot(i) {
        const C = CLUSTERS.length, c = CLUSTERS[i % C], slot = Math.floor(i / C), o = OFFS[slot % OFFS.length];
        // الإزاحة داخل المجموعة تدور مع اتجاه المجموعة
        const th = c[2], cs = Math.cos(th), sn = Math.sin(th), x = c[0] + o[0] * cs + o[1] * sn, z = c[1] - o[0] * sn + o[1] * cs;
        // يواجه منطقة الإشارة مع ميلان بسيط لشريكه بالمجموعة (يبان كأنهم يسولفون)
        const yaw = Math.atan2(PAD.x - x, PAD.z - z) + (slot % 2 ? -0.35 : 0.35);
        return { pos: new THREE.Vector3(x, 0, z), rot: yaw };
    }

    let F = null, focus = null;
    function roster() {
        if (F.G) return F.G.players.map((p) => ({ id: p.id, name: p.name, look: p.look, seat: p.seat, left: p.left }));
        return ((F.room && F.room.players) || []).map((p, i) => ({ id: p.id, name: p.name, look: p.look, seat: i, left: !p.online }));
    }
    function sync() {
        const list = roster(), keep = new Set(list.map((p) => p.id));
        for (const [id, f] of figs) if (!keep.has(id)) { dropFig(f); figs.delete(id); }
        setScale(list.length);
        list.forEach((p) => {
            let f = figs.get(p.id);
            if (f && f.look !== lookKey(p)) { dropFig(f); figs.delete(p.id); f = null; }
            if (!f) { f = makeFig(p); figs.set(p.id, f); }
            const S = spot(p.seat);
            f.home.copy(S.pos); f.root.rotation.y = S.rot; f.p = p;
            if (!f.placed) { f.root.position.copy(f.home); f.ch.position.set(0, 0, 0); f.baseY = 0; f.placed = true; }
        });
    }
    function headPos(f, out) { f.ch.getWorldPosition(out); out.y += 2.25 * f.ch.scale.y; return out; }
    function centroid(ids) {
        const c = new THREE.Vector3(); let n = 0, spread = 0; const tmp = new THREE.Vector3(), pts = [];
        ids.forEach((id) => { const f = figs.get(id); if (f) { headPos(f, tmp); c.add(tmp); pts.push(tmp.clone()); n++; } });
        if (!n) return null;
        c.divideScalar(n); pts.forEach((q) => { spread = Math.max(spread, q.distanceTo(c)); });
        return { c, spread };
    }
    function yawOf(f) { return f.root.rotation.y + f.ch.rotation.y; }

    // ---------------------------------------------------------------- كل فريم
    const clock = new THREE.Clock();
    const P = new THREE.Vector3(), Lk = new THREE.Vector3(), tmpV = new THREE.Vector3(), tmpW = new THREE.Vector3(), tmpL = new THREE.Vector3();
    const tmpColor = new THREE.Color(), tmpC2 = new THREE.Color();
    const vo = { x: 0, y: 0 };
    const mood = { dim: 0, hemi: 0.85, moon: 0.9, lamps: 1, city: 0.95, focus: 0, red: 0, search: 0, orb: 1 };
    let raf = 0, last = -1e9, lite = false, pf = { n: 0, s: 0, w: 0 }, fwFor = '';
    const mob = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    // المخرج: لقطة لها اسم — لو تغيّر الاسم وفيها «قطع» تنتقل الكاميرا فوراً، وإلا تنزلق
    const shot = { id: '', t0: 0, cut: false, subject: null, close: false };

    function frame(nowMs) {
        raf = requestAnimationFrame(frame);
        if (nowMs - last < 30) return;
        last = nowMs;
        const raw = clock.getDelta(), dt = Math.min(raw, 0.06), t = clock.elapsedTime;
        perf(raw);
        F = getFrame() || {}; sync(); frameNo++;
        const G = F.G, st = G && G.stage, k = st ? st.k : 'lobby';
        const now = F.now || Date.now();
        const el = st ? now - st.at : 0, dur = st && st.ends ? st.ends - st.at : 0, u = dur ? clamp01(el / dur) : 0;
        const players = G ? G.players : [];
        const pById = {}; players.forEach((p) => { pById[p.id] = p; });
        const batchIds = G && G.batch >= 0 ? players.filter((p) => p.batch === G.batch).map((p) => p.id) : [];
        const accused = G && G.accused;
        const res = G && G.result;
        const winners = res ? players.filter((p) => (res.winner === 'out' ? p.out : res.winner === 'in' ? !p.out : false)).map((p) => p.id) : [];
        const turn = (k === 'write' || k === 'show') && batchIds.length > 0;

        // ---- الشاشة
        if (!G) drawLed('خارج التغطية', 'امسح الباركود وادخل من جوالك', '');
        else if (k === 'intro') drawLed('خارج التغطية', 'استعدوا… بدأت المباراة', '');
        else if (k === 'deal') drawLed('المعلومات السرية', 'شوف كلمتك بجوالك', '');
        else if (turn) drawLed(G.rounds > 1 ? 'التلميح ' + (G.round + 1) + ' من ' + G.rounds : 'التلميحات', 'الدفعة ' + (G.batch + 1) + ' من ' + G.batches + ' · الفئة: ' + G.cat, '');
        else if (k === 'vote') drawLed('التصويت السري', 'صوّت من جوالك', 'red');
        else if (k === 'runoff') drawLed('تصويت فاصل', 'تعادل! صوّتوا بين المتعادلين', 'red');
        else if (k === 'reveal' || k === 'unmask') drawLed('لحظة الكشف', '', 'red');
        else if (k === 'guess' || k === 'guessed') drawLed('التخمين الأخير', 'فرصة أخيرة للفوز', 'red');
        else if (k === 'over') drawLed(res && res.winner === 'in' ? 'انكشف!' : res && res.winner === 'out' ? 'خارج التغطية فاز' : 'انتهت', G.words ? 'الكلمة: ' + G.words.word : '', '');

        // ---- الأجواء: وقت الدور الانتظار خافت · التصويت أحمر · الكشف: المدينة تطفي والكشاف يدوّر
        let tHemi = 0.85, tMoon = 0.9, tLamps = 1, tCity = 0.95, tFocus = 0, tRed = 0, tSearch = 0, tOrb = 1; focus = null;
        if (k === 'deal') { tLamps = 0.8; tCity = 0.8; }
        if (turn) { tHemi = 0.42; tMoon = 0.45; tLamps = 0.45; tOrb = 0.55; tCity = 0.55; }
        if (k === 'vote' || k === 'runoff') { tHemi = 0.65; tMoon = 0.7; tLamps = 0.8; tCity = 0.75; tRed = 0.6; }
        if (k === 'reveal') {
            const blk = ease(span(u, 0.05, 0.25));
            tHemi = 0.85 - blk * 0.5; tMoon = 0.9 - blk * 0.5; tLamps = 1 - blk * 0.75; tCity = 0.95 - blk * 0.85; tOrb = 1 - blk * 0.55; tRed = 0.4;
            tSearch = u > 0.2 ? 1 : 0; if (accused && u > 0.66) { focus = accused; tFocus = 1; }
        }
        if (k === 'unmask' || k === 'guess' || k === 'guessed') {
            tHemi = 0.4; tMoon = 0.45; tLamps = 0.35; tOrb = 0.5; focus = accused; tFocus = 1; tSearch = 0.7;
            tCity = G.accusedOut ? 0.15 + (k === 'unmask' && el < 1600 ? (Math.random() < 0.3 ? 0.7 : 0) : 0) : 0.85; tRed = G.accusedOut ? 0.7 : 0;
            if (k === 'guessed' && G.guessOk) { tCity = 1.1; tRed = 0.2; }
        }
        if (k === 'over') { tHemi = 0.9; tMoon = 0.9; tLamps = 1.1; tCity = 1.1; tFocus = winners.length && winners.length <= 3 ? 0.8 : 0; }
        const km = 1 - Math.exp(-dt * 3);
        mood.hemi += (tHemi - mood.hemi) * km; mood.moon += (tMoon - mood.moon) * km; mood.lamps += (tLamps - mood.lamps) * km;
        mood.city += (tCity - mood.city) * (k === 'unmask' ? 0.5 : km); mood.focus += (tFocus - mood.focus) * km; mood.orb += (tOrb - mood.orb) * km; mood.red += (tRed - mood.red) * km; mood.search += (tSearch - mood.search) * km;
        hemi.intensity = mood.hemi; moonL.intensity = mood.moon; front.intensity = 0.9 * (0.5 + 0.5 * mood.hemi / 0.85);
        orbL.intensity = 120 * mood.orb; orbHalo.material.opacity = 0.4 * mood.orb; orb.position.y = 13 + Math.sin(t * 0.6) * 0.25;
        lamps.forEach((l, i) => { l.intensity = mood.lamps * (8 + Math.sin(t * 3.1 + i * 1.7) * 0.4); });
        bulbs.mesh.material.color.set('#ffcf8a').multiplyScalar(0.35 + 0.65 * Math.min(1, mood.lamps));
        cityMat.emissiveIntensity = mood.city;
        mood.dim += ((turn ? 1 : 0) - mood.dim) * km; sky.material.color.setScalar(1 - mood.dim * 0.35);
        tmpColor.set(NIGHT.fog).lerp(tmpC2.set('#7a5a74'), mood.red * 0.4); scene.background.copy(tmpColor); scene.fog.color.copy(tmpColor);
        beaconMat.color.set('#ff9a9a').multiplyScalar(0.55 + 0.45 * Math.max(0, Math.sin(t * 2.4)));

        // موجات الإشارة: أسرع وقت الدور، حمراء وقت التصويت، تنقطع لما ينكشف خارج التغطية
        const broken = (k === 'unmask' || k === 'guess' || k === 'guessed') && G.accusedOut && !(k === 'guessed' && G.guessOk);
        const speed = turn ? 0.55 : 0.32;
        tmpColor.set(NIGHT.signal).lerp(tmpC2.set('#ff6b6b'), mood.red);
        waves.forEach((w) => {
            const q = (t * speed + w.ph) % 1, sc = 1 + q * 9;
            w.m.scale.set(sc, sc, sc); w.m.material.color.copy(tmpColor);
            w.m.material.opacity = broken || (k === 'reveal' && u > 0.1) ? 0 : (1 - q) * 0.25;
        });
        waves.band.material.color.copy(tmpColor); waves.band.material.opacity = turn ? 0.6 : 0.3;

        // ---- الشخصيات
        let seatNo = 0;
        const ordered = [...figs.values()].sort((a, b) => a.p.seat - b.p.seat);
        ordered.forEach((f) => {
            seatNo++;
            const p = f.p, gp = pById[p.id] || {}, U = f.U, ph = t * 2 + f.ph;
            const targetScale = p.left ? 0.82 : 1;
            f.scale += (targetScale - f.scale) * (1 - Math.exp(-dt * 6));
            const pop = f.scale < 0.98 && !p.left ? Math.sin(f.scale * Math.PI) * 0.15 : 0;
            f.ch.scale.setScalar(Math.max(0.001, f.scale + pop));
            f.root.position.lerp(f.home, 1 - Math.exp(-dt * 4));
            const inBatch = batchIds.indexOf(p.id) >= 0, upFront = inBatch && turn && !p.left;
            f.walking = walkTo(f, upFront ? frontSlot(batchIds.indexOf(p.id), batchIds.length, tmpW) : null, Math.min(raw, 0.25));

            let glowC = NIGHT.signal, glowO = 0, badge = null, badgeN = null, anim = 'idle';
            if (p.left) anim = 'still';
            else if (k === 'deal') anim = 'read';
            else if (k === 'write' && inBatch) { badge = gp.sent ? 'sent' : 'typing'; badgeN = gp.sent ? null : Math.floor(t * 3.2); anim = gp.sent ? 'idle' : 'type'; }
            else if (k === 'show' && inBatch) { badge = gp.hint ? null : 'none'; }
            else if (k === 'vote' || k === 'runoff') { const cand = !G.runoff || G.runoff.indexOf(p.id) >= 0; badge = gp.voted ? 'voted' : null; anim = gp.voted ? 'still' : 'read'; if (G.runoff && cand) { glowC = '#ff8a8a'; glowO = 0.5; } }
            else if (k === 'reveal' && G.tally) {
                const showAt = 0.2 + (seatNo / Math.max(1, figs.size)) * 0.4;
                if (u >= showAt && G.tally.counts[p.id] != null) { badge = 'count'; badgeN = G.tally.counts[p.id]; }
                anim = 'still'; if (p.id === accused && u > 0.66) { glowC = '#fff1d6'; glowO = 0.6; }
            }
            else if (k === 'unmask' || k === 'guess' || k === 'guessed') {
                if (p.id === accused) { glowC = G.accusedOut ? '#ff6b6b' : '#7fb0ff'; glowO = 0.7; badge = G.accusedOut ? 'out' : 'in'; anim = G.accusedOut ? (k === 'guessed' && G.guessOk ? 'cheer' : k === 'guess' ? 'type' : 'caught') : 'shrug'; }
                else anim = 'still';
            }
            else if (k === 'over' && res) {
                const win = winners.indexOf(p.id) >= 0;
                glowC = gp.out ? '#ff6b6b' : '#7fb0ff'; glowO = win ? 0.55 : 0; badge = gp.out ? 'out' : null;
                anim = win ? 'cheer' : res.winner === 'none' ? 'idle' : 'sad'; f.solo = winners.length <= 3;   // رقصة الفوز للفائزين القليلين، والباقين يقفزون
            }
            else if (k === 'intro' && el > 2600) anim = 'wave';
            const sentNow = k === 'write' && inBatch && !!gp.sent;
            if (sentNow && !f.lastSent) { f.hop = 0; f.flash = 1; }
            f.lastSent = sentNow;
            if (f.walking) anim = 'walk';

            f.flash = Math.max(0, f.flash - dt * 1.4);
            f.glow.material.color.set(f.flash > 0 ? '#8ff0b4' : glowC); f.glow.material.opacity = Math.min(0.85, glowO + f.flash * 0.7);
            f.glow.position.set(f.ch.position.x, f.ch.position.y + 0.02, f.ch.position.z);
            if (badge) { drawBadge(f.badge, badge, badgeN); f.badge.visible = true; const bs = badge === 'count' ? 0.95 : badge === 'typing' ? 0.95 : 0.7; f.badge.scale.set(bs, bs, 1); } else f.badge.visible = false;
            drawName(f.name, p.name, p, inBatch && turn ? '#c9b8ff' : (p.id === accused && (k === 'unmask' || k === 'guess' || k === 'guessed')) ? (G.accusedOut ? '#ef4444' : '#3b82f6') : null, p.left);
            f.name.visible = !(k === 'show' && inBatch);
            f.name.material.opacity = turn && !inBatch ? 0.3 : 1;
            animate(f, U, anim, dt, t, ph);
            f.name.position.copy(f.ch.position); f.name.position.y += 3.35;
            const showHints = (k === 'vote' || k === 'runoff') && !p.left;
            f.hintTag.visible = showHints;
            // بالتصويت الكاميرا بعيدة: الاسم وبطاقة التلميحات يكبرون مع المسافة عشان ينقرون
            const big = showHints ? Math.max(1, Math.min(2.2, cam.position.distanceTo(f.root.position) / 16)) : 1;
            if (f.name.userData.big !== big) { f.name.userData.big = big; f.name.scale.set(0.85 * 512 / 108 * big, 0.85 * big, 1); f.hintTag.scale.set(0.95 * 768 / 140 * big, 0.95 * big, 1); }
            f.name.position.y += 0.43 * (big - 1);   // الاسم الكبير يرتفع عشان ما يغطي الراس
            if (showHints) {
                drawHints(f.hintTag, (gp.hints || []).concat(gp.hint || []).filter(Boolean), !!(G.runoff && G.runoff.indexOf(p.id) < 0));
                f.hintTag.position.copy(f.ch.position); f.hintTag.position.y = f.name.position.y + 0.9 * big;
            }
            f.badge.position.copy(f.ch.position);
            if (badge === 'typing') { const a = -f.root.rotation.y; f.badge.position.x += Math.cos(a) * 1.0; f.badge.position.z -= Math.sin(a) * 1.0; f.badge.position.y += 2.85; }   // فقاعة الكتابة جنب الرأس
            else f.badge.position.y += (k === 'vote' || k === 'runoff') && !p.left ? 3.35 + 0.43 * (big - 1) + 1.75 * big : 4.1;
        });

        // ---- بقع منطقة الإشارة
        const hotOn = turn ? batchIds.length : 0;
        hot.forEach((H, i) => {
            const on = i < hotOn;
            H.a += ((on ? 1 : 0) - H.a) * (1 - Math.exp(-dt * 3.5));
            H.g.visible = H.a > 0.01;
            if (!H.g.visible) { H.sl.intensity = 0; return; }
            if (on) { frontSlot(i, hotOn, tmpW); H.g.position.set(tmpW.x, 0, tmpW.z); }
            const gp = on ? pById[batchIds[i]] || {} : {}, sent = k === 'write' ? gp.sent : !!gp.hint;
            H.ring.material.color.set(sent ? '#a6ecc2' : NIGHT.signal); H.ring.material.opacity = H.a * 0.45;
            H.pool.material.opacity = H.a * 0.22;
            H.sl.intensity = lite ? 0 : H.a * 44;
        });

        // ---- كشاف البرج: يمسح السطح ثم يثبت على المتّهم (ونفس الشي بالتخمين)
        if (mood.search > 0.01) {
            const list = ordered.filter((f) => !f.p.left);
            let aim = null;
            if (accused && figs.get(accused) && (k !== 'reveal' || u > 0.62)) aim = figs.get(accused).ch.getWorldPosition(tmpW);
            else if (list.length) { const s = (u - 0.2) / 0.42 * list.length * 1.2, i = Math.floor(Math.abs(s)) % list.length; aim = list[i].ch.getWorldPosition(tmpW); }
            if (aim) searchAim.lerp(aim, 1 - Math.exp(-dt * (accused && u > 0.62 ? 5 : 3.2)));
            search.lookAt(searchAim);
            searchCone.material.opacity = mood.search * 0.06;
            searchL.target.position.copy(searchAim); searchL.intensity = lite ? 0 : mood.search * 130;
        } else { searchCone.material.opacity = 0; searchL.intensity = 0; }
        // البقعة الأمامية على صاحب اللحظة / الفائزين
        let fT = null;
        if (focus && figs.get(focus)) fT = figs.get(focus).ch.getWorldPosition(tmpV).clone();
        else if (k === 'over' && winners.length) { const c = centroid(winners); if (c) fT = c.c; }
        if (fT) { focusL.target.position.lerp(tmpL.set(fT.x, 0, fT.z), km * 2); focusL.position.set(fT.x * 0.7, 18, fT.z + 11); }
        focusL.intensity = mood.focus * 60;

        // ---- ألعاب نارية
        if (k === 'over' && res && res.winner !== 'none') { if (fwFor !== G.mid) { fwFor = G.mid; fwNext = 0; } if (el < 9000 && t > fwNext) { fwNext = t + 0.7 + Math.random() * 0.5; launch(tmpV.set((Math.random() - 0.5) * 120, 35 + Math.random() * 25, -70 - Math.random() * 60)); } }
        if (k === 'guessed' && G.guessOk && fwFor !== G.mid + 'g') { fwFor = G.mid + 'g'; launch(tmpV.set(-30, 40, -80)); launch(tmpV.set(30, 45, -90)); }
        fws.forEach((f) => {
            if (f.t < 0) { f.pts.material.opacity = 0; return; }
            f.t += dt;
            for (let i = 0; i < FW_P; i++) { f.vel[i * 3 + 1] -= 6 * dt; for (let a = 0; a < 3; a++) { f.vel[i * 3 + a] *= 1 - dt * 0.9; f.pos[i * 3 + a] += f.vel[i * 3 + a] * dt; } }
            f.pts.geometry.attributes.position.needsUpdate = true;
            f.pts.material.opacity = Math.max(0, 1 - f.t / 2.4);
            if (f.t > 2.4) f.t = -1;
        });

        // ---- الكاميرا
        direct(k, u, el, G, batchIds, accused, winners, ordered, t);
        const asp = Math.max(0.3, (container.clientWidth || 1) / (container.clientHeight || 1));
        if (shot.justCut) { cam.position.copy(P); camLook.copy(Lk); shot.justCut = false; }
        else { const kc = 1 - Math.exp(-dt * (shot.rate || 2.2) * (mob ? 0.7 : 1)); cam.position.lerp(P, kc); camLook.lerp(Lk, kc); }
        cam.lookAt(camLook);
        const fov = asp < 0.8 ? 60 : asp < 1.3 ? 50 : 42;
        if (Math.abs(cam.fov - fov) > 0.05) { cam.fov += (fov - cam.fov) * 0.2; cam.updateProjectionMatrix(); }
        const tall = asp < 0.8; let sx = 0, sy = 0;
        if (!G) { if (tall) sy = 0.2; else sx = -0.15; }
        else if ((k === 'vote' || k === 'runoff') && !shot.close) { if (tall) sy = 0.14; else sx = 0.11; }
        else if (k === 'over') sy = 0.18;
        const kv = 1 - Math.exp(-dt * 3); vo.x += (sx - vo.x) * kv; vo.y += (sy - vo.y) * kv;
        const vw = container.clientWidth || 1, vh = container.clientHeight || 1;
        if (Math.abs(vo.x) > 0.002 || Math.abs(vo.y) > 0.002) cam.setViewOffset(vw, vh, vo.x * vw, vo.y * vh, vw, vh); else if (cam.view && cam.view.enabled) cam.clearViewOffset();
        // اللقطات القريبة: اللي يسد الكادر يختفي مؤقتاً، واللافتات الثانية تختفي عشان الوجه يبان
        const seg = camLook.clone().sub(cam.position), segL = seg.length(); seg.normalize();
        for (const [id, f] of figs) {
            let hide = false;
            if (id !== shot.subject && (shot.close || shot.occl)) { headPos(f, tmpV).y -= 0.8; const rel = tmpV.sub(cam.position), along = rel.dot(seg); hide = along > 0 && along < segL - (shot.close ? 0.5 : 1.2) && rel.addScaledVector(seg, -along).length() < (shot.close ? 1.5 : 1.3); }
            f.ch.visible = !hide;
            if (hide || (shot.close && id !== shot.subject)) { f.name.visible = false; f.badge.visible = false; }
        }
        if (composer && !lite) composer.render(); else r.render(scene, cam);
    }

    /**
     * مخرج اللقطات. كل لقطة: مكان الكاميرا P ونقطة النظر Lk، وتتحرك ببطء خلال مدتها (دولي)،
     * والانتقال بين اللقطات قطع مباشر (cut) للقطات الوجوه، أو انزلاق ناعم بين المراحل.
     */
    function setShot(id, o) {
        if (shot.id !== id) { shot.id = id; shot.t0 = clock.elapsedTime; shot.justCut = !!(o && o.cut); }
        shot.subject = (o && o.subject) || null; shot.close = !!(o && o.close); shot.occl = !!(o && o.occl); shot.rate = (o && o.rate) || 2.2;
        return clock.elapsedTime - shot.t0;
    }
    /** لقطة وجه: قدّام الشخصية وأعلى شوي، مع دفع بطيء للداخل */
    function face(f, s, dist, side, lift) {
        headPos(f, tmpV);
        const yaw = yawOf(f) + (side || 0), d = dist * 2.05 - Math.min(s, 4) * 0.1;
        P.set(tmpV.x + Math.sin(yaw) * d, tmpV.y + (lift == null ? 0.25 : lift) + 0.5, tmpV.z + Math.cos(yaw) * d);
        Lk.set(tmpV.x, tmpV.y - 0.35, tmpV.z);
    }
    function direct(k, u, el, G, batchIds, accused, winners, ordered, t) {
        const asp = (container.clientWidth || 1) / (container.clientHeight || 1), far = asp < 0.8 ? 1.7 : asp < 1.3 ? 1.2 : 1;
        const live = ordered.filter((f) => !f.p.left);
        if (!G) {
            // اللوبي: درون يدور ببطء حول السطح والمدينة ورا
            const s = setShot('lobby', { rate: 1.2 }), a = 0.35 + Math.sin(s * 0.05) * 0.5;
            P.set(Math.sin(a) * 40 * far * SF, 19 * Math.min(far, 1.3) * SF, ROOF.cz + Math.cos(a) * 40 * far * SF); Lk.set(0, 2, ROOF.cz - 2); return;
        }
        if (k === 'intro') {
            // درون من فوق المدينة ينزل على السطح، ثم قطع للقطة منخفضة تمر على وجوه اللاعبين
            if (u < 0.5) { setShot('intro-drone', { cut: true, rate: 3 }); const q = ease(u / 0.5); P.set(70 - 58 * q, 66 - 46 * q, 130 - 96 * q); Lk.set(0, 6 - 3 * q, -14 + 8 * q); return; }
            setShot('intro-low', { cut: true, rate: 3 }); const q = ease((u - 0.5) / 0.5);
            P.set(-12 + 24 * q, 1.7, 9.5 * far); Lk.set(-4 + 8 * q, 2.1, -1); return;
        }
        if (k === 'deal') {
            // كل واحد يطالع جواله: لقطات وجوه متتالية (الجوال ينوّر الوجه)
            if (!live.length) return;
            const i = Math.floor(el / 1400) % live.length, f = live[(i * 3) % live.length];
            const s = setShot('deal-' + f.p.id + '-' + Math.floor(el / 1400), { cut: true, subject: f.p.id, close: true, rate: 4 });
            face(f, s, 3.0 * Math.min(far, 1.3), 0.25, 0.1); return;
        }
        if ((k === 'write' || k === 'show') && batchIds.length) {
            const n = batchIds.length, spread = (n - 1) * FRONT_GAP / 2;
            const C = tmpL.set(PAD.x, PAD.h + 2.2, PAD.z);
            // لقطة أمامية ثابتة تقريباً تبيّن الدفعة كلها (من رجولهم لبطاقات أسمائهم)، مع انزلاق بطيء جداً يمين ويسار
            const s = setShot('turn-' + (G.round || 0) + '-' + G.batch, { cut: true, occl: true, rate: 2.2 });
            const d = (10.5 + spread * 1.75) * far, sway = Math.sin(s * 0.12) * 0.07;
            P.set(C.x + Math.sin(sway) * d, C.y + 3.4, C.z + Math.cos(sway) * d); Lk.set(C.x, C.y + 0.55, C.z); return;
        }
        if (k === 'vote' || k === 'runoff') {
            if (k === 'runoff' && G.runoff && G.runoff.length) {
                const cyc = Math.floor(el / 2200), f = figs.get(G.runoff[cyc % G.runoff.length]);
                if (f) { const s = setShot('run-' + cyc, { cut: true, subject: f.p.id, close: true, rate: 4 }); face(f, s, 3.4, cyc % 2 ? -0.35 : 0.35, 0.4); return; }
            }
            // التصويت: لقطة واسعة (بطاقات التلميحات فوق الأسماء) وبينها وجه كل لاعب بدوره، واسمه وتلميحاته أسفل الشاشة
            const vc = Math.floor(el / 3500);
            if (vc % 2 === 1 && live.length) {
                const f = live[((vc - 1) / 2) % live.length], s = setShot('vote-face-' + vc, { cut: true, subject: f.p.id, close: true, rate: 4 });
                face(f, s, 3.6 * Math.min(far, 1.3), vc % 4 === 1 ? 0.35 : -0.35, 0.3); return;
            }
            // الواسعة: درون فوق السطح بزاوية مايلة يدور ببطء، عشان تنقرا بطاقات التلميحات فوق الأسماء
            const s = setShot('vote-top-' + vc, { cut: vc > 0, rate: 1.6 }), a = vc * 0.5 + s * 0.035;
            P.set(Math.sin(a) * 10, 26 * Math.min(far, 1.3) * SF, ROOF.cz + 26 * far * SF + Math.cos(a) * 4); Lk.set(0, 0, ROOF.cz - 2.5); return;
        }
        const af = accused && figs.get(accused);
        if (k === 'reveal') {
            // إظلام ← كاميرا واسعة والكشاف يدوّر ← قطع على وجه المتّهم ودفع بطيء
            if (af && u > 0.66) { const s = setShot('rev-face', { cut: true, subject: accused, close: true, rate: 4 }); face(af, s, 4.2 * Math.min(far, 1.35), 0.15, 0.45); return; }
            const s = setShot('rev-wide', { cut: true, rate: 1.4, occl: false }); P.set(-18 + s * 0.7, 13 * SF, ROOF.cz + 30 * far * SF); Lk.set(0, 1, ROOF.cz - 3); return;
        }
        if ((k === 'unmask' || k === 'guess' || k === 'guessed') && af) {
            // لقطة البطل: منخفضة وتدور حوله، والبرج ورا
            const s = setShot('hero-' + k, { cut: k !== 'guessed', subject: accused, close: true, rate: 3 });
            headPos(af, tmpV);
            const yaw = yawOf(af) + 0.45 + s * 0.06 * (k === 'guess' ? 1 : 0.5), d = (k === 'guess' ? 7 : 8) * Math.min(far, 1.4);
            P.set(tmpV.x + Math.sin(yaw) * d, tmpV.y - 0.2, tmpV.z + Math.cos(yaw) * d); Lk.set(tmpV.x, tmpV.y - 0.7, tmpV.z); return;
        }
        if (k === 'over') {
            if (winners.length && winners.length <= 3) {
                const c = centroid(winners);
                if (c) { const s = setShot('win-hero', { cut: true, subject: winners.length === 1 ? winners[0] : null, occl: true, rate: 2 }), a = Math.sin(s * 0.12) * 0.5, d = (6 + c.spread * 1.3) * Math.min(far, 1.4); P.set(c.c.x + Math.sin(a) * d, c.c.y - 0.4, c.c.z + Math.cos(a) * d); Lk.set(c.c.x, c.c.y + 0.6, c.c.z); return; }
            }
            // فوز جماعي: لقطة واسعة من مستوى منخفض والألعاب النارية فوق المدينة
            const s = setShot('win-wide', { cut: true, rate: 1.5 }), a = -0.25 + s * 0.03; P.set(Math.sin(a) * 32 * far * SF, 5, ROOF.cz + Math.cos(a) * 32 * far * SF); Lk.set(0, 6, ROOF.cz - 10); return;
        }
        const s = setShot('wide', { rate: 1.6 }), a = Math.sin(s * 0.05) * 0.3; P.set(Math.sin(a) * 34 * far * SF, 13 * SF, ROOF.cz + Math.cos(a) * 34 * far * SF); Lk.set(0, 2, ROOF.cz - 2);
    }

    /** يحرك الشخصية لمكان (عالمي) أو يرجعها لمكانها بمجموعتها (null). يرجع true وهي تمشي. */
    function walkTo(f, world, dt) {
        f.root.updateMatrixWorld();
        if (world) { const wy = world.y; tmpL.copy(world); f.root.worldToLocal(tmpL); tmpL.y = wy - f.root.position.y; }
        else tmpL.set(0, 0, 0);
        const cp = f.ch.position, dx = tmpL.x - cp.x, dz = tmpL.z - cp.z, dist = Math.hypot(dx, dz);
        if (dist > 0.06) {
            const st = Math.min(dist, dt * WALK_SPEED);
            cp.x += dx / dist * st; cp.z += dz / dist * st;
            f.baseYaw = Math.atan2(dx, dz);
            const toD = Math.hypot(tmpL.x - cp.x, tmpL.z - cp.z);
            f.baseY = world && toD < 1.2 ? tmpL.y * (1 - toD / 1.2) : world ? 0 : Math.max(0, (f.baseY || 0) - dt * 0.6);
            return true;
        }
        cp.x = tmpL.x; cp.z = tmpL.z; f.baseY = tmpL.y;
        f.baseYaw = world ? -f.root.rotation.y : 0;   // بمنطقة الإشارة يواجه الكاميرا
        return false;
    }

    /**
     * حركة الشخصية حسب الحدث، على هيكل شخصية البروفايل: حركات الحفلة المسجّلة (وقوف، مشي، تلويح، قفز، رقصة الفوز)
     * وفوقها وضعيات يدوية للعظام (يمسك الجوال ويكتب، يرفع يدينه، يسولف). المنتظرين هادئين.
     * بالأعداد الكبيرة البعيدين يتحدّثون كل ثالث إطار (أخف على جهاز المذيع).
     */
    let frameNo = 0;
    function animate(f, U, anim, dt, t, ph) {
        const r = U.rig, B = r.bones;
        let clip = 0, mood = 'smile', y = 0, ry = f.baseYaw || 0;
        if (anim === 'walk') clip = 1;
        else if (anim === 'wave') clip = 3;
        else if (anim === 'cheer') { clip = f.solo ? 'win' : 6; mood = 'laugh'; }
        else if (anim === 'sad') mood = 'sad';
        else if (anim === 'caught') mood = 'scared';
        else if (anim === 'type' || anim === 'read') mood = 'focus';
        else if (anim === 'shrug') mood = 'laugh';
        if (U.clip !== clip) { r.play(clip); U.clip = clip; }
        r.mood(mood);
        U.phone.visible = anim === 'type' || anim === 'read';
        f.acc += dt;
        const important = anim !== 'idle' && anim !== 'still' && anim !== 'chat';
        if (important || nNow <= 24 || (frameNo + f.idx) % 3 === 0) {
            r.update(f.acc); f.acc = 0;
            // ---- الوضعيات اليدوية فوق الحركة (العظام بوضع T: يسار الشخصية +X، والوجه +Z)
            const set = (b, x, yy, z) => { if (B[b]) B[b].rotation.set(x, yy, z); };
            if (anim === 'type' || anim === 'read') {
                const tap = anim === 'type' ? Math.sin(t * 16 + f.ph) * 0.08 : 0;
                set('LeftArm', 0, -1.15, -0.75); set('RightArm', 0, 1.15, 0.75);
                set('LeftForeArm', 0, -1.05 - tap, 0); set('RightForeArm', 0, 1.05 - tap, 0);
                set('Head', 0.42 + Math.sin(t * 1.3 + f.ph) * 0.03, 0, Math.sin(t * 0.9 + f.ph) * 0.04);
            } else if (anim === 'caught') {
                set('LeftArm', 0, 0, 1.25); set('RightArm', 0, 0, -1.25); set('LeftForeArm', 0, 0, 0.3); set('RightForeArm', 0, 0, -0.3);
                set('Head', 0, Math.sin(t * 6) * 0.25, 0);
            } else if (anim === 'shrug') {
                set('LeftArm', 0, -0.5, -0.7); set('RightArm', 0, 0.5, 0.7); set('LeftForeArm', 0, -0.6, 0.6); set('RightForeArm', 0, 0.6, -0.6);
                set('Head', 0, 0, 0.18);
            } else if (anim === 'sad') {
                set('Head', 0.4, 0, 0);
            } else if (anim === 'chat') {
                const c = t * 1.6 + f.ph * 3;
                set('Head', 0, Math.sin(c * 0.5) * 0.35, Math.sin(c) * 0.05);
                if (Math.sin(c * 0.7) > 0.2) { set('RightArm', 0, 0.6, 0.95 + Math.sin(c * 3) * 0.15); set('RightForeArm', 0, 0.9 + Math.sin(c * 2.3) * 0.2, 0); }
            }
        }
        if (f.hop >= 0) { f.hop += dt; const q = f.hop / 0.5; if (q >= 1) f.hop = -1; else y += Math.sin(q * Math.PI) * 0.4; }
        f.ch.position.y = (f.baseY || 0) + y;
        let dy = ry - f.ch.rotation.y; dy = Math.atan2(Math.sin(dy), Math.cos(dy));
        f.ch.rotation.y += dy * (1 - Math.exp(-dt * 8));
    }

    // وضع الأداء: الإطارات تحت 22/ث ← بدون ظلال ولا توهّج ولا كشافات حقيقية
    function perf(raw) {
        if (lite || !autoGfx || raw > 0.5) return; pf.w += raw; if (pf.w < 3) return; pf.n++; pf.s += raw;
        if (pf.s >= 2) { const fps = pf.n / pf.s; pf.n = 0; pf.s = 0; if (fps < 22) goLite(); }
    }
    function goLite() {
        lite = true; moonL.castShadow = false; r.shadowMap.enabled = false; r.setPixelRatio(0.8); resize();
        lamps.forEach((l, i) => { if (i % 2) l.visible = false; });
        scene.traverse((o) => { if (o.material) [].concat(o.material).forEach((m) => { m.needsUpdate = true; }); });
    }
    function resize() { const w = container.clientWidth || 1, h = container.clientHeight || 1; r.setSize(w, h, false); if (composer) composer.setSize(w, h); cam.aspect = w / h; cam.updateProjectionMatrix(); }
    const ro = new ResizeObserver(resize); ro.observe(container); resize();
    if (level === 'low') goLite();   // «ضعيف»: وضع الأداء من البداية
    raf = requestAnimationFrame(frame);

    const proj = new THREE.Vector3();
    return {
        /** مكان فوق رأس الشخصية على الشاشة (بكسل) — لبطاقات التلميح بشاشة البث */
        project(id) {
            const f = figs.get(id); if (!f) return null;
            f.ch.getWorldPosition(proj); proj.y += 3.05; proj.project(cam);
            const w = container.clientWidth, h = container.clientHeight;
            return { x: (proj.x * 0.5 + 0.5) * w, y: (-proj.y * 0.5 + 0.5) * h, on: proj.z < 1 && Math.abs(proj.x) < 1.1 && Math.abs(proj.y) < 1.1 };
        },
        /** صاحب اللقطة القريبة الحالية (لاسمه أسفل الشاشة) أو null */
        subject() { return shot.close ? shot.subject : null; },
        /* للفحص بالاختبارات */ _peek(id) { const f = figs.get(id); if (!f) return null; const w = new THREE.Vector3(); f.badge.getWorldPosition(w); const c = w.clone().project(cam); return { badge: f.badge.visible, name: f.name.visible, op: f.name.material.opacity, w: w.toArray().map((x) => +x.toFixed(2)), scr: [+(c.x).toFixed(2), +(c.y).toFixed(2), +(c.z).toFixed(3)], chVis: f.ch.visible, key: f.badge.userData.key }; },
        isLite: () => lite,
        gfx: () => level,
        dispose() {
            cancelAnimationFrame(raf); ro.disconnect();
            for (const [, f] of figs) dropFig(f); figs.clear();
            scene.traverse((o) => { o.geometry && o.geometry.dispose(); [].concat(o.material || []).forEach((m) => { for (const kk in m) if (m[kk] && m[kk].isTexture) m[kk].dispose(); m.dispose(); }); });
            MATS.clear(); MATS_SET.clear(); r.dispose(); r.domElement.remove();
        }
    };
}
