/**
 * «طاق طاق طاقية» — المشهد الثري دي (نموذج أولي): سوق خليجي قديم، وأطفال جالسين دائرة على الأرض.
 * المشهد عرض بس: قوانين اللعبة وتوقيتها بـ taq-game.js.
 * الشخصيات من js/agp-look-char.js (شخصيات البروفايل): الوجه والبشرة والشعر من شكل اللاعب، واللبس التراثي موحّد للعبة.
 * الوحدة متر. الزاوية a: الموقع (sin a, cos a) × نص القطر، والجري بزيادة الزاوية. فراغ «الأمان» عند الزاوية 0.
 */
import * as T from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { createGfx } from './taq-gfx.js';
import { buildChar, swayHair, bakeChar, CHAR_K, HR } from '../../js/agp-look-char.js';

const TAU = Math.PI * 2, YARD = 21, SEAT_GAP = 2.45;
const plainMat = new T.MeshLambertMaterial({ vertexColors: true, side: T.DoubleSide });
const lerp = (a, b, k) => a + (b - a) * k, clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const ease = (dt, r) => 1 - Math.exp(-dt * r);
const rnd = (s) => () => { s |= 0; s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
/** نص قطر دائرة الجلوس حسب العدد (الجالسين + فراغ الأمان)، ومسار الجري برا الدائرة */
/* فوق 24 تكبر شوي بس والمسافات بينهم تتقارب، عشان تبقى داخل الساحة واللفة ما تطول كثير */
export const seatRadius = (seated) => Math.max(3, Math.min(24, seated + 1) * SEAT_GAP / TAU + Math.max(0, seated - 23) * .17);
export const LANE = 2.95;
/** زاوية التصوير: من ركن الساحة (AZ حول الدائرة) وميلان من فوق (PITCH) */
const AZ = -.62, PITCH = .4;

// وش تعني كل درجة رسومات (الاختيار والتغيير التلقائي بـ taq-gfx.js):
// pr دقة البكسل (وmax حد البكسلات للشاشات الكبيرة) · sh الظل (0 = بقعة بسيطة تحت اللاعب) · flat خامات خفيفة · fps حد الإطارات
const TIER = [
    { pr: .55, max: 4.5e5, sh: 0, flat: true, fps: 30 },
    { pr: .8, max: 1e6, sh: 0, flat: true },
    { pr: 1.25, max: 2.6e6, sh: 1024 },
    { pr: 2, max: 6e6, sh: 2048 }];

function canvasTex(w, h, draw, rep) {
    const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
    const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 4;
    if (rep) { t.wrapS = t.wrapT = T.RepeatWrapping; t.repeat.set(rep[0], rep[1]); }
    return t;
}
/** نقشة السدو: خطوط ومعيّنات ومثلثات بالأحمر والأسود والأبيض */
function sadu(g, w, h, border) {
    g.fillStyle = '#7d1518'; g.fillRect(0, 0, w, h);
    const bands = 7, bh = h / bands;
    for (let b = 0; b < bands; b++) {
        const y = b * bh, k = b % 4, n = Math.round(w / bh) * (k === 1 ? 2 : 1), cw = w / n;
        if (k === 0) { g.fillStyle = '#1d1210'; g.fillRect(0, y, w, bh); }
        if (k === 2) { g.fillStyle = '#c4571d'; g.fillRect(0, y, w, bh); }
        for (let i = 0; i < n; i++) {
            const x = i * cw, m = x + cw / 2;
            if (k === 0 || k === 2) {
                for (const [s, col] of [[.46, '#f0e2c4'], [.3, k ? '#7d1518' : '#a81e22'], [.14, '#f0e2c4']]) { g.fillStyle = col; g.beginPath(); g.moveTo(m, y + bh * (.5 - s)); g.lineTo(m + cw * s, y + bh / 2); g.lineTo(m, y + bh * (.5 + s)); g.lineTo(m - cw * s, y + bh / 2); g.fill(); }
            } else { g.fillStyle = i % 2 ? '#f0e2c4' : '#1d1210'; g.beginPath(); g.moveTo(x, y + bh * .85); g.lineTo(m, y + bh * .15); g.lineTo(x + cw, y + bh * .85); g.fill(); }
        }
        g.fillStyle = '#e3b04b'; g.fillRect(0, y - 1.5, w, 3);
    }
    if (border) { g.strokeStyle = '#1d1210'; g.lineWidth = border; g.strokeRect(0, 0, w, h); g.strokeStyle = '#e3b04b'; g.lineWidth = 4; g.strokeRect(border * .8, border * .8, w - border * 1.6, h - border * 1.6); }
}

// ================================================================ السوق
function buildSouq(scene, addOnlooker) {
    const R = rnd(77), wallG = [], propG = [], M0 = new T.Matrix4(), seg = new T.Matrix4(), o = new T.Object3D(), col = new T.Color();
    /** يضيف شكل ملوّن للمجموعة المدموجة: السوق كله أمرين رسم */
    const put = (geo, color, x = 0, y = 0, z = 0, r = [0, 0, 0], s = [1, 1, 1], wall) => {
        let g = geo.index ? geo.toNonIndexed() : geo.clone();
        for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k);
        o.position.set(x, y, z); o.rotation.set(...r); o.scale.set(...s); o.updateMatrix(); g.applyMatrix4(M0.multiplyMatrices(seg, o.matrix));
        const n = g.attributes.position.count, c = new Float32Array(n * 3); col.set(color); const j = .93 + R() * .14;
        for (let i = 0; i < n; i++) c.set([col.r * j, col.g * j, col.b * j], i * 3);
        g.setAttribute('color', new T.BufferAttribute(c, 3)); (wall ? wallG : propG).push(g);
    };
    const box = (w, h, d, c, x, y, z, r, wall) => { const g = new T.BoxGeometry(w, h, d); if (wall) { const u = g.attributes.uv; for (let i = 0; i < u.count; i++) u.setXY(i, u.getX(i) * w / 4, u.getY(i) * h / 4); } put(g, c, x, y, z, r, undefined, wall); };
    const cyl = (r1, r2, h, c, x, y, z, r, n = 10, open) => put(new T.CylinderGeometry(r1, r2, h, n, 1, !!open), c, x, y, z, r);
    const WOOD = ['#5b3820', '#6b4427', '#4a2d1a'], MUD = ['#dcc3a0', '#d3b48c', '#e4cfae', '#cdae86'];
    const pick = (a) => a[Math.floor(R() * a.length)];
    const potGeo = new T.LatheGeometry([[0, 0], [.22, 0], [.4, .25], [.46, .5], [.36, .78], [.19, .92], [.18, 1.04], [.26, 1.1]].map(p => new T.Vector2(...p)), 14);
    const sackGeo = new T.LatheGeometry([[0, 0], [.4, 0], [.48, .2], [.46, .5], [.42, .62], [.5, .68], [.46, .74], [.38, .68]].map(p => new T.Vector2(...p)), 14);
    const SPICE = ['#c8371b', '#e0a01c', '#7f8f2c', '#8a4a22', '#e8d6a4', '#b8541a', '#5d2a1a'];
    const sack = (x, z, s = 1) => { put(sackGeo, '#c8a873', x, 0, z, [0, 0, 0], [s, s, s]); put(new T.ConeGeometry(.42, .4, 14), pick(SPICE), x, .84 * s, z, [0, 0, 0], [s, s, s]); };
    const pot = (x, z, s = 1, y = 0) => put(potGeo, pick(['#b0633a', '#a4552f', '#c27a4c']), x, y, z, [0, R() * 3, 0], [s, s, s]);
    const basket = (x, z, y = 0) => { cyl(.46, .34, .42, '#b98a4a', x, y + .21, z, undefined, 14); put(new T.SphereGeometry(.42, 12, 6, 0, TAU, 0, Math.PI / 2), pick(['#5a2814', '#7a3a18', '#c65a1c', '#d9a521']), x, y + .4, z, [0, 0, 0], [1, .55, 1]); };
    const lantern = (x, y, z) => { cyl(.02, .02, .5, '#33261c', x, y + .5, z, undefined, 5); put(new T.ConeGeometry(.17, .18, 6), '#8a6a2c', x, y + .24, z); cyl(.13, .13, .28, '#ffcf70', x, y, z, undefined, 6); cyl(.16, .16, .06, '#8a6a2c', x, y - .16, z, undefined, 6); };
    const N = 14, W = 2 * YARD * Math.tan(Math.PI / N) + .3;

    // حرف الجدار: شرفات مثلثة، وصف جذوع خشب بارزة (الجندل) تحت السطح
    const crown = (h, mud, w = W, z = 0) => {
        for (let x = -w / 2 + .45; x < w / 2; x += .9) put(new T.ConeGeometry(.42, .62, 4), mud, x, h + .3, z, [0, Math.PI / 4, 0], [1, 1, .55]);
        for (let x = -w / 2 + .5; x < w / 2; x += .8) cyl(.09, .09, .8, pick(WOOD), x, h - .75, z + .75, [Math.PI / 2, 0, 0], 7);
    };
    const mashrabiya = (x, y, z, w = 1.3, h = 1.7) => {
        box(w + .3, h + .3, .2, '#4a2d1a', x, y, z); box(w, h, .1, '#23150c', x, y, z + .08);
        for (let i = 1; i < 6; i++) { box(.06, h, .06, '#7a5230', x - w / 2 + i * w / 6, y, z + .16); box(w, .06, .06, '#7a5230', x, y - h / 2 + i * h / 6, z + .17); }
        box(w + .5, .14, .5, '#5b3820', x, y - h / 2 - .2, z + .15);
    };
    const door = (x, z) => {
        box(2.1, 3.3, .2, '#4a2d1a', x, 1.65, z); for (const s of [-1, 1]) { box(.84, 2.9, .12, '#7a4a28', x + s * .45, 1.5, z + .12); for (let i = 0; i < 4; i++) for (const q of [-.22, .22]) put(new T.SphereGeometry(.06, 6, 4), '#c9a24a', x + s * .45 + q, .6 + i * .65, z + .2); }
        box(.12, 2.9, .1, '#3a2213', x, 1.5, z + .2);
    };
    const shop = (kind) => {
        const mud = pick(MUD), H = 6 + R() * 1.4, op = 6.2;
        for (const s of [-1, 1]) box((W - op) / 2, H, 1.4, mud, s * (op / 2 + (W - op) / 4), H / 2, 0, undefined, true);
        box(op, H - 3.7, 1.4, mud, 0, 3.7 + (H - 3.7) / 2, 0, undefined, true);
        box(op, 3.7, .2, '#2a190f', 0, 1.85, -1.6); box(op, .1, 2, '#2f1d12', 0, 3.66, -.8); box(op + .3, .3, .3, '#5b3820', 0, 3.65, .7);
        // رفوف البضاعة
        for (const y of [1.2, 2.2, 3]) { box(op - .4, .09, .6, '#6b4427', 0, y, -1.2); for (let x = -2.6; x < 2.7; x += .62) if (R() < .85) { kind === 'cloth' ? cyl(.17, .17, .9, pick(['#8e1b2a', '#0f6b5c', '#c7791a', '#27407a', '#e8dcc0', '#6a2c63', '#b8860b']), x, y + .22, -1.1, [Math.PI / 2, 0, 0], 8) : kind === 'pots' ? pot(x, -1.1, .5 + R() * .15, y + .03) : cyl(.18, .2, .45, pick(['#b98a4a', '#8a5a2c', '#c9a24a', '#a4552f']), x, y + .27, -1.1, undefined, 9); } }
        box(op, .9, .5, '#7a5230', 0, .45, .35);
        // مظلّة السعف على جذوع
        const aw = 3.1; for (const s of [-1, 1]) cyl(.1, .13, 3.5, pick(WOOD), s * 3.1, 1.75, .6 + aw, [0, 0, s * .02], 7);
        cyl(.08, .08, 6.7, '#5b3820', 0, 3.5, .6 + aw, [0, 0, Math.PI / 2], 7);
        for (let i = 0; i < 24; i++) box(.29, .06, aw + .9, pick(['#c9a968', '#b8965a', '#a98549', '#d3b87c']), -3.4 + i * .295, 3.82 + R() * .05, .65 + aw / 2, [.12, (R() - .5) * .05, 0]);
        if (kind === 'cloth') for (let i = 0; i < 6; i++) box(.75, 1.5, .05, ['#8e1b2a', '#0f6b5c', '#e0a01c', '#27407a', '#f0e2c4', '#6a2c63'][i], -2.4 + i * .95, 2.6, .5 + aw, [0, 0, (R() - .5) * .04]);
        lantern(-1.7, 2.8, 2.4); lantern(1.7, 2.8, 2.4);
        if (kind === 'spice') for (let i = 0; i < 5; i++) { sack(-2.4 + i * 1.15, 1.5, 1); if (i < 4) sack(-1.8 + i * 1.15, 2.6, .9); }
        if (kind === 'pots') for (let i = 0; i < 7; i++) pot(-2.6 + i * .9 + R() * .2, 1.5 + R() * 1.4, .8 + R() * .5);
        if (kind === 'dates' || kind === 'cloth') for (let i = 0; i < 5; i++) { box(1, .6, .8, pick(WOOD), -2.3 + i * 1.15, .3, 1.5, [0, (R() - .5) * .3, 0]); basket(-2.3 + i * 1.15, 1.5, .6); }
        crown(H, mud); if (R() < .6) mashrabiya(0, 5.1, .75, 1.6, 1.1);
    };
    const house = () => {
        const mud = pick(MUD), H = 7.4 + R() * 1.6; box(W, H, 1.4, mud, 0, H / 2, 0, undefined, true); door(-1.5, .72); mashrabiya(2, 2.6, .72); mashrabiya(-2.4, 5.4, .72); mashrabiya(.2, 5.4, .72); mashrabiya(2.8, 5.4, .72);
        crown(H, mud); pot(3.6, 1.3, 1.1); pot(3, 1.8, .8); box(2.4, .5, .8, mud, 1.9, .25, 1.2, undefined, true);
    };
    const gate = () => {
        const s = new T.Shape(); s.moveTo(-W / 2, 0); s.lineTo(-W / 2, 8.6); s.lineTo(W / 2, 8.6); s.lineTo(W / 2, 0); s.lineTo(2.3, 0); s.lineTo(2.3, 3.6); s.quadraticCurveTo(2.2, 5.6, 0, 6.7); s.quadraticCurveTo(-2.2, 5.6, -2.3, 3.6); s.lineTo(-2.3, 0);
        const g = new T.ExtrudeGeometry(s, { depth: 2, bevelEnabled: false, curveSegments: 10 }); const u = g.attributes.uv; for (let i = 0; i < u.count; i++) u.setXY(i, u.getX(i) / 4, u.getY(i) / 4);
        put(g, '#dcc3a0', 0, 0, -1, undefined, undefined, true); crown(8.6, '#dcc3a0'); lantern(0, 5.6, .3);
        for (const q of [-1, 1]) { box(1.5, 10, 2.6, '#d3b48c', q * (W / 2 - .7), 5, 0, undefined, true); put(new T.ConeGeometry(1.1, 1.3, 4), '#d3b48c', q * (W / 2 - .7), 10.6, 0, [0, Math.PI / 4, 0]); for (let k = 0; k < 3; k++) put(new T.ConeGeometry(.26, .5, 3), '#5b3820', q * (W / 2 - .7), 6.5 + k * .9, 1.3, [0, 0, 0], [1, 1, .3]); }
        for (const q of [-1, 1]) { box(1, 5, 9, '#cdae86', q * 3.4, 2.5, -6, undefined, true); }   // الزقاق ورا البوابة
    };
    const plan = [gate, () => shop('spice'), () => shop('cloth'), house, () => shop('pots'), () => shop('dates'), house, () => shop('spice'), gate, () => shop('cloth'), house, () => shop('dates'), () => shop('pots'), house];
    plan.forEach((f, i) => { const t = Math.PI + i / N * TAU; seg.compose(new T.Vector3(Math.sin(t) * YARD, 0, Math.cos(t) * YARD), new T.Quaternion().setFromAxisAngle(new T.Vector3(0, 1, 0), t + Math.PI), new T.Vector3(1, 1, 1)); f(); });
    seg.identity();
    // البراجيل (أبراج الهوا) وبيوت ورا السور
    for (let i = 0; i < 11; i++) {
        const t = i / 11 * TAU + .28; if (Math.abs(t - Math.PI) < .5 || Math.abs(t - .45) < .5) continue; const d = YARD + 6 + R() * 5, x = Math.sin(t) * d, z = Math.cos(t) * d, h = 9 + R() * 4, w = 3.2;
        seg.compose(new T.Vector3(x, 0, z), new T.Quaternion().setFromAxisAngle(new T.Vector3(0, 1, 0), t + Math.PI), new T.Vector3(1, 1, 1));
        const mud = pick(MUD); box(w * 2.6, h * .75, w * 1.6, mud, 0, h * .375, 0, undefined, true);
        if (i % 2) { box(w, h * 1.35, w, mud, 0, h * .675, 0, undefined, true); for (const q of [-.9, -.3, .3, .9]) box(.34, 3, .1, '#3a2416', q, h * 1.35 - 2.1, w / 2 + .03); box(w + .4, .3, w + .4, mud, 0, h * 1.35, 0, undefined, true); for (let k = 0; k < 3; k++) cyl(.07, .07, w + 1.6, '#5b3820', -.9 + k * .9, h * 1.35 - 4, 0, [Math.PI / 2, 0, 0], 6); }
    }
    // النخل ورا السور (داخل الساحة كان يغطي الكاميرا مع العدد الكبير)
    const palm = (x, z, h, ry) => {
        seg.compose(new T.Vector3(x, 0, z), new T.Quaternion().setFromAxisAngle(new T.Vector3(0, 1, 0), ry), new T.Vector3(1, 1, 1));
        let px = 0; const n = 12; for (let i = 0; i < n; i++) { const y = i / n * h; px = Math.pow(i / n, 2) * 1.1; put(new T.CylinderGeometry(.3 - i * .008, .22 - i * .006, h / n + .05, 8), i % 2 ? '#8a6238' : '#7a5430', px, y + h / n / 2, 0, [0, 0, -i / n * .16]); }
        for (let k = 0; k < 15; k++) {
            const a = k / 15 * TAU + (k % 2) * .2, L = 3.6 + R() * .6, up = k % 3 === 0 ? 1.1 : k % 3 === 1 ? .5 : 0, g = new T.PlaneGeometry(.95, L, 2, 7), p = g.attributes.position;
            for (let i = 0; i < p.count; i++) { const v = p.getY(i) / L + .5, sx = p.getX(i) * Math.sin(Math.min(1, v * 1.15 + .12) * Math.PI) * 1.2; p.setXYZ(i, sx, up * v * 2 - v * v * (2.2 + up) - Math.abs(sx) * .5, v * L * .92); }
            g.computeVertexNormals(); put(g, pick(['#5f7a2e', '#6f8a35', '#4f6a28']), px, h, 0, [0, a, 0]);
        }
        for (const q of [-.35, .35]) put(new T.SphereGeometry(.34, 8, 6), '#a5521c', px + q, h - .5, .25, [0, 0, 0], [1, 1.5, 1]);
    };
    [[.42, 23.5, 11], [1.3, 25, 12], [2.35, 23.5, 10.6], [2.9, 26, 13], [3.7, 23.5, 11.4], [4.6, 25, 12], [5.55, 23.5, 10.8]].forEach(([a, d, h], i) => palm(Math.sin(a) * d, Math.cos(a) * d, h, i * 1.7));
    // عربة خشب وجرار وسط الساحة على الطرف
    const cart = (a) => {
        seg.compose(new T.Vector3(Math.sin(a) * 16, 0, Math.cos(a) * 16), new T.Quaternion().setFromAxisAngle(new T.Vector3(0, 1, 0), a + 1.9), new T.Vector3(1, 1, 1));
        box(3, .14, 1.6, '#7a5230', 0, 1, 0); for (const s of [-1, 1]) { box(3, .4, .08, '#5b3820', 0, 1.25, s * .8); put(new T.TorusGeometry(.75, .09, 6, 18), '#4a2d1a', -.3, .8, s * .95); for (let k = 0; k < 4; k++) box(.07, 1.45, .07, '#6b4427', -.3, .8, s * .95, [0, 0, k * Math.PI / 4]); box(1.9, .1, .1, '#5b3820', 2.2, .95, s * .55); }
        for (let i = 0; i < 4; i++) basket(-1.05 + i * .7, (i % 2 - .5) * .7, 1.08);
    };
    cart(1.95); cart(5.05);

    const plaster = canvasTex(256, 256, (g, w, h) => { g.fillStyle = '#efe4d2'; g.fillRect(0, 0, w, h); const q = rnd(3); for (let i = 0; i < 900; i++) { g.fillStyle = q() < .5 ? 'rgba(255,250,235,.16)' : 'rgba(110,70,35,.12)'; g.beginPath(); g.ellipse(q() * w, q() * h, 2 + q() * 16, 1 + q() * 5, q() * 3, 0, 7); g.fill(); } for (let i = 0; i < 260; i++) { g.fillStyle = 'rgba(150,105,55,.4)'; g.fillRect(q() * w, q() * h, 4 + q() * 7, 1); } }, [1, 1]);
    const wall = new T.Mesh(mergeGeometries(wallG), new T.MeshStandardMaterial({ map: plaster, vertexColors: true, roughness: 1 }));
    const prop = new T.Mesh(mergeGeometries(propG), new T.MeshStandardMaterial({ vertexColors: true, roughness: .85, side: T.DoubleSide }));
    for (const m of [wall, prop]) { m.receiveShadow = true; scene.add(m); }
    wallG.concat(propG).forEach(g => g.dispose());

    const sand = canvasTex(512, 512, (g, w, h) => { g.fillStyle = '#dcb988'; g.fillRect(0, 0, w, h); const q = rnd(9); for (let i = 0; i < 5200; i++) { g.fillStyle = q() < .5 ? 'rgba(255,238,205,.22)' : 'rgba(125,85,45,.17)'; const s = q() * 3; g.fillRect(q() * w, q() * h, s, s); } for (let i = 0; i < 60; i++) { g.fillStyle = 'rgba(165,120,70,.10)'; g.beginPath(); g.ellipse(q() * w, q() * h, 20 + q() * 50, 8 + q() * 20, q() * 3, 0, 7); g.fill(); } }, [9, 9]);
    const ground = new T.Mesh(new T.CircleGeometry(60, 48).rotateX(-Math.PI / 2), new T.MeshStandardMaterial({ map: sand, roughness: 1 })); ground.receiveShadow = true; scene.add(ground);
    [.62, 1.62, 2.75, 3.45, 4.35, 5.8].forEach((a, i) => addOnlooker(a, 16.2, i));
}

