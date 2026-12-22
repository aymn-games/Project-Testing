// «نطحة» — مجسّمات الغنم (مبنية بالكود، بدون ملفات): كبش المبارزة المفصّل، وغنمة القطيع الخفيفة (InstancedMesh).
import * as T from 'three';

const V = (x, y, z) => new T.Vector3(x, y, z);
const damp = (a, b, k) => a + (b - a) * k;

/** يدمج أشكال ملوّنة بمجسّم واحد (ألوان على الرؤوس) = أمر رسم واحد. */
export class Baker {
    constructor() { this.P = []; this.N = []; this.C = []; }
    add(g, color, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) {
        g = g.index ? g.toNonIndexed() : g;
        g.applyMatrix4(new T.Matrix4().compose(V(x, y, z), new T.Quaternion().setFromEuler(new T.Euler(rx, ry, rz)), V(sx, sy, sz)));
        const c = new T.Color(color), p = g.attributes.position.array, n = g.attributes.normal.array;
        for (let i = 0; i < p.length; i += 3) { this.P.push(p[i], p[i + 1], p[i + 2]); this.N.push(n[i], n[i + 1], n[i + 2]); this.C.push(c.r, c.g, c.b); }
        g.dispose(); return this;
    }
    box(w, h, d, c, ...at) { return this.add(new T.BoxGeometry(w, h, d), c, ...at); }
    cyl(a, b, h, s, c, ...at) { return this.add(new T.CylinderGeometry(a, b, h, s), c, ...at); }
    geo() {
        const g = new T.BufferGeometry();
        g.setAttribute('position', new T.Float32BufferAttribute(this.P, 3)); g.setAttribute('normal', new T.Float32BufferAttribute(this.N, 3)); g.setAttribute('color', new T.Float32BufferAttribute(this.C, 3));
        this.P = this.N = this.C = null; return g;
    }
}

/** صوف: كرة ممدودة سطحها كتل مدوّرة متلاصقة. n عدد الكتل، h بروزها. */
export function woolGeo(rx, ry, rz, n, h, sw = 56, sh = 40) {
    const g = new T.SphereGeometry(1, sw, sh); g.rotateX(Math.PI / 2);   // القطبين قدّام وورا عشان خط الالتحام ما يبان
    const dirs = []; for (let i = 0; i < n; i++) { const y = 1 - 2 * (i + .5) / n, r = Math.sqrt(1 - y * y), a = i * 2.39996 + Math.sin(i * 7.3) * .12; dirs.push(V(Math.cos(a) * r, y, Math.sin(a) * r)); }
    const p = g.attributes.position, v = V(), R = 2.15 / Math.sqrt(n);
    for (let i = 0; i < p.count; i++) {
        v.fromBufferAttribute(p, i).normalize(); let d = 9; for (const u of dirs) d = Math.min(d, v.distanceToSquared(u));
        const k = 1 + h * Math.sqrt(Math.max(0, 1 - d / (R * R)));
        p.setXYZ(i, v.x * rx * k, v.y * ry * k, v.z * rz * k);
    }
    g.computeVertexNormals();
    // توحيد النواعم على خط الالتحام
    const N = g.attributes.normal, W = sw + 1; for (let y = 0; y <= sh; y++) { const a = y * W, b = a + sw, q = V(N.getX(a) + N.getX(b), N.getY(a) + N.getY(b), N.getZ(a) + N.getZ(b)).normalize(); N.setXYZ(a, q.x, q.y, q.z); N.setXYZ(b, q.x, q.y, q.z); }
    return g;
}
const ball = (w = 20, h = 14) => new T.SphereGeometry(1, w, h);

