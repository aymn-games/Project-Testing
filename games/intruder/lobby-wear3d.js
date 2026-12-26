/**
 * لبس شخصيات المحطة بالثري دي (حديقة الألعاب) — نفس عناصر «مظهري» بـskins.js:
 * قبعات/شعر (hat)، إكسسوارات الوجه (acc)، فوق (top)، تحت (pants)، ظهر (back)، تأثيرات (fx).
 *
 *   StationWear3D.build(THREE, skin) → { g: Group, legs: '#لون'|null, tick(t), dispose() }
 *
 * المجموعة تنضاف داخل جسم الفاصولة (نفس إحداثيات lobby-park3d.js: الأرض y=0، الرأس ~1.22،
 * الخوذة (الفايزر) قدّام على +z عند y=0.93، والجسم نصف قطره 0.3). ترسم عناصر مجسّمة بسيطة
 * (بدون ملفات موديلات) فتبقى خفيفة على الجوال.
 */
(function () {
    'use strict';
    var PANT_C = { jeans: '#2f5fb3', black: '#262b36', khaki: '#b08a4e', shorts: '#c2410c', camo: '#55663a', white: '#eceef2', track: '#5b3fc4', baggy: '#7aa7d9', cargo: '#5f6b4a' };
    // لون الأكمام لكل لبس فوق (نفس ARM_C بـskins.js). null = لون الجسم
    var ARM_C = { tee: '#f3f4f6', hoodie: '#4b5563', suit: '#1f2a3d', thobe: '#f5f6f8', jersey: '#15803d', lab: '#f8fafc', vest: '#f97316', armor: '#a3aab5', tux: '#11151f', sweater: '#b91c1c', abaya: '#17171f', oversize: '#a78bfa', kimono: '#b91c1c' };
    var HAIR = '#4a2c1a', GOLD = '#f5c542', Y0 = 0.62; // كل شي بالنسبة لمركز الجسم (tilt بـlobby-park3d.js)
    var FX_I = { hearts: '❤️', sparkles: '✨', petals: '🌸', bubbles: '○', butterflies: '🦋', stars: '⭐', fire: '🔥', snow: '❄️', music: '🎵', money: '💵' };
    var mats = {}, texs = {};

    function build(T, sk) {
        sk = sk || {};
        var on = function (v) { return v && v !== 'none' ? v : null; };
        var g = new T.Group(), geos = [], anim = [];
        function M(c, o) {
            var k = c + JSON.stringify(o || {});
            if (!mats[k]) mats[k] = new T.MeshStandardMaterial(Object.assign({ color: c, roughness: .6 }, o || {}));
            return mats[k];
        }
        function stripes(cols, n) {
            var k = cols.join() + n; if (texs[k]) return texs[k];
            var c = document.createElement('canvas'); c.width = 8; c.height = 64; var x = c.getContext('2d');
            for (var i = 0; i < n; i++) { x.fillStyle = cols[i % cols.length]; x.fillRect(0, i * 64 / n, 8, 64 / n + 1); }
            var t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; return (texs[k] = t);
        }
        function checks(a, b) {
            var k = 'ck' + a + b; if (texs[k]) return texs[k];
            var c = document.createElement('canvas'); c.width = c.height = 64; var x = c.getContext('2d');
            x.fillStyle = a; x.fillRect(0, 0, 64, 64); x.fillStyle = b;
            for (var i = 0; i < 8; i++) for (var j = 0; j < 8; j++) if ((i + j) % 2) x.fillRect(i * 8, j * 8, 8, 8);
            var t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.wrapS = t.wrapT = T.RepeatWrapping; t.repeat.set(3, 2); return (texs[k] = t);
        }
        // يضيف مجسّم. p = [x, y(من الأرض), z]، r = [rx, ry, rz]، s = [sx, sy, sz]
        function add(geo, mat, p, r, s, parent) {
            geos.push(geo);
            var m = new T.Mesh(geo, mat); // بدون ظل: يخفف الرسم على الجوال (ظل الجسم يكفي)
            if (p) m.position.set(p[0], p[1] - Y0, p[2]);
            if (r) m.rotation.set(r[0], r[1], r[2]);
            if (s) m.scale.set(s[0], s[1], s[2]);
            (parent || g).add(m); return m;
        }
        function grp(p, parent) { var q = new T.Group(); q.position.set(p[0], p[1] - Y0, p[2]); (parent || g).add(q); return q; }
        function sub(q, geo, mat, p, r, s) { var m = add(geo, mat, null, r, s, q); m.position.set(p[0], p[1], p[2]); return m; }
        var dome = function (r) { return new T.SphereGeometry(r, 22, 12, 0, Math.PI * 2, 0, Math.PI / 2); };
        var shell = function (r0, r1, y0, y1, mat) { return add(new T.CylinderGeometry(r0, r1, y1 - y0, 24, 1, true), mat, [0, (y0 + y1) / 2, 0]); };
        var sph = function (r) { return new T.SphereGeometry(r, 14, 10); };
        var cyl = function (a, b, h, n) { return new T.CylinderGeometry(a, b, h, n || 16); };
        var cone = function (r, h, n) { return new T.ConeGeometry(r, h, n || 16); };
        var tor = function (r, t, arc) { return new T.TorusGeometry(r, t, 8, 28, arc || Math.PI * 2); };
        var box = function (x, y, z) { return new T.BoxGeometry(x, y, z); };
        var hairCap = function () { add(dome(.315), M(HAIR, { roughness: .8 }), [0, .97, -.01], null, [1, .95, 1]); };

        // ---------- فوق ----------
        var top = on(sk.top), coverLegs = false, legC = PANT_C[on(sk.pants)] || null;
        var TOP = {
            tee: function () { shell(.312, .318, .55, .88, M('#f3f4f6')); },
            hoodie: function () { shell(.315, .322, .45, .9, M('#4b5563')); add(tor(.17, .07), M('#4b5563'), [0, .93, -.2], [.3, 0, 0]); add(box(.16, .1, .02), M('#374151'), [0, .58, .31]); },
            suit: function () { shell(.315, .322, .4, .9, M('#1f2a3d')); add(box(.14, .26, .02), M('#f8fafc'), [0, .76, .305]); add(box(.045, .22, .02), M('#dc2626'), [0, .72, .318]); },
            thobe: function () { shell(.316, .36, .1, .9, M('#f5f6f8', { side: T.DoubleSide })); coverLegs = true; },
            jersey: function () { shell(.314, .32, .5, .9, M('#15803d')); shell(.318, .318, .7, .76, M('#ffffff')); add(cyl(.06, .06, .01, 12), M('#fde047'), [0, .8, .315], [Math.PI / 2, 0, 0]); },
            lab: function () { shell(.315, .335, .28, .9, M('#f8fafc', { side: T.DoubleSide })); add(box(.012, .55, .01), M('#94a3b8'), [0, .6, .33]); },
            vest: function () { shell(.314, .32, .5, .88, M('#f97316')); shell(.322, .322, .6, .64, M('#fde047', { emissive: '#a16207', emissiveIntensity: .3 })); shell(.322, .322, .76, .8, M('#fde047', { emissive: '#a16207', emissiveIntensity: .3 })); },
            armor: function () { var m = M('#a3aab5', { metalness: .7, roughness: .3 }); shell(.32, .33, .48, .9, m); add(sph(.11), m, [-.27, .88, 0]); add(sph(.11), m, [.27, .88, 0]); },
            tux: function () { shell(.315, .322, .42, .9, M('#11151f')); add(box(.13, .28, .02), M('#f8fafc'), [0, .74, .305]); add(cone(.04, .08, 8), M('#111827'), [-.04, .84, .32], [0, 0, Math.PI / 2]); add(cone(.04, .08, 8), M('#111827'), [.04, .84, .32], [0, 0, -Math.PI / 2]); },
            overall: function () { var d = M('#2f5fb3'); shell(.314, .32, .36, .6, d); add(box(.3, .24, .03), d, [0, .68, .3]); add(box(.04, .3, .02), d, [-.13, .8, .28], [.35, 0, 0]); add(box(.04, .3, .02), d, [.13, .8, .28], [.35, 0, 0]); if (!legC) legC = '#2f5fb3'; },
            sweater: function () { shell(.315, .322, .48, .9, M('#ffffff', { map: stripes(['#b91c1c', '#b91c1c', '#f8fafc'], 9) })); },
            dress: function () { var m = M('#ec4899', { side: T.DoubleSide }); shell(.313, .318, .6, .88, m); shell(.318, .46, .28, .6, m); },
            abaya: function () { shell(.318, .42, .06, .9, M('#17171f', { side: T.DoubleSide })); coverLegs = true; },
            oversize: function () { var m = M('#a78bfa'); shell(.34, .36, .38, .92, m); add(tor(.18, .08), m, [0, .93, -.2], [.3, 0, 0]); },
            poncho: function () { add(new T.CylinderGeometry(.14, .47, .42, 24, 1, true), M('#ffffff', { map: stripes(['#ef4444', '#f59e0b', '#22c55e', '#3b82f6', '#a855f7'], 10), side: T.DoubleSide }), [0, .76, 0]); },
            kimono: function () { shell(.316, .33, .3, .9, M('#b91c1c', { side: T.DoubleSide })); shell(.322, .322, .54, .62, M('#fde68a')); add(box(.06, .3, .02), M('#fef3c7'), [-.06, .8, .3], [0, 0, .35]); add(box(.06, .3, .02), M('#fef3c7'), [.06, .8, .3], [0, 0, -.35]); }
        };
        if (top && TOP[top]) TOP[top]();

        // ---------- تحت ----------
        if (on(sk.pants) === 'skirt') add(new T.CylinderGeometry(.3, .4, .2, 24, 1, true), M('#f472b6', { side: T.DoubleSide }), [0, .38, 0]);

        // ---------- قبعات وشعر ----------
        var HAT = {
            crown: function () { var m = M(GOLD, { metalness: .8, roughness: .25 }); add(new T.CylinderGeometry(.2, .22, .14, 18, 1, true), m, [0, 1.24, 0]); for (var i = 0; i < 6; i++) { var a = i / 6 * Math.PI * 2; add(cone(.045, .11, 6), m, [Math.cos(a) * .2, 1.35, Math.sin(a) * .2]); } add(sph(.035), M('#ef4444', { roughness: .2 }), [0, 1.24, .22]); },
            cap: function () { var m = M('#dc2626'); add(dome(.315), m, [0, .98, -.01], null, [1, .9, 1]); add(cyl(.2, .2, .025, 20), m, [0, 1.1, .3], null, [1, 1, 1.15]); add(sph(.03), M('#ffffff'), [0, 1.26, 0]); },
            party: function () { add(cone(.13, .38), M('#ffffff', { map: stripes(['#ec4899', '#facc15', '#22d3ee'], 9) }), [0, 1.4, 0], [0, 0, .15]); add(sph(.06), M('#facc15'), [-.03, 1.59, 0]); },
            chef: function () { var m = M('#ffffff', { roughness: .9 }); add(cyl(.2, .21, .2), m, [0, 1.28, 0]); add(sph(.25), m, [0, 1.43, 0], null, [1, .6, 1]); },
            horns: function () { var m = M('#dc2626', { roughness: .4 }); add(cone(.06, .2, 10), m, [-.15, 1.27, .05], [0, 0, .45]); add(cone(.06, .2, 10), m, [.15, 1.27, .05], [0, 0, -.45]); },
            halo: function () { var h = add(tor(.2, .025), M(GOLD, { emissive: '#fde047', emissiveIntensity: .9 }), [0, 1.45, 0], [Math.PI / 2, 0, 0]); anim.push(function (t) { h.position.y = 1.45 - Y0 + Math.sin(t * 2) * .03; }); },
            phones: function () { var m = M('#1f2937'), c = M('#ec4899'); add(tor(.32, .03, Math.PI), m, [0, .98, 0]); add(cyl(.1, .1, .08), c, [-.32, .95, 0], [0, 0, Math.PI / 2]); add(cyl(.1, .1, .08), c, [.32, .95, 0], [0, 0, Math.PI / 2]); },
            flower: function () { var q = grp([.2, 1.16, .1]); sub(q, sph(.05), M('#facc15'), [0, 0, 0]); for (var i = 0; i < 5; i++) { var a = i / 5 * Math.PI * 2; sub(q, sph(.05), M('#f472b6'), [Math.cos(a) * .07, Math.sin(a) * .07, 0], null, [1, 1, .5]); } },
            beanie: function () { var m = M('#0ea5e9', { roughness: .9 }); add(dome(.32), m, [0, .99, 0], null, [1, .95, 1]); add(tor(.3, .05), M('#0369a1'), [0, 1.0, 0], [Math.PI / 2, 0, 0]); add(sph(.07), M('#f8fafc'), [0, 1.3, 0]); },
            shmagh: function () { var m = M('#ffffff', { map: checks('#f8fafc', '#dc2626'), side: T.DoubleSide }); add(dome(.33), m, [0, .97, -.01]); add(tor(.26, .03), M('#111827'), [0, 1.16, 0], [Math.PI / 2, 0, 0]); add(new T.CylinderGeometry(.34, .38, .4, 24, 1, true, Math.PI * .25, Math.PI * 1.5), m, [0, .8, 0]); },
            helmet: function () { var m = M('#94a3b8', { metalness: .6, roughness: .3 }); add(dome(.33), m, [0, .96, -.01]); add(tor(.33, .03), M('#64748b'), [0, .97, -.01], [Math.PI / 2, 0, 0]); },
            tophat: function () { var m = M('#111827', { roughness: .5 }); add(cyl(.17, .17, .32), m, [0, 1.36, 0]); add(cyl(.27, .27, .025, 24), m, [0, 1.2, 0]); add(cyl(.175, .175, .05), M('#dc2626'), [0, 1.24, 0]); },
            cowboy: function () { var m = M('#92400e', { roughness: .8 }); add(cyl(.44, .44, .03, 28), m, [0, 1.17, 0], [0, 0, 0], [1, 1, .9]); add(cyl(.18, .22, .22), m, [0, 1.29, 0]); add(cyl(.225, .225, .04), M('#451a03'), [0, 1.22, 0]); },
            pirate: function () { var m = M('#111827', { roughness: .7 }); add(cyl(.33, .3, .14, 3), m, [0, 1.22, 0], [0, Math.PI, 0]); add(sph(.045), M('#f8fafc'), [0, 1.24, .2]); },
            wizard: function () { var m = M('#6d28d9'); add(cone(.25, .62), m, [0, 1.47, 0], [-.12, 0, 0]); add(cyl(.38, .38, .025, 26), m, [0, 1.17, 0]); add(sph(.045), M('#fde047', { emissive: '#facc15', emissiveIntensity: .6 }), [0, 1.42, .17]); },
            beret: function () { add(sph(.28), M('#b91c1c', { roughness: .9 }), [.03, 1.2, 0], [0, 0, -.25], [1, .32, 1]); add(sph(.025), M('#7f1d1d'), [.04, 1.29, 0]); },
            santa: function () { add(cone(.24, .42), M('#dc2626'), [0, 1.36, -.03], [-.35, 0, 0]); add(tor(.26, .06), M('#ffffff', { roughness: 1 }), [0, 1.17, 0], [Math.PI / 2, 0, 0]); add(sph(.07), M('#ffffff', { roughness: 1 }), [0, 1.52, -.17]); },
            viking: function () { var m = M('#9ca3af', { metalness: .6, roughness: .35 }), h = M('#f5f5f4'); add(dome(.33), m, [0, .96, -.01]); add(cone(.06, .24, 10), h, [-.33, 1.17, 0], [0, 0, 1.05]); add(cone(.06, .24, 10), h, [.33, 1.17, 0], [0, 0, -1.05]); },
            bandana: function () { var m = M('#dc2626'); add(tor(.305, .04), m, [0, 1.1, 0], [Math.PI / 2 - .1, 0, 0]); add(sph(.06), m, [0, 1.1, -.3]); add(box(.05, .16, .02), m, [.04, 1.01, -.32], [0, 0, .3]); },
            longhair: function () { hairCap(); var m = M(HAIR, { roughness: .8 }); add(box(.5, .6, .08), m, [0, .8, -.27], [.12, 0, 0]); add(box(.08, .4, .06), m, [-.27, .86, .08]); add(box(.08, .4, .06), m, [.27, .86, .08]); },
            ponytail: function () { hairCap(); var m = M(HAIR, { roughness: .8 }); add(sph(.08), M('#ec4899'), [0, 1.12, -.31]); [[1.06, -.37, .09], [.95, -.4, .085], [.84, -.41, .075], [.74, -.4, .06]].forEach(function (q) { add(sph(q[2]), m, [0, q[0], q[1]]); }); },
            hijab: function () { var m = M('#7c3aed', { side: T.DoubleSide, roughness: .85 }); add(new T.SphereGeometry(.335, 24, 14, Math.PI / 2 + .95, Math.PI * 2 - 1.9, 0, Math.PI * .68), m, [0, .95, 0]); add(new T.CylinderGeometry(.33, .4, .3, 24, 1, true), m, [0, .72, 0]); },
            hairbow: function () { hairCap(); var m = M('#ec4899'); add(cone(.08, .14, 10), m, [-.09, 1.28, 0], [0, 0, -Math.PI / 2]); add(cone(.08, .14, 10), m, [.09, 1.28, 0], [0, 0, Math.PI / 2]); add(sph(.04), m, [0, 1.28, 0]); },
            tiara: function () { add(tor(.21, .02, Math.PI), M('#e5e7eb', { metalness: .8, roughness: .2 }), [0, 1.17, .02], [Math.PI / 2 - .3, 0, Math.PI]); add(sph(.04), M('#ec4899', { roughness: .1, emissive: '#be185d', emissiveIntensity: .4 }), [0, 1.25, .2]); },
            flowercrown: function () { add(tor(.27, .03), M('#16a34a'), [0, 1.16, 0], [Math.PI / 2, 0, 0]); var cs = ['#f472b6', '#facc15', '#fb7185', '#c084fc', '#f8fafc']; for (var i = 0; i < 8; i++) { var a = i / 8 * Math.PI * 2; add(sph(.05), M(cs[i % cs.length]), [Math.cos(a) * .27, 1.18, Math.sin(a) * .27]); } },
            sunhat: function () { var m = M('#e9c46a', { roughness: .95 }); add(cyl(.5, .5, .025, 30), m, [0, 1.15, 0]); add(dome(.25), m, [0, 1.15, 0]); add(tor(.245, .03), M('#ec4899'), [0, 1.19, 0], [Math.PI / 2, 0, 0]); }
        };
        var hat = on(sk.hat); if (hat && HAT[hat]) HAT[hat]();

        // ---------- إكسسوارات الوجه ----------
        var dark = M('#0b0f1a', { roughness: .2 });
        var heart = function () { var s = new T.Shape(); s.moveTo(0, -.06); s.bezierCurveTo(-.09, .01, -.05, .07, 0, .03); s.bezierCurveTo(.05, .07, .09, .01, 0, -.06); return new T.ExtrudeGeometry(s, { depth: .02, bevelEnabled: false }); };
        var ACC = {
            shades: function () { add(box(.17, .1, .03), dark, [-.1, .96, .36]); add(box(.17, .1, .03), dark, [.1, .96, .36]); add(box(.06, .02, .02), dark, [0, .98, .37]); },
            glasses: function () { var m = M('#111827'); add(tor(.07, .013), m, [-.1, .96, .365]); add(tor(.07, .013), m, [.1, .96, .365]); add(box(.06, .015, .015), m, [0, .97, .37]); },
            stache: function () { var m = M('#3b2416'); add(new T.CapsuleGeometry(.025, .08, 4, 8), m, [-.05, .78, .31], [0, 0, 1.2]); add(new T.CapsuleGeometry(.025, .08, 4, 8), m, [.05, .78, .31], [0, 0, -1.2]); },
            mask: function () { add(box(.36, .15, .06), M('#e0f2fe', { roughness: .9 }), [0, .84, .32]); },
            bow: function () { var m = M('#dc2626'); add(cone(.06, .1, 8), m, [-.06, .64, .3], [0, 0, -Math.PI / 2]); add(cone(.06, .1, 8), m, [.06, .64, .3], [0, 0, Math.PI / 2]); add(sph(.03), m, [0, .64, .31]); },
            scarf: function () { var m = M('#ffffff', { map: stripes(['#dc2626', '#f8fafc'], 6) }); add(tor(.3, .065), m, [0, .66, 0], [Math.PI / 2, 0, 0]); add(box(.1, .26, .04), m, [.13, .52, .3], [0, 0, .1]); },
            monocle: function () { add(tor(.075, .014), M(GOLD, { metalness: .8, roughness: .2 }), [.1, .96, .37]); add(box(.008, .22, .008), M(GOLD), [.17, .84, .36], [0, 0, .2]); },
            beard: function () { add(sph(.2), M('#3b2416', { roughness: .95 }), [0, .72, .22], null, [1.1, .8, .6]); },
            vr: function () { add(box(.48, .2, .16), M('#e5e7eb'), [0, .95, .33]); add(box(.44, .16, .02), M('#0f172a', { emissive: '#3b82f6', emissiveIntensity: .5 }), [0, .95, .415]); },
            patch: function () { add(cyl(.07, .07, .02, 16), M('#111827'), [.1, .97, .36], [Math.PI / 2, 0, 0]); add(tor(.315, .012), M('#111827'), [0, 1.0, 0], [Math.PI / 2 - .25, 0, 0]); },
            clown: function () { add(sph(.065), M('#ef4444', { roughness: .3 }), [0, .87, .4]); },
            blush: function () { var m = M('#f9a8d4', { transparent: true, opacity: .8 }); add(sph(.06), m, [-.2, .83, .23], null, [1, .7, .3]); add(sph(.06), m, [.2, .83, .23], null, [1, .7, .3]); },
            lashes: function () { var m = M('#111827'); [-.16, -.11, -.06, .06, .11, .16].forEach(function (x) { add(box(.012, .05, .01), m, [x, 1.09, .3], [-.3, 0, x * 2]); }); },
            earrings: function () { var m = M(GOLD, { metalness: .8, roughness: .2 }); add(sph(.035), m, [-.31, .84, .05]); add(sph(.035), m, [.31, .84, .05]); },
            pearls: function () { var m = M('#fdfcf7', { roughness: .15 }); for (var i = 0; i < 16; i++) { var a = i / 16 * Math.PI * 2; add(sph(.032), m, [Math.cos(a) * .29, .62 + (Math.sin(a) > 0 ? -.03 * Math.sin(a) : 0), Math.sin(a) * .29]); } },
            heartglasses: function () { var m = M('#ec4899', { roughness: .3 }); add(heart(), m, [-.1, .96, .355]); add(heart(), m, [.1, .96, .355]); add(box(.05, .015, .015), m, [0, .97, .37]); }
        };
        var acc = on(sk.acc); if (acc && ACC[acc]) ACC[acc]();

        // ---------- الظهر (ورا الشنطة الأساسية) ----------
        var BACK = {
            backpack: function () { var m = M('#92400e', { roughness: .8 }); add(box(.42, .48, .22), m, [0, .7, -.37]); add(box(.3, .16, .06), M('#78350f'), [0, .6, -.5]); },
            cape: function () { var c = add(new T.PlaneGeometry(.58, .72, 1, 6), M('#b91c1c', { side: T.DoubleSide }), [0, .58, -.43], [.12, 0, 0]); anim.push(function (t) { c.rotation.x = .15 + Math.sin(t * 3) * .08; }); },
            wings: function () { var m = M('#f8fafc', { roughness: .5 }); var a = add(sph(.22), m, [-.25, .82, -.42], [0, .5, .4], [1.4, .45, .15]), b = add(sph(.22), m, [.25, .82, -.42], [0, -.5, -.4], [1.4, .45, .15]); anim.push(function (t) { var f = Math.sin(t * 6) * .25; a.rotation.y = .5 + f; b.rotation.y = -.5 - f; }); },
            jetpack: function () { var m = M('#94a3b8', { metalness: .6, roughness: .3 }), fl = M('#fb923c', { emissive: '#f97316', emissiveIntensity: 1.2 }); add(cyl(.08, .08, .36), m, [-.1, .7, -.45]); add(cyl(.08, .08, .36), m, [.1, .7, -.45]); var f1 = add(cone(.06, .16, 10), fl, [-.1, .44, -.45], [Math.PI, 0, 0]), f2 = add(cone(.06, .16, 10), fl, [.1, .44, -.45], [Math.PI, 0, 0]); anim.push(function (t) { var s = .8 + Math.sin(t * 40) * .2; f1.scale.y = f2.scale.y = s; }); },
            sword: function () { var q = grp([0, .72, -.44]); q.rotation.z = .65; sub(q, box(.05, .72, .015), M('#e5e7eb', { metalness: .8, roughness: .15 }), [0, .18, 0]); sub(q, box(.2, .04, .04), M(GOLD), [0, -.2, 0]); sub(q, box(.04, .14, .04), M('#78350f'), [0, -.29, 0]); },
            balloon: function () { var q = grp([.3, .7, -.1]), bl = sub(q, sph(.18), M('#ef4444', { roughness: .2 }), [0, 1.05, 0], null, [1, 1.15, 1]); sub(q, cyl(.004, .004, .9, 4), M('#e5e7eb'), [0, .45, 0]); anim.push(function (t) { q.rotation.z = Math.sin(t * 1.6) * .1; q.rotation.x = Math.cos(t * 1.3) * .06; }); },
            tank: function () { add(cyl(.11, .11, .46), M('#facc15', { metalness: .4, roughness: .3 }), [0, .72, -.46]); add(cyl(.03, .03, .08), M('#475569'), [0, .99, -.46]); },
            guitar: function () { var q = grp([0, .66, -.45]); q.rotation.z = -.55; var w = M('#b45309', { roughness: .4 }); sub(q, sph(.15), w, [0, -.1, 0], null, [1, 1.1, .35]); sub(q, sph(.11), w, [0, .07, 0], null, [1, 1.1, .35]); sub(q, box(.05, .45, .03), M('#451a03'), [0, .32, 0]); sub(q, cyl(.04, .04, .02, 12), M('#111827'), [0, -.03, .05], [Math.PI / 2, 0, 0]); },
            butterfly: function () { var cs = ['#a855f7', '#22d3ee']; var ws = [[-.2, .9, 1], [.2, .9, -1], [-.16, .66, 1], [.16, .66, -1]].map(function (q, i) { return add(sph(.15 - (i > 1 ? .04 : 0)), M(cs[i % 2], { roughness: .3, transparent: true, opacity: .9 }), [q[0], q[1], -.42], [0, .4 * q[2], 0], [1.2, .9, .1]); }); anim.push(function (t) { var f = Math.sin(t * 8) * .4; ws.forEach(function (w, i) { w.rotation.y = (i % 2 ? -1 : 1) * (.4 + f); }); }); },
            purse: function () { add(box(.17, .13, .07), M('#ec4899', { roughness: .4 }), [.32, .48, .08]); add(tor(.08, .012, Math.PI), M('#be185d'), [.32, .55, .08]); },
            teddy: function () { var b = M('#a16207', { roughness: .95 }); add(sph(.1), b, [.18, .55, .3]); add(sph(.08), b, [.18, .7, .3]); add(sph(.03), b, [.13, .77, .3]); add(sph(.03), b, [.23, .77, .3]); add(sph(.02), M('#111827'), [.18, .7, .38]); },
            parasol: function () { var q = grp([.3, .55, .12]); sub(q, cyl(.012, .012, 1.15, 6), M('#e5e7eb'), [0, .55, 0]); sub(q, new T.ConeGeometry(.55, .25, 12, 1, true), M('#ffffff', { map: stripes(['#f472b6', '#fdf2f8'], 2), side: T.DoubleSide }), [0, 1.15, 0]); anim.push(function (t) { q.rotation.z = Math.sin(t * 1.3) * .05; }); }
        };
        var back = on(sk.back); if (back && BACK[back]) BACK[back]();

        // ---------- تأثيرات تطير حوله ----------
        var fx = on(sk.fx);
        if (fx && FX_I[fx]) {
            var k = 'fx' + fx;
            if (!texs[k]) {
                var c = document.createElement('canvas'); c.width = c.height = 64; var x = c.getContext('2d');
                if (fx === 'bubbles') { x.strokeStyle = 'rgba(186,230,253,.95)'; x.lineWidth = 5; x.beginPath(); x.arc(32, 32, 24, 0, 7); x.stroke(); x.fillStyle = 'rgba(224,242,254,.35)'; x.fill(); }
                else { x.font = '48px "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(FX_I[fx], 32, 36); }
                texs[k] = new T.CanvasTexture(c); texs[k].colorSpace = T.SRGBColorSpace;
            }
            var sps = [];
            for (var i = 0; i < 5; i++) { var sm = new T.SpriteMaterial({ map: texs[k], transparent: true, depthWrite: false }), sp = new T.Sprite(sm); sp.scale.setScalar(.2); g.add(sp); sps.push(sp); geos.push(sm); }
            var down = fx === 'snow' || fx === 'petals' || fx === 'money';
            anim.push(function (t) {
                sps.forEach(function (sp, i) {
                    var ph = (t * .45 + i / 5) % 1, a = i * 1.26 + t * .8, r = .42 + .08 * Math.sin(t * 2 + i);
                    sp.position.set(Math.cos(a) * r, (down ? 1.5 - ph * 1.4 : .1 + ph * 1.5) - Y0, Math.sin(a) * r);
                    sp.material.opacity = Math.sin(ph * Math.PI);
                });
            });
        }

        return {
            g: g, legs: coverLegs ? null : legC, hideLegs: coverLegs, arms: ARM_C[top] || null, holdR: { purse: 1, teddy: 1, parasol: 1, balloon: 1 }[back] === 1,
            tick: function (t) { for (var i = 0; i < anim.length; i++) anim[i](t); },
            dispose: function () { geos.forEach(function (q) { q.dispose(); }); }
        };
    }

    window.StationWear3D = { build: build };
})();
