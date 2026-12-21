/**
 * «الحارسة نجمة» — تمثال ملكة صحراوية عملاق وساحة قصرها (تصميم أصلي، كله مبني بالكود).
 * نفس واجهة owl-model.js عشان owl-scene.js يحرّكها بنفس الكود:
 *   buildStar(glow) ← { g, head, wings (الذراعين بالفوانيس), key, gears, eyeM, irises, halos, beams, beamM }
 *   buildPalace(scene, glow) ← { update(t) }
 */
import * as T from 'three';
import { mesh, metal, matte, halo, rng, makeBeams, START_Z, GOAL_Z, OWL_Z, PERCH } from './owl-model.js';

const TAU = Math.PI * 2;
const K = { stone: '#c9b08a', stoneD: '#8d775c', navy: '#1d2a63', gold: '#e6b64c', glow: '#ffc65a' };

function starShape(R, r, n = 8) {
    const s = new T.Shape();
    for (let i = 0; i < n * 2; i++) { const a = i / (n * 2) * TAU + Math.PI / 2, q = i % 2 ? r : R; s[i ? 'lineTo' : 'moveTo'](Math.cos(a) * q, Math.sin(a) * q); }
    return s;
}
const starGeo = (R, r, depth, n) => new T.ExtrudeGeometry(starShape(R, r, n), { depth, bevelEnabled: true, bevelSize: R * .06, bevelThickness: R * .06, bevelSegments: 1 }).translate(0, 0, -depth / 2);

// قماش العباية: كحلي بنجوم ذهبية وحافة هندسية تحت
function robeTex() {
    const c = document.createElement('canvas'); c.width = 2048; c.height = 1024; const g = c.getContext('2d'), rnd = rng(5);
    const bg = g.createLinearGradient(0, 0, 0, 1024); bg.addColorStop(0, '#27377f'); bg.addColorStop(1, '#141c49'); g.fillStyle = bg; g.fillRect(0, 0, 2048, 1024); g.fillStyle = K.gold;
    const star = (x, y, R) => { g.beginPath(); for (let i = 0; i < 16; i++) { const a = i / 16 * TAU, q = i % 2 ? R * .42 : R; g.lineTo(x + Math.cos(a) * q, y + Math.sin(a) * q); } g.fill(); };
    for (let y = 0; y < 8; y++) for (let x = 0; x < 16; x++) star(x * 128 + (y % 2) * 64 + 32, 70 + y * 92, 9 + rnd() * 13);
    g.fillRect(0, 806, 2048, 10); g.fillRect(0, 990, 2048, 34);
    for (let x = 0; x < 32; x++) { star(x * 64 + 32, 900, 30); g.fillRect(x * 64 - 2, 826, 4, 150); }
    const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.wrapS = T.RepeatWrapping; t.anisotropy = 4; return t;
}

