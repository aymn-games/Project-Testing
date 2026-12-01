/**
 * CHAOS CONTROL — العرض ثلاثي الأبعاد (Three.js 0.160 — نفس نسخة باقي ألعاب المنصة).
 *
 * هذا الملف "عرض" فقط: يرسم الخريطة من نفس بيانات cc-physics.js، ويحرّك الشخصية حسب حالة
 * الفيزياء، ويرسم مؤثرات الأحداث. ما يقرر أي شي باللعبة.
 *
 * الشخصية: شخصيات الأنمي المشتركة بالمنصة (VRM — docs/CHARACTERS.md) مع حركات جري/قفز/سقوط/ضربة
 * مكتوبة بالكود بأدوات POSE_KIT. لو فشل تحميل VRM: شخصية حفلة الميلاد المبنية بالكود (نفس الهيكل).
 *
 * createScene(container, sim, opts) ← { frame(dt, view), command(cmd), strike(e), burst(...), shake(a),
 *   setQuality(q), setCharacter(kind), setAccent(hex), setCamera({distance, sensitivity}), dispose() }
 */
import * as THREE from 'three';
import { loadModels, makeVrmRig } from '../../js/agp-vrm-characters.js';
import { POSE_KIT, makeRig } from '../birthday-party/rig3d.js';

const T = THREE, TAU = Math.PI * 2;
const { newPose, euler, arm, leg, relaxedArms, standLegs, bend, HIPS_Y, BONES } = POSE_KIT;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const wave = (t, f = 1, ph = 0) => Math.sin(t * TAU * f + ph);