/** قرن ملفوف: يطلع من فوق الراس، يلف ورا وتحت، وطرفه قدّام. */
function hornGeo(s) {
    const SEG = 72, RAD = 12, pos = [], idx = [], P = t => { const a = 1.35 + t * 6.0, R = .33 - t * .1; return V(s * (.15 + .1 * Math.sin(Math.min(1, t * 3) * 1.57) + t * .3), .2 + Math.sin(a) * R, -.02 + Math.cos(a) * R); };
    for (let i = 0; i <= SEG; i++) {
        const t = i / SEG, c = P(t), d = P(t + .004).sub(P(t - .004)).normalize(), u = V(s, 0, 0).addScaledVector(d, -d.x * s).normalize(), w = V().crossVectors(d, u);
        const r = (.125 * Math.pow(1 - t, .62) + .006) * (1 + .11 * Math.sin(t * 105) * (1 - t));
        for (let j = 0; j <= RAD; j++) { const a = j / RAD * Math.PI * 2, q = c.clone().addScaledVector(u, Math.cos(a) * r).addScaledVector(w, Math.sin(a) * r); pos.push(q.x, q.y, q.z); }
    }
    for (let i = 0; i < SEG; i++) for (let j = 0; j < RAD; j++) { const a = i * (RAD + 1) + j, b = a + RAD + 1; idx.push(a, a + 1, b, b, a + 1, b + 1); }
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals(); return g;
}

/**
 * كبش المبارزة. وجهه لـ+Z.
 * state: idle · walk · run · paw · charge (يركض وراسه نازل) · lock (قرون بقرون) · fly (طاير من النطحة) · down (طايح) · win
 */
