/**
 * «قلّدها» — أشكال تشغيل الصوت الأصلي على المسرح (مرحلة listen)، كلها 3D من المسرح نفسه.
 *
 * FX[key] = { name, make(S) → { update(s) } } — S من createStage: { THREE, scene, homes, hangers, foil, mic, glow }
 *   update({ l: علو الصوت 0..1, p: تقدّم الصوت 0..1, on: 0..1 ظهور الشكل, t: ثواني, dt })
 */
import * as THREE from 'three';

const TAU = Math.PI * 2, add = THREE.AdditiveBlending;
const GOLD = ['#ffd257', '#ffb02e', '#fff0b3', '#ff8a3d'], PARTY = ['#ffd257', '#ff6f91', '#7cc4ff', '#8ff0a4', '#c79bff'];
function dot() {
    const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'), a = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    a.addColorStop(0, 'rgba(255,255,255,1)'); a.addColorStop(0.3, 'rgba(255,255,255,.75)'); a.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = a; g.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(c);
}
const glowMat = (color, o) => new THREE.MeshBasicMaterial(Object.assign({ color, transparent: true, opacity: 0, depthWrite: false, blending: add, toneMapped: false, side: THREE.DoubleSide }, o || {}));

export const FX = {
    // 1) الديكور كله يرقص: البيوت تنط بالدور، والهلال ينبض، والنجوم تتأرجح، والشبابيك تولّع
    town: { name: 'الحارة ترقص', make(S) {
        const H = S.homes, base = H.map(h => ({ e: h.material.emissiveIntensity, y: h.position.y, h: h.geometry.parameters.height })), hb = S.hangers.map(h => h.position.y), fe = S.foil.emissiveIntensity;
        return { update({ l, on, t }) {
            H.forEach((h, i) => { const k = l * on * (0.55 + 0.45 * Math.sin(t * 13 + i * 2.1)), s = 1 + k * 0.2; h.scale.set(1 - k * 0.035, s, 1); h.position.y = base[i].y * s; h.rotation.z = Math.sin(t * 6.5 + i * 1.8) * 0.028 * l * on; h.material.emissiveIntensity = base[i].e * (1 + (l * 3.2 - 0.25) * on); });
            S.hangers.forEach((h, i) => { h.position.y = hb[i] + Math.sin(t * 11 + i * 1.3) * 0.42 * l * on; const s = 1 + l * on * (i ? 0.6 : 0.28); h.children[0].scale.setScalar((i ? 1 : 0.82) * s); if (l * on > 0.03) h.children[0].rotation.y += l * on * (i ? 0.12 : 0); });
            S.foil.emissiveIntensity = fe * (1 + l * on * 1.6);
        } };
    } },
    // 2) نوافير شرار ذهبي على حافة المسرح، كل وحدة تطلع بعلو مختلف مثل أعمدة الصوت
    sparks: { name: 'نوافير الشرار', make(S) {
        const E = 11, N = 2000, P = [], pos = new Float32Array(N * 3), col = new Float32Array(N * 3), c = new THREE.Color(); let e0 = 0;
        for (let i = 0; i < N; i++) { P.push({ y: -9, vx: 0, vy: 0, vz: 0, life: 0 }); c.set(GOLD[i % 4]); col.set([c.r, c.g, c.b], i * 3); pos[i * 3 + 1] = -9; }
        const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.BufferAttribute(col, 3));
        const pts = new THREE.Points(g, new THREE.PointsMaterial({ map: dot(), size: 0.3, vertexColors: true, transparent: true, depthWrite: false, blending: add, toneMapped: false })); pts.frustumCulled = false; S.scene.add(pts);
        const cups = []; for (let i = 0; i < E; i++) { const x = (i - (E - 1) / 2) * 1.5, m = new THREE.Mesh(new THREE.CircleGeometry(0.75, 28), glowMat('#ffb84d', { map: dot() })); m.rotation.x = -Math.PI / 2; m.position.set(x, 0.03, 3.9); S.scene.add(m); cups.push(m); }
        let nx = 0;
        return { update({ l, on, t, dt }) {
            const a = l * on; e0 += dt * (a > 0.03 ? 520 + a * 1300 : 0);
            while (e0 > 1) { e0--; const i = Math.floor(Math.random() * E), h = a * (0.45 + 0.55 * Math.abs(Math.sin(t * 5 + i * 1.9))), q = P[nx], j = nx * 3; nx = (nx + 1) % N; pos[j] = cups[i].position.x + (Math.random() - 0.5) * 0.12; pos[j + 1] = 0.05; pos[j + 2] = 3.9; q.vy = 4 + h * 9.5 * (0.75 + Math.random() * 0.4); q.vx = (Math.random() - 0.5) * 1.3; q.vz = (Math.random() - 0.5) * 0.8; q.life = 2; }
            for (let i = 0; i < N; i++) { const q = P[i]; if (q.life <= 0) continue; q.life -= dt; q.vy -= 11 * dt; const j = i * 3; pos[j] += q.vx * dt; pos[j + 1] += q.vy * dt; pos[j + 2] += q.vz * dt; if (pos[j + 1] < 0 || q.life <= 0) { q.life = 0; pos[j + 1] = -9; } }
            g.attributes.position.needsUpdate = true; pts.visible = on > 0.01; cups.forEach(m => { m.material.opacity = Math.min(1, a * 1.8); });
        } };
    } },
    // 3) نوتات ذهبية وملوّنة تطلع من المايك وتلفّ بحلزون لين فوق
    notes: { name: 'نوتات من المايك', make(S) {
        const one = (() => { const s = new THREE.Shape(); s.absellipse(0, 0, 0.17, 0.125, 0, TAU, false, 0.35); return s; })(), ex = { depth: 0.07, bevelEnabled: true, bevelSize: 0.018, bevelThickness: 0.018, bevelSegments: 2, curveSegments: 18 };
        const hg = new THREE.ExtrudeGeometry(one, ex), st = new THREE.BoxGeometry(0.045, 0.62, 0.07), fl = (() => { const s = new THREE.Shape(); s.moveTo(0, 0); s.quadraticCurveTo(0.08, -0.16, 0.26, -0.24); s.quadraticCurveTo(0.33, -0.34, 0.22, -0.48); s.quadraticCurveTo(0.27, -0.3, 0, -0.2); return new THREE.ExtrudeGeometry(s, Object.assign({}, ex, { bevelSize: 0.008, bevelThickness: 0.008 })); })(), bar = new THREE.BoxGeometry(0.54, 0.11, 0.07);
        const mats = PARTY.map(c => new THREE.MeshStandardMaterial({ color: c, emissive: c, emissiveIntensity: 0.55, roughness: 0.35, metalness: 0.2 }));
        const L = []; for (let i = 0; i < 34; i++) {
            const G = new THREE.Group(), m = mats[i % 5], put = (geo, x, y) => { const q = new THREE.Mesh(geo, m); q.position.set(x, y, 0); G.add(q); };
            if (i % 3) { put(hg, 0, 0); put(st, 0.15, 0.31); put(fl, 0.16, 0.62); } else { put(hg, -0.25, 0); put(hg, 0.25, 0.06); put(st, -0.1, 0.31); put(st, 0.4, 0.37); const b = new THREE.Mesh(bar, m); b.position.set(0.15, 0.65, 0.035); b.rotation.z = 0.12; G.add(b); }
            G.visible = false; S.scene.add(G); L.push({ G, k: 1, a: 0, r: 0, v: 1, s: 1 });
        }
        let w = 0, nx = 0;
        return { update({ l, on, t, dt }) {
            const a = l * on; w -= dt * (0.8 + a * 2.6); if (a > 0.06 && w <= 0) { w = 0.16; const q = L[nx]; nx = (nx + 1) % L.length; q.k = 0; q.a = nx * 2.4; q.r = 2.2 + Math.random() * 3.4; q.v = 0.36 + Math.random() * 0.14; q.s = 0.8 + a * 1.1; }
            L.forEach((q, i) => { if (q.k >= 1) { q.G.visible = false; return; } q.k += dt * q.v; const k = q.k, r = q.r * Math.pow(k, 0.7), an = q.a + k * 3.4; q.G.visible = true; q.G.position.set(Math.cos(an) * r * 1.35, 1.7 + k * 6.6, 2.2 + Math.sin(an) * r * 0.5); q.G.scale.setScalar(q.s * Math.min(1, k * 7) * Math.min(1, (1 - k) * 4) * (1 + a * 0.35)); q.G.rotation.set(0, Math.sin(t * 2 + i) * 0.6, Math.sin(t * 3 + i * 1.7) * 0.3); });
        } };
    } },
    // 4) أشعة ليزر ملوّنة من فوق ومن ورا، تفتح وتلف مع الصوت
    laser: { name: 'ليزر الحفلات', make(S) {
        const geo = new THREE.CylinderGeometry(0.03, 0.03, 26, 6, 1, true); geo.translate(0, -13, 0); const halo = new THREE.CylinderGeometry(0.11, 0.11, 26, 8, 1, true); halo.translate(0, -13, 0);
        const L = []; [[-6.6, 9.8, 1.6, 0], [6.6, 9.8, 1.6, 1], [-4.6, 10.2, -3, 2], [4.6, 10.2, -3, 3]].forEach(([x, y, z, c]) => { for (let i = 0; i < 6; i++) { const G = new THREE.Group(), col = PARTY[(c + 1) % 5]; G.add(new THREE.Mesh(geo, glowMat(i % 2 ? col : '#ffffff')), new THREE.Mesh(halo, glowMat(col))); G.position.set(x, y, z); G.renderOrder = 3; S.scene.add(G); L.push({ G, i, c, side: Math.sign(x) }); } });
        return { update({ l, on, t }) {
            const a = l * on; L.forEach(q => { const f = (q.i - 2.5) / 2.5, op = 0.12 + a * 0.95; q.G.visible = on > 0.02; q.G.children[0].material.opacity = Math.min(1, op) * on; q.G.children[1].material.opacity = op * 0.3 * on; q.G.rotation.set(0.28 * Math.sin(t * 1.3 + q.c), 0, -q.side * 0.62 + f * (0.16 + a * 0.62) + Math.sin(t * 1.7 + q.c * 1.6) * 0.22); });
        } };
    } },
    // 5) أرضية المسرح لمبات: موجات نور تطلع من المايك وتنتشر على الخشبة
    floor: { name: 'أرضية مضيئة', make(S) {
        const pts = []; for (let z = 0; z < 15; z++) for (let x = 0; x < 29; x++) pts.push([(x - 14) * 0.6 + (z % 2) * 0.3, 4.7 - z * 0.6]);
        const m = new THREE.InstancedMesh(new THREE.CircleGeometry(0.22, 18), new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, blending: add, toneMapped: false }), pts.length), M = new THREE.Matrix4(), R = new THREE.Matrix4().makeRotationX(-Math.PI / 2), c = new THREE.Color(), pal = ['#fff0b3', '#ffb02e', '#ff5f7e', '#b476ff', '#5aa9ff'].map(x => new THREE.Color(x));
        m.frustumCulled = false; m.renderOrder = 2; S.scene.add(m); const hist = new Float32Array(90); let ht = 0;
        const d = pts.map(p => Math.hypot(p[0], (p[1] - 2.35) * 1.15)); pts.forEach((p, i) => m.setMatrixAt(i, M.makeTranslation(p[0], 0.02, p[1]).multiply(R)));
        return { update({ l, on, dt }) {
            ht += dt; while (ht > 0.016) { ht -= 0.016; hist.copyWithin(1, 0, 89); hist[0] = l * on; }
            m.visible = on > 0.01; pts.forEach((p, i) => { const v = hist[Math.min(89, Math.floor(d[i] * 6.2))], q = Math.min(3.99, d[i] / 2.1), k = Math.floor(q); c.copy(pal[k]).lerp(pal[k + 1], q - k).multiplyScalar(0.05 * on + v * 1.5); m.setColorAt(i, c); m.setMatrixAt(i, M.makeScale(1, 1, 1).setPosition(0, 0, 0).multiply(R).scale(_s.setScalar(0.65 + v * 0.75)).setPosition(p[0], 0.02 + v * 0.02, p[1])); }); m.instanceColor.needsUpdate = m.instanceMatrix.needsUpdate = true;
        } };
    } },
    // 6) فوانيس تنزل من فوق، تولّع وحدة وحدة مع تقدّم الصوت وترقص مع علوّه
    lamps: { name: 'فوانيس معلّقة', make(S) {
        const N = 9, brass = new THREE.MeshStandardMaterial({ color: '#c98a2b', metalness: 0.45, roughness: 0.35, emissive: '#5a3405', emissiveIntensity: 0.6 }), cord = new THREE.MeshBasicMaterial({ color: '#3a2620' }), body = new THREE.CylinderGeometry(0.36, 0.25, 0.72, 6), rib = new THREE.BoxGeometry(0.045, 0.76, 0.045), D = dot();
        const cap = new THREE.ConeGeometry(0.44, 0.4, 6), base = new THREE.CylinderGeometry(0.3, 0.22, 0.1, 6), rim = new THREE.CylinderGeometry(0.42, 0.42, 0.07, 6), wire = new THREE.CylinderGeometry(0.014, 0.014, 7, 5), hook = new THREE.TorusGeometry(0.09, 0.022, 6, 16);
        const L = []; for (let i = 0; i < N; i++) {
            const G = new THREE.Group(), I = new THREE.Group(), col = PARTY[i % 5], glass = new THREE.MeshStandardMaterial({ color: col, emissive: col, emissiveIntensity: 0.12, transparent: true, opacity: 0.92, roughness: 0.25, flatShading: true });
            const put = (g, m, y) => { const q = new THREE.Mesh(g, m); q.position.y = y; I.add(q); return q; }; put(body, glass, 0); put(rim, brass, 0.38); put(cap, brass, 0.6); put(base, brass, -0.4); put(hook, brass, 0.87); put(wire, cord, 4.45);
            for (let k = 0; k < 6; k++) { const a = k / 6 * TAU, q = new THREE.Mesh(rib, brass); q.position.set(Math.sin(a) * 0.305, 0, Math.cos(a) * 0.305); q.rotation.set(-Math.cos(a) * -0.15, 0, -Math.sin(a) * 0.15); I.add(q); }
            const h = new THREE.Sprite(new THREE.SpriteMaterial({ map: D, color: col, transparent: true, opacity: 0, depthWrite: false, blending: add, toneMapped: false })); h.scale.setScalar(2.9); I.add(h);
            const x = (i - (N - 1) / 2) * 1.42; I.position.y = -4; G.add(I); G.position.set(-x, 10.4 + (i % 2 ? 0 : -0.55), 0.6); G.scale.setScalar(1); S.scene.add(G); L.push({ G, I, glass, h, on: 0 });
        }
        return { update({ l, p, on, t, dt }) {
            L.forEach((q, i) => { const lit = on > 0.5 && p > i / N ? 1 : 0; q.on += (lit - q.on) * (1 - Math.exp(-dt * 12)); q.G.visible = on > 0.01; q.I.position.y = -4 + (1 - on) * 5 + Math.abs(Math.sin(t * 9 + i * 0.9)) * 0.5 * l * on; q.G.rotation.z = Math.sin(t * 2.2 + i * 0.8) * (0.02 + l * 0.05); q.glass.emissiveIntensity = 0.1 + q.on * (0.8 + l * 1.3); q.h.material.opacity = q.on * (0.35 + l * 0.6); q.I.scale.setScalar(1 + q.on * l * 0.22); });
        } };
    } }
};
const _s = new THREE.Vector3(); _s.setScalar = function (v) { this.x = this.y = this.z = v; return this; };
