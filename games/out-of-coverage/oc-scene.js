/**
 * «برا السالفة» — مشهد شاشة البث ثلاثي الأبعاد (Three.js 0.160).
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
const NIGHT = { fog: '#4a4466', signal: '#f2c48e' }, SKY = NIGHT;
// الأرض تحت بيتنا (سطحنا على ارتفاع 0، وبيوت الفريج أوطى منه)
const GROUND_Y = -9;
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
    if (!m) { m = new THREE.MeshStandardMaterial(Object.assign({ color, roughness: 0.7, envMapIntensity: 0.18 }, o || {})); MATS.set(key, m); MATS_SET.add(m); }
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
// صور البطاقة فوق الرأس: صورة تيك توك (لو اللاعب موثّق) وإلا صورة شخصيته (نفس صورة الجوال من oc-looks.js)
const AV_IMG = new Map(), PH_IMG = new Map();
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
// صورة تيك توك: من خادم الموقع (/api/public/streamer-avatar) بـCORS عشان تنرسم على اللوحة بدون ما «تتلوّث»
function photoImg(url) {
    if (!url) return null;
    if (url.charAt(0) === '/') url = ((window.AGPAuth && window.AGPAuth.API_BASE) || '') + url;
    let im = PH_IMG.get(url);
    if (!im) {
        im = new Image(); im.crossOrigin = 'anonymous'; im.decoding = 'async';
        im.onload = () => { im._ok = true; }; im.onerror = () => { im._bad = true; };
        im.src = url; PH_IMG.set(url, im);
        if (PH_IMG.size > 300) PH_IMG.delete(PH_IMG.keys().next().value);
    }
    return im._ok ? im : null;
}
/**
 * بطاقة الاسم فوق الرأس: صورة دائرية كبيرة (تيك توك أو الشخصية) فوق، وتحتها كبسولة الاسم بخط عريض،
 * وسهم صغير يأشّر على الشخصية. ring = لون الحلقة لصاحب اللحظة (برا السالفة أحمر، بريء أزرق، دوره بنفسجي)
 */
function drawName(sp, name, p, ring, dim) {
    const ph = photoImg(p.avatar), av = ph || avatarImg(p);
    const key = [name, lookKey(p), p.avatar || '', ring, dim, FONTS_OK, ph ? 'p' : av ? 'a' : '-'].join('|'); if (sp.userData.key === key) return; sp.userData.key = key;
    const { c, tex } = sp.userData, ctx = c.getContext('2d'), W = c.width, H = c.height;
    ctx.clearRect(0, 0, W, H);
    ctx.globalAlpha = dim ? 0.5 : 1;
    const R = 46, cx = W / 2, cy = 8 + R, rc = ring || '#d9ceff';
    // كبسولة الاسم
    ctx.font = '800 38px ' + FONT; ctx.direction = 'rtl';
    const nm = name.length > 14 ? name.slice(0, 13) + '…' : name;
    const tw = Math.min(360, ctx.measureText(nm).width), bw = tw + 52, bh = 58, bx = (W - bw) / 2, by = cy + R - 10;
    ctx.save(); ctx.shadowColor = 'rgba(0,0,0,.45)'; ctx.shadowBlur = 14; ctx.shadowOffsetY = 4;
    roundRect(ctx, bx, by, bw, bh, bh / 2);
    const g = ctx.createLinearGradient(0, by, 0, by + bh); g.addColorStop(0, 'rgba(52,40,92,.95)'); g.addColorStop(1, 'rgba(24,19,44,.95)');
    ctx.fillStyle = g; ctx.fill(); ctx.restore();
    ctx.lineWidth = 3; ctx.strokeStyle = ring || 'rgba(214,202,255,.45)'; roundRect(ctx, bx, by, bw, bh, bh / 2); ctx.stroke();
    // سهم تحت الكبسولة
    ctx.beginPath(); ctx.moveTo(cx - 11, by + bh - 1); ctx.lineTo(cx, by + bh + 12); ctx.lineTo(cx + 11, by + bh - 1); ctx.closePath();
    ctx.fillStyle = 'rgba(24,19,44,.95)'; ctx.fill();
    ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(nm, cx, by + bh / 2 + 2, tw);
    // الصورة: حلقة بلون اللحظة وتوهّج خفيف
    ctx.save(); ctx.shadowColor = ring || 'rgba(167,139,250,.6)'; ctx.shadowBlur = ring ? 18 : 10;
    ctx.beginPath(); ctx.arc(cx, cy, R + 4, 0, TAU); ctx.fillStyle = rc; ctx.fill(); ctx.restore();
    ctx.save(); ctx.beginPath(); ctx.arc(cx, cy, R, 0, TAU); ctx.closePath(); ctx.clip();
    ctx.fillStyle = '#e9e4f5'; ctx.fillRect(cx - R, cy - R, R * 2, R * 2);
    if (ph) { const s = Math.max(R * 2 / ph.width, R * 2 / ph.height); ctx.drawImage(ph, cx - ph.width * s / 2, cy - ph.height * s / 2, ph.width * s, ph.height * s); }
    else if (av) ctx.drawImage(av, cx - R, cy - R + 3, R * 2, R * 2);
    ctx.restore();
    tex.needsUpdate = true;
}
const BADGE = {
    typing: { bg: '#7c3aed', t: '✍', fs: 64 }, sent: { bg: '#16a34a', t: '✓', fs: 74 }, none: { bg: '#52525b', t: '✕', fs: 64 },
    voted: { bg: '#a78bfa', t: '✓', fs: 74 }, out: { bg: '#e2483d', t: '📵', fs: 60, img: '1f4f5' }, in: { bg: '#2f7de1', t: '📶', fs: 60, img: '1f4f6' }
};
// إيموجي أبل للشارات فوق الراس (نفس مصدر js/agp-apple-emoji.js). لين تتحمّل الصورة يطلع الإيموجي نص، ولو ما تحمّلت يبقى النص
const APPLE_EMOJI = 'https://cdn.jsdelivr.net/npm/emoji-datasource-apple@16.0.0/img/apple/64/', emojiImgs = {};
function emojiImg(code, onload) {
    let im = emojiImgs[code];
    if (!im) { im = emojiImgs[code] = new Image(); im.crossOrigin = 'anonymous'; im.decoding = 'async'; im.src = APPLE_EMOJI + code + '.png'; }
    if (!im.complete) im.addEventListener('load', onload, { once: true });
    return im;
}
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
    if (B.img) {
        const im = emojiImg(B.img, () => { if (sp.userData.key === key) { sp.userData.key = null; drawBadge(sp, kind, n); } });
        if (im.complete && im.naturalWidth) { ctx.drawImage(im, 28, 28, 72, 72); tex.needsUpdate = true; return; }
    }
    ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.font = '800 ' + B.fs + 'px ' + FONT;
    ctx.fillText(B.t, 64, 68);
    tex.needsUpdate = true;
}
let FONTS_OK = 0;
try { document.fonts && document.fonts.ready.then(() => { FONTS_OK = 1; }); } catch (e) { }

