// «حرب الحظائر» — المشهد الثري دي (عرض فقط؛ القواعد والمؤقتات بـ barn-game.js).
// مزرعة low-poly من فوق: عشب وأشجار وسياج دائري، أرض ترابية بالنص وقن أحمر بالمنتصف،
// وحظيرة ملوّنة لكل فريق (2–4) بحرفها. الدجاج يطلع من القن ويتمشى، واللاعبين بشخصيات
// المنصة المشتركة (makeVrmRig — شكل البروفايل، docs/CHARACTERS.md) يركضون ويشيلون الدجاج.
// اللافتات (أسماء اللاعبين، أرقام الدجاج، حروف الحظائر وعدّادها) عناصر HTML فوق الكانفس
// تتبع مكانها كل إطار، عشان تبقى واضحة بالبث.
import * as THREE from 'three';
import { loadModels, makeVrmRig, CHAR_SIZE } from '../../js/agp-vrm-characters.js';
import { loadClips } from '../birthday-party/rig3d.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const T = THREE, TAU = Math.PI * 2;
const rnd = (a, b) => a + Math.random() * (b - a);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const HEAD_Y = 2.75 * CHAR_SIZE / 1.58;      // فوق راس الشخصية (طولها ~2.6م)
const RUN = 7.5;                              // سرعة الركض (متر/ث)
let FENCE = { rx: 30, rz: 19 };               // السياج الدائري (أوسع شوي بـ4 فرق)
const DIRT = { rx: 14, rz: 8.6 };             // ساحة الدجاج حول القن (واسعة عشان أرقام الدجاج ما تتراكب)
const PEN_CAP = 20;                           // أكثر دجاج يبان بحوش الحظيرة
const COOP_R = 3.4;                           // نص قطر القن (الشخصيات تلف حوله)

// أماكن الحظائر حسب عدد الفرق (الحرف A يسار الشاشة دائماً)
const BARN_SPOTS = {
    2: [[-21, 0], [21, 0]],
    3: [[-21, 0], [21, 0], [0, -13.5]],   // الثالثة ورا القن (والقن والساحة ينزلون شوي عنها: FIELD_Z)
    4: [[-17, -6.5], [17, -6.5], [-17, 7], [17, 7]]
};

