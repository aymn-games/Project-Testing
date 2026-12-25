// «نطحة» — المشهد الثري دي (عرض فقط؛ القواعد بـ sd-rules.js والأدوار بـ sheep-game.js).
// اللاعبين بشخصيات بروفايلهم (js/agp-vrm-characters.js) واقفين حول الساحة وأغنامهم قدامهم.
// المبارزة: صاحب الدور يمين (أ) وخصمه يسار (ب)، ورهانهم بالوسط ورا، والكبشين يتناطحون.
import * as T from 'three';
import { loadModels, makeVrmRig, seededLook } from '../../js/agp-vrm-characters.js';
import { loadClips } from '../birthday-party/rig3d.js';
import { makeRam, flockGeo } from './sheep-models.js';
import { buildWorld } from './sheep-world.js';

const V = (x, y, z) => new T.Vector3(x, y, z);
const ease = k => k < .5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2, easeOut = k => 1 - Math.pow(1 - k, 3), cl = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const hash = s => { let h = 2166136261; for (const c of String(s)) { h ^= c.codePointAt(0); h = Math.imul(h, 16777619); } return h >>> 0; };
const RAM = 1.28, START = 7.2, MEET = 2.02;   // حجم الكبش · وين يوقف قبل النطحة · بُعده عن النص وقت التلاحم
// وش تعني كل درجة رسومات (الاختيار والنزول التلقائي بـ js/agp-gfx.js):
// pr دقة البكسل (وmax حد البكسلات للشاشات الكبيرة) · sh الظل · full كم شخصية كاملة قبل ما تندمج · flat خامات خفيفة · fps حد الإطارات
const TIER = [
    { pr: .55, max: 4.5e5, sh: 0, full: 0, parts: 16, herds: 110, flat: true, fps: 30 },
    { pr: .75, max: 1e6, sh: 0, full: 6, parts: 30, herds: 220, fps: 30 },
    { pr: 1, max: 2.6e6, sh: 1536, full: 14, parts: 90, herds: 220 },
    { pr: 2, max: 6e6, sh: 2048, full: 14, parts: 90, herds: 220 }];
const FLOCK_MAX = 300, POT = 24, R0 = 15.6;   // المرسوم بالكثير: الكل · بالقطعان · رهان كل لاعب (العدد الحقيقي فوق راس اللاعب)

