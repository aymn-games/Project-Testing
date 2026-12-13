/**
 * «طابق اللون» — مشهد شاشة البث ثلاثي الأبعاد (Three.js 0.160).
 *
 * مرسم دافي بإضاءة سينمائية: أرضية خشب مدهونة عليها بقع ألوان، جدار طوب بنوافذ ينزل منها
 * ضوء الشمس (أشعة)، لوحات معلّقة، ولمبات معلّقة كل وحدة ترمي بقعة ضوء دافية. توهّج ناعم (Bloom)
 * وانعكاسات من بيئة غرفة، وظلال ناعمة.
 *
 * اللاعبين على مدرّج نص دائري (صفوف متدرّجة ومتزاحفة عشان ما أحد يغطي أحد)، كل واحد عند حامل
 * رسم بلوحته. لبس الرسّامين موحّد للكل: قميص أبيض، بنطلون شغل ومريلة بحمّالات ملطّخة ألوان،
 * وكاب رسّام أبيض موحّد، وبقع ألوان على اليدين والخد، وفرشاة ولوحة ألوان.
 *
 * الشخصيات: شخصيات البروفايل المشتركة (docs/CHARACTERS.md — makeVrmRig) بالشكل المحفوظ بحساب كل
 * لاعب (p.cl من الخادم: البشرة، الوجه، الشعر، الزينة)، واللي بدون حساب شكل ثابت من اسمه. اللبس
 * والكاب لبس اللعبة ينضاف فوقها (مثل لبس الكاوبوي ببلدة الكاوبوي).
 *
 * اللوحة: الشعار نفسه (من الخادم) بألوان اللاعب وهو يلوّن (اللي ما تلوّن رمادي أو حدود حسب
 * التلميح). الألوان الصحيحة ما توصل البث إلا بالكشف: كل لوحة عليها شعار اللاعب ونسخة صغيرة
 * من الأصلي ونسبته. وقت الحفظ الشعار ما يطلع بالبث.
 *
 * المخرج (الكاميرا): لقطة عامة للمدرّج، وبين فترة وفترة تقرّب عشوائياً على لاعب (وجهه، أو لوحته
 * من فوق كتفه)، بحركة دولي ناعمة. بالكشف تقرّب على اللوحات، وبالنهاية على الفائز.
 *
 * createStage(container, getFrame, opts) — getFrame() يرجع كل فريم {G, room, side}:
 *   G = نسخة المذيع من حالة المباراة (null باللوبي) · room = الغرفة · side = عرض اللوحة الجانبية (0–1)
 *   opts.gfx = 'auto' | 'high' | 'low' (تلقائي: ينزل لوضع الأداء لو طاحت الإطارات)
 * المشهد عرض بس: يقرأ الحالة ويحرّك الشخصيات واللوحات والكاميرا. يرجع { dispose() }
 */
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { makeVrmRig, seededLook } from '../../js/agp-vrm-characters.js';
import { loadClips } from '../birthday-party/rig3d.js';
try { Promise.resolve(loadClips(new URL('../birthday-party/anims/', import.meta.url).href)).catch(() => {}); } catch (e) { }

const TAU = Math.PI * 2;
const FONT = '"IBM Plex Sans Arabic", "Segoe UI", Tahoma, sans-serif';
// أنصاف أقطار الراس بمجسّم الشخصيات المشتركة (HEAD_W/H/D بـ js/agp-look-char.js)
const HR = { x: 1.86 / 2, y: 1.88 / 2, z: 1.5 / 2 };
const PAINTS = ['#ef4444', '#f59e0b', '#facc15', '#22c55e', '#06b6d4', '#3b82f6', '#8b5cf6', '#ec4899', '#f97316', '#14b8a6'];
// لبس الرسّام الموحّد (قميص أبيض وبنطلون شغل بيج، فوق شكل البروفايل)
const UNIFORM = { outfit: 7, shirt: '#e8e4da', pants: '#a8916a', bottom: 2 };

function hash(s) { let h = 2166136261; s = String(s); for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
function rng(seed) { let x = hash(seed) || 1; return () => { x ^= x << 13; x >>>= 0; x ^= x >>> 17; x ^= x << 5; x >>>= 0; return (x % 100000) / 100000; }; }
const ease = t => t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t);

// ---------------------------------------------------------------- خامات ونسيج مرسوم بالكود
const MATS = new Map();
let ENV = null;   // انعكاسات البيئة للمعادن والأرضية بس (لو على المشهد كله الشخصيات تبهت)
function M(color, o) {
    const key = color + JSON.stringify(o || {});
    let m = MATS.get(key);
    if (!m) { m = new THREE.MeshStandardMaterial(Object.assign({ color, roughness: 0.75 }, o || {})); if (m.metalness > 0.3) m.envMap = ENV; MATS.set(key, m); }
    return m;
}
const TEX = new Set();   // النسيج المشترك (ينحذف مع المشهد)
function canvasTex(w, h, draw, repeat) {
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    draw(c.getContext('2d'), w, h);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
    if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(repeat[0], repeat[1]); }
    TEX.add(t); return t;
}
/** بقعة لون (دائرة غير منتظمة ونقاط متطايرة حولها وأحياناً سيلان) */
function splat(g, x, y, r, color, R) {
    g.fillStyle = color; g.beginPath();
    const k = 9 + Math.floor(R() * 5);
    for (let i = 0; i <= k; i++) { const a = i / k * TAU, rr = r * (0.7 + R() * 0.5); const px = x + Math.cos(a) * rr, py = y + Math.sin(a) * rr; i ? g.lineTo(px, py) : g.moveTo(px, py); }
    g.closePath(); g.fill();
    for (let i = 0; i < 7; i++) { const a = R() * TAU, d = r * (1.2 + R() * 1.4); g.beginPath(); g.arc(x + Math.cos(a) * d, y + Math.sin(a) * d, r * (0.06 + R() * 0.14), 0, TAU); g.fill(); }
    if (R() < 0.5) { g.fillRect(x - r * 0.08, y, r * 0.16, r * (1 + R() * 1.6)); g.beginPath(); g.arc(x, y + r * (1 + R()), r * 0.12, 0, TAU); g.fill(); }
}
let SHARED = null;   // نسيج الأرضية والطوب واللبس (يتبني مرة لكل مشهد)
function shared() {
    if (SHARED) return SHARED;
    const floor = canvasTex(1024, 1024, (g, w, h) => {
        const R = rng('floor');
        for (let i = 0; i < 8; i++) {
            const y = i * h / 8; g.fillStyle = ['#7a4e2f', '#6f4629', '#845533', '#764b30'][i % 4]; g.fillRect(0, y, w, h / 8);
            g.fillStyle = 'rgba(0,0,0,.3)'; g.fillRect(0, y, w, 3);
            for (let j = 0; j < 3; j++) { const x = R() * w; g.fillRect(x, y, 3, h / 8); }
            g.strokeStyle = 'rgba(30,15,5,.14)'; g.lineWidth = 2; for (let j = 0; j < 7; j++) { g.beginPath(); const yy = y + R() * h / 8; g.moveTo(0, yy); g.bezierCurveTo(w * .3, yy + 6, w * .6, yy - 6, w, yy); g.stroke(); }
        }
        g.globalAlpha = 0.8; for (let i = 0; i < 30; i++) splat(g, R() * w, R() * h, 6 + R() * 26, PAINTS[i % PAINTS.length], R); g.globalAlpha = 1;
    }, [4, 4]);
    // خشونة الأرضية: الخشب مدهون (لمعة خفيفة) والبقع أنعم
    const brick = canvasTex(512, 512, (g, w, h) => {
        g.fillStyle = '#4a2f2a'; g.fillRect(0, 0, w, h); const R = rng('brick');
        for (let r = 0; r < 16; r++) for (let c = -1; c < 8; c++) {
            const x = c * 64 + (r % 2 ? 32 : 0), y = r * 32, v = R();
            g.fillStyle = ['#94503c', '#87473a', '#9c5a42', '#7e4134', '#a46248'][Math.floor(v * 5)]; g.fillRect(x + 2, y + 2, 60, 28);
            g.fillStyle = 'rgba(255,255,255,' + (R() * 0.06).toFixed(3) + ')'; g.fillRect(x + 2, y + 2, 60, 6);
        }
    }, [8, 3]);
    const cloth = (seed, base, n) => canvasTex(256, 256, (g, w, h) => {
        g.fillStyle = base; g.fillRect(0, 0, w, h);
        g.strokeStyle = 'rgba(110,90,60,.16)'; for (let i = 0; i < w; i += 3) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i, h); g.stroke(); }
        const R = rng(seed); for (let i = 0; i < n; i++) splat(g, R() * w, R() * h, 5 + R() * 14, PAINTS[(i * 3) % PAINTS.length], R);
    });
    const apron = cloth('apron', '#b9a27a', 18);
    { const g = apron.image.getContext('2d'); g.strokeStyle = '#8c7650'; g.lineWidth = 4; g.strokeRect(256 * .3, 256 * .5, 256 * .4, 256 * .26); g.fillStyle = '#d8c9a8'; [[.18, .06], [.82, .06]].forEach(([x, y]) => { g.beginPath(); g.arc(256 * x, 256 * y, 8, 0, TAU); g.fill(); }); }
    const cap = cloth('cap', '#f5f2ea', 9);
    SHARED = { floor, brick, apron, cap };
    return SHARED;
}
/** لوحة تجريدية للجدار */
const ART = new Map();
function artTex(seed) {
    if (ART.has(seed)) return ART.get(seed);
    const t = canvasTex(256, 200, (g, w, h) => {
        const R = rng(seed); g.fillStyle = ['#fef3c7', '#e0f2fe', '#fce7f3', '#ecfccb', '#1e1b2e'][Math.floor(R() * 5)]; g.fillRect(0, 0, w, h);
        for (let i = 0; i < 8; i++) {
            g.fillStyle = PAINTS[Math.floor(R() * PAINTS.length)]; g.globalAlpha = 0.85;
            if (R() < 0.5) { g.beginPath(); g.arc(R() * w, R() * h, 16 + R() * 50, 0, TAU); g.fill(); } else g.fillRect(R() * w, R() * h, 30 + R() * 90, 20 + R() * 70);
        }
        g.globalAlpha = 1;
    });
    ART.set(seed, t); return t;
}
/** تدرّج شفاف لأشعة الشمس من النوافذ */
function rayTex() {
    return canvasTex(64, 256, (g, w, h) => {
        const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, 'rgba(255,226,170,.55)'); gr.addColorStop(1, 'rgba(255,226,170,0)');
        g.fillStyle = gr; g.fillRect(0, 0, w, h);
        const sx = g.createLinearGradient(0, 0, w, 0); sx.addColorStop(0, 'rgba(0,0,0,1)'); sx.addColorStop(0.2, 'rgba(0,0,0,0)'); sx.addColorStop(0.8, 'rgba(0,0,0,0)'); sx.addColorStop(1, 'rgba(0,0,0,1)');
        g.globalCompositeOperation = 'destination-out'; g.fillStyle = sx; g.fillRect(0, 0, w, h);
    });
}
function glowTex() {
    return canvasTex(128, 128, (g, w) => {
        const gr = g.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2); gr.addColorStop(0, 'rgba(255,214,150,.55)'); gr.addColorStop(1, 'rgba(255,214,150,0)');
        g.fillStyle = gr; g.fillRect(0, 0, w, w);
    });
}