// ================================================================ التمثال
export function buildStar(glow) {
    const g = new T.Group(), M = { stone: matte(K.stone, { roughness: .78 }), stoneD: matte(K.stoneD), navy: matte('#24327a', { roughness: .62, side: T.DoubleSide }), gold: metal(K.gold, { roughness: .3 }) };
    const eyeM = new T.MeshStandardMaterial({ color: '#1a1208', emissive: K.glow, emissiveIntensity: .2, roughness: .3 }), halos = [];

    // ---- العباية: مخروط واسع بطيّات تكبر لتحت
    const prof = [[2.45, 0], [2.3, .35], [1.95, 1.4], [1.68, 2.6], [1.55, 3.6], [1.6, 4.25], [1.35, 4.75], [.72, 5.12], [.5, 5.3]].map(p => new T.Vector2(p[0], p[1]));
    const robe = new T.LatheGeometry(new T.SplineCurve(prof).getPoints(40), 120), p = robe.attributes.position;
    for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), a = Math.atan2(z, x), k = 1 + Math.cos(a * 18) * .05 * Math.max(0, 1 - y / 4.2); p.setXYZ(i, x * k, y, z * k * .86); }
    robe.computeVertexNormals();
    const tex = robeTex(); tex.flipY = true; mesh(robe, matte('#ffffff', { map: tex, roughness: .7, side: T.DoubleSide }), 0, 0, 0, g);
    // حزام وقلادة ظهر: نجمة كبيرة يشوفها اللاعبين وهي معطيتهم ظهرها
    for (const sd of [1, -1]) { const m = mesh(starGeo(.78, .46, .12), M.gold, 0, 3.35, sd * 1.5, g); mesh(starGeo(.4, .22, .1), eyeM, 0, 3.35, sd * 1.62, g); m.rotation.y = sd > 0 ? 0 : Math.PI; }
    const collar = mesh(new T.TorusGeometry(1.12, .14, 10, 48).rotateX(Math.PI / 2), M.gold, 0, 4.8, 0, g); collar.scale.z = .86;
    mesh(new T.CylinderGeometry(.5, .62, .75, 24), M.stone, 0, 5.4, 0, g);

    // ---- الذراعين: كم واسع، ويد حجرية ماسكة فانوس نجمة (ترتفع مع التحذير)
    const wings = [1, -1].map(sd => {
        const w = new T.Group(); w.position.set(sd * 1.28, 4.45, 0); g.add(w);
        mesh(new T.SphereGeometry(.5, 24, 16), M.navy, 0, 0, 0, w);
        const sl = mesh(new T.CylinderGeometry(.34, .78, 2.3, 28, 1, true), M.navy, sd * .42, -1.05, 0, w); sl.rotation.z = sd * .36;
        const tr = mesh(new T.TorusGeometry(.78, .07, 8, 36).rotateX(Math.PI / 2), M.gold, sd * .83, -2.13, 0, w); tr.rotation.z = sd * .36;
        mesh(new T.CapsuleGeometry(.17, .8, 6, 14), M.stone, sd * .88, -2.3, 0, w).rotation.z = sd * .3;
        mesh(new T.SphereGeometry(.25, 18, 12).scale(1, 1.1, .8), M.stone, sd * 1.02, -2.85, 0, w);
        mesh(new T.CylinderGeometry(.03, .03, .6, 6), M.gold, sd * 1.05, -3.2, 0, w);
        mesh(starGeo(.42, .24, .3), eyeM, sd * 1.05, -3.75, 0, w); mesh(new T.ConeGeometry(.26, .24, 8), M.gold, sd * 1.05, -3.4, 0, w);
        const h = halo(glow, K.glow, 2.6, 0); h.position.set(sd * 1.05, -3.75, 0); w.add(h); halos.push(h);
        return w;
    });

    // ---- الراس: وجهه +Z
    const head = new T.Group(); head.position.y = 6.6; g.add(head);
    // وجه منحوت: بيضاوي بذقن، وخدود ومحاجر عيون
    const fg = new T.SphereGeometry(1, 64, 48), q = fg.attributes.position, G = (x, y, cx, cy, s) => Math.exp(-((x - cx) ** 2 + (y - cy) ** 2) / (2 * s * s));
    for (let i = 0; i < q.count; i++) {
        let x = q.getX(i), y = q.getY(i), z = q.getZ(i); const jaw = y < 0 ? 1 - .3 * y * y : 1; let dz = 0;
        if (z > 0) dz = -.1 * (G(x, y, .38, .12, .17) + G(x, y, -.38, .12, .17)) + .06 * (G(x, y, .45, -.22, .2) + G(x, y, -.45, -.22, .2)) + .05 * G(x, y, 0, -.82, .16);
        q.setXYZ(i, x * 1.12 * jaw, y * 1.42, z * 1.08 * jaw + dz);
    }
    fg.computeVertexNormals(); mesh(fg, M.stone, 0, 0, 0, head);
    const nose = mesh(new T.ConeGeometry(.15, .72, 4, 1).rotateY(Math.PI / 4).scale(1, 1, 1.25), M.stone, 0, -.06, 1.08, head); nose.rotation.x = -.16;
    mesh(new T.SphereGeometry(.13, 16, 10).scale(1.25, .65, .9), M.stone, 0, -.38, 1.12, head);
    const lip = (y, w, h) => mesh(new T.SphereGeometry(1, 24, 12).scale(w, h, .1), matte('#8a4f3d', { roughness: .6 }), 0, y, 1.0, head); lip(-.69, .25, .06); lip(-.79, .2, .065);
    for (const sd of [1, -1]) {
        const e = new T.Group(); e.position.set(sd * .42, .16, .9); e.rotation.set(0, sd * .34, sd * .1); head.add(e);
        mesh(new T.SphereGeometry(1, 28, 16).scale(.27, .12, .1), eyeM, 0, 0, .06, e);                                                      // عين لوزية
        const lid = mesh(new T.TorusGeometry(.27, .035, 8, 28, Math.PI), M.gold, 0, -.02, .1, e); lid.scale.y = .58;                        // جفن مذهّب
        const kohl = mesh(new T.CapsuleGeometry(.028, .22, 4, 8), M.gold, sd * .33, .03, .04, e); kohl.rotation.z = Math.PI / 2 + sd * .35; // كحلة
        const br = mesh(new T.TorusGeometry(.4, .04, 8, 24, 1.7), M.stoneD, 0, -.08, .05, e); br.rotation.z = Math.PI / 2 - .85;
        const h = halo(glow, K.glow, 1.1, 0); h.position.z = .4; e.add(h); halos.push(h);
        mesh(new T.OctahedronGeometry(.14).scale(.8, 1.7, .8), M.gold, sd * 1.14, -.62, .45, head);                                           // حلق
    }
    mesh(starGeo(.16, .08, .04), M.gold, 0, .62, 1.07, head).rotation.x = -.32;
    // شقوق الحجر تضوي مع العيون
    [[[.75, -.1], [.62, -.3], [.7, -.5], [.52, -.72]], [[-.72, .5], [-.58, .62], [-.36, .56], [-.28, .74]], [[-.8, -.25], [-.64, -.4], [-.6, -.62]]].forEach(l => {
        const pts = l.map(([x, y]) => { const ny = y / 1.42, j = ny < 0 ? 1 - .3 * ny * ny : 1, nx = x / (1.12 * j); return new T.Vector3(x, y, Math.sqrt(Math.max(0, 1 - nx * nx - ny * ny)) * 1.08 * j + .045); });
        const c = mesh(new T.TubeGeometry(new T.CatmullRomCurve3(pts, false, 'catmullrom', .1), 16, .02, 5), eyeM, 0, 0, 0, head); c.castShadow = false;
    });
    // الشيلة: قبة حول الوجه تنزل على الرقبة، وحافتها ذهب
    const hood = new T.SphereGeometry(1, 48, 32, 0, TAU, 0, Math.PI * .72).scale(1.34, 1.62, 1.3), hp = hood.attributes.position;
    const cut = []; for (let i = 0; i < hood.index.count; i += 3) { const v = [0, 1, 2].map(k => hood.index.getX(i + k)), cx = v.reduce((a, k) => a + hp.getX(k), 0) / 3, cy = v.reduce((a, k) => a + hp.getY(k), 0) / 3, cz = v.reduce((a, k) => a + hp.getZ(k), 0) / 3; if (!(cz > .25 && (cx / .98) ** 2 + ((cy + .15) / 1.13) ** 2 < 1)) cut.push(...v); }
    hood.setIndex(cut); mesh(hood, M.navy, 0, .02, -.08, head);
    const rim = []; for (let i = 0; i <= 48; i++) { const a = -.95 + i / 48 * (Math.PI + 1.9), x = Math.cos(a) * 1.0, y = Math.sin(a) * 1.15 - .13; rim.push(new T.Vector3(x, y, Math.sqrt(Math.max(.02, 1 - (x / 1.34) ** 2 - (y / 1.62) ** 2)) * 1.3 - .04)); }
    mesh(new T.TubeGeometry(new T.CatmullRomCurve3(rim), 80, .075, 8), M.gold, 0, 0, 0, head);
    mesh(new T.CylinderGeometry(1.02, 1.3, 1.1, 40, 1, true), M.navy, 0, -1.22, -.12, head).scale.z = .9;
    // تاج النجوم
    mesh(new T.CylinderGeometry(1.2, 1.28, .3, 48, 1, true), metal(K.gold, { roughness: .3, side: T.DoubleSide }), 0, .98, -.08, head);
    for (let i = 0; i < 9; i++) {
        const a = i / 9 * TAU, big = i === 0, H = big ? 1.15 : .72, cr = new T.Group(); cr.position.set(Math.sin(a) * 1.2, 1.1, Math.cos(a) * 1.2 - .08); cr.rotation.y = a; head.add(cr);
        mesh(new T.ConeGeometry(.1, H, 6), M.gold, 0, H / 2, 0, cr); mesh(starGeo(big ? .4 : .24, big ? .2 : .12, .08), big ? eyeM : M.gold, 0, H + .14, 0, cr);
    }
    const { beams, beamM } = makeBeams(head, .42, .16, 1.15);
    return { g, head, wings, key: new T.Group(), gears: [], eyeM, irises: [], halos, beams, beamM };
}

