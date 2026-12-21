/**
 * الدمية «لولوة» — دمية خزف عملاقة بمفتاح زنبرك، ومدينة ملاهي مهجورة بالليل (تصميم أصلي، كله مبني بالكود).
 * هويتها: شعر بنفسجي ملفلف، قبعة صغيرة مايلة، فستان نعناعي مكشكش، عين زجاج وعين زر، وخد متشقق.
 * نفس واجهة owl-model.js عشان owl-scene.js يحرّكها بنفس الكود:
 *   buildDoll(glow) ← { g, head, wings (الذراعين), key, gears, eyeM, irises, halos, beams, beamM }
 *   buildCarnival(scene, glow) ← { update(t) }
 */
import * as T from 'three';
import { mesh, metal, matte, halo, rng, makeBeams, START_Z, GOAL_Z, OWL_Z, PERCH } from './owl-model.js';

const TAU = Math.PI * 2;
const K = { skin: '#f1e4e0', mint: '#63cdb4', mintD: '#2f8f86', plum: '#5b2b63', hair: '#8f6ad0', hairD: '#6d4bb0', cream: '#fff3df', brass: '#e2b155', glow: '#ffd27a' };
const porcelain = (c, o) => new T.MeshStandardMaterial(Object.assign({ color: c, roughness: .24, envMapIntensity: .7 }, o));
const lathe = (pts, seg) => new T.LatheGeometry(new T.SplineCurve(pts.map(p => new T.Vector2(p[0], p[1]))).getPoints(28), seg);
/** كشكش: حلقة قماش متموّجة، r0 فوق و r1 تحت */
function frill(r0, r1, h, waves, amp) {
    const g = new T.CylinderGeometry(r0, r1, h, waves * 8, 4, true), p = g.attributes.position;
    for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), k = 1 + Math.cos(Math.atan2(z, x) * waves) * amp * (.5 - y / h); p.setXYZ(i, x * k, y, z * k); }
    g.computeVertexNormals(); return g;
}

