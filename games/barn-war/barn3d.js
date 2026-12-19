// «حرب الحظائر» — المشهد الثري دي (عرض فقط؛ القواعد والمؤقتات بـ barn-game.js).
// مزرعة low-poly من فوق: عشب وأشجار وسياج دائري، أرض ترابية بالنص وقن أحمر بالمنتصف،
// وحظيرة ملوّنة لكل فريق (2–4) بحرفها. الدجاج يطلع من القن ويتمشى، واللاعبين بشخصيات
// المنصة المشتركة (makeVrmRig — شكل البروفايل، docs/CHARACTERS.md) يركضون ويشيلون الدجاج.
// اللافتات (أسماء اللاعبين، أرقام الدجاج، حروف الحظائر وعدّادها) عناصر HTML فوق الكانفس
// تتبع مكانها كل إطار، عشان تبقى واضحة بالبث.
import * as THREE from 'three';
import { loadModels, makeVrmRig, CHAR_SIZE } from '../../js/agp-vrm-characters.js';
import { loadClips } from '../birthday-party/rig3d.js';

const T = THREE, TAU = Math.PI * 2;
const rnd = (a, b) => a + Math.random() * (b - a);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const HEAD_Y = 2.75 * CHAR_SIZE / 1.58;      // فوق راس الشخصية (طولها ~2.6م)
const RUN = 7.5;                              // سرعة الركض (متر/ث)
const FENCE = { rx: 30, rz: 19 };             // السياج الدائري
const DIRT = { rx: 11.5, rz: 7 };             // ساحة الدجاج حول القن
const COOP_R = 3.4;                           // نص قطر القن (الشخصيات تلف حوله)

// أماكن الحظائر حسب عدد الفرق (الحرف A يسار الشاشة دائماً)
const BARN_SPOTS = {
    2: [[-22, 0], [22, 0]],
    3: [[-22, 3], [22, 3], [0, -13]],
    4: [[-18, -6.5], [18, -6.5], [-18, 8.5], [18, 8.5]]
};

