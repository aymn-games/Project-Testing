/**
 * شعر حقيقي من شعرات (strands) لشخصيات المنصة — js/agp-look-char.js يستخدمه للشعر الطويل.
 *
 * الفكرة (نفس شعر ألعاب الكونسول، مصغّرة للمتصفح):
 *  1) الشكل: آلاف الشعرات، كل وحدة تطلع من نقطة على فروة الرأس، تمشي على الرأس بعيد عن الفرق
 *     (الأمامية تلف على الجبهة للصدغ = غرّة ستارة)، وبعد الرقبة تتدلّى لين الخصر، وأطرافها تتجمّع خصل.
 *     كلها هندسة وحدة مشتركة بين كل الشخصيات (draw call واحد للشعر كله).
 *  2) الرسم: كل شعرة شريط رفيع يلف دايم مواجه للكاميرا (بكرت الشاشة)، ويستدق لطرفه.
 *     الإضاءة: إضاءة three العادية (كل أنواع الأضواء والضباب) + لمعة Kajiya-Kay
 *     (لمعتين: بيضاء حادة، وثانية أعرض بلون الشعر — مثل الشعر الحقيقي).
 *  3) الحركة: خيوط دليلية قليلة (guides) فيها فيزياء Verlet: جاذبية، وتتأخر ورا حركة الرأس، وتتصادم
 *     مع الرأس والكتوف والظهر، وترجع لتسريحتها (shape matching). كل شعرة تتبع أقرب 3 خيوط (بكرت الشاشة).
 *
 * buildStrandHair(head, color, quality, HR) ← { mesh, mat, step(T, m) }
 *   head = مركز الرأس (Group)، quality = 'ultra' (البروفايل) | 'high' (الألعاب) | 'crowd' (شخصيات كثيرة)، HR = أنصاف أقطار الرأس.
 */
import * as THREE from 'three';

const TAU = Math.PI * 2;
const GSEG = 16;   // نقاط كل خيط دليلي
const smooth = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/** خط الشعر (y من مركز الرأس) حسب الزاوية حول الرأس: قدّام فوق الجبهة، الجنب عند الأذن، ورا عند الرقبة */
export function hairline(phi) { const f = Math.abs(phi) / Math.PI; return 0.5 - 1.34 * f + 0.36 * f * f; }
/** الشعر منفوخ شوي فوق (حجم طبيعي) */
export function puff(y) { return 0.04 * smooth(-0.2, 0.7, y); }

const QUALITY = {
    ultra: { n: 9000, seg: 26, w: 0.017, guides: 160 },
    high: { n: 3200, seg: 17, w: 0.03, guides: 100 },    // الألعاب (لين ~16 شخصية)
    crowd: { n: 1500, seg: 12, w: 0.042, guides: 64 }    // شخصيات كثيرة مع بعض (ساحة المافيا لين 25)
};

// ---------------------------------------------------------------- الشكل (مشترك ومحفوظ لكل جودة)
const LAYOUT = {};
/**
 * القصّات (cut): 'straight' ناعم لين الخصر بفرق بالنص · 'wavy' طويل مموّج · 'bangs' طويل بغرّة كاملة ·
 * 'side' طويل مفروق على جنب · 'bob' متوسط لين الكتف (أطرافه مدرّجة وتلف لجوا)
 */
export const CUTS = ['straight', 'wavy', 'bangs', 'side', 'bob', 'short', 'quiff', 'sidepart', 'capped', 'textured'];
/**
 * قصّات الولد (شعر قصير لاصق بالرأس، يمشي على الفروة بدل ما يتدلّى):
 * 'short' قصير مسرّح من التاج لقدّام بغرّة خفيفة · 'quiff' رفعة قدّام وجوانب قصيرة ·
 * 'sidepart' مسرّح على جنب بفرق · 'capped' جوانب وخلف بس (تحت الطاقية) ·
 * 'textured' مسحوب لورا (قصّة رجالية حديثة): فوق كثيف بحجم طبيعي مرفوع ومسحوب لورا بخصل ناعمة،
 *   والجوانب والرقبة قصيرة لاصقة (تدريج) والأذن تبان
 */
