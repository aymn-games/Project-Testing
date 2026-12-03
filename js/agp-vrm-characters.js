/**
 * شخصيات اللاعبين المشتركة بالألعاب ثلاثية الأبعاد — شخصيات «المافيا» المبنية بالكود (js/agp-look-char.js)،
 * كل لاعب بشكله اللي خصّصه بالبروفايل (look). الدليل الكامل: docs/CHARACTERS.md
 *
 * (اسم الملف و makeVrmRig باقيين من شخصيات الأنمي VRM القديمة عشان الألعاب ما تتغيّر؛ ما عاد فيه ملفات VRM تتحمّل.)
 * يحتاج بصفحة اللعبة importmap فيه: three (0.160.0) و three/addons/.
 *
 * loadModels() ← Promise<{ girl, boy }>: ما يحمّل شي (الشخصيات مبنية بالكود)، يرجع على طول.
 *
 * makeVrmRig(model, { n, look, lite }) ← شخصية وحدة:
 *   look = شكل اللاعب (MafiaLooks — من البروفايل: characterLook بالتعليق). بدونه شكل ثابت من n بجنس model.kind.
 *   lite = مثلثات أقل (للأعداد الكبيرة).
 *   root (Group تنضاف للمشهد) · bones (عظام بأسماء Mixamo: Hips, Spine, Head, RightArm, RightForeArm, RightHand ...)
 *   play(a): حركات حفلة الميلاد (getClip بـ birthday-party/rig3d.js): 0 وقوف · 1 مشي · 2 سامبا · 3 تلويح
 *     · 4 تصفيق · 5 لفّة · 6 قفز · 7 قلب · 8 تمايل · 9 ديسكو · 10 هيب هوب · 'win' رقصة الفوز (خاصة بالبنت وخاصة بالولد) مع تأثيراتها (قلوب / نجوم)
 *   setSpeed(mps) · update(dt) كل إطار · sync() بعد أي تعديل يدوي على bones (للتوافق — الشخصية تتبع العظام مباشرة)
 *   mood('smile'|'laugh'|'scared'|'sad'|'focus'): ملامح الوجه (العيون والفم)، ورمشة تلقائية
 *   express(kind, sec): تعبير مؤقت ('laugh' أو 'open') · gesture(side, ...): لف المعصم (اليد كرة بدون أصابع)
 *   hideHand(side, on): يخفي يد الشخصية (لو اللعبة تركّب يد خاصة فيها) · skin: لون البشرة · dispose()
 *   العظام بوضع T ودوران راحة صفر (الوجه +Z، اليسار +X)، نفس هيكل rig3d، فنفس الحركات تنطبق.
 *   قطع الشخصية (الجسم والأطراف والرأس) مركّبة على العظام كقطع صلبة.
 */
import * as THREE from 'three';
import { getClip, getClipsVersion, POSE_KIT } from '../games/birthday-party/rig3d.js';
import { buildChar, swayHair, CHAR_SIZE } from './agp-look-char.js';
export { CHAR_SIZE };   // الألعاب ترفع لافتات الأسماء فوق الراس بنفس النسبة

