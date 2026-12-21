/**
 * «عين البومة» — مشهد البث ثلاثي الأبعاد (Three.js 0.160). تصميم أصلي خاص بالمنصة.
 *
 * غابة بليل مقمر، وفي آخرها بومة ميكانيكية عملاقة (نحاس وفيروزي، ومفتاح زمبرك بظهرها) واقفة على
 * برج حجري (owl-model.js). جسمها معطي اللاعبين ظهره، وراسها يلف 180° بتكّات التروس وعيونها تولّع
 * بشعاعين. اللاعبين شخصيات البروفايل (makeVrmRig بشكل اللاعب look) بزي اللعبة: رداء ريش فيروزي
 * بحافة عنبرية وفانوس على الخصر. اللي ينكشف تلفّه زوبعة ريش ويختفي.
 *
 * عرض بس، القواعد بـ owl-engine.js:
 *   الدمية «لولوة» (doll-model.js) هي الأساسية، و«الحارسة نجمة» (star-model.js): تمثال ملكة عملاق بساحة قصر، بنفس الحركة والكاميرا.
 *   createOwlStage(container, { guard: 'doll'|'star'|'owl' }) ← { setState(s), heads(), info(), stop() }
 *   s = { phase: 'join'|'choose'|'warn'|'watch'|'walk'|'over', phaseLen, cycle, goal, winners: [id], caught: [id] بترتيب الليزر, shotGap,
 *         players: [{ id, name, look, girl, steps, out, outAt (وقت ضربة الليزر بساعة Date.now), home }] }
 */
import * as T from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { loadClips } from '../birthday-party/rig3d.js';
import { loadModels, makeVrmRig, seededLook, cleanLook } from '../../js/agp-vrm-characters.js';
import { buildOwl, buildWorld, plateGeo, matte, halo, glowTex, hash, C, START_Z, GOAL_Z, OWL_Z, PERCH, OWL_K } from './owl-model.js';
import { buildStar, buildPalace } from './star-model.js';
import { buildDoll, buildCarnival } from './doll-model.js';

/** الحراس: المجسم والمكان، وألوان زي اللاعبين (القماش، الحافة) وريش الخروج */
const GUARDS = {
    doll: { guard: buildDoll, world: buildCarnival, suit: ['#7a56c2', '#63cdb4'], bits: ['#8f6ad0', '#63cdb4', '#fff3df', '#e58a9b'] },
    star: { guard: buildStar, world: buildPalace, suit: ['#3b4fb0', '#e9b94e'], bits: ['#3b4fb0', '#e9b94e', '#f3e6c8', '#c9b08a'] },
    owl: { guard: buildOwl, world: buildWorld, suit: ['#27a79c', '#f2a93b'], bits: [C.teal, C.amber, '#f3e6c8', C.copper] }
};

const TAU = Math.PI * 2;
const clamp01 = x => Math.max(0, Math.min(1, x)), ease = x => { x = clamp01(x); return x * x * (3 - 2 * x); };
const damp = (dt, r) => 1 - Math.exp(-dt * r);
const REDUCED = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

// ================================================================ زي اللعبة: رداء ريش وفانوس
function makeSuit([main, trim]) {
    const R = 4, N = 9, pg = plateGeo(), geos = [[], []], d = new T.Object3D(); // صفوف ريش على نص مخروط مفتوح من قدام
    for (let r = 0; r < R; r++) for (let i = 0; i < N; i++) {
        const a = Math.PI + (i - (N - 1) / 2) * .4 + (r % 2 ? .2 : 0), q = .36 + r * .075;
        d.position.set(Math.sin(a) * q, -.12 - r * .2, Math.cos(a) * q * .85); d.rotation.set(-.28, a, 0, 'YXZ'); d.scale.set(.2 + r * .025, .27, .3); d.updateMatrix();
        geos[r === R - 1 ? 1 : 0].push(pg.clone().applyMatrix4(d.matrix));
    }
    const merge = l => {
        const p = [], n = [];
        l.forEach(g => { const q = g.index ? g.toNonIndexed() : g; p.push(...q.attributes.position.array); n.push(...q.attributes.normal.array); });
        return new T.BufferGeometry().setAttribute('position', new T.Float32BufferAttribute(p, 3)).setAttribute('normal', new T.Float32BufferAttribute(n, 3));
    };
    return {
        cape: merge(geos[0]), hem: merge(geos[1]), collar: new T.TorusGeometry(.33, .065, 8, 24).rotateX(Math.PI / 2), lamp: new T.OctahedronGeometry(.1, 0).scale(1, 1.4, 1),
        mTeal: matte(main, { roughness: .7 }), mAmber: matte(trim, { roughness: .6 }), mLamp: new T.MeshStandardMaterial({ color: '#ffe09a', emissive: '#ffa52e', emissiveIntensity: 2 })
    };
}
// الوجه والبشرة والشعر من البروفايل، واللبس لبس اللعبة (بدون شنطة ولا سكارف عشان الرداء)
function gameLook(p) {
    const base = cleanLook(p.look) || seededLook('owl' + p.id, p.girl !== 0);
    return Object.assign({}, base, { outfit: 5, bottom: 2, shoes: 1, shirt: '#e9dcc0', pants: '#2c2f57', shoeC: '#7a4a2c', accs: (base.accs | 0) & ~((1 << 11) | (1 << 13)) });
}
function dress(rig, S) {
    const B = rig.bones, w = new T.Vector3(); rig.root.updateMatrixWorld(true);
    const add = (g, m, bone, x, y, z) => { const o = new T.Mesh(g, m); o.position.set(x, y, z); o.updateMatrixWorld(true); bone.attach(o); o.frustumCulled = false; };
    B.Neck.getWorldPosition(w);
    add(S.cape, S.mTeal, B.Spine2, 0, w.y, 0); add(S.hem, S.mAmber, B.Spine2, 0, w.y, 0); add(S.collar, S.mAmber, B.Spine2, 0, w.y + .02, 0);
    B.Hips.getWorldPosition(w); add(S.lamp, S.mLamp, B.Hips, .38, w.y, .2);
}