// ---------------------------------------------------------------- الشكل: البروفايل + لبس الرسّام الموحّد
const Looks = () => window.MafiaLooks;
/** شكل البروفايل كما هو (لصورة الدائرة)، أو شكل ثابت من الاسم */
function profileLook(p) {
    const L = Looks(), seed = p.name || p.id || 'x';
    if (!p.cl) return seededLook('cm:' + seed, hash(seed) % 2 === 1);
    const lk = JSON.parse(JSON.stringify(p.cl)); return L && L.fitGender ? L.fitGender(lk) : lk;
}
function lookOf(p) {
    const L = Looks();
    let lk = profileLook(p);
    Object.assign(lk, UNIFORM);
    // الكاب الموحّد فوق الراس: الكاب والشماغ والغترة تصير «تدريج» تحته (نفس قاعدة الكاوبوي)
    if (L && L.isCapped && L.isCapped(lk.hair)) lk.hair = 7;
    // التسريحات المنفوخة فوق الراس تطلع من الكاب: الكعكتين والكيرلي ← قصير، والسبايكي ← تدريج
    const h = lk.hair | 0; if (h === 3 || h === 4) lk.hair = 0; else if (h === 9) lk.hair = 7;
    lk.accs = (lk.accs | 0) & ~0xBF;   // زينة الشعر (فيونكات وطوق...) تخترق الكاب، تنشال، والنظارة تبقى
    return L && L.fitGender ? L.fitGender(lk) : lk;
}

// ---------------------------------------------------------------- لبس الرسّام فوق الشخصية
function worldBox(objs) { const b = new THREE.Box3(); objs.forEach(o => b.expandByObject(o)); return b; }
function directMeshes(bone) { return bone ? bone.children.filter(o => o.isMesh || (o.isGroup && !o.isBone)) : []; }
/** يركّب قطعة على عظمة بمكانها بالعالم (attach يحافظ على المكان) */
function attachAt(bone, obj, pos, rot) { obj.position.copy(pos); if (rot) obj.rotation.copy(rot); obj.updateMatrixWorld(true); bone.attach(obj); obj.userData.cmOut = true; return obj; }
/**
 * دمج القطع الثابتة تحت نفس الأب (نفس الخامة) بمجسم واحد: كل مجسم = أمر رسم، والغرف الكبيرة
 * (100 رسّام) كانت توصل 11 ألف أمر رسم بالإطار. ما يلمس قطع الشخصية المشتركة (بس اللي filter يقبلها).
 */
function mergeStatic(parent, filter) {
    const groups = new Map();
    parent.children.slice().forEach(m => {
        if (!m.isMesh || m.isSkinnedMesh || Array.isArray(m.material) || !m.visible || !filter(m) || m.children.length) return;
        const g = m.geometry, sig = m.material.uuid + '|' + Object.keys(g.attributes).sort().join(',') + '|' + (g.index ? 1 : 0);
        if (!groups.has(sig)) groups.set(sig, []);
        groups.get(sig).push(m);
    });
    groups.forEach(list => {
        if (list.length < 2) return;
        const geos = list.map(m => { m.updateMatrix(); const g = m.geometry.clone(); g.morphAttributes = {}; g.applyMatrix4(m.matrix); return g; });
        let merged = null; try { merged = mergeGeometries(geos, false); } catch (e) { merged = null; }
        geos.forEach(g => g.dispose());
        if (!merged) return;
        const mm = new THREE.Mesh(merged, list[0].material);
        mm.castShadow = list.some(m => m.castShadow); mm.receiveShadow = list.some(m => m.receiveShadow); mm.userData.cmOut = true;
        list.forEach(m => parent.remove(m));
        parent.add(mm);
    });
}
function blob(color, s) { const d = new THREE.Mesh(new THREE.SphereGeometry(1, 8, 6), M(color, { roughness: 0.3 })); d.scale.set(s, s * 0.45, s); return d; }

// ---- كاب الرسّام: كاب قماش بست قطع (6 panels) بخياطاتها وفتحات التهوية، حافة سفلية مايلة على الراس،
// ومظلّة مقوّسة لها سماكة وخياطة. كله بوحدات مركز الراس (hc) فيركب على كل شخصية بنفس الشكل
const CAP = { rx: HR.x + 0.08, ry: HR.y + 0.05, rz: HR.z + 0.08, yF: 0.38, yB: 0.02 };
let PATCH = null;
function patchTex() {   // شعار صغير مطرّز قدّام: لوحة ألوان
    if (PATCH) return PATCH;
    PATCH = canvasTex(128, 96, (g, w, h) => {
        g.fillStyle = '#f2ede2'; g.fillRect(0, 0, w, h);
        g.save(); g.translate(w / 2, h / 2); g.rotate(-0.18);
        g.fillStyle = '#7a5a3a'; g.beginPath(); g.ellipse(0, 0, 40, 28, 0, 0, TAU); g.fill();
        g.fillStyle = '#c9a26b'; g.beginPath(); g.ellipse(0, 0, 36, 24, 0, 0, TAU); g.fill();
        g.fillStyle = '#f2ede2'; g.beginPath(); g.arc(18, 10, 7, 0, TAU); g.fill();
        ['#e11d48', '#2563eb', '#facc15', '#16a34a', '#9333ea'].forEach((c, i) => { const t = -2.6 + i * 0.75; g.fillStyle = c; g.beginPath(); g.arc(Math.cos(t) * 22 - 2, Math.sin(t) * 13, 5.5, 0, TAU); g.fill(); });
        g.restore();
    });
    return PATCH;
}
function buildCap(T, rimY) {
    const G = new THREE.Group(), NA = 72, NV = 20;
    // نقطة على القبة: phi حول الراس (0 = قدّام)، v من القمة (0) لين الحافة (1). القطع منفوخة شوي بين الخياطات
    const pt = (phi, v, off, puff) => {
        const tm = Math.acos(Math.max(-0.95, Math.min(0.95, rimY(phi) / CAP.ry))), th = v * tm;
        const k = 1 + (puff === false ? 0 : 0.022 * Math.abs(Math.sin(3 * phi)) * Math.sin(Math.min(th * 1.6, Math.PI)));
        const rr = Math.sin(th) * k;
        return new THREE.Vector3(Math.sin(phi) * rr * (CAP.rx + off), Math.cos(th) * (CAP.ry + off) * (1 - 0.06 * Math.pow(Math.sin(th), 6)), Math.cos(phi) * rr * (CAP.rz + off));
    };
    const grid = (nu, nv, f, uvf) => {
        const pos = [], uv = [], idx = [];
        for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) { const p = f(i / nu, j / nv); pos.push(p.x, p.y, p.z); const t = uvf(i / nu, j / nv); uv.push(t[0], t[1]); }
        for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = j * (nu + 1) + i, b = a + 1, c = a + nu + 1, d = c + 1; idx.push(a, c, b, b, c, d); }
        const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals(); return g;
    };
    const fabric = new THREE.MeshStandardMaterial({ map: T.cap, roughness: 0.92, side: THREE.DoubleSide });
    const seamM = M('#d6cfbf', { roughness: 0.85 }), stitchM = M('#bdb29b', { roughness: 0.9 }), underM = M('#6f7d5c', { roughness: 0.9 });
    // القبة
    G.add(new THREE.Mesh(grid(NA, NV, (u, v) => pt(-Math.PI + u * TAU, v, 0), (u, v) => [u, 1 - v]), fabric));
    // الخياطات بين القطع الست (وحدة بالنص قدّام)
    for (let k = 0; k < 6; k++) {
        const phi = k * Math.PI / 3, pts = []; for (let j = 0; j <= 16; j++) pts.push(pt(phi, j / 16, 0.006, false));
        G.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 24, 0.011, 5, false), seamM));
        // فتحة تهوية مطرّزة بنص كل قطعة
        const e = pt(phi + Math.PI / 6, 0.42, 0.012), ey = new THREE.Mesh(new THREE.TorusGeometry(0.032, 0.011, 6, 14), stitchM);
        ey.position.copy(e); ey.lookAt(e.clone().multiplyScalar(2)); G.add(ey);
    }
    // شريط الحافة السفلية
    { const pts = []; for (let i = 0; i < 64; i++) pts.push(pt(i / 64 * TAU, 1, 0.012, false)); G.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, true), 96, 0.024, 6, true), seamM)); }
    // الزر فوق
    { const b = new THREE.Mesh(new THREE.SphereGeometry(0.075, 16, 10), fabric); b.scale.y = 0.5; b.position.y = CAP.ry + 0.005; G.add(b); }
    // الشعار المطرّز قدّام (يلتف مع القبة)
    G.add(new THREE.Mesh(grid(10, 6, (u, v) => pt(-0.42 + u * 0.84, 0.46 + v * 0.36, 0.014), (u, v) => [1 - u, 1 - v]), new THREE.MeshStandardMaterial({ map: patchTex(), roughness: 0.85, transparent: false })));
    // المظلّة: تطلع من الحافة قدّام، مايلة لتحت شوي ومقوّسة على الجنبين، ولها سماكة
    const PM = 0.8, LEN = 0.64, TH = 0.045;
    const bill = (s, t, dy) => {
        const phi = s * PM, p0 = pt(phi, 1, 0.01, false), L = LEN * Math.pow(Math.max(0, 1 - s * s), 0.55);
        const n = new THREE.Vector3(Math.sin(phi), 0, Math.cos(phi) * 2.2).normalize();
        const p = p0.addScaledVector(n, L * t); p.y += -0.07 * L * t - 0.3 * s * s * Math.pow(t, 0.8) + dy; return p;
    };
    const topG = grid(28, 8, (u, v) => bill(u * 2 - 1, v, 0), (u, v) => [u * 1.4, v * 0.5]);
    const botG = grid(28, 8, (u, v) => bill(1 - u * 2, v, -TH), (u, v) => [u, v]);
    const edgeG = grid(40, 1, (u, v) => bill(u * 2 - 1, 1, -TH * v), (u, v) => [u, v]);
    G.add(new THREE.Mesh(topG, new THREE.MeshStandardMaterial({ map: T.cap, roughness: 0.88 })), new THREE.Mesh(botG, underM), new THREE.Mesh(edgeG, seamM));
    // خياطة المظلّة: خطوط موازية للطرف
    [0.72, 0.86].forEach(t => {
        const pts = []; for (let i = 0; i <= 20; i++) { const s = -0.9 + 1.8 * i / 20; pts.push(bill(s, t * (1 - 0.15 * s * s), 0.006)); }
        G.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 30, 0.0045, 4, false), stitchM));
    });
    return G;
}