export async function createScene(el, { quality = 'auto', emit = () => { } } = {}) {
    const gfx = window.AGPGfx.create(quality, () => apply()), Q = () => TIER[gfx.tier];
    const r = new T.WebGLRenderer({ antialias: gfx.tier > 1, powerPreference: 'high-performance' });
    r.outputColorSpace = T.SRGBColorSpace; r.toneMapping = T.ACESFilmicToneMapping; r.toneMappingExposure = 1.0;
    r.shadowMap.enabled = true; r.shadowMap.type = gfx.tier > 2 ? T.PCFSoftShadowMap : T.PCFShadowMap; el.appendChild(r.domElement); r.domElement.style.cssText = 'display:block;width:100%;height:100%';
    const sc = new T.Scene(), cam = new T.PerspectiveCamera(40, 1, .3, 900), world = buildWorld(sc), statics = sc.children.slice();
    try { await Promise.race([document.fonts.load('700 40px "IBM Plex Sans Arabic"', 'نطحة'), new Promise(f => setTimeout(f, 2000))]); } catch (e) { }
    loadClips('../birthday-party/anims/'); const MODELS = await loadModels();

    // ---------- الكبشين
    const rams = { a: makeRam({ lite: !gfx.tier, wool: '#f5ead4', face: '#7c4324', horn: '#cdb487', band: '#c4202b' }), b: makeRam({ lite: !gfx.tier, wool: '#332a27', face: '#efe4d0', horn: '#a08a68', band: '#1c6fb5' }) };
    for (const s of ['a', 'b']) { const m = rams[s]; m.g.scale.setScalar(RAM); m.side = s === 'a' ? 1 : -1; sc.add(m.g); m.onStep = run => { dust(m.g.position, run ? 3 : 1, run ? .5 : .28); if (run) emit('hoof', m.g.position.x / 9); }; m.onPaw = () => { dust(front(m, .7), 4, .5); emit('paw', m.g.position.x / 9); }; }
    const fwd = m => V(Math.sin(m.g.rotation.y), 0, Math.cos(m.g.rotation.y)), front = (m, d) => m.g.position.clone().addScaledVector(fwd(m), d * RAM);
    function placeRams(x = START) { for (const s of ['a', 'b']) { const m = rams[s], k = s === 'a' ? 1 : -1; m.reset(); m.g.position.set(k * x, 0, 0); m.g.rotation.set(0, -k * Math.PI / 2, 0); m.g.visible = true; } }

    // ---------- القطيع (InstancedMesh)
    const GEO = { hi: null, lo: flockGeo(true) }, fm = new T.InstancedMesh(GEO.lo, new T.MeshStandardMaterial({ vertexColors: true, roughness: .95 }), FLOCK_MAX); fm.castShadow = fm.receiveShadow = true; fm.frustumCulled = false; fm.count = 0; sc.add(fm);
    const flock = [];   // { owner, p, to, ry, sp, ph, s, hop }
    let fScale = .82; const TINT = ['#ffffff', '#fff6e4', '#ffeccf', '#f2e6da'];
    function newSheep(owner, p) { const s = { owner, p: p.clone(), to: p.clone(), ry: Math.random() * 6.28, face: null, sp: 0, ph: Math.random() * 6.28, k: 0, pot: false, v: .92 + Math.random() * .16 }; flock.push(s); return s; }

    // ---------- اللاعبين
    const figs = new Map(); let order = [];
    function label(p) {   // فوق الراس: صورة اللاعب، وتحتها رقمه الكبير + عدد أغنامه
        const c = document.createElement('canvas'); c.width = 256; c.height = 232; const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; const s = new T.Sprite(new T.SpriteMaterial({ map: t, transparent: true, depthWrite: false, fog: false })); s.renderOrder = 5;
        let pic = null, num = p.num, n = p.sheep; const Y = 178, D = Y - 64;
        const paint = () => { const g = c.getContext('2d'); g.clearRect(0, 0, 256, 232);
            if (pic) { const k = Math.min(pic.width, pic.height); g.save(); g.beginPath(); g.arc(128, 72, 64, 0, 7); g.clip(); g.fillStyle = '#e8c48f'; g.fillRect(0, 0, 256, 232); g.drawImage(pic, (pic.width - k) / 2, (pic.height - k) / 2, k, k, 64, 8, 128, 128); g.restore(); g.lineWidth = 7; g.strokeStyle = '#fbeed3'; g.beginPath(); g.arc(128, 72, 66, 0, 7); g.stroke(); }
            g.fillStyle = 'rgba(28,16,10,.92)'; g.beginPath(); g.roundRect(8, 18 + D, 240, 88, 44); g.fill(); g.fillStyle = '#c4202b'; g.beginPath(); g.arc(196, Y - 2, 46, 0, 7); g.fill(); g.lineWidth = 6; g.strokeStyle = '#fbeed3'; g.stroke();
            g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#fff'; g.font = `700 ${num > 99 ? 42 : 54}px "IBM Plex Sans Arabic",sans-serif`; g.fillText(num, 196, Y + 2); g.fillStyle = '#fbeed3'; g.font = `700 ${n > 99 ? 32 : n > 9 ? 40 : 50}px "IBM Plex Sans Arabic",sans-serif`; g.fillText(n, 111, Y + 2);
            g.fillStyle = '#fbeed3'; for (const [x, y, q] of [[48, 60, 14], [60, 52, 12], [38, 66, 11], [60, 68, 13], [48, 70, 12]]) { g.beginPath(); g.arc(x, y + D, q, 0, 7); g.fill(); } g.fillStyle = '#7a4526'; g.beginPath(); g.ellipse(32, 58 + D, 9, 11, 0, 0, 7); g.fill(); g.fillRect(42, 78 + D, 5, 13); g.fillRect(58, 78 + D, 5, 13); t.needsUpdate = true; };
        const L = { s, t, draw(a, b) { num = a; n = b; paint(); }, size(q) { s.scale.set(2.3 * q, 2.084 * q, 1); s.position.y = 2.9 + 1.0 * q; },
            face(src, alt) { if (!src) return alt && L.face(alt()); const im = new Image(); if (!src.startsWith('data:')) im.crossOrigin = 'anonymous'; im.onload = () => { pic = im; paint(); }; im.onerror = () => { if (alt) L.face(alt()); }; im.src = src; } };   // صورة حسابه، ولو ما فتحت: وجه شخصيته
        paint(); L.size(1); return L;
    }
    // نسخة مدموجة من الشخصية (أمر رسم واحد بدل ~40) للجمهور لما يكون العدد كبير؛ القطع اللي لها صورة (العيون) تبقى لحالها
    const bakedM = new T.MeshStandardMaterial({ vertexColors: true, roughness: .65 });
    function bakeRig(rig) {
        const G = new T.Group(), P = [], N = [], C = [], m = new T.Matrix4(); rig.root.updateMatrixWorld(true); const inv = rig.root.matrixWorld.clone().invert();
        rig.root.traverse(o => { if (!o.isMesh || !o.visible || !o.material.color) return; m.multiplyMatrices(inv, o.matrixWorld);
            if (o.material.map || o.material.transparent) { const q = new T.Mesh(o.geometry, o.material); q.matrixAutoUpdate = false; q.matrix.copy(m); G.add(q); return; }
            let g = o.geometry.clone(); if (g.index) { const n = g.toNonIndexed(); g.dispose(); g = n; } g.applyMatrix4(m); const p = g.attributes.position.array, n = g.attributes.normal.array, c = o.material.color; for (let i = 0; i < p.length; i += 3) { P.push(p[i], p[i + 1], p[i + 2]); N.push(n[i], n[i + 1], n[i + 2]); C.push(c.r, c.g, c.b); } g.dispose(); });
        // تخفيف: الرؤوس المتقاربة (4سم، و7.5سم فوق 40 لاعب) من نفس اللون تنجمع، والمثلثات اللي تنطبق تنشال — من بعيد ما يبان
        const cell = order.length > 40 ? .075 : gfx.tier ? .04 : .05, seen = new Map(), at = i => { const k = Math.round(P[i] / cell) + ',' + Math.round(P[i + 1] / cell) + ',' + Math.round(P[i + 2] / cell) + ',' + C[i].toFixed(2) + C[i + 1].toFixed(2); let v = seen.get(k); if (v == null) seen.set(k, v = i); return v; }; let w = 0;
        for (let i = 0; i < P.length; i += 9) { const v = [at(i), at(i + 3), at(i + 6)]; if (v[0] === v[1] || v[1] === v[2] || v[0] === v[2]) continue; const q = []; for (const u of v) q.push(P[u], P[u + 1], P[u + 2]); for (let j = 0; j < 9; j++) { P[w + j] = q[j]; N[w + j] = N[i + j]; C[w + j] = C[i + j]; } w += 9; }
        P.length = N.length = C.length = w;
        const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new T.Float32BufferAttribute(N, 3)); g.setAttribute('color', new T.Float32BufferAttribute(C, 3));
        const b = new T.Mesh(g, bakedM); flat(b); G.add(b); G.userData.baked = b; return G;
    }
    function addFig(p, old) {
        // شكل البروفايل كما هو، واللي ما خصّص: شكل ثابت من اسمه بلون شعر متنوّع (p.hairC)
        const M = p.character === 'boy' ? MODELS.boy : MODELS.girl, n = hash(p.id) % 9973, make = lite => { const q = makeVrmRig(M, { n, look: p.look || { ...seededLook('n' + n + M.kind), hairC: p.hairC || 0 }, lite }); q.play(0); q.update(.3); q.sync(); return q; }, rig = make(gfx.tier < 2), g = new T.Group(); g.add(rig.root); sc.add(g);
        rig.root.traverse(o => { if (o.isMesh) o.castShadow = true; });
        if (old) { old.rig.dispose(); g.remove(rig.root); old.g.add(rig.root); sc.remove(g); if (old.bk) { old.g.remove(old.bk); old.bk.userData.baked.geometry.dispose(); old.far.dispose(); } Object.assign(old, { rig, make, bk: null, far: null }); old.L.face(p.avatar, () => portrait(p.id)); return old; }
        const L = label(p); g.add(L.s);
        const f = { id: p.id, g, rig, make, L, num: p.num, sheep: p.sheep, bk: null, active: false, ph: Math.random() * 6, hop: 0, to: null, gone: 0 }; figs.set(p.id, f); L.face(p.avatar, () => portrait(p.id)); return f;
    }
    /** اللاعب غيّر شكله بالبروفايل وهو داخل: شخصيته تنبني من جديد بمكانها وبنفس حركتها. */
    function relook(p) {
        pics.delete(p.id); const o = figs.get(p.id); if (!o) return; const a = o.rig.anim, f = addFig(p, o); f.rig.play(a == null ? 0 : a); detail(f); if (f.bk) f.bk.userData.baked.castShadow = order.length <= 20;
    }
    function dropFig(id) { const f = figs.get(id); if (!f) return; f.rig.dispose(); if (f.bk) { f.bk.userData.baked.geometry.dispose(); f.far.dispose(); } f.L.t.dispose(); f.L.s.material.dispose(); sc.remove(f.g); figs.delete(id); }
    const crowded = () => order.length > Q().full;
    /** الشخصية الكاملة للي عليه الكاميرا، والمدموجة للباقين لو العدد كبير. */
    function detail(f) { const full = f.active || !crowded(); if (!full && !f.bk) { f.far = f.make(true); f.bk = bakeRig(f.far); f.g.add(f.bk); } if (full) f.g.add(f.rig.root); else f.g.remove(f.rig.root); f.rig.root.visible = full; if (f.bk) f.bk.visible = !full; }   // المخفية تنشال من المشهد عشان ما تنحسب كل إطار

    // أماكن اللاعبين: قوس حول الساحة مفتوح من جهة الكاميرا
    const ranks = n => n > 78 ? 4 : n > 52 ? 3 : n > 26 ? 2 : 1;   // صفوف الجمهور
    function slot(i, n) { const span = Math.min(4.5, n * .34), st = span / Math.max(1, n), a = -Math.PI / 2 + (i + .5 - n / 2) * st, back = i % ranks(n) * 1.55; return { a, st, x: Math.cos(a) * (R0 + back), z: Math.sin(a) * (R0 + back), ry: Math.atan2(-Math.cos(a), -Math.sin(a)) }; }
    function layout(snap) {
        fScale = order.length > 50 ? .44 : order.length > 24 ? .56 : order.length > 14 ? .68 : .82;
        const many = order.length > 20; fm.geometry = !gfx.tier ? GEO.min || (GEO.min = flockGeo(true, true)) : many || gfx.tier < 2 ? GEO.lo : GEO.hi || (GEO.hi = flockGeo(false));   // عدد كبير: قطيع أخف، والجمهور بدون ظل
        order.forEach((id, i) => { const f = figs.get(id), s = slot(i, order.length); f.home = s; if (!f.busy) { f.g.position.set(s.x, 0, s.z); f.g.rotation.y = s.ry; } const q = order.length > 50 ? .62 : 1; f.L.size(q); detail(f); if (f.bk) f.bk.userData.baked.castShadow = !many; herd(id, snap); });
    }
    /** يرتّب أغنام لاعب قدامه، والزايد وراه. */
    function herd(id, snap) {
        const f = figs.get(id); if (!f || !f.home) return; const L = flock.filter(s => s.owner === id && !s.pot), gap = 1.12 * fScale, w = Math.max(order.length > 50 ? gap : 1.5, Math.min(4.4, f.home.st * 13.8)), cols = Math.max(1, Math.floor(w / gap)), rows = Math.max(1, Math.floor(1.75 / (gap * 1.05)));
        L.forEach((s, i) => { const c = i % cols, row = Math.floor(i / cols), n = Math.min(cols, L.length - row * cols), rr = row < rows ? 13.05 + row * gap * 1.05 : R0 + (ranks(order.length) - 1) * 1.45 + 1.5 + (row - rows) * gap * 1.1, a = f.home.a + (c - (n - 1) / 2) * gap / rr; s.to.set(Math.cos(a) * rr, 0, Math.sin(a) * rr); s.face = Math.atan2(-Math.cos(a), -Math.sin(a)) + ((s.ph * 7) % 1 - .5) * 1.5; if (snap) { s.p.copy(s.to); s.ry = s.face; } });
    }
    function syncFlock(p, from) {   // عدد أغنام اللاعب بالمشهد = رصيده
        let L = flock.filter(s => s.owner === p.id); const want = Math.min(p.sheep, Math.max(1, Math.floor(Q().herds / order.length))); while (L.length > want) { flock.splice(flock.indexOf(L.pop()), 1); }
        const f = figs.get(p.id); while (L.length < want && flock.length < FLOCK_MAX) L.push(newSheep(p.id, from || V(f.home.x * 1.25, 0, f.home.z * 1.25)));
    }
    /** اللاعبين الحاليين بترتيبهم: [{ id, num, name, sheep, look, character }] */
    function setPlayers(list, snap) {
        const ids = new Set(list.map(p => p.id)); for (const id of [...figs.keys()]) if (!ids.has(id)) { dropFig(id); for (let i = flock.length - 1; i >= 0; i--) if (flock[i].owner === id) flock.splice(i, 1); }
        order = list.map(p => p.id); list.forEach(p => { const f = figs.get(p.id) || addFig(p); if (f.num !== p.num || f.sheep !== p.sheep) { f.num = p.num; f.sheep = p.sheep; f.L.draw(p.num, p.sheep); } });
        order.forEach((id, i) => { figs.get(id).home = slot(i, order.length); }); list.forEach(p => syncFlock(p)); layout(snap);
    }
    function setSheep(p) { const f = figs.get(p.id); if (!f) return; f.sheep = p.sheep; f.L.draw(p.num, p.sheep); }

    // ---------- مؤثرات: غبار، نجوم، موجة، سبوت
    const soft = (() => { const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'), q = g.createRadialGradient(32, 32, 0, 32, 32, 32); q.addColorStop(0, 'rgba(255,255,255,.9)'); q.addColorStop(.5, 'rgba(255,255,255,.4)'); q.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = q; g.fillRect(0, 0, 64, 64); return new T.CanvasTexture(c); })();
    const starT = (() => { const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'); g.translate(32, 32); g.beginPath(); for (let i = 0; i < 10; i++) { const a = i * Math.PI / 5 - Math.PI / 2, q = i % 2 ? 12 : 29; g.lineTo(Math.cos(a) * q, Math.sin(a) * q); } g.closePath(); g.fillStyle = '#ffd43b'; g.fill(); g.lineWidth = 4; g.strokeStyle = '#8a5200'; g.stroke(); const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; return t; })();
    const parts = Array.from({ length: 90 }, () => { const s = new T.Sprite(new T.SpriteMaterial({ map: soft, transparent: true, depthWrite: false })); s.visible = false; sc.add(s); return { s, t: 9, d: 1, v: V(), a: 1, b: 1, g: 0, o: 1 }; }); let pi = 0;
    function part(p, v, d, a, b, color, map = soft, grav = 0, o = .7) { const q = parts[pi++ % Q().parts]; Object.assign(q, { t: 0, d, a, b, g: grav, o }); q.v.copy(v); q.s.position.copy(p); q.s.material.map = map; q.s.material.color.set(color); q.s.visible = true; }
    function dust(p, n, s = .5) { for (let i = 0; i < n; i++) part(V(p.x + (Math.random() - .5) * .8, .15, p.z + (Math.random() - .5) * .8), V((Math.random() - .5) * 1.5, .5 + Math.random() * .7, (Math.random() - .5) * 1.5), .7 + Math.random() * .5, s, s * 3.2, '#e6c190'); }
    const ringM = new T.Mesh(new T.RingGeometry(.82, 1, 48), new T.MeshBasicMaterial({ color: '#fff3d6', transparent: true, depthWrite: false, side: T.DoubleSide })); ringM.rotation.x = -Math.PI / 2; ringM.position.y = .06; ringM.visible = false; sc.add(ringM); let ringT = 9;
    const dizzy = Array.from({ length: 5 }, () => { const s = new T.Sprite(new T.SpriteMaterial({ map: starT, transparent: true, depthWrite: false })); s.scale.setScalar(.42); s.visible = false; sc.add(s); return s; }); let dizzyOn = null;
    const beam = new T.Group(); { const c = new T.Mesh(new T.CylinderGeometry(.5, 1.5, 12, 32, 1, true), new T.MeshBasicMaterial({ color: '#ffe9a8', transparent: true, opacity: .22, depthWrite: false, side: T.DoubleSide, blending: T.AdditiveBlending })); c.position.y = 6; const d = new T.Mesh(new T.RingGeometry(1.0, 1.32, 40), new T.MeshBasicMaterial({ color: '#ffd45e', transparent: true, opacity: .95, depthWrite: false })); d.rotation.x = -Math.PI / 2; d.position.y = .05; beam.add(c, d); } beam.visible = false; sc.add(beam); const glow = v => { beam.children[0].material.opacity = v; };

    // ---------- الكاميرا: كل لقطة دالة (الوقت ← مكان ونظرة وزاوية)
    const CS = { p: V(0, 9, 24), l: V(0, 1, 0), f: 40, roll: 0 }, cur = { p: V(0, 9, 24), l: V(0, 1, 0), f: 40, roll: 0 }; let shot = null, shotT = 0, cut = true, rate = 5, TS = 1, shake = 0;
    const tall = () => cam.aspect < 1;
    function go(fn, sec, { cut: c = false, k = 5 } = {}) { if (shot && shot.res) { const q = shot.res; shot.res = null; q(); } return new Promise(res => { shot = { fn, sec: sec || 0, res: sec ? res : null }; shotT = 0; cut = c; rate = k; if (!sec) res(); }); }
    let side = 0;   // باللوبي: الساحة تنزاح يسار عشان لوحة الدخول يمين
    const wide = t => { const a = Math.sin(t * .09) * .3; CS.p.set(Math.sin(a) * 26 + side, tall() ? 19 : 10.8, Math.cos(a) * (tall() ? 38 : 24.5)); CS.l.set(side, .8, tall() ? 0 : -3.5); CS.f = tall() ? 58 : 46; CS.roll = 0; };
    function lobby() { solo(); TS = 1; dizzyOn = null; beam.visible = false; release(); side = tall() ? 0 : 7.5; placeRams(3.4); go(wide, 0, { k: 1.6 }); }
    /** باللقطة القريبة والعدد كبير: صاحب الدور لحاله، عشان ما تغطيه الصفوف. solo() ترجّع الكل. */
    function solo(id) { const on = id != null && order.length > 26; for (const f of figs.values()) f.g.visible = !on || f.id === id; }
    function board() { solo(); side = 0; beam.visible = false; go(wide, 0, { k: 2.2 }); }

    // ---------- القرعة: نور يتنقّل بين اللاعبين ويوقف على صاحب الدور
    async function draw(ids, id) {
        solo(); glow(.24);
        side = 0;
        rams.a.g.visible = rams.b.g.visible = false; go(t => { wide(t); CS.p.multiplyScalar(.9); }, 0, { k: 3 }); const n = Math.min(12, 6 + ids.length), seq = []; let last = null;
        for (let i = 0; i < n - 1; i++) { const L = ids.filter(x => x !== last && (i < n - 2 || x !== id)); last = L.length ? L[Math.floor(Math.random() * L.length)] : id; seq.push(last); } seq.push(id);
        for (let i = 0; i < n; i++) { const f = figs.get(seq[i]); if (!f) continue; beam.visible = true; beam.position.set(f.g.position.x, 0, f.g.position.z); f.hop = 1; emit('hop', i / n, seq[i]); await wait(.05 + Math.pow(i / n, 3) * .26); }
        await focus(id);
    }
    /** لقطة قريبة على لاعب وأغنامه، وصورته ورقمه فوق راسه باينين تحت لوحة السؤال. */
    async function focus(id) { const f = figs.get(id); if (!f) return; solo(id); glow(.07); setActive([id]); f.rig.play(3); f.rig.mood('smile'); beam.visible = true; beam.position.set(f.g.position.x, 0, f.g.position.z);
        const d = V(-f.home.x, 0, -f.home.z).normalize(), s = V(d.z, 0, -d.x); await go(t => { const D = (tall() ? 11.5 : 10.2) - Math.min(1, t / 8) * .8; CS.p.copy(f.g.position).addScaledVector(d, D).addScaledVector(s, 1.1 + Math.sin(t * .3) * .3); CS.p.y = 3.3; CS.l.copy(f.g.position).addScaledVector(d, 1.2); CS.l.y = tall() ? 3.1 : 3.4; CS.f = tall() ? 52 : 42; CS.roll = 0; }, .45, { k: 7 }); }
    function setActive(ids) { for (const f of figs.values()) { const on = ids.includes(f.id); if (f.active !== on) { f.active = on; if (!on) { f.rig.play(0); f.rig.mood('smile'); } } detail(f); } }
    let timers = []; const wait = s => new Promise(f => timers.push({ t: s, f }));   // انتظار بوقت المشهد الحقيقي

    // ---------- المبارزة
    let D = null;
    function release() { if (!D) return; for (const id of [D.a, D.b]) { const f = figs.get(id); if (!f) continue; f.busy = false; f.to = f.look = null; f.g.position.set(f.home.x, 0, f.home.z); f.g.rotation.y = f.home.ry; } flock.forEach(s => s.pot = false); D = null; setActive([]); order.forEach(id => herd(id)); }
    function betSpot(i, n, side) { const cols = Math.max(2, Math.ceil(Math.sqrt(n * 1.6))), c = i % cols, row = Math.floor(i / cols), g = 1.15 * Math.max(.7, fScale); return V(side * (.75 + c * g), 0, -6.6 - row * g); }
    async function duelIntro(a, b, bet) {
        solo(); beam.visible = false; release(); D = { a, b, bet }; setActive([a, b]); placeRams(10.2);
        for (const [id, k] of [[a, 1], [b, -1]]) { const f = figs.get(id); f.busy = true; f.g.position.set(k * 7.2, 0, -4.2); f.to = V(k * 5, 0, -4.2); f.g.rotation.y = -k * Math.PI / 2; f.look = -k * .3; f.rig.play(1); f.rig.mood('focus');
            const pot = Math.min(bet, POT), L = flock.filter(s => s.owner === id); while (L.length < pot && flock.length < FLOCK_MAX) L.push(newSheep(id, f.g.position));
            L.slice(0, pot).forEach((s, i) => { s.pot = true; s.p.set(k * (8 + (i % 5) * .9), 0, -6.6 - Math.floor(i / 5) * .9); s.to.copy(betSpot(i, pot, k)); s.face = null; }); herd(id); }
        for (const m of [rams.a, rams.b]) { m.set('walk'); m.speed = 2.6; m.to = Math.sign(m.g.position.x) * START; }
        emit('walk'); await go(t => { CS.p.set(Math.sin(t * .2) * 3, 5.2 - t * .5, tall() ? 29 : 16.5 - t * .6); CS.l.set(0, 1.2, -2.6); CS.f = tall() ? 66 : 48; CS.roll = 0; }, 1.25, { cut: true });
        for (const s of ['a', 'b']) { const m = rams[s], k = s === 'a' ? 1 : -1; m.g.position.x = k * START; m.to = null; m.set('paw'); }
        emit('bleat', .5, 'a'); standoff();
    }
    function standoff() { go(t => { const a = Math.sin(t * .22) * .24; CS.p.set(Math.sin(a) * 15, 3.6, Math.cos(a) * (tall() ? 29 : 14.4)); CS.l.set(0, tall() ? -.5 : .85, -1.6); CS.f = tall() ? 66 : 47; CS.roll = 0; }, 0, { cut: true, k: 3 }); }
    /** اللاعب كتب «نطح»: كبشه يتحمّس. */
    function snort(side) { const m = rams[side]; if (!m) return; const p = front(m, 1.5); for (let i = 0; i < 6; i++) part(V(p.x, 1.55, p.z + (i % 2 ? .12 : -.12)), fwd(m).multiplyScalar(1.6 + Math.random()).setY(-.3 + Math.random() * .3), .6, .14, .7, '#ffffff', soft, 0, .75); dust(m.g.position, 6, .5); m.pop = 1; emit('snort', side === 'a' ? .5 : -.5); }

    /** النطحة: ركض ← تلاحم (onLock عنده تنعرض القوة) ← الخاسر يطير. push = مدة التلاحم. */
    async function clash(winSide, push, onLock) {
        const W = rams[winSide], Lz = rams[winSide === 'a' ? 'b' : 'a'], both = [rams.a, rams.b], kW = Math.sign(W.g.position.x);
        for (const m of both) { m.set('walk'); m.speed = -1.4; m.back = true; }
        await go(t => { CS.p.set(0, 1.5, tall() ? 27 : 12.5); CS.l.set(0, tall() ? 0 : 1.5, -1); CS.f = tall() ? 68 : 52; CS.roll = 0; }, .35, { cut: true });
        for (const m of both) { m.back = false; m.set('charge'); m.speed = 3; m.rush = true; } emit('charge');
        const met = () => Math.abs(rams.a.g.position.x) <= MEET + .02;
        go(t => { const z = tall() ? 26 : 12.5; CS.p.set(0, 1.35, z - ease(cl(t / 1.0)) * 4); CS.l.set(0, 1.45, 0); CS.f = tall() ? 60 : 50; CS.roll = Math.sin(t * 20) * .006; }, 0, { k: 9 });
        while (!(Math.abs(rams.a.g.position.x) < 4.1)) await wait(.01);
        TS = .5; go(t => { CS.p.set(kW * -.6 + t * .3, 1.5, tall() ? 13 : 6.4 - t * .5); CS.l.set(0, 1.5, 0); CS.f = tall() ? 62 : 42; CS.roll = .03; }, 0, { cut: true, k: 9 }); emit('slow');
        while (!met()) await wait(.005);
        // التلاحم
        for (const m of both) { m.rush = false; m.set('lock'); } const c = V(0, 1.62, 0); shake = .55; ringM.position.x = 0; ringM.visible = true; ringT = 0; emit('impact');
        for (let i = 0; i < (gfx.tier < 2 ? 6 : 12); i++) { const a = i / 12 * 6.28; part(c, V(Math.cos(a) * 5, Math.sin(a) * 4 + 1, 1.5), .55, .5, .2, '#ffffff', starT, -7, 1); } dust(V(0, 0, 0), gfx.tier < 2 ? 6 : 16, .9);
        TS = .12; await wait(.16); TS = 1; if (onLock) onLock(push);
        D.push = { t: 0, dur: push, k: kW }; go(t => { CS.p.set(Math.sin(t * 1.1) * 1.6, 1.75 + t * .12, (tall() ? 12.5 : 6.2) - t * .25); CS.l.set(rams.a.g.position.x * .5 + rams.b.g.position.x * .5, 1.5, 0); CS.f = tall() ? 62 : 44; CS.roll = Math.sin(t * 3) * .04; }, 0, { k: 8 });
        await wait(push); D.push = null;
        // الضربة القاضية
        shake = .7; ringM.position.x = Lz.g.position.x; ringM.visible = true; ringT = 0; emit('blow'); dust(Lz.g.position, 12, .8); W.set('charge'); W.speed = 1; Lz.side = kW; Lz.set('fly'); Lz.air = { t: 0, x: Lz.g.position.x, z: 0, dx: -kW * 5.4, dz: 1.4 };
        TS = .45; go(t => { const x = Lz.g.position.x; CS.p.set(x * .55 + kW * 1.5, 2.1, tall() ? 15 : 10.2); CS.l.set(x * .7, 1.5, .4); CS.f = tall() ? 60 : 46; CS.roll = -kW * .05; }, 0, { cut: true, k: 7 });
        await wait(.35); TS = 1; W.set('idle'); while (Lz.air) await wait(.02); emit('fall', -kW * .5); shake = .3; dizzyOn = Lz;
        const fw = figs.get(winSide === 'a' ? D.a : D.b), fl = figs.get(winSide === 'a' ? D.b : D.a); fw.rig.play(6); fw.rig.mood('laugh'); fl.rig.mood('sad'); emit('cheer'); for (const f of figs.values()) if (!f.active) f.hop = .4 + Math.random();
        await wait(.35);
        W.set('win'); emit('bleat', kW * .4, winSide); const wx = W.g.position.x; go(t => { CS.p.set(wx - kW * (3.4 - t * .1), 1.5, tall() ? 9.5 : 6.4); CS.l.set(wx + kW * 1.5, 1.8, -.7); CS.f = tall() ? 60 : 46; CS.roll = 0; }, 0, { cut: true, k: 4 }); await wait(.8);
    }
    /** الأغنام المساوَم عليها تركض للفايز. */
    async function payout(winId, loseId) {
        const f = figs.get(winId), k = winId === D.a ? 1 : -1; let i = 0; const P = flock.filter(s => s.pot), n = P.length; f.rig.play('win');
        P.forEach(s => { s.owner = winId; s.delay = i * .025; const a = (i / Math.max(1, n)) * Math.PI * 1.5 + 2.3, q = 1.9 + Math.floor(i / 12) * 1.1 + (i % 2) * .5; s.to.set(k * 7.6 + Math.cos(a) * q, 0, -1.7 + Math.sin(a) * q * .85); s.face = Math.atan2(k * 9.9 - s.to.x, -1.9 - s.to.z); i++; });
        const wr = rams[k > 0 ? 'a' : 'b']; wr.set('idle'); wr.g.position.set(k * 5.1, 0, 1.9); wr.g.rotation.y = -k * .5; f.to = V(k * 7.6, 0, -1.7); f.g.position.copy(f.to); f.g.rotation.y = -k * .12; void loseId;
        await go(t => { const e = easeOut(cl(t / 1)); CS.p.set(k * (tall() ? 6.4 : 6.2), 3.6 - e * .5, (tall() ? 14.5 : 11.2) - e * 1.7); CS.l.set(k * (tall() ? 6.4 : 6.2), tall() ? -.2 : 1.35, -1.6); CS.f = tall() ? 56 : 42; CS.roll = 0; }, .9, { cut: true });
    }
    /** نهاية المبارزة: كل واحد يرجع مكانه، واللي خلصت أغنامه يختفي. */
    function endDuel(list) { dizzyOn = null; release(); rams.a.g.visible = rams.b.g.visible = false; setPlayers(list, true); board(); cut = true; }
    function champion(id) { solo(); release(); rams.a.g.visible = rams.b.g.visible = false; const f = figs.get(id); if (!f) return; setActive([id]); f.busy = true; f.g.position.set(0, 0, 0); f.g.rotation.y = 0; f.rig.play('win'); f.rig.mood('laugh'); f.L.s.visible = false;
        const L = flock.filter(s => s.owner === id); L.forEach((s, i) => { const ring = Math.floor((Math.sqrt(1 + i / 2.4) - 1) * 1.55), a = i * 2.39996, q = 2.7 + ring * .55 + (i % 3) * .3; s.to.set(Math.cos(a) * q, 0, Math.sin(a) * q - .3); s.face = null; });
        go(t => { const a = Math.sin(t * .25) * .7; CS.p.set(Math.sin(a) * 11.5, 3.3, Math.cos(a) * (tall() ? 14 : 11.5)); CS.l.set(0, tall() ? .8 : .1, 0); CS.f = tall() ? 56 : 44; CS.roll = 0; }, 0, { cut: true, k: 4 }); }
    function clearChampion() { for (const f of figs.values()) { f.busy = false; f.L.s.visible = true; } setActive([]); }

    // ---------- صورة الشخصية للبطاقات
    const PC = new T.PerspectiveCamera(22, 1, .1, 50), pics = new Map(), studio = new T.Scene(); studio.background = new T.Color('#e8c48f'); studio.add(new T.HemisphereLight('#fff4e0', '#8a5a34', 1.6)); { const k = new T.DirectionalLight('#fff', 2); k.position.set(2, 3, 5); studio.add(k); }
    /** p: لاعب ما دخل الساحة للحين (ينتظر النطحة الجاية): شخصيته تنبني للصورة بس وتنشال. */
    function portrait(id, p) {
        if (pics.has(id)) return pics.get(id); const f = figs.get(id); if (!f) { if (!p) return null; addFig(p); const u = portrait(id); dropFig(id); return u; } const R = f.rig.root, vis = R.visible, home = R.parent, sz = new T.Vector2(); r.getSize(sz); const pr = r.getPixelRatio(), S = 192;
        try { R.visible = true; studio.add(R); R.updateMatrixWorld(true); const h = V(); (f.rig.bones.Head || R).getWorldPosition(h); PC.position.set(h.x, h.y + .35, h.z + 5.2); PC.lookAt(h.x, h.y + .32, h.z); r.setViewport(0, 0, S / pr, S / pr); r.setScissor(0, 0, S / pr, S / pr); r.setScissorTest(true); r.render(studio, PC);
            const c = document.createElement('canvas'); c.width = c.height = S; c.getContext('2d').drawImage(r.domElement, 0, r.domElement.height - S, S, S, 0, 0, S, S); const u = c.toDataURL('image/jpeg', .85); pics.set(id, u); return u; } catch (e) { return null; }
        finally { r.setScissorTest(false); r.setViewport(0, 0, sz.x, sz.y); if (home) home.add(R); else studio.remove(R); R.visible = vis; }
    }
    const _q = V(); function headScreen(id) { const f = figs.get(id); if (!f) return null; _q.copy(f.g.position); _q.y = 3.0; _q.project(cam); if (_q.z > 1) return null; const b = r.domElement.getBoundingClientRect(); return { x: (_q.x + 1) / 2 * b.width + b.left, y: (1 - _q.y) / 2 * b.height + b.top }; }

    // ---------- الحلقة
    /** خامة خفيفة بدل الأصلية بـ«ضعيفة جداً» (والأصلية ترجع لو ارتفعت الدرجة). */
    function flat(o) {
        const hq = o.userData.hq || (o.userData.hq = o.material); if (!hq.isMeshStandardMaterial) return;
        o.material = !Q().flat ? hq : hq.userData.lo || (hq.userData.lo = new T.MeshLambertMaterial({ color: hq.color, map: hq.map, vertexColors: hq.vertexColors, side: hq.side, transparent: hq.transparent, depthWrite: hq.depthWrite, polygonOffset: hq.polygonOffset, polygonOffsetFactor: hq.polygonOffsetFactor, polygonOffsetUnits: hq.polygonOffsetUnits, fog: hq.fog }));
    }
    /** يطبّق درجة الرسومات الحالية على المشهد (أول مرة، ومع كل تغيير من المذيع أو من المراقب). */
    function apply() {
        const q = Q(), sun = world.sun, type = gfx.tier > 2 ? T.PCFSoftShadowMap : T.PCFShadowMap; sun.castShadow = !!q.sh; world.rim.visible = !q.flat; world.wind = gfx.tier > 1;
        if (sun.shadow.map && sun.shadow.mapSize.x !== q.sh) { sun.shadow.map.dispose(); sun.shadow.map = null; } if (q.sh) sun.shadow.mapSize.setScalar(q.sh);
        if (r.shadowMap.type !== type) { r.shadowMap.type = type; sc.traverse(o => { if (o.isMesh) o.material.needsUpdate = true; }); }
        statics.forEach(o => { if (o.isMesh) flat(o); }); flat(fm); for (const f of figs.values()) if (f.bk) flat(f.bk.userData.baked);
        fit(); if (order.length && !D && ![...figs.values()].some(f => f.busy)) layout();   // وسط المبارزة: الشخصيات والقطيع يتغيّرون بعدها
    }
    const fit = () => { const w = el.clientWidth || 1, h = el.clientHeight || 1, q = Q(); r.setPixelRatio(Math.max(200 / Math.min(w, h), gfx.scale() * Math.min(q.pr, Math.max(1, devicePixelRatio || 1), Math.sqrt(q.max / (w * h))))); r.setSize(w, h, false); cam.aspect = w / h; cam.updateProjectionMatrix(); }; apply(); new ResizeObserver(fit).observe(el);   // المقاس من أول مرة: صور اللاعبين تنرسم على نفس اللوحة
    const M4 = new T.Matrix4(), QT = new T.Quaternion(), EU = new T.Euler(), SC = V(), tint = new T.Color(); let raf = 0, last = 0, TT = 0, fr = 0, frozen = false, hidden = false;
    function hide(on) { hidden = on; }   // شاشة اللوبي مغطية المشهد: بدون رسم
    function pause(on) { frozen = on; }   // المشهد يتجمّد على آخر لقطة
    function moveRam(m, dt) {
        const k = Math.sign(m.g.position.x) || 1;
        if (m.back) m.g.position.x += k * 1.5 * dt; else if (m.to != null) { const d = m.to - m.g.position.x; m.g.position.x += Math.sign(d) * Math.min(Math.abs(d), m.speed * dt); if (Math.abs(d) < .02) { m.to = null; m.set('paw'); } }
        if (m.rush) { m.speed = Math.min(14, m.speed + dt * 17); m.g.position.x = k * Math.max(MEET, Math.abs(m.g.position.x) - m.speed * dt); }
        if (m.air) { const A = m.air; A.t += dt; const u = Math.min(1, A.t / .8); m.g.position.set(A.x + A.dx * easeOut(u), Math.sin(u * Math.PI) * 1.9, A.z + A.dz * u); if (u > .82) m.set('down'); if (u >= 1) { m.air = null; m.g.position.y = 0; dust(m.g.position, 14, .9); } }
        if (m.pop > 0) { m.pop = Math.max(0, m.pop - dt * 3); m.g.position.y = Math.sin(m.pop * Math.PI) * .35; }
        m.update(m.back ? dt * .8 : dt);
    }
    function tick(now) {
        raf = requestAnimationFrame(tick); if (hidden) { last = now; return; } if (frozen) { last = now; r.render(sc, cam); return; } if (Q().fps && now - last < 31) return; gfx.frame((now - last) / 1000); const raw = Math.min(.06, (now - last) / 1000 || .016), dt = raw * TS; last = now; TT += dt; fr++;
        for (const q of [...timers]) { q.t -= raw; if (q.t <= 0) { timers.splice(timers.indexOf(q), 1); q.f(); } }
        world.update(dt, TT);
        if (D && D.push) { const P = D.push; P.t += raw; const s = Math.sin(P.t * 7) * .22 + Math.sin(P.t * 3.1) * .2 - P.k * .5 * Math.pow(cl(P.t / P.dur), 3); rams.a.g.position.x = MEET + s; rams.b.g.position.x = -MEET + s; if (fr % 7 === 0) { dust(rams.a.g.position, 1, .4); dust(rams.b.g.position, 1, .4); } shake = Math.max(shake, .035); }
        if (rams.a.g.visible) { moveRam(rams.a, dt); moveRam(rams.b, dt); }
        // اللاعبين
        let i = 0; for (const f of figs.values()) { i++;
            if (f.to) { const d = _q.subVectors(f.to, f.g.position), L = d.length(); if (L < .05) { f.to = null; if (f.rig.anim === 1) f.rig.play(0); if (f.look != null) f.g.rotation.y = f.look; } else f.g.position.addScaledVector(d, Math.min(1, 1.9 * dt / L)); }
            if (f.hop > 0) f.hop = Math.max(0, f.hop - dt * 1.4); const y = f.active ? 0 : Math.abs(Math.sin(f.hop * 7)) * .32 * Math.min(1, f.hop * 2); f.g.position.y = y;
            if (f.rig.root.visible) { if (f.active || (i + fr) % 2 === 0) { f.rig.update(f.active ? dt : dt * 2); f.rig.sync(); } } else if (f.bk) f.bk.rotation.z = Math.sin(TT * 1.6 + f.ph) * .025; }
        // القطيع
        fm.count = flock.length; const px = Math.max(.7, fScale);
        flock.forEach((s, j) => { if (s.delay > 0) { s.delay -= dt; } else { const dx = s.to.x - s.p.x, dz = s.to.z - s.p.z, L = Math.hypot(dx, dz); if (L > .06) { const v = Math.min(5.4, 1.4 + L * 1.6), st = Math.min(L, v * dt); s.p.x += dx / L * st; s.p.z += dz / L * st; s.sp = v; const a = Math.atan2(dx, dz); s.ry += Math.atan2(Math.sin(a - s.ry), Math.cos(a - s.ry)) * (1 - Math.exp(-dt * 12)); s.ph += dt * 13; } else { s.sp = 0; if (s.face != null) s.ry += Math.atan2(Math.sin(s.face - s.ry), Math.cos(s.face - s.ry)) * (1 - Math.exp(-dt * 5)); s.ph += dt; } }
            const mv = s.sp > 0, y = mv ? Math.abs(Math.sin(s.ph)) * .22 : 0, gz = !mv && Math.sin(s.ph * .5 + j) > .35 ? .12 : 0; s.k += (gz - s.k) * Math.min(1, dt * 3);
            EU.set(mv ? Math.sin(s.ph) * .12 : s.k, s.ry, 0, 'YXZ'); QT.setFromEuler(EU); const q = (s.pot ? px : fScale) * s.v, br = 1 + Math.sin(TT * 2.4 + j) * .012; SC.set(q, q * br, q); M4.compose(_q.set(s.p.x, y, s.p.z), QT, SC); fm.setMatrixAt(j, M4); fm.setColorAt(j, tint.set(TINT[j % 4])); });
        fm.instanceMatrix.needsUpdate = true; if (fm.instanceColor) fm.instanceColor.needsUpdate = true;
        // المؤثرات
        for (const q of parts) if (q.s.visible) { q.t += dt; const k = q.t / q.d; if (k >= 1) { q.s.visible = false; continue; } q.v.y += q.g * dt; q.s.position.addScaledVector(q.v, dt); q.s.scale.setScalar(q.a + (q.b - q.a) * easeOut(k)); q.s.material.opacity = q.o * (1 - k * k); }
        if (ringM.visible) { ringT += raw; const k = ringT / .7; if (k >= 1) ringM.visible = false; ringM.scale.setScalar(1 + easeOut(cl(k)) * 6); ringM.material.opacity = .8 * (1 - cl(k)); }
        dizzy.forEach((s, j) => { s.visible = !!dizzyOn; if (dizzyOn) { const h = dizzyOn.head.getWorldPosition(_q), a = TT * 3.4 + j * 1.256; s.position.set(h.x + Math.cos(a) * .85, h.y + .75 + Math.sin(a * 2) * .08, h.z + Math.sin(a) * .5); } });
        if (beam.visible) { beam.rotation.y += dt; beam.children[1].scale.setScalar(1 + Math.sin(TT * 5) * .06); }
        // الكاميرا
        if (shot) { shotT += raw; shot.fn(shotT); if (shot.sec && shotT >= shot.sec && shot.res) { const q = shot.res; shot.res = null; q(); } }
        const k = cut ? 1 : 1 - Math.exp(-raw * rate); cut = false; cur.p.lerp(CS.p, k); cur.l.lerp(CS.l, k); cur.f += (CS.f - cur.f) * k; cur.roll += (CS.roll - cur.roll) * k;
        cam.position.copy(cur.p); if (shake > 0) { cam.position.x += (Math.random() - .5) * shake; cam.position.y += (Math.random() - .5) * shake; shake = Math.max(0, shake - raw * 1.3); } cam.lookAt(cur.l); cam.rotateZ(cur.roll); if (Math.abs(cam.fov - cur.f) > .01) { cam.fov = cur.f; cam.updateProjectionMatrix(); }
        r.render(sc, cam);
    }
    lobby(); raf = requestAnimationFrame(tick);
    document.addEventListener('visibilitychange', () => { cancelAnimationFrame(raf); if (!document.hidden) { last = performance.now(); raf = requestAnimationFrame(tick); } });
    return { gfx, pause, hide, setPlayers, relook, setSheep, lobby, board, draw, focus, duelIntro, standoff, snort, clash, payout, endDuel, champion, clearChampion, portrait, headScreen, wait, info: r.info };
}