// العدد الكبير: قطع كل عظمة (غير الراس، لأن ملامحه وشعره تتحرك) تنضم بمجسم واحد بألوان على الرؤوس، فتقل أوامر الرسم
const BONE_MAT = new T.MeshStandardMaterial({ vertexColors: true, roughness: .75, envMapIntensity: .25, side: T.DoubleSide });
function mergeParts(rig) {
    const made = [], inv = new T.Matrix4(), m = new T.Matrix4(); rig.root.updateMatrixWorld(true);
    for (const name in rig.bones) {
        if (name === 'Head') continue;
        const bone = rig.bones[name], parts = [];
        bone.children.forEach(ch => { if (!ch.isBone) ch.traverse(o => { if (o.isMesh && o.visible && o.material.color && !o.material.map && !o.material.transparent && !(o.material.emissiveIntensity > 1.5)) parts.push(o); }); });
        if (parts.length < 2) continue;
        inv.copy(bone.matrixWorld).invert(); const pos = [], nor = [], col = [];
        parts.forEach(o => {
            const src = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone(), c = o.material.color; src.applyMatrix4(m.multiplyMatrices(inv, o.matrixWorld));
            const p = src.attributes.position.array, q = src.attributes.normal.array;
            for (let i = 0; i < p.length; i += 3) { pos.push(p[i], p[i + 1], p[i + 2]); nor.push(q[i], q[i + 1], q[i + 2]); col.push(c.r, c.g, c.b); }
            src.dispose(); o.visible = false;
        });
        const g = new T.BufferGeometry().setAttribute('position', new T.Float32BufferAttribute(pos, 3)).setAttribute('normal', new T.Float32BufferAttribute(nor, 3)).setAttribute('color', new T.Float32BufferAttribute(col, 3));
        const one = new T.Mesh(g, BONE_MAT); one.frustumCulled = false; bone.add(one); made.push(g);
    }
    const off = rig.dispose; rig.dispose = () => { made.forEach(g => g.dispose()); off(); };
}

