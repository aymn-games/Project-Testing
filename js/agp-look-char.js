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

// حجم الشخصية بكل الألعاب: 1 = الحجم الأول، وكبّرناها 15%. الألعاب ترفع لافتة الاسم وغيرها بنفس النسبة (CHAR_SIZE)
export const CHAR_SIZE = 1.15;
export const CHAR_K = 0.55 * CHAR_SIZE;   // مقياس الشخصية بساحة المافيا (طولها كامل ~4.1 وحدة ← ~2.6 بالساحة)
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
const CHAR_GEO = {};
function charGeo(lo) {
    const k = lo ? 'lo' : 'hi';
    if (CHAR_GEO[k]) return CHAR_GEO[k];
    const s = lo ? 1 : 3, r = lo ? 8 : 18;
    CHAR_GEO[k] = {
        head: new THREE.SphereGeometry(1, r * 2, r + 4),
        eye: new THREE.SphereGeometry(0.145, r + 8, r + 4),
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
        bootTop: roundCyl(0.2, 0.19, 0.3, 0.06, r),        // ساق البوت (look.shoes = 1)
        bootCuff: roundCyl(0.215, 0.215, 0.07, 0.03, r),
        heel: new RoundedBoxGeometry(0.34, 0.08, 0.16, 1, 0.025),
        heelPost: roundCyl(0.05, 0.035, 0.16, 0.015, 8),   // كعب عالي (look.shoes = 4)
        strap: new RoundedBoxGeometry(0.44, 0.05, 0.08, 1, 0.02),   // سيور الصندل
        flare: roundCyl(0.17, 0.27, 0.4, 0.04, r),         // رجل البنطلون الواسع (look.bottom = 4)
        trim: new RoundedBoxGeometry(0.05, 1, 0.03, 1, 0.012),    // حواشي العباية
        pack: new RoundedBoxGeometry(0.66, 0.72, 0.3, s, 0.1),    // شنطة الظهر
        packPocket: new RoundedBoxGeometry(0.46, 0.3, 0.12, s, 0.05),
        packStrap: new RoundedBoxGeometry(0.09, 0.5, 0.04, 1, 0.015),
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
        neck: roundCyl(0.22, 0.25, NECK + 0.3, 0.04, r)
    };
    CHAR_GEO[k].skirtF = folded(CHAR_GEO[k].skirt, 10, 0.06, 0.2, -0.235);   // تنورة بطيّات
    CHAR_GEO[k].skirtL = folded(roundCyl(0.43, 0.72, 0.95, 0.07, r + 8), 10, 0.07, 0.45, -0.475);   // تنورة طويلة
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
    // الحذاء (look.shoes — MafiaLooks.SHOES): 0 كوتشي بمقدمة ونعل أبيض · 1 بوت لين نص الساق · 2 كلاسيك لامع بكعب. الشخصيات الخاصة كوتشي أسود
    const shoeKind = opts.outfit ? 0 : C.shoes, shoeC = shadow ? '#000' : opts.outfit ? '#18181f' : C.shoe;
    const sockM = S(shadow ? '#0b0b10' : '#f8fafc'), shoeM = S(shoeC, { roughness: shoeKind === 2 ? 0.28 : 0.4 }), toeM = S(shadow ? '#000' : '#f8fafc');
    const soleM = S(shadow ? '#000' : new THREE.Color(shoeC).multiplyScalar(0.45).getStyle(), { roughness: 0.7 }), studM = S(shadow ? '#000' : '#18181f', { roughness: 0.4 });
    const hairM = S(C.hair, { roughness: 0.48, side: THREE.DoubleSide });   // لمعة خفيفة مثل الشعر
    const mats = [skinM, outfitM, hemM, lowM, beltM, sleeveM, goldM, sockM, shoeM, toeM, soleM, studM, hairM];
    const cloth = [];   // القطع اللي تتحرك (clothify)
    // قماش يتحرك: نسخة من المادة بحركة على مقاس القطعة (عشان باقي القطع بنفس اللون تبقى ثابتة)
    const flow = (m, yTop, yBot, k) => { if (opts.lite) return m; const c2 = m.clone(); cloth.push(clothify(c2, yTop, yBot, k)); mats.push(c2); return c2; };
    const add = (geo, m, x, y, z, par) => { const o = mesh(geo, m, x, y, z); par.add(o); return o; };

    const root = new THREE.Group(), body = new THREE.Group(); body.scale.setScalar(CHAR_K); root.add(body);
    const style = opts.outfit ? (opts.outfit === 'detective' ? 'fedora' : opts.outfit === 'doctor' ? 'surgeon' : 'hood') : C.style;
    const girl = !opts.outfit && C.girl;   // بنت: البلوزة مع تنورة (الولد شورت)

    // نوع اللبس (look.outfit — MafiaLooks.OUTFITS): 0 بلوزة · 1 ثوب · 2 هودي · 3 جاكيت · 4 فستان. الشخصيات الخاصة (opts.outfit) لها لبسها
    const wear = opts.outfit ? -1 : C.outfit;
    // القطعة السفلية (look.bottom — MafiaLooks.BOTTOMS): 0 شورت · 1 تنورة · 2 بنطلون طويل. الثوب والفستان يغطون تحت (-1)
    const robed = wear === 1 || wear === 8 || wear === 10 || wear === 13;   // ثوب، عباية، بشت: القماش لين الكعب ويغطي الرجول
    const bot = robed || wear === 9 ? -1 : opts.outfit ? 0 : wear === 4 && C.bottom === 1 ? 0 : C.bottom;
    const longPants = bot === 2 || bot === 4, bare = shoeKind >= 3;   // الصندل والكعب والباليرينا بدون جوارب
    const whiteM = shadow ? outfitM : S('#f3efe6', { roughness: 0.7 }), creamM = shadow ? outfitM : S('#dcd6c8', { roughness: 0.7 });
    const accM = shadow ? outfitM : opts.outfit ? outfitM : S(outfitC, { roughness: 0.6 });
    mats.push(whiteM, creamM, accM);
    // ملمس نسيج خفيف على كل الأقمشة (مو على البشرة والشعر والجزمة)
    if (!opts.lite && !shadow) [outfitM, hemM, lowM, beltM, sleeveM, whiteM, creamM, accM].forEach((m) => { m.bumpMap = weave(); m.bumpScale = 0.35; m.roughness = Math.max(m.roughness, 0.78); });
    // الرجول: الفخذ من الحوض، والركبة محور للساق (جلوس = فخذ للأمام وساق للأسفل).
    // الثوب يغطيها بلونه (لو جلس يبان القماش على حضنه)، والبنطلون بلونه لين الكاحل، والباقي رجول وجوارب بيض
    const legM = robed ? outfitM : longPants ? lowM : skinM;
    const sockLegM = robed ? outfitM : longPants ? lowM : bare ? skinM : sockM;
    const legs = [-0.19, 0.19].map((x) => {
        const hip = new THREE.Group(); hip.position.set(x, 0.78, 0); body.add(hip);
        const th = add(G.thigh, legM, 0, -0.16, 0, hip); if (longPants) th.scale.set(1.14, 1, 1.14);   // البنطلون أوسع من الرجل
        const knee = new THREE.Group(); knee.position.y = -0.31; hip.add(knee);
        const sk = add(G.sock, sockLegM, 0, -0.13, 0, knee); if (longPants) sk.scale.set(1.12, 1, 1.12);
        add(G.rim, longPants ? beltM : sockLegM, 0, -0.02, 0, knee);
        if (bot === 4) add(G.flare, lowM, 0, -0.2, 0, knee);   // البنطلون الواسع: رجل تتسع تحت
        if (shoeKind === 3) {   // صندل: القدم مكشوفة بنعل وسيرين بلونه
            add(G.shoe, skinM, 0, -0.38, 0.06, knee).scale.set(0.86, 0.7, 0.95);
            add(G.sole, shoeM, 0, -0.47, 0.06, knee).scale.set(1, 1.6, 1);
            add(G.strap, shoeM, 0, -0.36, 0.18, knee).scale.set(0.92, 1, 1);
            add(G.strap, shoeM, 0, -0.34, -0.06, knee).scale.set(0.92, 1, 1);
        } else if (shoeKind === 4) {   // كعب: الجزمة مايلة (الكعب فوق) على عمود، وسير على الكاحل
            const f = new THREE.Group(); f.position.set(0, -0.36, 0.08); f.rotation.x = 0.22; knee.add(f);
            add(G.shoe, shoeM, 0, 0, 0, f).scale.set(0.82, 0.72, 0.98);
            add(G.toe, shoeM, 0, -0.03, 0.2, f).scale.set(0.85, 0.8, 1);
            add(G.sole, soleM, 0, -0.1, 0, f).scale.set(0.84, 0.7, 0.98);
            f.position.y = -0.33;
            add(G.heelPost, soleM, 0, -0.43, -0.12, knee);
            add(G.rim, shoeM, 0, -0.27, 0, knee).scale.set(0.95, 0.5, 0.95);
        } else if (shoeKind === 5) {   // باليرينا: واطية ناعمة بفيونكة صغيرة قدّام
            add(G.shoe, shoeM, 0, -0.41, 0.06, knee).scale.set(0.9, 0.55, 1);
            add(G.sole, soleM, 0, -0.47, 0.06, knee).scale.set(0.92, 0.7, 1);
            [-1, 1].forEach((s2) => { const bw = add(G.bow, soleM, s2 * 0.06, -0.36, 0.3, knee); bw.scale.set(0.6, 0.9, 1); bw.rotation.z = -s2 * 0.5; });
        } else if (shoeKind === 1) {   // بوت: ساق لين نص الساق بحافة، والجزمة كلها بلونه ونعل أغمق
            add(G.bootTop, shoeM, 0, -0.2, 0, knee);
            add(G.bootCuff, soleM, 0, -0.06, 0, knee);
            add(G.shoe, shoeM, 0, -0.36, 0.06, knee);
            add(G.toe, shoeM, 0, -0.39, 0.27, knee);
            add(G.sole, soleM, 0, -0.47, 0.06, knee).scale.set(1.03, 1.4, 1.02);
        } else if (shoeKind === 2) {   // كلاسيك: أنحف وأوطى ولامع، بكعب ونعل أغمق
            add(G.shoe, shoeM, 0, -0.38, 0.07, knee).scale.set(0.92, 0.82, 1.02);
            add(G.toe, shoeM, 0, -0.41, 0.27, knee).scale.set(0.95, 0.85, 1);
            add(G.sole, soleM, 0, -0.47, 0.07, knee).scale.set(0.94, 0.8, 1);
            add(G.heel, soleM, 0, -0.49, -0.13, knee);
        } else {
            add(G.shoe, shoeM, 0, -0.36, 0.06, knee);
            add(G.toe, toeM, 0, -0.39, 0.27, knee);
            add(G.sole, toeM, 0, -0.47, 0.06, knee);
        }
        return { hip, knee };
    });
    let torso, robe = null, longSkirt = null, cloak = null;
    const extraSway = [];
    // الكم: قصير منفوخ بسوار ملوّن وتحته الذراع (sleeve=false)، أو طويل لين الرسغ بلون اللبس (sleeve=true)
    const arm = (s, long, sleeveCol, cuffCol) => {
        const g = new THREE.Group(); g.position.set(s * 0.5, 1.97, 0); body.add(g);
        if (long) {
            add(G.puff, sleeveCol, 0, -0.22, 0, g).scale.set(0.9, 1.5, 0.9);   // الكم أوسع من الذراع
            add(G.forearm, sleeveCol, 0, -0.66, 0, g).scale.set(1.24, 0.85, 1.24);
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
    // القطعة السفلية تحت البلوزة والهودي والجاكيت: تنورة بطيّات، أو شورت (والبنطلون = شورت + الرجول بلونه)
    const lower = () => {
        if (bot === 1) add(G.skirtF, flow(lowM, 0.2, -0.235), 0, 0.98, 0, body);
        else if (bot === 3) longSkirt = add(G.skirtL, flow(lowM, 0.45, -0.475), 0, 0.74, 0, body);
        else add(G.shorts, lowM, 0, 1.08, 0, body);
    };
    if (wear === 1 || wear === 10 || wear === 13) {
        // الثوب: قطعة وحدة بلون اللبس لين الكعب، ياقة قايمة صغيرة، وسحّاب أزرار قدّام، وأكمام طويلة بكبك
        torso = add(G.torso, outfitM, 0, 1.68, 0, body);
        robe = add(G.robeF, flow(outfitM, 0.15, -0.61), 0, 0.82, 0, body);
        add(G.collar2, outfitM, 0, 2.08, 0, body).scale.set(0.82, 1.3, 0.82);   // ياقة الثوب قايمة حول الرقبة
        add(G.placket, hemM, 0, 1.84, 0.425, body);
        [1.92, 1.8].forEach((y) => add(G.stud, goldM, 0, y, 0.45, body));
        armL = arm(-1, true, outfitM, outfitM); armR = arm(1, true, outfitM, outfitM);
        if (wear === 13) {
            // الصديري: سترة بدون أكمام فوق الثوب، مفتوحة قدّام، بلون «القطعة السفلية» (pants) وحواشي ذهبية وزرارين
            const vm = S(lowC, { roughness: 0.55 }); vm.side = THREE.DoubleSide; mats.push(vm);
            add(new THREE.CylinderGeometry(0.455, 0.47, 0.74, opts.lite ? 12 : 28, 1, true, 0.33, TAU - 0.66), vm, 0, 1.68, 0, body);
            add(new THREE.CylinderGeometry(0.3, 0.455, 0.1, opts.lite ? 12 : 28, 1, true, 0.33, TAU - 0.66), vm, 0, 2.09, 0, body);
            [-1, 1].forEach((s2) => { const t = add(G.trim, goldM, s2 * Math.sin(0.35) * 0.465, 1.68, Math.cos(0.35) * 0.465, body); t.scale.set(1, 0.74, 1); t.rotation.y = s2 * 0.35; add(G.stud, goldM, s2 * 0.19, 1.6, 0.44, body).scale.setScalar(1.6); });
        }
        if (wear === 10) {
            // البشت: عباءة مفتوحة قدّام فوق الثوب بلون «القطعة السفلية» (pants)، وحواشيها ذهبية على الفتحة والكتوف
            const bm = flow(lowM, 0.6, -0.65); bm.side = THREE.DoubleSide;
            cloak = add(new THREE.CylinderGeometry(0.8, 0.88, 1.34, opts.lite ? 12 : 28, 1, true, 0.42, TAU - 0.84), bm, 0, 1.37, 0, body);   // يغطي الذراعين
            add(new THREE.CylinderGeometry(0.3, 0.8, 0.2, opts.lite ? 12 : 28, 1, true, 0.42, TAU - 0.84), bm, 0, 2.13, 0, body);   // فوق الكتوف
            [-1, 1].forEach((s2) => { const t = add(G.trim, goldM, s2 * Math.sin(0.44) * 0.84, 1.37, Math.cos(0.44) * 0.84, body); t.scale.set(1.4, 1.34, 1.4); t.rotation.y = s2 * 0.44; });
        }
    } else if (wear === 2) {
        // الهودي: بلون اللبس وحافة مضلّعة أغمق، جيب كنغر قدّام، قبعة الهودي ملفوفة ورا الرقبة، وخيطين؛ وبنطلون طويل
        torso = add(G.torso, outfitM, 0, 1.68, 0, body);
        add(G.hem, hemM, 0, 1.33, 0, body).scale.set(1.04, 1.4, 1.04);
        add(G.pocket, hemM, 0, 1.5, 0.405, body);
        const hood = add(G.hoodRoll, outfitM, 0, 2.02, -0.1, body); hood.rotation.x = Math.PI / 2 + 0.25; hood.scale.set(1, 1.05, 0.8);
        [-1, 1].forEach((s2) => { const pv = new THREE.Group(); pv.position.set(s2 * 0.09, 1.96, 0.43); body.add(pv); add(G.string, whiteM, 0, -0.1, 0, pv); extraSway.push({ g: pv, amp: 0.12, ph: s2 * 1.7, sp: 1.6 }); });   // الخيطين يتمرجحون
        lower();
        armL = arm(-1, true, outfitM, hemM); armR = arm(1, true, outfitM, hemM);
    } else if (wear === 3) {
        // قميص وجاكيت: جاكيت مفتوح بلون اللبس، وتحته قميص أبيض يبان قدّام بياقته، وطيّتين للجاكيت؛ وبنطلون بحزام
        torso = add(G.torso, outfitM, 0, 1.68, 0, body);
        add(G.hem, hemM, 0, 1.33, 0, body).scale.set(1.04, 1.1, 1.04);
        add(G.shirtFront, whiteM, 0, 1.68, 0.385, body);
        add(G.ruff, whiteM, 0, 2.03, 0, body).scale.set(0.95, 1, 0.95);
        [-1, 1].forEach((s2) => { const lp = add(G.lapel, hemM, s2 * 0.13, 1.84, 0.425, body); lp.rotation.set(-0.12, 0, s2 * 0.32); });
        lower();
        if (bot !== 1 && bot !== 3) add(G.belt, beltM, 0, 1.25, 0, body);
        [1.74, 1.56].forEach((y) => add(G.stud, studM, 0.17, y, 0.43, body).scale.setScalar(1.6));   // أزرار الجاكيت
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
        if (bot === 3) lower();   // تحته تنورة طويلة تبان، والبنطلون يبان برجوله (legM)، والشورت مخفي
        armL = arm(-1, false, outfitM, whiteM); armR = arm(1, false, outfitM, whiteM);
    } else if (wear === 9) {
        // الفستان الطويل: نفس الفستان بتنورة طويلة لين الكاحل بطيّات، وشريطة خصر وياقة بيضاء
        torso = add(G.torso, outfitM, 0, 1.68, 0, body);
        add(G.ruff, whiteM, 0, 2.03, 0, body);
        [-1, 1].forEach((s2) => { const bw = add(G.bow, whiteM, s2 * 0.1, 1.93, 0.42, body); bw.rotation.set(0.1, 0, -s2 * 0.5); });
        add(G.belt, whiteM, 0, 1.31, 0, body).scale.set(1.01, 1.4, 1.01);
        longSkirt = add(G.skirtL, flow(outfitM, 0.45, -0.475), 0, 0.74, 0, body); longSkirt.scale.set(1.12, 1, 1.12);
        armL = arm(-1, false, outfitM, whiteM); armR = arm(1, false, outfitM, whiteM);
    } else if (wear === 5) {
        // تيشيرت: سادة بلونه، ياقة دايرية أغمق، ورسمة دايرية بيضاء على الصدر، وكم قصير
        torso = add(G.torso, outfitM, 0, 1.68, 0, body);
        add(G.hem, hemM, 0, 1.33, 0, body).scale.set(1.04, 1.1, 1.04);
        add(G.collar, hemM, 0, 2.02, 0, body).rotation.x = Math.PI / 2;
        const pr = add(G.button, whiteM, 0, 1.74, 0.4, body); pr.scale.set(0.85, 0.85, 0.25);
        add(G.stud, outfitM, 0, 1.74, 0.44, body).scale.setScalar(2.4);
        lower();
        armL = arm(-1, false, outfitM, hemM); armR = arm(1, false, outfitM, hemM);
    } else if (wear === 11) {
        // فنيلة كورة: ياقة V وحواف الكم بيضاء، شعار صغير على الصدر، ورقم كبير ورا
        torso = add(G.torso, outfitM, 0, 1.68, 0, body);
        add(G.hem, hemM, 0, 1.33, 0, body).scale.set(1.04, 1.1, 1.04);
        add(G.collar, whiteM, 0, 2.02, 0, body).rotation.x = Math.PI / 2;
        [-1, 1].forEach((s2) => { const v = add(G.lapel, whiteM, s2 * 0.06, 1.93, 0.41, body); v.scale.set(0.7, 0.5, 1); v.rotation.z = s2 * 0.6; });
        add(G.button, whiteM, -0.2, 1.8, 0.39, body).scale.set(0.5, 0.55, 0.2);
        if (!opts.lite) {
            const tex = TEX['num10'] || (TEX['num10'] = canvasTex(128, 128, (ctx) => { ctx.fillStyle = '#fff'; ctx.font = '900 92px Arial'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('10', 64, 70); }));
            const nm = new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false }); mats.push(nm);
            const num = add(new THREE.PlaneGeometry(0.5, 0.5), nm, 0, 1.7, -0.445, body); num.rotation.y = Math.PI; num.castShadow = false;
        }
        lower();
        armL = arm(-1, false, outfitM, whiteM); armR = arm(1, false, outfitM, whiteM);
    } else if (wear === 12) {
        // بدلة رياضية: جاكيت بسحّاب وياقة واقفة، وخطين بيض على طول الكم
        torso = add(G.torso, outfitM, 0, 1.68, 0, body);
        add(G.hem, hemM, 0, 1.33, 0, body).scale.set(1.05, 1.3, 1.05);
        add(G.collar2, outfitM, 0, 2.06, 0, body).scale.set(0.95, 1.4, 0.95);
        add(G.placket, whiteM, 0, 1.7, 0.425, body).scale.set(0.35, 1.9, 1);
        add(G.stud, whiteM, 0, 2.02, 0.44, body).scale.setScalar(1.8);
        lower();
        armL = arm(-1, true, outfitM, hemM); armR = arm(1, true, outfitM, hemM);
        [[armL, -1], [armR, 1]].forEach(([g, s2]) => { [[-0.3, 0.42], [-0.68, 0.3]].forEach(([y, h]) => add(G.trim, whiteM, s2 * 0.172, y, 0, g).scale.set(1, h, 1.2)); });
    } else if (wear === 6) {
        // كنزة: صوف بلونه بخطين بيض عريضين، ياقة عالية وحافة مضلّعة أغمق، وكم طويل
        torso = add(G.torso, outfitM, 0, 1.68, 0, body);
        [1.8, 1.6].forEach((y) => add(G.band, whiteM, 0, y, 0, body).scale.set(1.005, 0.35, 1.005));
        add(G.hem, hemM, 0, 1.33, 0, body).scale.set(1.05, 1.5, 1.05);
        add(G.collar2, hemM, 0, 2.06, 0, body).scale.set(0.9, 1.5, 0.9);
        lower();
        armL = arm(-1, true, outfitM, hemM); armR = arm(1, true, outfitM, hemM);
    } else if (wear === 7) {
        // قميص: ياقة بطرفين، وسحّاب أزرار بيض قدّام، وجيب على الصدر، وكم طويل بكبك
        torso = add(G.torso, outfitM, 0, 1.68, 0, body);
        add(G.hem, outfitM, 0, 1.33, 0, body).scale.set(1.03, 1.1, 1.03);
        add(G.ruff, outfitM, 0, 2.03, 0, body).scale.set(0.95, 1, 0.95);
        [-1, 1].forEach((s2) => { const lp = add(G.lapel, hemM, s2 * 0.09, 1.95, 0.4, body); lp.scale.set(1.3, 0.45, 1); lp.rotation.set(-0.3, 0, s2 * 0.9); });
        add(G.placket, hemM, 0, 1.68, 0.425, body).scale.set(0.8, 1.7, 1);
        [1.86, 1.7, 1.54].forEach((y) => add(G.stud, whiteM, 0, y, 0.445, body));
        add(G.flap, hemM, -0.22, 1.8, 0.4, body).rotation.y = -0.45;
        lower();
        if (bot !== 1 && bot !== 3) add(G.belt, beltM, 0, 1.25, 0, body);
        armL = arm(-1, true, outfitM, hemM); armR = arm(1, true, outfitM, hemM);
    } else if (wear === 8) {
        // العباية: قطعة وحدة لين الكعب أوسع من الثوب، مفتوحة قدّام بحواشي ذهبية، وأكمام طويلة بكبك ذهبي
        torso = add(G.torso, outfitM, 0, 1.68, 0, body);
        robe = add(G.robeF, flow(outfitM, 0.15, -0.61), 0, 0.82, 0, body); robe.scale.set(1.1, 1, 1.1);
        add(G.collar2, outfitM, 0, 2.06, 0, body).scale.set(0.85, 1, 0.85);
        [-1, 1].forEach((s2) => {
            add(G.trim, goldM, s2 * 0.07, 1.64, 0.43, body).scale.set(1, 0.72, 1);
            const t2 = add(G.trim, goldM, s2 * 0.1, 0.82, 0.53, body); t2.scale.set(1, 1.1, 1); t2.rotation.set(-0.07, 0, -s2 * 0.04);
        });
        armL = arm(-1, true, outfitM, goldM); armR = arm(1, true, outfitM, goldM);
    } else {
        // البلوزة (تصميم صاحب المنصة): بيضاء، وعليها حزام عريض بلون قميص اللاعب، وياقة مكشكشة وفيونكة
        // بنفس اللون، وشريط أوف وايت تحت، والتنورة أو الشورت. الكم قصير منفوخ بسوار ملوّن، وتحته الذراع والكف
        torso = add(G.torso, opts.outfit ? outfitM : whiteM, 0, 1.68, 0, body);
        add(G.band, accM, 0, 1.66, 0, body);
        add(G.hem, creamM, 0, 1.33, 0, body).scale.set(1.04, 1.4, 1.04);
        add(G.ruff, accM, 0, 2.03, 0, body);
        if (!opts.outfit) [-1, 1].forEach((s2) => { const bw = add(G.bow, accM, s2 * 0.1, 1.93, 0.42, body); bw.rotation.set(0.1, 0, -s2 * 0.5); });
        add(G.belt, beltM, 0, 1.27, 0, body);
        lower();
        armL = arm(-1, false, opts.outfit ? sleeveM : whiteM, accM); armR = arm(1, false, opts.outfit ? sleeveM : whiteM, accM);
    }

    // زينة الجسم (قلادة، شنطة ظهر، ساعة، سكارف): بلونها من accC، وتنلبس مع كل التسريحات
    if (!opts.outfit) C.accs.forEach(({ k: ak, col }) => {
        const m = S(col, { roughness: 0.45 }), dk = S(new THREE.Color(col).multiplyScalar(0.7).getStyle()); mats.push(m, dk);
        if (ak === 10) {   // قلادة: سلسلة رفيعة حول الرقبة ومعلّقة قدّام
            const ch = S(col, { roughness: 0.25, metalness: 0.7 }); mats.push(ch);
            const ring = add(new THREE.TorusGeometry(0.335, 0.016, 6, opts.lite ? 16 : 36), ch, 0, 1.99, 0.03, body); ring.rotation.x = Math.PI / 2 + 0.42;
            add(G.stud, ch, 0, 1.86, 0.43, body).scale.set(2.6, 3, 1.6);
        } else if (ak === 12) {   // شنطة ظهر: جسم وجيب أفتح، وحزامين قدّام على الكتوف
            add(G.pack, m, 0, 1.66, -0.55, body);
            add(G.packPocket, S(new THREE.Color(col).lerp(new THREE.Color('#ffffff'), 0.3).getStyle()), 0, 1.52, -0.74, body);
            [-1, 1].forEach((s2) => { add(G.packStrap, dk, s2 * 0.2, 1.8, 0.405, body); const t = add(G.packStrap, dk, s2 * 0.2, 2.03, -0.08, body); t.scale.set(1, 1.2, 1); t.rotation.x = Math.PI / 2; });
        } else if (ak === 14) {   // سكارف: لفة سميكة حول الرقبة وطرف نازل قدّام
            const sc = add(G.hoodRoll, flow(m, 10, 9, 1), 0, 2.03, 0, body); sc.rotation.x = Math.PI / 2; sc.scale.set(1.06, 1.06, 0.9);
            const tail = add(G.packStrap, m, 0.18, 1.76, 0.43, body); tail.scale.set(1.9, 1, 1.4); tail.rotation.z = 0.12;
        }
    });
    const watch = !opts.outfit && C.accs.find((a) => a.k === 13);
    if (watch) {   // ساعة على اليد اليسار: سوار وشاشة صغيرة
        const wm = S(watch.col, { roughness: 0.4 }), face = S('#dff3ff', { roughness: 0.15, metalness: 0.2 }); mats.push(wm, face);
        add(G.rim, wm, 0, -0.8, 0, armL).scale.set(0.82, 0.9, 0.82);
        const sc2 = add(G.stud, face, -0.15, -0.8, 0, armL); sc2.scale.set(1.2, 2.6, 2.6);
    }

    const broad = !opts.outfit && !C.girl;
    // اللبس أوسع شوي من الجسم (مو لاصق): كل قطع الجذع تتوسّع بالعرض والعمق، والذراعين تبعد معها، والقطع تحت الخصر أقل
    body.children.forEach((o) => {
        if (legs.some((l) => l.hip === o)) return;
        const y = o.position.y, k = y > 1.2 && y < 2.12 ? 1.07 : y > 0.6 && y <= 1.2 ? 1.04 : 1;
        if (k === 1) return;
        const kx = k * (broad && k > 1.05 ? 1.07 : 1);   // الولد: الجذع والكتوف أعرض
        o.position.x *= kx; o.position.z *= k;
        if (o.isMesh && o !== torso) { o.scale.x *= kx; o.scale.z *= k; }
    });
    torso.scale.set(broad ? 1.145 : 1.07, 1, 1.07);

    // الرأس: يدور من الذقن (head) والمحتوى فوقه (hc = مركز الرأس)
    // الرقبة: قطعة قصيرة بلون البشرة بين الياقة والرأس (الرأس مرفوع بطولها NECK)، وطرفها الفوقاني داخل الرأس المدوّر
    add(G.neck, skinM, 0, 2.03 + NECK / 2 + 0.07, 0, body);
    const head = new THREE.Group(); head.position.y = 2.04 + NECK; body.add(head);
    const hc = new THREE.Group(); hc.position.y = HEAD_H / 2 + 0.02; head.add(hc);   // الرأس مرفوع شوي عن الياقة
    add(G.head, skinM, 0, 0, 0, hc).scale.set(HR.x, HR.y, HR.z);
    const face = buildFace(hc, G, C, { shadow, lite: !!opts.lite, girl: C.girl && !opts.outfit, special: !!opts.outfit, mats, S });
    const eyes = face.eyes, mouth = face.mouth;

    const hairSway = buildHair(hc, style, hairM, mats, G, shadow ? '#0b0b10' : C.shirt, opts, flow, girl).concat(extraSway);
    // زينة الشعر: كل اللي مفعّلة بلونها. مع الكاب والشماغ النظارة بس (الباقي فوق الرأس)
    if (!opts.outfit) hairSway.push(...hairAcc(hc, C.accs.filter((a) => (a.k <= 9 || a.k === 11) && (L.ACC_ANY.indexOf(a.k - 1) >= 0 || !L.isCapped(style))), style, mats, !!opts.lite));

    // الشخصية ترمي ظلها على الأرض بس، وما تستقبل ظل من نفسها: ظل الشعر كان يغمّق الوجه (رمادي)
    // ويطلع خطوط كثيفة على الشعر (shadow acne). الحلقات البعيدة (فوق 25 لاعب): بدون ظلال أبداً عشان الأداء
    root.traverse((o) => { o.receiveShadow = false; if (opts.lite) o.castShadow = false; });
    root.userData.base = mats.map((m) => m.color.clone());
    const c = { root, body, head, hc, armL, armR, legs, eyes, mouth, brows: face.brows, faceMood: face.mood, mats, torso, robe, sitY: SIT_Y, hairSway, cloth };
    c.sit = (on) => {
        c.sitY = on ? SIT_Y : 0; body.position.y = c.sitY;
        legs.forEach((l) => { l.hip.rotation.x = on ? -Math.PI / 2 : 0; l.knee.rotation.x = on ? Math.PI / 2 : 0; });
        // الثوب: وهو جالس ينتهي عند الحضن (والفخذين بلونه) بدل ما يخترق الكرسي لين الأرض
        if (robe) { robe.scale.y = on ? 0.56 : 1; robe.position.y = on ? 1.09 : 0.82; }
        if (longSkirt) { longSkirt.scale.y = on ? 0.4 : 1; longSkirt.position.y = on ? 1.03 : 0.74; }
        if (cloak) { cloak.scale.y = on ? 0.72 : 1; cloak.position.y = on ? 1.58 : 1.38; }
    };
    c.sit(true);
    return c;
}

