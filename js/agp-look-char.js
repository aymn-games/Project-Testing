/**
 * شخصيات المافيا (المبنية بالكود) — مشتركة: شاشة بث المافيا (games/mafia/mafia-scene.js)،
 * ومحرر الشخصية بالبروفايل (js/agp-look-studio.js)، وشخصيات اللاعبين بالألعاب ثلاثية الأبعاد (js/agp-vrm-characters.js).
 * الملامح (look) وألوانها بـ games/mafia/mafia-looks.js (window.MafiaLooks).
 * الصفحة تحتاج importmap فيه three (0.160.0) و three/addons/.
 */
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import '../games/mafia/mafia-looks.js';
import { buildStrandHair, hairline, puff, SHORT_CUTS } from './agp-hair-strands.js';

const L = window.MafiaLooks;
const TAU = Math.PI * 2;
function mat(color, opts) { return new THREE.MeshStandardMaterial(Object.assign({ color, roughness: 0.85, metalness: 0 }, opts || {})); }
function mesh(geo, m, x, y, z) { const o = new THREE.Mesh(geo, m); o.position.set(x || 0, y || 0, z || 0); o.castShadow = true; o.receiveShadow = true; return o; }
function canvasTex(w, h, draw) {
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    draw(c.getContext('2d'), w, h);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
    return t;
}

export const CHAR_K = 0.55;   // مقياس الشخصية بساحة المافيا (طولها كامل ~4.1 وحدة ← ~2.2 بالساحة)
export const SIT_Y = 0.3 - 0.78 * CHAR_K;   // الجسم وهو جالس: الحوض (0.78) يركب على الكرسي (ارتفاعه 0.3) والجزمة على الأرض

/**
 * الشخصية (تصميم صاحب المنصة — مقاساتها من صورة التصميم، الوحدة = طول الرجل من الحوض للأرض ÷ 0.78):
 *   رأس كبير (نص طول الشخصية تقريباً) مكعّب بحواف مدوّرة جالس على الصدر بدون رقبة، ووجه مسطّح فيه
 *   عيون سودا بيضاوية بلمعة بيضاء فوق يمين، وخدود وردية على حافة الوجه، وفم صغير؛ شعر قطعة وحدة
 *   (طاقية + غُرّة مستقيمة + جوانب سميكة)؛ صدر أسطواني بلون القميص وزر أصفر كبير وياقة صفرا وحاشية أغمق؛
 *   حزام رفيع وتنورة عريضة (تسريحات البنات) أو شورت؛ أكمام بيضاء طويلة بأساور صفرا؛ رجول قصيرة سميكة
 *   بجوارب بيضاء طويلة وجزمة سودا كبيرة مقدمتها ونعلها بيض.
 * opts.outfit = 'doctor'|'detective'|'shadow' للشخصيات الخاصة. opts.lite = الحلقات البعيدة (مثلثات أقل).
 * يرجع {root, body, head, armL, armR, legs, eyes, mats, torso, sit(bool)} — root أصله عند الأرض.
 */
const NECK = 0.16;   // طول الرقبة الظاهر (بوحدات الشخصية) — لافتة الاسم مرفوعة بنفس المقدار (TAG_Y)
const HEAD_W = 1.86, HEAD_H = 1.88, HEAD_D = 1.5;   // الرأس: بيضاوي مدوّر (أنصاف أقطاره HEAD_*/2)
const HR = { x: HEAD_W / 2, y: HEAD_H / 2, z: HEAD_D / 2 };
/** نقطة على سطح الوجه (x,y من مركز الرأس) — للعيون والخدود والفم على الرأس المدوّر */
/** يدوّر قطعة على الوجه عشان تلصق على سطح الرأس المدوّر (باتجاه العمودي على السطح) */
function onFace(o) { const p = o.position, nx = p.x / HR.x ** 2, ny = p.y / HR.y ** 2, nz = p.z / HR.z ** 2; o.rotation.set(-Math.atan2(ny, nz), Math.atan2(nx, nz), 0, 'YXZ'); return o; }
function faceZ(x, y, out) { const k = 1 - (x / HR.x) ** 2 - (y / HR.y) ** 2; return HR.z * Math.sqrt(Math.max(0.02, k)) + (out || 0); }
const BANG_Y = 0.36;   // خط الغُرّة المستقيم (فوق العيون، من مركز الرأس)
const HAIR_CUT = Math.acos(BANG_Y / (HR.y + 0.08));   // زاوية قص قشرة الشعر عند خط الغُرّة
/** أسطوانة بحواف مدوّرة (بدل الحواف الحادة): مقطع جانبي فيه ربع دائرة عند كل حافة، ملفوف حول المحور */
function roundCyl(rTop, rBot, h, bevel, seg) {
    const b = Math.min(bevel, h / 2 - 0.001, rTop - 0.001, rBot - 0.001), pts = [], Q = 5;
    pts.push(new THREE.Vector2(0.0001, -h / 2));
    for (let i = 0; i <= Q; i++) { const a = -Math.PI / 2 + (i / Q) * Math.PI / 2; pts.push(new THREE.Vector2(rBot - b + Math.cos(a) * b, -h / 2 + b + Math.sin(a) * b)); }
    for (let i = 0; i <= Q; i++) { const a = (i / Q) * Math.PI / 2; pts.push(new THREE.Vector2(rTop - b + Math.cos(a) * b, h / 2 - b + Math.sin(a) * b)); }
    pts.push(new THREE.Vector2(0.0001, h / 2));
    return new THREE.LatheGeometry(pts, seg || 24);
}
/** إحداثيات الرسمة من قدّام (x,y ← u,v) — للعين: الرسمة تنطبع على وجهها الأمامي بدون مط */
function planarUV(g) {
    const P = g.attributes.position, uv = g.attributes.uv, bb = (g.computeBoundingBox(), g.boundingBox);
    for (let i = 0; i < P.count; i++) uv.setXY(i, (P.getX(i) - bb.min.x) / (bb.max.x - bb.min.x), (P.getY(i) - bb.min.y) / (bb.max.y - bb.min.y));
    return g;
}
/**
 * رسمة العين: بياض رفيع، وقزحية كبيرة (تعبّي أغلب العين) بحلقة غامقة وتدرّج أفتح تحت وخطوط شعاعية،
 * وبؤبؤ أسود، ولمعة صغيرة تحت، وظل الجفن فوق. (اللمعة الكبيرة فوق قطعة لحالها)
 */
/**
 * حد العين: حلقة غامقة حول الجزء الظاهر من العين (العين نصها داخل الرأس)، أعرض فوق (خط الرموش) ورفيعة تحت،
 * وطرفها الفوقاني برا يطلع شوي (رمش). بإحداثيات العين قبل مقاسها.
 */