// ================================================================ اللبس التراثي
const BOY_THOB = ['#f8f4ea', '#ecdcb6', '#f8f4ea', '#c9b083', '#b9c9cc', '#f3ead6', '#a98455'];
const GIRL_DRESS = ['#a81e2c', '#0f6e5e', '#6d2c86', '#cf7f17', '#1f5596', '#c43d78', '#2d7a3a'];
/** شكل اللاعب للعبة: وجهه وبشرته من البروفايل، واللبس خليجي قديم (ثوب وقحفية/غترة/شماغ/سديري للولد، ودرّاعة وبخنق للبنت) */
function heritage(p) {
    const L = window.MafiaLooks, src = p.look || L.defaultLook(p.id), girl = L.isGirl(src), h = p.seed;
    const lk = JSON.parse(JSON.stringify(src)); lk.girl = girl ? 1 : 0; lk.accs = 0; lk.shoes = 3; lk.shoeC = 4; lk.accC = L.ACC_DEF.slice();
    let head;
    if (girl) { lk.outfit = 8; lk.shirt = GIRL_DRESS[h % GIRL_DRESS.length]; head = h % 3 === 2 ? 'gold' : 'bukhnaq'; lk.hair = head === 'gold' ? 1 : 0; }
    else { const k = h % 5; lk.outfit = k === 1 || k === 4 ? 13 : 1; lk.pants = ['#5b2a1c', '#1f2b4a', '#6d1a22'][h % 3]; lk.shirt = BOY_THOB[h % BOY_THOB.length]; head = k === 2 ? 'ghutra' : k === 3 ? 'shmagh' : 'gahfiya'; lk.hair = k === 2 ? 12 : k === 3 ? 6 : 7; }
    return { lk: L.fitGender(lk), head, girl };
}
const TEX = {};
/** قماش القحفية: أبيض مخرّم، والطاقية اللي باللعبة مطرّزة أحمر وذهبي عشان تبان */
function capTex(kind) {
    return TEX[kind] || (TEX[kind] = canvasTex(512, 128, (g, w, h) => {
        const G = kind === 'game'; g.fillStyle = G ? '#b3151d' : '#fbf7ee'; g.fillRect(0, 0, w, h);
        if (G) {
            g.fillStyle = '#f5e8c8'; g.fillRect(0, h * .56, w, h * .3); g.fillStyle = '#e8b33c'; for (const y of [.52, .86]) g.fillRect(0, h * y, w, h * .05);
            for (let i = 0; i < 16; i++) { const x = (i + .5) * w / 16, y = h * .71; g.fillStyle = i % 2 ? '#b3151d' : '#14695a'; g.beginPath(); g.moveTo(x, y - 17); g.lineTo(x + 14, y); g.lineTo(x, y + 17); g.lineTo(x - 14, y); g.fill(); g.fillStyle = '#e8b33c'; g.beginPath(); g.arc(x, y, 4, 0, 7); g.fill(); g.beginPath(); g.moveTo(x - 9, h * .48); g.lineTo(x, h * .16); g.lineTo(x + 9, h * .48); g.fill(); }
        } else { g.fillStyle = 'rgba(150,130,95,.5)'; for (let y = 6; y < h * .8; y += 9) for (let i = 0; i < 64; i++) { g.beginPath(); g.arc((i + (y / 9 | 0) % 2 * .5) * 8, y, 1.7, 0, 7); g.fill(); } g.fillStyle = '#ddd0b0'; g.fillRect(0, h * .84, w, 4); g.fillRect(0, h * .93, w, 3); }
    }));
}
const capProfile = (r, h) => { const p = []; for (let i = 0; i <= 8; i++) { const a = i / 8 * Math.PI / 2; p.push(new T.Vector2(Math.sin(a) * r * .97 + .0001, h * .42 + Math.cos(a) * h * .58)); } p.push(new T.Vector2(r, 0)); return p.reverse(); };
let capMat, capGeo;
export function makeTaqiyah() {
    capMat = capMat || new T.MeshStandardMaterial({ map: capTex('game'), roughness: .7, side: T.DoubleSide, emissive: '#5a1206', emissiveIntensity: .35 });
    const m = new T.Mesh(capGeo = capGeo || new T.LatheGeometry(capProfile(.46, .52), 28), capMat); m.castShadow = true; return m;
}
/** يخفف مثلثات مجسّم ملوّن بالنقاط: كل النقاط اللي بنفس المكعب (cell) ونفس اللون تصير نقطة وحدة */
function thin(g, cell) {
    const p = g.attributes.position, n = g.attributes.normal, c = g.attributes.color, ix = g.index, N = ix ? ix.count : p.count, map = new Map(), P = [], M = [], C = [], K = [], out = [];
    const at = (i) => {
        const k = Math.round(p.getX(i) / cell) + ',' + Math.round(p.getY(i) / cell) + ',' + Math.round(p.getZ(i) / cell) + ',' + c.getX(i).toFixed(2) + c.getY(i).toFixed(2) + c.getZ(i).toFixed(2); let v = map.get(k);
        if (v == null) { map.set(k, v = K.length); K.push(0); P.push(0, 0, 0); M.push(0, 0, 0); C.push(c.getX(i), c.getY(i), c.getZ(i)); }
        K[v]++; P[v * 3] += p.getX(i); P[v * 3 + 1] += p.getY(i); P[v * 3 + 2] += p.getZ(i); M[v * 3] += n.getX(i); M[v * 3 + 1] += n.getY(i); M[v * 3 + 2] += n.getZ(i); return v;
    };
    for (let i = 0; i < N; i += 3) { const a = at(ix ? ix.getX(i) : i), b = at(ix ? ix.getX(i + 1) : i + 1), d = at(ix ? ix.getX(i + 2) : i + 2); if (a !== b && b !== d && a !== d) out.push(a, b, d); }
    for (let v = 0; v < K.length; v++) for (let j = 0; j < 3; j++) P[v * 3 + j] /= K[v];
    const o = new T.BufferGeometry(); for (const [k, a] of [['position', P], ['normal', M], ['color', C]]) o.setAttribute(k, new T.Float32BufferAttribute(a, 3)); o.setIndex(out); o.normalizeNormals(); return o;
}
/** one: خامة وحدة لكل القطع السادة (الدرجات الضعيفة)، وألوانها تنحفظ بالنقاط، فالشخصية تنرسم بأوامر أقل بكثير */
function mergeKids(parent, skip, one, root = parent) {
    const by = new Map(), plain = (m) => one && m.isMeshStandardMaterial && !m.map && !m.transparent && !m.vertexColors && !Object.prototype.hasOwnProperty.call(m, 'onBeforeCompile');
    const list = []; if (one && root !== parent) parent.updateMatrixWorld(true);
    const walk = (o) => { for (const q of o.children) { if (q.isMesh) list.push(q); else if (root !== parent) walk(q); } }; walk(parent);   // root مختلف: يجمع حتى المجموعات الداخلية (خصل الشعر والحلق ما تتأرجح)
    const inv = new T.Matrix4().copy(parent.matrixWorld).invert(), rel = (m) => { if (m.parent === parent) { m.updateMatrix(); return m.matrix; } return new T.Matrix4().multiplyMatrices(inv, m.matrixWorld); };
    for (const m of list) {
        if (!m.isMesh || m.isSkinnedMesh || skip.has(m) || m.children.length || !m.visible) continue;
        if (plain(m.material)) { (by.get('one') || by.set('one', []).get('one')).push(m); continue; }
        const k = m.material.uuid + Object.keys(m.geometry.attributes).sort() + !!m.geometry.index; (by.get(k) || by.set(k, []).get(k)).push(m);
    }
    for (const [k, ms] of by) {
        if (ms.length < 2) continue; const all = k === 'one';
        let g = mergeGeometries(ms.map(m => {
            let q = m.geometry.clone().applyMatrix4(rel(m)); if (!all) return q;
            if (q.index) q = q.toNonIndexed(); if (!q.attributes.normal) q.computeVertexNormals(); for (const a of Object.keys(q.attributes)) if (a !== 'position' && a !== 'normal') q.deleteAttribute(a);
            const n = q.attributes.position.count, C = new Float32Array(n * 3); for (let i = 0; i < n; i++) m.material.color.toArray(C, i * 3); q.setAttribute('color', new T.BufferAttribute(C, 3)); return q;
        })); if (!g) continue; if (all && g.attributes.position.count > 3000) g = thin(g, .045);
        const o = new T.Mesh(g, all ? one : ms[0].material); o.castShadow = !o.material.transparent; ms.forEach(m => m.removeFromParent()); parent.add(o);
    }
}
/** يضغط الشعر تحت القحفية أو البخنق: أي نقطة برا بيضاوي الراس (فوق minY) ترجع لسطحه */
function tuckHair(c, lim, minY) {
    const hc = c.hc, face = new Set([c.mouth, ...c.eyes, ...(Array.isArray(c.brows) ? c.brows : [])]), inv = new T.Matrix4(), m = new T.Matrix4(), v = new T.Vector3(); c.root.updateMatrixWorld(true); inv.copy(hc.matrixWorld).invert();
    const walk = (o) => {
        if (face.has(o)) return; if (o.isMesh) {
            m.multiplyMatrices(inv, o.matrixWorld); const back = m.clone().invert(), g = o.geometry.clone(), p = g.attributes.position; let hit = false;
            for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i).applyMatrix4(m); const d = Math.hypot(v.x / HR.x, v.y / HR.y, v.z / HR.z); if (v.y > minY && d > lim) { v.multiplyScalar(lim / d).applyMatrix4(back); p.setXYZ(i, v.x, v.y, v.z); hit = true; } }
            if (hit) { g.computeVertexNormals(); o.geometry = g; }
        }
        o.children.forEach(walk);
    };
    hc.children.forEach(walk);
}
function dress(c, info) {
    if (info.head === 'gahfiya') tuckHair(c, 1.005, HR.y * .5); if (info.head === 'bukhnaq') { tuckHair(c, 1.05, -9); (c.hairSway || []).forEach(h => { h.amp = 0; }); }
    const gold = new T.MeshStandardMaterial({ color: '#e3b04b', roughness: .4, metalness: .35 }), hc = c.hc, head = info.head;
    const on = (par, g, m, x, y, z) => { const o = new T.Mesh(g, m); o.position.set(x, y, z); o.castShadow = true; par.add(o); return o; };
    if (head === 'gahfiya') {
        // القحفية فوق راس الولد: تنزل لين فوق الجبهة، والشعر يبان من تحتها
        const m = on(hc, new T.LatheGeometry(capProfile(1, .66), 32), new T.MeshStandardMaterial({ map: capTex('kid'), roughness: .9, side: T.DoubleSide }), 0, HR.y * .46, -.03); m.scale.set(HR.x * .99, 1, HR.z * 1.06); m.rotation.x = -.09;
    }
    if (head === 'bukhnaq') {
        // البخنق: قماش أسود يلف الراس والكتوف وفتحة للوجه، وحوافه مطرّزة زري ذهبي
        const black = new T.MeshStandardMaterial({ color: '#191417', roughness: .75, side: T.DoubleSide });
        const shell = new T.SphereGeometry(1, 40, 28), p = shell.attributes.position, idx = [], src = shell.index, F = (i) => { const x = p.getX(i), y = p.getY(i), z = p.getZ(i); return z > .1 && (x / .74) ** 2 + ((y + .16) / .74) ** 2 < 1; };
        for (let i = 0; i < src.count; i += 3) { const t = [src.getX(i), src.getX(i + 1), src.getX(i + 2)]; if (!t.every(F)) idx.push(...t); } shell.setIndex(idx);
        on(hc, shell, black, 0, .03, -.02).scale.set(HR.x * 1.13, HR.y * 1.12, HR.z * 1.16);
        // ذيل البخنق: ينزل من ورا الراس لين نص الظهر بطيّات وحاشية ذهبية
        const vr = (v) => lerp(1.04, .92, v), veil = new T.PlaneGeometry(1, 1, 48, 8), vp = veil.attributes.position, edge = [];
        for (let i = 0; i < vp.count; i++) { const u = vp.getX(i), v = .5 - vp.getY(i), a = Math.PI + u * 3.3, q = vr(v) + Math.sin(u * 44) * .035 * v; vp.setXYZ(i, Math.sin(a) * q, -.05 - v * 1.55, Math.cos(a) * q * .84); if (v > .999) edge.push(new T.Vector3(vp.getX(i), vp.getY(i), vp.getZ(i))); }
        veil.computeVertexNormals(); on(hc, veil, black, 0, 0, 0); on(hc, new T.TubeGeometry(new T.CatmullRomCurve3(edge), 60, .032, 5), gold, 0, 0, 0);
        const pts = []; for (let i = 0; i < 48; i++) { const a = i / 48 * TAU, x = Math.cos(a) * .74, y = Math.sin(a) * .74 - .16, z = Math.sqrt(Math.max(0, 1 - x * x - y * y)); pts.push(new T.Vector3(x * HR.x * 1.14, y * HR.y * 1.13 + .03, z * HR.z * 1.17 - .02)); }
        on(hc, new T.TubeGeometry(new T.CatmullRomCurve3(pts, true), 80, .05, 6, true), gold, 0, 0, 0);
        const cape = on(c.body, new T.LatheGeometry([[.36, .52], [.5, .4], [.72, .12], [.78, -.2], [.8, -.42]].map(q => new T.Vector2(...q)), 32), black, 0, 1.84, 0); cape.scale.z = .8;
        const hem = on(c.body, new T.TorusGeometry(.8, .035, 6, 40).rotateX(Math.PI / 2), gold, 0, 1.43, 0); hem.scale.z = .8;
        for (let i = 0; i < 5; i++) { const y = 2.02 - i * .13, r = lerp(.5, .66, i / 4); on(c.body, new T.OctahedronGeometry(.055), gold, 0, y, r * .8 + .06); }
        on(hc, new T.OctahedronGeometry(.1), gold, 0, HR.y * .72, HR.z * .98);
    }
    if (head === 'gold') {
        // «هامة» ذهب على الراس، ومرتعشة على الصدر
        const band = []; for (let i = 0; i <= 20; i++) { const a = -1.25 + i / 20 * 2.5; band.push(new T.Vector3(Math.sin(a) * HR.x * 1.1, HR.y * .5, Math.cos(a) * HR.z * 1.12)); }
        on(hc, new T.TubeGeometry(new T.CatmullRomCurve3(band), 30, .045, 6), gold, 0, 0, 0); for (let i = 2; i < 19; i += 2) on(hc, new T.OctahedronGeometry(.06), gold, band[i].x, band[i].y - .09, band[i].z);
        for (let r = 0; r < 3; r++) for (let i = -2 + (r >> 1); i <= 2 - (r >> 1); i++) on(c.body, new T.OctahedronGeometry(.05), gold, i * .12, 1.98 - r * .13 - Math.abs(i) * -.03, .49);
    }
    if (info.girl) for (const y of [.36, .5]) { const h = on(c.body, new T.TorusGeometry(.62, .022, 5, 36).rotateX(Math.PI / 2), gold, 0, y, 0); h.userData.hem = y; }
}