export const SHORT_CUTS = ['short', 'quiff', 'sidepart', 'capped', 'textured'];
function layout(q, HR, cut) {
    const KEY = q + ':' + cut;
    if (LAYOUT[KEY]) return LAYOUT[KEY];
    const Q = QUALITY[q];
    let seed = 1337; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const surf = (phi, y, off, out) => {
        const rx = HR.x + off, ry = HR.y + off, rz = HR.z + off;
        // y = ارتفاع على الرأس نفسه (−HR.y..HR.y)، ويتكبّر مع البُعد عن الجلد — عشان القمة توصلها جذور (بدون بقعة فاضية فوق)
        const k = Math.max(-0.999, Math.min(0.999, y / HR.y)), c = Math.sqrt(1 - k * k);
        return out.set(Math.sin(phi) * rx * c, k * ry, Math.cos(phi) * rz * c);
    };
    const HANG = -HR.y * 0.5;
    const PART = cut === 'side' || cut === 'sidepart' ? 0.42 : 0;
    const SHORT = SHORT_CUTS.indexOf(cut) >= 0;   // مكان الفرق (0 = بالنص)
    const isFringe = (r) => cut === 'bangs' && Math.abs(r.phi0) < 0.78 && r.y0 > 0.3;
    // مسار شعرة: s من 0 (الجذر) لين 1 (الطرف)
    const strandFn = (r) => {
        const { phi0, y0, L, rr } = r;
        const p = new THREE.Vector3();
        const offR = 0.07 + L * 0.085;                                    // طبقة الشعرة (جوا .. برا)
        if (isFringe(r)) {
            // الغرّة الكاملة: من فوق تنزل لقدّام على الجبهة وتنقص مستقيمة فوق الحواجب
            const yF = 0.06 + 0.025 * Math.sin(phi0 * 40 + rr * 3) + Math.abs(phi0) * Math.abs(phi0) * 0.18 + (r.rl - 0.5) * 0.03;
            const ph = phi0 * 1.06;
            return (s, out) => {
                const y = y0 + (yF - y0) * s, bulge = 0.06 * Math.sin(Math.min(1, s * 1.2) * Math.PI);
                return surf(ph, y, offR + puff(y) + bulge + 0.05 * s, out);
            };
        }
        const sg = phi0 >= PART ? 1 : -1;
        const front = smooth(1.15, 0.25, Math.abs(phi0 - PART));        // قد إيش هي من شعر قدّام
        const phi1 = sg * Math.max(sg * phi0, 0.95 + 0.45 * rr);        // الأمامية تنفرق على الجنب
        const back = (1 - Math.cos(phi1)) / 2;                           // 0 قدّام .. 1 ورا
        let yEnd = -1.5 - 0.42 * back - 0.08 * smooth(0.4, 1, back) + (r.rl - 0.5) * 0.22 - (1 - L) * 0.05;
        if (cut === 'wavy') yEnd += 0.08;
        if (cut === 'bob') yEnd = -0.92 - 0.26 * (1 - back) + (r.rl - 0.5) * 0.06;   // لين الكتف، وقدّام أطول (مدرّج)
        const headLen = Math.max(0.05, y0 - HANG), hangLen = HANG - yEnd, tot = headLen * 1.25 + hangLen, sH = headLen * 1.25 / tot;
        const clumpC = Math.round(phi1 / 0.16) * 0.16 + (r.rc - 0.5) * 0.02; // الخصلة اللي تنضم لها عند الطرف
        // الموجة: نفس الطور لشعرات الخصلة الوحدة (موج متناسق مو شعر منكوش)
        const wave = cut === 'wavy' ? clumpC * 2.5 + r.rw * 0.25 : r.rw * TAU;
        const fwdK = smooth(1.75, 1.05, Math.abs(phi1)) * (0.6 + 0.4 * front) * (cut === 'bob' ? 0.5 : 1);
        // الفرق على جنب: الشعر الكثير يعبر الجبهة أوطى (يغطي طرفها)
        const dip = cut === 'side' && sg < 0 ? front * 0.16 : 0;
        return (s, out) => {
            if (s <= sH) {
                const k = s / sH;
                const phi = phi0 + (phi1 - phi0) * smooth(0, 0.6, k);
                const y = y0 + (HANG - y0) * k - dip * Math.sin(Math.min(1, k * 1.6) * Math.PI);
                // الأمامية ترتفع شوي فوق الجبهة (نفخة الغرّة) وبعدين تلصق
                const lift = front * (0.07 + dip * 0.4) * Math.sin(Math.min(1, k * 1.4) * Math.PI);
                return surf(phi, y, offR + puff(y) + lift + 0.012 * k, out);
            }
            const k = (s - sH) / (1 - sH), y = HANG - hangLen * k, d = HANG - y;
            const phi = phi1 + (clumpC - phi1) * smooth(0.5, 1, k) * 0.35;   // الأطراف تتجمّع خصل (خفيف)
            surf(phi, HANG, offR + 0.012, p);
            let f = 1 + d * (0.045 + 0.04 * L), wv = 0.025 * Math.sin(d * 3.2 + wave) * smooth(0, 0.3, k), wr = 0;
            if (cut === 'wavy') {   // موج واضح يكبر لتحت، والشعر أعرض (حجم)
                const a = smooth(0, 0.2, k) * (0.07 + 0.05 * k);
                wv = a * Math.sin(d * 4.8 + wave); wr = a * 0.2 * Math.cos(d * 4.8 + wave);
                f = 1 + d * (0.1 + 0.05 * L);
            }
            if (cut === 'bob') f *= 1 - 0.13 * smooth(0.65, 1, k);   // الأطراف تلف لجوا
            const ox = p.x * f, oz = p.z * f, rl = Math.hypot(ox, oz) || 1;
            return out.set(ox + wv * Math.cos(phi1) + wr * ox / rl, p.y + (y - HANG), oz + d * (0.13 * fwdK - 0.025 * (1 - fwdK)) - wv * Math.sin(phi1) * 0.5 + wr * oz / rl);
        };
    };
    // شعر قصير: الشعرة تمشي على سطح الرأس (كرة الوحدة) باتجاه التسريحة، وتنتهي قبل الوجه
    const dirOf = (phi, k, o) => { const c = Math.sqrt(Math.max(0, 1 - k * k)); return o.set(Math.sin(phi) * c, k, Math.cos(phi) * c); };
    const WHORL = dirOf(Math.PI, 0.72, new THREE.Vector3());          // دوّامة التاج ورا فوق
    const shortFn = (r, isCenter) => {
        const { phi0, y0, L, rr } = r, k0 = y0 / HR.y, MESSY = cut === 'textured';
        // السبايكي: الشعر خصل (كل خصلة لها اتجاه وطول وطيرة خاصة)، وشعرات الخصلة تنضم لطرف مدبّب
        const cphi = Math.round(phi0 / 0.24), ck = Math.round(k0 / 0.22);
        const h = (n) => { const x = Math.sin(cphi * 12.9898 + ck * 78.233 + n * 37.719) * 43758.5453; return x - Math.floor(x); };
        const u = dirOf(phi0, k0, new THREE.Vector3()), d = new THREE.Vector3(), t = new THREE.Vector3();
        const front = smooth(1.2, 0.3, Math.abs(phi0)) * smooth(0.1, 0.45, k0);   // شعر قدّام فوق الجبهة
        const side = phi0 >= PART ? 1 : -1;
        let len = 0.3 + 0.2 * smooth(-0.2, 0.7, k0) + 0.06 * rr;                     // فوق أطول، الجوانب أقصر
        if (cut === 'quiff') len = front > 0.3 ? 0.55 + 0.15 * rr : 0.18 + 0.12 * smooth(-0.2, 0.7, k0);
        if (cut === 'capped') len = 0.24 + 0.06 * rr;
        // شعر ولد: قدّام مرفوع لفوق (مو نازل على الجبهة)، الجوانب قصيرة والأذن تبان، والرقبة نظيفة إلا خصلة بالنص
        const fringeLock = MESSY && front > 0.4 && k0 < 0.85;
        const ap = Math.abs(phi0), sideK = MESSY ? smooth(0.7, 1.15, ap) * smooth(2.7, 2.1, ap) * smooth(0.6, 0.15, k0) : 0;
        const napeK = MESSY ? smooth(0.45, -0.1, k0) * smooth(1.6, 2.4, ap) : 0;   // ورا تحت: قصير (تدريج لين الرقبة)
        if (MESSY) len = fringeLock ? 0.42 + 0.12 * h(1) : 0.5 + 0.16 * h(1) + 0.05 * rr;
        if (MESSY) len = len * (1 - 0.8 * Math.max(sideK, napeK)) * (1 - 0.45 * smooth(-0.2, -0.9, Math.cos(phi0)) * smooth(0.95, 0.4, k0));   // اللي جذورها ورا أقصر
        const N = 12, pts = [], jit = (rr - 0.5) * (MESSY ? 0.2 : 0.5), off0 = MESSY ? 0.03 + 0.08 * L : 0.025 + 0.05 * L;
        const turn = MESSY ? (h(2) - 0.5) * 0.3 : 0;   // اتجاه الخصل متقارب (مسرّح، مو منكوش)
        const flick = MESSY ? (0.03 + 0.05 * h(3)) * (1 - Math.max(sideK, napeK)) : 0;   // الأطراف ترتفع شوي بس (ملمس طبيعي)
        for (let i = 0; i <= N; i++) {
            const s = i / N;
            // اتجاه التسريحة عند النقطة
            d.copy(u).sub(WHORL); d.y -= 0.35 + 0.5 * smooth(0.5, -0.2, u.y); d.normalize();                    // من التاج لبرا ولتحت
            if (MESSY) d.set(0, -0.15 - 0.9 * smooth(0.2, -0.6, u.z), -1);                                         // مسحوب لورا، وورا ينزل
            if (fringeLock) d.set(0, 1, -0.45 - 0.5 * s);                                                       // قدّام: رفعة لفوق ولورا
            if (sideK > 0.2) d.set(-0.4 * Math.sign(u.x) * 0, -1, -0.6);                                       // الجوانب قصيرة لاصقة
            if (cut === 'quiff' && front > 0.3) d.set(0, 1, -0.7 - 0.4 * s);                                    // الرفعة: لفوق ولورا
            else if (cut === 'sidepart') {                                                                      // من الفرق للجنب، وتحت يرجع ينزل (بدون خط)
                const w = smooth(-0.15, 0.4, u.y); t.set(side * u.z, -0.3, -side * u.x - 0.15).normalize();
                d.multiplyScalar(1 - w).addScaledVector(t, w);
            }
            d.x += jit * 0.25 * u.z; d.z -= jit * 0.25 * u.x;
            d.addScaledVector(u, -d.dot(u)).normalize();
            if (turn) { t.crossVectors(u, d); d.multiplyScalar(Math.cos(turn)).addScaledVector(t, Math.sin(turn)).normalize(); }   // كل خصلة لها اتجاه
            const kk = u.y, ry = HR.y;
            let lift = off0 + puff(kk * ry) * 0.6;
            if (cut === 'quiff') lift += front * (0.3 + 0.06 * L) * smooth(0, 0.3, s) * (1 - 0.55 * smooth(0.55, 1, s));   // الرفعة منفوخة فوق الجبهة
            else if (MESSY) lift += 0.06 * Math.sin(s * Math.PI) * smooth(-0.2, 0.6, kk) * (1 - sideK) + (fringeLock ? (0.2 + 0.05 * L) * (1 - 0.35 * smooth(0.5, 1, s)) : front * 0.12) * smooth(0, 0.35, s) * (1 - sideK) + flick * smooth(0.4, 1, s) ** 2;   // حجم + رفعة قدّام + الأطراف تطير لبرا
            else lift += 0.035 * Math.sin(s * Math.PI) * smooth(-0.3, 0.6, kk);
            pts.push(new THREE.Vector3(u.x * (HR.x + lift), u.y * (HR.y + lift), u.z * (HR.z + lift)));
            if (i === N) break;
            const next = u.clone().addScaledVector(d, len / N / 0.9).normalize();
            // ما ينزل على الوجه: قدّام يوقف فوق الحواجب، والجوانب فوق الأذن
            const phiN = Math.atan2(next.x, next.z), fz = smooth(1.3, 0.5, Math.abs(phiN));
            const clump = Math.sin(Math.round(phi0 / 0.11) * 12.9898) * 0.045;   // أطراف الغرّة مو مسطرة
            const minK = MESSY ? 0.4 / HR.y * fz + (hairline(phiN) - 0.06) / HR.y * (1 - fz)
                : (0.28 - 0.06 * L + clump) / HR.y * fz + (hairline(phiN) - 0.12) / HR.y * (1 - fz);
            if (next.y < minK) next.y = Math.max(next.y, minK);
            u.copy(next.normalize());
        }
        const at = (s, out) => { const f = Math.min(N - 1e-6, s * N), i = Math.floor(f), a = f - i; return out.copy(pts[i]).lerp(pts[i + 1], a); };
        if (!MESSY || isCenter) return at;
        // تنضم لمسار شعرة بنص الخصلة (نفس الطبقة) — الطرف مدبّب
        const kc = Math.max(hairline(cphi * 0.24) / HR.y + 0.02, Math.min(0.97, ck * 0.22));
        const cen = shortFn({ phi0: cphi * 0.24, y0: kc * HR.y, L, rr: 0.5 }, true), c = new THREE.Vector3();
        const pull = 0.55;   // تجمّع خفيف بخصل (ملمس شعر حقيقي، مو سبايك)
        return (s, out) => { at(s, out); cen(s, c); return out.lerp(c, Math.pow(s, 0.9) * pull); };
    };
    // الجذور: موزّعة على الفروة فوق خط الشعر (أكثر عند خط الشعر عشان ما يبان فراغ)
    const roots = [];
    while (roots.length < Q.n) {
        const u = rnd() * 2 - 1, phi0 = (rnd() * 2 - 1) * Math.PI, y0 = u * HR.y;
        const hl = hairline(phi0);
        if (y0 < hl + 0.01) continue;
        const nearEdge = smooth(hl + 0.35, hl + 0.02, y0);
        if (rnd() > 0.55 + 0.45 * nearEdge && rnd() < 0.3) continue;
        // ما فيه شعر بالنص بالضبط قدّام (خط الفرق)
        if (Math.abs(phi0 - PART) < 0.035 && y0 > 0.2 && cut !== 'bangs' && (!SHORT || cut === 'sidepart')) continue;
        if (cut === 'capped' && y0 > 0.33) continue;   // فوق تحت الطاقية
        roots.push({ phi0, y0, L: Math.pow(rnd(), 0.8), rr: rnd(), rl: rnd(), rc: rnd(), rw: rnd(), tone: rnd() });
    }
    // الخيوط الدليلية: أول G شعرات (عشوائية ومتوزعة)، بنقاطها على مسارها
    const G = Q.guides, fns = roots.map(SHORT ? shortFn : strandFn), tmp = new THREE.Vector3();
    const gRest = new Float32Array(G * GSEG * 3);
    // نختار الخيوط متباعدة: كل مرة الأبعد عن اللي قبلها (بالجذر والطرف)
    const key = (i) => { const a = fns[i](0, new THREE.Vector3()), b = fns[i](1, new THREE.Vector3()); return [a.x, a.y, a.z, b.x * 0.6, b.y * 0.6, b.z * 0.6]; };
    const keys = roots.map((_, i) => key(i)), dist = (a, b) => { let s = 0; for (let k = 0; k < 6; k++) s += (a[k] - b[k]) ** 2; return s; };
    const gIdx = [0], best = keys.map((k) => dist(k, keys[0]));
    while (gIdx.length < G) { let m = 0; for (let i = 1; i < best.length; i++) if (best[i] > best[m]) m = i; gIdx.push(m); for (let i = 0; i < best.length; i++) best[i] = Math.min(best[i], dist(keys[i], keys[m])); }
    gIdx.forEach((si, g) => { for (let j = 0; j < GSEG; j++) { fns[si](j / (GSEG - 1), tmp); gRest.set([tmp.x, tmp.y, tmp.z], (g * GSEG + j) * 3); } });
    // كل شعرة: أقرب 3 خيوط (بالشكل كامل) بأوزان
    const S = Q.seg, VPS = (S + 1) * 2, NV = Q.n * VPS;
    const pos = new Float32Array(NV * 3), nxt = new Float32Array(NV * 3), aT = new Float32Array(NV), aSide = new Float32Array(NV), aWid = new Float32Array(NV);
    const aG = new Float32Array(NV * 3), aW = new Float32Array(NV * 3), col = new Float32Array(NV * 3), aR = new Float32Array(NV), uv = new Float32Array(NV * 2);
    const idx = new Uint32Array(Q.n * S * 6);
    const pts = []; for (let j = 0; j <= S + 1; j++) pts.push(new THREE.Vector3());
    let v = 0, ii = 0;
    roots.forEach((r, si) => {
        const kk = keys[si], near = [[1e9, 0], [1e9, 0], [1e9, 0]];
        gIdx.forEach((gi, g) => { const d = dist(kk, keys[gi]); if (d < near[2][0]) { near[2] = [d, g]; near.sort((a, b) => a[0] - b[0]); } });
        let ws = near.map(([d]) => 1 / (d + 1e-3)), wt = ws[0] + ws[1] + ws[2]; ws = ws.map((w) => w / wt);
        for (let j = 0; j <= S + 1; j++) fns[si](Math.min(1, j / S), pts[j]);
        pts[S + 1].copy(pts[S]).multiplyScalar(2).sub(pts[S - 1]);   // بعد الطرف (للاتجاه)
        const w0 = Q.w * (0.7 + 0.6 * r.tone) * (0.85 + 0.3 * r.L) * (cut === 'textured' ? 1.7 : 1), crown = smooth(0.35, 0.85, r.y0 / HR.y);
        const dark = 0.74 + 0.26 * r.L, tone = 0.88 + 0.22 * r.tone;   // الطبقة الجوانية أغمق (ظل بين الشعر)
        const base = v;
        for (let j = 0; j <= S; j++) {
            const t = j / S, rootK = smooth(0, 0.1, t), tip = 1 - smooth(SHORT ? 0.55 : 0.7, 1, t) * 0.85;
            const shadeV = tone * dark * (0.86 + 0.14 * rootK) * (1 - 0.18 * smooth(0.7, 1, t) * (1 - r.L));
            for (let sd = -1; sd <= 1; sd += 2) {
                pos.set([pts[j].x, pts[j].y, pts[j].z], v * 3); nxt.set([pts[j + 1].x, pts[j + 1].y, pts[j + 1].z], v * 3);
                aT[v] = t; aSide[v] = sd; aWid[v] = w0 * tip * (0.9 + 0.1 * rootK) * (1 + 0.5 * crown) * 0.5;   // الجذور عريضة (القمة مليانة)
                aG.set([near[0][1], near[1][1], near[2][1]], v * 3); aW.set(ws, v * 3);
                col.set([shadeV, shadeV, shadeV], v * 3); aR[v] = r.tone; uv.set([sd * 0.5 + 0.5, t], v * 2);
                v++;
            }
            if (j < S) { const a = base + j * 2; idx.set([a, a + 2, a + 1, a + 1, a + 2, a + 3], ii); ii += 6; }
        }
    });
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('aNext', new THREE.BufferAttribute(nxt, 3));
    geo.setAttribute('aT', new THREE.BufferAttribute(aT, 1));
    geo.setAttribute('aSide', new THREE.BufferAttribute(aSide, 1));
    geo.setAttribute('aWid', new THREE.BufferAttribute(aWid, 1));
    geo.setAttribute('aG', new THREE.BufferAttribute(aG, 3));
    geo.setAttribute('aW', new THREE.BufferAttribute(aW, 3));
    geo.setAttribute('aR', new THREE.BufferAttribute(aR, 1));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    geo.setIndex(new THREE.BufferAttribute(idx, 1));
    geo.computeBoundingSphere(); geo.boundingSphere.radius += 0.8;   // الحركة تطلع الشعر عن شكله الأصلي
    // أطوال أجزاء الخيوط
    const gLen = new Float32Array(G * GSEG);
    for (let g = 0; g < G; g++) for (let j = 1; j < GSEG; j++) { const a = (g * GSEG + j) * 3, b = a - 3; gLen[g * GSEG + j] = Math.hypot(gRest[a] - gRest[b], gRest[a + 1] - gRest[b + 1], gRest[a + 2] - gRest[b + 2]); }
    LAYOUT[KEY] = { geo, G, gRest, gLen, S, stiff: SHORT };
    return LAYOUT[KEY];
}