function dressPainter(rig, seed) {
    const R = rng('dress:' + seed), B = rig.bones, T = shared();
    rig.root.updateMatrixWorld(true);
    const head = worldBox(directMeshes(B.Head)), hc = head.getCenter(new THREE.Vector3()), hs = head.getSize(new THREE.Vector3());
    // ---- الكاب الموحّد (buildCap) يتركّب داخل مجسّم الراس نفسه (hc داخل c.head: مركزه أصل المجموعة وأنصاف
    // أقطاره HR)، فيركب تماماً على كل راس ويتحرك معه
    const headWrap = B.Head.children.find(o => o.isGroup && !o.isBone);   // c.head (يدور من الذقن)
    const headG = headWrap && headWrap.children.find(o => o.isGroup && o.children.length > 2);   // hc = مركز الراس (الشعر والوجه فيه)
    if (headG) {
        // الحافة السفلية مايلة مثل الكاب الحقيقي: فوق الحواجب قدّام، فوق الأذن بالجنب، ونازلة ورا
        const rimY = (phi) => CAP.yB + (CAP.yF - CAP.yB) * (1 + Math.cos(phi)) / 2;
        headG.updateMatrixWorld(true);
        const inv = new THREE.Matrix4().copy(headG.matrixWorld).invert(), lb = new THREE.Box3();
        headG.children.slice().forEach(o => {
            lb.makeEmpty();
            o.traverse(m => { if (m.isMesh && m.geometry) { if (!m.geometry.boundingBox) m.geometry.computeBoundingBox(); lb.union(m.geometry.boundingBox.clone().applyMatrix4(m.matrixWorld)); } });
            // خصل التاج والقطع اللي فوق الراس بالكامل تنشال
            if (!lb.isEmpty() && lb.applyMatrix4(inv).min.y > CAP.yF - 0.04) { o.visible = false; return; }
            // الباقي (غرة، شعر نازل، قشرة الشعر): أي جزء يطلع برا القبة ينضغط تحتها، مثل شعر حقيقي تحت كاب
            const ax = CAP.rx - 0.05, ay = CAP.ry - 0.05, az = CAP.rz - 0.05, v = new THREE.Vector3();
            o.traverse(m => {
                if (!m.isMesh || !m.geometry || !m.geometry.attributes.position) return;
                const toH = new THREE.Matrix4().multiplyMatrices(inv, m.matrixWorld), back = toH.clone().invert();
                m.geometry.computeBoundingBox(); const mb = m.geometry.boundingBox.clone().applyMatrix4(toH);
                if (Math.max(-mb.min.x, mb.max.x) > ax + 0.4 || -mb.min.z > az + 0.5) return;   // ذيل/ضفيرة طالعة برا: تبقى زي ما هي
                let g = null; const pa = m.geometry.attributes.position;
                for (let i = 0; i < pa.count; i++) {
                    v.fromBufferAttribute(pa, i).applyMatrix4(toH);
                    if (v.y < rimY(Math.atan2(v.x, v.z)) - 0.16) continue;
                    const e = Math.hypot(v.x / ax, v.y / ay, v.z / az);
                    if (e <= 1) continue;
                    if (!g) { g = m.geometry.clone(); m.geometry = g; }   // الهندسة ممكن تكون مشتركة بين الشخصيات
                    v.multiplyScalar(1 / e).applyMatrix4(back); g.attributes.position.setXYZ(i, v.x, v.y, v.z);
                }
                if (g) { g.attributes.position.needsUpdate = true; g.computeBoundingSphere(); }
            });
        });
        const capG = buildCap(T, rimY);
        capG.traverse(o => { if (o.isMesh) o.castShadow = true; });
        headG.add(capG);
        mergeStatic(capG, () => true);
    }
    // بقعة لون على الخد
    const cheek = blob(PAINTS[Math.floor(R() * PAINTS.length)], hs.x * 0.06);
    attachAt(B.Head, cheek, new THREE.Vector3(hc.x - hs.x * 0.26, head.min.y + hs.y * 0.3, head.max.z - hs.z * 0.12), new THREE.Euler(Math.PI / 2, 0, 0));
    // ---- المريلة بحمّالات (لبس الرسّام): صدر على Spine2 وتنورة على Hips، والحمّالات فوق الكتوف
    const amat = new THREE.MeshStandardMaterial({ map: T.apron, roughness: 0.92, side: THREE.DoubleSide });
    const torso = worldBox(directMeshes(B.Spine2)), hips = worldBox(directMeshes(B.Hips));
    const curved = (w, h, depth) => { const th = 1.5, r = Math.max(w / th, depth * 0.55); return { g: new THREE.CylinderGeometry(r, r, h, 16, 1, true, -th / 2, th), r }; };
    const tw = (torso.max.x - torso.min.x) * 0.8, td = torso.max.z - torso.min.z, th = torso.max.y - torso.min.y, cx = (torso.min.x + torso.max.x) / 2;
    const bibH = th * 0.62, bib = curved(tw * 0.78, bibH, td);
    const bibTop = torso.max.y - th * 0.06;
    const bibM = new THREE.Mesh(bib.g, amat); bibM.castShadow = true;
    attachAt(B.Spine2, bibM, new THREE.Vector3(cx, bibTop - bibH / 2, torso.max.z + 0.014 - bib.r));
    const hw = Math.max(tw, (hips.max.x - hips.min.x) * 0.92), hd = hips.max.z - hips.min.z, skH = th * 1.05;
    const sk = curved(hw, skH, hd), skM = new THREE.Mesh(sk.g, amat); skM.castShadow = true;
    attachAt(B.Hips, skM, new THREE.Vector3(0, hips.max.y - skH * 0.36, Math.max(hips.max.z, torso.max.z) + 0.016 - sk.r));
    const strapM = M('#a38c63', { roughness: 0.85 });
    const strap = (a, b) => {
        const len = a.distanceTo(b), m = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.018, len), strapM);
        m.position.copy(a).add(b).multiplyScalar(0.5); m.lookAt(b); m.updateMatrixWorld(true); B.Spine2.attach(m); m.userData.cmOut = true; return m;
    };
    for (const sd of [-1, 1]) {
        const front = new THREE.Vector3(cx + sd * tw * 0.3, bibTop, torso.max.z + 0.016);
        const top = new THREE.Vector3(cx + sd * tw * 0.36, torso.max.y + 0.012, (torso.min.z + torso.max.z) / 2);
        const back = new THREE.Vector3(cx + sd * tw * 0.12, torso.min.y + th * 0.35, torso.min.z - 0.014);
        strap(front, top); strap(top, back);
    }
    // ---- بقع ألوان على الساعدين والبنطلون
    const dots = (bone, n, side) => {
        const b = worldBox(directMeshes(bone)); if (b.isEmpty()) return;
        const sz = b.getSize(new THREE.Vector3());
        for (let i = 0; i < n; i++) {
            const s = Math.min(sz.x, sz.y, sz.z) * (0.16 + R() * 0.12), d = blob(PAINTS[Math.floor(R() * PAINTS.length)], s);
            const p = side === 'z'
                ? new THREE.Vector3(b.min.x + sz.x * (0.25 + R() * 0.5), b.min.y + sz.y * (0.15 + R() * 0.7), b.max.z - s * 0.1)
                : new THREE.Vector3(b.min.x + sz.x * (0.2 + R() * 0.6), b.max.y - s * 0.15, b.min.z + sz.z * (0.25 + R() * 0.5));
            attachAt(bone, d, p, side === 'z' ? new THREE.Euler(Math.PI / 2, 0, 0) : null);
        }
    };
    for (const S of ['Left', 'Right']) { dots(B[S + 'ForeArm'], 3, 'y'); dots(B[S + 'Leg'], 2, 'z'); dots(B[S + 'UpLeg'], 1, 'z'); }
    // ---- الفرشاة باليمين (طرفها مغموس بلون) ولوحة الألوان باليسار
    const brush = new THREE.Group();
    brush.add(new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.01, 0.34, 8), M('#8b5a2b', { roughness: 0.5 })));
    const fer = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.014, 0.05, 8), M('#c0c4cc', { metalness: 0.8, roughness: 0.25 })); fer.position.y = 0.19; brush.add(fer);
    const tip = new THREE.Mesh(new THREE.ConeGeometry(0.018, 0.06, 8), M(PAINTS[Math.floor(R() * PAINTS.length)], { roughness: 0.3 })); tip.position.y = 0.245; brush.add(tip);
    const rh = new THREE.Vector3(); B.RightHand.getWorldPosition(rh);
    attachAt(B.RightHand, brush, rh.clone().add(new THREE.Vector3(-0.04, 0, 0.03)), new THREE.Euler(Math.PI / 2, 0, 0));
    const palette = new THREE.Group();
    const pshape = new THREE.Shape(); pshape.absellipse(0, 0, 0.17, 0.12, 0, TAU, false, 0);
    const hole = new THREE.Path(); hole.absarc(-0.09, 0.02, 0.025, 0, TAU, true); pshape.holes.push(hole);
    const pm = new THREE.Mesh(new THREE.ExtrudeGeometry(pshape, { depth: 0.012, bevelEnabled: true, bevelSize: 0.004, bevelThickness: 0.004, bevelSegments: 1 }), M('#c9955c', { roughness: 0.5 }));
    pm.rotation.x = -Math.PI / 2; palette.add(pm);
    for (let i = 0; i < 6; i++) { const a = 0.4 + i * 0.72, d = blob(PAINTS[(i * 2 + Math.floor(R() * 3)) % PAINTS.length], 0.022); d.position.set(Math.cos(a) * 0.11 + 0.02, 0.016, Math.sin(a) * 0.07); palette.add(d); }
    const lh = new THREE.Vector3(); B.LeftHand.getWorldPosition(lh);
    attachAt(B.LeftHand, palette, lh.clone().add(new THREE.Vector3(0.1, -0.03, 0.02)));
    // دمج القطع الثابتة لكل عظمة (اللبس والكاب والبقع، وقطع الجسم والأطراف): نفس الشكل بأوامر رسم أقل.
    // الراس (الوجه يتحرك والشعر يتمايل) واليدين (تنخفي بالإشارات) ما ننلمسها
    const skip = new Set();
    if (B.Head) B.Head.traverse(o => skip.add(o));
    Object.keys(B).forEach(k => { if (/Hand|Thumb|Index|Middle|Ring|Little/.test(k) && B[k]) B[k].traverse(o => skip.add(o)); });
    rig.root.updateMatrixWorld(true);
    rig.root.traverse(o => { if (!skip.has(o) && !o.isMesh && o.children.length > 1) mergeStatic(o, m => !skip.has(m)); });
    return { brush, palette };
}