// ================================================================ الدمية
export function buildDoll(glow) {
    const g = new T.Group(), halos = [], cloth = (c, o) => matte(c, Object.assign({ roughness: .75, side: T.DoubleSide }, o));
    const M = { skin: porcelain(K.skin), mint: cloth(K.mint), mintD: cloth(K.mintD), plum: cloth(K.plum), cream: cloth(K.cream), hair: matte(K.hair, { roughness: .5 }), hairD: matte(K.hairD, { roughness: .5 }), brass: metal(K.brass, { roughness: .28 }), dark: matte('#3a2740') };
    const eyeM = new T.MeshStandardMaterial({ color: '#2a1a2e', emissive: K.glow, emissiveIntensity: .2, roughness: .2 });

    // أسماء ثابتة عشان لوحة التعديل (test.html) تلقى القطع وتغيّر ألوانها
    for (const k in M) M[k].name = k; g.name = 'guard';

    // ---- الرجلين: جوارب مخططة وجزمة بنفسجية
    for (const sd of [1, -1]) {
        for (let i = 0; i < 6; i++) mesh(new T.CylinderGeometry(.27, .27, .24, 20), i % 2 ? M.cream : M.plum, sd * .5, .42 + i * .24, 0, g);
        mesh(new T.SphereGeometry(.38, 24, 16).scale(.95, .72, 1.45), M.plum, sd * .5, .25, .18, g); mesh(new T.SphereGeometry(.11, 12, 8), M.brass, sd * .5, .5, .5, g);
    }
    // ---- الفستان: أربع طبقات كشكش تكبر لتحت، وصدرية بنفسجية
    [[1.85, 2.25, 1.6, M.cream], [1.6, 2.15, 1.95, M.mint], [1.25, 1.85, 2.45, M.mintD], [.85, 1.5, 2.95, M.mint]].forEach(([a, b, y, m], i) => mesh(frill(a, b, .8, 18 - i * 2, .09), m, 0, y, 0, g));
    mesh(lathe([[.95, 3.0], [.8, 3.4], [.92, 4.0], [.98, 4.4], [.66, 4.85], [.34, 5.02]], 48), M.plum, 0, 0, 0, g).scale.z = .84;
    for (let i = 0; i < 4; i++) mesh(new T.SphereGeometry(.1, 14, 10), M.brass, 0, 3.4 + i * .34, .76 + Math.sin(i / 3 * Math.PI) * .07, g);
    mesh(frill(.36, .95, .34, 14, .12), M.cream, 0, 4.88, 0, g);
    mesh(new T.CylinderGeometry(.27, .3, .7, 24), M.skin, 0, 5.2, 0, g);
    // فيونكة كبيرة تحت المفتاح (اللي يشوفها اللاعبين وهي معطيتهم ظهرها)
    for (const sd of [1, -1]) { const b = mesh(new T.SphereGeometry(.6, 20, 14).scale(1.2, .62, .3), M.cream, sd * .68, 3.02, -1.0, g); b.rotation.z = sd * .3; const t = mesh(new T.ConeGeometry(.3, 1.5, 4).scale(1, 1, .25), M.cream, sd * .38, 2.2, -1.62, g); t.rotation.set(.35, 0, sd * .2); }
    mesh(new T.SphereGeometry(.24, 16, 12), M.brass, 0, 3.02, -1.08, g);
    // مفتاح الزنبرك
    const key = new T.Group(); key.position.set(0, 4.0, -1.35); g.add(key);
    mesh(new T.CylinderGeometry(.13, .17, 1.2, 14).rotateX(Math.PI / 2), M.brass, 0, 0, .1, key);
    for (const sd of [1, -1]) mesh(new T.TorusGeometry(.4, .13, 12, 32), M.brass, sd * .5, 0, -.5, key);

    // ---- الذراعين: كم منفوخ ومفاصل كروية
    const wings = [1, -1].map(sd => {
        const w = new T.Group(); w.position.set(sd * 1.0, 4.42, 0); g.add(w); const q = sd * .3;
        mesh(new T.SphereGeometry(.52, 24, 18).scale(1, .9, 1), M.mint, sd * .14, -.08, 0, w); mesh(frill(.36, .5, .24, 10, .1), M.cream, sd * .28, -.56, 0, w).rotation.z = q;
        mesh(new T.CapsuleGeometry(.17, .62, 6, 16), M.skin, sd * .4, -.98, 0, w).rotation.z = q; mesh(new T.SphereGeometry(.21, 18, 14), M.brass, sd * .54, -1.45, 0, w);
        mesh(new T.CapsuleGeometry(.155, .62, 6, 16), M.skin, sd * .63, -1.9, .06, w).rotation.z = q * .6; mesh(frill(.2, .32, .18, 8, .12), M.cream, sd * .7, -2.25, .08, w);
        mesh(new T.SphereGeometry(.21, 18, 14).scale(.8, 1.15, .6), M.skin, sd * .73, -2.5, .1, w); mesh(new T.CapsuleGeometry(.055, .18, 4, 8), M.skin, sd * .58, -2.45, .18, w).rotation.z = -sd * .5;
        return w;
    });

    // ---- الراس: وجهه +Z
    const head = new T.Group(); head.name = 'head'; head.position.y = 6.62; g.add(head);
    const fg = new T.SphereGeometry(1, 64, 48), p = fg.attributes.position;
    for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), j = y < 0 ? 1 - .16 * y * y : 1; p.setXYZ(i, x * 1.3 * j, y * 1.3, z * 1.2 * j); }
    fg.computeVertexNormals(); mesh(fg, M.skin, 0, 0, 0, head);
    const at = (x, y, o = 0) => { const ny = y / 1.3, j = ny < 0 ? 1 - .16 * ny * ny : 1, nx = x / (1.3 * j); return new T.Vector3(x, y, Math.sqrt(Math.max(0, 1 - nx * nx - ny * ny)) * 1.2 * j + o); };
    const tube = (l, r, m) => { const t = mesh(new T.TubeGeometry(new T.CatmullRomCurve3(l.map(([x, y]) => at(x, y, .02))), 20, r, 6), m, 0, 0, 0, head); t.castShadow = false; return t; };
    mesh(new T.SphereGeometry(.1, 14, 10), M.skin, 0, -.2, 1.2, head);
    // عين زجاج بقزحية نجمية
    const L = new T.Group(); L.position.copy(at(-.48, .1)); L.rotation.y = -.4; head.add(L); const irises = [];
    mesh(new T.SphereGeometry(.33, 28, 20).scale(1, 1.08, .42), porcelain('#ffffff'), 0, 0, 0, L); mesh(new T.SphereGeometry(.2, 24, 16).scale(1, 1, .4), eyeM, 0, 0, .1, L);
    const ir = new T.Group(); ir.position.z = .15; L.add(ir); irises.push(ir); for (let i = 0; i < 6; i++) { const s = mesh(new T.ConeGeometry(.045, .2, 4), M.hair, Math.sin(i / 6 * TAU) * .2, Math.cos(i / 6 * TAU) * .2, 0, ir); s.rotation.z = -i / 6 * TAU; }
    // عين زر نحاسي مخيّطة
    const R = new T.Group(); R.position.copy(at(.48, .1, .03)); R.rotation.y = .4; head.add(R);
    mesh(new T.CylinderGeometry(.33, .33, .1, 32).rotateX(Math.PI / 2), M.brass, 0, 0, 0, R); mesh(new T.TorusGeometry(.3, .05, 10, 36), M.brass, 0, 0, .06, R);
    for (const [x, y] of [[.1, .1], [-.1, .1], [.1, -.1], [-.1, -.1]]) mesh(new T.SphereGeometry(.06, 12, 8), eyeM, x, y, .06, R);
    for (const r of [.785, -.785]) mesh(new T.CapsuleGeometry(.022, .27, 4, 6), M.plum, 0, 0, .09, R).rotation.z = r;
    for (const e of [L, R]) { const h = halo(glow, K.glow, 1.25, 0); h.position.z = .45; e.add(h); halos.push(h); }
    // حواجب، خدود، ابتسامة مخيّطة، وشقوق تضوي
    tube([[-.72, .56], [-.5, .66], [-.28, .6]], .035, M.hairD); tube([[.28, .66], [.5, .62], [.72, .5]], .035, M.hairD);
    for (const sd of [1, -1]) { const c = mesh(new T.CircleGeometry(.17, 28), new T.MeshBasicMaterial({ color: '#e58a9b', transparent: true, opacity: .5 }), 0, 0, 0, head); c.position.copy(at(sd * .68, -.34, .05)); c.rotation.set(.25, sd * .6, 0, 'YXZ'); c.castShadow = false; }
    tube([[-.4, -.56], [-.2, -.66], [0, -.69], [.2, -.66], [.4, -.56]], .032, M.plum); for (let i = -2; i <= 2; i++) tube([[i * .15, -.59 + Math.abs(i) * .035 - .02], [i * .15, -.76 + Math.abs(i) * .035]], .018, M.plum);
    [[[-.98, .3], [-.86, .02], [-.94, -.2], [-.78, -.5]], [[-.86, .02], [-.74, -.1]], [[.2, 1.0], [.12, .82], [.22, .68], [.12, .5]]].forEach(l => tube(l, .016, eyeM));
    // الشعر: طاقية بفرق جانبي، ولفائف سميكة حوالين الراس كله
    const cap = mesh(new T.SphereGeometry(1, 48, 24, 0, TAU, 0, Math.PI * .5).scale(1.42, 1.36, 1.36), M.hair, 0, .1, -.14, head); cap.rotation.x = -.34;
    const swoop = mesh(new T.SphereGeometry(1, 32, 20).scale(.85, .26, .3), M.hairD, -.38, .95, .86, head); swoop.rotation.set(-.5, -.25, .42); const sw2 = mesh(new T.SphereGeometry(1, 28, 18).scale(.5, .22, .28), M.hair, .62, .92, .8, head); sw2.rotation.set(-.5, .5, -.6);
    const curl = new T.TorusGeometry(.2, .13, 8, 18);
    for (let i = 0; i < 13; i++) { const a = .95 + i / 12 * (TAU - 1.9), n = 6 + (i % 2); for (let k = 0; k < n; k++) { const r = 1.34 + Math.sin(k / n * Math.PI) * .16, c = mesh(curl, (i + k) % 2 ? M.hair : M.hairD, Math.sin(a) * r, .45 - k * .27, Math.cos(a) * r - .1, head); c.rotation.set(Math.PI / 2 + .3, 0, 0); c.scale.setScalar(1.12 - k * .07); } }
    // قبعة أسطوانية مايلة بشريطة ولؤلؤة
    const hat = new T.Group(); hat.name = 'hat'; hat.position.set(.5, 1.42, -.1); hat.rotation.set(-.08, 0, -.34); head.add(hat);
    mesh(new T.CylinderGeometry(.86, .86, .08, 40), M.plum, 0, 0, 0, hat); mesh(new T.CylinderGeometry(.6, .5, .85, 36), M.plum, 0, .45, 0, hat); mesh(new T.CylinderGeometry(.53, .515, .2, 36), M.mint, 0, .16, 0, hat);
    mesh(new T.SphereGeometry(.16, 20, 14), porcelain('#ffffff'), -.2, .2, .5, hat); for (let i = 0; i < 3; i++) { const f = mesh(new T.SphereGeometry(.5, 14, 10).scale(.18, 1, .5), i % 2 ? M.cream : M.mint, .5, .7, -.1 + i * .14, hat); f.rotation.z = -.5 - i * .16; }
    const { beams, beamM } = makeBeams(head, .48, .1, 1.3);
    return { g, head, wings, key, gears: [], eyeM, irises, halos, beams, beamM };
}