const T = THREE, TAU = Math.PI * 2, FADE = .25;
const RIG_HIPS = .92; // ارتفاع الورك بوحدات حركات الحفلة (HIPS_Y بـ rig3d.js)
const HEIGHT = { girl: 1.62 * CHAR_SIZE, boy: 1.7 * CHAR_SIZE };   // الطول بالمتر (أكبر 15% من الأول)
const LOOPED = new Set([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
const LK = () => window.MafiaLooks;

// ما فيه شي يتحمّل: «الموديلين» بس الجنس وكاش الحركات. HIPS = ارتفاع الورك بوحدات الشخصية،
// CHAR_H = طول الشخصية بوحداتها (من الجزمة لراس الشعر تقريباً)، وK = متر لكل وحدة (حسب الطول المطلوب)
const HIPS = .85, CHAR_H = 4.15;
const K = { girl: HEIGHT.girl / CHAR_H, boy: HEIGHT.boy / CHAR_H };
const MODELS = { girl: { kind: 'girl', hipsY: HIPS * K.girl, clips: new Map() }, boy: { kind: 'boy', hipsY: HIPS * K.boy, clips: new Map() } };
export function loadModels() { return Promise.resolve(MODELS); }

// إعدادات المعصم (كانت للأصابع) — باقية للتوافق
export const WRIST = { v: Math.PI / 2 };
export const THUMB = [[-.6, -.4, 0], [-.6, -.4, 0], [-.6, -.4, 0]];

// ================================================================ رقصات الفوز (خاصة بكل شخصية)
// rig.play('win'): رقصة البنت أو الولد حسب الموديل. مكتوبة بالكود بنفس أدوات حركات الحفلة (POSE_KIT)،
// كل رقصة مقاطع تتبدّل بانتقال ناعم (آخر .22ث من كل مقطع يندمج بأول المقطع اللي بعده) وتتكرر بدون قفزة.
function seqPose(segs) {
    const K = POSE_KIT, W = .22, total = segs.reduce((a, s) => a + s[0], 0);
    const bounds = []; segs.reduce((a, sg) => (bounds.push(a), a + sg[0]), 0);
    return [total, (t, P) => {
        let i = 0, u = t; while (i < segs.length - 1 && u >= segs[i][0]) { u -= segs[i][0]; i++; }
        const [dur, fn] = segs[i]; fn(u, P);
        const r = dur - u;
        if (r < W) {
            const Pn = K.newPose(); segs[(i + 1) % segs.length][1](0, Pn);
            const x = 1 - r / W, k = x * x * (3 - 2 * x);
            for (const b of K.BONES) P.q[b].slerp(Pn.q[b], k);
            P.hips.lerp(Pn.hips, k);
        }
    }, bounds];
}
const DANCE_DEF = {
    // البنت «رقصة الفراشة»: خطوات جانبية وقلب باليدين فوق الراس ← أجنحة فراشة ترفرف ← بوسة للكاميرا ← لفّة باليه
    girl: () => {
        const { euler, arm, bend, standLegs, wave, HIPS_Y } = POSE_KIT, TAU2 = Math.PI * 2;
        return seqPose([
            [1.6, (u, P) => {
                const s = wave(u, 1.25), b = Math.abs(wave(u, 2.5));
                euler(P, 'Hips', 0, 0, s * .08); euler(P, 'Spine', .02, 0, -s * .1);
                bend(P, .1 + .14 * b, s > 0 ? 1 : -1); P.hips.x = s * .07;
                for (const sd of [1, -1]) arm(P, sd, [.35, .92, .18], [-.62, .72, .3]); // قلب فوق الراس
                euler(P, 'Head', .04, 0, -s * .16);
            }],
            [1.4, (u, P) => {
                const f = wave(u, 3), hop = Math.max(0, wave(u, 1.5));
                euler(P, 'Spine', -.06, 0, 0);
                standLegs(P); bend(P, .06 + .1 * (1 - hop)); P.hips.y = HIPS_Y - .02 + hop * .06;
                for (const sd of [1, -1]) arm(P, sd, [1, .15 + .45 * f, -.15], [1, .3 + .55 * f, -.1]); // أجنحة ترفرف
                euler(P, 'Head', -.12, 0, 0);
            }],
            [1.0, (u, P) => {
                const k = Math.min(1, u / .45), e = k * k * (3 - 2 * k);
                euler(P, 'Spine', .05 - .1 * e, -.15 * e, 0);
                standLegs(P); bend(P, .1, 1); P.hips.x = .04;
                arm(P, -1, [.25 + .1 * e, .35 - .55 * e, .9], [-.6 + 1 * e, .85 - .65 * e, .4 + .6 * e]); // من الشفايف لقدام
                arm(P, 1, [.75, -.55, -.1], [-.7, .25, .35]); // يد على الخصر
                euler(P, 'Head', -.05, -.15 * e, .12);
            }],
            [1.1, (u, P) => {
                const k = u / 1.1, e = k * k * (3 - 2 * k);
                euler(P, 'Hips', 0, -e * TAU2, 0);
                standLegs(P); P.hips.y = HIPS_Y + Math.sin(k * Math.PI) * .05;
                for (const sd of [1, -1]) arm(P, sd, [.18, 1, .05], [-.45, .9, .05]); // يدين فوق مثل الباليه
                euler(P, 'Head', -.15, 0, 0);
            }],
        ]);
    },
    // الولد «رقصة الملك»: فلوس ← قفزات انتصار بقبضة لفوق ← استعراض العضلات ← ينفض كتوفه بثقة
    boy: () => {
        const { euler, arm, leg, bend, standLegs, wave, HIPS_Y } = POSE_KIT;
        return seqPose([
            [1.6, (u, P) => {
                const s = wave(u, 2.5), h = wave(u, 1.25);
                euler(P, 'Hips', 0, 0, -h * .1); euler(P, 'Spine', .05, 0, h * .08); P.hips.x = h * .07;
                standLegs(P); bend(P, .12);
                for (const sd of [1, -1]) arm(P, sd, [.3 - .55 * h * sd, -.9, s * .55], [.2 - .5 * h * sd, -.8, s * .6]); // فلوس
                euler(P, 'Head', .05, h * .12, 0);
            }],
            [1.2, (u, P) => {
                const ph = (u / .6) % 1, up = Math.sin(ph * Math.PI), side = u < .6 ? -1 : 1;
                standLegs(P); bend(P, .3 * (1 - up)); P.hips.y += up * .28;
                for (const sd of [1, -1]) { if (up > 0) leg(P, sd, [.06, -1, .25 * up], [0, -1, -.45 * up]); }
                arm(P, side, [.25, 1, .05], [.05, 1, 0]); // قبضة لفوق
                arm(P, -side, [.35, -.6, .55], [-.3, .5, .8]);
                euler(P, 'Head', -.15 * up, 0, 0);
            }],
            [1.0, (u, P) => {
                const p = Math.abs(wave(u, 2));
                euler(P, 'Spine', -.05, 0, 0);
                standLegs(P); bend(P, .14 + .06 * p);
                for (const sd of [1, -1]) arm(P, sd, [1, .1 + .08 * p, .1], [.1, 1, .25]); // عضلات
                euler(P, 'Head', -.08, wave(u, 1) * .2, 0);
            }],
            [1.0, (u, P) => {
                const sd = u < .5 ? 1 : -1, k = Math.sin(((u % .5) / .5) * Math.PI);
                euler(P, 'Spine', 0, sd * -.15, 0);
                standLegs(P); bend(P, .08);
                arm(P, sd, [-.25, .2, .9], [-.95, .35 + .25 * k, .2]); // ينفض الكتف الثاني
                arm(P, -sd, [.22, -1, .04], [.12, -1, .2]);
                euler(P, 'Head', .1, sd * .35, sd * -.1);
            }],
        ]);
    },
};
const DANCES = {};
// يرجع {clip, bounds}: bounds = بداية كل مقطع بالثواني (لدفعات التأثيرات مع كل حركة)
function danceClip(kind) {
    if (DANCES[kind]) return DANCES[kind].clip;
    const def = DANCE_DEF[kind] || DANCE_DEF.girl, [dur, fn, bounds] = def();
    DANCES[kind] = { clip: POSE_KIT.poseClip('win-' + kind, dur, fn), bounds, dur };
    return DANCES[kind].clip;
}

// ================================================================ تأثيرات رقصة الفوز
// البنت: قلوب ولمعات وردية تطلع لفوق وحلقة وردية على الأرض · الولد: نجوم ذهبية وشرار أزرق ينفجر وموجة ذهبية.
// دفعة مع بداية كل حركة بالرقصة، ولمعات خفيفة طول الرقص. Points وحدة (أمر رسم واحد) + حلقة أرض.
const FXTEX = {};
function fxTex(kind) {
    if (FXTEX[kind]) return FXTEX[kind];
    const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d');
    if (kind === 'heart') {
        g.fillStyle = '#fff'; g.beginPath(); g.moveTo(32, 56); g.bezierCurveTo(2, 34, 10, 6, 32, 20); g.bezierCurveTo(54, 6, 62, 34, 32, 56); g.fill();
    } else if (kind === 'star') {
        g.fillStyle = '#fff'; g.beginPath(); for (let k = 0; k < 10; k++) { const r = k % 2 ? 11 : 30, a = k / 10 * Math.PI * 2 - Math.PI / 2; g.lineTo(32 + Math.cos(a) * r, 32 + Math.sin(a) * r); } g.closePath(); g.fill();
    } else {
        const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(.25, 'rgba(255,255,255,.8)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
        g.fillStyle = gr; g.fillRect(0, 0, 64, 64); g.fillStyle = '#fff'; g.fillRect(30, 4, 4, 56); g.fillRect(4, 30, 56, 4);
    }
    const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; return (FXTEX[kind] = t);
}
const FX_STYLE = {
    girl: { tex: 'heart', cols: ['#ff5fa2', '#ff8fc4', '#ffffff', '#ffb3d9'], ring: '#ff7ab8', rise: 1, spread: .6, size: .3, spark: 'sparkle' },
    boy: { tex: 'star', cols: ['#ffd447', '#ffb020', '#7fd4ff', '#ffffff'], ring: '#ffc83a', rise: -1, spread: 1.6, size: .27, spark: 'sparkle' },
};
function createWinFx(kind) {
    const S = FX_STYLE[kind] || FX_STYLE.girl, N = 90, group = new T.Group();
    const geo = new T.BufferGeometry(), pos = new Float32Array(N * 3), col = new Float32Array(N * 3);
    geo.setAttribute('position', new T.BufferAttribute(pos, 3)); geo.setAttribute('color', new T.BufferAttribute(col, 3));
    const mat = new T.PointsMaterial({ map: fxTex(S.tex), size: S.size, vertexColors: true, transparent: true, depthWrite: false, blending: T.AdditiveBlending, sizeAttenuation: true });
    const pts = new T.Points(geo, mat); pts.frustumCulled = false; group.add(pts);
    const ring = new T.Mesh(new T.RingGeometry(.45, .6, 48).rotateX(-Math.PI / 2), new T.MeshBasicMaterial({ color: S.ring, transparent: true, opacity: 0, blending: T.AdditiveBlending, depthWrite: false, side: T.DoubleSide }));
    ring.position.y = .02; group.add(ring);
    const P = Array.from({ length: N }, () => ({ life: 0, max: 1, p: new T.Vector3(), v: new T.Vector3(), c: new T.Color() }));
    let next = 0, ringT = 1, sparkT = 0;
    function spawn(n, burst) {
        for (let i = 0; i < n; i++) {
            const q = P[next]; next = (next + 1) % N;
            const a = Math.random() * Math.PI * 2, sp = burst ? S.spread * (.6 + Math.random() * .8) : .25;
            q.p.set(Math.cos(a) * .2, .9 + Math.random() * .5, Math.sin(a) * .2);
            q.v.set(Math.cos(a) * sp, (S.rise > 0 ? .8 : 1.8) + Math.random() * (burst ? 1.4 : .5), Math.sin(a) * sp);
            q.c.set(S.cols[(Math.random() * S.cols.length) | 0]); q.max = burst ? 1.1 + Math.random() * .7 : .8; q.life = q.max;
        }
    }
    function update(dt, active, beat) {
        if (beat) { spawn(kind === 'boy' ? 34 : 26, true); ringT = 0; }
        if (active) { sparkT -= dt; if (sparkT < 0) { sparkT = .12; spawn(2, false); } }
        const grav = S.rise > 0 ? .35 : -2.6;
        for (let i = 0; i < N; i++) {
            const q = P[i];
            if (q.life > 0) {
                q.life -= dt; q.v.y += grav * dt; q.v.multiplyScalar(1 - dt * .9); q.p.addScaledVector(q.v, dt);
                if (S.rise > 0) q.p.x += Math.sin((q.max - q.life) * 6 + i) * dt * .25; // القلوب تتمايل وهي طالعة
                const k = Math.max(0, q.life / q.max), f = k * (k > .85 ? (1 - k) / .15 : 1);
                pos.set([q.p.x, q.p.y, q.p.z], i * 3); col.set([q.c.r * f, q.c.g * f, q.c.b * f], i * 3);
            } else col.set([0, 0, 0], i * 3);
        }
        geo.attributes.position.needsUpdate = true; geo.attributes.color.needsUpdate = true;
        ringT = Math.min(1, ringT + dt / .9); const e = 1 - Math.pow(1 - ringT, 2);
        ring.scale.setScalar(.6 + e * 2.4); ring.material.opacity = (1 - ringT) * .85;
    }
    function dispose() { group.removeFromParent(); geo.dispose(); mat.dispose(); ring.geometry.dispose(); ring.material.dispose(); }
    return { group, update, dispose };
}

// مسار الحركة بارتفاع ورك الشخصية. a رقم (حركات الحفلة) أو 'win' (رقصة الفوز الخاصة بالجنس)
function clipFor(model, a) {
    const ver = getClipsVersion(), key = a + ':' + ver;
    if (model.clips.has(key)) return model.clips.get(key);
    const src = a === 'win' ? danceClip(model.kind) : getClip(a); if (!src) return null;
    const k = model.hipsY / RIG_HIPS;
    const tracks = src.tracks.map(t => {
        if (t.name !== 'Hips.position') return t;
        const v = Float32Array.from(t.values, x => x * k); return new T.VectorKeyframeTrack(t.name, t.times, v);
    });
    const clip = new T.AnimationClip(src.name + '-look', src.duration, tracks);
    model.clips.set(key, clip); return clip;
}

const hash = s => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; };

/** شكل ثابت من بذرة (لاعب بدون شكل محفوظ ياخذ نفس الشكل كل مرة) بجنس معيّن */
export function seededLook(seed, girl) {
    const L = LK(); let x = hash(String(seed)) || 1;
    const r = n => { x ^= x << 13; x >>>= 0; x ^= x >>> 17; x ^= x << 5; x >>>= 0; return x % n; };
    const o = girl ? L.GENDER.girl : L.GENDER.boy, hair = o.hair[r(o.hair.length)];
    // اللبس من القائمة الأصلية عشان الأشكال الثابتة ما تتغيّر مع إضافة لبس جديد
    const look = { girl: girl ? 1 : 0, skin: r(L.SKIN.length), hair, hairC: r(L.HAIR_C.length), shirt: r(L.SHIRT.length), pants: r(L.PANTS.length), outfit: (girl ? [0, 4, 2, 3] : [1, 2, 3])[r(girl ? 4 : 3)], accs: 0, accC: L.ACC_DEF.slice() };
    if (girl && r(3)) { const a = o.acc.filter(i => i < 8 && i !== 6); look.accs = 1 << a[r(a.length)]; }   // زينة الشعر بس (نفس الأشكال الثابتة القديمة)
    return L.fitGender(look);
}
/** شكل صالح (من البروفايل/التعليق) أو null */
export function cleanLook(l) {
    if (!l || typeof l !== 'object') return null;
    const L = LK(), lim = { skin: L.SKIN.length, hair: L.HAIR_STYLES.length, hairC: L.HAIR_C.length, shirt: L.SHIRT.length, pants: L.PANTS.length, outfit: L.OUTFITS.length, accs: 1 << L.ACCS.length, girl: 2 };
    const o = {};
    const hex = (v) => typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v);   // لون مخصّص (MafiaLooks.CUSTOM_KEYS)
    const custom = L.CUSTOM_KEYS || ['skin', 'hairC', 'shirt', 'pants', 'shoeC'];
    for (const k in lim) { if (custom.includes(k) && hex(l[k])) { o[k] = l[k].toLowerCase(); continue; } const v = Math.floor(Number(l[k])); o[k] = isFinite(v) && v >= 0 && v < lim[k] ? v : 0; }
    // قطع اختيارية (السفلية، الحذاء ولونه): لو ناقصة أو غلط يكمّلها fitGender بالافتراضي
    const opt = { bottom: (L.BOTTOMS || []).length, shoes: (L.SHOES || []).length, shoeC: (L.SHOE_C || []).length, face: 1 << (L.FACES || []).length, lipC: (L.LIP_C || []).length, eyeC: (L.EYE_C || []).length };
    for (const k in opt) { if (l[k] == null) continue; if (custom.includes(k) && hex(l[k])) { o[k] = l[k].toLowerCase(); continue; } const v = Math.floor(Number(l[k])); if (isFinite(v) && v >= 0 && v < opt[k]) o[k] = v; }
    o.accC = L.ACC_DEF.map((d, i) => { const r = Array.isArray(l.accC) ? l.accC[i] : NaN; if (hex(r)) return r.toLowerCase(); const v = Math.floor(Number(r)); return isFinite(v) && v >= 0 && v < L.ACC_C.length ? v : d; });
    return L.fitGender(o);
}

/**
 * يركّب قطع شخصية المافيا على هيكل عظام بوضع T (نفس هيكل rig3d): الذراعين يتمدّون جنب (±X)،
 * والقطع تنتقل للعظمة اللي تخصها بنفس مكانها (attach). مواقع العظام بوحدات الشخصية × k (بالمتر)،
 * والعظام نفسها بدون تصغير، عشان أي شي تركّبه اللعبة على عظمة (يد، كاس) يطلع بمقاسه الحقيقي.
 */
function rigChar(c, k) {
    const body = c.body, bones = {}, skel = new T.Group(); skel.name = 'look-skel'; c.root.add(skel);
    body.scale.setScalar(k);
    const bone = (name, par, x, y, z) => { const b = new T.Bone(); b.name = name; b.position.set(x * k, y * k, z * k); (par ? bones[par] : skel).add(b); bones[name] = b; return b; };
    // الجذع: نقاط الدوران قريبة من الخصر عشان الصدر والذراعين والرأس يميلون مع بعض كقطعة وحدة
    bone('Hips', null, 0, HIPS, 0); bone('Spine', 'Hips', 0, .3, 0); bone('Spine1', 'Spine', 0, .05, 0); bone('Spine2', 'Spine1', 0, .05, 0);
    bone('Neck', 'Spine2', 0, .8, 0); bone('Head', 'Neck', 0, .15, 0);
    for (const [S, sd] of [['Left', 1], ['Right', -1]]) {
        bone(S + 'Shoulder', 'Spine2', sd * .25, .72, 0); bone(S + 'Arm', S + 'Shoulder', sd * .25, 0, 0);
        bone(S + 'ForeArm', S + 'Arm', sd * .5, 0, 0); bone(S + 'Hand', S + 'ForeArm', sd * .42, 0, 0);
        bone(S + 'UpLeg', 'Hips', sd * .19, -.07, 0); bone(S + 'Leg', S + 'UpLeg', 0, -.31, 0);
        bone(S + 'Foot', S + 'Leg', 0, -.3, 0); bone(S + 'ToeBase', S + 'Foot', 0, -.08, .2);
    }
    c.root.updateMatrixWorld(true);
    // الذراعين لوضع T: الشخصية وجهها +Z، فيسارها +X
    const arms = [c.armL, c.armR].map(g => { const sd = g.position.x > 0 ? 1 : -1; g.rotation.set(0, 0, sd * Math.PI / 2); return [g, sd > 0 ? 'Left' : 'Right']; });
    body.updateMatrixWorld(true);
    const hand = {};
    for (const [g, S] of arms) {
        for (const m of [...g.children]) {
            const y = m.position.y, isHand = y < -.88;
            const b = isHand ? S + 'Hand' : y > -.55 ? S + 'Arm' : S + 'ForeArm';
            bones[b].attach(m); if (isHand) (hand[S] = hand[S] || []).push(m);
        }
        g.removeFromParent();
    }
    for (const { hip, knee } of c.legs) {
        const S = hip.position.x > 0 ? 'Left' : 'Right';
        for (const m of [...knee.children]) bones[m.position.y < -.3 ? S + 'Foot' : S + 'Leg'].attach(m);
        for (const m of [...hip.children]) if (m !== knee) bones[S + 'UpLeg'].attach(m);
        hip.removeFromParent();
    }
    bones.Head.attach(c.head);
    for (const o of [...body.children]) {
        const y = o.position.y;
        bones[y > 2.12 ? 'Neck' : y > 1.2 ? 'Spine2' : 'Hips'].attach(o);
    }
    c.legs = ['Left', 'Right'].map(S => ({ hip: bones[S + 'UpLeg'], knee: bones[S + 'Leg'] }));   // الرجول صارت عظام (swayCloth يقرأ مرجحتها من هنا)
    return { bones, hand, skel };
}

export function makeVrmRig(model, { n = 0, look = null, lite } = {}) {
    model = model && model.kind ? model : MODELS.girl;
    const L = LK();
    let lk = cleanLook(look);
    if (!lk) lk = seededLook('n' + n + model.kind, model.kind === 'girl');
    const kind = lk.girl ? 'girl' : 'boy', mdl = MODELS[kind];
    const root = new T.Group(); root.name = 'look-rig';
    const c = buildChar(lk, { lite: !!lite });
    c.sit(false);
    root.add(c.root);
    // الطول: نفس طول الشخصيات القديمة تقريباً (البنت 1.62 والولد 1.7)
    const { bones, hand, skel } = rigChar(c, K[kind]);
    root.traverse(o => { if (o.isMesh) o.frustumCulled = false; });

    // ---- الحركة (نفس حركات الحفلة)
    const mixer = new T.AnimationMixer(skel);
    let cur = -1, curAction = null, ver = -1, speed = 1;
    const actions = {};
    function action(a) {
        if (ver !== getClipsVersion()) { for (const k in actions) { if (actions[k] !== curAction) mixer.uncacheAction(actions[k].getClip()); delete actions[k]; } ver = getClipsVersion(); }
        const clip = clipFor(mdl, a); if (!clip) return null;
        return actions[a] || (actions[a] = mixer.clipAction(clip).setLoop(LOOPED.has(a) || a === 'win' ? T.LoopRepeat : T.LoopOnce, Infinity));
    }
    function play(a) {
        if (a === 11) a = 0;
        if (a === cur && ver === getClipsVersion()) return;
        const next = action(a); if (!next) return;
        next.reset().setEffectiveTimeScale(a === 1 ? speed : 1).setEffectiveWeight(1).play();
        if (curAction && curAction !== next) curAction.crossFadeTo(next, FADE, false);
        const old = curAction; if (old && old.getClip() !== next.getClip()) setTimeout(() => { if (old !== curAction) old.stop(); }, FADE * 1000 + 50);
        cur = a; curAction = next;
    }
    function setSpeed(mps) { speed = Math.max(.6, Math.min(1.9, mps / 1.3)); if (cur === 1 && curAction) curAction.setEffectiveTimeScale(speed); }

    // ---- ملامح الوجه: العيون (فتحتها) والفم (حجمه)
    const MOODS = {
        smile: { eye: 1, m: [.85, .32] },
        laugh: { eye: .35, m: [1.15, .7] },
        scared: { eye: 1.3, m: [.5, .6] },
        sad: { eye: .8, m: [.6, .18] },
        focus: { eye: .7, m: [.6, .2] },
    };
    let moodK = 'smile', exprT = 0, exprK = null, blinkT = 1.5 + (hash(String(n)) % 300) / 100, blinking = 0;
    let eyeV = 1, faceK = 'smile'; const mv = [.85, .32];
    function mood(k) { moodK = MOODS[k] ? k : 'smile'; }
    function express(kind2, sec = 1.6) { exprK = kind2 === 'laugh' || kind2 === 'smile' || kind2 === 'party' ? 'laugh' : 'scared'; exprT = sec; }
    function face(dt) {
        if (exprT > 0) exprT -= dt;
        blinkT -= dt; if (blinkT < 0) { blinking = .14; blinkT = 2.4 + Math.random() * 2.8; } if (blinking > 0) blinking -= dt;
        const mk = exprT > 0 ? exprK : moodK, m = MOODS[mk], kk = 1 - Math.exp(-dt * 14);
        if (c.faceMood && mk !== faceK) { faceK = mk; c.faceMood(mk); }   // الحواجب (والفم المقلوب بالحزن)
        const wantEye = blinking > 0 && m.eye >= .7 ? .08 : m.eye;
        eyeV = blinking > 0 ? wantEye : eyeV + (wantEye - eyeV) * kk;
        for (const e of c.eyes) e.scale.y = (e.userData.sy || 1) * eyeV;
        if (c.mouth) { mv[0] += (m.m[0] - mv[0]) * kk; mv[1] += (m.m[1] - mv[1]) * kk; c.mouth.scale.x = mv[0]; c.mouth.scale.y = mv[1]; }
    }

    // ---- المعصم: اليد اللي تلعب تلف (مثل قبل) — اليد كرة فما فيه أصابع
    const gest = { left: 'relax', right: 'relax' };
    function gesture(side, name) { gest[String(side).toLowerCase().startsWith('l') ? 'left' : 'right'] = name || 'relax'; }
    const roll = { left: 0, right: 0 }, _qw = new T.Quaternion(), XA = new T.Vector3(1, 0, 0);
    function wrist(dt) {
        const k = 1 - Math.exp(-dt * 14);
        for (const sd of ['left', 'right']) {
            roll[sd] += ((gest[sd] === 'relax' ? 0 : 1) - roll[sd]) * k;
            const hb = bones[sd === 'left' ? 'LeftHand' : 'RightHand']; if (!hb || roll[sd] < .001) continue;
            hb.quaternion.multiply(_qw.setFromAxisAngle(XA, (sd === 'left' ? 1 : -1) * WRIST.v * roll[sd]));
        }
    }

    // تأثيرات رقصة الفوز: دفعة مع بداية كل حركة، ولمعات طول الرقص، وتختفي بهدوء بعدها
    let fx = null, seg = -1;
    function winFx(dt) {
        const on = cur === 'win' && curAction;
        if (!on && !fx) return;
        if (!fx) { fx = createWinFx(kind); root.add(fx.group); }
        let beat = false;
        if (on) {
            const D = DANCES[kind], t = curAction.time % D.dur; let i = 0; while (i < D.bounds.length - 1 && t >= D.bounds[i + 1]) i++;
            if (i !== seg) { beat = true; seg = i; }
        } else seg = -1;
        fx.update(dt, !!on, beat);
    }
    let TT = 0;
    function update(dt) {
        if (ver !== getClipsVersion() && typeof cur === 'number' && cur >= 0) { const a = cur; cur = -1; play(a); } // وصلت الحركات المسجّلة
        mixer.update(dt);
        winFx(dt);
        wrist(dt);
        face(dt);
        TT += dt; swayHair(c, TT, cur === 1 || cur === 'win' || (typeof cur === 'number' && cur >= 2) ? .6 : 0);
    }
    function sync() { }
    function hideHand(side, on) { const S = String(side).toLowerCase().startsWith('l') ? 'Left' : 'Right'; for (const m of hand[S] || []) m.visible = !on; }
    function dispose() {
        if (fx) fx.dispose(); mixer.stopAllAction(); mixer.uncacheRoot(skel); root.removeFromParent();
        for (const m of c.mats) m.dispose();
    }

    play(0);
    root.userData.rig = true;
    const lookInfo = { g: kind === 'boy' ? 1 : 0, s: 0, vrm: true, look: lk };
    return { root, bones, play, setSpeed, update, sync, express, mood, gesture, hideHand, skin: L.colors(lk).skin, dispose, vrm: true, get anim() { return cur; }, get look() { return lookInfo; } };
}