// ---------------------------------------------------------------- المادة (إضاءة three + لمعة Kajiya-Kay)
function strandMat(color, simTex, S) {
    const m = new THREE.MeshStandardMaterial({ color, roughness: 0.62, metalness: 0, vertexColors: true, side: THREE.DoubleSide });
    m.onBeforeCompile = (sh) => {
        sh.uniforms.uSim = { value: simTex };
        sh.vertexShader = sh.vertexShader
            .replace('#include <common>', `#include <common>
                uniform sampler2D uSim; attribute vec3 aNext, aG, aW; attribute float aT, aSide, aWid, aR;
                varying vec3 vHairT; varying float vHairR, vHairTip;
                vec3 simD(float t) {
                    float f = clamp(t, 0.0, 1.0) * ${GSEG - 1}.0; int s0 = int(floor(f)); int s1 = min(s0 + 1, ${GSEG - 1}); float a = f - float(s0);
                    vec3 d = vec3(0.0);
                    for (int k = 0; k < 3; k++) { int g = int(aG[k] + 0.5);
                        d += aW[k] * mix(texelFetch(uSim, ivec2(s0, g), 0).xyz, texelFetch(uSim, ivec2(s1, g), 0).xyz, a); }
                    return d;
                }`)
            .replace('#include <beginnormal_vertex>', `
                vec3 hP = position + simD(aT);
                vec3 hN = aNext + simD(aT + ${(1 / S).toFixed(6)});
                vec3 hT = normalize(hN - hP);
                vec3 camL = (inverse(modelViewMatrix) * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
                vec3 hO = normalize(hP * vec3(1.0, 0.55, 1.0));
                // الشعرة شريط منبسط على سطح الشعر (مثل الشعر الحقيقي)، ومايل شوي للكاميرا عشان ما يختفي من الجنب
                vec3 hS = cross(hT, hO), hC = cross(hT, normalize(camL - hP));
                vec3 hX = normalize(hS * 0.8 + hC * 0.2 * sign(dot(hS, hC) + 1e-4));
                vec3 objectNormal = normalize(hO - hT * dot(hO, hT) + hX * aSide * 0.35);   // الحجم كامل + انحناء الشعرة نفسها
                vHairT = normalize((modelViewMatrix * vec4(hT, 0.0)).xyz); vHairR = aR; vHairTip = aT;`)
            .replace('#include <begin_vertex>', 'vec3 transformed = hP + hX * aWid * aSide;');
        sh.fragmentShader = sh.fragmentShader
            .replace('#include <common>', `#include <common>
                varying vec3 vHairT; varying float vHairR, vHairTip;
                float kkSpec(vec3 T, vec3 H, float e) { float th = dot(T, H); return smoothstep(-1.0, 0.0, th) * pow(sqrt(max(0.0, 1.0 - th * th)), e); }`)
            .replace('#include <opaque_fragment>', `
                {
                    vec3 T = normalize(vHairT), Vd = normalize(vViewPosition), Nn = normal;
                    float sh = (vHairR - 0.5) * 0.24;
                    vec3 T1 = normalize(T + Nn * (sh - 0.06)), T2 = normalize(T + Nn * (sh + 0.12));
                    vec3 hc = diffuseColor.rgb, spec = vec3(0.0);
                    float glint = 0.55 + 0.45 * sin(vHairR * 91.0 + vHairTip * 6.0);   // كل شعرة تلمع شوي غير
                    #if NUM_DIR_LIGHTS > 0
                    for (int i = 0; i < NUM_DIR_LIGHTS; i++) {
                        vec3 L = directionalLights[i].direction, H = normalize(L + Vd);
                        float vis = smoothstep(-0.3, 0.6, dot(Nn, L));
                        spec += directionalLights[i].color * vis * (kkSpec(T1, H, 180.0) * 0.26 + kkSpec(T2, H, 34.0) * glint * 0.45 * (hc + 0.08));
                    }
                    #endif
                    #if NUM_POINT_LIGHTS > 0
                    for (int i = 0; i < NUM_POINT_LIGHTS; i++) {
                        vec3 lv = pointLights[i].position + vViewPosition; float dd = length(lv); vec3 L = lv / dd, H = normalize(L + Vd);
                        float vis = smoothstep(-0.3, 0.6, dot(Nn, L)) * getDistanceAttenuation(dd, pointLights[i].distance, pointLights[i].decay);
                        spec += pointLights[i].color * vis * (kkSpec(T1, H, 180.0) * 0.32 + kkSpec(T2, H, 34.0) * glint * 0.5 * (hc + 0.08));
                    }
                    #endif
                    outgoingLight += spec * (0.35 + 0.65 * vColor.r);
                }
                #include <opaque_fragment>`);
    };
    m.customProgramCacheKey = () => 'agp-strands-' + S;
    return m;
}