// ---------------------------------------------------------------- الشعار على اللوحة
// SVG الشعار بألوان (ألوان اللاعب، والباقي رمادي التلميح أو حدود) → صورة. نخزّن آخر الصور.
const IMG = new Map();
function logoImage(svg, fills, hints, outline) {
    const key = svg.length + ':' + hash(svg) + '|' + JSON.stringify(fills) + '|' + (hints ? hints.join(',') : '') + (outline ? 'o' : '');
    if (IMG.has(key)) return IMG.get(key);
    const pr = new Promise((res) => {
        try {
            const doc = new DOMParser().parseFromString(svg.indexOf('xmlns=') < 0 ? svg.replace('<svg ', '<svg xmlns="http://www.w3.org/2000/svg" ') : svg, 'image/svg+xml');
            const root = doc.documentElement; root.setAttribute('width', '512'); root.setAttribute('height', '512');
            root.querySelectorAll('[data-r]').forEach((e) => {
                const r = +e.getAttribute('data-r'), f = fills && fills[r];
                if (f) e.setAttribute('style', 'fill:' + f);
                else if (outline || !hints) e.setAttribute('style', 'fill:#f7f4ec;stroke:#2a2530;stroke-width:1.6px;vector-effect:non-scaling-stroke');
                else e.setAttribute('style', 'fill:' + hints[r]);
            });
            const url = URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(root)], { type: 'image/svg+xml' }));
            const im = new Image();
            im.onload = () => { URL.revokeObjectURL(url); res(im); };
            im.onerror = () => { URL.revokeObjectURL(url); res(null); };
            im.src = url;
        } catch (e) { res(null); }
    });
    IMG.set(key, pr);
    if (IMG.size > 160) IMG.delete(IMG.keys().next().value);
    return pr;
}
function drawFit(g, im, x, y, w, h) {
    const k = Math.min(w / im.width, h / im.height), dw = im.width * k, dh = im.height * k;
    g.drawImage(im, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh);
}

// ---------------------------------------------------------------- حامل الرسم ولوحته
// أكثر عدد رسّامين بالاستوديو الثري دي (الباقين يطلعون ببطاقات النتيجة والقوائم)
const MAX3D = 36;
const BOARD = { w: 1.12, h: 1.12, y: 1.5 };
function makeEasel() {
    const G = new THREE.Group(), wood = M('#7c4f2c', { roughness: 0.55 });
    const leg = (x, z, rx, rz) => { const m = new THREE.Mesh(new THREE.BoxGeometry(0.055, 2.2, 0.055), wood); m.position.set(x, 1.05, z); m.rotation.set(rx, 0, rz); m.castShadow = true; G.add(m); };
    leg(-0.45, 0.05, 0.06, -0.12); leg(0.45, 0.05, 0.06, 0.12); leg(0, -0.45, -0.34, 0);
    const shelf = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.045, 0.14), wood); shelf.position.set(0, BOARD.y - BOARD.h / 2 - 0.03, 0.13); shelf.castShadow = true; G.add(shelf);
    const clamp = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.06, 0.1), wood); clamp.position.set(0, BOARD.y + BOARD.h / 2 + 0.02, 0.12); G.add(clamp);
    // علب ألوان صغيرة على الرف
    [[-0.38, '#ef4444'], [-0.27, '#3b82f6'], [0.33, '#facc15']].forEach(([x, c]) => {
        const t = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.07, 10), M('#d6d9de', { metalness: 0.6, roughness: 0.35 })); t.position.set(x, shelf.position.y + 0.055, 0.14); G.add(t);
        const top = new THREE.Mesh(new THREE.CircleGeometry(0.036, 10), M(c, { roughness: 0.25 })); top.rotation.x = -Math.PI / 2; top.position.set(x, shelf.position.y + 0.091, 0.14); G.add(top);
    });
    const c = document.createElement('canvas'); c.width = 512; c.height = 512;
    const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
    const side = M('#ede6d6', { roughness: 0.9 });
    const board = new THREE.Mesh(new THREE.BoxGeometry(BOARD.w, BOARD.h, 0.045), [side, side, side, side, new THREE.MeshStandardMaterial({ map: tex, roughness: 0.82 }), M('#cbbf9f')]);
    board.position.set(0, BOARD.y, 0.135); board.rotation.x = -0.07; board.castShadow = true; board.receiveShadow = true; G.add(board);
    mergeStatic(G, m => m !== board);
    G.userData = { c, tex, key: '', board };
    return G;
}
function canvasBase(g, w, h) {
    g.fillStyle = '#fbf8f1'; g.fillRect(0, 0, w, h);
    g.strokeStyle = 'rgba(150,130,100,.07)'; g.lineWidth = 1;
    for (let i = 0; i < w; i += 5) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i, h); g.stroke(); g.beginPath(); g.moveTo(0, i); g.lineTo(w, i); g.stroke(); }
    const v = g.createRadialGradient(w / 2, h / 2, w * 0.3, w / 2, h / 2, w * 0.75); v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(1, 'rgba(90,70,40,.13)');
    g.fillStyle = v; g.fillRect(0, 0, w, h);
}
function fmt(v) { return (Math.round((v || 0) * 10) / 10).toFixed(1).replace(/\.0$/, ''); }
function pill(g, x, y, w, h, fill) { g.fillStyle = fill; g.beginPath(); g.roundRect(x, y, w, h, h / 2); g.fill(); }

