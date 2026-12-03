/**
 * معاينة الشخصية ثلاثية الأبعاد بمحرر البروفايل (البروفايل ← «الشخصيات»).
 * نفس شخصية اللاعب بالألعاب (js/agp-vrm-characters.js — شخصيات المافيا المبنية بالكود)،
 * تلف لحالها بهدوء، وتنسحب بالإصبع/الماوس عشان تلفها، وتلوّح أول ما يتغيّر شكلها.
 * الصفحة تحتاج importmap فيه three (0.160.0) و three/addons/.
 *
 * mount(el, look) ← { set(look), dispose(), play(anim), mood(k), spin(on), rig }
 * play/mood/spin لصفحة التجربة (character-lab.html): الحركة والتعبير يثبتون بعد التلويح، وspin(false) يوقّف اللف التلقائي.
 */
import * as THREE from 'three';
import { loadModels, makeVrmRig } from './agp-vrm-characters.js';
import { loadClips } from '../games/birthday-party/rig3d.js';

const ANIMS = new URL('../games/birthday-party/anims/', import.meta.url).href;
let clipsP = null;

export function mount(el, look) {
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'low-power' });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.domElement.style.cssText = 'display:block;width:100%;height:100%;touch-action:pan-y;cursor:grab';
    el.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.add(new THREE.HemisphereLight('#ffffff', '#5a4a78', 2.1));
    const key = new THREE.DirectionalLight('#fff4e8', 1.7); key.position.set(2.5, 4, 5); scene.add(key);
    const rim = new THREE.DirectionalLight('#c9a8ff', 1.1); rim.position.set(-3, 2.5, -3); scene.add(rim);
    // أرضية: دائرة ناعمة تحت الشخصية
    const disc = new THREE.Mesh(new THREE.CircleGeometry(.75, 48).rotateX(-Math.PI / 2),
        new THREE.MeshBasicMaterial({ color: '#000000', transparent: true, opacity: .28, depthWrite: false }));
    disc.position.y = .002; scene.add(disc);

    const cam = new THREE.PerspectiveCamera(28, 1, .1, 50);
    const turn = new THREE.Group(); scene.add(turn);

    let rig = null, models = null, pending = look, dead = false, hold = { anim: 0, mood: 'smile' }, autoSpin = true;
    function build(lk) {
        if (!models) { pending = lk; return; }
        if (rig) rig.dispose();
        rig = makeVrmRig(lk && lk.girl ? models.girl : models.boy, { n: 1, look: lk });
        turn.add(rig.root);
        rig.play(3); rig.mood('laugh'); waveT = 2.4;   // تلويح أول ما يتغيّر الشكل
    }
    loadModels().then((m) => {
        if (dead) return; models = m; build(pending);
        if (!clipsP) clipsP = loadClips(ANIMS).catch(() => null);   // الوقوف والمشي المسجّلة (وإلا نسخ مكتوبة بالكود)
    });

    // السحب يلف الشخصية، وبعد ما يفلت ترجع تلف لحالها بهدوء
    let yaw = -.35, vel = 0, drag = null, idleT = 0, waveT = 0;
    const cv = renderer.domElement;
    cv.addEventListener('pointerdown', (e) => { drag = { x: e.clientX, id: e.pointerId }; cv.setPointerCapture(e.pointerId); cv.style.cursor = 'grabbing'; });
    cv.addEventListener('pointermove', (e) => { if (!drag || e.pointerId !== drag.id) return; const dx = e.clientX - drag.x; drag.x = e.clientX; yaw += dx * .012; vel = dx * .012 * 60; idleT = 0; });
    const up = () => { drag = null; cv.style.cursor = 'grab'; };
    cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);

    function size() {
        const w = el.clientWidth || 300, h = el.clientHeight || 300;
        renderer.setSize(w, h, false); cam.aspect = w / h;
        // الشخصية كاملة بالكادر (طولها ~1.65): الكاميرا تبعد أكثر لو الكادر ضيق
        const fit = Math.max(1, 1.05 / cam.aspect);
        cam.position.set(0, .92, 4.6 * fit); cam.lookAt(0, .84, 0); cam.updateProjectionMatrix();
    }
    const ro = window.ResizeObserver ? new ResizeObserver(size) : null; if (ro) ro.observe(el); else window.addEventListener('resize', size);
    size();

    const reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let last = performance.now(), raf = 0, visible = true;
    const io = window.IntersectionObserver ? new IntersectionObserver((es) => { visible = es[0].isIntersecting; if (visible && !raf) loop(); }) : null;
    if (io) io.observe(el);
    function loop() {
        raf = 0;
        if (dead || !visible || document.hidden) return;
        const now = performance.now(), dt = Math.min(.05, (now - last) / 1000); last = now;
        if (!drag) { idleT += dt; vel *= Math.exp(-dt * 4); yaw += vel * dt + (idleT > 1.5 && !reduce && autoSpin ? dt * .35 : 0); }
        turn.rotation.y = yaw;
        if (rig) {
            if (waveT > 0) { waveT -= dt; if (waveT <= 0) { rig.play(hold.anim); rig.mood(hold.mood); } }
            rig.update(dt);
        }
        renderer.render(scene, cam);
        raf = requestAnimationFrame(loop);
    }
    document.addEventListener('visibilitychange', () => { last = performance.now(); if (!document.hidden && !raf) loop(); });
    loop();

    return {
        set(lk) { build(lk); },
        play(a) { hold.anim = a; waveT = 0; if (rig) { rig.play(a); rig.mood(hold.mood); } },
        mood(k) { hold.mood = k; waveT = 0; if (rig) rig.mood(k); },
        spin(on) { autoSpin = !!on; },
        get rig() { return rig; },
        dispose() {
            dead = true; if (raf) cancelAnimationFrame(raf);
            if (ro) ro.disconnect(); if (io) io.disconnect();
            if (rig) rig.dispose();
            disc.geometry.dispose(); disc.material.dispose();
            renderer.dispose(); cv.remove();
        }
    };
}