// ---------------------------------------------------------------- الوجه
// العيون والحواجب والفم والخدود والخشم. المقاسات بوحدات الرأس (hc = مركز الرأس)، والعيون تحت النص (أحلى للتشيبي).
const EYE_Y = -0.2, EYE_X = 0.33, BROW_Y = 0.055, MOUTH_Y = -0.48;
const TEX = {};
/** ملمس العين: بؤبؤ ملوّن متدرّج (غامق فوق وفاتح تحت) وحدقة ولمعة صغيرة تحت — لونه من لون الشعر (الغامق ← بني) */
function eyeTex(hairHex) {
    const hc = new THREE.Color(hairHex), lum = hc.r * 0.3 + hc.g * 0.59 + hc.b * 0.11;
    const iris = lum < 0.12 ? new THREE.Color('#7a4f36') : hc.clone().lerp(new THREE.Color('#7a4f36'), 0.35);
    const key = 'eye' + iris.getHexString();
    if (TEX[key]) return TEX[key];
    const css = (c, k) => '#' + c.clone().multiplyScalar(k).getHexString();
    return (TEX[key] = canvasTex(128, 128, (ctx) => {
        ctx.fillStyle = '#1a1220'; ctx.fillRect(0, 0, 128, 128);
        const g = ctx.createLinearGradient(0, 22, 0, 122);
        g.addColorStop(0, css(iris, 0.28)); g.addColorStop(0.55, css(iris, 0.8)); g.addColorStop(1, css(iris.clone().lerp(new THREE.Color('#ffffff'), 0.35), 1));
        ctx.fillStyle = g; ctx.beginPath(); ctx.ellipse(64, 72, 46, 50, 0, 0, TAU); ctx.fill();
        ctx.fillStyle = '#120c16'; ctx.beginPath(); ctx.ellipse(64, 66, 22, 26, 0, 0, TAU); ctx.fill();   // الحدقة
        ctx.strokeStyle = 'rgba(20,12,24,.85)'; ctx.lineWidth = 5; ctx.beginPath(); ctx.ellipse(64, 72, 46, 50, 0, 0, TAU); ctx.stroke();
        ctx.fillStyle = 'rgba(255,255,255,.28)'; ctx.beginPath(); ctx.ellipse(64, 104, 26, 10, 0, 0, TAU); ctx.fill();   // انعكاس خفيف تحت
        ctx.fillStyle = '#ffffff'; ctx.beginPath(); ctx.arc(46, 92, 7, 0, TAU); ctx.fill();   // لمعة صغيرة تحت يسار
    }));
}
/** خدود ناعمة: دائرة بتدرّج شفاف (بدل البيضاوي الصلب) */
function blushTex() {
    return TEX.blush || (TEX.blush = canvasTex(64, 64, (ctx) => {
        const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
        g.addColorStop(0, 'rgba(255,120,130,.75)'); g.addColorStop(0.55, 'rgba(255,130,140,.4)'); g.addColorStop(1, 'rgba(255,140,150,0)');
        ctx.fillStyle = g; ctx.fillRect(0, 0, 64, 64);
    }));
}
/** بقعة ناعمة بيضاء (تتلوّن بلون المادة): ظل العيون والخدود القوية */
function softTex() {
    return TEX.soft || (TEX.soft = canvasTex(64, 64, (ctx) => {
        const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
        g.addColorStop(0, 'rgba(255,255,255,.9)'); g.addColorStop(0.5, 'rgba(255,255,255,.5)'); g.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.fillStyle = g; ctx.fillRect(0, 0, 64, 64);
    }));
}
/** كرة بإسقاط UV مسطّح من قدّام (للعين: الملمس يطلع دائرة على الوجه) */
function planarSphere(r, w, h) {
    const g = new THREE.SphereGeometry(r, w, h), P = g.attributes.position, uv = g.attributes.uv;
    for (let i = 0; i < P.count; i++) uv.setXY(i, P.getX(i) / r * 0.5 + 0.5, P.getY(i) / r * 0.5 + 0.5);
    return g;
}
/** يلصق مجموعة على سطح الوجه عند (x,y) */
function faceGroup(hc, x, y, out) { const g = new THREE.Group(); g.position.set(x, y, faceZ(x, y, out)); onFace(g); hc.add(g); return g; }