const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export function mountBarn(el, opts) {
    const teams = opts.teams || [];
    const spots = BARN_SPOTS[clamp(teams.length, 2, 4)];
    FENCE = teams.length >= 3 ? { rx: 31, rz: 20.5 } : { rx: 30, rz: 19 };
    // بـ3 فرق القن وساحة الدجاج ينزلون شوي (ناحية الكاميرا) عشان يبعدون عن الحظيرة الثالثة اللي ورا القن
    const FZ = teams.length === 3 ? 3 : 0;
    let pref = opts.quality || 'auto', quality = 'mid';   // pref: اختيار المضيف (auto/low/mid/high)، quality: المستوى المطبّق فعلاً
    loadClips(opts.clipsBase || '../birthday-party/anims/').catch(() => null);

    // ---------------------------------------------------------------- المحرك
    const renderer = new T.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    renderer.outputColorSpace = T.SRGBColorSpace;
    renderer.toneMapping = T.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05;
    renderer.shadowMap.type = T.PCFSoftShadowMap;
    renderer.domElement.style.cssText = 'display:block;width:100%;height:100%';
    el.appendChild(renderer.domElement);
    const tagLayer = document.createElement('div');
    tagLayer.className = 'tags';
    el.appendChild(tagLayer);

    const scene = new T.Scene();
    scene.background = new T.Color('#86c96a');
    scene.fog = new T.Fog('#86c96a', 80, 140);
    const camera = new T.PerspectiveCamera(36, 1, 1, 260);
    const hemi = new T.HemisphereLight('#fffbe8', '#5d8a3a', 1.15); scene.add(hemi);
    const sun = new T.DirectionalLight('#fff3d6', 2.1);
    sun.position.set(-22, 46, 26);
    sun.shadow.camera.left = -38; sun.shadow.camera.right = 38; sun.shadow.camera.top = 30; sun.shadow.camera.bottom = -30;
    sun.shadow.camera.near = 10; sun.shadow.camera.far = 110; sun.shadow.bias = -0.0006; sun.shadow.normalBias = .04;
    scene.add(sun);

    const M = (c, o = {}) => new T.MeshLambertMaterial({ color: c, flatShading: true, ...o });
    const S = (c, o = {}) => new T.MeshStandardMaterial({ color: c, flatShading: true, roughness: .9, ...o });
    function shadowy(o, cast = true, recv = true) { o.traverse(m => { if (m.isMesh) { m.castShadow = cast; m.receiveShadow = recv; } }); return o; }

    // ---------------------------------------------------------------- الأرض (كانفس: عشب + تراب + ممرات للحظائر)
    const GW = 120, GD = 90;
    (function ground() {
        const W = 2048, H = Math.round(W * GD / GW), cv = document.createElement('canvas'); cv.width = W; cv.height = H;
        const g = cv.getContext('2d'), sx = W / GW, sz = H / GD, U = x => (x + GW / 2) * sx, V = z => (z + GD / 2) * sz;
        g.fillStyle = '#7fc35c'; g.fillRect(0, 0, W, H);
        for (let i = 0; i < 900; i++) { g.fillStyle = Math.random() < .5 ? 'rgba(150,214,110,.35)' : 'rgba(96,160,70,.28)'; g.beginPath(); g.arc(Math.random() * W, Math.random() * H, rnd(8, 40), 0, TAU); g.fill(); }
        // هالة رملية حول كل حظيرة وممر للساحة
        const sand = (x, z, rx, rz, a, col) => { g.save(); g.translate(U(x), V(z)); g.rotate(a); g.scale(1, rz / rx); const gr = g.createRadialGradient(0, 0, 0, 0, 0, rx * sx); gr.addColorStop(0, col); gr.addColorStop(.72, col); gr.addColorStop(1, 'rgba(216,178,120,0)'); g.fillStyle = gr; g.beginPath(); g.arc(0, 0, rx * sx, 0, TAU); g.fill(); g.restore(); };
        spots.forEach(([x, z]) => { sand(x * .55, z * .55, Math.hypot(x, z) * .55, 4.2, Math.atan2(z, x), 'rgba(214,176,118,.95)'); sand(x, z, 8.5, 7, 0, 'rgba(218,182,124,.95)'); });
        // الساحة الترابية
        g.save(); g.translate(U(0), V(FZ)); g.scale(1, DIRT.rz / DIRT.rx);
        const dg = g.createRadialGradient(0, 0, 0, 0, 0, (DIRT.rx + 2) * sx); dg.addColorStop(0, '#c49a64'); dg.addColorStop(.8, '#c9a06a'); dg.addColorStop(1, 'rgba(201,160,106,0)');
        g.fillStyle = dg; g.beginPath(); g.arc(0, 0, (DIRT.rx + 2) * sx, 0, TAU); g.fill(); g.restore();
        for (let i = 0; i < 700; i++) { const a = Math.random() * TAU, r = Math.sqrt(Math.random()) * .95; g.fillStyle = Math.random() < .6 ? 'rgba(120,84,48,.35)' : 'rgba(235,205,150,.35)'; g.beginPath(); g.arc(U(Math.cos(a) * r * DIRT.rx), V(FZ + Math.sin(a) * r * DIRT.rz), rnd(2, 7), 0, TAU); g.fill(); }
        // ورود صغيرة
        for (let i = 0; i < 120; i++) { const a = Math.random() * TAU, k = rnd(1.05, 1.5); g.fillStyle = ['#f472b6', '#facc15', '#ffffff', '#a78bfa', '#f87171'][i % 5]; g.beginPath(); g.arc(U(Math.cos(a) * FENCE.rx * k * .8), V(Math.sin(a) * FENCE.rz * k * .8), rnd(3, 5), 0, TAU); g.fill(); }
        const tex = new T.CanvasTexture(cv); tex.colorSpace = T.SRGBColorSpace; tex.anisotropy = 4;
        const plane = new T.Mesh(new T.PlaneGeometry(GW, GD), new T.MeshLambertMaterial({ map: tex }));
        plane.rotation.x = -Math.PI / 2; plane.receiveShadow = true; scene.add(plane);
        const outer = new T.Mesh(new T.PlaneGeometry(600, 600), M('#7fc35c')); outer.rotation.x = -Math.PI / 2; outer.position.y = -.05; scene.add(outer);
    }());

    // ---------------------------------------------------------------- السياج
    (function fence() {
        const n = 110, post = new T.InstancedMesh(new T.BoxGeometry(.32, 1.5, .32), M('#8a5a32'), n);
        const rails = new T.InstancedMesh(new T.BoxGeometry(1, .16, .12), M('#a36c3d'), n * 2);
        const m = new T.Matrix4(), q = new T.Quaternion(), s = new T.Vector3(), p = new T.Vector3();
        const pt = i => { const a = i / n * TAU; return [Math.cos(a) * FENCE.rx, Math.sin(a) * FENCE.rz]; };
        for (let i = 0; i < n; i++) {
            const [x, z] = pt(i), [x2, z2] = pt(i + 1);
            m.makeTranslation(x, .75, z); post.setMatrixAt(i, m);
            const len = Math.hypot(x2 - x, z2 - z), ang = Math.atan2(z2 - z, x2 - x);
            q.setFromAxisAngle(new T.Vector3(0, 1, 0), -ang); s.set(len, 1, 1);
            for (let k = 0; k < 2; k++) { p.set((x + x2) / 2, .55 + k * .6, (z + z2) / 2); m.compose(p, q, s); rails.setMatrixAt(i * 2 + k, m); }
        }
        shadowy(post); shadowy(rails); scene.add(post, rails);
    }());

    // ---------------------------------------------------------------- الأشجار والتبن
    (function trees() {
        const list = [];
        for (let i = 0; i < 240 && list.length < 95; i++) {
            const a = Math.random() * TAU, k = rnd(1.12, 1.75), x = Math.cos(a) * FENCE.rx * k, z = Math.sin(a) * FENCE.rz * k;
            if (z > 26 && Math.abs(x) < 40) continue;
            if (list.some(t => Math.hypot(t[0] - x, t[1] - z) < 4.2)) continue;
            list.push([x, z, rnd(.85, 1.35)]);
        }
        const trunk = new T.InstancedMesh(new T.CylinderGeometry(.35, .5, 2.2, 6), M('#7a4a26'), list.length);
        const leaf = new T.InstancedMesh(new T.IcosahedronGeometry(2.3, 0), M('#ffffff'), list.length * 3);
        const m = new T.Matrix4(), q = new T.Quaternion(), s = new T.Vector3(), p = new T.Vector3(), c = new T.Color();
        list.forEach(([x, z, k], i) => {
            m.compose(p.set(x, 1.1 * k, z), q.identity(), s.set(k, k, k)); trunk.setMatrixAt(i, m);
            for (let j = 0; j < 3; j++) {
                const kk = k * (1 - j * .2);
                q.setFromEuler(new T.Euler(rnd(0, 1), rnd(0, 6), rnd(0, 1)));
                m.compose(p.set(x + rnd(-.4, .4), (2.6 + j * 1.5) * k, z + rnd(-.4, .4)), q, s.set(kk, kk * .9, kk)); leaf.setMatrixAt(i * 3 + j, m);
                leaf.setColorAt(i * 3 + j, c.setHSL(rnd(.27, .33), rnd(.45, .6), rnd(.36, .46)));
            }
        });
        shadowy(trunk); shadowy(leaf); scene.add(trunk, leaf);
        // بالات تبن
        // بـ3 فرق البالة اللي فوق تتأخر شوي عن الحظيرة الثالثة وحوشها
        (teams.length === 3 ? [[-9, 15.5], [-6.8, 16.2], [14, -14.5]] : [[-9, 15.5], [-6.8, 16.2], [12, -15.5]]).forEach(([x, z], i) => {
            const b = new T.Mesh(new T.CylinderGeometry(1.1, 1.1, 1.8, 10), M('#e5b94e'));
            b.rotation.z = Math.PI / 2; b.rotation.y = i * .7; b.position.set(x, 1.1, z); scene.add(shadowy(b));
        });
    }());

    // ---------------------------------------------------------------- القن بالمنتصف
    const coop = new T.Group(); coop.position.z = FZ; scene.add(coop);
    let coopDoor;
    (function buildCoop() {
        const body = new T.Mesh(new T.BoxGeometry(5, 3.4, 4.4), S('#c0392b')); body.position.y = 1.7; coop.add(body);
        const roof = new T.Mesh(new T.CylinderGeometry(3.35, 3.35, 4.8, 3, 1), S('#a93226'));
        roof.rotation.x = -Math.PI / 2; roof.scale.set(1, 1, .55); roof.position.y = 4.3; coop.add(roof);
        const frame = new T.Mesh(new T.BoxGeometry(1.9, 2.3, .2), S('#6b3f1f')); frame.position.set(0, 1.15, 2.22); coop.add(frame);
        coopDoor = new T.Group(); coopDoor.position.set(-.8, 0, 2.35); coop.add(coopDoor);
        const leaf = new T.Mesh(new T.BoxGeometry(1.6, 2.1, .12), S('#b9773f')); leaf.position.set(.8, 1.05, 0); coopDoor.add(leaf);
        const ramp = new T.Mesh(new T.BoxGeometry(1.6, .12, 1.6), S('#9a6a3c')); ramp.position.set(0, .2, 3.1); ramp.rotation.x = .25; coop.add(ramp);
        shadowy(coop);
    }());
    let coopOpen = true;
    const COOP_DOOR = { x: 0, z: 3.6 + FZ };

    // ---------------------------------------------------------------- الحظائر
    // حظيرة ريفية بلون الفريق: أساس حجري، جدران بزوايا بيضاء، سقف «جامبريل» بلون أغمق،
    // باب بإطار X وشباك علّية فيه تبن، وديك فوق السقف. جنبها حوش مسيّج يبان فيه دجاج الفريق.
    const WHITE = S('#f4efe6'), STONE = S('#a8a29e'), WOOD = S('#7a4a2a'), HAY = S('#e9c46a'), GLASS = S('#3b2a1f');
    function gambrel(outer, inner, depth, mat) {
        const sh = new T.Shape(); outer.forEach(([a, b], k) => k ? sh.lineTo(a, b) : sh.moveTo(a, b));
        if (inner) inner.slice().reverse().forEach(([a, b]) => sh.lineTo(a, b));
        const geo = new T.ExtrudeGeometry(sh, { depth, bevelEnabled: false }); geo.translate(0, 0, -depth / 2);
        return new T.Mesh(geo, mat);
    }
    const barns = spots.map(([x, z], i) => {
        const col = new T.Color(teams[i].color), dark = col.clone().multiplyScalar(.48), mid = col.clone().multiplyScalar(.86);
        const g = new T.Group(); g.position.set(x, 0, z);
        // الباب (محلياً +z) يطالع ناحية القن: حظائر الجنب يمين/يسار، والفوق لتحت
        const face = Math.abs(x) > 1 ? (x < 0 ? Math.PI / 2 : -Math.PI / 2) : (z < 0 ? 0 : Math.PI);
        g.rotation.y = face;
        const W = 6.6, D = 6, H = 4.2, B0 = .4;
        const base = new T.Mesh(new T.BoxGeometry(W + .4, B0, D + .4), STONE); base.position.y = B0 / 2; g.add(base);
        const body = new T.Mesh(new T.BoxGeometry(W, H, D), S(col)); body.position.y = B0 + H / 2; g.add(body);
        // ألواح خشب طولية على الجنبين (خطوط أغمق)
        for (let k = -2; k <= 2; k++) [-1, 1].forEach(sd => { const pl = new T.Mesh(new T.BoxGeometry(.06, H - .3, .12), S(mid)); pl.position.set(sd * (W / 2 + .02), B0 + H / 2, k * 1.1); pl.rotation.y = Math.PI / 2; g.add(pl); });
        // زوايا وحزام أبيض
        [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([a, b]) => { const t = new T.Mesh(new T.BoxGeometry(.3, H, .3), WHITE); t.position.set(a * W / 2, B0 + H / 2, b * D / 2); g.add(t); });
        [1, -1].forEach(b => { const t = new T.Mesh(new T.BoxGeometry(W + .1, .26, .3), WHITE); t.position.set(0, B0 + H, b * D / 2); g.add(t); });
        // الجملون (بلون الفريق) + السقف الجامبريل (أغمق) + حافة بيضاء
        const top = B0 + H;
        const GAB = [[-W / 2, 0], [-2.4, 1.5], [0, 2.45], [2.4, 1.5], [W / 2, 0]];
        const gab = gambrel(GAB, null, D, S(col)); gab.position.y = top; g.add(gab);
        const roof = gambrel([[-W / 2 - .55, -.3], [-2.8, 1.78], [0, 2.95], [2.8, 1.78], [W / 2 + .55, -.3]], [[-W / 2 - .05, .02], [-2.45, 1.52], [0, 2.47], [2.45, 1.52], [W / 2 + .05, .02]], D + .7, S(dark));
        roof.position.y = top; g.add(roof);
        [1, -1].forEach(b => { const e = gambrel([[-W / 2 - .55, -.3], [-2.8, 1.78], [0, 2.95], [2.8, 1.78], [W / 2 + .55, -.3]], [[-W / 2 - .3, -.12], [-2.6, 1.64], [0, 2.7], [2.6, 1.64], [W / 2 + .3, -.12]], .14, WHITE); e.position.set(0, top, b * (D / 2 + .36)); g.add(e); });
        // شباك العلّية (فيه تبن) فوق الباب
        const loft = new T.Group(); loft.position.set(0, top + 1.05, D / 2 + .02); g.add(loft);
        const lf = new T.Mesh(new T.BoxGeometry(1.5, 1.3, .1), WHITE); loft.add(lf);
        const li = new T.Mesh(new T.BoxGeometry(1.15, .95, .12), GLASS); li.position.z = .02; loft.add(li);
        const hay = new T.Mesh(new T.BoxGeometry(1.05, .4, .14), HAY); hay.position.set(0, -.25, .04); loft.add(hay);
        // الباب بإطار X
        const door = new T.Group(); door.position.set(0, B0, D / 2 + .02);
        const dw = new T.Mesh(new T.BoxGeometry(2.9, 3.1, .1), WOOD); dw.position.y = 1.55; door.add(dw);
        const fr = (w, h, px, py, rz) => { const b = new T.Mesh(new T.BoxGeometry(w, h, .14), WHITE); b.position.set(px, py, .06); b.rotation.z = rz; door.add(b); };
        fr(3.1, .22, 0, 3.1, 0); fr(3.1, .22, 0, .05, 0); fr(.22, 3.1, -1.45, 1.55, 0); fr(.22, 3.1, 1.45, 1.55, 0); fr(.2, 4.1, 0, 1.55, .76); fr(.2, 4.1, 0, 1.55, -.76);
        g.add(door);
        // شبابيك الجنب
        [-1, 1].forEach(sd => { const w = new T.Group(); w.position.set(sd * (W / 2 + .03), B0 + H * .62, -1); w.rotation.y = sd * Math.PI / 2; const a = new T.Mesh(new T.BoxGeometry(1.2, 1, .08), WHITE), b = new T.Mesh(new T.BoxGeometry(.9, .72, .1), GLASS); b.position.z = .01; w.add(a, b); g.add(w); });
        // ديك الريح فوق السقف
        const vane = new T.Group(); vane.position.set(0, top + 2.95, 0); g.add(vane);
        const pole = new T.Mesh(new T.CylinderGeometry(.05, .05, 1.1, 5), S('#3f3f46')); pole.position.y = .55; vane.add(pole);
        const rooster = new T.Mesh(new T.ConeGeometry(.28, .7, 4), new T.MeshStandardMaterial({ color: '#f5c542', metalness: .6, roughness: .3, flatShading: true })); rooster.rotation.z = Math.PI / 2; rooster.position.y = 1.15; vane.add(rooster);
        // حوش الدجاج: جنب الحظيرة (ناحية الكاميرا؛ وبـ4 فرق ناحية الطرف) — محلياً بعرض PW ×عمق PD
        const PW = 4.6, PD = 6, off = W / 2 + PW / 2 + .45;
        // جنب الحظيرة ناحية الكاميرا. بـ4 فرق ما فيه مكان بين الحظائر، فالحوش ورا الحظيرة (ناحية السياج)
        const px = Math.abs(x) < 1 ? off : off / (-Math.sin(face));
        const pen = new T.Group(); g.add(pen);
        if (teams.length >= 4) pen.position.set(0, 0, -(D / 2 + PD / 2 + .5)); else pen.position.set(px, 0, 0);
        // مكان انتظار اللاعبين (homeSpot): ورا الحظيرة، إلا لو وراها مشغول —
        // بـ4 فرق (الحوش وراها) على جنبها ناحية الطرف، والحظيرة اللي فوق (3 فرق؛ وراها تحت شريط النقاط) على جنبها اللي ما فيه حوش
        const wait = teams.length >= 4 ? { side: Math.sign(-Math.sin(face) * z) || 1 } : (Math.abs(x) < 1 && z < -1) ? { side: -Math.sign(px) } : { side: 0 };
        const floor = new T.Mesh(new T.BoxGeometry(PW, .12, PD), S('#e2c48a')); floor.position.y = .06; pen.add(floor);
        for (let k = 0; k < 26; k++) { const st = new T.Mesh(new T.BoxGeometry(rnd(.3, .6), .03, .06), HAY); st.position.set(rnd(-PW / 2 + .3, PW / 2 - .3), .13, rnd(-PD / 2 + .3, PD / 2 - .3)); st.rotation.y = rnd(0, 3); pen.add(st); }
        const posts = [];
        for (let k = 0; k <= 4; k++) { posts.push([-PW / 2 + k * PW / 4, -PD / 2], [-PW / 2 + k * PW / 4, PD / 2]); }
        for (let k = 1; k < 5; k++) { posts.push([-PW / 2, -PD / 2 + k * PD / 5], [PW / 2, -PD / 2 + k * PD / 5]); }
        posts.forEach(([a, b]) => { const pp = new T.Mesh(new T.BoxGeometry(.2, 1.15, .2), WHITE); pp.position.set(a, .58, b); pen.add(pp); });
        [.45, .9].forEach(h => {
            [[0, -PD / 2, PW, .1], [0, PD / 2, PW, .1], [-PW / 2, 0, .1, PD], [PW / 2, 0, .1, PD]].forEach(([a, b, w, d]) => { const r = new T.Mesh(new T.BoxGeometry(w, .14, d), S(col)); r.position.set(a, h, b); pen.add(r); });
        });
        const trough = new T.Mesh(new T.BoxGeometry(.5, .3, 1.8), WOOD); trough.position.set(-PW / 2 + .5, .27, PD / 2 - 1.3); pen.add(trough);
        const grain = new T.Mesh(new T.BoxGeometry(.36, .06, 1.6), HAY); grain.position.set(-PW / 2 + .5, .44, PD / 2 - 1.3); pen.add(grain);
        shadowy(g); scene.add(g);
        const doorW = new T.Vector3(0, 0, D / 2 + 1.6).applyAxisAngle(new T.Vector3(0, 1, 0), face).add(g.position);
        // لافتة الحرف + عدّاد الدجاج
        const tag = document.createElement('div'); tag.className = 'btag';
        tag.innerHTML = `<b style="--c:${teams[i].color}">${teams[i].L}</b><span class="cnt" style="--c:${teams[i].color}"><em>0</em> دجاجة</span>`;
        tagLayer.appendChild(tag);
        return { g, x, z, face, W, D, px, wait, door: { x: doorW.x, z: doorW.z }, pen, PW, PD, tag, cnt: tag.querySelector('em'), count: 0, hens: [], golds: 0 };
    });

    // ---------------------------------------------------------------- الدجاجة (مجسم)
    const CH = {
        white: S('#f8f6f1'), gold: new T.MeshStandardMaterial({ color: '#ffcc33', emissive: '#a86b00', emissiveIntensity: .35, metalness: .55, roughness: .35, flatShading: true }),
        red: S('#e03131'), orange: S('#f59f00'), black: S('#1b1b1b')
    };
    const G_BODY = new T.IcosahedronGeometry(.5, 1), G_HEAD = new T.IcosahedronGeometry(.3, 1), G_BEAK = new T.ConeGeometry(.1, .26, 4),
        G_COMB = new T.BoxGeometry(.08, .18, .26), G_LEG = new T.CylinderGeometry(.04, .04, .4, 4), G_TAIL = new T.ConeGeometry(.22, .5, 5), G_EYE = new T.SphereGeometry(.05, 5, 4);
    function chickenMesh(golden, small) {
        const g = new T.Group(), body = golden ? CH.gold : CH.white;
        const inner = new T.Group(); g.add(inner);
        const b = new T.Mesh(G_BODY, body); b.scale.set(1, .85, 1.15); b.position.y = .62; inner.add(b);
        const tail = new T.Mesh(G_TAIL, body); tail.position.set(0, .9, -.5); tail.rotation.x = -.9; inner.add(tail);
        const head = new T.Group(); head.position.set(0, 1.1, .42); inner.add(head);
        head.add(new T.Mesh(G_HEAD, body));
        const beak = new T.Mesh(G_BEAK, CH.orange); beak.rotation.x = Math.PI / 2; beak.position.set(0, -.03, .32); head.add(beak);
        const comb = new T.Mesh(G_COMB, CH.red); comb.position.set(0, .3, .02); head.add(comb);
        const wat = new T.Mesh(new T.SphereGeometry(.07, 5, 4), CH.red); wat.position.set(0, -.15, .24); head.add(wat);
        if (!small) [-1, 1].forEach(s => { const e = new T.Mesh(G_EYE, CH.black); e.position.set(s * .16, .06, .2); head.add(e); });
        [-1, 1].forEach(s => { const l = new T.Mesh(G_LEG, CH.orange); l.position.set(s * .16, .2, .05); inner.add(l); });
        g.userData = { inner, head };
        g.scale.setScalar(small ? 1.05 : 1.55);
        return g;
    }

    // دجاج حوش الحظيرة (بدون أرقام): مجسم دجاجة مدموج بألوانه (رسمة وحدة لكل حظيرة — InstancedMesh)
    const HEN_GEO = (function () {
        const parts = [], add = (geo, color, m) => { const g2 = geo.toNonIndexed ? (geo.index ? geo.toNonIndexed() : geo.clone()) : geo.clone(); g2.applyMatrix4(m); const c = new T.Color(color), n = g2.attributes.position.count, arr = new Float32Array(n * 3); for (let k = 0; k < n; k++) c.toArray(arr, k * 3); g2.setAttribute('color', new T.BufferAttribute(arr, 3)); ['uv', 'normal'].forEach(a => g2.deleteAttribute(a)); parts.push(g2); };
        const M4 = (px, py, pz, rx = 0, sx = 1, sy = 1, sz = 1) => new T.Matrix4().compose(new T.Vector3(px, py, pz), new T.Quaternion().setFromEuler(new T.Euler(rx, 0, 0)), new T.Vector3(sx, sy, sz));
        add(G_BODY, '#f8f6f1', M4(0, .62, 0, 0, 1, .85, 1.15)); add(G_TAIL, '#f1ede4', M4(0, .9, -.5, -.9));
        add(G_HEAD, '#f8f6f1', M4(0, 1.1, .42)); add(G_BEAK, '#f59f00', M4(0, 1.07, .74, Math.PI / 2)); add(G_COMB, '#e03131', M4(0, 1.4, .44));
        add(new T.SphereGeometry(.07, 5, 4), '#e03131', M4(0, .95, .66)); add(G_LEG, '#f59f00', M4(-.16, .2, .05)); add(G_LEG, '#f59f00', M4(.16, .2, .05));
        const merged = mergeGeometries(parts); merged.computeVertexNormals(); return merged;
    }());
    const HEN_MAT = new T.MeshLambertMaterial({ vertexColors: true, flatShading: true });
    const GOLD_C = new T.Color('#ffc62e'), WHITE_C = new T.Color('#ffffff');
    barns.forEach(b => {
        b.inst = new T.InstancedMesh(HEN_GEO, HEN_MAT, PEN_CAP); b.inst.count = 0; b.inst.castShadow = true; b.inst.frustumCulled = false;
        for (let k = 0; k < PEN_CAP; k++) b.inst.setColorAt(k, WHITE_C);
        b.pen.add(b.inst);
    });
    function penSpot(b) { return { x: rnd(-b.PW / 2 + .6, b.PW / 2 - .6), z: rnd(-b.PD / 2 + .6, b.PD / 2 - .6) }; }
    // n = عدد الدجاج (النقاط)، golds = كم وحدة ذهبية منها — الحوش يعرض لين PEN_CAP
    function setBarnCount(i, n, golds = 0) {
        const b = barns[i]; if (!b) return;
        b.count = n; b.cnt.textContent = n;
        const want = Math.min(PEN_CAP, Math.max(0, n));
        while (b.hens.length < want) { const sp = penSpot(b); b.hens.push({ x: sp.x, z: sp.z, ry: rnd(0, TAU), t: rnd(0, 3), to: penSpot(b), ph: rnd(0, 6), s: 0 }); }
        if (b.hens.length > want) b.hens.length = want;
        b.golds = Math.min(golds, want);
        b.hens.forEach((h, k) => b.inst.setColorAt(k, k < b.golds ? GOLD_C : WHITE_C));
        b.inst.count = want; if (b.inst.instanceColor) b.inst.instanceColor.needsUpdate = true;
    }
    const _m = new T.Matrix4(), _q = new T.Quaternion(), _v = new T.Vector3(), _s = new T.Vector3(), _e = new T.Euler();
    function updateHens(dt, t) {
        barns.forEach(b => {
            if (!b.hens.length) return;
            b.hens.forEach((h, k) => {
                h.s = Math.min(1, h.s + dt * 3);                     // تطلع بحجم صغير وتكبر
                const dx = h.to.x - h.x, dz = h.to.z - h.z, d = Math.hypot(dx, dz);
                let bob = 0;
                if (d > .1 && h.t <= 0) { const st = Math.min(d, .9 * dt); h.x += dx / d * st; h.z += dz / d * st; h.ry = Math.atan2(dx, dz); bob = Math.abs(Math.sin(t * 12 + h.ph)) * .05; }
                else { h.t -= dt; if (h.t < -rnd(2, 5)) { h.t = rnd(.5, 2); h.to = penSpot(b); } }
                _e.set(d > .1 && h.t <= 0 ? 0 : Math.max(0, Math.sin(t * 4 + h.ph)) * .18, h.ry, 0);
                _m.compose(_v.set(h.x, .12 + bob, h.z), _q.setFromEuler(_e), _s.setScalar(.95 * h.s)); b.inst.setMatrixAt(k, _m);
            });
            b.inst.instanceMatrix.needsUpdate = true;
        });
    }

    // ---------------------------------------------------------------- دجاج الساحة
    const chickens = new Map();   // num → {num, golden, g, tag, pos, target, state:'wander'|'hold'|'home'|'gone', t}
    function randomFieldPoint() {
        const rx = DIRT.rx - (teams.length >= 4 ? 1.8 : 1), rz = DIRT.rz - .9;
        for (let i = 0; i < 40; i++) {
            const a = Math.random() * TAU, r = Math.sqrt(rnd(.05, 1)), x = Math.cos(a) * r * rx, z = Math.sin(a) * r * rz;
            if (Math.hypot(x, z * 1.25) > COOP_R + 1.8) return { x, z: z + FZ };
        }
        return { x: 7, z: 3 + FZ };
    }
    // المسافة «كما تبان بالشاشة» بين دجاجتين: لافتة الرقم عريضة، فالمسافة الأفقية تحتاج أكثر
    const SEP_X = 3.6, SEP_Z = 2.6;
    const sepD = (ax, az, bx, bz) => Math.hypot((ax - bx) / SEP_X, (az - bz) / SEP_Z);
    // نقطة بعيدة قد ما نقدر عن باقي الدجاج (أفضل وحدة من عدة اقتراحات)
    function spreadPoint(self) {
        let best = null, bestD = -1;
        for (let k = 0; k < 16; k++) {
            const p = randomFieldPoint(); let m = 9;
            chickens.forEach(o => { if (o === self || o.state === 'home') return; const tx = o.state === 'wander' ? o.target.x : o.pos.x, tz = o.state === 'wander' ? o.target.z : o.pos.z; m = Math.min(m, sepD(p.x, p.z, tx, tz), sepD(p.x, p.z, o.pos.x, o.pos.z) + .3); });
            if (m > bestD) { bestD = m; best = p; }
        }
        return best || randomFieldPoint();
    }
    function addChicken(num, golden) {
        const g = shadowy(chickenMesh(golden), true, false);
        g.position.set(COOP_DOOR.x + rnd(-.6, .6), 0, COOP_DOOR.z - 1); scene.add(g);
        const tag = document.createElement('div'); tag.className = 'ctag' + (golden ? ' gold' : ''); tag.innerHTML = `<b>${num}</b>${golden ? '<s>5×</s>' : ''}`; tagLayer.appendChild(tag);
        const c = { num, golden, g, tag, pos: g.position, target: randomFieldPoint(), state: 'wander', t: rnd(0, 3), ph: rnd(0, 6), speed: rnd(1.6, 2.4) };
        // أول ما تطلع تركض لمكان فاضي بالساحة
        chickens.set(num, c);
        c.target = spreadPoint(c); c.speed = 4.2; c.t = rnd(2, 4);
        return c;
    }
    function removeChicken(num) {
        const c = chickens.get(num); if (!c) return;
        c.g.removeFromParent(); c.tag.remove(); chickens.delete(num);
    }
    function holdChicken(num) { const c = chickens.get(num); if (c) { c.state = 'hold'; c.tag.classList.add('taken'); } }
    function chickenPos(num) { const c = chickens.get(num); return c ? { x: c.pos.x, z: c.pos.z } : null; }
    function sendChickenHome(num) { const c = chickens.get(num); if (c) { c.state = 'home'; c.target = { x: COOP_DOOR.x, z: COOP_DOOR.z - 1.5 }; c.speed = 3.4; c.tag.classList.add('taken'); } }

    // ---------------------------------------------------------------- اللاعبين
    let MODELS = null;
    const players = new Map();   // id → actor
    const pendingAdd = [];
    loadModels().then(m => { MODELS = m; pendingAdd.splice(0).forEach(p => addPlayer(p)); });

    function addPlayer(p) {
        if (!MODELS) { pendingAdd.push(p); return; }
        if (players.has(p.id)) return;
        const lite = quality === 'low' || (opts.playerCount || 0) > 24;
        const kind = p.character === 'boy' ? MODELS.boy : MODELS.girl;
        const rig = makeVrmRig(kind, { n: p.n || 0, look: p.look || null, lite });
        shadowy(rig.root, quality !== 'low', false);
        const b = barns[p.team], home = homeSpot(p.team, p.slot || 0);
        rig.root.position.set(home.x, 0, home.z); rig.root.rotation.y = Math.atan2(-home.x, -home.z);
        scene.add(rig.root); rig.play(0);
        const tag = document.createElement('div'); tag.className = 'ptag'; tag.style.setProperty('--c', teams[p.team].color);
        tag.innerHTML = `<span class="nm">${esc(p.name)}</span><span class="av">${p.avatar ? `<img src="${esc(p.avatar)}" alt="" onerror="this.remove()">` : ''}<i>${esc([...String(p.name)].find(ch => /\S/.test(ch)) || '')}</i></span><span class="fx"></span>`;
        tagLayer.appendChild(tag);
        const carry = new T.Group(); carry.position.y = HEAD_Y - .15; rig.root.add(carry);
        const ring = new T.Mesh(new T.RingGeometry(.9, 1.25, 24), new T.MeshBasicMaterial({ color: '#facc15', transparent: true, opacity: .75, side: T.DoubleSide, depthWrite: false }));
        ring.rotation.x = -Math.PI / 2; ring.position.y = .06; ring.visible = false; rig.root.add(ring);
        const a = { id: p.id, team: p.team, rig, tag, fx: tag.querySelector('.fx'), pos: rig.root.position, path: [], speed: 1, resolve: null, sitUntil: 0, carry, ring, walking: false, k: players.size, acc: 0, home };
        players.set(p.id, a);
        return a;
    }
    function homeSpot(team, slot) {
        const b = barns[team]; if (!b) return { x: 0, z: 0 };
        // مكان الانتظار ورا الحظيرة: صفوف من 5 (اللي ما اختار رقم، واللي وصّل دجاجته يرجع له)
        const row = Math.floor(slot / 5), col = slot % 5;
        if (b.wait.side) return toWorld(b, b.wait.side * (b.W / 2 + 1.6 + row * 1.4), -(b.D / 2) + .3 + col * 1.3);
        return toWorld(b, (col - 2) * 1.4, -(b.D / 2 + 1.5 + row * 1.4));
    }
    // إحداثيات الحظيرة المحلية (الباب +z، والحوش على +x أو -x حسب px) ← العالم
    function toWorld(b, lx, lz) { const c = Math.cos(b.face), s = Math.sin(b.face); return { x: b.x + lx * c + lz * s, z: b.z - lx * s + lz * c }; }
    function toLocal(b, x, z) { const dx = x - b.x, dz = z - b.z, c = Math.cos(b.face), s = Math.sin(b.face); return { x: dx * c - dz * s, z: dx * s + dz * c }; }
    // اللاعب بمكان الانتظار؟ (ورا الحظيرة، أو على جنبها حسب b.wait)
    function inWait(b, x, z) { const l = toLocal(b, x, z); return b.wait.side ? l.x * b.wait.side > b.W / 2 + .6 && l.z < b.D / 2 + .3 : l.z < -(b.D / 2 + .3); }
    // من مكان الانتظار للساحة (أو العكس) يلف من حول الحظيرة: من ورا = زاوية خلفية ثم أمامية بجنبها اللي ما فيه حوش، ومن الجنب = الزاوية الأمامية
    function waitCorners(b) {
        if (b.wait.side) return [toWorld(b, b.wait.side * (b.W / 2 + 1.1), b.D / 2 + .9)];
        const sx = -Math.sign(b.px || 1) * (b.W / 2 + 1.1); return [toWorld(b, sx, -(b.D / 2 + .9)), toWorld(b, sx, b.D / 2 + .9)];
    }
    function removePlayer(id) { const a = players.get(id); if (!a) return; a.rig.dispose && a.rig.dispose(); a.rig.root.removeFromParent(); a.tag.remove(); players.delete(id); }

    // مسار مستقيم، ولو يقطع القن يلف من جنبه (القن بـ(0, FZ))
    function straight(p0, x, z) {
        const ax = p0.x, az = p0.z - FZ, bx = x, bz = z - FZ, dx = bx - ax, dz = bz - az, L2 = dx * dx + dz * dz || 1;
        const t = clamp(-(ax * dx + az * dz) / L2, 0, 1), cx = ax + dx * t, cz = az + dz * t, d = Math.hypot(cx, cz);
        const pts = [];
        if (d < COOP_R + .8 && t > .05 && t < .95 && Math.hypot(bx, bz) > COOP_R + .5) {
            let nx = cx, nz = cz; if (d < .01) { nx = -dz; nz = dx; } const k = (COOP_R + 1.8) / Math.hypot(nx, nz);
            pts.push({ x: nx * k, z: nz * k + FZ });
        }
        pts.push({ x, z });
        return pts;
    }
    // من وإلى مكان الانتظار ورا حظيرة الفريق: يلف من جنب الحظيرة بدل ما يقطعها
    function pathTo(a, x, z) {
        const b = barns[a.team], p0 = { x: a.pos.x, z: a.pos.z };
        if (!b) return straight(p0, x, z);
        const from = inWait(b, p0.x, p0.z), to = inWait(b, x, z);
        if (from === to) return straight(p0, x, z);
        const cs = waitCorners(b), front = cs[cs.length - 1];
        if (from) return [...cs, ...straight(front, x, z)];
        return [...straight(p0, front.x, front.z), ...cs.slice(0, -1).reverse(), { x, z }];
    }
    function goTo(id, x, z, speedMul = 1) {
        const a = players.get(id); if (!a) return Promise.resolve(false);
        if (a.resolve) { const r = a.resolve; a.resolve = null; r(false); }
        a.path = pathTo(a, x, z); a.speed = speedMul;
        return new Promise(res => { a.resolve = res; });
    }
    function goHome(id, speedMul = 1) { const a = players.get(id); if (!a) return Promise.resolve(false); return goTo(id, a.home.x + rnd(-.4, .4), a.home.z + rnd(-.4, .4), speedMul); }
    function goDoor(id, team, speedMul = 1) { const b = barns[team]; return goTo(id, b.door.x + rnd(-.6, .6), b.door.z + rnd(-.6, .6), speedMul); }
    function stop(id) { const a = players.get(id); if (!a) return; a.path = []; if (a.resolve) { const r = a.resolve; a.resolve = null; r(false); } }
    function setSpeed(id, k) { const a = players.get(id); if (a) a.speed = k; }
    function setCarry(id, list) {
        const a = players.get(id); if (!a) return;
        while (a.carry.children.length) a.carry.children[0].removeFromParent();
        (list || []).forEach((c, i) => { const m = chickenMesh(!!c.golden); m.scale.setScalar(1.2); m.position.set(0, i * .95, 0); a.carry.add(m); });
    }
    // وضعية القعدة على الأرض: الورك ينزل والرجلين ممدودة قدام واليدين على الركب
    function sitPose(r) {
        const b = r.bones; if (!b || !b.Hips) return;
        if (b.Hips.userData.y0 == null) b.Hips.userData.y0 = b.Hips.position.y;
        b.Hips.position.y = b.Hips.userData.y0 * .34; b.Hips.rotation.set(0, 0, 0);
        for (const [S, sd] of [['Left', 1], ['Right', -1]]) {
            b[S + 'UpLeg'] && b[S + 'UpLeg'].rotation.set(-Math.PI / 2 + .08, 0, sd * .12);
            b[S + 'Leg'] && b[S + 'Leg'].rotation.set(.15, 0, 0);
            b[S + 'Foot'] && b[S + 'Foot'].rotation.set(-.2, 0, 0);
            b[S + 'Arm'] && b[S + 'Arm'].rotation.set(.9, 0, -sd * 1.15);
            b[S + 'ForeArm'] && b[S + 'ForeArm'].rotation.set(0, 0, 0);
        }
        b.Spine && b.Spine.rotation.set(.18, 0, 0);
    }
    function sit(id, sec) {
        const a = players.get(id); if (!a) return; stop(id);
        a.sitUntil = performance.now() + sec * 1000; a.rig.play(0); a.rig.mood && a.rig.mood('sad');
        a.tag.classList.add('sit');
    }
    function setBuffs(id, b) {
        const a = players.get(id); if (!a) return;
        a.ring.visible = !!b.speed;
        a.fx.textContent = [b.speed ? '👟' : '', b.double ? '×2' : '', b.cart ? '🛒' : ''].filter(Boolean).join(' ');
        a.tag.classList.toggle('buff', !!(b.speed || b.double || b.cart));
    }
    function cheer(ids) { ids.forEach(id => { const a = players.get(id); if (a) { stop(id); a.cheer = true; a.rig.play('win'); a.rig.mood && a.rig.mood('laugh'); } }); }
    function resetPlayers() { players.forEach(a => { a.cheer = false; a.sitUntil = 0; a.tag.classList.remove('sit'); setCarry(a.id, []); setBuffs(a.id, {}); a.rig.mood && a.rig.mood('smile'); goHome(a.id, 1.4); }); }

    // ---------------------------------------------------------------- نص يطير (+1 / −1)
    function popup(team, text, color) {
        const b = barns[team]; if (!b) return;
        const el2 = document.createElement('div'); el2.className = 'pop'; el2.textContent = text; el2.style.color = color || teams[team].color;
        tagLayer.appendChild(el2);
        const v = new T.Vector3(Math.abs(b.x) < 1 ? b.x - 7 : b.x, Math.abs(b.x) < 1 ? 3.5 : 7.5, b.z).project(camera), r = renderer.domElement.getBoundingClientRect();
        el2.style.left = ((v.x + 1) / 2 * r.width) + 'px'; el2.style.top = ((1 - v.y) / 2 * r.height) + 'px';
        setTimeout(() => el2.remove(), 1500);
    }

    // ---------------------------------------------------------------- الكاميرا والحجم
    function fit() {
        const w = el.clientWidth || innerWidth, h = el.clientHeight || innerHeight;
        renderer.setSize(w, h, false);
        camera.aspect = w / h;
        // الساحة كاملة (السياج) تبان بأي نسبة شاشة
        const vf = camera.fov * Math.PI / 180, hf = 2 * Math.atan(Math.tan(vf / 2) * camera.aspect);
        const needW = FENCE.rx * 2 + 1, needD = FENCE.rz * 2 + 4;
        const dir = new T.Vector3(0, .8, .6).normalize();
        const dist = Math.max((needW / 2) / Math.tan(hf / 2), (needD * .5) / Math.tan(vf / 2));
        camera.position.copy(dir.multiplyScalar(dist)); camera.position.z += 1.5;
        camera.lookAt(0, 0, 1.5);
        camera.updateProjectionMatrix();
    }
    // «تلقائي»: أول تخمين من الجهاز نفسه (نفس سفينة النجاة games/survival-ship/ship3d.js ← guessGfx):
    // كرت شاشة برمجي أو جهاز ضعيف جداً = خفيف، كمبيوتر بكرت منفصل ومعالج 8 أنوية وذاكرة 8 جيجا = عالي، والباقي متوازن.
    // وبعدها لو اللعب تقطّع (أقل من 28 إطار بالثانية لمدة 4 ثواني) ينزل درجة وحدة لحاله.
    function guessQuality() {
        try {
            const gl = renderer.getContext(), e = gl.getExtension('WEBGL_debug_renderer_info'), g = String(e ? gl.getParameter(e.UNMASKED_RENDERER_WEBGL) : '').toLowerCase();
            const c = navigator.hardwareConcurrency || 4, m = navigator.deviceMemory || 8, mob = /android|iphone|ipad|mobile/i.test(navigator.userAgent);
            if (/swiftshader|llvmpipe|software|basic render/.test(g) || c <= 2 || m <= 2) return 'low';
            if (!mob && c >= 8 && m >= 8 && /nvidia|geforce|rtx|gtx|radeon|rx ?\d|apple m\d|intel.*arc/.test(g)) return 'high';
            return 'mid';
        } catch (e) { return 'mid'; }
    }
    const autoDrop = { t: 0, n: 0, done: false };
    function watchFps(dt) {
        if (pref !== 'auto' || autoDrop.done || quality === 'low' || document.hidden) return;
        autoDrop.t += dt; autoDrop.n++;
        if (autoDrop.t < 4) return;
        const fps = autoDrop.n / autoDrop.t; autoDrop.t = 0; autoDrop.n = 0;
        if (fps < 28) { quality = quality === 'high' ? 'mid' : 'low'; applyLevel(quality); autoDrop.done = true; }
    }
    function applyLevel(q) {
        const many = (opts.playerCount || 0) > 40;
        renderer.setPixelRatio(q === 'low' ? 1 : q === 'mid' ? Math.min(devicePixelRatio || 1, 1.5) : Math.min(devicePixelRatio || 1, 2));
        renderer.shadowMap.enabled = q !== 'low' && !many;
        sun.castShadow = renderer.shadowMap.enabled;
        sun.shadow.mapSize.set(q === 'high' ? 2048 : 1024, q === 'high' ? 2048 : 1024);
        if (sun.shadow.map) { sun.shadow.map.dispose(); sun.shadow.map = null; }
        scene.traverse(o => { if (o.material) o.material.needsUpdate = true; });
        fit();
    }
    function applyQuality(q) {
        pref = q; quality = q === 'auto' ? guessQuality() : q;
        autoDrop.t = 0; autoDrop.n = 0; autoDrop.done = false;
        applyLevel(quality);
    }
    applyQuality(pref);
    addEventListener('resize', fit);

    // ---------------------------------------------------------------- الحلقة
    const v3 = new T.Vector3();
    let last = performance.now(), frame = 0, stopped = false;
    function place(elm, x, y, z, rect) {
        v3.set(x, y, z).project(camera);
        if (v3.z > 1) { elm.style.display = 'none'; return; }
        elm.style.display = '';
        elm.style.transform = `translate(${((v3.x + 1) / 2 * rect.width).toFixed(1)}px,${((1 - v3.y) / 2 * rect.height).toFixed(1)}px)`;
    }
    function tick() {
        if (stopped) return;
        requestAnimationFrame(tick);
        const now = performance.now(), dt = Math.min(.12, (now - last) / 1000);   // جهاز بطيء: الحركة ما تبطى معه
        last = now; frame++; watchFps(dt);
        const t = now / 1000;
        // باب القن
        coopDoor.rotation.y += ((coopOpen ? -1.9 : 0) - coopDoor.rotation.y) * Math.min(1, dt * 4);
        // الدجاج
        chickens.forEach(c => {
            const inner = c.g.userData.inner, head = c.g.userData.head;
            if (c.state === 'hold') { inner.rotation.z = Math.sin(t * 18) * .12; head.rotation.x = 0; return; }
            const dx = c.target.x - c.pos.x, dz = c.target.z - c.pos.z, d = Math.hypot(dx, dz);
            if (d > .15) {
                const step = Math.min(d, c.speed * dt); c.pos.x += dx / d * step; c.pos.z += dz / d * step;
                c.g.rotation.y = Math.atan2(dx, dz); inner.rotation.z = Math.sin(t * 14 + c.ph) * .14; inner.position.y = Math.abs(Math.sin(t * 14 + c.ph)) * .06; head.rotation.x = 0;
            } else if (c.state === 'home') { removeChicken(c.num); return; }
            else {
                inner.rotation.z *= .9; inner.position.y = 0;
                head.rotation.x = Math.max(0, Math.sin(t * 5 + c.ph)) * .7;   // ينقر بالأرض
                c.t -= dt; if (c.t <= 0) { c.t = rnd(3, 6); c.target = spreadPoint(c); c.speed = rnd(1.3, 2.2); }
            }
        });
        // الدجاج ما يتلاصق: لو تقاربت لافتتين تتباعد الدجاجتين شوي
        const list = [...chickens.values()].filter(c => c.state === 'wander');
        for (let a = 0; a < list.length; a++) for (let b2 = a + 1; b2 < list.length; b2++) {
            const p1 = list[a].pos, p2 = list[b2].pos, d = sepD(p1.x, p1.z, p2.x, p2.z);
            if (d < 1 && d > 1e-4) { const k = (1 - d) * dt * 2.2, ux = (p1.x - p2.x) / SEP_X / d, uz = (p1.z - p2.z) / SEP_Z / d; p1.x += ux * k * SEP_X * .5; p1.z += uz * k * SEP_Z * .5; p2.x -= ux * k * SEP_X * .5; p2.z -= uz * k * SEP_Z * .5; }
        }
        // دجاج الحظائر يتمشى وينقر بالحوش
        if (frame % 2 === 0) updateHens(dt * 2, t);
        // اللاعبين
        const many = players.size > 30;
        players.forEach(a => {
            const r = a.rig;
            if (a.sitUntil) {
                if (now >= a.sitUntil) { a.sitUntil = 0; a.tag.classList.remove('sit'); r.mood && r.mood('smile'); a.pos.y = 0; }
                else r.root.rotation.z = Math.sin(t * 3) * .04;
            } else r.root.rotation.z = 0;
            if (a.path.length && !a.sitUntil) {
                const p = a.path[0], dx = p.x - a.pos.x, dz = p.z - a.pos.z, d = Math.hypot(dx, dz), sp = RUN * a.speed;
                if (d < .2) { a.path.shift(); if (!a.path.length && a.resolve) { const res = a.resolve; a.resolve = null; res(true); } }
                else {
                    const step = Math.min(d, sp * dt); a.pos.x += dx / d * step; a.pos.z += dz / d * step;
                    const ry = Math.atan2(dx, dz); let dr = ry - r.root.rotation.y; dr = Math.atan2(Math.sin(dr), Math.cos(dr)); r.root.rotation.y += dr * Math.min(1, dt * 12);
                    if (!a.walking) { a.walking = true; r.play(1); } r.setSpeed && r.setSpeed(sp * .55);
                }
            } else if (a.walking) { a.walking = false; if (!a.cheer) r.play(0); }
            if (a.carry.children.length) a.carry.children.forEach((m, i) => { m.userData.inner.rotation.z = Math.sin(t * 16 + i) * .2; });
            a.ring.visible && (a.ring.rotation.z += dt * 3);
            a.acc += dt;
            if (!many || (frame + a.k) % 2 === 0) { r.update(a.acc); a.acc = 0; }
            if (a.sitUntil) sitPose(r);   // الرقم الغلط = يقعد على الأرض (فوق حركة الوقوف)
        });
        renderer.render(scene, camera);
        // اللافتات
        const rect = renderer.domElement.getBoundingClientRect();
        players.forEach(a => place(a.tag, a.pos.x, HEAD_Y + .35 + (a.carry.children.length ? a.carry.children.length * 1.4 : 0), a.pos.z, rect));
        chickens.forEach(c => place(c.tag, c.pos.x, 2.35, c.pos.z, rect));
        // الحظيرة الفوق لافتتها يمين حوشها عشان ما يغطيها شريط النقاط (ويسارها مكان انتظار لاعبيها)
        barns.forEach(b => Math.abs(b.x) >= 1 ? place(b.tag, b.x, 6.6, b.z, rect) : b.z < 0 ? place(b.tag, b.x + 11, 1.2, b.z + 1, rect) : place(b.tag, b.x + 6, 1.2, b.z - 1, rect));   // الحظيرة التحت (3 فرق): لافتتها يمينها عشان ما تغطي أسماء لاعبيها
    }
    fit(); tick();

    return {
        barns: barns.map(b => ({ door: b.door })),
        coopDoor: COOP_DOOR,
        randomFieldPoint,
        addPlayer, removePlayer, goTo, goHome, goDoor, stop, setSpeed, setCarry, sit, setBuffs, cheer, resetPlayers,
        addChicken, removeChicken, holdChicken, chickenPos, sendChickenHome, hasChicken: n => chickens.has(n),
        setBarnCount, popup,
        setCoop(open) { coopOpen = !!open; },
        setQuality: applyQuality, getQuality: () => quality,
        playerPos(id) { const a = players.get(id); return a ? { x: a.pos.x, z: a.pos.z } : null; },
        dispose() { stopped = true; removeEventListener('resize', fit); renderer.dispose(); }
    };
}