function label(p, me) {
    const c = document.createElement('canvas'); c.width = 320; c.height = 200; const g = c.getContext('2d'), tex = new T.CanvasTexture(c); tex.colorSpace = T.SRGBColorSpace;
    const s = new T.Sprite(new T.SpriteMaterial({ map: tex, transparent: true, depthTest: false, toneMapped: false })); s.scale.set(2.05, 1.28, 1); s.renderOrder = 5;
    s.userData.draw = (mode) => {
        if (s.userData.mode === mode) return; s.userData.mode = mode; g.clearRect(0, 0, 320, 200); g.textAlign = 'center'; g.direction = 'rtl'; g.textBaseline = 'middle';
        const bg = mode === 'runner' ? '#b3151d' : mode === 'chaser' ? '#0e5a8a' : mode === 'pick' ? '#e3a51f' : me ? '#14695a' : '#2b1a10';
        g.fillStyle = '#f7e8c6'; g.beginPath(); g.arc(160, 76, 75, 0, 7); g.fill(); g.fillStyle = bg; g.beginPath(); g.arc(160, 76, 66, 0, 7); g.fill();
        g.fillStyle = mode === 'pick' ? '#2b1a10' : '#fff6df'; g.font = '96px Lalezar, sans-serif'; g.fillText(String(p.num), 160, 83);
        let nm = p.name, z = 40; const F = () => { g.font = `700 ${z}px "IBM Plex Sans Arabic", sans-serif`; return g.measureText(nm).width > 300; }; while (F() && z > 27) z--; while (F() && nm.length > 3) nm = nm.replace(/…$/, '').slice(0, -1) + '…';   // الاسم الطويل يصغر، وبعدها ينقص
        g.lineWidth = 9; g.lineJoin = 'round'; g.strokeStyle = 'rgba(35,18,8,.9)'; g.strokeText(nm, 160, 176); g.fillStyle = me ? '#ffe08a' : '#fff6df'; g.fillText(nm, 160, 176); tex.needsUpdate = true;
    };
    s.userData.draw('sit'); return s;
}