/**
 * يبني الوجه ويرجع { eyes, mouth, brows, mood(k) }:
 * - eyes: [عين، لمعة، عين، لمعة] (أو [عين، عين] بالخفيف/الظل) — الألعاب تصغّر scale.y للرمشة (userData.sy).
 *   الرموش قطع داخل العين نفسها فتنرمش معها.
 * - mouth: مجموعة الفم اللي الألعاب تغيّر scale.x/y حقها (الضحكة تفتحه).
 * - mood(k): الحواجب (ترتفع بالخوف والحزن وتنزل بالتركيز) والفم مقلوب بالحزن.
 */
function buildFace(hc, G, C, o) {
    const { shadow, lite, girl, mats, S } = o;
    const eyes = [], brows = [];
    // الوجه (look.face — MafiaLooks.FACES): 1 رموش كثيفة · 2 أحمر شفايف · 4 ظل عيون · 8 خدود · 16 نمش · 32 شامة
    const F = shadow || o.special ? 0 : C.face | 0;
    const hi = !shadow && !lite;
    if (hi && !G.eyeT) G.eyeT = planarSphere(0.155, 40, 26);
    const eyeM = shadow ? mat('#ff0000', { emissive: '#ff0000', emissiveIntensity: 1 })
        : hi ? S('#ffffff', { roughness: 0.25, map: eyeTex(C.hair) }) : S('#2a2130', { roughness: 0.35 });
    const shineM = new THREE.MeshBasicMaterial({ color: '#ffffff' });
    const lashM = S('#1a1220', { roughness: 0.6 });
    const browM = S('#' + new THREE.Color(C.hair).multiplyScalar(0.78).getHexString(), { roughness: 0.6 });
    mats.push(eyeM, lashM, browM);
    [-1, 1].forEach((s) => {
        const x = s * EYE_X;
        const e = onFace(mesh(hi ? G.eyeT : G.eye, eyeM, x, EYE_Y, faceZ(x, EYE_Y, -0.02))); hc.add(e);
        const ey = girl || o.special ? 1.22 : 1.1;   // عيون الولد أقصر شوي (أرجل)
        e.scale.set(1, ey, 0.3); e.userData.sy = ey; eyes.push(e);
        if (hi) {
            // خط الرمش فوق العين (قوس على حافتها) — للبنت أسمك وبطرف مرفوع لبرا، والرموش الكثيفة أسمك وأطول وأكثر
            const thick = F & 1, R = 0.155, arc = new THREE.Mesh(new THREE.TorusGeometry(R * 0.93, thick ? 0.034 : girl ? 0.026 : 0.019, 6, 24, Math.PI * 0.82), lashM);
            arc.position.z = R * 0.52; arc.rotation.z = Math.PI * 0.09; arc.scale.z = 2.5; e.add(arc);
            if (girl || thick) (thick ? [0, 1, 2, 3] : [0, 1]).forEach((j) => {
                const f = new THREE.Mesh(new THREE.ConeGeometry(thick ? 0.022 : 0.018, (thick ? 0.13 : 0.09) - j * (thick ? 0.018 : 0.02), 6), lashM);
                const a = 0.18 + j * (thick ? 0.24 : 0.3);   // زاوية على حافة العين (من الطرف البراني)
                f.position.set(s * Math.cos(a) * R * 0.96, Math.sin(a) * R * 0.96 + 0.02, R * 0.5);
                f.rotation.z = -s * (0.9 + j * 0.25); f.scale.z = 2.5; e.add(f);
            });
            const sh = new THREE.Mesh(G.shine, shineM); sh.position.set(x + 0.055, EYE_Y + 0.07, faceZ(x + 0.055, EYE_Y + 0.07, 0.022)); sh.scale.setScalar(1.15); hc.add(sh); sh.userData.sy = 1.15; eyes.push(sh);
        }
        if (shadow) return;
        // الحاجب: كبسولة مقوّسة بلون الشعر أغمق، تلف حول محورها مع المزاج
        const bg = faceGroup(hc, s * 0.34, BROW_Y, 0.004);
        const bgeo = new THREE.CapsuleGeometry(0.028, 0.15, 3, 8).rotateZ(Math.PI / 2), bp = bgeo.attributes.position;
        for (let i = 0; i < bp.count; i++) bp.setY(i, bp.getY(i) - (girl ? 2.4 : 1.1) * bp.getX(i) ** 2 + (girl ? 0 : 0.004) - (girl ? 0 : s * bp.getX(i) * 0.12));   // الولد: أعرض وأقل تقوّس ومايل شوي لبرا
        bgeo.computeVertexNormals();
        const b = new THREE.Mesh(bgeo, browM); b.scale.set(girl ? 0.92 : 1.15, girl ? 0.85 : 1.45, 0.45); b.castShadow = false; bg.add(b);
        b.userData.s = s; brows.push(b);
        if (!hi) return;
        // الخدود: لمسة وردية ناعمة
        const bl = faceGroup(hc, s * 0.56, -0.38, 0.008);
        const blM = new THREE.MeshBasicMaterial({ map: blushTex(), transparent: true, depthWrite: false, opacity: 0.9 }); mats.push(blM);
        const bm = new THREE.Mesh(new THREE.CircleGeometry(0.17, 24), blM); bm.scale.y = 0.62; bl.add(bm);
        const soft = (col, op) => { const m = new THREE.MeshBasicMaterial({ map: softTex(), color: col, transparent: true, depthWrite: false, opacity: op }); mats.push(m); return m; };
        if (F & 8) { const b2 = new THREE.Mesh(new THREE.CircleGeometry(0.2, 24), soft('#ff5d86', 0.75)); b2.scale.y = 0.66; b2.position.z = 0.001; bl.add(b2); }   // خدود زهرية أقوى
        if (F & 4) {   // ظل عيون: هالة ملوّنة فوق العين (العين تغطي نصها)
            const es = faceGroup(hc, x + s * 0.02, EYE_Y + 0.12, 0.004);
            const em = new THREE.Mesh(new THREE.CircleGeometry(0.25, 24), soft(C.eyeSh, 1)); em.scale.set(1.1, 0.7, 1); es.add(em);
            const em2 = new THREE.Mesh(new THREE.CircleGeometry(0.17, 20), soft(C.eyeSh, 0.9)); em2.scale.set(1.1, 0.6, 1); em2.position.set(s * 0.05, 0.02, 0.001); es.add(em2);
        }
        if (F & 16) {   // نمش: نقاط صغيرة على الخد والخشم
            const fm = S('#' + new THREE.Color(C.skin).multiplyScalar(0.62).getHexString(), { roughness: 0.8 }); mats.push(fm);
            [[0.42, -0.3], [0.5, -0.36], [0.38, -0.38], [0.56, -0.29], [0.47, -0.25]].forEach(([fx, fy], j) => {
                const d = faceGroup(hc, s * fx, fy, 0.01); const dm = new THREE.Mesh(new THREE.CircleGeometry(0.016 + (j % 2) * 0.005, 8), fm); dm.castShadow = false; d.add(dm);
            });
        }
    });
    // شعر الوجه للولد (بلون الشعر أغمق): 64 شنب · 128 لحية خفيفة (ظل على الفك) · 256 سكسوكة (شنب + ذقن)
    if (F & (64 | 128 | 256)) {
        const fh = '#' + new THREE.Color(C.hair).multiplyScalar(0.7).getHexString();
        const fhM = S(fh, { roughness: 0.75 }); mats.push(fhM);
        if (F & (64 | 256)) [-1, 1].forEach((s) => {   // الشنب: نصّين مقوّسين فوق الفم
            const g = faceGroup(hc, s * 0.1, MOUTH_Y + 0.13, 0.012);
            const m = new THREE.Mesh(new THREE.CapsuleGeometry(0.035, 0.12, 3, 8).rotateZ(Math.PI / 2), fhM); m.rotation.z = -s * 0.22; m.scale.z = 0.45; m.castShadow = false; g.add(m);
        });
        if (F & 256) { const g = faceGroup(hc, 0, MOUTH_Y - 0.2, 0.012); const m = new THREE.Mesh(new THREE.CapsuleGeometry(0.06, 0.06, 3, 10), fhM); m.scale.set(1.1, 1, 0.4); m.castShadow = false; g.add(m); }
        if ((F & 128) && hi) {   // لحية خفيفة: ظل ناعم على الفك والذقن، والفم مكشوف
            const tex = TEX['stub'] || (TEX['stub'] = canvasTex(128, 64, (ctx) => {
                const img = ctx.createImageData(128, 64);
                for (let y = 0; y < 64; y++) for (let x = 0; x < 128; x++) {
                    const u = x / 127, v = y / 63, mu = (u - 0.5) / 0.13, mv = (v - 0.16) / 0.15;
                    let a = Math.min(1, v / 0.25) * Math.min(1, Math.min(u, 1 - u) / 0.12);   // يتلاشى فوق وعلى الأطراف
                    if (mu * mu + mv * mv < 1) a *= Math.max(0, (mu * mu + mv * mv - 0.75) / 0.25);   // فتحة الفم
                    a *= 0.75 + 0.25 * Math.random();
                    const i = (y * 128 + x) * 4; img.data[i] = img.data[i + 1] = img.data[i + 2] = 255; img.data[i + 3] = a * 200;
                }
                ctx.putImageData(img, 0, 0);
            }));
            const bm = new THREE.MeshStandardMaterial({ color: fh, map: tex, transparent: true, depthWrite: false, roughness: 0.9, polygonOffset: true, polygonOffsetFactor: -2 }); mats.push(bm);
            const geo = new THREE.SphereGeometry(1, 40, 14, Math.PI / 2 - 1.25, 2.5, 1.95, 0.85);
            geo.scale(HR.x + 0.006, HR.y + 0.006, HR.z + 0.006);
            // u بالـSphereGeometry يمشي مع phi عكس اتجاه x؛ نقلبه عشان الفتحة بالنص تبقى بالنص
            const sh = new THREE.Mesh(geo, bm); sh.castShadow = false; sh.renderOrder = 1; hc.add(sh);
        }
    }
    if (hi && (F & 32)) {   // شامة: نقطة صغيرة جنب الفم
        const mm = S('#3a2320', { roughness: 0.7 }); mats.push(mm);
        const d = faceGroup(hc, 0.26, MOUTH_Y - 0.06, 0.01); const dm = new THREE.Mesh(new THREE.CircleGeometry(0.024, 12), mm); dm.castShadow = false; d.add(dm);
    }
    if (hi) {   // خشم صغير (نتوء خفيف يبان بالإضاءة)
        const n = onFace(mesh(G.cheek, S(C.skin, { roughness: 0.7 }), 0, -0.34, faceZ(0, -0.34, -0.012))); n.scale.set(0.42, 0.32, 0.3); n.castShadow = false; hc.add(n);
        mats.push(n.material);
    }
    // الفم: شكل D (خط فوق ودائري تحت) بداخل غامق ولسان — الألعاب تكبّره للضحكة (scale)، وبالحزن ينقلب
    let mouth = null;
    if (!shadow) {
        const sh = new THREE.Shape(), W = 0.12, Hh = 0.2;
        sh.moveTo(-W, 0.02); sh.quadraticCurveTo(0, -0.01, W, 0.02);
        sh.bezierCurveTo(W, -Hh * 0.75, W * 0.4, -Hh, 0, -Hh); sh.bezierCurveTo(-W * 0.4, -Hh, -W, -Hh * 0.75, -W, 0.02);
        const inM = S('#6e2131', { roughness: 0.55 }), tongueM = S('#f08a8c', { roughness: 0.6 }), lipM = S((F & 2) ? C.lip : '#c9585a', { roughness: (F & 2) ? 0.3 : 0.55 }); mats.push(inM, tongueM, lipM);
        const outer = faceGroup(hc, 0, MOUTH_Y, 0.006);
        mouth = new THREE.Group(); mouth.position.y = 0.035; outer.add(mouth);
        const inside = new THREE.Mesh(new THREE.ShapeGeometry(sh, 16), inM); mouth.add(inside);
        if (hi) {   // حافة الشفايف واللسان (الخفيف: الداخل بس)
            const outline = new THREE.Mesh(new THREE.ShapeGeometry(sh, 16), lipM); outline.scale.setScalar((F & 2) ? 1.26 : 1.14); outline.position.z = -0.002; mouth.add(outline);
            const tg = new THREE.Mesh(new THREE.CircleGeometry(0.075, 20), tongueM); tg.position.set(0, -0.14, 0.002); tg.scale.y = 0.55; mouth.add(tg);
        }
        mouth.scale.set(0.85, 0.32, 1);
    }
    const BROW = { smile: [0, 0], laugh: [0.05, 0.03], scared: [0.32, 0.06], sad: [0.28, -0.01], focus: [-0.25, -0.03] };
    function mood(k) {
        const v = BROW[k] || BROW.smile;
        brows.forEach((b) => { b.rotation.z = -b.userData.s * v[0]; b.position.y = v[1]; });
        if (mouth) mouth.rotation.z = k === 'sad' ? Math.PI : 0;
    }
    mood('smile');
    return { eyes, mouth, brows, mood };
}