// ---------------------------------------------------------------- الفيزياء (خيوط دليلية)
const _m = new THREE.Matrix4(), _mi = new THREE.Matrix4(), _bi = new THREE.Matrix4(), _v = new THREE.Vector3(), _t = new THREE.Vector3(), _sc = new THREE.Vector3();

export function buildStrandHair(head, color, quality, HR, cut) {
    const q = QUALITY[quality] ? quality : 'high';
    const { geo, G, gRest, gLen, S, stiff } = layout(q, HR, CUTS.indexOf(cut) >= 0 ? cut : 'straight');
    const data = new Float32Array(GSEG * G * 4);
    const tex = new THREE.DataTexture(data, GSEG, G, THREE.RGBAFormat, THREE.FloatType); tex.needsUpdate = true;
    const mat = strandMat(color, tex, S);
    mat.addEventListener('dispose', () => tex.dispose());
    const mesh = new THREE.Mesh(geo, mat); mesh.castShadow = false; mesh.receiveShadow = false; mesh.userData.noBake = true; mesh.userData.sharedGeo = true;
    head.add(mesh);

    const N = G * GSEG, P = new Float32Array(N * 3), Pp = new Float32Array(N * 3), TG = new Float32Array(N * 3);
    let lastT = -1, ready = false;
    const bodyOf = () => head.parent && head.parent.parent;   // hc ← head ← body
    const EO = stiff ? 0.01 : 0.07, ER = { x: HR.x + EO, y: HR.y + EO, z: HR.z + EO };   // الشعر القصير لاصق بالرأس

    function reset() { for (let i = 0; i < N; i++) { _v.fromArray(gRest, i * 3).applyMatrix4(_m); _v.toArray(P, i * 3); _v.toArray(Pp, i * 3); } }
    /** T = الوقت بالثواني، m = شدة الحركة (0 = الشعر واقف على تسريحته) */
    function step(T, m) {
        if (!head.parent) return;
        _m.copy(head.matrixWorld); _mi.copy(_m).invert();
        const body = bodyOf(); if (body) _bi.copy(body.matrixWorld).invert();
        const s = _sc.setFromMatrixScale(_m).x || 1;
        let dt = T - lastT; lastT = T;
        if (!ready || dt > 0.3 || dt < 0) { reset(); ready = true; return; }
        if (dt <= 0) return;
        dt = Math.min(dt, 1 / 30);
        const SUB = 2, h = dt / SUB, grav = -38 * s * h * h * (stiff ? 0.25 : 1);
        const wind = m === 0 ? 0 : 0.6 * s * h * h * m;
        for (let i = 0; i < N; i++) { _v.fromArray(gRest, i * 3).applyMatrix4(_m); _v.toArray(TG, i * 3); }
        for (let sub = 0; sub < SUB; sub++) {
            for (let g = 0; g < G; g++) {
                for (let j = 0; j < GSEG; j++) {
                    const i = (g * GSEG + j) * 3;
                    if (j < 2 || m === 0) { P[i] = Pp[i] = TG[i]; P[i + 1] = Pp[i + 1] = TG[i + 1]; P[i + 2] = Pp[i + 2] = TG[i + 2]; continue; }
                    const tt = j / (GSEG - 1);
                    for (let a = 0; a < 3; a++) { const x = P[i + a], vel = (x - Pp[i + a]) * 0.955; Pp[i + a] = x; P[i + a] = x + vel; }
                    P[i + 1] += grav;
                    P[i] += wind * Math.sin(T * 1.3 + g * 0.7) * tt; P[i + 2] += wind * Math.cos(T * 0.9 + g) * tt * 0.6;
                    // ترجع لتسريحتها: الجذر قوي، والطرف حر أكثر
                    const k = stiff ? 0.45 * (1 - tt) + 0.2 : 0.3 * Math.pow(1 - tt, 1.6) + 0.028;   // القصير قاسي (يهتز بس)
                    for (let a = 0; a < 3; a++) P[i + a] += (TG[i + a] - P[i + a]) * k;
                }
                // طول ثابت: كل نقطة على مسافتها من اللي قبلها (follow the leader)، والتصادم
                for (let j = 2; j < GSEG; j++) {
                    const i = (g * GSEG + j) * 3, p = i - 3, L = gLen[g * GSEG + j] * s;
                    let dx = P[i] - P[p], dy = P[i + 1] - P[p + 1], dz = P[i + 2] - P[p + 2]; const d = Math.hypot(dx, dy, dz) || 1, f = L / d;
                    P[i] = P[p] + dx * f; P[i + 1] = P[p + 1] + dy * f; P[i + 2] = P[p + 2] + dz * f;
                    // الرأس (بيضاوي)
                    _v.fromArray(P, i).applyMatrix4(_mi);
                    const e = (_v.x / ER.x) ** 2 + (_v.y / ER.y) ** 2 + (_v.z / ER.z) ** 2;
                    let hit = false;
                    if (e < 1) { _v.multiplyScalar(1 / Math.sqrt(e)); hit = true; }
                    if (hit) { _v.applyMatrix4(_m); _v.toArray(P, i); }
                    // الجسم: الظهر/الصدر (أسطوانة) والكتوف (كرتين)
                    if (body) {
                        _t.fromArray(P, i).applyMatrix4(_bi); let bh = false;
                        if (_t.y > 0.95 && _t.y < 2.25) { const r = Math.hypot(_t.x, _t.z), R = 0.56; if (r < R) { const k2 = R / (r || 1); _t.x *= k2; _t.z *= k2; bh = true; } }
                        for (let sd = -1; sd <= 1; sd += 2) { const ox = _t.x - sd * 0.52, oy = _t.y - 1.98, d2 = Math.hypot(ox, oy, _t.z); if (d2 < 0.34) { const k2 = 0.34 / (d2 || 1); _t.set(sd * 0.52 + ox * k2, 1.98 + oy * k2, _t.z * k2); bh = true; } }
                        if (bh) { _t.applyMatrix4(body.matrixWorld); _t.toArray(P, i); }
                    }
                }
            }
        }
        // للرسم: الإزاحة عن التسريحة بإحداثيات الرأس
        for (let i = 0; i < N; i++) {
            _v.fromArray(P, i * 3).applyMatrix4(_mi);
            data[i * 4] = _v.x - gRest[i * 3]; data[i * 4 + 1] = _v.y - gRest[i * 3 + 1]; data[i * 4 + 2] = _v.z - gRest[i * 3 + 2];
        }
        tex.needsUpdate = true;
    }
    return { mesh, mat, step };
}