// ===================================================================== أنسجة (CanvasTexture)
function canvasTex(w, h, draw, repeat) {
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const g = c.getContext('2d'); draw(g, w, h);
    const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 4;
    if (repeat) { t.wrapS = t.wrapT = T.RepeatWrapping; }
    return t;
}
function noise(g, w, h, a) { for (let i = 0; i < w * h / 40; i++) { g.fillStyle = `rgba(${Math.random() < .5 ? '0,0,0' : '255,255,255'},${Math.random() * a})`; g.fillRect(Math.random() * w, Math.random() * h, 2, 2); } }
function tileTex(base, line, accent) {
    return canvasTex(256, 256, (g, w) => {
        g.fillStyle = base; g.fillRect(0, 0, w, w); noise(g, w, w, .05);
        g.strokeStyle = line; g.lineWidth = 4;
        for (let i = 0; i <= 2; i++) { g.beginPath(); g.moveTo(i * 128, 0); g.lineTo(i * 128, w); g.stroke(); g.beginPath(); g.moveTo(0, i * 128); g.lineTo(w, i * 128); g.stroke(); }
        if (accent) { g.fillStyle = accent; for (const [x, y] of [[64, 64], [192, 192]]) { g.beginPath(); g.arc(x, y, 7, 0, TAU); g.fill(); } }
    }, true);
}
const TEX = {};
function textures() {
    if (TEX.ready) return TEX;
    TEX.ready = true;
    TEX.floor = tileTex('#3b4258', '#2a2f40', '#59627f');
    TEX.start = tileTex('#2f5a4a', '#24443a', '#4ade80');
    TEX.final = tileTex('#4d3a64', '#38294a', '#e879f9');
    TEX.safe = tileTex('#4a3b33', '#2f2520', '#f97316');
    TEX.ice = canvasTex(256, 256, (g, w) => {
        const gr = g.createLinearGradient(0, 0, w, w); gr.addColorStop(0, '#bfe9ff'); gr.addColorStop(1, '#8fd3f7'); g.fillStyle = gr; g.fillRect(0, 0, w, w);
        g.strokeStyle = 'rgba(255,255,255,.55)'; g.lineWidth = 2;
        for (let i = 0; i < 14; i++) { g.beginPath(); let x = Math.random() * w, y = Math.random() * w; g.moveTo(x, y); for (let k = 0; k < 4; k++) { x += (Math.random() - .5) * 60; y += (Math.random() - .5) * 60; g.lineTo(x, y); } g.stroke(); }
    }, true);
    TEX.hazard = canvasTex(128, 128, (g, w) => { g.fillStyle = '#111318'; g.fillRect(0, 0, w, w); g.fillStyle = '#facc15'; for (let i = -2; i < 4; i++) { g.beginPath(); g.moveTo(i * 48, 0); g.lineTo(i * 48 + 24, 0); g.lineTo(i * 48 + 24 + w, w); g.lineTo(i * 48 + w, w); g.fill(); } }, true);
    TEX.conveyor = canvasTex(128, 128, (g, w) => {
        g.fillStyle = '#23262f'; g.fillRect(0, 0, w, w); g.fillStyle = '#3a3f4d'; for (let i = 0; i < 8; i++) g.fillRect(0, i * 16, w, 6);
        g.fillStyle = '#facc15'; g.beginPath(); g.moveTo(w / 2, 20); g.lineTo(w / 2 + 26, 54); g.lineTo(w / 2 - 26, 54); g.fill();
    }, true);
    TEX.metal = canvasTex(256, 256, (g, w) => {
        g.fillStyle = '#5b6478'; g.fillRect(0, 0, w, w); noise(g, w, w, .08);
        g.strokeStyle = '#41495a'; g.lineWidth = 6; g.strokeRect(6, 6, w - 12, w - 12);
        g.fillStyle = '#8b94a8'; for (const [x, y] of [[20, 20], [w - 20, 20], [20, w - 20], [w - 20, w - 20]]) { g.beginPath(); g.arc(x, y, 6, 0, TAU); g.fill(); }
    }, true);
    TEX.grate = canvasTex(128, 128, (g, w) => { g.fillStyle = '#2b2f3a'; g.fillRect(0, 0, w, w); g.strokeStyle = '#6b7385'; g.lineWidth = 5; for (let i = 0; i <= 8; i++) { g.beginPath(); g.moveTo(i * 16, 0); g.lineTo(i * 16, w); g.stroke(); } }, true);
    TEX.basalt = canvasTex(256, 256, (g, w) => { g.fillStyle = '#2a2324'; g.fillRect(0, 0, w, w); noise(g, w, w, .12); g.strokeStyle = 'rgba(255,120,40,.5)'; g.lineWidth = 2; for (let i = 0; i < 8; i++) { g.beginPath(); g.moveTo(Math.random() * w, Math.random() * w); g.lineTo(Math.random() * w, Math.random() * w); g.stroke(); } }, true);
    TEX.lava = canvasTex(256, 256, (g, w) => {
        g.fillStyle = '#7a1405'; g.fillRect(0, 0, w, w);
        for (let i = 0; i < 70; i++) { const r = 8 + Math.random() * 30, x = Math.random() * w, y = Math.random() * w, gr = g.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, 'rgba(255,210,80,.95)'); gr.addColorStop(.5, 'rgba(255,90,20,.6)'); gr.addColorStop(1, 'rgba(120,20,5,0)'); g.fillStyle = gr; g.fillRect(x - r, y - r, r * 2, r * 2); }
    }, true);
    TEX.arrow = canvasTex(128, 128, (g, w) => { g.clearRect(0, 0, w, w); g.strokeStyle = '#ffffff'; g.lineWidth = 16; g.lineCap = 'round'; g.lineJoin = 'round'; for (const y of [40, 80]) { g.beginPath(); g.moveTo(28, y + 18); g.lineTo(64, y - 14); g.lineTo(100, y + 18); g.stroke(); } });
    TEX.ring = canvasTex(256, 256, (g, w) => { g.strokeStyle = '#fff'; g.lineWidth = 14; g.beginPath(); g.arc(w / 2, w / 2, w / 2 - 12, 0, TAU); g.stroke(); g.lineWidth = 5; g.beginPath(); g.arc(w / 2, w / 2, w / 2 - 40, 0, TAU); g.stroke(); g.globalAlpha = .18; g.fillStyle = '#fff'; g.beginPath(); g.arc(w / 2, w / 2, w / 2 - 12, 0, TAU); g.fill(); });
    TEX.dot = canvasTex(64, 64, (g, w) => { const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(.35, 'rgba(255,255,255,.7)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, w, w); });
    TEX.crate = canvasTex(128, 128, (g, w) => { g.fillStyle = '#b45309'; g.fillRect(0, 0, w, w); g.strokeStyle = '#78350f'; g.lineWidth = 10; g.strokeRect(5, 5, w - 10, w - 10); g.beginPath(); g.moveTo(5, 5); g.lineTo(w - 5, w - 5); g.moveTo(w - 5, 5); g.lineTo(5, w - 5); g.stroke(); g.fillStyle = '#fde047'; g.font = '900 64px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('!', w / 2, w / 2 + 4); });
    return TEX;
}
function texFor(base, sx, sy) { const t = base.clone(); t.needsUpdate = true; t.repeat.set(sx, sy); return t; }

/** لوحة نص (عربي/إنجليزي) كـ Sprite */
function label(lines, { color = '#fff', bg = 'rgba(10,12,22,.72)', w = 512, h = 160, scale = 4, border = null } = {}) {
    const tex = canvasTex(w, h, (g) => {
        g.fillStyle = bg; const r = 28; g.beginPath(); g.roundRect(4, 4, w - 8, h - 8, r); g.fill();
        if (border) { g.strokeStyle = border; g.lineWidth = 6; g.stroke(); }
        g.textAlign = 'center'; g.textBaseline = 'middle'; g.direction = 'rtl';
        lines.forEach((ln, i) => { g.fillStyle = ln.color || color; g.font = `${ln.weight || 800} ${ln.size || 48}px "IBM Plex Sans Arabic","Zain",sans-serif`; g.fillText(ln.text, w / 2, h * (i + 1) / (lines.length + 1)); });
    });
    const m = new T.SpriteMaterial({ map: tex, transparent: true, depthWrite: false });
    const s = new T.Sprite(m); s.scale.set(scale, scale * h / w, 1); return s;
}

// ===================================================================== جزيئات (Points واحد مشترك)
function makeParticles(max) {
    const geo = new T.BufferGeometry();
    const pos = new Float32Array(max * 3), col = new Float32Array(max * 3), size = new Float32Array(max), size0 = new Float32Array(max), vel = new Float32Array(max * 3), life = new Float32Array(max), maxLife = new Float32Array(max), grav = new Float32Array(max);
    geo.setAttribute('position', new T.BufferAttribute(pos, 3)); geo.setAttribute('color', new T.BufferAttribute(col, 3)); geo.setAttribute('size', new T.BufferAttribute(size, 1));
    const mat = new T.ShaderMaterial({
        uniforms: { map: { value: textures().dot }, scale: { value: 300 } },
        vertexShader: 'uniform float scale; attribute float size; varying vec3 vC; void main(){ vC = color; vec4 mv = modelViewMatrix * vec4(position,1.0); gl_PointSize = size * scale / -mv.z; gl_Position = projectionMatrix * mv; }',
        fragmentShader: 'uniform sampler2D map; varying vec3 vC; void main(){ vec4 t = texture2D(map, gl_PointCoord); if (t.a < .02) discard; gl_FragColor = vec4(vC * t.rgb, t.a); }',
        vertexColors: true, transparent: true, depthWrite: false, blending: T.AdditiveBlending
    });
    const pts = new T.Points(geo, mat); pts.frustumCulled = false;
    let next = 0, density = 1;
    const c = new T.Color();
    function emit(x, y, z, { n = 20, color = '#fff', speed = 5, up = 3, life: lf = 1, size: sz = .5, gravity = 9, spread = 1, vx = 0 } = {}) {
        c.set(color);
        n = n * density; n = Math.floor(n) + (Math.random() < n % 1 ? 1 : 0); // أجهزة أضعف = جزيئات أقل
        for (let i = 0; i < n; i++) {
            const k = next; next = (next + 1) % max;
            const a = Math.random() * TAU, e = Math.random() * 2 - 1, s = speed * (.4 + Math.random() * .6);
            pos[k * 3] = x + (Math.random() - .5) * spread * .3; pos[k * 3 + 1] = y; pos[k * 3 + 2] = z + (Math.random() - .5) * spread * .3;
            vel[k * 3] = Math.cos(a) * s * Math.sqrt(1 - e * e) + vx; vel[k * 3 + 1] = Math.abs(e) * s * .6 + up * Math.random(); vel[k * 3 + 2] = Math.sin(a) * s * Math.sqrt(1 - e * e);
            life[k] = maxLife[k] = lf * (.6 + Math.random() * .5); size[k] = size0[k] = sz * (.6 + Math.random() * .8); grav[k] = gravity;
            col[k * 3] = c.r; col[k * 3 + 1] = c.g; col[k * 3 + 2] = c.b;
        }
    }
    function update(dt) {
        for (let k = 0; k < max; k++) {
            if (life[k] <= 0) { if (size[k]) { size[k] = 0; } continue; }
            life[k] -= dt;
            vel[k * 3 + 1] -= grav[k] * dt;
            pos[k * 3] += vel[k * 3] * dt; pos[k * 3 + 1] += vel[k * 3 + 1] * dt; pos[k * 3 + 2] += vel[k * 3 + 2] * dt;
            size[k] = life[k] <= 0 ? 0 : size0[k] * Math.min(1, life[k] / (maxLife[k] * .35));
        }
        geo.attributes.position.needsUpdate = true; geo.attributes.size.needsUpdate = true; geo.attributes.color.needsUpdate = true;
    }
    return { points: pts, emit, update, mat, setDensity(d) { density = d; } };
}

// ===================================================================== حركات الشخصية (وضعيات بالكود)
const POSES = {
    idle(t, P) { relaxedArms(P); standLegs(P); euler(P, 'Spine', .02 + wave(t, 1 / 3) * .015, 0, 0); euler(P, 'Head', wave(t, 1 / 3, 1) * .03, wave(t, .25) * .08, 0); },
    walk(t, P, ph) {
        const s = wave(ph); for (const sd of [1, -1]) { const k = s * sd; leg(P, sd, [.02, -1, .45 * k], [0, -1, .45 * k - .35 * Math.max(0, -k) - .15]); arm(P, sd, [.2, -1, -.35 * k], [.1, -1, -.2 * k + .25]); }
        P.hips.y = HIPS_Y - .015 + Math.abs(wave(ph, 2)) * .02; euler(P, 'Spine', .06, -s * .08, 0);
    },
    run(t, P, ph, lean = .2) {
        const s = wave(ph);
        for (const sd of [1, -1]) {
            const k = s * sd;
            leg(P, sd, [.02, -1, .85 * k + .15], [0, -1, .7 * k - 1.1 * Math.max(0, -k) - .45]);
            arm(P, sd, [.28, -1, -.75 * k], [.12, -.25, -.3 * k + 1]);
        }
        P.hips.y = HIPS_Y - .05 + Math.abs(wave(ph, 2)) * .05;
        euler(P, 'Spine', lean, -s * .14, 0); euler(P, 'Spine1', lean * .4, -s * .06, 0); euler(P, 'Head', -lean * .7, s * .06, 0);
    },
    jump(t, P) {
        leg(P, 1, [.08, -.55, .85], [0, -1, -.15]); leg(P, -1, [.06, -1, .2], [0, -1, -.75]);
        arm(P, 1, [.65, .55, .2], [.3, .9, .2]); arm(P, -1, [.6, .4, -.25], [.3, .8, .1]);
        euler(P, 'Spine', -.08, 0, 0); euler(P, 'Head', -.1, 0, 0);
    },
    fall(t, P) {
        const f = wave(t, 2.4);
        leg(P, 1, [.15, -1, .3 + f * .2], [0, -1, -.25]); leg(P, -1, [.12, -1, -.1 - f * .2], [0, -1, -.45]);
        arm(P, 1, [.85, .45 + f * .25, .1], [.6, .8, .1]); arm(P, -1, [.85, .45 - f * .25, .1], [.6, .8, .1]);
        euler(P, 'Spine', -.05, 0, 0);
    },
    land(t, P) { bend(P, .55); arm(P, 1, [.45, -.7, .5], [.2, -.6, .7]); arm(P, -1, [.45, -.7, .5], [.2, -.6, .7]); euler(P, 'Spine', .3, 0, 0); euler(P, 'Head', -.2, 0, 0); },
    hit(t, P) { standLegs(P); bend(P, .25); arm(P, 1, [.9, .25, -.35], [.8, .4, -.2]); arm(P, -1, [.9, .1, -.35], [.8, .2, -.2]); euler(P, 'Spine', -.35, 0, .1); euler(P, 'Head', -.35, 0, -.15); },
    slip(t, P) {
        const a = t * TAU * 2.2; leg(P, 1, [.25, -1, .5], [0, -1, .3]); leg(P, -1, [.15, -1, -.2], [0, -1, -.3]);
        arm(P, 1, [.8, Math.sin(a), Math.cos(a) * .6], [.8, Math.sin(a + .6), .3]); arm(P, -1, [.8, Math.sin(a + Math.PI), Math.cos(a + Math.PI) * .6], [.8, Math.sin(a + 3.7), .3]);
        euler(P, 'Spine', -.25, 0, Math.sin(a) * .1); euler(P, 'Head', -.2, 0, 0);
    },
    stun(t, P) {
        standLegs(P); bend(P, .2); relaxedArms(P, .1);
        euler(P, 'Hips', 0, 0, wave(t, 1.3) * .08); euler(P, 'Spine', .15, 0, -wave(t, 1.3) * .12); euler(P, 'Head', .25 + wave(t, 1.3, 1) * .12, wave(t, 1.3) * .3, wave(t, 1.3, 2) * .15);
    },
    defeat(t, P) { bend(P, .45); arm(P, 1, [.15, -1, .25], [.05, -1, .35]); arm(P, -1, [.15, -1, .25], [.05, -1, .35]); euler(P, 'Spine', .55, 0, 0); euler(P, 'Spine1', .2, 0, 0); euler(P, 'Head', .55, 0, 0); },
    wave(t, P) { standLegs(P); relaxedArms(P); arm(P, -1, [.45, .95, .12], [.15 + wave(t, 2) * .55, 1, .18]); euler(P, 'Head', 0, -.15, wave(t, .5) * .08); }
};

/** ربط حالة الحركة بشخصية (VRM أو شخصية الحفلة) مع Blending ناعم بين الوضعيات */
function createAnimator(rig, hipsScale) {
    const cur = newPose(), target = newPose();
    let phase = 0, t = 0, lastAnim = 'idle', animT = 0;
    return {
        update(dt, anim, speed) {
            t += dt;
            if (anim !== lastAnim) { lastAnim = anim; animT = 0; } else animT += dt;
            if (anim === 'victory') { rig.play('win'); rig.update(dt); rig.sync && rig.sync(); return; }
            if (rig.anim === 'win') rig.play(0);
            rig.update(dt);
            const P = target;
            for (const b of BONES) P.q[b].identity(); P.hips.set(0, HIPS_Y, 0);
            const cadence = anim === 'sprint' ? 1.85 : anim === 'run' ? 1.55 : 1.1;
            phase += dt * (anim === 'walk' ? Math.max(.7, speed / 2.2) : cadence);
            if (anim === 'run' || anim === 'sprint') POSES.run(t, P, phase, anim === 'sprint' ? .34 : .2);
            else if (anim === 'walk') POSES.walk(t, P, phase);
            else if (anim === 'jump') POSES.jump(t, P);
            else if (anim === 'fall') POSES.fall(t, P);
            else if (anim === 'land') POSES.land(t, P);
            else if (anim === 'hit') POSES.hit(t, P);
            else if (anim === 'slip') POSES.slip(t, P);
            else if (anim === 'stun') POSES.stun(t, P);
            else if (anim === 'defeat') POSES.defeat(t, P);
            else if (anim === 'wave') POSES.wave(t, P);
            else POSES.idle(t, P);
            const rate = anim === 'land' || anim === 'hit' || anim === 'jump' ? 22 : 13;
            const k = 1 - Math.exp(-dt * rate);
            for (const b of BONES) {
                cur.q[b].slerp(P.q[b], k);
                const bone = rig.bones[b]; if (bone) bone.quaternion.copy(cur.q[b]);
            }
            cur.hips.lerp(P.hips, k);
            if (rig.bones.Hips) rig.bones.Hips.position.set(cur.hips.x * hipsScale, cur.hips.y * hipsScale, cur.hips.z * hipsScale);
            if (rig.sync) rig.sync();
        }
    };
}

// ===================================================================== المشهد
export function createScene(container, sim, opts = {}) {
    const X = textures();
    // ---- جودة تتكيّف مع الجهاز (cc-quality.js): تقدير أولي من كرت الشاشة + قياس FPS مستمر
    const Q = window.AymanGamesPlatform.chaosControl.quality;
    const gpu = detectGpu();
    const profile = Q.profileDevice({ gpu, cores: navigator.hardwareConcurrency, memory: navigator.deviceMemory, dpr: devicePixelRatio, width: screen.width, height: screen.height });
    const qc = Q.createController({ mode: opts.quality || 'auto', start: profile.level });
    const renderer = new T.WebGLRenderer({ antialias: qc.level >= 2, powerPreference: 'high-performance' });
    renderer.outputColorSpace = T.SRGBColorSpace;
    renderer.toneMapping = T.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.08;
    renderer.shadowMap.type = T.PCFSoftShadowMap;
    renderer.domElement.className = 'cc-canvas';
    container.appendChild(renderer.domElement);

    const scene = new T.Scene();
    const FOG = new T.Color('#9db4e0');
    scene.fog = new T.Fog(FOG, 60, 190);
    const camera = new T.PerspectiveCamera(58, 16 / 9, .1, 600);
    camera.position.set(0, 5, -8);

    // ---- إضاءة: سماء/أرض + شمس بظلال تلاحق اللاعب + إضاءة حافة ملوّنة
    const hemi = new T.HemisphereLight('#cfe3ff', '#4a3a5a', 1.15); scene.add(hemi);
    const sun = new T.DirectionalLight('#fff1dc', 2.4);
    sun.position.set(-18, 30, -12); sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    Object.assign(sun.shadow.camera, { left: -24, right: 24, top: 24, bottom: -24, near: 1, far: 90 }); sun.shadow.bias = -.0006; sun.shadow.normalBias = .02;
    scene.add(sun); scene.add(sun.target);
    const rim = new T.DirectionalLight('#ff7ad9', .55); rim.position.set(20, 10, 40); scene.add(rim);
    const base = { hemi: hemi.intensity, sun: sun.intensity, rim: rim.intensity, exp: renderer.toneMappingExposure };

    // ---- السماء (تدرّج) + الغيوم البعيدة
    const sky = new T.Mesh(new T.SphereGeometry(400, 32, 16), new T.ShaderMaterial({
        side: T.BackSide, depthWrite: false, fog: false,
        uniforms: { top: { value: new T.Color('#3a63c9') }, mid: { value: new T.Color('#9db4e0') }, low: { value: new T.Color('#ffc59e') }, dark: { value: 0 } },
        vertexShader: 'varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
        fragmentShader: 'uniform vec3 top; uniform vec3 mid; uniform vec3 low; uniform float dark; varying vec3 vP; void main(){ float h = vP.y; vec3 c = h > 0.0 ? mix(mid, top, smoothstep(0.0, .55, h)) : mix(mid, low, smoothstep(0.0, -.25, h)); gl_FragColor = vec4(c * (1.0 - dark * .75), 1.0); }'
    }));
    scene.add(sky);
    const world = new T.Group(); scene.add(world);

    const cloudMat = new T.MeshStandardMaterial({ color: '#ffffff', roughness: 1, transparent: true, opacity: .92, flatShading: true });
    const cloudGeo = new T.IcosahedronGeometry(1, 1);
    const clouds = new T.InstancedMesh(cloudGeo, cloudMat, 60);
    { const m = new T.Matrix4(), q = new T.Quaternion(), s = new T.Vector3(), p = new T.Vector3();
      for (let i = 0; i < 60; i++) { const side = i % 2 ? 1 : -1; p.set(side * (45 + Math.random() * 70), -8 + Math.random() * 30, -40 + Math.random() * 380); s.set(6 + Math.random() * 10, 2.5 + Math.random() * 3, 5 + Math.random() * 8); q.setFromEuler(new T.Euler(0, Math.random() * TAU, 0)); clouds.setMatrixAt(i, m.compose(p, q, s)); } }
    world.add(clouds);

    // ---- المواد
    const M = {};
    const std = (o) => new T.MeshStandardMaterial(Object.assign({ roughness: .7, metalness: .1 }, o));
    M.side = std({ map: texFor(X.metal, 1, 1), color: '#8792ad', metalness: .35, roughness: .55 });
    M.sideDark = std({ color: '#2b3040', metalness: .4, roughness: .6 });
    M.edge = new T.MeshStandardMaterial({ color: '#111', emissive: '#7dd3fc', emissiveIntensity: 2.2 });
    M.hazard = std({ map: texFor(X.hazard, 4, 1), roughness: .5 });
    M.piston = std({ map: texFor(X.metal, 1, 1), color: '#9aa3b8', metalness: .6, roughness: .35, emissive: '#ff2020', emissiveIntensity: 0 });
    M.door = std({ color: '#c2410c', metalness: .5, roughness: .4, map: texFor(X.metal, 1, 1) });
    M.wall = std({ color: '#6b7280', map: texFor(X.metal, 2, 2), metalness: .45, roughness: .5 });
    M.mover = std({ color: '#c7d2fe', map: texFor(X.metal, 1, 1), metalness: .4, roughness: .4, emissive: '#22d3ee', emissiveIntensity: .25 });
    M.blink = new T.MeshStandardMaterial({ color: '#67e8f9', emissive: '#06b6d4', emissiveIntensity: .9, transparent: true, opacity: .85, roughness: .2, metalness: .1 });
    M.island = std({ map: texFor(X.basalt, 1, 1), roughness: .9, emissive: '#ff5a1f', emissiveIntensity: .12 });
    M.grate = std({ map: texFor(X.grate, 2, 6), metalness: .6, roughness: .45 });
    M.crate = std({ map: X.crate, roughness: .8 });
    M.bridge = new T.MeshStandardMaterial({ color: '#86efac', emissive: '#22c55e', emissiveIntensity: 1.1, transparent: true, opacity: .8 });

    const colliderMeshes = new Map();
    function topMatFor(c) {
        const w = c.x1 - c.x0, d = c.z1 - c.z0;
        const key = c.style;
        const mapT = key === 'ice' ? X.ice : key === 'start' ? X.start : key === 'final' ? X.final : key === 'safe' ? X.safe : key === 'conveyor' ? X.conveyor : key === 'island' || key === 'high' ? X.basalt : key === 'catwalk' ? X.grate : key === 'barrier' ? X.hazard : X.floor;
        const sx = key === 'conveyor' ? Math.max(1, w / 2.5) : w / 4, sy = d / 4;
        if (key === 'ice') return new T.MeshStandardMaterial({ map: texFor(mapT, sx, sy), roughness: .08, metalness: .15, color: '#e0f7ff' });
        if (key === 'conveyor') { const m = std({ map: texFor(mapT, sx, d / 2.5), roughness: .6 }); m.userData.scroll = c.conveyor ? Math.sign(c.conveyor[1]) : 0; return m; }
        if (key === 'island' || key === 'high') return M.island;
        if (key === 'barrier') return M.hazard;
        return std({ map: texFor(mapT, sx, sy), roughness: .75 });
    }
    function buildCollider(c) {
        const w = c.x1 - c.x0, h = c.y1 - c.y0, d = c.z1 - c.z0;
        const geo = new T.BoxGeometry(w, h, d);
        let mats;
        switch (c.style) {
            case 'piston': mats = M.piston; break;
            case 'door': mats = M.door; break;
            case 'wall': mats = M.wall; break;
            case 'mover': mats = [M.sideDark, M.sideDark, M.mover, M.sideDark, M.sideDark, M.sideDark]; break;
            case 'blink': mats = M.blink.clone(); break;
            case 'crate': mats = M.crate; break;
            case 'bridge': mats = M.bridge; break;
            case 'catwalk': mats = [M.sideDark, M.sideDark, topMatFor(c), M.sideDark, M.hazard, M.sideDark]; break;
            case 'barrier': mats = M.hazard; break;
            default: { const top = topMatFor(c); const sideM = c.style === 'island' || c.style === 'high' ? M.island : M.side; mats = [sideM, sideM, top, M.sideDark, sideM, sideM]; }
        }
        const mesh = new T.Mesh(geo, mats);
        mesh.position.set((c.x0 + c.x1) / 2, (c.y0 + c.y1) / 2, (c.z0 + c.z1) / 2);
        mesh.receiveShadow = true; mesh.castShadow = c.kind !== 'floor';
        const g = new T.Group(); g.add(mesh);
        // حواف مضيئة للأرضيات والمنصات (توجيه بصري وخطر السقوط واضح)
        if (c.kind === 'floor' || c.kind === 'platform' || c.kind === 'mover' || c.kind === 'bridge') {
            const col = c.style === 'ice' ? '#bae6fd' : c.kind === 'mover' ? '#22d3ee' : c.style === 'island' || c.style === 'high' ? '#fb923c' : c.style === 'final' ? '#f0abfc' : '#fde68a';
            const em = new T.MeshStandardMaterial({ color: '#111', emissive: col, emissiveIntensity: 1.8 });
            for (const sx of [-1, 1]) { const strip = new T.Mesh(new T.BoxGeometry(.12, .08, d), em); strip.position.set(mesh.position.x + sx * (w / 2 - .06), c.y1 + .02, mesh.position.z); g.add(strip); }
        }
        if (c.tag === 'piston') {
            const warn = new T.Mesh(new T.PlaneGeometry(w - .2, d - .2), new T.MeshBasicMaterial({ color: '#ff2a2a', transparent: true, opacity: 0, depthWrite: false }));
            warn.rotation.x = -Math.PI / 2; warn.position.set(mesh.position.x, .03, mesh.position.z); g.add(warn); g.userData.warn = warn;
            const rod = new T.Mesh(new T.CylinderGeometry(.35, .35, 8, 10), M.sideDark); rod.position.set(mesh.position.x, c.y1 + 4, mesh.position.z); mesh.add(rod); rod.position.set(0, h / 2 + 4, 0);
        }
        if (c.tag === 'door') {
            const lamp = new T.Mesh(new T.SphereGeometry(.22, 10, 8), new T.MeshStandardMaterial({ color: '#111', emissive: '#ef4444', emissiveIntensity: 2 }));
            lamp.position.set(mesh.position.x, 4.6, mesh.position.z - .6); g.add(lamp); g.userData.lamp = lamp;
        }
        world.add(g);
        colliderMeshes.set(c, { group: g, mesh, warn: g.userData.warn, lamp: g.userData.lamp });
    }
    function syncColliders(dt, time) {
        const seen = new Set();
        for (const c of sim.map.colliders) {
            seen.add(c);
            if (!colliderMeshes.has(c)) { buildCollider(c); const e = colliderMeshes.get(c); if (c.kind === 'spawned') { e.group.scale.set(1, .01, 1); e.spawnT = 0; } }
            const e = colliderMeshes.get(c);
            e.group.position.set(c.ox, c.oy, c.oz);
            if (e.spawnT != null && e.spawnT < 1) { e.spawnT = Math.min(1, e.spawnT + dt * 4); const s = 1 - Math.pow(1 - e.spawnT, 3); e.group.scale.set(1, Math.max(.01, s), 1); }
            if (c.tag === 'piston') { const p = c.warn ? .45 + .35 * Math.sin(time * 22) : 0; e.mesh.material.emissiveIntensity = c.warn ? .9 : 0; if (e.warn) { e.warn.material.opacity = p; e.warn.position.y = .03 - c.oy; } }
            if (c.tag === 'door' && e.lamp) e.lamp.material.emissive.set(c.oy > 3.5 ? '#22c55e' : c.oy > .3 ? '#facc15' : '#ef4444');
            if (c.tag === 'blink') {
                const m = e.mesh.material; e.mesh.visible = true;
                m.opacity = !c.solid ? .08 : c.warn ? (.35 + .45 * (Math.sin(time * 26) > 0 ? 1 : 0)) : .85;
                m.emissiveIntensity = c.solid ? .9 : .15;
            }
            if (c.until != null) { const left = c.until - sim.rt; if (left < 1) e.mesh.visible = Math.sin(time * 30) > -.3; }
            const mm = e.mesh.material;
            if (!Array.isArray(mm) && mm.userData && mm.userData.scroll && mm.map) mm.map.offset.y -= dt * .35 * mm.userData.scroll;
            if (Array.isArray(mm)) for (const m of mm) if (m.userData && m.userData.scroll && m.map) m.map.offset.y -= dt * .35 * m.userData.scroll;
        }
        for (const [c, e] of colliderMeshes) if (!seen.has(c)) { world.remove(e.group); disposeObj(e.group); colliderMeshes.delete(c); }
    }

    // ---- أسهم الأرض الموجهة (Instanced) + بوابات السرعة
    const arrowMat = new T.MeshBasicMaterial({ map: X.arrow, transparent: true, opacity: .55, depthWrite: false, color: '#fef08a' });
    const arrowPos = [];
    for (let z = 4; z < sim.map.finishZ; z += 9) { const gy = sim.groundTop(0, z); const lava = z > sim.map.lavaZ0 && z < sim.map.lavaZ1; if (gy != null && !lava) arrowPos.push([0, gy, z]); }
    const arrows = new T.InstancedMesh(new T.PlaneGeometry(1.8, 1.8), arrowMat, arrowPos.length);
    arrowPos.forEach((p, i) => { const m = new T.Matrix4().makeRotationX(-Math.PI / 2); m.setPosition(p[0], p[1] + .025, p[2]); arrows.setMatrixAt(i, m); });
    world.add(arrows);
    for (const b of sim.map.boosts) {
        const pad = new T.Mesh(new T.PlaneGeometry(b.x1 - b.x0, b.z1 - b.z0), new T.MeshBasicMaterial({ map: texFor(X.arrow, 1, 1), color: '#38bdf8', transparent: true, depthWrite: false }));
        pad.rotation.x = -Math.PI / 2; pad.position.set((b.x0 + b.x1) / 2, .03, (b.z0 + b.z1) / 2); world.add(pad); pad.userData.boost = true;
        const ring = new T.Mesh(new T.TorusGeometry(2.4, .12, 8, 32, Math.PI), new T.MeshStandardMaterial({ color: '#111', emissive: '#38bdf8', emissiveIntensity: 2 }));
        ring.position.set(0, 0, (b.z0 + b.z1) / 2); world.add(ring);
    }

    // ---- العقبات: مطارق، كرات، أذرع دوّارة
    const hazardObjs = new Map();
    const steel = std({ color: '#a3acbf', metalness: .75, roughness: .3 });
    const red = std({ color: '#dc2626', metalness: .3, roughness: .45 });
    for (const hz of sim.map.hazards) {
        const g = new T.Group();
        if (hz.type === 'pendulum') {
            const frame = new T.Group();
            for (const sx of [-1, 1]) { const post = new T.Mesh(new T.BoxGeometry(.5, hz.py + 1, .5), M.sideDark); post.position.set(hz.px + sx * 7, (hz.py + 1) / 2 - .5, hz.pz); post.castShadow = true; frame.add(post); }
            const beam = new T.Mesh(new T.BoxGeometry(14.5, .5, .6), M.hazard); beam.position.set(hz.px, hz.py + .3, hz.pz); frame.add(beam);
            world.add(frame);
            const pivot = new T.Group(); pivot.position.set(hz.px, hz.py, hz.pz); g.add(pivot);
            const armM = new T.Mesh(new T.CylinderGeometry(.12, .12, hz.len, 8), steel); armM.position.y = -hz.len / 2; pivot.add(armM);
            const head = new T.Mesh(new T.CylinderGeometry(hz.r * .85, hz.r * .85, hz.r * 2.2, 18), red); head.rotation.x = Math.PI / 2; head.position.y = -hz.len; head.castShadow = true; pivot.add(head);
            const cap = new T.Mesh(new T.CylinderGeometry(hz.r * .9, hz.r * .9, .25, 18), steel); cap.rotation.x = Math.PI / 2; cap.position.set(0, -hz.len, hz.r * 1.1); pivot.add(cap); const cap2 = cap.clone(); cap2.position.z = -hz.r * 1.1; pivot.add(cap2);
            g.userData.pivot = pivot;
        } else if (hz.type === 'roller') {
            const ball = new T.Mesh(new T.SphereGeometry(hz.r, 20, 14), std({ color: '#71717a', metalness: .85, roughness: .25, map: texFor(X.hazard, 2, 1) }));
            ball.castShadow = true; g.add(ball); g.userData.ball = ball;
            const chute = new T.Mesh(new T.CylinderGeometry(1.5, 1.5, 1.6, 16, 1, true), M.side); chute.rotation.x = Math.PI / 2; chute.position.set(hz.x, 5.6, hz.z0 + .2); world.add(chute); // فوهة معلّقة فوق المسار (ما تحجب الكاميرا ولا الطريق)
        } else if (hz.type === 'sweeper') {
            const pillar = new T.Mesh(new T.CylinderGeometry(.6, .8, 1.6, 16), M.sideDark); pillar.position.set(hz.cx, .8, hz.cz); world.add(pillar);
            const core = new T.Mesh(new T.SphereGeometry(.55, 16, 12), new T.MeshStandardMaterial({ color: '#111', emissive: '#f97316', emissiveIntensity: 2.4 })); core.position.set(hz.cx, 1.7, hz.cz); world.add(core);
            const bar = new T.Group(); bar.position.set(hz.cx, hz.cy, hz.cz);
            const beamM = new T.Mesh(new T.BoxGeometry(hz.len * 2, hz.half * 2, hz.half * 2), new T.MeshStandardMaterial({ color: '#331', emissive: '#ff6a00', emissiveIntensity: 2.2 }));
            beamM.castShadow = true; bar.add(beamM); g.add(bar); g.userData.bar = bar;
        }
        world.add(g); hazardObjs.set(hz, g);
    }

    // ---- مراوح الهواء (أنابيب على الجنب)
    const fanObjs = [];
    for (const f of sim.map.fans) {
        const side = f.fx < 0 ? 1 : -1, x = side * 11.2;
        for (let z = f.z0 + 1.5; z < f.z1; z += 3) {
            const housing = new T.Mesh(new T.CylinderGeometry(1.3, 1.3, 1, 20, 1, true), M.side); housing.rotation.z = Math.PI / 2; housing.position.set(x, 1.6, z); world.add(housing);
            const blades = new T.Group(); blades.position.set(x - side * .1, 1.6, z);
            for (let b = 0; b < 4; b++) { const bl = new T.Mesh(new T.BoxGeometry(.08, 2.2, .35), steel); bl.rotation.x = b * Math.PI / 4; blades.add(bl); }
            world.add(blades); fanObjs.push({ f, blades });
        }
    }
    // ---- أزرار E
    const buttonObjs = [];
    for (const b of sim.map.buttons) {
        const ped = new T.Mesh(new T.CylinderGeometry(.5, .7, 1, 14), M.sideDark); ped.position.set(b.x, .5, b.z); world.add(ped);
        const top = new T.Mesh(new T.CylinderGeometry(.38, .38, .18, 14), new T.MeshStandardMaterial({ color: '#111', emissive: '#22d3ee', emissiveIntensity: 1.6 })); top.position.set(b.x, 1.07, b.z); world.add(top);
        const tag = label([{ text: 'E', size: 90, weight: 900, color: '#22d3ee' }, { text: b.label, size: 34 }], { w: 256, h: 200, scale: 1.4 }); tag.position.set(b.x, 2.4, b.z); world.add(tag);
        buttonObjs.push({ b, top, tag });
    }
    // ---- نقاط الحفظ وبوابة النهاية ولافتات المناطق
    const cpObjs = [];
    for (const cp of sim.map.checkpoints) {
        if (!cp.idx) continue;
        const g = new T.Group(); g.position.set(0, 0, cp.z);
        const mat = new T.MeshStandardMaterial({ color: '#111', emissive: '#64748b', emissiveIntensity: 1.4 });
        for (const sx of [-1, 1]) { const post = new T.Mesh(new T.CylinderGeometry(.18, .22, 4, 10), M.sideDark); post.position.set(sx * 9.7, 2, 0); g.add(post); const fl = new T.Mesh(new T.BoxGeometry(.06, 1, 1.4), mat); fl.position.set(sx * 9.7, 3.4, .7); g.add(fl); }
        const line = new T.Mesh(new T.PlaneGeometry(19, .5), new T.MeshBasicMaterial({ color: '#94a3b8', transparent: true, opacity: .45, depthWrite: false })); line.rotation.x = -Math.PI / 2; line.position.y = .035; g.add(line);
        world.add(g); cpObjs.push({ cp, mat, line });
    }
    for (const zn of sim.map.zones) {
        const s = label([{ text: zn.ar, size: 58, color: zn.color }, { text: 'ZONE ' + zn.id + ' · ' + zn.en, size: 32, weight: 700 }], { w: 640, h: 180, scale: 4.6, border: zn.color });
        const z = Math.max(10, zn.z0 + 8); const gy = sim.groundTop(0, z); s.position.set(-7.5, (gy || 0) + 6.2, z); world.add(s);
    }
    const finish = new T.Group(); finish.position.set(0, 0, sim.map.finishZ);
    { const gm = new T.MeshStandardMaterial({ color: '#111', emissive: '#e879f9', emissiveIntensity: 2.4 });
      const arch = new T.Mesh(new T.TorusGeometry(8, .45, 12, 48, Math.PI), gm); finish.add(arch);
      const banner = label([{ text: 'FINISH', size: 96, weight: 900, color: '#fdf4ff' }, { text: 'خط النهاية', size: 44, color: '#f5d0fe' }], { w: 640, h: 240, scale: 8, bg: 'rgba(88,28,135,.75)', border: '#f0abfc' });
      banner.position.set(0, 9.6, 0); finish.add(banner);
      const glow = new T.Mesh(new T.PlaneGeometry(16, 8), new T.MeshBasicMaterial({ color: '#f0abfc', transparent: true, opacity: .1, side: T.DoubleSide, depthWrite: false })); glow.position.y = 4; finish.add(glow);
      const fl = new T.PointLight('#f0abfc', 40, 30); fl.position.set(0, 6, -2); finish.add(fl); }
    world.add(finish);

    // ---- الحمم + توهج
    const lavaTex = texFor(X.lava, 6, 14);
    const lava = new T.Mesh(new T.PlaneGeometry(70, sim.map.lavaZ1 - sim.map.lavaZ0 + 10), new T.MeshStandardMaterial({ map: lavaTex, emissive: '#ff4a12', emissiveMap: lavaTex, emissiveIntensity: 1.5, roughness: .9 }));
    lava.rotation.x = -Math.PI / 2; lava.position.set(0, -1.4, (sim.map.lavaZ0 + sim.map.lavaZ1) / 2); world.add(lava);
    const lavaLight = new T.PointLight('#ff6a1a', 60, 60, 1.6); lavaLight.position.set(0, 2, (sim.map.lavaZ0 + sim.map.lavaZ1) / 2); world.add(lavaLight);

    // ---- الجزيرة الصناعية العائمة + أبراج وأنابيب وتوربينات بالخلفية (Instanced)
    const island = new T.Mesh(new T.CylinderGeometry(1, .55, 1, 10, 1), std({ color: '#4b5563', roughness: .95, flatShading: true }));
    island.scale.set(24, 330, 6); island.rotation.set(Math.PI / 2, 0, 0); island.position.set(0, -16, 150); // قاعدة الجزيرة الصناعية تحت المسار (أعلاها y≈-10، تحت الحمم)
    world.add(island);
    const towerGeo = new T.CylinderGeometry(1, 1.2, 1, 8), towerMat = std({ color: '#5b6478', metalness: .5, roughness: .5, flatShading: true });
    const towers = new T.InstancedMesh(towerGeo, towerMat, 34);
    const lampsPos = [];
    { const m = new T.Matrix4(); for (let i = 0; i < 34; i++) { const side = i % 2 ? 1 : -1, x = side * (26 + (i * 7.3) % 24), z = 4 + i * 9.5, h = 10 + (i * 13.7) % 22, r = 1.4 + (i % 4) * .6; m.compose(new T.Vector3(x, -6 + h / 2, z), new T.Quaternion(), new T.Vector3(r, h, r)); towers.setMatrixAt(i, m); lampsPos.push([x, -6 + h + .6, z]); } }
    world.add(towers);
    const pipes = new T.InstancedMesh(new T.CylinderGeometry(.5, .5, 1, 10), std({ color: '#64748b', metalness: .6, roughness: .4 }), 24);
    { const m = new T.Matrix4(), q = new T.Quaternion().setFromEuler(new T.Euler(Math.PI / 2, 0, 0)); for (let i = 0; i < 24; i++) { const side = i % 2 ? 1 : -1; m.compose(new T.Vector3(side * (13 + (i % 3) * 1.4), -2.5 - (i % 3) * 1.2, i * 13), q, new T.Vector3(1 + (i % 3) * .3, 14, 1 + (i % 3) * .3)); pipes.setMatrixAt(i, m); } }
    world.add(pipes);
    const warnLights = new T.InstancedMesh(new T.SphereGeometry(.45, 8, 6), new T.MeshStandardMaterial({ color: '#111', emissive: '#ff3b3b', emissiveIntensity: 3 }), lampsPos.length);
    lampsPos.forEach((p, i) => warnLights.setMatrixAt(i, new T.Matrix4().makeTranslation(p[0], p[1], p[2]))); world.add(warnLights);
    const turbines = [];
    for (let i = 0; i < 5; i++) {
        const tb = new T.Group(); const side = i % 2 ? 1 : -1; tb.position.set(side * 34, 10, 20 + i * 62);
        const hub = new T.Mesh(new T.CylinderGeometry(1, 1, 2, 12), steel); hub.rotation.z = Math.PI / 2; tb.add(hub);
        const rot = new T.Group(); for (let b = 0; b < 3; b++) { const bl = new T.Mesh(new T.BoxGeometry(.5, 9, 1.2), std({ color: '#e5e7eb' })); bl.position.y = 4.5; const holder = new T.Group(); holder.rotation.x = b * TAU / 3; holder.add(bl); rot.add(holder); }
        tb.add(rot); const mast = new T.Mesh(new T.CylinderGeometry(.5, .9, 22, 8), M.sideDark); mast.position.y = -11; tb.add(mast);
        tb.rotation.y = side > 0 ? Math.PI / 2 : -Math.PI / 2; world.add(tb); turbines.push(rot);
    }

    // ---- النقاط والكريستالات (Instanced)
    const orbGeo = new T.OctahedronGeometry(.32, 0);
    const orbMesh = new T.InstancedMesh(orbGeo, new T.MeshStandardMaterial({ color: '#fde047', emissive: '#facc15', emissiveIntensity: 1.2, metalness: .3, roughness: .3 }), 160);
    const timeMesh = new T.InstancedMesh(new T.OctahedronGeometry(.5, 0), new T.MeshStandardMaterial({ color: '#a5f3fc', emissive: '#22d3ee', emissiveIntensity: 1.6 }), 8);
    orbMesh.frustumCulled = timeMesh.frustumCulled = false; world.add(orbMesh, timeMesh);

    // ---- مؤثرات الأحداث (حلقات تحذير، نيازك، صخور، جليد، رياح، منصات، مسار مزيّف، صناديق)
    const fxGroup = new T.Group(); world.add(fxGroup);
    const fxObjs = new Map();
    const ringMat = (color) => new T.MeshBasicMaterial({ map: X.ring, color, transparent: true, depthWrite: false, opacity: .9 });
    function fxObj(key, make) { let o = fxObjs.get(key); if (!o) { o = make(); o.userData.key = key; fxGroup.add(o); fxObjs.set(key, o); } o.userData.seen = true; return o; }
    const rockGeo = new T.DodecahedronGeometry(1, 1), rockMat = std({ color: '#78716c', roughness: .95, flatShading: true, map: texFor(X.basalt, 1, 1) });
    const meteorMat = new T.MeshStandardMaterial({ color: '#3f1d0b', emissive: '#ff5a1f', emissiveIntensity: 2, flatShading: true });
    const giftMat = std({ color: '#ec4899', emissive: '#be185d', emissiveIntensity: .4 });
    function syncFx(time) {
        for (const o of fxObjs.values()) o.userData.seen = false;
        const F = sim.fx, rt = sim.rt;
        for (const p of F.icePatches) {
            const o = fxObj('ice' + p.id, () => { const m = new T.Mesh(new T.CircleGeometry(1, 32), new T.MeshStandardMaterial({ map: X.ice, color: '#dff6ff', transparent: true, opacity: .85, roughness: .05, depthWrite: false })); m.rotation.x = -Math.PI / 2; return m; });
            const gy = sim.groundTop(p.x, p.z); o.position.set(p.x, (gy ?? 0) + .04, p.z); o.scale.setScalar(p.r); o.material.opacity = clamp((p.until - rt) * 1.5, 0, .85);
            if (Math.random() < .3) parts.emit(p.x + (Math.random() - .5) * p.r * 1.5, (gy ?? 0) + .2, p.z + (Math.random() - .5) * p.r * 1.5, { n: 1, color: '#e0f2fe', speed: .5, up: 1, life: .8, size: .25, gravity: 1 });
        }
        for (const s of F.strikes) {
            const o = fxObj('strike' + s.id, () => {
                const g = new T.Group();
                const ring = new T.Mesh(new T.PlaneGeometry(2, 2), ringMat(s.kind === 'meteor' ? '#ff4d00' : '#ff2a6a')); ring.rotation.x = -Math.PI / 2; g.add(ring); g.userData.ring = ring;
                const obj = s.kind === 'meteor' ? new T.Mesh(new T.DodecahedronGeometry(1.3, 0), meteorMat) : (() => { const h = new T.Group(); const hd = new T.Mesh(new T.BoxGeometry(2.2, 1.4, 1.4), red); const hd2 = new T.Mesh(new T.CylinderGeometry(.18, .18, 4, 8), steel); hd2.position.y = 2.6; h.add(hd, hd2); return h; })();
                g.add(obj); g.userData.obj = obj; return g;
            });
            const gy = sim.groundTop(s.x, s.z) ?? 0;
            o.position.set(s.x, gy + .05, s.z);
            const total = s.at - s.created, left = s.at - rt;
            const ring = o.userData.ring, obj = o.userData.obj;
            if (!s.done) {
                const k = 1 - clamp(left / total, 0, 1);
                ring.scale.setScalar(s.r * (.6 + .4 * k)); ring.material.opacity = .45 + .45 * Math.abs(Math.sin(time * (6 + k * 14)));
                obj.visible = left < (s.kind === 'meteor' ? .9 : .45);
                const fall = clamp(left / (s.kind === 'meteor' ? .9 : .45), 0, 1);
                if (s.kind === 'meteor') { obj.position.set(fall * 9, 1.3 + fall * 26, -fall * 6); obj.rotation.x += .2; if (obj.visible && Math.random() < .8) parts.emit(s.x + fall * 9, gy + 1.3 + fall * 26, s.z - fall * 6, { n: 2, color: '#ff8a3d', speed: 1, up: 0, life: .5, size: .9, gravity: 0 }); }
                else obj.position.set(0, .7 + fall * 5, 0);
            } else {
                ring.material.opacity = clamp(1 - (rt - s.hitAt), 0, 1) * .6; ring.scale.setScalar(s.r * (1 + (rt - s.hitAt) * 1.4));
                obj.visible = rt - s.hitAt < .5; obj.position.y = s.kind === 'meteor' ? .6 : .7;
            }
        }
        for (const b of F.boulders) {
            const o = fxObj('boulder' + b.id, () => { const m = new T.Mesh(rockGeo, rockMat); m.castShadow = true; return m; });
            o.visible = rt >= b.start - .3; o.scale.setScalar(b.r); o.position.set(b.x, (sim.groundTop(b.x, b.z) ?? -50) + b.r, b.z); o.rotation.x = b.rot;
            if (rt < b.start) o.position.y += (b.start - rt) * 18;
        }
        for (const w of F.winds) {
            const o = fxObj('wind' + w.id, () => { const g = new T.Group(); for (let i = 0; i < 3; i++) { const a = new T.Mesh(new T.PlaneGeometry(2.4, 2.4), new T.MeshBasicMaterial({ map: X.arrow, color: '#e0f2fe', transparent: true, depthWrite: false })); a.rotation.set(-Math.PI / 2, 0, w.dx > 0 ? Math.PI / 2 : -Math.PI / 2); a.position.set((i - 1) * 3, .1, 0); g.add(a); } return g; });
            const pl = sim.player; o.position.set(pl.x, pl.y + .05, pl.z + 2.5);
            const active = rt >= w.start; o.children.forEach((a, i) => { a.material.opacity = active ? .9 : .4 + .4 * Math.sin(time * 18 + i); a.position.x = (i - 1) * 3 + (active ? ((time * 12 * w.dx) % 3) : 0); });
            if (active) for (let i = 0; i < 3; i++) parts.emit(pl.x - w.dx * 6, pl.y + .5 + Math.random() * 2.5, pl.z - 4 + Math.random() * 12, { n: 1, color: '#f0f9ff', speed: 0, up: 0, life: .6, size: .35, gravity: 0, vx: w.dx * 18 });
        }
        for (const p of F.pads) {
            const o = fxObj('pad' + p.id, () => { const g = new T.Group(); const d = new T.Mesh(new T.CylinderGeometry(1.5, 1.7, .25, 24), new T.MeshStandardMaterial({ color: '#111', emissive: '#a855f7', emissiveIntensity: 2 })); g.add(d); const a = new T.Mesh(new T.PlaneGeometry(2.4, 2.4), new T.MeshBasicMaterial({ map: X.arrow, transparent: true, depthWrite: false })); a.rotation.x = -Math.PI / 2; a.position.y = .14; g.add(a); return g; });
            o.position.set(p.x, p.y + .12, p.z); o.children[1].material.opacity = .5 + .5 * Math.sin(time * 8);
        }
        for (const f of F.fakes) {
            const o = fxObj('fake' + f.id, () => {
                const g = new T.Group();
                const plat = new T.Mesh(new T.BoxGeometry(5, .3, 10), new T.MeshBasicMaterial({ color: '#c084fc', transparent: true, opacity: .22, depthWrite: false, wireframe: false })); g.add(plat);
                for (let i = 0; i < 3; i++) { const a = new T.Mesh(new T.PlaneGeometry(2, 2), new T.MeshBasicMaterial({ map: X.arrow, color: '#e9d5ff', transparent: true, opacity: .5, depthWrite: false })); a.rotation.x = -Math.PI / 2; a.position.set(0, .2, -3 + i * 3); g.add(a); }
                const q = label([{ text: '?', size: 120, weight: 900, color: '#f5d0fe' }], { w: 200, h: 200, scale: 1.6, bg: 'rgba(76,29,149,.5)' }); q.position.y = 2.2; g.add(q);
                return g;
            });
            o.position.set(f.x, (sim.groundTop(f.x, f.z) ?? 0) + .2, f.z); o.children[0].material.opacity = .14 + .1 * Math.sin(time * 5);
        }
        for (const b of F.boxes) {
            const o = fxObj('box' + b.id, () => { const g = new T.Group(); const bx = new T.Mesh(new T.BoxGeometry(1.1, 1.1, 1.1), giftMat); bx.castShadow = true; g.add(bx); const rb = new T.Mesh(new T.BoxGeometry(1.15, .2, 1.15), std({ color: '#fde047' })); g.add(rb); const rb2 = new T.Mesh(new T.BoxGeometry(.2, 1.15, 1.15), std({ color: '#fde047' })); g.add(rb2); return g; });
            o.position.set(b.x, b.y + .75 + Math.sin(time * 3 + b.x) * .15, b.z); o.rotation.y = time * 1.4;
        }
        for (const [k, o] of fxObjs) if (!o.userData.seen) { fxGroup.remove(o); o.traverse(n => { if (n.isMesh && n.geometry !== rockGeo) n.geometry.dispose(); }); fxObjs.delete(k); }
    }

    // ---- الجزيئات
    let parts = makeParticles(1600);
    scene.add(parts.points);

    // ---- الشخصية
    const player = new T.Group(); scene.add(player);
    const accent = new T.Color(opts.accent || '#ff3d7f');
    const accentMat = new T.MeshStandardMaterial({ color: '#111', emissive: accent, emissiveIntensity: 2 });
    const footRing = new T.Mesh(new T.RingGeometry(.55, .72, 36), new T.MeshBasicMaterial({ color: accent, transparent: true, opacity: .55, depthWrite: false, side: T.DoubleSide }));
    footRing.rotation.x = -Math.PI / 2; footRing.position.y = .03; player.add(footRing);
    const blobShadow = new T.Mesh(new T.CircleGeometry(.55, 24), new T.MeshBasicMaterial({ color: '#000', transparent: true, opacity: .3, depthWrite: false })); blobShadow.rotation.x = -Math.PI / 2; scene.add(blobShadow);
    const shield = new T.Mesh(new T.SphereGeometry(1.25, 32, 20), new T.MeshStandardMaterial({ color: '#7dd3fc', emissive: '#38bdf8', emissiveIntensity: .8, transparent: true, opacity: .22, depthWrite: false, roughness: .1 }));
    shield.position.y = .95; shield.visible = false; player.add(shield);
    const healGlow = new T.PointLight('#4ade80', 0, 6); healGlow.position.y = 1.2; player.add(healGlow);
    const body = new T.Group(); player.add(body);
    let rig = null, animator = null, rigKind = null, loadingRig = false, placeholder = null;
    // شخصية مؤقتة (قطع منفصلة بمفاصل) لين يكتمل تحميل الموديل — ما تُستخدم كشخصية نهائية
    {
        const m = std({ color: '#334155' }), a = accentMat;
        const g = new T.Group();
        const torso = new T.Mesh(new T.CapsuleGeometry(.24, .45, 4, 10), m); torso.position.y = 1.15; g.add(torso);
        const head = new T.Mesh(new T.SphereGeometry(.2, 16, 12), std({ color: '#f1d5c4' })); head.position.y = 1.62; g.add(head);
        const visor = new T.Mesh(new T.BoxGeometry(.3, .08, .1), a); visor.position.set(0, 1.64, .17); g.add(visor);
        for (const sx of [-1, 1]) { const lg = new T.Mesh(new T.CapsuleGeometry(.1, .55, 4, 8), m); lg.position.set(sx * .12, .5, 0); g.add(lg); const am = new T.Mesh(new T.CapsuleGeometry(.07, .45, 4, 8), m); am.position.set(sx * .34, 1.15, 0); g.add(am); }
        placeholder = g; body.add(g);
    }
    function attachAccessories(r) {
        // سماعة رأس بلون الستريمر (قابلة للتخصيص) — تتبع عظمة الرأس
        const headB = r.bones.Head; if (!headB) return;
        r.root.updateMatrixWorld(true);
        const ws = headB.getWorldScale(new T.Vector3()).x || 1;
        const hs = new T.Group(); hs.scale.setScalar(1 / ws);
        const band = new T.Mesh(new T.TorusGeometry(.115, .014, 8, 24, Math.PI), std({ color: '#1f2937', metalness: .5 })); band.position.y = .1; hs.add(band);
        for (const sx of [-1, 1]) { const cup = new T.Mesh(new T.CylinderGeometry(.045, .045, .04, 16), std({ color: '#111827' })); cup.rotation.z = Math.PI / 2; cup.position.set(sx * .115, .07, 0); hs.add(cup); const glow = new T.Mesh(new T.CircleGeometry(.03, 16), accentMat); glow.position.set(sx * .137, .07, 0); glow.rotation.y = sx * Math.PI / 2; hs.add(glow); }
        const mic = new T.Mesh(new T.CylinderGeometry(.006, .006, .12, 6), std({ color: '#111827' })); mic.rotation.set(0, 0, Math.PI / 2.6); mic.position.set(.09, .02, .06); hs.add(mic);
        hs.position.y = .04; headB.add(hs);
    }
    function setCharacter(kind) {
        if (kind === rigKind && rig) return;
        rigKind = kind;
        if (loadingRig) return;
        loadingRig = true;
        loadModels().then((models) => {
            loadingRig = false;
            if (rig) { rig.dispose && rig.dispose(); body.remove(rig.root); rig = null; }
            if (models && models[rigKind]) {
                rig = makeVrmRig(models[rigKind], { n: 1 });
                animator = createAnimator(rig, models[rigKind].hipsY / HIPS_Y);
            } else {
                rig = makeRig({ role: rigKind === 'boy' ? 'guest' : 'girl', n: 3 });
                animator = createAnimator(rig, 1);
            }
            rig.root.traverse(o => { if (o.isMesh) { o.castShadow = true; } });
            attachAccessories(rig);
            if (placeholder) { body.remove(placeholder); placeholder = null; }
            body.add(rig.root);
        }).catch((e) => { loadingRig = false; console.warn('[chaos-control] character load failed', e); });
    }
    setCharacter(opts.character || 'girl');

    // ---- الكاميرا
    const cam = { distance: 1, sensitivity: 1, shake: 0, pos: new T.Vector3(0, 5, -8), look: new T.Vector3(0, 1.4, 4) };
    let time = 0, prevYaw = 0, dark = 0, lastFinishBurst = 0;

    function resize() {
        const w = container.clientWidth || innerWidth, h = container.clientHeight || innerHeight;
        renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix();
        parts.mat.uniforms.scale.value = h * .9;
    }
    const ro = new ResizeObserver(resize); ro.observe(container);

    const _m = new T.Matrix4(), _q = new T.Quaternion(), _s = new T.Vector3(1, 1, 1), _p = new T.Vector3();
    // تطبيق مستوى الجودة: دقة الرسم، الظلال وحجمها، كثافة الجزيئات، ومدى الرؤية
    let appliedShadows = -1, onQualityChange = null;
    function applyLevel() {
        const L = qc.current();
        renderer.setPixelRatio(L.pixelRatio >= 1 ? Math.min(devicePixelRatio, L.pixelRatio) : L.pixelRatio * Math.min(devicePixelRatio, 1));
        if (L.shadows !== appliedShadows) {
            const on = L.shadows > 0;
            if (on !== appliedShadows > 0) { renderer.shadowMap.enabled = on; sun.castShadow = on; scene.traverse(o => { if (o.material) [].concat(o.material).forEach(m => { m.needsUpdate = true; }); }); }
            if (on && sun.shadow.mapSize.x !== L.shadows) { sun.shadow.mapSize.set(L.shadows, L.shadows); if (sun.shadow.map) { sun.shadow.map.dispose(); sun.shadow.map = null; } }
            appliedShadows = L.shadows;
        }
        blobShadow.material.opacity = L.shadows ? .3 : .45; // بدون ظلال حقيقية: ظل دائري أوضح تحت الشخصية
        parts.setDensity(L.particles);
        scene.fog.far = L.fogFar;
        resize();
        if (onQualityChange) onQualityChange(qualityInfo());
    }
    function qualityInfo() { const L = qc.current(); return { mode: qc.mode, level: qc.level, max: Q.LEVELS.length - 1, label: L.ar, fps: Math.round(qc.fps), gpu, tier: profile.tier, reason: profile.reason, pixelRatio: renderer.getPixelRatio(), shadows: L.shadows }; }
    function detectGpu() {
        try {
            const c = document.createElement('canvas'), gl = c.getContext('webgl2') || c.getContext('webgl');
            if (!gl) return '';
            const ext = gl.getExtension('WEBGL_debug_renderer_info');
            const r = String(ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER));
            const lose = gl.getExtension('WEBGL_lose_context'); if (lose) lose.loseContext();
            return r;
        } catch (e) { return ''; }
    }
    let lastFrameAt = 0;
    applyLevel();

    function frame(dt, view) {
        time += dt;
        const nowMs = performance.now();
        if (lastFrameAt) { const changed = qc.sample(nowMs - lastFrameAt); if (changed >= 0) applyLevel(); }
        lastFrameAt = nowMs;
        const pl = sim.player;
        syncColliders(dt, time);
        // عقبات متحركة
        for (const [hz, g] of hazardObjs) {
            if (hz.type === 'pendulum') { const p = sim.pendulumPos(hz); g.userData.pivot.rotation.z = p.angle; }
            else if (hz.type === 'roller') { const p = sim.rollerPos(hz); g.userData.ball.visible = p.visible; g.userData.ball.position.set(p.x, p.y, p.z); g.userData.ball.rotation.x = -p.roll; }
            else if (hz.type === 'sweeper') g.userData.bar.rotation.y = -sim.sweeperAngle(hz);
        }
        for (const fo of fanObjs) { const on = sim.fanOn(fo.f); fo.blades.rotation.x += dt * (on ? 22 : 2); if (on && Math.random() < .5) parts.emit(fo.blades.position.x, 1 + Math.random() * 2, fo.blades.position.z + (Math.random() - .5) * 2, { n: 1, color: '#e0f2fe', speed: 0, up: 0, life: .7, size: .3, gravity: 0 }) ; }
        if (fanObjs.length) for (const fo of fanObjs) if (sim.fanOn(fo.f) && Math.random() < .25) { const k = parts; k.emit(fo.blades.position.x - Math.sign(fo.blades.position.x) * 1.5, 1.2 + Math.random() * 1.5, fo.blades.position.z, { n: 1, color: '#bae6fd', speed: 0, up: 0, life: 1.2, size: .3, gravity: 0 }); }
        for (const bo of buttonObjs) { const near = pl.nearButton === bo.b, act = bo.b.until > sim.rt; bo.top.material.emissive.set(act ? '#22c55e' : near ? '#fde047' : '#22d3ee'); bo.tag.visible = near || act; bo.top.position.y = 1.07 - (act ? .08 : 0); }
        for (const co of cpObjs) { const on = pl.checkpoint >= co.cp.idx; co.mat.emissive.set(on ? '#4ade80' : '#64748b'); co.line.material.color.set(on ? '#4ade80' : '#94a3b8'); }
        for (const rot of turbines) rot.rotation.x += dt * .8;
        warnLights.material.emissiveIntensity = 1.5 + 2 * (Math.sin(time * 4) > 0 ? 1 : 0);
        lavaTex.offset.y += dt * .03; lavaTex.offset.x = Math.sin(time * .3) * .05;
        lava.material.emissiveIntensity = 1.3 + Math.sin(time * 1.7) * .25;
        if (Math.random() < dt * 8) parts.emit((Math.random() - .5) * 30, -1.2, sim.map.lavaZ0 + Math.random() * (sim.map.lavaZ1 - sim.map.lavaZ0), { n: 1, color: '#ff8a3d', speed: .4, up: 2.5, life: 1.6, size: .35, gravity: -.2 });
        // نقاط
        let oi = 0, ti = 0;
        for (const o of sim.map.orbs) {
            if (o.taken) continue;
            if (Math.abs(o.z - pl.z) > 90) continue;
            _q.setFromAxisAngle(_p.set(0, 1, 0), time * 2 + o.x); _m.compose(_p.set(o.x, o.y + Math.sin(time * 3 + o.z) * .12, o.z), _q, _s);
            if (o.kind === 'time') { if (ti < 8) timeMesh.setMatrixAt(ti++, _m); } else if (oi < 160) orbMesh.setMatrixAt(oi++, _m);
        }
        orbMesh.count = oi; timeMesh.count = ti; orbMesh.instanceMatrix.needsUpdate = true; timeMesh.instanceMatrix.needsUpdate = true;
        syncFx(time);

        // ---- الشخصية
        const x = pl.x, y = pl.y, z = pl.z;
        player.position.set(x, y, z);
        const yawRate = (pl.yaw - prevYaw) / Math.max(dt, 1e-3); prevYaw = pl.yaw;
        body.rotation.y = pl.yaw;
        body.rotation.z = clamp(-yawRate * .04 * Math.min(1, pl.speed / 6), -.22, .22) * .6 + body.rotation.z * .4; // ميلان بسيط بالانعطاف
        const anim = view.anim || pl.anim;
        if (animator) animator.update(dt, anim, pl.speed);
        const inv = view.invulnerable && anim !== 'victory';
        body.visible = !pl.respawning && !(inv && Math.sin(time * 28) < -.2);
        footRing.visible = !pl.respawning;
        footRing.material.opacity = .35 + .25 * Math.sin(time * 4);
        const gy = sim.groundTop(x, z);
        blobShadow.visible = !pl.respawning && gy != null && y - gy < 12; if (gy != null) { blobShadow.position.set(x, gy + .02, z); const k = clamp(1 - (y - gy) / 8, .25, 1); blobShadow.scale.setScalar(k); blobShadow.material.opacity = .28 * k; }
        shield.visible = view.shield > 0 && !pl.respawning; if (shield.visible) { shield.material.opacity = .16 + .08 * Math.sin(time * 5); shield.rotation.y += dt; }
        healGlow.intensity = Math.max(0, healGlow.intensity - dt * 8);
        if (view.buffs && view.buffs.speed && pl.speed > 3 && Math.random() < .7) parts.emit(x, y + .3 + Math.random(), z - .3, { n: 1, color: '#fde047', speed: .3, up: 0, life: .4, size: .35, gravity: 0 });
        if (anim === 'slip' && Math.random() < .6) parts.emit(x, y + .1, z, { n: 2, color: '#e0f2fe', speed: 2, up: 1, life: .4, size: .25 });
        if ((anim === 'run' || anim === 'sprint') && pl.onGround && Math.random() < (anim === 'sprint' ? .5 : .2)) parts.emit(x, y + .05, z - .2, { n: 1, color: '#cbd5e1', speed: .8, up: .6, life: .35, size: .3, gravity: 2 });
        if (pl.finished && time - lastFinishBurst > .45) { lastFinishBurst = time; for (let i = 0; i < 2; i++) parts.emit(x + (Math.random() - .5) * 14, y + 6 + Math.random() * 6, z + 2 + Math.random() * 6, { n: 40, color: ['#f472b6', '#facc15', '#60a5fa', '#4ade80'][Math.floor(Math.random() * 4)], speed: 7, up: 3, life: 1.6, size: .55, gravity: 6 }); }

        // ---- الظلام المؤقت (المسار يبقى واضح: الحواف المضيئة ما تتأثر)
        const wantDark = view.buffs && view.buffs.darkness ? (view.buffs.darkness.strength || .7) : 0;
        dark += (wantDark - dark) * (1 - Math.exp(-dt * 4));
        hemi.intensity = base.hemi * (1 - dark * .8); sun.intensity = base.sun * (1 - dark * .85); rim.intensity = base.rim * (1 + dark);
        sky.material.uniforms.dark.value = dark; scene.fog.color.copy(FOG).multiplyScalar(1 - dark * .75);
        renderer.toneMappingExposure = base.exp * (1 - dark * .25);

        // ---- الكاميرا: خلف وفوق، Damping + Look-ahead، الشخصية بالثلث السفلي
        const d = cam.distance;
        const lookAhead = clamp(pl.vz * .35, -2, 4.5);
        const tx = x * .75, ty = Math.max(y, gy ?? y - 3) + 4.1 * d, tz = z - 7.6 * d;
        const k = 1 - Math.exp(-dt * 5.5 * cam.sensitivity);
        cam.pos.x += (tx - cam.pos.x) * k; cam.pos.y += (ty - cam.pos.y) * (1 - Math.exp(-dt * 3.5 * cam.sensitivity)); cam.pos.z += (tz - cam.pos.z) * k;
        if (pl.respawning) cam.pos.set(tx, ty, tz);
        const lk = 1 - Math.exp(-dt * 7);
        cam.look.x += (x * .9 - cam.look.x) * lk; cam.look.y += (y + 1.25 - cam.look.y) * lk; cam.look.z += (z + 4 + lookAhead - cam.look.z) * lk;
        if (pl.respawning) cam.look.set(x, y + 1.25, z + 4);
        camera.position.copy(cam.pos);
        if (cam.shake > 0) { const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches ? .3 : 1; const s = cam.shake * reduce; camera.position.x += (Math.random() - .5) * s; camera.position.y += (Math.random() - .5) * s; cam.shake = Math.max(0, cam.shake - dt * 2.2); }
        camera.lookAt(cam.look);
        // الشمس والظلال تلاحق اللاعب
        sun.position.set(x - 18, y + 30, z - 12); sun.target.position.set(x, y, z + 6); sun.target.updateMatrixWorld();
        sky.position.copy(camera.position);
        parts.update(dt);
        renderer.render(scene, camera);
    }

    function disposeObj(o) {
        o.traverse(n => {
            if (n.geometry) n.geometry.dispose();
            [].concat(n.material || []).forEach(m => { if (m.map && m.map !== X.crate && !Object.values(X).includes(m.map)) m.map.dispose(); m.dispose && m.dispose(); });
        });
    }

    return {
        renderer, camera, scene,
        frame,
        /** أمر من المحرك وصل (للمؤثرات البصرية الفورية) */
        command(cmd) {
            const pl = sim.player, team = cmd.team === 'chaos' ? '#ff3d6e' : cmd.team === 'hero' ? '#4ade80' : '#a78bfa';
            parts.emit(pl.x, pl.y + 2.4, pl.z, { n: 26, color: team, speed: 4, up: 3, life: .9, size: .5, gravity: 5 });
            if (cmd.effect === 'heal') { healGlow.intensity = 14; parts.emit(pl.x, pl.y + .5, pl.z, { n: 30, color: '#4ade80', speed: 1.5, up: 4, life: 1.1, size: .45, gravity: -1 }); }
            if (cmd.effect === 'shield') parts.emit(pl.x, pl.y + 1, pl.z, { n: 40, color: '#7dd3fc', speed: 4, up: 1, life: .7, size: .45, gravity: 0 });
            if (cmd.effect === 'rescue') { parts.emit(pl.x, pl.y + 1, pl.z, { n: 50, color: '#fde047', speed: 5, up: 4, life: 1, size: .5 }); cam.shake = Math.max(cam.shake, .15); }
            if (cmd.effect === 'lowGravity' || cmd.effect === 'slowmo') parts.emit(pl.x, pl.y + 1, pl.z, { n: 50, color: '#c4b5fd', speed: 6, up: 2, life: 1.2, size: .4, gravity: 0 });
        },
        /** أثر ضربة (نيزك/مطرقة) أو ارتطام */
        impact(e) {
            const gy = sim.groundTop(e.x, e.z) ?? 0;
            parts.emit(e.x, gy + .3, e.z, { n: e.kind === 'meteor' ? 90 : 45, color: e.kind === 'meteor' ? '#ff7a1a' : '#fca5a5', speed: e.kind === 'meteor' ? 11 : 7, up: 5, life: 1, size: .6, gravity: 12, spread: 3 });
            const d = Math.hypot(sim.player.x - e.x, sim.player.z - e.z);
            cam.shake = Math.max(cam.shake, clamp((e.kind === 'meteor' ? .55 : .3) * (1 - d / 25), 0, .55));
        },
        hitFx(kind) { const pl = sim.player; parts.emit(pl.x, pl.y + 1.1, pl.z, { n: 24, color: kind === 'blocked' ? '#7dd3fc' : '#ffffff', speed: 6, up: 2, life: .45, size: .45, gravity: 4 }); cam.shake = Math.max(cam.shake, kind === 'blocked' ? .12 : .28); },
        burst(x, y, z, color, n = 30) { parts.emit(x, y, z, { n, color, speed: 5, up: 3, life: .9, size: .5 }); },
        shake(a) { cam.shake = Math.max(cam.shake, a); },
        setCharacter,
        setAccent(hex) { accent.set(hex); accentMat.emissive.set(accent); footRing.material.color.set(accent); },
        setCamera(o) { if (o.distance) cam.distance = o.distance; if (o.sensitivity) cam.sensitivity = o.sensitivity; },
        /** 'auto' | 'low' | 'medium' | 'high' | 'ultra' */
        setQuality(q) { qc.setMode(q); applyLevel(); },
        qualityInfo,
        onQuality(fn) { onQualityChange = fn; },
        snapCamera() { const pl = sim.player; cam.pos.set(pl.x * .75, pl.y + 4.1 * cam.distance, pl.z - 7.6 * cam.distance); cam.look.set(pl.x, pl.y + 1.25, pl.z + 4); },
        dispose() {
            ro.disconnect();
            if (rig && rig.dispose) rig.dispose();
            scene.traverse(o => { if (o.geometry) o.geometry.dispose(); [].concat(o.material || []).forEach(m => { for (const k in m) if (m[k] && m[k].isTexture) m[k].dispose(); m.dispose(); }); });
            renderer.dispose(); renderer.domElement.remove();
        }
    };
}
