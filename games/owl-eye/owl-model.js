/**
 * «عين البومة» — مجسمات المشهد: البومة الميكانيكية والغابة (كلها مبنية بالكود، تصميم أصلي).
 * المشهد والحركة والكاميرا بـ owl-scene.js.
 *   buildOwl(glow) ← { g, head, wings, key, gears, eyeM, irises, halos, beams, beamM }  وجه الجسم والراس +Z
 *   buildWorld(scene, glow) ← { update(t) }
 */
import * as T from 'three';

const TAU = Math.PI * 2;
export const START_Z = 9, GOAL_Z = -11, OWL_Z = -19, PERCH = 2.6, OWL_K = 1.5;
export const C = { teal: '#1f8f8b', tealD: '#125a63', copper: '#c9793f', brass: '#e3b45a', dark: '#2b2230', amber: '#ffb63d', hot: '#ff6a2b' };
const clamp01 = x => Math.max(0, Math.min(1, x));
export function hash(s) { let h = 2166136261; s = String(s); for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
export function rng(a) { return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
export const metal = (color, o) => new T.MeshStandardMaterial(Object.assign({ color, metalness: .65, roughness: .38, envMapIntensity: .8 }, o));
export const matte = (color, o) => new T.MeshStandardMaterial(Object.assign({ color, roughness: .9, envMapIntensity: .25 }, o));
export function mesh(geo, mat, x, y, z, par) { const m = new T.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = m.receiveShadow = true; par.add(m); return m; }
export function glowTex() {
    const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'), r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(.3, 'rgba(255,255,255,.45)'); r.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = r; g.fillRect(0, 0, 64, 64);
    return new T.CanvasTexture(c);
}
export const halo = (glow, color, size, opacity, o) => { const s = new T.Sprite(new T.SpriteMaterial(Object.assign({ map: glow, color, transparent: true, opacity, blending: T.AdditiveBlending, depthWrite: false }, o))); s.scale.setScalar(size); return s; };
function gear(r, teeth, depth) {
    const s = new T.Shape(), n = teeth * 4;
    for (let i = 0; i < n; i++) { const a = i / n * TAU, q = i % 4 < 2 ? r : r * .82; s[i ? 'lineTo' : 'moveTo'](Math.cos(a) * q, Math.sin(a) * q); }
    const h = new T.Path(); h.absarc(0, 0, r * .32, 0, TAU, true); s.holes.push(h);
    return new T.ExtrudeGeometry(s, { depth, bevelEnabled: false }).translate(0, 0, -depth / 2);
}
/** ريشة معدنية: صفيحة مدبّبة تحت */
export function plateGeo() {
    const s = new T.Shape(); s.moveTo(-.5, .5); s.quadraticCurveTo(0, .68, .5, .5); s.quadraticCurveTo(.56, -.25, 0, -.75); s.quadraticCurveTo(-.56, -.25, -.5, .5);
    return new T.ExtrudeGeometry(s, { depth: .05, bevelEnabled: true, bevelSize: .04, bevelThickness: .04, bevelSegments: 1, curveSegments: 3 });
}

/** شعاعين من العيون (مشتركين بين البومة والحارسة نجمة): x نص المسافة بين العينين */
export function makeBeams(head, x, y, z) {
    const beamM = new T.ShaderMaterial({
        transparent: true, depthWrite: false, blending: T.AdditiveBlending, side: T.DoubleSide, uniforms: { k: { value: 0 }, c: { value: new T.Color(C.amber) } },
        vertexShader: 'varying float v; void main(){ v = uv.y; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }',
        fragmentShader: 'uniform float k; uniform vec3 c; varying float v; void main(){ gl_FragColor = vec4(c, k * pow(v, 1.8) * .22); }'
    });
    const beams = [1, -1].map(sd => {
        const p = new T.Group(); p.position.set(sd * x, y, z); p.rotation.x = .48; head.add(p);
        p.add(new T.Mesh(new T.CylinderGeometry(.35 * x / .74, 2.6, 22, 28, 1, true).translate(0, -11, 0).rotateX(-Math.PI / 2), beamM)); return p;
    });
    return { beams, beamM };
}

// ================================================================ البومة
const bodyR = y => 1.95 * Math.pow(Math.sin(Math.PI * (.14 + clamp01((y - .5) / 4.9) * .72)), .75);
export function buildOwl(glow) {
    const g = new T.Group(), M = { teal: metal(C.teal), tealD: metal(C.tealD), copper: metal(C.copper), brass: metal(C.brass, { roughness: .28 }), dark: metal(C.dark, { roughness: .6 }) };
    const rnd = rng(7), d = new T.Object3D(), col = new T.Color(), tealD = new T.Color(C.tealD), pg = plateGeo();
    const pts = []; for (let i = 0; i <= 18; i++) { const y = .5 + i / 18 * 4.9; pts.push(new T.Vector2(bodyR(y), y)); } pts[0].x = .01; pts[18].x = .9;
    mesh(new T.LatheGeometry(pts, 40), M.dark, 0, 0, 0, g);
    // صفوف الريش المعدني حوالين الجسم (أمر رسم واحد): الصدر نحاسي والظهر فيروزي
    const rows = []; for (let y = .9, k = 0; y < 5.1; y += .42, k++) { const r = bodyR(y), n = Math.round(r * 10); for (let i = 0; i < n; i++) rows.push([y, r, (i + (k % 2) / 2) / n * TAU]); }
    const plateM = metal('#ffffff', { metalness: .55, roughness: .42 }), plates = new T.InstancedMesh(pg, plateM, rows.length);
    rows.forEach(([y, r, a], i) => {
        d.position.set(Math.sin(a) * (r + .02), y, Math.cos(a) * (r + .02)); d.rotation.set(-.2, a, 0, 'YXZ'); d.scale.set(.66, .72, 1); d.updateMatrix(); plates.setMatrixAt(i, d.matrix);
        plates.setColorAt(i, col.set(Math.cos(a) > .45 ? C.copper : C.teal).lerp(tealD, rnd() * .55));
    });
    plates.castShadow = plates.receiveShadow = true; g.add(plates);
    // الجناحين: ريش طويل متراكب على كتف نحاسي
    const wings = [1, -1].map(sd => {
        const w = new T.Group(); w.position.set(sd * 1.62, 4.5, 0); g.add(w);
        mesh(new T.SphereGeometry(.62, 20, 14), M.copper, 0, 0, 0, w).scale.set(.7, 1, 1.15);
        for (let r = 0; r < 4; r++) for (let i = 0; i < (r > 2 ? 4 : 5); i++) {
            const f = mesh(pg, r === 3 ? M.brass : (r + i) % 2 ? M.teal : M.tealD, sd * (.34 + r * .03), -.55 - r * .72, -.85 + i * .42 + (r % 2) * .16, w);
            f.rotation.y = sd * Math.PI / 2; f.scale.set(.62, 1.05 + r * .12, 1.2);
        }
        return w;
    });
    for (let i = -2; i <= 2; i++) { const f = mesh(pg, i % 2 ? M.teal : M.brass, i * .42, .35, -1.35 + Math.abs(i) * .1, g); f.rotation.set(.35, Math.PI + i * .12, 0, 'YXZ'); f.scale.set(.8, 1.7, 1.4); } // ذيل
    // مفتاح الزمبرك والتروس بالظهر (قدام اللاعبين)
    const key = new T.Group(); key.position.set(0, 3.1, -2.15); g.add(key);
    mesh(new T.CylinderGeometry(.16, .2, .9, 14).rotateX(Math.PI / 2), M.brass, 0, 0, 0, key);
    for (const sd of [1, -1]) { const k = mesh(new T.SphereGeometry(.5, 20, 12), M.brass, sd * .62, 0, -.42, key); k.scale.set(1.25, .62, .22); k.rotation.z = sd * .22; } // جناحين المفتاح
    const gears = [[1.02, 14, 0, 3.1, -1.96, 1], [.5, 9, 1.02, 4.05, -1.72, -1.9], [.42, 8, -.95, 2.15, -1.84, -2.3]].map(([r, n, x, y, z, sp]) => { const m = mesh(gear(r, n, .16), M.copper, x, y, z, g); m.userData.sp = sp; return m; });
    for (const sd of [1, -1]) for (let i = -1; i <= 1; i++) mesh(new T.ConeGeometry(.2, 1, 10), M.brass, sd * .75 + i * .3, .2, 1.05 + (i ? 0 : .15), g).rotation.x = 2; // مخالب

    // ---- الراس: وجهه +Z ويلف لحاله
    mesh(new T.CylinderGeometry(1.02, 1.2, .5, 32), M.brass, 0, 5.4, 0, g);
    const head = new T.Group(); head.position.y = 6.5; g.add(head);
    mesh(new T.SphereGeometry(1.62, 40, 28), M.teal, 0, 0, 0, head).scale.set(1.12, .92, 1);
    const hp = []; for (let r = 0; r < 5; r++) { const n = 9 - Math.abs(r - 1); for (let i = 0; i < n; i++) hp.push([-.45 + r * .33, Math.PI + (i - (n - 1) / 2) * .34 + (r % 2) * .17]); }
    const hf = new T.InstancedMesh(pg, plateM, hp.length); hf.castShadow = true; head.add(hf); // ريش مؤخرة الراس
    hp.forEach(([ph, a], i) => {
        const c = Math.cos(ph); d.position.set(Math.sin(a) * c * 1.82, Math.sin(ph) * 1.5, Math.cos(a) * c * 1.62); d.rotation.set(-ph - .15, a, 0, 'YXZ'); d.scale.set(.6, .62, 1); d.updateMatrix();
        hf.setMatrixAt(i, d.matrix); hf.setColorAt(i, col.set(i % 5 === 2 ? C.copper : C.teal).lerp(tealD, rnd() * .6));
    });
    // قرصين الوجه، والعيون وحدقتها ترس
    const eyeM = new T.MeshStandardMaterial({ color: '#1b1207', emissive: C.amber, emissiveIntensity: .2, roughness: .2 }), pupM = new T.MeshBasicMaterial({ color: '#0b0710' }), irises = [], halos = [];
    for (const sd of [1, -1]) {
        const e = new T.Group(); e.position.set(sd * .74, .1, 1.28); e.rotation.y = sd * .2; head.add(e);
        mesh(new T.CylinderGeometry(.98, .8, .3, 40).rotateX(Math.PI / 2), M.copper, 0, 0, 0, e);
        for (let i = 0; i < 18; i++) { const a = i / 18 * TAU; mesh(new T.BoxGeometry(.05, .26, .05), M.brass, Math.cos(a) * .82, Math.sin(a) * .82, .17, e).rotation.z = a - Math.PI / 2; }
        mesh(new T.TorusGeometry(.66, .09, 12, 40), M.brass, 0, 0, .18, e);
        mesh(new T.SphereGeometry(.6, 32, 20).scale(1, 1, .45), eyeM, 0, 0, .15, e);
        irises.push(mesh(gear(.46, 12, .04), M.dark, 0, 0, .41, e));
        mesh(new T.SphereGeometry(.2, 20, 14).scale(1, 1, .4), pupM, 0, 0, .42, e);
        const h = halo(glow, C.amber, 3.6, 0); h.position.z = .7; e.add(h); halos.push(h);
        mesh(new T.CapsuleGeometry(.14, 1.2, 6, 12), M.brass, sd * .82, .98, 1.34, head).rotation.z = Math.PI / 2 + sd * .38; // حاجب
        mesh(new T.ConeGeometry(.34, 1.35, 5), M.copper, sd * 1.16, 1.62, .1, head).rotation.z = -sd * .42;                  // قرون الريش
        mesh(new T.ConeGeometry(.2, .9, 5), M.brass, sd * .8, 1.6, .15, head).rotation.z = -sd * .25;
    }
    mesh(new T.ConeGeometry(.3, .95, 4), M.brass, 0, -.45, 1.75, head).rotation.x = Math.PI - .28; // منقار
    const { beams, beamM } = makeBeams(head, .74, .1, 1.7);
    return { g, head, wings, key, gears, eyeM, irises, halos, beams, beamM };
}

// ================================================================ الغابة
export function buildWorld(scene, glow) {
    const rnd = rng(42), d = new T.Object3D(), col = new T.Color();
    scene.background = new T.Color('#10183a'); scene.fog = new T.Fog('#16224a', 34, 95);
    scene.add(new T.Mesh(new T.SphereGeometry(120, 32, 18), new T.ShaderMaterial({
        side: T.BackSide, depthWrite: false, vertexShader: 'varying vec3 p; void main(){ p = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }',
        fragmentShader: 'varying vec3 p; void main(){ float h = clamp(p.y * 1.5 + .05, 0., 1.); vec3 c = mix(vec3(.075,.14,.27), vec3(.018,.025,.09), h); gl_FragColor = vec4(c + vec3(.05,.07,.09) * exp(-abs(p.y) * 9.), 1.); }'
    })));
    const st = new Float32Array(1500); for (let i = 0; i < 500; i++) { const a = rnd() * TAU, e = .08 + rnd() * 1.3; st.set([Math.cos(a) * Math.cos(e) * 110, Math.sin(e) * 110, Math.sin(a) * Math.cos(e) * 110], i * 3); }
    scene.add(new T.Points(new T.BufferGeometry().setAttribute('position', new T.BufferAttribute(st, 3)), new T.PointsMaterial({ color: '#dfe9ff', size: .55, map: glow, transparent: true, depthWrite: false, fog: false })));
    const moon = new T.Mesh(new T.CircleGeometry(9, 48), new T.MeshBasicMaterial({ color: '#efe3bd', fog: false, toneMapped: false })); moon.position.set(-25, 35, -88); moon.lookAt(0, 5, 20); scene.add(moon);
    const mh = halo(glow, '#9db8ff', 58, .55, { fog: false }); mh.position.set(-27, 37.5, -96); scene.add(mh);
    // الأرض: عشب
    const gc = document.createElement('canvas'); gc.width = gc.height = 1024; const g = gc.getContext('2d'); g.fillStyle = '#23473f'; g.fillRect(0, 0, 1024, 1024); g.globalAlpha = .5;
    for (let i = 0; i < 9000; i++) { g.fillStyle = ['#1c3b37', '#2c5749', '#376650', '#1f4340'][i % 4]; g.fillRect(rnd() * 1024, rnd() * 1024, 2 + rnd() * 3, 5 + rnd() * 9); }
    const gt = new T.CanvasTexture(gc); gt.colorSpace = T.SRGBColorSpace; gt.wrapS = gt.wrapT = T.RepeatWrapping; gt.repeat.set(9, 9); gt.anisotropy = 4;
    const floor = new T.Mesh(new T.CircleGeometry(100, 48).rotateX(-Math.PI / 2), matte('#ffffff', { map: gt })); floor.receiveShadow = true; scene.add(floor);
    const inst = (geo, mat, n, fn, par = scene) => {
        const m = new T.InstancedMesh(geo, mat, n);
        for (let i = 0; i < n; i++) { d.position.set(0, 0, 0); d.rotation.set(0, 0, 0); d.scale.setScalar(1); fn(i, d, m); d.updateMatrix(); m.setMatrixAt(i, d.matrix); }
        m.receiveShadow = true; par.add(m); return m;
    };
    inst(new T.CylinderGeometry(1, 1.06, .12, 7), matte('#ffffff'), 150, (i, o, m) => { // بلاطات الممر
        o.position.set((rnd() - .5) * 25, .01, START_Z + 6 - rnd() * 29); o.rotation.y = rnd() * TAU; o.scale.set(.4 + rnd() * .65, .6 + rnd() * .5, .4 + rnd() * .6);
        m.setColorAt(i, col.set('#56708a').lerp(new T.Color('#3a5166'), rnd()));
    });
    // أشجار على الطرفين ورا
    const trees = Array.from({ length: 80 }, () => rnd() < .4 ? [(rnd() - .5) * 110, -34 - rnd() * 26, 1 + rnd() * .9] : [(rnd() < .5 ? -1 : 1) * (19 + rnd() * 30), 26 - rnd() * 62, .8 + rnd() * .8]);
    inst(new T.CylinderGeometry(.3, .5, 4, 7).translate(0, 2, 0), matte('#33283a'), 80, (i, o) => { const t = trees[i]; o.position.set(t[0], 0, t[1]); o.scale.setScalar(t[2]); });
    for (let l = 0; l < 3; l++) inst(new T.ConeGeometry(3.3 - l * .8, 5, 8).translate(0, 5 + l * 2.6, 0), matte('#ffffff', { flatShading: true }), 80, (i, o, m) => {
        const t = trees[i]; o.position.set(t[0], 0, t[1]); o.rotation.y = i + l; o.scale.setScalar(t[2]); m.setColorAt(i, col.set('#1b4a4c').lerp(new T.Color('#12303f'), (i * 37 % 10) / 10));
    });
    // فطر مضيء وفوانيس على حدود الممر
    inst(new T.SphereGeometry(.32, 12, 8, 0, TAU, 0, Math.PI / 2), new T.MeshStandardMaterial({ color: '#3fd6c0', emissive: '#1fae9e', emissiveIntensity: .9 }), 46, (i, o) => { o.position.set((i % 2 ? 1 : -1) * (14 + rnd() * 5), .3 + rnd() * .2, 15 - rnd() * 34); o.scale.setScalar(.5 + rnd() * 1.1); });
    const L = 12, lp = i => [(i % 2 ? 1 : -1) * 13.4, START_Z + 3 - Math.floor(i / 2) * 5];
    inst(new T.CylinderGeometry(.08, .12, 2.6, 8).translate(0, 1.3, 0), matte('#3b2f45'), L, (i, o) => { const p = lp(i); o.position.set(p[0], 0, p[1]); }).castShadow = true;
    inst(new T.OctahedronGeometry(.36, 0), new T.MeshStandardMaterial({ color: '#ffd27a', emissive: '#ffab3d', emissiveIntensity: 1.8 }), L, (i, o) => { const p = lp(i); o.position.set(p[0], 2.85, p[1]); o.scale.y = 1.35; });
    for (let i = 0; i < L; i++) { const p = lp(i), s = halo(glow, '#ffab3d', 3, .5); s.position.set(p[0], 2.85, p[1]); scene.add(s); }
    // برج البومة
    const tower = new T.Group(); tower.position.z = OWL_Z; scene.add(tower);
    mesh(new T.CylinderGeometry(3.5, 4.3, PERCH, 12), matte('#5b6480', { flatShading: true }), 0, PERCH / 2 - .1, 0, tower); mesh(new T.CylinderGeometry(3.9, 3.7, .5, 12), matte('#717b99', { flatShading: true }), 0, PERCH - .25, 0, tower);
    // العش: أغصان وبيضة ذهبية تضوي (الهدف)
    const nest = new T.Group(); nest.position.z = GOAL_Z - 1.6; scene.add(nest);
    inst(new T.CylinderGeometry(.07, .1, 2.2, 6), matte('#8a6038'), 60, (i, o) => { const a = i / 60 * TAU * 3; o.position.set(Math.cos(a) * 1.5, .15 + (i / 60) * .65, Math.sin(a) * 1.1); o.rotation.set(Math.PI / 2 + (rnd() - .5) * .5, 0, a + (rnd() - .5) * .6); }, nest).castShadow = true;
    const egg = mesh(new T.SphereGeometry(.85, 28, 20).scale(.8, 1.1, .8), new T.MeshStandardMaterial({ color: '#ffd873', emissive: '#ff9d1e', emissiveIntensity: .75, metalness: .6, roughness: .25 }), 0, 1.15, 0, nest);
    const eh = halo(glow, '#ffb13d', 6, .6); eh.position.y = 1.2; nest.add(eh);
    const el = new T.PointLight('#ffad42', 40, 14, 2); el.position.y = 2.4; nest.add(el);
    const line = new T.Mesh(new T.PlaneGeometry(25, .28).rotateX(-Math.PI / 2), new T.MeshBasicMaterial({ color: C.amber, transparent: true, opacity: .75 })); line.position.set(0, .09, GOAL_Z + .9); scene.add(line); // خط الوصول
    // يراعات
    const N = 70, fp = new Float32Array(N * 3), fb = Array.from({ length: N }, () => [(rnd() - .5) * 40, .6 + rnd() * 5, 14 - rnd() * 36, rnd() * TAU]), fg = new T.BufferGeometry().setAttribute('position', new T.BufferAttribute(fp, 3));
    const ff = new T.Points(fg, new T.PointsMaterial({ color: '#d9ff8a', size: .34, map: glow, transparent: true, depthWrite: false, blending: T.AdditiveBlending })); ff.frustumCulled = false; scene.add(ff);
    return {
        update(t) {
            fb.forEach((b, i) => { fp[i * 3] = b[0] + Math.sin(t * .4 + b[3]) * 1.6; fp[i * 3 + 1] = b[1] + Math.sin(t * .8 + b[3] * 2) * .6; fp[i * 3 + 2] = b[2] + Math.cos(t * .33 + b[3]) * 1.6; });
            fg.attributes.position.needsUpdate = true; egg.rotation.y = t * .5; egg.position.y = 1.15 + Math.sin(t * 1.6) * .06;
        }
    };
}
