/**
 * سباق الفورمولا — المشهد ثلاثي الأبعاد (عرض فقط، الحسابات كلها في f1-game.js).
 *
 * mountRace(el, { track, trackPoint }) → {
 *   setCars(list)              // مزامنة السيارات حسب id (إنشاء/حذف/تحديث)
 *   update(states)             // كل فريم: [{id, x, z, heading, speed, throttle, fx}]
 *   setCamera(mode, focusId)   // orbit | tv | onboard | heli | trackside | chase | front | side | low
 *   setLights(n)               // أضواء البداية على الجسر (0..5)
 *   setPhase(phase)            // lobby | finish
 *   burst(id, kind)            // مؤثر هدية/تكبيس
 *   stop()
 * }
 *
 * مبني بأشكال إجرائية + CanvasTexture (بدون ملفات موديلات)، Three.js 0.160.0.
 */
import * as T from 'https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.js';

const FONT = '"IBM Plex Sans Arabic", "Cairo", sans-serif';

// ---------- أدوات ----------
function canvasTex(w, h, draw, repeat) {
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    draw(c.getContext('2d'), w, h);
    const t = new T.CanvasTexture(c);
    t.colorSpace = T.SRGBColorSpace;
    t.anisotropy = 4;
    if (repeat) { t.wrapS = t.wrapT = T.RepeatWrapping; }
    return t;
}

/** دمج أشكال بسيطة (بعد تطبيق مصفوفاتها) في شكل واحد لتقليل draw calls. */
function merge(parts) {
    const pos = [], nor = [];
    for (const [g0, m] of parts) {
        const g = (g0.index ? g0.toNonIndexed() : g0.clone());
        g.applyMatrix4(m);
        pos.push(...g.attributes.position.array);
        nor.push(...g.attributes.normal.array);
        g.dispose(); if (g0 !== g) g0.dispose();
    }
    const out = new T.BufferGeometry();
    out.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
    out.setAttribute('normal', new T.Float32BufferAttribute(nor, 3));
    return out;
}
const M = (x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) =>
    new T.Matrix4().compose(new T.Vector3(x, y, z), new T.Quaternion().setFromEuler(new T.Euler(rx, ry, rz)), new T.Vector3(sx, sy, sz));

/** شريط على طول المضمار بين إزاحتين جانبيتين (a,b) — للأسفلت، الكيربات، المناطق الآمنة. */
function ribbon(track, a, b, y, { vScale = 10, filter = null, colorFn = null, hf = null } = {}) {
    const N = track.count, pos = [], uv = [], col = [], idx = [];
    let vi = 0, prev = false;
    for (let i = 0; i <= N; i++) {
        const k = i % N;
        const on = !filter || filter(k);
        if (!on) { prev = false; continue; }
        const h = track.heading[k], lx = Math.cos(h), lz = -Math.sin(h);
        const x = track.x[k], z = track.z[k];
        const yy = y + (hf ? hf(k) : 0);
        pos.push(x + lx * a, yy, z + lz * a, x + lx * b, yy, z + lz * b);
        const v = i * track.step / vScale;
        uv.push(0, v, 1, v);
        if (colorFn) { const c = colorFn(k); col.push(c.r, c.g, c.b, c.r, c.g, c.b); }
        if (prev) { const p = vi - 2; idx.push(p, p + 1, vi, p + 1, vi + 1, vi); }
        vi += 2; prev = true;
    }
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
    if (colorFn) g.setAttribute('color', new T.Float32BufferAttribute(col, 3));
    g.setIndex(idx); g.computeVertexNormals();
    // الاتجاه قد يعكس الوجه — نضمن أن الطبيعي لفوق
    const n = g.attributes.normal; let up = 0; for (let i = 0; i < n.count; i++) up += n.getY(i);
    if (up < 0) { const ix = g.index.array; for (let i = 0; i < ix.length; i += 3) { const t = ix[i]; ix[i] = ix[i + 1]; ix[i + 1] = t; } g.computeVertexNormals(); }
    return g;
}

/** جدار عمودي على إزاحة جانبية ثابتة (حواجز). */
function wall(track, off, h, every = 1, tile = 4, flipU = false, hf = null) {
    const N = track.count, pos = [], uv = [], idx = [];
    let vi = 0;
    for (let i = 0; i <= N; i += every) {
        const k = i % N, hd = track.heading[k], lx = Math.cos(hd), lz = -Math.sin(hd);
        const x = track.x[k] + lx * off, z = track.z[k] + lz * off;
        const y0 = hf ? hf(k) : 0;
        pos.push(x, y0, z, x, y0 + h, z);
        // flipU: الجهة الثانية من المضمار تنقرا كتابتها صح من داخل المضمار (بدل ما تطلع معكوسة)
        const v = (flipU ? -1 : 1) * i * track.step / tile; uv.push(v, 0, v, 1);
        if (i) { const p = vi - 2; idx.push(p, vi, p + 1, p + 1, vi, vi + 1); }
        vi += 2;
    }
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
    g.setIndex(idx); g.computeVertexNormals();
    return g;
}

// شعار المملكة العربية السعودية: نخلة فوق سيفين عربيين متقاطعين (مرسوم بالكود، بدون نصوص)
function drawSaudiEmblem(ctx, cx, cy, s, color) {
  ctx.save(); ctx.translate(cx, cy); ctx.scale(s, s);
  ctx.fillStyle = ctx.strokeStyle = color; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  // سيفان متقاطعان: المقبض تحت على جنب، والنصل المقوّس يطلع للجهة الثانية
  for (const k of [1, -1]) {
    ctx.save(); ctx.scale(k, 1);
    ctx.beginPath();
    ctx.moveTo(-30, 40);                                  // بداية النصل عند الواقي
    ctx.quadraticCurveTo(10, 22, 50, -6);                 // الحافة الخارجية
    ctx.quadraticCurveTo(46, 2, 40, 6);                   // الرأس المعقوف
    ctx.quadraticCurveTo(6, 30, -26, 46);                 // الحافة الداخلية
    ctx.closePath(); ctx.fill();
    ctx.lineWidth = 4.5; ctx.beginPath(); ctx.moveTo(-34, 36); ctx.lineTo(-22, 50); ctx.stroke();   // الواقي
    ctx.lineWidth = 5; ctx.beginPath(); ctx.moveTo(-29, 44); ctx.quadraticCurveTo(-38, 52, -42, 50); ctx.stroke(); // المقبض
    ctx.beginPath(); ctx.arc(-43, 49, 3.2, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }
  // الجذع
  ctx.beginPath(); ctx.moveTo(-4, 30); ctx.quadraticCurveTo(-2.4, 0, -1.8, -26); ctx.lineTo(1.8, -26); ctx.quadraticCurveTo(2.4, 0, 4, 30); ctx.closePath(); ctx.fill();
  // السعف: مروحة متناظرة تنحني أطرافها لتحت
  const leaf = (ang, len, w) => {
    ctx.save(); ctx.translate(0, -28); ctx.rotate(ang);
    ctx.beginPath(); ctx.moveTo(0, -w * 0.4);
    ctx.quadraticCurveTo(len * 0.55, -w * 1.4, len, w * 0.9);
    ctx.quadraticCurveTo(len * 0.5, w * 0.2, 0, w * 0.6); ctx.closePath(); ctx.fill();
    ctx.restore();
  };
  const A = [-0.05, -0.45, -0.9, -1.3];
  for (const a of A) { leaf(a, 32 - Math.abs(a) * 6, 4.5); leaf(Math.PI - a, 32 - Math.abs(a) * 6, -4.5); }
  leaf(-Math.PI / 2, 14, 3);
  ctx.restore();
}

// ---------- لوقو ألعاب أيمن (logo.png) ----------
const AGP_LOGO_URL = new URL('../../logo.png', import.meta.url).href;
let _logo = null; const _logoWait = [];
function withLogo(cb) {
    if (_logo) return cb(_logo);
    _logoWait.push(cb);
    if (_logoWait.length > 1) return;
    const im = new Image();
    im.onload = () => {
        // الشعار (A) = أول كتلة ملوّنة من اليسار: نقصه بحدود البكسلات غير الشفافة
        let mark = null;
        try {
            const c = document.createElement('canvas'); c.width = im.width; c.height = im.height;
            const x = c.getContext('2d'); x.drawImage(im, 0, 0);
            const d = x.getImageData(0, 0, im.width, im.height).data, W = im.width, H = im.height;
            const colHas = cx => { for (let y = 0; y < H; y++) if (d[(y * W + cx) * 4 + 3] > 40) return true; return false; };
            let x0 = 0; while (x0 < W && !colHas(x0)) x0++;
            let x1 = x0; while (x1 < W && colHas(x1)) x1++;
            let y0 = H, y1 = 0;
            for (let y = 0; y < H; y++) for (let cx = x0; cx < x1; cx++) if (d[(y * W + cx) * 4 + 3] > 40) { if (y < y0) y0 = y; if (y > y1) y1 = y; }
            if (x1 - x0 > 10 && y1 - y0 > 10) mark = { sx: x0, sy: y0, sw: x1 - x0, sh: y1 - y0 + 1 };
        } catch (e) { mark = null; }
        _logo = { img: im, mark };
        _logoWait.splice(0).forEach(f => f(_logo));
    };
    im.src = AGP_LOGO_URL;
}

// ---------- سيارة الفورمولا ----------
const SHARED = {};
function sharedCarGeos() {
    if (SHARED.flame) return SHARED;
    // الطول ~5.4م باتجاه +z (المقدمة)
    SHARED.flame = new T.ConeGeometry(0.22, 1.6, 10, 1, true).rotateX(-Math.PI / 2).translate(0, 0, -0.8);
    SHARED.ring = new T.TorusGeometry(1.6, 0.08, 6, 32).rotateX(Math.PI / 2);
    SHARED.dome = new T.SphereGeometry(3.2, 20, 12, 0, Math.PI * 2, 0, Math.PI / 2).scale(0.75, 0.55, 1);
    return SHARED;
}

/** كبسولة الاسم — تظهر فوق اللاعب اللي الكاميرا تتابعه. */
function makeNameTag(car) {
    const c = document.createElement('canvas'); c.width = 512; c.height = 112;
    const tex = new T.CanvasTexture(c); tex.colorSpace = T.SRGBColorSpace;
    const draw = () => {
        const ctx = c.getContext('2d');
        ctx.clearRect(0, 0, 512, 112);
        ctx.fillStyle = 'rgba(12,16,26,.9)'; roundRect(ctx, 6, 6, 500, 84, 42); ctx.fill();
        ctx.lineWidth = 6; ctx.strokeStyle = car.color; ctx.stroke();
        ctx.fillStyle = 'rgba(12,16,26,.9)'; ctx.beginPath(); ctx.moveTo(236, 90); ctx.lineTo(276, 90); ctx.lineTo(256, 110); ctx.closePath(); ctx.fill();
        ctx.direction = 'rtl'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = '#fff';
        let size = 44; ctx.font = `700 ${size}px ${FONT}`;
        while (ctx.measureText(car.name).width > 440 && size > 22) { size -= 2; ctx.font = `700 ${size}px ${FONT}`; }
        ctx.fillText(car.name, 256, 50);
        tex.needsUpdate = true;
    };
    draw();
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(draw);
    const s = new T.Sprite(new T.SpriteMaterial({ map: tex, depthTest: false, transparent: true }));
    s.center.set(0.5, 0); s.renderOrder = 11; s.visible = false;
    return s;
}
function roundRect(ctx, x, y, w, h, r) { ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); }
function luminance(hex) { const c = new T.Color(hex); return 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b; }

/** دمج أشكال بألوان رؤوس (vertex colors) — السيارة كلها بمادة وحدة = draw call واحد. */
function mergeColored(parts) {
    const pos = [], nor = [], col = [];
    for (const [g0, m, c] of parts) {
        const g = g0.index ? g0.toNonIndexed() : g0.clone();
        g.applyMatrix4(m);
        const pa = g.attributes.position.array, na = g.attributes.normal.array;
        for (let k = 0; k < pa.length; k++) { pos.push(pa[k]); nor.push(na[k]); }
        if (typeof c === 'function') { for (let k = 0; k < pa.length; k += 3) { const cc = c(pa[k], pa[k + 1], pa[k + 2]); col.push(cc.r, cc.g, cc.b); } }
        else for (let k = 0; k < pa.length / 3; k++) col.push(c.r, c.g, c.b);
        g.dispose(); g0.dispose();
    }
    const out = new T.BufferGeometry();
    out.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
    out.setAttribute('normal', new T.Float32BufferAttribute(nor, 3));
    out.setAttribute('color', new T.Float32BufferAttribute(col, 3));
    return out;
}

/**
 * «لوفت»: جسم ناعم متصل من مقاطع عرضية على طول z — كل مقطع شكل superellipse
 * {z, w نصف العرض, h نصف الارتفاع, y المركز, x المركز (اختياري), n (2 دائري، أكبر = أقرب للمستطيل)}.
 * فيه نسخدم لهيكل الفورمولا (الأنف/الحوض/غطاء المحرك) والجوانب (sidepods).
 */
function loft(sections, M2 = 18) {
    const pos = [], idx = [];
    sections.forEach(sc => {
        const n = sc.n || 2.4, x0 = sc.x || 0;
        for (let k = 0; k < M2; k++) {
            const t = k / M2 * Math.PI * 2, c = Math.cos(t), si = Math.sin(t);
            pos.push(x0 + Math.sign(c) * Math.pow(Math.abs(c), 2 / n) * sc.w, sc.y + Math.sign(si) * Math.pow(Math.abs(si), 2 / n) * sc.h, sc.z);
        }
    });
    for (let r = 0; r < sections.length - 1; r++) for (let k = 0; k < M2; k++) {
        const a = r * M2 + k, b = r * M2 + (k + 1) % M2, c2 = a + M2, d = b + M2;
        idx.push(a, c2, b, b, c2, d);
    }
    // أغطية الطرفين
    for (const [r, flip] of [[0, true], [sections.length - 1, false]]) {
        const sc = sections[r], ci = pos.length / 3; pos.push(sc.x || 0, sc.y, sc.z);
        for (let k = 0; k < M2; k++) { const a = r * M2 + k, b = r * M2 + (k + 1) % M2; if (flip) idx.push(ci, b, a); else idx.push(ci, a, b); }
    }
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
    return g;
}
/** جناح بمقطع إيروفويل (بروفايل مستدير من قدّام ورفيع من ورا) بعرض span، الوتر chord، السماكة th. */
function airfoil(span, chord, th) {
    const sh = new T.Shape();
    sh.moveTo(chord / 2, 0);
    sh.quadraticCurveTo(chord / 2, th, chord * 0.15, th * 0.9);
    sh.quadraticCurveTo(-chord / 2 + 0.01, th * 0.35, -chord / 2, 0);
    sh.quadraticCurveTo(-chord / 4, -th * 0.15, chord / 2, 0);
    const g = new T.ExtrudeGeometry(sh, { depth: span, bevelEnabled: false, curveSegments: 6 });
    g.translate(0, 0, -span / 2); g.rotateY(Math.PI / 2);   // الوتر على z، العرض على x
    return g;
}

/**
 * سيارة فورمولا بأشكال ناعمة: أنف مدبب، جوانب مدوّرة، غطاء محرك ينحف للخلف،
 * أجنحة بألواح ملوّنة، ونقشة (لون الفريق + خطوط فاتحة + أجزاء كربون).
 * الهيكل كله شكل واحد بألوان رؤوس، والعجلات محورين (كل محور يدور كقطعة وحدة).
 */