/** حركة الشعر: كل خصلة (والذيلين) تتمرجح بهدوء من جذرها، وأقوى لما الشخصية تتحرك (k = شدة إضافية) */
const _q = new THREE.Quaternion(), _v = new THREE.Vector3();
function swayHair(c, T, k) {
    if (!c.hairSway) return;
    const m = 1 + (k || 0);
    if (c.cloth && c.cloth.length) swayCloth(c, T, k || 0, m);
    c.hairSway.forEach((h) => {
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
        if (!o.isMesh || !o.material.color) return;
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

function buildHair(head, style, hairM, mats, G, accent, opts, flow, girl) {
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
        const pos = [], idx = [], uv = [], root = curve.getPointAt(0), up = new THREE.Vector3(0, 1, 0);
        const sharp = tipW != null && tipW < 0.2;   // خصل الولد (clump/wisp): أطراف مدببة ناعمة
        for (let i = 0; i <= SEGL; i++) {
            const u = i / SEGL, c = curve.getPointAt(u), T = curve.getTangentAt(u);
            // اتجاه "للخارج" = بعيد عن مركز الرأس (أفقياً)، والعرض عمودي عليه
            const out = new THREE.Vector3(c.x, Math.max(-0.2, Math.min(0.6, c.y * 0.3)), c.z).normalize();
            const N = new THREE.Vector3().crossVectors(T, out).normalize(), B = new THREE.Vector3().crossVectors(N, T).normalize();
            let tu = Math.max(0, (u - 0.55) / 0.45), taper = 1 - (tu * tu * (3 - 2 * tu)) * (1 - (tipW || 0.12));   // يستدق بنعومة لين رأس مدوّر
            if (sharp) { tu = Math.max(0, (u - 0.3) / 0.7); taper = Math.pow(1 - tu, 1.6) * (1 - tu * 0.2); }   // طرف واقعي: يرق تدريجياً لين نقطة (مو مقصوص)
            if (sharp && u < 0.15) taper *= Math.sqrt(0.05 + 0.95 * u / 0.15);   // الجذر بعد مقفول (يطلع من الشعر بدون فتحة)
            const ww = w * taper * (0.92 + 0.08 * Math.sin(u * Math.PI)) * (u < 0.08 ? 0.75 + u / 0.08 * 0.25 : 1), tt = sharp ? t * Math.pow(taper, 0.6) : t * (0.55 + 0.45 * taper);
            for (let j = 0; j <= RADL; j++) {
                const a = j / RADL * TAU, ca = Math.cos(a), sa = Math.sin(a), v = new THREE.Vector3().addScaledVector(N, Math.sign(ca) * Math.pow(Math.abs(ca), 0.8) * ww).addScaledVector(B, sa * tt);
                pos.push(c.x + v.x - root.x, c.y + v.y - root.y, c.z + v.z - root.z); uv.push(j / RADL * 0.14 + (pos.length % 7) * 0.13, 0.62 - u * 0.6);   // فوق الملمس = الجذر (نفس قشرة الراس)
            }
            if (i) for (let j = 0; j < RADL; j++) { const a2 = (i - 1) * (RADL + 1) + j, b2 = i * (RADL + 1) + j; idx.push(a2, b2, a2 + 1, b2, b2 + 1, a2 + 1); }
        }
        const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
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
    // ---------------------------------------------------------------- الكيرلي الطويل (البنات)
    // خصلة لولبية (ringlet): أنبوب مستدق يلف حول مسار ينزل من الرأس. فوق خط التعليق (HANG) لاصقة بالرأس ومتموّجة،
    // وتحته لولب يكبر شوي لتحت. ترجع geometry بإحداثيات الرأس (تنجمع مع جيرانها بمجسم واحد).
    const ringlet = (phi, y0, y1, coil, rad, turns, off, ph) => {
        const HANG = -HR.y * 0.45, SEG = opts.lite ? 40 : 90, RAD = opts.lite ? 5 : 8, pos = [], idx = [];
        const len = y0 - y1, center = (u) => {
            const y = y0 - len * u;
            let c;
            if (y >= HANG) c = surf(phi, y, off);
            else { const b = surf(phi, HANG, off), k = HANG - y; c = new THREE.Vector3(b.x * (1 + k * 0.28), y, b.z * (1 + k * 0.28) - k * 0.04); }
            // اللولب: دوران أفقي حول المسار، نصف قطره يكبر لتحت (فوق صغير لأنه لاصق بالرأس)
            const a = u * turns * TAU + ph, rr = coil * (y >= HANG ? 0.35 : 0.6 + 0.5 * u);
            const out = new THREE.Vector3(c.x, 0, c.z).normalize(), side = new THREE.Vector3(-out.z, 0, out.x);
            return c.addScaledVector(side, Math.cos(a) * rr).addScaledVector(out, (Math.sin(a) * 0.6 + 0.4) * rr);
        };
        const pts = []; for (let i = 0; i <= SEG; i++) pts.push(center(i / SEG));
        const curve = new THREE.CatmullRomCurve3(pts), frames = curve.computeFrenetFrames(SEG, false);
        for (let i = 0; i <= SEG; i++) {
            const u = i / SEG, c = curve.getPointAt(u), N = frames.normals[i], B = frames.binormals[i];
            const r = rad * (u < 0.06 ? 0.6 + u / 0.06 * 0.4 : 1 - 0.4 * Math.max(0, (u - 0.55) / 0.45) ** 1.5);
            for (let j = 0; j <= RAD; j++) { const a = j / RAD * TAU; pos.push(c.x + (N.x * Math.cos(a) + B.x * Math.sin(a)) * r, c.y + (N.y * Math.cos(a) + B.y * Math.sin(a)) * r, c.z + (N.z * Math.cos(a) + B.z * Math.sin(a)) * r); }
            if (i) for (let j = 0; j < RAD; j++) { const a2 = (i - 1) * (RAD + 1) + j, b2 = i * (RAD + 1) + j; idx.push(a2, b2, a2 + 1, b2, b2 + 1, a2 + 1); }
        }
        // طرف مدوّر
        const tip = curve.getPointAt(1), tr = rad * 0.45, tg = new THREE.SphereGeometry(tr, RAD, 5).translate(tip.x, tip.y, tip.z);
        const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
        tg.deleteAttribute('uv'); return [g, tg];
    };
    // مجموعة خصل تتمرجح مع بعض من نقطة تعليق (pivot): نجمعها بمجسم واحد (أداء)
    const ringletGroup = (geos, pivot, amp, ph) => {
        const grp = new THREE.Group(); grp.position.copy(pivot); head.add(grp);
        const merged = mergeGeometries(geos.map((g) => g.translate(-pivot.x, -pivot.y, -pivot.z)), false); geos.forEach((g) => g.dispose());
        grp.add(mesh(merged, hairM, 0, 0, 0)); sway.push({ g: grp, amp, ph, sp: 0.9 });
    };
    const curlyLong = () => {
        // التاج: قشرة الرأس بملمس تموّج خفيف (شعر كيرلي ملموم فوق) بدل السطح الأملس
        const geo = new THREE.SphereGeometry(1, opts.lite ? 32 : 72, opts.lite ? 16 : 32, 0, TAU, 0, HAIR_CUT + 0.3), pa = geo.attributes.position;
        for (let i = 0; i < pa.count; i++) {
            let x = pa.getX(i), y = pa.getY(i), z = pa.getZ(i); const phi = Math.atan2(x, z), front = Math.max(0, Math.cos(phi));
            const lift = front * front * Math.max(0, 0.62 - y);
            if (lift > 0) { y = Math.min(1, y + lift * 0.9); const k = Math.sqrt(Math.max(0, 1 - y * y) / Math.max(1e-4, x * x + z * z)); x *= k; z *= k; }
            // تموّج من الإحداثيات نفسها (مو من الزوايا) عشان ما يتجمّع على شكل دوّامة عند القمة
            const bump = 1 + 0.035 * Math.sin(x * 9 + y * 5) * Math.sin(z * 8 - y * 6 + 1.3) + 0.02 * Math.sin(x * 15 + z * 13 + y * 7);
            pa.setXYZ(i, x * (HR.x + 0.09) * bump, y * (HR.y + 0.1) * bump, z * (HR.z + 0.07) * bump);
        }
        geo.computeVertexNormals(); head.add(mesh(geo, hairM, 0, 0, 0));
        // كتلة الشعر تحت الخصل (عشان ما يبان الرأس والرقبة من بين اللولبات)
        drape(-1.05);
        // فوق الرأس: خصل كيرلي قصيرة من القمة لين نص الرأس (تعبّي القبة)
        const top = [], nt = opts.lite ? 8 : 13;
        for (let i = 0; i < nt; i++) top.push(...ringlet(i / nt * TAU + 0.2, HR.y + 0.06, HR.y * (0.2 + (i % 3) * 0.1), 0.13, 0.1, 2.6, 0.09, i * 1.3));
        head.add(mesh(mergeGeometries(top, false), hairM, 0, 0, 0)); top.forEach((g) => g.dispose());
        const knot = mesh(G.blob, hairM, 0, HR.y + 0.08, -0.02); knot.scale.set(0.75, 0.45, 0.75); head.add(knot);   // يقفل نقطة القمة
        // غُرّة: خصل لولبية قصيرة على الجبهة، أطرافها بأطوال مختلفة
        const fr = [];
        for (let i = 0; i < 7; i++) { const k = i / 6 * 2 - 1; fr.push(...ringlet(k * 0.88, HR.y * 0.85, BANG_Y - 0.02 - k * k * 0.14 - (i % 2) * 0.04, 0.07, 0.11, 1.1, 0.08, i * 1.7)); }
        ringletGroup(fr, new THREE.Vector3(0, HR.y * 0.8, 0.3), 0.015, 0);
        // الجنبين والخلف: لولبات طويلة لين تحت الكتف، كل جنب مجموعة تتمرجح لحالها
        const n = opts.lite ? 4 : 6;
        [-1, 1].forEach((s) => {
            const geos = [];
            for (let i = 0; i < n; i++) {
                const phi = s * (1.0 + i / (n - 1) * 1.5), y1 = -1.25 - ((i * 37) % 5) * 0.06 - (i > n / 2 ? 0.1 : 0);
                geos.push(...ringlet(phi, HR.y * 0.55, y1, 0.12, 0.15, 2.3 + (i % 3) * 0.3, 0.07, i * 2.3 + s));
            }
            ringletGroup(geos, new THREE.Vector3(s * HR.x * 0.8, 0, -0.1), 0.04, s * 1.3);
        });
        const back = [];
        for (let i = 0; i < 4; i++) back.push(...ringlet(Math.PI + (i - 1.5) * 0.3, HR.y * 0.6, -1.38 - (i % 2) * 0.1, 0.12, 0.15, 2.5, 0.07, i * 1.9));
        ringletGroup(back, new THREE.Vector3(0, 0, -HR.z), 0.035, 0.7);
    };
    // التاج: خصل تطلع من دوّامة فوق الرأس (ورا القمة شوي) وتنزل على القبة لين تختفي تحت الغُرّة والخصل —
    // تعبّي القبة الملساء. كلها مجسم واحد ثابت (ما تتمرجح). yEnd = وين تنتهي (ارتفاع من مركز الرأس)
    const crown = (n, yEnd) => {
        const geos = [], before = sway.length;
        for (let i = 0; i < n; i++) {
            const phi = i / n * TAU + 0.15, front = Math.max(0, Math.cos(phi));
            const grp = lock(lockPath(phi, HR.y + 0.075, yEnd + front * 0.12 + (i % 2) * 0.05, 0.075, 0), 0.26, 0.085, 0, 0.55);
            grp.updateMatrix(); const g = grp.children[0].geometry.clone().applyMatrix4(grp.matrix); geos.push(g);
            head.remove(grp); grp.children[0].geometry.dispose();
        }
        sway.length = before;
        head.add(mesh(mergeGeometries(geos, false), hairM, 0, 0, 0)); geos.forEach((g) => g.dispose());
    };
    // خصلة على سطح الرأس بين نقطتين: x = الموضع بالعرض (-1..1)، b = الزاوية من قدّام (0 قدّام عند الوجه، π/2 فوق، π ورا)
    const arcPath = (x0, b0, x1, b1, off) => {
        const pts = [];
        for (let i = 0; i <= 10; i++) {
            const t = i / 10, x = x0 + (x1 - x0) * t, b = b0 + (b1 - b0) * t, c = Math.sqrt(Math.max(0.02, 1 - x * x));
            pts.push(new THREE.Vector3(x * (HR.x + off), Math.sin(b) * c * (HR.y + off), Math.cos(b) * c * (HR.z + off)));
        }
        return new THREE.CatmullRomCurve3(pts);
    };
    const boyShort = () => {   // قصير للولد: غرة أقصر وأخف (تبان الجبهة شوي) بدل قصة الصحن، والجنب قصير
        cap(); crown(opts.lite ? 10 : 16, HR.y * 0.42);
        for (let i = 0; i < 6; i++) { const k = i / 5 * 2 - 1; lock(lockPath(k * 0.8 + 0.12, HR.y * 0.8, BANG_Y + 0.02 - k * k * 0.06 - (i % 2) * 0.05, 0.065, 0), 0.24, 0.1, 0.02, 0.35).rotation.z = -0.12; }
        sideLocks(-0.2, 1); backLocks(-0.45, 9);
    };
    // ---------------------------------------------------------------- شعر الولد الجديد (كتلة تعبّي الرأس كامل)
    // volume: قشرة سميكة منفوخة فوق الرأس كله (فوق والجنب والخلف)، خط الشعر: فوق الجبهة قدّام، عند الصدغ بالجنب، والقفا ورا.
    // hl0 = خط الشعر قدّام، hlS = بالجنب، hlB = ورا (y من مركز الرأس). thick = سماكة القمة.
    const volume = (hl0, hlS, hlB, thick) => {
        const geo = new THREE.SphereGeometry(1, opts.lite ? 36 : 72, opts.lite ? 18 : 40, 0, TAU, 0, Math.PI * 0.8), pa = geo.attributes.position;
        const hl = (phi) => { const c = Math.cos(phi); return c >= 0 ? hlS + (hl0 - hlS) * c * c : hlS + (hlB - hlS) * c * c; };
        for (let i = 0; i < pa.count; i++) {
            let x = pa.getX(i), y = pa.getY(i), z = pa.getZ(i); const phi = Math.atan2(x, z), h = hl(phi) / HR.y;
            if (y < h) { y = h; const k = Math.sqrt(Math.max(0, 1 - y * y) / Math.max(1e-6, x * x + z * z)); x *= k; z *= k; }
            const up = Math.min(1, Math.max(0, (y - h) / 0.55)), t = 0.04 + thick * up * up * (3 - 2 * up);
            const lump = 1 + 0.025 * up * Math.max(0, Math.sin(phi * 9 + y * 4));   // كتل خفيفة مو سطح أملس
            pa.setXYZ(i, x * (HR.x + t) * lump, y * (HR.y + t * 0.9), z * (HR.z + t) * lump);
        }
        geo.computeVertexNormals(); const o = mesh(geo, hairM, 0, 0, 0); head.add(o); return o;
    };
    // تفاصيل الشعر: ملمس خصل رفيعة (لون ونتوء) عشان يلمع مثل الشعر الحقيقي بدل البلاستيك
    const detail = () => {
        if (opts.lite) return;
        const tex = TEX['strands'] || (TEX['strands'] = (() => {
            const t = canvasTex(512, 512, (ctx, w, h) => {
                ctx.fillStyle = '#d8d8d8'; ctx.fillRect(0, 0, w, h);
                let sd = 7; const rnd = () => (sd = (sd * 16807) % 2147483647) / 2147483647;
                for (let i = 0; i < 520; i++) {
                    const x = rnd() * w, g = 150 + rnd() * 105 | 0, a = 0.25 + rnd() * 0.4, ph = rnd() * 6;
                    ctx.strokeStyle = 'rgba(' + g + ',' + g + ',' + g + ',' + a + ')'; ctx.lineWidth = 0.8 + rnd() * 2.2;
                    ctx.beginPath(); for (let y = -8; y <= h + 8; y += 16) { const xx = x + Math.sin(y / h * 6.28 * 2 + ph) * 3; y < 0 ? ctx.moveTo(xx, y) : ctx.lineTo(xx, y); } ctx.stroke();
                }
                // الجذور أغمق والأطراف أفتح شوي (عمق مثل الشعر الحقيقي)
                const gr = ctx.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, 'rgba(0,0,0,0.38)'); gr.addColorStop(0.45, 'rgba(0,0,0,0.08)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
                ctx.fillStyle = gr; ctx.fillRect(0, 0, w, h);
                const lt = ctx.createLinearGradient(0, h * 0.5, 0, h); lt.addColorStop(0, 'rgba(255,255,255,0)'); lt.addColorStop(1, 'rgba(255,255,255,0.16)');
                ctx.fillStyle = lt; ctx.fillRect(0, h * 0.5, w, h * 0.5);
            });
            t.wrapS = t.wrapT = THREE.RepeatWrapping; return t;
        })());
        hairM.map = tex; hairM.bumpMap = tex; hairM.bumpScale = 0.9; hairM.roughness = 0.42; hairM.needsUpdate = true;
    };
    // خصل رفيعة فوق الكتل الكبيرة (أطراف ناعمة تفرّق الحافة)
    const wisp = (curve) => { if (!opts.lite) lock(curve, 0.08, 0.05, 0.02, 0.06); };
    const clump = (curve, w, t) => lock(curve, w, t, 0.012, 0.1);   // خصلة سميكة مدببة
    const boyA = () => {   // نموذج ١: منفوش كثيف — غرة خصل مدببة مايلة شوي، وخصل على الصدغ، وقفا مدبب، وخصلة واقفة فوق
        detail(); volume(BANG_Y + 0.12, 0.05, -0.5, 0.2);
        for (let i = 0; i < 7; i++) { const k = i / 6 * 2 - 1; wisp(arcPath(k * 0.55 + 0.04, 1.15, k * 0.7 + 0.14, 0.16 - (i % 3) * 0.04, 0.2)); }
        [-1, 1].forEach((s2) => wisp(lockPath(s2 * 1.45, HR.y * 0.3, -0.22, 0.13, 0)));
        for (let i = 0; i < 6; i++) { const k = i / 5 * 2 - 1; clump(arcPath(k * 0.5, 1.25, k * 0.62 + 0.1, 0.2 - (i % 2) * 0.05 - k * k * 0.04, 0.13), 0.27, 0.13, 0.08); }
        [-1, 1].forEach((s2) => { for (let i = 0; i < 2; i++) clump(lockPath(s2 * (1.3 + i * 0.3), HR.y * 0.5, -0.05 - i * 0.12, 0.08, 0), 0.22, 0.11, 0.1); });
        for (let i = 0; i < 7; i++) { const phi = Math.PI - 1.4 + 2.8 * i / 6; clump(lockPath(phi, HR.y * 0.5, -0.62 - (i % 2) * 0.08, 0.1, 0.02), 0.3, 0.12, 0.1); }
        for (let i = 0; i < 9; i++) { const phi = i / 9 * TAU + 0.3; clump(lockPath(phi, HR.y + 0.2, HR.y * 0.45, 0.17, 0), 0.3, 0.12, 0.25); }
        if (!opts.lite) { const ah = new THREE.CatmullRomCurve3([new THREE.Vector3(0.05, HR.y + 0.2, -0.05), new THREE.Vector3(0.12, HR.y + 0.45, 0.02), new THREE.Vector3(0.3, HR.y + 0.52, 0.12)]); lock(ah, 0.11, 0.07, 0.05, 0.1); }
    };
    const boyB = () => {   // نموذج ٢: مفرق بالنص (كيرتن) — الغرة تنقسم من النص وتنزل على الجبهة لجنب، والجنب يغطي الإذن، وورا ناعم
        detail(); volume(BANG_Y + 0.34, -0.12, -0.55, 0.18);
        [-1, 1].forEach((s2) => { for (let i = 0; i < 4; i++) wisp(arcPath(s2 * (0.08 + i * 0.12), 1.3, s2 * (0.3 + i * 0.2), 0.5 - i * 0.1, 0.17)); });
        [-1, 1].forEach((s2) => {
            for (let i = 0; i < 4; i++) clump(arcPath(s2 * (0.04 + i * 0.05), 1.42 - i * 0.05, s2 * (0.2 + i * 0.2), 0.62 - i * 0.11, 0.1 + i * 0.01), 0.3, 0.13, 0.14);
            for (let i = 0; i < 3; i++) clump(lockPath(s2 * (1.25 + i * 0.28), HR.y * 0.6, -0.3 - i * 0.06, 0.09, 0.02), 0.28, 0.12, 0.15);
        });
        for (let i = 0; i < 8; i++) { const phi = Math.PI - 1.6 + 3.2 * i / 7; clump(lockPath(phi, HR.y * 0.55, -0.66 - (i % 2) * 0.06, 0.1, 0.02), 0.32, 0.12, 0.2); }
        for (let i = 0; i < 8; i++) { const phi = Math.PI - 1.3 + 2.6 * i / 7; clump(lockPath(phi, HR.y + 0.18, HR.y * 0.2, 0.16, 0), 0.32, 0.12, 0.3); }
    };
    // ---------------------------------------------------------------- شعر واقعي (hair cards): طبقات شرائح رفيعة عليها مئات الشعرات
    // كل شريحة شريط منحني يمشي على سطح الراس من التاج لطرفها، عليه ملمس شعرات شفافة الأطراف (alphaTest) — مثل ألعاب الواقعية.
    const cardTex = () => TEX['hcard'] || (TEX['hcard'] = (() => {
        const t = canvasTex(256, 512, (ctx, w, h) => {
            let sd = 11; const rnd = () => (sd = (sd * 16807) % 2147483647) / 2147483647;
            const base = ctx.createLinearGradient(0, 0, 0, h); base.addColorStop(0, 'rgba(150,150,150,1)'); base.addColorStop(0.45, 'rgba(165,165,165,0.95)'); base.addColorStop(0.62, 'rgba(170,170,170,0)');
            ctx.fillStyle = base; ctx.fillRect(w * 0.06, 0, w * 0.88, h);
            const groups = [0.2, 0.42, 0.62, 0.82];   // الشعرات تتجمّع بخصل صغيرة عند الأطراف
            for (let i = 0; i < 420; i++) {
                const x0 = w * (0.04 + rnd() * 0.92), gx = w * groups[(rnd() * groups.length) | 0], len = h * (0.55 + rnd() * 0.43);
                const g = 140 + rnd() * 115 | 0, lw = 0.7 + rnd() * 1.3, ph = rnd() * 6, N = 24;
                for (let k = 0; k < N; k++) {
                    const t0 = k / N, t1 = (k + 1) / N, X = (tt) => x0 + (gx - x0) * tt * tt * 0.55 + Math.sin(tt * 5 + ph) * 2;
                    ctx.strokeStyle = 'rgba(' + g + ',' + g + ',' + g + ',' + (0.95 * (1 - Math.max(0, t0 - 0.7) / 0.3)).toFixed(3) + ')';
                    ctx.lineWidth = lw * (1 - t0 * 0.6); ctx.beginPath(); ctx.moveTo(X(t0), t0 * len); ctx.lineTo(X(t1), t1 * len); ctx.stroke();
                }
            }
        });
        t.wrapS = THREE.ClampToEdgeWrapping; return t;
    })());
    // شريحة: path = نقاط على الراس (من الجذر للطرف)، w = عرضها، lift = كم تبعد عن الراس عند طرفها
    const cardGeo = (pts, w, off, lift) => {
        const pos = [], uv = [], idx = [], n = pts.length - 1, ACR = 4;
        for (let i = 0; i <= n; i++) {
            const u = i / n, p = pts[i], T = pts[Math.min(n, i + 1)].clone().sub(pts[Math.max(0, i - 1)]).normalize();
            const Nn = new THREE.Vector3(p.x / HR.x ** 2, p.y / HR.y ** 2, p.z / HR.z ** 2).normalize(), A = new THREE.Vector3().crossVectors(T, Nn).normalize();
            const o = off + lift * u * u, ww = w * (0.85 + 0.3 * Math.sin(u * Math.PI));
            for (let j = 0; j <= ACR; j++) {
                const a = j / ACR * 2 - 1, bend = (1 - a * a) * 0.035;   // الشريحة منحنية شوي مع الراس
                pos.push(p.x + A.x * a * ww / 2 + Nn.x * (o + bend), p.y + A.y * a * ww / 2 + Nn.y * (o + bend), p.z + A.z * a * ww / 2 + Nn.z * (o + bend));
                uv.push(j / ACR, 1 - u);
            }
            if (i) for (let j = 0; j < ACR; j++) { const a2 = (i - 1) * (ACR + 1) + j, b2 = i * (ACR + 1) + j; idx.push(a2, b2, a2 + 1, b2, b2 + 1, a2 + 1); }
        }
        const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals(); return g;
    };
    // مسار على الراس: من التاج (b0 زاوية من فوق) باتجاه phi لين ارتفاع y1، مع لفّة sweep (تميل لجنب عند الطرف)
    const scalpPath = (phi, b0, y1, sweep, off) => {
        const pts = [], b1 = Math.acos(Math.max(-0.98, Math.min(0.98, y1 / HR.y)));
        for (let i = 0; i <= 14; i++) {
            const u = i / 14, b = b0 + (b1 - b0) * u, ph = phi + sweep * u * u, sb = Math.sin(b);
            pts.push(new THREE.Vector3(Math.sin(ph) * sb * (HR.x + off), Math.cos(b) * (HR.y + off), Math.cos(ph) * sb * (HR.z + off)));
        }
        return pts;
    };
    const realHair = (cfg) => {
        // تحت الشرايح: قشرة بلون الشعر وملمس خصل (ما يبان الراس من بين الشعرات)
        detail(); volume(cfg.hl0, cfg.hlS, cfg.hlB, 0.06);
        if (opts.lite) return;
        const cm = hairM.clone(); cm.map = cardTex(); cm.bumpMap = null; cm.alphaTest = 0.42; cm.transparent = false; cm.side = THREE.DoubleSide; cm.roughness = 0.45; mats.push(cm);
        const geos = [];
        let sd = 3; const rnd = () => (sd = (sd * 16807) % 2147483647) / 2147483647;
        cfg.layers.forEach(([off, count, lift, w], li) => {
            for (let i = 0; i < count; i++) {
                const phi = (i + rnd() * 0.6) / count * TAU + li * 0.4, c = Math.cos(phi), front = c > 0.55;
                const y1 = cfg.end(phi) - rnd() * (front ? 0.1 : 0.16) + (li === 2 ? 0.08 : 0), sweep = cfg.sweep(phi) + (rnd() - 0.5) * 0.25;
                geos.push(cardGeo(scalpPath(phi, 0.08 + rnd() * 0.18, y1, sweep, off), w * (0.8 + rnd() * 0.4), 0, lift * (front ? 0.6 : 1) * (0.7 + rnd() * 0.6)));
            }
        });
        const g = mergeGeometries(geos, false); geos.forEach((x) => x.dispose()); head.add(mesh(g, cm, 0, 0, 0));
    };
    const boyReal1 = () => realHair({   // واقعي ١: قصير مرتب، الغرة مايلة لليمين على الجبهة، والجنب والقفا قصير
        hl0: BANG_Y + 0.1, hlS: 0.0, hlB: -0.42,
        end: (phi) => { const c = Math.cos(phi); return c > 0.5 ? BANG_Y - 0.08 + (1 - c) * 0.3 : c > -0.3 ? 0.02 - (0.5 - c) * 0.1 : -0.5; },
        sweep: (phi) => Math.cos(phi) > 0.4 ? -0.18 : 0,
        layers: [[0.06, 40, 0.06, 0.38], [0.12, 34, 0.1, 0.34], [0.19, 26, 0.16, 0.28]],
    });
    const boyReal2 = () => realHair({   // واقعي ٢: أطول شوي ومنفوش، غرة لين الحواجب والجنب يغطي نص الإذن والقفا
        hl0: BANG_Y + 0.08, hlS: -0.12, hlB: -0.55,
        end: (phi) => { const c = Math.cos(phi); return c > 0.55 ? BANG_Y - 0.2 : c > -0.2 ? -0.2 : -0.68; },
        sweep: (phi) => Math.sin(phi) * 0.15,
        layers: [[0.06, 42, 0.08, 0.4], [0.13, 36, 0.14, 0.36], [0.21, 28, 0.22, 0.3]],
    });
    // ---------------------------------------------------------------- شعر منحوت (ستايل أفلام الأنيميشن الثلاثية): كتلة وحدة بأخاديد تمشيط
    // الأخاديد تطلع من نقطة (pivot: الفرق أو الدوّامة) وتمشي مع اتجاه التمشيط، وطرف الشعر يتقسّم معها (خصل طبيعية مو قصّة مستقيمة).
    const S2 = (m, k) => { const c = m.clone(); c.color = m.color.clone().multiplyScalar(k); c.map = null; c.bumpMap = null; c.roughness = 0.85; return c; };
    const sculpt = (cfg) => {
        if (!cfg.zep) detail();
        const W = opts.lite ? 48 : 140, H = opts.lite ? 24 : 70;
        const geo = new THREE.SphereGeometry(1, W, H, 0, TAU, 0, Math.PI * 0.82), pa = geo.attributes.position;
        const pv = new THREE.Vector3(...cfg.pivot).normalize(), e1 = new THREE.Vector3(0, 1, 0).cross(pv); if (e1.lengthSq() < 1e-4) e1.set(1, 0, 0); e1.normalize(); const e2 = new THREE.Vector3().crossVectors(pv, e1);
        const hl = (phi) => { const c = Math.cos(phi); return c >= 0 ? cfg.hlS + (cfg.hl0 - cfg.hlS) * c * c : cfg.hlS + (cfg.hlB - cfg.hlS) * c * c; };
        const d = new THREE.Vector3();
        for (let i = 0; i < pa.count; i++) {
            d.set(pa.getX(i), pa.getY(i), pa.getZ(i));
            const phi = Math.atan2(d.x, d.z), dist = d.distanceTo(pv);
            const v = d.clone().sub(pv), ang = Math.atan2(v.dot(e2), v.dot(e1)) + (cfg.twist || 0) * dist;
            const g = 0.5 + 0.5 * Math.cos(ang * cfg.N) * (cfg.wave ? Math.cos(dist * cfg.wave) : 1), ridge = Math.pow(g, cfg.zep ? 1.4 : 0.7) * Math.min(1, (1 - d.y) / 0.06), near = Math.min(1, dist / 0.5);   // عند قمة الكرة بدون أخاديد (ما تطلع شوكة)
            // خط الشعر: ينزل أكثر عند قمة كل خصلة وأقل بين الخصل (أطراف مقسّمة)
            const h = (hl(phi) - ridge * near * cfg.tips) / HR.y;
            let y = d.y, x = d.x, z = d.z;
            if (y < h) { y = h; const k = Math.sqrt(Math.max(0, 1 - y * y) / Math.max(1e-6, x * x + z * z)); x *= k; z *= k; }
            const up = Math.min(1, Math.max(0, (y - h) / 0.5)), sm = up * up * (3 - 2 * up);
            let t = 0.03 + cfg.thick * sm + cfg.depth * ridge * near * (0.35 + 0.65 * sm);
            // الرفعة قدّام (كويف): قدّام فوق ينتفخ لبرا ولفوق
            const fr = Math.max(0, Math.cos(phi - (cfg.qPhi || 0))), q = (cfg.quiff || 0) * Math.pow(fr, 3) * Math.max(0, Math.min(1, (y - 0.25) / 0.35)) * Math.max(0, 1 - Math.max(0, y - 0.85) * 4);
            t += q + (cfg.flip || 0) * Math.pow(1 - sm, 3) * Math.max(0, 1 - Math.max(0, Math.cos(phi)) * 1.6);   // أطراف طالعة لبرا (الجنب والقفا)
            pa.setXYZ(i, x * (HR.x + t), y * (HR.y + t * 0.9) + q * 0.35, z * (HR.z + t));
        }
        geo.computeVertexNormals(); return head.add(mesh(geo, cfg.mat || hairM, 0, 0, 0));
    };
    const boySculpt1 = () => sculpt({   // منحوت ١: فرق جنب ورفعة قدّام ممشطة لفوق ولجنب، والجنب قصير
        pivot: [0.45, 0.75, 0.45], N: 9, twist: 0.6, hl0: BANG_Y + 0.2, hlS: 0.02, hlB: -0.42, thick: 0.16, depth: 0.06, tips: 0.12, quiff: 0.16, qPhi: -0.15,
    });
    const boySculpt2 = () => sculpt({   // منحوت ٢: كروب منفوش ممشط لقدّام من الدوّامة، غرة مقسّمة على الجبهة
        pivot: [0, 0.8, -0.6], N: 11, twist: 0, hl0: BANG_Y + 0.02, hlS: -0.05, hlB: -0.5, thick: 0.2, depth: 0.07, tips: 0.18, quiff: 0.04,
    });
    // ---------------------------------------------------------------- ستايل كيوت ناعم (زيبيتو): كتلة ناعمة لامعة مرتبة وحلقة لمعة فوق الراس
    const zepMat = () => {
        const tex = TEX['zepRing'] || (TEX['zepRing'] = canvasTex(8, 256, (ctx, w, h) => {
            for (let y = 0; y < h; y++) {
                const v = y / h, ring = Math.exp(-(((v - 0.4) / 0.045) ** 2)), base = 0.66 - Math.max(0, v - 0.5) * 0.25;
                const k = Math.min(1, base + ring * 0.5) * 255 | 0; ctx.fillStyle = 'rgb(' + k + ',' + k + ',' + k + ')'; ctx.fillRect(0, y, w, 1);
            }
        }));
        if (!opts.lite) { hairM.map = tex; hairM.bumpMap = null; }
        hairM.roughness = 0.3; hairM.needsUpdate = true;
    };
    // خصلة ناعمة (غرة زيبيتو): عريضة ومدوّرة وطرفها مدبب ناعم
    const zl = (curve, w, t) => lock(curve, w, t || 0.1, 0.012, 0.15);
    const zepShort = () => {   // قصير مرتب: ممشط لجنب بفرق خفيف، غرة خصل ناعمة مايلة، والجنب مرتب
        zepMat();
        sculpt({ zep: 1, pivot: [0.5, 0.8, 0.3], N: 7, twist: 0.4, hl0: BANG_Y + 0.16, hlS: 0.0, hlB: -0.45, thick: 0.17, depth: 0.03, tips: 0.07, quiff: 0.08, qPhi: -0.2 });
        for (let i = 0; i < 5; i++) { const t = i / 4; zl(arcPath(0.45 - t * 0.2, 1.35 - t * 0.1, -0.15 - t * 0.55, 0.42 - Math.sin(t * 3.14) * 0.08, 0.17), 0.34, 0.11); }
    };
    const zepFade = () => {   // تدريج: الجنب والقفا قصير جداً (ظل شعر)، وفوق أطول ومرفوع لقدّام
        zepMat();
        const sideM = S2(hairM, 0.78); mats.push(sideM);
        sculpt({ zep: 1, mat: sideM, pivot: [0, 1, 0], N: 1, hl0: BANG_Y + 0.12, hlS: -0.05, hlB: -0.5, thick: 0.0, depth: 0, tips: 0 });
        sculpt({ zep: 1, pivot: [0, 0.85, -0.5], N: 9, hl0: BANG_Y + 0.22, hlS: 0.42, hlB: 0.3, thick: 0.2, depth: 0.035, tips: 0.06, quiff: 0.14 });
        for (let i = 0; i < 4; i++) { const k = i / 3 * 2 - 1; zl(arcPath(k * 0.3, 1.0, k * 0.42 + 0.08, 0.55 - (i % 2) * 0.05, 0.19), 0.3, 0.08); }
    };
    const zepWavy = () => {   // مموج: كتلة منفوشة بتموّجات، وغرة خصل مموجة على الجبهة
        zepMat();
        sculpt({ zep: 1, pivot: [0, 0.75, -0.65], N: 10, wave: 9, hl0: BANG_Y + 0.08, hlS: -0.15, hlB: -0.55, thick: 0.24, depth: 0.06, tips: 0.12, quiff: 0.04 });
        for (let i = 0; i < 6; i++) {
            const k = i / 5 * 2 - 1, pts = [];
            for (let j = 0; j <= 10; j++) { const t = j / 10, x = k * 0.62 + Math.sin(t * 5 + i) * 0.06, b = 1.3 - t * (0.98 - Math.abs(k) * 0.12), c = Math.sqrt(Math.max(0.02, 1 - x * x)), o = 0.17 + Math.sin(t * 6 + i) * 0.03; pts.push(new THREE.Vector3(x * (HR.x + o), Math.sin(b) * c * (HR.y + o), Math.cos(b) * c * (HR.z + o))); }
            zl(new THREE.CatmullRomCurve3(pts), 0.3, 0.12);
        }
    };
    const zepLong = () => {   // طويل شوي: لين نص الرقبة، غرة طويلة مايلة لين الحاجب، والجنب يغطي الإذن وأطرافه طالعة لبرا
        zepMat();
        sculpt({ zep: 1, pivot: [0.4, 0.85, 0.3], N: 9, twist: 0.3, hl0: BANG_Y + 0.12, hlS: -0.45, hlB: -0.85, thick: 0.18, depth: 0.04, tips: 0.12, quiff: 0.03, flip: 0.1 });
        for (let i = 0; i < 6; i++) { const t = i / 5; zl(arcPath(0.4 - t * 0.12, 1.38, 0.15 - t * 0.85, 0.3 - t * 0.12, 0.17 + t * 0.01), 0.34, 0.11); }
    };
    // الشماغ والقبعات القديمة مصممة على رأس كروي صغير (0.45) فنكبّرها للرأس الكبير
    const big = new THREE.Group(); big.scale.setScalar(2.05); big.position.y = 0.05; head.add(big);
    switch (style) {
        // تجربة: نموذجين لشعر الولد (__HP للمعاينة فقط) لين يختار صاحب المنصة
        case 0: if (!girl) { ({ 1: boyA, 2: boyB, 3: boyReal1, 4: boyReal2, 5: boySculpt1, 6: boySculpt2, 7: zepShort, 8: zepFade, 9: zepWavy, 10: zepLong }[globalThis.__HP] || boyA)(); break; } cap(); crown(opts.lite ? 10 : 16, HR.y * 0.42); bangs(7, 0.92, BANG_Y - 0.22); sideLocks(-0.35, 2); backLocks(-0.62, 9); break;   // قصير
        case 7: {   // تدريج: فوق أطول شوي ومرفوع قدّام، والجنب والخلف قصير جداً (القشرة بس)
            cap(); crown(opts.lite ? 10 : 16, HR.y * 0.62);
            for (let i = 0; i < 7; i++) { const k = i / 6 * 2 - 1; lock(arcPath(k * 0.42, 1.35, k * 0.5, 0.72 - (i % 2) * 0.05, 0.075), 0.2, 0.11, 0.01, 0.5); }
            break;
        }
        case 8: {   // فرق جنب: فرق على اليسار والخصل تنمشط فوق الجبهة لليمين، والجنب قصير
            cap(); crown(opts.lite ? 10 : 16, HR.y * 0.5);
            const n = opts.lite ? 6 : 9;
            for (let i = 0; i < n; i++) { const t = i / (n - 1); lock(arcPath(0.42, 1.45 - t * 0.25, -0.75 + t * 0.5, 0.62 + t * 0.12, 0.07 + t * 0.012), 0.24, 0.1, 0.015, 0.45); }
            sideLocks(-0.15, 1); backLocks(-0.4, 9);
            break;
        }
        case 9: {   // سبايكي: خصل مدببة واقفة لفوق ولورا
            cap();
            const spikeG = new THREE.ConeGeometry(0.17, 0.5, opts.lite ? 6 : 10), N = opts.lite ? 12 : 22;
            for (let i = 0; i < N; i++) {
                const b = 0.55 + (i % 4) * 0.42 + (i * 0.13 % 0.2), x = Math.sin(i * 2.399) * (0.75 - Math.abs(b - 1.3) * 0.25), c = Math.sqrt(Math.max(0.02, 1 - x * x));
                const p = new THREE.Vector3(x * HR.x, Math.sin(b) * c * HR.y, Math.cos(b) * c * HR.z), n = new THREE.Vector3(p.x / HR.x ** 2, p.y / HR.y ** 2, p.z / HR.z ** 2).normalize();
                n.y += 0.55; n.z -= 0.2; n.normalize();
                const o = mesh(spikeG, hairM, p.x + n.x * 0.16, p.y + n.y * 0.16, p.z + n.z * 0.16);
                o.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), n); o.scale.set(1, 0.85 + (i % 3) * 0.15, 0.7); head.add(o);
            }
            break;
        }
        case 10: {   // مسحوب لورا: كل الشعر من خط الجبهة لورا فوق الرأس، ناعم ولامع
            cap();
            const n = opts.lite ? 7 : 11;
            for (let i = 0; i < n; i++) { const k = i / (n - 1) * 2 - 1; lock(arcPath(k * 0.62, 0.62, k * 0.55, Math.PI - 0.35, 0.065), 0.27, 0.09, 0.01, 0.6); }
            backLocks(-0.45, 9);
            break;
        }
        case 1:                                                                    // ضفاير: غرة خصل، خصل جنب الوجه لين الذقن، وذيلين
            cap(); crown(opts.lite ? 10 : 16, HR.y * 0.42); bangs(7, 0.92, BANG_Y - 0.2); sideLocks(-0.55, 2); backLocks(-0.7, 9); [-1, 1].forEach(pigtail);
            break;
        case 2: cap(); crown(opts.lite ? 10 : 16, HR.y * 0.42); drape(-1.75); bangs(7, 0.92, BANG_Y - 0.22); sideLocks(-1.85, 2); backLocks(-1.95, 11); break;   // طويل (لين الخصر): صفحة وحدة ناعمة وفوقها خصل
        case 3: cap(); crown(opts.lite ? 10 : 16, HR.y * 0.42); bangs(7, 0.92, BANG_Y - 0.22); sideLocks(-0.35, 2); backLocks(-0.62, 9);              // كعكتين
            [-1, 1].forEach((s) => head.add(mesh(G.bun, hairM, s * 0.5, TOP + 0.12, -0.12))); break;
        case 4: {                                                                  // كيرلي: البنت خصل لولبية طويلة، والولد غيمة كرات شعر ناعمة
            if (girl) { curlyLong(); break; }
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
        case 5: case 11: {                                                         // كاب (11 مقلوب: الحافة ورا وفتحة القفل قدّام): طاقية بلون اللبس وزر فوق، والشعر يطلع من تحتها
            const back = style === 11;
            cap(); sideLocks(-0.3, 2, 0.2); backLocks(-0.55, 9, 0.22);   // الخصل تطلع من تحت حافة الطاقية
            if (back) for (let i = 0; i < 5; i++) { const k = i / 4 * 2 - 1; lock(lockPath(k * 0.5, HR.y * 0.5, BANG_Y + 0.02 - (i % 2) * 0.04, 0.12, 0), 0.2, 0.09, 0.01, 0.4); }   // غرة من فتحة الكاب
            const capM = mat(accent || '#e2483d', { roughness: 0.6 }); mats.push(capM);
            const crown = mesh(new THREE.SphereGeometry(1, 48, 20, 0, TAU, 0, 1.2), capM, 0, 0, 0); crown.scale.set(HR.x + 0.19, HR.y + 0.12, HR.z + 0.19); head.add(crown);
            const brimG = new THREE.CylinderGeometry(1, 1, 0.09, 40, 1, false, -Math.PI / 2, Math.PI);
            const brimM = mat(new THREE.Color(accent || '#e2483d').multiplyScalar(0.78).getStyle(), { roughness: 0.6 }); mats.push(brimM);
            const brim = mesh(brimG, brimM, 0, (HR.y + 0.12) * Math.cos(1.2) + 0.03, back ? -0.05 : 0.05); brim.scale.set(HR.x * 0.86, 1, (HR.z + 0.19) * 1.45); brim.rotation.x = 0.22;
            if (back) { brim.rotation.set(-0.3, Math.PI, 0); brim.position.y += 0.05; const strap = mesh(new RoundedBoxGeometry(0.5, 0.08, 0.06, 1, 0.02), brimM, 0, (HR.y + 0.12) * Math.cos(1.2) + 0.12, HR.z + 0.12); strap.rotation.x = -0.5; head.add(strap); }
            head.add(brim);
            const btn = mesh(G.tie, capM, 0, HR.y + 0.13, 0); btn.scale.set(0.6, 0.4, 0.6); head.add(btn);
            break;
        }
        case 6: case 12: {                                                         // شماغ (أحمر) أو غترة (بيضاء) وعقال
            const white = style === 12;
            const ghutraM = new THREE.MeshStandardMaterial({ roughness: 0.9, side: THREE.DoubleSide, map: canvasTex(64, 64, (ctx) => {
                // نقشة الشماغ: أرضية بيضاء وشبكة حمرا رفيعة بمعيّنات صغيرة عند التقاطعات
                ctx.fillStyle = '#f6f3ec'; ctx.fillRect(0, 0, 64, 64);
                if (white) { ctx.fillStyle = 'rgba(0,0,0,.035)'; for (let i = 0; i < 64; i += 4) { ctx.fillRect(i, 0, 1, 64); ctx.fillRect(0, i, 64, 1); } return; }   // الغترة: بيضاء بنسيج خفيف
                ctx.fillStyle = '#c4302b';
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
            // «الذيول»: حبلين ورا من العقال ينزلون على الشماغ وبطرفهم شرّابة
            const y0 = HR.y * 0.6, zb = -(HR.z + 0.12) * Math.sqrt(1 - (y0 / (HR.y + 0.09)) ** 2);
            [-1, 1].forEach((s2) => {
                const tail = new THREE.Group(); tail.position.set(s2 * 0.1, y0, zb); head.add(tail);
                const cv = new THREE.CatmullRomCurve3([new THREE.Vector3(0, 0, 0), new THREE.Vector3(s2 * 0.03, -0.5, -0.12), new THREE.Vector3(s2 * 0.05, -1.0, -0.2)]);
                tail.add(mesh(new THREE.TubeGeometry(cv, 12, 0.03, 6, false), iqalM, 0, 0, 0));
                const ts = mesh(new THREE.ConeGeometry(0.06, 0.18, 8), iqalM, s2 * 0.05, -1.08, -0.2); tail.add(ts);
                sway.push({ g: tail, amp: 0.05, ph: s2, sp: 1.1 });
            });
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
    const RX = HR.x + 0.17, RY = HR.y + 0.17, RZ = HR.z + 0.17;   // فوق خصل التاج (crown)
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
            const pts = []; for (let i = 0; i <= 24; i++) { const t = -1.3 + 2.6 * i / 24; pts.push(new THREE.Vector3(Math.sin(t) * (HR.x + 0.16), Math.cos(t) * (HR.y + 0.17), 0)); }
            const band = new THREE.Group(); band.rotation.x = 0.36; head.add(band);
            band.add(mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 40, 0.07, lite ? 6 : 12, false), main, 0, 0, 0));
            [-1, 1].forEach((s) => { const e = pts[s < 0 ? 0 : 24]; band.add(mesh(new THREE.SphereGeometry(0.075, 12, 8), main, e.x, e.y, e.z)); });
            if (!lite) [-0.7, -0.35, 0, 0.35, 0.7].forEach((t) => sph(0.035, light, Math.sin(t) * (HR.x + 0.22), Math.cos(t) * (HR.y + 0.23), 0.02, 1, 1, 0.6, band));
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
            const g = new THREE.Group(); g.position.set(0, HR.y + 0.13, 0.08); g.rotation.x = 0.25; head.add(g);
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
                const g = new THREE.Group(); g.position.set(s * 0.53, HR.y * 0.84, -0.05); g.rotation.set(-0.1, 0, -s * 0.38); head.add(g);   // على جنب أعلى الرأس، مايلة لبرا
                const outer = mesh(new THREE.ConeGeometry(0.27, 0.55, lite ? 6 : 14, 1), hm, 0, 0.22, 0); outer.scale.z = 0.5; g.add(outer);
                const inner = mesh(new THREE.ConeGeometry(0.16, 0.36, lite ? 6 : 14, 1), pink, 0, 0.19, 0.1); inner.scale.z = 0.25; g.add(inner);
                bob(g, 0.04, s);
            });
            break;
        }
        case 7: case 11: {   // نظارة دايرية (عدسة شفافة خفيفة) أو شمسية (عدسة غامقة لامعة أعرض): إطارين وجسر، وذراعين لين جنب الرأس
            const sun = acc === 11;
            const lensM = sun ? new THREE.MeshStandardMaterial({ color: '#17131f', roughness: 0.12, metalness: 0.4 })
                : new THREE.MeshStandardMaterial({ color: '#dff3ff', transparent: true, opacity: 0.18, roughness: 0.05, depthWrite: false }); mats.push(lensM);
            const EY = EYE_Y, R = sun ? 0.23 : 0.21;
            [-1, 1].forEach((s) => {
                const x = s * 0.33, z = faceZ(x, EY, sun ? 0.08 : 0.07);
                const fr = onFace(mesh(new THREE.TorusGeometry(R, sun ? 0.034 : 0.028, 8, lite ? 16 : 32), main, x, EY, z)); head.add(fr);
                const ln = onFace(mesh(new THREE.CircleGeometry(R, lite ? 12 : 24), lensM, x, EY, z - 0.005)); ln.castShadow = false; head.add(ln);
                if (sun) { fr.scale.set(1.12, 0.86, 1); ln.scale.set(1.12, 0.86, 1); if (!lite) { const gl = onFace(mesh(new THREE.CircleGeometry(0.05, 10), S('#ffffff', { roughness: 0.2 }), x - 0.08, EY + 0.07, z + 0.003)); gl.castShadow = false; head.add(gl); } }
                // الذراع: من طرف الإطار لين فوق الأذن على سطح الرأس
                const a = new THREE.Vector3(s * (0.33 + R), EY + 0.03, faceZ(s * (0.33 + R), EY + 0.03, 0.05)), b = new THREE.Vector3(s * (HR.x + 0.03), EY + 0.1, 0.05);
                head.add(mesh(new THREE.TubeGeometry(new THREE.LineCurve3(a, b), 1, 0.022, 6, false), main, 0, 0, 0));
            });
            const br = new THREE.Vector3(-0.13, EY + 0.04, faceZ(-0.13, EY + 0.04, 0.08)), br2 = new THREE.Vector3(0.13, EY + 0.04, faceZ(0.13, EY + 0.04, 0.08));
            head.add(mesh(new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(br, new THREE.Vector3(0, EY + 0.09, faceZ(0, EY + 0.09, 0.09)), br2), 8, 0.024, 6, false), main, 0, 0, 0));
            break;
        }
        case 9: {   // حلق: حبة على الأذن وحلقة متدلية تحتها بلونه، وكرة صغيرة بطرفها
            const metal = S(col, { roughness: 0.25, metalness: 0.65 });
            [-1, 1].forEach((s) => {
                const g = new THREE.Group(); g.position.set(s * 0.74, -0.52, 0.46); g.scale.setScalar(1.35); head.add(g);   // قدّام خصل الجنب عشان تبان مع الشعر الطويل
                sph(0.05, metal, 0, 0, 0, 1, 1, 1, g);
                const ring = mesh(new THREE.TorusGeometry(0.08, 0.018, 6, lite ? 12 : 20), metal, 0, -0.12, 0); ring.rotation.y = Math.PI / 2; g.add(ring);
                sph(0.045, light, 0, -0.21, 0, 1, 1, 1, g);
                bob(g, 0.08, s);
            });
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