// ================================================================ الطفل
const blobs = { on: false }, tagK = { v: 1 };   // tagK: الأرقام تكبر مع بعد الكاميرا عشان تنقري من الجوال
let blobGeo, blobMat;
class Kid {
    constructor(p, me, lite, weak) {
        this.p = p; const info = heritage(p), c = this.c = buildChar(info.lk, { lite }); this.info = info; dress(c, info);
        const skip = new Set([c.torso, c.robe, c.mouth, ...c.eyes, ...(Array.isArray(c.brows) ? c.brows : []), ...c.body.children.filter(o => o.userData.hem)]);
        for (const g of [c.body, c.hc, c.armL, c.armR, ...c.legs.flatMap(l => [l.hip, l.knee])]) mergeKids(g, skip, weak ? plainMat : null, weak && g === c.hc ? null : g);
        c.sit(false); this.hems = c.body.children.filter(o => o.userData.hem);
        this.robeS = c.robe ? c.robe.scale.clone() : null;
        this.g = new T.Group(); this.g.add(c.root); this.tag = label(p, me); this.g.add(this.tag);
        blobGeo = blobGeo || new T.PlaneGeometry(2.7, 2.7).rotateX(-Math.PI / 2); blobMat = blobMat || new T.MeshBasicMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, map: canvasTex(64, 64, (g) => { const q = g.createRadialGradient(32, 32, 4, 32, 32, 31); q.addColorStop(0, 'rgba(70,35,12,.5)'); q.addColorStop(.55, 'rgba(70,35,12,.32)'); q.addColorStop(1, 'rgba(70,35,12,0)'); g.fillStyle = q; g.fillRect(0, 0, 64, 64); }) });
        this.blob = new T.Mesh(blobGeo, blobMat); this.blob.position.y = .05; this.g.add(this.blob);
        if (lite) c.root.traverse(o => { if (o.isMesh && o !== c.torso && o !== c.robe && o.parent !== c.hc) o.castShadow = false; });
        this.sit = 0; this.sitTo = 0; this.speed = 0; this.ph = p.seed % 7; this.yaw = 0; this.act = 'idle'; this.lift = 0; this.blink = 1 + (p.seed % 30) / 10; this.vis = 1; this.caps = [];
    }
    mood(k) { if (this.md === k) return; this.md = k; this.c.faceMood && this.c.faceMood(k); }
    update(dt, t, beat) {
        const c = this.c, L = c.legs, k = ease(dt, 12); this.blob.visible = blobs.on;
        this.sit += (this.sitTo - this.sit) * ease(dt, 11); const s = this.sit, run = clamp(this.speed / 6, 0, 1.3) * (1 - s);
        this.ph += dt * this.speed * 1.75; const w = Math.sin(this.ph), jump = this.act === 'win' ? Math.abs(Math.sin(t * 6)) * .55 : 0;
        this.lift += (jump - this.lift) * ease(dt, 25);
        // الجلوس متربّع: الفخذ لقدام ولبرا والساق مثنية تحته
        L.forEach((l, i) => {
            const sd = l.hip.position.x > 0 ? 1 : -1, sw = w * (i ? 1 : -1);
            l.hip.rotation.order = 'YXZ';
            l.hip.rotation.set(lerp(-sw * .85 * Math.min(1, run * 1.2) - run * .15, -1.5, s), sd * .85 * s, 0); l.knee.rotation.x = lerp(run * (.45 + .8 * Math.max(0, sw)), 2.1, s);
        });
        c.sitY = s > .4 ? -1 : 0;
        c.body.position.y = -.6 * CHAR_K * s + Math.abs(Math.cos(this.ph)) * .16 * run + this.lift + Math.sin(t * 1.8 + this.p.seed) * .012;
        c.body.rotation.x = run * .17 + (this.act === 'peek' ? .1 : 0); c.body.rotation.z = s * Math.sin(t * 3.1 + this.p.seed * .3) * .035 * (this.act === 'clap' ? 1 : .2);
        // الثوب: وهو جالس يصير حضن واسع على الأرض، ووهو يركض مرفوع عن الرجول
        if (c.robe) { const hy = lerp(lerp(1, .74, Math.min(1, run)), .42, s), wd = lerp(1 + run * .1, 1.52, s); c.robe.scale.set(this.robeS.x * wd, this.robeS.y * hy, this.robeS.z * wd); c.robe.position.y = 1.43 - .61 * hy - .06 * s;
            for (const h of this.hems) { h.position.y = 1.43 - (1.43 - h.userData.hem) * hy - .02 * s; h.scale.set(wd, 1, wd); } }
        // الذراعين
        let lx = w * .95 * run, rx = -w * .95 * run, lz = -.1 - run * .12, rz = .1 + run * .12;
        if (s > .5) {
            if (this.act === 'clap') { const q = Math.pow(Math.abs(Math.sin(beat * Math.PI)), .7); lx = rx = -1.12; lz = .34 - q * .36; rz = -.34 + q * .36; }
            else if (this.act === 'cheer') { lx = rx = -2.7 + Math.sin(t * 11 + this.p.seed) * .25; }
            else { lx = rx = -.62; lz = .06; rz = -.06; }
        } else if (this.act === 'win') { lx = rx = -2.85 + Math.sin(t * 12) * .2; }
        else if (this.act === 'sad') { lx = rx = -.15; }
        else if (this.act === 'reach') { rx = -1.5; lx = -1.35; }
        else if (this.act === 'drop') { rx = -.9; rz = .7; }
        if (this.caps.length && this.act !== 'drop') { rx = -2.55 + Math.sin(t * 7) * .14; rz = .3; }
        c.armL.rotation.x += (lx - c.armL.rotation.x) * k; c.armR.rotation.x += (rx - c.armR.rotation.x) * k; c.armL.rotation.z += (lz - c.armL.rotation.z) * k; c.armR.rotation.z += (rz - c.armR.rotation.z) * k;
        // الراس والعيون
        const hy = this.act === 'sad' ? 0 : this.look || Math.sin(t * .7 + this.p.seed) * .14; c.head.rotation.y += (hy - c.head.rotation.y) * ease(dt, 9); c.head.rotation.x += ((this.act === 'sad' ? .35 : this.act === 'win' ? -.15 : 0) - c.head.rotation.x) * k;
        this.blink -= dt; if (this.blink < -.12) this.blink = 2 + Math.random() * 3; const ey = this.blink < 0 ? .1 : 1; for (const e of c.eyes) e.scale.y = (e.userData.sy || 1) * ey;
        if (c.mouth) { const big = this.act === 'win' || this.act === 'cheer' || this.act === 'clap'; c.mouth.scale.x += ((big ? 1.1 : .8) - c.mouth.scale.x) * k; c.mouth.scale.y += ((big ? .3 + .35 * Math.abs(Math.sin(beat * Math.PI)) : .32) - c.mouth.scale.y) * k; }
        swayHair(c, t, run);
        this.tag.position.y = lerp(4.15 * CHAR_K + .75, 3.35 * CHAR_K + .62, s) + this.lift + (tagK.v - 1) * .6; this.tag.scale.set(2.05 * tagK.v, 1.28 * tagK.v, 1); this.g.scale.setScalar(Math.max(.001, this.vis));
    }
}