function buildCar(car) {
    const G = sharedCarGeos();
    const g = new T.Group();
    const main = new T.Color(car.color);
    const hsl = {}; main.getHSL(hsl);
    const accent = hsl.l > 0.75 ? new T.Color(0x1f2937) : new T.Color().setHSL(hsl.h, Math.min(1, hsl.s * 0.6), Math.min(0.95, hsl.l + 0.38));
    const dark = new T.Color().setHSL(hsl.h, hsl.s * 0.8, Math.max(0.08, hsl.l * 0.55));
    const carbon = new T.Color(0x16171c), white = new T.Color(0xf5f5f7), metal = new T.Color(0x9aa3ad);
    const cyl = (rt, rb, h, seg = 14) => new T.CylinderGeometry(rt, rb, h, seg);
    const box = (w, h, l) => new T.BoxGeometry(w, h, l);
    const X = Math.PI / 2, I = M();
    // النقشة: لون الفريق فوق، كربون تحت خط الوسط، وخط فاتح على ظهر الأنف وغطاء المحرك
    const livery = (x, y, z) => {
        if (y < 0.27) return carbon;
        if (Math.abs(x) < 0.06 && y > 0.5 && (z > 0.9 || z < -0.4)) return accent;
        return main;
    };
    const podLivery = (x, y) => (y < 0.3 ? carbon : (y > 0.52 && Math.abs(x) > 0.3 ? accent : main));
    const S = (z, w, h, y, n, x) => ({ z, w, h, y, n: n || 2.6, x: x || 0 });
    // الهيكل: أنف إبرة ← حوض السائق ← غطاء محرك يرتفع لفتحة الهواء ثم ينحف للخلف
    const chassis = loft([
        S(3.3, 0.035, 0.03, 0.27, 2.2), S(3.0, 0.07, 0.06, 0.29), S(2.4, 0.13, 0.1, 0.33), S(1.8, 0.2, 0.15, 0.38),
        S(1.25, 0.28, 0.2, 0.43), S(0.75, 0.34, 0.24, 0.46, 3), S(0.2, 0.37, 0.27, 0.48, 3), S(-0.3, 0.33, 0.32, 0.52, 2.8),
        S(-0.85, 0.27, 0.32, 0.53), S(-1.45, 0.2, 0.25, 0.48), S(-2.0, 0.12, 0.17, 0.42), S(-2.4, 0.05, 0.09, 0.38, 2.2)
    ], 20);
    // فتحة الهواء فوق راس السائق (روول بار) تنزل وتصير زعنفة القرش
    const airbox = loft([
        S(0.12, 0.05, 0.05, 0.86, 2.2), S(-0.02, 0.13, 0.11, 0.88, 3), S(-0.3, 0.11, 0.13, 0.84, 2.8),
        S(-0.8, 0.07, 0.11, 0.76), S(-1.4, 0.035, 0.08, 0.66, 2.2)
    ], 14);
    // الجوانب (sidepods): فتحة قدّام، تنحف وتدخل للداخل للخلف (شكل قارورة الكولا)، والسفلي محفور
    const pod = sx => loft([
        S(0.62, 0.06, 0.05, 0.42, 3, sx * 0.62), S(0.48, 0.2, 0.15, 0.41, 3.4, sx * 0.64), S(0.1, 0.23, 0.17, 0.4, 3.2, sx * 0.62),
        S(-0.45, 0.2, 0.15, 0.38, 3, sx * 0.56), S(-1.05, 0.14, 0.11, 0.35, 2.8, sx * 0.45), S(-1.6, 0.06, 0.06, 0.31, 2.4, sx * 0.33)
    ], 16);
    const parts = [
        [chassis, I, livery], [airbox, I, livery], [pod(1), I, podLivery], [pod(-1), I, podLivery],
        // فتحة التبريد السوداء قدّام الجوانب
        [box(0.3, 0.2, 0.02), M(0.63, 0.42, 0.63), carbon], [box(0.3, 0.2, 0.02), M(-0.63, 0.42, 0.63), carbon],
        // زعنفة القرش + كاميرا T فوق فتحة الهواء
        [box(0.025, 0.36, 1.25), M(0, 0.86, -1.25, 0.06, 0, 0), main],
        [box(0.12, 0.035, 0.06), M(0, 1.02, 0.02), accent],
        // الأرضية: لوح عريض بحافة مرفوعة + المشتت الخلفي
        [box(1.55, 0.04, 3.3), M(0, 0.07, -0.15), carbon],
        [box(0.04, 0.08, 2.4), M(0.78, 0.1, -0.35), carbon], [box(0.04, 0.08, 2.4), M(-0.78, 0.1, -0.35), carbon],
        [box(1.0, 0.03, 0.5), M(0, 0.16, -1.95, 0.35, 0, 0), carbon],
        // الهالة: حلقة فوق الكوكبيت + العمود الوسطي
        [new T.TorusGeometry(0.36, 0.035, 8, 22, Math.PI), M(0, 0.78, 0.5, -X, 0, 0, 1, 1.25, 1), carbon],
        [cyl(0.03, 0.03, 0.36, 8), M(0, 0.7, 0.93, -0.75, 0, 0), carbon],
        // الجناح الأمامي: ثلاث طبقات (كربون + فلابين بلون الفريق) وألواح جانبية + دعامتين للأنف
        [airfoil(2.1, 0.5, 0.05), M(0, 0.1, 3.05), carbon],
        [airfoil(1.9, 0.3, 0.04), M(0, 0.17, 2.88, -0.25, 0, 0), main],
        [airfoil(1.7, 0.22, 0.035), M(0, 0.24, 2.76, -0.45, 0, 0), accent],
        [box(0.035, 0.26, 0.72), M(1.06, 0.2, 2.98), main], [box(0.035, 0.26, 0.72), M(-1.06, 0.2, 2.98), main],
        [box(0.025, 0.2, 0.18), M(0.12, 0.2, 3.0), carbon], [box(0.025, 0.2, 0.18), M(-0.12, 0.2, 3.0), carbon],
        // الجناح الخلفي: لوحين (الأعلى فلاب DRS) + ألواح جانبية مقوسة بلون الفريق + جناح سفلي (beam) + عمود
        [airfoil(1.7, 0.42, 0.05), M(0, 0.98, -2.42, 0.08, 0, 0), carbon],
        [airfoil(1.7, 0.26, 0.04), M(0, 1.13, -2.55, -0.38, 0, 0), main],
        [box(0.035, 0.68, 0.78), M(0.86, 0.9, -2.45), main], [box(0.035, 0.68, 0.78), M(-0.86, 0.9, -2.45), main],
        [box(0.036, 0.14, 0.78), M(0.86, 1.17, -2.45), accent], [box(0.036, 0.14, 0.78), M(-0.86, 1.17, -2.45), accent],
        [airfoil(1.0, 0.22, 0.03), M(0, 0.5, -2.3), carbon],
        [box(0.05, 0.55, 0.12), M(0, 0.72, -2.38), carbon],
        // أذرع التعليق (كربون): أمامية مائلة لمركز العجلة، وخلفية
        [box(0.76, 0.025, 0.05), M(0.6, 0.38, 1.82, 0, 0.18, 0.05), carbon], [box(0.76, 0.025, 0.05), M(-0.6, 0.38, 1.82, 0, -0.18, -0.05), carbon],
        [box(0.76, 0.025, 0.05), M(0.6, 0.3, 1.66, 0, -0.18, -0.03), carbon], [box(0.76, 0.025, 0.05), M(-0.6, 0.3, 1.66, 0, 0.18, 0.03), carbon],
        [box(0.62, 0.025, 0.05), M(0.68, 0.4, -1.4, 0, 0.1, 0.04), carbon], [box(0.62, 0.025, 0.05), M(-0.68, 0.4, -1.4, 0, -0.1, -0.04), carbon],
        [box(0.62, 0.025, 0.05), M(0.68, 0.3, -1.52, 0, -0.1, -0.03), carbon], [box(0.62, 0.025, 0.05), M(-0.68, 0.3, -1.52, 0, 0.1, 0.03), carbon],
        // المرايا على دعامات
        [box(0.15, 0.07, 0.04), M(0.47, 0.72, 0.95), main], [box(0.15, 0.07, 0.04), M(-0.47, 0.72, 0.95), main],
        [box(0.12, 0.02, 0.02), M(0.39, 0.66, 0.95, 0, 0, 0.5), carbon], [box(0.12, 0.02, 0.02), M(-0.39, 0.66, 0.95, 0, 0, -0.5), carbon]
    ];
    const geo = mergeColored(parts);
    const paint = new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.32, metalness: 0.3 });
    const body = new T.Mesh(geo, paint); body.castShadow = true; g.add(body);
    // العجلات: إطار عريض أسود بخط ملوّن على الجنب + جنط داكن + برامق تبيّن الدوران
    const stripe = new T.Color(0xfacc15), rim = new T.Color(0x2a2d34);
    const axle = (half, r, w) => {
        const ps = [];
        for (const sx of [1, -1]) {
            ps.push([cyl(r, r, w, 24), M(sx * half, 0, 0, 0, 0, X), carbon]);
            ps.push([new T.TorusGeometry(r * 0.8, 0.012, 6, 28), M(sx * (half + w / 2 + 0.001), 0, 0, 0, X, 0), stripe]);
            ps.push([cyl(r * 0.62, r * 0.62, w + 0.012, 20), M(sx * half, 0, 0, 0, 0, X), rim]);
            for (let k = 0; k < 3; k++) ps.push([box(w + 0.03, r * 1.12, 0.05), M(sx * half, 0, 0, k * Math.PI / 3, 0, 0), metal]);
            ps.push([cyl(r * 0.18, r * 0.18, w + 0.04, 10), M(sx * half, 0, 0, 0, 0, X), main]);
        }
        return new T.Mesh(mergeColored(ps), paint);
    };
    const front = axle(0.94, 0.36, 0.36); front.position.set(0, 0.36, 1.75);
    const rear = axle(0.96, 0.38, 0.46); rear.position.set(0, 0.38, -1.45);
    g.add(front, rear);
    const wheels = [front, rear];
    // الخوذة + الزجاج (تنخفي بلقطة داخل السيارة)
    const helmet = new T.Mesh(mergeColored([
        [new T.SphereGeometry(0.21, 16, 12), M(0, 0, 0), accent.clone().lerp(white, 0.3)],
        [box(0.3, 0.08, 0.12), M(0, 0.01, 0.15), carbon]
    ]), paint);
    helmet.position.set(0, 0.8, 0.36); g.add(helmet);
    // لهب التوربو/النيترو + حلقة الدرع/التوقف + ضوء خلفي
    const flameMat = new T.MeshBasicMaterial({ color: 0xff7a1a, transparent: true, opacity: 0.85, blending: T.AdditiveBlending, depthWrite: false, side: T.DoubleSide });
    const flame = new T.Mesh(G.flame, flameMat); flame.position.set(0, 0.55, -2.55); flame.visible = false; g.add(flame);
    const ringMat = new T.MeshBasicMaterial({ color: 0x22c55e, transparent: true, opacity: 0.6, blending: T.AdditiveBlending, depthWrite: false });
    const ring = new T.Mesh(G.ring, ringMat); ring.position.y = 0.08; ring.visible = false; g.add(ring);
    const rain = new T.Mesh(new T.BoxGeometry(0.2, 0.12, 0.05), new T.MeshBasicMaterial({ color: 0xff2020 })); rain.position.set(0, 0.62, -2.62); g.add(rain);
    const dome = new T.Mesh(G.dome, new T.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.18, blending: T.AdditiveBlending, depthWrite: false }));
    dome.visible = false; g.add(dome);
    return { group: g, wheels, flame, flameMat, ring, dome, paint, body, helmet, rain, spin: 0, data: car, ui: { pos: 0, inside: false } };
}

function disposeCar(o) {
    o.paint.dispose(); o.body.geometry.dispose(); o.helmet.geometry.dispose();
    o.wheels.forEach(w => w.geometry.dispose());
    o.flameMat.dispose(); o.ring.material.dispose(); o.dome.material.dispose();
    o.rain.geometry.dispose(); o.rain.material.dispose();
}

