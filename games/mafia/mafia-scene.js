/**
 * «المافيا» — مشهد شاشة البث ثلاثي الأبعاد (Three.js).
 *
 * ساحة قرية صحراوية بالليل: نار بالوسط، اللاعبين شخصيات كرتونية جالسين حولها،
 * أسوار ونخيل وفوانيس. كل شي مبني بالكود (بدون ملفات موديلات).
 *
 * createStage(container, getFrame) — getFrame() يرجع {G, room, now} كل فريم:
 *   G   = حالة المباراة (نسخة المذيع المفلترة) أو null باللوبي
 *   now = وقت الخادم (MafiaNet.now) — المشاهد تُحسب من الوقت مباشرة (مو تراكمياً)،
 *         فلو تحدّثت الصفحة وسط لقطة يكمل من نفس اللحظة.
 *
 * اللقطات (مددها لازم تطابق SHOT في backend/mafia/mafia-game.js):
 *   intro · inspect (غرفة التحقيق) · attack (هجوم المافيا) · save (الطبيب ينقذ)
 *   · quiet · result (الشروق) — وverdict (القفص ينزل على المطرود) وover (الاحتفال).
 * النصوص فوق المشهد (اللافتات) يرسمها index.html؛ هنا shotInfo() تقول وش اللقطة الحالية.
 */
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { buildChar, swayHair, bakeChar, faceZ, SIT_Y, CHAR_SIZE } from '../../js/agp-look-char.js';   // الشخصيات نفسها (مشتركة مع البروفايل والألعاب)

const L = window.MafiaLooks;
const TAU = Math.PI * 2;
const ease = (x) => x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x);
const clamp01 = (x) => Math.max(0, Math.min(1, x));
const lerp = (a, b, t) => a + (b - a) * t;
const span = (u, a, b) => clamp01((u - a) / (b - a));

// ---------------------------------------------------------------- مواد وأشكال
function mat(color, opts) { return new THREE.MeshStandardMaterial(Object.assign({ color, roughness: 0.85, metalness: 0 }, opts || {})); }
function mesh(geo, m, x, y, z) { const o = new THREE.Mesh(geo, m); o.position.set(x || 0, y || 0, z || 0); o.castShadow = true; o.receiveShadow = true; return o; }

function canvasTex(w, h, draw) {
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    draw(c.getContext('2d'), w, h);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
    return t;
}

// ---------------------------------------------------------------- لافتات الأسماء والشات
const FONT = '"Zain", "Segoe UI", Tahoma, sans-serif';
function roundRect(ctx, x, y, w, h, r) { ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); }

function makeSprite(scaleY) {
    const c = document.createElement('canvas'); c.width = 512; c.height = 160;
    const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false, transparent: true }));
    sp.renderOrder = 10; sp.userData = { c, tex, key: '' };
    sp.scale.set(scaleY * 512 / 160, scaleY, 1);
    return sp;
}

// صور بروفايل اللاعبين للافتات (Data URL من الخادم بس، عشان الكانفس ما ينقفل بسبب صور من دومين ثاني)
const PHOTO_IMG = new Map();
function photoImg(src) {
    if (!src || src.slice(0, 5) !== 'data:') return null;
    let im = PHOTO_IMG.get(src);
    if (!im) { im = new Image(); im.onload = () => { im._ok = true; }; im.src = src; PHOTO_IMG.set(src, im); if (PHOTO_IMG.size > 400) PHOTO_IMG.delete(PHOTO_IMG.keys().next().value); }
    return im._ok ? im : null;
}
function drawTag(sp, o) {
    const ph = photoImg(o.photo);
    const key = JSON.stringify([o.name, o.num, o.dead, o.role, o.team, o.ring, ph ? o.photo.length : 0]); if (sp.userData.key === key) return; sp.userData.key = key;
    const { c, tex } = sp.userData, ctx = c.getContext('2d'), W = c.width, H = c.height;
    ctx.clearRect(0, 0, W, H);
    ctx.font = '800 50px ' + FONT; ctx.direction = 'rtl';
    const name = o.name.length > 14 ? o.name.slice(0, 13) + '…' : o.name;
    const PW = ph ? 78 : 0;   // مكان الصورة على يمين الاسم
    const tw = Math.min(330 - PW, ctx.measureText(name).width), bw = tw + 120 + PW, x = (W - bw) / 2, y = 14, h = 72;
    ctx.globalAlpha = o.dead ? 0.6 : 1;
    roundRect(ctx, x, y, bw, h, 36); ctx.fillStyle = 'rgba(20,22,40,.82)'; ctx.fill();
    ctx.lineWidth = 3; ctx.strokeStyle = o.ring || 'rgba(255,255,255,.18)'; ctx.stroke();
    // دائرة الرقم (يسار الاسم مثل لافتات البث)
    ctx.beginPath(); ctx.arc(x + 40, y + h / 2, 26, 0, TAU); ctx.fillStyle = o.dead ? '#555a6b' : '#5b54d6'; ctx.fill();
    ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(255,255,255,.75)'; ctx.stroke();
    ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.font = '900 32px ' + FONT;
    ctx.fillText(o.dead ? '✕' : String(o.num), x + 40, y + h / 2 + 2);
    ctx.font = '800 46px ' + FONT; ctx.textAlign = 'right'; ctx.fillStyle = '#fff';
    if (ph) {
        const cx = x + bw - 40, cy = y + h / 2, r = 30;
        ctx.save(); ctx.beginPath(); ctx.arc(cx, cy, r, 0, TAU); ctx.closePath(); ctx.clip();
        if (o.dead) ctx.filter = 'grayscale(1)';
        ctx.drawImage(ph, cx - r, cy - r, r * 2, r * 2); ctx.restore();
        ctx.beginPath(); ctx.arc(cx, cy, r, 0, TAU); ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(255,255,255,.75)'; ctx.stroke();
    }
    ctx.fillText(name, x + bw - 22 - PW, y + h / 2 + 3, tw);
    if (o.role || o.team) {
        // الدور كامل لو مكشوف، وإلا الفريق بس (المطرود حسب القواعد)
        const R = o.role ? L.ROLE[o.role] : o.team === 'mafia' ? { icon: '🔪', n: 'مافيا', c: '#e2483d' } : { icon: '🏠', n: 'مواطن', c: '#2f7de1' };
        const t = R.icon + ' ' + R.n;
        ctx.font = '800 38px ' + FONT; const rw = ctx.measureText(t).width + 40;
        roundRect(ctx, (W - rw) / 2, y + h + 8, rw, 52, 26); ctx.fillStyle = R.c; ctx.fill();
        ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.fillText(t, W / 2, y + h + 36);
    }
    ctx.globalAlpha = 1;
    tex.needsUpdate = true;
}

function wrapLines(ctx, text, max, maxLines) {
    const words = text.split(/\s+/), lines = []; let cur = '';
    words.forEach((w) => { const t = cur ? cur + ' ' + w : w; if (ctx.measureText(t).width > max && cur) { lines.push(cur); cur = w; } else cur = t; });
    if (cur) lines.push(cur);
    if (lines.length > maxLines) { lines.length = maxLines; lines[maxLines - 1] += '…'; }
    return lines;
}

function makeBubble() {
    const c = document.createElement('canvas'); c.width = 640; c.height = 260;
    const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false, transparent: true }));
    sp.renderOrder = 11; sp.userData = { c, tex, key: '' }; sp.scale.set(4, 4 * 260 / 640, 1);   // كبيرة عشان تنقرا بالبث (الكاميرا بعيدة وثابتة) sp.visible = false;
    return sp;
}
function drawBubble(sp, text) {
    if (sp.userData.key === text) return; sp.userData.key = text;
    const { c, tex } = sp.userData, ctx = c.getContext('2d'), W = c.width, H = c.height;
    ctx.clearRect(0, 0, W, H); ctx.direction = 'rtl'; ctx.font = '700 44px ' + FONT;
    const lines = wrapLines(ctx, text, 560, 3), lh = 54, bh = lines.length * lh + 34;
    const bw = Math.min(620, Math.max.apply(null, lines.map((l) => ctx.measureText(l).width)) + 50), x = (W - bw) / 2, y = H - bh - 26;
    roundRect(ctx, x, y, bw, bh, 28); ctx.fillStyle = '#fffdf6'; ctx.fill();
    ctx.beginPath(); ctx.moveTo(W / 2 - 18, y + bh - 1); ctx.lineTo(W / 2, H - 4); ctx.lineTo(W / 2 + 18, y + bh - 1); ctx.fill();
    ctx.fillStyle = '#1d1b26'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    lines.forEach((l, i) => ctx.fillText(l, W / 2, y + 17 + lh / 2 + i * lh));
    tex.needsUpdate = true;
}

function makeBadge() {
    const c = document.createElement('canvas'); c.width = 128; c.height = 128;
    const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false, transparent: true }));
    sp.renderOrder = 12; sp.userData = { c, tex, key: '' }; sp.scale.set(0.75, 0.75, 1); sp.visible = false;
    return sp;
}
function drawBadge(sp, text, color) {
    const key = text + color; if (sp.userData.key === key) return; sp.userData.key = key;
    const { c, tex } = sp.userData, ctx = c.getContext('2d');
    ctx.clearRect(0, 0, 128, 128);
    ctx.beginPath(); ctx.arc(64, 64, 54, 0, TAU); ctx.fillStyle = color; ctx.fill();
    ctx.lineWidth = 8; ctx.strokeStyle = '#fff'; ctx.stroke();
    ctx.fillStyle = '#fff'; ctx.font = '900 62px ' + FONT; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(text, 64, 70);
    tex.needsUpdate = true;
}

// ---------------------------------------------------------------- الشخصية (نفس تصميم شخصيات «سفينة النجاة» — games/survival-ship/ship3d.js)
const TAG_Y = (2.45 + 0.16 * 0.55) * CHAR_SIZE;   // لافتة الاسم فوق الرأس (2.45 + طول الرقبة NECK × CHAR_K)، وتكبر مع حجم الشخصية
const GEO_HI = {
    head: new THREE.SphereGeometry(0.62, 28, 22),
    ear: new THREE.SphereGeometry(0.13, 12, 10),
    eye: new THREE.SphereGeometry(0.12, 16, 12),
    shine: new THREE.SphereGeometry(0.04, 8, 6),
    brow: new THREE.CapsuleGeometry(0.025, 0.13, 3, 6),
    cheek: new THREE.SphereGeometry(0.09, 10, 8),
    mouth: new THREE.TorusGeometry(0.08, 0.022, 6, 14, Math.PI),
    neck: new THREE.CylinderGeometry(0.13, 0.15, 0.16, 12),
    torso: new THREE.CapsuleGeometry(0.36, 0.42, 6, 16),
    collar: new THREE.TorusGeometry(0.3, 0.06, 8, 20),
    belt: new THREE.CylinderGeometry(0.37, 0.37, 0.09, 18),
    button: new THREE.SphereGeometry(0.07, 10, 8),
    arm: new THREE.CapsuleGeometry(0.1, 0.34, 4, 10),
    hand: new THREE.SphereGeometry(0.12, 12, 10),
    leg: new THREE.CapsuleGeometry(0.13, 0.14, 4, 10),
    shoe: new THREE.SphereGeometry(0.19, 14, 10),
    sole: new THREE.CylinderGeometry(0.19, 0.19, 0.05, 14),
    hairCap: new THREE.SphereGeometry(0.67, 28, 18, 0, TAU, 0, Math.PI * 0.52),
    fringe: new THREE.SphereGeometry(0.2, 12, 10),
    tail: new THREE.CapsuleGeometry(0.16, 0.55, 6, 12),
    clip: new THREE.SphereGeometry(0.09, 10, 8),
    backHair: new THREE.SphereGeometry(0.5, 18, 14),
    cap: new THREE.SphereGeometry(0.475, 32, 16, 0, TAU, 0, 1.3),
    blob: new THREE.SphereGeometry(0.17, 12, 10),
    stool: new THREE.CylinderGeometry(0.3, 0.26, 0.3, 18)
};

// نسخة خفيفة للحلقات البعيدة (أقل تقسيمات) — نفس الأشكال بمثلثات أقل بكثير
const GEO = GEO_HI;   // الافتراضي لباقي المشهد (الكراسي وغيرها)
const GEO_LO = Object.assign({}, GEO_HI, {
    head: new THREE.SphereGeometry(0.62, 12, 9),
    eye: new THREE.SphereGeometry(0.12, 6, 5),
    torso: new THREE.CapsuleGeometry(0.36, 0.42, 3, 8),
    arm: new THREE.CapsuleGeometry(0.1, 0.34, 2, 6),
    hand: new THREE.SphereGeometry(0.12, 6, 5),
    leg: new THREE.CapsuleGeometry(0.13, 0.14, 2, 6),
    shoe: new THREE.SphereGeometry(0.19, 7, 5),
    neck: new THREE.CylinderGeometry(0.13, 0.15, 0.16, 6),
    hairCap: new THREE.SphereGeometry(0.67, 12, 6, 0, TAU, 0, Math.PI * 0.52),
    fringe: new THREE.SphereGeometry(0.2, 6, 5),
    tail: new THREE.CapsuleGeometry(0.16, 0.55, 2, 6),
    clip: new THREE.SphereGeometry(0.09, 5, 4),
    backHair: new THREE.SphereGeometry(0.5, 9, 7),
    cap: new THREE.SphereGeometry(0.475, 12, 6, 0, TAU, 0, 1.3),
    blob: new THREE.SphereGeometry(0.17, 6, 5)
});


// ---------------------------------------------------------------- المسرح
/**
 * opts.onCue(k, data)   مؤثر صوتي لحظي بتوقيت اللقطة (mafia-sfx.js)
 * opts.onAmbience(mode) جو المكان الحالي: 'plaza-night' | 'plaza-day' | 'market' | 'room'
 */