// ================================================================ فلتر الزمن القديم
// تلوين الفيلم القديم يصير داخل شيدر كل خامة (بدون مرور إضافي على الشاشة، فما يثقل). أرقام اللاعبين (Sprite) تبقى بألوانها عشان تنقري.
// الحواف الغامقة والحبيبات والخدوش طبقة CSS فوق الساحة: #film بـindex.html
{
    const raw = T.ShaderChunk.colorspace_fragment, sp = T.ShaderLib.sprite; sp.fragmentShader = sp.fragmentShader.replace('#include <colorspace_fragment>', raw);
    T.ShaderChunk.colorspace_fragment = raw + `
        { vec3 c = gl_FragColor.rgb; float l = dot(c, vec3(.299, .587, .114)); vec3 s = mix(vec3(.13, .075, .035), vec3(1., .915, .73), smoothstep(-.04, 1.02, l)); gl_FragColor.rgb = mix(c, s, .62); }`;
}
// ================================================================ المشهد
export function createScene(el, quality) {
    const gfx = createGfx(quality, () => apply()), Q = () => TIER[gfx.tier];
    const r = new T.WebGLRenderer({ antialias: gfx.tier > 1, powerPreference: 'high-performance' });
    r.outputColorSpace = T.SRGBColorSpace; r.toneMapping = T.ACESFilmicToneMapping; r.toneMappingExposure = 1.16;
    r.shadowMap.enabled = true; r.shadowMap.type = T.PCFSoftShadowMap; el.appendChild(r.domElement);
    const scene = new T.Scene(), cam = new T.PerspectiveCamera(42, 1, .1, 160);
    scene.background = canvasTex(8, 512, (g, w, h) => { const q = g.createLinearGradient(0, 0, 0, h); q.addColorStop(0, '#5fa3c4'); q.addColorStop(.45, '#b9d3cf'); q.addColorStop(.75, '#f3d9a6'); q.addColorStop(1, '#eebd7c'); g.fillStyle = q; g.fillRect(0, 0, w, h); });
    scene.fog = new T.Fog('#ecc996', 30, 85);
    scene.add(new T.HemisphereLight('#fff3e0', '#c79a6c', 1.5));
    const sun = new T.DirectionalLight('#ffe6c0', 2.6); sun.position.set(-13, 19, 11); sun.castShadow = true; sun.shadow.bias = -.0006; sun.shadow.normalBias = .04;
    Object.assign(sun.shadow.camera, { left: -16, right: 16, top: 16, bottom: -16, near: 2, far: 52 }); scene.add(sun);

    const crowd = [];
    buildSouq(scene, (a, d, i) => {
        // أهل السوق: كبار واقفين يتفرجون (كل واحد أمر رسم واحد)
        const L = window.MafiaLooks, lk = L.fitGender({ girl: 0, skin: 1 + i % 4, hair: i % 2 ? 12 : 6, hairC: 0, shirt: ['#f8f4ea', '#ecdcb6', '#d8d2c4'][i % 3], pants: ['#2a1b12', '#5b3820', '#1c1c22'][i % 3], outfit: i % 3 === 1 ? 1 : 10, accs: 0, face: i % 2 ? 128 : 64, shoes: 3, shoeC: 4 });
        const c = buildChar(lk, { lite: true }); c.sit(false); c.armL.rotation.x = -.5 - (i % 2) * .4; c.armR.rotation.x = -.7; c.armL.rotation.z = .3; c.armR.rotation.z = -.3;
        for (const e of c.eyes) { e.material = e.material.clone(); e.material.map = null; e.material.color.set('#1a100b'); }
        bakeChar(c); const g = new T.Group(); g.add(c.root); g.scale.setScalar(1.15); g.position.set(Math.sin(a) * d, 0, Math.cos(a) * d); g.rotation.y = a + Math.PI; if (Math.sin(a - AZ + Math.PI / 2) * d > 4) { g.traverse(o => o.isMesh && o.geometry.dispose()); return; } scene.add(g); crowd.push(g);   // الكاميرا ثابتة قدام: المتفرجين تحتها يبان ظهورهم بس
    });

    // الأرض: خط الجير (دايرة الجلوس والمسار)، السجادة بالنص، وسجادة الأمان
    const chalk = canvasTex(1024, 32, (g, w, h) => { const q = rnd(5); for (let i = 0; i < 5200; i++) { g.fillStyle = 'rgba(255,252,242,' + (.25 + q() * .6) + ')'; const y = h / 2 + (q() + q() + q() - 1.5) * h * .62; g.fillRect(q() * w, y, 2 + q() * 7, 1 + q() * 2.5); } }, [3, 1]);
    const chalkM = new T.MeshBasicMaterial({ map: chalk, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
    const ringMesh = (w) => { const g = new T.PlaneGeometry(1, 1, 160, 1), m = new T.Mesh(g, chalkM); m.userData.set = (R) => { const p = g.attributes.position, n = 161; for (let i = 0; i < p.count; i++) { const a = (i % n) / 160 * TAU, q = R + (i < n ? w / 2 : -w / 2); p.setXYZ(i, Math.sin(a) * q, .02, Math.cos(a) * q); } p.needsUpdate = true; }; m.frustumCulled = false; m.material.side = T.DoubleSide; scene.add(m); return m; };
    const rings = [ringMesh(.2), ringMesh(.26)];
    const rug = new T.Mesh(new T.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new T.MeshStandardMaterial({ map: canvasTex(512, 384, (g, w, h) => sadu(g, w, h, 16)), roughness: .95 })); rug.position.y = .025; rug.receiveShadow = true; scene.add(rug);
    // وسط السجادة: دلّة وفناجيل وفانوس
    const mid = new T.Group(), brass = new T.MeshStandardMaterial({ color: '#d9a43a', metalness: .55, roughness: .35 });
    const dal = new T.Mesh(new T.LatheGeometry([[0, 0], [.3, 0], [.34, .1], [.3, .32], [.15, .55], [.14, .66], [.24, .8], [.2, .84], [.05, 1.04], [.04, 1.14], [0, 1.18]].map(p => new T.Vector2(...p)), 20), brass); dal.castShadow = true; mid.add(dal);
    const spout = new T.Mesh(new T.ConeGeometry(.1, .5, 8), brass); spout.position.set(.3, .72, 0); spout.rotation.z = -1.05; mid.add(spout); const hd = new T.Mesh(new T.TorusGeometry(.24, .035, 6, 14, Math.PI), brass); hd.position.set(-.18, .45, 0); hd.rotation.z = Math.PI / 2; mid.add(hd);
    const tray = new T.Mesh(new T.CylinderGeometry(.75, .7, .06, 24), brass); tray.position.y = .02; mid.add(tray); for (let i = 0; i < 4; i++) { const f = new T.Mesh(new T.CylinderGeometry(.1, .06, .14, 10), new T.MeshStandardMaterial({ color: '#fbf4e4' })); f.position.set(Math.cos(i * .6 + .4) * .54, .12, Math.sin(i * .6 + .4) * .54); mid.add(f); } mid.position.y = .05; scene.add(mid);

    const safe = new T.Group(), safeRug = new T.Mesh(new T.PlaneGeometry(1.7, 3.7).rotateX(-Math.PI / 2), new T.MeshStandardMaterial({ map: canvasTex(384, 256, (g, w, h) => { sadu(g, w, h, 14); }), roughness: .95, emissive: '#e3a51f', emissiveIntensity: 0 })); safeRug.position.y = .04; safeRug.receiveShadow = true; safe.add(safeRug);
    const pole = new T.Mesh(new T.CylinderGeometry(.05, .07, 3.6, 8), new T.MeshStandardMaterial({ color: '#5b3820' })); pole.position.set(0, 1.8, -2.1); pole.castShadow = true; safe.add(pole);
    const flag = new T.Mesh(new T.PlaneGeometry(1.7, .9, 10, 1), new T.MeshStandardMaterial({ side: T.DoubleSide, roughness: .9, onBeforeCompile: (sh) => { sh.fragmentShader = sh.fragmentShader.replace('#include <map_fragment>', 'vec2 fuv = vMapUv; if (!gl_FrontFacing) fuv.x = 1. - fuv.x; diffuseColor *= texture2D(map, fuv);'); }, map: canvasTex(256, 136, (g, w, h) => { g.fillStyle = '#14695a'; g.fillRect(0, 0, w, h); g.strokeStyle = '#e3b04b'; g.lineWidth = 8; g.strokeRect(8, 8, w - 16, h - 16); g.fillStyle = '#fff6df'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.direction = 'rtl'; g.font = '78px Lalezar, sans-serif'; g.fillText('الأمان', w / 2, h / 2 + 5); }) })); flag.position.set(.88, 3.1, -2.1); flag.castShadow = true; safe.add(flag); scene.add(safe);

    // غبار الركض وقصاصات الفوز (Points وحدة لكل نوع)
    const fx = (N, size, op) => { const geo = new T.BufferGeometry(), P = new Float32Array(N * 3).fill(-99), C = new Float32Array(N * 3); geo.setAttribute('position', new T.BufferAttribute(P, 3)); geo.setAttribute('color', new T.BufferAttribute(C, 3)); const tex = op ? canvasTex(64, 64, (g) => { const q = g.createRadialGradient(32, 32, 0, 32, 32, 32); q.addColorStop(0, 'rgba(255,255,255,.9)'); q.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = q; g.fillRect(0, 0, 64, 64); }) : null; const m = new T.Points(geo, new T.PointsMaterial({ size, map: tex, vertexColors: true, transparent: true, opacity: op || 1, depthWrite: !op })); m.frustumCulled = false; scene.add(m); return { geo, P, C, q: Array.from({ length: N }, () => ({ l: 0 })), i: 0, N }; };
    const dust = fx(130, 1.1, .42), conf = fx(220, .16, 0);
    const puff = (x, z, n = 1, y = .15, s = .5) => { while (n--) { const q = dust.q[dust.i = (dust.i + 1) % dust.N]; Object.assign(q, { l: .8, m: .8, x: x + (Math.random() - .5) * s, y, z: z + (Math.random() - .5) * s, vx: (Math.random() - .5) * s * 2, vy: .5 + Math.random() * .7, vz: (Math.random() - .5) * s * 2, g: 0, c: '#e8cfa2' }); } };
    const confetti = (x, z) => { for (let n = 0; n < 200; n++) { const q = conf.q[conf.i = (conf.i + 1) % conf.N], a = Math.random() * TAU, v = 1 + Math.random() * 4; Object.assign(q, { l: 3.4, m: 3.4, x, y: 2, z, vx: Math.cos(a) * v, vy: 5 + Math.random() * 5, vz: Math.sin(a) * v, g: 6.5, c: ['#b3151d', '#e3a51f', '#14695a', '#fff6df', '#0e5a8a'][n % 5] }); } };
    const cc = new T.Color(), stepFx = (F, dt) => { F.q.forEach((q, i) => { if (q.l > 0) { q.l -= dt; q.vy -= q.g * dt; if (q.g) { q.vy = Math.max(q.vy, -2.2); q.vx *= 1 - dt; q.vz *= 1 - dt; } q.x += q.vx * dt; q.y = Math.max(.05, q.y + q.vy * dt); q.z += q.vz * dt; F.P.set([q.x, q.l > 0 ? q.y : -99, q.z], i * 3); cc.set(q.c); F.C.set([cc.r, cc.g, cc.b], i * 3); } }); F.geo.attributes.position.needsUpdate = F.geo.attributes.color.needsUpdate = true; };

    // ---- الحالة
    const kids = new Map(), drops = []; let R = 4, Rto = 4, view = 'walk', focus = null, safeOn = 0;
    const laneR = () => R + LANE, at = (a, d) => [Math.sin(a) * d, Math.cos(a) * d];
    /** صورة وجه اللاعب لبطاقات اللوبي والفوز: شخصيته تنبني بلبسها وتنرسم لحالها وتنشال */
    let studio = null; const PC = new T.PerspectiveCamera(24, 1, .1, 50);
    function portrait(p) {
        if (!studio) { studio = new T.Scene(); studio.background = new T.Color('#e8c48f'); studio.add(new T.HemisphereLight('#fff4e0', '#8a5a34', 1.6)); const l = new T.DirectionalLight('#fff', 2); l.position.set(2, 3, 5); studio.add(l); }
        const N = 192, k = new Kid({ ...p, num: 0 }, false, true), px = r.getPixelRatio(); k.tag.visible = false; studio.add(k.g); k.g.updateMatrixWorld(true);
        const h = k.c.head.getWorldPosition(new T.Vector3()); PC.position.set(h.x, h.y + .5, h.z + 6); PC.lookAt(h.x, h.y + .42, h.z);
        try { r.setViewport(0, 0, N / px, N / px); r.setScissor(0, 0, N / px, N / px); r.setScissorTest(true); r.render(studio, PC); const c = document.createElement('canvas'); c.width = c.height = N; c.getContext('2d').drawImage(r.domElement, 0, r.domElement.height - N, N, N, 0, 0, N, N); return c.toDataURL('image/jpeg', .85); }
        catch (e) { return null; } finally { r.setScissorTest(false); r.clear(); r.setViewport(0, 0, el.clientWidth, el.clientHeight); studio.remove(k.g); freeKid(k); }
    }
    /** يحرّر ذاكرة كرت الشاشة للاعب اللي طلع (الخامات المشتركة تبقى) */
    function freeKid(k) {
        const mats = new Set(k.c.mats); k.g.traverse(o => { if (!o.isMesh) return; if (o.geometry !== blobGeo && o.geometry !== capGeo) o.geometry.dispose(); mats.add(o.userData.hq || o.material); });
        for (const m of mats) { if (m === plainMat || m === blobMat || m === capMat) continue; if (m.map && m.map.image && m.map.image.width === 64 && m.side === T.DoubleSide) m.map.dispose(); if (m.userData.lo) m.userData.lo.dispose(); m.dispose(); }   // قماش الغترة ينرسم لكل شخصية لحالها
        k.tag.material.map.dispose(); k.tag.material.dispose();
    }
    const api = {
        kids, portrait, gfx, get fps() { return Q().fps; }, get R() { return R; }, laneR, puff, confetti, scene, cam, renderer: r,
        reset(players, meId) { api.clearCaps(); for (const id of [...kids.keys()]) api.remove(id); for (const F of [dust, conf]) F.q.forEach(q => { if (q.l > 0) q.l = 1e-4; }); for (const p of players) { const k = new Kid(p, p.id === meId, players.length > 14 || gfx.tier < 2, gfx.tier < 2); kids.set(p.id, k); scene.add(k.g); } apply(); },
        setRadius(v, now) { Rto = v; { const c = sun.shadow.camera, h = v > 9.5 ? 19 : 16; if (c.right !== h) { c.left = c.bottom = -h; c.right = c.top = h; c.updateProjectionMatrix(); } } if (now) R = v; },
        place(id, a, d, yaw) { const k = kids.get(id), [x, z] = at(a, d); k.g.position.set(x, 0, z); if (yaw != null) k.g.rotation.y = yaw; k.a = a; k.d = d; },
        giveCaps(id, n) { const k = kids.get(id); for (let i = 0; i < n; i++) { const m = makeTaqiyah(); m.scale.setScalar(1.15); m.position.set(0, -1.12 - i * .16, 0); m.rotation.x = Math.PI; k.c.armR.add(m); k.caps.push(m); } },
        dropCap(id, a) { const k = kids.get(id), m = k.caps.pop(); if (!m) return; const w = new T.Vector3(); m.getWorldPosition(w); m.removeFromParent(); m.scale.setScalar(1); scene.add(m); m.position.copy(w); m.rotation.set(0, 0, 0); const [x, z] = at(a, R + .98); drops.push({ m, from: w.clone(), to: new T.Vector3(x, .03, z), t: 0 }); },
        clearCaps() { for (const d of drops) scene.remove(d.m); drops.length = 0; for (const k of kids.values()) { k.caps.forEach(m => m.removeFromParent()); k.caps = []; } },
        remove(id) { const k = kids.get(id); if (k) { scene.remove(k.g); kids.delete(id); freeKid(k); } },
        view(v, id, ids) { view = v; focus = id || null; cast = ids || []; }, /** الكاميرا تقطع للّقطة الجاية بدون ما تمشي لها */ cut() { frames = 0; gfx.rest(); }, safeGlow(v) { safeOn = v; },
        render,
    };
    const pos = new T.Vector3(0, 9, 20), look = new T.Vector3(0, 1, 0), wp = new T.Vector3(), wl = new T.Vector3(), mid3 = new T.Vector3(); let t = 0, frames = 0, camA = 0, cast = [], since = 0, lastView = ''; const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
    function render(dt, beat) {
        t += dt; R += (Rto - R) * ease(dt, 3); const L = laneR();
        rings[0].userData.set(R - .95); rings[1].userData.set(L + 2); const q = clamp(R * .95, 1.6, 4.4); rug.scale.set(q * 1.15, 1, q * .85); mid.scale.setScalar(clamp(R / 4, .65, 1));
        const [sx, sz] = at(0, L - .1); safe.position.set(sx, 0, sz); const g = safeOn * (.35 + .3 * Math.sin(t * 7)); safeRug.material.emissiveIntensity += (g - safeRug.material.emissiveIntensity) * ease(dt, 10);
        { const p = flag.geometry.attributes.position; for (let i = 0; i < p.count; i++) p.setZ(i, Math.sin(t * 4 + p.getX(i) * 3) * .09 * (p.getX(i) + .85)); p.needsUpdate = true; }
        for (const k of kids.values()) k.update(dt, t, beat);
        for (const d of drops) if (d.t < 1) { d.t = Math.min(1, d.t + dt / .38); d.m.position.lerpVectors(d.from, d.to, d.t); d.m.position.y += Math.sin(d.t * Math.PI) * .5; d.m.rotation.y = d.t * 5; if (d.t === 1) puff(d.to.x, d.to.z, 4, .1, .5); }
        stepFx(dust, dt); stepFx(conf, dt);
        // تصوير سينمائي منخفض من ركن الساحة، ولكل مرحلة لقطة:
        //   ready: تنزل من فوق السوق لمستوى اللاعبين · walk: تميل مع صاحب الطاقية · line: تقرب من الثلاثة عند الأمان ·
        //   race: تلاحق الثلاثة من قريب وأخفض · hold (النتيجة): تكمل قربها بهدوء · win: لقطة منخفضة تدور حول الفائز.
        // ما تلف لفة كاملة: اللف يثقل على ضغط فيديو البث ويضيّع أماكن الأرقام
        if (view !== lastView) { lastView = view; since = 0; } since += dt; safe.visible = view !== 'win';
        const tv = Math.tan(cam.fov * Math.PI / 360), tall = cam.aspect < 1, f = kids.get(focus), win = view === 'win' && f, close = view === 'line' || view === 'race' || view === 'hold'; let p, d, a = calm ? 0 : Math.sin(t * .2) * .1, rate = 1.5;
        if (win) { p = .24; d = 9.6 * Math.max(1, .95 / cam.aspect); a = calm ? .3 : .3 + Math.sin(since * .35) * .45; wl.copy(f.g.position).setY(2.75); }
        else {
            const o = Rto + LANE + 1.7, big = clamp((o - 14.1) / 2.6, 0, 1); p = (tall ? .72 : PITCH) + clamp((o - 9) / 6, 0, 1) * .16 + big * (tall ? .12 : .24); if (view === 'ready' && !calm) p += .5 * Math.exp(-since * .7);   // الدائرة الكبيرة: أعلى شوي عشان ما يغطي الصف القدامي على اللي وراه
            d = Math.max(o * (Math.sin(p) / tv + Math.cos(p)) * 1.16, o / (tv * cam.aspect) * 1.14); const up = tall ? 0 : -o * .06; a += AZ; wl.set(Math.sin(AZ) * up, tall ? 1.2 : 2, Math.cos(AZ) * up);
            if (f && !calm) {
                mid3.set(0, 0, 0); let n = 0; for (const id of cast) { const k = kids.get(id); if (k) { mid3.add(k.g.position); n++; } } if (n) mid3.divideScalar(n); else mid3.copy(f.g.position);
                const u = close ? .36 : .06; a += Math.sin(Math.atan2(mid3.x, mid3.z) - AZ) * (close ? .42 : .2); wl.x += mid3.x * u * (tall ? .5 : 1); wl.z += mid3.z * u * (tall ? .5 : 1);
                if (close) { p -= tall ? .06 : .08; d *= tall ? .92 : .9 - clamp((o - 9) / 6, 0, 1) * .11 - (view === 'hold' ? Math.min(.07, since * .035) : 0); rate = 1.9; }
            }
        }
        camA += (a - camA) * ease(dt, 1); if (frames < 2) camA = a; const h = Math.cos(p) * d; wp.set(wl.x + Math.sin(camA) * h, wl.y + Math.sin(p) * d, wl.z + Math.cos(camA) * h); if (frames++ < 2) { pos.copy(wp); look.copy(wl); }
        pos.lerp(wp, ease(dt, rate)); look.lerp(wl, ease(dt, rate)); cam.position.copy(pos); cam.lookAt(look); tagK.v = clamp(pos.distanceTo(look) / 19, 1, 1.7) * (1 - .2 * clamp((R - 9.5) / 2.6, 0, 1));   // فوق 24 لاعب: الكاميرا أعلى والأرقام أصغر شوي عشان ما تغطي بعض
        scene.fog.near = d + 14; scene.fog.far = d + 75;
        r.render(scene, cam);
    }
    /** خامة خفيفة بدل الأصلية بالدرجات الضعيفة (والأصلية ترجع لو ارتفعت الدرجة). ملامح الوجه والقماش المتحرك ما تتغيّر */
    function flat(o, on) {
        const hq = o.userData.hq || (o.userData.hq = o.material); if (!hq.isMeshStandardMaterial || Object.prototype.hasOwnProperty.call(hq, 'onBeforeCompile')) return;
        o.material = !on ? hq : hq.userData.lo || (hq.userData.lo = new T.MeshLambertMaterial({ color: hq.color, map: hq.map, vertexColors: hq.vertexColors, side: hq.side, transparent: hq.transparent, opacity: hq.opacity, alphaTest: hq.alphaTest, depthWrite: hq.depthWrite, emissive: hq.emissive, emissiveIntensity: hq.emissiveIntensity, polygonOffset: hq.polygonOffset, polygonOffsetFactor: hq.polygonOffsetFactor }));
    }
    /** يطبّق درجة الرسومات الحالية على المشهد كله */
    function apply() {
        const q = Q(), type = gfx.tier > 2 ? T.PCFSoftShadowMap : T.PCFShadowMap; sun.castShadow = !!q.sh; blobs.on = !q.sh; const film = document.getElementById('film'); if (film) film.classList.toggle('still', gfx.tier < 1);
        if (sun.shadow.map && sun.shadow.mapSize.x !== q.sh) { sun.shadow.map.dispose(); sun.shadow.map = null; } if (q.sh) sun.shadow.mapSize.set(q.sh, q.sh);
        const faces = new Set(); for (const k of kids.values()) for (const m of [k.c.mouth, ...k.c.eyes, ...(Array.isArray(k.c.brows) ? k.c.brows : [])]) faces.add(m);
        for (const g of crowd) g.traverse(o => { if (!o.isMesh || !o.geometry.attributes.color) return; const u = o.userData; u.hi = u.hi || o.geometry; o.geometry = q.flat ? u.lo || (u.lo = thin(u.hi, .06)) : u.hi; });
        const swap = r.shadowMap.type !== type; r.shadowMap.type = type; scene.traverse(o => { if (!o.isMesh || Array.isArray(o.material)) return; if (!faces.has(o)) flat(o, q.flat); if (swap) o.material.needsUpdate = true; }); fit();
    }
    function fit() { const w = el.clientWidth || 1, h = el.clientHeight || 1, q = Q(); r.setPixelRatio(Math.max(200 / Math.min(w, h), gfx.scale() * Math.min(q.pr, Math.max(1, devicePixelRatio || 1), Math.sqrt(q.max / (w * h))))); r.setSize(w, h, false); cam.aspect = w / h; cam.fov = w < h ? 50 : 42; cam.updateProjectionMatrix(); }
    new ResizeObserver(fit).observe(el); apply();
    return api;
}
