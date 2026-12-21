/**
 * معاينة الشخصية ثلاثية الأبعاد بمحرر البروفايل (البروفايل ← «الشخصيات»).
 * نفس شخصية اللاعب بالألعاب (js/agp-vrm-characters.js — شخصيات المافيا المبنية بالكود)،
 * تلف لحالها بهدوء، وتنسحب بالإصبع/الماوس عشان تلفها، وتلوّح أول ما يتغيّر شكلها.
 * الصفحة تحتاج importmap فيه three (0.160.0) و three/addons/.
 *
 * mount(el, look) ← { set(look), dispose(), play(anim), mood(k), spin(on), rig }
 * thumbnailer() ← { render(look, opts) → Promise<dataURL> }: صور مصغّرة حقيقية للخيارات (القصات، اللبس، الحركات...) بنفس الشخصية.
 * play/mood/spin لصفحة التجربة (character-lab.html): الحركة والتعبير يثبتون بعد التلويح، وspin(false) يوقّف اللف التلقائي.
 */
import * as THREE from 'three';
import { loadModels, makeVrmRig, CHAR_SIZE } from './agp-vrm-characters.js';
// الكاميرا تبعد بنفس نسبة حجم الشخصية (CHAR_SIZE) عشان الكادر يبقى نفسه
const aim = (cam, px, py, pz, tx, ty, tz) => { const k = CHAR_SIZE; cam.position.set(px * k, py * k, pz * k); cam.lookAt(tx * k, ty * k, tz * k); };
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
    function build(lk, quiet) {
        if (!models) { pending = lk; return; }
        if (rig) rig.dispose();
        rig = makeVrmRig(lk && lk.girl ? models.girl : models.boy, { n: 1, look: lk });
        turn.add(rig.root);
        if (quiet) { waveT = 0; rig.play(hold.anim); rig.mood(hold.mood); }   // quiet: بدون تلويح (مثل سحب منتقي اللون)
        else { rig.play(3); rig.mood('laugh'); waveT = 2.4; }   // تلويح أول ما يتغيّر الشكل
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
        aim(cam, 0, .9, 3.75 * fit, 0, .84, 0); cam.updateProjectionMatrix();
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
        set(lk, quiet) { build(lk, quiet); },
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

/**
 * صور الخيارات: يرسم الشخصية بشكل معيّن (وحركة/تعبير اختياري) ويرجع صورة PNG.
 * renderer واحد مخفي للكل، والطلبات بالدور (وحدة وحدة مع فسحة للصفحة بينها)، والصور محفوظة بالـcache حسب الطلب.
 * opts: { view: 'head'|'hair'|'bust'|'body'|'legs'|'feet', anim, t (ثانية من الحركة), mood, size }
 * stale(): لو رجعت true قبل دور الطلب ينلغى (الخيارات تغيّرت) ويرجع null.
 */
export function thumbnailer() {
    const SIZE = 192;
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true, powerPreference: 'low-power' });
    renderer.setPixelRatio(1); renderer.setSize(SIZE, SIZE, false); renderer.outputColorSpace = THREE.SRGBColorSpace;
    const scene = new THREE.Scene();
    scene.add(new THREE.HemisphereLight('#ffffff', '#5a4a78', 2.1));
    const key = new THREE.DirectionalLight('#fff4e8', 1.7); key.position.set(2.5, 4, 5); scene.add(key);
    const rim = new THREE.DirectionalLight('#c9a8ff', 1.1); rim.position.set(-3, 2.5, -3); scene.add(rim);
    const cam = new THREE.PerspectiveCamera(28, 1, .1, 50);
    const cache = new Map();
    let chain = Promise.resolve(), models = null;
    const ready = loadModels().then((m) => { models = m; if (!clipsP) clipsP = loadClips(ANIMS).catch(() => null); return clipsP; });
    function draw(look, o) {
        const rig = makeVrmRig(look && look.girl ? models.girl : models.boy, { n: 1, look });
        rig.root.rotation.y = o.yaw != null ? o.yaw : -.3; scene.add(rig.root);
        rig.play(o.anim != null ? o.anim : 0); rig.mood(o.mood || 'smile');
        const T = Math.min(1.4, o.t != null ? o.t : .6), steps = Math.max(4, Math.ceil(T / .05));   // أقل من أول رمشة (1.5ث)
        for (let i = 0; i < steps; i++) rig.update(T / steps);
        if (o.view === 'head') { cam.fov = 26; aim(cam, 0, 1.3, 1.75, 0, 1.2, 0); }           // الوجه (التعابير)
        else if (o.view === 'hair') { cam.fov = 30; aim(cam, 0, 1.3, 2.75, 0, 1.2, 0); }   // الراس كامل مع الشعر المنفوش والكتوف
        else if (o.view === 'bust') { cam.fov = 28; aim(cam, 0, 1.2, 2.55, 0, 1.08, 0); }   // الراس والكتوف (القصات والإكسسوارات)
        else if (o.view === 'legs') { cam.fov = 28; aim(cam, 0, .5, 2.2, 0, .34, 0); }    // الخصر لين الرجول (القطعة السفلية)
        else if (o.view === 'feet') { cam.fov = 24; aim(cam, 0, .3, 1.5, 0, .13, 0); }    // الحذاء
        else { cam.fov = 28; aim(cam, 0, .92, 3.4, 0, .86, 0); }                          // الجسم كامل
        cam.updateProjectionMatrix();
        renderer.render(scene, cam);
        const url = renderer.domElement.toDataURL('image/png');
        scene.remove(rig.root);
        rig.root.traverse((x) => { if (x.geometry) x.geometry.dispose(); });   // ما تتراكم بالذاكرة (المشتركة ترجع تنرفع لحالها لو انرسمت)
        rig.dispose();
        return url;
    }
    return {
        render(look, o = {}, stale) {
            const k = JSON.stringify([look, o.view, o.anim, o.t, o.mood, o.yaw]);
            if (cache.has(k)) return Promise.resolve(cache.get(k));
            const job = chain.then(() => ready).then(() => new Promise((res) => setTimeout(res, 0))).then(() => {
                if (stale && stale()) return null;
                if (cache.has(k)) return cache.get(k);
                const url = draw(look, o); cache.set(k, url); return url;
            });
            chain = job.catch(() => null);
            return job.catch(() => null);
        },
        dispose() { renderer.dispose(); cache.clear(); }
    };
}
