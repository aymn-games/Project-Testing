// «نطحة» — المكان: سوق غنم نجدي وقت العصر. ساحة رملية بسياج، بيوت طين، نخل، بيوت شعر، وجبال طويق ورا.
import * as T from 'three';
import { Baker } from './sheep-models.js';

const V = (x, y, z) => new T.Vector3(x, y, z);
function tex(w, h, draw) { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 4; return t; }
export const RING = 12.2;   // نصف قطر السياج

export function buildWorld(sc) {
    let seed = 11; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647, R = (a, b) => a + rnd() * (b - a);
    sc.fog = new T.Fog('#f1d3a6', 60, 330);

    // السماء
    { const g = new T.SphereGeometry(700, 32, 20), p = g.attributes.position, col = [], S = [[-1, '#e9c795'], [0, '#fbe3b8'], [.07, '#f8cf9a'], [.17, '#d8d6c4'], [.32, '#8fc0de'], [1, '#2f7cc0']].map(([y, c]) => [y, new T.Color(c)]);
      for (let i = 0; i < p.count; i++) { const y = p.getY(i) / 700; let j = 0; while (j < S.length - 2 && y > S[j + 1][0]) j++; const c = S[j][1].clone().lerp(S[j + 1][1], Math.min(1, Math.max(0, (y - S[j][0]) / (S[j + 1][0] - S[j][0])))); col.push(c.r, c.g, c.b); }
      g.setAttribute('color', new T.Float32BufferAttribute(col, 3)); sc.add(new T.Mesh(g, new T.MeshBasicMaterial({ vertexColors: true, side: T.BackSide, fog: false, depthWrite: false }))); }
    const sunDir = V(-.62, .56, .38).normalize();

    // الإضاءة
    sc.add(new T.HemisphereLight('#dcecff', '#b07a45', 1.15));
    const sun = new T.DirectionalLight('#ffdfae', 2.9); sun.position.copy(sunDir).multiplyScalar(60); sun.shadow.bias = -.0004; sun.shadow.normalBias = .035;
    Object.assign(sun.shadow.camera, { left: -26, right: 26, top: 24, bottom: -24, near: 10, far: 110 }); sc.add(sun, sun.target);
    const rim = new T.DirectionalLight('#ffc58a', .9); rim.position.set(30, 14, -30); sc.add(rim);

    // الأرض
    const sand = tex(512, 512, (g, w, h) => { g.fillStyle = '#dcb07a'; g.fillRect(0, 0, w, h); for (let i = 0; i < 8000; i++) { const t = Math.random(); g.fillStyle = t < .45 ? 'rgba(150,100,55,.16)' : t < .85 ? 'rgba(255,232,190,.22)' : 'rgba(110,70,38,.3)'; const s = Math.random() * 2.6 + .4; g.fillRect(Math.random() * w, Math.random() * h, s, s); } });
    sand.wrapS = sand.wrapT = T.RepeatWrapping; sand.repeat.set(60, 60);
    const ground = new T.Mesh(new T.PlaneGeometry(700, 700), new T.MeshStandardMaterial({ map: sand, roughness: 1 })); ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; sc.add(ground);
    // الساحة: تراب محفور بالحوافر
    const pit = tex(1024, 1024, (g, w) => {
        const c = w / 2, rg = g.createRadialGradient(c, c, 0, c, c, c); rg.addColorStop(0, 'rgba(178,122,74,.85)'); rg.addColorStop(.82, 'rgba(188,132,82,.72)'); rg.addColorStop(1, 'rgba(188,132,82,0)'); g.fillStyle = rg; g.fillRect(0, 0, w, w);
        for (let i = 0; i < 1500; i++) { const a = Math.random() * 6.28, r = Math.sqrt(Math.random()) * c * .93, x = c + Math.cos(a) * r, y = c + Math.sin(a) * r; g.save(); g.translate(x, y); g.rotate(Math.random() * 6.28); g.fillStyle = Math.random() < .6 ? 'rgba(92,54,26,.3)' : 'rgba(232,186,130,.25)'; g.beginPath(); g.ellipse(-3, 0, 2, 4.5, 0, 0, 7); g.ellipse(3, 0, 2, 4.5, 0, 0, 7); g.fill(); g.restore(); }
        g.strokeStyle = 'rgba(255,240,214,.62)'; g.lineWidth = 7; g.setLineDash([26, 12]); g.beginPath(); g.arc(c, c, c * .3, 0, 7); g.stroke(); g.setLineDash([]); g.beginPath(); g.moveTo(c, c * .72); g.lineTo(c, c * 1.28); g.stroke(); });
    const disc = new T.Mesh(new T.CircleGeometry(RING + .6, 64), new T.MeshStandardMaterial({ map: pit, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -8, roughness: 1 })); disc.rotation.x = -Math.PI / 2; disc.position.y = .015; disc.receiveShadow = true; sc.add(disc);

    const B = new Baker(), WOOD = ['#8a5c34', '#7a4f2b', '#96683d'];
    // السياج: دائرة مفتوحة من جهة الكاميرا
    const A0 = Math.PI * .5 + .62, A1 = Math.PI * 2.5 - .62, NP = 40, at = a => [Math.cos(a) * RING, Math.sin(a) * RING];
    for (let i = 0; i <= NP; i++) { const a = A0 + (A1 - A0) * i / NP, [x, z] = at(a); B.cyl(.1, .13, 1.35 + (i % 3) * .06, 7, WOOD[i % 3], x, .66, z, R(-.05, .05), 0, R(-.05, .05));
        if (i < NP) { const b = A0 + (A1 - A0) * (i + 1) / NP, [x2, z2] = at(b), L = Math.hypot(x2 - x, z2 - z), ry = Math.atan2(-(z2 - z), x2 - x); for (const y of [.45, .95]) B.cyl(.055, .06, L + .25, 6, WOOD[(i + (y > .5 ? 1 : 0)) % 3], (x + x2) / 2, y + R(-.04, .04), (z + z2) / 2, 0, ry, Math.PI / 2 + R(-.03, .03)); } }

    // بيوت الطين: جدران مايلة شوي، شرفات مثلثة، فتحات مثلثة، وأبواب خشب منقوشة
    const MUD = ['#c98f5a', '#d29c68', '#bf8450', '#d8a674'];
    const house = (x, z, w, h, d, ry) => { const c = Math.cos(ry), s = Math.sin(ry), L = (lx, lz) => [x + lx * c + lz * s, z - lx * s + lz * c], m = MUD[Math.floor(rnd() * 4)];
        const put = (g, col, lx, y, lz, rx = 0, rz = 0, r2 = 0) => { const [X, Z] = L(lx, lz); const q = new T.Quaternion().setFromEuler(new T.Euler(0, ry, 0)).multiply(new T.Quaternion().setFromEuler(new T.Euler(rx, r2, rz))), e = new T.Euler().setFromQuaternion(q); B.add(g, col, X, y, Z, e.x, e.y, e.z); };
        const wall = new T.CylinderGeometry(.5 * Math.SQRT2 * .94, .5 * Math.SQRT2, 1, 4, 1); wall.rotateY(Math.PI / 4); wall.scale(w, h, d); const wn = wall.toNonIndexed(); wn.computeVertexNormals(); put(wn, m, 0, h / 2, 0);
        put(new T.BoxGeometry(w * .95, .16, d * .95), '#f0dcb4', 0, h - .5, 0);
        const n = Math.max(3, Math.round(w / .95)); for (let i = 0; i < n; i++) for (const sz of [-1, 1]) put(new T.ConeGeometry(.42, .72, 4), i % 2 ? m : '#f0dcb4', (i + .5 - n / 2) * (w * .94 / n), h + .34, sz * d * .455, 0, 0, Math.PI / 4);
        const nd = Math.max(2, Math.round(d / .95)); for (let i = 1; i < nd - 1; i++) for (const sx of [-1, 1]) put(new T.ConeGeometry(.42, .72, 4), m, sx * w * .455, h + .34, (i + .5 - nd / 2) * (d * .94 / nd), 0, 0, Math.PI / 4);
        const fz = d * .49; put(new T.BoxGeometry(1.5, 2.5, .3), '#5a3418', 0, 1.25, fz); put(new T.BoxGeometry(1.8, .24, .4), '#8a5c34', 0, 2.6, fz); for (const y of [.7, 1.3, 1.9]) put(new T.BoxGeometry(1.3, .09, .36), '#c98a3a', 0, y, fz);
        for (const sx of [-1, 1]) if (w > 5) { const wx = sx * w * .32; put(new T.BoxGeometry(.8, 1, .26), '#4a2a14', wx, h * .55, fz * .985); put(new T.BoxGeometry(.98, .12, .34), '#f0dcb4', wx, h * .55 + .58, fz * .985); }
        for (let i = -2; i <= 2; i++) if (w > 5 && h > 4) put(new T.CylinderGeometry(.24, .24, .3, 3), '#6e4322', i * .72, h - 1.15, fz * .955, Math.PI / 2, 0); };
    for (let i = 0; i < 15; i++) { const a = -Math.PI / 2 + (i - 7) * .205 + R(-.02, .02), r = R(38, 44) + (i % 2) * 7; house(Math.cos(a) * r, Math.sin(a) * r, R(6, 10), R(4.2, 7.4), R(5, 8), Math.atan2(-Math.cos(a), -Math.sin(a))); }
    { // برج المراقبة
        const x = -21, z = -37; B.cyl(1.9, 2.8, 12, 20, '#c98f5a', x, 6, z); for (const y of [4, 7, 10]) B.cyl(2.0 + (10 - y) * .1, 2.05 + (10 - y) * .1, .18, 20, '#f0dcb4', x, y, z); B.cyl(2.25, 1.95, .8, 20, '#d29c68', x, 12.3, z); for (let i = 0; i < 12; i++) { const a = i / 12 * 6.283; B.add(new T.ConeGeometry(.38, .85, 4), '#f0dcb4', x + Math.cos(a) * 1.95, 13.1, z + Math.sin(a) * 1.95); } }

    // النخل
    const frond = (len) => { const g = new T.PlaneGeometry(1, len, 2, 7); g.translate(0, len / 2, 0); const p = g.attributes.position; for (let i = 0; i < p.count; i++) { const t = p.getY(i) / len, w = Math.sin(Math.min(1, t * 1.15 + .12) * Math.PI) * .42 + .03; p.setXYZ(i, p.getX(i) * 2 * w, t * len * (1 - t * .18), t * t * len * .62 + Math.abs(p.getX(i)) * -.35); } g.computeVertexNormals(); return g; };
    const palm = (x, z, h) => { const lx = R(-.6, .6), lz = R(-.4, .4); for (let i = 0; i < 9; i++) { const t = i / 9; B.cyl(.2 - t * .05, .27 - t * .05, h / 9 + .06, 8, i % 2 ? '#8b6239' : '#7a5330', x + lx * t * t, h * (t + 1 / 18), z + lz * t * t); }
        for (let i = 0; i < 17; i++) { const a = i * 2.4, up = i < 8 ? 1.15 : .62; B.add(frond(R(2.5, 3.3)), ['#5f8a34', '#4f7a2c', '#74a040'][i % 3], x + lx, h, z + lz, up, a, 0); B.P && 0; }
        for (let i = 0; i < 3; i++) B.add(new T.SphereGeometry(.3, 8, 6), '#b5651d', x + lx + Math.cos(i * 2.1) * .4, h - .35, z + lz + Math.sin(i * 2.1) * .4, 0, 0, 0, 1, 1.5, 1); };
    [[-27, -25, 7], [-24, -28.5, 8.4], [26, -27, 8], [30, -23, 6.6], [9, -33, 7.6], [-10, -34, 7], [-35, -12, 7.5], [36, -9, 7.8], [-33, 3, 6.8], [34, 5, 7]].forEach(p => palm(...p));

    // بيوت الشعر (أسود وخطوط سدو) + أكوام علف + حوض موية
    const tent = (x, z, ry) => { const c = Math.cos(ry), s = Math.sin(ry), W = 9, D = 5, put = (g, col, lx, y, lz, rx = 0) => { const q = new T.Quaternion().setFromEuler(new T.Euler(0, ry, 0)).multiply(new T.Quaternion().setFromEuler(new T.Euler(rx, 0, 0))), e = new T.Euler().setFromQuaternion(q); B.add(g, col, x + lx * c + lz * s, y, z - lx * s + lz * c, e.x, e.y, e.z); };
        for (const f of [-1, 1]) for (let i = 0; i < 6; i++) { const t = (i + .5) / 6; put(new T.BoxGeometry(W, .07, D / 11.4), ['#241a16', '#241a16', '#a8232a', '#f1e4c8', '#241a16', '#241a16'][i], 0, 3.2 - t * 1.05, f * t * D / 2, f * .4); }
        put(new T.BoxGeometry(W, 2.2, .08), '#2c201a', 0, 1.1, -D / 2); put(new T.BoxGeometry(W, .3, .1), '#a8232a', 0, 1.3, -D / 2 + .03); for (const lx of [-W / 2, 0, W / 2]) for (const [lz, h] of [[0, 3.2], [D / 2, 2.2]]) put(new T.CylinderGeometry(.06, .06, h, 6), '#8a5c34', lx, h / 2, lz);
        for (let i = 0; i < 3; i++) put(new T.BoxGeometry(2.4, .35, 1), ['#a8232a', '#f1e4c8', '#a8232a'][i], (i - 1) * 2.7, .18, -1.2); };
    tent(-27, -11, .95); tent(27.5, -12, -.95);
    const bale = (x, z, y = 0) => { B.box(1.5, .8, .9, '#d9b04a', x, .4 + y, z, 0, R(-.4, .4), 0); };
    [[-16.5, 11.5], [-17.6, 12.6], [16.8, 11.8], [18.2, 12.4], [-24, -18], [22, -20], [23.5, -19.4]].forEach(([x, z]) => bale(x, z)); bale(-17, 12, .8); bale(17.5, 12.1, .8);

    const world = new T.Mesh(B.geo(), new T.MeshStandardMaterial({ vertexColors: true, roughness: .92, side: T.DoubleSide })); world.castShadow = world.receiveShadow = true; sc.add(world);

    // حبال الأعلام على أعمدة (تتمايل بالهوا)
    const F = new Baker(), poles = []; for (let i = 0; i < 9; i++) { const a = Math.PI + .02 + i * (Math.PI - .04) / 8; poles.push(V(Math.cos(a) * 24, 6.2, Math.sin(a) * 21)); }
    const PB = new Baker(); poles.forEach(p => PB.cyl(.08, .11, 6.4, 7, '#7a4f2b', p.x, 3.2, p.z)); const pm = new T.Mesh(PB.geo(), new T.MeshStandardMaterial({ vertexColors: true, roughness: .9 })); pm.castShadow = true; sc.add(pm);
    for (let i = 0; i < poles.length - 1; i++) for (let j = 0; j < 12; j++) { const t = (j + .5) / 12, p = poles[i].clone().lerp(poles[i + 1], t); p.y -= Math.sin(t * Math.PI) * 1.1; const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute([-.3, 0, 0, .3, 0, 0, 0, -.72, 0], 3)); g.computeVertexNormals(); const d = poles[i + 1].clone().sub(poles[i]); F.add(g, ['#b3212a', '#f7ead0', '#1f6b4a', '#241a16'][j % 4], p.x, p.y, p.z, 0, Math.atan2(-d.z, d.x), 0); }
    const flags = new T.Mesh(F.geo(), new T.MeshStandardMaterial({ vertexColors: true, side: T.DoubleSide, roughness: .8 })); sc.add(flags); const fp = flags.geometry.attributes.position, f0 = fp.array.slice();

    // جبال طويق: طبقات بعيدة
    [[150, 26, '#d3a173'], [205, 40, '#dcb58d']].forEach(([r, h, c], k) => { const n = 90, P = [], I = []; let y = h; for (let i = 0; i <= n; i++) { const a = Math.PI + i / n * Math.PI * 1.0 - 0, step = Math.floor(rnd() * 4) === 0; if (step) y = h * R(.55, 1.05); const x = Math.cos(a) * r * 1.25, z = Math.sin(a) * r; P.push(x * 1.06, -2, z * 1.06 + 12, x, y * .45, z, x, y, z - 6); if (i < n) { const o = i * 3; I.push(o, o + 1, o + 3, o + 1, o + 4, o + 3, o + 1, o + 2, o + 4, o + 2, o + 5, o + 4); } }
        const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(P, 3)); g.setIndex(I); const gg = g.toNonIndexed(); gg.computeVertexNormals(); sc.add(new T.Mesh(gg, new T.MeshStandardMaterial({ color: c, roughness: 1, side: T.DoubleSide, fog: true }))); });

    return { sun, rim, wind: true, update(dt, t) { if (!this.wind) return; for (let i = 0; i < fp.count; i += 3) { const s = Math.sin(t * 3 + i * .7); fp.array[(i + 2) * 3] = f0[(i + 2) * 3] + s * .1; fp.array[(i + 2) * 3 + 2] = f0[(i + 2) * 3 + 2] + s * .22; } fp.needsUpdate = true; } };
}