/** رسم اللوحة حسب المرحلة: الشعار بألوان اللاعب، والكشف معه الأصلي والنسبة */
function paintBoard(E, p, ctx) {
    const st = ctx.stage, lg = ctx.logo, showLogo = !!(lg && lg.svg && (st === 'paint' || st === 'reveal' || st === 'final'));
    const fills = showLogo ? (p.paint || {}) : null;
    const key = [st, ctx.round, showLogo ? JSON.stringify(fills) : '', p.done ? 1 : 0, p.last, p.total, ctx.rank || 0, ctx.win ? 1 : 0, lg && lg.colors ? 1 : 0, ctx.fontsOk ? 1 : 0].join('|');
    const u = E.userData; if (u.key === key) return; u.key = key;
    const g = u.c.getContext('2d'), w = u.c.width, h = u.c.height;
    const draw = (mine, orig) => {
        if (u.key !== key) return;
        canvasBase(g, w, h);
        g.direction = 'rtl'; g.textAlign = 'center'; g.textBaseline = 'middle';
        if (!showLogo) {
            // قبل التلوين: قماش فاضي وعليه رسمة قلم رصاص خفيفة
            g.strokeStyle = 'rgba(70,60,50,.28)'; g.lineWidth = 3; g.setLineDash([12, 9]);
            g.beginPath(); g.arc(w / 2, h / 2, w * 0.28, 0, TAU); g.stroke(); g.setLineDash([]);
            if (st === 'memo') { g.font = '700 120px ' + FONT; g.fillStyle = 'rgba(70,60,50,.35)'; g.fillText('👀', w / 2, h / 2 + 6); }
        } else if (mine) {
            const big = st === 'paint' ? 0.82 : 0.66, s = w * big;
            drawFit(g, mine, (w - s) / 2, st === 'paint' ? (h - s) / 2 : h * 0.06, s, s);
        }
        if (st === 'paint' && p.done) {
            g.fillStyle = '#16a34a'; g.beginPath(); g.arc(w - 62, 62, 42, 0, TAU); g.fill();
            g.strokeStyle = '#fff'; g.lineWidth = 11; g.lineCap = 'round'; g.lineJoin = 'round'; g.beginPath(); g.moveTo(w - 83, 62); g.lineTo(w - 67, 79); g.lineTo(w - 40, 45); g.stroke();
        }
        if ((st === 'reveal' || st === 'final') && showLogo) {
            // النسخة الأصلية صغيرة بالزاوية
            if (orig) {
                const s = w * 0.27, x = 18, y = h * 0.47;
                g.fillStyle = '#fff'; g.shadowColor = 'rgba(0,0,0,.25)'; g.shadowBlur = 10; g.beginPath(); g.roundRect(x, y, s, s, 14); g.fill(); g.shadowBlur = 0;
                drawFit(g, orig, x + s * 0.1, y + s * 0.1, s * 0.8, s * 0.8);
                pill(g, x + s * 0.12, y - 22, s * 0.76, 34, '#2a2530'); g.fillStyle = '#fff'; g.font = '700 21px ' + FONT; g.fillText('الأصلي', x + s / 2, y - 4);
            }
            const v = st === 'final' ? p.total : p.last;
            const col = st === 'final' ? (ctx.win ? '#f5b81c' : '#6d5bd0') : v >= 80 ? '#16a34a' : v >= 50 ? '#d97706' : '#dc2626';
            pill(g, w * 0.08, h * 0.79, w * 0.84, 92, 'rgba(20,16,28,.86)');
            g.fillStyle = col; g.font = '800 64px ' + FONT;
            g.fillText(st === 'final' ? fmt(v) : (v == null ? '—' : fmt(v) + '%'), w * 0.66, h * 0.79 + 48);
            g.fillStyle = '#e9e5f5'; g.font = '700 28px ' + FONT;
            g.fillText(st === 'final' ? (ctx.win ? '👑 الفائز' : 'المركز ' + ctx.rank) : 'المجموع ' + fmt(p.total), w * 0.3, h * 0.79 + 48);
        }
        if (st === 'final' && ctx.win) { g.strokeStyle = '#f5c542'; g.lineWidth = 20; g.strokeRect(10, 10, w - 20, h - 20); }
        u.tex.needsUpdate = true;
    };
    if (!showLogo) { draw(null, null); return; }
    draw(null, null);   // القماش فوراً، والشعار أول ما تجهز صورته
    Promise.all([logoImage(lg.svg, fills, lg.hints, !lg.hints), lg.colors ? logoImage(lg.svg, lg.colors, null, false) : null]).then(([a, b]) => draw(a, b));
}

// ---------------------------------------------------------------- لافتة الاسم
function nameTag() {
    const c = document.createElement('canvas'); c.width = 512; c.height = 112;
    const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false, transparent: true, toneMapped: false }));
    sp.renderOrder = 10; sp.userData = { c, tex, key: '' };
    return sp;
}
// ---------------------------------------------------------------- دائرة صورة اللاعب فوق راسه
// صورة حسابه (المرفوعة أو تيك توك، p.av من الخادم)، وإلا صورة وجه شخصيته (MafiaLooks.avatarSVG)
function avatarBadge() {
    const c = document.createElement('canvas'); c.width = c.height = 256;
    const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false, transparent: true, toneMapped: false }));
    sp.renderOrder = 11; sp.userData = { c, tex, key: '' };
    return sp;
}
function drawBadge(sp, im, ring) {
    const g = sp.userData.c.getContext('2d'), w = 256, r = 112;
    g.clearRect(0, 0, w, w);
    g.save(); g.shadowColor = 'rgba(0,0,0,.45)'; g.shadowBlur = 14; g.fillStyle = ring; g.beginPath(); g.arc(w / 2, w / 2, r + 10, 0, TAU); g.fill(); g.restore();
    g.save(); g.beginPath(); g.arc(w / 2, w / 2, r, 0, TAU); g.clip();
    g.fillStyle = '#2a2236'; g.fillRect(0, 0, w, w);
    if (im) { const k = Math.max(2 * r / im.width, 2 * r / im.height); g.drawImage(im, w / 2 - im.width * k / 2, w / 2 - im.height * k / 2, im.width * k, im.height * k); }
    g.restore();
    sp.userData.tex.needsUpdate = true;
}
function setBadge(sp, p, ring) {
    const u = sp.userData, key = (p.av ? p.av.length + ':' + p.av.slice(-48) : '')   /* بدون hash للصورة كاملة كل إطار */ + '|' + JSON.stringify(p.cl || null) + p.name + ring;
    if (u.key === key) return; u.key = key;
    drawBadge(sp, null, ring);
    const look = () => {
        const L = Looks(); if (!L || !L.avatarSVG) return;
        let svg = L.avatarSVG(profileLook(p), 256); if (svg.indexOf('xmlns=') < 0) svg = svg.replace('<svg ', '<svg xmlns="http://www.w3.org/2000/svg" ');
        const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' })), im = new Image();
        im.onload = () => { URL.revokeObjectURL(url); if (u.key === key) drawBadge(sp, im, ring); };
        im.onerror = () => URL.revokeObjectURL(url);
        im.src = url;
    };
    if (!p.av) return look();
    const im = new Image(); im.crossOrigin = 'anonymous';
    im.onload = () => { if (u.key === key) drawBadge(sp, im, ring); };
    im.onerror = look;   // الرابط انتهى أو ممنوع: صورة الشخصية
    im.src = p.av;
}

function drawTag(sp, name, state) {
    const u = sp.userData, key = name + '|' + state; if (u.key === key) return; u.key = key;
    const g = u.c.getContext('2d'), w = u.c.width, h = u.c.height; g.clearRect(0, 0, w, h);
    g.font = '700 46px ' + FONT; g.direction = 'rtl'; g.textAlign = 'center'; g.textBaseline = 'middle';
    let txt = name; while (g.measureText(txt).width > w - 90 && txt.length > 2) txt = txt.slice(0, -1);
    if (txt !== name) txt += '…';
    const tw = Math.min(w - 16, g.measureText(txt).width + 70), x = (w - tw) / 2;
    g.fillStyle = state === 'done' ? 'rgba(22,101,52,.9)' : 'rgba(20,16,32,.8)';
    g.beginPath(); g.roundRect(x, 10, tw, h - 20, (h - 20) / 2); g.fill();
    g.strokeStyle = state === 'done' ? '#4ade80' : 'rgba(205,191,251,.6)'; g.lineWidth = 3; g.stroke();
    g.fillStyle = '#fff'; g.fillText(txt, w / 2, h / 2 + 2);
    u.tex.needsUpdate = true;
}

// ---------------------------------------------------------------- توزيع اللاعبين: مدرّج نص دائري
// الصفوف أقواس حول نقطة قدام (جهة الكاميرا)، كل صف أعلى وأبعد من اللي قبله ومتزاحف نص مسافة،
// وعدد كل صف على قد طول قوسه. فالكل يواجه الكاميرا وما أحد يغطي أحد.
const SPX = 3.0, SPZ = 3.5, RISE = 0.5, ARC = 0.62;
function layoutFor(n) {
    n = Math.max(1, n);
    const rows = n <= 6 ? 1 : n <= 14 ? 2 : n <= 26 ? 3 : n <= 42 ? 4 : 5;
    const R0 = Math.max(9, (Math.ceil(n / rows) * SPX) / (2 * ARC) * 0.75);
    const radii = []; for (let r = 0; r < rows; r++) radii.push(R0 + r * SPZ);
    const sum = radii.reduce((a, b) => a + b, 0), cnt = radii.map(R => Math.floor(n * R / sum));
    let left = n - cnt.reduce((a, b) => a + b, 0); for (let r = rows - 1; left > 0; r = (r - 1 + rows) % rows, left--) cnt[r]++;
    const out = [], C = { x: 0, z: R0 };
    radii.forEach((R, r) => {
        const k = cnt[r]; if (!k) return;
        const step = Math.min(SPX / R, k > 1 ? (2 * ARC * (1 + r * 0.12)) / (k - 1) : 0);
        const off = r % 2 ? step * 0.5 * (k > 1 ? 0.5 : 0) : 0;
        for (let i = 0; i < k; i++) {
            const th = (i - (k - 1) / 2) * step + off;
            out.push({ x: C.x + R * Math.sin(th), z: C.z - R * Math.cos(th), y: r * RISE, row: r, th });
        }
    });
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
    out.forEach(s => { minX = Math.min(minX, s.x); maxX = Math.max(maxX, s.x); minZ = Math.min(minZ, s.z); maxZ = Math.max(maxZ, s.z); });
    return { pos: out, rows, radii, C, R0, w: maxX - minX + 3, d: maxZ - minZ, minZ, maxZ };
}