const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export function mountBarn(el, opts) {
    const teams = opts.teams || [];
    const spots = BARN_SPOTS[clamp(teams.length, 2, 4)];
    let quality = opts.quality || 'mid';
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
        g.save(); g.translate(U(0), V(0)); g.scale(1, DIRT.rz / DIRT.rx);
        const dg = g.createRadialGradient(0, 0, 0, 0, 0, (DIRT.rx + 2) * sx); dg.addColorStop(0, '#c49a64'); dg.addColorStop(.8, '#c9a06a'); dg.addColorStop(1, 'rgba(201,160,106,0)');
        g.fillStyle = dg; g.beginPath(); g.arc(0, 0, (DIRT.rx + 2) * sx, 0, TAU); g.fill(); g.restore();
        for (let i = 0; i < 700; i++) { const a = Math.random() * TAU, r = Math.sqrt(Math.random()) * .95; g.fillStyle = Math.random() < .6 ? 'rgba(120,84,48,.35)' : 'rgba(235,205,150,.35)'; g.beginPath(); g.arc(U(Math.cos(a) * r * DIRT.rx), V(Math.sin(a) * r * DIRT.rz), rnd(2, 7), 0, TAU); g.fill(); }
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
        [[-9, 15.5], [-6.8, 16.2], [12, -15.5]].forEach(([x, z], i) => {
            const b = new T.Mesh(new T.CylinderGeometry(1.1, 1.1, 1.8, 10), M('#e5b94e'));
            b.rotation.z = Math.PI / 2; b.rotation.y = i * .7; b.position.set(x, 1.1, z); scene.add(shadowy(b));
        });
    }());

    // ---------------------------------------------------------------- القن بالمنتصف
    const coop = new T.Group(); scene.add(coop);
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
    const COOP_DOOR = { x: 0, z: 3.6 };

    // ---------------------------------------------------------------- الحظائر
    const barns = spots.map(([x, z], i) => {
        const col = new T.Color(teams[i].color), dark = col.clone().multiplyScalar(.72);
        const g = new T.Group(); g.position.set(x, 0, z);
        // الباب (محلياً +z) يطالع ناحية القن: حظائر الجنب يمين/يسار، والفوق لتحت
        const face = Math.abs(x) > 1 ? (x < 0 ? Math.PI / 2 : -Math.PI / 2) : (z < 0 ? 0 : Math.PI);
        g.rotation.y = face;
        const body = new T.Mesh(new T.BoxGeometry(6.4, 4.6, 5.6), S(col)); body.position.y = 2.3; g.add(body);
        // سقف جملون: منشور ثلاثي رأسه لفوق وامتداده من الباب لورا
        const roof = new T.Mesh(new T.CylinderGeometry(4.2, 4.2, 6.2, 3, 1), S(dark));
        roof.rotation.x = -Math.PI / 2; roof.scale.set(1, 1, .55); roof.position.y = 5.75;
        const roof2 = new T.Mesh(new T.BoxGeometry(6.8, .35, 6.2), S(dark)); roof2.position.y = 4.65; g.add(roof2, roof);
        // باب أبيض بإطار X (ناحية +z المحلية)
        const door = new T.Group(); door.position.set(0, 0, 2.82);
        const dw = new T.Mesh(new T.BoxGeometry(2.8, 3.2, .1), S('#7a4a2a')); dw.position.y = 1.6; door.add(dw);
        const fr = (w, h, px, py, rz) => { const b = new T.Mesh(new T.BoxGeometry(w, h, .14), S('#f4efe6')); b.position.set(px, py, .06); b.rotation.z = rz; door.add(b); };
        fr(3, .22, 0, 3.15, 0); fr(3, .22, 0, .1, 0); fr(.22, 3.2, -1.4, 1.6, 0); fr(.22, 3.2, 1.4, 1.6, 0); fr(.2, 4, 0, 1.6, .72); fr(.2, 4, 0, 1.6, -.72);
        g.add(door);
        // حظيرة الدجاج الصغيرة (سياج) جنب الحظيرة
        // حوش الدجاج: جنب الحظيرة ناحية الكاميرا، وبـ4 فرق ورا الحظيرة (الحظائر فوق بعض)
        const pen = new T.Group(); g.add(pen);
        if (teams.length === 4) { pen.position.set(0, 0, -5.4); pen.rotation.y = Math.PI / 2; }
        else pen.position.set(face === Math.PI / 2 ? -6.4 : 6.4, 0, -.4);
        const floor = new T.Mesh(new T.BoxGeometry(5.6, .12, 4.6), S('#d8b27c')); floor.position.y = .06; pen.add(floor);
        [[-2.8, 0, .14, 4.6], [2.8, 0, .14, 4.6], [0, -2.3, 5.6, .14], [0, 2.3, 5.6, .14]].forEach(([px, pz, w, d]) => {
            const r = new T.Mesh(new T.BoxGeometry(w, .9, d), S(col)); r.position.set(px, .55, pz); pen.add(r);
        });
        shadowy(g); scene.add(g);
        const doorW = new T.Vector3(0, 0, 4.4).applyAxisAngle(new T.Vector3(0, 1, 0), face).add(g.position);
        // لافتة الحرف + عدّاد الدجاج
        const tag = document.createElement('div'); tag.className = 'btag';
        tag.innerHTML = `<b style="--c:${teams[i].color}">${teams[i].L}</b><span class="cnt" style="--c:${teams[i].color}"><em>0</em> دجاجة</span>`;
        tagLayer.appendChild(tag);
        return { g, x, z, face, door: { x: doorW.x, z: doorW.z }, pen, tag, cnt: tag.querySelector('em'), count: 0, hens: [] };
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

    // دجاج حظائر الفرق (للعرض: حتى 10 دجاجات بالحوش)
    function setBarnCount(i, n) {
        const b = barns[i]; if (!b) return;
        b.count = n; b.cnt.textContent = n;
        const want = Math.min(10, n);
        while (b.hens.length < want) {
            const h = chickenMesh(false, true), k = b.hens.length;
            h.position.set(-2 + (k % 5) * 1, .1, -1.2 + Math.floor(k / 5) * 1.8 + rnd(-.2, .2)); h.rotation.y = rnd(0, TAU);
            h.userData.ph = rnd(0, 6); b.pen.add(shadowy(h, true, false)); b.hens.push(h);
        }
        while (b.hens.length > want) b.hens.pop().removeFromParent();
    }

    // ---------------------------------------------------------------- دجاج الساحة
    const chickens = new Map();   // num → {num, golden, g, tag, pos, target, state:'wander'|'hold'|'home'|'gone', t}
    function randomFieldPoint() {
        for (let i = 0; i < 40; i++) {
            const a = Math.random() * TAU, r = Math.sqrt(rnd(.08, 1)), x = Math.cos(a) * r * (DIRT.rx - 1), z = Math.sin(a) * r * (DIRT.rz - .8);
            if (Math.hypot(x, z * 1.2) > COOP_R + 1.4) return { x, z };
        }
        return { x: 6, z: 3 };
    }
    function addChicken(num, golden) {
        const g = shadowy(chickenMesh(golden), true, false);
        g.position.set(COOP_DOOR.x + rnd(-.6, .6), 0, COOP_DOOR.z - 1); scene.add(g);
        const tag = document.createElement('div'); tag.className = 'ctag' + (golden ? ' gold' : ''); tag.innerHTML = `<b>${num}</b>`; tagLayer.appendChild(tag);
        const c = { num, golden, g, tag, pos: g.position, target: randomFieldPoint(), state: 'wander', t: rnd(0, 3), ph: rnd(0, 6), speed: rnd(1.6, 2.4) };
        // أول ما تطلع تمشي برا القن بسرعة
        c.target = { x: rnd(-8, 8), z: COOP_DOOR.z + rnd(.8, 2.6) }; c.speed = 3.4; c.t = rnd(.5, 1.5);
        chickens.set(num, c);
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
        // اللاعبين يوقفون صفوف قدام باب حظيرتهم
        const row = Math.floor(slot / 5), col = slot % 5, side = new T.Vector3(1, 0, 0).applyAxisAngle(new T.Vector3(0, 1, 0), b.face), fwd = new T.Vector3(0, 0, 1).applyAxisAngle(new T.Vector3(0, 1, 0), b.face);
        const off = (col - 2) * 1.5;
        return { x: b.door.x + side.x * off + fwd.x * (1.4 + row * 1.6), z: b.door.z + side.z * off + fwd.z * (1.4 + row * 1.6) };
    }
    function removePlayer(id) { const a = players.get(id); if (!a) return; a.rig.dispose && a.rig.dispose(); a.rig.root.removeFromParent(); a.tag.remove(); players.delete(id); }

    // مسار مستقيم، ولو يقطع القن يلف من جنبه
    function pathTo(a, x, z) {
        const p0 = { x: a.pos.x, z: a.pos.z }, dx = x - p0.x, dz = z - p0.z, L2 = dx * dx + dz * dz || 1;
        const t = clamp(-(p0.x * dx + p0.z * dz) / L2, 0, 1), cx = p0.x + dx * t, cz = p0.z + dz * t, d = Math.hypot(cx, cz);
        const pts = [];
        if (d < COOP_R + .8 && t > .05 && t < .95 && Math.hypot(x, z) > COOP_R + .5) {
            let nx = cx, nz = cz; if (d < .01) { nx = -dz; nz = dx; } const k = (COOP_R + 1.8) / Math.hypot(nx, nz);
            pts.push({ x: nx * k, z: nz * k });
        }
        pts.push({ x, z });
        return pts;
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
    function applyQuality(q) {
        quality = q;
        const many = (opts.playerCount || 0) > 40;
        renderer.setPixelRatio(q === 'low' ? 1 : q === 'mid' ? Math.min(devicePixelRatio || 1, 1.5) : Math.min(devicePixelRatio || 1, 2));
        renderer.shadowMap.enabled = q !== 'low' && !many;
        sun.castShadow = renderer.shadowMap.enabled;
        sun.shadow.mapSize.set(q === 'high' ? 2048 : 1024, q === 'high' ? 2048 : 1024);
        if (sun.shadow.map) { sun.shadow.map.dispose(); sun.shadow.map = null; }
        scene.traverse(o => { if (o.material) o.material.needsUpdate = true; });
        fit();
    }
    applyQuality(quality);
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
        const now = performance.now(), dt = Math.min(.12, (now - last) / 1000);   // جهاز بطيء: الحركة ما تبطى معه last = now; frame++;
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
                c.t -= dt; if (c.t <= 0) { c.t = rnd(1.5, 4.5); c.target = randomFieldPoint(); c.speed = rnd(1.4, 2.4); }
            }
        });
        // دجاج الحظائر يتحرك شوي
        if (frame % 3 === 0) barns.forEach(b => b.hens.forEach(h => { h.userData.head.rotation.x = Math.max(0, Math.sin(t * 4 + h.userData.ph)) * .7; }));
        // اللاعبين
        const many = players.size > 30;
        players.forEach(a => {
            const r = a.rig;
            if (a.sitUntil) {
                if (now >= a.sitUntil) { a.sitUntil = 0; a.tag.classList.remove('sit'); r.mood && r.mood('smile'); a.pos.y = 0; }
                else { a.pos.y = -.25 * CHAR_SIZE / 1.58; r.root.rotation.z = Math.sin(t * 3) * .05; }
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
        });
        renderer.render(scene, camera);
        // اللافتات
        const rect = renderer.domElement.getBoundingClientRect();
        players.forEach(a => place(a.tag, a.pos.x, HEAD_Y + .35 + (a.carry.children.length ? a.carry.children.length * 1.4 : 0), a.pos.z, rect));
        chickens.forEach(c => place(c.tag, c.pos.x, 2.35, c.pos.z, rect));
        // الحظيرة الفوق (3 فرق) لافتتها على يسارها عشان ما يغطيها شريط النقاط
        barns.forEach(b => Math.abs(b.x) < 1 ? place(b.tag, b.x - 7, 1.2, b.z + 2.5, rect) : place(b.tag, b.x, 6.6, b.z, rect));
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
        setQuality: applyQuality,
        playerPos(id) { const a = players.get(id); return a ? { x: a.pos.x, z: a.pos.z } : null; },
        dispose() { stopped = true; removeEventListener('resize', fit); renderer.dispose(); }
    };
}