// ================================================================ مدينة الملاهي المهجورة
export function buildCarnival(scene, glow) {
    const rnd = rng(23), d = new T.Object3D(), col = new T.Color(), PAL = ['#e0667a', '#63cdb4', '#8f6ad0', '#f2c063', '#5b8fd6'], brass = metal(K.brass), white = porcelain('#f7efe6'), iron = matte('#4a4a72', { roughness: .6 });
    scene.background = new T.Color('#131a38'); scene.fog = new T.Fog('#2b2c56', 46, 135);
    const canvasTex = (w, h, rx, ry, draw) => { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d')); const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.wrapS = t.wrapT = T.RepeatWrapping; t.repeat.set(rx, ry); t.anisotropy = 8; return t; };
    const inst = (geo, mat, n, fn, par = scene, cast = true) => { const m = new T.InstancedMesh(geo, mat, n); for (let i = 0; i < n; i++) { d.position.set(0, 0, 0); d.rotation.set(0, 0, 0); d.scale.setScalar(1); fn(i, d, m); d.updateMatrix(); m.setMatrixAt(i, d.matrix); } m.castShadow = m.receiveShadow = cast; par.add(m); return m; };
    const bulbM = () => new T.MeshBasicMaterial({ color: '#ffffff', toneMapped: false, fog: false }), bulbG = new T.SphereGeometry(1, 10, 8);
    // سماء ونجوم وقمر
    scene.add(new T.Mesh(new T.SphereGeometry(140, 32, 18), new T.ShaderMaterial({
        side: T.BackSide, depthWrite: false, vertexShader: 'varying vec3 p; void main(){ p = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }',
        fragmentShader: 'varying vec3 p; void main(){ float h = clamp(p.y * 1.6, 0., 1.); gl_FragColor = vec4(mix(vec3(.20,.17,.34), vec3(.02,.045,.14), pow(h, .55)), 1.); }'
    })));
    const st = new Float32Array(1500); for (let i = 0; i < 500; i++) { const a = rnd() * TAU, e = .12 + rnd() * 1.3; st.set([Math.cos(a) * Math.cos(e) * 125, Math.sin(e) * 125, Math.sin(a) * Math.cos(e) * 125], i * 3); }
    scene.add(new T.Points(new T.BufferGeometry().setAttribute('position', new T.BufferAttribute(st, 3)), new T.PointsMaterial({ color: '#dfe6ff', size: .7, map: glow, transparent: true, depthWrite: false, fog: false })));
    const moon = new T.Mesh(new T.CircleGeometry(5, 48), new T.MeshBasicMaterial({ color: '#f4edd2', fog: false, toneMapped: false })); moon.position.set(22, 43, -108); scene.add(moon);
    const mh = halo(glow, '#9fb4ff', 34, .4, { fog: false }); mh.position.set(22, 43, -110); scene.add(mh);
    // أرض رطبة، وممشى خشب قديم بحافة لمبات
    const speck = canvasTex(256, 256, 22, 22, g => { g.fillStyle = '#37405a'; g.fillRect(0, 0, 256, 256); for (let i = 0; i < 1500; i++) { g.globalAlpha = .3; g.fillStyle = i % 2 ? '#2b3350' : '#46526b'; g.fillRect(rnd() * 256, rnd() * 256, 2 + rnd() * 6, 2 + rnd() * 3); } });
    const floor = new T.Mesh(new T.CircleGeometry(125, 48).rotateX(-Math.PI / 2), matte('#ffffff', { map: speck })); floor.receiveShadow = true; scene.add(floor);
    const deck = new T.Mesh(new T.PlaneGeometry(26, 36).rotateX(-Math.PI / 2), matte('#ffffff', { roughness: .65, map: canvasTex(512, 512, 2, 3, g => { for (let i = 0; i < 8; i++) { g.fillStyle = ['#7c6a78', '#85727d', '#736171', '#8d7a82'][(i * 3) % 4]; g.fillRect(0, i * 64, 512, 64); g.fillStyle = 'rgba(25,18,42,.6)'; g.fillRect(0, i * 64, 512, 4); g.fillRect((i * 197) % 512, i * 64, 4, 64); g.globalAlpha = .12; for (let k = 0; k < 7; k++) g.fillRect(rnd() * 400, i * 64 + 8 + rnd() * 50, 60 + rnd() * 200, 2); g.globalAlpha = 1; } }) })); deck.material.name = 'deck'; deck.position.set(0, .05, 2); deck.receiveShadow = true; scene.add(deck);
    inst(bulbG, bulbM(), 50, (i, o, m) => { o.position.set(i % 2 ? 13.1 : -13.1, .2, 19.5 - Math.floor(i / 2) * 1.46); o.scale.setScalar(.15); m.setColorAt(i, col.set(i % 4 < 2 ? '#ffd27a' : '#ff8fa3')); }, scene, false);

    // دولاب الهوا: إطارين وأسلاك ولمبات، والكبائن تبقى واقفة وهو يدور
    const wheel = new T.Group(), R = 17, HUB = 22; wheel.position.set(-21, HUB, -62); scene.add(wheel);
    for (const z of [1.3, -1.3]) { mesh(new T.TorusGeometry(R, .28, 8, 72), iron, 0, 0, z, wheel); mesh(new T.TorusGeometry(R * .55, .16, 6, 48), iron, 0, 0, z, wheel); }
    inst(new T.CylinderGeometry(.11, .11, R, 5).translate(0, R / 2, 0), iron, 24, (i, o) => { o.position.z = i % 2 ? 1.3 : -1.3; o.rotation.z = Math.floor(i / 2) / 12 * TAU; }, wheel, false);
    mesh(new T.CylinderGeometry(1.5, 1.5, 3.4, 24).rotateX(Math.PI / 2), brass, 0, 0, 0, wheel);
    const wb = inst(bulbG, bulbM(), 96, (i, o, m) => { const q = i < 60, a = q ? i / 60 * TAU : (i - 60) / 36 * TAU, r = q ? R : R * .55; o.position.set(Math.sin(a) * r, Math.cos(a) * r, 1.75); o.scale.setScalar(q ? .42 : .32); m.setColorAt(i, col.set(PAL[i % 4])); }, wheel, false);
    const cabins = Array.from({ length: 12 }, (_, i) => { const c = new T.Group(), a = i / 12 * TAU, m = matte(PAL[i % 5]); c.position.set(Math.sin(a) * R, Math.cos(a) * R, 0); wheel.add(c); mesh(new T.CylinderGeometry(1.35, 1.0, 1.4, 12), m, 0, -2.2, 0, c); mesh(new T.ConeGeometry(1.6, .9, 12), m, 0, -.45, 0, c); mesh(new T.CylinderGeometry(.08, .08, 1.6, 6), iron, 0, -1.2, 0, c); return c; });
    for (const z of [2.6, -2.6]) for (const s of [1, -1]) { const l = mesh(new T.CylinderGeometry(.35, .5, HUB * 1.08, 8), iron, -21 + s * 4.3, HUB / 2, -62 + z, scene); l.rotation.z = s * .385; }
    const wh = halo(glow, '#b79cff', 50, .3, { fog: false }); wh.position.set(-21, HUB, -66); scene.add(wh);

    // الأفعوانية: سكة تلف ورا المشهد بأعمدتها، وقطار يمشي عليها
    const path = new T.CatmullRomCurve3([[-58, 7, -74], [-38, 15, -80], [-12, 6, -78], [8, 20, -76], [24, 9, -72], [40, 24, -70], [56, 8, -62], [60, 5, -88], [10, 5, -100], [-50, 5, -94]].map(v => new T.Vector3(...v)), true);
    for (const o of [.7, -.7]) mesh(new T.TubeGeometry(new T.CatmullRomCurve3(path.getPoints(120).slice(0, -1).map(v => v.clone().add(new T.Vector3(0, 0, o))), true), 200, .17, 5, true), matte('#c9566c'), 0, 0, 0, scene).castShadow = false;
    const ties = path.getSpacedPoints(90); inst(new T.BoxGeometry(.25, .16, 1.9), iron, 90, (i, o) => o.position.copy(ties[i]), scene, false); inst(new T.CylinderGeometry(.16, .24, 1, 6).translate(0, .5, 0), iron, 45, (i, o) => { const v = ties[i * 2]; o.position.set(v.x, 0, v.z); o.scale.y = v.y; }, scene, false);
    const cars = Array.from({ length: 5 }, (_, i) => { const c = new T.Group(); scene.add(c); mesh(new T.CapsuleGeometry(.95, 1.3, 6, 14).rotateX(Math.PI / 2), matte(PAL[(i + 3) % 5]), 0, .95, 0, c); if (!i) { const h = halo(glow, '#ffe0a0', 5, .9); h.position.set(0, 1, 1.9); c.add(h); } return c; });

    // الدوّارة: سقف مخطط وأعمدة نحاس وأهلّة تركب عليها
    const stripe = (a, b, n) => canvasTex(256, 8, n, 1, g => { g.fillStyle = a; g.fillRect(0, 0, 128, 8); g.fillStyle = b; g.fillRect(128, 0, 128, 8); });
    const ride = new T.Group(); ride.position.set(22, 0, -42); scene.add(ride);
    mesh(new T.CylinderGeometry(7.6, 8, 1.2, 40), matte('#8d3a58'), 0, .6, 0, ride); mesh(new T.ConeGeometry(8.6, 4.2, 40), matte('#ffffff', { map: stripe('#63cdb4', '#fff3df', 10) }), 0, 11.4, 0, ride); mesh(new T.CylinderGeometry(8.6, 8.4, 1.1, 40, 1, true), matte('#ffffff', { side: T.DoubleSide, map: stripe('#f2c063', '#8d3a58', 20) }), 0, 8.8, 0, ride);
    mesh(new T.CylinderGeometry(2, 2, 8, 24), matte('#ffffff', { map: stripe('#8f6ad0', '#fff3df', 6) }), 0, 5, 0, ride); mesh(new T.SphereGeometry(.7, 18, 12), brass, 0, 13.8, 0, ride);
    const spin = new T.Group(); ride.add(spin); inst(new T.CylinderGeometry(.1, .1, 8, 8), brass, 10, (i, o) => { const a = i / 10 * TAU; o.position.set(Math.sin(a) * 6.2, 5, Math.cos(a) * 6.2); }, spin);
    const seats = Array.from({ length: 10 }, (_, i) => { const a = i / 10 * TAU, m = mesh(new T.TorusGeometry(1, .34, 10, 22, Math.PI * 1.15), matte(PAL[i % 5]), Math.sin(a) * 6.2, 4, Math.cos(a) * 6.2, spin); m.rotation.set(0, a + Math.PI / 2, Math.PI * .93, 'YXZ'); return m; });
    const rb = inst(bulbG, bulbM(), 30, (i, o, m) => { const a = i / 30 * TAU; o.position.set(Math.sin(a) * 8.7, 8.15, Math.cos(a) * 8.7); o.scale.setScalar(.22); m.setColorAt(i, col.set(i % 2 ? '#ffd27a' : '#fff3df')); }, ride, false);

    // خيام مخططة على الجنبين
    const TN = [[-22, 8, 5, '#e0667a'], [23, 5, 5.4, '#5b8fd6'], [-23, -7, 5.8, '#8f6ad0'], [24, -11, 5.2, '#e0667a'], [-25, -24, 6.4, '#63cdb4'], [-9, -46, 5.5, '#f2c063']];
    TN.forEach(([x, z, r, c]) => {
        const t = new T.Group(), m = matte('#ffffff', { map: stripe(c, '#efe2d4', 8), side: T.DoubleSide }); t.position.set(x, 0, z); t.rotation.y = Math.atan2(-x, 10 - z); scene.add(t);
        mesh(new T.CylinderGeometry(r, r * 1.04, 4.4, 36, 1, true), m, 0, 2.2, 0, t); mesh(lathe([[r * 1.1, 4.1], [r * .62, 5.5], [r * .24, 7.4], [.06, 9.4]], 36), m, 0, 0, 0, t); mesh(frill(r * 1.08, r * 1.12, .7, 18, .03), matte(c, { side: T.DoubleSide }), 0, 3.9, 0, t);
        const door = mesh(new T.CircleGeometry(1.5, 24).scale(1, 2, 1), new T.MeshBasicMaterial({ color: '#ffb968' }), 0, .9, r * 1.06, t); door.castShadow = false; const h = halo(glow, '#ffac5c', 7, .4); h.position.set(0, 1.8, r + .6); t.add(h);
        mesh(new T.CylinderGeometry(.05, .05, 1.6, 6), brass, 0, 10, 0, t); mesh(new T.ConeGeometry(.35, 1.2, 3).rotateZ(-Math.PI / 2).scale(1, 1, .15), matte(c), .6, 10.5, 0, t);
    });
    // أعمدة وحبال لمبات على طول الممشى، وبالونات مربوطة فيها
    const PZ = [13, 6, -1, -8, -15]; inst(new T.CylinderGeometry(.1, .18, 5.4, 8).translate(0, 2.7, 0), brass, 10, (i, o) => o.position.set(i % 2 ? 14.2 : -14.2, 0, PZ[Math.floor(i / 2)]));
    const SB = []; for (const x of [14.2, -14.2]) for (let k = 0; k < 4; k++) for (let i = 0; i < 9; i++) { const u = (i + .5) / 9; SB.push([x, 5.3 - Math.sin(u * Math.PI) * 1.3, PZ[k] - u * 7]); }
    const sb = inst(bulbG, bulbM(), SB.length, (i, o, m) => { o.position.set(...SB[i]); o.scale.setScalar(.19); m.setColorAt(i, col.set(['#ffd27a', '#ff8fa3', '#8ff0d8', '#c9b0ff'][i % 4])); }, scene, false);
    const lh = PZ.flatMap(z => [14.2, -14.2].map(x => { const h = halo(glow, '#ffc071', 4.6, .4); h.position.set(x, 4.8, z); scene.add(h); return h; }));
    const BL = Array.from({ length: 24 }, (_, i) => { const p = i % 8; return [(p % 2 ? 1 : -1) * (14.9 + rnd() * 1.3), 6.4 + rnd() * 1.9, PZ[Math.floor(p / 2) + 1] + (rnd() - .5) * 1.8, rnd() * TAU]; });
    inst(new T.SphereGeometry(.62, 20, 14).scale(1, 1.2, 1), porcelain('#ffffff'), 24, (i, o, m) => { o.position.set(BL[i][0], BL[i][1], BL[i][2]); m.setColorAt(i, col.set(PAL[i % 5])); });
    inst(new T.CylinderGeometry(.018, .018, 1, 4).translate(0, .5, 0), white, 24, (i, o) => { const b = BL[i], from = new T.Vector3(Math.sign(b[0]) * 14.2, 4.6, PZ[Math.floor((i % 8) / 2) + 1]), v = new T.Vector3(b[0], b[1] - .7, b[2]).sub(from); o.position.copy(from); o.scale.y = v.length(); o.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), v.normalize()); }, scene, false);
    // ضباب واطي
    const fogs = Array.from({ length: 14 }, (_, i) => { const s = halo(glow, '#8d93c9', 1, .13, { blending: T.NormalBlending }); s.scale.set(26, 5, 1); s.position.set((rnd() - .5) * 70, 1.2, -24 - rnd() * 30); scene.add(s); return [s, s.position.x, i]; });

    // الحراس: دبّين قماش مرقّعين بطبل
    const fur = matte('#b98560', { name: 'fur' }), furD = matte('#8d6045'), patch = matte('#63cdb4'), eye = new T.MeshBasicMaterial({ color: '#ffd27a' }), ball = (r, x, y, z, m, p, sx = 1, sy = 1, sz = 1) => mesh(new T.SphereGeometry(r, 28, 20).scale(sx, sy, sz), m, x, y, z, p);
    for (const sd of [1, -1]) {
        const b = new T.Group(); b.position.set(sd * 8.6, 0, OWL_Z + 3.5); b.rotation.y = -sd * .25; b.scale.setScalar(1.3); scene.add(b);
        ball(1.5, 0, 1.75, 0, fur, b, 1, 1.12, .92); ball(1.0, 0, 1.7, .62, matte('#e3c19c'), b, .9, 1, .8); ball(1.15, 0, 4.0, .1, fur, b, 1.08, .95, 1); ball(.5, 0, 3.75, 1.08, matte('#e3c19c'), b, 1.1, .8, .8); ball(.15, 0, 3.95, 1.48, furD, b, 1.3, .9, 1);
        for (const s of [1, -1]) { ball(.42, s * .9, 4.9, 0, fur, b, 1, 1, .6); ball(.25, s * .9, 4.9, .18, patch, b, 1, 1, .5); ball(.14, s * .42, 4.2, 1.08, eye, b); const br = mesh(new T.CapsuleGeometry(.05, .32, 4, 8), furD, s * .42, 4.46, 1.08, b); br.rotation.z = Math.PI / 2 + s * .4; ball(.62, s * 1.0, .55, 1.1, fur, b, .85, .85, 1.35); ball(.34, s * 1.0, .55, 1.88, patch, b, 1, 1, .3); const ar = ball(.5, s * 1.45, 2.35, .55, fur, b, .8, 1.7, .8); ar.rotation.set(-.7, 0, s * .35); }
        const dr = new T.Group(); dr.position.set(0, 1.5, 2.0); dr.rotation.x = .25; b.add(dr); mesh(new T.CylinderGeometry(.85, .85, .9, 32), matte(sd > 0 ? '#e0667a' : '#8f6ad0'), 0, 0, 0, dr); for (const y of [.45, -.45]) mesh(new T.TorusGeometry(.86, .08, 8, 36).rotateX(Math.PI / 2), brass, 0, y, 0, dr); mesh(new T.CylinderGeometry(.8, .8, .05, 32), white, 0, .46, 0, dr);
    }
    // منصة لولوة: صندوق موسيقى دائري، والهدف: لؤلؤة بصدفة
    mesh(new T.CylinderGeometry(4.0, 4.3, PERCH - .5, 48), matte('#a8475f', { roughness: .5 }), 0, (PERCH - .5) / 2, OWL_Z, scene); mesh(new T.CylinderGeometry(3.7, 3.9, .5, 48), white, 0, PERCH - .25, OWL_Z, scene);
    for (const y of [.15, PERCH - .5]) mesh(new T.TorusGeometry(y < 1 ? 4.3 : 4.02, .12, 8, 64).rotateX(Math.PI / 2), brass, 0, y, OWL_Z, scene); for (let i = 0; i < 16; i++) { const a = i / 16 * TAU; mesh(new T.SphereGeometry(.2, 12, 8), brass, Math.sin(a) * 4.18, 1.1, OWL_Z + Math.cos(a) * 4.18, scene); }
    const goal = new T.Group(); goal.position.z = GOAL_Z - 1.6; scene.add(goal);
    const sg = new T.SphereGeometry(1.5, 60, 16, 0, TAU, 0, Math.PI / 2), sp = sg.attributes.position; for (let i = 0; i < sp.count; i++) { const x = sp.getX(i), y = sp.getY(i), z = sp.getZ(i), k = 1 + Math.cos(Math.atan2(z, x) * 14) * .06; sp.setXYZ(i, x * k, y * .42, z * k); } sg.computeVertexNormals(); const shellM = porcelain('#f0a9b4', { side: T.DoubleSide });
    mesh(sg.clone().rotateX(Math.PI), shellM, 0, .66, 0, goal); const lid = mesh(sg, shellM, 0, 1.5, -1.25, goal); lid.rotation.x = -1.15;
    const pearl = mesh(new T.SphereGeometry(.72, 36, 24), new T.MeshStandardMaterial({ color: '#fff6ee', emissive: '#ffb7a0', emissiveIntensity: .4, roughness: .12, metalness: .15 }), 0, 1.35, 0, goal);
    const gh = halo(glow, '#ffd9b8', 4.2, .28); gh.position.y = 1.4; goal.add(gh); const gl = new T.PointLight('#ffd0a0', 14, 15, 2); gl.position.set(0, 3, 1.6); goal.add(gl);
    const line = new T.Mesh(new T.PlaneGeometry(26, .3).rotateX(-Math.PI / 2), new T.MeshBasicMaterial({ color: K.glow, transparent: true, opacity: .85 })); line.position.set(0, .09, GOAL_Z + .9); scene.add(line);
    // شرار ضوء طاير
    const N = 80, fp = new Float32Array(N * 3), fb = Array.from({ length: N }, () => [(rnd() - .5) * 40, .4 + rnd() * 11, 14 - rnd() * 38, rnd() * TAU]), pg = new T.BufferGeometry().setAttribute('position', new T.BufferAttribute(fp, 3));
    const dust = new T.Points(pg, new T.PointsMaterial({ color: '#e6dcff', size: .18, map: glow, transparent: true, opacity: .7, depthWrite: false, blending: T.AdditiveBlending })); dust.frustumCulled = false; scene.add(dust); const tmp = new T.Vector3();
    return {
        update(t) {
            fb.forEach((b, i) => { fp[i * 3] = b[0] + Math.sin(t * .3 + b[3]) * 2; fp[i * 3 + 1] = b[1] + Math.sin(t * .4 + b[3] * 2) * .8; fp[i * 3 + 2] = b[2]; }); pg.attributes.position.needsUpdate = true;
            pearl.position.y = 1.35 + Math.sin(t * 1.6) * .08; lh.forEach((h, i) => { h.material.opacity = .38 + Math.sin(t * 1.4 + i) * .06; });
            const w = t * .07; wheel.rotation.z = w; cabins.forEach((c, i) => { c.rotation.z = -w + Math.sin(t * 1.1 + i) * .06; });
            spin.rotation.y = t * .3; seats.forEach((m, i) => { m.position.y = 4 + Math.sin(t * 1.3 + i * 1.9) * .8; });
            cars.forEach((c, i) => { const u = (t * .022 - i * .0105 + 1) % 1; path.getPointAt(u, c.position); c.lookAt(path.getPointAt((u + .004) % 1, tmp)); });
            [wb, rb, sb].forEach((m, i) => { m.material.color.setScalar(.82 + Math.sin(t * 2.2 + i * 2) * .18); });
            fogs.forEach(([f, x, i]) => { f.position.x = x + Math.sin(t * .08 + i) * 7; });
        }
    };
}