export function makeRam({ lite, wool = '#f4ead6', face = '#7a4526', horn = '#c9b083', band = '#c0262d' } = {}) {
    const wool3 = (a, b, c, n, h, sw = 56, sh = 40) => woolGeo(a, b, c, n, h, ...(lite ? [Math.ceil(sw * .5), Math.ceil(sh * .5)] : [sw, sh]));   // lite: «ضعيفة جداً»
    const g = new T.Group(), rig = new T.Group(), body = new T.Group(); g.add(rig); rig.add(body);
    const M = (c, r = .85, o = {}) => new T.MeshStandardMaterial({ color: c, roughness: r, ...o });
    const mW = M(wool, .96), mF = M(face, .72), mH = M(horn, .5, { side: T.DoubleSide }), mK = M('#241812', .45), mE = M('#fffdf6', .25), mP = M('#120b08', .15), mB = M(band, .6), mG = M('#e8b23a', .28, { metalness: .75 }), mN = M(new T.Color(face).multiplyScalar(.55), .5);
    const put = (geo, m, par, x = 0, y = 0, z = 0, sx = 1, sy = 1, sz = 1) => { const o = new T.Mesh(geo, m); o.position.set(x, y, z); o.scale.set(sx, sy, sz); o.castShadow = true; par.add(o); return o; };

    body.position.y = 1.02;                                             // مركز الجسم
    put(wool3(.57, .55, .82, 84, .2, 72, 52), mW, body, 0, .06, -.05).receiveShadow = true;
    put(wool3(.43, .47, .42, 46, .17, 40, 28), mW, body, 0, .24, .66);   // الصدر والرقبة
    const tail = new T.Group(); tail.position.set(0, .2, -.86); body.add(tail);
    put(wool3(.34, .36, .2, 30, .16, 30, 20), mW, tail, 0, -.16, -.04); put(wool3(.12, .17, .1, 10, .16, 16, 12), mW, tail, 0, -.52, -.03);   // اللية

    // الراس
    const neck = new T.Group(); neck.position.set(0, .4, .86); body.add(neck);
    const head = new T.Group(); neck.add(head); head.position.set(0, .16, .1);
    put(ball(28, 20), mF, head, 0, .1, .1, .27, .29, .32);
    put(ball(26, 18), mF, head, 0, -.02, .36, .185, .2, .34).rotation.x = .28;
    put(ball(20, 14), mF, head, 0, .08, .34, .125, .17, .3).rotation.x = .42;   // الأنف المقوّس
    put(ball(18, 12), mN, head, 0, -.075, .655, .115, .085, .07);
    for (const s of [-1, 1]) put(ball(8, 6), mK, head, s * .05, -.065, .715, .02, .03, .014);
    const jaw = new T.Group(); jaw.position.set(0, -.12, .2); head.add(jaw); put(ball(18, 12), mF, jaw, 0, -.03, .2, .13, .075, .25);
    put(wool3(.22, .15, .2, 20, .22, 26, 18), mW, head, 0, .36, .1);          // غرّة الصوف
    const eyes = [], lids = [], ears = [];
    for (const s of [-1, 1]) {
        const e = new T.Group(); e.position.set(s * .2, .15, .31); e.rotation.y = s * .72; head.add(e);
        put(ball(18, 14), mE, e, 0, 0, 0, .082, .095, .06); put(ball(14, 10), mP, e, -s * .018, -.008, .044, .044, .056, .026); put(ball(8, 6), mE, e, -s * .035, .022, .068, .013, .013, .008);
        const l = put(new T.SphereGeometry(1, 18, 10, 0, Math.PI * 2, 0, Math.PI / 2), mN, e, 0, .02, .002, .096, .1, .078); l.rotation.set(.25, 0, s * .42); lids.push(l); eyes.push(e);
        const er = new T.Group(); er.position.set(s * .25, .1, .06); head.add(er); const em = put(ball(14, 10), mF, er, s * .1, -.15, .02, .055, .2, .1); em.rotation.z = s * .5; ears.push(er);
        put(hornGeo(s), mH, head, 0, .13, .04);
    }
    // طوق الفريق والجرس
    const col = put(new T.TorusGeometry(.43, .06, 10, 40), mB, body, 0, .36, .84, 1, 1.1, 1.2); col.rotation.x = -.5;
    const bell = new T.Group(); bell.position.set(0, -.02, 1.16); body.add(bell); put(new T.CylinderGeometry(.05, .1, .15, 14), mG, bell, 0, -.06, 0); put(ball(10, 8), mG, bell, 0, -.14, 0, .035, .035, .035);

    // الأرجل: [قدّام يسار، قدّام يمين، ورا يسار، ورا يمين]
    const legs = [[.27, .5], [-.27, .5], [.29, -.52], [-.29, -.52]].map(([x, z]) => {
        const hip = new T.Group(); hip.position.set(x, -.25, z); body.add(hip); put(wool3(.17, .24, .19, 14, .16, 20, 14), mW, hip, 0, -.04, 0);
        put(new T.CylinderGeometry(.088, .066, .4, 12), mF, hip, 0, -.24, 0);
        const knee = new T.Group(); knee.position.y = -.42; hip.add(knee); put(ball(12, 9), mF, knee, 0, 0, 0, .072, .075, .072); put(new T.CylinderGeometry(.06, .054, .27, 12), mF, knee, 0, -.14, 0);
        for (const s of [-1, 1]) put(new T.CylinderGeometry(.038, .055, .11, 10), mK, knee, s * .034, -.295, .012, 1, 1, 1.35);
        return { hip, knee };
    });

    // ---------- الحركة: كل حالة تعطي أهداف، والوضعية تلحقها بنعومة
    const Q = { by: 0, bp: 0, br: 0, hp: 0, hy: 0, hr: 0, nz: 0, lid: 1, jaw: 0, h: [0, 0, 0, 0], k: [0, 0, 0, 0] };
    const R = { g, body, head, state: 'idle', speed: 0, t: 0, ph: Math.random() * 6, seed: Math.random() * 10, onStep: null, onPaw: null };
    R.set = s => { if (R.state !== s) { R.state = s; R.t = 0; } };
    R.update = dt => {
        R.t += dt; const t = R.t, G = { by: 0, bp: 0, br: 0, hp: .05, hy: 0, hr: 0, nz: 0, lid: 1, jaw: 0, h: [0, 0, 0, 0], k: [0, 0, 0, 0] }; let rate = 10, A = t + R.seed;
        const run = R.state === 'run' || R.state === 'charge';
        if (R.state === 'walk' || run) {
            const prev = R.ph; R.ph += dt * (run ? 6 + R.speed * 1.05 : 3 + R.speed * 2.2); const p = R.ph;
            if (Math.floor(prev / Math.PI) !== Math.floor(p / Math.PI) && R.onStep) R.onStep(run);
            const off = run ? [0, .5, Math.PI + .2, Math.PI + .7] : [0, Math.PI, Math.PI, 0], amp = run ? .95 : .48;
            for (let i = 0; i < 4; i++) { const s = Math.sin(p + off[i]); G.h[i] = s * amp; G.k[i] = Math.max(0, Math.cos(p + off[i])) * (run ? 1.25 : .7) * (i > 1 ? .8 : 1); }
            G.by = run ? Math.abs(Math.sin(p)) * .2 : Math.abs(Math.sin(p)) * .03; G.bp = run ? Math.sin(p + .6) * .14 : 0; G.hp = R.state === 'charge' ? .82 : .05 + Math.sin(p * 2) * .05; if (R.state === 'charge') { G.nz = .06; G.lid = .55; } rate = 26;
        } else if (R.state === 'paw') {                                  // يحفر الأرض برجله وينفخ
            const c = (t * .85) % 1, w = c < .6 ? Math.sin(c / .6 * Math.PI * 4) : 0; G.h[0] = c < .6 ? -.25 + w * .55 : 0; G.k[0] = c < .6 ? .55 - w * .4 : 0; G.hp = .58 + Math.sin(t * 2.1) * .07; G.hr = Math.sin(t * 1.3) * .08; G.by = -.05; G.bp = .06; G.lid = .5; rate = 16;
            if (R._c > c && R.onPaw) R.onPaw(); R._c = c;
        } else if (R.state === 'lock') {                                 // قرون بقرون: يدف ويرتجف
            const j = Math.sin(A * 38) * .02; G.hp = .92; G.nz = .1; G.bp = .13 + Math.sin(A * 7) * .03; G.br = Math.sin(A * 5) * .05 + j; G.hr = Math.sin(A * 6) * .12; G.lid = .35; G.h = [.5 + Math.sin(A * 9) * .12, .25 - Math.sin(A * 9) * .12, .75 + Math.sin(A * 8) * .12, .5 - Math.sin(A * 8) * .12]; G.k = [.1, .3, .05, .2]; rate = 20;
        } else if (R.state === 'fly') {
            G.bp = -.75; G.br = R.side * Math.min(1.5, t * 3.4); G.hp = -.5; G.h = [-1.1, -.7, .7, 1.1].map((v, i) => v + Math.sin(A * 22 + i * 2) * .3); G.k = [.8, .5, .3, .6]; G.lid = 1.3; G.jaw = .5; rate = 14;
        } else if (R.state === 'down') {                                 // على جنبه ودايخ
            G.br = R.side * 1.5; G.by = -.5; G.hp = -.15 + Math.sin(t * 2) * .06; G.hr = Math.sin(t * 2.4) * .1; G.lid = .12; G.jaw = .28; G.h = [0, 1, 2, 3].map(i => Math.sin(t * 5 + i * 1.7) * .3 * Math.max(0, 1 - t / 2.4)); G.k = [.5, .25, .3, .5]; rate = 12;
        } else if (R.state === 'win') {                                  // يوقف على رجوله الخلفية ثم يهز راسه
            const c = t % 3.4; if (c < 1.5) { const u = Math.sin(Math.min(1, c / 1.5) * Math.PI); G.bp = -.78 * u; G.by = .3 * u; G.h = [-1 * u + Math.sin(A * 12) * .25 * u, -.7 * u - Math.sin(A * 12) * .25 * u, .72 * u, .72 * u]; G.k = [1.1 * u, .8 * u, 0, 0]; G.hp = -.1; } else { G.hp = Math.sin(t * 9) * .22 - .1; G.hy = Math.sin(t * 4.5) * .3; }
            G.jaw = Math.max(0, Math.sin(t * 6)) * .35; rate = 14;
        } else { G.hp = .05 + Math.sin(A * .9) * .05; G.hy = Math.sin(A * .55) * .3; G.hr = Math.sin(A * .7) * .04; G.jaw = Math.max(0, Math.sin(A * 5)) * .12 * (Math.sin(A * .4) > 0 ? 1 : 0); rate = 6; }
        const k = 1 - Math.exp(-dt * rate); for (const n of ['by', 'bp', 'br', 'hp', 'hy', 'hr', 'nz', 'lid', 'jaw']) Q[n] = damp(Q[n], G[n], k); for (let i = 0; i < 4; i++) { Q.h[i] = damp(Q.h[i], G.h[i], k); Q.k[i] = damp(Q.k[i], G.k[i], k); }
        const br = 1 + Math.sin(A * (R.state === 'paw' ? 5 : 2.2)) * .012;
        rig.position.y = Q.by; body.scale.set(br, br, 1); body.rotation.set(Q.bp, 0, Q.br); neck.rotation.set(Q.hp, Q.hy, Q.hr); neck.position.z = .86 + Q.nz; jaw.rotation.x = Q.jaw;
        legs.forEach((l, i) => { l.hip.rotation.x = Q.h[i]; l.knee.rotation.x = Q.k[i]; });
        const blink = R.state !== 'down' && (A * .37) % 1 > .965 ? 1 : 0, o = blink ? 0 : Q.lid; lids.forEach((l, i) => { l.rotation.x = 1.35 - o * 1.25; });
        ears.forEach((e, i) => { const s = i ? 1 : -1; e.rotation.z = s * (.15 + Math.sin(A * 3 + i) * .05 + (run ? .5 + Math.sin(R.ph * 2) * .2 : 0)); e.rotation.x = run ? -.5 : 0; });
        tail.rotation.x = (run ? Math.sin(R.ph * 2) * .3 - .2 : Math.sin(A * 2) * .03); tail.rotation.y = Math.sin(A * (R.state === 'win' ? 14 : 2.6)) * (R.state === 'win' ? .35 : .07); bell.rotation.x = Math.sin(A * 6) * (run ? .6 : .07);
    };
    R.reset = () => { R.set('idle'); R.t = 0; Object.assign(Q, { by: 0, bp: 0, br: 0, hp: 0, hy: 0, hr: 0, nz: 0, lid: 1, jaw: 0, h: [0, 0, 0, 0], k: [0, 0, 0, 0] }); };
    R.side = 1; R.update(.016);
    return R;
}