// ================================================================ ساحة القصر
export function buildPalace(scene, glow) {
    const rnd = rng(11), d = new T.Object3D(), col = new T.Color(), wallM = matte('#b98a62'), wallD = matte('#8f6649'), gold = metal(K.gold), navy = matte('#27408c', { roughness: .5 });
    scene.background = new T.Color('#1b1440'); scene.fog = new T.Fog('#33224f', 45, 120);
    scene.add(new T.Mesh(new T.SphereGeometry(130, 32, 18), new T.ShaderMaterial({
        side: T.BackSide, depthWrite: false, vertexShader: 'varying vec3 p; void main(){ p = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }',
        fragmentShader: 'varying vec3 p; void main(){ float h = clamp(p.y * 1.7, 0., 1.); vec3 c = mix(vec3(.30,.14,.24), vec3(.035,.03,.13), pow(h, .6)); gl_FragColor = vec4(c, 1.); }'
    })));
    const st = new Float32Array(2100); for (let i = 0; i < 700; i++) { const a = rnd() * TAU, e = .1 + rnd() * 1.3; st.set([Math.cos(a) * Math.cos(e) * 115, Math.sin(e) * 115, Math.sin(a) * Math.cos(e) * 115], i * 3); }
    scene.add(new T.Points(new T.BufferGeometry().setAttribute('position', new T.BufferAttribute(st, 3)), new T.PointsMaterial({ color: '#ffeccb', size: .7, map: glow, transparent: true, depthWrite: false, fog: false })));
    // هلال
    const ms = new T.Shape(); ms.absarc(0, 0, 6, .9, TAU - .9, false); ms.absarc(3.2, 0, 4.75, TAU - 1.43, 1.43, true);
    const moon = new T.Mesh(new T.ShapeGeometry(ms, 40), new T.MeshBasicMaterial({ color: '#ffe9b0', fog: false, toneMapped: false, side: T.DoubleSide })); moon.position.set(27, 36, -92); moon.rotation.z = .5; scene.add(moon);
    const mh = halo(glow, '#ffb27a', 46, .4, { fog: false }); mh.position.set(27, 36, -98); scene.add(mh);
    // أرض رملية وساحة زليج
    const gc = document.createElement('canvas'); gc.width = gc.height = 512; const g = gc.getContext('2d'); g.fillStyle = '#b5885c'; g.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 5000; i++) { g.globalAlpha = .25; g.fillStyle = i % 2 ? '#c99d6e' : '#96704b'; g.fillRect(rnd() * 512, rnd() * 512, 2 + rnd() * 9, 1 + rnd() * 2); }
    const gt = new T.CanvasTexture(gc); gt.colorSpace = T.SRGBColorSpace; gt.wrapS = gt.wrapT = T.RepeatWrapping; gt.repeat.set(16, 16);
    const floor = new T.Mesh(new T.CircleGeometry(115, 48).rotateX(-Math.PI / 2), matte('#ffffff', { map: gt })); floor.receiveShadow = true; scene.add(floor);
    const tc = document.createElement('canvas'); tc.width = tc.height = 256; const h = tc.getContext('2d'); h.fillStyle = '#c9a678'; h.fillRect(0, 0, 256, 256); h.strokeStyle = '#7e5d46'; h.lineWidth = 5; h.strokeRect(0, 0, 256, 256);
    h.fillStyle = '#2b4a86'; h.beginPath(); for (let i = 0; i < 16; i++) { const a = i / 16 * TAU, r = i % 2 ? 62 : 104; h.lineTo(128 + Math.cos(a) * r, 128 + Math.sin(a) * r); } h.fill(); h.fillStyle = '#d7b15a'; h.beginPath(); h.arc(128, 128, 26, 0, TAU); h.fill();
    const tt = new T.CanvasTexture(tc); tt.colorSpace = T.SRGBColorSpace; tt.wrapS = tt.wrapT = T.RepeatWrapping; tt.repeat.set(10, 14); tt.anisotropy = 8;
    const court = new T.Mesh(new T.PlaneGeometry(26, 36).rotateX(-Math.PI / 2), matte('#ffffff', { map: tt, roughness: .7 })); court.position.set(0, .03, 2); court.receiveShadow = true; scene.add(court);
    const inst = (geo, mat, n, fn) => { const m = new T.InstancedMesh(geo, mat, n); for (let i = 0; i < n; i++) { d.position.set(0, 0, 0); d.rotation.set(0, 0, 0); d.scale.setScalar(1); fn(i, d, m); d.updateMatrix(); m.setMatrixAt(i, d.matrix); } m.receiveShadow = true; scene.add(m); return m; };

    // جدار أروقة: لوح فيه قوس، يتكرر ورا وعلى الجنبين
    const ws = new T.Shape(); ws.moveTo(-3, 0); ws.lineTo(3, 0); ws.lineTo(3, 8); ws.lineTo(-3, 8); ws.closePath();
    const ah = new T.Path(); ah.moveTo(-1.7, 0); ah.lineTo(-1.7, 3.6); ah.quadraticCurveTo(-1.7, 5.3, 0, 6.4); ah.quadraticCurveTo(1.7, 5.3, 1.7, 3.6); ah.lineTo(1.7, 0); ah.closePath(); ws.holes.push(ah);
    const W = []; for (let i = -5; i <= 5; i++) W.push([i * 6, -33, 0]); for (let i = 0; i < 6; i++) for (const sd of [1, -1]) W.push([sd * 21, -27 + i * 6, -sd * Math.PI / 2]);
    inst(new T.ExtrudeGeometry(ws, { depth: 1.2, bevelEnabled: false, curveSegments: 10 }), wallM, W.length, (i, o) => { o.position.set(W[i][0], 0, W[i][1]); o.rotation.y = W[i][2]; });
    inst(new T.BoxGeometry(6, .5, 1.7), wallD, W.length, (i, o) => { o.position.set(W[i][0], 8.2, W[i][1]); o.rotation.y = W[i][2]; });
    inst(new T.ConeGeometry(.55, 1.1, 4), wallM, W.length * 3, (i, o) => { const w = W[Math.floor(i / 3)], k = (i % 3 - 1) * 2, r = w[2]; o.position.set(w[0] + Math.cos(r) * k, 9, w[1] - Math.sin(r) * k); o.rotation.y = r + Math.PI / 4; });
    // أبراج وقباب
    [[-21, -33, 14], [21, -33, 14], [-11, -44, 19], [11, -44, 19], [-31, -50, 24], [31, -50, 24]].forEach(([x, z, H]) => {
        mesh(new T.CylinderGeometry(2.5, 2.9, H, 20), wallM, x, H / 2, z, scene); mesh(new T.CylinderGeometry(3, 2.6, .9, 20), wallD, x, H, z, scene);
        const dm = [[2.4, 0], [2.75, .8], [2.6, 1.9], [1.6, 3.2], [.5, 4.2], [.02, 5]].map(v => new T.Vector2(v[0], v[1])); mesh(new T.LatheGeometry(new T.SplineCurve(dm).getPoints(16), 28), navy, x, H + .4, z, scene);
        mesh(new T.SphereGeometry(.3, 12, 8), gold, x, H + 5.6, z, scene);
        for (let i = 0; i < 3; i++) { const w = mesh(new T.PlaneGeometry(.7, 1.5), new T.MeshBasicMaterial({ color: '#ffb85a' }), x + (i - 1) * 1.3, H - 3 - (i % 2), z + (i === 1 ? 2.75 : 2.42), scene); w.rotation.y = (i - 1) * .5; w.castShadow = false; }
    });
    // نخيل على الجنبين
    const TR = Array.from({ length: 10 }, (_, i) => [(i % 2 ? 1 : -1) * (16.6 + rnd() * 1.6), 13 - Math.floor(i / 2) * 8.5, 6 + rnd() * 2]);
    inst(new T.CylinderGeometry(.22, .38, 1, 8).translate(0, .5, 0), matte('#6e4b35'), 10, (i, o) => { o.position.set(TR[i][0], 0, TR[i][1]); o.scale.y = TR[i][2]; });
    const leaf = new T.ConeGeometry(.45, 3.6, 4).scale(1, 1, .18).translate(0, 1.8, 0);
    inst(leaf, matte('#ffffff', { side: T.DoubleSide, flatShading: true }), 90, (i, o, m) => { const t = TR[Math.floor(i / 9)]; o.position.set(t[0], t[2], t[1]); o.rotation.set(0, i / 9 * TAU * 1.03, 1.25 + (i % 3) * .28, 'YXZ'); m.setColorAt(i, col.set(i % 2 ? '#3f7a58' : '#2d6152')); });
    // مشاعل
    const FL = []; for (let i = 0; i < 12; i++) FL.push([(i % 2 ? 1 : -1) * 13.6, START_Z + 4 - Math.floor(i / 2) * 5.2]);
    inst(new T.CylinderGeometry(.5, .2, .55, 10).translate(0, 2.1, 0), gold, 12, (i, o) => o.position.set(FL[i][0], 0, FL[i][1])); inst(new T.CylinderGeometry(.1, .24, 2, 8).translate(0, 1, 0), wallD, 12, (i, o) => o.position.set(FL[i][0], 0, FL[i][1]));
    const fl = FL.map(([x, z]) => { const a = halo(glow, '#ff9a3a', 3.4, .75), b = halo(glow, '#ffe6a8', 1.2, 1); a.position.set(x, 2.9, z); b.position.set(x, 2.75, z); scene.add(a, b); return [a, b]; });

    // الحراس: تمثالين صقر واقفين برمح على الجنبين
    const stone = matte('#a88a66'), dark = matte('#6f5a48'), eye = new T.MeshBasicMaterial({ color: '#ffc65a' });
    for (const sd of [1, -1]) {
        const f = new T.Group(); f.position.set(sd * 8.6, 0, OWL_Z + 3.5); f.rotation.y = -sd * .25; f.scale.setScalar(1.25); scene.add(f);
        mesh(new T.BoxGeometry(3, 1.1, 2.6), dark, 0, .55, 0, f); mesh(new T.BoxGeometry(3.2, .25, 2.8), gold, 0, 1.15, 0, f);
        const bp = [[.5, 0], [.95, .8], [1.1, 2], [.95, 3], [.55, 3.7], [.45, 4]].map(v => new T.Vector2(v[0], v[1])); mesh(new T.LatheGeometry(new T.SplineCurve(bp).getPoints(20), 28), stone, 0, 1.5, 0, f).scale.z = .85;
        for (let r = 0; r < 4; r++) for (let i = -2; i <= 2; i++) { const c = mesh(new T.ConeGeometry(.2, .5, 3).rotateX(Math.PI), dark, i * .32 + (r % 2) * .14 - .07, 2.5 + r * .5, .86 - Math.abs(i) * .1, f); c.scale.z = .3; }
        for (const s of [1, -1]) { const w = mesh(new T.SphereGeometry(1, 20, 14).scale(.28, 1.75, .8), dark, s * 1.02, 3.2, -.12, f); w.rotation.z = -s * .1; mesh(new T.ConeGeometry(.34, 1.1, 8), gold, s * .4, 1.45, .25, f).rotation.x = .4; }
        mesh(new T.SphereGeometry(.68, 28, 20), stone, 0, 5.85, .05, f); const bk = mesh(new T.ConeGeometry(.2, .65, 8), gold, 0, 5.72, .78, f); bk.rotation.x = Math.PI / 2 + .5;
        for (const s of [1, -1]) { mesh(new T.SphereGeometry(.11, 12, 8), eye, s * .3, 5.98, .6, f); mesh(new T.CapsuleGeometry(.05, .34, 4, 8), dark, s * .32, 6.14, .6, f).rotation.z = Math.PI / 2 + s * .4; }
        mesh(new T.CylinderGeometry(.07, .07, 8, 8), wallD, sd * 1.65, 5, .5, f); mesh(new T.ConeGeometry(.24, 1, 4), gold, sd * 1.65, 9.4, .5, f); mesh(starGeo(.34, .18, .08), gold, sd * 1.65, 8.7, .5, f);
    }
    // قاعدة التمثال (درج) والهدف: نجمة ذهبية على قاعدة
    for (let i = 0; i < 3; i++) mesh(new T.CylinderGeometry(4.2 - i * .35, 4.3 - i * .35, PERCH / 3, 8), i % 2 ? wallD : wallM, 0, PERCH / 3 * (i + .5), OWL_Z, scene);
    const goal = new T.Group(); goal.position.z = GOAL_Z - 1.6; scene.add(goal);
    mesh(new T.CylinderGeometry(1.5, 1.75, .4, 8), navy, 0, .2, 0, goal); mesh(new T.CylinderGeometry(.5, .8, .7, 8), gold, 0, .7, 0, goal);
    const star = mesh(starGeo(.95, .5, .3), new T.MeshStandardMaterial({ color: '#ffd873', emissive: '#ff9d1e', emissiveIntensity: .75, metalness: .6, roughness: .25 }), 0, 2.2, 0, goal);
    const gh = halo(glow, '#ffb13d', 6, .6); gh.position.y = 2.2; goal.add(gh); const gl = new T.PointLight('#ffad42', 45, 15, 2); gl.position.y = 2.6; goal.add(gl);
    const line = new T.Mesh(new T.PlaneGeometry(26, .3).rotateX(-Math.PI / 2), new T.MeshBasicMaterial({ color: K.glow, transparent: true, opacity: .85 })); line.position.set(0, .09, GOAL_Z + .9); scene.add(line);
    // غبار ذهبي
    const N = 80, fp = new Float32Array(N * 3), fb = Array.from({ length: N }, () => [(rnd() - .5) * 40, .4 + rnd() * 8, 14 - rnd() * 38, rnd() * TAU]), pg = new T.BufferGeometry().setAttribute('position', new T.BufferAttribute(fp, 3));
    const dust = new T.Points(pg, new T.PointsMaterial({ color: '#ffd08a', size: .2, map: glow, transparent: true, opacity: .7, depthWrite: false, blending: T.AdditiveBlending })); dust.frustumCulled = false; scene.add(dust);
    return {
        update(t) {
            fb.forEach((b, i) => { fp[i * 3] = b[0] + Math.sin(t * .3 + b[3]) * 2.2; fp[i * 3 + 1] = b[1] + Math.sin(t * .5 + b[3] * 2) * .7; fp[i * 3 + 2] = b[2]; }); pg.attributes.position.needsUpdate = true;
            star.rotation.y = t * .9; star.position.y = 2.2 + Math.sin(t * 1.6) * .1;
            fl.forEach(([a, b], i) => { const k = 1 + Math.sin(t * 9 + i * 2.1) * .07 + Math.sin(t * 15.3 + i) * .05; a.scale.setScalar(3.4 * k); b.scale.set(1.1 * k, 1.5 * k, 1); });
        }
    };
}