// ================================================================ المسرح
export function createOwlStage(el, { guard = 'doll' } = {}) {
    const V = GUARDS[guard] || GUARDS.doll;
    const renderer = new T.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 1.25)); renderer.outputColorSpace = T.SRGBColorSpace;
    renderer.toneMapping = T.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.2;
    renderer.shadowMap.enabled = true; renderer.shadowMap.type = T.PCFSoftShadowMap;
    el.appendChild(renderer.domElement);
    const scene = new T.Scene(), cam = new T.PerspectiveCamera(42, 1, .3, 1000), glow = glowTex(), suit = makeSuit(V.suit);
    const pm = new T.PMREMGenerator(renderer), envRT = pm.fromScene(new RoomEnvironment(), .04); scene.environment = envRT.texture; pm.dispose();

    // ---- الإضاءة: قمر بارد، وحافة دافية، وكشّاف العيون
    scene.add(new T.HemisphereLight('#8fb0ff', '#2c4a3c', 1.35));
    const sun = new T.DirectionalLight('#cfdcff', 2.3); sun.position.set(-16, 26, 14); sun.target.position.set(0, 0, -4);
    sun.castShadow = true; sun.shadow.mapSize.set(1536, 1536); sun.shadow.bias = -.0006; sun.shadow.normalBias = .04;
    Object.assign(sun.shadow.camera, { left: -22, right: 22, top: 24, bottom: -22, near: 1, far: 80 }); scene.add(sun, sun.target);
    const rim = new T.DirectionalLight('#ffb070', .9); rim.position.set(14, 10, -6); scene.add(rim);
    const fill = new T.DirectionalLight('#ffd9b0', .9); fill.position.set(4, 7, 26); scene.add(fill); // ضوء دافي على الوجوه من جهة الكاميرا
    const spot = new T.SpotLight(C.amber, 0, 60, .62, .7, 1); spot.position.set(0, 14, OWL_Z + 4); spot.target.position.set(0, 0, 3); scene.add(spot, spot.target);

    const props0 = scene.children.length, world = V.world(scene, glow), props = scene.children.slice(props0), owl = V.guard(glow);
    owl.g.position.set(0, PERCH, OWL_Z); owl.g.scale.setScalar(OWL_K); owl.g.rotation.y = Math.PI; scene.add(owl.g);
    const HEAD = new T.Vector3(0, PERCH + 6.5 * OWL_K, OWL_Z), giant = new T.Group(); let gk = 1; // الحارس ومنصته يكبرون مع طول الممشى
    giant.position.z = OWL_Z; scene.add(giant); for (const o of [owl.g, ...props]) if (!o.isLight && Math.abs(o.position.x) < 4.7 && Math.abs(o.position.z - OWL_Z) < 4.7 && !(o.isInstancedMesh)) giant.attach(o);
    function sizeGuard(L) { gk = Math.min(1.7, Math.max(1, 1 + (L - 30) / 180)); giant.scale.setScalar(gk); giant.position.z = OWL_Z - (gk - 1) * 5; HEAD.set(0, (PERCH + 6.5 * OWL_K) * gk, giant.position.z); spot.position.set(0, 14 * gk, HEAD.z + 4 * gk); }

    // ---- ريش متطاير (مشترك لكل الإقصاءات)
    const FN = 160, fm = new T.InstancedMesh(plateGeo(), new T.MeshStandardMaterial({ color: '#ffffff', roughness: .8, side: T.DoubleSide }), FN);
    const F = Array.from({ length: FN }, () => ({ l: 0, p: new T.Vector3(), v: new T.Vector3(), r: Math.random() * TAU })), dm = new T.Object3D(), c0 = new T.Color();
    let fi = 0; fm.frustumCulled = false; scene.add(fm);
    for (let i = 0; i < FN; i++) fm.setColorAt(i, c0.set(V.bits[i % 4]));
    function feathers(p, n, up = 2) {
        for (let i = 0; i < n; i++) {
            const f = F[fi], a = Math.random() * TAU; fi = (fi + 1) % FN; f.l = 1.6 + Math.random();
            f.p.set(p.x + Math.cos(a) * .4, p.y + .5 + Math.random() * 1.6, p.z + Math.sin(a) * .4); f.v.set(Math.cos(a) * 2.4, up + Math.random() * 2.5, Math.sin(a) * 2.4);
        }
    }

    // ---- ليزر العيون: شعاع لكل عين (لبّ أبيض وغلاف مضوي)، وومضة عند الضربة
    const LZ = '#ff4f6d', lzGeo = new T.CylinderGeometry(1, 1, 1, 10, 1, true).translate(0, .5, 0).rotateX(Math.PI / 2);
    const lzM = (color, opacity) => new T.MeshBasicMaterial({ color, transparent: true, opacity, blending: T.AdditiveBlending, depthWrite: false, toneMapped: false, fog: false });
    const lasers = owl.beams.map(b => { const g = new T.Group(); for (const [r, c, o] of [[.055, '#ffffff', 1], [.15, LZ, .75], [.36, LZ, .22]]) { const m = new T.Mesh(lzGeo, lzM(c, o)); m.scale.set(r, r, 1); m.frustumCulled = false; g.add(m); } g.visible = false; scene.add(g); return { g, eye: b }; });
    const flash = halo(glow, LZ, 1, 0, { fog: false, toneMapped: false }), flashL = new T.PointLight(LZ, 0, 14, 2); scene.add(flash, flashL);
    const eyeP = new T.Vector3(), hitP = new T.Vector3();
    /** الضحية الحالية: { a, dt } و dt = ثواني من ضربتها (سالب = للحين يشحن) */
    function target() {
        if (S.phase !== 'watch' || !S.caught) return null; const gap = (S.shotGap || 1200) / 1000, t = Date.now();
        for (let i = 0; i < S.caught.length; i++) { const a = P.get(S.caught[i]); if (!a || a.p.kicked) continue; const s = (t - a.p.outAt) / 1000; if (s < gap * .55 || i === S.caught.length - 1) return { a, s, i, gap }; }
        return null;
    }
    let veiled = false;
    /** لقطة الليزر: نخفي اللي يغطون الضحية، ويرجعون بعدها. 'back' = الكاميرا ورا الضحية، 'line' = اللي على خط النظر بس */
    function clearView(rule, A) {
        if (!rule && !veiled) return; veiled = !!rule; if (S.phase === 'over') return;
        for (const a of P.values()) if (!a.gone) {
            const p = a.rig.root.position; let hide = false;
            if (rule && a !== A) {
                if (rule === 'back') hide = p.z >= A.aimZ + 1.2;
                else { const vx = A.aimX - wp.x, vz = A.aimZ - wp.z, l = Math.hypot(vx, vz), u = ((p.x - wp.x) * vx + (p.z - wp.z) * vz) / l, off = Math.abs((p.x - wp.x) * vz - (p.z - wp.z) * vx) / l; hide = u > -3 && u < l - .5 && off < 2.6 + Math.max(0, 6 - u) * .5; }
            }
            a.rig.root.visible = !hide;
        }
    }
    function tickLaser(dt, T0) {
        const on = !!(T0 && T0.a.hitAt && T0.s >= 0 && T0.s < .42), k = on ? Math.min(1, (T0.s + .03) / .07) * (T0.s > .28 ? (.42 - T0.s) / .14 : 1) : 0;
        lasers.forEach(({ g, eye }, i) => {
            g.visible = on; if (!on) return;
            eye.getWorldPosition(eyeP); hitP.copy(T0.a.hitAt); hitP.x += (i ? 1 : -1) * .1; g.position.copy(eyeP); g.lookAt(hitP);
            const j = k * (1 + Math.sin(now * 70 + i) * .14); g.scale.set(j, j, eyeP.distanceTo(hitP) * Math.min(1, (T0.s + .03) / .06));
        });
        if (on) { flash.position.copy(T0.a.hitAt); flashL.position.copy(T0.a.hitAt); flashL.position.z += 1; }
        flash.material.opacity = k; flash.scale.setScalar(2.4 + k * 3.4); flashL.intensity = k * 130;
    }

    // ---- اللاعبين
    const P = new Map(), BIG = 2.08; // حجم اللاعبين
    let S = { phase: 'join', players: [], winners: [], goal: 30 }, ready = false, phaseAt = 0, now = 0, headA = Math.PI, stopped = false, frame = 0;
    try { loadClips('../birthday-party/anims/'); } catch (e) { /* الحركات المكتوبة بالكود تكفي */ }
    loadModels().then(() => { ready = true; sync(); });

    // صفوف متزاحفة، وكل لاعب خطه ثابت طول المباراة
    const isTall = () => cam.aspect < .75, most = () => isTall() ? 5 : cam.aspect < 1.4 ? 8 : 12; // جوال بالطول، شاشة مربعة، شاشة عريضة
    const perRow = n => isTall() || !n ? 5 : Math.max(5, Math.ceil(n / Math.ceil(n / most()))); // الشاشة الطولية: صفوف قصيرة عشان ما ينقص أحد
    const gapX = () => isTall() ? 3.6 : 5, gapZ = () => isTall() ? 5 : 6.5; // المسافة بين اللاعبين بالعرض، وبين الصف والصف
    const gapRun = n => Math.min(4.6, STEP * .72 / Math.max(1, Math.ceil(n / perRow(n)) - 1)); // بعد البداية: كل الصفوف تبقى داخل مسافة رقم واحد
    function slot(i, n) {
        const per = perRow(n), r = Math.floor(i / per), inRow = Math.min(per, n - r * per);
        return { x: (i % per - (inRow - 1) / 2) * gapX() + (r % 2 ? gapX() * .5 : 0), r };
    }
    // ---- الممشى: طوله من المسافة (كل خطوة لها مساحتها)، وعرضه يكبر مع عدد اللاعبين، والديكور على الجنبين يتحرك مع حوافه
    const STEP = 10, BASE_L = START_Z - GOAL_Z, BASE_W = 13; // STEP: المسافة بين كل رقم واللي بعده
    let startZ = START_Z, halfW = BASE_W, laid = '', fog0 = null, fogB = null, shape = 0;
    const stepZ = k => startZ + (GOAL_Z + 1.6 - startZ) * k;
    // طبقة سودا شفافة على الديكور: كل اللي ورا الحارس وعلى جنبين الممشى. حسب مكان كل نقطة، فالحارس والممشى والأرقام واللاعبين يبقون بإضاءتهم
    const dimK = { value: .62 }, dimAt = { value: new T.Vector2(BASE_W, OWL_Z - 7) }, dimmed = new Set(); scene.userData.dim = dimK; // x = حافة الممشى، y = عمق اللي ورا الحارس
    function dimMat(m) {
        if (!m || m.isShaderMaterial || dimmed.has(m)) return; dimmed.add(m);
        m.onBeforeCompile = sh => {
            Object.assign(sh.uniforms, { dimK, dimAt });
            sh.vertexShader = 'varying vec3 vDim;\n' + sh.vertexShader.replace('#include <fog_vertex>', `#include <fog_vertex>
                vec4 dimP = vec4(${m.isSpriteMaterial ? '0., 0., 0.' : 'transformed'}, 1.);
                #ifdef USE_INSTANCING
                    dimP = instanceMatrix * dimP;
                #endif
                vDim = (modelMatrix * dimP).xyz;`);
            sh.fragmentShader = 'varying vec3 vDim; uniform float dimK; uniform vec2 dimAt;\n' + sh.fragmentShader.replace('#include <fog_fragment>', `#include <fog_fragment>
                gl_FragColor.rgb *= 1. - dimK * max(smoothstep(dimAt.x + .5, dimAt.x + 3.5, abs(vDim.x)), smoothstep(0., 5., dimAt.y - vDim.z));`);
        };
        m.customProgramCacheKey = () => 'dim' + (m.isSpriteMaterial ? 's' : ''); m.needsUpdate = true;
    }
    for (const q of props) if (!(q.isPoints && q.position.z === 0 && q.geometry.attributes.position.count > 200)) q.traverse(o => [].concat(o.material || []).forEach(dimMat)); // النجوم تبقى

    const base = props.filter(o => o.parent === scene).map(o => ({ o, p: o.position.clone(), s: o.scale.clone(), m: o.isInstancedMesh ? o.instanceMatrix.array.slice() : null,
        floor: o.isMesh && !o.isInstancedMesh && o.geometry.type === 'PlaneGeometry' && o.geometry.parameters.width >= 25, wall: o.isInstancedMesh && (o.geometry.type === 'ExtrudeGeometry' || o.geometry.parameters && o.geometry.parameters.width === 6) }));
    // الديكور بجانب الممشى مقطع طوله PERIOD، ويتكرر على طول الممشى بدل ما ينمط
    const PERIOD = { star: 18, owl: 25 }[guard] || 28, inSeg = z => z > GOAL_Z && z <= GOAL_Z + PERIOD;
    function layWorld() {
        const ex = halfW - BASE_W, L = startZ - GOAL_Z, tiles = Math.max(1, Math.ceil(L / (PERIOD * 1.5))), sz = L / (PERIOD * tiles), all = tiles + Math.ceil(75 / (PERIOD * sz)); // زيادة ورا الكاميرا
        const mz = (z, t = 0) => z > GOAL_Z ? GOAL_Z + (z - GOAL_Z + t * PERIOD) * sz : z;
        const mx = (x, z) => Math.abs(x) > 12.8 && Math.abs(x) < 60 ? x + Math.sign(x) * (ex + (Math.abs(x) > 13.2 ? 5.5 : 0)) * clamp01((z + 54) / 20) : z > GOAL_Z && Math.abs(x) < 12.8 ? x * halfW / BASE_W : x;
        const put = (b, o, t) => { // مقطع t من مجسم مكرر: الأصل يحتفظ باللي ورا خط النهاية
            const a = o.instanceMatrix.array;
            for (let k = 0; k < b.m.length; k += 16) {
                const x = b.m[k + 12], z = b.m[k + 14], seg = inSeg(z), show = seg || !t && z <= GOAL_Z;
                for (let c = 0; c < 12; c++) a[k + c] = show ? b.m[k + c] * (b.wall && seg && c % 4 === 2 ? sz : 1) : 0;
                const back = guard === 'star' && z < -30, kx = back ? 1 + (ex + 5.5) / 33 : 1; if (back && b.wall) for (const c of [0, 4, 8]) a[k + c] *= kx; // جدار القصر الوراني يتوسّع كامل
                a[k + 12] = back ? x * kx : mx(x, z); a[k + 13] = b.m[k + 13]; a[k + 14] = mz(z, t);
            }
            o.instanceMatrix.needsUpdate = true; o.computeBoundingSphere();
        };
        for (const b of base) {
            const { o, p } = b, g = o.isMesh && !o.isInstancedMesh && o.geometry.type;
            if (b.floor) { // أرضية الممشى وخط الوصول
                o.scale.x = b.s.x * halfW / BASE_W; const h = o.geometry.parameters.height;
                if (h > 5) { const far = p.z - h / 2, near = startZ + 90; o.scale.z = (near - far) / h; o.position.z = (near + far) / 2; const t = o.material.map; if (t) { b.rep = b.rep || t.repeat.clone(); t.repeat.set(b.rep.x * halfW / BASE_W, b.rep.y * o.scale.z); } }
            } else if (g === 'CircleGeometry' && o.geometry.parameters.radius > 60) { // أرض المكان
                const t = o.material.map; { const q = Math.max(3, (startZ + 160) / o.geometry.parameters.radius); o.scale.set(q, 1, q); } if (t && !b.rep) { b.rep = t.repeat.clone(); t.repeat.multiplyScalar(3); t.offset.set(-1, -1); }
            } else if (g === 'SphereGeometry' && o.geometry.parameters.radius > 100) o.scale.setScalar(Math.max(2.6, (startZ + 150) / o.geometry.parameters.radius)); // السماء
            else if (o.isPoints) { if (!o.geometry.boundingSphere) o.geometry.computeBoundingSphere(); if (o.geometry.boundingSphere.radius > 80) { o.scale.setScalar(Math.max(2.4, (startZ + 110) / o.geometry.boundingSphere.radius)); o.material.size = b.size = b.size || o.material.size * 2.2; } } // النجوم
            else {
                const seg = b.m ? b.seg == null ? (b.seg = Array.from({ length: b.m.length / 16 }, (_, k) => b.m[k * 16 + 14]).some(inSeg)) : b.seg : Math.abs(p.x) > 12.8 && Math.abs(p.x) < 60 && p.z > GOAL_Z && !o.isLight;
                b.copies = b.copies || [];
                if (seg) while (b.copies.length < all - 1) {
                    let c; if (b.m) { c = new T.InstancedMesh(o.geometry, o.material, o.count); c.instanceColor = o.instanceColor; c.receiveShadow = o.receiveShadow; } else { c = o.clone(); c.traverse(q => { q.castShadow = false; }); }
                    scene.add(c); b.copies.push(c);
                }
                if (b.m) { put(b, o, 0); b.copies.forEach((c, t) => { c.visible = t < all - 1; if (c.visible) put(b, c, t + 1); }); }
                else if (Math.abs(p.x) > 12.8 && p.z > -54) [o, ...b.copies].forEach((c, t) => { c.position.x = mx(p.x, p.z); c.position.z = mz(p.z, t); if (t) c.visible = t < all; });
            }
        }
        const c = sun.shadow.camera, e = Math.max(26, halfW + 8); c.left = -e; c.right = e; c.top = e; c.bottom = -e; c.far = 110; c.updateProjectionMatrix(); spot.distance = L + 50; sizeGuard(L);
        if (scene.fog) { fog0 = fog0 || [scene.fog.near, scene.fog.far]; const k = startZ - START_Z; fogB = [fog0[0] + k, fog0[1] + k * 1.6]; } dimAt.value.set(halfW, HEAD.z - 7 * gk); // الممشى الطويل ما يخفي الحارس بالضباب
        fill.position.z = startZ + 17;
    }

    // ---- أرقام الخطوات: لوحة لكل رقم برا الممشى من الجهتين، وخط بالأرض يوصل كل رقم بمثيله بالجهة الثانية
    const CELL = 256, COLS = 6, markCv = document.createElement('canvas'); markCv.width = CELL * COLS; markCv.height = CELL * 5;
    const marks = new T.Group(), markTex = new T.CanvasTexture(markCv); scene.add(marks); markTex.colorSpace = T.SRGBColorSpace; markTex.anisotropy = renderer.capabilities.getMaxAnisotropy();
    const plates = new T.Mesh(new T.BufferGeometry(), new T.MeshBasicMaterial({ map: markTex, transparent: true, depthWrite: false, toneMapped: false, fog: false })); plates.frustumCulled = false; marks.add(plates);
    const lines = new T.InstancedMesh(new T.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new T.MeshBasicMaterial({ transparent: true, opacity: .8, depthWrite: false, toneMapped: false, fog: false }), 31); lines.frustumCulled = false; marks.add(lines);
    function drawMarks() {
        const goal = S.goal, g = markCv.getContext('2d'), pw = 2.3, ph = 1.85, X = halfW + 3, pos = [], uv = [], idx = [];
        g.clearRect(0, 0, markCv.width, markCv.height); g.textAlign = 'center'; g.textBaseline = 'alphabetic'; g.lineJoin = 'round';
        for (let i = 1; i <= goal; i++) {
            const c = (i - 1) % COLS, q = Math.floor((i - 1) / COLS), x = c * CELL, y = q * CELL, last = i === goal, five = !(i % 5);
            g.beginPath(); g.roundRect(x + 14, y + 14, CELL - 28, CELL - 28, 58); g.fillStyle = last ? '#ffc24a' : five ? '#12b8a2' : '#1c1238'; g.fill(); g.lineWidth = 13; g.strokeStyle = last ? '#fff1c9' : five ? '#c9fff4' : '#b79cff'; g.stroke();
            g.font = `900 ${i > 9 ? 188 : 214}px "Zain","Cairo","IBM Plex Sans Arabic",sans-serif`; g.fillStyle = last || five ? '#150c2b' : '#ffffff';
            const m = g.measureText(i); g.fillText(i, x + CELL / 2, y + CELL / 2 + (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2);
            for (const sd of [-1, 1]) {
                const n = pos.length / 3, z = stepZ(i / goal), u0 = c / COLS, u1 = (c + 1) / COLS, v1 = 1 - q / 5, v0 = 1 - (q + 1) / 5;
                pos.push(sd * X - pw, .06, z + ph, sd * X + pw, .06, z + ph, sd * X + pw, .5, z - ph, sd * X - pw, .5, z - ph); uv.push(u0, v0, u1, v0, u1, v1, u0, v1); idx.push(n, n + 1, n + 2, n, n + 2, n + 3); // مايلة شوي للكاميرا
            }
        }
        markTex.needsUpdate = true; plates.geometry.dispose(); plates.geometry = new T.BufferGeometry(); plates.geometry.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); plates.geometry.setAttribute('uv', new T.Float32BufferAttribute(uv, 2)); plates.geometry.setIndex(idx);
        for (let i = 0; i < 31; i++) { dm.position.set(0, .06, stepZ(i / goal)); dm.rotation.set(0, 0, 0); dm.scale.set(i && i <= goal ? (halfW + 3 - 2.05) * 2 : 0, 1, i === goal ? 1 : i % 5 ? .5 : .85); dm.updateMatrix(); lines.setMatrixAt(i, dm.matrix); lines.setColorAt(i, c0.set(i === goal ? '#ffc24a' : i % 5 ? '#fbf6ff' : '#16cdb4')); } // أبيض، وكل خامس خط تركواز، والنهاية ذهبي
        lines.instanceMatrix.needsUpdate = lines.instanceColor.needsUpdate = true;
    }
    const rowHalf = n => (Math.min(perRow(n), Math.max(1, n)) - 1) * gapX() / 2 + (n > perRow(n) ? gapX() * .5 : 0);
    function layPath(n) {
        const w = isTall() ? Math.max(12, rowHalf(n) + 5) : Math.max(26, rowHalf(n) + 14), z = GOAL_Z + 1.6 + S.goal * STEP, key = w + '|' + z + '|' + S.goal; if (key === laid) return;
        const font = !laid; laid = key; halfW = w; startZ = z; layWorld(); drawMarks();
        if (font && document.fonts) document.fonts.load('900 60px "Zain"', '0123').then(() => { if (!stopped) drawMarks(); }, () => {});
    }
    function homeSpot(i) { const a = (i % 10 - 4.5) * .3, q = 3.4 + Math.floor(i / 10) * 1.9; return [Math.sin(a) * q * 1.5, GOAL_Z - 1.6 + Math.cos(a) * q]; }
    function sync() {
        if (stopped) return; layPath(S.players.length); if (!ready) return;
        const seen = new Set(), n = S.players.length, homes = S.players.filter(p => p.home).sort((a, b) => a.home - b.home);
        S.players.forEach((p, i) => {
            seen.add(p.id); let a = P.get(p.id); const s = slot(i, n), k = p.steps / S.goal;
            if (!a) {
                if (p.out) return;
                const h = hash(p.id), rig = makeVrmRig(null, { n: h, look: gameLook(p), lite: n > 8 }); dress(rig, suit); if (n > 8) mergeParts(rig); rig.root.scale.setScalar(BIG);
                rig.root.position.set(s.x, 0, startZ + s.r * gapZ() + 5); rig.root.traverse(o => { if (o.isMesh) o.castShadow = n <= 16; }); scene.add(rig.root);
                a = { id: p.id, rig, yaw: 0, anim: 0, bornAt: now, caught: 0, tick: h % 3, acc: 0 }; P.set(p.id, a);
            }
            a.p = p;
            if (S.phase === 'over' && S.winners[0] === p.id) { a.tx = 0; a.tz = GOAL_Z + 3.6; const R = a.rig.root.position; if (Math.hypot(R.x, R.z - a.tz) > 8) R.set(-3, 0, a.tz + 5); } // البعيد يبدأ قريب: الكاميرا تقطع عليه وهو واصل
            else if (p.home) { const q = homeSpot(homes.indexOf(p)); a.tx = q[0]; a.tz = q[1]; }
            else { a.tx = s.x; a.tz = stepZ(k) + s.r * (p.steps ? gapRun(P.size) : gapZ()); } // بعد أول خطوة تتقارب الصفوف عشان الكل يكون عند رقمه
        });
        for (const [id, a] of P) if (!seen.has(id)) { a.rig.dispose(); P.delete(id); }
    }
    function tickCaught(a, dt) { // الليزر يضربه: ارتجاجة، وبعدها ينقذف ورا ويذوب ريش
        const r = a.rig, R = r.root, t = now - a.caught; r.mood('scared');
        if (t <= .22) { if (!REDUCED) R.position.x += Math.sin(now * 70) * .03; return; }
        if (!a.fx) { a.fx = true; feathers(R.position, 26, 3); }
        const u = (t - .22) / .85; R.position.z += dt * 5 * (1 - u * .6); R.position.y = Math.sin(Math.min(1, u) * Math.PI * .62) * 1.7; R.rotation.x = u * 1.1; R.rotation.y += dt * 7 * u; R.scale.setScalar(BIG * Math.max(.01, 1 - u * u)); r.update(dt);
        if (u > 1) { feathers(R.position, 10, .5); R.visible = false; a.gone = true; }
    }
    function tickPlayer(a, dt, many) {
        if (a.p.out && !a.caught && Date.now() >= (a.p.outAt || 0)) { a.caught = now || .001; (a.hitAt = a.hitAt || new T.Vector3()).copy(a.rig.root.position).y += 1.5 * BIG; }
        if (a.caught) return tickCaught(a, dt);
        const r = a.rig, R = r.root, join = S.phase === 'join', home = !!a.p.home, win = S.phase === 'over' && S.winners.includes(a.id);
        if (S.phase === 'over' && S.winners.length && !win) { R.visible = false; return; } // لقطة الفوز للفايزين بس
        const dx = a.tx - R.position.x, dz = a.tz - R.position.z, dist = Math.hypot(dx, dz), moving = dist > .06;
        if (S.phase === 'watch' && dist < .6 && !home) { r.mood('scared'); return; } // متجمّد بنص وضعيته
        const sp = Math.min(dist / Math.max(dt, .001), Math.max(1.5, Math.min(26, dist * 2.2)));
        if (moving) { R.position.x += dx / dist * sp * dt; R.position.z += dz / dist * sp * dt; }
        // الاتجاه: باللوبي والفوز للكاميرا، وبالمباراة للبومة
        const face = moving && (join || win || dist > .6) ? Math.atan2(dx, dz) : join || win ? 0 : home ? Math.atan2(-R.position.x, 30) : Math.PI;
        let dy = (face - a.yaw) % TAU; if (dy > Math.PI) dy -= TAU; if (dy < -Math.PI) dy += TAU;
        a.yaw += dy * damp(dt, 7); R.rotation.y = a.yaw;
        const want = moving ? 1 : win ? 'win' : join && now - a.bornAt < 4.5 ? 3 : home ? 4 : 0;
        if (want !== a.anim) { r.play(want); a.anim = want; } if (want === 1) r.setSpeed(Math.min(sp, 8));
        r.mood(win || home ? 'laugh' : S.phase === 'warn' ? 'scared' : join ? 'smile' : 'focus');
        // العدد الكبير: الواقفين يتحدثون كل 3 إطارات
        a.acc += dt; if (many && !moving && (frame + a.tick) % 3) return; r.update(a.acc); a.acc = 0;
    }

    // ---- الكاميرا: كل لقطة لها اسم. لما يتغيّر الاسم: قطع (mv = 0)، أو حركة رافعة ناعمة مدتها mv ثانية
    const cp = new T.Vector3(), cl = new T.Vector3(), wp = new T.Vector3(), wl = new T.Vector3(), tp = new T.Vector3(), tl = new T.Vector3(), fp = new T.Vector3(), fl = new T.Vector3();
    let first = true, shotId = '', shotT = 0, shotD = 0, zm = 1, fz = 1, rl = 0, fr = 0, faceAt = 0, hitKind = 0, hideTags = 0, fov0 = 42;
    const veil = document.createElement('div'); veil.style.cssText = 'position:absolute;inset:0;background:#050d16;opacity:0;pointer-events:none'; el.appendChild(veil);
    const fadeIn = () => { if (!REDUCED && veil.animate) veil.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 650, easing: 'ease-out' }); }; // ظهور من السواد
    const glide = x => { x = clamp01(x); return x * x * x * (x * (x * 6 - 15) + 10); };
    /** بُعد يكفي عرض أعرض صف ودرجة صفوف اللاعبين */
    function fit(min) {
        const n = P.size, rows = Math.ceil(n / perRow(n)), k = Math.tan(fov0 * Math.PI / 360) * cam.aspect, w = rowHalf(n) + 2;
        const wide = S.phase === 'join' ? w / k : isTall() ? (w + 3.4) / k : Math.max(w / k, (halfW + 5.5) / k - 3); // لوحة رقم الخطوة الأولى تبان على الطرفين
        return Math.max(min, wide) + Math.max(0, rows - 1) * (S.players && S.players.some(p => p.steps) ? 2.5 : gapZ());
    }
    /** متصدر اللي يمشون هالجولة (لقطة المشي تتبعه) */
    function runner() { let b = null; for (const a of P.values()) if (!a.gone && !a.p.out && a.p.choice && (!b || a.tz < b.tz)) b = a; return b; }
    function shot(dt, T0) {
        const tall = isTall(), t = now - phaseAt, len = (S.phaseLen || 4000) / 1000, calm = REDUCED ? 0 : 1; let id = 'wide', mv = 1.7, rate = 3, zoom = 1, roll = 0, fade = false, rule = null, run = null;
        const faceShot = () => { // وجه الحارس: قريب، ويقرّب ببطء، وينشدّ مع انكشاف الرقم
            if (shotId !== 'face') faceAt = now; const u = (now - faceAt) * calm; id = 'face'; mv = 0; rate = 6; roll = (tall ? 0 : -.05) * (1 - ease(u / 2.4)) * calm;
            wp.set((tall ? 0 : -5 + u * .9) * gk, HEAD.y - (1.6 - u * .25) * gk, HEAD.z + ((tall ? 20 : 14.5) - u * .6) * gk); wl.set(0, HEAD.y - (tall ? 1 : .2) * gk, HEAD.z); if (S.phase === 'watch') zoom = 1 - .16 * ease(t / .28);
        };
        if (S.phase === 'join') { const rows = Math.ceil(P.size / perRow(P.size)), d = fit(19), a = Math.sin(now * .14) * (tall ? .05 : .17) * calm; id = 'join'; wp.set(Math.sin(a) * d, 3.4 + (rows - 1) * 3.6 + d * .09, startZ + 2 + Math.cos(a) * d); wl.set(0, 3.4, startZ - 9); }
        else if (S.phase === 'warn' && t < len * .5) { id = 'rise'; mv = 1.6; wp.set((tall ? 0 : 9 - t * 1.6 * calm) * gk, HEAD.y * .36, HEAD.z + ((tall ? 29 : 23) - t * calm) * gk); wl.set(0, HEAD.y * .74, HEAD.z); } // طيران على طول الممشى لين تحت الحارس
        else if (S.phase === 'warn') faceShot();
        else if (S.phase === 'over' && S.winners.length) { // تنزل وتلف حول الفايز
            const e = REDUCED ? 1 : ease(t / 3.6), a = (tall ? -.3 : -.85) * (1 - e) + Math.sin(t * .3) * .14 * e * calm, d = (tall ? 20.4 : 15) + (1 - e) * 7; id = 'win'; mv = 0; fade = true; rate = 8;
            wp.set(Math.sin(a) * d, 3.6 + (1 - e) * 5, GOAL_Z + 3.6 + Math.cos(a) * d); wl.set(0, 2.4, GOAL_Z + 2);
        }
        else if (S.phase === 'over') { id = 'lost'; mv = 2.4; wp.set(Math.sin(t * .2) * 4 * calm, 8, HEAD.z + (23 * gk) + (tall ? 13 : 0)); wl.set(0, HEAD.y - 1.8, HEAD.z); }
        else if (S.phase === 'watch' && (T0 ? !T0.i && T0.s < -.85 : t < 1.5)) faceShot();
        else if (S.phase === 'watch' && T0 && T0.s < .95) {
            // ثلاث زوايا تتناوب: من ورا الضحية والحارس يطلق فوقها، ومن قدام وجهها، ومن الجنب والشعاع يقطع الشاشة. العدد الكبير: زاوية وحدة والكاميرا تنقل بسرعة
            const A = T0.a, R = A.rig.root.position; if (A.aimX == null) { A.aimX = R.x; A.aimZ = R.z; } const x = A.aimX, z = A.aimZ, sd = x > 0 ? -1 : 1;
            id = 'hit' + T0.i; if (shotId !== id) { const k = T0.gap < .9 || z < GOAL_Z + 22 ? 0 : T0.i % (tall ? 2 : 3); mv = T0.i && k === 0 && hitKind === 0 ? .38 : 0; hitKind = k; }
            const push = clamp01(T0.s + 1) * calm; rate = 8; rule = hitKind ? 'line' : 'back';
            if (hitKind === 1) { wp.set(x + sd * (tall ? 2.5 : 6.5), 4.6, z - (tall ? 19 : 13) + push); wl.set(x + sd * (tall ? 0 : 1.6), tall ? 3.6 : 3.9, z + 2); roll = .035 * sd * calm; }
            else if (hitKind === 2) { wp.set(x + sd * (18 - push), 6.2, z + 3.5); wl.set(x + sd * 2, 4.6, z - 4.5); }
            else { wp.set(x + sd * (tall ? 1.8 : 5.6), tall ? 8.4 : 6.7, z + (tall ? 21.5 : 15) - push); wl.set(x * .72, tall ? 5.4 : 4.9, z * .45 - 5); }
            if (T0.s >= 0) zoom = 1 - .07 * Math.max(0, 1 - T0.s / .35) * calm;
        }
        else if (S.phase === 'walk' && t < 1.9 && (run = runner())) { // مع المتصدر: جولة من قدامه وجولة من وراه
            const R = run.rig.root.position, sd = R.x > 0 ? -1 : 1, front = S.cycle % 2 && run.tz > GOAL_Z + 26; id = 'walk'; mv = 0; rate = 7;
            if (front) { wp.set(R.x + sd * (tall ? 2.5 : 8), 4.4 + t * calm, R.z - (tall ? 21 : 16)); wl.set(R.x * .7, 3.6, R.z + 6); }
            else { wp.set(R.x + sd * (tall ? 2.5 : 9), 7.4 + t * 1.2 * calm, R.z + (tall ? 24 : 18)); wl.set(R.x * .4, 5.2, R.z - 16); }
        }
        else { // اللقطة العامة: من فوق شوي عشان تنقرأ أرقام الأرض، والحارس كامل ورا. تلف بهدوء وتقرّب مع الوقت
            let back = -99; for (const a of P.values()) if (!a.gone && !a.caught && !a.p.home) back = Math.max(back, a.tz); back = Math.max(GOAL_Z + 12 + (gk - 1) * 22, back < -90 ? startZ : Math.min(startZ, back)); // الكاميرا تمشي مع آخر لاعب
            const near = S.phase === 'choose' ? ease(t / len) * .04 * calm : 0, d = fit(tall ? 23 : 18.5) * (1 - near), a = Math.sin(now * .13) * (tall ? .02 : .06) * calm; if (shotId.startsWith('hit')) mv = 2;
            wp.set(Math.sin(a) * d, (tall ? 12 : 10.5) + d * .22, back - 1 + Math.cos(a) * d); wl.set(0, (tall ? 3.6 : 10.6) + clamp01(1 - (back - GOAL_Z - 20) / 70) * (gk - 1) * 5, back - 15); // قريب من النهاية نرفع النظر للحارس
        }
        if (id !== shotId || first) {
            const intro = id === 'wide' && shotId === 'join' && S.phase === 'choose' && !REDUCED; // بداية المباراة: من عند الحارس ورجوع على طول الممشى لين اللاعبين
            if (intro) { cp.set((tall ? 0 : 7) * gk, HEAD.y * .5, HEAD.z + (tall ? 30 : 22) * gk); cl.set(0, HEAD.y * .72, HEAD.z); zm = 1; rl = 0; mv = 3; fade = true; hideTags = now + 2; }
            shotD = REDUCED || first && !intro ? 0 : mv; shotT = 0; fp.copy(cp); fl.copy(cl); fz = zm; fr = rl; tp.copy(wp); tl.copy(wl); if (fade) fadeIn(); shotId = id; first = false; if (!shotD) { zm = zoom; rl = roll; }
        }
        shotT += dt; const k = REDUCED ? 1 : damp(dt, rate), e = shotD ? glide(shotT / shotD) : 1; tp.lerp(wp, k); tl.lerp(wl, k);
        cp.lerpVectors(fp, tp, e); cl.lerpVectors(fl, tl, e); if (e < 1) { zm = fz + (zoom - fz) * e; rl = fr + (roll - fr) * e; } else { zm += (zoom - zm) * (REDUCED ? 1 : damp(dt, 14)); rl += (roll - rl) * k; }
        const fov = fov0 * zm; if (Math.abs(cam.fov - fov) > .01) { cam.fov = fov; cam.updateProjectionMatrix(); }
        cam.position.copy(cp); cam.lookAt(cl); if (rl) cam.rotateZ(rl); clearView(rule, T0 && T0.a);
        if (fogB) { const q = Math.max(0, cp.z - startZ - 18); const f = scene.userData.fogK || 1; scene.fog.near = (fogB[0] + q) * f; scene.fog.far = (fogB[1] + q * 1.6) * f; } // الكاميرا البعيدة ما تخفي الحارس بالضباب
        const sz = Math.round((cp.z + Math.max(-26, Math.min(16, cl.z - cp.z))) / 4) * 4; if (sun.target.position.z !== sz) { sun.target.position.z = sz; sun.position.set(-16, 26, sz + 18); } // الظل يتبع اللي تشوفه الكاميرا
        if (!REDUCED && T0 && T0.s >= 0 && T0.s < .4) { const q = .16 * (1 - T0.s / .4); cam.position.x += Math.sin(now * 61) * q; cam.position.y += Math.sin(now * 53) * q; } // هزة الضربة
    }

    // ---- البومة: الراس (زاوية عالمية: PI = معطيتنا ظهرها، 0 = تشوفنا)
    function tickOwl(dt, T0) {
        const t = now - phaseAt, len = (S.phaseLen || 3000) / 1000, owlWon = S.phase === 'over' && !S.winners.length, on = S.phase === 'watch' || owlWon ? 1 : 0;
        if (S.phase === 'warn') { const u = clamp01((t - len * .22) / (len * .72)) * 6, s = Math.floor(u); headA = Math.PI * (1 - Math.min(1, (s + ease((u - s) * 1.8)) / 6)); } // ستة تكّات
        else { const want = T0 && (T0.i || T0.s > -1) ? Math.atan2(T0.a.rig.root.position.x, T0.a.rig.root.position.z - OWL_Z) : on ? Math.sin(t * 1.1) * .2 : S.phase === 'join' ? Math.sin(now * .35) * .5 : Math.PI; headA += (want - headA) * damp(dt, on ? 10 : S.phase === 'join' ? 2 : 5); }
        owl.head.rotation.y = headA - Math.PI; // الجسم نفسه ملفوف 180°
        const hot = on ? 1 : S.phase === 'warn' ? .35 * clamp01(t / len) : S.phase === 'join' ? .25 : .1, k = damp(dt, 8), beam = owl.beamM.uniforms, eye = owl.eyeM;
        const charge = T0 && T0.s < 0 ? clamp01(1 + T0.s / (T0.gap * .45)) : 0; // العيون تشحن قبل كل ضربة
        eye.emissiveIntensity += (.3 + hot * 2.6 + charge * 5 - eye.emissiveIntensity) * k; eye.emissive.lerp(c0.set(on ? C.hot : C.amber), k);
        owl.halos.forEach(h => { h.material.opacity += (Math.min(1, hot * .6 + charge) - h.material.opacity) * k; h.material.color.copy(eye.emissive); });
        beam.k.value += ((S.phase === 'watch' && S.caught && S.caught.length ? 0 : on) - beam.k.value) * k; beam.c.value.copy(eye.emissive);
        owl.beams.forEach((b, i) => { b.visible = beam.k.value > .01; b.rotation.y = Math.sin(now * 1.3 + i * 2) * .16; });
        spot.intensity += (on * 260 - spot.intensity) * k; spot.color.copy(eye.emissive); spot.target.position.x = Math.sin(headA) * 18;
        owl.irises.forEach((g, i) => { g.rotation.z += dt * (i ? -1 : 1) * (on ? 1.6 : .3); });
        const run = S.phase === 'watch' ? 0 : S.phase === 'warn' ? 3.4 : .8; owl.key.rotation.z += dt * run; owl.gears.forEach(g => { g.rotation.z += dt * run * g.userData.sp; });
        const flap = S.phase === 'warn' ? .16 + Math.sin(now * 9) * .05 : on ? .3 : .02 + Math.sin(now * 1.2) * .015;
        owl.wings.forEach((w, i) => { w.rotation.z += ((i ? -1 : 1) * flap - w.rotation.z) * damp(dt, 6); });
    }
    function tickFeathers(dt) {
        for (let i = 0; i < FN; i++) {
            const f = F[i];
            if (f.l > 0) { f.l -= dt; f.v.y -= 3.2 * dt; f.v.multiplyScalar(1 - dt * 1.3); f.p.addScaledVector(f.v, dt); if (f.p.y < .08) { f.p.y = .08; f.v.set(0, 0, 0); } }
            dm.position.copy(f.p); dm.rotation.set(now * 2 + f.r, f.r * 3 + now, f.r); dm.scale.setScalar(f.l > 0 ? .24 * Math.min(1, f.l * 2) : 0); dm.updateMatrix(); fm.setMatrixAt(i, dm.matrix);
        }
        fm.instanceMatrix.needsUpdate = true;
    }

    // ---- الحلقة
    let raf = 0, last = performance.now(), slow = 0, level = 0, frameMs = 0;
    function size() {
        const w = el.clientWidth || innerWidth, h = el.clientHeight || innerHeight; renderer.setSize(w, h);
        cam.aspect = w / h; cam.fov = fov0 = cam.aspect < 1 ? 58 : cam.aspect < 1.4 ? 50 : 42; cam.updateProjectionMatrix(); if (laid && shape !== (shape = most())) sync(); // تغيّر شكل الشاشة: توزيع الصفوف من جديد
    }
    const ro = new ResizeObserver(size); ro.observe(el); size();
    function loop(ms) {
        raf = requestAnimationFrame(loop);
        const raw = Math.max(0, (ms - last) / 1000), dt = Math.min(raw, .3); last = ms; // الجهاز البطيء ينط إطارات بس يبقى مع وقت المباراة
        const real = Math.min(raw, 2); now += real; frame++; // الكاميرا تمشي بالوقت الفعلي حتى لو الإطارات بطيئة
        // الجهاز ما يلحق: ننزّل الدقة ثم نطفي الظلال
        slow = raw > .03 && raw < 1 ? slow + raw : Math.max(0, slow - raw * .5);
        if (slow > 4 && level < 2) { slow = 0; level++; renderer.setPixelRatio(level === 1 ? 1 : .8); size(); if (level === 2) sun.castShadow = false; }
        for (const a of P.values()) if (!a.gone) tickPlayer(a, dt, P.size > 12);
        const T0 = target(); tickOwl(dt, T0); tickLaser(dt, T0); tickFeathers(dt); world.update(now); shot(real, T0); const t0 = performance.now(); renderer.render(scene, cam); frameMs = performance.now() - t0;
    }
    raf = requestAnimationFrame(loop);
    const vis = () => { cancelAnimationFrame(raf); if (!document.hidden && !stopped) { last = performance.now(); raf = requestAnimationFrame(loop); } };
    document.addEventListener('visibilitychange', vis);

    const v3 = new T.Vector3();
    return {
        setState(s) {
            if (s.phase !== S.phase || s.cycle !== S.cycle) phaseAt = now;
            if (s.phase === 'join' && S.phase !== 'join') { for (const a of P.values()) a.rig.dispose(); P.clear(); first = true; }
            S = s; sync();
        },
        /** مكان فوق راس كل شخصية على الشاشة (للافتات الأسماء والصور) */
        heads() {
            const w = el.clientWidth, h = el.clientHeight, out = []; if (now < hideTags) return out;
            for (const [id, a] of P) {
                if (a.gone || !a.rig.root.visible || a.caught && now - a.caught > .6) continue;
                v3.copy(a.rig.root.position); v3.y += 2.7 * BIG; const d = v3.distanceTo(cam.position); v3.project(cam);
                if (v3.z < 1) out.push({ id, x: (v3.x + 1) / 2 * w, y: (1 - v3.y) / 2 * h, z: v3.z, d });
            }
            return out;
        },
        scene, // للوحة التعديل بصفحة التجربة
        info() { return { ms: frameMs, calls: renderer.info.render.calls, tris: renderer.info.render.triangles, level, geos: renderer.info.memory.geometries }; },
        stop() {
            stopped = true; cancelAnimationFrame(raf); ro.disconnect(); document.removeEventListener('visibilitychange', vis);
            for (const a of P.values()) a.rig.dispose();
            scene.traverse(o => { if (o.geometry) o.geometry.dispose(); [].concat(o.material || []).forEach(m => { if (m.map) m.map.dispose(); m.dispose(); }); });
            envRT.dispose(); renderer.dispose(); renderer.domElement.remove(); veil.remove();
        }
    };
}