function eyeRimGeo() {
    const IN = 0.145 * 0.8, N = 64, sh = new THREE.Shape(), hole = new THREE.Path();
    const t = (a) => { const up = Math.max(0, Math.sin(a)), dn = Math.max(0, -Math.sin(a)); return 0.016 + 0.034 * up * up - 0.009 * dn; };
    for (let i = 0; i <= N; i++) { const a = i / N * TAU, r = IN + t(a); const x = Math.cos(a) * r, y = Math.sin(a) * r; i ? sh.lineTo(x, y) : sh.moveTo(x, y); }
    for (let i = 0; i <= N; i++) { const a = -i / N * TAU, x = Math.cos(a) * IN * 0.96, y = Math.sin(a) * IN * 0.96; i ? hole.lineTo(x, y) : hole.moveTo(x, y); }
    sh.holes.push(hole);
    return new THREE.ShapeGeometry(sh, 2);
}
let EYE_TEX = null;
function eyeTex() {
    if (EYE_TEX) return EYE_TEX;
    EYE_TEX = canvasTex(256, 256, (ctx, w, h) => {
        ctx.fillStyle = '#fbf8f4'; ctx.fillRect(0, 0, w, h);
        const cx = w * 0.5, cy = h * 0.47, R = w * 0.4;
        // القزحية: من غامق عند الحافة لبني دافي بالنص، وأفتح تحت
        let g = ctx.createRadialGradient(cx, cy + R * 0.35, R * 0.1, cx, cy, R);
        g.addColorStop(0, '#b07a4c'); g.addColorStop(0.45, '#7a4b2e'); g.addColorStop(0.8, '#3f2618'); g.addColorStop(1, '#1d120c');
        ctx.fillStyle = g; ctx.beginPath(); ctx.arc(cx, cy, R, 0, Math.PI * 2); ctx.fill();
        // خطوط شعاعية خفيفة (نسيج القزحية)
        ctx.save(); ctx.beginPath(); ctx.arc(cx, cy, R * 0.95, 0, Math.PI * 2); ctx.clip();
        for (let i = 0; i < 70; i++) { const a = i / 70 * Math.PI * 2, l = 0.35 + (i * 37 % 11) / 22; ctx.strokeStyle = i % 2 ? 'rgba(255,220,170,.10)' : 'rgba(20,10,5,.16)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(cx + Math.cos(a) * R * 0.32, cy + Math.sin(a) * R * 0.32); ctx.lineTo(cx + Math.cos(a) * R * (0.32 + l * 0.6), cy + Math.sin(a) * R * (0.32 + l * 0.6)); ctx.stroke(); }
        ctx.restore();
        ctx.lineWidth = w * 0.025; ctx.strokeStyle = '#140c08'; ctx.beginPath(); ctx.arc(cx, cy, R * 0.985, 0, Math.PI * 2); ctx.stroke();   // حلقة القزحية
        ctx.fillStyle = '#0b0708'; ctx.beginPath(); ctx.arc(cx, cy, R * 0.42, 0, Math.PI * 2); ctx.fill();   // البؤبؤ
        ctx.fillStyle = 'rgba(255,255,255,.85)'; ctx.beginPath(); ctx.ellipse(cx - R * 0.42, cy + R * 0.5, R * 0.13, R * 0.09, -0.5, 0, Math.PI * 2); ctx.fill();   // لمعة صغيرة تحت
        // ظل الجفن فوق
        g = ctx.createLinearGradient(0, 0, 0, h * 0.35); g.addColorStop(0, 'rgba(60,30,40,.32)'); g.addColorStop(1, 'rgba(60,30,40,0)');
        ctx.fillStyle = g; ctx.fillRect(0, 0, w, h * 0.35);
    });
    // الرسمة مقلوبة (canvas من فوق لتحت، وv من تحت لفوق)
    EYE_TEX.flipY = true;
    return EYE_TEX;
}
const CHAR_GEO = {};
function charGeo(lo) {
    const k = lo ? 'lo' : 'hi';
    if (CHAR_GEO[k]) return CHAR_GEO[k];
    const s = lo ? 1 : 3, r = lo ? 8 : 18;
    CHAR_GEO[k] = {
        head: new THREE.SphereGeometry(1, r * 2, r + 4),
        eye: new THREE.SphereGeometry(0.145, r + 8, r + 4),
        eyeP: planarUV(new THREE.SphereGeometry(0.145, r + 16, r + 8)),   // العين برسمتها (إسقاط من قدّام)
        eyeRim: eyeRimGeo(),
        shine: new THREE.SphereGeometry(0.045, 12, 10),
        cheek: new THREE.SphereGeometry(0.1, r + 8, r + 4),
        hairTop: new RoundedBoxGeometry(HEAD_W + 0.5, 0.78, HEAD_D + 0.14, s + 2, 0.3),
        // الشعر قشرة بيضاوية فوق الرأس: الجزء اللي فوق خط الغُرّة كامل، والخلف ينزل تحت
        hairCap: new THREE.SphereGeometry(1, lo ? 16 : 30, lo ? 8 : 14, 0, TAU, 0, HAIR_CUT),
        hairBack: (to) => new THREE.SphereGeometry(1, r * 2, r + 4, Math.PI, Math.PI, HAIR_CUT - 0.02, to - HAIR_CUT + 0.02),
        bangs: new RoundedBoxGeometry(HEAD_W + 0.08, 0.55, 0.12, s, 0.05),
        side: (h) => new RoundedBoxGeometry(0.4, h, HEAD_D * 0.78, s + 1, 0.18),
        back: (h) => new RoundedBoxGeometry(HEAD_W + 0.2, h, 0.3, s, 0.12),
        torso: roundCyl(0.42, 0.43, 0.71, 0.1, r + 8),
        hem: roundCyl(0.445, 0.445, 0.1, 0.045, r + 8),
        band: roundCyl(0.45, 0.45, 0.2, 0.06, r + 8),
        ruff: roundCyl(0.33, 0.39, 0.1, 0.045, r + 8),
        bow: new RoundedBoxGeometry(0.2, 0.07, 0.05, 1, 0.02),
        puff: new THREE.SphereGeometry(0.2, r, r - 4),
        forearm: roundCyl(0.12, 0.13, 0.5, 0.06, r),
        collar: new THREE.TorusGeometry(0.32, 0.055, 6, r + 6),
        button: new THREE.SphereGeometry(0.14, r, r - 4),
        belt: roundCyl(0.445, 0.445, 0.08, 0.035, r + 8),
        skirt: roundCyl(0.43, 0.65, 0.47, 0.07, r + 8),
        shorts: roundCyl(0.43, 0.46, 0.3, 0.07, r + 8),
        shoulder: new THREE.SphereGeometry(0.16, r - 4, r - 6),
        sleeve: new THREE.CylinderGeometry(0.16, 0.16, 0.8, r - 4),
        cuff: roundCyl(0.19, 0.19, 0.11, 0.045, r),
        hand: new THREE.SphereGeometry(0.145, r - 4, r - 6),
        thigh: roundCyl(0.16, 0.16, 0.36, 0.06, r),
        sock: roundCyl(0.165, 0.165, 0.3, 0.05, r),
        rim: roundCyl(0.18, 0.18, 0.08, 0.035, r),
        shoe: new RoundedBoxGeometry(0.42, 0.26, 0.52, s, 0.12),
        sole: new RoundedBoxGeometry(0.43, 0.06, 0.55, s, 0.03),
        toe: new RoundedBoxGeometry(0.38, 0.13, 0.17, s, 0.06),
        tail: new THREE.CapsuleGeometry(0.2, 1.1, 3, r - 4),
        tie: new THREE.SphereGeometry(0.13, r - 4, r - 6),
        bun: new THREE.SphereGeometry(0.3, r, r - 4),
        blob: new THREE.SphereGeometry(0.27, r - 4, r - 6),
        visor: new RoundedBoxGeometry(1.2, 0.07, 0.55, 1, 0.03),
        // اللبس (look.outfit)
        robe: roundCyl(0.445, 0.53, 1.22, 0.08, r + 8),
        collar2: roundCyl(0.3, 0.32, 0.1, 0.04, r + 8),
        placket: new RoundedBoxGeometry(0.09, 0.36, 0.03, 1, 0.012),
        stud: new THREE.SphereGeometry(0.022, 8, 6),
        pocket: new RoundedBoxGeometry(0.46, 0.2, 0.06, s, 0.03),
        hoodRoll: new THREE.TorusGeometry(0.3, 0.1, 10, r + 6),
        string: roundCyl(0.016, 0.016, 0.2, 0.008, 6),
        shirtFront: new RoundedBoxGeometry(0.28, 0.68, 0.08, s, 0.035),
        lapel: new RoundedBoxGeometry(0.09, 0.34, 0.03, 1, 0.012),
        flap: new RoundedBoxGeometry(0.18, 0.05, 0.04, 1, 0.015),
        neck: roundCyl(0.17, 0.2, NECK + 0.3, 0.04, r)
    };
    CHAR_GEO[k].skirtF = folded(CHAR_GEO[k].skirt, 10, 0.06, 0.2, -0.235);   // تنورة بطيّات
    CHAR_GEO[k].robeF = folded(CHAR_GEO[k].robe, 12, 0.03, 0.2, -0.61);    // ثوب بطيّات تحت
    return CHAR_GEO[k];
}
// ---------------------------------------------------------------- القماش (طيّات + حركة)
/** طيّات ثابتة على قطعة ملفوفة (تنورة/ثوب): تموّج حول المحور يزيد لتحت (من yTop لين yBot)، والظل يطلع من الشكل نفسه */
function folded(geo, freq, amp, yTop, yBot) {
    const g = geo.clone(), P = g.attributes.position;
    for (let i = 0; i < P.count; i++) {
        const x = P.getX(i), y = P.getY(i), z = P.getZ(i), r = Math.hypot(x, z);
        if (r < 1e-4) continue;
        const w = Math.max(0, Math.min(1, (yTop - y) / (yTop - yBot))), f = 1 + Math.sin(Math.atan2(x, z) * freq) * amp * w * w;
        P.setXYZ(i, x * f, y, z * f);
    }
    g.computeVertexNormals(); return g;
}
/** ملمس نسيج خفيف (bump) مشترك لكل الأقمشة */
let WEAVE = null;
function weave() {
    if (WEAVE) return WEAVE;
    WEAVE = canvasTex(64, 64, (ctx) => {
        ctx.fillStyle = '#808080'; ctx.fillRect(0, 0, 64, 64);
        for (let y = 0; y < 64; y += 2) for (let x = 0; x < 64; x += 2) { const v = 118 + (((x >> 1) + (y >> 1)) % 2 ? 22 : -22) + ((x * 7 + y * 13) % 9) - 4; ctx.fillStyle = `rgb(${v},${v},${v})`; ctx.fillRect(x, y, 2, 2); }
    });
    WEAVE.wrapS = WEAVE.wrapT = THREE.RepeatWrapping; WEAVE.repeat.set(6, 6);
    return WEAVE;
}
/**
 * قماش يتحرك (بالـGPU، بدون نسخ للمجسم): كل نقطة تحت yTop تتمرجح بوزن يزيد لين yBot (المربوط بالخصر ثابت والطرف حر):
 * تموّج حول القطعة (نسيم/حركة)، ومرجحة عكس اتجاه الحركة (يتأخر ورا الجسم)، وانفراد لما الشخصية تنزل من نطّة.
 * k = تصحيح المقاس (لو القطعة مكبّرة). swayHair() يحرّك القيم كل فريم.
 */
function clothify(m, yTop, yBot, k) {
    const u = { uT: { value: 0 }, uTop: { value: yTop }, uBot: { value: yBot }, uRip: { value: 0 }, uFlare: { value: 0 }, uSway: { value: new THREE.Vector3() } };
    m.onBeforeCompile = (sh) => {
        Object.assign(sh.uniforms, u);
        sh.vertexShader = 'uniform float uT, uTop, uBot, uRip, uFlare; uniform vec3 uSway;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
            float cw = clamp((uTop - transformed.y) / (uTop - uBot), 0.0, 1.0); cw *= cw;
            float cph = atan(transformed.x, transformed.z + 1e-5);   // atan(0,0) غير معرّف
            float crip = sin(cph * 7.0 + uT * 2.3) * 0.6 + sin(cph * 10.0 - uT * 1.7 + 1.3) * 0.4;
            transformed.xz += transformed.xz * cw * (crip * uRip + uFlare);
            transformed += uSway * cw;`);
    };
    m.customProgramCacheKey = () => 'agp-cloth';
    u.k = k || 1;
    return u;
}

function buildChar(look, opts) {
    opts = opts || {};
    const G = charGeo(!!opts.lite);
    const C = L.colors(look);
    const shadow = opts.outfit === 'shadow';
    const S = (c, o) => mat(c, Object.assign({ roughness: 0.6 }, o || {}));
    const outfitC = opts.outfit === 'doctor' ? '#f4f6f8' : opts.outfit === 'detective' ? '#8a6a45' : shadow ? '#0b0b10' : C.shirt;
    const skinM = shadow ? S('#0b0b10', { roughness: 1 }) : S(C.skin, { roughness: 0.75 });
    const outfitM = S(outfitC), hemM = S(new THREE.Color(outfitC).multiplyScalar(0.72).getStyle());
    const lowC = shadow ? '#0b0b10' : opts.outfit === 'doctor' ? '#2c8f86' : opts.outfit === 'detective' ? '#4a3a2a' : C.pants;
    const lowM = S(lowC), beltM = S(new THREE.Color(lowC).multiplyScalar(0.78).getStyle());
    const sleeveM = S(shadow ? '#0b0b10' : opts.outfit ? outfitC : '#f6f3ec');
    const goldM = S(shadow ? '#0b0b10' : '#f2c230', { roughness: 0.45 });
    const sockM = S(shadow ? '#0b0b10' : '#f8fafc'), shoeM = S(shadow ? '#000' : '#18181f', { roughness: 0.4 }), toeM = S(shadow ? '#000' : '#f8fafc');
    const hairM = S(C.hair, { roughness: 0.48, side: THREE.DoubleSide });   // لمعة خفيفة مثل الشعر
    const mats = [skinM, outfitM, hemM, lowM, beltM, sleeveM, goldM, sockM, shoeM, toeM, hairM];
    const cloth = [];   // القطع اللي تتحرك (clothify)
    // قماش يتحرك: نسخة من المادة بحركة على مقاس القطعة (عشان باقي القطع بنفس اللون تبقى ثابتة)
    const flow = (m, yTop, yBot, k) => { if (opts.lite) return m; const c2 = m.clone(); cloth.push(clothify(c2, yTop, yBot, k)); mats.push(c2); return c2; };
    const add = (geo, m, x, y, z, par) => { const o = mesh(geo, m, x, y, z); par.add(o); return o; };

    const root = new THREE.Group(), body = new THREE.Group(); body.scale.setScalar(CHAR_K); root.add(body);
    const style = opts.outfit ? (opts.outfit === 'detective' ? 'fedora' : opts.outfit === 'doctor' ? 'surgeon' : 'hood') : C.style;
    const girl = !opts.outfit && C.girl;   // بنت: البلوزة مع تنورة (الولد شورت)

    // نوع اللبس (look.outfit — MafiaLooks.OUTFITS): 0 بلوزة · 1 ثوب · 2 هودي · 3 جاكيت · 4 فستان. الشخصيات الخاصة (opts.outfit) لها لبسها
    const wear = opts.outfit ? -1 : C.outfit;
    const whiteM = shadow ? outfitM : S('#f3efe6', { roughness: 0.7 }), creamM = shadow ? outfitM : S('#dcd6c8', { roughness: 0.7 });
    const accM = shadow ? outfitM : opts.outfit ? outfitM : S(outfitC, { roughness: 0.6 });
    mats.push(whiteM, creamM, accM);
    // ملمس نسيج خفيف على كل الأقمشة (مو على البشرة والشعر والجزمة)
    if (!opts.lite && !shadow) [outfitM, hemM, lowM, beltM, sleeveM, whiteM, creamM, accM].forEach((m) => { m.bumpMap = weave(); m.bumpScale = 0.35; m.roughness = Math.max(m.roughness, 0.78); });
    // الرجول: الفخذ من الحوض، والركبة محور للساق (جلوس = فخذ للأمام وساق للأسفل).
    // الثوب يغطيها بلونه (لو جلس يبان القماش على حضنه)، والهودي والجاكيت ببنطلون طويل، والباقي رجول وجوارب بيض
    const legM = wear === 1 ? outfitM : (wear === 2 || wear === 3) ? lowM : skinM;
    const sockLegM = wear === 1 ? outfitM : (wear === 2 || wear === 3) ? lowM : sockM;
    const legs = [-0.19, 0.19].map((x) => {
        const hip = new THREE.Group(); hip.position.set(x, 0.78, 0); body.add(hip);
        add(G.thigh, legM, 0, -0.16, 0, hip);
        const knee = new THREE.Group(); knee.position.y = -0.31; hip.add(knee);
        add(G.sock, sockLegM, 0, -0.13, 0, knee);
        add(G.rim, (wear === 2 || wear === 3) ? beltM : sockLegM, 0, -0.02, 0, knee);
        add(G.shoe, shoeM, 0, -0.36, 0.06, knee);
        add(G.toe, toeM, 0, -0.39, 0.27, knee);
        add(G.sole, toeM, 0, -0.47, 0.06, knee);
        return { hip, knee };
    });
    let torso, robe = null;
    const extraSway = [];
    // الكم: قصير منفوخ بسوار ملوّن وتحته الذراع (sleeve=false)، أو طويل لين الرسغ بلون اللبس (sleeve=true)
    const arm = (s, long, sleeveCol, cuffCol) => {
        const g = new THREE.Group(); g.position.set(s * 0.5, 1.97, 0); body.add(g);
        if (long) {
            add(G.puff, sleeveCol, 0, -0.22, 0, g).scale.set(0.8, 1.5, 0.8);
            add(G.forearm, sleeveCol, 0, -0.66, 0, g).scale.set(1.12, 0.85, 1.12);
            add(G.cuff, cuffCol, 0, -0.84, 0, g).scale.set(0.82, 0.8, 0.82);
        } else {
            add(G.puff, sleeveCol, 0, -0.22, 0, g).scale.set(0.85, 1.55, 0.85);
            add(G.cuff, cuffCol, 0, -0.5, 0, g);
            add(G.forearm, opts.outfit ? sleeveM : skinM, 0, -0.72, 0, g).scale.set(1, 0.6, 1);
        }
        add(G.hand, skinM, 0, -0.92, 0, g);
        g.rotation.z = s * 0.06; return g;
    };
    let armL, armR;
    if (wear === 1) {
        // الثوب: قطعة وحدة بلون اللبس لين الكعب، ياقة قايمة صغيرة، وسحّاب أزرار قدّام، وأكمام طويلة بكبك
        torso = add(G.torso, outfitM, 0, 1.68, 0, body);
        robe = add(G.robeF, flow(outfitM, 0.15, -0.61), 0, 0.82, 0, body);
        add(G.collar2, outfitM, 0, 2.08, 0, body).scale.set(0.82, 1.3, 0.82);   // ياقة الثوب قايمة حول الرقبة
        add(G.placket, hemM, 0, 1.84, 0.425, body);
        [1.92, 1.8].forEach((y) => add(G.stud, goldM, 0, y, 0.45, body));
        armL = arm(-1, true, outfitM, outfitM); armR = arm(1, true, outfitM, outfitM);
    } else if (wear === 2) {
        // الهودي: بلون اللبس وحافة مضلّعة أغمق، جيب كنغر قدّام، قبعة الهودي ملفوفة ورا الرقبة، وخيطين؛ وبنطلون طويل
        torso = add(G.torso, outfitM, 0, 1.68, 0, body);
        add(G.hem, hemM, 0, 1.33, 0, body).scale.set(1.04, 1.4, 1.04);
        add(G.pocket, hemM, 0, 1.5, 0.405, body);
        const hood = add(G.hoodRoll, outfitM, 0, 2.02, -0.1, body); hood.rotation.x = Math.PI / 2 + 0.25; hood.scale.set(1, 1.05, 0.8);
        [-1, 1].forEach((s2) => { const pv = new THREE.Group(); pv.position.set(s2 * 0.09, 1.96, 0.43); body.add(pv); add(G.string, whiteM, 0, -0.1, 0, pv); extraSway.push({ g: pv, amp: 0.12, ph: s2 * 1.7, sp: 1.6 }); });   // الخيطين يتمرجحون
        add(G.shorts, lowM, 0, 1.08, 0, body);
        armL = arm(-1, true, outfitM, hemM); armR = arm(1, true, outfitM, hemM);
    } else if (wear === 3) {
        // قميص وجاكيت: جاكيت مفتوح بلون اللبس، وتحته قميص أبيض يبان قدّام بياقته، وطيّتين للجاكيت؛ وبنطلون بحزام
        torso = add(G.torso, outfitM, 0, 1.68, 0, body);
        add(G.hem, hemM, 0, 1.33, 0, body).scale.set(1.04, 1.1, 1.04);
        add(G.shirtFront, whiteM, 0, 1.68, 0.385, body);
        add(G.ruff, whiteM, 0, 2.03, 0, body).scale.set(0.95, 1, 0.95);
        [-1, 1].forEach((s2) => { const lp = add(G.lapel, hemM, s2 * 0.13, 1.84, 0.425, body); lp.rotation.set(-0.12, 0, s2 * 0.32); });
        add(G.shorts, lowM, 0, 1.08, 0, body);
        add(G.belt, beltM, 0, 1.25, 0, body);
        [1.74, 1.56].forEach((y) => add(G.stud, shoeM, 0.17, y, 0.43, body).scale.setScalar(1.6));   // أزرار الجاكيت
        [-1, 1].forEach((s2) => { const fl = add(G.flap, hemM, s2 * 0.25, 1.45, 0.385, body); fl.rotation.y = s2 * 0.5; });   // غطا الجيبين
        armL = arm(-1, true, outfitM, whiteM); armR = arm(1, true, outfitM, whiteM);
    } else if (wear === 4) {
        // الفستان: قطعة وحدة بلون اللبس بتنورة واسعة، ياقة وفيونكة وشريطة خصر بيضاء، وأكمام منفوخة
        torso = add(G.torso, outfitM, 0, 1.68, 0, body);
        add(G.ruff, whiteM, 0, 2.03, 0, body);
        [-1, 1].forEach((s2) => { const bw = add(G.bow, whiteM, s2 * 0.1, 1.93, 0.42, body); bw.rotation.set(0.1, 0, -s2 * 0.5); });
        add(G.belt, whiteM, 0, 1.31, 0, body).scale.set(1.01, 1.4, 1.01);
        add(G.skirtF, flow(outfitM, 0.2, -0.235), 0, 0.98, 0, body).scale.set(1.1, 1.15, 1.1);
        add(G.hem, flow(whiteM, 10, 9, 1.1 / 1.62), 0, 0.72, 0, body).scale.set(1.62, 0.6, 1.62);   // الحافة تمشي مع طرف التنورة
        armL = arm(-1, false, outfitM, whiteM); armR = arm(1, false, outfitM, whiteM);
    } else {
        // البلوزة (تصميم صاحب المنصة): بيضاء، وعليها حزام عريض بلون قميص اللاعب، وياقة مكشكشة وفيونكة
        // بنفس اللون، وشريط أوف وايت تحت، والتنورة أو الشورت. الكم قصير منفوخ بسوار ملوّن، وتحته الذراع والكف
        torso = add(G.torso, opts.outfit ? outfitM : whiteM, 0, 1.68, 0, body);
        add(G.band, accM, 0, 1.66, 0, body);
        add(G.hem, creamM, 0, 1.33, 0, body).scale.set(1.04, 1.4, 1.04);
        add(G.ruff, accM, 0, 2.03, 0, body);
        if (!opts.outfit) [-1, 1].forEach((s2) => { const bw = add(G.bow, accM, s2 * 0.1, 1.93, 0.42, body); bw.rotation.set(0.1, 0, -s2 * 0.5); });
        add(G.belt, beltM, 0, 1.27, 0, body);
        if (girl) add(G.skirtF, flow(lowM, 0.2, -0.235), 0, 0.98, 0, body);
        else add(G.shorts, lowM, 0, 1.08, 0, body);
        armL = arm(-1, false, opts.outfit ? sleeveM : whiteM, accM); armR = arm(1, false, opts.outfit ? sleeveM : whiteM, accM);
    }

    // الرأس: يدور من الذقن (head) والمحتوى فوقه (hc = مركز الرأس)
    // الرقبة: قطعة قصيرة بلون البشرة بين الياقة والرأس (الرأس مرفوع بطولها NECK)، وطرفها الفوقاني داخل الرأس المدوّر
    add(G.neck, skinM, 0, 2.03 + NECK / 2 + 0.07, 0, body);
    const head = new THREE.Group(); head.position.y = 2.04 + NECK; body.add(head);
    const hc = new THREE.Group(); hc.position.y = HEAD_H / 2 + 0.02; head.add(hc);   // الرأس مرفوع شوي عن الياقة
    add(G.head, skinM, 0, 0, 0, hc).scale.set(HR.x, HR.y, HR.z);
    const eyeM = shadow ? mat('#ff0000', { emissive: '#ff0000', emissiveIntensity: 1 }) : S('#2a2130', { roughness: 0.35 });
    const shineM = new THREE.MeshBasicMaterial({ color: '#ffffff' });
    const eyeTexM = shadow || opts.lite ? null : S('#ffffff', { map: eyeTex(), roughness: 0.22 }), eyeRimM = S('#1c1219', { roughness: 0.5 });
    const cheekM = S('#f2a19c', { roughness: 0.8 });   // خدود وردية بيضاوية
    if (!shadow) mats.push(cheekM);
    const eyes = [];
    [-1, 1].forEach((s) => {
        if (shadow || opts.lite) {   // الظل (عيون حمرا تضوي) والحلقات البعيدة: العين القديمة البسيطة
            const e = onFace(add(G.eye, eyeM, s * 0.33, -0.17, faceZ(s * 0.33, -0.17, -0.02), hc)); e.scale.set(1, 1.25, 0.3); e.userData.sy = 1.25; eyes.push(e);
            return;
        }
        // العين: كرة مسطّحة عليها رسمة (بياض رفيع + قزحية كبيرة + بؤبؤ)، وحولها حد غامق أعرض فوق (خط الرموش).
        // الحد ابن العين، فالرمشة (scale.y) تقفلهم سوا
        const e = onFace(add(G.eyeP, eyeTexM, s * 0.33, -0.16, faceZ(s * 0.33, -0.16, -0.025), hc)); e.scale.set(1.2, 1.42, 0.3); e.userData.sy = 1.42; eyes.push(e);
        const rim = mesh(G.eyeRim, eyeRimM, 0, 0, 0.1); rim.castShadow = false; e.add(rim);   // على الجلد، ويغطي طرف العين شوي
        const sh = new THREE.Mesh(G.shine, shineM); sh.position.set(s * 0.33 + 0.06, -0.085, faceZ(s * 0.33 + 0.06, -0.085, 0.03)); sh.scale.setScalar(1.15); hc.add(sh); sh.userData.sy = 1; eyes.push(sh);
        const ck = onFace(add(G.cheek, cheekM, s * 0.6, -0.4, faceZ(s * 0.6, -0.4, -0.02), hc)); ck.scale.set(1.3, 0.75, 0.2); ck.castShadow = false;
    });
    let mouth = null;
    if (!shadow) { mouth = onFace(add(G.cheek, S('#e0704f', { roughness: 0.5 }), 0, -0.46, faceZ(0, -0.46, -0.006), hc)); mouth.scale.set(0.85, 0.32, 0.18); }   // فم صغير ناعم

    const hairSway = buildHair(hc, style, hairM, mats, G, shadow ? '#0b0b10' : C.shirt, opts, flow).concat(extraSway);
    // زينة الشعر: كل اللي مفعّلة بلونها. مع الكاب والشماغ النظارة بس (الباقي فوق الرأس)
    if (!opts.outfit) hairSway.push(...hairAcc(hc, C.accs.filter((a) => a.k === 7 || (style !== 5 && style !== 6)), style, mats, !!opts.lite));

    // الشخصية ترمي ظلها على الأرض بس، وما تستقبل ظل من نفسها: ظل الشعر كان يغمّق الوجه (رمادي)
    // ويطلع خطوط كثيفة على الشعر (shadow acne). الحلقات البعيدة (فوق 25 لاعب): بدون ظلال أبداً عشان الأداء
    root.traverse((o) => { o.receiveShadow = false; if (opts.lite) o.castShadow = false; });
    root.userData.base = mats.map((m) => m.color.clone());
    const c = { root, body, head, hc, armL, armR, legs, eyes, mouth, mats, torso, robe, sitY: SIT_Y, hairSway, cloth };
    c.sit = (on) => {
        c.sitY = on ? SIT_Y : 0; body.position.y = c.sitY;
        legs.forEach((l) => { l.hip.rotation.x = on ? -Math.PI / 2 : 0; l.knee.rotation.x = on ? Math.PI / 2 : 0; });
        // الثوب: وهو جالس ينتهي عند الحضن (والفخذين بلونه) بدل ما يخترق الكرسي لين الأرض
        if (robe) { robe.scale.y = on ? 0.56 : 1; robe.position.y = on ? 1.09 : 0.82; }
    };
    c.sit(true);
    return c;
}

/** حركة الشعر: كل خصلة (والذيلين) تتمرجح بهدوء من جذرها، وأقوى لما الشخصية تتحرك (k = شدة إضافية) */
const _q = new THREE.Quaternion(), _v = new THREE.Vector3();
function swayHair(c, T, k) {
    if (!c.hairSway) return;
    const m = 1 + (k || 0);
    if (c.cloth && c.cloth.length) swayCloth(c, T, k || 0, m);
    c.hairSway.forEach((h) => {
        if (h.sim) { h.sim(T, m); return; }   // الشعر الحقيقي: فيزياء (agp-hair-strands.js)
        const a = h.amp * m, t = T * h.sp + h.ph;
        h.g.rotation.set(Math.sin(t) * a * 0.6, 0, Math.sin(t * 0.83 + 1.1) * a + (h.side ? h.side * a * 0.3 : 0));
    });
}

/**
 * حركة القماش: سرعة الشخصية من موقعها بآخر فريمين (matrixWorld) بإحداثيات الجسم، فالقماش يتأخر ورا الحركة،
 * وينفرد لما تنزل من نطّة، ويتبع خطوات الرجول، ونسيم خفيف دايم. m = 0 يوقّف كل شي (زر «حركة الشعر» بالاستوديو).
 */
function swayCloth(c, T, k, m) {
    const e = c.root.matrixWorld.elements, st = c._cl || (c._cl = { x: e[12], y: e[13], z: e[14], t: T, v: new THREE.Vector3() });
    const dt = T - st.t;
    if (dt > 1e-4 && dt < 0.5) {
        _v.set((e[12] - st.x) / dt, (e[13] - st.y) / dt, (e[14] - st.z) / dt);
        st.v.lerp(_v, Math.min(1, dt * 8));
    } else if (dt >= 0.5) st.v.set(0, 0, 0);
    st.x = e[12]; st.y = e[13]; st.z = e[14]; st.t = T;
    c.body.getWorldQuaternion(_q).invert(); _v.copy(st.v).applyQuaternion(_q);
    const cl = (a, lo, hi) => Math.max(lo, Math.min(hi, a)), L0 = c.legs[0].hip.rotation.x, L1 = c.legs[1].hip.rotation.x;
    const step = c.sitY ? 0 : (L0 - L1) * 0.5;   // مرجحة الرجول بالمشي (الجالس لا)
    c.cloth.forEach((u) => {
        u.uT.value = T * (1 + Math.max(0, k) * 0.5);
        u.uRip.value = m * (0.018 + Math.max(0, k) * 0.012);
        u.uFlare.value = m * cl(-_v.y * 0.05, -0.04, 0.16);
        u.uSway.value.set(cl(-_v.x * 0.06, -0.12, 0.12) * u.k, cl(-_v.y * 0.03, -0.06, 0.06), (cl(-_v.z * 0.06, -0.12, 0.12) - step * 0.16) * u.k).multiplyScalar(m);
    });
}

/**
 * الحلقات البعيدة (لين 200 لاعب): نذوّب الشخصية كلها في mesh واحد بألوان على الرؤوس
 * (draw call واحد بدل ~30). الحركة بعدها للجسم كامل بس (طيحة/قفز/تلوين الميت).
 */
function bakeChar(c) {
    c.root.updateMatrixWorld(true);
    const inv = new THREE.Matrix4().copy(c.root.matrixWorld).invert(), m = new THREE.Matrix4();
    const pos = [], nor = [], col = [], idx = [];
    let base = 0;
    c.root.traverse((o) => {
        if (!o.isMesh || !o.material.color || o.userData.noBake) return;
        const g = o.geometry.clone(); g.applyMatrix4(m.multiplyMatrices(inv, o.matrixWorld));
        const P = g.attributes.position, N = g.attributes.normal, cc = o.material.color;
        for (let i = 0; i < P.count; i++) { pos.push(P.getX(i), P.getY(i), P.getZ(i)); nor.push(N.getX(i), N.getY(i), N.getZ(i)); col.push(cc.r, cc.g, cc.b); }
        if (g.index) for (let i = 0; i < g.index.count; i++) idx.push(base + g.index.getX(i));
        else for (let i = 0; i < P.count; i++) idx.push(base + i);
        base += P.count; g.dispose();
    });
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    geo.setIndex(idx);
    const baked = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6 }));
    baked.receiveShadow = true;
    c.root.remove(c.body); c.root.add(baked); c.baked = baked;
    c.mats.forEach((mm) => mm.dispose());
    return c;
}

// ---------------------------------------------------------------- الشعر الواقعي (البنات — الطويل)
/**
 * ملمس الشعر: خطوط شعر رفيعة كثيرة بدرجات مختلفة على طول الخصلة (v)، وتتكرر بالعرض (u).
 * نفس الصورة للون (map) والنتوء (bumpMap) عشان كل شعرة تمسك الضو لحالها.
 */
let HAIR_TEX = null;
function hairTex() {
    if (HAIR_TEX) return HAIR_TEX;
    let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    HAIR_TEX = canvasTex(256, 512, (ctx, w, h) => {
        ctx.fillStyle = '#9a9a9a'; ctx.fillRect(0, 0, w, h);
        // خصل عريضة خفيفة (فرق بسيط بين مجموعات الشعر)
        for (let i = 0; i < 26; i++) { const x = rnd() * w, bw = 6 + rnd() * 18, v = 120 + rnd() * 70; ctx.fillStyle = `rgba(${v},${v},${v},0.35)`; ctx.fillRect(x, 0, bw, h); ctx.fillRect(x - w, 0, bw, h); }
        // شعرات رفيعة: خط متموّج شوي من فوق لتحت
        for (let i = 0; i < 900; i++) {
            const x0 = rnd() * w, v = rnd() < 0.5 ? 60 + rnd() * 60 : 170 + rnd() * 85, a = 0.25 + rnd() * 0.45, lw = 0.6 + rnd() * 1.1, wob = rnd() * 3, ph = rnd() * TAU;
            ctx.strokeStyle = `rgba(${v | 0},${v | 0},${v | 0},${a})`; ctx.lineWidth = lw;
            [0, w, -w].forEach((dx) => { ctx.beginPath(); for (let y = 0; y <= h; y += 16) { const x = x0 + dx + Math.sin(y / h * TAU * 2 + ph) * wob; y ? ctx.lineTo(x, y) : ctx.moveTo(x, y); } ctx.stroke(); });
        }
    });
    HAIR_TEX.wrapS = HAIR_TEX.wrapT = THREE.RepeatWrapping; HAIR_TEX.colorSpace = THREE.NoColorSpace;
    return HAIR_TEX;
}
/**
 * مادة الشعر الواقعي: لمعة ممدودة على طول الشعر (anisotropy) مثل الشعر الحقيقي، ونسيج شعرات،
 * وظل خفيف عند الجذور وبين الطبقات (ألوان على الرؤوس). الحلقات البعيدة (lite): مادة عادية أخف.
 */
function realHairMat(color, lite) {
    const c = new THREE.Color(color), tex = hairTex();
    if (lite) return new THREE.MeshStandardMaterial({ color: c, map: tex, roughness: 0.55, side: THREE.DoubleSide, vertexColors: true });
    return new THREE.MeshPhysicalMaterial({
        color: c, map: tex, bumpMap: tex, bumpScale: 1.4, roughness: 0.38, metalness: 0,
        anisotropy: 0.85, anisotropyRotation: Math.PI / 2,   // اللمعة تمتد بالعرض فتطلع شريط لمعة حول الرأس (مثل الشعر الحقيقي)
        sheen: 0.35, sheenRoughness: 0.45, sheenColor: c.clone().lerp(new THREE.Color('#ffffff'), 0.35),
        side: THREE.DoubleSide, vertexColors: true
    });
}
const _hc = new THREE.Color();
/** ألوان الرؤوس للشعر: dark 0..1 = قد إيش تغمق النقطة (الجذور والطبقة الجوانية) */
function shade(cols, dark) { const v = 1 - 0.55 * Math.max(0, Math.min(1, dark)); cols.push(v, v, v); }

/**
 * الشعر الطويل الواقعي (لين الخصر) — يغطي الرأس كامل:
 *  · فروة: قشرة ناعمة على الرأس كله لين خط الشعر (قدّام فوق الجبهة، وعلى الجنبين عند الأذن، وورا لين الرقبة)، وفيها فرق بالنص.
 *  · الصفحة الخلفية: قطعة وحدة لها سماكة تطلع من فوق الرأس وتلف الجنبين والخلف وتنزل لين الخصر، بخصل متموّجة وأطراف غير متساوية.
 *  · ستارتين جنب الوجه: من الفرق تنزل على الصدغ وقدّام الكتف.
 *  · غُرّة ستارة مفروقة بالنص، وشعرات رفيعة متفرّقة فوق كل شي تكسر الحواف.
 * كل القطع تتمرجح (sway) من جذرها.
 */
function realLongHair(head, color, mats, lite, sway, under, cut) {
    // under = طبقة تحت الشعرات الحقيقية (agp-hair-strands.js): الفروة والصفحة الخلفية لين الكتف بس، أغمق، عشان ما يبان فراغ بين الشعرات
    const M = realHairMat(under ? new THREE.Color(color).multiplyScalar(0.8) : color, lite); mats.push(M);
    const Q = lite ? 0.5 : 1;   // دقة الشبكة
    const rx = (o) => HR.x + o, ry = (o) => HR.y + o, rz = (o) => HR.z + o;
    // نقطة على سطح الرأس: phi = 0 قدّام (+Z)، y من مركز الرأس، off = بُعدها عن الجلد
    const surf = (phi, y, off) => {
        const yy = Math.max(-ry(off) * 0.999, Math.min(ry(off) * 0.999, y)), c = Math.sqrt(1 - (yy / ry(off)) ** 2);
        return new THREE.Vector3(Math.sin(phi) * rx(off) * c, yy, Math.cos(phi) * rz(off) * c);
    };
    let seed = 11; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const smooth = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
    const addMesh = (geo, parent) => { const m = mesh(geo, M, 0, 0, 0); (parent || head).add(m); return m; };
    const pivot = (p, amp, sp, side) => { const g = new THREE.Group(); g.position.copy(p); head.add(g); sway.push({ g, amp, ph: rnd() * TAU, sp, side }); return g; };
    const toGeo = (pos, uv, col, idx) => {
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
        g.setIndex(idx); g.computeVertexNormals(); return g;
    };

    const PART = cut === 'bangs' ? null : cut === 'side' ? 0.42 : 0;   // مكان الفرق (نفس agp-hair-strands.js)
    // ---- 1) الفروة: الرأس كله لين خط الشعر، والوجه مكشوف
    // خط الشعر (y) حسب الزاوية: قدّام فوق الجبهة، الجنب عند الأذن، الخلف عند الرقبة
    // خط الشعر (hairline) والنفخة (puff) من agp-hair-strands.js — نفس الشكل للطبقتين
    {
        const NU = Math.round(72 * Q), NV = Math.round(30 * Q), pos = [], uv = [], col = [], idx = [];
        for (let j = 0; j <= NV; j++) for (let i = 0; i <= NU; i++) {
            const phi = -Math.PI + TAU * i / NU, yh = hairline(phi), t = j / NV;
            // زاوية من قمة الرأس (0) لين خط الشعر — النقطة الأولى بالقمة بالضبط (بدون فتحة فوق)
            const th = t * Math.acos(Math.max(-0.99, yh / ry(0.06))), y0 = ry(0.06) * Math.cos(th);
            // الفرق: خط غاير خفيف مكان الفرق (بالنص، أو على جنب)، والغرّة الكاملة بدون فرق
            const part = PART == null ? 0 : Math.exp(-(((phi - PART) / 0.07) ** 2)) * smooth(0.1, 0.6, y0);
            const off = (SHORT_CUTS.indexOf(cut) >= 0 ? 0.012 + puff(y0) * 0.5 : 0.055 + puff(y0)) - part * 0.035;   // تحت الشعر القصير: لاصقة بالجلد
            const p = new THREE.Vector3(Math.sin(phi) * rx(off) * Math.sin(th), ry(off) * Math.cos(th), Math.cos(phi) * rz(off) * Math.sin(th));
            pos.push(p.x, p.y, p.z); uv.push(phi / TAU * 7, t * 1.2); shade(col, part * 0.9 + (1 - t) * 0.05);
        }
        for (let j = 0; j < NV; j++) for (let i = 0; i < NU; i++) { const a = j * (NU + 1) + i, b = a + NU + 1; idx.push(a, b, a + 1, a + 1, b, b + 1); }
        addMesh(toGeo(pos, uv, col, idx));
    }
    if (SHORT_CUTS.indexOf(cut) >= 0) return;   // الشعر القصير: الفروة بس

    // ---- شريحة لها سماكة: surface(u, v, k) — u بالعرض، v بالطول (0 الجذر .. 1 الطرف)، k = 0 برا .. 1 جوا.
    // الحواف (اليمين واليسار والطرف) مقفولة بحافة مدوّرة رقيقة، والجذر مدفون بالفروة.
    const slab = (NU, NV, surface, uRep, parent, origin) => {
        const pos = [], uv = [], col = [], idx = [], o = origin || new THREE.Vector3();
        const P = (u, v, k) => { const p = surface(u, v, k); pos.push(p.x - o.x, p.y - o.y, p.z - o.z); uv.push(u * uRep + k * 0.37, v * 2.2); shade(col, k * 0.75 + (1 - smooth(0, 0.25, v)) * 0.35); };
        [0, 1].forEach((k) => {
            const base = pos.length / 3;
            for (let j = 0; j <= NV; j++) for (let i = 0; i <= NU; i++) P(i / NU, j / NV, k);
            for (let j = 0; j < NV; j++) for (let i = 0; i < NU; i++) { const a = base + j * (NU + 1) + i, b = a + NU + 1; if (k) idx.push(a, a + 1, b, a + 1, b + 1, b); else idx.push(a, b, a + 1, a + 1, b, b + 1); }
        });
        // الحافة: يسار (من فوق لتحت) ← تحت ← يمين (من تحت لفوق)
        const edge = []; for (let j = 0; j <= NV; j++) edge.push([0, j / NV]); for (let i = 1; i <= NU; i++) edge.push([i / NU, 1]); for (let j = NV - 1; j >= 0; j--) edge.push([1, j / NV]);
        const base = pos.length / 3, R = 3;
        edge.forEach(([u, v]) => { for (let r = 0; r <= R; r++) P(u, v, r / R); });
        for (let e = 0; e < edge.length - 1; e++) for (let r = 0; r < R; r++) { const a = base + e * (R + 1) + r, b = a + R + 1; idx.push(a, b, a + 1, a + 1, b, b + 1); }
        return addMesh(toGeo(pos, uv, col, idx), parent);
    };
    // مسار شعر نازل: لاصق بالرأس لين HANG، بعدها يتدلّى مستقيم مع انفراج خفيف ويرجع لورا شوي (فوق الظهر)
    const HANG = -HR.y * 0.5;
    const hang = (phi, y, off, flare, fwd) => {
        if (y >= HANG) return surf(phi, y, off);
        const b = surf(phi, HANG, off), d = HANG - y, f = 1 + d * flare;
        return new THREE.Vector3(b.x * f, y, b.z * f + d * (fwd || 0));
    };

    // ---- 2) الصفحة الخلفية: تلف من الصدغ للصدغ ورا الرأس، وتنزل لين الخصر
    {
        const PH = under ? 1.8 : 2.2, TOPY = HR.y * 0.92, BOT = under ? (cut === 'bob' ? -0.78 : -1.0) : -1.9;   // الطبقة اللي تحت: ورا بس (ما تبان قدّام الكتف)
        const NU = Math.round(64 * Q), NV = Math.round(40 * Q);
        const clump = (u) => 0.035 * Math.sin(u * 23) + 0.02 * Math.sin(u * 41 + 1.3) + 0.012 * Math.sin(u * 67 + 0.4);
        const tipLen = (u) => { const c = Math.abs(2 * u - 1); return BOT - 0.2 * (1 - c * c) + 0.05 * Math.sin(u * 29) + 0.025 * Math.sin(u * 61 + 2) + c * 0.15; };
        const origin = surf(Math.PI, HANG, 0.1);
        const g = pivot(origin, 0.025, 0.7, 0);
        slab(NU, NV, (u, v, k) => {
            const phi = Math.PI + (u - 0.5) * 2 * PH, edge = Math.min(u, 1 - u);
            const yb = tipLen(u), y = TOPY + (yb - TOPY) * v;
            const below = smooth(HANG, HANG - 0.6, y);   // تحت الرقبة: خصل وسماكة أوضح
            const th = (0.11 * (1 - smooth(0.82, 1, v) * 0.85)) * smooth(0, 0.05, edge * 2 + 0.02);   // الطرف رقيق
            const off = 0.075 + puff(y) + clump(u) * below + 0.02 * below - th * k;   // فوق الفروة دايماً (بدون تداخل)
            const p = hang(phi, y, off, 0.06, -0.03);
            // الأطراف الجانبية تلف شوي لقدّام فوق الكتف
            const side = under ? 0 : 1 - smooth(0, 0.16, edge); p.z += side * smooth(HANG, HANG - 0.8, y) * 0.12;
            return p;
        }, 9, g, origin);
    }

    if (under) return;
    // ---- 3) ستارتين جنب الوجه: من الفرق فوق تنزل على الصدغ، وتحت الذقن تجي قدّام الكتف
    [-1, 1].forEach((s) => {
        const NU = Math.round(18 * Q), NV = Math.round(36 * Q), BOT = -1.55;
        const origin = surf(s * 0.95, 0.1, 0.12), g = pivot(origin, 0.04, 0.9, s);
        slab(NU, NV, (u, v, k) => {
            // u = 0 عند حافة الوجه، 1 ورا (يدخل تحت الصفحة الخلفية)
            const phiTop = s * (0.12 + u * 0.9), phiLow = s * (0.86 + u * 0.75);
            const yTip = BOT + 0.12 * Math.sin(u * 9) - u * 0.2, y = HR.y * 0.9 + (yTip - HR.y * 0.9) * v;
            const w = smooth(HR.y * 0.9, 0.2, y), phi = phiTop + (phiLow - phiTop) * w;
            const th = 0.085 * (1 - smooth(0.8, 1, v) * 0.85), off = 0.135 + puff(y) + 0.025 * Math.sin(u * 14) * smooth(0.2, -0.6, y) - th * k;
            return hang(phi, y, off, 0.12, 0.13);
        }, 2.4, g, origin);
    });

    // ---- 4) غُرّة ستارة مفروقة بالنص: خصل رفيعة من الفرق تلف على الجبهة للصدغ
    const strand = (pts, w, t, uOff) => {   // خصلة مستدقة على مسار (مقطع بيضاوي مسطّح)، ترجع الهندسة نسبةً لجذرها
        const curve = new THREE.CatmullRomCurve3(pts), root = pts[0], SEG = Math.round(24 * Q) + 4, RAD = lite ? 6 : 10;
        const pos = [], uv = [], col = [], idx = [];
        for (let i = 0; i <= SEG; i++) {
            const u = i / SEG, c = curve.getPointAt(u), T = curve.getTangentAt(u);
            const out = new THREE.Vector3(c.x, c.y * 0.3, c.z).normalize();
            const N = new THREE.Vector3().crossVectors(T, out).normalize(), B = new THREE.Vector3().crossVectors(N, T).normalize();
            const tp = smooth(0.45, 1, u), ww = w * (1 - tp * 0.92) * (0.35 + 0.65 * smooth(0, 0.15, u)), tt = t * (1 - tp * 0.7);   // الجذر رفيع يطلع من الشعر
            for (let j = 0; j <= RAD; j++) {
                const a = j / RAD * TAU, ca = Math.cos(a), sa = Math.sin(a);
                const v = new THREE.Vector3().addScaledVector(N, Math.sign(ca) * Math.pow(Math.abs(ca), 0.7) * ww).addScaledVector(B, sa * tt);
                pos.push(c.x + v.x - root.x, c.y + v.y - root.y, c.z + v.z - root.z); uv.push(uOff + j / RAD * 0.25, u * 1.6); shade(col, (sa < 0 ? 0.35 : 0) + (1 - smooth(0, 0.2, u)) * 0.3);
            }
            if (i) for (let j = 0; j < RAD; j++) { const a = (i - 1) * (RAD + 1) + j, b = i * (RAD + 1) + j; idx.push(a, b, a + 1, b, b + 1, a + 1); }
        }
        return toGeo(pos, uv, col, idx);
    };
    // يجمع خصل كثيرة بقطعة وحدة (draw call واحد) تتمرجح من نقطة
    const bundle = (list, at, amp, sp, side) => {
        if (!list.length) return;
        const g = pivot(at, amp, sp, side);
        const geos = list.map(([pts, w, t]) => { const gg = strand(pts, w, t, rnd()); gg.translate(pts[0].x - at.x, pts[0].y - at.y, pts[0].z - at.z); return gg; });
        addMesh(mergeGeometries(geos), g); geos.forEach((x) => x.dispose());
    };
    [-1, 1].forEach((s) => {
        const list = [], n = lite ? 4 : 7;
        for (let i = 0; i < n; i++) {
            const k = i / (n - 1), p0 = s * (0.03 + k * 0.05), p1 = s * (0.62 + k * 0.42), yEnd = 0.3 - k * 0.45 - (i % 2) * 0.04;
            const pts = [];
            for (let m = 0; m <= 8; m++) {
                const t = m / 8, ph = p0 + (p1 - p0) * smooth(0, 1, t * 1.1), y = HR.y * 0.88 + (yEnd - HR.y * 0.88) * t;
                pts.push(surf(ph, y, 0.12 + puff(y) + 0.06 * Math.sin(t * Math.PI) + k * 0.02));
            }
            list.push([pts, 0.16 - k * 0.03, 0.04]);
        }
        bundle(list, surf(s * 0.05, HR.y * 0.88, 0.1), 0.012, 1.1, s);
    });

    // ---- 5) شعرات متفرّقة فوق الصفحة والستاير: تكسر الحواف وتعطي عمق
    if (!lite) {
        const back = [], sides = [[], []];
        for (let i = 0; i < 46; i++) {
            const u = rnd(), phi = Math.PI + (u - 0.5) * 2 * 2.1, y0 = HR.y * (0.2 + rnd() * 0.6), y1 = -1.75 - rnd() * 0.35 - 0.15 * (1 - Math.abs(2 * u - 1)), off = 0.15 + rnd() * 0.04;
            const pts = []; for (let m = 0; m <= 9; m++) { const y = y0 + (y1 - y0) * m / 9; pts.push(hang(phi + Math.sin(m * 0.7 + i) * 0.02, y, off + puff(y) + 0.02 * Math.sin(m * 0.5 + i), 0.065, -0.03)); }
            back.push([pts, 0.04 + rnd() * 0.05, 0.016]);
        }
        bundle(back, surf(Math.PI, HANG, 0.1), 0.03, 0.75, 0);
        [-1, 1].forEach((s, si) => {
            for (let i = 0; i < 9; i++) {
                const u = rnd(), y1 = -1.3 - rnd() * 0.35, pts = [];
                for (let m = 0; m <= 9; m++) { const t = m / 9, y = HR.y * 0.85 + (y1 - HR.y * 0.85) * t, w = smooth(HR.y * 0.85, 0.2, y), phi = s * ((0.15 + u * 0.6) + ((0.9 + u * 0.55) - (0.15 + u * 0.6)) * w); pts.push(hang(phi, y, 0.17 + puff(y) + rnd() * 0.02, 0.12, 0.13)); }
                sides[si].push([pts, 0.035 + rnd() * 0.04, 0.014]);
            }
            bundle(sides[si], surf(s * 0.95, 0.1, 0.12), 0.045, 0.9, s);
        });
    }
}

/** تسريحات الشعر الحقيقي (look.hair) ← القصة بـagp-hair-strands.js */
const STYLE_CUT = { 2: 'straight', 7: 'wavy', 8: 'bangs', 9: 'side', 10: 'bob', 0: 'short', 11: 'quiff', 12: 'sidepart', 5: 'capped' };

function buildHair(head, style, hairM, mats, G, accent, opts, flow) {
    opts = opts || {};
    // head = مركز الرأس. الرأس بيضاوي بأنصاف أقطار HR، والشعر قشرة أكبر منه شوي (HX/HY/HZ)
    const HX = HR.x + 0.1, HY = HR.y + 0.08, HZ = HR.z + 0.08, TOP = HR.y, FZ = HR.z, BANG = BANG_Y;
    const SX = HR.x + 0.02, TAILX = HR.x + 0.12;
    const shell = (g) => { const o = mesh(g, hairM, 0, 0, 0); o.scale.set(HX, HY, HZ); head.add(o); return o; };
    // فوق: قشرة مدوّرة حافتها القدّامية خط الغُرّة المستقيم
    const top = () => { const c = shell(G.hairCap); c.scale.set(HR.x + 0.06, HR.y + 0.06, HR.z + 0.04); return c; };   // قشرة رفيعة لاصقة بالرأس   // نفس مقاس الشعر النازل عشان ينضمون بدون عتبة
    // الشعر النازل (نفس صورة التصميم): قطعة وحدة تلف الرأس من الجنبين والخلف وتترك الوجه مكشوف.
    // مقطعها حلقة بيضاوية مقصوصة من قدّام (وجهها الأمامي المسطّح = الجوانب اللي تبان جنب الوجه)، ممدودة لتحت لين bottom.
    // فوق خط الغُرّة تنضم على شكل الرأس (تصغر مع القبة)، وتحت تتوسّع شوي لين طرفها.
    const drape = (bottom, mt) => {
        const ox = HR.x + 0.06, oz = HR.z + 0.04, ix = HR.x - 0.04, iz = HR.z - 0.06;   // سماكة رفيعة (~0.1)
        const gap = Math.asin(0.8), N = 44, sh = new THREE.Shape();   // الوجه مكشوف بعرض الغُرّة، والخصل الجانبية تبدأ عند طرفه
        const pt = (rx, rz, t) => [Math.sin(t) * rx, Math.cos(t) * rz];
        for (let i = 0; i <= N; i++) { const t = gap + (TAU - 2 * gap) * i / N, q = pt(ox, oz, t); i ? sh.lineTo(q[0], q[1]) : sh.moveTo(q[0], q[1]); }
        for (let i = N; i >= 0; i--) { const t = gap + (TAU - 2 * gap) * i / N, q = pt(ix, iz, t); sh.lineTo(q[0], q[1]); }
        const topY = BANG + 0.04, len = topY - bottom;   // تبدأ عند حافة القبة بالضبط (بدون عتبة فوق)
        const g = new THREE.ExtrudeGeometry(sh, { depth: len, steps: Math.max(6, Math.round(len * 10)), curveSegments: 8, bevelEnabled: false });
        g.rotateX(Math.PI / 2); g.translate(0, topY, 0);
        const P = g.attributes.position;
        for (let i = 0; i < P.count; i++) {
            const y = P.getY(i);
            const f = y > 0 ? Math.sqrt(Math.max(0.05, 1 - (y / (HR.y + 0.06)) ** 2)) : 1 + Math.min(0.08, -y * 0.05);   // ينضم مع القبة فوق ويتوسّع تحت
            P.setX(i, P.getX(i) * f); P.setZ(i, P.getZ(i) * (y > 0 ? f : 1));
        }
        g.computeVertexNormals();
        const o = mesh(g, mt || hairM, 0, 0, 0); head.add(o); return o;
    };
    const sides = (bottom) => drape(bottom);
    // غُرّة مسنّنة (تصميم الضفاير): شريط على سطح الجبهة، حافته التحتية زقزاق (أسنان مثلّثة)
    const FR_DROP = 0.15;   // الغُرّة المسنّنة تنزل أكثر على الجبهة
    const fringe = (teeth, depth) => {
        // غُرّة لها سماكة: طبقة برا وطبقة جوا، وحافة تحتية بأسنان ناعمة (رؤوس مدوّرة) تقفل بينهم بانحناءة
        const t0 = Math.asin(0.84), SUB = 6, cols = teeth * SUB, pos = [], idx = [];
        const at = (k, t, y) => { const rx = HR.x + k, ry = HR.y + k, rz = HR.z + k, c = Math.sqrt(Math.max(0.02, 1 - (y / ry) ** 2)); return [Math.sin(t) * rx * c, y, Math.cos(t) * rz * c]; };
        const OUT = 0.13, IN = 0.01, RIM = 4, W = 2 + RIM + 1;
        for (let i = 0; i <= cols; i++) {
            const t = -t0 + 2 * t0 * i / cols, ph = (i % SUB) / SUB;   // مكانها داخل السن
            const tri = 1 - Math.abs(2 * ph - 1), tooth = tri * tri * (3 - 2 * tri);   // سن مثلّث رأسه ناعم (مثل التصميم)
            const edgeK = Math.min(i, cols - i) / SUB < 0.5 ? 0.06 : 0;
            const yb = BANG - 0.06 - FR_DROP - depth * tooth - edgeK;
            pos.push(...at(0.065, t, BANG + 0.12));   // فوق برا (تنضم مع القبة)
            // الحافة: نص دائرة من برا (yb) لجوا، منتفخة لتحت
            for (let r = 0; r <= RIM; r++) { const a = r / RIM * Math.PI, k = OUT + (IN - OUT) * (1 - Math.cos(a)) / 2; pos.push(...at(k, t, yb - Math.sin(a) * 0.035 + (r / RIM) * 0.02)); }
            pos.push(...at(IN, t, BANG + 0.12));   // فوق جوا
            if (i) { const a = (i - 1) * W, c = i * W; for (let f = 0; f < W - 1; f++) idx.push(a + f, a + f + 1, c + f, a + f + 1, c + f + 1, c + f); }
        }
        const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
        head.add(mesh(g, hairM, 0, 0, 0));
    };
    // خصل مدوّرة لاصقة بالرأس (تصميم الضفاير): قشرة الشعر نفسها تكمل لتحت على الجنبين والخلف وتترك فتحة الوجه،
    // وطرفها التحتي ينزل أكثر عند حافة الوجه (رأس الخصلة)
    const sideShell = (bottom, faceHalf) => {
        // قشرة لها سماكة (برا + جوا) وحافة مدوّرة تقفل بينهم على أطراف الخصل وتحتها — بدون حواف حادة
        const g = Math.asin(faceHalf), th0 = HAIR_CUT - 0.03, ry0 = HR.y + 0.06, th1 = Math.acos(Math.max(-0.99, bottom / ry0));
        const W = 40, H = 14, T = 0.1, RIM = 4;   // RIM = تقسيمات نص الدائرة على الحافة
        const P0 = Math.PI / 2 + g, PL = TAU - 2 * g;
        const surf = (u, v, k) => {   // u على العرض (0..1)، v على الطول (0..1)، k = 0 برا .. 1 جوا
            const phi = P0 + PL * u, th = th0 + (th1 - th0) * v, rr = 0.06 - T * k;
            const rx = HR.x + rr, ry = HR.y + rr, rz = HR.z + rr - 0.02;
            let x = -Math.cos(phi) * Math.sin(th) * rx, y = Math.cos(th) * ry, z = Math.sin(phi) * Math.sin(th) * rz;
            const dFront = Math.min(u, 1 - u) * PL;   // بُعدها عن حافة الوجه
            y += v * v * Math.max(0, 1 - dFront / 0.28) * 0.16;   // الخصلة أقصر عند حافة الوجه، والشعر يكمل لتحت ورا (يغطي جنب الرأس لين الفك)
            return [x, y, z];
        };
        // شبكة: صفوف (v) × أعمدة؛ كل عمود فيه برا، ثم الحافة المدوّرة، ثم جوا — مقطع على شكل U مقلوب حول طرف الخصلة
        const pos = [], idx = [], ring = [];
        const lerp3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
        // مسار الحافة: الحافة اليسار (u=0) من فوق لتحت، ثم التحت (v=1)، ثم اليمين (u=1) من تحت لفوق
        const edge = []; for (let i = 0; i <= H; i++) edge.push([0, i / H]); for (let i = 1; i <= W; i++) edge.push([i / W, 1]); for (let i = H - 1; i >= 0; i--) edge.push([1, i / H]);
        // الوجه البراني والجواني كشبكتين
        const grid = (k, flip) => {
            const base = pos.length / 3;
            for (let i = 0; i <= H; i++) for (let j = 0; j <= W; j++) pos.push(...surf(j / W, i / H, k));
            for (let i = 0; i < H; i++) for (let j = 0; j < W; j++) { const a = base + i * (W + 1) + j, b2 = a + W + 1; if (flip) idx.push(a, a + 1, b2, a + 1, b2 + 1, b2); else idx.push(a, b2, a + 1, a + 1, b2, b2 + 1); }
        };
        grid(0, false); grid(1, true);
        // الحافة المدوّرة: لكل نقطة على المسار، نص دائرة من برا لجوا تنتفخ للخارج (بعيد عن الشعر)
        const base = pos.length / 3;
        edge.forEach(([u, v]) => {
            const o = surf(u, v, 0), n = surf(u, v, 1), du = u === 0 ? -1 : u === 1 ? 1 : 0, dv = v === 1 ? 1 : 0;
            const o2 = surf(Math.min(1, Math.max(0, u - du * 0.01)), Math.min(1, v - dv * 0.01), 0);
            const out = [o[0] - o2[0], o[1] - o2[1], o[2] - o2[2]], L = Math.hypot(out[0], out[1], out[2]) || 1;
            for (let r = 0; r <= RIM; r++) {
                const a = r / RIM * Math.PI, m = lerp3(o, n, (1 - Math.cos(a)) / 2), bulge = Math.sin(a) * T * 0.5 / L;
                pos.push(m[0] + out[0] * bulge, m[1] + out[1] * bulge, m[2] + out[2] * bulge);
            }
        });
        for (let e = 0; e < edge.length - 1; e++) for (let r = 0; r < RIM; r++) { const a = base + e * (RIM + 1) + r, b2 = a + RIM + 1; idx.push(a, b2, a + 1, a + 1, b2, b2 + 1); }
        const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setIndex(idx);
        geo.computeVertexNormals();
        const m = mesh(geo, hairM, 0, 0, 0); head.add(m);
    };
    // ذيل ضفيرة: أنبوب مستدق على منحنى (يطلع لبرا وفوق شوي ثم ينزل لتحت)، بربطة مضلّعة عند الرأس
    const tieM = mat('#f0646a', { roughness: 0.6 });
    const pigtail = (s) => {
        // الذيل: مقطع دائري يمشي على منحنى بمستوى الوجه (بدون لف): من الربطة يطلع لبرا وفوق لين مستوى أعلى الرأس،
        // يدور من فوق، وينزل لتحت على الجنب ويستدق لين طرفه
        const P = (x, y, z) => new THREE.Vector3(s * x, y, z), pg = new THREE.Group();
        const curve = new THREE.CatmullRomCurve3([P(HR.x - 0.02, 0.5, -0.14), P(HR.x + 0.2, 0.52, -0.18), P(HR.x + 0.38, 0.38, -0.2), P(HR.x + 0.44, 0.0, -0.2), P(HR.x + 0.4, -0.5, -0.17), P(HR.x + 0.3, -1.0, -0.12)]);
        const SEG = 44, RAD = 14, radius = (u) => u < 0.15 ? 0.17 + u / 0.15 * 0.07 : 0.24 - (u - 0.15) / 0.85 * 0.15;
        const pos = [], idx = [], B = new THREE.Vector3(0, 0, 1);
        for (let i = 0; i <= SEG; i++) {
            const u = i / SEG, c = curve.getPointAt(u), T = curve.getTangentAt(u), N = new THREE.Vector3().crossVectors(B, T).normalize(), r = radius(u);
            for (let j = 0; j <= RAD; j++) { const a = j / RAD * TAU, v = new THREE.Vector3().addScaledVector(N, Math.cos(a) * r).addScaledVector(B, Math.sin(a) * r * 0.9); pos.push(c.x + v.x, c.y + v.y, c.z + v.z); }
            if (i) for (let j = 0; j < RAD; j++) { const a = (i - 1) * (RAD + 1) + j, b2 = i * (RAD + 1) + j; idx.push(a, b2, a + 1, b2, b2 + 1, a + 1); }
        }
        const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
        pg.add(mesh(g, hairM, 0, 0, 0));
        [0, 1].forEach((u) => { const c = curve.getPointAt(u), b = mesh(new THREE.SphereGeometry(radius(u) * 0.98, 18, 12), hairM, c.x, c.y, c.z); b.scale.z = 0.9; pg.add(b); });   // الأطراف مقفولة ومدوّرة
        // الربطة: أسطوانة قصيرة مدوّرة الحواف باتجاه الذيل
        const t0 = curve.getTangentAt(0.0), c0 = curve.getPointAt(0.0);
        const tie = mesh(new THREE.SphereGeometry(0.16, 18, 12), tieM, c0.x - s * 0.05, c0.y - 0.03, c0.z); tie.scale.set(1, 0.78, 1);
        tie.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), t0.clone().normalize()); pg.add(tie);
        // الذيل كامل يتمرجح من عند الربطة
        const c0p = curve.getPointAt(0), pivot = new THREE.Group(); pivot.position.copy(c0p); pg.position.copy(c0p).multiplyScalar(-1); pivot.add(pg); head.add(pivot);
        sway.push({ g: pivot, amp: 0.1, ph: s * 1.3, sp: 1.1, side: s });
    };

    // ---------------------------------------------------------------- خصل الشعر (بدل القطع المربعة)
    // كل خصلة شريط مدوّر مستدق: مقطعه بيضاوي مسطّح (عريض على سطح الرأس ورقيق بالسماكة)، يمشي على مسار
    // لاصق بالرأس ثم يتدلّى، ورأسه مدبّب ناعم. كل خصلة بمجموعة محورها عند جذرها عشان تتحرك (sway).
    const sway = [];
    const SEGL = 30, RADL = 18;   // تقسيمات كثيرة = خصل ناعمة
    const surf = (phi, y, off) => {   // نقطة على سطح الرأس (phi = 0 قدّام) مع إزاحة للخارج
        const rx = HR.x + off, ry = HR.y + off, rz = HR.z + off, yy = Math.max(-ry * 0.999, Math.min(ry * 0.999, y)), c = Math.sqrt(1 - (yy / ry) ** 2);
        return new THREE.Vector3(Math.sin(phi) * rx * c, yy, Math.cos(phi) * rz * c);
    };
    // مسار خصلة: من الجذر (y0) لين الطرف (y1)، لاصقة بالرأس لين HANG ثم تنزل مستقيمة تحت مع انفراج بسيط
    const lockPath = (phi, y0, y1, off, flare) => {
        const HANG = -HR.y * 0.55, pts = [], n = 8;
        for (let i = 0; i <= n; i++) {
            const y = y0 + (y1 - y0) * i / n;
            if (y >= HANG) pts.push(surf(phi, y, off));
            else { const b = surf(phi, HANG, off), k = (HANG - y); pts.push(new THREE.Vector3(b.x * (1 + k * (flare || 0.05)), y, b.z * (1 + k * (flare || 0.05)) - k * 0.04)); }
        }
        return new THREE.CatmullRomCurve3(pts);
    };
    const lock = (curve, w, t, amp, tipW) => {
        const pos = [], idx = [], root = curve.getPointAt(0), up = new THREE.Vector3(0, 1, 0);
        for (let i = 0; i <= SEGL; i++) {
            const u = i / SEGL, c = curve.getPointAt(u), T = curve.getTangentAt(u);
            // اتجاه "للخارج" = بعيد عن مركز الرأس (أفقياً)، والعرض عمودي عليه
            const out = new THREE.Vector3(c.x, Math.max(-0.2, Math.min(0.6, c.y * 0.3)), c.z).normalize();
            const N = new THREE.Vector3().crossVectors(T, out).normalize(), B = new THREE.Vector3().crossVectors(N, T).normalize();
            const tu = Math.max(0, (u - 0.55) / 0.45), taper = 1 - (tu * tu * (3 - 2 * tu)) * (1 - (tipW || 0.12));   // يستدق بنعومة لين رأس مدوّر
            const ww = w * taper * (0.92 + 0.08 * Math.sin(u * Math.PI)) * (u < 0.08 ? 0.75 + u / 0.08 * 0.25 : 1), tt = t * (0.55 + 0.45 * taper);
            for (let j = 0; j <= RADL; j++) {
                const a = j / RADL * TAU, ca = Math.cos(a), sa = Math.sin(a), v = new THREE.Vector3().addScaledVector(N, Math.sign(ca) * Math.pow(Math.abs(ca), 0.8) * ww).addScaledVector(B, sa * tt);
                pos.push(c.x + v.x - root.x, c.y + v.y - root.y, c.z + v.z - root.z);
            }
            if (i) for (let j = 0; j < RADL; j++) { const a2 = (i - 1) * (RADL + 1) + j, b2 = i * (RADL + 1) + j; idx.push(a2, b2, a2 + 1, b2, b2 + 1, a2 + 1); }
        }
        const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
        const grp = new THREE.Group(); grp.position.copy(root); grp.add(mesh(g, hairM, 0, 0, 0)); head.add(grp);
        sway.push({ g: grp, amp: amp || 0.03, ph: Math.random() * TAU, sp: 0.8 + Math.random() * 0.5 });
        return grp;
    };
    // غُرّة من خصل: كل خصلة من قرب أعلى الرأس تنزل على الجبهة، وأطرافها بأطوال مختلفة شوي (حافة طبيعية)
    const bangs = (n, spread, tipY) => {
        for (let i = 0; i < n; i++) {
            // خصل عريضة قليلة متداخلة شوي (مو عشر خصل رفيعة فوق بعض)، والطول يقصر بنعومة للأطراف مع فرق بسيط بين الجيران
            const k = n === 1 ? 0 : i / (n - 1) * 2 - 1, phi = k * spread, len = (i % 2 ? 0.05 : 0) + k * k * 0.1;
            lock(lockPath(phi, HR.y * 0.78, tipY - len, 0.065, 0), 0.22 - k * k * 0.03, 0.1, 0.02, 0.38);
        }
    };
    const sideLocks = (bottom, cnt, rootY) => {
        [-1, 1].forEach((s) => { for (let i = 0; i < cnt; i++) { const phi = s * (1.02 + i * 0.3); lock(lockPath(phi, rootY != null ? rootY : HR.y * 0.45, bottom - i * 0.04, 0.05, 0.03), 0.25, 0.1, 0.05, 0.4); } });
    };
    const backLocks = (bottom, cnt, rootY) => {
        for (let i = 0; i < cnt; i++) { const phi = Math.PI - 1.7 + 3.4 * i / (cnt - 1); lock(lockPath(phi, rootY != null ? rootY : HR.y * 0.7, bottom - (i % 2) * 0.05, 0.05, 0.035), 0.34, 0.1, 0.06, 0.45); }
    };
    // قشرة الرأس: ناعمة وفيها خطوط خصل خفيفة من التاج (مو مضلّعة)
    const cap = () => {
        const geo = new THREE.SphereGeometry(1, 64, 28, 0, TAU, 0, HAIR_CUT + 0.25), pa = geo.attributes.position;
        for (let i = 0; i < pa.count; i++) {
            let x = pa.getX(i), y = pa.getY(i), z = pa.getZ(i); const phi = Math.atan2(x, z);
            const front = Math.max(0, Math.cos(phi)), yMin = Math.cos(HAIR_CUT + 0.25), lift = front * front * Math.max(0, (0.62 - y)) ;   // قدّام: القشرة تطلع فوق خلف الغرة (ما تبان حافتها على الجبهة)
            if (lift > 0) { y = Math.min(1, y + lift * 0.9); const k = Math.sqrt(Math.max(0, 1 - y * y) / Math.max(1e-4, x * x + z * z)); x *= k; z *= k; }
            const groove = 1 + 0.006 * Math.cos(phi * 22) * (1 - Math.max(0, y));
            pa.setXYZ(i, x * (HR.x + 0.05) * groove, y * (HR.y + 0.06), z * (HR.z + 0.04) * groove);
        }
        geo.computeVertexNormals(); head.add(mesh(geo, hairM, 0, 0, 0));
    };
    // الشماغ والقبعات القديمة مصممة على رأس كروي صغير (0.45) فنكبّرها للرأس الكبير
    const big = new THREE.Group(); big.scale.setScalar(2.05); big.position.y = 0.05; head.add(big);
    switch (style) {
        case 13: {                                                                 // سبايكي: خصل سميكة مصمتة مدبّبة (مثل رسمة الكرتون) — مسحوبة لورا
            const n0 = head.children.length;
            realLongHair(head, hairM.color, mats, !!opts.lite, sway, true, 'short');   // فروة مليانة تحت الخصل
            for (let c = n0; c < head.children.length; c++) head.children[c].material = hairM;   // بنفس لون الخصل (مصمت)
            let sd = 7; const rnd = () => (sd = (sd * 16807) % 2147483647) / 2147483647;
            const V = (x, y, z) => new THREE.Vector3(x, y, z);
            // نقطة على خط طول الرأس: a = 0 فوق، موجب لقدّام، سالب لورا
            const mer = (phi, a, off) => V(Math.sin(phi) * Math.sin(a) * (HR.x + off), Math.cos(a) * (HR.y + off), Math.cos(phi) * Math.sin(a) * (HR.z + off));
            const SG = opts.lite ? 10 : 18, RD = opts.lite ? 6 : 10;
            // خصلة سبايك: تضيق بالتدريج من الجذر لين رأس حاد، مقطعها عدسة (عريضة على سطح الرأس ورقيقة بالسماكة)
            const spike = (pts, w, t) => {
                const curve = new THREE.CatmullRomCurve3(pts), root = curve.getPointAt(0), pos = [], idx = [];
                for (let i = 0; i <= SG; i++) {
                    const u = i / SG, c = curve.getPointAt(u), T = curve.getTangentAt(u);
                    const out = V(c.x / HR.x ** 2, c.y / HR.y ** 2, c.z / HR.z ** 2).normalize();
                    const N = new THREE.Vector3().crossVectors(T, out).normalize(), B = new THREE.Vector3().crossVectors(N, T).normalize();
                    const tp = Math.pow(1 - u, 0.85) + 0.004, ww = w * tp * (u < 0.2 ? 0.45 + u / 0.2 * 0.55 : 1), tt = Math.max(t, w * 0.5) * Math.pow(tp, 0.75);   // مقطع مليان (مو شريحة) عشان ما تبان عصا من الجنب
                    for (let k = 0; k <= RD; k++) {
                        const a = k / RD * TAU, ca = Math.cos(a), sa = Math.sin(a);
                        const v = new THREE.Vector3().addScaledVector(N, Math.sign(ca) * Math.pow(Math.abs(ca), 0.7) * ww).addScaledVector(B, sa * tt);
                        pos.push(c.x + v.x - root.x, c.y + v.y - root.y, c.z + v.z - root.z);
                    }
                    if (i) for (let k = 0; k < RD; k++) { const a2 = (i - 1) * (RD + 1) + k, b2 = i * (RD + 1) + k; idx.push(a2, b2, a2 + 1, b2, b2 + 1, a2 + 1); }
                }
                const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
                const grp = new THREE.Group(); grp.position.copy(root); grp.add(mesh(g, hairM, 0, 0, 0)); head.add(grp);
                sway.push({ g: grp, amp: 0.02, ph: rnd() * TAU, sp: 0.8 + rnd() * 0.5 });
            };
            // 1) فوق (تحت): طبقة مسحوبة لورا تغطي الرأس، أطرافها سبايك طالعة لفوق ولورا
            for (let i = 0; i < 11; i++) {
                const k = i / 10 * 2 - 1, phi = k * 0.95, j = rnd();
                spike([mer(phi, 0.7, 0.03), mer(phi, 0.3, 0.08), mer(phi * 1.03, -0.2, 0.1), mer(phi * 1.06, -0.55 - 0.12 * j, 0.24 + 0.14 * j)], 0.5, 0.14);
            }
            // ورا فوق: طبقة لاصقة من التاج تنزل لين الخصلة المنفوشة
            for (let i = 0; i < 7; i++) {
                const k = i / 6 * 2 - 1, phi = k * 0.9, j = rnd();
                spike([mer(phi, -0.35, 0.04), mer(phi, -0.8, 0.07), mer(phi * 1.05, -1.2, 0.1), mer(phi * 1.1, -1.5 - 0.1 * j, 0.22 + 0.1 * j)], 0.5, 0.13);
            }
            // 2) الرفعة قدّام: من خط الشعر تطلع لفوق وتنسحب لورا، أطرافها تطير لفوق
            for (let i = 0; i < 7; i++) {
                const k = i / 6 * 2 - 1, phi = k * 0.85, j = rnd();
                spike([mer(phi, 1.02, 0.02), mer(phi * 0.96, 0.74, 0.26), mer(phi * 0.92, 0.34, 0.4 - k * k * 0.1), mer(phi * 0.88, -0.08 - 0.12 * j, 0.48 + 0.14 * j)], 0.46 - k * k * 0.1, 0.17);
            }
            // خصلة قدّام تلف لقدّام وتنزل (الخطّاف)
            spike([mer(0.28, 0.5, 0.3), mer(0.3, 0.82, 0.42), mer(0.32, 1.05, 0.38), mer(0.34, 1.2, 0.24)], 0.3, 0.12);
            // 3) الجوانب: خصل لاصقة مسحوبة لورا فوق الأذن
            [-1, 1].forEach((s) => [0.4, 0.15].forEach((y, r) => {
                spike([surf(s * 1.2, y + 0.04, 0.03), surf(s * 1.65, y, 0.06), surf(s * 2.1, y - 0.03, 0.1), surf(s * (2.5 + 0.1 * rnd()), y - 0.06 - r * 0.06, 0.24)], 0.32, 0.11);
            }));
            // 4) ورا: خصلة منفوشة — سبايك طالعة من نقطة وحدة لكل الجهات
            const C = surf(Math.PI, 0.0, 0.08), nB = V(0, 0.1, -1).normalize();
            for (let i = 0; i < 12; i++) {
                const b = i / 12 * TAU + 0.2, dir = V(Math.cos(b), Math.sin(b) * 0.95, 0), L = 0.45 + 0.25 * rnd();
                spike([C.clone().addScaledVector(dir, 0.05), C.clone().addScaledVector(dir, L * 0.45).addScaledVector(nB, 0.16), C.clone().addScaledVector(dir, L).addScaledVector(nB, 0.34)], 0.36, 0.14);
            }
            // 5) الرقبة: كم خصلة مدبّبة نازلة بالنص
            [-0.3, 0, 0.3].forEach((dp, i) => spike([surf(Math.PI + dp, -0.22, 0.04), surf(Math.PI + dp * 1.1, -0.55, 0.07), surf(Math.PI + dp * 1.25, -0.88 - (i === 1 ? 0.16 : 0), 0.14)], 0.34, 0.12));
            break;
        }
        case 0: case 11: case 12: {                                                // قصير، رفعة، مسرّح جنب (شعر حقيقي قصير)
            if (opts.lite || opts.hairQ === 'none') { cap(); bangs(7, 0.92, BANG_Y - 0.22); sideLocks(-0.35, 2); backLocks(-0.62, 9); break; }
            const cut = opts.hairCut || STYLE_CUT[style];
            realLongHair(head, hairM.color, mats, false, sway, true, cut);
            const hs = buildStrandHair(head, hairM.color.clone(), opts.hairQ || 'high', HR, cut);
            mats.push(hs.mat); sway.push({ sim: hs.step });
            break;
        }
        case 1:                                                                    // ضفاير: غرة خصل، خصل جنب الوجه لين الذقن، وذيلين
            cap(); bangs(7, 0.92, BANG_Y - 0.2); sideLocks(-0.55, 2); backLocks(-0.7, 9); [-1, 1].forEach(pigtail);
            break;
        case 2: case 7: case 8: case 9: case 10: {                                 // طويل وقصّاته (شعر حقيقي)
            const cut = opts.hairCut || STYLE_CUT[style];
            if (opts.lite || opts.hairQ === 'none') {   // الحلقات البعيدة/الجوال: قطع مجسّمة خفيفة (المتوسط: نسخة أقصر)
                if (cut === 'bob') { cap(); bangs(7, 0.92, BANG_Y - 0.22); sideLocks(-0.75, 2); backLocks(-0.9, 9); } else realLongHair(head, hairM.color, mats, !!opts.lite, sway);
                break;
            }
            // آلاف الشعرات بفيزياء، وتحتها طبقة تسد الفراغات. opts.hairQ: 'ultra' | 'high' | 'crowd' | 'none'
            realLongHair(head, hairM.color, mats, false, sway, true, cut);
            const hs = buildStrandHair(head, hairM.color.clone(), opts.hairQ || 'high', HR, cut);
            mats.push(hs.mat); sway.push({ sim: hs.step });
            break;
        }
        case 3: cap(); bangs(7, 0.92, BANG_Y - 0.22); sideLocks(-0.35, 2); backLocks(-0.62, 9);              // كعكتين
            [-1, 1].forEach((s) => head.add(mesh(G.bun, hairM, s * 0.5, TOP + 0.12, -0.12))); break;
        case 4: {                                                                  // كيرلي: غيمة كرات شعر ناعمة بأحجام مختلفة (والوجه مكشوف)
            cap();
            const N = opts.lite ? 40 : 76;
            for (let i = 0; i < N; i++) {
                const ph2 = Math.acos(1 - (i + 0.5) / N * 1.6), th = i * 2.399;
                const x = Math.sin(ph2) * Math.sin(th), y = Math.cos(ph2), z = Math.sin(ph2) * Math.cos(th);
                if (z > 0.3 && y < 0.5) continue;   // الوجه مكشوف
                const r = 0.62 + 0.22 * ((i * 7) % 5) / 4, o = mesh(G.blob, hairM, x * (HR.x + 0.02), y * (HR.y + 0.02) + 0.02, z * (HR.z + 0.02));
                o.scale.set(r, r * 0.9, r); head.add(o);
            }
            // حافة الغرة: كرات أصغر على خط الجبهة
            for (let i = 0; i < 7; i++) { const k = i / 6 * 2 - 1, ph = k * 0.95, p = surf(ph, BANG_Y + 0.06 - k * k * 0.12, 0.06); const o = mesh(G.blob, hairM, p.x, p.y, p.z); o.scale.setScalar(0.5 + (i % 2) * 0.08); head.add(o); }
            break;
        }
        case 5: {                                                                  // كاب: طاقية بلون اللبس وحافة قدّام وزر فوق، والشعر يطلع من تحتها
            if (opts.lite || opts.hairQ === 'none') { cap(); sideLocks(-0.3, 2, 0.2); backLocks(-0.55, 9, 0.22); }   // الخصل تطلع من تحت حافة الطاقية
            else { realLongHair(head, hairM.color, mats, false, sway, true, 'capped'); const hs = buildStrandHair(head, hairM.color.clone(), opts.hairQ || 'high', HR, 'capped'); mats.push(hs.mat); sway.push({ sim: hs.step }); }
            const capM = mat(accent || '#e2483d', { roughness: 0.6 }); mats.push(capM);
            const crown = mesh(new THREE.SphereGeometry(1, 48, 20, 0, TAU, 0, 1.2), capM, 0, 0, 0); crown.scale.set(HR.x + 0.19, HR.y + 0.12, HR.z + 0.19); head.add(crown);
            const brimG = new THREE.CylinderGeometry(1, 1, 0.09, 40, 1, false, -Math.PI / 2, Math.PI);
            const brimM = mat(new THREE.Color(accent || '#e2483d').multiplyScalar(0.78).getStyle(), { roughness: 0.6 }); mats.push(brimM);
            const brim = mesh(brimG, brimM, 0, (HR.y + 0.12) * Math.cos(1.2) + 0.03, 0.05); brim.scale.set(HR.x * 0.86, 1, (HR.z + 0.19) * 1.45); brim.rotation.x = 0.22; head.add(brim);
            const btn = mesh(G.tie, capM, 0, HR.y + 0.13, 0); btn.scale.set(0.6, 0.4, 0.6); head.add(btn);
            break;
        }
        case 6: {                                                                  // شماغ وعقال
            const ghutraM = new THREE.MeshStandardMaterial({ roughness: 0.9, side: THREE.DoubleSide, map: canvasTex(64, 64, (ctx) => {
                // نقشة الشماغ: أرضية بيضاء وشبكة حمرا رفيعة بمعيّنات صغيرة عند التقاطعات
                ctx.fillStyle = '#f6f3ec'; ctx.fillRect(0, 0, 64, 64); ctx.fillStyle = '#c4302b';
                ctx.fillRect(0, 30, 64, 4); ctx.fillRect(30, 0, 4, 64);
                [[0, 0], [64, 0], [0, 64], [64, 64]].forEach(([cx, cy]) => { ctx.beginPath(); ctx.moveTo(cx, cy - 12); ctx.lineTo(cx + 12, cy); ctx.lineTo(cx, cy + 12); ctx.lineTo(cx - 12, cy); ctx.fill(); });
            }) });
            ghutraM.map.wrapS = ghutraM.map.wrapT = THREE.RepeatWrapping; 
            mats.push(ghutraM);
            // قماش واحد: فوق يلبس الرأس، وتحت خط الأذن ينزل مستقيم لين الكتوف (يتوسّع شوي مع طيّات)، ومفتوح من قدّام عند الوجه
            const clothG = new THREE.SphereGeometry(1, 72, 40, Math.PI / 2 + 0.7, TAU - 1.4, 0, Math.PI * 0.94), pc = clothG.attributes.position;
            for (let i = 0; i < pc.count; i++) {
                let x = pc.getX(i), y = pc.getY(i), z = pc.getZ(i); const ph2 = Math.atan2(x, z), down = Math.max(0, -y);
                if (y < 0) { const r = Math.hypot(x, z) || 1; x /= r; z /= r; }   // تحت: جدار مستقيم بدل ما ينضم (شكل البيضة)
                const flare = 1 + down * down * 0.12, fold = 1 + 0.025 * down * Math.sin(ph2 * 11);
                const yy = y > 0 ? y * (HR.y + 0.09) : -down * 1.15;
                pc.setXYZ(i, x * (HR.x + 0.07) * flare * fold, yy, z * (HR.z + 0.07) * flare * fold);
            }
            clothG.computeVertexNormals();
            // النقشة بمقاس ثابت على القماش (مو ممطوطة): u حول الرأس، v على طول القماش من فوق
            const uv = clothG.attributes.uv;
            for (let i = 0; i < pc.count; i++) { const x = pc.getX(i), y = pc.getY(i), z = pc.getZ(i), r = Math.hypot(x, z); if (y > HR.y * 0.62) uv.setXY(i, x * 6, z * 6); else uv.setXY(i, Math.atan2(x, z) * 6.4, (y > 0 ? (Math.PI / 2 - Math.atan2(y, r)) * 1.1 : 1.6 - y) * 6); }   // فوق العقال: إسقاط من فوق (بدون تجمّع عند القمة)
            head.add(mesh(clothG, flow ? flow(ghutraM, -0.1, -1.15) : ghutraM, 0, 0, 0));   // الطرف النازل يتمرجح
            // فوق الرأس مقفول (القماش مفتوح من قدّام بس عند الوجه)
            const topG = new THREE.SphereGeometry(1, 48, 12, 0, TAU, 0, 1.05), pt = topG.attributes.position, tu = topG.attributes.uv;
            for (let i = 0; i < pt.count; i++) { pt.setXYZ(i, pt.getX(i) * (HR.x + 0.075), pt.getY(i) * (HR.y + 0.095), pt.getZ(i) * (HR.z + 0.075)); tu.setXY(i, pt.getX(i) * 6, pt.getZ(i) * 6); }
            topG.computeVertexNormals(); head.add(mesh(topG, ghutraM, 0, 0, 0));
            const iqalM = mat('#141414', { roughness: 0.5 });
            [0, 0.12].forEach((dy) => { const y0 = HR.y * 0.55 + dy, k = Math.sqrt(1 - (y0 / (HR.y + 0.09)) ** 2); const iq = mesh(new THREE.TorusGeometry(1, 0.055, 12, 48), iqalM, 0, y0, 0); iq.rotation.x = Math.PI / 2; iq.scale.set((HR.x + 0.11) * k, (HR.z + 0.11) * k, 1); head.add(iq); });   // العقال لاصق على الشماغ
            break;
        }
        case 'fedora': {
            const fm = mat('#3a2c22');
            big.add(mesh(new THREE.CylinderGeometry(0.72, 0.72, 0.04, 28), fm, 0, 0.3, 0));
            big.add(mesh(new THREE.CylinderGeometry(0.36, 0.42, 0.36, 24), fm, 0, 0.48, 0));
            big.add(mesh(new THREE.CylinderGeometry(0.425, 0.425, 0.08, 24), mat('#16110d'), 0, 0.36, 0));
            break;
        }
        case 'surgeon': { const sd = mesh(G.hairCap, mat('#3fb7a8', { side: THREE.DoubleSide }), 0, 0, 0); sd.scale.set(HX, HY, HZ); head.add(sd); break; }
        case 'hood': {
            // مفتوح من قدّام عشان تبان العيون الحمر
            const hood = mesh(new THREE.SphereGeometry(0.56, 24, 18, Math.PI / 2 + 0.75, TAU - 1.5, 0, 2.2), mat('#09090d', { roughness: 1, side: THREE.DoubleSide }), 0, 0.04, -0.06);
            hood.rotation.x = -0.2; big.add(hood);
            break;
        }
    }
    return sway;
}

/**
 * زينة الشعر (look.accs/accC — MafiaLooks.ACCS): list = [{k, col}] كل اللي مفعّلة بلونها، ويقدر يلبس أكثر من وحدة.
 * k: 1 طوق · 2 فيونكة · 3 وردة · 4 تاج · 5 بنسات · 6 آذان قطة · 7 نظارة · 8 تاج ورد. head = مركز الرأس.
 * ترجع قطع تتمرجح بهدوء (نفس نظام الشعر).
 */
function hairAcc(head, list, style, mats, lite) {
    const sway = [];
    if (!list || !list.length) return sway;
    const seg = lite ? 8 : 18;
    const S = (c, o) => { const m = mat(c, Object.assign({ roughness: 0.5 }, o || {})); mats.push(m); return m; };
    const gold = S('#f2c230', { roughness: 0.3, metalness: 0.6 }), pink = S('#ff8fb8', { roughness: 0.4 });
    // نقطة فوق سطح الشعر (phi = 0 قدّام، y من مركز الرأس) والاتجاه العمودي عليه — عشان القطعة تلصق على الرأس المدوّر
    const RX = HR.x + 0.13, RY = HR.y + 0.11, RZ = HR.z + 0.13;
    const at = (phi, y, off) => { const k = off || 0, c = Math.sqrt(Math.max(0.02, 1 - (y / RY) ** 2)); return new THREE.Vector3(Math.sin(phi) * (RX + k) * c, y + (k * y / RY), Math.cos(phi) * (RZ + k) * c); };
    const nrm = (p) => new THREE.Vector3(p.x / RX ** 2, p.y / RY ** 2, p.z / RZ ** 2).normalize();
    const place = (g, phi, y, off, spin) => {   // يلصق مجموعة على الرأس: z المحلي للخارج، وy المحلي لفوق
        const p = at(phi, y, off), n = nrm(p); g.position.copy(p);
        const m4 = new THREE.Matrix4().lookAt(new THREE.Vector3(), n, new THREE.Vector3(0, 1, 0)); g.quaternion.setFromRotationMatrix(m4);
        g.rotateZ(spin || 0); g.rotateY(Math.PI); head.add(g); return g;
    };
    const sph = (r, m, x, y, z, sx, sy, sz, par) => { const o = mesh(new THREE.SphereGeometry(r, seg, Math.max(6, seg - 6)), m, x, y, z); o.scale.set(sx || 1, sy || 1, sz || 1); par.add(o); return o; };
    const bob = (g, amp, ph) => sway.push({ g, amp, ph, sp: 1.2 });
    list.forEach(({ k: acc, col }) => {
    const before = head.children.length;
    const main = S(col), light = S(new THREE.Color(col).lerp(new THREE.Color('#ffffff'), 0.45).getStyle()), dark = S(new THREE.Color(col).multiplyScalar(0.75).getStyle());
    const shiny = S(col, { roughness: 0.3, metalness: 0.6 });
    switch (acc) {
        case 1: {   // طوق: شريط مدوّر فوق الرأس من أذن لأذن، مايل لقدّام شوي، وعليه نقاط فاتحة
            const pts = []; for (let i = 0; i <= 24; i++) { const t = -1.3 + 2.6 * i / 24; pts.push(new THREE.Vector3(Math.sin(t) * (HR.x + 0.1), Math.cos(t) * (HR.y + 0.09), 0)); }
            const band = new THREE.Group(); band.rotation.x = 0.36; head.add(band);
            band.add(mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 40, 0.07, lite ? 6 : 12, false), main, 0, 0, 0));
            [-1, 1].forEach((s) => { const e = pts[s < 0 ? 0 : 24]; band.add(mesh(new THREE.SphereGeometry(0.075, 12, 8), main, e.x, e.y, e.z)); });
            if (!lite) [-0.7, -0.35, 0, 0.35, 0.7].forEach((t) => sph(0.035, light, Math.sin(t) * (HR.x + 0.16), Math.cos(t) * (HR.y + 0.15), 0.02, 1, 1, 0.6, band));
            break;
        }
        case 2: {   // فيونكة كبيرة فوق جنب الرأس: جناحين منفوخين وعقدة بالنص وطرفين نازلين
            const g = place(new THREE.Group(), 0.62, 0.72, 0.1, -0.35); g.scale.setScalar(1.35);
            [-1, 1].forEach((s) => { const w = sph(0.2, main, s * 0.2, 0.02, 0, 1.15, 0.8, 0.45, g); w.rotation.z = s * 0.25; sph(0.1, light, s * 0.24, 0.04, 0.05, 1, 0.6, 0.3, g); });
            sph(0.09, dark, 0, 0, 0.04, 1, 1, 0.8, g);
            [-1, 1].forEach((s) => { const t = sph(0.08, main, s * 0.08, -0.17, -0.02, 0.7, 1.9, 0.35, g); t.rotation.z = s * 0.35; });
            bob(g, 0.05, 0.4);
            break;
        }
        case 3: {   // وردة فوق الأذن: خمس بتلات مدوّرة ونص أصفر وورقة خضرا
            const g = place(new THREE.Group(), -0.95, 0.42, 0.07, 0.3); g.scale.setScalar(1.45);
            for (let i = 0; i < 5; i++) { const a = i / 5 * TAU; sph(0.11, i % 2 ? main : light, Math.cos(a) * 0.12, Math.sin(a) * 0.12, 0, 1, 1, 0.45, g); }
            sph(0.075, gold, 0, 0, 0.04, 1, 1, 0.7, g);
            const leaf = sph(0.09, S('#5cbf6a'), 0.12, -0.2, -0.03, 0.6, 1.4, 0.3, g); leaf.rotation.z = 0.7;
            bob(g, 0.03, 1.1);
            break;
        }
        case 4: {   // تاج صغير ذهبي فوق الرأس: حلقة وأسنان مدوّرة الرؤوس وجواهر وردية
            const g = new THREE.Group(); g.position.set(0, HR.y + 0.06, 0.08); g.rotation.x = 0.25; head.add(g);
            const R = style === 3 ? 0.26 : 0.34;   // أصغر بين الكعكتين
            const ring = mesh(new THREE.TorusGeometry(R, 0.045, 8, lite ? 16 : 32), shiny, 0, 0.02, 0); ring.rotation.x = Math.PI / 2; g.add(ring);
            for (let i = 0; i < 5; i++) {
                const a = (i / 5) * TAU + Math.PI / 2, x = Math.cos(a) * R, z = Math.sin(a) * R, h = i === 0 ? 0.26 : 0.18;
                const sp = mesh(new THREE.ConeGeometry(0.07, h, lite ? 6 : 12), shiny, x, 0.04 + h / 2, z); g.add(sp);
                sph(0.04, i === 0 ? pink : shiny, x, 0.06 + h, z, 1, 1, 1, g);
                if (i === 0) sph(0.05, pink, x, 0.06, z + 0.04, 1, 1, 0.6, g);
            }
            break;
        }
        case 5: {   // بنسات: ثلاث بنسات ملوّنة على جنب الغرة، ونجمة صغيرة على وحدة
            [[0.78, 0.5, 0.55, main], [0.92, 0.36, 0.65, S('#ffd84a')], [1.04, 0.22, 0.75, light]].forEach(([phi, y, spin, m]) => {
                const g = place(new THREE.Group(), phi, y, 0.06, spin);
                g.add(mesh(new RoundedBoxGeometry(0.4, 0.09, 0.06, 2, 0.03), m, 0, 0, 0));
            });
            const st = place(new THREE.Group(), 0.74, 0.56, 0.11, 0);   // نجمة على أول بنسة
            for (let i = 0; i < 5; i++) { const a = i / 5 * TAU + Math.PI / 2; sph(0.06, pink, Math.cos(a) * 0.07, Math.sin(a) * 0.07, 0, 1, 1, 0.5, st); }
            sph(0.06, pink, 0, 0, 0, 1, 1, 0.5, st);
            break;
        }
        case 6: {   // آذان قطة: مثلّثات مدوّرة بلون الشعر وداخلها وردي
            const hm = main;
            [-1, 1].forEach((s) => {
                const g = new THREE.Group(); g.position.set(s * 0.5, HR.y * 0.78, -0.05); g.rotation.set(-0.1, 0, -s * 0.38); head.add(g);   // على جنب أعلى الرأس، مايلة لبرا
                const outer = mesh(new THREE.ConeGeometry(0.27, 0.55, lite ? 6 : 14, 1), hm, 0, 0.22, 0); outer.scale.z = 0.5; g.add(outer);
                const inner = mesh(new THREE.ConeGeometry(0.16, 0.36, lite ? 6 : 14, 1), pink, 0, 0.19, 0.1); inner.scale.z = 0.25; g.add(inner);
                bob(g, 0.04, s);
            });
            break;
        }
        case 7: {   // نظارة دايرية على العيون: إطارين وجسر، وعدسة شفافة خفيفة، وذراعين لين جنب الرأس
            const lensM = new THREE.MeshStandardMaterial({ color: '#dff3ff', transparent: true, opacity: 0.18, roughness: 0.05, depthWrite: false }); mats.push(lensM);
            const EY = -0.17, R = 0.2;
            [-1, 1].forEach((s) => {
                const x = s * 0.33, z = faceZ(x, EY, 0.07);
                const fr = onFace(mesh(new THREE.TorusGeometry(R, 0.028, 8, lite ? 16 : 32), main, x, EY, z)); head.add(fr);
                const ln = onFace(mesh(new THREE.CircleGeometry(R, lite ? 12 : 24), lensM, x, EY, z - 0.005)); ln.castShadow = false; head.add(ln);
                // الذراع: من طرف الإطار لين فوق الأذن على سطح الرأس
                const a = new THREE.Vector3(s * (0.33 + R), EY + 0.03, faceZ(s * (0.33 + R), EY + 0.03, 0.05)), b = new THREE.Vector3(s * (HR.x + 0.03), EY + 0.1, 0.05);
                head.add(mesh(new THREE.TubeGeometry(new THREE.LineCurve3(a, b), 1, 0.022, 6, false), main, 0, 0, 0));
            });
            const br = new THREE.Vector3(-0.13, EY + 0.04, faceZ(-0.13, EY + 0.04, 0.08)), br2 = new THREE.Vector3(0.13, EY + 0.04, faceZ(0.13, EY + 0.04, 0.08));
            head.add(mesh(new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(br, new THREE.Vector3(0, EY + 0.09, faceZ(0, EY + 0.09, 0.09)), br2), 8, 0.024, 6, false), main, 0, 0, 0));
            break;
        }
        case 8: {   // تاج ورد: حلقة ورود صغيرة حوالين أعلى الرأس، بلونها وأبيض بالتناوب، ونص أصفر، وأوراق خضرا بينها
            const g = new THREE.Group(); g.position.set(0, HR.y * 0.6, -0.04); g.rotation.x = 0.3; head.add(g);
            const RX2 = HR.x * 0.86 + 0.24, RZ2 = HR.z * 0.86 + 0.26, N = lite ? 8 : 11, white = S('#fbf7f0'), leafM = S('#5cbf6a');
            for (let i = 0; i < N; i++) {
                const a = i / N * TAU, f = new THREE.Group(); f.position.set(Math.sin(a) * RX2, 0, Math.cos(a) * RZ2);
                f.lookAt(f.position.clone().multiplyScalar(2)); g.add(f);   // الوردة وجهها للخارج
                const pm = i % 2 ? white : main;
                for (let j = 0; j < 5; j++) { const b = j / 5 * TAU; sph(0.1, pm, Math.cos(b) * 0.1, Math.sin(b) * 0.1, 0, 1, 1, 0.5, f); }
                sph(0.06, gold, 0, 0, 0.04, 1, 1, 0.6, f);
                const lf = sph(0.08, leafM, Math.sin(a + 0.29) * RX2 * 0.97, -0.07, Math.cos(a + 0.29) * RZ2 * 0.97, 0.6, 0.35, 1.3, g); lf.rotation.y = a;
            }
            break;
        }
    }
    // كل زينة: نجمع قطعها بمجسم واحد لكل مادة (تاج الورد ~90 قطعة ← 4) عشان ما تثقل الرسم بالرومات الكبيرة
    const added = head.children.slice(before), loose = added.filter((o) => o.isMesh);
    if (loose.length) { const gl = new THREE.Group(); loose.forEach((o) => { head.remove(o); gl.add(o); }); head.add(gl); mergeByMat(gl); }
    added.filter((o) => !o.isMesh).forEach(mergeByMat);
    });
    return sway;
}

/** يدمج كل القطع داخل المجموعة بمجسم واحد لكل مادة (بإحداثيات المجموعة)، فتتحرك المجموعة كلها مثل قبل */
function mergeByMat(g) {
    g.updateMatrixWorld(true);
    const inv = new THREE.Matrix4().copy(g.matrixWorld).invert(), byMat = new Map(), m4 = new THREE.Matrix4();
    g.traverse((o) => {
        if (!o.isMesh) return;
        let geo = o.geometry.clone().applyMatrix4(m4.multiplyMatrices(inv, o.matrixWorld));
        if (geo.index) geo = geo.toNonIndexed();
        Object.keys(geo.attributes).forEach((k) => { if (k !== 'position' && k !== 'normal') geo.deleteAttribute(k); });
        (byMat.get(o.material) || byMat.set(o.material, []).get(o.material)).push(geo);
    });
    [...g.children].forEach((c) => g.remove(c));
    byMat.forEach((geos, m) => {
        const merged = mergeGeometries(geos, false); geos.forEach((x) => x.dispose());
        const o = new THREE.Mesh(merged, m); o.castShadow = !m.transparent; g.add(o);
    });
}

export { buildChar, swayHair, bakeChar, faceZ, NECK, HR };
