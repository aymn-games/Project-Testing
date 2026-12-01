// @ts-check
/**
 * CHAOS CONTROL — خريطة «THE CHAOS FACTORY» + فيزياء Arcade للشخصية.
 *
 * نقي بالكامل (بدون three ولا DOM): نفس الكود يشغّل اللعبة بالمتصفح ويشغّل اختبارات Node
 * (cc-physics.test.js يتحقق إن كل قفزة بالمسار الأساسي ممكنة بسرعة الجري والقفز الحقيقية).
 * العرض ثلاثي الأبعاد (cc-scene.js) يقرأ نفس البيانات ويرسمها — ما فيه خريطة ثانية بالرسم.
 *
 * المحاور: +Z للأمام (اتجاه خط النهاية)، +Y فوق، +X يسار الشخصية وهي ماشية للأمام.
 * الوحدات بالمتر. الأرضية الأساسية سطحها y = 0.
 *
 * الضربات: الفيزياء ما تقرر الضرر. تطلع "hit" كاقتراح، والتطبيق يمرره لـ engine.damage()
 * (cc-engine.js)، وبعدها يرجع النتيجة هنا (applyHit) عشان الدفعة والصعق تنطبق فقط لو المحرك وافق.
 */
(function (/** @type {any} */ root, factory) {
    var api = factory();
    if (typeof module === 'object' && module.exports) { module.exports = api; return; }
    /** @type {any} */ var AGP = root.AymanGamesPlatform = root.AymanGamesPlatform || {};
    AGP.chaosControl = AGP.chaosControl || {};
    AGP.chaosControl.physics = api;
}(typeof self !== 'undefined' ? self : this, function () {
    'use strict';

    // ---- ثوابت الحركة (Arcade) ----
    var P = {
        R: 0.36, H: 1.7, STEP: 0.45,
        GRAVITY: 32, JUMP_V: 12, AIR_JUMP_V: 11,          // ارتفاع القفزة ≈ 2.25م، زمنها ≈ 0.75ث
        RUN: 7.2, SPRINT_MUL: 1.42, ACCEL: 55, AIR_ACCEL: 20, ICE_ACCEL: 7, DECEL: 60,
        STAMINA_MAX: 100, STAMINA_DRAIN: 28, STAMINA_REGEN: 20,
        COYOTE: 0.11, JUMP_BUFFER: 0.13, KILL_Y: -9, LAVA_Y: -0.6
    };

    /**
     * @typedef {{x:number,y:number,z:number}} V3
     * @typedef {{
     *  id:string, kind:string, style:string, x0:number,y0:number,z0:number,x1:number,y1:number,z1:number,
     *  ox:number,oy:number,oz:number, dx:number,dy:number,dz:number,
     *  motion?: ((t:number)=>number[])|null, toggle?: ((t:number)=>{solid:boolean, warn:number})|null,
     *  solid:boolean, warn:number, surface:string, conveyor?: number[], route?: number, until?: number, zone:number, cmd?: number, tag?: string
     * }} Collider
     */

    /** @returns {Collider} */
    function box(id, kind, style, x0, y0, z0, x1, y1, z1, extra) {
        /** @type {Collider} */
        var c = { id: id, kind: kind, style: style, x0: x0, y0: y0, z0: z0, x1: x1, y1: y1, z1: z1, ox: 0, oy: 0, oz: 0, dx: 0, dy: 0, dz: 0, motion: null, toggle: null, solid: true, warn: 0, surface: 'normal', zone: 0 };
        return Object.assign(c, extra || {});
    }
    var TAU = Math.PI * 2;
    /** @param {number} t @param {number} p */
    function frac(t, p) { var f = (t / p) % 1; return f < 0 ? f + 1 : f; }
    /** @param {number} x */
    function smooth(x) { x = Math.max(0, Math.min(1, x)); return x * x * (3 - 2 * x); }

    // =====================================================================
    // بناء الخريطة
    // =====================================================================
    var ZONES = [
        { id: 1, en: 'THE WARM-UP YARD', ar: 'ساحة الإحماء', z0: -8, z1: 56, color: '#4ade80' },
        { id: 2, en: 'SLIPPERY WORKSHOP', ar: 'الورشة الزلقة', z0: 56, z1: 116, color: '#38bdf8' },
        { id: 3, en: 'THE CRUSHER HALL', ar: 'قاعة المكابس', z0: 116, z1: 184, color: '#facc15' },
        { id: 4, en: 'LAVA ENERGY CORE', ar: 'قلب الحمم', z0: 184, z1: 244, color: '#f97316' },
        { id: 5, en: 'THE FINAL GAUNTLET', ar: 'التحدي الأخير', z0: 244, z1: 312, color: '#e879f9' }
    ];

    /** @param {'easy'|'normal'|'hard'|string} difficulty */
    function buildMap(difficulty) {
        var dm = difficulty === 'easy' ? 0.8 : difficulty === 'hard' ? 1.2 : 1; // سرعة العقبات
        /** @type {Collider[]} */ var C = [];
        var route = 0;
        /** يضيف سطح على المسار الأساسي (route = ترتيبه لاختبار إمكانية القفز) */
        function main(c) { c.route = route++; C.push(c); return c; }
        function add(c) { C.push(c); return c; }
        /** @type {any[]} */ var hazards = [], fans = [], boosts = [], orbs = [], buttons = [];
        var oid = 0;
        /** @param {number} x @param {number} y @param {number} z @param {string} [kind] */
        function orb(x, y, z, kind) { orbs.push({ id: 'o' + (oid++), x: x, y: y, z: z, kind: kind || 'orb', value: kind === 'time' ? 5 : 10, taken: false }); }

        // ---------------- ZONE 1: THE WARM-UP YARD (0% – 18%)
        main(box('z1-floor', 'floor', 'start', -10, -1, -8, 10, 0, 30, { zone: 1 }));
        add(box('z1-bar1', 'wall', 'barrier', -10, 0, 12, 10, 0.6, 12.6, { zone: 1 }));
        add(box('z1-bar2a', 'wall', 'barrier', -10, 0, 19, -1, 0.6, 19.6, { zone: 1 }));
        add(box('z1-bar2b', 'wall', 'barrier', 3, 0, 19, 10, 0.6, 19.6, { zone: 1 }));
        main(box('z1-jump1', 'platform', 'platform', -6, -1, 33, 6, 0.6, 38, { zone: 1 }));
        main(box('z1-floor2', 'floor', 'floor', -10, -1, 41, 10, 0, 58, { zone: 1 }));
        hazards.push({ id: 'z1-hammer', type: 'pendulum', px: 0, py: 7, pz: 48, len: 5.6, amp: 1.1, period: 4.2 / dm, phase: 0, r: 1.0, damage: 10, zone: 1 });
        boosts.push({ id: 'z1-boost', x0: -2, z0: 52, x1: 2, z1: 54 });
        for (var i = 0; i < 4; i++) orb(-4 + i * 2.6, 1, 6 + i * 1.5);
        orb(0, 1.6, 35.5); orb(-4, 1.6, 35.5); orb(4, 1.6, 35.5);

        // ---------------- ZONE 2: SLIPPERY WORKSHOP (18% – 38%)
        main(box('z2-ice', 'floor', 'ice', -10, -1, 58, 10, 0, 70, { zone: 2, surface: 'ice' }));
        [[72, 76, 0], [77.5, 81.5, Math.PI], [83, 87, Math.PI / 2]].forEach(function (m, k) {
            var per = 5 / dm, ph = m[2];
            main(box('z2-mover' + k, 'mover', 'mover', -2.6, -0.6, m[0], 2.6, 0, m[1], { zone: 2, motion: function (t) { return [Math.sin(t * TAU / per + ph) * 5, 0, 0]; } }));
        });
        main(box('z2-floor', 'floor', 'floor', -10, -1, 88, 10, 0, 116, { zone: 2 }));
        fans.push({ id: 'z2-fan', x0: -10, z0: 92, x1: 10, z1: 100, fx: -5.2, fz: 0, period: 4 / dm, duty: 0.55, zone: 2 });
        // جدار بأبواب تنفتح وتنقفل بتوقيت واضح + زر (E) يفتحها 4 ثواني
        add(box('z2-wallA', 'wall', 'wall', -10, 0, 106, -6, 4, 107, { zone: 2 }));
        add(box('z2-wallB', 'wall', 'wall', -2, 0, 106, 2, 4, 107, { zone: 2 }));
        add(box('z2-wallC', 'wall', 'wall', 6, 0, 106, 10, 4, 107, { zone: 2 }));
        [[-6, -2, 0], [2, 6, 0.5]].forEach(function (d, k) {
            var per = 5 / dm;
            add(box('z2-door' + k, 'door', 'door', d[0], 0, 106, d[1], 4, 107, {
                zone: 2, tag: 'door',
                motion: function (t) {
                    var f = frac(t / per + d[2], 1); // 0..0.5 مفتوح، 0.5..1 مقفول (مع انتقال)
                    var open = f < 0.42 ? 1 : f < 0.5 ? 1 - smooth((f - 0.42) / 0.08) : f < 0.92 ? 0 : smooth((f - 0.92) / 0.08);
                    return [0, open * 4.3, 0];
                }
            }));
        });
        buttons.push({ id: 'z2-btn', x: 8, y: 0, z: 103, label: 'افتح الأبواب', action: 'doors', holdSec: 4, until: 0, zone: 2 });
        orb(-6, 1, 64); orb(6, 1, 66); orb(0, 1, 95); orb(-4, 1, 111); orb(4, 1, 111);

        // ---------------- ZONE 3: THE CRUSHER HALL (38% – 61%)
        main(box('z3-floorA', 'floor', 'floor', -10, -1, 116, 10, 0, 120, { zone: 3 }));
        main(box('z3-convL', 'floor', 'conveyor', -10, -1, 120, 0, 0, 132, { zone: 3, surface: 'conveyor', conveyor: [0, -3.2 * dm] }));
        add(box('z3-convR', 'floor', 'conveyor', 0, -1, 120, 10, 0, 132, { zone: 3, surface: 'conveyor', conveyor: [0, 2.2] }));
        main(box('z3-floorB', 'floor', 'floor', -10, -1, 132, 10, 0, 184, { zone: 3 }));
        // مكابس صناعية: 3 مسارات × صفين، تحذير أرضي قبل السقوط
        [[136, 141, 0], [144, 149, 0.5]].forEach(function (row, r) {
            [[-10, -4.2], [-4.2, 1.6], [1.6, 7.4]].forEach(function (lane, l) {
                var per = 3.2 / dm, ph = row[2] + l * 0.33;
                add(box('z3-press' + r + l, 'piston', 'piston', lane[0], 0, row[0], lane[1], 3.2, row[1], {
                    zone: 3, tag: 'piston',
                    motion: pistonMotion(per, ph, 4.2)
                }));
            });
        });
        // مسار اختياري أصعب: ممشى مرتفع على الجنب فيه نقاط وكريستالة وقت
        add(box('z3-step', 'platform', 'catwalk', 7.6, 0, 130, 10, 1.1, 133, { zone: 3 }));
        add(box('z3-catwalk', 'platform', 'catwalk', 7.6, 0, 133, 10, 2.2, 152, { zone: 3 }));
        orb(8.8, 3.2, 137); orb(8.8, 3.2, 141); orb(8.8, 3.2, 145); orb(8.8, 3.3, 150, 'time');
        hazards.push({ id: 'z3-hammer1', type: 'pendulum', px: -3, py: 7.4, pz: 158, len: 6, amp: 1.2, period: 3.6 / dm, phase: 0, r: 1.1, damage: 12, zone: 3 });
        hazards.push({ id: 'z3-hammer2', type: 'pendulum', px: 3, py: 7.4, pz: 165, len: 6, amp: 1.2, period: 3.2 / dm, phase: 0.5, r: 1.1, damage: 12, zone: 3 });
        [-6, 0, 6].forEach(function (x, k) {
            hazards.push({ id: 'z3-ball' + k, type: 'roller', x: x, z0: 181, z1: 167, r: 1.1, speed: 6.5 * dm, phase: k / 3, damage: 10, zone: 3 });
        });
        orb(0, 1, 154); orb(-6, 1, 171); orb(6, 1, 175);

        // ---------------- ZONE 4: LAVA ENERGY CORE (61% – 81%)
        main(box('z4-safe', 'floor', 'safe', -10, -1, 184, 10, 0, 188, { zone: 4 }));
        main(box('z4-i1', 'platform', 'island', -2, -1.2, 191, 2, 0, 195, { zone: 4 }));
        main(box('z4-i2', 'platform', 'island', 0, -1.2, 198, 4, 0, 202, { zone: 4 }));
        main(box('z4-i3', 'platform', 'island', -3, -1.2, 205, 1, 0, 209, { zone: 4 }));
        buttons.push({ id: 'z4-switch', x: -2.4, y: 0, z: 207.5, label: 'ثبّت الجسور', action: 'bridges', holdSec: 6, until: 0, zone: 4 });
        [0, 1, 2].forEach(function (k) {
            var per = 4.5 / dm, ph = k / 3;
            main(box('z4-bridge' + k, 'bridge', 'blink', -1.5, -0.5, 209 + k * 4, 1.5, 0, 213 + k * 4, {
                zone: 4, tag: 'blink',
                toggle: function (t) {
                    var f = frac(t / per + ph, 1);
                    return { solid: f < 0.67, warn: f > 0.48 && f < 0.67 ? 1 : 0 };
                }
            }));
        });
        main(box('z4-i4', 'platform', 'island', -6, -1.2, 223, 6, 0, 236, { zone: 4 }));
        hazards.push({ id: 'z4-beam', type: 'sweeper', cx: 0, cy: 0.55, cz: 229.5, len: 5.8, speed: 1.6 * dm, phase: 0, half: 0.35, damage: 12, zone: 4 });
        main(box('z4-i5', 'platform', 'island', -2, -1.2, 239, 2, 0.8, 242, { zone: 4 }));
        // مسار أصعب: جزر عالية فيها كريستالة وقت
        add(box('z4-h1', 'platform', 'high', 5.5, -1, 191.5, 8.5, 1.4, 194.5, { zone: 4 }));
        add(box('z4-h2', 'platform', 'high', 6.5, -1, 198.5, 9.5, 2.4, 201.5, { zone: 4 }));
        add(box('z4-h3', 'platform', 'high', 4, -1, 205.5, 7, 1.6, 208.5, { zone: 4 }));
        orb(7, 2.6, 193); orb(8, 3.6, 200, 'time'); orb(5.5, 2.8, 207); orb(0, 1, 193); orb(2, 1, 200); orb(0, 1, 226); orb(0, 2, 240.5);

        // ---------------- ZONE 5: THE FINAL GAUNTLET (81% – 100%)
        main(box('z5-floor', 'floor', 'floor', -10, -1, 244, 10, 0, 266, { zone: 5 }));
        hazards.push({ id: 'z5-sweeper', type: 'sweeper', cx: 0, cy: 0.55, cz: 256, len: 8, speed: 1.25 * dm, phase: Math.PI / 2, half: 0.4, damage: 12, zone: 5 });
        [[268, 272, 0], [274, 278, Math.PI]].forEach(function (m, k) {
            var per = 3.6 / dm, ph = m[2];
            main(box('z5-lift' + k, 'mover', 'mover', -3, -0.6, m[0], 3, 0, m[1], { zone: 5, motion: function (t) { return [0, Math.sin(t * TAU / per + ph) * 1.1, 0]; } }));
        });
        main(box('z5-final', 'floor', 'final', -10, -1, 280, 10, 0, 312, { zone: 5 }));
        [[-10, -3.4], [-3.4, 3.4], [3.4, 10]].forEach(function (lane, l) {
            var per = 3 / dm;
            add(box('z5-press' + l, 'piston', 'piston', lane[0], 0, 283, lane[1], 3.2, 287, { zone: 5, tag: 'piston', motion: pistonMotion(per, l * 0.33, 4.2) }));
        });
        boosts.push({ id: 'z5-boost', x0: -2, z0: 290, x1: 2, z1: 292 });
        orb(-5, 1, 250); orb(5, 1, 262); orb(0, 1.8, 270); orb(0, 1.8, 276); orb(0, 1, 295);

        var checkpoints = [
            { idx: 0, x: 0, y: 0, z: 0 },
            { idx: 1, x: 0, y: 0, z: 56 },
            { idx: 2, x: 0, y: 0, z: 114 },
            { idx: 3, x: 0, y: 0, z: 185.5 },
            { idx: 4, x: 0, y: 0, z: 246.5 }
        ];
        return {
            colliders: C, hazards: hazards, fans: fans, boosts: boosts, orbs: orbs, buttons: buttons, checkpoints: checkpoints,
            zones: ZONES, startZ: 0, finishZ: 302, lavaZ0: 188, lavaZ1: 244, width: 20, length: 312, difficulty: dm
        };
    }

    /**
     * مكبس: فوق (راحة) ← تحذير ← ضربة سريعة لتحت ← يبقى ← يرتفع
     * @param {number} per @param {number} ph @param {number} lift
     */
    function pistonMotion(per, ph, lift) {
        return function (/** @type {number} */ t) {
            var f = frac(t / per + ph, 1), y;
            if (f < 0.5) y = lift;                                  // فوق
            else if (f < 0.68) y = lift;                            // تحذير (العرض يقرأ phase)
            else if (f < 0.74) y = lift * (1 - smooth((f - 0.68) / 0.06)); // ضربة
            else if (f < 0.88) y = 0;                               // تحت
            else y = lift * smooth((f - 0.88) / 0.12);              // يرتفع
            return [0, y, 0];
        };
    }
    // =====================================================================
    // المحاكاة
    // =====================================================================
    /**
     * @param {{ difficulty?: string, speedMul?: number, maxStunSec?: number }} [opts]
     */
    function createSim(opts) {
        opts = Object.assign({}, opts || {});
        var map = buildMap(opts.difficulty || 'normal');
        var speedMul = opts.speedMul || 1, maxStun = opts.maxStunSec == null ? 1.5 : opts.maxStunSec;
        var t = 0, rt = 0; // t = ساعة العقبات (تتأثر بالتبطيء والصعوبة)، rt = الوقت الحقيقي
        var spawnSeq = 0;
        /** @type {any[]} */ var events = [];
        var pl = {
            x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, kx: 0, kz: 0, yaw: 0, onGround: true, ground: /** @type {Collider|null} */ (null),
            coyote: 0, jumpBuf: 0, airJumps: 0, jumpHeld: false, stamina: P.STAMINA_MAX, stunUntil: 0, hitAt: -9, landAt: -9, slipping: false,
            respawnAt: 0, respawning: false, checkpoint: 0, lastSafe: { x: 0, y: 0, z: 0 }, safeT: 0, boostUntil: 0, finished: false, anim: 'idle', speed: 0, frozen: false,
            nearButton: /** @type {any} */ (null)
        };
        /** @type {Record<string, number>} */ var hitCooldown = {};
        // مؤثرات مولّدة من الأحداث (للفيزياء والعرض)
        /** @type {{icePatches:any[], winds:any[], strikes:any[], boulders:any[], pads:any[], fakes:any[], boxes:any[]}} */
        var fx = { icePatches: [], winds: [], strikes: [], boulders: [], pads: [], fakes: [], boxes: [] };
        var buffs = { speed: 0, doubleJump: false, slowmo: 1, magnet: 0, lowGravity: 1 };
        var doorsHoldUntil = 0, bridgesHoldUntil = 0;

        function updateColliders() {
            for (var i = 0; i < map.colliders.length; i++) {
                var c = map.colliders[i];
                if (c.motion) {
                    var o = c.motion(t);
                    if (c.tag === 'door' && rt < doorsHoldUntil) o = [0, Math.max(o[1], 4.3), 0];
                    c.dx = o[0] - c.ox; c.dy = o[1] - c.oy; c.dz = o[2] - c.oz; c.ox = o[0]; c.oy = o[1]; c.oz = o[2];
                    if (c.tag === 'piston') { var f = c.motion(t + 0.6); c.warn = c.oy > 4 && f[1] < 4 ? 1 : 0; }
                }
                if (c.toggle) {
                    var s = c.toggle(t);
                    if (rt < bridgesHoldUntil) s = { solid: true, warn: 0 };
                    c.solid = s.solid; c.warn = s.warn;
                }
            }
        }
        /** @param {Collider} c */
        function bx(c) { return { x0: c.x0 + c.ox, y0: c.y0 + c.oy, z0: c.z0 + c.oz, x1: c.x1 + c.ox, y1: c.y1 + c.oy, z1: c.z1 + c.oz }; }
        /** @param {number} px @param {number} py @param {number} pz @param {Collider} c */
        function overlaps(px, py, pz, c) {
            var b = bx(c), e = 1e-4;
            return px + P.R > b.x0 + e && px - P.R < b.x1 - e && pz + P.R > b.z0 + e && pz - P.R < b.z1 - e && py + P.H > b.y0 + e && py < b.y1 - e;
        }

        /** @param {number} h خطوة فرعية @param {any} input */
        function stepPlayer(h, input) {
            if (pl.respawning) {
                if (rt >= pl.respawnAt) { pl.respawning = false; events.push({ type: 'respawned', checkpoint: pl.checkpoint }); }
                return;
            }
            if (pl.finished || pl.frozen) { pl.vx *= 0.9; pl.vz *= 0.9; }
            var stunned = rt < pl.stunUntil;
            var ix = 0, iz = 0;
            if (!stunned && !pl.finished && !pl.frozen) {
                ix = (input.left ? 1 : 0) - (input.right ? 1 : 0);
                iz = (input.forward ? 1 : 0) - (input.back ? 1 : 0);
                if (input.autoRun && !input.back && iz === 0) iz = 1;
            }
            var il = Math.hypot(ix, iz); if (il > 1) { ix /= il; iz /= il; }
            var sprint = !!input.sprint && il > 0.1 && pl.stamina > 2 && !stunned;
            pl.stamina = Math.max(0, Math.min(P.STAMINA_MAX, pl.stamina + (sprint ? -P.STAMINA_DRAIN : P.STAMINA_REGEN * (pl.onGround ? 1 : 0.5)) * h));
            var maxV = P.RUN * speedMul * (sprint ? P.SPRINT_MUL : 1) * (1 + buffs.speed) * (rt < pl.boostUntil ? 1.35 : 1);
            var surf = pl.onGround && pl.ground ? pl.ground.surface : 'air';
            var onIce = surf === 'ice' || (pl.onGround && inIcePatch(pl.x, pl.z));
            var acc = !pl.onGround ? P.AIR_ACCEL : onIce ? P.ICE_ACCEL : (il > 0.1 ? P.ACCEL : P.DECEL);
            var tvx = ix * maxV, tvz = iz * maxV;
            var ddx = tvx - pl.vx, ddz = tvz - pl.vz, dl = Math.hypot(ddx, ddz), lim = acc * h;
            if (dl > lim) { ddx *= lim / dl; ddz *= lim / dl; }
            pl.vx += ddx; pl.vz += ddz;
            pl.slipping = onIce && Math.hypot(pl.vx, pl.vz) > 2 && (il < 0.1 || (pl.vx * ix + pl.vz * iz) < 0.5 * Math.hypot(pl.vx, pl.vz));

            // قفز: buffer + coyote + قفزة إضافية (Double Jump)
            if (input.jumpPressed) { pl.jumpBuf = P.JUMP_BUFFER; input.jumpPressed = false; }
            if (pl.jumpBuf > 0 && !stunned && !pl.finished) {
                if (pl.onGround || pl.coyote > 0) { pl.vy = P.JUMP_V * (buffs.lowGravity < 1 ? 0.95 : 1); pl.onGround = false; pl.coyote = 0; pl.jumpBuf = 0; pl.jumpHeld = true; events.push({ type: 'jump' }); }
                else if (buffs.doubleJump && pl.airJumps < 1) { pl.vy = P.AIR_JUMP_V; pl.airJumps++; pl.jumpBuf = 0; pl.jumpHeld = true; events.push({ type: 'jump', double: true }); }
            }
            pl.jumpBuf = Math.max(0, pl.jumpBuf - h);
            if (pl.jumpHeld && !input.jump && pl.vy > 3) { pl.vy *= 0.6; pl.jumpHeld = false; } // ارتفاع متغير حسب مدة الضغط
            if (!input.jump) pl.jumpHeld = false;

            var g = P.GRAVITY * buffs.lowGravity;
            pl.vy = Math.max(-40, pl.vy - g * h);

            // دفعات خارجية: مراوح، رياح، سير ناقل، ارتداد ضربة
            var ex = pl.kx, ez = pl.kz;
            var k = Math.exp(-h * 5); pl.kx *= k; pl.kz *= k;
            for (var i = 0; i < map.fans.length; i++) {
                var fn = map.fans[i];
                if (fanOn(fn) && pl.x > fn.x0 && pl.x < fn.x1 && pl.z > fn.z0 && pl.z < fn.z1 && pl.y < 4) { ex += fn.fx; ez += fn.fz; }
            }
            for (var w = 0; w < fx.winds.length; w++) { var wd = fx.winds[w]; if (rt >= wd.start && rt < wd.until) { ex += wd.dx * wd.power; ez += wd.dz * wd.power; } }
            if (pl.onGround && pl.ground && pl.ground.conveyor) { ex += pl.ground.conveyor[0]; ez += pl.ground.conveyor[1]; }

            // الحمل مع المنصة المتحركة
            if (pl.onGround && pl.ground && (pl.ground.dx || pl.ground.dy || pl.ground.dz)) { pl.x += pl.ground.dx; pl.z += pl.ground.dz; if (pl.ground.dy > 0) pl.y += pl.ground.dy; }

            var wasGround = pl.onGround, vyBefore = pl.vy;
            moveAxis('x', (pl.vx + ex) * h);
            moveAxis('z', (pl.vz + ez) * h);
            pl.onGround = false; pl.ground = null;
            moveAxis('y', pl.vy * h);
            if (!pl.onGround && wasGround && pl.vy <= 0) {
                // التصاق بالأرض مع المنصات النازلة (ما يطير اللاعب عن منصة تنزل)
                if (probeGround(0.12)) { pl.onGround = true; pl.vy = 0; }
            }
            depenetrate();
            var gnd = /** @type {Collider|null} */ (pl.ground);
            if (pl.onGround) {
                if (!wasGround && vyBefore < -6) { pl.landAt = rt; events.push({ type: 'land', impact: -vyBefore }); }
                pl.coyote = P.COYOTE; pl.airJumps = 0;
                if (gnd && gnd.kind !== 'mover' && gnd.kind !== 'bridge' && gnd.kind !== 'spawned' && !gnd.motion) { pl.safeT += h; if (pl.safeT > 0.3) { pl.lastSafe = { x: pl.x, y: pl.y, z: pl.z }; } }
            } else { pl.coyote = Math.max(0, pl.coyote - h); pl.safeT = 0; }
            var sp = Math.hypot(pl.vx, pl.vz);
            if (sp > 0.6 && !stunned) { var target = Math.atan2(pl.vx, pl.vz), d = target - pl.yaw; while (d > Math.PI) d -= TAU; while (d < -Math.PI) d += TAU; pl.yaw += d * Math.min(1, h * 14); }
            pl.speed = sp;
        }

        /** @param {'x'|'y'|'z'} axis @param {number} d */
        function moveAxis(axis, d) {
            if (!d) return;
            var steps = Math.max(1, Math.ceil(Math.abs(d) / 0.3)), s = d / steps;
            for (var n = 0; n < steps; n++) {
                var prev = /** @type {any} */ (pl)[axis];
                /** @type {any} */ (pl)[axis] += s;
                for (var i = 0; i < map.colliders.length; i++) {
                    var c = map.colliders[i];
                    if (!c.solid || !overlaps(pl.x, pl.y, pl.z, c)) continue;
                    var b = bx(c);
                    // كنا داخله أصلاً (عقبة متحركة دخلت فينا) → depenetrate يتولاها
                    if (axis === 'y' ? (s < 0 ? prev < b.y1 - 0.06 : prev + P.H > b.y0 + 0.06)
                        : axis === 'x' ? (s > 0 ? prev + P.R > b.x0 + 0.02 : prev - P.R < b.x1 - 0.02)
                        : (s > 0 ? prev + P.R > b.z0 + 0.02 : prev - P.R < b.z1 - 0.02)) continue;
                    if (axis === 'y') {
                        if (s < 0) { pl.y = b.y1; pl.vy = 0; pl.onGround = true; pl.ground = c; }
                        else { pl.y = b.y0 - P.H; if (pl.vy > 0) pl.vy = 0; }
                    } else {
                        // درجة صغيرة: نطلع فوقها بدل ما نوقف
                        var rise = b.y1 - pl.y;
                        if (rise > 0 && rise <= P.STEP && (pl.onGround || pl.coyote > 0) && !blockedAt(pl.x, b.y1 + 0.01, pl.z)) { pl.y = b.y1 + 0.001; continue; }
                        if (axis === 'x') { pl.x = s > 0 ? b.x0 - P.R : b.x1 + P.R; pl.vx = 0; }
                        else { pl.z = s > 0 ? b.z0 - P.R : b.z1 + P.R; pl.vz = 0; }
                        return;
                    }
                }
            }
        }
        /** @param {number} x @param {number} y @param {number} z */
        function blockedAt(x, y, z) { for (var i = 0; i < map.colliders.length; i++) { var c = map.colliders[i]; if (c.solid && overlaps(x, y, z, c)) return true; } return false; }
        /** @param {number} dist */
        function probeGround(dist) {
            for (var i = 0; i < map.colliders.length; i++) {
                var c = map.colliders[i]; if (!c.solid) continue;
                var b = bx(c);
                if (pl.x + P.R > b.x0 && pl.x - P.R < b.x1 && pl.z + P.R > b.z0 && pl.z - P.R < b.z1 && pl.y >= b.y1 - 0.05 && pl.y - b.y1 <= dist) { pl.y = b.y1; pl.ground = c; return true; }
            }
            return false;
        }
        /** عقبات متحركة دخلت في اللاعب (أبواب، مكابس، منصات جانبية) → ندفعه لأقرب جهة */
        function depenetrate() {
            for (var i = 0; i < map.colliders.length; i++) {
                var c = map.colliders[i];
                if (!c.solid || !overlaps(pl.x, pl.y, pl.z, c)) continue;
                var b = bx(c);
                if (c.tag === 'piston' && c.dy < 0) {
                    // المكبس نزل على اللاعب = ضربة + نطلّعه للأمام أو للخلف
                    var front = (b.z1 + P.R + 0.05) - pl.z, back = pl.z - (b.z0 - P.R - 0.05);
                    pl.z = front < back ? b.z1 + P.R + 0.05 : b.z0 - P.R - 0.05;
                    proposeHit(c.id, 20, { x: 0, z: front < back ? 1 : -1 }, 0.6, null, 'crusher');
                    continue;
                }
                var pens = [
                    { a: 'x', v: b.x0 - P.R - 0.001, d: Math.abs(pl.x - (b.x0 - P.R)) }, { a: 'x', v: b.x1 + P.R + 0.001, d: Math.abs(b.x1 + P.R - pl.x) },
                    { a: 'z', v: b.z0 - P.R - 0.001, d: Math.abs(pl.z - (b.z0 - P.R)) }, { a: 'z', v: b.z1 + P.R + 0.001, d: Math.abs(b.z1 + P.R - pl.z) },
                    { a: 'y', v: b.y1, d: Math.abs(b.y1 - pl.y) }
                ];
                pens.sort(function (p1, p2) { return p1.d - p2.d; });
                var best = pens[0];
                /** @type {any} */ (pl)[best.a] = best.v;
                if (best.a === 'y') { pl.vy = Math.max(0, pl.vy); pl.onGround = true; pl.ground = c; }
            }
        }

        /** @param {number} x @param {number} z */
        function inIcePatch(x, z) { for (var i = 0; i < fx.icePatches.length; i++) { var p = fx.icePatches[i]; if (rt < p.until && Math.hypot(x - p.x, z - p.z) < p.r) return true; } return false; }
        /** @param {any} f */
        function fanOn(f) { return frac(t / f.period, 1) < f.duty; }

        /**
         * اقتراح ضربة — ينطبق فقط بعد ما المحرك يوافق (applyHit)
         * @param {string} src @param {number} dmg @param {{x:number,z:number}} dir @param {number} stun @param {number|null} cmd @param {string} cause
         */
        function proposeHit(src, dmg, dir, stun, cmd, cause) {
            if ((hitCooldown[src] || -9) > rt) return;
            hitCooldown[src] = rt + 0.9;
            events.push({ type: 'hit', amount: dmg, dir: dir, stun: Math.min(stun, maxStun), commandId: cmd, cause: cause, source: src });
        }
        /** المحرك وافق على الضربة: دفعة + صعق قصير (بسقف maxStun) @param {any} hit @param {{blocked:boolean, protectedHit:boolean, applied:number}} res */
        function applyHit(hit, res) {
            if (res.protectedHit) return;
            var power = res.blocked ? 4 : 9;
            var l = Math.hypot(hit.dir.x, hit.dir.z) || 1;
            pl.kx = hit.dir.x / l * power; pl.kz = hit.dir.z / l * power;
            pl.vy = Math.max(pl.vy, res.blocked ? 3 : 6); pl.onGround = false;
            if (!res.blocked) { pl.stunUntil = rt + Math.min(hit.stun, maxStun); pl.hitAt = rt; }
        }

        function checkHazards() {
            if (pl.respawning || pl.finished) return;
            var cx = pl.x, cz = pl.z, yLo = pl.y + 0.2, yHi = pl.y + P.H - 0.15;
            for (var i = 0; i < map.hazards.length; i++) {
                var hz = map.hazards[i];
                if (hz.type === 'pendulum') {
                    var p = pendulumPos(hz);
                    var dy = Math.max(yLo, Math.min(yHi, p.y)) - p.y;
                    if (Math.hypot(cx - p.x, cz - p.z, dy) < hz.r + P.R) proposeHit(hz.id, hz.damage, { x: Math.sign(cx - p.x) || 1, z: -0.3 }, 0.7, null, 'hammer');
                } else if (hz.type === 'roller') {
                    var bp = rollerPos(hz);
                    if (bp.visible && Math.hypot(cx - bp.x, cz - bp.z) < hz.r + P.R && yLo < hz.r * 2) proposeHit(hz.id, hz.damage, { x: Math.sign(cx - bp.x) * 0.6 || 0.6, z: -1 }, 0.6, null, 'ball');
                } else if (hz.type === 'sweeper') {
                    var a = sweeperAngle(hz), ux = Math.cos(a), uz = Math.sin(a);
                    var rx = cx - hz.cx, rz = cz - hz.cz, proj = rx * ux + rz * uz;
                    if (Math.abs(proj) <= hz.len) {
                        var perp = Math.abs(-rx * uz + rz * ux);
                        if (perp < hz.half + P.R && yLo - 0.2 < hz.cy + hz.half && yHi > hz.cy - hz.half) {
                            var tdir = { x: -uz * Math.sign(proj || 1), z: ux * Math.sign(proj || 1) };
                            proposeHit(hz.id, hz.damage, tdir, 0.5, null, 'sweeper');
                        }
                    }
                }
            }
            for (var s = fx.strikes.length - 1; s >= 0; s--) {
                var st = fx.strikes[s];
                if (!st.done && rt >= st.at) {
                    st.done = true; st.hitAt = rt;
                    events.push({ type: 'strike', kind: st.kind, x: st.x, z: st.z, r: st.r, commandId: st.cmd });
                    if (Math.hypot(cx - st.x, cz - st.z) < st.r + P.R && pl.y < 3) proposeHit('strike' + st.id, st.damage, { x: cx - st.x || 0.1, z: cz - st.z || 0.1 }, st.kind === 'meteor' ? 1.0 : 0.7, st.cmd, st.kind);
                }
                if (st.done && rt - st.hitAt > 1.2) fx.strikes.splice(s, 1);
            }
            for (var b = fx.boulders.length - 1; b >= 0; b--) {
                var bo = fx.boulders[b];
                if (rt >= bo.start) { bo.z += bo.vz * (bo._h || 0); bo.rot += bo.vz * (bo._h || 0) / bo.r; }
                if (rt >= bo.start && Math.hypot(cx - bo.x, cz - bo.z) < bo.r + P.R && pl.y < bo.r * 2) proposeHit('boulder' + bo.id, bo.damage, { x: Math.sign(cx - bo.x) * 0.5 || 0.5, z: -1 }, 0.6, bo.cmd, 'boulder');
                if (rt > bo.until || bo.z < -20) fx.boulders.splice(b, 1);
            }
        }

        /** @param {any} hz */
        function pendulumPos(hz) { var a = Math.sin(t * TAU / hz.period + hz.phase * TAU) * hz.amp; return { x: hz.px + Math.sin(a) * hz.len, y: hz.py - Math.cos(a) * hz.len, z: hz.pz, angle: a }; }
        /** @param {any} hz */
        function rollerPos(hz) { var L = hz.z0 - hz.z1, d = frac(t * hz.speed / L + hz.phase, 1) * L; return { x: hz.x, y: hz.r, z: hz.z0 - d, visible: d > 0.3 && d < L - 0.3, roll: (t * hz.speed) / hz.r }; }
        /** @param {any} hz */
        function sweeperAngle(hz) { return t * hz.speed + hz.phase; }

        function triggers() {
            if (pl.respawning) return;
            // نقاط الحفظ
            for (var i = map.checkpoints.length - 1; i > pl.checkpoint; i--) {
                if (pl.z >= map.checkpoints[i].z && pl.onGround) { pl.checkpoint = i; events.push({ type: 'checkpoint', idx: i }); break; }
            }
            if (!pl.finished && pl.z >= map.finishZ && pl.y > -1) { pl.finished = true; events.push({ type: 'finish' }); }
            // نقاط وكريستالات وقت
            var magR = buffs.magnet;
            for (var o = 0; o < map.orbs.length; o++) {
                var ob = map.orbs[o]; if (ob.taken) continue;
                var d = Math.hypot(pl.x - ob.x, (pl.y + 1) - ob.y, pl.z - ob.z);
                if (magR > 0 && ob.kind !== 'time' && d < magR) { var k = Math.min(1, 0.08 + 6 / Math.max(d, 1) * 0.02); ob.x += (pl.x - ob.x) * k; ob.y += (pl.y + 1 - ob.y) * k; ob.z += (pl.z - ob.z) * k; }
                if (d < 1.1) { ob.taken = true; events.push({ type: 'orb', kind: ob.kind, value: ob.value, id: ob.id }); }
            }
            for (var bxI = fx.boxes.length - 1; bxI >= 0; bxI--) {
                var bb = fx.boxes[bxI];
                if (rt > bb.until) { fx.boxes.splice(bxI, 1); continue; }
                if (!bb.taken && Math.hypot(pl.x - bb.x, pl.z - bb.z) < 1.3 && pl.y < 2) { bb.taken = true; events.push({ type: 'orb', kind: 'box', value: 25, id: bb.id }); fx.boxes.splice(bxI, 1); }
            }
            // بوابات السرعة ومنصات الاختصار
            for (var bi = 0; bi < map.boosts.length; bi++) { var bs = map.boosts[bi]; if (pl.onGround && pl.x > bs.x0 && pl.x < bs.x1 && pl.z > bs.z0 && pl.z < bs.z1) { if (rt > pl.boostUntil - 1) events.push({ type: 'boost' }); pl.boostUntil = rt + 1.5; } }
            for (var pi = fx.pads.length - 1; pi >= 0; pi--) {
                var pd = fx.pads[pi]; if (rt > pd.until) { fx.pads.splice(pi, 1); continue; }
                if (pl.onGround && Math.abs(pl.x - pd.x) < 1.6 && Math.abs(pl.z - pd.z) < 1.6) { pl.vy = 15; pl.vz = 15; pl.onGround = false; events.push({ type: 'launch' }); }
            }
            // أزرار التفاعل (E)
            pl.nearButton = null;
            for (var u = 0; u < map.buttons.length; u++) { var bt = map.buttons[u]; if (Math.hypot(pl.x - bt.x, pl.z - bt.z) < 2.2 && Math.abs(pl.y - bt.y) < 1.5) pl.nearButton = bt; }
            // السقوط / الحمم
            var inLava = pl.z > map.lavaZ0 && pl.z < map.lavaZ1 && pl.y < P.LAVA_Y;
            if (pl.y < P.KILL_Y || inLava) { events.push({ type: 'fell', lava: inLava }); startRespawn(2.5); }
        }

        /** @param {number} delay */
        function startRespawn(delay) {
            var cp = map.checkpoints[pl.checkpoint];
            pl.respawning = true; pl.respawnAt = rt + delay;
            pl.x = cp.x; pl.y = cp.y; pl.z = cp.z; pl.vx = pl.vy = pl.vz = pl.kx = pl.kz = 0; pl.yaw = 0; pl.stunUntil = 0;
            pl.onGround = true; pl.ground = null; pl.lastSafe = { x: cp.x, y: cp.y, z: cp.z };
        }

        function anim() {
            if (pl.respawning) return 'respawn';
            if (pl.finished) return 'victory';
            if (rt < pl.stunUntil) return rt - pl.hitAt < 0.35 ? 'hit' : 'stun';
            if (!pl.onGround) return pl.vy > 1.5 ? 'jump' : 'fall';
            if (rt - pl.landAt < 0.16) return 'land';
            if (pl.slipping) return 'slip';
            if (pl.speed > P.RUN * speedMul * 1.15) return 'sprint';
            if (pl.speed > 3.2) return 'run';
            if (pl.speed > 0.5) return 'walk';
            return 'idle';
        }

        var api = {
            map: map, player: pl, fx: fx, P: P,
            get t() { return t; }, get rt() { return rt; },
            /**
             * @param {number} dt @param {any} input @param {{ speed?: number, doubleJump?: boolean, slowmo?: number, magnet?: number, lowGravity?: number }} [b]
             */
            step: function (dt, input, b) {
                dt = Math.min(Math.max(dt, 0), 1 / 20);
                b = b || {};
                buffs.speed = b.speed || 0; buffs.doubleJump = !!b.doubleJump; buffs.slowmo = b.slowmo || 1; buffs.magnet = b.magnet || 0; buffs.lowGravity = b.lowGravity || 1;
                var n = Math.max(1, Math.ceil(dt / (1 / 120))), h = dt / n;
                for (var i = 0; i < n; i++) {
                    rt += h; t += h * buffs.slowmo;
                    updateColliders();
                    for (var q = 0; q < fx.boulders.length; q++) fx.boulders[q]._h = h * buffs.slowmo;
                    stepPlayer(h, input);
                    checkHazards();
                    triggers();
                }
                // تنظيف المؤثرات المنتهية
                fx.icePatches = fx.icePatches.filter(function (p) { return rt < p.until; });
                fx.winds = fx.winds.filter(function (w) { return rt < w.until; });
                fx.fakes = fx.fakes.filter(function (f) { return rt < f.until; });
                for (var c = map.colliders.length - 1; c >= 0; c--) { var cc = map.colliders[c]; if (cc.until != null && rt > cc.until) map.colliders.splice(c, 1); }
                pl.anim = anim();
                var out = events; events = []; return out;
            },
            applyHit: applyHit,
            /** @param {number} delay */
            respawn: function (delay) { startRespawn(delay); },
            /** يرجع الشخصية لآخر أرض آمنة (أو نقطة الحفظ) */
            rescue: function () {
                var s = pl.lastSafe || map.checkpoints[pl.checkpoint];
                pl.respawning = false; pl.x = s.x; pl.y = s.y + 0.05; pl.z = s.z; pl.vx = pl.vy = pl.vz = pl.kx = pl.kz = 0; pl.stunUntil = 0;
            },
            interact: function () {
                var b = pl.nearButton; if (!b) return null;
                if (b.action === 'doors') doorsHoldUntil = rt + b.holdSec; else if (b.action === 'bridges') bridgesHoldUntil = rt + b.holdSec;
                b.until = rt + b.holdSec;
                return b;
            },
            pendulumPos: pendulumPos, rollerPos: rollerPos, sweeperAngle: sweeperAngle, bounds: bx, fanOn: fanOn,
            /** المسافة للأمام كنسبة من الخريطة */
            progress: function () { return Math.max(0, Math.min(1, pl.z / map.finishZ)); },
            zoneAt: function (/** @type {number} */ z) { for (var i = 0; i < ZONES.length; i++) if (z < ZONES[i].z1) return ZONES[i]; return ZONES[ZONES.length - 1]; },

            // ---------------- تنفيذ أوامر المحرك (أماكن آمنة وقابلة للتفادي، مع تحذير قبل التأثير)
            /** @param {{id:number, effect:string, stack:number, strength:number, durationSec:number}} cmd */
            spawn: function (cmd) {
                var ahead = pl.z + 11, px = Math.max(-8, Math.min(8, pl.x));
                var dur = cmd.durationSec || 4, k, n;
                switch (cmd.effect) {
                    case 'obstacle':
                        n = Math.min(3, cmd.stack);
                        for (k = 0; k < n; k++) {
                            var ox = Math.max(-8.5, Math.min(8.5, px + (k - (n - 1) / 2) * 3.2 + (k % 2 ? 0.6 : -0.6)));
                            var gy = groundTop(ox, ahead + k * 1.5);
                            if (gy == null) continue;
                            map.colliders.push(box('sp' + (++spawnSeq), 'spawned', 'crate', ox - 1.1, gy, ahead + k * 1.5, ox + 1.1, gy + 1.15, ahead + k * 1.5 + 1, { until: rt + dur, cmd: cmd.id, zone: 0 }));
                        }
                        return 'obstacle';
                    case 'ice':
                        fx.icePatches.push({ id: ++spawnSeq, x: px, z: pl.z + 6, r: 3.2 + cmd.stack * 0.6, until: rt + dur, cmd: cmd.id });
                        return 'ice';
                    case 'wind':
                        var side = Math.random() < 0.5 ? 1 : -1;
                        fx.winds.push({ id: ++spawnSeq, dx: side, dz: 0, power: 6.5 * cmd.strength * Math.min(cmd.stack, 2) ** 0.5, start: rt + 0.8, until: rt + 0.8 + dur, cmd: cmd.id });
                        return 'wind';
                    case 'hammer':
                    case 'meteor':
                        n = cmd.effect === 'hammer' ? Math.min(2, cmd.stack) : 1;
                        for (k = 0; k < n; k++) {
                            var lead = cmd.effect === 'meteor' ? 0.7 : 0.5;
                            var sx = Math.max(-9, Math.min(9, pl.x + pl.vx * lead + (k ? (Math.random() - 0.5) * 6 : 0)));
                            var sz = pl.z + pl.vz * lead + (k ? 3 : 0);
                            fx.strikes.push({ id: ++spawnSeq, kind: cmd.effect, x: sx, z: sz, r: cmd.effect === 'meteor' ? 3.2 : 2.1, at: rt + (cmd.effect === 'meteor' ? Math.max(2, cmd.durationSec) : 1.2) + k * 0.5, created: rt, damage: cmd.strength, cmd: cmd.id, done: false, hitAt: 0 });
                        }
                        return cmd.effect;
                    case 'boulder':
                        n = Math.min(3, cmd.stack);
                        for (k = 0; k < n; k++) fx.boulders.push({ id: ++spawnSeq, x: Math.max(-8, Math.min(8, px + (k - (n - 1) / 2) * 5)), z: pl.z + 28 + k * 4, vz: -9, r: 1.15, rot: 0, start: rt + 0.6 + k * 0.4, until: rt + 8, damage: cmd.strength, cmd: cmd.id });
                        return 'boulder';
                    case 'fakeRoute':
                        fx.fakes.push({ id: ++spawnSeq, x: px > 0 ? -7 : 7, z: pl.z + 12, until: rt + dur });
                        return 'fakeRoute';
                    case 'bridge':
                        var top = Math.max(0, groundTop(px, pl.z) || 0);
                        map.colliders.push(box('sp' + (++spawnSeq), 'spawned', 'bridge', px - 2, top - 0.4, pl.z + 1.5, px + 2, top, pl.z + 23, { until: rt + dur, cmd: cmd.id, zone: 0 }));
                        return 'bridge';
                    case 'rescue':
                        if (cmd.strength > 0) api.rescue();
                        return 'rescue';
                    case 'bonusBox':
                        n = Math.max(1, Math.round(cmd.strength));
                        for (k = 0; k < n; k++) { var bxX = -6 + k * 6 / Math.max(1, n - 1) * 2; bxX = Math.max(-8, Math.min(8, bxX)); var by = groundTop(bxX, pl.z + 14 + k * 3); if (by != null) fx.boxes.push({ id: 'b' + (++spawnSeq), x: bxX, y: by, z: pl.z + 14 + k * 3, until: rt + dur, taken: false }); }
                        return 'bonusBox';
                    case 'coinRain':
                        n = Math.round(cmd.strength);
                        for (k = 0; k < n; k++) map.orbs.push({ id: 'rain' + (++spawnSeq), x: Math.max(-8, Math.min(8, px + (Math.random() - 0.5) * 12)), y: 1.2, z: pl.z + 6 + k * 2.2, kind: 'orb', value: 10, taken: false });
                        return 'coinRain';
                    case 'shortcut':
                        var gy2 = groundTop(px, pl.z + 6);
                        fx.pads.push({ id: ++spawnSeq, x: px, y: gy2 == null ? 0 : gy2, z: pl.z + 6, until: rt + dur });
                        return 'shortcut';
                    default:
                        return null; // speed/doubleJump/slowmo/magnet/darkness/lowGravity/shield/heal: حالة بالمحرك فقط
                }
            },
            /** يرجع سطح الأرض الثابتة تحت نقطة (للمؤثرات) @param {number} x @param {number} z */
            groundTop: function (x, z) { return groundTop(x, z); },
            /** جولة جديدة: خريطة نظيفة (الصعوبة ممكن تتغير). العقبات والأزرار والمراوح تحتفظ بنفس الكائنات
             * (العرض مربوط فيها) وتتحدث قيمها بس. @param {string} [difficulty] */
            reset: function (difficulty) {
                if (difficulty) opts.difficulty = difficulty;
                var fresh = buildMap(opts.difficulty || 'normal');
                map.colliders = fresh.colliders; map.orbs = fresh.orbs; map.difficulty = fresh.difficulty;
                map.hazards.forEach(function (h, i) { Object.assign(h, fresh.hazards[i]); });
                map.buttons.forEach(function (b, i) { Object.assign(b, fresh.buttons[i]); });
                map.fans.forEach(function (f, i) { Object.assign(f, fresh.fans[i]); });
                fx.icePatches = []; fx.winds = []; fx.strikes = []; fx.boulders = []; fx.pads = []; fx.fakes = []; fx.boxes = [];
                t = 0; doorsHoldUntil = 0; bridgesHoldUntil = 0; hitCooldown = {};
                Object.assign(pl, { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, kx: 0, kz: 0, yaw: 0, onGround: true, ground: null, stamina: P.STAMINA_MAX, stunUntil: 0, respawning: false, checkpoint: 0, finished: false, boostUntil: 0, frozen: false, lastSafe: { x: 0, y: 0, z: 0 } });
            },
            /** @param {{speedMul?: number, maxStunSec?: number}} o */
            setOptions: function (o) { if (o.speedMul) speedMul = o.speedMul; if (o.maxStunSec != null) maxStun = o.maxStunSec; }
        };
        /** @param {number} x @param {number} z */
        function groundTop(x, z) {
            var best = null;
            for (var i = 0; i < map.colliders.length; i++) {
                var c = map.colliders[i]; if (c.kind !== 'floor' && c.kind !== 'platform') continue;
                var b = bx(c);
                if (x >= b.x0 && x <= b.x1 && z >= b.z0 && z <= b.z1 && (best == null || b.y1 > best)) best = b.y1;
            }
            return best;
        }
        updateColliders();
        return api;
    }

    return { P: P, ZONES: ZONES, buildMap: buildMap, createSim: createSim };
}));