/** غنمة القطيع: مجسّم واحد خفيف (وجهها +Z، طولها ~1.3). */
export function flockGeo(low, min) {   // min: «ضعيفة جداً»
    const B = new Baker(), W = '#f6eedd', F = '#7a4526', K = '#2a1a12', q = n => min ? Math.max(4, Math.round(n * .6)) : n, b = (w, h) => new T.SphereGeometry(1, q(w), q(h));
    B.add(woolGeo(.4, .38, .54, 34, .17, min ? 10 : low ? 14 : 24, min ? 7 : low ? 10 : 16), W, 0, .68, 0);
    B.add(woolGeo(.2, .22, .12, 10, .16, q(10), q(7)), W, 0, .62, -.54); B.add(woolGeo(.17, .12, .16, 9, .2, q(10), q(7)), W, 0, 1.13, .52);
    B.add(b(12, 9), F, 0, .96, .56, 0, 0, 0, .18, .2, .2); B.add(b(12, 8), F, 0, .87, .74, .35, 0, 0, .125, .13, .2);
    for (const s of [-1, 1]) {
        B.add(b(7, 6), F, s * .22, .92, .52, 0, 0, s * .5, .04, .14, .07); B.add(b(7, 6), '#fffdf6', s * .125, 1.01, .69, 0, 0, 0, .05, .058, .04); B.add(b(6, 5), '#120b08', s * .135, 1.005, .722, 0, 0, 0, .028, .034, .022);
        for (const z of [.3, -.32]) { B.cyl(.055, .045, .36, q(7), F, s * .2, .24, z); B.cyl(.05, .06, .09, q(7), K, s * .2, .045, z); }
    }
    return B.geo();
}