export { buildChar, swayHair };   // لعارض الشخصيات
export function createStage(container, getFrame, opts) {
    opts = opts || {};
    const onCue = opts.onCue || (() => {}), onAmbience = opts.onAmbience || (() => {});
    // خفة: بدون antialias (الصورة تمر على composer فما كان له أثر أصلاً)، دقة أقل شوي، وظلال PCF عادية بدل الناعمة
    const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
    // الرسومات (إعداد gfx): تلقائي = متوازنة وتنزل لحالها لو طاحت الإطارات، ضعيفة = وضع الأداء من البداية،
    // ضعيفة جداً = وضع الأداء بدقة 0.6، متوازنة/قوية = ثابتة (قوية بدقة أعلى)
    const gfx = ['min', 'low', 'mid', 'high'].indexOf(opts.gfx) >= 0 ? opts.gfx : 'auto';
    renderer.setPixelRatio(Math.min(devicePixelRatio || 1, gfx === 'high' ? 2 : 1.25));
    renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const NIGHT_SKY = new THREE.Color('#0d1024'), DAY_SKY = new THREE.Color('#9fd0ff'), DUSK_SKY = new THREE.Color('#3a2440');
    scene.background = NIGHT_SKY.clone();
    scene.fog = new THREE.Fog(NIGHT_SKY.clone(), 26, 70);
    const camera = new THREE.PerspectiveCamera(42, 16 / 9, 0.1, 200);

    // ---------- إضاءة
    const hemi = new THREE.HemisphereLight('#8090ff', '#3a2016', 0.45); scene.add(hemi);
    const sky = new THREE.DirectionalLight('#9fb4ff', 0.5); sky.position.set(-14, 22, -10); sky.castShadow = true;
    sky.shadow.mapSize.set(1024, 1024); Object.assign(sky.shadow.camera, { left: -18, right: 18, top: 18, bottom: -18, near: 1, far: 70 }); sky.shadow.bias = -0.0005;
    scene.add(sky);
    const fireLight = new THREE.PointLight('#ff8a32', 30, 22, 1.6); fireLight.position.set(0, 1.4, 0); scene.add(fireLight);

    // ---------- الأرض والساحة
    const groundTex = canvasTex(1024, 1024, (ctx, W, H) => {
        ctx.fillStyle = '#b39a7c'; ctx.fillRect(0, 0, W, H);   // حجر رملي فاتح (النهار مضيء، والليل يغمّقه الضوء)
        const cx = W / 2, cy = H / 2;
        for (let ring = 0; ring < 14; ring++) {
            const r0 = 40 + ring * 34, r1 = r0 + 34, n = Math.floor(TAU * (r0 + 17) / 40);
            for (let i = 0; i < n; i++) {
                const a0 = (i / n) * TAU, a1 = ((i + 1) / n) * TAU;
                ctx.beginPath(); ctx.arc(cx, cy, r1 - 2, a0 + 0.004, a1 - 0.004); ctx.arc(cx, cy, r0 + 2, a1 - 0.004, a0 + 0.004, true); ctx.closePath();
                const v = (i + ring) % 2 ? 0 : 1, band = ring >= 3 && ring <= 4;
                ctx.fillStyle = band ? (v ? '#b8714a' : '#a9643f') : (v ? '#d8c3a4' : '#c6ae8d');
                ctx.fill();
            }
        }
        const g = ctx.createRadialGradient(cx, cy, 380, cx, cy, 512); g.addColorStop(0, 'rgba(176,150,118,0)'); g.addColorStop(1, 'rgba(176,150,118,1)');
        ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    });
    const plaza = new THREE.Mesh(new THREE.CircleGeometry(16, 96), new THREE.MeshStandardMaterial({ map: groundTex, roughness: 0.95 }));
    plaza.rotation.x = -Math.PI / 2; plaza.receiveShadow = true; scene.add(plaza);
    const sand = new THREE.Mesh(new THREE.PlaneGeometry(200, 200), mat('#b49a78', { roughness: 1 }));
    sand.rotation.x = -Math.PI / 2; sand.position.y = -0.01; sand.receiveShadow = true; scene.add(sand);

    // ---------- الأسوار
    const wallM = mat('#cdb08a', { roughness: 0.95 }), wallTop = mat('#bb9d76');   // طين فاتح
    function wall(x, z, w, h, d, rotY) {
        const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = rotY || 0;
        g.add(mesh(new THREE.BoxGeometry(w, h, d), wallM, 0, h / 2, 0));
        const n = Math.floor(w / 1.1);
        for (let i = 0; i < n; i++) if (i % 2 === 0) g.add(mesh(new THREE.BoxGeometry(0.55, 0.5, d), wallTop, -w / 2 + 0.55 + i * 1.1, h + 0.25, 0));
        scene.add(g); return g;
    }
    for (let i = 0; i < 10; i++) {
        const a = (i / 10) * TAU + 0.3, r = 22 + (i % 3) * 2.5, h = 5 + (i % 4) * 1.6;
        wall(Math.cos(a) * r, Math.sin(a) * r, 8 + (i % 2) * 3, h, 3, -a + Math.PI / 2);
    }
    // ---------- نخيل
    const trunkM = mat('#5a3a24'), leafM = new THREE.MeshStandardMaterial({ color: '#2f6b2a', roughness: 0.8, side: THREE.DoubleSide });
    function palm(x, z, h) {
        const g = new THREE.Group(); g.position.set(x, 0, z);
        for (let i = 0; i < 8; i++) { const seg = mesh(new THREE.CylinderGeometry(0.17 - i * 0.008, 0.2 - i * 0.008, h / 8, 8), trunkM, Math.sin(i * 0.25) * 0.15 * i / 8, h / 16 + i * h / 8, 0); g.add(seg); }
        const leafGeo = new THREE.PlaneGeometry(0.8, 3.2, 1, 6);
        const pos = leafGeo.attributes.position; for (let i = 0; i < pos.count; i++) { const y = pos.getY(i); pos.setZ(i, -Math.pow((y + 1.6) / 3.2, 2) * 1.4); }
        leafGeo.computeVertexNormals(); leafGeo.translate(0, 1.6, 0); leafGeo.rotateX(Math.PI / 2);
        for (let i = 0; i < 9; i++) { const l = new THREE.Mesh(leafGeo, leafM); l.castShadow = true; l.position.set(0.1, h, 0); l.rotation.set(-0.35, (i / 9) * TAU, 0, 'YXZ'); g.add(l); }
        scene.add(g);
    }
    [[-13, -11, 7], [12, -13, 8], [16, 3, 6.5], [-16, 4, 7.5], [-6, -17, 6], [6, -18, 7]].forEach((p) => palm(p[0], p[1], p[2]));   // كلها ورا وعلى الجنب (ما تحجب الكاميرا الثابتة)
    // ---------- فوانيس
    const lanterns = [];
    [[-13, -9], [13, -9], [-15, 3], [15, 3]].forEach(([x, z]) => {
        const g = new THREE.Group(); g.position.set(x, 0, z);
        g.add(mesh(new THREE.CylinderGeometry(0.09, 0.12, 4.2, 8), mat('#2a1d16'), 0, 2.1, 0));
        g.add(mesh(new THREE.ConeGeometry(0.45, 0.45, 4), mat('#151010'), 0, 4.75, 0));
        const glass = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.55, 0.42), new THREE.MeshStandardMaterial({ color: '#ffcf7a', emissive: '#ffae3a', emissiveIntensity: 2 }));
        glass.position.y = 4.3; g.add(glass);
        const pl = new THREE.PointLight('#ffb35c', 10, 12, 1.8); pl.position.y = 4.3; g.add(pl);
        lanterns.push({ pl, glass }); scene.add(g);
    });
    // ---------- القمر والنجوم
    const moon = new THREE.Mesh(new THREE.SphereGeometry(2.4, 32, 24), new THREE.MeshBasicMaterial({ color: '#fff3d6' }));
    moon.position.set(-18, 26, -40); scene.add(moon);
    const glowTex = canvasTex(128, 128, (ctx) => { const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64); g.addColorStop(0, 'rgba(255,240,210,.9)'); g.addColorStop(0.3, 'rgba(255,230,190,.35)'); g.addColorStop(1, 'rgba(255,230,190,0)'); ctx.fillStyle = g; ctx.fillRect(0, 0, 128, 128); });
    const moonGlow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
    moonGlow.scale.set(16, 16, 1); moonGlow.position.copy(moon.position); scene.add(moonGlow);
    const starGeo = new THREE.BufferGeometry(), sp = [];
    for (let i = 0; i < 450; i++) { const a = Math.random() * TAU, e = 0.12 + Math.random() * 1.3, r = 90; sp.push(Math.cos(a) * Math.cos(e) * r, Math.sin(e) * r, Math.sin(a) * Math.cos(e) * r); }
    starGeo.setAttribute('position', new THREE.Float32BufferAttribute(sp, 3));
    const stars = new THREE.Points(starGeo, new THREE.PointsMaterial({ color: '#ffffff', size: 0.35, transparent: true, fog: false }));
    scene.add(stars);

    // ---------- النار
    const fire = new THREE.Group(); scene.add(fire);
    const stoneM = mat('#2d2a2e', { roughness: 1 });
    for (let i = 0; i < 12; i++) { const a = (i / 12) * TAU; const s = mesh(new THREE.DodecahedronGeometry(0.28 + (i % 3) * 0.05), stoneM, Math.cos(a) * 1.05, 0.15, Math.sin(a) * 1.05); s.rotation.set(i, i * 2, i); fire.add(s); }
    const logM = mat('#3b2416');
    for (let i = 0; i < 4; i++) { const l = mesh(new THREE.CylinderGeometry(0.11, 0.13, 1.5, 8), logM, 0, 0.32, 0); l.rotation.set(0.95, (i / 4) * TAU, 0, 'YXZ'); fire.add(l); }
    const flames = [];
    const flameCols = ['#ff5a1a', '#ff9a2a', '#ffd34d', '#fff2b0'];
    flameCols.forEach((c, i) => {
        const f = new THREE.Mesh(new THREE.ConeGeometry(0.62 - i * 0.13, 1.9 - i * 0.3, 14, 1, true), new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: 0.75, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
        f.position.y = 1.0 - i * 0.12; fire.add(f); flames.push(f);
    });
    const fireGlow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: '#ff8a3a', transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
    fireGlow.scale.set(6, 6, 1); fireGlow.position.y = 1.1; fire.add(fireGlow);
    const SPARKS = 50, sparkGeo = new THREE.BufferGeometry(), sparkPos = new Float32Array(SPARKS * 3), sparkSeed = [];
    for (let i = 0; i < SPARKS; i++) sparkSeed.push({ a: Math.random() * TAU, r: Math.random() * 0.5, sp: 0.6 + Math.random(), off: Math.random() });
    sparkGeo.setAttribute('position', new THREE.BufferAttribute(sparkPos, 3));
    const sparks = new THREE.Points(sparkGeo, new THREE.PointsMaterial({ color: '#ffb347', size: 0.09, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
    fire.add(sparks);

    // ---------- غرفة التحقيق (بعيدة عن الساحة، الكاميرا تنتقل لها)
    const ROOM = new THREE.Vector3(80, 0, 0), ORIGIN = new THREE.Vector3(0, 0, 0);
    const room = new THREE.Group(); room.position.copy(ROOM); scene.add(room);
    const roomBox = new THREE.Mesh(new THREE.BoxGeometry(10, 6, 10), new THREE.MeshStandardMaterial({ color: '#2b2a33', roughness: 1, side: THREE.BackSide, map: canvasTex(256, 256, (ctx) => { ctx.fillStyle = '#34323c'; ctx.fillRect(0, 0, 256, 256); ctx.strokeStyle = '#26242c'; ctx.lineWidth = 4; for (let y = 0; y < 256; y += 32) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(256, y); ctx.stroke(); for (let x = (y / 32) % 2 ? 0 : 32; x < 256; x += 64) { ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x, y + 32); ctx.stroke(); } } }) }));
    roomBox.material.map.wrapS = roomBox.material.map.wrapT = THREE.RepeatWrapping; roomBox.material.map.repeat.set(3, 2);
    roomBox.position.y = 3; roomBox.receiveShadow = true; room.add(roomBox);
    const table = new THREE.Group(); room.add(table);
    table.add(mesh(new THREE.BoxGeometry(2.4, 0.12, 1.4), mat('#4a3324'), 0, 1.0, 0));
    [[-1.05, -0.55], [1.05, -0.55], [-1.05, 0.55], [1.05, 0.55]].forEach(([x, z]) => table.add(mesh(new THREE.BoxGeometry(0.1, 1.0, 0.1), mat('#3a281c'), x, 0.5, z)));
    const folder = mesh(new THREE.BoxGeometry(0.5, 0.03, 0.36), mat('#d9b56a'), 0.35, 1.08, 0.1); folder.rotation.y = 0.3; table.add(folder);
    const lampPivot = new THREE.Group(); lampPivot.position.set(0, 6, 0); room.add(lampPivot);
    lampPivot.add(mesh(new THREE.CylinderGeometry(0.015, 0.015, 2.6, 6), mat('#111'), 0, -1.3, 0));
    const shade = mesh(new THREE.ConeGeometry(0.45, 0.4, 20, 1, true), mat('#1d2a22', { side: THREE.DoubleSide }), 0, -2.75, 0); lampPivot.add(shade);
    // لمبة غرفة التحقيق: حمرا وهادية (توهّج خفيف بدل الإشعاع القوي)
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.12, 12, 10), new THREE.MeshBasicMaterial({ color: '#c8382e' })); bulb.position.y = -2.85; lampPivot.add(bulb);
    const spot = new THREE.SpotLight('#ff3b30', 40, 10, 0.62, 0.85, 1.1); spot.position.set(0, -2.8, 0); spot.castShadow = true; spot.shadow.mapSize.set(512, 512);
    const beam = new THREE.Mesh(new THREE.ConeGeometry(2.1, 2.9, 24, 1, true), new THREE.MeshBasicMaterial({ color: '#ff3b30', transparent: true, opacity: 0.012, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
    beam.position.y = -4.3; lampPivot.add(beam);
    const roomFill = new THREE.PointLight('#ffb36b', 6, 12, 1.4); roomFill.position.set(3, 3.5, 3); room.add(roomFill);
    const roomRim = new THREE.PointLight('#5f7bff', 5, 10, 1.4); roomRim.position.set(-3.5, 3, -3.5); room.add(roomRim);
    lampPivot.add(spot); const spotTarget = new THREE.Object3D(); spotTarget.position.set(0, -6, 0); lampPivot.add(spotTarget); spot.target = spotTarget;
    const detective = buildChar({ skin: 1 }, { outfit: 'detective' }); detective.root.position.set(0, 0, 1.35); detective.root.rotation.y = Math.PI; room.add(detective.root);
    const susp = buildChar({}, { outfit: 'shadow' }); susp.root.position.set(0, 0, -1.35); room.add(susp.root);
    [detective, susp].forEach((c) => c.root.add(mesh(GEO.stool, mat('#3a281c'), 0, 0.15, 0)));
    const glass = new THREE.Group();
    glass.add(mesh(new THREE.TorusGeometry(0.13, 0.025, 8, 20), mat('#c9a24a', { metalness: 0.6, roughness: 0.3 })));
    glass.add(mesh(new THREE.CylinderGeometry(0.02, 0.025, 0.28, 8), mat('#3a2416'), 0, -0.27, 0));
    glass.position.set(0, -0.62, 0.05); glass.scale.setScalar(1.3); detective.armR.add(glass);
    const qTag = makeSprite(1.1); room.add(qTag); qTag.position.set(0, 2.55, -1.35);
    // جوال المحقق على الطاولة (يضيء لما توصل النتيجة) وساعة جدار
    const phoneScreen = new THREE.MeshStandardMaterial({ color: '#111', emissive: '#7dd3fc', emissiveIntensity: 0 });
    const phone = new THREE.Group(); phone.position.set(-0.55, 1.075, 0.25); phone.rotation.y = -0.4; table.add(phone);
    phone.add(mesh(new THREE.BoxGeometry(0.16, 0.02, 0.3), mat('#1c1c22'), 0, 0, 0));
    const scr = new THREE.Mesh(new THREE.PlaneGeometry(0.14, 0.27), phoneScreen); scr.rotation.x = -Math.PI / 2; scr.position.y = 0.011; phone.add(scr);
    // ختم النتيجة (نظام القرية): ينزل على الملف ويترك حبر «مافيا» أحمر أو «بريء» أخضر — المفحوص يبقى ظل بدون هوية
    const FOLDER = new THREE.Vector3(0.35, 1.095, 0.1);
    const stamp = new THREE.Group(); stamp.visible = false; table.add(stamp);
    stamp.add(mesh(new RoundedBoxGeometry(0.3, 0.06, 0.2, 2, 0.02), mat('#3a2a1e', { roughness: 0.5 }), 0, 0.05, 0));
    const stampPad = mesh(new RoundedBoxGeometry(0.28, 0.025, 0.18, 2, 0.01), mat('#c62828', { roughness: 0.7 }), 0, 0.012, 0); stamp.add(stampPad);
    stamp.add(mesh(new THREE.CylinderGeometry(0.045, 0.06, 0.24, 12), mat('#6b4a2e', { roughness: 0.6 }), 0, 0.2, 0));
    stamp.add(mesh(new THREE.SphereGeometry(0.085, 16, 12), mat('#6b4a2e', { roughness: 0.6 }), 0, 0.35, 0));
    const inkTex = {};
    function inkFor(res, card) {
        const key = res + (card ? ':card' : '');
        if (inkTex[key]) return inkTex[key];
        const col = res === 'mafia' ? '#d32f2f' : '#2e9d4f', txt = res === 'mafia' ? 'مافيا' : 'بريء';
        inkTex[key] = canvasTex(512, 320, (ctx, W, H) => {
            ctx.clearRect(0, 0, W, H);
            if (card) { ctx.fillStyle = '#f4ead2'; roundRect(ctx, 8, 8, W - 16, H - 16, 28); ctx.fill(); ctx.strokeStyle = 'rgba(80,60,30,.35)'; ctx.lineWidth = 4; ctx.stroke(); }   // ورقة فاتحة: الختم يتقرا بأي لون إضاءة
            ctx.save(); ctx.translate(W / 2, H / 2); ctx.rotate(-0.12); ctx.scale(card ? 0.86 : 1, card ? 0.86 : 1);
            ctx.strokeStyle = col; ctx.fillStyle = col; ctx.lineWidth = 18; roundRect(ctx, -220, -120, 440, 240, 26); ctx.stroke();
            ctx.lineWidth = 6; roundRect(ctx, -196, -96, 392, 192, 18); ctx.stroke();
            ctx.font = '900 118px ' + FONT; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.direction = 'rtl'; ctx.fillText(txt, 0, 8);
            // حبر غير منتظم (مثل الختم الحقيقي): نمسح نقاط عشوائية ثابتة
            ctx.globalCompositeOperation = 'destination-out';
            for (let i = 0; i < 260; i++) { const x = ((i * 97) % 440) - 220, y = ((i * 53) % 240) - 120, r = 2 + (i % 5); ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill(); }
            ctx.restore();
            if (card) {   // الورقة تحت الحبر (destination-out مسح منها نقاط الحبر بس داخل الختم)
                ctx.globalCompositeOperation = 'destination-over'; ctx.fillStyle = '#f4ead2'; roundRect(ctx, 8, 8, W - 16, H - 16, 28); ctx.fill();
            }
        });
        return inkTex[key];
    }
    const ink = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.26), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false }));
    ink.rotation.set(-Math.PI / 2, 0, 0.3); ink.position.set(FOLDER.x, FOLDER.y + 0.004, FOLDER.z); ink.renderOrder = 2; table.add(ink);
    const bigStamp = new THREE.Sprite(new THREE.SpriteMaterial({ transparent: true, depthTest: false, opacity: 0 })); bigStamp.renderOrder = 12; room.add(bigStamp);   // الختم الكبير قدّام الكاميرا (يتقرا بالبث)
    const resGlow = new THREE.PointLight('#2e9d4f', 0, 7, 1.3); resGlow.position.set(0.35, 2.2, 0.6); room.add(resGlow);
    const clock = new THREE.Group(); clock.position.set(-4.95, 3.6, 0); clock.rotation.y = Math.PI / 2; room.add(clock);
    const face = mesh(new THREE.CylinderGeometry(0.45, 0.45, 0.06, 32), mat('#e9e2cf'), 0, 0, 0); face.rotation.x = Math.PI / 2; clock.add(face);
    const handM = mat('#151515'), minH = new THREE.Group(), secH = new THREE.Group(); clock.add(minH); clock.add(secH);
    minH.add(mesh(new THREE.BoxGeometry(0.035, 0.32, 0.02), handM, 0, 0.14, 0.05)); secH.add(mesh(new THREE.BoxGeometry(0.015, 0.38, 0.02), mat('#b91c1c'), 0, 0.16, 0.06));
    (function () { const { c, tex } = qTag.userData, ctx = c.getContext('2d'); ctx.font = '900 130px ' + FONT; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = '#ff4d4d'; ctx.fillText('?', 256, 86); tex.needsUpdate = true; })();

    // ---------- المافيا والطبيب (شخصيات المشاهد)
    // مافيا ثاني وطبيب ثاني لمشهد الهدفين (لو المافيا اختلفوا وهاجموا شخصين)
    function makeMafioso() {
        const m = buildChar({}, { outfit: 'shadow' }); scene.add(m.root); m.root.visible = false;
        standUp(m);
        m.body.add(mesh(new THREE.ConeGeometry(0.78, 1.65, 20, 1, true), mat('#09090d', { side: THREE.DoubleSide, roughness: 1 }), 0, 0.82, 0));   // العباية
        const knife = new THREE.Group();
        knife.add(mesh(new THREE.BoxGeometry(0.05, 0.42, 0.11), mat('#d7dde6', { metalness: 0.9, roughness: 0.2 }), 0, -0.3, 0));
        knife.add(mesh(new THREE.BoxGeometry(0.07, 0.18, 0.07), mat('#2a1a10'), 0, 0, 0));
        knife.position.set(0, -0.56, 0); knife.scale.setScalar(1.3); m.armR.add(knife);
        return m;
    }
    const mafioso = makeMafioso(), mafioso2 = makeMafioso();
    const evilLight = new THREE.PointLight('#ff2a2a', 0, 7, 1.3); scene.add(evilLight);
    const doctor = buildChar({ skin: 2 }, { outfit: 'doctor' }); scene.add(doctor.root); doctor.root.visible = false; standUp(doctor);
    const doctor2 = buildChar({ skin: 0 }, { outfit: 'doctor' }); scene.add(doctor2.root); doctor2.root.visible = false; standUp(doctor2);

    // ---------------------------------------------------------------- العيادة (الطبيب يحمي لاعب ما انهاجم)
    const CLINIC = new THREE.Vector3(-80, 0, 0);
    const clinic = new THREE.Group(); clinic.position.copy(CLINIC); scene.add(clinic); clinic.visible = false;
    const clinicBox = new THREE.Mesh(new THREE.BoxGeometry(10, 5.5, 10), new THREE.MeshStandardMaterial({ color: '#cfe7e4', roughness: 1, side: THREE.BackSide, map: canvasTex(256, 256, (ctx) => { ctx.fillStyle = '#d8ecea'; ctx.fillRect(0, 0, 256, 256); ctx.fillStyle = '#9fcfca'; ctx.fillRect(0, 150, 256, 106); ctx.fillStyle = '#7fbab4'; ctx.fillRect(0, 146, 256, 8); }) }));
    clinicBox.position.y = 2.75; clinicBox.receiveShadow = true; clinic.add(clinicBox);
    const tiles = mesh(new THREE.PlaneGeometry(9.9, 9.9), new THREE.MeshStandardMaterial({ color: '#e9f1f0', roughness: 0.6, map: canvasTex(256, 256, (ctx) => { ctx.fillStyle = '#eef5f4'; ctx.fillRect(0, 0, 256, 256); ctx.strokeStyle = '#c7d9d7'; ctx.lineWidth = 3; for (let i = 0; i <= 256; i += 32) { ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i, 256); ctx.stroke(); ctx.beginPath(); ctx.moveTo(0, i); ctx.lineTo(256, i); ctx.stroke(); } }) }), 0, 0.01, 0);
    tiles.rotation.x = -Math.PI / 2; tiles.material.map.wrapS = tiles.material.map.wrapT = THREE.RepeatWrapping; tiles.material.map.repeat.set(3, 3); clinic.add(tiles);
    // السرير
    const bed = new THREE.Group(); bed.position.set(0, 0, -0.6); clinic.add(bed);
    bed.add(mesh(new THREE.BoxGeometry(1.5, 0.12, 3.0), mat('#9aa7b0', { metalness: 0.5, roughness: 0.4 }), 0, 0.75, 0));
    bed.add(mesh(new THREE.BoxGeometry(1.4, 0.22, 2.9), mat('#ffffff'), 0, 0.92, 0));
    bed.add(mesh(new THREE.BoxGeometry(1.42, 0.1, 1.9), mat('#5fb3a8'), 0, 1.32, 0.55));   // البطانية فوق المريض
    bed.add(mesh(new THREE.BoxGeometry(0.9, 0.18, 0.45), mat('#f4f6f8'), 0, 1.1, -1.2));    // المخدة
    bed.add(mesh(new THREE.BoxGeometry(1.5, 0.9, 0.08), mat('#8d9aa3', { metalness: 0.5 }), 0, 1.1, -1.5));
    [[-0.65, -1.35], [0.65, -1.35], [-0.65, 1.35], [0.65, 1.35]].forEach(([x, z]) => bed.add(mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.75, 8), mat('#8d9aa3', { metalness: 0.6 }), x, 0.37, z)));
    // المريض (مجهول: رمادي بدون اسم)
    const patient = buildChar({ skin: 2, hair: 0, hairC: 0, shirt: 0, pants: 0 }, {}); bed.add(patient.root);
    patient.root.position.set(0, 1.05, 0.1); patient.root.rotation.set(-Math.PI / 2, 0, 0);
    // جهاز نبض القلب + مغذي + خزانة بصليب أحمر
    const monitor = new THREE.Group(); monitor.position.set(1.4, 0, -1.6); clinic.add(monitor);
    monitor.add(mesh(new THREE.CylinderGeometry(0.05, 0.05, 1.6, 8), mat('#6b7780', { metalness: 0.6 }), 0, 0.8, 0));
    monitor.add(mesh(new THREE.BoxGeometry(0.85, 0.6, 0.12), mat('#20262b'), 0, 1.85, 0));
    const ecgCanvas = document.createElement('canvas'); ecgCanvas.width = 256; ecgCanvas.height = 160;
    const ecgTex = new THREE.CanvasTexture(ecgCanvas); ecgTex.colorSpace = THREE.SRGBColorSpace;
    const ecgScreen = new THREE.Mesh(new THREE.PlaneGeometry(0.72, 0.46), new THREE.MeshBasicMaterial({ map: ecgTex })); ecgScreen.position.set(0, 1.85, 0.07); monitor.add(ecgScreen);
    monitor.rotation.y = -0.6;
    function drawEcg(u, strong) {
        const c = ecgCanvas.getContext('2d'); c.fillStyle = '#04120c'; c.fillRect(0, 0, 256, 160);
        c.strokeStyle = strong ? '#5dff9a' : '#2fb36a'; c.lineWidth = 4; c.beginPath();
        for (let x = 0; x <= 256; x += 2) { const ph = ((x + u / 6) % 128) / 128, beat = ph > 0.45 && ph < 0.55 ? Math.sin((ph - 0.45) / 0.1 * Math.PI * 2) * (strong ? 60 : 30) : 0; const y = 80 - beat; x ? c.lineTo(x, y) : c.moveTo(x, y); }
        c.stroke(); c.fillStyle = strong ? '#5dff9a' : '#2fb36a'; c.font = 'bold 28px sans-serif'; c.fillText(strong ? '♥ 82' : '♥ 41', 150, 40); ecgTex.needsUpdate = true;
    }
    const iv = new THREE.Group(); iv.position.set(-1.3, 0, -1.4); clinic.add(iv);
    iv.add(mesh(new THREE.CylinderGeometry(0.03, 0.03, 2.2, 8), mat('#9aa7b0', { metalness: 0.6 }), 0, 1.1, 0));
    iv.add(mesh(new THREE.BoxGeometry(0.22, 0.32, 0.08), mat('#cfeaff', { transparent: true, opacity: 0.8 }), 0.12, 2.05, 0));
    const cabinet = mesh(new THREE.BoxGeometry(1.4, 2.0, 0.6), mat('#f2f5f6'), -3.2, 1.0, -4.4); clinic.add(cabinet);
    cabinet.add(mesh(new THREE.BoxGeometry(0.5, 0.14, 0.02), mat('#e2483d'), 0, 0.5, 0.31)); cabinet.add(mesh(new THREE.BoxGeometry(0.14, 0.5, 0.02), mat('#e2483d'), 0, 0.5, 0.31));
    const clinicLight = new THREE.PointLight('#fff6e8', 14, 14, 1.3); clinicLight.position.set(0.5, 4.6, 1.5); clinic.add(clinicLight);
    const clinicFill = new THREE.PointLight('#a8fff0', 5, 10, 1.4); clinicFill.position.set(-3, 3, 3); clinic.add(clinicFill);
    clinic.add(mesh(new THREE.BoxGeometry(2.4, 0.08, 0.5), new THREE.MeshBasicMaterial({ color: '#ffffff' }), 0.5, 5.45, 1.5));   // لمبة السقف
    const bag = new THREE.Group(); bag.add(mesh(new THREE.BoxGeometry(0.42, 0.3, 0.2), mat('#b22a2a')));
    bag.add(mesh(new THREE.BoxGeometry(0.2, 0.06, 0.205), mat('#ffffff'))); bag.add(mesh(new THREE.BoxGeometry(0.06, 0.2, 0.205), mat('#ffffff')));
    bag.position.set(0, -0.7, 0.05); bag.scale.setScalar(1.3); doctor.armL.add(bag);
    const healLight = new THREE.PointLight('#5dff9a', 0, 6, 1.5); scene.add(healLight);
    const HEAL = 60, healGeo = new THREE.BufferGeometry(), healPos = new Float32Array(HEAL * 3);
    healGeo.setAttribute('position', new THREE.BufferAttribute(healPos, 3));
    const healPts = new THREE.Points(healGeo, new THREE.PointsMaterial({ color: '#7dffb0', size: 0.16, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
    scene.add(healPts); healPts.visible = false;
    const healRing = new THREE.Mesh(new THREE.RingGeometry(0.6, 0.8, 40), new THREE.MeshBasicMaterial({ color: '#6dffa6', transparent: true, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, depthWrite: false }));
    healRing.rotation.x = -Math.PI / 2; scene.add(healRing); healRing.visible = false;

    // ---------- السوق الشعبي بالليل (لقطة هجوم المافيا والإنقاذ — بعيد عن الساحة)
    // الشارع على محور x (الضحية تمشي من -x إلى +x)، والزقاق المظلم اللي يطلع منه المافيا عند x=-4 بالجهة السالبة من z
    const MARKET = new THREE.Vector3(-80, 0, 0);
    const market = new THREE.Group(); market.position.copy(MARKET); scene.add(market);
    const cobble = canvasTex(256, 256, (ctx) => {
        ctx.fillStyle = '#3a2c26'; ctx.fillRect(0, 0, 256, 256);
        for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
            const ox = (y % 2) * 16, v = 70 + ((x * 7 + y * 13) % 5) * 9;
            ctx.fillStyle = 'rgb(' + v + ',' + (v * 0.78 | 0) + ',' + (v * 0.66 | 0) + ')';
            roundRect(ctx, x * 32 + ox + 2, y * 32 + 2, 28, 28, 7); ctx.fill();
        }
    });
    cobble.wrapS = cobble.wrapT = THREE.RepeatWrapping; cobble.repeat.set(12, 5);
    const street = new THREE.Mesh(new THREE.PlaneGeometry(44, 22), new THREE.MeshStandardMaterial({ map: cobble, roughness: 0.9 }));
    street.rotation.x = -Math.PI / 2; street.receiveShadow = true; market.add(street);
    const awningTex = (a, b) => canvasTex(128, 64, (ctx) => { for (let i = 0; i < 8; i++) { ctx.fillStyle = i % 2 ? a : b; ctx.fillRect(i * 16, 0, 16, 64); } ctx.fillStyle = 'rgba(0,0,0,.25)'; for (let i = 0; i < 8; i++) { ctx.beginPath(); ctx.arc(i * 16 + 8, 64, 8, Math.PI, 0); ctx.fill(); } });
    const awnings = [['#b3261e', '#f2e3c4'], ['#1f6f6b', '#f2e3c4'], ['#d98b1f', '#5a2a14'], ['#6b2a7a', '#f2e3c4'], ['#2f5aa8', '#f2c94c']].map((p) => awningTex(p[0], p[1]));
    const wallCols = ['#8a5a3c', '#7a4e34', '#9a6a46', '#6e4630'];
    const goodsCols = ['#e8a33a', '#c0392b', '#7cb342', '#f4d03f', '#d35400', '#8e44ad'];
    const darkM = mat('#0d0a0a', { roughness: 1 });
    // دكاكين على الجهتين، مع فجوة بالجهة السالبة عند x=-4 (الزقاق)
    for (const side of [-1, 1]) {
        for (let i = 0, x = -18; x <= 18; x += 4, i++) {
            if (side === -1 && x === -6) continue;           // الزقاق
            const h = 4 + ((i * 3 + (side > 0 ? 1 : 0)) % 3) * 1.2, w = 3.8, z = side * 5;
            const b = mesh(new THREE.BoxGeometry(w, h, 3), mat(wallCols[(i + (side > 0 ? 2 : 0)) % 4], { roughness: 0.95 }), x, h / 2, z + side * 1.5); market.add(b);
            // باب/مدخل مظلم بقوس
            const door = mesh(new THREE.PlaneGeometry(1.3, 2.1), darkM, x - 0.8, 1.05, z - side * 0.01); door.rotation.y = side > 0 ? Math.PI : 0; market.add(door);
            // مظلّة مخططة
            const aw = new THREE.Mesh(new THREE.PlaneGeometry(w - 0.2, 1.6), new THREE.MeshStandardMaterial({ map: awnings[(i + (side > 0 ? 3 : 0)) % awnings.length], side: THREE.DoubleSide, roughness: 0.9 }));
            aw.position.set(x, 2.75, z - side * 0.75); aw.rotation.x = -Math.PI / 2 + side * 0.45; aw.castShadow = true; market.add(aw);
            // بسطة وبضاعة
            market.add(mesh(new THREE.BoxGeometry(2.2, 0.9, 0.9), mat('#5a3a22'), x + 0.6, 0.45, z - side * 0.6));
            for (let g = 0; g < 6; g++) market.add(mesh(new THREE.SphereGeometry(0.13, 8, 6), mat(goodsCols[(g + i) % goodsCols.length]), x - 0.2 + (g % 3) * 0.4 + 0.4, 0.98, z - side * 0.6 + (g < 3 ? -0.18 : 0.18)));
            if (i % 2) market.add(mesh(new THREE.CylinderGeometry(0.22, 0.3, 0.6, 10), mat('#a0522d'), x - 1.4, 0.3, z - side * 0.9));
        }
    }
    // الزقاق: جدران ضيقة وجدار خلفي، بدون إضاءة
    market.add(mesh(new THREE.BoxGeometry(0.4, 5, 7), mat('#3a261c'), -7.6, 2.5, -8.5));
    market.add(mesh(new THREE.BoxGeometry(0.4, 5, 7), mat('#3a261c'), -4.4, 2.5, -8.5));
    market.add(mesh(new THREE.BoxGeometry(3.6, 5, 0.4), mat('#24170f'), -6, 2.5, -12));
    // أسلاك إضاءة فوق الشارع
    const bulbM = new THREE.MeshStandardMaterial({ color: '#ffd27a', emissive: '#ffb347', emissiveIntensity: 2.5 });
    for (let x = -16; x <= 16; x += 4) {
        for (let j = 0; j < 7; j++) { const zz = -3.4 + j * (6.8 / 6), sag = Math.sin((j / 6) * Math.PI) * 0.5; const bl = new THREE.Mesh(new THREE.SphereGeometry(0.07, 8, 6), bulbM); bl.position.set(x + 1, 4.2 - sag, zz); market.add(bl); }
    }
    [-12, -2, 6, 14].forEach((x) => { const pl = new THREE.PointLight('#ffb35c', 14, 11, 1.6); pl.position.set(x, 3.6, 0.3); market.add(pl); });
    const marketMoon = new THREE.PointLight('#6f86ff', 6, 30, 1.2); marketMoon.position.set(4, 9, 6); market.add(marketMoon);
    // فوانيس معلّقة على الدكاكين
    [[-10, 3.4], [2, 3.4], [10, -3.4], [-14, -3.4]].forEach(([x, z]) => { const l = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.4, 0.28), bulbM); l.position.set(x, 3.1, z); market.add(l); });
    // ضوء القمر على السوق بظلال حقيقية (الشمس/القمر العام ظلاله للساحة بس)
    const marketKey = new THREE.SpotLight('#9fb2ff', 70, 40, 0.55, 0.6, 1.1);
    marketKey.position.set(6, 16, 9); marketKey.castShadow = true; marketKey.shadow.mapSize.set(512, 512); marketKey.shadow.bias = -0.0004;
    market.add(marketKey); market.add(marketKey.target); marketKey.target.position.set(-2, 0, 0);
    // غبار وفراشات ليل تسبح بضوء الفوانيس
    const MOTES = 80, moteGeo = new THREE.BufferGeometry(), motePos = new Float32Array(MOTES * 3), moteSeed = [];
    for (let i = 0; i < MOTES; i++) moteSeed.push({ x: (Math.random() - 0.5) * 30, y: 0.4 + Math.random() * 4, z: (Math.random() - 0.5) * 8, s: 0.2 + Math.random() * 0.6, o: Math.random() * 10 });
    moteGeo.setAttribute('position', new THREE.BufferAttribute(motePos, 3));
    const motes = new THREE.Points(moteGeo, new THREE.PointsMaterial({ color: '#ffd9a0', size: 0.05, transparent: true, opacity: 0.7, blending: THREE.AdditiveBlending, depthWrite: false }));
    market.add(motes);
    // غبار الطيحة على الحجر
    const DUST = 50, dustGeo = new THREE.BufferGeometry(), dustPos = new Float32Array(DUST * 3), dustSeed = [];
    for (let i = 0; i < DUST; i++) { const a = Math.random() * TAU; dustSeed.push({ dx: Math.cos(a) * (0.6 + Math.random()), dz: Math.sin(a) * (0.4 + Math.random() * 0.6), dy: 0.3 + Math.random() * 0.6 }); }
    dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPos, 3));
    const dust = new THREE.Points(dustGeo, new THREE.PointsMaterial({ color: '#8a7766', size: 0.12, transparent: true, opacity: 0, depthWrite: false }));
    market.add(dust);
    // الضحية بالسوق: نسخة واقفة من شخصية اللاعب (بدون اسم) — خانتين لو الهدف شخصين
    const walkers = [null, null], walkerKeys = ['', ''];
    function marketWalker(look, i) {
        i = i || 0;
        const key = JSON.stringify(look || {});
        if (walkers[i] && walkerKeys[i] === key) return walkers[i];
        if (walkers[i]) market.remove(walkers[i].wrap);
        const w = buildChar(look); w.sit(false); walkerKeys[i] = key; walkers[i] = w;
        w.wrap = new THREE.Group(); w.wrap.add(w.root); market.add(w.wrap);
        w.root.userData.base = w.mats.map((m) => m.color.clone());
        return w;
    }
    function walkPose(c, t, amp) {
        const w = Math.sin(t);
        c.legs[0].hip.rotation.x = w * amp; c.legs[1].hip.rotation.x = -w * amp;
        c.legs[0].knee.rotation.x = Math.max(0, -w) * amp; c.legs[1].knee.rotation.x = Math.max(0, w) * amp;
        c.armL.rotation.set(-w * amp * 0.8, 0, -0.2); c.armR.rotation.set(w * amp * 0.8, 0, 0.2);
        swayHair(c, performance.now() / 1000, amp * 1.5);   // الشعر واللبس يتحركون مع المشي
    }
    function standPose(c) { c.legs.forEach((l) => { l.hip.rotation.x = 0; l.knee.rotation.x = 0; }); swayHair(c, performance.now() / 1000, 0); }
    const mw = (x, y, z) => new THREE.Vector3(MARKET.x + x, MARKET.y + y, MARKET.z + z);   // من إحداثيات السوق للعالم

    // ---------- توقيتات مشهد الهجوم (ms من بداية اللقطة — مدتها SHOT.attack=10000 بالخادم)
    // 0 تأسيس: الضحية تمشي بالسوق · 3200 الزقاق: عيون حمرا · 4400 المافيا يلحقه · 6000 يحس فيه ويلتفت
    // · 6650 الطعنة · 7300–7900 يطيح · 8200 المافيا يهرب للزقاق
    const ATK = { walkEnd: 6000, eyes: 3200, out: 4000, follow: 4700, close: 6200, raise: 6000, strike: 6650, buckle: 6750, fall: 7300, down: 7900, flee: 8200, gone: 9800 };
    const WALK_FROM = -12, STOP_X = 0, STREET_Z = 0.6;
    const PAIR_DZ = 1.25, PAIR_DU = 320;   // الهدف الثاني: حارة ورا الأول بـ1.25م ومتأخر عنه 0.32ث
    const walkX = (u) => lerp(WALK_FROM, STOP_X, 1 - Math.pow(1 - span(u, 0, ATK.walkEnd), 1.6));   // يبطّي بآخر خطوات
    const walkPhase = (u) => (walkX(u) - WALK_FROM) * 2.4;   // الخطوة على المسافة: بدون انزلاق رجول
    // مؤثرات كل لقطة: خطوات الضحية محسوبة من نفس دورة المشي
    const CUES = (() => {
        const atk = [{ t: 0, k: 'whoosh', g: 0.6 }];
        let prev = 0;
        for (let u = 10; u <= ATK.walkEnd; u += 10) { const ph = Math.floor(walkPhase(u) / Math.PI); if (ph > prev) { prev = ph; atk.push({ t: u, k: 'step', g: 0.55, pan: 0.15 }); } }
        atk.push({ t: ATK.eyes, k: 'whoosh', g: 0.5 }, { t: ATK.eyes + 150, k: 'eyes' }, { t: ATK.eyes + 100, k: 'drone', dur: ATK.strike - ATK.eyes });
        for (let t = ATK.eyes + 500, gap = 950; t < ATK.strike - 150; t += gap, gap = Math.max(420, gap * 0.86)) atk.push({ t, k: 'heart', g: 0.5 + (t - ATK.eyes) / 7000 });
        for (let t = ATK.follow; t < ATK.close; t += 620) atk.push({ t, k: 'step', g: 0.12, pan: -0.4 });
        atk.push({ t: ATK.raise + 60, k: 'shing' }, { t: ATK.strike, k: 'stab' }, { t: ATK.strike + 20, k: 'stinger' }, { t: ATK.down - 40, k: 'thud' });
        for (let t = ATK.flee + 100, i = 0; t < ATK.gone; t += 230, i++) atk.push({ t, k: 'step', g: Math.max(0.05, 0.45 - i * 0.06), pan: -0.5 });
        // الإنقاذ: ركض الطبيب، تزحلق على الركب، علاج ونبض يرجع يقوى، يقوم
        const save = [{ t: 0, k: 'whoosh', g: 0.6 }];
        for (let t = 80; t < 2000; t += 200) save.push({ t, k: 'step', g: 0.45, pan: 0.3 });
        save.push({ t: 2050, k: 'step', g: 0.9 }, { t: 2300, k: 'heal' });
        [2700, 3300, 3800, 4250].forEach((t, i) => save.push({ t, k: 'heart', g: 0.3 + i * 0.17 }));
        save.push({ t: 4600, k: 'rise' });
        // التحقيق: ساعة تتكتك، تقليب ملف، ضربة الطاولة، الجوال يهتز بالنتيجة
        const inspect = [{ t: 0, k: 'whoosh', g: 0.6 }];
        for (let t = 500; t < 6500; t += 1000) inspect.push({ t, k: 'tick', g: 0.5 });
        inspect.push({ t: 1550, k: 'paper' }, { t: 3250, k: 'slam' }, { t: 5300, k: 'buzz' });
        // الليلة الهادية: عيون بالظلام، نبض، وانسحاب
        const quiet = [{ t: 0, k: 'whoosh', g: 0.5 }, { t: 300, k: 'eyes' }, { t: 1300, k: 'heart', g: 0.4 }, { t: 2100, k: 'heart', g: 0.45 }, { t: 2600, k: 'whoosh', g: 0.4 }, { t: 2900, k: 'heart', g: 0.35 }, { t: 3900, k: 'owl' }];
        for (let t = 4250; t < 5000; t += 260) quiet.push({ t, k: 'step', g: 0.12, pan: -0.3 });
        // العلاج: خطوات الطبيب، ووقت العلاج نبض يقوى
        const heal = [{ t: 0, k: 'whoosh', g: 0.5 }];
        for (let t = 100; t < 1900; t += 260) heal.push({ t, k: 'step', g: 0.35, pan: 0.2 });
        heal.push({ t: 2100, k: 'heal' }, { t: 2700, k: 'heart', g: 0.35 }, { t: 3400, k: 'heart', g: 0.5 }, { t: 4300, k: 'rise' });
        return {
            heal, noheal: [{ t: 0, k: 'whoosh', g: 0.4 }, { t: 600, k: 'owl' }],
            attack: atk, save, inspect, quiet, intro: [{ t: 0, k: 'whoosh', g: 0.8 }, { t: 900, k: 'owl' }],
            result: [{ t: 300, k: 'bell' }], resultVictim: [{ t: 1700, k: 'mourn' }]
        };
    })();
    /** يطلق مؤثرات اللقطة اللي وقتها بين آخر فريم والحين. الدخول بنص اللقطة (تحديث صفحة) ما يعيد اللي فات. */
    // كل قائمة أصوات (key) لها تتبّعها لحالها — قبل كان تتبّع واحد، فقائمتين بنفس الفريم (لقطة التحقيق + الختم)
    // يصفّرون بعض وما يطلع صوتهم. أول ما تبدأ قائمة متأخرة (بعد 400ms، مثل رجوع الصفحة) ما نشغّل اللي فات
    const cueSeen = new Map();
    function runCues(key, u, list) {
        let from = cueSeen.has(key) ? cueSeen.get(key) : (u > 400 ? u : -1);
        if (u < from) from = -1;   // اللقطة رجعت من أولها
        for (let i = 0; i < list.length; i++) if (list[i].t > from && list[i].t <= u) onCue(list[i].k, list[i]);
        cueSeen.delete(key); cueSeen.set(key, u);
        if (cueSeen.size > 40) cueSeen.delete(cueSeen.keys().next().value);   // نخلي آخر 40 قائمة بس
    }

    // ---------- القفص (حكم الطرد)
    const cage = new THREE.Group(); scene.add(cage); cage.visible = false;
    const barM = mat('#6c6f78', { metalness: 0.8, roughness: 0.35 });
    for (let i = 0; i < 14; i++) { const a = (i / 14) * TAU; cage.add(mesh(new THREE.CylinderGeometry(0.035, 0.035, 2.6, 6), barM, Math.cos(a) * 0.95, 1.3, Math.sin(a) * 0.95)); }
    cage.add(mesh(new THREE.CylinderGeometry(1.05, 1.05, 0.1, 28), barM, 0, 2.62, 0));
    const cageRing = mesh(new THREE.TorusGeometry(0.95, 0.05, 8, 30), barM, 0, 0.05, 0); cageRing.rotation.x = Math.PI / 2; cage.add(cageRing);
    cage.add(mesh(new THREE.TorusGeometry(0.2, 0.04, 8, 16), barM, 0, 2.85, 0));
    const verdictSpot = new THREE.SpotLight('#fff2cc', 0, 18, 0.32, 0.5, 1.2); verdictSpot.castShadow = true; scene.add(verdictSpot); scene.add(verdictSpot.target);
    // شعاع الكشاف المرئي، وسلسلة القفص للسماء
    const spotBeam = new THREE.Mesh(new THREE.ConeGeometry(2.6, 12, 32, 1, true), new THREE.MeshBasicMaterial({ color: '#fff2cc', transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
    scene.add(spotBeam);
    const chain = mesh(new THREE.CylinderGeometry(0.05, 0.05, 30, 6), barM, 0, 17.9, 0); cage.add(chain);
    // حلقة غبار وقت ارتطام القفص بالأرض
    const RING = 70, ringGeo = new THREE.BufferGeometry(), ringPos = new Float32Array(RING * 3), ringSeed = [];
    for (let i = 0; i < RING; i++) ringSeed.push({ a: (i / RING) * TAU + Math.random() * 0.1, s: 1.4 + Math.random() * 1.4, y: 0.2 + Math.random() * 0.5 });
    ringGeo.setAttribute('position', new THREE.BufferAttribute(ringPos, 3));
    const dustRing = new THREE.Points(ringGeo, new THREE.PointsMaterial({ color: '#b49a84', size: 0.16, transparent: true, opacity: 0, depthWrite: false }));
    scene.add(dustRing);

    // ---------- احتفال
    const CONF = 160, confGeo = new THREE.BufferGeometry(), confPos = new Float32Array(CONF * 3), confCol = new Float32Array(CONF * 3), confSeed = [];
    const confPal = ['#ffd34d', '#ff5a7a', '#4dc3ff', '#7dff9a', '#c18cff'].map((c) => new THREE.Color(c));
    for (let i = 0; i < CONF; i++) { confSeed.push({ x: (Math.random() - 0.5) * 16, z: (Math.random() - 0.5) * 16, sp: 1 + Math.random() * 1.5, off: Math.random() * 10, w: Math.random() * TAU }); const c = confPal[i % confPal.length]; confCol.set([c.r, c.g, c.b], i * 3); }
    confGeo.setAttribute('position', new THREE.BufferAttribute(confPos, 3)); confGeo.setAttribute('color', new THREE.BufferAttribute(confCol, 3));
    const confetti = new THREE.Points(confGeo, new THREE.PointsMaterial({ size: 0.18, vertexColors: true })); confetti.visible = false; scene.add(confetti);
    // ألعاب نارية: 6 انفجارات، كل واحد 60 شرارة (مواقعها وتوقيتها ثابتة من رقم الانفجار)
    const FW = 6, FWN = 60, fwGeo = new THREE.BufferGeometry(), fwPos = new Float32Array(FW * FWN * 3), fwCol = new Float32Array(FW * FWN * 3), fwDir = [];
    for (let i = 0; i < FW * FWN; i++) { const th = Math.random() * TAU, ph = Math.acos(2 * Math.random() - 1), sp = 0.7 + Math.random() * 0.3; fwDir.push([Math.sin(ph) * Math.cos(th) * sp, Math.cos(ph) * sp, Math.sin(ph) * Math.sin(th) * sp]); }
    fwGeo.setAttribute('position', new THREE.BufferAttribute(fwPos, 3)); fwGeo.setAttribute('color', new THREE.BufferAttribute(fwCol, 3));
    const fireworks = new THREE.Points(fwGeo, new THREE.PointsMaterial({ size: 0.6, vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
    fireworks.visible = false; fireworks.frustumCulled = false; scene.add(fireworks);
    const FW_PERIOD = 1300, fwLast = new Array(FW).fill(1e9);   // انفجار كل 1.3ث بالتناوب على الستة
    // الشمس للشروق (تطلع من ورا السور الشرقي)
    const sun = new THREE.Mesh(new THREE.SphereGeometry(3, 24, 16), new THREE.MeshBasicMaterial({ color: '#ffd38a', fog: false }));
    const sunGlow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: '#ffb347', transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
    sunGlow.scale.set(30, 30, 1); scene.add(sun); scene.add(sunGlow); sun.visible = sunGlow.visible = false;

    // ---------------------------------------------------------------- اللاعبين
    const chars = new Map();   // id -> {c, stool, tag, bubble, badge, seat, angle, lookKey}
    // الجلسة: مدرّج خشب بدورين على شكل نصف دائرة ورا النار، ووجيه الكل للنار والكاميرا.
    // الدور الأول على الأرض، والثاني مرفوع فوق منصّة خشب. كل اللاعبين (لين 200) يجلسون على الدورين:
    // المسافة بين اللاعبين 2.6م للأعداد الصغيرة، وتضيق شوي مع الكثرة، والقوس يلف أكثر، ولو ما كفى يكبر نصف القطر.
    // أول 25 بأسمائهم وشخصيات كاملة، والباقي شخصيات أخف بدون أسماء
    const INNER = 25, FRONT_MAX = 12;
    const ROW1_R = 5.8, ROW2_R = 8.6, ROW2_Y = 0.9, SEAT_H = 0.3;
    const SEAT_GAP = 2.6, MIN_GAP = 0.9, ROW_GAP = 2.6, R1_CAP = 9, R2_CAP = 12.5;
    function rowCounts(n) { if (n <= FRONT_MAX) return [n, 0]; const f = Math.ceil(n * 0.44); return [f, n - f]; }
    // قوس صف واحد: {r, span} — يبدأ بمسافة SEAT_GAP، ولو تعدّى rCap تضيق المسافة لين MIN_GAP، بعدها يلف القوس لين 1.5π، وآخر شي يكبر نصف القطر
    function rowArc(cnt, rMin, rCap, step) {
        if (cnt <= 1) return { r: rMin, span: 0 };
        const L = (cnt - 1) * SEAT_GAP, span0 = Math.min(Math.PI * 1.02, (cnt - 1) * step);
        if (L / span0 <= rCap) return { r: Math.max(rMin, L / span0), span: span0 };
        const span = Math.PI * 1.02, Lmin = (cnt - 1) * MIN_GAP;
        if (Lmin / span <= rCap) return { r: Math.max(rMin, rCap), span: Math.min(span, (cnt - 1) * SEAT_GAP / Math.max(rMin, rCap)) };
        const wide = Math.min(Math.PI * 1.5, Lmin / rCap);
        return { r: Math.max(rMin, rCap, Lmin / wide), span: wide };
    }
    function rowLayout(n) {
        const [f, b] = rowCounts(n), A = rowArc(f, 4.4, R1_CAP, 0.46);
        const B = b ? rowArc(b, A.r + ROW_GAP, Math.max(R2_CAP, A.r + ROW_GAP), 0.34) : null;
        return { f, b, A, B };
    }
    function seatPos(i, n) {
        const { f, A, B } = rowLayout(n), back = i >= f, j = back ? i - f : i, cnt = back ? n - f : f, R = back ? B : A;
        const a = -Math.PI / 2 + (cnt > 1 ? (j / (cnt - 1) - 0.5) * R.span : 0);   // وسط القوس ورا النار (z سالب)
        return { x: Math.cos(a) * R.r, y: back ? ROW2_Y : 0, z: Math.sin(a) * R.r, a, r: R.r, inner: i < INNER };
    }
    let outerR = 0;   // نصف قطر الصف الورّاني (الكاميرات العامة ترجع لورا وتطلع فوق لما يكبر المدرّج)
    // المدرّج الخشب: دكّة قوس لكل دور + منصّة مرفوعة للدور الثاني (تنبني من جديد لما يتغيّر العدد)
    const woodM = new THREE.MeshStandardMaterial({ color: '#8a5a32', roughness: 0.85 });
    const woodDarkM = new THREE.MeshStandardMaterial({ color: '#5a3a20', roughness: 0.9 });
    const deckM = new THREE.MeshStandardMaterial({ color: '#a8743f', roughness: 0.88 });
    let stands = null, standsKey = '';
    // قطعة قوس مرفوعة: من نصف قطر r0 لين r1، من ارتفاع y0 بسماكة h
    function arcPiece(r0, r1, span, y0, h, m) {
        const sh = new THREE.Shape(), t0 = Math.PI / 2 - span / 2, t1 = Math.PI / 2 + span / 2;   // بعد rotateX: الزاوية θ تصير z = -sin θ (ورا النار)
        sh.absarc(0, 0, r1, t0, t1, false); sh.absarc(0, 0, r0, t1, t0, true);
        const g = new THREE.ExtrudeGeometry(sh, { depth: h, bevelEnabled: true, bevelThickness: 0.03, bevelSize: 0.03, bevelSegments: 1, curveSegments: 64 });
        g.rotateX(-Math.PI / 2); g.translate(0, y0, 0);
        const me = new THREE.Mesh(g, m); me.receiveShadow = true; me.castShadow = true; return me;
    }
    // دكّة: لوح جلوس فوق جدار داعم أغمق (وجهها للنار)
    function bench(grp, r, span, y) {
        grp.add(arcPiece(r - 0.45, r + 0.45, span, y + SEAT_H - 0.1, 0.1, woodM));
        grp.add(arcPiece(r - 0.32, r + 0.3, span, y, SEAT_H - 0.12, woodDarkM));
    }
    function buildStands(n) {
        const { A, B } = rowLayout(n), key = n ? A.r + ':' + A.span + ':' + (B ? B.r + ':' + B.span : '') : '';
        if (key === standsKey) return; standsKey = key;
        if (stands) { scene.remove(stands); stands.traverse((o) => o.geometry && o.geometry.dispose()); stands = null; }
        if (!n) return;
        stands = new THREE.Group();
        const pad = (r) => 1.1 / r;   // الدكّة أطول من القوس بمتر من كل طرف
        bench(stands, A.r, A.span + pad(A.r) * 2, 0);
        if (B) {
            const sp = B.span + pad(B.r) * 2;
            stands.add(arcPiece(B.r - 1.05, B.r + 1.1, sp, 0, ROW2_Y - 0.06, woodDarkM));   // المنصّة
            stands.add(arcPiece(B.r - 1.1, B.r + 1.15, sp, ROW2_Y - 0.06, 0.06, deckM));    // أرضية الخشب فوقها
            bench(stands, B.r, sp, ROW2_Y);
        }
        scene.add(stands);
    }
    // لبس الدور (المحقق/الطبيب) يطلع على شخصية اللاعب بالشاشة لين ينكشف دوره بس (مات أو خلصت المباراة) — قبلها سرّي
    function shownLook(p, G) { return G && p.role && (p.alive === false || G.phase === 'over') && L.roleLook ? L.roleLook(p.look, p.role) : p.look; }
    function syncPlayers(list, G) {
        outerR = 0; buildStands(list.length);
        const ids = new Set(list.map((p) => p.id));
        chars.forEach((v, id) => { if (!ids.has(id)) { scene.remove(v.group); chars.delete(id); } });
        list.forEach((p, i) => {
            const look = shownLook(p, G);
            let v = chars.get(p.id); const lookKey = JSON.stringify(look || {});
            if (v && (v.lookKey !== lookKey || v.lite !== (i >= INNER))) { scene.remove(v.group); chars.delete(p.id); v = null; }
            if (!v) {
                const lite = i >= INNER, group = new THREE.Group(), c = buildChar(look, { lite });
                if (lite) bakeChar(c);
                const stool = null;   // يجلسون على دكّة المدرّج (buildStands)
                group.add(c.root);
                const tag = makeSprite(0.62), bubble = makeBubble(), badge = makeBadge();
                group.add(tag); group.add(bubble); group.add(badge);
                scene.add(group);
                v = { group, c, stool, tag, bubble, badge, lookKey, lite, enter: performance.now() };
                chars.set(p.id, v);
            }
            const s = seatPos(i, list.length);
            v.seat = s; v.num = i + 1; v.p = p; outerR = Math.max(outerR, s.r);
            v.group.position.set(s.x, s.y || 0, s.z);
            v.group.rotation.y = Math.atan2(-s.x, -s.z);   // وجهه للنار
        });
    }
    function standUp(c) { c.sit(false); }   // المافيا والطبيب واقفين

    function setGrey(c, k) {
        if (c.baked) { c.baked.material.color.setScalar(lerp(1, 0.4, k)); return; }
        c.mats.forEach((m, i) => { const base = c.root.userData.base[i]; if (!base) return; const g = (base.r + base.g + base.b) / 3; m.color.setRGB(lerp(base.r, g * 0.55, k), lerp(base.g, g * 0.55, k), lerp(base.b, g * 0.6, k)); });
    }

    // ---------------------------------------------------------------- الإضاءة حسب المرحلة
    let dayK = 0;   // 0 ليل · 1 نهار
    function applyLight(target, dt) {
        dayK += (target - dayK) * Math.min(1, dt * 1.6);
        const k = dayK;
        if (k < 0.5) scene.background.copy(NIGHT_SKY).lerp(DUSK_SKY, k * 2); else scene.background.copy(DUSK_SKY).lerp(DAY_SKY, (k - 0.5) * 2);
        scene.fog.color.copy(scene.background);
        hemi.color.set('#8090ff').lerp(new THREE.Color('#fff8ee'), k); hemi.intensity = lerp(0.45, 1.6, k);   // النهار: ضوء سماء أبيض قوي
        sky.color.set('#9fb4ff').lerp(new THREE.Color('#fff1d6'), k); sky.intensity = lerp(0.45, 2.8, k);   // شمس الظهر (مو غروب)
        sky.position.set(lerp(-14, 16, k), lerp(22, 18, k), lerp(-10, -6, k));
        stars.material.opacity = 1 - k; moon.visible = moonGlow.visible = k < 0.8;
        sun.visible = sunGlow.visible = k > 0.02; sun.position.set(30, lerp(-8, 24, k), -55); sunGlow.position.copy(sun.position);
        moon.position.y = lerp(26, 8, k);
        lanterns.forEach((l) => { l.pl.intensity = lerp(10, 1, k); l.glass.material.emissiveIntensity = lerp(2, 0.4, k); });
        renderer.toneMappingExposure = lerp(1.05, 1.12, k);
    }

    // ---------------------------------------------------------------- الكاميرا
    const camPos = new THREE.Vector3(0, 8, 14), camLook = new THREE.Vector3(0, 1, 0);
    let shake = 0, lastShotKey = '', snapNext = false;
    const camTarget = new THREE.Vector3(), lookTarget = new THREE.Vector3();
    function setCam(px, py, pz, lx, ly, lz) {
        camTarget.set(px, py, pz); lookTarget.set(lx, ly, lz);
        camPos.lerp(camTarget, 0.06); camLook.lerp(lookTarget, 0.06);
    }
    // بالرومات الكبيرة الكاميرا تكون برا أبعد حلقة وأعلى، عشان ما تنحجب بالرؤوس القريبة
    function pull(r, h) { const extra = Math.max(0, outerR - 7.2); return [Math.max(r, outerR + 7) * 1.6, (h + extra * 1.1) * 1.65]; }   // الكاميرا أبعد وأعلى عشان كل اللاعبين يبانون بالبث
    // الكاميرا الأساسية ثابتة قدّام الساحة (ما تلف): تشوف القوس كامل ووجيه اللاعبين والنار بالنص.
    // lookUp = ترفع النظر (الألعاب النارية). بالرومات الكبيرة ترجع لورا وتطلع فوق
    // camFar: نسخة ألعاب أيمن الكاميرا أبعد شوي (كل اللاعبين واضحين بالبث) — نظام القرية على حاله
    let camFar = 1;
    function frontCam(lookUp) {
        const R = Math.max(outerR, ROW1_R), big = Math.max(0, outerR - ROW2_R);
        const ly = 1.2 + (lookUp || 0), lz = -R * 0.45, y = 5.2 + R * 0.62 + big * 0.5, z = 6 + R * 1.25 + big * 0.35;
        return [0, ly + (y - ly) * camFar, lz + (z - lz) * camFar, 0, ly, lz];
    }
    function front(lookUp) { setCam.apply(null, frontCam(lookUp)); }
    let verdictLook = null;
    const VILLAGE_REVEAL = 6400;   // كشف المطرود بنظام القرية (نفس REVEAL_AT بـvillage.html وvillage-phone.js)   // مكان المطرود الحين (نظام القرية: يمشي لقدّام) — الباقين يطالعونه
    function orbit(t, r, h, speed) { const a = t * (speed || 0.05) + 0.6, [R, H] = pull(r, h); setCam(Math.sin(a) * R, H, Math.cos(a) * R, 0, 1.0, 0); }
    function seatWorld(v, out) { return (out || new THREE.Vector3()).set(v.seat.x, v.seat.y || 0, v.seat.z); }

    // ---------------------------------------------------------------- معلومات اللقطة الحالية (للافتات)
    let info = { shot: null };
    function currentShot(G, now) {
        if (!G || G.phase !== 'dawn' || !G.seq) return null;
        const t = now - G.phaseAt;
        // play (نظام القرية) = مدة أقصر من طول اللقطة الأصلي dur: الوقت داخلها يمشي أسرع بنفس النسبة (الحركات والكاميرا والأصوات)
        for (let i = G.seq.length - 1; i >= 0; i--) if (t >= G.seq[i].at) { const s = G.seq[i]; let u = (t - s.at) * (s.play ? s.dur / s.play : 1); if (s.hold) u = Math.min(u, s.dur - 1); return { s, u }; }   // hold = «أنا أضغط التالي»: يوقف على آخر لقطة
        return G.seq[0] ? { s: G.seq[0], u: 0 } : null;
    }

    // ---------------------------------------------------------------- الحلقة
    let last = performance.now(), stopped = false;
    const tmp = new THREE.Vector3(), tmp2 = new THREE.Vector3();

    // ما بعد المعالجة: توهّج (bloom) للّمبات والنار والعيون، والتلوين النهائي بـ OutputPass
    const composer = new EffectComposer(renderer);
    composer.addPass(new RenderPass(scene, camera));
    // حماية: أي بكسل قيمته غلط (NaN/Inf) يصير صفر قبل التوهّج — وإلا التوهّج ينشره مربع أسود كبير بالشاشة
    composer.addPass(new ShaderPass({
        uniforms: { tDiffuse: { value: null } },
        vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader: 'uniform sampler2D tDiffuse; varying vec2 vUv; void main() { vec4 c = texture2D(tDiffuse, vUv); if (any(isnan(c)) || any(isinf(c))) c = vec4(0.0, 0.0, 0.0, 1.0); gl_FragColor = c; }'
    }));
    const bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.3, 0.35, 0.98);   // عتبة عالية: يتوهج اللي يطلع ضوء بس (لمبات، نار، عيون)
    composer.addPass(bloom);
    composer.addPass(new OutputPass());

    // إزاحة الصورة أفقياً (نسبة من العرض) عشان لوحات البث الجانبية ما تغطي اللاعبين — تتحرك بنعومة
    let viewW = 1, viewH = 1, viewShift = 0, viewShiftTarget = 0;
    function applyViewShift() {
        viewShift += (viewShiftTarget - viewShift) * 0.08;
        if (Math.abs(viewShift) < 0.0005 && viewShiftTarget === 0) { viewShift = 0; if (camera.view && camera.view.enabled) camera.clearViewOffset(); return; }
        camera.setViewOffset(viewW, viewH, viewShift * viewW, 0, viewW, viewH);
    }
    function resize() {
        const w = container.clientWidth || innerWidth, h = container.clientHeight || innerHeight;
        viewW = w; viewH = h;
        renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix();
        composer.setPixelRatio(renderer.getPixelRatio()); composer.setSize(w, h);
    }
    addEventListener('resize', resize); resize();

    function frame() {
        if (stopped) return;
        requestAnimationFrame(frame);
        const pnow = performance.now(), dt = Math.min(0.1, (pnow - last) / 1000); last = pnow;
        const T = pnow / 1000;
        const F = getFrame() || {}, G = F.G, now = F.now || Date.now();
        const lobbyPlayers = (F.room && F.room.players) || [];
        const plist = G ? G.players.slice().sort((a, b) => a.seat - b.seat) : lobbyPlayers;
        syncPlayers(plist, G);
        const phase = G ? G.phase : 'lobby';
        const classic = !!G && G.system !== 'village';
        camFar = classic ? 1.05 : 1;   // الحلقة نفسها صارت أوسع (SEAT_GAP)، فالكاميرا تبعد معها تلقائياً
        const sh = currentShot(G, now);
        // لقطات السوق بعدسة أعرض (الشخصيات أصغر بالشاشة) بدل ما نرجّع الكاميرا لورا وتدخل بالبسطات
        // نسخة ألعاب أيمن: عدسة أوسع بالسوق عشان يبان الكل (الضحية والمافيا والطبيب) بكل لقطة
        const wantFov = sh && (sh.s.k === 'attack' || sh.s.k === 'save') ? (classic ? 60 : 56) : 42;
        if (camera.fov !== wantFov) { camera.fov = wantFov; camera.updateProjectionMatrix(); }
        // السوق وغرفة التحقيق ما ينرسمون إلا بلقطاتهم، واللاعبين بالساحة يختفون وقتها (أداء)
        market.visible = !!(sh && (sh.s.k === 'attack' || sh.s.k === 'save'));
        room.visible = !!(sh && sh.s.k === 'inspect');
        clinic.visible = !!(sh && sh.s.k === 'heal');
        const away = market.visible || room.visible || clinic.visible;
        info = { shot: sh ? sh.s.k : null, u: sh ? sh.u : 0, s: sh ? sh.s : null };
        if (sh && CUES[sh.s.k]) runCues('shot' + G.phaseAt + ':' + sh.s.at, sh.u, sh.s.k === 'result' && sh.s.victim ? CUES.resultVictim : CUES[sh.s.k]);
        onAmbience(market.visible ? 'market' : room.visible || clinic.visible ? 'room' : dayK > 0.5 ? 'plaza-day' : 'plaza-night');

        // ----- النار
        flames.forEach((f, i) => { const k = 1 + Math.sin(T * (9 + i * 3) + i) * 0.08 + Math.sin(T * 23 + i * 5) * 0.05; f.scale.set(1 + Math.sin(T * 7 + i) * 0.06, k, 1 + Math.cos(T * 8 + i) * 0.06); f.rotation.y = T * (0.6 + i * 0.3); });
        fireLight.intensity = 26 + Math.sin(T * 13) * 3 + Math.sin(T * 31) * 2;
        for (let i = 0; i < SPARKS; i++) { const s = sparkSeed[i], u = (T * s.sp * 0.5 + s.off) % 1; sparkPos[i * 3] = Math.cos(s.a + u * 3) * (s.r + u * 0.3); sparkPos[i * 3 + 1] = 0.6 + u * 3.6; sparkPos[i * 3 + 2] = Math.sin(s.a + u * 3) * (s.r + u * 0.3); }
        sparkGeo.attributes.position.needsUpdate = true;

        // ----- الإضاءة
        let dayTarget = phase === 'over' ? 0.32 : phase === 'day' || phase === 'vote' || phase === 'verdict' ? 1 :   // النهاية وقت الغروب عشان تبان الألعاب النارية
             phase === 'reveal' || phase === 'lobby' ? 0.15 : 0;
        if (sh && sh.s.k === 'result') dayTarget = ease(sh.u / 3500);
        applyLight(dayTarget, dt);
        // السوق: ضباب ليلي كثيف للعمق، وغبار يسبح بضوء الفوانيس
        if (market.visible) {
            scene.fog.near = 3; scene.fog.far = 30; scene.fog.color.set('#0a0d1e'); scene.background.set('#090b1a');
            for (let i = 0; i < MOTES; i++) { const m = moteSeed[i]; motePos[i * 3] = m.x + Math.sin(T * m.s + m.o) * 0.6; motePos[i * 3 + 1] = m.y + Math.sin(T * m.s * 1.3 + m.o) * 0.3; motePos[i * 3 + 2] = m.z + Math.cos(T * m.s + m.o) * 0.4; }
            moteGeo.attributes.position.needsUpdate = true;
        } else { const fx = Math.max(0, outerR - 10) * 2.2; scene.fog.near = 26 + fx; scene.fog.far = 70 + fx * 1.6; }   // المدرّج الكبير: الضباب يبعد مع الكاميرا

        // ----- الشخصيات
        const speakers = {};
        const chatList = G ? G.chat : (F.room && F.room.chat) || [];   // باللوبي: شات الانتظار
        chatList.forEach((m) => { if (m.from && m.ch !== 'district' && m.ch !== 'mafia' && now - m.at < 8000) speakers[m.from] = m; });   // الفقاعة تبقى 8 ثواني
        const votes = (G && G.votes) || {}, tally = {};
        Object.keys(votes).forEach((k) => { const t = votes[k]; if (t && t !== 'skip') tally[t] = (tally[t] || 0) + 1; });
        const sleeping = phase === 'night' || (sh && sh.s.k !== 'result');

        chars.forEach((v, id) => {
            const p = v.p, c = v.c, ph = id.charCodeAt(1) * 0.7 + v.num;
            let alive = p.alive !== false, fallK = 0;
            if (!alive) fallK = 1;
            // وضع الجلوس الأساسي
            c.root.position.set(0, 0, 0); c.root.rotation.set(0, 0, 0); c.root.scale.setScalar(1); c.body.rotation.x = 0;
            if (!c.sitY) c.sit(true);   // رجع لكرسيه (بعد مشهد المشي بنظام القرية)
            c.body.position.y = c.sitY;
            c.head.rotation.set(0, Math.sin(T * 0.6 + ph) * 0.18, 0);
            swayHair(c, T, speakers[id] ? 1.2 : 0);   // الشعر يتحرك (أكثر لما يتكلم)
            c.torso.scale.y = 1 + Math.sin(T * 2 + ph) * 0.025;
            c.armL.rotation.set(-0.55, 0, -0.2); c.armR.rotation.set(-0.55, 0, 0.2);
            const eyeOpen = sleeping && alive && fallK === 0 ? 0.12 : 1;
            c.eyes.forEach((e, i) => { e.scale.y = e.userData.sy * eyeOpen; e.visible = !(eyeOpen < 1 && i % 2 === 1); });
            if (sleeping && alive && fallK === 0) { c.head.rotation.x = 0.32 + Math.sin(T * 1.2 + ph) * 0.04; c.head.rotation.z = 0.12; }
            if (speakers[id] && alive) { c.head.rotation.x = Math.sin(T * 14) * 0.06; c.armR.rotation.x = -1.1 + Math.sin(T * 6) * 0.25; }
            if (phase === 'vote' && votes[id] && alive) { c.armR.rotation.set(-2.9, 0, 0.2); }
            if (phase === 'verdict' && G.verdict && G.verdict.id && G.verdict.id !== id && alive && chars.get(G.verdict.id)) {
                // الكل يطالع المطرود
                const ts = verdictLook || chars.get(G.verdict.id).seat; let yaw = Math.atan2(ts.x - v.seat.x, ts.z - v.seat.z) - v.group.rotation.y;
                yaw = Math.atan2(Math.sin(yaw), Math.cos(yaw)); c.head.rotation.set(0, Math.max(-1.2, Math.min(1.2, yaw)), 0);
            }
            if (phase === 'over' && G && alive) {
                const won = G.winner && p.role && L.ROLE[p.role].team === G.winner;
                if (won) { c.root.position.y = Math.abs(Math.sin(T * 5 + ph)) * 0.45; c.armL.rotation.set(-2.8, 0, -0.3); c.armR.rotation.set(-2.8, 0, 0.3); }
            }
            if (fallK > 0) {
                // يطيح على جنبه بجانب الكرسي
                c.root.rotation.z = fallK * Math.PI / 2 * 0.98; c.root.position.x = -fallK * 0.55; c.root.position.y = fallK * 0.28;
                c.head.rotation.set(0, 0, 0);
            }
            setGrey(c, !alive ? 0.85 : fallK * 0.3);
            // اللافتات
            let revealDead = !alive;
            const hideRoleNow = phase === 'verdict' && G.verdict && G.verdict.id === id && now - G.phaseAt < (G.system === 'village' ? VILLAGE_REVEAL : 4200 + (G.verdict.showMs || 0));
            const shown = (revealDead || phase === 'over') && !hideRoleNow, isVerdict = phase === 'verdict' && G.verdict && G.verdict.id === id;
            v.tag.visible = !v.lite || isVerdict;   // الحلقات البعيدة بدون أسماء (إلا المطرود وقت مشهده)
            if (v.tag.visible) drawTag(v.tag, { photo: opts.photoOf ? opts.photoOf(id) : null, name: p.name, num: v.num, dead: revealDead && !isVerdict, role: shown ? p.role : null, team: shown ? p.team : null, ring: speakers[id] ? '#ffd34d' : null });
            v.tag.position.set(0, revealDead ? 1.25 : TAG_Y, 0);
            // المطرود بالتصويت راح مع القفص: يبقى كرسيه فاضي واسمه عليه
            c.root.visible = !(revealDead && p.cause === 'vote');
            const sp = speakers[id];
            v.bubble.visible = !!(sp && alive && !v.lite && (phase === 'day' || phase === 'vote' || phase === 'lobby'));
            if (v.bubble.visible) { drawBubble(v.bubble, sp.text); v.bubble.position.set(0, 3.9, 0); }
            const n = tally[id] || 0;
            // عدد الأصوات فوق الرؤوس يختفي أول ما يبدأ مشهد الطرد (بعد لوحة النتيجة) — المشهد واضح بدون شي يغطيه
            const exileOn = phase === 'verdict' && G.verdict && G.verdict.id && G.verdict.showMs && now - G.phaseAt >= G.verdict.showMs;
            v.badge.visible = (phase === 'vote' || (phase === 'verdict' && !exileOn)) && n > 0 && alive;
            if (v.badge.visible) { drawBadge(v.badge, String(n), '#e2483d'); v.badge.position.set(0, v.bubble.visible ? 5.1 : 3.2, 0); }
            // دخول لاعب جديد باللوبي: يطلع من الأرض
            v.group.visible = !away;
            const ek = ease(span(pnow - v.enter, 0, 700)); v.group.scale.setScalar((0.3 + ek * 0.7) * (v.lite ? 0.85 : 1));
        });

        // ----- المشاهد الخاصة
        mafioso.root.visible = false; mafioso2.root.visible = false; doctor.root.visible = false; doctor2.root.visible = false; walkers.forEach((w) => { if (w) w.wrap.visible = false; }); evilLight.intensity = 0; healPts.visible = false; healRing.visible = false; healLight.intensity = 0;
        cage.visible = false; verdictSpot.intensity = 0; confetti.visible = false; fireworks.visible = false; spotBeam.material.opacity = 0; dustRing.material.opacity = 0; phoneScreen.emissiveIntensity = 0;
        let cam = null;   // [px,py,pz, lx,ly,lz, snap]

        if (sh) {
            const s = sh.s, u = sh.u, vt = s.target && chars.get(s.target);
            // كاميرا عامة: إزاحة من نقطة أصل (الساحة/الغرفة/السوق) + اهتزاز يد خفيف
            const hh = (amp) => [Math.sin(u / 310) * amp + Math.sin(u / 170) * amp * 0.6, Math.sin(u / 260) * amp * 0.7, Math.cos(u / 230) * amp * 0.5];
            const camAt = (o, c, l, amp) => { const h = hh(amp == null ? 0.03 : amp); return [o.x + c[0] + h[0], o.y + c[1] + h[1], o.z + c[2] + h[2], o.x + l[0], o.y + l[1], o.z + l[2]]; };
            if (s.k === 'intro') {
                // نزول هادي على البلدة النايمة حول النار (حركة قليلة، بدون اهتزاز)
                const k = ease(u / s.dur), [R0, H0] = pull(15, 7.5);
                cam = camAt(ORIGIN, [lerp(-1.5, 0, k), lerp(H0 + 2.5, H0, k), lerp(R0 + 2.5, R0, k)], [0, lerp(3, 1, k), 0], 0);
            } else if (s.k === 'inspect') {
                // تصوير أبعد شوي: نبعّد الكاميرا عن نقطة النظر ×1.25 (وتبقى داخل الغرفة)
                const camRoom = (c, l, amp) => { const f = 1.25, x = Math.max(-4.5, Math.min(4.5, l[0] + (c[0] - l[0]) * f)), y = Math.min(5.4, l[1] + (c[1] - l[1]) * f), z = Math.max(-4.5, Math.min(4.5, l[2] + (c[2] - l[2]) * f)); return camAt(ROOM, [x, y, z], l, amp); };
                // غرفة التحقيق: تأسيس ← فوق كتف المحقق ← ضربة الطاولة ← وجه المشتبه ← الجوال يضيء بالنتيجة
                const slamU = 3250, swing = 0.1 + 0.18 * Math.exp(-Math.max(0, u - slamU) / 900) * (u > slamU ? 1 : 0);
                lampPivot.rotation.z = Math.sin(u / 600) * swing;
                const flip = ease(span(u, 1500, 1900)), exam = ease(span(u, 2000, 2700)) * (1 - ease(span(u, 3050, 3200)));
                folder.rotation.z = -flip * 0.5; folder.position.y = 1.08 + flip * 0.04;
                const slam = span(u, slamU - 150, slamU), back = ease(span(u, slamU, slamU + 500));
                detective.armR.rotation.set(-0.9 - exam * 0.8 + Math.sin(u / 400) * 0.06, 0, 0.2);
                detective.armL.rotation.set(u < slamU ? -0.55 - slam * 1.5 : -2.05 + back * 1.5, 0, -0.12);
                detective.body.rotation.x = u > slamU - 100 && u < slamU + 600 ? 0.18 : exam * 0.08;
                detective.head.rotation.set(0.1 + exam * 0.15, Math.sin(u / 900) * 0.2 * (1 - exam), 0);
                susp.head.rotation.set(-0.05, Math.sin(u / 500) * 0.1, 0);
                susp.eyes.forEach((e) => { e.material.emissiveIntensity = u > 3700 && u < 5200 ? 1 + (Math.sin(u / 45) > 0.6 ? 1.6 : 0) : 1; });
                if (u > slamU && u < slamU + 220) shake = 0.1;
                qTag.material.opacity = 0.6 + Math.sin(u / 200) * 0.4;
                secH.rotation.z = -Math.floor(u / 1000) * TAU / 60 - 1.2; minH.rotation.z = -0.9;
                phoneScreen.emissiveIntensity = !s.res && u > 5300 ? 1.6 + Math.sin(u / 90) * 0.6 : 0;
                hemi.intensity = 0.06; sky.intensity = 0;
                // النتيجة (نظام القرية — s.res بس، بدون مين): الختم ينزل على الملف ← حبر «مافيا»/«بريء» ← الغرفة تتلوّن أحمر/أخضر
                const STAMP_HIT = 5400, resCol = s.res === 'mafia' ? '#ff3b30' : '#34d17a', hit = !!s.res && u >= STAMP_HIT;
                stamp.visible = !!s.res && u > 4900 && u < 6600;
                if (stamp.visible) {
                    const down = ease(span(u, 4900, STAMP_HIT)), up = ease(span(u, 5900, 6500));
                    stamp.position.set(FOLDER.x, FOLDER.y + lerp(0.9, 0, down) + up * 0.9, FOLDER.z); stamp.rotation.y = 0.3 + (1 - down) * 0.4;
                    stampPad.material.color.set(s.res === 'mafia' ? '#c62828' : '#2e7d32');
                }
                ink.visible = !!s.res; ink.material.map = s.res ? inkFor(s.res) : null; ink.material.needsUpdate = true;
                ink.material.opacity = hit ? Math.min(1, (u - STAMP_HIT) / 120) : 0;
                // بعد ما يرتفع الختم: نفس الختم كبير قدّام الكاميرا ينضرب مع «ضربة» (يكبر ثم يرجع لمقاسه) ويبقى لين آخر اللقطة
                const popU = 6150, pk = s.res ? span(u, popU, popU + 260) : 0;
                bigStamp.visible = pk > 0;
                if (bigStamp.visible) {
                    bigStamp.material.map = inkFor(s.res, true); bigStamp.material.opacity = Math.min(1, pk * 1.5);
                    bigStamp.userData.k = pk < 1 ? lerp(1.8, 1, ease(pk)) : 1; bigStamp.material.rotation = -0.06;   // مكانه ومقاسه بعد الكاميرا (تحت)
                    if (u >= popU && u < popU + 160) shake = 0.08;
                }
                if (s.res && u >= STAMP_HIT && u < STAMP_HIT + 200) shake = 0.12;
                const tint = hit ? ease(span(u, STAMP_HIT, STAMP_HIT + 400)) : 0, pulse = 1 + Math.sin(u / 160) * 0.15;
                spot.color.set('#ff3b30').lerp(new THREE.Color(resCol), tint); bulb.material.color.set('#c8382e').lerp(new THREE.Color(resCol), tint); beam.material.color.copy(spot.color);
                roomFill.color.set('#ffb36b').lerp(new THREE.Color(resCol), tint * 0.8);
                resGlow.color.set(resCol); resGlow.intensity = tint * 14 * pulse;
                if (s.res) runCues('stamp' + G.phaseAt + ':' + s.at, u, [{ t: STAMP_HIT, k: 'slam' }, { t: 6150, k: 'slam' }, { t: 6200, k: s.res === 'mafia' ? 'revealMafia' : 'revealTown' }]);
                if (u < 1500) { const k = ease(span(u, 0, 1500)); cam = camRoom( [lerp(3.1, 2.8, k), lerp(3.4, 3.1, k), lerp(3.0, 2.7, k)], [0, 1.2, 0], 0.004); }
                else if (u < slamU) cam = camRoom( [1.0, 2.45, 3.35], [-0.1, 1.35, -1.35], 0.004);                 // فوق كتف المحقق
                else if (u < 3700) cam = camRoom( [2.3, 1.45, 0.9], [0, 1.1, 0.1], 0.004);                          // الضربة من الجنب
                else if (u < 5200) { const k = ease(span(u, 3700, 5200)); cam = camRoom( [lerp(0.85, 0.75, k), 1.8, lerp(0.65, 0.5, k)], [0, 1.5, -1.35], 0.003); }   // وجه المشتبه
                else if (s.res) { const k = ease(span(u, 6400, s.dur)); cam = camRoom( [lerp(0.95, 1.6, k), lerp(2.05, 2.6, k), lerp(1.05, 1.9, k)], [FOLDER.x, FOLDER.y + lerp(0, 0.4, k), FOLDER.z], 0.003); }   // الختم على الملف، وبعدها تبعد شوي والغرفة ملوّنة
                else { const k = ease(span(u, 5200, s.dur)); cam = camRoom( [lerp(1.8, 2.5, k), lerp(2.3, 2.9, k), lerp(2.2, 3.0, k)], [-0.5, 1.05, 0.2], 0.004); }   // الجوال يضيء
                if (bigStamp.visible) {   // الختم الكبير بنص الشاشة: 1.6 قدّام الكاميرا، ارتفاعه ~40% من الإطار
                    const cp = new THREE.Vector3(cam[0], cam[1], cam[2]), dir = new THREE.Vector3(cam[3], cam[4], cam[5]).sub(cp).normalize();
                    bigStamp.position.copy(cp.addScaledVector(dir, 1.6)).sub(ROOM);
                    const h = 2 * 1.6 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * 0.42 * bigStamp.userData.k;
                    bigStamp.scale.set(h * 512 / 320, h, 1);
                }
            } else if ((s.k === 'attack' || s.k === 'save') && vt) {
                // كل اللقطة بالسوق: الضحية نسخة واقفة من شخصية اللاعب، وما فيه أسماء فوق أحد
                // لو المافيا اختلفوا وهاجموا شخصين (target2): الثاني يمشي بحارة ورا الأول ومعه مافيا ثاني، والكاميرا تبعد شوي عشان يبانون الاثنين
                const vt2 = s.target2 && chars.get(s.target2), pair = !!vt2, Z = STREET_Z;
                const slots = [{ w: marketWalker(vt.p.look, 0), z: Z, du: 0, m: mafioso, id: s.target }];
                if (pair) slots.push({ w: marketWalker(vt2.p.look, 1), z: Z - PAIR_DZ, du: PAIR_DU, m: mafioso2, id: s.target2 });
                slots.forEach((sl) => {
                    const w = sl.w;
                    w.wrap.visible = true; w.root.position.set(0, 0, 0); w.root.rotation.set(0, 0, 0); standPose(w);
                    w.head.rotation.set(0, 0, 0); w.body.position.y = 0; w.body.rotation.set(0, 0, 0); setGrey(w, 0);
                    w.eyes.forEach((e) => { e.scale.y = e.userData.sy; e.visible = true; });
                    w.wrap.rotation.y = Math.PI / 2;   // وجهه باتجاه +x (اتجاه المشي)
                });
                // حركة كاميرا محمولة خفيفة (مو ثابتة جامدة)
                const hand = (amp) => [Math.sin(u / 310) * amp + Math.sin(u / 170) * amp * 0.6, Math.sin(u / 260) * amp * 0.7, Math.cos(u / 230) * amp * 0.5];
                const shotCam = (c, l, amp) => { const h = hand(amp || 0.03), c0 = mw(c[0] + h[0], c[1] + h[1], c[2] + h[2]), l0 = mw(l[0], l[1], l[2]); return [c0.x, c0.y, c0.z, l0.x, l0.y, l0.z]; };
                // تكبير الإطار لشخصين: الكاميرا ترجع لورا من نقطة النظر وتتوسّط بين الحارتين
                const fit = (c, zMid, k) => { if (!c || (!zMid && k === 1)) return c; return [c[3] + (c[0] - c[3]) * k, c[4] + (c[1] - c[4]) * Math.min(k, 1.15), c[5] + zMid + (c[2] - c[5]) * k, c[3], c[4], c[5] + zMid]; };
                dust.material.opacity = 0;
                if (s.k === 'attack') {
                    function attackSlot(w, m, Z, u, primary) {
                        // ---- الضحية: يمشي ويتلفّت على البسطات، يبطّي، يحس بأحد، يلتفت، الطعنة، تنهار ركبه، يطيح على وجهه
                        const vx = walkX(u), ph = walkPhase(u);   // u هنا وقت الخانة (الثاني متأخر شوي)
                        w.wrap.position.set(vx, 0, Z);
                        if (u < ATK.walkEnd) {
                            const amp = 0.55 * (1 - span(u, ATK.walkEnd - 900, ATK.walkEnd) * 0.7);
                            walkPose(w, ph, amp); w.root.position.y = Math.abs(Math.sin(ph)) * 0.05;
                            w.body.rotation.z = Math.sin(ph) * 0.035;                                  // تمايل المشي
                            w.head.rotation.y = Math.sin(u / 900) * 0.45 * (1 - span(u, 4800, 5600));  // يتفرج على البسطات
                        }
                        const look = ease(span(u, ATK.walkEnd, ATK.walkEnd + 450)) * (1 - ease(span(u, ATK.strike, ATK.strike + 150)));
                        w.head.rotation.y += -look * 1.05; w.body.rotation.y = -look * 0.25;          // يلتفت ورا
                        const hit = span(u, ATK.strike, ATK.strike + 120), buckle = ease(span(u, ATK.buckle, ATK.fall)), fall = ease(span(u, ATK.fall, ATK.down));
                        if (hit > 0) {
                            w.root.position.x = Math.sin(hit * Math.PI) * 0.08;                        // ارتداد الضربة
                            w.armL.rotation.set(-0.3 - buckle * 0.8, 0, -0.5); w.armR.rotation.set(-0.3 - buckle * 0.8, 0, 0.5);
                            w.head.rotation.x = -0.25 * (1 - buckle) + buckle * 0.3;
                        }
                        if (buckle > 0) {                                                              // الركب تنثني والجسم ينزل
                            const kb = buckle * (1 - fall);
                            w.legs.forEach((l) => { l.hip.rotation.x = -0.6 * kb; l.knee.rotation.x = 1.1 * kb; });
                            w.body.position.y = -0.22 * kb;
                        }
                        if (fall > 0) { w.root.rotation.x = fall * Math.PI / 2 * 0.96; w.armL.rotation.set(-2.6 * fall, 0, -0.3); w.armR.rotation.set(-2.6 * fall, 0, 0.3); }
                        // غبار الطيحة
                        const dk = span(u, ATK.down - 60, ATK.down + 900);
                        if (primary && dk > 0 && dk < 1) {
                            dust.material.opacity = 0.55 * (1 - dk);
                            for (let i = 0; i < DUST; i++) { const d = dustSeed[i]; dustPos[i * 3] = STOP_X + 0.9 + d.dx * dk; dustPos[i * 3 + 1] = 0.05 + d.dy * Math.sin(dk * Math.PI) * 0.6; dustPos[i * 3 + 2] = Z + d.dz * dk; }
                            dustGeo.attributes.position.needsUpdate = true;
                        }

                        // ---- المافيا: عيون بالزقاق ← يطلع ← يلحقه بخطوات هادية ← يرفع السكين ← يطعن ← يتلفّت ← يهرب
                        m.root.visible = u > ATK.eyes && u < ATK.gone;
                        const dzA = Z - STREET_Z, inAlley = new THREE.Vector3(-6, 0, -6.8 + dzA), mouth = new THREE.Vector3(-5.4, 0, -3.0 + dzA), back = new THREE.Vector3(STOP_X - 0.9, 0, Z + 0.35), deep = new THREE.Vector3(-6, 0, -10 + dzA);
                        const chase = new THREE.Vector3(vx - 1.7, 0, Z + 0.95);   // ورا الضحية ومايل لجهة الكاميرا عشان يبان فوق كتفه
                        let mp, dirV, gait = 0, pace = 120;
                        if (u < ATK.out) { mp = inAlley.clone(); dirV = new THREE.Vector3(0.3, 0, 1); }
                        else if (u < ATK.follow) { const k = ease(span(u, ATK.out, ATK.follow)); mp = inAlley.clone().lerp(mouth, k); dirV = mouth.clone().sub(inAlley); gait = 0.4; pace = 150; }
                        else if (u < ATK.close) { const k = ease(span(u, ATK.follow, ATK.close)); mp = mouth.clone().lerp(chase, k); dirV = new THREE.Vector3(1, 0, 0.15); gait = 0.38; pace = 140; }
                        else if (u < ATK.flee) { const k = ease(span(u, ATK.close, ATK.strike - 80)); mp = chase.clone().lerp(back, k); dirV = new THREE.Vector3(1, 0, 0); gait = k < 1 ? 0.3 : 0; }
                        else { const k = span(u, ATK.flee, ATK.gone); mp = k < 0.45 ? back.clone().lerp(mouth, ease(k / 0.45)) : mouth.clone().lerp(deep, ease((k - 0.45) / 0.55)); dirV = k < 0.45 ? mouth.clone().sub(back) : deep.clone().sub(mouth); gait = 0.85; pace = 65; }
                        m.root.position.copy(mw(mp.x, 0, mp.z));
                        m.root.rotation.set(0, Math.atan2(dirV.x, dirV.z), 0);
                        m.root.scale.setScalar(1.05);
                        standPose(mafioso); m.body.rotation.set(0, 0, 0);
                        if (gait) { walkPose(mafioso, u / pace, gait); m.root.position.y = Math.abs(Math.sin(u / pace)) * (u > ATK.flee ? 0.1 : 0.03); }
                        if (u > ATK.follow && u < ATK.strike) m.body.rotation.x = 0.16;                 // ماشي منحني يتسلل
                        const raise = ease(span(u, ATK.raise, ATK.raise + 500)), strike = ease(span(u, ATK.strike - 50, ATK.strike + 70));
                        if (u > ATK.raise && u < ATK.flee) {
                            m.armR.rotation.set(-0.5 - raise * 2.65 + strike * 2.3, 0, 0.15); m.armL.rotation.set(-0.4 - raise * 0.7 + strike * 0.3, 0, -0.25);
                            m.body.rotation.x = 0.1 - raise * 0.12 + strike * 0.28;
                        }
                        const scan = span(u, ATK.down, ATK.flee);   // بعد الطيحة يتلفّت يمين ويسار
                        m.head.rotation.set(0.15 - raise * 0.2, scan > 0 && scan < 1 ? Math.sin(scan * Math.PI * 2) * 0.7 : 0, 0);
                        const eyeK = u < ATK.out ? ease(span(u, ATK.eyes + 100, ATK.eyes + 600)) : 1;      // العيون تفتح بالظلام
                        m.eyes.forEach((e) => { e.material.emissiveIntensity = (0.2 + eyeK * 1.2) + raise * 1.6; e.scale.y = e.userData.sy * (u < ATK.eyes + 600 ? 0.25 + eyeK * 0.75 : 1); });
                        if (primary) evilLight.position.copy(m.root.position).add(new THREE.Vector3(0.6, 2.4, 0.8));
                        if (primary) evilLight.intensity = !m.root.visible ? 0 : u < ATK.out ? 1.5 * eyeK : 4 + raise * 7 + strike * 5;
                        if (u > ATK.strike && u < ATK.strike + 260) shake = Math.max(shake, 0.28);
                        if (u > ATK.down && u < ATK.down + 180) shake = Math.max(shake, 0.12);
                        return vx;

                    }
                    const vx = attackSlot(slots[0].w, mafioso, Z, u, true);
                    if (pair) attackSlot(slots[1].w, mafioso2, slots[1].z, u - PAIR_DU, false);

                    // ---- الكاميرا: 6 لقطات
                    if (u < ATK.eyes) {          // 1) تأسيس: كرين ينزل من فوق أسلاك اللمبات للشارع وهو يمشي
                        const k = ease(span(u, 0, ATK.eyes));
                        cam = shotCam([vx + lerp(5.4, 3.3, k), lerp(3.3, 1.85, k), Z + lerp(2.2, 2.6, k)], [vx + 0.7, lerp(0.7, 1.3, k), Z], 0.02);   // تحت أسلاك اللمبات
                    } else if (u < 4400) {       // 2) الزقاق: ظلام وعيون حمرا، دفعة بطيئة لقدّام
                        const k = ease(span(u, ATK.eyes, 4400));
                        cam = shotCam([lerp(-3.0, -3.9, k), 1.45, lerp(0.7, -0.6, k)], [-6.0, 1.35, -6.6], 0.015);
                    } else if (u < ATK.walkEnd) { // 3) قدّام الضحية وهو جاي، والمافيا يتسلل وراه
                        cam = shotCam([vx + 3.6, 1.6, Z + 2.4], [vx - 1.1, 1.2, Z - 0.5], 0.03);
                    } else if (u < ATK.strike) { // 4) لقطة قريبة: وجهه يلتفت والسكين ترتفع وراه
                        const k = ease(span(u, ATK.walkEnd, ATK.strike));
                        cam = shotCam([lerp(1.9, 1.55, k), 1.72, Z + lerp(1.1, 0.95, k)], [-0.55, 1.6, Z + 0.25], 0.012);
                    } else if (u < ATK.flee) {   // 5) زاوية منخفضة: الطعنة والانهيار والطيحة
                        const k = ease(span(u, ATK.strike, ATK.flee));
                        cam = shotCam([lerp(2.1, 2.6, k), lerp(0.55, 0.75, k), Z + lerp(1.7, 2.1, k)], [lerp(-0.4, 0.4, k), lerp(1.05, 0.5, k), Z], 0.02);
                    } else {                     // 6) لقطة واسعة: الجسم طايح والمافيا يختفي بالزقاق
                        const k = ease(span(u, ATK.flee, s.dur));
                        cam = shotCam([6.6 + k * 0.6, 2.9 + k * 0.3, 2.6], [-2.4, 0.4, -1.6], 0.02);
                    }
                    if (pair) cam = fit(cam, -PAIR_DZ / 2, 1.35);
                    if (classic) {
                        // نسخة ألعاب أيمن: كرين عالي داخل الشارع (فوق المظلات وقبل الدكاكين القريبة z=5) يتبع الهدف —
                        // الضحية (أو الاثنين) والمافيا وزقاقهم بنفس الإطار طول المشهد
                        const lx = Math.max(-5, Math.min(0, vx)), zm = pair ? Z - PAIR_DZ / 2 : Z;
                        const push = ease(span(u, ATK.close, ATK.strike)) * (1 - ease(span(u, ATK.flee, ATK.gone)));   // يقرب شوي وقت الطعنة
                        const after = ease(span(u, ATK.flee, s.dur));   // بعد الهروب: الإطار ينزل على الطايح والمافيا يختفي بالزقاق
                        const c0 = [lx + lerp(4.6, 3.6, push), lerp(6.6, 5.4, push), 2.8], l0 = [lx - 1.2, 0.6, zm - lerp(2.6, 1.6, push)];
                        const c1 = [5.4, 7.2, 2.6], l1 = [-0.6, 0.3, zm + 0.1];   // الطايح بالنص والزقاق فوق يسار
                        cam = shotCam(c0.map((v, i) => lerp(v, c1[i], after)), l0.map((v, i) => lerp(v, l1[i], after)), 0.015);
                    }
                } else {
                    // الإنقاذ: الطبيب يركض بالسوق ← يتزحلق على ركبه جنبه ← هالة خضرا ونبض يرجع ← يقوم
                    // لو هدفين: اللي انحمى يجيه طبيب (ولو الاثنين انحموا يجون طبيبين مع بعض)، واللي ما انحمى يبقى طايح
                    const rescue = s.rescue || [s.target];
                    const saved = slots.filter((sl) => rescue.indexOf(sl.id) >= 0);
                    slots.forEach((sl) => {
                        const w = sl.w, ok = rescue.indexOf(sl.id) >= 0;
                        w.wrap.position.set(STOP_X, 0, sl.z);
                        const fall = ok ? 1 - ease(span(u, 4600, 5400)) : 1;
                        w.root.rotation.x = fall * Math.PI / 2 * 0.96;
                        if (fall > 0) { w.armL.rotation.set(-2.6 * fall, 0, -0.3); w.armR.rotation.set(-2.6 * fall, 0, 0.3); }
                        else { const cheer = span(u, 5400, 6000); w.armL.rotation.set(-0.4 - Math.sin(cheer * Math.PI) * 1.6, 0, -0.3); w.head.rotation.set(-0.15, 0.6, 0); }
                        if (!ok) setGrey(w, 0.6);   // ما لحقوا عليه
                    });
                    const docX = lerp(9, STOP_X + 0.8, ease(span(u, 0, 2000)));
                    saved.forEach((sl, j) => {
                        const d = j ? doctor2 : doctor, side = sl.z === Z ? 1 : -1;   // الطبيب الثاني من الجهة الثانية عشان ما يتداخلون
                        const p = mw(STOP_X + 0.8, 0, sl.z);   // مكان جسم المصاب على الأرض
                        d.root.visible = true; standPose(d); d.body.rotation.set(0, 0, 0);
                        const run = ease(span(u, j * 150, 2000 + j * 150));
                        const from = mw(9 + j * 0.9, 0, sl.z + 0.9 * side), to = mw(STOP_X + 0.8, 0, sl.z + 1.2 * side);
                        d.root.position.lerpVectors(from, to, run);
                        if (run < 1) { walkPose(d, u / 70, 0.85); d.root.position.y = Math.abs(Math.sin(u / 70)) * 0.12; d.body.rotation.x = 0.12; }
                        else d.armR.rotation.set(-1.4 + Math.sin(u / 160) * 0.15, 0, 0.15);
                        d.root.lookAt(run < 1 ? to.x : p.x, 0, run < 1 ? to.z : p.z);
                        const kneel = ease(span(u, 2000, 2300)) * (1 - ease(span(u, 5000, 5500)));
                        d.root.position.y -= kneel * 0.25; d.body.rotation.x += kneel * 0.15;
                    });
                    const healK = span(u, 2300, 5000);
                    if (healK > 0 && healK < 1 && saved.length) {
                        // الهالة على المصاب (أو بين الاثنين لو انحموا الاثنين، وأوسع)
                        const zc = saved.reduce((a, sl) => a + sl.z, 0) / saved.length, p = mw(STOP_X + 0.8, 0, zc), R = saved.length > 1 ? 1.6 : 1;
                        healPts.visible = true; healRing.visible = true;
                        healLight.position.set(p.x, 1.2, p.z); healLight.intensity = Math.sin(healK * Math.PI) * 25;
                        for (let i = 0; i < HEAL; i++) { const q = (healK * 2 + i / HEAL) % 1, a = i * 2.4 + u / 500; healPos[i * 3] = p.x + Math.cos(a) * (0.9 - q * 0.6) * R; healPos[i * 3 + 1] = q * 2.6; healPos[i * 3 + 2] = p.z + Math.sin(a) * (0.9 - q * 0.6) * R; }
                        healGeo.attributes.position.needsUpdate = true;
                        healRing.position.set(p.x, 0.05 + healK * 1.8, p.z); healRing.scale.setScalar((1 + healK) * R); healRing.material.opacity = 1 - healK;
                    }
                    if (u < 2000) cam = shotCam([docX - 3.4, 1.05, Z + 2.3], [docX, 1.15, Z + 0.9], 0.04);                       // يركض نحونا
                    else if (u < 4600) { const a = lerp(0.35, 1.5, ease(span(u, 2000, 4600))); cam = shotCam([0.8 + Math.cos(a) * 2.5, 4.3, Z + Math.sin(a) * 2.5], [0.8, 0.35, Z + 0.4], 0.01); }   // من فوق تدور
                    else { const k = ease(span(u, 4600, s.dur)); cam = shotCam([lerp(2.9, 2.4, k), lerp(0.6, 0.8, k), Z - lerp(2.2, 1.8, k)], [0.3, lerp(0.8, 1.35, k), Z + 0.3], 0.02); }   // يقوم: لقطة بطولية من تحت (جهة الزقاق عشان الطبيب ما يغطيه)
                    // هدفين: الكاميرا تتوسّط بين الاثنين وتبعد (ولو انحمى الثاني بس، تروح لحارته)
                    if (pair && u >= 4600) {   // يقومون: لقطة عالية من جهة الكاميرا تبين الاثنين (اللقطة المنخفضة كان الطبيب يغطي فيها)
                        const k = ease(span(u, 4600, s.dur)), zm = Z - PAIR_DZ / 2;
                        cam = shotCam([lerp(4.9, 4.2, k), lerp(2.6, 2.2, k), zm + lerp(1.4, 1.0, k)], [0.3, 0.75, zm], 0.02);   // من آخر الشارع: الأطباء على الجنبين والناجين بالنص
                    } else if (pair) { const zc = saved.length === 1 ? saved[0].z - Z : -PAIR_DZ / 2; cam = fit(cam, zc, saved.length === 1 ? 1.12 : 1.35); }
                    if (classic) {   // نسخة ألعاب أيمن: كرين عالي من الجهة الثانية — الأطباء جايين ركض من بعيد والمصابين كلهم بالإطار
                        const zm = pair ? Z - PAIR_DZ / 2 : Z, k = ease(span(u, 0, 2400));
                        cam = shotCam([lerp(-5, -4.2, k), lerp(6.8, 6, k), 2.8], [lerp(3, 1.6, k), 0.5, zm - 0.8], 0.012);
                    }
                }
            } else if (s.k === 'heal') {
                // العيادة: الطبيب يدخل ← يوقف جنب السرير ← هالة خضرا والنبض يقوى ← المريض يقعد (مجهول بدون اسم)
                setGrey(patient, 0.85);
                standPose(patient); patient.body.position.y = 0; patient.root.rotation.set(-Math.PI / 2, 0, 0); patient.root.position.set(0, 1.12, 1.0);
                const wake = ease(span(u, 4300, 4900));   // يصحى: يفتح عيونه ويرفع يده
                patient.eyes.forEach((e) => { e.scale.y = e.userData.sy * (0.15 + wake * 0.85); e.visible = true; });
                patient.head.rotation.set(0, Math.sin(u / 500) * 0.2 * wake, 0); patient.armR.rotation.set(-wake * 2.2 + Math.sin(u / 180) * 0.25 * wake, 0, 0.2);
                const cw = (x, y, z) => new THREE.Vector3(CLINIC.x + x, CLINIC.y + y, CLINIC.z + z);
                doctor.root.visible = true; standPose(doctor); doctor.body.rotation.set(0, 0, 0); setGrey(doctor, 0);
                const walk = ease(span(u, 0, 1800)), from = cw(3.6, 0, 3.6), to = cw(1.15, 0, -0.3), bedP = cw(0, 0, -0.5);
                doctor.root.position.lerpVectors(from, to, walk);
                if (walk < 1) { walkPose(doctor, u / 120, 0.6); doctor.root.position.y = Math.abs(Math.sin(u / 120)) * 0.05; }
                doctor.root.lookAt(walk < 1 ? to.x : bedP.x, 0, walk < 1 ? to.z : bedP.z);
                const treat = span(u, 1900, 4400) > 0 && u < 4400;
                if (treat) { doctor.armR.rotation.set(-1.3 + Math.sin(u / 160) * 0.18, 0, 0.15); doctor.armL.rotation.set(-1.0 + Math.cos(u / 190) * 0.12, 0, -0.15); doctor.body.rotation.x = 0.15; }
                const healK = span(u, 2000, 4500), hp = cw(0, 1.1, -0.5);
                if (healK > 0 && healK < 1) {
                    healPts.visible = true; healRing.visible = true;
                    healLight.position.set(hp.x, 2.2, hp.z); healLight.intensity = Math.sin(healK * Math.PI) * 20;
                    for (let i = 0; i < HEAL; i++) { const q = (healK * 2 + i / HEAL) % 1, a = i * 2.4 + u / 500; healPos[i * 3] = hp.x + Math.cos(a) * (0.8 - q * 0.5); healPos[i * 3 + 1] = 1.0 + q * 2.0; healPos[i * 3 + 2] = hp.z + Math.sin(a) * (1.3 - q * 0.8); }
                    healGeo.attributes.position.needsUpdate = true;
                    healRing.position.set(hp.x, 1.1 + healK * 1.4, hp.z); healRing.scale.setScalar(1 + healK); healRing.material.opacity = 1 - healK;
                }
                drawEcg(u, u > 3300);
                if (u < 1800) { const k = ease(span(u, 0, 1800)); cam = camAt(CLINIC, [lerp(-3.8, -3.4, k), 3.2, lerp(3.8, 3.4, k)], [0.6, 1.0, -0.4], 0.005); }   // تأسيس: الغرفة والسرير والطبيب داخل
                else if (u < 3300) cam = camAt(CLINIC, [-2.2, 2.3, 1.6], [0.3, 1.2, -0.6], 0.004);                                 // العلاج من جهة السرير
                else if (u < 4300) { const k = ease(span(u, 3300, 4300)); cam = camAt(CLINIC, [lerp(-0.7, -0.4, k), 2.3, lerp(-0.7, -0.9, k)], [1.4, 1.8, -1.6], 0.002); }   // لقطة قريبة: شاشة النبض تقوى
                else { const k = ease(span(u, 4300, s.dur)); cam = camAt(CLINIC, [lerp(-2.4, -3.0, k), 2.4, lerp(1.2, 1.8, k)], [0.2, 1.3, -0.9], 0.004); }   // المريض يصحى
            } else if (s.k === 'noheal') {
                // الطبيب ما اختار أحد: لقطة هادية للساحة النايمة
                const k = ease(u / s.dur), [R0, H0] = pull(14, 6.5);
                cam = camAt(ORIGIN, [lerp(1.5, -1.5, k), H0, R0], [0, 1.2, 0], 0);
            } else if (s.k === 'quiet') {
                // ليلة هادية: المافيا يراقب البلدة النايمة من الظلام، ويقرر ينسحب
                const LR = Math.max(11, outerR + 3.2), a = 2.3, out = new THREE.Vector3(Math.cos(a), 0, Math.sin(a));
                mafioso.root.visible = true; standPose(mafioso); mafioso.body.rotation.set(0, 0, 0);
                const creep = ease(span(u, 900, 2600)), turn = ease(span(u, 3600, 4200)), leave = span(u, 4200, s.dur);
                const r = LR + 3 - creep * 3 + leave * 4;
                mafioso.root.position.copy(out).multiplyScalar(r);
                mafioso.root.rotation.set(0, Math.atan2(-out.x, -out.z) + turn * Math.PI, 0);
                if ((u > 900 && u < 2600) || leave > 0) walkPose(mafioso, u / 140, 0.35);
                if (u < 3600) mafioso.body.rotation.x = 0.12;
                const eyeK = ease(span(u, 300, 900)) * (1 - ease(span(u, 4300, s.dur)));
                mafioso.eyes.forEach((e) => { e.material.emissiveIntensity = 0.2 + eyeK * 1.4; e.scale.y = e.userData.sy * (0.25 + ease(span(u, 300, 900)) * 0.75); });
                mafioso.head.rotation.set(0.1, Math.sin(u / 700) * 0.35 * (u > 2600 && u < 3600 ? 1 : 0), 0);
                evilLight.position.copy(mafioso.root.position).add(new THREE.Vector3(0, 2.6, 0)).addScaledVector(out, -1); evilLight.intensity = 10 * eyeK;
                const lift = Math.max(0, outerR - 7.2) * 0.4;
                // لقطة وحدة هادية: من الجهة الثانية للنار، فوق رؤوس النايمين، والمافيا بالظلام قدّام
                // الكاميرا مايلة عن خط النار عشان المافيا يبان جنب النار مو وراها
                const qk = ease(u / s.dur), qr = (Math.max(outerR, 3.4) + 1.5) * lerp(1, 0.92, qk), qa = Math.atan2(-out.z, -out.x) + 0.75;
                const mp = mafioso.root.position;
                cam = camAt(ORIGIN, [Math.cos(qa) * qr, 3.6 + lift, Math.sin(qa) * qr], [mp.x * 0.85, 1.3, mp.z * 0.85], 0);
            } else if (s.k === 'result') {
                // الشروق: الشمس تطلع ورا السور، ولو فيه ضحية الكاميرا تمشي لمكانه
                const vv = s.victim && chars.get(s.victim), [R1, H1] = pull(15.5, 12);
                if (vv && u > 1600) {
                    const k = ease(span(u, 1600, s.dur)), p = seatWorld(vv, tmp), dir = tmp2.copy(p).normalize(), side = new THREE.Vector3(-dir.z, 0, dir.x);
                    const c = p.clone().addScaledVector(dir, -Math.min(3.6, vv.seat.r - 0.8) + k * 0.3).addScaledVector(side, 1.8);
                    cam = camAt(ORIGIN, [c.x, lerp(2.8, 2.2, k), c.z], [p.x, 0.5, p.z], 0);
                } else {
                    const k = ease(u / s.dur);
                    cam = camAt(ORIGIN, [lerp(-0.8, 0.8, k), lerp(H1, H1 - 2, k), lerp(R1, R1 - 1.5, k)], [0, lerp(2.5, 1, k), 0], 0);
                }
            }
        }

        if (!cam) {
            const t = T;
            const V = phase === 'verdict' && G && G.verdict;
            if (!(V && V.id && G.system === 'village')) verdictLook = null;
            if (V && V.id && chars.get(V.id) && G.system === 'village') {
                // نظام القرية (14ث — VERDICT_MS بـmafia-village.js): المطرود يقوم بالتدريج ← يمشي حول النار لقدّام الساحة والكاميرا تتبعه ←
                // يوقف قدّام الكاميرا متوتر ← الكشف (6.4ث، نفس «هل كان من المافيا؟» بشاشة البث) ← يزعل (والمهرّج يفرح) ← يختفي بغبار ← الساحة
                const v = chars.get(V.id), u = now - G.phaseAt, c = v.c, s = v.seat, g = v.group;
                const FZ = 4.1, side = s.x >= 0 ? 1 : -1, PATH_R = 3.1;   // يوقف قدّام النار بمسافة (مو داخلها)
                if (!v.walkPath || v.walkKey !== G.phaseAt) {
                    // المسار: من الكرسي لداخل القوس، ثم حول النار من جهة الكرسي، لين نقطة قدّام النار مواجهة للكاميرا
                    const a0 = s.a, a1 = side > 0 ? Math.PI / 2 : -Math.PI * 1.5, pts = [new THREE.Vector3(s.x, s.y || 0, s.z)];
                    for (let i = 0; i <= 6; i++) { const a = a0 + (a1 - a0) * (i / 6), r = i === 6 ? FZ : PATH_R; pts.push(new THREE.Vector3(Math.cos(a) * r, 0, Math.sin(a) * r)); }
                    v.walkPath = new THREE.CatmullRomCurve3(pts); v.walkKey = G.phaseAt; v.walkLen = v.walkPath.getLength();
                }
                const STAND = 900, W0 = 900, W1 = 5600, REVEAL = VILLAGE_REVEAL, SAD = 7200, FADE0 = 11600, FADE1 = 12600, STRIDE = 0.75;
                const wq = span(u, W0, W1), wk = wq * wq * wq * (wq * (wq * 6 - 15) + 10), pos = v.walkPath.getPointAt(Math.min(1, wk)), tan = v.walkPath.getTangentAt(Math.min(0.999, Math.max(0.001, wk)));
                verdictLook = pos;
                cage.visible = false; setGrey(c, 0);
                c.sit(false);
                // من العالم لإحداثيات مجموعة الكرسي (الكرسي يبقى مكانه، والشخصية تمشي)
                const ry = g.rotation.y, dx = pos.x - g.position.x, dz = pos.z - g.position.z, cs = Math.cos(ry), sn = Math.sin(ry);
                const lx = dx * cs - dz * sn, lz = dx * sn + dz * cs, ly = pos.y - g.position.y;
                const fade = ease(span(u, FADE0, FADE1));
                c.root.visible = fade < 0.999; c.root.position.set(lx, ly, lz); c.root.scale.setScalar(1 - fade * 0.95);
                const walkYaw = Math.atan2(tan.x, tan.z), turn = ease(span(u, W1 - 200, W1 + 400));
                const toCam = Math.atan2(Math.sin(-walkYaw), Math.cos(-walkYaw));   // أقصر لفّة لين يواجه الكاميرا (اتجاه 0)
                c.root.rotation.set(0, walkYaw + toCam * turn - ry, 0);   // آخر المشي يلتفت للكاميرا
                c.body.rotation.x = 0;
                v.tag.position.set(lx, ly + TAG_Y * (1 - fade), lz); v.tag.visible = fade < 0.6;
                const team = V.jester ? 'jester' : V.team;
                if (u < STAND) {   // يقوم من الكرسي بالتدريج (الحوض يرتفع والرجول تتعدّل)، مفزوع ويتلفّت
                    const k = ease(u / STAND);
                    c.legs.forEach((l) => { l.hip.rotation.x = lerp(-Math.PI / 2, 0, k); l.knee.rotation.x = lerp(Math.PI / 2, 0, k); });
                    c.body.position.y = lerp(SIT_Y, 0, k);
                    c.armL.rotation.set(lerp(-0.55, -0.25, k), 0, -0.15); c.armR.rotation.set(lerp(-0.55, -0.25, k), 0, 0.15); c.head.rotation.set(-0.2 * k, Math.sin(u / 110) * 0.22, 0);
                } else if (u < W1) {   // خطوات على قد المسافة اللي قطعها (الرجول ما تتزحلق)، ورأسه شوي تحت
                    const ph = wk * v.walkLen / STRIDE * Math.PI, amp = 0.5 * Math.min(1, wq * 6, (1 - wq) * 6 + 0.15);
                    walkPose(c, ph, amp); c.root.position.y = ly + Math.abs(Math.sin(ph)) * 0.05 * amp; c.head.rotation.set(0.12, 0, 0);
                }
                else if (u < REVEAL) {   // متوتر: يديه قدّامه ورأسه يلتفت يمين ويسار
                    standPose(c); c.armL.rotation.set(-0.7, 0, 0.35); c.armR.rotation.set(-0.7, 0, -0.35); c.head.rotation.set(-0.05, Math.sin(u / 160) * 0.25, 0);
                } else if (team === 'jester') {   // المهرّج فاز: ينط ويرفع يديه
                    standPose(c); c.root.position.y = ly + Math.abs(Math.sin(u / 160)) * 0.5; c.armL.rotation.set(-2.8, 0, -0.3); c.armR.rotation.set(-2.8, 0, 0.3); c.head.rotation.set(-0.15, 0, 0);
                } else if (u < SAD) {   // لحظة الكشف: ينصدم
                    standPose(c); const k = span(u, REVEAL, SAD); c.armL.rotation.set(-1.2 * (1 - k), 0, -0.5); c.armR.rotation.set(-1.2 * (1 - k), 0, 0.5); c.head.rotation.set(-0.25 * (1 - k), 0, 0);
                    c.eyes.forEach((e) => { e.scale.y = e.userData.sy * 1.15; });
                } else {   // يزعل: رأسه تحت، كتوفه نازلة، يديه متدلية، عيونه نص مسكرة، ويتنهّد
                    standPose(c); const sigh = Math.sin(u / 700);
                    c.head.rotation.set(0.26 + sigh * 0.04, Math.sin(u / 1300) * 0.1, 0.1); c.body.rotation.x = 0.08;   // رأسه نازل شوي بس (الوجه والدموع يبانون للكاميرا)
                    c.armL.rotation.set(0.12, 0, -0.02); c.armR.rotation.set(0.12, 0, 0.02); c.torso.scale.y = 1 + sigh * 0.03;
                    c.eyes.forEach((e) => { e.scale.y = e.userData.sy * 0.5; });
                    // دموع: نقطتين زرق تنزل من تحت العيون وتتكرر
                    if (!v.tears) {
                        const tm = new THREE.MeshStandardMaterial({ color: '#7fc8ff', roughness: 0.1, metalness: 0.1, transparent: true, opacity: 0.9 }), par = c.eyes[0].parent;
                        v.tears = [-1, 1].map((sx) => { const t = new THREE.Mesh(new THREE.SphereGeometry(0.06, 10, 8), tm); t.scale.set(1, 1.5, 0.7); t.userData.x = sx * 0.36; par.add(t); return t; });
                    }
                    v.tears.forEach((t, i) => { const q = ((u - SAD) / 1100 + i * 0.5) % 1, y = -0.32 - q * 0.45; t.visible = true; t.position.set(t.userData.x, y, faceZ(t.userData.x, Math.max(-0.9, y), 0.04)); t.material.opacity = 0.9 * (1 - q); });
                }
                if (v.tears && (u < SAD || team === 'jester' || fade > 0.3)) v.tears.forEach((t) => { t.visible = false; });
                // الكشاف يتبعه: أبيض لين الكشف، ثم بلون الفريق (أحمر مافيا · أزرق بريء · بنفسجي مهرّج)
                const spotK = ease(span(u, 80, 500)) * (1 - ease(span(u, FADE0, FADE1 + 400)));
                verdictSpot.color.set(u < REVEAL ? '#fff2cc' : team === 'mafia' ? '#ff4a3d' : team === 'jester' ? '#b678ff' : '#5aa9ff');
                verdictSpot.position.set(pos.x, 10, pos.z + 6);   // الكشاف من قدّام وفوق: يضوّي وجهه verdictSpot.target.position.set(pos.x, 0, pos.z); verdictSpot.intensity = (u < REVEAL ? 200 : 320) * spotK;
                spotBeam.position.set(pos.x, 6, pos.z); spotBeam.material.opacity = 0.07 * spotK;
                const dk = span(u, FADE0, FADE1 + 400);   // غبار وقت الاختفاء
                if (dk > 0 && dk < 1) {
                    dustRing.material.opacity = 0.6 * (1 - dk);
                    for (let i = 0; i < RING; i++) { const d = ringSeed[i], r = 0.4 + d.s * 0.6 * ease(dk); ringPos[i * 3] = pos.x + Math.cos(d.a) * r; ringPos[i * 3 + 1] = d.y * Math.sin(dk * Math.PI); ringPos[i * 3 + 2] = pos.z + Math.sin(d.a) * r; }
                    ringGeo.attributes.position.needsUpdate = true;
                }
                if (!v.walkCues || v.walkCuesKey !== G.phaseAt) {
                    // أصوات المشهد: خطوة مع كل قدم تنزل (نفس حساب الخطوات STRIDE)، وصوت حزين وقت ما يزعل (والمهرّج يحتفل)
                    const cs = [{ t: 0, k: 'whoosh', g: 0.6 }];
                    for (let t = W0, last = 0; t <= W1; t += 20) { const q = span(t, W0, W1), w = q * q * q * (q * (q * 6 - 15) + 10), n = Math.floor(w * v.walkLen / STRIDE); if (n > last) { cs.push({ t, k: 'step', g: 0.45 }); last = n; } }
                    cs.push({ t: REVEAL, k: team === 'mafia' ? 'revealMafia' : 'revealTown' });
                    if (team === 'jester') cs.push({ t: REVEAL + 500, k: 'fanfare', g: 0.6 });
                    else if (team === 'mafia') cs.push({ t: SAD, k: 'mourn', g: 0.8 });   // البريء: صوت كشفه (revealTown) هو نفسه الحزين، فما نكرره
                    cs.push({ t: FADE0, k: 'whoosh', g: 0.5 });
                    v.walkCues = cs; v.walkCuesKey = G.phaseAt;
                }
                runCues('verdict' + G.phaseAt, u, v.walkCues);
                // الكاميرا: اللقطة الثابتة وقت المشي، تقرب عليه قدّام وقت الكشف والزعل، وترجع للساحة بعد ما يختفي
                // اللقطة الواسعة ← تتبعه بهدوء وهو يمشي ← لقطة متوسطة مايلة شوي (جسمه كامل بين لافتة فوق وكرت النتيجة تحت) ← ترجع للساحة
                const wide = frontCam();
                const follow = [pos.x * 0.35, 4.3, Math.max(pos.z, -1) + 10.5, pos.x * 0.7, 0.9, pos.z * 0.6 - 0.6];
                const close = [1.6, 2.0, FZ + 6.2, 0.15, 0.72, FZ];
                const k1 = ease(span(u, W0, W0 + 1600)), k2 = ease(span(u, W1 - 700, W1 + 600)), k3 = ease(span(u, FADE1, FADE1 + 1300));
                cam = wide.map((w, i) => lerp(lerp(lerp(w, follow[i], k1), close[i], k2), w, k3));
            } else if (V && V.id && chars.get(V.id) && now - G.phaseAt < (V.showMs || 0)) {
                // لوحة نتيجة التصويت على الشاشة (showMs): الساحة ثابتة، والمشهد يبدأ بعد ما تختفي
                const v = chars.get(V.id); v.c.root.visible = true; v.c.root.rotation.z = 0; v.c.root.position.set(0, 0, 0); setGrey(v.c, 0);
                front();
            } else if (V && V.id && chars.get(V.id)) {
                // الطرد (12ث، بعد لوحة النتيجة showMs): كشاف ← القفص ينزل من السما ← ارتطام وغبار ← كشف الفريق ← القفص يرتفع بالسلسلة ← لقطة واسعة
                const v = chars.get(V.id), u = now - G.phaseAt - (V.showMs || 0), p = seatWorld(v, tmp), dir = tmp2.copy(p).normalize(), side = new THREE.Vector3(-dir.z, 0, dir.x);
                const hh2 = (amp) => [Math.sin(u / 310) * amp, Math.sin(u / 260) * amp * 0.7, Math.cos(u / 230) * amp * 0.5];
                const at = (c, l, amp) => { const h = hh2(amp == null ? 0.02 : amp); return [c.x + h[0], c.y + h[1], c.z + h[2], l.x, l.y, l.z]; };
                const V3 = (x, y, z) => new THREE.Vector3(x, y, z);
                cage.visible = true;
                const drop = ease(span(u, 1800, 2700)), lift = ease(span(u, 5400, 8400)), spotK = ease(span(u, 80, 500)) * (1 - ease(span(u, 8400, 10500)));
                cage.position.set(p.x, lerp(16, 0, drop) + lift * 16, p.z);
                if (u > 2700 && u < 2900) shake = 0.1;
                v.group.position.y = lift * 16;
                verdictSpot.color.set('#fff2cc'); verdictSpot.position.set(p.x, 12, p.z); verdictSpot.target.position.set(p.x, 0, p.z); verdictSpot.intensity = 220 * spotK;
                spotBeam.position.set(p.x, 6 + lift * 16, p.z); spotBeam.material.opacity = 0.07 * spotK;
                const dk = span(u, 2700, 3700);   // حلقة الغبار
                if (dk > 0 && dk < 1) {
                    dustRing.material.opacity = 0.6 * (1 - dk);
                    for (let i = 0; i < RING; i++) { const d = ringSeed[i], r = 1 + d.s * ease(dk); ringPos[i * 3] = p.x + Math.cos(d.a) * r; ringPos[i * 3 + 1] = d.y * Math.sin(dk * Math.PI); ringPos[i * 3 + 2] = p.z + Math.sin(d.a) * r; }
                    ringGeo.attributes.position.needsUpdate = true;
                }
                // المطرود: خايف ورافع يديه، بعد الارتطام ماسك القضبان، وبالرفع يطالع تحت
                v.c.root.rotation.z = 0; v.c.root.position.set(0, 0, 0); setGrey(v.c, 0); v.c.root.visible = true;
                if (u < 2700) { v.c.armL.rotation.set(-2.6, 0, -0.4); v.c.armR.rotation.set(-2.6, 0, 0.4); v.c.head.rotation.set(-0.35 * drop, Math.sin(u / 120) * 0.15, 0); }
                else { v.c.armL.rotation.set(-1.5, 0, -0.5); v.c.armR.rotation.set(-1.5, 0, 0.5); v.c.head.rotation.set(lift > 0 ? 0.45 : 0, Math.sin(u / 300) * 0.25, 0); }
                v.tag.position.y = TAG_Y;
                runCues('verdict' + G.phaseAt, u, [{ t: 0, k: 'whoosh', g: 0.6 }, { t: 90, k: 'clunk' }, { t: 1850, k: 'fall' }, { t: 2700, k: 'cage' }, { t: 4200, k: V.team === 'mafia' ? 'revealMafia' : 'revealTown' }, { t: 5400, k: 'chain' }]);
                // كاميرا وحدة شبه ثابتة: تقرب شوي وقت الارتطام والكشف، وتطالع فوق مع ارتفاع القفص
                const base = p.clone().addScaledVector(dir, -Math.min(4.2, v.seat.r - 0.8)).addScaledVector(side, 2.4);
                const push = ease(span(u, 2700, 5400)) * 0.6;
                const settle = ease(span(u, 8400, 11000));   // بعد ما يختفي القفص ترجع الكاميرا للساحة
                if (classic) {
                    // نسخة ألعاب أيمن: لقطة واسعة من قدّام الساحة (مثل الكاميرا الأساسية) مايلة على المطرود — القفص والساحة واللاعبين كلهم واضحين
                    const F = frontCam(), k = 0.3 + push * 0.25 * (1 - settle);
                    cam = at(V3(lerp(F[0], p.x, k), lerp(F[1], 3.2, k) + lift * 2 * (1 - settle), lerp(F[2], p.z, k)), V3(lerp(F[3], p.x, 0.75), lerp(1.3, 1.6 + lift * 3, 1 - settle), lerp(F[5], p.z, 0.75)), 0.01);
                } else cam = at(base.clone().addScaledVector(dir, push).add(V3(0, 3.4 + lift * 4 * (1 - settle), 0)), V3(p.x, (u < 2700 ? 2.2 : 1.4) + lift * 11 * (1 - settle), p.z), 0);
            } else if (V) {
                // تعادل/ما أحد طلع: دوران هادي حول النار
                runCues('verdict' + G.phaseAt, now - G.phaseAt, [{ t: 300, k: 'tie' }]);
                front();
            } else if (phase === 'over') {
                confetti.visible = true;
                for (let i = 0; i < CONF; i++) { const s = confSeed[i], y = 12 - ((t * s.sp + s.off) % 12); confPos[i * 3] = s.x + Math.sin(t * 2 + s.w) * 0.5; confPos[i * 3 + 1] = y; confPos[i * 3 + 2] = s.z + Math.cos(t * 2 + s.w) * 0.5; }
                confGeo.attributes.position.needsUpdate = true;
                // ألعاب نارية بلون الفريق الفائز
                const mafiaWin = G.winner === 'mafia', pal = (mafiaWin ? ['#ff3b30', '#ff7a1a', '#ffd0a0', '#b91c1c'] : ['#ffd34d', '#4dc3ff', '#7dff9a', '#c18cff', '#ff7ab6']).map((c) => new THREE.Color(c));
                fireworks.visible = true;
                const ms = t * 1000, cyc = FW * FW_PERIOD;
                for (let b = 0; b < FW; b++) {
                    const age = ((ms - b * FW_PERIOD) % cyc + cyc) % cyc, launching = age < 700, burst = (age - 700) / 2000;
                    const cx = Math.cos(b * 1.9) * 7, cz = Math.sin(b * 1.9) * 7 - 3, cy = 10 + (b % 3) * 1.5, col = pal[b % pal.length];
                    if (age < fwLast[b]) onCue('firework', { pan: Math.max(-0.8, Math.min(0.8, cx / 10)) });   // انطلاق صاروخ جديد
                    fwLast[b] = age;
                    for (let i = 0; i < FWN; i++) {
                        const j = (b * FWN + i) * 3, d = fwDir[b * FWN + i];
                        let x = cx, y = cy, z = cz, a = 0;
                        if (launching) { const q = age / 700; y = lerp(1, cy, ease(q)); a = i < 6 ? 1 : 0; x += (Math.random() - 0.5) * 0.1; }
                        else if (burst < 1) { const r = ease(burst) * 6; x += d[0] * r; y += d[1] * r - burst * burst * 3; z += d[2] * r; a = 1 - burst; }
                        fwPos[j] = x; fwPos[j + 1] = y; fwPos[j + 2] = z;
                        fwCol[j] = col.r * a * 2; fwCol[j + 1] = col.g * a * 2; fwCol[j + 2] = col.b * a * 2;   // ×2 عشان التوهّج يمسكها
                    }
                }
                fwGeo.attributes.position.needsUpdate = true; fwGeo.attributes.color.needsUpdate = true;
                runCues('over' + G.id, now - (G.endedAt || G.phaseAt), [{ t: 150, k: 'fanfare', mafia: mafiaWin }]);
                front(3.5);   // تطالع فوق شوي للألعاب النارية
            } else if (phase === 'night') {
                // جو كل دور ليل (بدون ما يكشف أحد): المافيا = عيون حمرا تحوم بالظلام، الطبيب = توهّج أخضر هادي، المحقق = كشاف يمسح الساحة
                const tn = G && G.turn;
                if (tn === 'mafia' || tn === 'all') {   // الليل المشترك: جو المافيا (عيون حمرا تحوم)
                    const a = t * 0.04 + 1.2, R = Math.max(13, outerR + 4.5);
                    mafioso.root.visible = true; standPose(mafioso); mafioso.body.rotation.set(0.1, 0, 0);
                    mafioso.root.position.set(Math.cos(a) * R, 0, Math.sin(a) * R); mafioso.root.rotation.set(0, Math.atan2(-Math.cos(a), -Math.sin(a)), 0);
                    mafioso.eyes.forEach((e) => { e.material.emissiveIntensity = 1.3 + Math.sin(t * 3) * 0.3; e.scale.y = e.userData.sy; });
                    evilLight.position.set(Math.cos(a) * (R - 1), 2.5, Math.sin(a) * (R - 1)); evilLight.intensity = 9;
                } else if (tn === 'doctor') {
                    healLight.position.set(0, 3, 0); healLight.intensity = 12 + Math.sin(t * 2) * 4;
                } else if (tn === 'detective') {
                    const a = t * 0.45, R = Math.max(3.4, Math.min(outerR, 9));
                    verdictSpot.color.set('#ff3b30'); verdictSpot.position.set(0, 16, 0); verdictSpot.target.position.set(Math.cos(a) * R, 0, Math.sin(a) * R); verdictSpot.intensity = 70;   // كشاف المحقق: أحمر وهادي
                }
                front();
            }
            else front();   // النهار والتصويت واللوبي: نفس اللقطة الثابتة
        }
        if (cam) { camPos.set(cam[0], cam[1], cam[2]); camLook.set(cam[3], cam[4], cam[5]); }   // اللقطات محسوبة من الوقت مباشرة

        // كل تغيّر لقطة أو مرحلة = قطع مباشر للكاميرا (بدون طيران بين الأماكن)
        const shotKey = sh ? 'shot' + sh.s.at : phase + (G ? G.phaseAt : '');
        if (shotKey !== lastShotKey) { lastShotKey = shotKey; if (cam) { camPos.set(cam[0], cam[1], cam[2]); camLook.set(cam[3], cam[4], cam[5]); } else snapNext = true; }
        else if (snapNext) { snapNext = false; camPos.copy(camTarget); camLook.copy(lookTarget); }

        shake *= Math.pow(0.02, dt);
        camera.position.copy(camPos).add(new THREE.Vector3((Math.random() - 0.5) * shake, (Math.random() - 0.5) * shake, (Math.random() - 0.5) * shake));
        camera.lookAt(camLook);
        perf(dt);
        applyViewShift();
        composer.render();
    }
    // وضع خفيف تلقائي: لو متوسط الإطارات نزل تحت 45/ث (بعد أول 3ث) نطفي الظلال والتوهّج وننزل الدقة
    // (نفس فكرة ship3d.js بسفينة النجاة) — الجهاز الضعيف يكمل سلس بدل ما يتقطع
    // opts.lite (جوال اللاعب): يبدأ خفيف على طول — بدون ظلال وتوهّج وبدقة 1، عشان البطارية والحرارة
    let lite = false, pfT = 0, pfN = 0, pfS = 0;
    function perf(dt) {
        if (lite || gfx === 'mid' || gfx === 'high') return;
        if (!opts.lite && gfx === 'auto') {
            pfT += dt; if (pfT < 3) return;
            pfN++; pfS += dt;
            if (pfS < 2) return;
            const fps = pfN / pfS; pfN = 0; pfS = 0;
            if (fps >= 45) return;
        }
        lite = true;
        renderer.shadowMap.enabled = false; bloom.enabled = false; renderer.setPixelRatio(gfx === 'min' ? 0.6 : 1);
        scene.traverse((o) => { if (o.material) (Array.isArray(o.material) ? o.material : [o.material]).forEach((m) => { m.needsUpdate = true; }); });
        resize();
    }
    requestAnimationFrame(frame);

    return {
        shotInfo: () => info,
        /** موضع لاعب على الشاشة (0..1) — لعرض عناصر HTML فوق الشخصية إذا احتجنا */
        setViewShift(f) { viewShiftTarget = Math.max(-0.25, Math.min(0.25, +f || 0)); },
        screenOf(id) { const v = chars.get(id); if (!v) return null; const p = v.group.position.clone(); p.y += 2.5; p.project(camera); return { x: (p.x + 1) / 2, y: (1 - p.y) / 2 }; },
        // إيقاف كامل: يوقف الرسم ويرجّع ذاكرة كرت الشاشة (مهم بالجوال لما يقفل المشهد)
        dispose() { stopped = true; removeEventListener('resize', resize); onAmbience(null); try { composer.dispose && composer.dispose(); } catch (e) { } renderer.dispose(); try { renderer.forceContextLoss(); } catch (e) { } if (renderer.domElement.parentNode) renderer.domElement.parentNode.removeChild(renderer.domElement); }
    };
}
