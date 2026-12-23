/**
 * «قلّدها» — المسرح ثلاثي الأبعاد (شاشة البث).
 *
 * مسرح بستاير مخمل وإطار ذهبي بلمبات، شاشة كبيرة ورا، مايك كلاسيكي بالنص، وجمهور ظلال قدام.
 * اللاعبين (لين 7) واقفين صف ورا المايك بشخصيات البروفايل (docs/CHARACTERS.md). اللي عليه الدور يمشي
 * للمايك، وفمه ويده يتحركون مع قوة صوته الحقيقي، وبعد تقييمه يرجع مكانه.
 *
 * المشهد عرض بس: ما فيه أي منطق لعبة. createStage(container, getFrame, opts) → { avatarSVG, dispose }
 *   getFrame() → { G, room, now, level, bars }   (level = قوة الصوت الشغّال 0..1، bars = أعمدة الطيف 0..1)
 *   opts.gfx: 'auto' | 'low' | 'high'
 */
import * as THREE from 'three';
import { makeVrmRig, seededLook } from '../../js/agp-vrm-characters.js';
import { loadClips } from '../birthday-party/rig3d.js';

loadClips('../birthday-party/anims/');
const TAU = Math.PI * 2;
const FONT = '"IBM Plex Sans Arabic", "Segoe UI", Tahoma, sans-serif';
const MIC = new THREE.Vector3(0, 0, 2.35), SPOT = new THREE.Vector3(0, 0, 1.45);
const LINE_Z = -4, BLUR_Z = -1.5;   // صف اللاعبين ورا، ومستوى التغبيش بينهم وبين اللي عند المايك
const REDUCED = matchMedia('(prefers-reduced-motion: reduce)').matches;

function hash(s) { let h = 2166136261; s = String(s); for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
const clamp01 = v => v < 0 ? 0 : v > 1 ? 1 : v;
const ease = t => { t = clamp01(t); return t * t * (3 - 2 * t); };
function canvasTex(w, h, draw) {
    const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}
const Looks = () => window.MafiaLooks;
/** شكل البروفايل كما هو، أو شكل ثابت من الاسم لمن بدون حساب */
function lookOf(p) {
    const L = Looks(), seed = p.name || p.id || 'x';
    if (!p.cl) return seededLook('sm:' + seed, (hash(seed) >>> 15) % 2 === 1);
    const lk = JSON.parse(JSON.stringify(p.cl)); return L && L.fitGender ? L.fitGender(lk) : lk;
}
const profileLook = lookOf;

function nameTag() {
    const c = document.createElement('canvas'); c.width = 512; c.height = 112;
    const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false, transparent: true, toneMapped: false }));
    sp.renderOrder = 10; sp.userData = { c, tex, key: '' };
    return sp;
}
// ---------------------------------------------------------------- دائرة صورة اللاعب فوق راسه
// صورة حسابه (المرفوعة أو تيك توك، p.av من الخادم)، وإلا صورة وجه شخصيته (MafiaLooks.avatarSVG)
function avatarBadge() {
    const c = document.createElement('canvas'); c.width = c.height = 256;
    const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false, transparent: true, toneMapped: false }));
    sp.renderOrder = 11; sp.userData = { c, tex, key: '' };
    return sp;
}
function drawBadge(sp, im, ring) {
    const g = sp.userData.c.getContext('2d'), w = 256, r = 112;
    g.clearRect(0, 0, w, w);
    g.save(); g.shadowColor = 'rgba(0,0,0,.45)'; g.shadowBlur = 14; g.fillStyle = ring; g.beginPath(); g.arc(w / 2, w / 2, r + 10, 0, TAU); g.fill(); g.restore();
    g.save(); g.beginPath(); g.arc(w / 2, w / 2, r, 0, TAU); g.clip();
    g.fillStyle = '#2a2236'; g.fillRect(0, 0, w, w);
    if (im) { const k = Math.max(2 * r / im.width, 2 * r / im.height); g.drawImage(im, w / 2 - im.width * k / 2, w / 2 - im.height * k / 2, im.width * k, im.height * k); }
    g.restore();
    sp.userData.tex.needsUpdate = true;
}
function setBadge(sp, p, ring) {
    const u = sp.userData, key = (p.av ? p.av.length + ':' + p.av.slice(-48) : '')   /* بدون hash للصورة كاملة كل إطار */ + '|' + JSON.stringify(p.cl || null) + p.name + ring;
    if (u.key === key) return; u.key = key;
    drawBadge(sp, null, ring);
    const look = () => {
        const L = Looks(); if (!L || !L.avatarSVG) return;
        let svg = L.avatarSVG(profileLook(p), 256); if (svg.indexOf('xmlns=') < 0) svg = svg.replace('<svg ', '<svg xmlns="http://www.w3.org/2000/svg" ');
        const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' })), im = new Image();
        im.onload = () => { URL.revokeObjectURL(url); if (u.key === key) drawBadge(sp, im, ring); };
        im.onerror = () => URL.revokeObjectURL(url);
        im.src = url;
    };
    if (!p.av) return look();
    const im = new Image(); im.crossOrigin = 'anonymous';
    im.onload = () => { if (u.key === key) drawBadge(sp, im, ring); };
    im.onerror = look;   // الرابط انتهى أو ممنوع: صورة الشخصية
    im.src = p.av;
}