// ---------------------------------------------------------------- المسرح
// opts.gfx = إعداد «الرسومات» (auto · min · low · mid · high)، opts.level = المستوى الفعلي (oc-gfx.js يحسبه لـ auto).
// ضعيف: بدون ظلال ولا توهّج وشخصيات خفيفة · متوازن: الوضع العادي · قوي: دقة أعلى وظلال لأعداد أكبر.
// بس «تلقائي» ينزل لوضع الأداء لحاله لو طاحت الإطارات؛ المستوى اللي يختاره المذيع يثبت.
const GFX = {
    min: { dpr: .6, shadows: false, bloom: false, liteAbove: 0, shadowMax: 0, shadowMap: 512 },   // «ضعيفة جداً»: ضعيفة بدقة 0.6
    low: { dpr: 1, shadows: false, bloom: false, liteAbove: 0, shadowMax: 0, shadowMap: 512 },
    mid: { dpr: 1.5, shadows: true, bloom: true, liteAbove: 20, shadowMax: 30, shadowMap: 1024 },
    high: { dpr: 2, shadows: true, bloom: true, liteAbove: 40, shadowMax: 60, shadowMap: 2048 }
};
export function createStage(container, getFrame, opts) {
    opts = opts || {};
    const level = GFX[opts.level] ? opts.level : 'mid', Q = GFX[level], autoGfx = !opts.gfx || opts.gfx === 'auto';
    const r = new THREE.WebGLRenderer({ antialias: level !== 'low' && level !== 'min', powerPreference: 'high-performance' });
    r.setPixelRatio(Math.min(devicePixelRatio || 1, Q.dpr));
    r.outputColorSpace = THREE.SRGBColorSpace;
    r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 1.0;   // تعريض هادي: ألوان ناعمة بدون حرق بالأبيض
    r.shadowMap.enabled = Q.shadows; r.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(r.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(SKY.fog);
    scene.fog = new THREE.FogExp2(SKY.fog, 0.0026);
    try { const pm = new THREE.PMREMGenerator(r); scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture; pm.dispose(); } catch (e) { }
    const cam = new THREE.PerspectiveCamera(42, 1, 0.1, 900); cam.position.set(36, 20, 44);
    const camLook = new THREE.Vector3(0, 2, 0);

    // ---------------------------------------------------------------- السماء: ليل الفريج — كحلي ناعم فوق، وتوهّج رملي وردي هادي عند الأفق
    const sky = new THREE.Mesh(new THREE.SphereGeometry(600, 32, 16), new THREE.MeshBasicMaterial({ side: THREE.BackSide, fog: false, depthWrite: false, map: canvasTex(8, 512, (g, w, h) => {
        const gr = g.createLinearGradient(0, 0, 0, h);
        gr.addColorStop(0, '#171b3a'); gr.addColorStop(0.24, '#242b55'); gr.addColorStop(0.39, '#3f4172'); gr.addColorStop(0.465, '#7a6690'); gr.addColorStop(0.5, '#c39392'); gr.addColorStop(0.525, '#e3b894'); gr.addColorStop(0.55, '#7a5f66'); gr.addColorStop(1, '#2a2230');
        g.fillStyle = gr; g.fillRect(0, 0, w, h);
    }) }));
    scene.add(sky);
    {
        // نجوم الصحراء: كثيرة وناعمة، بحجمين
        [[520, 1.1, 0.42], [90, 2.0, 0.6]].forEach(([n, size, op]) => {
            const pos = new Float32Array(n * 3);
            for (let i = 0; i < n; i++) { const a = Math.random() * TAU, e = 0.18 + Math.pow(Math.random(), 0.8) * 1.3, R = 560; pos[i * 3] = Math.cos(a) * Math.cos(e) * R; pos[i * 3 + 1] = Math.sin(e) * R; pos[i * 3 + 2] = Math.sin(a) * Math.cos(e) * R; }
            const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
            scene.add(new THREE.Points(g, new THREE.PointsMaterial({ color: '#f1ead9', size, sizeAttenuation: false, fog: false, transparent: true, opacity: op, depthWrite: false })));
        });
        // هلال بهالة دافية
        const moon = new THREE.Sprite(new THREE.SpriteMaterial({ map: canvasTex(256, 256, (c, w, h) => {
            const gr = c.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2); gr.addColorStop(0, 'rgba(255,236,205,.42)'); gr.addColorStop(0.32, 'rgba(250,225,200,.16)'); gr.addColorStop(1, 'rgba(240,210,200,0)'); c.fillStyle = gr; c.fillRect(0, 0, w, h);
            const m = document.createElement('canvas'); m.width = w; m.height = h; const q = m.getContext('2d');
            q.fillStyle = '#fff5e4'; q.beginPath(); q.arc(w / 2, h / 2, 34, 0, TAU); q.fill();
            q.globalCompositeOperation = 'destination-out'; q.beginPath(); q.arc(w / 2 + 15, h / 2 - 9, 31, 0, TAU); q.fill();
            c.drawImage(m, 0, 0);
        }), fog: false, depthWrite: false, transparent: true }));
        moon.position.set(-190, 170, -430); moon.scale.setScalar(120); scene.add(moon);
    }

    // ---------------------------------------------------------------- الإضاءة: سماء باردة ناعمة + ارتداد دافي من الرمل، وضوء قمر من ورا يحدد الشخصيات
    const hemi = new THREE.HemisphereLight('#b7bce6', '#8f6d55', 1.0); scene.add(hemi);
    const moonL = new THREE.DirectionalLight('#cfd7ff', 0.65); moonL.position.set(-30, 34, -40); moonL.target.position.set(0, 0, 0); scene.add(moonL.target);
    moonL.castShadow = true; moonL.shadow.mapSize.set(Q.shadowMap, Q.shadowMap); moonL.shadow.bias = -0.0005; moonL.shadow.normalBias = 0.03; moonL.shadow.radius = 5;
    Object.assign(moonL.shadow.camera, { left: -34, right: 34, top: 30, bottom: -30, near: 1, far: 120 }); scene.add(moonL);
    const front = new THREE.DirectionalLight('#ffdcb8', 0.7); front.position.set(8, 14, 40); scene.add(front);
    const lamps = CLUSTERS.map(([x, z]) => { const l = new THREE.PointLight('#ffb36c', 6, 14, 1.5); l.position.set(x, 3.2, z); scene.add(l); return l; });
    // نور دافي عام من فوق الجلسة (بدون مصدر ظاهر)
    const orb = new THREE.Group(); orb.position.set(0, 13, ROOF.cz + 2); scene.add(orb);
    const orbL = new THREE.PointLight('#ffd9ae', 120, 70, 1.2); orb.add(orbL);
    const orbHalo = new THREE.Sprite(new THREE.SpriteMaterial({ map: radialTex(), color: '#ffe2bd', transparent: true, opacity: 0, depthWrite: false })); orbHalo.visible = false; orb.add(orbHalo);
    const focusL = new THREE.SpotLight('#ffeedd', 0, 44, 0.4, 1, 1.3); focusL.position.set(0, 18, 12); scene.add(focusL); scene.add(focusL.target);

    // سعفة نخل (منحنية للأسفل) — للنخيل البعيد والقريب
    const frondG = (() => { const g = new THREE.PlaneGeometry(0.5, 2.4, 1, 6); g.translate(0, 1.2, 0); const p = g.attributes.position; for (let i = 0; i < p.count; i++) { const y = p.getY(i), t = y / 2.4; p.setX(i, p.getX(i) * Math.sin(Math.PI * Math.min(1, t * 1.1 + 0.05))); p.setZ(i, -t * t * 1.1); } g.computeVertexNormals(); return g; })();
    // ---------------------------------------------------------------- الفريج: بيوت جص وطين واطية حولنا، براجيل، نخيل، مسجد، وكثبان بعيدة
    const winTex = canvasTex(128, 128, (g, w, h) => {
        g.fillStyle = '#000'; g.fillRect(0, 0, w, h);
        for (let y = 18; y < h - 26; y += 50) for (let x = 12; x < w - 18; x += 36) {
            if (Math.random() < 0.5) continue;
            g.fillStyle = Math.random() < 0.8 ? '#ffc488' : '#ffe2b8'; g.globalAlpha = 0.3 + Math.random() * 0.5;
            roundRect(g, x, y, 13, 22, 6); g.fill();
        }
        g.globalAlpha = 1;
    });
    winTex.wrapS = winTex.wrapT = THREE.RepeatWrapping;
    const cityMat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.96, emissive: '#ffffff', emissiveMap: winTex, emissiveIntensity: 0.5, envMapIntensity: 0.12 });
    {
        const SAND = ['#cdb497', '#d6bf9f', '#bfa48a', '#ddc9ad', '#c6a98c', '#b99c82'].map((c) => new THREE.Color(c));
        const bg = new THREE.BoxGeometry(1, 1, 1); bg.translate(0, 0.5, 0);
        const N = 280, houses = new THREE.InstancedMesh(bg, cityMat, N);
        const towerMat = new THREE.MeshStandardMaterial({ color: '#c8ad90', roughness: 0.95, envMapIntensity: 0.1, map: canvasTex(64, 128, (g, w, h) => {
            g.fillStyle = '#e2cfb4'; g.fillRect(0, 0, w, h);
            g.fillStyle = '#4a3a34'; for (let x = 8; x < w - 4; x += 14) g.fillRect(x, 10, 7, 52);   // فتحات البرجيل
            g.fillStyle = 'rgba(120,90,70,.25)'; g.fillRect(0, 66, w, 4);
        }) });
        const towers = new THREE.InstancedMesh(bg, towerMat, 90), lips = new THREE.InstancedMesh(bg, new THREE.MeshStandardMaterial({ color: '#d9c6aa', roughness: 0.95, envMapIntensity: 0.1 }), N);
        const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3(), ps = new THREE.Vector3(), Y = new THREE.Vector3(0, 1, 0);
        const glowPts = [];
        let k = 0, kt = 0, guard = 0;
        while (k < N && guard++ < 3000) {
            const a = Math.random() * TAU, d = 44 + Math.pow(Math.random(), 0.75) * 220;
            const x = Math.cos(a) * d, z = Math.sin(a) * d, rot = Math.round(Math.random() * 3) * Math.PI / 2 + (Math.random() - 0.5) * 0.12;
            const w = 9 + Math.random() * 9, dd = 9 + Math.random() * 9, h = 4.5 + Math.random() * 4;   // سطوحهم تحت سطحنا
            sc.set(w, h, dd); ps.set(x, GROUND_Y, z); q.setFromAxisAngle(Y, rot);
            m4.compose(ps, q, sc); houses.setMatrixAt(k, m4); houses.setColorAt(k, SAND[k % SAND.length]);
            sc.set(w + 0.4, 0.7, dd + 0.4); ps.set(x, GROUND_Y + h, z); m4.compose(ps, q, sc); lips.setMatrixAt(k, m4); k++;
            if (kt < 90 && Math.random() < 0.3) {
                const tw = 2.2 + Math.random() * 0.8, th = 4 + Math.random() * 2.5, ox = (w / 2 - tw / 2) * (Math.random() < 0.5 ? -1 : 1), oz = (dd / 2 - tw / 2) * (Math.random() < 0.5 ? -1 : 1);
                const off = new THREE.Vector3(ox, 0, oz).applyAxisAngle(Y, rot);
                sc.set(tw, th, tw); ps.set(x + off.x, GROUND_Y + h, z + off.z); m4.compose(ps, q, sc); towers.setMatrixAt(kt++, m4);
            }
            // إضاءات سطوح الجيران الصغيرة (ناس سهرانين)
            if (Math.random() < 0.35) for (let i = 0; i < 6; i++) glowPts.push(x + (Math.random() - 0.5) * w * 0.9, GROUND_Y + h + 0.6, z + (Math.random() - 0.5) * dd * 0.9);
        }
        houses.count = k; lips.count = k; towers.count = kt; scene.add(houses); scene.add(lips); scene.add(towers);
        const gp = new THREE.BufferGeometry(); gp.setAttribute('position', new THREE.Float32BufferAttribute(glowPts, 3));
        scene.add(new THREE.Points(gp, new THREE.PointsMaterial({ color: '#ffc98c', size: 0.55, transparent: true, opacity: 0.85, depthWrite: false, toneMapped: false })));
        // الأرض: رمل وسكك
        const ground = new THREE.Mesh(new THREE.CircleGeometry(620, 48), new THREE.MeshStandardMaterial({ color: '#6e5a4e', roughness: 1, envMapIntensity: 0 }));
        ground.rotation.x = -Math.PI / 2; ground.position.y = GROUND_Y; scene.add(ground);
        // نخيل الفريج (أمرين رسم)
        const NP = 70, trunkG = new THREE.CylinderGeometry(0.22, 0.38, 1, 7); trunkG.translate(0, 0.5, 0);
        const FR = 9, crownG = frondG.clone();
        const trunks = new THREE.InstancedMesh(trunkG, new THREE.MeshStandardMaterial({ color: '#7b5f49', roughness: 1 }), NP);
        const crowns = new THREE.InstancedMesh(crownG, new THREE.MeshStandardMaterial({ color: '#5d7853', roughness: 0.95, side: THREE.DoubleSide }), NP * FR);
        const e = new THREE.Euler(0, 0, 0, 'YXZ');
        let kp = 0, kc = 0; guard = 0;
        while (kp < NP && guard++ < 1000) {
            const a = Math.random() * TAU, d = 40 + Math.random() * 200, x = Math.cos(a) * d, z = Math.sin(a) * d, h = 8 + Math.random() * 6;
            ps.set(x, GROUND_Y, z); q.setFromAxisAngle(Y, 0); sc.set(1, h, 1); m4.compose(ps, q, sc); trunks.setMatrixAt(kp++, m4);
            const r0 = Math.random() * TAU;
            for (let i = 0; i < FR; i++) { e.set(0.6 + Math.random() * 0.6, r0 + i / FR * TAU, 0); q.setFromEuler(e); ps.set(x, GROUND_Y + h, z); sc.setScalar(1.7 + Math.random() * 0.5); m4.compose(ps, q, sc); crowns.setMatrixAt(kc++, m4); }
        }
        trunks.count = kp; crowns.count = kc; scene.add(trunks); scene.add(crowns);
        // مسجد الحي: قبة ومنارة بنور أخضر هادي
        {
            const g = new THREE.Group(); g.position.set(-70, GROUND_Y, -150); g.rotation.y = 0.3; scene.add(g);
            const wm = new THREE.MeshStandardMaterial({ color: '#e1d2bb', roughness: 0.9, emissive: '#ffffff', emissiveMap: winTex, emissiveIntensity: 0.35 });
            add(g, new THREE.BoxGeometry(26, 9, 26), wm, 0, 4.5, 0);
            add(g, new THREE.CylinderGeometry(6.2, 6.2, 2, 28), wm, 0, 10, 0);
            add(g, new THREE.SphereGeometry(6.2, 28, 14, 0, TAU, 0, Math.PI / 2), M('#ece2d2', { roughness: 0.6 }), 0, 11, 0);
            add(g, new THREE.CylinderGeometry(1.5, 1.8, 30, 14), wm, 15, 15, -9);
            add(g, new THREE.CylinderGeometry(2.4, 2.2, 1.2, 14), M('#d4c3aa'), 15, 27, -9);
            add(g, new THREE.CylinderGeometry(1.1, 1.1, 3, 14), new THREE.MeshBasicMaterial({ color: '#a9e2bf', toneMapped: false }), 15, 29.3, -9);
            add(g, new THREE.ConeGeometry(1.3, 3.2, 14), M('#ece2d2'), 15, 32.4, -9);
        }
        // كثبان رملية بعيدة ورا البيوت
        const dunes = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 20, 10, 0, TAU, 0, Math.PI / 2), new THREE.MeshStandardMaterial({ color: '#a5806a', roughness: 1, envMapIntensity: 0 }), 26);
        for (let i = 0; i < 26; i++) { const a = (i / 26) * TAU + Math.random() * 0.2, d = 300 + Math.random() * 120; ps.set(Math.cos(a) * d, GROUND_Y - 2, Math.sin(a) * d); q.setFromAxisAngle(Y, Math.random() * TAU); sc.set(70 + Math.random() * 60, 14 + Math.random() * 18, 40 + Math.random() * 30); m4.compose(ps, q, sc); dunes.setMatrixAt(i, m4); }
        scene.add(dunes);
    }

    // ---------------------------------------------------------------- خامات الجلسة المشتركة (زوالي سدو، مساند، دلال)
    // ألوان السدو مطفية وناعمة: أحمر طوبي، كريمي، فحمي، ذهبي ترابي
    const SADU = { red: '#a9574d', cream: '#eadcc3', coal: '#3b3236', ochre: '#c89b56', indigo: '#4f5583' };
    function saduStripes(g, w, h, y0, y1, flip) {
        const bh = y1 - y0, n = Math.max(6, Math.round(w / bh));
        g.fillStyle = SADU.coal; g.fillRect(0, y0, w, bh);
        g.fillStyle = SADU.cream;
        for (let i = 0; i < n; i++) { const x = i * w / n; g.beginPath(); g.moveTo(x, flip ? y0 : y1); g.lineTo(x + w / n / 2, flip ? y1 : y0); g.lineTo(x + w / n, flip ? y0 : y1); g.closePath(); g.fill(); }
    }
    const rugTex = canvasTex(512, 416, (g, w, h) => {
        g.fillStyle = SADU.red; g.fillRect(0, 0, w, h);
        g.fillStyle = SADU.cream; g.fillRect(0, 0, w, 18); g.fillRect(0, h - 18, w, 18);
        saduStripes(g, w, h, 30, 70, false); saduStripes(g, w, h, h - 70, h - 30, true);
        for (let y = 96; y < h - 96; y += 56) {
            g.fillStyle = (y / 56) % 2 < 1 ? SADU.ochre : SADU.cream; g.fillRect(0, y, w, 6);
            for (let x = 24; x < w; x += 48) { g.fillStyle = SADU.coal; g.beginPath(); g.moveTo(x, y + 14); g.lineTo(x + 12, y + 28); g.lineTo(x, y + 42); g.lineTo(x - 12, y + 28); g.closePath(); g.fill(); g.fillStyle = SADU.cream; g.fillRect(x - 3, y + 25, 6, 6); }
        }
        for (let i = 0; i < 3000; i++) { g.fillStyle = 'rgba(0,0,0,' + (Math.random() * 0.06).toFixed(3) + ')'; g.fillRect(Math.random() * w, Math.random() * h, 2, 2); }
    });
    const rugMat = new THREE.MeshStandardMaterial({ color: '#ffffff', map: rugTex, roughness: 1, envMapIntensity: 0.05 });
    const cushMats = [SADU.red, SADU.cream, SADU.indigo, SADU.ochre, '#7d8a6a'].map((c) => new THREE.MeshStandardMaterial({ color: c, roughness: 1, envMapIntensity: 0.05 }));
    const brass = new THREE.MeshStandardMaterial({ color: '#c9a160', roughness: 0.42, metalness: 0.75, envMapIntensity: 0.55 });
    const palmWood = new THREE.MeshStandardMaterial({ color: '#8a6a4f', roughness: 0.9 });
    const SHARED = [rugMat, rugTex, brass, palmWood].concat(cushMats);
    /** دلة قهوة صغيرة */
    function dallah(par, x, z, s) {
        const g = new THREE.Group(); g.position.set(x, 0, z); g.scale.setScalar(s || 1); par.add(g);
        add(g, new THREE.CylinderGeometry(0.17, 0.21, 0.22, 16), brass, 0, 0.11, 0);
        add(g, new THREE.CylinderGeometry(0.08, 0.17, 0.18, 16), brass, 0, 0.31, 0);
        add(g, new THREE.ConeGeometry(0.1, 0.16, 16), brass, 0, 0.48, 0);
        add(g, new THREE.SphereGeometry(0.03, 8, 6), brass, 0, 0.58, 0);
        const sp = add(g, new THREE.CylinderGeometry(0.02, 0.035, 0.32, 6), brass, 0.2, 0.33, 0); sp.rotation.z = -0.9;
        return g;
    }
    /** نخلة صغيرة بقصرية فخار (للسطح) */
    const potClay = new THREE.MeshStandardMaterial({ color: '#b5836a', roughness: 0.92 });
    const frondMats = ['#6f8f62', '#7f9c6c', '#5f7e58'].map((c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.95, side: THREE.DoubleSide }));
    SHARED.push(potClay, ...frondMats);
    const potG = new THREE.LatheGeometry([[0, 0], [0.5, 0], [0.62, 0.15], [0.72, 0.6], [0.66, 0.95], [0.74, 1.0], [0.7, 1.05], [0, 1.05]].map((q) => new THREE.Vector2(q[0], q[1])), 20);
    function palm(par, x, z, k, h) {
        const g = new THREE.Group(); g.position.set(x, 0, z); g.scale.setScalar(k || 1); par.add(g);
        add(g, potG, potClay, 0, 0, 0).receiveShadow = true;
        const H = h || 2.6;
        for (let i = 0; i < 5; i++) add(g, new THREE.CylinderGeometry(0.13 - i * 0.008, 0.16 - i * 0.008, H / 5, 8), palmWood, 0, 1.0 + H / 10 + i * H / 5, 0);
        for (let i = 0; i < 9; i++) {
            const f = new THREE.Mesh(frondG, frondMats[i % 3]); f.castShadow = true;
            f.position.set(0, 1.0 + H, 0); f.rotation.order = 'YXZ'; f.rotation.y = i / 9 * TAU + Math.random() * 0.3; f.rotation.x = 0.7 + Math.random() * 0.5; g.add(f);
        }
        return g;
    }

    // ---------------------------------------------------------------- السطح (ينعاد بناؤه لما يكبر عدد اللاعبين)
    const ledC = document.createElement('canvas'); ledC.width = 1536; ledC.height = 480;
    const ledTex = new THREE.CanvasTexture(ledC); ledTex.colorSpace = THREE.SRGBColorSpace; ledTex.anisotropy = 4;
    const beaconMat = new THREE.MeshBasicMaterial({ color: '#ffd29a', toneMapped: false });
    const bulbMat = new THREE.MeshBasicMaterial({ color: '#ffcf8a', toneMapped: false });
    const embers = { l: null, mat: new THREE.MeshBasicMaterial({ color: '#ff8a3d', toneMapped: false }) };
    const KEEP = new Set([ledTex, beaconMat, bulbMat, cityMat, cityMat.emissiveMap, embers.mat, potG, frondG].concat(SHARED));
    const bulbs = { mesh: null }, BB = { x: 0, z: 0, y: 4.4 };
    let terrace = null;
    function buildTerrace() {
        if (terrace) {
            scene.remove(terrace);
            terrace.traverse((o) => { if (o.geometry && !KEEP.has(o.geometry)) o.geometry.dispose(); [].concat(o.material || []).forEach((m) => { if (KEEP.has(m) || MATS_SET.has(m)) return; for (const kk in m) if (m[kk] && m[kk].isTexture && !KEEP.has(m[kk])) m[kk].dispose(); m.dispose(); }); });
        }
        const T = terrace = new THREE.Group(); scene.add(T);
        // بيتنا: جدرانه جص وشبابيكه دافية، وسطحه هو الجلسة
        const own = new THREE.Mesh(new THREE.BoxGeometry(ROOF.w, -GROUND_Y - 0.5, ROOF.d), cityMat); own.position.set(0, (GROUND_Y - 0.5) / 2, ROOF.cz); T.add(own);
        const hw = ROOF.w / 2, hd = ROOF.d / 2, Z0 = ROOF.cz - hd, Z1 = ROOF.cz + hd;
        // ---- أرضية السطح: جص رملي مطفي بتفاوت ناعم وفواصل خفيفة
        const plaster = new THREE.MeshStandardMaterial({ color: '#bfae98', roughness: 0.97, envMapIntensity: 0.08, map: canvasTex(512, 512, (g, w, h) => {
            g.fillStyle = '#e8d8bf'; g.fillRect(0, 0, w, h);
            for (let i = 0; i < 2200; i++) { const dark = Math.random() < 0.55; g.fillStyle = dark ? 'rgba(130,95,65,' + (Math.random() * 0.045).toFixed(3) + ')' : 'rgba(255,250,240,' + (Math.random() * 0.06).toFixed(3) + ')'; g.beginPath(); g.arc(Math.random() * w, Math.random() * h, 2 + Math.random() * 12, 0, TAU); g.fill(); }
            g.strokeStyle = 'rgba(140,105,75,.18)'; g.lineWidth = 3;
            for (let x = 0; x <= w; x += 256) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, h); g.stroke(); }
            for (let y = 0; y <= h; y += 256) { g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke(); }
        }) });
        plaster.map.wrapS = plaster.map.wrapT = THREE.RepeatWrapping; plaster.map.repeat.set(ROOF.w / 8, ROOF.d / 8);
        const roof = new THREE.Mesh(new THREE.BoxGeometry(ROOF.w, 0.5, ROOF.d), plaster); roof.position.set(0, -0.25, ROOF.cz); roof.receiveShadow = true; T.add(roof);
        // ---- سور السطح: جدار جص واطي وفوقه شرفات مثلثة (الطراز الخليجي القديم)
        const wallMat = new THREE.MeshStandardMaterial({ color: '#cfb89b', roughness: 0.96, envMapIntensity: 0.08 });
        const capMat = new THREE.MeshStandardMaterial({ color: '#dcc8ab', roughness: 0.95, envMapIntensity: 0.08 });
        const WH = 1.15, merlons = [];
        [[0, Z0, ROOF.w, 0.5, 0], [0, Z1, ROOF.w, 0.5, 0], [-hw, ROOF.cz, 0.5, ROOF.d, 1], [hw, ROOF.cz, 0.5, ROOF.d, 1]].forEach(([x, z, w, d, side]) => {
            const wl = add(T, new THREE.BoxGeometry(w, WH, d), wallMat, x, WH / 2, z); wl.receiveShadow = true;
            add(T, new THREE.BoxGeometry(w + 0.12, 0.12, d + 0.12), capMat, x, WH + 0.06, z);
            const len = side ? d : w, n = Math.floor(len / 1.25);
            for (let i = 0; i < n; i++) { const o = -len / 2 + (i + 0.5) * len / n; merlons.push(side ? [x, z + o] : [x + o, z]); }
        });
        {
            const mg = new THREE.ConeGeometry(0.34, 0.62, 4); mg.rotateY(Math.PI / 4); mg.translate(0, 0.31, 0);
            const im = new THREE.InstancedMesh(mg, capMat, merlons.length), m4 = new THREE.Matrix4();
            merlons.forEach(([x, z], i) => { m4.makeTranslation(x, WH + 0.12, z); im.setMatrixAt(i, m4); });
            im.castShadow = true; T.add(im);
        }
        // ---- جلسة لكل مجموعة: زولية سدو، ومساند من ورا، وصينية دلة، وفانوس على عمود
        CLUSTERS.forEach(([x, z, th], ci) => {
            const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = th; T.add(g);
            const rug = new THREE.Mesh(new THREE.BoxGeometry(6.2, 0.06, 5.0), rugMat); rug.position.y = 0.03; rug.receiveShadow = true; g.add(rug);
            const cm = cushMats[ci % cushMats.length], cm2 = cushMats[(ci + 2) % cushMats.length];
            add(g, new THREE.BoxGeometry(5.6, 0.24, 0.95), cm, 0, 0.18, 2.1).receiveShadow = true;
            [-1.9, 0, 1.9].forEach((cx) => { const b = add(g, new THREE.BoxGeometry(1.7, 0.85, 0.34), cm2, cx, 0.62, 2.45); b.rotation.x = -0.22; });
            [-2.95, 2.95].forEach((cx) => add(g, new THREE.CylinderGeometry(0.22, 0.22, 0.95, 12), cm, cx, 0.42, 2.1).rotation.x = Math.PI / 2);
            add(g, new THREE.CylinderGeometry(0.5, 0.5, 0.04, 24), brass, -2.2, 0.08, 1.25);
            dallah(g, -2.35, 1.2, 0.8);
            [[-1.95, 1.4], [-2.05, 1.05]].forEach(([a, b]) => add(g, new THREE.CylinderGeometry(0.05, 0.035, 0.08, 10), M('#f2ead9', { roughness: 0.4 }), a, 0.14, b));
            // فانوس على عمود خشب بزاوية الجلسة
            add(g, new THREE.CylinderGeometry(0.06, 0.07, 2.7, 8), palmWood, 3.25, 1.35, 2.55);
            add(g, new THREE.BoxGeometry(0.06, 0.06, 0.6), palmWood, 3.25, 2.66, 2.3);
            add(g, new THREE.BoxGeometry(0.3, 0.42, 0.3), bulbMat, 3.25, 2.3, 2.02);
            add(g, new THREE.ConeGeometry(0.26, 0.2, 4), brass, 3.25, 2.6, 2.02).rotation.y = Math.PI / 4;
            add(g, new THREE.BoxGeometry(0.36, 0.05, 0.36), brass, 3.25, 2.07, 2.02);
        });
        // ---- قصاري فخار بنخيل صغير على الأطراف
        const inset = 3.0, step = 9;
        for (let x = -hw + inset; x <= hw - inset; x += step) {
            if (Math.abs(x) > 11) palm(T, x, Z0 + inset, 1.0, 2.4 + Math.random() * 0.8);
            if (Math.abs(x) > 17) palm(T, x, Z1 - inset, 0.95, 2.2 + Math.random() * 0.8);
        }
        for (let z = Z0 + inset + step; z <= Z1 - inset - step; z += step) { palm(T, -hw + inset, z, 1.0, 2.4 + Math.random() * 0.8); palm(T, hw - inset, z, 1.0, 2.4 + Math.random() * 0.8); }
        // ---- غرفة الدرج (جص بباب خشب مقوّس) والبرجيل بالزاويتين الخلفيتين
        {
            const hut = new THREE.Group(); hut.position.set(-hw + 4.5, 0, Z0 + 3); T.add(hut);
            add(hut, new THREE.BoxGeometry(6, 3.2, 4), wallMat, 0, 1.6, 0).receiveShadow = true;
            add(hut, new THREE.BoxGeometry(6.2, 0.14, 4.2), capMat, 0, 3.27, 0);
            for (let i = 0; i < 5; i++) add(hut, new THREE.ConeGeometry(0.3, 0.55, 4), capMat, -2.4 + i * 1.2, 3.6, 2.0).rotation.y = Math.PI / 4;
            add(hut, new THREE.BoxGeometry(1.3, 2.1, 0.1), M('#6e4a34', { roughness: 0.8 }), 1.2, 1.05, 2.02);
            add(hut, new THREE.CylinderGeometry(0.65, 0.65, 0.1, 20, 1, false, 0, Math.PI), M('#6e4a34', { roughness: 0.8 }), 1.2, 2.1, 2.02).rotation.set(Math.PI / 2, 0, Math.PI / 2);
            for (let i = 0; i < 3; i++) for (let j = 0; j < 4; j++) add(hut, new THREE.SphereGeometry(0.035, 6, 4), brass, 0.85 + i * 0.35, 0.4 + j * 0.45, 2.08);
            add(hut, new THREE.BoxGeometry(0.3, 0.4, 0.26), bulbMat, 2.3, 2.4, 2.12);
            const tw = new THREE.Group(); tw.position.set(hw - 4.5, 0, Z0 + 3.2); T.add(tw);
            const towerTex = canvasTex(128, 256, (g, w, h) => {
                g.fillStyle = '#e0ccb0'; g.fillRect(0, 0, w, h);
                g.fillStyle = '#4b3b34'; for (let x = 12; x < w - 8; x += 24) { g.fillRect(x, 16, 12, 92); g.beginPath(); g.arc(x + 6, 16, 6, Math.PI, 0); g.fill(); }
                g.fillStyle = 'rgba(120,90,70,.3)'; g.fillRect(0, 118, w, 6);
                for (let i = 0; i < 500; i++) { g.fillStyle = 'rgba(120,90,60,' + (Math.random() * 0.05).toFixed(3) + ')'; g.fillRect(Math.random() * w, 130 + Math.random() * (h - 130), 3, 3); }
            });
            add(tw, new THREE.BoxGeometry(3.6, 8.5, 3.6), new THREE.MeshStandardMaterial({ color: '#ffffff', map: towerTex, roughness: 0.96, envMapIntensity: 0.08 }), 0, 4.25, 0).receiveShadow = true;
            add(tw, new THREE.BoxGeometry(3.8, 0.14, 3.8), capMat, 0, 8.57, 0);
            [[-1.4, 1.7], [0, 1.7], [1.4, 1.7], [-1.4, -1.7], [0, -1.7], [1.4, -1.7], [1.7, 0], [-1.7, 0]].forEach(([a, b]) => add(tw, new THREE.ConeGeometry(0.28, 0.55, 4), capMat, a, 8.9, b).rotation.y = Math.PI / 4);
            [[-1.82, -1.82], [1.82, -1.82], [-1.82, 1.82], [1.82, 1.82]].forEach(([a, b]) => add(tw, new THREE.CylinderGeometry(0.09, 0.09, 1.2, 6), palmWood, a, 8.6, b).rotation.z = Math.PI / 2);
        }

        const bulbPts = [];
        // ---- عريش سعف بجلسة أرضية (الزاوية الأمامية اليسار)
        {
            const g = new THREE.Group(); g.position.set(-hw + 8.5, 0, Z1 - 7.5); T.add(g);
            [[-3.2, -2.4], [3.2, -2.4], [-3.2, 2.4], [3.2, 2.4]].forEach(([a, b]) => add(g, new THREE.CylinderGeometry(0.17, 0.2, 3.6, 8), palmWood, a, 1.8, b));
            [-2.4, 2.4].forEach((b) => add(g, new THREE.BoxGeometry(7, 0.22, 0.26), palmWood, 0, 3.65, b));
            const khoos = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 1, side: THREE.DoubleSide, map: canvasTex(256, 256, (q, w, h) => {
                q.fillStyle = '#b89a72'; q.fillRect(0, 0, w, h);
                for (let i = -h; i < w; i += 16) { q.strokeStyle = 'rgba(240,220,180,.35)'; q.lineWidth = 6; q.beginPath(); q.moveTo(i, 0); q.lineTo(i + h, h); q.stroke(); q.strokeStyle = 'rgba(90,65,40,.25)'; q.beginPath(); q.moveTo(i + h, 0); q.lineTo(i, h); q.stroke(); }
            }) });
            add(g, new THREE.BoxGeometry(7.4, 0.1, 5.6), khoos, 0, 3.85, 0);
            const rug = new THREE.Mesh(new THREE.BoxGeometry(6, 0.06, 4.4), rugMat); rug.position.y = 0.03; rug.receiveShadow = true; g.add(rug);
            add(g, new THREE.BoxGeometry(5.6, 0.24, 0.9), cushMats[2], 0, 0.18, -1.75);
            [-1.9, 0, 1.9].forEach((cx) => add(g, new THREE.BoxGeometry(1.7, 0.8, 0.32), cushMats[0], cx, 0.6, -2.1).rotation.x = 0.22);
            [-1, 1].forEach((sd) => { add(g, new THREE.BoxGeometry(0.9, 0.24, 3.6), cushMats[2], sd * 2.55, 0.18, 0.1); add(g, new THREE.BoxGeometry(0.32, 0.8, 1.6), cushMats[3], sd * 2.9, 0.6, -0.6).rotation.z = -sd * 0.22; });
            add(g, new THREE.CylinderGeometry(0.75, 0.75, 0.06, 24), brass, 0, 0.32, 0.2); add(g, new THREE.CylinderGeometry(0.1, 0.14, 0.3, 8), palmWood, 0, 0.15, 0.2);
            dallah(g, 0.1, 0.1, 0.9).position.y = 0.35;
            for (let i = -3; i <= 3; i++) for (let j = -2; j <= 2; j += 2) bulbPts.push(new THREE.Vector3(g.position.x + i, 3.45 - Math.random() * 0.25, g.position.z + j));
        }
        // ---- ركن القهوة والشبّة: مصطبة خشب عليها دلال، ومنقلة جمر تضوي (الزاوية الأمامية اليمين)
        {
            const g = new THREE.Group(); g.position.set(hw - 8, 0, Z1 - 6.5); g.rotation.y = -0.5; T.add(g);
            add(g, new THREE.BoxGeometry(4.6, 0.7, 1.2), M('#8d6b50', { roughness: 0.85 }), 0, 0.35, -0.6);
            add(g, new THREE.BoxGeometry(4.8, 0.08, 1.35), M('#a17d5d', { roughness: 0.75 }), 0, 0.74, -0.6);
            [-1.5, -0.6, 0.3].forEach((a, i) => { const d = dallah(g, a, -0.6, 1.1 - i * 0.1); d.position.y = 0.78; });
            add(g, new THREE.CylinderGeometry(0.42, 0.42, 0.04, 20), brass, 1.4, 0.8, -0.6);
            for (let i = 0; i < 5; i++) add(g, new THREE.CylinderGeometry(0.05, 0.035, 0.08, 10), M('#f2ead9', { roughness: 0.4 }), 1.25 + (i % 3) * 0.14, 0.86, -0.7 + Math.floor(i / 3) * 0.2);
            // المنقلة
            const br = new THREE.Group(); br.position.set(0.2, 0, 1.0); g.add(br);
            add(br, new THREE.BoxGeometry(1.2, 0.36, 0.8), M('#3d3333', { roughness: 0.6, metalness: 0.5 }), 0, 0.42, 0);
            [[-0.5, -0.32], [0.5, -0.32], [-0.5, 0.32], [0.5, 0.32]].forEach(([a, b]) => add(br, new THREE.CylinderGeometry(0.04, 0.04, 0.3, 6), M('#3d3333', { roughness: 0.6, metalness: 0.5 }), a, 0.12, b));
            const coal = new THREE.Mesh(new THREE.PlaneGeometry(1.0, 0.62), embers.mat); coal.rotation.x = -Math.PI / 2; coal.position.y = 0.61; br.add(coal);
            for (let i = 0; i < 9; i++) add(br, new THREE.DodecahedronGeometry(0.08 + Math.random() * 0.04), M('#2a2222', { roughness: 1 }), (Math.random() - 0.5) * 0.85, 0.63, (Math.random() - 0.5) * 0.5);
            const el = new THREE.PointLight('#ff9148', 5, 9, 1.6); el.position.set(0, 1.1, 0); br.add(el); embers.l = el;
            add(g, new THREE.BoxGeometry(5.0, 0.08, 0.08), palmWood, 0, 3.3, -0.6);
            [-2.4, 2.4].forEach((a) => add(g, new THREE.CylinderGeometry(0.06, 0.07, 3.3, 8), palmWood, a, 1.65, -0.6));
            [-1.6, 0, 1.6].forEach((a) => { add(g, new THREE.CylinderGeometry(0.008, 0.008, 0.6, 4), palmWood, a, 3.0, -0.6); add(g, new THREE.BoxGeometry(0.26, 0.36, 0.26), bulbMat, a, 2.55, -0.6); });
        }
        // ---- حلقة فوانيس أرضية صغيرة حول زولية السالفة
        {
            const N = 28, im = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.1, 0.12, 0.28, 8), bulbMat, N), cap = new THREE.InstancedMesh(new THREE.ConeGeometry(0.14, 0.12, 8), brass, N), m4 = new THREE.Matrix4();
            for (let i = 0; i < N; i++) { const a = i / N * TAU, x = PAD.x + Math.sin(a) * (PAD.r + 1.2), z = PAD.z + Math.cos(a) * (PAD.r + 1.2); m4.makeTranslation(x, 0.14, z); im.setMatrixAt(i, m4); m4.makeTranslation(x, 0.34, z); cap.setMatrixAt(i, m4); }
            T.add(im); T.add(cap);
        }
        // ---- حبال لمبات دافية بين أعمدة خشب على الأطراف
        {
            const posts = [[-hw + 0.9, Z0 + 0.9], [-hw + 0.9, ROOF.cz], [-hw + 0.9, Z1 - 0.9], [hw - 0.9, Z0 + 0.9], [hw - 0.9, ROOF.cz], [hw - 0.9, Z1 - 0.9], [0, Z0 + 0.9]];
            posts.forEach(([x, z]) => add(T, new THREE.CylinderGeometry(0.06, 0.08, 3.6, 8), palmWood, x, 1.8, z));
            const runs = [[0, 1], [1, 2], [3, 4], [4, 5], [0, 6], [6, 3]];
            const wire = new THREE.LineBasicMaterial({ color: '#5a4a44', transparent: true, opacity: 0.6 });
            runs.forEach(([a, b]) => {
                const A = new THREE.Vector3(posts[a][0], 3.5, posts[a][1]), Bp = new THREE.Vector3(posts[b][0], 3.5, posts[b][1]), pts = [];
                for (let i = 0; i <= 18; i++) { const t = i / 18, p = A.clone().lerp(Bp, t); p.y -= Math.sin(t * Math.PI) * 0.8; pts.push(p); if (i % 2 === 1) bulbPts.push(p.clone().add(new THREE.Vector3(0, -0.1, 0))); }
                T.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), wire));
            });
            const bm = new THREE.InstancedMesh(new THREE.SphereGeometry(0.09, 8, 6), bulbMat, bulbPts.length);
            const m4 = new THREE.Matrix4(); bulbPts.forEach((p, i) => { m4.makeTranslation(p.x, p.y, p.z); bm.setMatrixAt(i, m4); });
            T.add(bm); bulbs.mesh = bm;
        }

        // ---- لوحة الشاشة على طرف السطح الخلفي: إطار خشب بتاج مقوّس وحواف نحاس
        BB.z = Z0 + 2.2;
        {
            const g = new THREE.Group(); g.position.set(BB.x, BB.y, BB.z); T.add(g);
            const frameMat = new THREE.MeshStandardMaterial({ color: '#6a4a36', roughness: 0.7, envMapIntensity: 0.2 });
            add(g, new THREE.BoxGeometry(15.4, 5.2, 0.6), frameMat, 0, 0, 0);
            const scr = new THREE.Mesh(new THREE.PlaneGeometry(14.6, 4.56), new THREE.MeshBasicMaterial({ map: ledTex, toneMapped: false })); scr.position.z = 0.31; g.add(scr);
            [[0, 2.62, 15.5, 0.08], [0, -2.62, 15.5, 0.08]].forEach(([x, y, w, hh]) => add(g, new THREE.BoxGeometry(w, hh, 0.66), brass, x, y, 0));
            add(g, new THREE.CylinderGeometry(2.2, 2.2, 0.5, 40, 1, false, -Math.PI / 2, Math.PI), frameMat, 0, 2.6, 0).rotation.x = Math.PI / 2;
            add(g, new THREE.CylinderGeometry(1.6, 1.6, 0.56, 40, 1, false, -Math.PI / 2, Math.PI), M('#3a2a2e', { roughness: 0.8 }), 0, 2.6, 0).rotation.x = Math.PI / 2;
            [-5.5, 5.5].forEach((x) => add(g, new THREE.BoxGeometry(0.5, BB.y - 2.6, 0.5), frameMat, x, -2.6 - (BB.y - 2.6) / 2, -0.1));
            add(g, new THREE.BoxGeometry(0.34, 0.46, 0.34), beaconMat, 0, 3.55, 0.05);
            add(g, new THREE.ConeGeometry(0.3, 0.22, 4), brass, 0, 3.89, 0.05).rotation.y = Math.PI / 4;
        }
    }
    buildTerrace();
    // موجات «السالفة»: حلقات ناعمة تطلع من زولية النص على الأرض
    const waves = [0, 1, 2].map((i) => {
        const m = new THREE.Mesh(new THREE.TorusGeometry(1, 0.012, 6, 96), new THREE.MeshBasicMaterial({ color: SKY.signal, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
        m.rotation.x = Math.PI / 2; m.position.set(PAD.x, 0.07, PAD.z); scene.add(m); return { m, ph: i / 3 };
    });
    let ledKey = '';
    function drawLed(title, sub, tone) {
        const k = title + '|' + sub + '|' + tone + '|' + FONTS_OK; if (k === ledKey) return; ledKey = k;
        const g = ledC.getContext('2d'), W = ledC.width, H = ledC.height;
        const gr = g.createLinearGradient(0, 0, W, H); gr.addColorStop(0, tone === 'red' ? '#5a2d33' : '#3b2c40'); gr.addColorStop(1, tone === 'red' ? '#33191f' : '#241b2c'); g.fillStyle = gr; g.fillRect(0, 0, W, H);
        // زخرفة سدو خفيفة فوق وتحت
        g.globalAlpha = 0.22; saduStripes(g, W, H, 14, 44, false); saduStripes(g, W, H, H - 44, H - 14, true); g.globalAlpha = 1;
        // أيقونة: فقاعة سالفة، ونقطة طالعة برا
        const bx = W / 2, by = 112, soft = tone === 'red' ? '#f3b9b0' : '#f1d3a8';
        g.fillStyle = soft; roundRect(g, bx - 62, by - 40, 124, 74, 30); g.fill();
        g.beginPath(); g.moveTo(bx - 22, by + 30); g.lineTo(bx - 40, by + 52); g.lineTo(bx + 2, by + 32); g.closePath(); g.fill();
        g.fillStyle = tone === 'red' ? '#5a2d33' : '#3b2c40'; [-30, 0].forEach((dx) => { g.beginPath(); g.arc(bx + dx, by - 3, 9, 0, TAU); g.fill(); });
        g.fillStyle = tone === 'red' ? '#ff9b8e' : '#ffb87a'; g.beginPath(); g.arc(bx + 88, by - 30, 11, 0, TAU); g.fill();
        g.direction = 'rtl'; g.textAlign = 'center'; g.textBaseline = 'middle';
        g.font = '800 112px ' + FONT; g.fillStyle = '#fff6ea'; g.fillText(title, W / 2, 268);
        g.font = '600 52px ' + FONT; g.fillStyle = tone === 'red' ? '#f6d4cf' : '#f1dfc8'; g.fillText(sub || '', W / 2, 372);
        ledTex.needsUpdate = true;
    }

    // ---------------------------------------------------------------- زولية السالفة: سدو دائري سميك بالنص (هنا يوقف صاحب الدور)
    {
        const top = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 1, envMapIntensity: 0.05, map: canvasTex(1024, 1024, (g, w, h) => {
            const cx = w / 2, cy = h / 2, R = w / 2;
            const ring = (r, c) => { g.fillStyle = c; g.beginPath(); g.arc(cx, cy, r, 0, TAU); g.fill(); };
            ring(R, SADU.cream); ring(R - 18, SADU.red); ring(R - 64, SADU.coal);
            // مثلثات السدو على الحلقة
            const tri = (r0, r1, n, c, flip) => { g.fillStyle = c; for (let i = 0; i < n; i++) { const a0 = i / n * TAU, a1 = (i + 0.5) / n * TAU, a2 = (i + 1) / n * TAU; const rr = flip ? r1 : r0, rt = flip ? r0 : r1; g.beginPath(); g.moveTo(cx + Math.cos(a0) * rr, cy + Math.sin(a0) * rr); g.lineTo(cx + Math.cos(a1) * rt, cy + Math.sin(a1) * rt); g.lineTo(cx + Math.cos(a2) * rr, cy + Math.sin(a2) * rr); g.closePath(); g.fill(); } };
            tri(R - 110, R - 64, 64, SADU.cream, false);
            ring(R - 110, SADU.red); ring(R - 124, SADU.ochre); ring(R - 134, SADU.red);
            for (let i = 0; i < 40; i++) { const a = i / 40 * TAU, r = R - 180, x = cx + Math.cos(a) * r, y = cy + Math.sin(a) * r; g.save(); g.translate(x, y); g.rotate(a); g.fillStyle = SADU.coal; g.beginPath(); g.moveTo(-20, 0); g.lineTo(0, -16); g.lineTo(20, 0); g.lineTo(0, 16); g.closePath(); g.fill(); g.fillStyle = SADU.cream; g.fillRect(-4, -4, 8, 8); g.restore(); }
            ring(R - 226, SADU.cream); ring(R - 238, SADU.red);
            tri(R - 300, R - 238, 40, SADU.coal, true);
            ring(R - 300, '#b6655a'); ring(R - 312, SADU.cream);
            ring(R - 324, '#b0614f');
            for (let i = 0; i < 8; i++) { const a = i / 8 * TAU; g.save(); g.translate(cx, cy); g.rotate(a); g.fillStyle = SADU.ochre; g.beginPath(); g.moveTo(0, -70); g.lineTo(26, -150); g.lineTo(0, -170); g.lineTo(-26, -150); g.closePath(); g.fill(); g.restore(); }
            ring(64, SADU.cream); ring(46, SADU.coal); ring(20, SADU.ochre);
            for (let i = 0; i < 9000; i++) { g.fillStyle = 'rgba(0,0,0,' + (Math.random() * 0.05).toFixed(3) + ')'; g.fillRect(Math.random() * w, Math.random() * h, 2, 2); }
        }) });
        const side = new THREE.MeshStandardMaterial({ color: SADU.coal, roughness: 1 });
        const pad = new THREE.Mesh(new THREE.CylinderGeometry(PAD.r + 0.15, PAD.r + 0.18, PAD.h, 96), [side, top, side]);
        pad.position.set(PAD.x, PAD.h / 2, PAD.z); pad.receiveShadow = true; scene.add(pad);
        const band = new THREE.Mesh(new THREE.CylinderGeometry(PAD.r + 0.2, PAD.r + 0.2, 0.05, 96, 1, true), new THREE.MeshBasicMaterial({ color: SKY.signal, transparent: true, opacity: 0.32 }));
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

    // ---------------------------------------------------------------- لحظة الكشف: البطل بمشهد لحاله
    // عمود نور من فوق عليه، وشرار يطلع حوله، وحلقة تنفجر لحظة ما ينكشف (أحمر = برا السالفة، أزرق = بريء)
    const soloFx = new THREE.Group(); soloFx.visible = false; scene.add(soloFx);
    const pillarTex = canvasTex(4, 128, (g, w, h) => { const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, 'rgba(255,255,255,0)'); gr.addColorStop(0.55, 'rgba(255,255,255,.55)'); gr.addColorStop(1, 'rgba(255,255,255,1)'); g.fillStyle = gr; g.fillRect(0, 0, w, h); });
    const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 1.05, 18, 40, 1, true), new THREE.MeshBasicMaterial({ color: '#fff1d6', map: pillarTex, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false }));
    pillar.position.y = 9; soloFx.add(pillar);
    const SP_N = 140, spPos = new Float32Array(SP_N * 3), spSeed = [];
    for (let i = 0; i < SP_N; i++) { const a = Math.random() * TAU, r0 = 0.7 + Math.random() * 0.8; spSeed.push({ a, r: r0, y: Math.random() * 4.5, v: 0.6 + Math.random() * 1.4, w: (Math.random() - 0.5) * 1.2 }); }
    const spGeo = new THREE.BufferGeometry(); spGeo.setAttribute('position', new THREE.BufferAttribute(spPos, 3));
    const sparks = new THREE.Points(spGeo, new THREE.PointsMaterial({ size: 0.1, color: '#fff1d6', map: radialTex(), transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, toneMapped: false }));
    sparks.frustumCulled = false; soloFx.add(sparks);
    const burst = new THREE.Mesh(new THREE.RingGeometry(0.92, 1, 64), new THREE.MeshBasicMaterial({ color: '#ff6b6b', transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false }));
    burst.rotation.x = -Math.PI / 2; burst.position.y = 0.08; soloFx.add(burst);
    const soloL = new THREE.SpotLight('#fff1d6', 0, 30, 0.32, 0.7, 1.2); soloL.position.set(0, 14, 2); soloFx.add(soloL); soloFx.add(soloL.target);
    let burstFor = '', burstT = -1;
    /** أماكن اللي يعتمد على حجم السطح: موجات الإشارة، الكشاف، لمبات المجموعات، الظلال */
    function relocate() {
        waves.forEach((w) => w.m.position.set(PAD.x, 0.07, PAD.z));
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
            composer.addPass(new UnrealBloomPass(new THREE.Vector2(512, 288), 0.16, 0.55, 0.9));   // توهّج ناعم للفوانيس واللمبات بس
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
        const name = sprite(512, 176, 1.25, 10); root.add(name);
        const badge = sprite(128, 128, 0.7, 12); badge.visible = false; root.add(badge);
        scene.add(root);
        return { root, glow, ch, name, badge, look: lookKey(p), U: ch.userData, acc: 0, idx: figs.size, home: new THREE.Vector3(), podH: 0, hop: -1, ph: Math.random() * 6, scale: 0.001, flash: 0, lastSent: false };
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
        // cl = شكل البروفايل (شخصية المنصة المشتركة)، avatar = صورة تيك توك من الغرفة للبطاقة فوق الرأس
        const rp = {}; ((F.room && F.room.players) || []).forEach((p) => { rp[p.id] = p; });
        if (F.G) return F.G.players.map((p) => ({ id: p.id, name: p.name, look: p.look, cl: p.cl || null, avatar: (rp[p.id] && rp[p.id].avatar) || null, seat: p.seat, left: p.left, dropped: !!p.dropped }));
        return ((F.room && F.room.players) || []).map((p, i) => ({ id: p.id, name: p.name, look: p.look, cl: p.cl || null, avatar: p.avatar || null, seat: i, left: !p.online }));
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
    const mood = { dim: 0, hemi: 0.85, moon: 0.9, lamps: 1, city: 0.95, focus: 0, red: 0, search: 0, orb: 1, solo: 0 };
    let raf = 0, last = -1e9, lite = false, pf = { n: 0, s: 0, w: 0 }, fwFor = '';
    const mob = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    // المخرج: لقطة لها اسم — لو تغيّر الاسم وفيها «قطع» تنتقل الكاميرا فوراً، وإلا تنزلق
    const shot = { id: '', t0: 0, cut: false, subject: null, close: false, solo: false };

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
        // التخمين الأخير: كل اللي برا السالفة يختارون، والكاميرا على المكشوف منهم (أو أولهم لو ما انكشف أحد)
        const gIds = (G && G.guessers) || [], guessK = k === 'guess' || k === 'guessed';
        // الانكشاف: أول BOARD_MS لوحة النتيجة بشاشة البث، وبعدها الكاميرا على اللي برا السالفة (لو المتّهم بريء تروح للي برا السالفة الحقيقي)
        const BOARD_MS = 0, outs = (G && G.outs) || [];   // مشهد برا السالفة بشاشة البث يغطي من أول الانكشاف (game.html ← renderShow)
        const realOut = k === 'unmask' && el >= BOARD_MS && G && !G.accusedOut && outs.length ? outs[0] : null;
        const accused = G && (realOut || (guessK && gIds.length ? (gIds.indexOf(G.accused) >= 0 ? G.accused : gIds[0]) : G.accused));
        const aOut = G && (guessK || realOut ? true : G.accusedOut);
        const res = G && G.result;
        // الفائزين = أكثر نقاط بنهاية الجولات (المتعادلين بالأعلى كلهم)
        const winners = res && res.winners ? res.winners.filter((id) => pById[id]) : [];
        const turn = (k === 'write' || k === 'show') && batchIds.length > 0;

        // ---- الشاشة
        if (!G) drawLed('برا السالفة', 'امسح الباركود وادخل من جوالك', '');
        else if (k === 'intro') drawLed('برا السالفة', 'استعدوا… بدأت المباراة', '');
        else if (k === 'ready') drawLed('جاهزين؟', 'الكلمات بتوصل لجوالاتكم', '');
        else if (k === 'deal') drawLed(G.parts > 1 ? 'الجولة ' + (G.part + 1) + ' من ' + G.parts : 'المعلومات السرية', 'شوف كلمتك بجوالك', '');
        else if (k === 'write') drawLed(G.rounds > 1 ? 'التلميح ' + (G.round + 1) + ' من ' + G.rounds : 'التلميحات', 'الكل يكتب تلميحه · الفئة: ' + G.cat, '');   // الكتابة للكل بنفس الوقت
        else if (turn) drawLed(G.rounds > 1 ? 'التلميح ' + (G.round + 1) + ' من ' + G.rounds : 'التلميحات', 'الدفعة ' + (G.batch + 1) + ' من ' + G.batches + ' · الفئة: ' + G.cat, '');
        else if (k === 'vote') drawLed('التصويت السري', 'صوّت من جوالك', 'red');
        else if (k === 'runoff') drawLed('تصويت فاصل', 'تعادل! صوّتوا بين المتعادلين', 'red');
        else if (k === 'reveal' || k === 'unmask') drawLed('لحظة الكشف', '', 'red');
        else if (k === 'guess' || k === 'guessed') drawLed('التخمين الأخير', 'برا السالفة يختار الكلمة من ٨', 'red');
        else if (k === 'score') drawLed('نتيجة الجولة ' + (G.part + 1), 'الجولة الجاية: كلمة جديدة', '');
        else if (k === 'over') drawLed(winners.length ? (winners.length === 1 ? 'الفائز' : 'الفايزين') : 'انتهت', winners.length === 1 && pById[winners[0]] ? pById[winners[0]].name : (G.words ? 'الكلمة: ' + G.words.word : ''), '');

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
            tCity = aOut ? 0.15 + (k === 'unmask' && el < 1600 ? (Math.random() < 0.3 ? 0.7 : 0) : 0) : 0.85; tRed = aOut ? 0.7 : 0;
            if (k === 'guessed' && G.guessOk) { tCity = 1.1; tRed = 0.2; }
        }
        if (k === 'over') { tHemi = 0.9; tMoon = 0.9; tLamps = 1.1; tCity = 1.1; tFocus = winners.length && winners.length <= 3 ? 0.8 : 0; }
        // البطل لحاله (وجه المتّهم بالكشف + لحظة ما ينكشف): كل شي حوله يظلم ويبقى هو تحت عمود النور
        const soloOn = !!accused && ((k === 'reveal' && u > 0.66) || k === 'unmask');
        if (soloOn) { tHemi = 0.22; tMoon = 0.25; tLamps = 0.12; tOrb = 0.15; tCity = Math.min(tCity, 0.08); tSearch = 0; }
        const km = 1 - Math.exp(-dt * 3);
        mood.solo += ((soloOn ? 1 : 0) - mood.solo) * (1 - Math.exp(-dt * (soloOn ? 5 : 2.5)));
        mood.hemi += (tHemi - mood.hemi) * km; mood.moon += (tMoon - mood.moon) * km; mood.lamps += (tLamps - mood.lamps) * km;
        mood.city += (tCity - mood.city) * (k === 'unmask' ? 0.5 : km); mood.focus += (tFocus - mood.focus) * km; mood.orb += (tOrb - mood.orb) * km; mood.red += (tRed - mood.red) * km; mood.search += (tSearch - mood.search) * km;
        hemi.intensity = mood.hemi; moonL.intensity = mood.moon; front.intensity = 0.55 * (0.5 + 0.5 * mood.hemi / 0.85) * (1 - mood.solo * 0.65);
        orbL.intensity = 36 * mood.orb; orbHalo.material.opacity = 0.22 * mood.orb; orb.position.y = 13 + Math.sin(t * 0.6) * 0.25;
        lamps.forEach((l, i) => { l.intensity = mood.lamps * (5 + Math.sin(t * 3.1 + i * 1.7) * 0.3); });
        bulbs.mesh.material.color.set('#ffcf8a').multiplyScalar(0.35 + 0.65 * Math.min(1, mood.lamps));   // نفس الخامة للفوانيس
        cityMat.emissiveIntensity = mood.city * 0.7;
        mood.dim += ((turn ? 1 : 0) - mood.dim) * km; sky.material.color.setScalar(1 - Math.max(mood.dim * 0.35, mood.solo * 0.8));
        tmpColor.set(NIGHT.fog).lerp(tmpC2.set('#7a5a74'), mood.red * 0.4).lerp(tmpC2.set('#0d0a16'), mood.solo * 0.85); scene.background.copy(tmpColor); scene.fog.color.copy(tmpColor);
        beaconMat.color.set('#ffd29a').multiplyScalar(0.6 + 0.4 * Math.max(0, Math.sin(t * 2.4)));
        // جمر المنقلة يرمش بهدوء
        if (embers.l) { const fl = 0.8 + Math.sin(t * 7.3) * 0.08 + Math.sin(t * 13.1) * 0.06 + Math.random() * 0.06; embers.l.intensity = 5 * fl * (0.5 + 0.5 * Math.min(1, mood.lamps)); embers.mat.color.set('#ff8a3d').multiplyScalar(0.75 + fl * 0.3); }

        // موجات الإشارة: أسرع وقت الدور، حمراء وقت التصويت، تنقطع لما ينكشف برا السالفة
        const broken = (k === 'unmask' || k === 'guess' || k === 'guessed') && aOut && !(k === 'guessed' && G.guessOk);
        const speed = turn ? 0.55 : 0.32;
        tmpColor.set(NIGHT.signal).lerp(tmpC2.set('#ff6b6b'), mood.red);
        waves.forEach((w) => {
            const q = (t * speed + w.ph) % 1, sc = PAD.r + 0.7 + q * 8;
            w.m.scale.set(sc, sc, 1); w.m.material.color.copy(tmpColor);
            w.m.material.opacity = broken || (k === 'reveal' && u > 0.1) ? 0 : (1 - q) * 0.25;
        });
        waves.band.material.color.copy(tmpColor); waves.band.material.opacity = turn ? 0.4 : 0.2;

        // ---- الشخصيات
        let seatNo = 0;
        const ordered = [...figs.values()].sort((a, b) => a.p.seat - b.p.seat);
        ordered.forEach((f) => {
            seatNo++;
            const p = f.p, gp = pById[p.id] || {}, U = f.U, ph = t * 2 + f.ph;
            const targetScale = p.dropped ? 0 : p.left ? 0.82 : 1;   // المنقصى بـ❌ يختفي من المشهد
            f.scale += (targetScale - f.scale) * (1 - Math.exp(-dt * 6));
            const pop = f.scale < 0.98 && !p.left ? Math.sin(f.scale * Math.PI) * 0.15 : 0;
            f.ch.scale.setScalar(Math.max(0.001, f.scale + pop));
            f.root.visible = !(p.dropped && f.scale < 0.03);
            f.root.position.lerp(f.home, 1 - Math.exp(-dt * 4));
            const inBatch = batchIds.indexOf(p.id) >= 0, upFront = inBatch && turn && !p.left;
            f.walking = walkTo(f, upFront ? frontSlot(batchIds.indexOf(p.id), batchIds.length, tmpW) : null, Math.min(raw, 0.25));

            let glowC = NIGHT.signal, glowO = 0, badge = null, badgeN = null, anim = 'idle';
            if (p.left) anim = 'still';
            else if (k === 'deal') anim = 'read';
            else if (k === 'write') { badge = gp.sent ? 'sent' : 'typing'; badgeN = gp.sent ? null : Math.floor(t * 3.2); anim = gp.sent ? 'idle' : 'type'; }
            else if (k === 'show' && inBatch) { badge = gp.hint ? null : 'none'; }
            else if (k === 'vote' || k === 'runoff') { const cand = !G.runoff || G.runoff.indexOf(p.id) >= 0; badge = gp.voted ? 'voted' : null; anim = gp.voted ? 'still' : 'read'; if (G.runoff && cand) { glowC = '#ff8a8a'; glowO = 0.5; } }
            else if (k === 'reveal' && G.tally) {
                // الأرقام صارت بلوحة «نتيجة التصويت» بشاشة البث (game.html) بدل فوق الشخصيات
                anim = 'still'; if (p.id === accused && u > 0.66) { glowC = '#fff1d6'; glowO = 0.6; }
            }
            else if (k === 'unmask' || k === 'guess' || k === 'guessed') {
                if (p.id === accused || (guessK && gIds.indexOf(p.id) >= 0)) { const ok = k === 'guessed' && (gp.guessOk != null ? gp.guessOk : G.guessOk); glowC = aOut ? '#ff6b6b' : '#7fb0ff'; glowO = 0.7; badge = aOut ? 'out' : 'in'; anim = aOut ? (ok ? 'cheer' : k === 'guess' ? 'type' : 'caught') : 'shrug'; }
                else anim = 'still';
            }
            else if (k === 'over' && res) {
                const win = winners.indexOf(p.id) >= 0;
                glowC = '#ffd27a'; glowO = win ? 0.6 : 0;
                anim = win ? 'cheer' : !winners.length ? 'idle' : 'sad'; f.solo = winners.length <= 3;   // رقصة الفوز للفائزين القليلين، والباقين يقفزون
            }
            else if (k === 'intro' && el > 2600) anim = 'wave';
            const sentNow = k === 'write' && !!gp.sent;
            if (sentNow && !f.lastSent) { f.hop = 0; f.flash = 1; }
            f.lastSent = sentNow;
            if (f.walking) anim = 'walk';

            f.flash = Math.max(0, f.flash - dt * 1.4);
            f.glow.material.color.set(f.flash > 0 ? '#8ff0b4' : glowC); f.glow.material.opacity = Math.min(0.85, glowO + f.flash * 0.7);
            f.glow.position.set(f.ch.position.x, f.ch.position.y + 0.02, f.ch.position.z);
            if (badge) { drawBadge(f.badge, badge, badgeN); f.badge.visible = true; const bs = badge === 'count' ? 0.95 : badge === 'typing' ? 0.95 : 0.7; f.badge.scale.set(bs, bs, 1); } else f.badge.visible = false;
            drawName(f.name, p.name, p, inBatch && turn ? '#c9b8ff' : ((p.id === accused || (guessK && gIds.indexOf(p.id) >= 0)) && (k === 'unmask' || guessK)) ? (aOut ? '#ef4444' : '#3b82f6') : null, p.left);
            f.name.visible = !(k === 'show' && inBatch) && !p.dropped;
            f.name.material.opacity = turn && !inBatch ? 0.3 : 1;
            animate(f, U, anim, dt, t, ph);
            f.name.position.copy(f.ch.position); f.name.position.y += 3.5;
            f.badge.position.copy(f.ch.position);
            if (badge === 'typing') { const a = -f.root.rotation.y; f.badge.position.x += Math.cos(a) * 1.0; f.badge.position.z -= Math.sin(a) * 1.0; f.badge.position.y += 2.85; }   // فقاعة الكتابة جنب الرأس
            else f.badge.position.y += 4.55;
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
            H.sl.intensity = lite ? 0 : H.a * 28;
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
            searchL.target.position.copy(searchAim); searchL.intensity = lite ? 0 : mood.search * 95;
        } else { searchCone.material.opacity = 0; searchL.intensity = 0; }
        // البقعة الأمامية على صاحب اللحظة / الفائزين
        let fT = null;
        if (focus && figs.get(focus)) fT = figs.get(focus).ch.getWorldPosition(tmpV).clone();
        else if (k === 'over' && winners.length) { const c = centroid(winners); if (c) fT = c.c; }
        if (fT) { focusL.target.position.lerp(tmpL.set(fT.x, 0, fT.z), km * 2); focusL.position.set(fT.x * 0.7, 18, fT.z + 11); }
        focusL.intensity = mood.focus * 40;

        // ---- لحظة البطل: عمود نور وشرار حوله، وحلقة تنفجر لحظة الانكشاف
        const sf = accused && figs.get(accused);
        soloFx.visible = mood.solo > 0.01 && !!sf;
        if (soloFx.visible) {
            sf.ch.getWorldPosition(tmpV); soloFx.position.set(tmpV.x, sf.root.position.y + (sf.baseY || 0), tmpV.z);
            const hue = k === 'unmask' ? (aOut ? '#ff6b6b' : '#8fb8ff') : '#fff1d6';
            pillar.material.color.set(hue); sparks.material.color.set(hue); soloL.color.set(hue);
            pillar.material.opacity = mood.solo * 0.09 * (0.85 + Math.sin(t * 3) * 0.15);
            sparks.material.opacity = mood.solo * 0.75;
            soloL.intensity = lite ? 0 : mood.solo * 60; soloL.target.position.set(0, 0, 0);
            spSeed.forEach((q, i) => { q.y += q.v * dt * (k === 'unmask' ? 1.8 : 1); if (q.y > 4.6) { q.y = 0; q.a = Math.random() * TAU; } const a = q.a + q.y * q.w; spPos[i * 3] = Math.cos(a) * q.r; spPos[i * 3 + 1] = q.y; spPos[i * 3 + 2] = Math.sin(a) * q.r; });
            spGeo.attributes.position.needsUpdate = true;
            if (k === 'unmask' && burstFor !== G.mid) { burstFor = G.mid; burstT = 0; }
        } else soloL.intensity = 0;
        if (burstT >= 0) { burstT += dt; const q = burstT / 0.9; burst.scale.setScalar(0.6 + q * 9); burst.material.color.set(aOut ? '#ff6b6b' : '#8fb8ff'); burst.material.opacity = Math.max(0, 1 - q) * 0.8; if (q >= 1) { burstT = -1; burst.material.opacity = 0; } }

        // ---- ألعاب نارية
        if (k === 'over' && winners.length) { if (fwFor !== G.mid) { fwFor = G.mid; fwNext = 0; } if (el < 9000 && t > fwNext) { fwNext = t + 0.7 + Math.random() * 0.5; launch(tmpV.set((Math.random() - 0.5) * 120, 35 + Math.random() * 25, -70 - Math.random() * 60)); } }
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
        else if (shot.hero && shot.hz != null) sy = 0.5 - shot.hz;   // لقطة البطل: بنص المساحة الفاضية
        else if ((k === 'vote' || k === 'runoff') && !shot.close) { if (tall) sy = 0.14; else sx = 0.11; }
        else if (k === 'over') sy = 0.18;
        const kv = 1 - Math.exp(-dt * 3); vo.x += (sx - vo.x) * kv; vo.y += (sy - vo.y) * kv;
        const vw = container.clientWidth || 1, vh = container.clientHeight || 1;
        if (Math.abs(vo.x) > 0.002 || Math.abs(vo.y) > 0.002) cam.setViewOffset(vw, vh, vo.x * vw, vo.y * vh, vw, vh); else if (cam.view && cam.view.enabled) cam.clearViewOffset();
        // اللقطات القريبة: اللي يسد الكادر يختفي مؤقتاً، واللافتات الثانية تختفي عشان الوجه يبان
        const seg = camLook.clone().sub(cam.position), segL = seg.length(); seg.normalize();
        for (const [id, f] of figs) {
            let hide = false;
            if (shot.solo && id !== shot.subject) hide = true;
            else if (id !== shot.subject && (shot.close || shot.occl)) { headPos(f, tmpV).y -= 0.8; const rel = tmpV.sub(cam.position), along = rel.dot(seg); hide = along > 0 && along < segL - (shot.close ? 0.5 : 1.2) && rel.addScaledVector(seg, -along).length() < (shot.close ? 1.5 : 1.3); }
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
        shot.hero = !!(o && o.hero); shot.subject = (o && o.subject) || null; shot.close = !!(o && o.close); shot.occl = !!(o && o.occl); shot.rate = (o && o.rate) || 2.2; shot.solo = !!(o && o.solo);
        return clock.elapsedTime - shot.t0;
    }
    /** لقطة وجه: قدّام الشخصية وأعلى شوي، مع دفع بطيء للداخل */
    function face(f, s, dist, side, lift) {
        headPos(f, tmpV);
        const yaw = yawOf(f) + (side || 0), d = dist * 2.05 - Math.min(s, 4) * 0.1;
        P.set(tmpV.x + Math.sin(yaw) * d, tmpV.y + (lift == null ? 0.25 : lift) + 0.5, tmpV.z + Math.cos(yaw) * d);
        Lk.set(tmpV.x, tmpV.y - 0.35, tmpV.z);
    }
    /**
     * لقطة البطل (المتّهم/برا السالفة): الجسم كامل وبطاقة اسمه وصورته فوق راسه بنص الكادر، بين عنوان المرحلة فوق
     * والكلام تحت (game.html ← .banner و.caption) فما يغطيها شي. الكاميرا فوق الراس شوي، وتدور حوله ببطء مع دفع خفيف.
     * side = زاوية البداية، spin = سرعة الدوران، dist = المسافة، push = كم تقرّب خلال اللقطة
     */
    function hero(f, s, side, spin, dist, push) {
        const asp = (container.clientWidth || 1) / (container.clientHeight || 1), fov = (asp < 0.8 ? 60 : asp < 1.3 ? 50 : 42) * Math.PI / 180;
        // المساحة الفاضية من game.html (safeZone)، مع هامش صغير (ولو ضاقت تحت لوحة كبيرة، الشخصية تصغر وتبقى كاملة فيها)
        const z = (F && F.safe) || { top: 0.2, bot: 0.85 };
        let top = Math.min(0.8, z.top + 0.05), bot = Math.max(top + 0.15, z.bot - 0.03);
        if (bot > 0.99) { top -= bot - 0.99; bot = 0.99; }
        // من رجوله لفوق بطاقة اسمه (أو العلامة فوقها لو ظاهرة) بمقاسات المشهد الفعلية، والمسافة اللي تخليه يملا المساحة الفاضية
        const ws = f.root.getWorldScale(tmpL).y;
        f.ch.getWorldPosition(tmpV); const feet = tmpV.y;
        f.name.getWorldPosition(tmpW); let tip = tmpW.y + f.name.scale.y * ws / 2;
        if (f.badge.visible) { f.badge.getWorldPosition(tmpW); tip = Math.max(tip, tmpW.y + f.badge.scale.y * ws / 2); }
        const H = Math.max(1, tip - feet), V = H / (bot - top) / 2, midY = (tip + feet) / 2;
        const d = Math.max(4, V / Math.tan(fov / 2)) * (dist / 10) * (1 - Math.min(s, 4) * push * 0.025);
        const yaw = yawOf(f) + side + s * spin;
        P.set(tmpV.x + Math.sin(yaw) * d, midY + 0.6, tmpV.z + Math.cos(yaw) * d);
        Lk.set(tmpV.x, midY, tmpV.z);
        shot.hz = (top + bot) / 2;   // وسط المساحة الفاضية ← الكادر ينزاح له (setViewOffset تحت)
    }
    const dealPick = { mid: '', ids: [], side: [] };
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
            // كل واحد يطالع جواله: 3 لقطات وجوه بس للاعبين عشوائيين (يتغيّرون كل مباراة)، والجوال ينوّر الوجه
            if (!live.length) return;
            if (dealPick.mid !== G.mid) { dealPick.mid = G.mid; dealPick.ids = live.map((f) => f.p.id).sort(() => Math.random() - 0.5).slice(0, 3); dealPick.side = [Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5]; }
            const i = Math.min(2, Math.floor(el / 1400)), f = figs.get(dealPick.ids[i % dealPick.ids.length]) || live[0];
            const s = setShot('deal-' + f.p.id + '-' + i, { cut: true, subject: f.p.id, close: true, rate: 4 });
            face(f, s, (2.6 + (i % 2) * 0.5) * Math.min(far, 1.3), dealPick.side[i] * 0.9, 0.1); return;
        }
        if ((k === 'write' || k === 'show') && batchIds.length) {
            const n = batchIds.length, spread = (n - 1) * FRONT_GAP / 2;
            const C = tmpL.set(PAD.x, PAD.h + 2.2, PAD.z);
            // لقطة أمامية ثابتة تقريباً تبيّن الدفعة كلها (من رجولهم لبطاقات أسمائهم)، مع انزلاق بطيء جداً يمين ويسار
            const s = setShot('turn-' + (G.round || 0) + '-' + G.batch, { cut: true, occl: true, rate: 2.2 });
            const d = (10.5 + spread * 1.75) * far, sway = Math.sin(s * 0.12) * 0.07;
            P.set(C.x + Math.sin(sway) * d, C.y + 3.4, C.z + Math.cos(sway) * d); Lk.set(C.x, C.y + 0.55, C.z); return;
        }
        if (k === 'write') {
            // الكل يكتب بنفس الوقت: درون فوق السطح يبيّن الكل بفقاعات الكتابة
            const s = setShot('write-top', { cut: true, rate: 1.6 }), a = s * 0.035;
            P.set(Math.sin(a) * 10, 22 * Math.min(far, 1.3) * SF, ROOF.cz + 24 * far * SF + Math.cos(a) * 4); Lk.set(0, 0, ROOF.cz - 2.5); return;
        }
        if (k === 'vote' || k === 'runoff') {
            if (k === 'runoff' && G.runoff && G.runoff.length) {
                const cyc = Math.floor(el / 2200), f = figs.get(G.runoff[cyc % G.runoff.length]);
                if (f) { const s = setShot('run-' + cyc, { cut: true, subject: f.p.id, close: true, rate: 4 }); face(f, s, 3.4, cyc % 2 ? -0.35 : 0.35, 0.4); return; }
            }
            // التصويت: درون فوق السطح بزاوية مايلة يدور ببطء (خلف شبكة بطاقات التصويت)
            const s = setShot('vote-top', { cut: false, rate: 1.6 }), a = s * 0.035;
            P.set(Math.sin(a) * 10, 26 * Math.min(far, 1.3) * SF, ROOF.cz + 26 * far * SF + Math.cos(a) * 4); Lk.set(0, 0, ROOF.cz - 2.5); return;
        }
        const af = accused && figs.get(accused);
        if (k === 'reveal') {
            // إظلام ← كاميرا واسعة والكشاف يدوّر ← قطع على وجه المتّهم ودفع بطيء
            if (af && u > 0.66) { const s = setShot('rev-face', { cut: true, subject: accused, close: true, solo: true, rate: 4, hero: true }); hero(af, s, 0.12, 0.05, 10, 0.2); return; }
            const s = setShot('rev-wide', { cut: true, rate: 1.4, occl: false }); P.set(-18 + s * 0.7, 13 * SF, ROOF.cz + 30 * far * SF); Lk.set(0, 1, ROOF.cz - 3); return;
        }
        if (k === 'unmask' && af) {
            // لحظة الانكشاف: البطل لحاله تحت عمود النور، الكاميرا قريبة ومنخفضة وتدور حوله ببطء
            const s = setShot('hero-unmask-' + accused, { cut: true, subject: accused, close: true, solo: true, rate: 3, hero: true });
            hero(af, s, 0.3, 0.07, 10, 0.2); return;
        }
        if ((k === 'guess' || k === 'guessed') && af) {
            // لقطة البطل: منخفضة وتدور حوله، والبرج ورا
            const s = setShot('hero-' + k, { cut: k !== 'guessed', subject: accused, close: true, rate: 3, hero: true });
            hero(af, s, 0.4, 0.04 * (k === 'guess' ? 1 : 0.5), 10.5, 0.15); return;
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
        lite = true; moonL.castShadow = false; r.shadowMap.enabled = false; r.setPixelRatio(Math.min(0.8, Q.dpr)); resize();
        lamps.forEach((l, i) => { if (i % 2) l.visible = false; });
        scene.traverse((o) => { if (o.material) [].concat(o.material).forEach((m) => { m.needsUpdate = true; }); });
    }
    function resize() { const w = container.clientWidth || 1, h = container.clientHeight || 1; r.setSize(w, h, false); if (composer) composer.setSize(w, h); cam.aspect = w / h; cam.updateProjectionMatrix(); }
    const ro = new ResizeObserver(resize); ro.observe(container); resize();
    if (level === 'low' || level === 'min') goLite();   // «ضعيف»: وضع الأداء من البداية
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