// ---------------------------------------------------------------- المشهد
export function createStage(container, getFrame, opts) {
    opts = opts || {};
    const gfx = opts.gfx === 'low' || opts.gfx === 'high' ? opts.gfx : 'auto';
    const r = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    r.setPixelRatio(Math.min(devicePixelRatio || 1, gfx === 'high' ? 2 : 1.5));
    r.outputColorSpace = THREE.SRGBColorSpace; r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 0.92;
    r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(r.domElement);
    const scene = new THREE.Scene(), BG = '#22161a';
    scene.background = new THREE.Color(BG); scene.fog = new THREE.FogExp2(BG, 0.016);
    let envTex = null;
    try { const pm = new THREE.PMREMGenerator(r); envTex = pm.fromScene(new RoomEnvironment(), 0.04).texture; ENV = envTex; MATS.forEach(m => { if (m.metalness > 0.3) { m.envMap = envTex; m.needsUpdate = true; } }); pm.dispose(); } catch (e) { }
    const cam = new THREE.PerspectiveCamera(34, 16 / 9, 0.1, 220);
    const T = shared();

    // ---- الإضاءة: شمس دافية من النوافذ (الظل الوحيد) + سماء خافتة + ضوء خلفي بنفسجي + لمبات معلّقة
    const hemi = new THREE.HemisphereLight('#ffe6c4', '#3a2420', 0.9); scene.add(hemi);
    const sun = new THREE.DirectionalLight('#ffd9a0', 2.2); sun.castShadow = true;
    sun.shadow.mapSize.set(gfx === 'high' ? 4096 : 2048, gfx === 'high' ? 4096 : 2048); sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.02; sun.shadow.radius = 4;
    scene.add(sun); scene.add(sun.target);
    const rim = new THREE.DirectionalLight('#a99bff', 0.6); scene.add(rim);
    const fill = new THREE.DirectionalLight('#ffb98a', 0.35); fill.position.set(0, 4, 30); scene.add(fill);

    // ---- الأرضية والجدار
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(160, 120), new THREE.MeshStandardMaterial({ map: T.floor, roughness: 0.5, metalness: 0.05, envMap: envTex, envMapIntensity: 0.35 }));
    floor.rotation.x = -Math.PI / 2; floor.position.z = -20; floor.receiveShadow = true; scene.add(floor);
    const wall = new THREE.Mesh(new THREE.PlaneGeometry(160, 34), new THREE.MeshStandardMaterial({ map: T.brick, roughness: 0.95 }));
    wall.receiveShadow = true; scene.add(wall);
    const env = new THREE.Group(); scene.add(env);   // المدرّج والديكور (يتبنون مع التوزيع)
    const lamps = [], rays = [];
    let glowT = null, rayT = null;

    function buildEnv(L) {
        if (!glowT) { glowT = glowTex(); rayT = rayTex(); }
        // النسيج كله مشترك ومخزّن (TEX)، فنحذف الأشكال والخامات الخاصة بس
        const shM = new Set(MATS.values());
        env.traverse(o => { if (o.geometry) o.geometry.dispose(); [].concat(o.material || []).forEach(m => { if (!shM.has(m)) m.dispose(); }); });
        env.clear(); lamps.length = 0; rays.length = 0;
        const backZ = L.minZ - 11, span = Math.max(30, L.w + 18);
        wall.position.set(0, 15, backZ);
        // درجات المدرّج: سطح كل درجة قوس، وواجهتها قوس عمودي
        const stepM = M('#5e3b26', { roughness: 0.6 }), edgeM = M('#3f271a', { roughness: 0.7 });
        for (let i = 1; i < L.rows; i++) {
            const Ri = L.radii[i] - SPZ / 2, Ro = L.radii[L.rows - 1] + SPZ / 2 + 1.5, A = ARC * 1.9 + 0.3, h = i * RISE;
            const top = new THREE.Mesh(new THREE.RingGeometry(Ri, Ro, 64, 1, Math.PI / 2 - A, 2 * A), stepM);
            top.rotation.x = -Math.PI / 2; top.position.set(L.C.x, h, L.C.z); top.receiveShadow = true; env.add(top);
            const face = new THREE.Mesh(new THREE.CylinderGeometry(Ri, Ri, RISE, 64, 1, true, Math.PI - A, 2 * A), edgeM);
            face.position.set(L.C.x, h - RISE / 2, L.C.z); face.receiveShadow = true; env.add(face);
            const lip = new THREE.Mesh(new THREE.TorusGeometry(Ri, 0.035, 6, 64, 2 * A), M('#c9a66b', { metalness: 0.6, roughness: 0.35 }));
            lip.rotation.set(Math.PI / 2, 0, Math.PI / 2 - A); lip.position.set(L.C.x, h + 0.01, L.C.z); env.add(lip);
        }
        // نوافذ تنزل منها أشعة، ولوحات بإطارات ذهبية بينها
        for (let i = 0; i < 7; i++) {
            const x = (i - 3) * span / 6.2;
            if (i % 2) {
                const win = new THREE.Mesh(new THREE.PlaneGeometry(4.4, 7), new THREE.MeshBasicMaterial({ color: '#ffe3b3', toneMapped: false })); win.position.set(x, 9.5, backZ + 0.05); env.add(win);
                const fr = M('#2a1d17', { roughness: 0.6 });
                [[0, 3.55, 4.8, 0.22], [0, -3.55, 4.8, 0.22], [0, 0, 0.16, 7.2], [-2.3, 0, 0.2, 7.2], [2.3, 0, 0.2, 7.2], [0, 1.2, 4.6, 0.12], [0, -1.2, 4.6, 0.12]].forEach(([dx, dy, w, hh]) => {
                    const b = new THREE.Mesh(new THREE.BoxGeometry(w, hh, 0.2), fr); b.position.set(x + dx, 9.5 + dy, backZ + 0.12); env.add(b);
                });
                // شعاع الشمس: مستوى شفاف مايل من النافذة للأرض
                const ray = new THREE.Mesh(new THREE.PlaneGeometry(4.2, 11), new THREE.MeshBasicMaterial({ map: rayT, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.18, side: THREE.DoubleSide }));
                ray.geometry.translate(0, -5.5, 0); ray.position.set(x + 0.6, 12.6, backZ + 0.4); ray.rotation.set(0.62, 0, -0.12); env.add(ray); rays.push(ray);
            } else {
                const ah = 3 + (i % 3) * 0.5, art = new THREE.Mesh(new THREE.PlaneGeometry(3.6, ah), new THREE.MeshStandardMaterial({ map: artTex('art' + i), roughness: 0.7 }));
                art.position.set(x, 9.2 + (i % 3) * 0.4, backZ + 0.1); env.add(art);
                const fr = new THREE.Mesh(new THREE.BoxGeometry(3.95, ah + 0.35, 0.12), M('#c49a52', { metalness: 0.75, roughness: 0.32 })); fr.position.set(x, art.position.y, backZ + 0.04); env.add(fr);
            }
        }
        // لمبات معلّقة: كل وحدة ترمي بقعة ضوء دافية (أول 4 أضواء حقيقية، والباقي توهّج بس)
        const nL = Math.min(7, Math.max(3, Math.round(L.w / 7)));
        for (let i = 0; i < nL; i++) {
            const x = (i - (nL - 1) / 2) * (L.w + 4) / Math.max(1, nL - 1) * 0.9, z = (L.minZ + L.maxZ) / 2 + (i % 2 ? -1.6 : 1.2), y = 8.6;
            const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 9, 4), M('#111')); cord.position.set(x, y + 4.6, z); env.add(cord);
            const shade = new THREE.Mesh(new THREE.ConeGeometry(0.75, 0.6, 20, 1, true), M('#1f1b18', { side: THREE.DoubleSide, metalness: 0.5, roughness: 0.4 })); shade.position.set(x, y, z); env.add(shade);
            const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.2, 12, 8), new THREE.MeshBasicMaterial({ color: '#fff0c8', toneMapped: false })); bulb.position.set(x, y - 0.25, z); env.add(bulb);
            const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowT, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })); halo.scale.set(2.6, 2.6, 1); halo.position.copy(bulb.position); env.add(halo);
            if (i < 4) { const pl = new THREE.PointLight('#ffc98a', 26, 16, 1.6); pl.position.set(x, y - 0.5, z); env.add(pl); lamps.push(pl); }
        }
        // سطول ألوان وقماش مرمي على الجوانب
        const R = rng('props:' + L.pos.length);
        for (let i = 0; i < 8; i++) {
            const side = i % 2 ? 1 : -1, x = side * (L.w / 2 + 1.5 + R() * 3), z = L.minZ + R() * (L.d + 3);
            const b = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.28, 0.6, 16), M('#cfd4da', { metalness: 0.7, roughness: 0.3 })); b.position.set(x, 0.3, z); b.castShadow = true; env.add(b);
            const top = new THREE.Mesh(new THREE.CircleGeometry(0.32, 16), M(PAINTS[(i * 3) % PAINTS.length], { roughness: 0.2 })); top.rotation.x = -Math.PI / 2; top.position.set(x, 0.58, z); env.add(top);
            const drip = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.3, 0.02), top.material); drip.position.set(x, 0.42, z + 0.33); env.add(drip);
        }
        // الشمس والظل على قد المدرّج
        const cz = (L.minZ + L.maxZ) / 2, ext = Math.max(L.w, L.d) / 2 + 6;
        sun.position.set(-ext * 0.6, 18, cz - 14); sun.target.position.set(0, 0, cz);
        Object.assign(sun.shadow.camera, { left: -ext, right: ext, top: ext, bottom: -ext, near: 1, far: 70 }); sun.shadow.camera.updateProjectionMatrix();
        rim.position.set(8, 9, cz - 22);
    }

    // ---- اللاعبين: Map من id لشخصيته وحامله
    const actors = new Map();
    let layoutKey = '', L = layoutFor(1), lite = false;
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

    function addActor(p, liteRig) {
        const lk = lookOf(p);
        const rig = makeVrmRig(null, { n: hash(p.id), look: lk, lite: liteRig });
        const G = new THREE.Group(); G.add(rig.root);
        const props = dressPainter(rig, p.id);
        // غرفة كبيرة: بدون ظلال للشخصيات والحوامل (الظل يعيد رسم كل قطعة مرة ثانية)
        rig.root.traverse(o => { if (o.isMesh) { o.castShadow = !liteRig; o.receiveShadow = !liteRig; } });
        const easel = makeEasel(); scene.add(easel);
        if (liteRig) easel.traverse(o => { if (o.isMesh) { o.castShadow = false; o.receiveShadow = false; } });
        const tag = nameTag(); G.add(tag);
        const badge = avatarBadge(); G.add(badge);
        scene.add(G);
        const a = { id: p.id, G, rig, easel, tag, badge, props, yaw: 0, look: JSON.stringify(p.cl || null) + p.name, phase: Math.random() * TAU, clip: -1, mood: '', head: new THREE.Vector3() };
        actors.set(p.id, a); return a;
    }
    function disposeTree(o) {
        o.traverse(m => {
            if (m.geometry) m.geometry.dispose();
            const shM = new Set(MATS.values());
            [].concat(m.material || []).forEach(mt => { if (shM.has(mt)) return; for (const k in mt) if (mt[k] && mt[k].isTexture && !TEX.has(mt[k])) mt[k].dispose(); mt.dispose && mt.dispose(); });
        });
    }
    function removeActor(a) {
        scene.remove(a.G); scene.remove(a.easel);
        try { a.rig.dispose(); } catch (e) { }
        disposeTree(a.G); disposeTree(a.easel); a.easel.userData.tex.dispose(); a.tag.userData.tex.dispose(); a.badge.userData.tex.dispose();
        actors.delete(a.id);
    }

    // ---- الكاميرا: لقطة عامة تأطّر المدرّج، و«مخرج» يقرّب عشوائياً على اللاعبين
    const wide = { pos: new THREE.Vector3(0, 6, 18), look: new THREE.Vector3(0, 1.4, 0) };
    function frameWide(aspect) {
        const vfov = THREE.MathUtils.degToRad(34), hfov = 2 * Math.atan(Math.tan(vfov / 2) * aspect);
        const halfW = L.w / 2 + 1.2, cz = (L.minZ + L.maxZ) / 2;
        const dist = Math.max(11, halfW / Math.tan(hfov / 2) * 1.02 + L.d * 0.45, (L.d + 6) * 1.2);
        wide.look.set(0, 1.25 + (L.rows - 1) * RISE * 0.5, cz);
        wide.pos.set(0, 2.8 + dist * 0.4, L.maxZ + dist * 0.92);
    }
    const camPos = new THREE.Vector3(0, 8, 24), camLook = new THREE.Vector3(0, 1.4, 0), wantPos = new THREE.Vector3(), wantLook = new THREE.Vector3();
    let camFov = 34, shot = { type: 'wide', t: 0, dur: 4 }, shotStage = '', lastFocus = '';

    function pickShot(stage, list, G) {
        const ids = list.map(p => p.id).filter(id => actors.has(id));
        const any = (pool) => { pool = pool.filter(id => id !== lastFocus); if (!pool.length) pool = ids; return pool[Math.floor(Math.random() * pool.length)]; };
        const R = Math.random();
        if (!ids.length || stage === 'lobby') return { type: 'wide', dur: 999 };
        if (stage === 'count') return { type: 'wide', dur: 999 };
        if (stage === 'memo') return R < 0.4 ? { type: 'wide', dur: 4.5 } : { type: 'close', id: any(ids), dur: 3.8 };
        if (stage === 'paint') {
            const busy = list.filter(p => !p.done).map(p => p.id).filter(id => actors.has(id));
            if (R < 0.3) return { type: 'wide', dur: 5.5 };
            const id = any(busy.length ? busy : ids);
            return R < 0.65 ? { type: 'close', id, dur: 4.4 } : { type: 'canvas', id, dur: 4.6 };
        }
        if (stage === 'reveal') return { type: 'far', dur: 999 };   // وقت بطاقات النتيجة: لقطة من بعيد ثابتة (الصفحة تغبّشها)
        if (stage === 'final') {
            const win = (G && G.result ? G.result.winners : []).filter(id => actors.has(id));
            if (R < 0.3) return { type: 'wide', dur: 4.5 };
            const id = win.length && Math.random() < 0.65 ? win[Math.floor(Math.random() * win.length)] : any(ids);
            return R < 0.7 ? { type: 'close', id, dur: 5 } : { type: 'canvas', id, dur: 4.5 };
        }
        return { type: 'wide', dur: 5 };
    }
    const _n = new THREE.Vector3(), _c = new THREE.Vector3();
    function aimShot(dt) {
        const a = shot.id && actors.get(shot.id), k = Math.min(1, shot.t / shot.dur);
        if (shot.type === 'wide' || shot.type === 'far' || !a) {
            const far = shot.type === 'far', orbit = Math.sin(T0 * 0.05) * 0.16, d = wide.pos.clone().sub(wide.look);
            d.applyAxisAngle(_v1.set(0, 1, 0), orbit);
            wantPos.copy(wide.look).add(d.multiplyScalar((far ? 1.55 : 1) * (1 - 0.04 * Math.sin(T0 * 0.11))));
            if (far) wantPos.y += 1.5;
            wantLook.copy(wide.look); return far ? 40 : 34;
        }
        // اتجاه الكاميرا: من اللاعب ناحية اللقطة العامة، مع زاوية جانبية ثابتة للقطة
        _n.set(wide.pos.x - a.G.position.x, 0, wide.pos.z - a.G.position.z).normalize().applyAxisAngle(_v1.set(0, 1, 0), shot.side);
        // اللقطات القريبة: اللاعب كامل من راسه (ودائرته) لرجوله مع لوحته، بزاوية ثلاث أرباع ومن فوق شوي،
        // ودولي خفيف. ما يملي الشاشة: ياخذ تقريباً نص طولها
        const base = a.G.position, rowUp = a.home ? a.home.row * 0.5 : 0;
        const bp = a.easel.userData.board.getWorldPosition(_v2);
        if (shot.type === 'close') {
            const dist = 8.6 - 0.9 * ease(k);
            _c.set(base.x, base.y + 1.6, base.z).lerp(bp, 0.3); _c.y = base.y + 1.6;
            wantLook.copy(_c);
            wantPos.copy(_c).addScaledVector(_n, dist); wantPos.y += 1.6 + rowUp;
            return 28;
        }
        // لقطة اللوحة: من قدام وجه اللوحة ومايلة ناحية الرسّام، اللوحة والرسّام كاملين
        const board = a.easel.userData.board;
        _v1.set(0, 0, 1).applyQuaternion(board.getWorldQuaternion(_qa)); _v1.y = 0; _v1.normalize();
        const dist = 6.6 - 0.8 * ease(k);
        _c.set((bp.x + base.x) / 2, base.y + 1.55, (bp.z + base.z) / 2);
        wantLook.copy(_c);
        wantPos.copy(_c).addScaledVector(_v1, dist * 0.8).addScaledVector(_n, dist * 0.45); wantPos.y += 1.4 + rowUp;
        return 28;
    }

    // ---- الحالة كل فريم
    let T0 = 0, lastW = 0, lastH = 0, offX = 0, fontsOk = false;
    function sync() {
        const F = getFrame() || {}, G = F.G, room = F.room;
        const roomById = {}; (room ? room.players : []).forEach(p => { roomById[p.id] = p; });
        let list = G ? G.players.map(p => Object.assign({}, roomById[p.id] || {}, p)) : (room ? room.players : []);
        if (G) list = list.filter(p => roomById[p.id] || p.total > 0 || p.painted);   // اللي طلع قبل ما يلعب ينشال
        // غرفة كبيرة جداً: الاستوديو يعرض أول MAX3D رسّام بس (كل شخصية ~80 أمر رسم)، والباقين بالبطاقات والقوائم
        if (list.length > MAX3D) list = list.slice(0, MAX3D);
        const n = list.length;
        const key = n + ':' + list.map(p => p.id).join(',');
        if (key !== layoutKey) {
            layoutKey = key; L = layoutFor(n);
            const liteRig = n > 16 || lite;
            const seen = new Set(list.map(p => p.id));
            [...actors.values()].forEach(a => { if (!seen.has(a.id)) removeActor(a); });
            list.forEach((p, i) => {
                let a = actors.get(p.id);
                const lk = JSON.stringify(p.cl || null) + p.name;
                if (a && a.look !== lk) { removeActor(a); a = null; }
                if (!a) a = addActor(p, liteRig);
                a.home = L.pos[i];
            });
            buildEnv(L); frameWide(cam.aspect || 16 / 9);
            const tk = Math.min(2.2, Math.max(1, L.w / 11));
            // كل رسّام يطلع جانبي من زاوية الكاميرا (وجهه ويد الفرشاة يبانون)، والحامل قدامه ولوحته مايلة للكاميرا
            list.forEach(p => {
                const a = actors.get(p.id), s = a && a.home; if (!s) return;
                a.tagK = 1.45 * tk;
                let vx = s.x - wide.pos.x, vz = s.z - wide.pos.z; const vl = Math.hypot(vx, vz) || 1; vx /= vl; vz /= vl;
                let fx = -vz * 0.92 - vx * 0.4, fz = vx * 0.92 - vz * 0.4; const fl = Math.hypot(fx, fz) || 1; fx /= fl; fz /= fl;
                a.paintSpot = new THREE.Vector3(s.x - fx * 0.52, s.y, s.z - fz * 0.52);
                a.paintYaw = Math.atan2(fx, fz);
                a.faceYaw = Math.atan2(-vx, -vz);
                a.easel.position.set(s.x + fx * 0.52, s.y, s.z + fz * 0.52);
                a.easel.rotation.y = Math.atan2(-fx * 0.55 - vx, -fz * 0.55 - vz);   // وجه اللوحة: بين الرسّام والكاميرا
                a.faceSpot = new THREE.Vector3(s.x - fx * 1.0 - vx * 0.3, s.y, s.z - fz * 1.0 - vz * 0.3);   // بالكشف يتنحّى عن اللوحة
                if (!a.placed) { a.G.position.copy(a.paintSpot); a.yaw = a.paintYaw; a.placed = true; }
            });
            shot = { type: 'wide', t: 0, dur: 3 };
        }
        const stage = G && G.stage ? G.stage.k : 'lobby';
        if (stage !== shotStage) { shotStage = stage; shot = { type: 'wide', t: 0, dur: stage === 'reveal' || stage === 'final' ? 2.6 : 3.5 }; }
        if (shot.t >= shot.dur) {
            const s = pickShot(stage, list, G); s.t = 0; s.side = (Math.random() < 0.5 ? -1 : 1) * (0.25 + Math.random() * 0.3);
            if (s.id) lastFocus = s.id; shot = s;
        }
        const rank = {};
        if (G && G.result) { let pos = 0, prev = null; G.result.ranking.forEach((id, i) => { const p = G.players.find(q => q.id === id); const v = p ? p.total : 0; if (v !== prev) { pos = i + 1; prev = v; } rank[id] = pos; }); }
        const lg = G && G.logo ? G.logo : null;
        list.forEach(p => {
            const a = actors.get(p.id); if (!a) return;
            const win = !!(G && G.result && G.result.winners.indexOf(p.id) >= 0);
            paintBoard(a.easel, p, { stage, round: G ? G.round : 0, logo: lg, rank: rank[p.id], win, fontsOk });
            const painting = stage === 'paint' && !p.done;
            const facing = stage === 'reveal' || stage === 'final' || stage === 'lobby' || (stage === 'paint' && p.done);
            a.mode = painting ? 'paint' : facing ? 'face' : 'ready'; a.stage = stage;
            let clip = 0, mood = 'smile';
            if (stage === 'final') { clip = win ? 'win' : 4; mood = win ? 'laugh' : 'smile'; }
            else if (stage === 'reveal' && p.last != null) { clip = p.last >= 80 ? 4 : 0; mood = p.last >= 80 ? 'laugh' : p.last < 40 ? 'sad' : 'smile'; }
            else if (stage === 'memo' || painting) mood = 'focus';
            if (clip !== a.clip) { a.clip = clip; a.rig.play(clip); }
            if (mood !== a.mood) { a.mood = mood; try { a.rig.mood(mood); } catch (e) { } }
            drawTag(a.tag, p.name || '', stage === 'paint' && p.done ? 'done' : '');
            setBadge(a.badge, p, win && stage === 'final' ? '#f5c542' : stage === 'paint' && p.done ? '#4ade80' : '#cdbffb');
            a.props.brush.visible = a.props.palette.visible = a.mode !== 'face' || stage === 'lobby';
        });
        return F;
    }

    function animate(dt, rt) {
        T0 += dt;
        actors.forEach(a => {
            if (!a.home) return;
            const wantYaw = a.mode === 'face' ? a.faceYaw : a.mode === 'ready' ? a.paintYaw * 0.5 + a.faceYaw * 0.5 : a.paintYaw;
            let d = wantYaw - a.yaw; d = Math.atan2(Math.sin(d), Math.cos(d));
            a.yaw += d * (1 - Math.exp(-dt * 5)); a.G.rotation.y = a.yaw;
            a.G.position.lerp(a.mode === 'face' && a.stage !== 'lobby' ? a.faceSpot : a.paintSpot, 1 - Math.exp(-dt * 4));
            a.rig.update(dt);
            if (a.clip === 0 && a.mode !== 'face') {
                // الفرشاة: ضربات على اللوحة (الذراع اليمين قدام والساعد يروح ويجي)، واللوحة باليسار قدام البطن
                const s = a.mode === 'paint' ? Math.sin(T0 * 5.2 + a.phase) : 0, c2 = a.mode === 'paint' ? Math.cos(T0 * 2.6 + a.phase) : 0;
                if (a.mode === 'paint') { aimBone(a, 'RightArm', -0.25 + s * 0.12, 0.05 + c2 * 0.15, 0.95); aimBone(a, 'RightForeArm', -0.05 + s * 0.35, 0.45 + c2 * 0.25, 0.85); }
                else { aimBone(a, 'RightArm', -0.35, -0.75, 0.35); aimBone(a, 'RightForeArm', -0.1, -0.2, 1); }
                aimBone(a, 'LeftArm', 0.45, -0.75, 0.35); aimBone(a, 'LeftForeArm', 0.25, 0.05, 1);
                a.rig.sync();
            }
            a.rig.bones.Head.getWorldPosition(a.head);
            // حجم اللافتة على قد بعدها عن الكاميرا (حجم ثابت تقريباً بالشاشة)، وباللقطات القريبة بس اسم اللي بالكادر
            const near = shot.type !== 'wide' && shot.type !== 'far', tk = Math.max(0.3, Math.min(a.tagK || 1.45, camPos.distanceTo(a.head) * 0.14));
            a.tag.visible = a.badge.visible = a.stage !== 'reveal' && (!near || shot.id === a.id);   // بالكشف: بطاقات النتيجة تعرض الاسم والصورة
            a.tag.scale.set(tk, tk * 112 / 512, 1);
            // الدائرة فوق الاسم بشوي (الاسم فوق الكاب)
            // الاسم فوق الكاب على قد طول الراس الفعلي، والدائرة فوقه بشوي
            a.tag.position.y = a.head.y - a.G.position.y + (near ? 1.32 : 1.38);
            const bs = tk * 0.36; a.badge.scale.set(bs, bs, 1); a.badge.position.y = a.tag.position.y + tk * 112 / 512 / 2 + bs * 0.55;
        });
        const fov = aimShot(dt);
        const k = 1 - Math.exp(-rt * (shot.t < 1.4 ? 2.6 : 4));   // الكاميرا بالوقت الحقيقي مثل المخرج
        camPos.lerp(wantPos, k); camLook.lerp(wantLook, k);
        camFov += (fov - camFov) * k;
        cam.position.copy(camPos); cam.position.y += Math.sin(T0 * 0.7) * 0.02;   // تنفّس خفيف للكاميرا (محمولة)
        cam.lookAt(camLook);
        if (Math.abs(cam.fov - camFov) > 0.01) { cam.fov = camFov; cam.updateProjectionMatrix(); }
        rays.forEach((ry, i) => { ry.material.opacity = 0.16 + Math.sin(T0 * 0.4 + i) * 0.03; });
        lamps.forEach((l, i) => { l.intensity = 26 + Math.sin(T0 * 3.1 + i * 1.7) * 0.6; });
    }

    // ---- توهّج ناعم (Bloom) بعد الرسم
    let composer = null, bloom = null;
    function makeComposer() {
        try {
            const rt = new THREE.WebGLRenderTarget(2, 2, { type: THREE.HalfFloatType, samples: 4 });
            composer = new EffectComposer(r, rt);
            composer.addPass(new RenderPass(scene, cam));
            bloom = new UnrealBloomPass(new THREE.Vector2(512, 288), 0.22, 0.5, 0.97);   // بس اللمبات والنوافذ (الأقمشة البيضاء تحت العتبة)
            composer.addPass(bloom);
            composer.addPass(new OutputPass());
        } catch (e) { composer = null; }
    }
    if (gfx !== 'low') makeComposer();
    // وضع الأداء: لو الإطارات تحت 24/ث وهو «تلقائي» ← بدون توهّج وظلال أخف ودقة أقل
    const pf = { n: 0, s: 0, w: 0 };
    function perf(raw) {
        if (lite || gfx !== 'auto' || raw > 0.5) return; pf.w += raw; if (pf.w < 4) return;
        pf.n++; pf.s += raw; if (pf.s >= 3) { const fps = pf.n / pf.s; pf.n = 0; pf.s = 0; if (fps < 24) goLite(); }
    }
    function goLite() {
        lite = true; if (composer) { composer.dispose(); composer = null; }
        sun.shadow.mapSize.set(1024, 1024); if (sun.shadow.map) { sun.shadow.map.dispose(); sun.shadow.map = null; }
        r.setPixelRatio(1); lamps.forEach((l, i) => { if (i % 2) l.visible = false; }); resize();
    }
    if (gfx === 'low') goLite();

    // ---- الحلقة
    const clock = new THREE.Clock();
    let raf = 0, alive = true;
    function resize() {
        const w = container.clientWidth || 1, h = container.clientHeight || 1;
        lastW = w; lastH = h; r.setSize(w, h, false); if (composer) composer.setSize(w, h);
        cam.aspect = w / h; cam.updateProjectionMatrix(); frameWide(cam.aspect);
    }
    const ro = new ResizeObserver(resize); ro.observe(container); resize();
    function frame() {
        if (!alive) return;
        raf = requestAnimationFrame(frame);
        const raw = clock.getDelta(), dt = Math.min(raw, 0.05);
        perf(raw);
        shot.t += Math.min(raw, 1);   // المخرج بالوقت الحقيقي (حتى لو الإطارات قليلة تتبدّل اللقطات بوقتها)
        let F = {};
        try { F = sync() || {}; animate(dt, Math.min(raw, 0.25)); } catch (e) { console.error(e); }
        // المساحة فوق (العنوان) وجنب (لوحة الترتيب): الصورة تنزل وتتزحزح شوي
        const side = F.side || 0; offX += (side - offX) * (1 - Math.exp(-dt * 4));
        cam.setViewOffset(lastW, lastH, lastW * offX / 2, -lastH * 0.05, lastW, lastH);
        if (composer) composer.render(); else r.render(scene, cam); window.__cm = { calls: r.info.render.calls, tris: r.info.render.triangles };
    }
    function vis() { if (document.hidden) { cancelAnimationFrame(raf); raf = 0; } else if (!raf && alive) { clock.getDelta(); frame(); } }
    document.addEventListener('visibilitychange', vis);
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => { fontsOk = true; actors.forEach(a => { a.tag.userData.key = ''; }); });
    frame();

    return {
        /** صورة وجه شخصية اللاعب (SVG) لبطاقات النتيجة، لمن ما عنده صورة حساب */
        avatarSVG(p) { const L = Looks(); try { return L && L.avatarSVG ? L.avatarSVG(profileLook(p), 128) : null; } catch (e) { return null; } },
        dispose() {
            alive = false; cancelAnimationFrame(raf); ro.disconnect(); document.removeEventListener('visibilitychange', vis);
            [...actors.values()].forEach(removeActor);
            scene.traverse(o => { if (o.geometry) o.geometry.dispose(); [].concat(o.material || []).forEach(m => { for (const k in m) if (m[k] && m[k].isTexture) m[k].dispose(); m.dispose(); }); });
            MATS.forEach(m => m.dispose()); MATS.clear(); TEX.forEach(t => t.dispose()); TEX.clear(); ART.clear(); SHARED = null; IMG.clear();
            if (composer) composer.dispose(); if (envTex) envTex.dispose();
            r.dispose(); r.domElement.remove();
        }
    };
}
export { dressPainter, lookOf, makeEasel };