// ---------- المشهد ----------
export function mountRace(el, { track, trackPoint, quality = 'balanced', jump: J = null }) {
    const W = () => el.clientWidth || 1, H = () => el.clientHeight || 1;
    const r = new T.WebGLRenderer({ antialias: quality !== 'min', powerPreference: 'high-performance' });
    r.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    r.setSize(W(), H(), false);
    r.outputColorSpace = T.SRGBColorSpace;
    r.toneMapping = T.ACESFilmicToneMapping; r.toneMappingExposure = 1.05;
    r.shadowMap.enabled = true; r.shadowMap.type = T.PCFSoftShadowMap;
    r.domElement.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block';
    el.appendChild(r.domElement);

    const scene = new T.Scene();
    const SKY = 0xcfe7f7;
    scene.background = new T.Color(SKY);
    scene.fog = new T.Fog(SKY, 500, 3400);
    const camera = new T.PerspectiveCamera(55, W() / H(), 0.1, 4600);
    camera.position.set(0, 60, 120);

    scene.add(new T.HemisphereLight(0xeaf6ff, 0x5c8a3a, 1.15));
    const sun = new T.DirectionalLight(0xfff1dc, 2.4);
    sun.position.set(80, 140, 60); sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    Object.assign(sun.shadow.camera, { left: -45, right: 45, top: 45, bottom: -45, near: 10, far: 400 });
    sun.shadow.bias = -0.0005;
    scene.add(sun, sun.target);

    const decor = [];   // أشياء تنخفي بوضع الرسوم الخفيف
    // ---- الأرض (عشب مقصوص بخطوط) ----
    const grassTex = canvasTex(256, 256, (ctx, w, h) => {
        // تفاصيل رمادية (خطوط القص والحبيبات) — اللون نفسه من ألوان التضاريس (vertex colors)
        for (let i = 0; i < 8; i++) { ctx.fillStyle = i % 2 ? '#f2f2f2' : '#ffffff'; ctx.fillRect(0, i * h / 8, w, h / 8); }
        for (let i = 0; i < 1600; i++) { const v = 170 + Math.random() * 70; ctx.fillStyle = `rgba(${v},${v},${v},.35)`; ctx.fillRect(Math.random() * w, Math.random() * h, 2, 2); }
    }, true);


    const half = track.width / 2;
    // ---- القفزة (f1-game.js ← JUMP): ارتفاع الطريق، ومسار طيران السيارة بعد الحافة ----
    // كل شي هنا دالة بالمسافة: كل السيارات تطير بنفس القوس (الأسرع يقطعه أسرع)، والسباق نفسه ما يتأثر.
    const LEN = track.length, sm = t => t * t * (3 - 2 * t), clamp01 = t => Math.max(0, Math.min(1, t));
    const JD = 25, JL = J ? J.land - J.lip : 0, JK = J ? 1.6 * J.h / (J.lip - J.up) : 0, JC = J ? (J.h + JK * JL) / (JL * JL) : 0;
    const wrapD = d => ((d % LEN) + LEN) % LEN;
    function roadH(d) {
        if (!J) return 0;
        const dd = wrapD(d);
        if (dd >= J.up && dd <= J.lip) return J.h * Math.pow((dd - J.up) / (J.lip - J.up), 1.6);
        if (dd > J.lip && dd < J.lip + JD) return J.h * (1 - sm((dd - J.lip) / JD));
        return 0;
    }
    function carH(d) {
        const rh = roadH(d); if (!J) return rh;
        const sj = wrapD(d) - J.lip;
        return sj > 0 && sj < JL ? Math.max(rh, J.h + JK * sj - JC * sj * sj) : rh;
    }
    const hK = k => roadH(k * track.step);
    // ---- منطقة آمنة (حصى/أسفلت فاتح) ----
    const runoff = new T.Mesh(ribbon(track, -half - 9, half + 9, -0.02, { hf: hK }), new T.MeshStandardMaterial({ color: 0xb9ad93, roughness: 1, polygonOffset: true, polygonOffsetFactor: 2, polygonOffsetUnits: 4 }));
    runoff.receiveShadow = true; scene.add(runoff);
    // ---- الأسفلت (خطوط بيضاء على الأطراف) ----
    const asphaltTex = canvasTex(256, 256, (ctx, w, h) => {
        ctx.fillStyle = '#34363b'; ctx.fillRect(0, 0, w, h);
        for (let i = 0; i < 5000; i++) { const v = 40 + Math.random() * 35; ctx.fillStyle = `rgb(${v},${v},${v + 4})`; ctx.fillRect(Math.random() * w, Math.random() * h, 1.5, 1.5); }
        ctx.fillStyle = 'rgba(0,0,0,.12)'; ctx.fillRect(w * 0.26, 0, w * 0.12, h); ctx.fillRect(w * 0.62, 0, w * 0.12, h); // خط السباق الداكن
        ctx.fillStyle = '#f2f2f2'; ctx.fillRect(4, 0, 5, h); ctx.fillRect(w - 9, 0, 5, h);
        ctx.fillStyle = 'rgba(245,245,245,.9)'; ctx.fillRect(w / 2 - 3, h * 0.05, 6, h * 0.4); // الخط المتقطع بالنص
    }, true);
    const asphalt = new T.Mesh(ribbon(track, -half, half, 0.02, { vScale: 14, hf: hK }), new T.MeshStandardMaterial({ map: asphaltTex, roughness: 0.85 }));
    asphalt.receiveShadow = true; scene.add(asphalt);
    // ---- الكيربات (أحمر/أبيض بالمنعطفات) ----
    const RED = new T.Color(0x7c3aed), WHITE = new T.Color(0xf4f4f4);   // كيربات بهوية ألعاب أيمن (بنفسجي/أبيض)
    const isCorner = k => Math.abs(track.curvature[k]) > 0.006 || Math.abs(track.curvature[(k + 8) % track.count]) > 0.006 || Math.abs(track.curvature[(k - 8 + track.count) % track.count]) > 0.006;
    const kerbCol = k => (Math.floor(k * track.step / 3) % 2 ? RED : WHITE);
    const kerbMat = new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.7 });
    const kerbL = new T.Mesh(ribbon(track, half - 0.2, half + 1.6, 0.05, { filter: isCorner, colorFn: kerbCol, hf: hK }), kerbMat);
    const kerbR = new T.Mesh(ribbon(track, -half - 1.6, -half + 0.2, 0.05, { filter: isCorner, colorFn: kerbCol, hf: hK }), kerbMat);
    kerbL.receiveShadow = kerbR.receiveShadow = true; scene.add(kerbL, kerbR);
    // ---- الحواجز (تيك برو أزرق/أبيض + إعلانات) ----
    // لوحات الحواجز (كل 12م ثلاث لوحات): أخضر سعودي بالشعار · أبيض «ألعاب أيمن» · أحمر «AYMN GAMES»
    const barrierTex = canvasTex(1536, 160, (ctx, w, h) => {
        const P = w / 3;
        const txt = (t, x, y, size, col) => { ctx.fillStyle = col; ctx.font = `800 ${size}px ${FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.direction = 'rtl'; ctx.fillText(t, x, y); };
        // 1) السعودية
        ctx.fillStyle = '#006c35'; ctx.fillRect(0, 0, P, h);
        drawSaudiEmblem(ctx, 92, 74, 1.12, '#ffffff');
        txt('السعودية', P * 0.62, h * 0.47, 64, '#ffffff');
        // 2) ألعاب أيمن
        ctx.fillStyle = '#f7f7f5'; ctx.fillRect(P, 0, P, h);
        drawSaudiEmblem(ctx, P + 80, 74, 0.95, '#006c35');
        txt('ألعاب أيمن', P + P * 0.6, h * 0.47, 60, '#7c3aed');
        // 3) AYMN GAMES
        const pg = ctx.createLinearGradient(P * 2, 0, P * 3, 0); pg.addColorStop(0, '#6d28d9'); pg.addColorStop(1, '#a855f7');
        ctx.fillStyle = pg; ctx.fillRect(P * 2, 0, P, h);
        txt('AYMN GAMES', P * 2.5, h * 0.47, 58, '#ffffff');
        // شريط أخضر تحت كل اللوحات + فواصل
        ctx.fillStyle = '#006c35'; ctx.fillRect(0, h - 14, w, 14);
        ctx.fillStyle = 'rgba(0,0,0,.35)'; ctx.fillRect(P - 2, 0, 4, h); ctx.fillRect(P * 2 - 2, 0, 4, h); ctx.fillRect(w - 4, 0, 4, h);
    }, true);
    const barrierMat = new T.MeshStandardMaterial({ map: barrierTex, roughness: 0.6, side: T.DoubleSide });
    scene.add(new T.Mesh(wall(track, half + 9, 1.25, 2, 12, false, hK), barrierMat), new T.Mesh(wall(track, -half - 9, 1.25, 2, 12, true, hK), barrierMat));
    // سياج فوق الحاجز
    const fenceTex = canvasTex(64, 64, (ctx, w, h) => {
        ctx.clearRect(0, 0, w, h); ctx.strokeStyle = 'rgba(200,205,210,.75)'; ctx.lineWidth = 2;
        for (let i = -w; i < w * 2; i += 12) { ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i + h, h); ctx.moveTo(i + h, 0); ctx.lineTo(i, h); ctx.stroke(); }
    }, true);
    const fenceMat = new T.MeshBasicMaterial({ map: fenceTex, transparent: true, side: T.DoubleSide, depthWrite: false, alphaTest: 0.05 });
    const fence = new T.Mesh(wall(track, half + 9.3, 2.8, 2, 4, false, hK), fenceMat); fence.position.y = 1.25;
    scene.add(fence); decor.push(fence);

    // ---- منصة القفزة: جدران خرسانية على الجنبين بشريط مضيء، وقوس «القفزة الكبرى» فوق الحافة، وأسهم تحذير ----
    if (J) {
        const k0 = Math.floor(J.up / track.step), k1 = Math.ceil((J.lip + JD) / track.step);
        const skirtTex = canvasTex(256, 64, (ctx, w, h) => {
            ctx.fillStyle = '#9a9aa2'; ctx.fillRect(0, 0, w, h);
            for (let i = 0; i < 900; i++) { const v = 130 + Math.random() * 40; ctx.fillStyle = `rgba(${v},${v},${v + 6},.5)`; ctx.fillRect(Math.random() * w, Math.random() * h, 2, 2); }
            ctx.fillStyle = 'rgba(0,0,0,.25)'; for (let x = 0; x < w; x += 64) ctx.fillRect(x, 0, 2, h);
        }, true);
        const skirt = side => {
            const pos = [], uv = [], idx = []; let vi = 0;
            for (let k = k0; k <= k1; k++) {
                const kk = k % track.count, hd = track.heading[kk], lx = Math.cos(hd), lz = -Math.sin(hd), o = side * (half + 9);
                const x = track.x[kk] + lx * o, z = track.z[kk] + lz * o, y = hK(kk);
                pos.push(x, -0.1, z, x, y, z); uv.push(k * track.step / 8, 0, k * track.step / 8, Math.max(0.05, y / 2));
                if (vi) { const p = vi - 2; idx.push(p, vi, p + 1, p + 1, vi, vi + 1); }
                vi += 2;
            }
            const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
            return g;
        };
        const skirtMat = new T.MeshStandardMaterial({ map: skirtTex, roughness: 0.95, side: T.DoubleSide });
        [1, -1].forEach(sd => { const m = new T.Mesh(skirt(sd), skirtMat); m.castShadow = m.receiveShadow = true; scene.add(m); });
        // شريط بنفسجي مضيء على طرف المنصة
        const glow = new T.MeshBasicMaterial({ color: 0xa855f7 });
        [1, -1].forEach(sd => scene.add(new T.Mesh(ribbon(track, sd * (half + 8.6), sd * (half + 9), 0.03, { filter: k => k >= k0 && k <= k1 && hK(k) > 0.15, hf: hK }), glow)));
        // القوس فوق الحافة
        const lp = trackPoint(J.lip - 2, 0), arch = new T.Group();
        const archMat = new T.MeshStandardMaterial({ color: 0x1b1530, roughness: 0.4, metalness: 0.7 });
        const top = J.h + 9.5;
        arch.add(new T.Mesh(merge([
            [new T.BoxGeometry(1.2, top, 1.2), M(half + 10.5, top / 2, 0)],
            [new T.BoxGeometry(1.2, top, 1.2), M(-half - 10.5, top / 2, 0)],
            [new T.BoxGeometry(track.width + 22, 2.4, 1.2), M(0, top - 1.2, 0)]
        ]), archMat));
        const archTex = canvasTex(1024, 112, (ctx, w, h) => {
            const bg = ctx.createLinearGradient(0, 0, w, 0); bg.addColorStop(0, '#2e1065'); bg.addColorStop(0.5, '#7c3aed'); bg.addColorStop(1, '#2e1065');
            ctx.fillStyle = bg; ctx.fillRect(0, 0, w, h);
            ctx.fillStyle = '#facc15'; for (let x = -40; x < w; x += 56) { ctx.beginPath(); ctx.moveTo(x, h); ctx.lineTo(x + 28, h); ctx.lineTo(x + 52, h - 14); ctx.lineTo(x + 24, h - 14); ctx.fill(); }
            ctx.fillStyle = '#fff'; ctx.font = `800 64px ${FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.direction = 'rtl';
            ctx.fillText('القفزة الكبرى', w / 2, h * 0.42);
        });
        [0.62, -0.62].forEach((zz, i) => { const b = new T.Mesh(new T.PlaneGeometry(track.width + 22, 2.4), new T.MeshBasicMaterial({ map: archTex })); b.position.set(0, top - 1.2, zz); if (i) b.rotation.y = Math.PI; arch.add(b); });
        // الأعمدة واقفة على الأرض جنب المنصة، والعارضة فوق الحافة
        arch.position.set(lp.x, 0, lp.z); arch.rotation.y = lp.heading + Math.PI;
        scene.add(arch);
        // أسهم صفراء على الطلعة
        const chev = canvasTex(128, 128, (ctx, w, h) => { ctx.fillStyle = '#111'; ctx.fillRect(0, 0, w, h); ctx.fillStyle = '#facc15'; for (let i = 0; i < 2; i++) { ctx.beginPath(); ctx.moveTo(18 + i * 50, 20); ctx.lineTo(52 + i * 50, 64); ctx.lineTo(18 + i * 50, 108); ctx.lineTo(36 + i * 50, 108); ctx.lineTo(70 + i * 50, 64); ctx.lineTo(36 + i * 50, 20); ctx.fill(); } });
        const chevMat = new T.MeshBasicMaterial({ map: chev, side: T.DoubleSide });
        for (let d = J.up - 40; d < J.up + 30; d += 14) [1, -1].forEach(sd => {
            const p = trackPoint(d, sd * (half + 8.2)), m = new T.Mesh(new T.PlaneGeometry(1.6, 1.6), chevMat);
            m.position.set(p.x, roadH(d) + 1.4, p.z); m.rotation.y = p.heading + sd * Math.PI / 2; scene.add(m);
        });
    }

    // ---- خط البداية (رقعة شطرنج) + علامات الشبكة ----
    const p0 = trackPoint(0, 0);
    const checker = canvasTex(256, 32, (ctx, w, h) => { for (let x = 0; x < 16; x++) for (let y = 0; y < 2; y++) { ctx.fillStyle = (x + y) % 2 ? '#111' : '#fafafa'; ctx.fillRect(x * 16, y * 16, 16, 16); } });
    const startLine = new T.Mesh(new T.PlaneGeometry(track.width, 1.6), new T.MeshStandardMaterial({ map: checker, roughness: 0.6 }));
    startLine.rotation.set(-Math.PI / 2, 0, p0.heading + Math.PI / 2); startLine.rotation.order = 'YXZ';
    startLine.rotation.set(-Math.PI / 2, p0.heading, 0, 'YXZ');
    startLine.position.set(p0.x, 0.035, p0.z); startLine.receiveShadow = true; scene.add(startLine);
    const gridParts = [];
    for (let i = 0; i < 50; i++) {
        // نفس gridSlot بـf1-game.js: ثلاث سيارات بكل صف، كل صف متدرّج
        const row = Math.floor(i / 3), col = i % 3, d = -14 - row * 8.5 - col * 1.6 + 3.2, lane = [4.2, 0, -4.2][col], p = trackPoint(d, lane);
        gridParts.push([new T.BoxGeometry(2.6, 0.01, 0.25), M(p.x, 0.04, p.z, 0, p.heading, 0)]);
        const pl = trackPoint(d - 0.8, lane + 1.2), pr = trackPoint(d - 0.8, lane - 1.2);
        gridParts.push([new T.BoxGeometry(0.2, 0.01, 1.6), M(pl.x, 0.04, pl.z, 0, p.heading, 0)]);
        gridParts.push([new T.BoxGeometry(0.2, 0.01, 1.6), M(pr.x, 0.04, pr.z, 0, p.heading, 0)]);
    }
    scene.add(new T.Mesh(merge(gridParts), new T.MeshBasicMaterial({ color: 0xf2f2f2 })));

    // ---- جسر أضواء البداية ----
    const gantry = new T.Group();
    const steel = new T.MeshStandardMaterial({ color: 0x23252b, roughness: 0.5, metalness: 0.6 });
    gantry.add(new T.Mesh(merge([
        [new T.BoxGeometry(0.5, 7.5, 0.5), M(half + 1.5, 3.75, 0)],
        [new T.BoxGeometry(0.5, 7.5, 0.5), M(-half - 1.5, 3.75, 0)],
        [new T.BoxGeometry(track.width + 4, 1.4, 0.7), M(0, 7.2, 0)]
    ]), steel));
    // لافتة جسر البداية: لوقو ألعاب أيمن على خلفية داكنة بخطوط بنفسجية (بدون كتابة)
    const bannerCv = document.createElement('canvas'); bannerCv.width = 1024; bannerCv.height = 96;
    const banner = new T.CanvasTexture(bannerCv); banner.colorSpace = T.SRGBColorSpace;
    const drawBanner = (L) => {
        const ctx = bannerCv.getContext('2d'), w = 1024, h = 96;
        const bg = ctx.createLinearGradient(0, 0, w, 0); bg.addColorStop(0, '#120a24'); bg.addColorStop(0.5, '#2e1065'); bg.addColorStop(1, '#120a24');
        ctx.fillStyle = bg; ctx.fillRect(0, 0, w, h);
        ctx.fillStyle = '#a855f7'; ctx.fillRect(0, 0, w, 4); ctx.fillRect(0, h - 4, w, 4);
        if (L) { const k = Math.min(380 / L.img.width, 120 / L.img.height); ctx.drawImage(L.img, w / 2 - L.img.width * k / 2, h / 2 - L.img.height * k / 2, L.img.width * k, L.img.height * k); }
        banner.needsUpdate = true;
    };
    drawBanner(null); withLogo(drawBanner);
    const bannerMesh = new T.Mesh(new T.PlaneGeometry(track.width + 4, 1.3), new T.MeshBasicMaterial({ map: banner }));
    bannerMesh.position.set(0, 7.2, -0.36); bannerMesh.rotation.y = Math.PI; gantry.add(bannerMesh);
    const lightPods = [];
    const podOff = new T.MeshStandardMaterial({ color: 0x220404, emissive: 0x000000, roughness: 0.4 });
    for (let i = 0; i < 5; i++) {
        const m = new T.Mesh(new T.CircleGeometry(0.34, 16), podOff.clone());
        m.position.set((i - 2) * 1.0, 5.9, -0.36); m.rotation.y = Math.PI;
        const housing = new T.Mesh(new T.BoxGeometry(0.85, 1.0, 0.4), steel); housing.position.set((i - 2) * 1.0, 5.95, -0.1);
        gantry.add(housing, m); lightPods.push(m);
    }
    gantry.position.set(p0.x, 0, p0.z); gantry.rotation.y = p0.heading;
    scene.add(gantry);

    // ---- المدرجات (على الخط المستقيم الرئيسي) ----
    const crowdTex = canvasTex(512, 128, (ctx, w, h) => {
        ctx.fillStyle = '#2b2f3a'; ctx.fillRect(0, 0, w, h);
        const cols = ['#e10600', '#ffffff', '#ffd400', '#1e5bc6', '#00d2be', '#ff8700', '#2dd4bf', '#f472b6', '#16a34a'];
        for (let row = 0; row < 8; row++) for (let i = 0; i < 64; i++) {
            ctx.fillStyle = cols[Math.floor(Math.random() * cols.length)];
            ctx.beginPath(); ctx.arc(i * 8 + 4 + (row % 2) * 4, row * 16 + 8, 3.2, 0, Math.PI * 2); ctx.fill();
        }
    }, true);
    const standMat = new T.MeshStandardMaterial({ map: crowdTex, roughness: 0.9 });
    const concrete = new T.MeshStandardMaterial({ color: 0xc9c9cf, roughness: 0.9 });
    const roofMat = new T.MeshStandardMaterial({ color: 0x7c3aed, roughness: 0.5, metalness: 0.3 });
    [-200, -120, -40, 40, 120].forEach((d, i) => {
        const p = trackPoint(d, -half - 24);
        const g = new T.Group();
        for (let s = 0; s < 5; s++) {
            const step = new T.Mesh(new T.BoxGeometry(60, 1.6, 3), s % 2 ? concrete : standMat);
            step.position.set(0, 0.8 + s * 1.6, -s * 3); step.receiveShadow = true;
            g.add(step);
        }
        const roof = new T.Mesh(new T.BoxGeometry(62, 0.4, 18), roofMat); roof.position.set(0, 11.5, -6); roof.castShadow = true;
        const col = new T.Mesh(merge([[new T.BoxGeometry(0.6, 11.5, 0.6), M(-29, 5.75, -14)], [new T.BoxGeometry(0.6, 11.5, 0.6), M(29, 5.75, -14)]]), concrete);
        g.add(roof, col);
        g.position.set(p.x, 0, p.z); g.rotation.y = p.heading - Math.PI / 2;
        scene.add(g);
    });
    // ---- مبنى الصيانة (الجهة الثانية من المستقيم) ----
    {
        const p = trackPoint(40, half + 26);
        const pit = new T.Group();
        const pitTex = canvasTex(1024, 128, (ctx, w, h) => {
            ctx.fillStyle = '#f2f2f4'; ctx.fillRect(0, 0, w, h);
            for (let i = 0; i < 12; i++) { ctx.fillStyle = '#1b1d22'; ctx.fillRect(i * w / 12 + 8, 40, w / 12 - 16, h - 40); }
            ctx.fillStyle = '#7c3aed'; ctx.fillRect(0, 0, w, 30);
        });
        const bldg = new T.Mesh(new T.BoxGeometry(220, 12, 16), [concrete, concrete, concrete, concrete, new T.MeshStandardMaterial({ map: pitTex }), concrete]);
        bldg.position.y = 6; bldg.castShadow = true; bldg.receiveShadow = true;
        const tower = new T.Mesh(new T.CylinderGeometry(4, 5, 30, 8), concrete); tower.position.set(70, 15, 4);
        const towerTop = new T.Mesh(new T.CylinderGeometry(7, 5, 5, 8), roofMat); towerTop.position.set(70, 32, 4);
        pit.add(bldg, tower, towerTop);
        pit.position.set(p.x, 0, p.z); pit.rotation.y = p.heading - Math.PI / 2 + Math.PI;
        scene.add(pit);
    }
    // ---- النهر (شريط متعرّج جنوب الحلبة) ----
    const riverZ = x => 175 + Math.sin(x / 260) * 45 + Math.sin(x / 97) * 12;
    {
        const pos = [], idx = [], W2 = 22;
        for (let i = 0, x = -1800; x <= 1800; x += 20, i++) {
            const z = riverZ(x), dz = (riverZ(x + 1) - z), n = Math.hypot(1, dz), nx = -dz / n, nz = 1 / n;
            pos.push(x - nx * W2, 0.02, z - nz * W2, x + nx * W2, 0.02, z + nz * W2);
            if (i) { const p = (i - 1) * 2; idx.push(p, p + 1, p + 2, p + 1, p + 3, p + 2); }
        }
        const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
        const water = new T.Mesh(g, new T.MeshStandardMaterial({ color: 0x3aa8e8, roughness: 0.25, metalness: 0.1, emissive: 0x0b4a7a, emissiveIntensity: 0.35, side: T.DoubleSide }));
        scene.add(water);
    }
    // ---- التضاريس: أرض بارتفاعات (مسطحة جنب المضمار، تلال ووديان أبعد، وسلاسل جبال بقمم ثلجية بالأفق) ----
    // الألوان من الارتفاع والميلان: عشب مقصوص قرب المضمار، عشب ومراعي، غابات، صخر، ثلج، ورمل على ضفاف النهر.
    const hash2 = (x, y) => { const v = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return v - Math.floor(v); };
    const vnoise = (x, y) => {
        const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi, u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
        const a = hash2(xi, yi), b = hash2(xi + 1, yi), c = hash2(xi, yi + 1), d = hash2(xi + 1, yi + 1);
        return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
    };
    const fbm = (x, y, o = 5) => { let t = 0, a = 0.5, f = 1; for (let i = 0; i < o; i++) { t += a * vnoise(x * f, y * f); f *= 2.03; a *= 0.5; } return t; };
    const ridge = (x, y) => { let t = 0, a = 0.5, f = 1; for (let i = 0; i < 5; i++) { t += a * (1 - Math.abs(vnoise(x * f, y * f) * 2 - 1)) ** 2; f *= 2.1; a *= 0.5; } return t; };
    const TC = -260;   // مركز الحلبة تقريباً (z)
    // مسافة كل نقطة عن المضمار (شبكة خشنة كل 25 متر، تُقرأ بالاستيفاء)
    const DG = 25, DX0 = -1600, DZ0 = TC - 1600, DN = Math.ceil(3200 / DG) + 1, distGrid = new Float32Array(DN * DN);
    for (let gi = 0; gi < DN; gi++) for (let gj = 0; gj < DN; gj++) {
        const x = DX0 + gi * DG, z = DZ0 + gj * DG; let best = Infinity;
        for (let k = 0; k < track.count; k += 4) { const dx = track.x[k] - x, dz = track.z[k] - z, q = dx * dx + dz * dz; if (q < best) best = q; }
        distGrid[gi * DN + gj] = Math.sqrt(best);
    }
    function trackDist(x, z) {
        const fx = (x - DX0) / DG, fz = (z - DZ0) / DG;
        if (fx < 0 || fz < 0 || fx >= DN - 1 || fz >= DN - 1) return 2000;
        const i0 = Math.floor(fx), j0 = Math.floor(fz), u = fx - i0, v = fz - j0, A = distGrid[i0 * DN + j0], B = distGrid[(i0 + 1) * DN + j0], C = distGrid[i0 * DN + j0 + 1], D = distGrid[(i0 + 1) * DN + j0 + 1];
        return A + (B - A) * u + (C - A) * v + (A - B - C + D) * u * v;
    }
    const riverD = (x, z) => Math.abs(z - riverZ(x));
    // ---- معالم سعودية (مستوحاة، مو نسخ دقيقة): مواقعها، والأرض تنبسط تحتها ----
    //  برج المملكة شرق المستقيم الرئيسي (يطلع قدام السيارات باللقطات على المستقيم) مع أبراج حوله،
    //  جرف طويق بالأفق الشمالي (مكان الجبال الثلجية بهالجهة)، صخور العلا (جبل الفيل) غرب الحلبة،
    //  ومحطة مترو المركز المالي (KAFD) جنوب المدرجات مع قطار على جسر.
    const LM = { kingdom: [1180, -40], alula: [-780, -330], kafd: [-40, 390] }, VIA_Z = 390;
    const ZONES = [[1180, -40, 330, 260], [-780, -330, 190, 160], [-40, 390, 150, 140]];   // x, z, نصف القطر، عرض الانحدار
    function flatF(x, z) {
        let f = 0;
        for (const [zx, zz, R, E] of ZONES) f = Math.max(f, 1 - sm(clamp01((Math.hypot(x - zx, z - zz) - R) / E)));
        // ممر جسر المترو، وأطرافه تنحدر بهدوء (بدون قص بالجبال)
        f = Math.max(f, (1 - sm(clamp01((Math.abs(z - VIA_Z) - 45) / 90))) * (1 - sm(clamp01((-900 - x) / 260))) * (1 - sm(clamp01((x - 760) / 260))));
        return f;
    }
    // جرف طويق: خط الحافة بالشمال، والجبال العادية تختفي بهالقطاع
    const cliffZ = x => TC - 1250 + Math.sin(x / 500) * 90 + Math.sin(x / 170) * 25;
    const northF = (x, z) => { const rr = Math.hypot(x, z - TC) || 1; return sm(clamp01((-(z - TC) / rr - 0.45) / 0.25)); };
    function terrainH(x, z) {
        const rr = Math.hypot(x, z - TC);
        let h = (fbm(x / 380, z / 380) - 0.3) * 75 + (fbm(x / 120 + 7, z / 120 - 3, 3) - 0.5) * 14;
        h = Math.max(h, 0) * sm(clamp01((trackDist(x, z) - 55) / 240)) * sm(clamp01((riverD(x, z) - 32) / 110));
        // الجبال البعيدة — والنهر يشق بينها وادي منحدر (بدل جرف قائم على ضفته)
        h += sm(clamp01((rr - 950) / 900)) * (90 + ridge(x / 520, z / 520) * 520) * (1 - northF(x, z)) * sm(clamp01((riverD(x, z) - 30) / 220));
        h *= 1 - flatF(x, z);
        if (riverD(x, z) < 26) h = -1.4;
        return h;
    }
    {
        const SZ = 5600, SEG = 224, step = SZ / SEG, cnt = SEG + 1;
        const pos = new Float32Array(cnt * cnt * 3), col = new Float32Array(cnt * cnt * 3), uv = new Float32Array(cnt * cnt * 2), idx = [];
        const H = new Float32Array(cnt * cnt);
        for (let i = 0; i < cnt; i++) for (let j = 0; j < cnt; j++) H[i * cnt + j] = terrainH(-SZ / 2 + i * step, TC - SZ / 2 + j * step);
        const mown = new T.Color(0x5fbf45), grass = new T.Color(0x6cae45), dry = new T.Color(0xa3b25a), forest = new T.Color(0x3d7a36),
            rock = new T.Color(0x857d73), rockD = new T.Color(0x5f5a55), snow = new T.Color(0xf4f8fb), sand = new T.Color(0xd9c99b), desert = new T.Color(0xdba872), paved = new T.Color(0xc4bcae), haze = new T.Color(0xb7cde0), c = new T.Color();
        for (let i = 0; i < cnt; i++) for (let j = 0; j < cnt; j++) {
            const n = i * cnt + j, x = -SZ / 2 + i * step, z = TC - SZ / 2 + j * step, h = H[n];
            pos[n * 3] = x; pos[n * 3 + 1] = h - 0.06; pos[n * 3 + 2] = z;
            uv[n * 2] = x / 48; uv[n * 2 + 1] = z / 48;
            const sx = (H[Math.min(cnt - 1, i + 1) * cnt + j] - H[Math.max(0, i - 1) * cnt + j]) / (2 * step), sz = (H[i * cnt + Math.min(cnt - 1, j + 1)] - H[i * cnt + Math.max(0, j - 1)]) / (2 * step);
            const slope = Math.hypot(sx, sz), td = trackDist(x, z), rd = riverD(x, z);
            c.copy(grass).lerp(dry, sm(clamp01((fbm(x / 160, z / 160, 3) - 0.45) * 4)));
            c.lerp(mown, 1 - sm(clamp01((td - 40) / 60)));
            c.lerp(forest, sm(clamp01((h - 25) / 60)) * 0.85);
            c.lerp(Math.random() < 0.5 ? rock : rockD, sm(clamp01((slope - 0.45) / 0.35)) + sm(clamp01((h - 230) / 120)) * 0.7);
            c.lerp(snow, sm(clamp01((h - 330 + fbm(x / 90, z / 90, 3) * 60) / 50)) * (1 - sm(clamp01((slope - 1.1) / 0.5)) * 0.5));
            c.lerp(sand, 1 - sm(clamp01((rd - 26) / 16)));
            c.lerp(desert, 1 - sm(clamp01((Math.hypot(x - LM.alula[0], z - LM.alula[1]) - 150) / 140)));   // رمل العلا
            c.lerp(paved, (1 - sm(clamp01((Math.hypot(x - LM.kingdom[0], z - LM.kingdom[1]) - 240) / 80))) * 0.9);   // أرض المدينة
            c.lerp(paved, (1 - sm(clamp01((Math.hypot(x - LM.kafd[0], z - LM.kafd[1]) - 95) / 40))) * 0.85);
            c.lerp(haze, sm(clamp01((Math.hypot(x, z - TC) - 1000) / 1600)) * 0.3);   // ضباب جوي على البعيد
            col[n * 3] = c.r; col[n * 3 + 1] = c.g; col[n * 3 + 2] = c.b;
            if (i && j) { const a = (i - 1) * cnt + (j - 1), b = i * cnt + (j - 1), d = (i - 1) * cnt + j; idx.push(a, d, b, b, d, n); }
        }
        const g = new T.BufferGeometry();
        g.setAttribute('position', new T.BufferAttribute(pos, 3)); g.setAttribute('color', new T.BufferAttribute(col, 3)); g.setAttribute('uv', new T.BufferAttribute(uv, 2));
        g.setIndex(idx); g.computeVertexNormals();
        const n0 = g.attributes.normal; let up = 0; for (let q = 0; q < n0.count; q += 97) up += n0.getY(q);
        if (up < 0) { const ix = g.index.array; for (let q = 0; q < ix.length; q += 3) { const t = ix[q]; ix[q] = ix[q + 1]; ix[q + 1] = t; } g.computeVertexNormals(); }
        const terrain = new T.Mesh(g, new T.MeshStandardMaterial({ map: grassTex, vertexColors: true, roughness: 1, polygonOffset: true, polygonOffsetFactor: 4, polygonOffsetUnits: 8 }));
        terrain.receiveShadow = true; scene.add(terrain);
    }
    // ---- السماء: قبة متدرّجة (أزرق غامق فوق، فاتح دافي عند الأفق وجهة الشمس) + هالة الشمس + غيوم ----
    const sunDir = new T.Vector3(80, 140, 60).normalize();
    let tickFlags = () => {};
    const skyDome = (() => {
        const g = new T.SphereGeometry(4200, 48, 24), p = g.attributes.position, col = [], c = new T.Color(), v = new T.Vector3();
        const zen = new T.Color(0x2a6fd6), mid = new T.Color(0x7fbcf2), hor = new T.Color(0xd9ecfa), warm = new T.Color(0xfff1d6);
        for (let i = 0; i < p.count; i++) {
            v.fromBufferAttribute(p, i).normalize();
            const e = Math.max(0, v.y);
            c.copy(hor).lerp(mid, sm(clamp01(e / 0.25))).lerp(zen, sm(clamp01((e - 0.2) / 0.7)));
            c.lerp(warm, Math.pow(Math.max(0, v.dot(sunDir)), 6) * 0.7);
            if (v.y < 0) c.copy(hor);
            col.push(c.r, c.g, c.b);
        }
        g.setAttribute('color', new T.Float32BufferAttribute(col, 3));
        const m = new T.Mesh(g, new T.MeshBasicMaterial({ vertexColors: true, side: T.BackSide, fog: false, depthWrite: false }));
        m.renderOrder = -10; scene.add(m); return m;
    })();
    const glowTex = canvasTex(128, 128, (ctx, w, h) => {
        const g = ctx.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
        g.addColorStop(0, 'rgba(255,255,245,1)'); g.addColorStop(0.12, 'rgba(255,248,220,.95)'); g.addColorStop(0.35, 'rgba(255,236,190,.28)'); g.addColorStop(1, 'rgba(255,236,190,0)');
        ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
    });
    const sunSprite = new T.Sprite(new T.SpriteMaterial({ map: glowTex, transparent: true, depthWrite: false, fog: false, blending: T.AdditiveBlending }));
    sunSprite.scale.setScalar(650); sunSprite.renderOrder = -9; scene.add(sunSprite);
    const cloudTex = canvasTex(256, 128, (ctx, w, h) => {
        for (let i = 0; i < 26; i++) {
            const x = w * (0.18 + Math.random() * 0.64), y = h * (0.45 + Math.random() * 0.25), r = 16 + Math.random() * 30;
            const g = ctx.createRadialGradient(x, y, 0, x, y, r); g.addColorStop(0, 'rgba(255,255,255,.9)'); g.addColorStop(1, 'rgba(255,255,255,0)');
            ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
        }
        const sh = ctx.createLinearGradient(0, 0, 0, h); sh.addColorStop(0.55, 'rgba(0,0,0,0)'); sh.addColorStop(1, 'rgba(120,140,170,.35)');
        ctx.globalCompositeOperation = 'source-atop'; ctx.fillStyle = sh; ctx.fillRect(0, 0, w, h);
    });
    const clouds = [];
    {
        let seed = 41; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
        for (let i = 0; i < 26; i++) {
            const sp = new T.Sprite(new T.SpriteMaterial({ map: cloudTex, transparent: true, depthWrite: false, fog: false, opacity: 0.75 + rnd() * 0.25 }));
            const a = rnd() * Math.PI * 2, R0 = 700 + rnd() * 1500, w = 320 + rnd() * 420;
            sp.position.set(Math.cos(a) * R0, 280 + rnd() * 320, TC + Math.sin(a) * R0); sp.scale.set(w, w * 0.42, 1);
            sp.renderOrder = -8; scene.add(sp); clouds.push(sp); decor.push(sp);
        }
    }
    function tickSky(dt) {
        if (qName !== 'low' && qName !== 'min') tickFlags(performance.now() / 1000);
        tickMetro(dt);
        skyDome.position.copy(camera.position);
        sunSprite.position.copy(camera.position).addScaledVector(sunDir, 3800);
        for (const c of clouds) { c.position.x += dt * 2.2; if (c.position.x > 2300) c.position.x -= 4600; }
    }
    // ---- الأشجار (Instanced): صنوبر + أشجار مزهرة ملوّنة ----
    {
        const pts = [];
        let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
        // أكثر وأكثف على التلال (غابات)، وقليلة بالسهل قرب المضمار
        for (let tries = 0; pts.length < 1100 && tries < 16000; tries++) {
            const x = -1300 + rnd() * 2600, z = TC - 1050 + rnd() * 1900;
            if (Math.abs(z - riverZ(x)) < 40 || flatF(x, z) > 0.05) continue;
            const near = trackDist(x, z);
            if (near < 140 && rnd() < 0.45) continue;
            if (near > 48 && !(Math.abs(z) < 70 && x > -320 && x < 360)) { const y = terrainH(x, z); if (y >= 0 && y < 120) pts.push([x, z, 0.7 + rnd() * 0.7, rnd(), y]); }
        }
        const pines = pts.filter(p => p[3] < 0.4), round = pts.filter(p => p[3] >= 0.4);
        const trunks = new T.InstancedMesh(new T.CylinderGeometry(0.4, 0.55, 3, 5), new T.MeshStandardMaterial({ color: 0x6b4426 }), pts.length);
        const tops = new T.InstancedMesh(new T.ConeGeometry(3.4, 9, 7), new T.MeshStandardMaterial({ color: 0x2f8a3a, flatShading: true }), Math.max(1, pines.length));
        // ثلج على رؤوس الصنوبر
        const snowy = pines.filter(p => p[4] > 70);   // الثلج على رؤوس الصنوبر العالية بس
        const snowTips = new T.InstancedMesh(new T.ConeGeometry(1.45, 3.0, 7), new T.MeshStandardMaterial({ color: 0xf7fbff, flatShading: true }), Math.max(1, snowy.length));
        const crowns = new T.InstancedMesh(new T.IcosahedronGeometry(3.6, 0), new T.MeshStandardMaterial({ color: 0xffffff, flatShading: true }), Math.max(1, round.length));
        const CROWN = [0xf9a8d4, 0xf472b6, 0xfbcfe8, 0x4ade80, 0x22c55e, 0xf9a8d4, 0xfb923c];
        const col = new T.Color();
        pts.forEach(([x, z, s, , y], i) => trunks.setMatrixAt(i, M(x, y + 1.5 * s, z, 0, 0, 0, s, s, s)));
        pines.forEach(([x, z, s, , y], i) => tops.setMatrixAt(i, M(x, y + 7.5 * s, z, 0, i, 0, s, s, s)));
        snowy.forEach(([x, z, s, , y], i) => snowTips.setMatrixAt(i, M(x, y + 10.6 * s, z, 0, i, 0, s, s, s)));
        round.forEach(([x, z, s, r, y], i) => {
            crowns.setMatrixAt(i, M(x, y + 5.6 * s, z, 0, i, 0, s, s * 0.9, s));
            crowns.setColorAt(i, col.setHex(CROWN[Math.floor(r * 1000) % CROWN.length]));
        });
        tops.count = pines.length; snowTips.count = snowy.length; crowns.count = round.length;
        scene.add(trunks, tops, snowTips, crowns);
        decor.push(trunks, tops, snowTips, crowns);
    }

    // ---- تفاصيل جنب المضمار: إطارات بالمنعطفات، أعلام، لوحات إعلانية كبيرة، وأبراج إضاءة ----
    {
        // جدار إطارات ملوّنة قدام الحاجز بالمنعطفات
        const tp = [];
        for (let k = 0; k < track.count; k += 2) {
            if (!isCorner(k)) continue;
            const sd = track.curvature[k] > 0 ? -1 : 1, hd = track.heading[k], lx = Math.cos(hd), lz = -Math.sin(hd), o = sd * (half + 8.3);
            tp.push([track.x[k] + lx * o, track.z[k] + lz * o, hK(k), k]);
        }
        const tyres = new T.InstancedMesh(new T.CylinderGeometry(0.45, 0.45, 1.05, 10), new T.MeshStandardMaterial({ color: 0xffffff, roughness: 0.85 }), Math.max(1, tp.length));
        const tc = [new T.Color(0x1c1c22), new T.Color(0x7c3aed), new T.Color(0x1c1c22), new T.Color(0xf2f2f2)];
        tp.forEach(([x, z, y, k], i) => { tyres.setMatrixAt(i, M(x, y + 0.52, z)); tyres.setColorAt(i, tc[Math.floor(k / 2) % tc.length]); });
        tyres.count = tp.length; tyres.castShadow = true; scene.add(tyres);
        // أعلام على سواري خلف الحاجز (السعودية · بنفسجي أيمن · أبيض)
        const flagTex = [
            canvasTex(96, 64, (ctx, w, h) => { ctx.fillStyle = '#006c35'; ctx.fillRect(0, 0, w, h); drawSaudiEmblem(ctx, w / 2, h * 0.52, 0.32, '#fff'); }),
            canvasTex(96, 64, (ctx, w, h) => { const g = ctx.createLinearGradient(0, 0, w, h); g.addColorStop(0, '#6d28d9'); g.addColorStop(1, '#a855f7'); ctx.fillStyle = g; ctx.fillRect(0, 0, w, h); }),
            canvasTex(96, 64, (ctx, w, h) => { ctx.fillStyle = '#f7f7f5'; ctx.fillRect(0, 0, w, h); ctx.fillStyle = '#7c3aed'; ctx.fillRect(0, h - 10, w, 10); })
        ];
        const poleParts = [], flags = [];
        for (let d = 0, n = 0; d < LEN; d += 38, n++) {
            const sd = n % 2 ? 1 : -1, p = trackPoint(d, sd * (half + 12));
            if (Math.abs(p.z) < 80 && p.x > -330 && p.x < 380) continue;   // المستقيم الرئيسي فيه المدرجات والصيانة
            poleParts.push([new T.CylinderGeometry(0.08, 0.1, 9, 6), M(p.x, 4.5, p.z)]);
            const f = new T.Mesh(new T.PlaneGeometry(3, 2, 6, 1), new T.MeshStandardMaterial({ map: flagTex[n % 3], side: T.DoubleSide, roughness: 0.8 }));
            f.geometry.translate(1.5, 0, 0); f.position.set(p.x, 7.9, p.z); f.rotation.y = p.heading + Math.PI / 2; f.userData.ph = n;
            scene.add(f); flags.push(f); decor.push(f);
        }
        const poles = new T.Mesh(merge(poleParts), new T.MeshStandardMaterial({ color: 0xd4d4d8, metalness: 0.6, roughness: 0.4 }));
        scene.add(poles); decor.push(poles);
        // ترفرف: موجة على طول العلم
        const fpos = flags.map(f => f.geometry.attributes.position.array.slice());
        tickFlags = t => flags.forEach((f, i) => {
            const a = f.geometry.attributes.position, b = fpos[i];
            for (let v = 0; v < a.count; v++) { const x = b[v * 3]; a.array[v * 3 + 2] = Math.sin(t * 5 + x * 1.6 + f.userData.ph) * 0.18 * (x / 3); }
            a.needsUpdate = true;
        });
        // لوحات إعلانية كبيرة على أعمدة بخارج المنعطفات
        const boardTex = canvasTex(1024, 320, (ctx, w, h) => {
            const g = ctx.createLinearGradient(0, 0, w, h); g.addColorStop(0, '#1a0b3d'); g.addColorStop(1, '#6d28d9'); ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
            ctx.strokeStyle = '#a855f7'; ctx.lineWidth = 10; ctx.strokeRect(5, 5, w - 10, h - 10);
            ctx.fillStyle = '#fff'; ctx.font = `800 120px ${FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.direction = 'rtl';
            ctx.fillText('ألعاب أيمن', w / 2, h * 0.42);
            ctx.fillStyle = '#facc15'; ctx.font = `700 54px ${FONT}`; ctx.fillText('AYMN GAMES', w / 2, h * 0.8);
        });
        const frameMat = new T.MeshStandardMaterial({ color: 0x2a2a33, metalness: 0.6, roughness: 0.45 });
        const boardMat = new T.MeshBasicMaterial({ map: boardTex, side: T.DoubleSide });
        const frames = [];
        for (let i = 0; i < 14; i += 2) {
            const k0 = Math.floor(i * track.count / 14), sd = track.curvature[k0] > 0 ? -1 : 1, d = k0 * track.step + 25;
            const p = trackPoint(d, sd * (half + 22)), c0 = trackPoint(d, 0), fx = Math.sin(p.heading), fz = Math.cos(p.heading);
            frames.push([new T.BoxGeometry(0.5, 9, 0.5), M(p.x + fx * 5, 4.5, p.z + fz * 5)], [new T.BoxGeometry(0.5, 9, 0.5), M(p.x - fx * 5, 4.5, p.z - fz * 5)]);
            const bd = new T.Mesh(new T.PlaneGeometry(14, 4.4), boardMat); bd.position.set(p.x, 8.2, p.z); bd.lookAt(c0.x, 8.2, c0.z);
            scene.add(bd); decor.push(bd);
        }
        if (frames.length) { const fm = new T.Mesh(merge(frames), frameMat); scene.add(fm); decor.push(fm); }
        // أبراج إضاءة خلف المدرجات
        const towerParts = [], lampParts = [];
        [-180, -20, 140].forEach(d => {
            const p = trackPoint(d, -half - 52);
            towerParts.push([new T.CylinderGeometry(0.5, 0.8, 34, 8), M(p.x, 17, p.z)]);
            lampParts.push([new T.BoxGeometry(7, 3.2, 0.6), M(p.x, 34.5, p.z, 0, p.heading, 0)]);
        });
        scene.add(new T.Mesh(merge(towerParts), frameMat), new T.Mesh(merge(lampParts), new T.MeshStandardMaterial({ color: 0xfff7e0, emissive: 0xfff2c8, emissiveIntensity: 1.4 })));
    }

    // =====================================================================
    // المعالم السعودية
    // =====================================================================
    const strata = (y, x, z, base) => {   // طبقات الحجر الرملي: ألوان متناوبة مع الارتفاع
        const P = [0xd9b48a, 0xc98f5a, 0xe4c399, 0xb27748, 0xd2a46f], c = new T.Color();
        const t = y / 7 + (vnoise(x / 40, z / 40) - 0.5) * 2.2, i = Math.floor(t);
        return c.setHex(P[((i % P.length) + P.length) % P.length]).lerp(new T.Color(P[((i + 1) % P.length + P.length) % P.length]), sm(t - i)).multiplyScalar(base);
    };
    // ---- جرف طويق: حافة صخرية طويلة مستوية من فوق، بطبقات ألوان، وقاع من ركام ----
    {
        const prof = [[-260, -6], [-110, 8], [-45, 30], [-22, 58], [-12, 70], [-6, 128], [0, 150], [4, 196], [9, 224], [30, 232], [380, 238], [1100, 238]];
        const NX = 340, X0 = -3400, X1 = 3400, NP = prof.length, pos = [], col = [], idx = [];
        for (let i = 0; i <= NX; i++) {
            const x = X0 + (X1 - X0) * i / NX, zc = cliffZ(x), jag = (vnoise(x / 60, 3.3) - 0.5) * 26;
            for (let j = 0; j < NP; j++) {
                // الطرفين ينزلون تدريجياً لين يختفون بالجبال (ما يبان قص الجرف)
                const endF = sm(clamp01((X1 - Math.abs(x)) / 900));
                const [dn, y0] = prof[j], y = (y0 + (j > 3 && j < 9 ? (vnoise(x / 35, j) - 0.5) * 14 : 0)) * endF, z = zc - dn - (j > 2 && j < 9 ? jag : 0);
                pos.push(x, y, z);
                const c = j >= 9 ? new T.Color(0xc9a173).multiplyScalar(0.9 + vnoise(x / 90, 7) * 0.2) : j < 3 ? new T.Color(0xc8a57a) : strata(y, x, z, 1);
                col.push(c.r, c.g, c.b);
                if (i && j) { const a = (i - 1) * NP + j - 1, b = i * NP + j - 1, cc = (i - 1) * NP + j, d = i * NP + j; idx.push(a, b, cc, b, d, cc); }
            }
        }
        const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new T.Float32BufferAttribute(col, 3));
        g.setIndex(idx); const ng = g.toNonIndexed(); ng.computeVertexNormals();
        scene.add(new T.Mesh(ng, new T.MeshStandardMaterial({ vertexColors: true, roughness: 1, side: T.DoubleSide })));
    }
    // ---- صخور العلا: جبل الفيل (رأس وجسم وخرطوم ينزل للأرض بينهم فتحة) + صخور رملية حوله ----
    function rockBlob(cx, cy, cz, rx, ry, rz, seed, detail = 4) {
        const g = new T.IcosahedronGeometry(1, detail), p = g.attributes.position, v = new T.Vector3(), col = [];
        for (let i = 0; i < p.count; i++) {
            v.fromBufferAttribute(p, i);
            // حجر رملي منحوت: أخاديد عمودية من التعرية، جوانب شبه قائمة، وقمة مسطحة
            const ang = Math.atan2(v.z, v.x), hy = v.y;
            const n = 1 + (vnoise(ang * 2.6 + seed, hy * 1.2) - 0.5) * 0.34 + (vnoise(ang * 9 + seed, hy * 0.8 + seed) - 0.5) * 0.16 + (vnoise(v.x * 3 + seed, v.y * 3 + v.z * 2) - 0.5) * 0.12;
            const side = Math.pow(Math.max(0, 1 - Math.abs(hy) ** 3), 0.5) * 0.35 + 0.65;   // جوانب أقوم من الكرة
            v.set(cx + v.x * rx * n / side * 0.85, cy + Math.max(-1, Math.min(0.72, hy)) * ry, cz + v.z * rz * n / side * 0.85);
            if (v.y < 0) v.y *= 0.2;   // القاعدة على الأرض
            p.setXYZ(i, v.x, v.y, v.z);
            const c = strata(v.y, v.x, v.z, 0.8 + vnoise(ang * 7 + seed, hy) * 0.3).lerp(new T.Color(0xc0683a), 0.35); col.push(c.r, c.g, c.b);
        }
        g.setAttribute('color', new T.Float32BufferAttribute(col, 3)); g.computeVertexNormals();
        return g;
    }
    {
        const [ax, az] = LM.alula, base = terrainH(ax, az), parts = [];
        const add = (g, x, z, ry) => { g.rotateY(ry); g.translate(x, base, z); parts.push(g); };
        // جبل الفيل: الجسم يسار، الرأس فوق الفتحة، والخرطوم عمود ينزل للأرض
        // ضعف الحجم الطبيعي تقريباً عشان يبان من المضمار
        const eg = [rockBlob(-22, 28, 0, 30, 30, 24, 1), rockBlob(10, 50, 0, 28, 20, 21, 2), rockBlob(31, 26, 1, 8, 28, 9, 3, 3), rockBlob(-48, 16, 2, 18, 17, 17, 4, 3)];
        eg.forEach(g => add(g, ax, az, Math.PI / 2 - 0.3));   // الجنب (مع الفتحة) مواجه للمضمار
        // صخور رملية حوله (أعمدة، وصخرة فطر: ساق نحيف وغطا عريض)
        [[90, -60, 0.9, 1.6], [-80, 70, 1.3, 1.0], [40, 120, 0.7, 2.2], [-120, -90, 1.1, 1.3], [150, 60, 0.8, 1.0]].forEach(([dx, dz, k, tall], i) =>
            add(rockBlob(0, 14 * tall * k, 0, 16 * k, 15 * tall * k, 13 * k, 10 + i, 3), ax + dx, az + dz, i));
        add(rockBlob(0, 8, 0, 4.5, 9, 4.5, 20, 3), ax - 40, az + 150, 0); add(rockBlob(0, 19, 0, 12, 5, 11, 21, 3), ax - 40, az + 150, 0);
        const mat = new T.MeshStandardMaterial({ vertexColors: true, roughness: 1, flatShading: true });
        parts.forEach(g => { const m = new T.Mesh(g, mat); m.castShadow = true; m.receiveShadow = true; scene.add(m); });
    }
    // ---- برج المملكة: فتحة على شكل قوس مقلوب فوق، وجسر سماوي بين الطرفين، وأبراج المدينة حوله ----
    const glassTex = (tint, line) => canvasTex(128, 128, (ctx, w, h) => {
        const g = ctx.createLinearGradient(0, 0, w, h); g.addColorStop(0, tint[0]); g.addColorStop(1, tint[1]); ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
        ctx.fillStyle = line; for (let y = 0; y < h; y += 16) ctx.fillRect(0, y, w, 3); for (let x = 0; x < w; x += 32) ctx.fillRect(x, 0, 2, h);
        for (let i = 0; i < 40; i++) { ctx.fillStyle = `rgba(255,255,255,${Math.random() * 0.12})`; ctx.fillRect(Math.floor(Math.random() * 4) * 32 + 2, Math.floor(Math.random() * 8) * 16 + 3, 30, 13); }
    }, true);
    {
        const [kx, kz] = LM.kingdom, base = terrainH(kx, kz);
        const sh = new T.Shape();
        sh.moveTo(-36, 0); sh.lineTo(36, 0); sh.lineTo(37, 175);
        for (let i = 1; i <= 12; i++) { const t = i / 12; sh.lineTo(37 - 9 * t * t, 175 + 127 * t); }
        sh.lineTo(22, 302);
        for (let i = 1; i <= 16; i++) { const t = i / 16, x = 22 * (1 - t); sh.lineTo(x, 302 - 102 * Math.sqrt(1 - (x / 22) ** 2) * 0.999); }
        for (let i = 1; i <= 16; i++) { const t = i / 16, x = -22 * t; sh.lineTo(x, 302 - 102 * Math.sqrt(Math.max(0, 1 - (x / 22) ** 2))); }
        sh.lineTo(-28, 302);
        for (let i = 1; i <= 12; i++) { const t = 1 - i / 12; sh.lineTo(-37 + 9 * t * t, 175 + 127 * t); }
        sh.lineTo(-36, 0);
        const tex = glassTex(['#d3e0ea', '#97adbf'], 'rgba(40,55,75,.45)'); tex.repeat.set(1 / 16, 1 / 6);
        const geo = new T.ExtrudeGeometry(sh, { depth: 34, bevelEnabled: true, bevelThickness: 6, bevelSize: 3, bevelSegments: 3, curveSegments: 4 });
        geo.translate(0, 0, -17);
        const tower = new T.Mesh(geo, new T.MeshStandardMaterial({ map: tex, metalness: 0.08, roughness: 0.45, color: 0xf2f6f9, emissive: 0x2a3a4a, emissiveIntensity: 0.35 }));
        tower.position.set(kx, base, kz); tower.rotation.y = -Math.PI / 2 + 0.25; tower.castShadow = true;
        // الجسر السماوي قرب القمة
        const bridge = new T.Mesh(new T.BoxGeometry(30, 5, 12), new T.MeshStandardMaterial({ color: 0x2c3440, metalness: 0.7, roughness: 0.3, emissive: 0x1d4f8a, emissiveIntensity: 0.25 }));
        bridge.position.set(0, 280, 0); tower.add(bridge);
        // قاعدة المول
        const mall = new T.Mesh(new T.BoxGeometry(170, 24, 95), new T.MeshStandardMaterial({ map: (() => { const t = glassTex(['#c9c2b4', '#a79f90'], 'rgba(60,60,70,.45)'); t.repeat.set(3, 1); return t; })(), roughness: 0.6 }));
        mall.position.set(kx, base + 12, kz); mall.rotation.y = 0.25;
        scene.add(tower, mall);
        // أبراج المدينة حوله
        let seed = 61; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
        const tints = [['#8fa7bb', '#4b6075'], ['#b9c7cf', '#7d8f9a'], ['#9b8f7c', '#6a604f'], ['#7f9db5', '#3e566d']];
        for (let i = 0; i < 14; i++) {
            const a = rnd() * Math.PI * 2, R = 110 + rnd() * 190, x = kx + Math.cos(a) * R, z = kz + Math.sin(a) * R, hh = 45 + rnd() * 120, w = 22 + rnd() * 20;
            const t = glassTex(tints[i % tints.length], 'rgba(25,30,40,.5)'); t.repeat.set(w / 32, hh / 24);
            const b = new T.Mesh(i % 3 ? new T.BoxGeometry(w, hh, w * (0.7 + rnd() * 0.5)) : new T.CylinderGeometry(w / 2, w / 2, hh, 14), new T.MeshStandardMaterial({ map: t, metalness: 0.45, roughness: 0.35 }));
            b.position.set(x, terrainH(x, z) + hh / 2, z); b.rotation.y = rnd() * Math.PI; scene.add(b); decor.push(b);
        }
    }
    // ---- محطة مترو المركز المالي (KAFD): واجهة بيضاء بخطوط متموّجة، وجسر المترو يعبر من وسطها، وقطار رايح جاي ----
    const metro = { train: null, t: 0 };
    {
        const [mx, mz] = LM.kafd, base = terrainH(mx, mz), DECK = 16;
        const waveTex = canvasTex(1024, 256, (ctx, w, h) => {
            // زجاج فاتح بين زعانف بيضاء عريضة متموّجة (يطلع المبنى أبيض من بعيد)
            ctx.fillStyle = '#7f97aa'; ctx.fillRect(0, 0, w, h);
            for (let k = 0; k < 16; k++) {
                ctx.strokeStyle = '#fbfaf6'; ctx.lineWidth = 11 + (k % 3) * 2; ctx.beginPath();
                for (let x = 0; x <= w; x += 8) { const y = h * (k + 0.5) / 16 + Math.sin(x / w * Math.PI * 4 + k * 0.45) * 14 + Math.sin(x / w * Math.PI * 2 + k) * 8; x ? ctx.lineTo(x, y) : ctx.moveTo(x, y); }
                ctx.stroke();
            }
        }, true);
        const pl = new T.Shape(), W = 72, D = 30, R = 16;
        pl.moveTo(-W + R, -D); pl.lineTo(W - R, -D); pl.quadraticCurveTo(W, -D, W, -D + R); pl.lineTo(W, D - R); pl.quadraticCurveTo(W, D, W - R, D);
        pl.lineTo(-W + R, D); pl.quadraticCurveTo(-W, D, -W, D - R); pl.lineTo(-W, -D + R); pl.quadraticCurveTo(-W, -D, -W + R, -D);
        const sg = new T.ExtrudeGeometry(pl, { depth: 38, bevelEnabled: true, bevelThickness: 5, bevelSize: 5, bevelSegments: 6, curveSegments: 10 });
        sg.rotateX(-Math.PI / 2);
        waveTex.repeat.set(1 / 72, 1 / 38);
        const white = new T.MeshStandardMaterial({ color: 0xf6f5f1, roughness: 0.45 });
        const station = new T.Mesh(sg, [white, new T.MeshStandardMaterial({ map: waveTex, roughness: 0.4, metalness: 0.2 })]);
        station.position.set(mx, base, mz); station.castShadow = true; station.receiveShadow = true; scene.add(station);
        // الجسر: سطح خرساني على أعمدة، يعبر المحطة على ارتفاع DECK
        const via = [], X0 = -900, X1 = 760;
        via.push([new T.BoxGeometry(X1 - X0, 1.6, 9), M((X0 + X1) / 2, base + DECK, VIA_Z)]);
        for (let x = X0 + 20; x < X1; x += 42) if (Math.abs(x - mx) > W + 6) via.push([new T.CylinderGeometry(1.3, 1.6, DECK, 10), M(x, base + DECK / 2, VIA_Z)]);
        scene.add(new T.Mesh(merge(via), new T.MeshStandardMaterial({ color: 0xd8d6d0, roughness: 0.8 })));
        // القطار: أربع عربات بيضاء بشريط ملوّن ونوافذ
        const carTex = canvasTex(256, 64, (ctx, w, h) => {
            ctx.fillStyle = '#f4f5f6'; ctx.fillRect(0, 0, w, h); ctx.fillStyle = '#1f2937'; for (let x = 10; x < w - 10; x += 34) ctx.fillRect(x, 12, 26, 20);
            ctx.fillStyle = '#7c3aed'; ctx.fillRect(0, 40, w, 8); ctx.fillStyle = '#16a34a'; ctx.fillRect(0, 50, w, 4);
        });
        const train = new T.Group(), cm = new T.MeshStandardMaterial({ map: carTex, roughness: 0.4, metalness: 0.2 });
        for (let i = 0; i < 4; i++) { const c = new T.Mesh(new T.BoxGeometry(17, 3.6, 3.2), cm); c.position.set(i * 17.6 - 26, 2.6, 0); c.castShadow = true; train.add(c); }
        train.position.set(mx, base + DECK, VIA_Z); scene.add(train);
        metro.train = train; metro.x0 = X0 + 40; metro.x1 = X1 - 40; metro.mx = mx;
    }
    /** القطار يمشي بين طرفي الجسر ويوقف بالمحطة شوي. */
    function tickMetro(dt) {
        const m = metro; if (!m.train) return;
        const L1 = m.mx - m.x0, L2 = m.x1 - m.mx, V = 22, cycle = (L1 + L2) / V * 2 + 16;
        m.t = (m.t + dt) % cycle;
        let t = m.t, x;
        const seg = [[L2 / V, a => m.mx + a * V], [6, () => m.x1], [L2 / V, a => m.x1 - a * V], [4, () => m.mx], [L1 / V, a => m.mx - a * V], [6, () => m.x0], [L1 / V, a => m.x0 + a * V]];
        for (const [d, f] of seg) { if (t <= d) { x = f(t); break; } t -= d; }
        if (x == null) x = m.mx;
        m.train.position.x = x;
    }

    // ---- لقطة «المضمار كامل» ----
    const trackView = (() => {
        let a = Infinity, b = -Infinity, c = Infinity, d = -Infinity;
        for (let i = 0; i < track.count; i++) { a = Math.min(a, track.x[i]); b = Math.max(b, track.x[i]); c = Math.min(c, track.z[i]); d = Math.max(d, track.z[i]); }
        const cx = (a + b) / 2, cz = (c + d) / 2, ext = Math.max(b - a, (d - c) * 1.6) / 2 + 60;
        const fov = 45, h = ext / Math.tan(fov * Math.PI / 360);
        return { pos: new T.Vector3(cx, h * 0.92, cz + h * 0.38), look: new T.Vector3(cx, 0, cz + 20), fov };
    })();

    // ---- كاميرات جانب المضمار ----
    const trackCams = [];
    for (let i = 0; i < 14; i++) {
        const k = Math.floor(i * track.count / 14);
        const side = track.curvature[k] > 0 ? -1 : 1;
        const hd = track.heading[k], lx = Math.cos(hd), lz = -Math.sin(hd);
        trackCams.push({ d: k * track.step, pos: new T.Vector3(track.x[k] + lx * side * (half + 14), 6, track.z[k] + lz * side * (half + 14)) });
    }

    // ---- جزيئات المؤثرات (مجمّعة) ----
    const sparkTex = canvasTex(64, 64, (ctx, w, h) => {
        const g = ctx.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
        g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.35, 'rgba(255,255,255,.6)'); g.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
    });
    const parts = [];
    for (let i = 0; i < 90; i++) {
        const s = new T.Sprite(new T.SpriteMaterial({ map: sparkTex, color: 0xffffff, transparent: true, blending: T.AdditiveBlending, depthWrite: false }));
        s.visible = false; scene.add(s); parts.push({ s, v: new T.Vector3(), life: 0, max: 1 });
    }
    let partIdx = 0;
    const BURST = { tap: [0xff3b6b, 8], nitro: [0x22d3ee, 16], shield: [0x38bdf8, 22], portal: [0xa855f7, 34], shuttle: [0xf97316, 26], rocket: [0xef4444, 14], lightning: [0xeab308, 14], hit: [0xef4444, 22], win: [0xffd400, 60], land: [0xffc46b, 18] };

    // ---- دبابيس اللاعبين (HTML فوق المشهد) ----
    // صور حسابات تيك توك ما تنرسم داخل WebGL (سيرفر الصور ما يسمح — CORS)، فالدبوس <img> عادي
    // نحرّكه كل إطار لمكان السيارة على الشاشة (نفس حل حجرة ورقة مقص بـ rps-scene.js).
    if (!document.getElementById('f1-pin-style')) {
        const st = document.createElement('style'); st.id = 'f1-pin-style';
        st.textContent = `
.f1-pins{position:absolute;inset:0;pointer-events:none;overflow:hidden;z-index:1}
.f1-pin{position:absolute;left:0;top:0;width:var(--s,44px);height:var(--s,44px);will-change:transform;transform-origin:50% 100%}
.f1-pin-av{position:absolute;inset:0;border-radius:50%;overflow:hidden;background:#1e1336;border:3px solid var(--team);box-shadow:0 0 0 2px rgba(10,6,20,.85),0 6px 16px rgba(0,0,0,.45),0 0 14px rgba(168,85,247,.45);display:grid;place-items:center;color:#fff;font:700 calc(var(--s,44px)*.42)/1 'IBM Plex Sans Arabic',sans-serif}
.f1-pin-av img{width:100%;height:100%;object-fit:cover;display:block}
.f1-pin::after{content:"";position:absolute;left:50%;bottom:calc(var(--s,44px)*-.2);transform:translateX(-50%);border:calc(var(--s,44px)*.13) solid transparent;border-top:calc(var(--s,44px)*.16) solid var(--team);filter:drop-shadow(0 2px 2px rgba(0,0,0,.4))}
.f1-pin-pos{position:absolute;top:calc(var(--s,44px)*-.14);right:calc(var(--s,44px)*-.14);min-width:calc(var(--s,44px)*.42);height:calc(var(--s,44px)*.42);padding:0 3px;box-sizing:border-box;border-radius:999px;display:grid;place-items:center;background:linear-gradient(135deg,#7c3aed,#a855f7);color:#fff;font:800 calc(var(--s,44px)*.25)/1 'IBM Plex Sans Arabic',sans-serif;border:2px solid rgba(10,6,20,.9)}
.f1-pin[data-p="1"] .f1-pin-pos{background:linear-gradient(135deg,#f5c542,#e8a317);color:#2a1a00}
.f1-pin-name{position:absolute;bottom:calc(100% + 8px);left:50%;transform:translateX(-50%);white-space:nowrap;padding:3px 12px;border-radius:999px;background:rgba(16,10,30,.9);border:2px solid var(--team);color:#fff;font:700 14px 'IBM Plex Sans Arabic',sans-serif;display:none}
.f1-pin.focus .f1-pin-name{display:block}
.f1-pin.focus .f1-pin-av{box-shadow:0 0 0 2px rgba(10,6,20,.85),0 0 22px rgba(192,132,252,.95)}`;
        document.head.appendChild(st);
    }
    const pinLayer = document.createElement('div'); pinLayer.className = 'f1-pins'; el.appendChild(pinLayer);
    const initialOf = n => (Array.from(String(n || '').replace(/[\s_.@\d]/g, ''))[0] || '؟').toUpperCase();
    function makePinEl(car) {
        const d = document.createElement('div'); d.className = 'f1-pin'; d.style.setProperty('--team', car.color); d.style.display = 'none';
        const av = document.createElement('div'); av.className = 'f1-pin-av';
        const setInitial = () => { av.textContent = initialOf(car.name); };
        if (car.avatar) {
            const im = new Image(); im.alt = ''; im.decoding = 'async'; im.referrerPolicy = 'no-referrer';
            im.onerror = () => { im.remove(); setInitial(); };
            im.src = car.avatar; av.appendChild(im);
        } else setInitial();
        const pos = document.createElement('b'); pos.className = 'f1-pin-pos';
        const nm = document.createElement('span'); nm.className = 'f1-pin-name'; nm.textContent = car.name;
        d.append(av, pos, nm); pinLayer.appendChild(d);
        return { d, pos, last: '' };
    }
    const _pv = new T.Vector3(), _pu = new T.Vector3();
    function updatePins() {
        const w = el.clientWidth || 1, h = el.clientHeight || 1;
        const hideAll = !!cer;
        for (const [id, o] of cars) {
            const P = o.pinEl; if (!P) continue;
            if (hideAll || o.ui.inside || !o.group.visible) { if (P.d.style.display !== 'none') P.d.style.display = 'none'; continue; }
            _pv.copy(o.group.position); _pv.y += 1.7; _pu.copy(_pv); _pu.y += 1;
            _pv.project(camera); _pu.project(camera);
            if (_pv.z > 1 || _pv.x < -1.2 || _pv.x > 1.2 || _pv.y < -1.2 || _pv.y > 1.3) { if (P.d.style.display !== 'none') P.d.style.display = 'none'; continue; }
            const x = (_pv.x + 1) / 2 * w, y = (1 - _pv.y) / 2 * h, pxPerM = Math.abs(_pu.y - _pv.y) / 2 * h;
            // حجم الدبوس يتبع مقاس الشاشة (F1_UI_SCALE من index.html) عشان يبقى بنفس النسبة بكل شاشة
            const ui = window.F1_UI_SCALE || 1;
            const size = (camMode === 'track' ? 24 : Math.max(32, Math.min(64, pxPerM * 1.15 / ui))) * ui;
            if (P.d.style.display === 'none') P.d.style.display = '';
            P.d.style.setProperty('--s', size.toFixed(1) + 'px');
            P.d.style.transform = 'translate3d(' + (x - size / 2).toFixed(1) + 'px,' + (y - size * 1.2).toFixed(1) + 'px,0)';
            P.d.style.zIndex = String(1000 - Math.round(_pv.z * 900));
            const p = String(o.ui.pos || ''); if (P.last !== p) { P.last = p; P.pos.textContent = p; P.d.dataset.p = p; P.pos.style.display = p ? '' : 'none'; }
            P.d.classList.toggle('focus', id === focusId && camMode !== 'track' && phase !== 'lobby');
        }
    }

    // ---- السيارات ----
    const cars = new Map();
    let focusId = null, camMode = 'orbit', phase = 'lobby';
    const camPos = new T.Vector3(0, 60, 120), camLook = new T.Vector3();
    let camFov = 55, orbitT = 0, lastMode = '', lastFocus = null;
    // اللقطة الحالية: وقتها من أول القطع، وجهتها، ونقطة الكاميرا الأرضية الثابتة (لقطة low)
    let shotT = 0, shotSide = 1, lowAnchor = null, qName = quality, landKick = 0;

    // ---- طبقة السرعة السينمائية (فوق الثري دي، تحت الدبابيس): خطوط سرعة، تعتيم الأطراف، وغمضة القطع ----
    const fxCv = document.createElement('canvas');
    fxCv.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;pointer-events:none;background:radial-gradient(ellipse at 50% 48%,rgba(0,0,0,0) 58%,rgba(0,0,0,.38) 100%)';
    el.insertBefore(fxCv, pinLayer);
    const fxCtx = fxCv.getContext('2d');
    const lines = Array.from({ length: 80 }, () => ({ a: Math.random() * Math.PI * 2, r: 0.3 + Math.random() * 0.4, v: 0.7 + Math.random() * 0.9, len: 0.06 + Math.random() * 0.16, w: 0.6 + Math.random() * 1.4 }));
    let cutA = 0;
    /** «إحساس السرعة» 0..1 — حتى السرعة العادية تطلع سريعة، والتكبيس والنيترو يزيدونها. */
    function feelOf(o) {
        if (!o) return 0;
        const u = o.group.userData, fx = u.fx || {};
        if (fx.stop > 0) return 0;
        return Math.min(1, Math.max(0, ((u.speed || 0) - 6) / 50) * 0.72 + (fx.nitro > 0 ? 0.25 : 0) + (fx.shuttle > 0 ? 0.4 : 0));
    }
    function drawFx(dt) {
        const w = el.clientWidth || 1, h = el.clientHeight || 1;
        if (fxCv.width !== w || fxCv.height !== h) { fxCv.width = w; fxCv.height = h; }
        fxCtx.clearRect(0, 0, w, h);
        fxCv.style.opacity = camMode === 'track' || cer ? '0' : '1';
        const o = cars.get(focusId);
        const racing = !cer && (phase === 'race' || phase === 'finish') && o;
        const linesOn = racing && (camMode === 'chase' || camMode === 'onboard' || camMode === 'tv');
        if (linesOn) {
            const I = feelOf(o), diag = Math.hypot(w, h) / 2;
            const cx = w / 2, cy = h * (camMode === 'onboard' ? 0.5 : 0.44);
            const n = Math.round(lines.length * I * (qName === 'low' || qName === 'min' ? 0.5 : 1));
            fxCtx.lineCap = 'round';
            for (let i = 0; i < lines.length; i++) {
                const L = lines[i];
                L.r += L.v * (0.5 + I * 1.6) * dt;
                if (L.r > 1.15) { L.r = 0.3 + Math.random() * 0.15; L.a = Math.random() * Math.PI * 2; }
                if (i >= n) continue;
                const r0 = L.r * diag, r1 = (L.r + L.len * (0.6 + I)) * diag, ca = Math.cos(L.a), sa = Math.sin(L.a);
                fxCtx.strokeStyle = 'rgba(255,255,255,' + ((0.07 + I * 0.22) * Math.min(1, (L.r - 0.3) * 6)).toFixed(3) + ')';
                fxCtx.lineWidth = L.w * (0.8 + I);
                fxCtx.beginPath(); fxCtx.moveTo(cx + ca * r0, cy + sa * r0 * 0.8); fxCtx.lineTo(cx + ca * r1, cy + sa * r1 * 0.8); fxCtx.stroke();
            }
        }
        if (cutA > 0) { fxCtx.fillStyle = 'rgba(4,3,10,' + (cutA * 0.55).toFixed(3) + ')'; fxCtx.fillRect(0, 0, w, h); cutA = Math.max(0, cutA - dt * 5); }
    }
    /** شرار تحت أرضية السيارة بالسرعات العالية (مثل الفورمولا الحقيقية) — للسيارات القريبة من الكاميرا بس. */
    const _sf = new T.Vector3();
    function sparks(dt) {
        if (qName === 'low' || qName === 'min' || cer || phase !== 'race') return;
        for (const [, o] of cars) {
            const g = o.group, spd = g.userData.speed || 0;
            if (spd < 30 || (g.userData.fx && g.userData.fx.stop > 0) || g.position.distanceToSquared(camera.position) > 3600) continue;
            if (Math.random() > dt * (4 + feelOf(o) * 16)) continue;
            const p = parts[partIdx++ % parts.length];
            _sf.set(Math.sin(g.rotation.y), 0, Math.cos(g.rotation.y));
            p.s.visible = true; p.s.material.color.set(Math.random() < 0.5 ? 0xffc46b : 0xff8a1f);
            p.s.position.copy(g.position).addScaledVector(_sf, -1.9).add(tmp.set((Math.random() - 0.5) * 0.9, 0.12, (Math.random() - 0.5) * 0.9));
            p.v.copy(_sf).multiplyScalar(spd * (0.45 + Math.random() * 0.25)).add(tmp.set((Math.random() - 0.5) * 3, 1.5 + Math.random() * 2.5, (Math.random() - 0.5) * 3));
            p.life = 0; p.max = 0.18 + Math.random() * 0.22;
            p.s.scale.setScalar(0.22 + Math.random() * 0.2);
        }
    }

    function setCars(list) {
        const ids = new Set(list.map(c => c.id));
        for (const [id, o] of cars) if (!ids.has(id)) { scene.remove(o.group); disposeCar(o); if (o.pinEl) o.pinEl.d.remove(); cars.delete(id); }
        list.forEach(c => {
            let o = cars.get(c.id);
            if (o && (o.data.number !== c.number || o.data.color !== c.color)) { scene.remove(o.group); disposeCar(o); if (o.pinEl) o.pinEl.d.remove(); cars.delete(c.id); o = null; }
            if (!o) { o = buildCar({ ...c }); o.group.rotation.order = 'YXZ'; cars.set(c.id, o); scene.add(o.group); }
            if (!o.pinEl || o.data.avatar !== c.avatar || o.data.name !== c.name) { if (o.pinEl) o.pinEl.d.remove(); o.data.avatar = c.avatar; o.data.name = c.name; o.pinEl = makePinEl(o.data); }
        });
    }

    const tmp = new T.Vector3();
    let states = [];
    function update(list) { states = list; }

    function applyStates(dt) {
        for (const s of states) {
            const o = cars.get(s.id); if (!o) continue;
            const g = o.group;
            // الارتفاع وميلان المقدمة على الطلعة وبالطيران، وشرار وهزّة لحظة الهبوط
            const y = carH(s.d), air = y - roadH(s.d) > 0.05;
            g.position.set(s.x, y, s.z);
            const pitch = -Math.atan((carH(s.d + 1.5) - carH(s.d - 1.5)) / 3);
            g.rotation.x += (pitch - g.rotation.x) * (1 - Math.exp(-dt * (air ? 4 : 14)));
            if (o.air && !air) { burst(s.id, 'land'); if (s.id === focusId) landKick = 1; }
            o.air = air;
            // دوران سلس حول الاتجاه
            let dh = s.heading - g.rotation.y; while (dh > Math.PI) dh -= 2 * Math.PI; while (dh < -Math.PI) dh += 2 * Math.PI;
            g.rotation.y += dh * (1 - Math.exp(-dt * 12));
            o.spin += s.speed * dt / 0.37;
            for (const w of o.wheels) w.rotation.x = o.spin;
            const fx = s.fx || {};
            // لهب: المكوك برتقالي، النيترو أزرق
            const fire = (fx.shuttle > 0 || fx.nitro > 0) && !(fx.stop > 0);
            o.flame.visible = fire;
            if (fire) {
                o.flameMat.color.set(fx.shuttle > 0 ? 0xff6a00 : 0x38bdf8);
                o.flame.scale.set(1, 1, (fx.shuttle > 0 ? 1.7 : 1.1) * (0.8 + Math.random() * 0.45));
            }
            // حلقة: أحمر = متوقف (صاروخ/صاعقة)، سماوي = درع الحماية
            o.ring.visible = fx.stop > 0 || fx.shield > 0;
            if (o.ring.visible) { o.ring.material.color.set(fx.stop > 0 ? 0xef4444 : 0x38bdf8); o.ring.rotation.y += dt * 2; o.ring.scale.setScalar(1 + Math.sin(performance.now() / 150) * 0.06); }
            o.dome.visible = fx.shield > 0;
            if (o.dome.visible) o.dome.material.opacity = 0.16 + Math.sin(performance.now() / 120) * 0.06;
            o.rain.material.color.setScalar(0); o.rain.material.color.r = (Math.floor(performance.now() / 120) % 2 || s.speed < 30) ? 1 : 0.25;
            const inside = camMode === 'onboard' && s.id === focusId;
            o.helmet.visible = !inside;
            // الدبوس يكبر مع بعد الكاميرا عشان يبان باللقطات البعيدة
            o.ui.inside = inside; if (s.pos) o.ui.pos = s.pos;
            g.userData.speed = s.speed; g.userData.d = s.d; g.userData.lane = s.lane || 0; g.userData.fx = fx;
        }
    }

    function burst(id, kind) {
        const o = cars.get(id); if (!o) return;
        const [color, n] = BURST[kind] || BURST.tap;
        for (let i = 0; i < n; i++) {
            const p = parts[partIdx++ % parts.length];
            p.s.visible = true; p.s.material.color.set(color);
            p.s.position.copy(o.group.position).add(tmp.set((Math.random() - 0.5) * 2, 1 + Math.random(), (Math.random() - 0.5) * 3));
            p.v.set((Math.random() - 0.5) * 9, 4 + Math.random() * 8, (Math.random() - 0.5) * 9);
            p.life = 0; p.max = 0.7 + Math.random() * 0.7;
            p.s.scale.setScalar(kind === 'win' ? 1.4 : 0.9);
        }
    }
    function tickParts(dt) {
        for (const p of parts) {
            if (!p.s.visible) continue;
            p.life += dt;
            if (p.life >= p.max) { p.s.visible = false; continue; }
            p.v.y -= 14 * dt;
            p.s.position.addScaledVector(p.v, dt);
            p.s.material.opacity = 1 - p.life / p.max;
        }
    }

    function setLights(n) {
        lightPods.forEach((m, i) => { const on = i < n; m.material.color.set(on ? 0xff1a1a : 0x220404); m.material.emissive.set(on ? 0xff0000 : 0x000000); m.material.emissiveIntensity = on ? 3 : 0; });
    }

    // ---- الكاميرا ----
    function camera_(dt) {
        const o = cars.get(focusId) || cars.values().next().value;
        const tight = camMode === 'chase' || camMode === 'front' || camMode === 'side' || camMode === 'heli';
        const k = 1 - Math.exp(-dt * (camMode === 'onboard' ? 30 : tight ? 9 : 4.5));
        // تغيير اللقطة أو اللاعب = قطع مباشر (مثل النقل التلفزيوني) بدل ما تنزلق الكاميرا عبر الخريطة
        const jump = lastMode !== camMode || (focusId !== lastFocus && camMode !== 'track' && camMode !== 'orbit');
        lastMode = camMode; lastFocus = focusId;
        if (jump) { shotT = 0; lowAnchor = null; shotSide = Math.random() < 0.5 ? 1 : -1; if (phase === 'race' && camMode !== 'track' && camMode !== 'orbit') cutA = 1; }
        shotT += dt;
        let targetPos, targetLook, fov = 55;
        if (camMode === 'track') {
            // المضمار كامل: من فوق بزاوية، كل الحلبة والسيارات
            targetPos = trackView.pos; targetLook = trackView.look; fov = trackView.fov;
        } else if (camMode === 'orbit' || !o) {
            // دوران حول شبكة الانطلاق
            // اللوبي: لقطة مائلة من فوق على شبكة الانطلاق، تتمايل بهدوء
            orbitT += dt * 0.25;
            // الشبكة ثلاث سيارات بكل صف (gridSlot بـf1-game.js): لقطة من فوق بزاوية تجمع كل الصفوف، شبه ثابتة
            const rows = Math.max(1, Math.ceil(cars.size / 3)), dc = -15.5 - (rows - 1) * 4.25;
            // من جهة مبنى الصيانة (المدرجات بالجهة الثانية تحجب الرؤية)
            const look = trackPoint(dc, 0), eye = trackPoint(dc + 7 + rows * 1.2, 15 + rows * 2.6 + Math.sin(orbitT) * 0.8);
            targetPos = new T.Vector3(eye.x, 15 + rows * 3.4 + Math.sin(orbitT * 0.7) * 0.5, eye.z);
            targetLook = new T.Vector3(look.x, 0.5, look.z);
            fov = 46;
            if (phase === 'finish' && o) { targetLook = o.group.position.clone().setY(1); targetPos = o.group.position.clone().add(new T.Vector3(Math.sin(orbitT * 2) * 12, 5, Math.cos(orbitT * 2) * 12)); fov = 45; }
        } else {
            const g = o.group, fwd = new T.Vector3(Math.sin(g.rotation.y), 0, Math.cos(g.rotation.y));
            const spd = g.userData.speed || 0;
            const d0 = g.userData.d, ln = g.userData.lane || 0, feel = feelOf(o);
            if (d0 != null && camMode === 'chase') {
                // مطاردة منخفضة قريبة: الأسفلت يركض تحت الكاميرا، والعدسة تتسع مع السرعة
                const push = Math.max(0, 1 - shotT / 1.2);
                const b = trackPoint(d0 - 6.2 - feel * 1.2 - push * 2.5, ln * 0.85), f = trackPoint(d0 + 22, ln * 0.5);
                const cy = g.position.y;
                targetPos = new T.Vector3(b.x, cy + 1.75 + push * 0.5, b.z); targetLook = new T.Vector3(f.x, cy + 0.8, f.z);
                fov = 56 + feel * 14;
            } else if (d0 != null && camMode === 'front') {
                // قدّام السيارة تلتفت عليها، والسيارة تقرّب من العدسة شوي شوي
                const da = d0 + Math.max(7.5, 12.5 - shotT * 1.1), a = trackPoint(da, ln + shotSide * 1.2);
                targetPos = new T.Vector3(a.x, carH(da) + 1.05, a.z); targetLook = g.position.clone().setY(g.position.y + 0.75);
                fov = 44;
            } else if (d0 != null && camMode === 'side') {
                // موازية بعدسة مقرّبة (تيلي): الخلفية تطير خلف السيارة، والكاميرا تنزلق من ورا لقدّام
                const da = d0 - 4 + shotT * 1.8, a = trackPoint(da, ln + shotSide * 10);
                targetPos = new T.Vector3(a.x, carH(da) + 1.35, a.z); targetLook = g.position.clone().setY(g.position.y + 0.8);
                fov = 30;
            } else if (d0 != null && camMode === 'low') {
                // كاميرا أرضية ثابتة على طرف المضمار قدّام السيارة: تلتفت معها وهي تمر جنبها
                if (!lowAnchor) { const da = d0 + 10 + Math.max(20, Math.min(42, (g.userData.speed || 30) * 1.3)), a = trackPoint(da, shotSide * (half + 2.5)); lowAnchor = new T.Vector3(a.x, roadH(da) + 0.55, a.z); }
                targetPos = lowAnchor.clone(); targetLook = g.position.clone().setY(g.position.y + 0.7);
                fov = Math.max(26, Math.min(58, 900 / Math.max(14, lowAnchor.distanceTo(g.position))));
            } else if (d0 != null && camMode === 'jump' && J) {
                // لقطة القفزة: كاميرا ثابتة على طرف المنصة بعد الحافة (أعلى من الطلعة — المدرجات والصيانة على الجنبين)، تلتفت مع السيارة من الطلعة لين تنزل
                if (!lowAnchor) { const a = trackPoint(J.lip + 10, shotSide * (half + 6.5)); lowAnchor = new T.Vector3(a.x, roadH(J.lip + 10) + 5.5, a.z); }
                targetPos = lowAnchor.clone(); targetLook = g.position.clone().setY(g.position.y + 1);
                fov = Math.max(24, Math.min(60, 1100 / Math.max(14, lowAnchor.distanceTo(g.position))));
            } else if (camMode === 'heli') {
                // جوية منخفضة تدور حول السيارة
                const ang = shotSide * shotT * 0.32 + (shotSide > 0 ? 2.3 : 3.9) + g.rotation.y;
                targetPos = g.position.clone().add(new T.Vector3(Math.sin(ang) * 24, 11 - Math.min(4, shotT * 0.7), Math.cos(ang) * 24));
                targetLook = g.position.clone().addScaledVector(fwd, 6).setY(g.position.y + 0.6);
                fov = 50;
            } else if (camMode === 'tv') {
                // خلف السيارة على مسار المضمار نفسه (ما تطلع الكاميرا برا الحواجز بالمنعطفات)
                if (d0 != null) {
                    const b = trackPoint(d0 - 12 - spd * 0.04, ln * 0.5), f = trackPoint(d0 + 16, ln * 0.5);
                    targetPos = new T.Vector3(b.x, carH(d0 - 12 - spd * 0.04) + 4.4, b.z); targetLook = new T.Vector3(f.x, g.position.y + 1, f.z);
                } else {
                    targetPos = g.position.clone().addScaledVector(fwd, -14).setY(6);
                    targetLook = g.position.clone().addScaledVector(fwd, 12).setY(1);
                }
                fov = 56 + Math.min(12, spd * 0.12);
            } else if (camMode === 'onboard') {
                targetPos = g.position.clone().addScaledVector(fwd, 0.15).setY(g.position.y + 1.22);
                targetLook = g.position.clone().addScaledVector(fwd, 20).setY((d0 != null ? carH(d0 + 20) : 0) + 1.0);
                fov = 72 + Math.min(10, spd * 0.12);
            } else if (camMode === 'heli') {
                targetPos = g.position.clone().addScaledVector(fwd, -45).setY(55);
                targetLook = g.position.clone().addScaledVector(fwd, 8);
                fov = 42;
            } else { // trackside: أقرب كاميرا قدام السيارة
                let best = trackCams[0], bd = Infinity;
                for (const c of trackCams) { const d = c.pos.distanceTo(g.position); if (d < bd) { bd = d; best = c; } }
                targetPos = best.pos.clone();
                targetLook = g.position.clone().setY(g.position.y + 0.9);
                fov = Math.max(12, Math.min(55, 1400 / Math.max(bd, 10)));
            }
        }
        // اللقطات السينمائية محسوبة من مسار السيارة نفسه (ناعم أصلاً)، فتلتصق فيها بدون تأخير — ما تتخلّف الكاميرا عن السيارة السريعة
        if (tight) { camPos.copy(targetPos); camLook.copy(targetLook); }
        else if (jump || camMode === 'trackside' || camMode === 'low' || camMode === 'jump') { if (jump) camPos.copy(targetPos); else camPos.lerp(targetPos, 1 - Math.exp(-dt * 20)); camLook.copy(targetLook); }
        else { camPos.lerp(targetPos, k); camLook.lerp(targetLook, camMode === 'onboard' ? k : 1 - Math.exp(-dt * 8)); }
        camFov += (fov - camFov) * (jump ? 1 : 1 - Math.exp(-dt * 3));
        // لقطة المضمار كامل بعيدة: نشيل الضباب عشان الحلبة كلها تبان
        scene.fog.near = camMode === 'track' ? 3000 : 500; scene.fog.far = camMode === 'track' ? 6000 : fogFar;
        const nearWant = camMode === 'onboard' ? 0.1 : 0.5;
        if (camera.near !== nearWant) { camera.near = nearWant; camera.updateProjectionMatrix(); }
        camera.position.copy(camPos);
        if (camMode === 'onboard' && o) camera.position.y += Math.sin(performance.now() / 30) * 0.008 * Math.min(1, (o.group.userData.speed || 0) / 40);
        // اهتزاز خفيف مع السرعة (المطاردة والأرضية لما تمر السيارة جنبها)
        landKick = Math.max(0, landKick - dt * 2.5);
        if (o && phase === 'race' && (camMode === 'chase' || camMode === 'low' || camMode === 'onboard' || landKick > 0)) {
            const t = performance.now() / 1000, near = camMode === 'low' || camMode === 'jump' ? Math.max(0, 1 - camPos.distanceTo(o.group.position) / 25) : 1;
            const a = feelOf(o) * near * (camMode === 'onboard' ? 0.012 : 0.05) + landKick * 0.12;
            camera.position.x += (Math.sin(t * 37) + Math.sin(t * 23.3)) * a; camera.position.y += (Math.sin(t * 41.7) + Math.sin(t * 29)) * a;
        }
        camera.lookAt(camLook);
        if (Math.abs(camera.fov - camFov) > 0.01) { camera.fov = camFov; camera.updateProjectionMatrix(); }
        // الظل يتبع ما تشوفه الكاميرا
        const focusP = o ? o.group.position : camLook;
        sun.target.position.copy(focusP); sun.position.copy(focusP).add(new T.Vector3(60, 120, 40));
    }

    let fogFar = 3400;
    // ---- وضع الرسوم (ضعيفة جداً / ضعيفة / متوازنة / قوية) — يتغير وقت السباق بدون إعادة تحميل ----
    function setQuality(q) {
        const Q = {
            min: { pr: 0.6, shadow: false, map: 512, decor: false, fogFar: 2400 },
            low: { pr: 0.75, shadow: false, map: 512, decor: false, fogFar: 2800 },
            balanced: { pr: 1, shadow: true, map: 1024, decor: true, fogFar: 3400 },
            high: { pr: 2, shadow: true, map: 2048, decor: true, fogFar: 3800 }
        }[{ light: 'low', cinematic: 'high' }[q] || q] || null;
        q = { light: 'low', cinematic: 'high' }[q] || q;
        if (!Q) return;
        qName = q;
        // السينمائي على الشاشات العادية (1x) يرسم بدقة 1.5x (تنعيم أوضح للحواف)، وعلى شاشات 2x بدقتها الكاملة
        const dpr = window.devicePixelRatio || 1;
        r.setPixelRatio(q === 'high' ? Math.min(2, Math.max(dpr, 1.5)) : Math.min(dpr, Q.pr));
        r.setSize(W(), H(), false);
        sun.castShadow = Q.shadow;
        if (sun.shadow.mapSize.x !== Q.map) { sun.shadow.mapSize.set(Q.map, Q.map); if (sun.shadow.map) { sun.shadow.map.dispose(); sun.shadow.map = null; } }
        decor.forEach(o => { o.visible = Q.decor; });
        fogFar = Q.fogFar;
    }
    setQuality(quality);


    // =====================================================================
    // مراسم النهاية: الثلاثة الأوائل يستعرضون قدام سياراتهم (15 ثانية)، بعدها
    // تطلع «منصة تتويج ألعاب أيمن» ويمشون لها، ويوقفون عليها بميداليات، والأول
    // يرفع الكاس ويحتفل. الشخصيات = شخصيات الأنمي المشتركة (docs/CHARACTERS.md).
    // لو ما تحمّلت الشخصيات، ceremony() ترجع false واللعبة تعرض منصة HTML العادية.
    // =====================================================================
    let VRM = null, vrmModels = null, vrmAsked = false;
    const logLine = (...a) => { try { const A = window.AymanGamesPlatform; if (A && A.log) A.log(...a); } catch (e) {} };
    function preloadCharacters() {
        if (vrmAsked) return; vrmAsked = true;
        Promise.all([import('../../js/agp-vrm-characters.js'), import('../birthday-party/rig3d.js')]).then(([V, Rg]) => {
            Rg.loadClips(new URL('../birthday-party/anims/', import.meta.url).href).catch(() => null);
            VRM = V;
            const tryLoad = () => V.loadModels().then(m => { if (m) vrmModels = m; else setTimeout(tryLoad, 8000); }).catch(() => setTimeout(tryLoad, 8000));
            tryLoad();
        }).catch(e => logLine('formula-race: characters unavailable', e));
    }
    const hashId = s0 => { let h = 2166136261; const s1 = String(s0); for (let i = 0; i < s1.length; i++) { h ^= s1.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; };
    const easeIO = x => x < 0 ? 0 : x > 1 ? 1 : x * x * (3 - 2 * x);

    // توجيه عظمة الذراع لاتجاه بإحداثيات الجسم (+Y فوق، +Z قدام، يمين الشخصية -X) — نفس rps-scene.js
    const _qa = new T.Quaternion(), _qb = new T.Quaternion(), _qr = new T.Quaternion(), _v1 = new T.Vector3(), _v2 = new T.Vector3(), _e = new T.Euler();
    const REST_R = new T.Vector3(-1, 0, 0), REST_L = new T.Vector3(1, 0, 0);
    function aimBone(rig, ry, name, dx, dy, dz) {
        const b = rig.bones[name]; if (!b || !b.parent) return;
        _qr.setFromEuler(_e.set(0, ry, 0));
        b.parent.getWorldQuaternion(_qa);
        _v1.copy(name.startsWith('Left') ? REST_L : REST_R).applyQuaternion(_qr);
        _v2.set(dx, dy, dz).normalize().applyQuaternion(_qr);
        _qb.setFromUnitVectors(_v1, _v2).multiply(_qr);
        b.quaternion.copy(_qa.invert()).multiply(_qb);
    }

    // قطعة بين نقطتين (شريط الميدالية)
    function segBox(a, b, w, mat) {
        const va = new T.Vector3(...a), vb = new T.Vector3(...b), len = va.distanceTo(vb);
        const m = new T.Mesh(new T.BoxGeometry(w, len, 0.006), mat);
        m.position.copy(va).add(vb).multiplyScalar(0.5);
        m.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), vb.clone().sub(va).normalize());
        return m;
    }
    const MEDAL = [0xf5c542, 0xc9d1dc, 0xcd7f32];
    function makeMedal(i) {
        const g = new T.Group();
        const metal = new T.MeshStandardMaterial({ color: MEDAL[i], metalness: 0.85, roughness: 0.25, emissive: MEDAL[i], emissiveIntensity: 0.12 });
        const ribbon = new T.MeshStandardMaterial({ color: 0x6d28d9, roughness: 0.6 });   // شريط الميدالية بهوية ألعاب أيمن
        g.add(segBox([0.07, 0.17, 0.05], [0.012, 0.0, 0.135], 0.028, ribbon), segBox([-0.07, 0.17, 0.05], [-0.012, 0.0, 0.135], 0.028, ribbon));
        const disc = new T.Mesh(new T.CylinderGeometry(0.05, 0.05, 0.012, 24), metal);
        disc.rotation.x = Math.PI / 2; disc.position.set(0, -0.04, 0.14); g.add(disc);
        const rim = new T.Mesh(new T.TorusGeometry(0.05, 0.006, 6, 24), metal); rim.position.copy(disc.position); g.add(rim);
        return g;
    }
    function makeTrophy() {
        const gold = new T.MeshStandardMaterial({ color: 0xf5c542, metalness: 0.9, roughness: 0.2, emissive: 0x7a5a00, emissiveIntensity: 0.25 });
        const g = new T.Group();
        const pts = [[0, 0], [0.07, 0], [0.07, 0.025], [0.025, 0.04], [0.02, 0.12], [0.05, 0.15], [0.1, 0.22], [0.115, 0.32], [0.1, 0.32]].map(([x, y]) => new T.Vector2(x, y));
        g.add(new T.Mesh(new T.LatheGeometry(pts, 20), gold));
        for (const sx of [1, -1]) { const h = new T.Mesh(new T.TorusGeometry(0.045, 0.01, 6, 14, Math.PI * 1.2), gold); h.position.set(sx * 0.115, 0.25, 0); h.rotation.z = sx > 0 ? -Math.PI * 0.6 : Math.PI * 1.6; g.add(h); }
        return g;
    }
    // منصة التتويج (بريميوم، بهوية ألعاب أيمن): كتابة قليلة —
    //  · لافتة فوق: «منصة التتويج» بس.
    //  · جدار خلفي داكن بتوهج بنفسجي وشعار ألعاب أيمن كبير بالنص (بدون نصوص مكررة).
    //  · درجات جرافيت بلوح زجاجي داكن عليه رقم معدني (ذهبي/فضي/برونزي) واسم اللاعب، وشريط LED.
    //  · أعمدة LED، كشّافات من فوق، مدافع احتفال، وممر مخملي بنفسجي بحواف ذهبية.
    const STEP_H = [1.2, 0.85, 0.6], STEP_LANE = [0, -2.35, 2.35], WALL_Z = -1.65;
    const METAL = [['#fff7d6', '#f5c542', '#9a7414'], ['#ffffff', '#cfd6df', '#7d8794'], ['#ffe0c2', '#d08a4f', '#7a4219']];
    function buildPodium(names = []) {
        const g = new T.Group();
        const graphite = new T.MeshStandardMaterial({ color: 0x1b1430, roughness: 0.32, metalness: 0.45 });
        const velvet = new T.MeshStandardMaterial({ color: 0x3b0764, roughness: 0.95 });
        const gold = new T.MeshStandardMaterial({ color: 0xe8c25a, metalness: 0.85, roughness: 0.28 });
        const floor = new T.MeshStandardMaterial({ color: 0x0c0818, roughness: 0.18, metalness: 0.6 });
        const led = new T.MeshBasicMaterial({ color: 0xa855f7 });
        const base = new T.Mesh(new T.BoxGeometry(8.8, 0.16, 3.7), floor); base.position.set(0, 0.08, 0.05); base.receiveShadow = true; g.add(base);
        const baseLed = new T.Mesh(new T.BoxGeometry(8.84, 0.03, 0.03), led); baseLed.position.set(0, 0.15, 1.9); g.add(baseLed);
        for (let i = 0; i < 3; i++) {
            const h = STEP_H[i], x = STEP_LANE[i];
            const b = new T.Mesh(new T.BoxGeometry(2.3, h, 2.2), graphite); b.position.set(x, 0.16 + h / 2, 0); b.castShadow = b.receiveShadow = true; g.add(b);
            const top = new T.Mesh(new T.BoxGeometry(2.24, 0.04, 2.14), velvet); top.position.set(x, 0.16 + h + 0.02, 0); top.receiveShadow = true; g.add(top);
            const trim = new T.Mesh(new T.BoxGeometry(2.32, 0.035, 0.05), gold); trim.position.set(x, 0.16 + h + 0.005, 1.11); g.add(trim);
            const strip = new T.Mesh(new T.BoxGeometry(2.3, 0.025, 0.025), led); strip.position.set(x, 0.18, 1.115); g.add(strip);
            // لوح زجاجي داكن: رقم معدني كبير + اسم اللاعب
            const ph = Math.min(0.95, h - 0.16), nm = names[i] ? String(names[i]) : '';
            const face = new T.Mesh(new T.PlaneGeometry(1.95, ph), new T.MeshStandardMaterial({ roughness: 0.25, metalness: 0.2, map: canvasTex(400, Math.round(400 * ph / 1.95), (ctx, w, hh) => {
                const gl = ctx.createLinearGradient(0, 0, 0, hh); gl.addColorStop(0, '#221640'); gl.addColorStop(1, '#0e0a1c');
                ctx.fillStyle = gl; roundRect(ctx, 2, 2, w - 4, hh - 4, 16); ctx.fill();
                ctx.strokeStyle = 'rgba(168,85,247,.55)'; ctx.lineWidth = 3; roundRect(ctx, 3, 3, w - 6, hh - 6, 15); ctx.stroke();
                const short = hh < 120, numY = hh * (nm ? (short ? 0.36 : 0.4) : 0.5);
                const ng = ctx.createLinearGradient(0, numY - hh * 0.3, 0, numY + hh * 0.3);
                ng.addColorStop(0, METAL[i][0]); ng.addColorStop(0.5, METAL[i][1]); ng.addColorStop(1, METAL[i][2]);
                ctx.fillStyle = ng; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
                ctx.font = `800 ${Math.round(hh * (nm ? (short ? 0.5 : 0.56) : 0.7))}px ${FONT}`;
                ctx.shadowColor = 'rgba(168,85,247,.6)'; ctx.shadowBlur = 18; ctx.fillText(String(i + 1), w / 2, numY); ctx.shadowBlur = 0;
                if (nm) {
                    ctx.direction = 'rtl'; ctx.fillStyle = '#f4f2f8';
                    let fs = Math.max(22, Math.round(hh * (short ? 0.26 : 0.17))); ctx.font = `600 ${fs}px ${FONT}`;
                    while (ctx.measureText(nm).width > w - 44 && fs > 12) { fs -= 2; ctx.font = `600 ${fs}px ${FONT}`; }
                    ctx.fillText(nm, w / 2, hh * (short ? 0.78 : 0.8));
                }
            }) }));
            face.position.set(x, 0.16 + h / 2 + 0.02, 1.106); g.add(face);
        }
        // الجدار الخلفي: توهّج بنفسجي + شعار ألعاب أيمن كبير
        const wallCv = document.createElement('canvas'); wallCv.width = 1024; wallCv.height = 380;
        const wallTex = new T.CanvasTexture(wallCv); wallTex.colorSpace = T.SRGBColorSpace; wallTex.anisotropy = 4;
        const drawWall = (L) => {
            const ctx = wallCv.getContext('2d'), w = wallCv.width, h = wallCv.height;
            ctx.fillStyle = '#0b0716'; ctx.fillRect(0, 0, w, h);
            const rg = ctx.createRadialGradient(w / 2, h * 0.45, 20, w / 2, h * 0.45, w * 0.55);
            rg.addColorStop(0, 'rgba(124,58,237,.75)'); rg.addColorStop(0.45, 'rgba(76,29,149,.35)'); rg.addColorStop(1, 'rgba(11,7,22,0)');
            ctx.fillStyle = rg; ctx.fillRect(0, 0, w, h);
            // خطوط مائلة خفيفة (نقشة بدون كتابة)
            ctx.save(); ctx.globalAlpha = 0.07; ctx.strokeStyle = '#c4b5fd'; ctx.lineWidth = 2;
            for (let x = -h; x < w; x += 34) { ctx.beginPath(); ctx.moveTo(x, h); ctx.lineTo(x + h, 0); ctx.stroke(); }
            ctx.restore();
            ctx.strokeStyle = 'rgba(232,194,90,.7)'; ctx.lineWidth = 3; ctx.strokeRect(14, 14, w - 28, h - 28);
            if (L) {
                // الشعار الكامل كبير بالنص، بتوهّج
                const k = Math.min(620 / L.img.width, 300 / L.img.height), lw = L.img.width * k, lh = L.img.height * k;
                ctx.shadowColor = 'rgba(192,132,252,.9)'; ctx.shadowBlur = 40;
                ctx.drawImage(L.img, w / 2 - lw / 2, h / 2 - lh / 2, lw, lh);
                ctx.shadowBlur = 0;
            }
            wallTex.needsUpdate = true;
        };
        drawWall(null); withLogo(drawWall);
        const wallMat = new T.MeshStandardMaterial({ map: wallTex, roughness: 0.55, emissive: 0xffffff, emissiveMap: wallTex, emissiveIntensity: 0.35 });
        const wall = new T.Mesh(new T.BoxGeometry(9.2, 3.4, 0.25), [graphite, graphite, graphite, graphite, wallMat, graphite]);
        wall.position.set(0, 0.16 + 1.7, WALL_Z); wall.castShadow = wall.receiveShadow = true; g.add(wall);
        // اللافتة فوق: «منصة التتويج» بس
        const bannerTex = canvasTex(1024, 140, (ctx, w, h) => {
            const gr = ctx.createLinearGradient(0, 0, w, 0); gr.addColorStop(0, '#2e1065'); gr.addColorStop(0.5, '#6d28d9'); gr.addColorStop(1, '#2e1065');
            ctx.fillStyle = gr; ctx.fillRect(0, 0, w, h);
            ctx.fillStyle = '#e8c25a'; ctx.fillRect(0, 0, w, 4); ctx.fillRect(0, h - 4, w, 4);
            ctx.fillStyle = '#fff'; ctx.font = `700 66px ${FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.direction = 'rtl';
            ctx.shadowColor = 'rgba(0,0,0,.4)'; ctx.shadowBlur = 8; ctx.fillText('منصة التتويج', w / 2, h / 2 + 3);
        });
        const banner = new T.Mesh(new T.BoxGeometry(9.2, 1.1, 0.26), [graphite, graphite, graphite, graphite, new T.MeshBasicMaterial({ map: bannerTex }), graphite]);
        banner.position.set(0, 0.16 + 3.4 + 0.66, WALL_Z); banner.castShadow = true; g.add(banner);
        // أعمدة جرافيت بخط LED
        for (const x of [-4.75, 4.75]) {
            const post = new T.Mesh(new T.BoxGeometry(0.3, 5.0, 0.36), graphite); post.position.set(x, 2.5, WALL_Z); post.castShadow = true; g.add(post);
            const pl = new T.Mesh(new T.BoxGeometry(0.05, 4.8, 0.05), led); pl.position.set(x, 2.5, WALL_Z + 0.19); g.add(pl);
            const cap = new T.Mesh(new T.BoxGeometry(0.36, 0.06, 0.42), gold); cap.position.set(x, 5.02, WALL_Z); g.add(cap);
        }
        // كشّافات من فوق
        const beamMat = new T.MeshBasicMaterial({ color: 0xd8b4fe, transparent: true, opacity: 0.1, blending: T.AdditiveBlending, depthWrite: false, side: T.DoubleSide });
        const beams = [];
        for (let i = 0; i < 3; i++) {
            const bh = 5.5 - STEP_H[i];
            const beam = new T.Mesh(new T.ConeGeometry(0.95, bh, 24, 1, true), beamMat);
            beam.position.set(STEP_LANE[i], 0.16 + STEP_H[i] + bh / 2, 0.15); g.add(beam); beams.push(beam);
        }
        // مدافع الاحتفال
        const cannons = [];
        for (const x of [-4.2, 4.2]) {
            const cn = new T.Mesh(new T.CylinderGeometry(0.15, 0.21, 0.72, 16), graphite);
            cn.position.set(x, 0.5, 1.45); cn.rotation.z = x < 0 ? -0.35 : 0.35; g.add(cn);
            const rim = new T.Mesh(new T.TorusGeometry(0.16, 0.03, 6, 18), gold); rim.position.set(x + (x < 0 ? 0.12 : -0.12), 0.85, 1.45); rim.rotation.x = Math.PI / 2; rim.rotation.y = x < 0 ? -0.35 : 0.35; g.add(rim);
            cannons.push(new T.Vector3(x + (x < 0 ? 0.15 : -0.15), 0.9, 1.45));
        }
        // ممر مخملي بنفسجي بحواف ذهبية
        const run = new T.Mesh(new T.PlaneGeometry(2.0, 7), velvet); run.rotation.x = -Math.PI / 2; run.position.set(0, 0.05, 1.85 + 3.5); run.receiveShadow = true; g.add(run);
        for (const x of [-1.02, 1.02]) { const e = new T.Mesh(new T.PlaneGeometry(0.05, 7), gold); e.rotation.x = -Math.PI / 2; e.position.set(x, 0.052, 1.85 + 3.5); g.add(e); }
        g.userData.beams = beams; g.userData.cannons = cannons; g.userData.led = led;
        return g;
    }

    // قصاصات احتفال (InstancedMesh وحدة)
    const CONF_N = 240;
    let confetti = null;
    function makeConfetti() {
        const m = new T.InstancedMesh(new T.PlaneGeometry(0.09, 0.14), new T.MeshBasicMaterial({ side: T.DoubleSide }), CONF_N);
        const C = [0x7c3aed, 0xffd76a, 0xa855f7, 0xc4b5fd, 0xf472b6, 0xffffff], col = new T.Color();
        const st = [];
        for (let i = 0; i < CONF_N; i++) { m.setColorAt(i, col.setHex(C[i % C.length])); st.push({ x: 0, y: -99, z: 0, vy: 0, rx: 0, ry: 0, s: 0 }); }
        m.frustumCulled = false; m.count = CONF_N;
        return { mesh: m, st };
    }
    const _m4 = new T.Matrix4(), _q4 = new T.Quaternion(), _p4 = new T.Vector3(), _s4 = new T.Vector3(1, 1, 1);
    function tickConfetti(dt, center, on) {
        if (!confetti) return;
        const { mesh, st } = confetti;
        for (let i = 0; i < CONF_N; i++) {
            const c = st[i];
            if (c.y < 0) { if (!on) { c.y = -99; } else { c.x = center.x + (Math.random() - 0.5) * 12; c.z = center.z + (Math.random() - 0.5) * 8; c.y = 7 + Math.random() * 6; c.vy = 1.2 + Math.random() * 1.6; c.s = Math.random() * 6; } }
            if (c.y > -50) { c.y -= c.vy * dt; c.s += dt * 4; }
            _q4.setFromEuler(_e.set(c.s, c.s * 0.7, c.s * 0.3));
            _p4.set(c.x + Math.sin(c.s) * 0.15, c.y, c.z);
            mesh.setMatrixAt(i, _m4.compose(_p4, _q4, _s4));
        }
        mesh.instanceMatrix.needsUpdate = true;
    }


    // ---- بدلة فورمولا للشخصية: نعيد تلوين الملابس بخامة الموديل بلون الفريق ----
    // الموديل جسم واحد بخامة وحدة (الجسم + اللبس + الشعر). نصنّف كل مثلث حسب العظمة اللي تحرّكه:
    // جذع/أذرع/أرجل = البدلة، اليدين = قفازات، القدمين = بوت سباق، الراس والرقبة (والشعر) ما تتغيّر.
    // التنورة (عظام ثانوية تحت الورك/الأرجل) تنشال عشان تصير بدلة كاملة.
    const SUIT_CACHE = {};
    function suitAnalysis(model, mesh) {
        if (SUIT_CACHE[model.kind]) return SUIT_CACHE[model.kind];
        const human = {}; for (const [hb, nm] of Object.entries(model.rawNames)) human[nm] = hb;
        const catOfHuman = hb => /head|neck|eye|jaw/i.test(hb) ? 0 : /Hand|Thumb|Index|Middle|Ring|Little/.test(hb) ? 2 : /Foot|Toes/.test(hb) ? 3 : /UpperLeg|LowerLeg/.test(hb) ? 4 : 1;
        // 0 راس (بدون تغيير) · 1 بدلة · 2 قفاز · 3 بوت · 4 بدلة الأرجل · 5 تنورة (تنشال)
        const boneCat = mesh.skeleton.bones.map(b => {
            let n = b, secondary = !human[b.name];
            while (n && !human[n.name]) n = n.parent;
            if (!n) return 0;
            const hb = human[n.name], c = catOfHuman(hb);
            if (secondary && (hb === 'hips' || /UpperLeg|LowerLeg/.test(hb))) return 5;
            return c;
        });
        const g = mesh.geometry, si = g.attributes.skinIndex, sw = g.attributes.skinWeight, idx = g.index.array;
        const vCat = new Uint8Array(si.count);
        for (let v = 0; v < si.count; v++) {
            let best = 0, bw = -1;
            for (let k = 0; k < 4; k++) { const w = sw.getComponent(v, k); if (w > bw) { bw = w; best = si.getComponent(v, k); } }
            vCat[v] = boneCat[best] || 0;
        }
        const tri = new Uint8Array(idx.length / 3), keep = [];
        for (let t = 0; t < tri.length; t++) {
            const a = vCat[idx[t * 3]], b = vCat[idx[t * 3 + 1]], c = vCat[idx[t * 3 + 2]];
            const cat = (a === b || a === c) ? a : (b === c ? b : a);
            tri[t] = cat;
            if (cat !== 5) keep.push(idx[t * 3], idx[t * 3 + 1], idx[t * 3 + 2]);
        }
        const noSkirt = g.clone(); noSkirt.setIndex(keep);
        // مجموعات المواد (المادة الأساسية + الحدود) تغطي الفهرس كامل: نحدّث عددها بعد شيل التنورة
        if (noSkirt.groups.length) noSkirt.groups.forEach(gr => { gr.start = 0; gr.count = keep.length; });
        return (SUIT_CACHE[model.kind] = { tri, noSkirt, texByColor: {} });
    }
    function suitTexture(an, mesh, srcTex, color) {
        if (an.texByColor[color]) return an.texByColor[color];
        const img = srcTex.image, W = img.width, H = img.height;
        const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
        const ctx = cv.getContext('2d'); ctx.drawImage(img, 0, 0);
        // قناع: نرسم مثلثات كل فئة بإحداثيات الخامة
        const mk = document.createElement('canvas'); mk.width = W; mk.height = H;
        const mx = mk.getContext('2d');
        const uv = mesh.geometry.attributes.uv, idx = mesh.geometry.index.array;
        const FILL = ['', '#ff0000', '#00ff00', '#0000ff', '#ffff00'];
        for (let cat = 1; cat <= 4; cat++) {
            mx.fillStyle = mx.strokeStyle = FILL[cat]; mx.lineWidth = 2; mx.beginPath();
            for (let t = 0; t < an.tri.length; t++) {
                if (an.tri[t] !== cat) continue;
                for (let k = 0; k < 3; k++) { const v = idx[t * 3 + k], x = uv.getX(v) * W, y = uv.getY(v) * H; if (k) mx.lineTo(x, y); else mx.moveTo(x, y); }
                mx.closePath();
            }
            mx.fill(); mx.stroke();
        }
        const d = ctx.getImageData(0, 0, W, H), m = mx.getImageData(0, 0, W, H).data, px = d.data;
        const team = new T.Color(color), dark = team.clone().multiplyScalar(0.62), glove = new T.Color(0x22252c), boot = new T.Color(0x15171c);
        // بدلة بلونين: الجذع والأذرع بلون الفريق، والأرجل أغمق (مثل بدل الفورمولا)
        const TINT = [null, team, glove, boot, dark];
        // متوسط الإضاءة بكل فئة (نحافظ على الطيّات والتفاصيل كظل خفيف)
        const sum = [0, 0, 0, 0, 0], cnt = [0, 0, 0, 0, 0], catAt = new Uint8Array(W * H);
        for (let i = 0, p = 0; i < px.length; i += 4, p++) {
            const r = m[i], g2 = m[i + 1], b = m[i + 2]; if (m[i + 3] < 128) continue;
            const c = r > 128 && g2 > 128 ? 4 : r > 128 ? 1 : g2 > 128 ? 2 : b > 128 ? 3 : 0;
            if (!c) continue; catAt[p] = c;
            const L = (0.3 * px[i] + 0.59 * px[i + 1] + 0.11 * px[i + 2]) / 255; sum[c] += L; cnt[c]++;
        }
        for (let i = 0, p = 0; i < px.length; i += 4, p++) {
            const c = catAt[p]; if (!c) continue;
            const L = (0.3 * px[i] + 0.59 * px[i + 1] + 0.11 * px[i + 2]) / 255, avg = cnt[c] ? sum[c] / cnt[c] : 0.5;
            const sh = Math.max(0.68, Math.min(1.12, 0.92 + (L - avg) * 0.55));
            const col = TINT[c];
            px[i] = Math.min(255, col.r ** (1 / 2.2) * 255 * sh); px[i + 1] = Math.min(255, col.g ** (1 / 2.2) * 255 * sh); px[i + 2] = Math.min(255, col.b ** (1 / 2.2) * 255 * sh);
        }
        ctx.putImageData(d, 0, 0);
        const tex = new T.CanvasTexture(cv);
        tex.flipY = srcTex.flipY; tex.colorSpace = srcTex.colorSpace; tex.wrapS = srcTex.wrapS; tex.wrapT = srcTex.wrapT; tex.anisotropy = 4;
        return (an.texByColor[color] = tex);
    }
    let _patchTex = null;
    function patchTexture() {
        return _patchTex || (_patchTex = canvasTex(256, 84, (ctx, w, h) => {
            ctx.fillStyle = '#ffffff'; roundRect(ctx, 2, 2, w - 4, h - 4, 14); ctx.fill();
            ctx.fillStyle = '#7c3aed'; ctx.font = `800 40px ${FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.direction = 'rtl';
            ctx.fillText('ألعاب أيمن', w / 2, h / 2 + 2);
        }));
    }
    function dressRacingSuit(rig, model, color) {
        try {
            // الجسم ممكن تكون مادته وحدة أو مصفوفة (الولد فيه مادة حدود Outline إضافية)
            let mesh = null;
            rig.root.traverse(o => { if (!mesh && o.isSkinnedMesh && (o.name === 'Body' || [].concat(o.material).some(m => /Body/i.test(m.name || '')))) mesh = o; });
            const mats = mesh ? [].concat(mesh.material) : [];
            const main = mats.find(m => m.map && m.map.image);
            if (!mesh || !main) return false;
            const an = suitAnalysis(model, mesh);
            const tex = suitTexture(an, mesh, main.map, color);
            const cloned = mats.map(m => { const c = m.clone(); if (c.map) c.map = tex; if ('shadeMultiplyTexture' in c && c.shadeMultiplyTexture) c.shadeMultiplyTexture = tex; return c; });
            mesh.material = Array.isArray(mesh.material) ? cloned : cloned[0];
            mesh.geometry = an.noSkirt;
            rig.__suitMats = cloned;
            // رقعة الراعي على الصدر
            const chest = rig.bones.Spine2 || rig.bones.Spine1;
            if (chest) {
                const patch = new T.Mesh(new T.PlaneGeometry(0.17, 0.055), new T.MeshBasicMaterial({ map: patchTexture(), transparent: true }));
                patch.position.set(0, 0.075, 0.13); patch.rotation.x = -0.12; chest.add(patch); rig.__patch = patch;
            }
            return true;
        } catch (e) { logLine('formula-race: racing suit failed', e); return false; }
    }


    let cer = null;
    const D_CAR = 22, D_CHAR = 27, D_POD = 33, CAR_LANE = [0, -4.5, 4.5];
    /** يبدأ المراسم. list: [{id, name, color, character}] بالترتيب (الأول، الثاني، الثالث). */
    function ceremony(list, cb = {}) {
        if (!VRM || !vrmModels || cer) return false;
        const top = list.slice(0, 3).filter(c => cars.has(c.id));
        if (!top.length) return false;
        const group = new T.Group(); scene.add(group);
        const pb = trackPoint(D_POD, 0);
        const podium = buildPodium(top.map(c => c.name)); podium.position.set(pb.x, 0, pb.z); podium.rotation.y = pb.heading; podium.scale.set(1, 0.001, 1); podium.visible = false; group.add(podium);
        const ids = new Set(top.map(c => c.id));
        for (const [id, o] of cars) o.group.visible = ids.has(id);
        const chars = top.map((c, i) => {
            const o = cars.get(c.id), cp = trackPoint(D_CAR, CAR_LANE[i]);
            o.group.position.set(cp.x, 0, cp.z); o.group.rotation.y = cp.heading; o.group.rotation.x = 0;
            o.flame.visible = o.ring.visible = o.dome.visible = false; o.helmet.visible = false;
            const lk = c.characterLook, kind = lk && (lk.girl === 0 || lk.girl === 1) ? (lk.girl ? 'girl' : 'boy') : c.character === 'boy' ? 'boy' : c.character === 'girl' ? 'girl' : (hashId(c.id) % 2 ? 'boy' : 'girl');
            const rig = VRM.makeVrmRig(vrmModels[kind], { n: hashId(c.id), look: lk || null });   // شكل اللاعب من البروفايل، وإلا شكل ثابت من id
            dressRacingSuit(rig, vrmModels[kind], c.color);
            const p = trackPoint(D_CHAR, CAR_LANE[i]);
            rig.root.position.set(p.x, 0, p.z); rig.root.rotation.y = p.heading;
            rig.root.traverse(m => { if (m.isMesh) m.castShadow = true; });
            group.add(rig.root);
            rig.play(i === 0 ? 'win' : i === 1 ? 9 : 10); rig.mood('laugh');
            const tag = makeNameTag({ name: (i + 1) + ' · ' + c.name, color: c.color }); tag.visible = true; tag.scale.set(1.9, 1.9 * 112 / 512, 1); tag.position.y = 2.0 * (VRM.CHAR_SIZE || 1); rig.root.add(tag);
            return { c, rig, i, tag, ry: p.heading, state: 'show', from: null, to: null, walkT: 0, hopT: 0 };
        });
        confetti = confetti || makeConfetti(); group.add(confetti.mesh);
        cer = { t: 0, chars, group, podium, pb, cb, stage: 'show', camSeg: '', landed: 0 };
        if (cb.onStage) cb.onStage('show');
        return true;
    }
    function stopCeremony() {
        if (!cer) return;
        cer.chars.forEach(ch => { ch.tag.material.map.dispose(); ch.tag.material.dispose(); if (ch.rig.__suitMats) ch.rig.__suitMats.forEach(m => m.dispose()); if (ch.rig.__patch) { ch.rig.__patch.geometry.dispose(); ch.rig.__patch.material.dispose(); } ch.rig.dispose(); });
        cer.group.traverse(o => { if (o === confetti?.mesh) return; if (o.isMesh) { o.geometry.dispose(); [].concat(o.material).forEach(m => { if (m.map) m.map.dispose(); m.dispose(); }); } });
        if (confetti) cer.group.remove(confetti.mesh);
        tickConfetti(0, new T.Vector3(), false);
        scene.remove(cer.group);
        for (const [, o] of cars) { o.group.visible = true; o.helmet.visible = true; }
        cer = null;
    }
    function tickCeremony(dt) {
        cer.t += dt;
        const t = cer.t;
        // المنصة تطلع من الأرض بعد الاستعراض
        if (t >= 15 && cer.stage === 'show') {
            cer.stage = 'walk'; cer.podium.visible = true;
            cer.chars.forEach(ch => {
                ch.state = 'wait'; ch.walkT = -ch.i * 0.3;
                // يلفّون من جنب جدار الرعاة ويطلعون الدرجة من قدّام
                const side = ch.i === 2 ? 1 : -1, P0 = (d, lane) => { const q = trackPoint(d, lane); return new T.Vector3(q.x, 0, q.z); };
                ch.path = [P0(D_POD - 3.0, side * 6.0), P0(D_POD + 2.9, side * 6.0), P0(D_POD + 2.0, STEP_LANE[ch.i])];
                ch.to = ch.path[ch.path.length - 1];
                ch.tag.visible = false;
            });
            if (cer.cb.onStage) cer.cb.onStage('walk');
        }
        if (cer.stage !== 'show') { const k = easeIO((t - 15) / 1.2); cer.podium.scale.set(1, Math.max(0.001, k), 1); }
        for (const ch of cer.chars) {
            const { rig } = ch;
            if (ch.state === 'wait' || ch.state === 'walk') {
                ch.walkT += dt;
                if (ch.walkT > 0.9) {
                    if (ch.state === 'wait') { ch.state = 'walk'; rig.play(1); rig.setSpeed(2.5); rig.mood('smile'); }
                    const goal = ch.path[0], dir = goal.clone().sub(rig.root.position); dir.y = 0;
                    const dist = dir.length(), stepLen = 2.5 * dt;
                    if (dist <= stepLen) {
                        rig.root.position.copy(goal); ch.path.shift();
                        if (!ch.path.length) { ch.state = 'hop'; ch.hopT = 0; rig.play(0); }
                    } else {
                        rig.root.position.addScaledVector(dir.normalize(), stepLen);
                        let dh = Math.atan2(dir.x, dir.z) - rig.root.rotation.y; while (dh > Math.PI) dh -= 2 * Math.PI; while (dh < -Math.PI) dh += 2 * Math.PI;
                        rig.root.rotation.y += dh * (1 - Math.exp(-dt * 10));
                    }
                }
            } else if (ch.state === 'hop') {
                // قفزة على درجته
                ch.hopT += dt / 0.5;
                const k = Math.min(1, ch.hopT), top = trackPoint(D_POD, STEP_LANE[ch.i]);
                const y = 0.16 + STEP_H[ch.i];
                rig.root.position.set(ch.to.x + (top.x - ch.to.x) * k, y * k + Math.sin(k * Math.PI) * 0.6, ch.to.z + (top.z - ch.to.z) * k);
                rig.root.rotation.y = ch.ry;
                if (k >= 1) {
                    ch.state = 'podium'; cer.landed++;
                    const chest = rig.bones.Spine2 || rig.bones.Spine1 || rig.bones.Spine;
                    if (chest) { ch.medal = makeMedal(ch.i); chest.add(ch.medal); }
                    if (ch.i === 0 && rig.bones.RightHand) { ch.trophy = makeTrophy(); ch.trophy.rotation.z = Math.PI / 2; ch.trophy.position.set(-0.09, 0, 0.03); rig.bones.RightHand.add(ch.trophy); }
                    rig.play(ch.i === 0 ? 6 : ch.i === 1 ? 4 : 3); rig.mood('laugh');
                    burstAt(rig.root.position.clone().setY(y + 1.6), MEDAL[ch.i], 30);
                    if (cer.landed === cer.chars.length) { cer.stage = 'podium'; cer.podiumAt = t; if (cer.cb.onStage) cer.cb.onStage('podium'); }
                }
            }
            rig.update(dt);
            if (ch.state === 'podium') {
                rig.root.updateMatrixWorld(true);
                if (ch.i === 0) {
                    // الأول يرفع الكاس ويهزّه مع الاحتفال، واليد الثانية قبضة لفوق
                    const pump = Math.sin(t * 5) * 0.12;
                    aimBone(rig, ch.ry, 'RightArm', -0.25, 1, 0.12); rig.root.updateMatrixWorld(true);
                    aimBone(rig, ch.ry, 'RightForeArm', -0.08 + pump * 0.3, 1, 0.12 + pump);
                    aimBone(rig, ch.ry, 'LeftArm', 0.5, 0.75, 0.25); rig.root.updateMatrixWorld(true);
                    aimBone(rig, ch.ry, 'LeftForeArm', 0.15, 1, 0.2);
                    rig.gesture('Left', 'rock');
                }
            }
            rig.sync();
        }
        // ألعاب نارية وقصاصات على المنصة
        // الكشّافات تنبض، والـ LED يتلوّن بين درجات البنفسجي
        const ud = cer.podium.userData;
        if (cer.podium.visible && ud.beams) {
            const pulse = cer.stage === 'podium' ? 0.1 + Math.sin(t * 3) * 0.04 : 0.05;
            ud.beams.forEach((bm, i) => { bm.material.opacity = pulse; bm.rotation.y = t * 0.3 + i; });
            ud.led.color.setHSL(0.76 + Math.sin(t * 1.5) * 0.05, 0.85, 0.62);
        }
        if (cer.stage === 'podium') {
            const u = t - cer.podiumAt;
            // مدافع الاحتفال: دفعة من الجنبين كل 2.2 ثانية
            if (Math.floor(u / 2.2) !== Math.floor((u - dt) / 2.2) && ud.cannons) {
                ud.cannons.forEach(v => { const w = cer.podium.localToWorld(v.clone()); burstAt(w, [0xffd76a, 0xa855f7, 0xffffff][Math.floor(u / 2.2) % 3], 22); });
            }
            if (Math.floor(u / 1.1) !== Math.floor((u - dt) / 1.1)) {
                const side = (Math.floor(u / 1.1) % 3) - 1, p = trackPoint(D_POD - 3, side * 4);
                burstAt(new T.Vector3(p.x, 8 + Math.random() * 3, p.z), [0xffd76a, 0xa855f7, 0xc4b5fd, 0xf472b6][Math.floor(u) % 4], 26);
            }
        }
        tickConfetti(dt, cer.pb, cer.stage === 'podium');
    }
    // الكاميرا: لقطة واسعة ← قريبة على الثالث ← الثاني ← الأول ← واسعة · بعدها المنصة
    function ceremonyCamera(dt) {
        const t = cer.t, P = (d, lane, y) => { const q = trackPoint(d, lane); return new T.Vector3(q.x, y, q.z); };
        let seg, pos, look, fov = 48;
        const headOf = i => { const ch = cer.chars[i] || cer.chars[0]; return ch.rig.root.position.clone().setY(ch.rig.root.position.y + 1.4); };
        if (t < 15) {
            if (t < 4 || !cer.chars[1]) { seg = 'wide'; pos = P(D_CHAR + 11 - t * 0.5, Math.sin(t * 0.4) * 3, 2.6); look = P(D_CHAR - 1, 0, 1.1); }
            else if (t < 7 && cer.chars[2]) { seg = 'c3'; const h = headOf(2); pos = P(D_CHAR + 3.6 - (t - 4) * 0.25, CAR_LANE[2] + 0.8, 1.55); look = h; fov = 40; }
            else if (t < 10 && cer.chars[1]) { seg = 'c2'; const h = headOf(1); pos = P(D_CHAR + 3.6 - (t - 7) * 0.25, CAR_LANE[1] - 0.8, 1.55); look = h; fov = 40; }
            else if (t < 13) { seg = 'c1'; const h = headOf(0); pos = P(D_CHAR + 3.4 - (t - 10) * 0.25, 0.6, 1.5); look = h; fov = 40; }
            else { seg = 'wide2'; pos = P(D_CHAR + 14 + (t - 13) * 1.2, 0, 4 + (t - 13) * 0.4); look = P(D_CHAR - 2, 0, 1.2); }
        } else {
            const u = cer.stage === 'podium' ? t - cer.podiumAt : -1;
            if (u < 0 || u > 11) {
                seg = 'pod'; const a = Math.sin(t * 0.25) * 0.35;
                const c = cer.pb, f = new T.Vector3(Math.sin(c.heading + a), 0, Math.cos(c.heading + a));
                pos = new T.Vector3(c.x, 4.2, c.z).addScaledVector(f, 13); look = new T.Vector3(c.x, 2.2, c.z);
            } else if (u < 5.5) {
                seg = 'pod1'; const h = headOf(0);
                pos = P(D_POD + 4.4, 0.6 + Math.sin(u * 0.5) * 0.4, h.y + 0.4); look = h.clone().setY(h.y + 0.35); fov = 44;
            } else {
                seg = 'podw'; pos = P(D_POD + 9, -2 + (u - 5.5) * 0.7, 3.4); look = P(D_POD, 0, 2.1); fov = 46;
            }
        }
        const cut = seg !== cer.camSeg; cer.camSeg = seg;
        if (cut) { camPos.copy(pos); camLook.copy(look); camFov = fov; }
        else { const k = 1 - Math.exp(-dt * 3); camPos.lerp(pos, k); camLook.lerp(look, k); camFov += (fov - camFov) * k; }
        scene.fog.near = 400; scene.fog.far = fogFar;
        if (camera.near !== 0.1) { camera.near = 0.1; camera.updateProjectionMatrix(); }
        camera.position.copy(camPos); camera.lookAt(camLook);
        if (Math.abs(camera.fov - camFov) > 0.01) { camera.fov = camFov; camera.updateProjectionMatrix(); }
        const c = cer.pb; sun.target.position.set(c.x, 0, c.z); sun.position.set(c.x + 60, 120, c.z + 40);
    }
    function burstAt(pos, color, n) {
        for (let i = 0; i < n; i++) {
            const p = parts[partIdx++ % parts.length];
            p.s.visible = true; p.s.material.color.set(color);
            p.s.position.copy(pos).add(tmp.set((Math.random() - 0.5) * 1.2, Math.random() * 0.6, (Math.random() - 0.5) * 1.2));
            p.v.set((Math.random() - 0.5) * 10, 2 + Math.random() * 7, (Math.random() - 0.5) * 10);
            p.life = 0; p.max = 0.8 + Math.random() * 0.8; p.s.scale.setScalar(1.1);
        }
    }

    // ---- الحلقة ----
    const clock = new T.Clock();
    let raf = 0, running = true;
    function loop() {
        if (!running) return;
        raf = requestAnimationFrame(loop);
        const dt = Math.min(clock.getDelta(), 0.05);
        if (cer) { tickCeremony(dt); tickParts(dt); ceremonyCamera(dt); }
        else { applyStates(dt); sparks(dt); tickParts(dt); camera_(dt); }
        tickSky(dt);
        updatePins();
        r.render(scene, camera);
        drawFx(dt);
    }
    loop();
    const ro = new ResizeObserver(() => { r.setSize(W(), H(), false); camera.aspect = W() / H(); camera.updateProjectionMatrix(); });
    ro.observe(el);
    const onVis = () => { if (document.hidden) { running = false; cancelAnimationFrame(raf); } else if (!running) { running = true; clock.getDelta(); loop(); } };
    document.addEventListener('visibilitychange', onVis);

    return {
        setCars, update, burst, setLights, setQuality, ceremony, stopCeremony,
        get ceremonyOn() { return !!cer; },
        /** حالة الرسوم الحالية (للفحص): دقة البكسل، الظلال، حجم خريطة الظل، الطبيعة، مدى الرؤية. */
        stats() { return { pixelRatio: r.getPixelRatio(), shadows: sun.castShadow, shadowMap: sun.shadow.mapSize.x, decor: decor.every(o => o.visible), fogFar, drawCalls: r.info.render.calls, triangles: r.info.render.triangles }; },
        setCamera(mode, id) { camMode = phase === 'finish' ? 'orbit' : mode; if (id) focusId = id; },
        setPhase(p) { phase = p; if (p === 'race') preloadCharacters(); },
        stop() {
            stopCeremony();
            pinLayer.remove(); fxCv.remove();
            running = false; cancelAnimationFrame(raf); ro.disconnect();
            document.removeEventListener('visibilitychange', onVis);
            scene.traverse(o => { o.geometry?.dispose(); [].concat(o.material || []).forEach(m => { for (const k in m) if (m[k]?.isTexture) m[k].dispose(); m.dispose(); }); });
            r.dispose(); r.domElement.remove();
        }
    };
}