function drawTag(sp, name, state) {
    const u = sp.userData, key = name + '|' + state; if (u.key === key) return; u.key = key;
    const g = u.c.getContext('2d'), w = u.c.width, h = u.c.height; g.clearRect(0, 0, w, h);
    g.font = '700 46px ' + FONT; g.direction = 'rtl'; g.textAlign = 'center'; g.textBaseline = 'middle';
    let txt = name; while (g.measureText(txt).width > w - 90 && txt.length > 2) txt = txt.slice(0, -1);
    if (txt !== name) txt += '…';
    const tw = Math.min(w - 16, g.measureText(txt).width + 70), x = (w - tw) / 2;
    g.fillStyle = state === 'done' ? 'rgba(22,101,52,.9)' : 'rgba(20,16,32,.8)';
    g.beginPath(); g.roundRect(x, 10, tw, h - 20, (h - 20) / 2); g.fill();
    g.strokeStyle = state === 'done' ? '#4ade80' : 'rgba(205,191,251,.6)'; g.lineWidth = 3; g.stroke();
    g.fillStyle = '#fff'; g.fillText(txt, w / 2, h / 2 + 2);
    u.tex.needsUpdate = true;
}

// ---------------------------------------------------------------- قطع المسرح
/** ستارة مخمل بثنيات (المستوى بعرض w وارتفاع h، أصله فوق بالنص) */
function drape(w, h, folds, depth, mat, scallop) {
    const nx = folds * 8, g = new THREE.PlaneGeometry(w, h, nx, scallop ? 8 : 6), p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
        const u = (p.getX(i) + w / 2) / w, v = 0.5 - p.getY(i) / h;                     // v: 0 فوق ← 1 تحت
        p.setZ(i, Math.sin(u * folds * TAU) * depth * (0.55 + 0.45 * v) + Math.sin(u * folds * 2.7 * TAU + 1) * depth * 0.22);
        if (scallop) p.setY(i, p.getY(i) + v * Math.abs(Math.cos(u * scallop * Math.PI)) * h * 0.38);
    }
    g.translate(0, -h / 2, 0); g.computeVertexNormals();
    const m = new THREE.Mesh(g, mat); m.receiveShadow = true; return m;
}
function buildMic() {
    const g = new THREE.Group();
    const chrome = new THREE.MeshStandardMaterial({ color: '#d9dde6', metalness: 0.55, roughness: 0.25, emissive: '#3a3d46', emissiveIntensity: 0.5 });
    const dark = new THREE.MeshStandardMaterial({ color: '#22222a', metalness: 0.3, roughness: 0.5 });
    const add = (geo, mat, y, z, rx) => { const m = new THREE.Mesh(geo, mat); m.position.set(0, y, z || 0); if (rx) m.rotation.x = rx; m.castShadow = true; g.add(m); return m; };
    add(new THREE.CylinderGeometry(0.3, 0.34, 0.06, 32), dark, 0.03);
    add(new THREE.TorusGeometry(0.32, 0.018, 8, 36), chrome, 0.06, 0, Math.PI / 2);
    add(new THREE.CylinderGeometry(0.022, 0.026, 1.1, 12), chrome, 0.61);
    add(new THREE.CylinderGeometry(0.04, 0.04, 0.12, 12), dark, 0.92);
    // راس المايك الكلاسيكي: كبسولة بأضلاع
    const head = new THREE.Group(); head.position.set(0, 1.3, 0); head.rotation.x = 0.28; g.add(head);
    const cap = new THREE.Mesh(new THREE.CapsuleGeometry(0.115, 0.17, 6, 20), chrome); cap.castShadow = true; head.add(cap);
    for (let i = -2; i <= 2; i++) { const r = new THREE.Mesh(new THREE.TorusGeometry(0.119, 0.011, 6, 28), dark); r.rotation.x = Math.PI / 2; r.position.y = i * 0.055; head.add(r); }
    const band = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.36, 0.255), chrome); head.add(band);
    const led = new THREE.Mesh(new THREE.SphereGeometry(0.022, 10, 8), new THREE.MeshBasicMaterial({ color: '#ff3b3b', toneMapped: false })); led.position.set(0, -0.16, 0.13); head.add(led);
    g.position.copy(MIC); g.userData.led = led; return g;
}
const WARM = '#ffd27a';

export function createStage(container, getFrame, opts) {
    opts = opts || {};
    const gfx = opts.gfx === 'low' || opts.gfx === 'high' ? opts.gfx : 'auto';
    const r = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    r.setPixelRatio(Math.min(devicePixelRatio || 1, gfx === 'high' ? 2 : 1.5));
    r.outputColorSpace = THREE.SRGBColorSpace; r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 1.08;
    r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(r.domElement);
    const scene = new THREE.Scene(); scene.background = new THREE.Color('#0b0509');
    const cam = new THREE.PerspectiveCamera(36, 16 / 9, 0.1, 90);

    // ---- الإضاءة: بقعة المسرح (الظل الوحيد)، وضوء عام دافي، وضوءين ملوّنين من الجوانب
    const hemi = new THREE.HemisphereLight('#ffe9d2', '#4a1f2a', 1.15); scene.add(hemi);
    const key = new THREE.SpotLight('#fff1d6', 420, 34, 0.62, 0.55, 1.6); key.position.set(0, 12.5, 13); key.target.position.set(0, 0.8, 0);
    key.castShadow = true; key.shadow.mapSize.set(2048, 2048); key.shadow.bias = -0.0004; key.shadow.normalBias = 0.03; key.shadow.camera.near = 6; key.shadow.camera.far = 30; scene.add(key, key.target);
    const solo = new THREE.SpotLight('#fff6e0', 0, 20, 0.17, 0.5, 1.4); solo.position.set(0, 11, 7); solo.target.position.set(0, 1.2, 1.4); scene.add(solo, solo.target);
    const rimL = new THREE.DirectionalLight('#ff5fa2', 0.9), rimR = new THREE.DirectionalLight('#6aa8ff', 0.9); rimL.position.set(-9, 6, -5); rimR.position.set(9, 6, -5); scene.add(rimL, rimR);

    // ---- الخشبة
    const wood = canvasTex(1024, 512, (g, w, h) => {
        for (let i = 0; i < 16; i++) {
            const y = i * h / 16, L = 30 + (hash('w' + i) % 9);
            g.fillStyle = `hsl(23,46%,${L}%)`; g.fillRect(0, y, w, h / 16);
            for (let k = 0; k < 12; k++) { g.fillStyle = `hsla(20,50%,${L - 9}%,.28)`; g.fillRect(0, y + (hash(i + 'g' + k) % 32), w, 1); }
            g.fillStyle = 'rgba(20,8,4,.75)'; g.fillRect(0, y, w, 2); g.fillRect(hash('j' + i) % w, y, 2, h / 16);
        }
    });
    wood.wrapS = wood.wrapT = THREE.RepeatWrapping; wood.repeat.set(2, 2); wood.rotation = Math.PI / 2;
    const floor = new THREE.Mesh(new THREE.BoxGeometry(24, 1.6, 12), [0, 1, 2, 3, 4, 5].map(i => i === 2 ? new THREE.MeshStandardMaterial({ map: wood, roughness: 0.42 }) : new THREE.MeshStandardMaterial({ color: '#3a1118', roughness: 0.8 })));
    floor.position.set(0, -0.8, -0.8); floor.receiveShadow = true; scene.add(floor);
    const gold = new THREE.MeshStandardMaterial({ color: '#d8a541', metalness: 0.35, roughness: 0.35, emissive: '#5a3a08', emissiveIntensity: 0.55 });
    const box = (w, h, d, x, y, z, m) => { const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); b.position.set(x, y, z); scene.add(b); return b; };
    box(24, 0.16, 0.16, 0, -0.04, 5.24, gold); box(24, 0.1, 0.12, 0, -1.2, 5.24, gold);
    // دائرة مكان المايك
    const ring = new THREE.Mesh(new THREE.RingGeometry(1.32, 1.42, 64), new THREE.MeshBasicMaterial({ color: WARM, transparent: true, opacity: 0.55, toneMapped: false })); ring.rotation.x = -Math.PI / 2; ring.position.set(0, 0.012, 1.7); scene.add(ring);

    // ---- الستاير والإطار
    const velvet = new THREE.MeshStandardMaterial({ color: '#a3122b', roughness: 0.72, side: THREE.DoubleSide, emissive: '#2a0208', emissiveIntensity: 0.7 });
    const velvetD = new THREE.MeshStandardMaterial({ color: '#4d0d24', roughness: 0.9, side: THREE.DoubleSide });
    const backdrop = drape(24, 11.5, 22, 0.22, velvetD); backdrop.position.set(0, 10.4, -5.9); scene.add(backdrop);
    [-1, 1].forEach(s => { const d = drape(3.4, 11, 6, 0.26, velvet); d.position.set(s * 9.3, 10.4, 0.4); scene.add(d); });
    const val = drape(22, 2.5, 20, 0.2, velvet, 7); val.position.set(0, 10.7, 4.1); scene.add(val);
    // الستارة الأمامية: نصين ينفتحون (المقياس بالعرض من الطرف)
    const front = [-1, 1].map(s => { const d = drape(9.2, 10.8, 13, 0.24, velvet); d.geometry.translate(-s * 4.6, 0, 0); d.position.set(s * 9.2, 10.4, 3.7); scene.add(d); return d; });
    let openK = 0;
    [-1, 1].forEach(s => { box(1.1, 13, 1.1, s * 10.6, 5, 4.5, gold); box(0.6, 13, 0.3, s * 10.6, 5, 5.1, new THREE.MeshStandardMaterial({ color: '#6d0f22', roughness: 0.7 })); });
    box(22.4, 1.1, 1.1, 0, 11.1, 4.5, gold);
    // لمبات الإطار وحافة الخشبة (Instanced)
    const bulbs = []; for (let i = 0; i < 27; i++) bulbs.push([(i - 13) * 0.8, 10.95, 5.1]);
    for (let i = 0; i < 13; i++) [-1, 1].forEach(s => bulbs.push([s * 10.6, 0.7 + i * 0.8, 5.3]));
    for (let i = 0; i < 17; i++) bulbs.push([(i - 8) * 1.25, 0.12, 5.12]);
    const bm = new THREE.InstancedMesh(new THREE.SphereGeometry(0.105, 10, 8), new THREE.MeshBasicMaterial({ toneMapped: false }), bulbs.length), mt = new THREE.Matrix4(), col = new THREE.Color();
    bulbs.forEach((b, i) => { bm.setMatrixAt(i, mt.makeTranslation(b[0], b[1], b[2])); bm.setColorAt(i, col.set(WARM)); }); scene.add(bm);

    // ---- الشاشة الكبيرة
    const LW = 1280, LH = 560, lc = document.createElement('canvas'); lc.width = LW; lc.height = LH; const lg = lc.getContext('2d');
    const ltex = new THREE.CanvasTexture(lc); ltex.colorSpace = THREE.SRGBColorSpace;
    const led = new THREE.Mesh(new THREE.PlaneGeometry(9.6, 4.2), new THREE.MeshBasicMaterial({ map: ltex, toneMapped: false })); led.position.set(0, 5.45, -5.0); scene.add(led);
    box(10.0, 4.6, 0.2, 0, 5.45, -5.14, gold);

    // ---- أشعة الكشافات
    const beamT = canvasTex(64, 256, (g, w, h) => { const a = g.createLinearGradient(0, 0, 0, h); a.addColorStop(0, 'rgba(255,255,255,.9)'); a.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = a; g.fillRect(0, 0, w, h); });
    const beams = [['#ff6fae', -7.5], ['#ffd27a', -3.6], ['#8fb8ff', 3.6], ['#b58bff', 7.5]].map(([c, x], i) => {
        const m = new THREE.Mesh(new THREE.ConeGeometry(1.5, 11, 28, 1, true), new THREE.MeshBasicMaterial({ map: beamT, color: c, transparent: true, opacity: 0.13, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, toneMapped: false }));
        m.geometry.translate(0, -5.5, 0); m.position.set(x, 10.6, -1.6); m.userData.i = i; scene.add(m); return m;
    });
    const soloBeam = new THREE.Mesh(new THREE.ConeGeometry(1.7, 11, 36, 1, true), new THREE.MeshBasicMaterial({ map: beamT, color: '#fff3d0', transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, toneMapped: false }));
    soloBeam.geometry.translate(0, -5.5, 0); soloBeam.position.set(0, 11, 1.6); scene.add(soloBeam);

    const mic = buildMic(); scene.add(mic);

    // ---- الجمهور: روس وكتوف سودا قدام المسرح
    const seats = []; for (let row = 0; row < 3; row++) for (let i = 0; i < 17; i++) seats.push({ x: (i - 8 + (row % 2) * 0.5) * 1.22, y: -1.95 - row * 0.12, z: 7.6 + row * 1.25, p: hash(row + ':' + i) % 100 / 16 });
    const crowdM = new THREE.MeshStandardMaterial({ color: '#1a0d16', roughness: 1 });
    const heads = new THREE.InstancedMesh(new THREE.SphereGeometry(0.36, 14, 10), crowdM, seats.length), bodies = new THREE.InstancedMesh(new THREE.CapsuleGeometry(0.44, 0.7, 4, 12), crowdM, seats.length); scene.add(heads, bodies);
    heads.frustumCulled = bodies.frustumCulled = false;

    // ---- قصاصات الفوز
    const CN = 160, conf = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.13, 0.2), new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, toneMapped: false }), CN), cp = [];
    for (let i = 0; i < CN; i++) { cp.push({ x: 0, y: -50, z: 0, vx: 0, vy: 0, vz: 0, a: Math.random() * TAU, s: 2 + Math.random() * 6 }); conf.setColorAt(i, col.set(['#f87171', '#fbbf24', '#4ade80', '#60a5fa', '#c084fc', '#f472b6'][i % 6])); }
    conf.frustumCulled = false; conf.visible = false; scene.add(conf); let confT = 0;
    function burst() { if (REDUCED) return; confT = 5; conf.visible = true; cp.forEach((c, i) => { const s = i % 2 ? 1 : -1; c.x = s * 7; c.y = 0.4; c.z = 3; c.vx = -s * (1.5 + Math.random() * 6); c.vy = 8 + Math.random() * 6; c.vz = (Math.random() - 0.5) * 4; }); }

    // ---- اللاعبين
    const actors = new Map(); let layoutKey = '', T0 = 0, lite = false;
    const _q = new THREE.Quaternion(), _qa = new THREE.Quaternion(), _qb = new THREE.Quaternion(), _v1 = new THREE.Vector3(), _v2 = new THREE.Vector3(), _e = new THREE.Euler();
    const REST_R = new THREE.Vector3(-1, 0, 0), REST_L = new THREE.Vector3(1, 0, 0);
    function aimBone(a, name, dx, dy, dz) {   // نفس aimBone بـ rps-scene.js
        const b = a.rig.bones[name]; if (!b || !b.parent) return;
        _q.setFromEuler(_e.set(0, a.yaw, 0)); b.parent.getWorldQuaternion(_qa);
        _v1.copy(name.startsWith('Left') ? REST_L : REST_R).applyQuaternion(_q);
        _v2.set(dx, dy, dz).normalize().applyQuaternion(_q);
        _qb.setFromUnitVectors(_v1, _v2).multiply(_q);
        b.quaternion.copy(_qa.invert()).multiply(_qb);
    }
    function addActor(p) {
        const rig = makeVrmRig(null, { n: hash(p.id), look: lookOf(p) }), G = new THREE.Group(); G.add(rig.root);
        rig.root.traverse(o => { if (o.isMesh) o.castShadow = true; });
        const tag = nameTag(), badge = avatarBadge(); G.add(tag, badge); scene.add(G);
        const a = { id: p.id, G, rig, tag, badge, yaw: 0, look: JSON.stringify(p.cl || null) + p.name, clip: null, mood: '', head: new THREE.Vector3(), home: new THREE.Vector3(), target: new THREE.Vector3(), speed: 2.2, mouth: 0 };
        actors.set(p.id, a); return a;
    }
    function removeActor(a) {
        scene.remove(a.G); try { a.rig.dispose(); } catch (e) { }
        a.G.traverse(m => { if (m.geometry && !m.isSprite) m.geometry.dispose(); });   // هندسة الـSprite مشتركة بين كل الـSprites
        [a.tag, a.badge].forEach(s => { s.userData.tex.dispose(); s.material.dispose(); }); actors.delete(a.id);
    }
    function setClip(a, c) { if (a.clip !== c) { a.clip = c; a.rig.play(c); } }
    function setMood(a, m) { if (a.mood !== m) { a.mood = m; try { a.rig.mood(m); } catch (e) { } } }

    // ---- الشاشة الكبيرة: رسم ثنائي الأبعاد كل كم إطار
    let ledT = 0;
    function txt(s, x, y, size, color, w) { lg.font = (w || 700) + ' ' + size + 'px ' + FONT; lg.fillStyle = color; let z = size; while (lg.measureText(s).width > LW - 120 && z > 24) { z -= 4; lg.font = (w || 700) + ' ' + z + 'px ' + FONT; } lg.fillText(s, x, y); }
    function drawLed(F) {
        const G = F.G, st = G && G.stage, k = st ? st.k : 'lobby', t = T0;
        const bg = lg.createLinearGradient(0, 0, LW, LH); bg.addColorStop(0, '#2a0f4a'); bg.addColorStop(0.5, '#4a1260'); bg.addColorStop(1, '#1b1150'); lg.fillStyle = bg; lg.fillRect(0, 0, LW, LH);
        lg.fillStyle = 'rgba(255,255,255,.05)'; for (let i = 0; i < 9; i++) { lg.beginPath(); lg.arc((i * 170 + t * 24) % (LW + 200) - 100, LH * 0.5 + Math.sin(t * 0.5 + i) * 170, 70, 0, TAU); lg.fill(); }
        lg.textAlign = 'center'; lg.textBaseline = 'middle'; lg.direction = 'rtl';
        const s = G && G.sound;
        const bars = (y, h, vals, color) => { const n = vals.length, w = (LW - 240) / n; vals.forEach((v, i) => { const bh = Math.max(8, v * h); lg.fillStyle = typeof color === 'function' ? color(i / n) : color; lg.beginPath(); lg.roundRect(120 + i * w + w * 0.18, y - bh / 2, w * 0.64, bh, w * 0.3); lg.fill(); }); };
        if (k === 'lobby') { /* لوحة الدخول تغطي الشاشة، فتبقى خلفية بس */ }
        else if (k === 'count') { txt('الجولة ' + G.round, LW / 2, 105, 80, '#fde68a'); txt(String(Math.max(1, Math.min(3, Math.ceil((st.ends - F.now) / 1000)))), LW / 2, LH * 0.6, 330, '#fff'); }
        else if (k === 'listen') {
            const per = s.dur * 1000 + st.gap, el = F.now - st.at, i = Math.max(0, Math.floor(el / per)), pr = clamp01((el - i * per) / (s.dur * 1000));
            txt(s.emoji, LW / 2, 130, 150, '#fff'); txt(s.text || s.name, LW / 2, 280, s.text ? 66 : 84, '#fff');
            bars(440, 170, s.env.map(v => v / 100), u => u < pr ? '#fde047' : 'rgba(255,255,255,.28)');
        } else if (k === 'record' || k === 'collect') {
            const on = Math.sin(t * 5) > -0.3; lg.fillStyle = on ? '#ff3b3b' : '#7a1f2b'; lg.beginPath(); lg.arc(LW / 2, 130, 58, 0, TAU); lg.fill();
            txt(k === 'record' ? 'الكل يسجّل الحين' : 'نجهّز المسرح...', LW / 2, 270, 96, '#fff'); txt((s.emoji + ' ') + (s.text || s.name), LW / 2, 410, 60, '#e9d5ff', 600);
        } else if (k === 'turn') {
            const p = G.players.find(q => q.id === st.pid) || { name: '' }, rv = F.now - st.revealAt;
            if (rv > 0) { const v = st.res.score; txt(rv < 1300 ? '🥁' : v >= 90 ? '🔥' : v >= 75 ? '👏' : v >= 60 ? '😎' : v >= 45 ? '🙂' : v >= 25 ? '😅' : '😂', LW / 2, LH * 0.42, 230, '#fff'); txt(p.name, LW / 2, LH * 0.82, 80, '#fff'); }
            else { txt(p.name, LW / 2, 200, 84, '#fff'); txt(s.emoji + ' ' + (s.text || s.name), LW / 2, 295, 48, '#e9d5ff', 600); bars(440, 190, F.bars && F.now > st.playAt ? F.bars : s.env.map(() => 0.04), u => 'hsl(' + (280 + u * 90) + ',95%,70%)'); }
        } else if (k === 'board') { txt('نتيجة الجولة ' + G.round, LW / 2, LH * 0.36, 130, '#fff'); txt('من ' + G.rounds, LW / 2, LH * 0.7, 70, '#fde68a', 600); }
        else { txt('🏆', LW / 2, 170, 190, '#fff'); const w = G.players.filter(p => G.result && G.result.winners.includes(p.id)).map(p => p.name).join(' و '); txt(w || 'خلصت المباراة', LW / 2, 400, 110, '#fde047'); }
        ltex.needsUpdate = true;
    }

    // ---- الحالة ← أهداف الشخصيات
    let lastSeq = '', walkers = {};
    function sync() {
        const F = getFrame() || {}, G = F.G, room = F.room, by = {};
        (room ? room.players : []).forEach(p => { by[p.id] = p; });
        const list = (G ? G.players.map(p => Object.assign({}, by[p.id] || {}, p)) : room ? room.players : []).slice(0, 7);
        const lk = list.map(p => p.id + JSON.stringify(p.cl || null) + p.name).join('|');
        if (lk !== layoutKey) {
            layoutKey = lk; const ids = new Set(list.map(p => p.id)); [...actors.values()].forEach(a => { if (!ids.has(a.id)) removeActor(a); });
            const n = list.length, gap = Math.min(2.15, 13 / Math.max(1, n));
            list.forEach((p, i) => {
                let a = actors.get(p.id); if (a && a.look !== JSON.stringify(p.cl || null) + p.name) { removeActor(a); a = null; } if (!a) a = addActor(p);
                const x = (i - (n - 1) / 2) * gap; a.home.set(x, 0, LINE_Z + x * x * 0.035); if (!a.placed) { a.placed = true; a.G.position.copy(a.home); }
            });
        }
        const st = G && G.stage, k = st ? st.k : 'lobby', now = F.now, seq = G ? G.mid + st.seq : '';
        if (seq !== lastSeq) { lastSeq = seq; walkers.burst = false; }
        const revealed = k === 'turn' && now >= st.revealAt, singing = k === 'turn' && now >= st.playAt && !revealed;
        if (((revealed && st.res.score >= 75) || (k === 'final' && G.result && G.result.winners.length)) && !walkers.burst) { walkers.burst = true; burst(); }
        let wi = 0; const wins = G && G.result ? G.result.winners.length : 0;
        list.forEach(p => {
            const a = actors.get(p.id); if (!a) return;
            const me = k === 'turn' && st.pid === p.id, win = k === 'final' && G.result && G.result.winners.includes(p.id);
            a.role = me ? 'solo' : win ? 'win' : 'line'; a.singing = me && singing;
            if (me) { if (a.turn !== seq) { a.turn = seq; a.speed = Math.max(1.6, a.G.position.distanceTo(SPOT) / Math.max(0.8, (st.playAt - now) / 1000 - 0.55)); } a.target.copy(SPOT); }
            else if (win) { a.speed = 2.4; a.target.set((wi++ - (wins - 1) / 2) * 2, 0, 0.9); }
            else { if (a.role0 !== 'line') a.speed = Math.max(2.4, a.G.position.distanceTo(a.home) / 1.7); a.target.copy(a.home); }
            a.role0 = a.role;
            const moving = Math.hypot(a.target.x - a.G.position.x, a.target.z - a.G.position.z) > 0.06; a.moving = moving;
            let clip = 0, mood = 'smile';
            if (moving) clip = 1;
            else if (win) { clip = 'win'; mood = 'laugh'; }
            else if (k === 'final') clip = 4;
            else if (me && revealed) { clip = st.res.score >= 75 ? 6 : st.res.score >= 45 ? 3 : 0; mood = st.res.score >= 45 ? 'laugh' : 'sad'; }
            else if (me) mood = singing ? 'laugh' : 'focus';
            else if (k === 'turn' && revealed) { clip = 4; mood = st.res.score >= 45 ? 'laugh' : 'smile'; }
            else if (k === 'record') mood = 'focus';
            setClip(a, clip); setMood(a, mood);
            const stt = G && k === 'record' ? (p.st === 'done' ? 'done' : '') : '';
            drawTag(a.tag, p.name || '', stt); setBadge(a.badge, p, stt ? '#4ade80' : win || me ? '#f5c542' : '#cdbffb');
        });
        return F;
    }

    // ---- الكاميرا
    const camPos = new THREE.Vector3(0, 4.2, 19), camLook = new THREE.Vector3(0, 3, 0), wantPos = new THREE.Vector3(), wantLook = new THREE.Vector3(); let camFov = 36;
    function aimCam(F) {
        const G = F.G, st = G && G.stage, k = st ? st.k : 'lobby', t = T0, wide = Math.max(1, 1.62 / (cam.aspect || 1.6)); let fov = 36;
        const sway = REDUCED ? 0 : 1;
        wantPos.set(Math.sin(t * 0.16) * 1.3 * sway, 3.7, 16.4 * wide); wantLook.set(0, 3.35, 0);
        if (k === 'record' || k === 'collect') { wantPos.set(Math.sin(t * 0.22) * 3 * sway, 2.7, 13.4 * wide); wantLook.set(0, 3.1, -1); }
        else if (k === 'turn') {
            const sd = st.seq % 2 ? 1 : -1;
            if (F.now < st.playAt - 900) { wantPos.set(sd * 2.8, 2.6, 12.6 * wide); wantLook.set(0, 3.1, 0); }
            else if (F.now < st.revealAt) { const q = (F.now - st.playAt) / 1000; wantPos.set(sd * (3.1 - q * 0.14 * sway), 2.35, 9.2 * wide); wantLook.set(0, 2.85, 0.6); fov = 35; }
            else { wantPos.set(sd * 2.2, 2.6, 11.6 * wide); wantLook.set(0, 3.3, 0); }
        } else if (k === 'final') { wantPos.set(Math.sin(t * 0.3) * 2.2 * sway, 2.7, 11.8 * wide); wantLook.set(0, 3.2, 0); }
        return fov;
    }

    function animate(dt, rt, F) {
        T0 += dt; const G = F.G, st = G && G.stage, k = st ? st.k : 'lobby', lvl = clamp01(F.level || 0);
        // الستارة: مقفلة مع بداية كل جولة وتنفتح
        const open = k === 'count' ? (F.now - st.at > 1500 ? 1 : 0) : 1; openK += (open - openK) * (1 - Math.exp(-rt * (open ? 2.2 : 5)));
        front.forEach(d => { d.scale.x = 1.02 - 0.86 * openK; d.scale.z = 1 + openK * 0.8; d.visible = true; });
        actors.forEach(a => {
            const P = a.G.position; let want = 0;
            if (a.moving) {
                const dx = a.target.x - P.x, dz = a.target.z - P.z, d = Math.hypot(dx, dz), s = Math.min(d, a.speed * rt);
                P.x += dx / d * s; P.z += dz / d * s; want = Math.atan2(dx, dz); a.rig.setSpeed(a.speed);
            } else if (a.role === 'line' && k === 'turn') want = Math.atan2(SPOT.x - P.x, SPOT.z + 3 - P.z) * 0.7;   // الباقين يناظرون اللي عند المايك
            let d = want - a.yaw; d = Math.atan2(Math.sin(d), Math.cos(d)); a.yaw += d * (1 - Math.exp(-dt * 8)); a.G.rotation.y = a.yaw;
            a.rig.update(dt);
            if (a.role === 'solo' && !a.moving && a.clip === 0) {
                // عند المايك: يد عليه، والثانية تتحرك مع الصوت، والراس والجذع يتفاعلون مع قوته
                const L = a.singing ? lvl : 0;
                aimBone(a, 'RightArm', -0.32, -0.55, 0.75); aimBone(a, 'RightForeArm', 0.42, 0.28, 0.9);
                aimBone(a, 'LeftArm', 0.75, -0.6 + L * 0.9, 0.35); aimBone(a, 'LeftForeArm', 0.35, 0.35 + L * 0.8, 0.8);
                const B = a.rig.bones; if (B.Head) B.Head.rotateX(-L * 0.28 + 0.05); if (B.Spine) B.Spine.rotateX(L * 0.1);
                a.rig.sync();
            }
            a.mouth += ((a.singing ? lvl : 0) - a.mouth) * (1 - Math.exp(-dt * 26));
            const m = a.rig.mouth; if (m && a.singing) { m.scale.y = 0.12 + a.mouth * 1.25; m.scale.x = 0.75 + a.mouth * 0.35; }
            a.rig.bones.Head.getWorldPosition(a.head);
            const solo2 = a.role === 'solo' && k === 'turn', near = solo2 && F.now > st.playAt - 900, tk = Math.max(0.7, Math.min(1.9, camPos.distanceTo(a.head) * 0.115));
            a.tag.visible = a.badge.visible = !near && k !== 'lobby' && !(k === 'count' && openK < 0.5) && !(k === 'turn' && !solo2 && F.now > st.playAt - 900);
            a.tag.scale.set(tk, tk * 112 / 512, 1); a.tag.position.y = a.head.y + 1.42; a.badge.scale.set(tk * 0.4, tk * 0.4, 1); a.badge.position.y = a.tag.position.y + tk * 0.33;
        });
        // الإضاءة تخفت على الباقين وقت التقليد
        const dim = k === 'turn' && F.now < st.revealAt ? 1 : k === 'count' ? 0.4 : 0, kk = 1 - Math.exp(-rt * 3);
        hemi.intensity += (1.15 - dim * 0.72 - hemi.intensity) * kk; key.intensity += (420 - dim * 300 - key.intensity) * kk; solo.intensity += ((dim === 1 ? 170 : 0) - solo.intensity) * kk;
        soloBeam.material.opacity += ((dim === 1 ? 0.16 + lvl * 0.1 : 0) - soloBeam.material.opacity) * kk;
        beams.forEach((b, i) => { b.rotation.z = Math.sin(T0 * (0.35 + i * 0.07) + i * 1.7) * 0.32; b.rotation.x = Math.sin(T0 * 0.27 + i) * 0.14; b.material.opacity = dim === 1 ? 0.05 : 0.12 + (k === 'final' ? 0.07 : 0); });
        ring.material.opacity = 0.35 + lvl * 0.6; ring.scale.setScalar(1 + lvl * 0.06);
        mic.userData.led.material.color.set(k === 'turn' && F.now > st.playAt && F.now < st.revealAt ? '#4ade80' : '#ff3b3b');
        const ph = Math.floor(T0 * (k === 'final' || (k === 'turn' && F.now > st.revealAt) ? 8 : 2.2));
        if (ph !== bm.userData.ph) { bm.userData.ph = ph; for (let i = 0; i < bulbs.length; i++) bm.setColorAt(i, col.set((i + ph) % 3 ? '#ffd27a' : '#fffbe8').multiplyScalar((i + ph) % 3 ? 0.85 : 1.15)); bm.instanceColor.needsUpdate = true; }
        const hype = k === 'final' || (k === 'turn' && F.now > st.revealAt && st.res.score >= 60) ? 1 : 0.12;
        seats.forEach((s, i) => { const y = s.y + Math.abs(Math.sin(T0 * (2 + hype * 4) + s.p)) * 0.22 * hype; heads.setMatrixAt(i, mt.makeTranslation(s.x, y + 0.98, s.z)); bodies.setMatrixAt(i, mt.makeTranslation(s.x, y, s.z)); }); heads.instanceMatrix.needsUpdate = bodies.instanceMatrix.needsUpdate = true;
        if (confT > 0) {
            confT -= dt; cp.forEach((c, i) => { c.vy -= 9 * dt; c.vy = Math.max(c.vy, -2.2); c.vx *= 1 - dt * 0.7; c.x += c.vx * dt; c.y += c.vy * dt; c.z += c.vz * dt; c.a += c.s * dt; conf.setMatrixAt(i, mt.makeRotationFromEuler(_e.set(c.a, c.a * 0.7, 0)).setPosition(c.x, c.y, c.z)); }); conf.instanceMatrix.needsUpdate = true; if (confT <= 0) conf.visible = false;
        }
        const fov = aimCam(F), ck = 1 - Math.exp(-rt * 2.6); camPos.lerp(wantPos, ck); camLook.lerp(wantLook, ck); camFov += (fov - camFov) * ck;
        cam.position.copy(camPos); cam.lookAt(camLook); if (Math.abs(cam.fov - camFov) > 0.01) { cam.fov = camFov; cam.updateProjectionMatrix(); }
        ledT -= rt; if (ledT <= 0) { ledT = lite ? 0.12 : 0.05; drawLed(F); }
    }

    // ---- التغبيش الداكن للاعبين اللي ورا وقت دور واحد منهم
    // الواقفين بالصف (طبقة 1) ينرسمون لحالهم بصورة شفافة، تتغبّش وتغمق وتنعرض على مستوى بين الصف والمايك.
    // فالشاشة الكبيرة واللاعب المتقدّم يبقون واضحين.
    const rtOpt = { type: THREE.HalfFloatType, generateMipmaps: false }, rtA = new THREE.WebGLRenderTarget(4, 4, { ...rtOpt, samples: 4 }), rtB = new THREE.WebGLRenderTarget(4, 4, { ...rtOpt, depthBuffer: false });
    const GAUSS = `vec4 gauss(sampler2D t, vec2 uv, vec2 d) { vec4 c = vec4(0.); float s = 0.; for (int i = -8; i <= 8; i++) { float x = float(i) / 8., w = exp(-x * x * 3.); c += texture2D(t, uv + d * x) * w; s += w; } return c / s; }`;
    const blurU = { tA: { value: rtA.texture }, tB: { value: rtB.texture }, res: { value: new THREE.Vector2(1, 1) }, asp: { value: 1 }, k: { value: 0 } };
    const blurH = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
        uniforms: blurU, depthTest: false, depthWrite: false, blending: THREE.NoBlending, toneMapped: false,
        vertexShader: 'varying vec2 v; void main() { v = uv; gl_Position = vec4(position.xy, 0., 1.); }',
        fragmentShader: `uniform sampler2D tA; uniform float k, asp; varying vec2 v; ${GAUSS} void main() { gl_FragColor = gauss(tA, v, vec2(.017 * k / asp, 0.)); }`
    })), blurCam = new THREE.Camera(); blurH.frustumCulled = false;
    const blurQ = new THREE.Mesh(new THREE.PlaneGeometry(40, 30), new THREE.ShaderMaterial({
        uniforms: blurU, transparent: true, depthWrite: false,
        vertexShader: 'void main() { gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
        fragmentShader: `uniform sampler2D tA, tB; uniform vec2 res; uniform float k; ${GAUSS}
            void main() {
                vec2 uv = gl_FragCoord.xy / res; vec4 c = mix(texture2D(tA, uv), gauss(tB, uv, vec2(0., .017 * k)), smoothstep(0., .3, k));
                if (c.a < .003) discard;
                gl_FragColor = vec4(c.rgb / c.a * (1. - .62 * k), c.a);
                #include <tonemapping_fragment>
                #include <colorspace_fragment>
            }`
    })); blurQ.position.set(0, 5, BLUR_Z); blurQ.visible = false; scene.add(blurQ);
    [hemi, key, solo, rimL, rimR].forEach(l => l.layers.enable(1));
    // الظل ينحسب من كل الشخصيات بأي طبقة
    const shRender = r.shadowMap.render; r.shadowMap.render = function (l, s, c) { const m = c.layers.mask; c.layers.mask = 3; shRender.call(this, l, s, c); c.layers.mask = m; };
    let blurK = 0; const bg0 = scene.background, _sz = new THREE.Vector2();
    function draw(F, rt) {
        const st = F.G && F.G.stage, sa = st && st.k === 'turn' && actors.get(st.pid);
        const want = sa && sa.G.position.z > BLUR_Z ? 1 : 0; blurK += (want - blurK) * (1 - Math.exp(-rt * (want ? 4 : 6)));
        if (blurK < 0.01) { blurK = 0; blurQ.visible = false; cam.layers.mask = 3; r.render(scene, cam); return; }
        actors.forEach(a => { const m = a.role === 'line' && a.G.position.z < BLUR_Z - 0.4 ? 2 : 1; a.rig.root.traverse(o => { o.layers.mask = m; }); });
        r.getDrawingBufferSize(_sz); blurU.res.value.copy(_sz); blurU.asp.value = _sz.x / _sz.y; blurU.k.value = blurK;
        const q = lite ? 0.5 : 1; rtA.setSize(Math.ceil(_sz.x * q), Math.ceil(_sz.y * q)); rtB.setSize(Math.ceil(_sz.x / 2), Math.ceil(_sz.y / 2));
        blurQ.visible = false; scene.background = null; cam.layers.mask = 2; r.setClearColor(0, 0); r.setRenderTarget(rtA); r.render(scene, cam);
        r.setRenderTarget(rtB); r.render(blurH, blurCam); r.setRenderTarget(null);
        blurQ.visible = true; scene.background = bg0; cam.layers.mask = 1; r.shadowMap.autoUpdate = false; r.render(scene, cam); r.shadowMap.autoUpdate = true;
    }

    // ---- الأداء: لو الإطارات تحت 24 بالثانية وهو «تلقائي» ← دقة وظلال أقل
    const pf = { n: 0, s: 0, w: 0 };
    function perf(raw) { if (lite || gfx !== 'auto' || raw > 0.5) return; pf.w += raw; if (pf.w < 4) return; pf.n++; pf.s += raw; if (pf.s >= 3) { if (pf.n / pf.s < 24) goLite(); pf.n = 0; pf.s = 0; } }
    function goLite() { lite = true; r.setPixelRatio(1); key.shadow.mapSize.set(1024, 1024); if (key.shadow.map) { key.shadow.map.dispose(); key.shadow.map = null; } beams.forEach((b, i) => { b.visible = i % 3 === 0; }); resize(); }

    const clock = new THREE.Clock(); let raf = 0, alive = true, errd = false;
    function resize() { const w = container.clientWidth || 1, h = container.clientHeight || 1; r.setSize(w, h, false); cam.aspect = w / h; cam.updateProjectionMatrix(); }
    const ro = new ResizeObserver(resize); ro.observe(container); resize(); if (gfx === 'low') goLite();
    // باللوبي المسرح مغطى: نجهّز الشخصيات ونرسم مرة بالثانية بس، عشان ما ياخذ من جهاز المذيع
    let idleT = 0;
    function frame() {
        if (!alive) return; raf = requestAnimationFrame(frame);
        const raw = clock.getDelta();
        if ((getFrame() || {}).idle) { idleT += raw; if (idleT < 1) return; idleT = 0; } else perf(raw);
        let F = {}; try { F = sync(); animate(Math.min(raw, 0.05), Math.min(raw, 0.25), F); } catch (e) { if (!errd) { errd = true; console.error(e); } }
        draw(F, Math.min(raw, 0.25));
    }
    function vis() { if (document.hidden) { cancelAnimationFrame(raf); raf = 0; } else if (!raf && alive) { clock.getDelta(); frame(); } }
    document.addEventListener('visibilitychange', vis);
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => { actors.forEach(a => { a.tag.userData.key = ''; }); });
    frame();

    return {
        avatarSVG(p) { const L = Looks(); try { return L && L.avatarSVG ? L.avatarSVG(lookOf(p), 128) : null; } catch (e) { return null; } },
        dispose() {
            alive = false; cancelAnimationFrame(raf); ro.disconnect(); document.removeEventListener('visibilitychange', vis);
            [...actors.values()].forEach(removeActor);
            scene.traverse(o => { if (o.geometry) o.geometry.dispose(); [].concat(o.material || []).forEach(m => { if (m.map) m.map.dispose(); m.dispose(); }); });
            rtA.dispose(); rtB.dispose(); blurH.geometry.dispose(); blurH.material.dispose(); r.dispose(); r.domElement.remove();
        }
    };
}
