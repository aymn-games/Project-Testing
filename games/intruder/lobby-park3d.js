/**
 * حديقة الألعاب الثري دي — طبقة العرض فقط للوبي محطة سهيل (lobby-park.js هو اللي يحرّك ويحسب).
 *
 * صالة ألعاب سُهيل: سطح معدني داخل قبة زجاج بالفضاء (نجوم وكواكب ونجم سهيل)، وألعابها بشكل فضائي نيون.
 * اللاعبين شخصيات المحطة (الفاصوليا) مجسّمة بألوانهم.
 *
 *   StationPark3D.mount(canvas, { W, PIT, TRAMPS, LADDER, SLIDE_Z, slideAt, PAD, PIT_BALLS })
 *     → Promise<{ render(state), project(x,y,z), dispose() }>   (ترمي لو WebGL ما اشتغل — والـ2D يكمل)
 *
 * إحداثيات اللعبة: x يمين، y لتحت (عمق)، z ارتفاع. هنا: وحدة اللعبة = 1سم.
 */
(function () {
    'use strict';
    var THREE_URL = 'https://unpkg.com/three@0.160.0/build/three.module.js'; // نفس نسخة باقي ألعاب المنصة
    var S = 0.01, CX = 1400, CY = 895; // مركز الحديقة — يتحدد من مقاساتها ببداية build

    function rnd(seed) { var x = Math.sin(seed * 127.1) * 43758.5453; return x - Math.floor(x); }
    function shade(hex, k) { var n = parseInt(String(hex || '#888').slice(1), 16) || 0x888888, r = n >> 16 & 255, g = n >> 8 & 255, b = n & 255; var f = function (v) { return Math.max(0, Math.min(255, Math.round(k < 0 ? v * (1 + k) : v + (255 - v) * k))); }; return '#' + ((1 << 24) + (f(r) << 16) + (f(g) << 8) + f(b)).toString(16).slice(1); }

    function mount(canvas, W) {
        return import(THREE_URL).then(function (T) { return build(T, canvas, W); });
    }

    function build(T, canvas, W) {
        var host = !!W.host;
        CX = W.WW / 2; CY = W.MAT_CY;
        var HW = W.WW / 2 * S, HD = (W.H - W.TOP) / 2 * S; // نص العرض ونص العمق بالمتر
        var r = new T.WebGLRenderer({ canvas: canvas, antialias: true, powerPreference: 'high-performance' });
        r.setPixelRatio(Math.min(window.devicePixelRatio || 1, host ? 1.5 : 1.25));
        r.outputColorSpace = T.SRGBColorSpace;
        r.toneMapping = T.ACESFilmicToneMapping; r.toneMappingExposure = 1.05;
        r.shadowMap.enabled = true; r.shadowMap.type = T.PCFSoftShadowMap;

        var scene = new T.Scene();
        var cam = new T.PerspectiveCamera(42, 1, 0.1, 220);
        var P = function (x, y, z) { return new T.Vector3((x - CX) * S, (z || 0) * S, (y - CY) * S); };

        // ---------- الفضاء والإضاءة ----------
        scene.background = new T.Color('#02030a');
        var spaceTex = tex(2048, 1024, function (g, w, h) {
            g.fillStyle = '#02030a'; g.fillRect(0, 0, w, h);
            [['rgba(124,58,237,.22)', .25, .35, .35], ['rgba(219,39,119,.16)', .7, .3, .28], ['rgba(34,211,238,.13)', .5, .6, .4], ['rgba(99,102,241,.18)', .9, .65, .3]].forEach(function (n) {
                var rg2 = g.createRadialGradient(n[1] * w, n[2] * h, 0, n[1] * w, n[2] * h, n[3] * w); rg2.addColorStop(0, n[0]); rg2.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = rg2; g.fillRect(0, 0, w, h); });
            for (var i = 0; i < 2600; i++) { var k = rnd(i + 900), sz = k > .985 ? 3 : (k > .9 ? 2 : 1); g.fillStyle = 'rgba(' + (200 + rnd(i) * 55 | 0) + ',' + (210 + rnd(i + 1) * 45 | 0) + ',255,' + (.35 + rnd(i + 2) * .65) + ')'; g.fillRect(rnd(i + 3) * w, rnd(i + 5) * h, sz, sz); }
        });
        var stars = new T.Mesh(new T.SphereGeometry(190, 48, 24), new T.MeshBasicMaterial({ map: spaceTex, side: T.BackSide, fog: false, depthWrite: false })); stars.renderOrder = -10; scene.add(stars);
        // كوكب كبير مضيء + كوكب بحلقة + نجم سهيل
        var planetTex = tex(512, 256, function (g, w, h) {
            var gg = g.createLinearGradient(0, 0, 0, h); gg.addColorStop(0, '#312e81'); gg.addColorStop(.35, '#6d28d9'); gg.addColorStop(.55, '#db2777'); gg.addColorStop(.75, '#7c3aed'); gg.addColorStop(1, '#1e1b4b'); g.fillStyle = gg; g.fillRect(0, 0, w, h);
            for (var i = 0; i < 60; i++) { g.fillStyle = 'rgba(255,255,255,' + (rnd(i) * .08) + ')'; g.fillRect(0, rnd(i + 7) * h, w, 2 + rnd(i + 3) * 8); }
        });
        var planet = new T.Mesh(new T.SphereGeometry(30, 48, 32), new T.MeshBasicMaterial({ map: planetTex, fog: false })); planet.position.set(-55, 14, -125); planet.rotation.z = .35; scene.add(planet);
        function glowSprite(c, sz) { var gt = tex(128, 128, function (g, w, h) { var rg3 = g.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2); rg3.addColorStop(0, c); rg3.addColorStop(.35, c.replace(/[\d.]+\)$/, '.35)')); rg3.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = rg3; g.fillRect(0, 0, w, h); }); var sp2 = new T.Sprite(new T.SpriteMaterial({ map: gt, blending: T.AdditiveBlending, depthWrite: false, fog: false, transparent: true })); sp2.scale.set(sz, sz, 1); return sp2; }
        var atmo = glowSprite('rgba(167,139,250,.9)', 78); atmo.position.copy(planet.position).add(new T.Vector3(0, 0, -2)); scene.add(atmo);
        var ringP = new T.Group(); ringP.position.set(70, 34, -140); ringP.rotation.set(.4, 0, -.3);
        ringP.add(new T.Mesh(new T.SphereGeometry(7, 32, 20), new T.MeshBasicMaterial({ color: '#0e7490', fog: false })));
        var pr = new T.Mesh(new T.RingGeometry(9, 14, 64), new T.MeshBasicMaterial({ color: '#67e8f9', transparent: true, opacity: .45, side: T.DoubleSide, fog: false })); pr.rotation.x = Math.PI / 2; ringP.add(pr); scene.add(ringP);
        var suhail = glowSprite('rgba(255,248,220,1)', 16); suhail.position.set(22, 48, -150); scene.add(suhail);
        var suhailLbl = new T.Sprite(new T.SpriteMaterial({ map: tex(256, 80, function (g, w, h) { g.fillStyle = '#fef3c7'; g.font = '900 52px Zain, "IBM Plex Sans Arabic", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.direction = 'rtl'; g.shadowColor = '#fde68a'; g.shadowBlur = 14; g.fillText('سُهيل', w / 2, h / 2); }), fog: false, depthWrite: false, transparent: true }));
        suhailLbl.scale.set(12, 3.75, 1); suhailLbl.position.set(22, 40.5, -150); scene.add(suhailLbl);
        scene.fog = new T.Fog('#05081a', host ? 60 : 35, host ? 200 : 120);
        scene.add(new T.HemisphereLight('#b9c6ff', '#2a1c4a', 1.05));
        var rim = new T.DirectionalLight('#a78bfa', .7); rim.position.set(-20, 10, -30); scene.add(rim);
        var sun = new T.DirectionalLight('#eef2ff', 2.1);
        sun.position.set(-7, 13, 7); sun.castShadow = true;
        sun.shadow.mapSize.set(host ? 2048 : 1024, host ? 2048 : 1024);
        var sc = sun.shadow.camera; var SB = host ? Math.max(HW, HD) + 2 : 10; sc.left = -SB; sc.right = SB; sc.top = SB; sc.bottom = -SB; sc.near = 1; sc.far = 60; // الجوال: ظل حول اللاعب بس (أوضح وأخف)
        sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.02;
        scene.add(sun); scene.add(sun.target);

        function mat(c, o) { var m = new T.MeshStandardMaterial(Object.assign({ color: c, roughness: .7, metalness: 0 }, o || {})); return m; }
        function mesh(g, m, cast, recv) { var x = new T.Mesh(g, m); x.castShadow = !!cast; x.receiveShadow = recv !== false; return x; }
        function tex(w, h, draw, rep) { var c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); var t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 4; if (rep) { t.wrapS = t.wrapT = T.RepeatWrapping; t.repeat.set(rep[0], rep[1]); } return t; }

        // ---------- الأرض: سطح المحطة المعدني (عائم بالفضاء) ----------
        var deckTex = tex(512, 512, function (g, w, h) {
            g.fillStyle = '#2a3247'; g.fillRect(0, 0, w, h);
            for (var i = 0; i < 4; i++) for (var j = 0; j < 4; j++) { g.fillStyle = (i + j) % 2 ? '#2f3850' : '#283046'; g.fillRect(i * 128 + 3, j * 128 + 3, 122, 122); }
            g.strokeStyle = 'rgba(10,14,26,.9)'; g.lineWidth = 4; for (var k = 0; k <= 4; k++) { g.beginPath(); g.moveTo(k * 128, 0); g.lineTo(k * 128, h); g.moveTo(0, k * 128); g.lineTo(w, k * 128); g.stroke(); }
            g.fillStyle = 'rgba(148,163,184,.45)'; for (var a = 0; a < 4; a++) for (var b2 = 0; b2 < 4; b2++) [[10, 10], [118, 10], [10, 118], [118, 118]].forEach(function (q) { g.beginPath(); g.arc(a * 128 + q[0], b2 * 128 + q[1], 3, 0, 7); g.fill(); });
            g.fillStyle = 'rgba(34,211,238,.55)'; for (var m = 0; m < 4; m++) g.fillRect(m * 128 + 54, 60, 20, 4);
        }, [26, 18]);
        var DX = HW + 8, DZ = HD + 10.5;
        var ground = mesh(new T.CylinderGeometry(1, 1, 1, 96), [mat('#334155', { metalness: .6, roughness: .45, emissive: '#0e7490', emissiveIntensity: .25 }), mat('#ffffff', { map: deckTex, metalness: .45, roughness: .55 }), mat('#0f172a')]);
        ground.scale.set(DX, .8, DZ); ground.position.y = -.4; scene.add(ground);
        var under = mesh(new T.ConeGeometry(1, 1, 64, 1, true), mat('#1e293b', { metalness: .6, roughness: .5, side: T.DoubleSide }), false); under.rotation.x = Math.PI; under.scale.set(DX * .9, 7, DZ * .9); under.position.y = -4.3; scene.add(under);
        var deckGlow = mesh(new T.TorusGeometry(1, .006, 6, 128), mat('#22d3ee', { emissive: '#22d3ee', emissiveIntensity: 1.4 }), false); deckGlow.rotation.x = Math.PI / 2; deckGlow.scale.set(DX + .02, DZ + .02, 1); deckGlow.position.y = .01; scene.add(deckGlow);
        // القبة الزجاجية: ضلوع نيون خفيفة + زجاج شفاف جداً
        var domeH = 11, dome = new T.Group();
        var glass = new T.Mesh(new T.SphereGeometry(1, 48, 24, 0, Math.PI * 2, 0, Math.PI / 2), new T.MeshStandardMaterial({ color: '#a5f3fc', transparent: true, opacity: .045, roughness: .05, metalness: .2, side: T.DoubleSide, depthWrite: false }));
        glass.scale.set(DX - .4, domeH, DZ - .4); glass.renderOrder = 5; dome.add(glass);
        var ribM = new T.MeshBasicMaterial({ color: '#67e8f9', transparent: true, opacity: .16, depthWrite: false });
        for (var ri = 0; ri < 12; ri++) { var rib = new T.Mesh(new T.TorusGeometry(1, .0016, 4, 64, Math.PI), ribM); rib.rotation.y = ri / 12 * Math.PI; rib.scale.set(DX - .4, domeH, DZ - .4); dome.add(rib); }
        [.35, .7].forEach(function (k) { var a = Math.asin(k), pr2 = new T.Mesh(new T.TorusGeometry(1, .0016, 4, 96), ribM); pr2.rotation.x = Math.PI / 2; pr2.scale.set((DX - .4) * Math.cos(a), (DZ - .4) * Math.cos(a), 1); pr2.position.y = domeH * k; dome.add(pr2); });
        scene.add(dome);

        var matTex = tex(1024, 512, function (g, w, h) {
            g.fillStyle = '#121833'; g.fillRect(0, 0, w, h);
            var cols = ['rgba(124,58,237,', 'rgba(34,211,238,', 'rgba(219,39,119,', 'rgba(99,102,241,'];
            for (var i = 0; i < 26; i++) { var x = rnd(i + 5) * w, y = rnd(i + 51) * h, rr2 = 30 + rnd(i + 9) * 70, rg4 = g.createRadialGradient(x, y, 0, x, y, rr2); rg4.addColorStop(0, cols[i % 4] + '.35)'); rg4.addColorStop(1, cols[i % 4] + '0)'); g.fillStyle = rg4; g.fillRect(x - rr2, y - rr2, rr2 * 2, rr2 * 2); }
            g.strokeStyle = 'rgba(103,232,249,.16)'; g.lineWidth = 1.5; var hs = 22, hh2 = hs * Math.sqrt(3);
            for (var row = -1; row * hh2 / 2 < h + hh2; row++) for (var col = -1; col * hs * 3 < w + hs * 3; col++) { var cx2 = col * hs * 3 + (row % 2 ? hs * 1.5 : 0), cy2 = row * hh2 / 2; g.beginPath(); for (var v = 0; v <= 6; v++) { var an = v / 6 * Math.PI * 2; g[v ? 'lineTo' : 'moveTo'](cx2 + Math.cos(an) * hs, cy2 + Math.sin(an) * hs); } g.stroke(); }
            g.lineWidth = 8; g.strokeStyle = 'rgba(34,211,238,.8)'; g.strokeRect(6, 6, w - 12, h - 12);
        });
        var shp = new T.Shape(), mw = HW * 2 - .1, md = HD * 2 + .2, rr = 1.1;
        shp.moveTo(-mw / 2 + rr, -md / 2); shp.lineTo(mw / 2 - rr, -md / 2); shp.quadraticCurveTo(mw / 2, -md / 2, mw / 2, -md / 2 + rr);
        shp.lineTo(mw / 2, md / 2 - rr); shp.quadraticCurveTo(mw / 2, md / 2, mw / 2 - rr, md / 2); shp.lineTo(-mw / 2 + rr, md / 2);
        shp.quadraticCurveTo(-mw / 2, md / 2, -mw / 2, md / 2 - rr); shp.lineTo(-mw / 2, -md / 2 + rr); shp.quadraticCurveTo(-mw / 2, -md / 2, -mw / 2 + rr, -md / 2);
        var mg = new T.ShapeGeometry(shp, 6), uv = mg.attributes.uv, pa = mg.attributes.position;
        for (var u = 0; u < uv.count; u++) uv.setXY(u, pa.getX(u) / mw + .5, pa.getY(u) / md + .5);
        var playMat = mesh(mg, mat('#ffffff', { map: matTex, roughness: .55, metalness: .25, emissive: '#ffffff', emissiveMap: matTex, emissiveIntensity: .35 }));
        playMat.rotation.x = -Math.PI / 2; playMat.position.set(0, 0.012, (W.MAT_CY - CY) * S); scene.add(playMat);
        // حافة المطاط
        var edgeM = mat('#67e8f9', { emissive: '#06b6d4', emissiveIntensity: .9 });
        [[0, -md / 2, mw, .14], [0, md / 2, mw, .14], [-mw / 2, 0, .14, md], [mw / 2, 0, .14, md]].forEach(function (e) {
            var b = mesh(new T.BoxGeometry(e[2], .08, e[3]), edgeM, false); b.position.set(e[0], .04, e[1] + (W.MAT_CY - CY) * S); scene.add(b);
        });

        // ---------- منصة الدخول ----------
        var pad = new T.Group(); pad.position.copy(P(W.PAD.x, W.PAD.y));
        pad.add(mesh(new T.CylinderGeometry(1.25, 1.32, .07, 40), mat('#1f2937', { roughness: .5 })));
        var padRing = mesh(new T.TorusGeometry(1.2, .05, 8, 48), mat('#2dd4bf', { emissive: '#14b8a6', emissiveIntensity: .8 }), false);
        padRing.rotation.x = Math.PI / 2; padRing.position.y = .06; pad.add(padRing);
        pad.children[0].position.y = .035; scene.add(pad);

        // ---------- السور الأبيض ----------
        var fenceM = mat('#94a3b8', { roughness: .35, metalness: .6 }), railM = mat('#67e8f9', { emissive: '#22d3ee', emissiveIntensity: 1 });
        var picket = new T.BoxGeometry(.09, .62, .05), rail = new T.BoxGeometry(1, .07, .04);
        var fz = (W.TOP - 25 - CY) * S, fx0 = -HW - .35, fx1 = HW + .35, fzb = (W.H + 25 - CY) * S;
        var pickets = [];
        for (var px = fx0; px <= fx1 + .01; px += .3) pickets.push([px, fz, 0]);
        for (var pz = fz + .3; pz <= fzb; pz += .3) { pickets.push([fx0, pz, 1]); pickets.push([fx1, pz, 1]); }
        var pim = new T.InstancedMesh(picket, fenceM, pickets.length), dm = new T.Object3D();
        pickets.forEach(function (q, i) { dm.position.set(q[0], .31, q[1]); dm.rotation.set(0, q[2] ? Math.PI / 2 : 0, 0); dm.updateMatrix(); pim.setMatrixAt(i, dm.matrix); });
        pim.castShadow = true; pim.receiveShadow = true; scene.add(pim);
        [[0, fz, fx1 - fx0, 0], [fx0, (fz + fzb) / 2, fzb - fz, 1], [fx1, (fz + fzb) / 2, fzb - fz, 1]].forEach(function (q) {
            [.18, .46].forEach(function (hy) { var rl = mesh(rail, hy > .3 ? railM : fenceM, true); rl.scale.x = q[2]; rl.position.set(q[0], hy, q[1]); if (q[3]) rl.rotation.y = Math.PI / 2; rl.position.z += q[3] ? 0 : -.04; scene.add(rl); });
        });

        // ---------- لافتة بوابة الحديقة ----------
        var signTex = tex(1024, 220, function (g, w, h) {
            var gg = g.createLinearGradient(0, 0, 0, h); gg.addColorStop(0, '#1e1b4b'); gg.addColorStop(1, '#0f172a');
            g.fillStyle = gg; g.beginPath(); if (g.roundRect) g.roundRect(8, 8, w - 16, h - 16, 60); else g.rect(8, 8, w - 16, h - 16); g.fill();
            g.lineWidth = 14; g.strokeStyle = '#22d3ee'; g.stroke();
            g.fillStyle = '#e0f2fe'; g.font = '900 100px Zain, "IBM Plex Sans Arabic", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.direction = 'rtl';
            g.shadowColor = '#22d3ee'; g.shadowBlur = 22; g.fillText('🚀 صالة ألعاب سُهيل', w / 2, h / 2 + 6);
        });
        var sign = new T.Group(); sign.position.set(0, 0, fz - .25);
        var postM = mat('#cbd5e1', { roughness: .3, metalness: .6 });
        [-2.35, 2.35].forEach(function (x) { var p = mesh(new T.CylinderGeometry(.11, .13, 2.9, 12), postM, true); p.position.set(x, 1.45, 0); sign.add(p); var b = mesh(new T.SphereGeometry(.2, 16, 12), mat('#67e8f9', { emissive: '#22d3ee', emissiveIntensity: 1.2 }), true); b.position.set(x, 3, 0); sign.add(b); });
        var board = mesh(new T.PlaneGeometry(4.4, .95), mat('#ffffff', { map: signTex, roughness: .5, emissive: '#ffffff', emissiveMap: signTex, emissiveIntensity: .6 }), true); board.position.set(0, 2.35, .02); sign.add(board);
        var boardBack = mesh(new T.BoxGeometry(4.5, 1.02, .08), mat('#4c1d95'), true); boardBack.position.set(0, 2.35, -.05); sign.add(boardBack);
        scene.add(sign);

        // ---------- أشجار وشجيرات وتلال وغيوم ----------
        var trees = [];
        for (var tx0 = -HW - 3, ti = 0; tx0 <= HW + 3; tx0 += 3.4, ti++) trees.push([tx0 + (rnd(ti + 4) - .5) * 1.2, fz - 1.6 - rnd(ti + 8) * 2.4]); // نباتات فضائية متفرقة عشان النجوم والكواكب تبان
        for (var tj = 0; tj * 3.2 < HD * 2 + .5; tj++) { trees.push([fx0 - 1.6 - rnd(tj + 20) * 1.5, fz + tj * 3.2]); trees.push([fx1 + 1.6 + rnd(tj + 40) * 1.5, fz + tj * 3.2]); }
        trees.push([fx0 - 1, fzb + 1.4]); trees.push([fx1 + 1.2, fzb + 1.2]);
        var trunkG = new T.CylinderGeometry(.12, .18, 1.3, 8), leafG = new T.IcosahedronGeometry(1, 1);
        var trunks = new T.InstancedMesh(trunkG, mat('#3b2a5c', { roughness: .6 }), trees.length);
        var leaves = new T.InstancedMesh(leafG, mat('#ffffff', { roughness: .35, flatShading: true, emissive: '#312e81', emissiveIntensity: .6 }), trees.length * 2);
        var lc = new T.Color();
        trees.forEach(function (q, i) {
            var s = .85 + rnd(i + 60) * .55;
            dm.rotation.set(0, 0, 0); dm.scale.set(s, s, s); dm.position.set(q[0], .65 * s, q[1]); dm.updateMatrix(); trunks.setMatrixAt(i, dm.matrix);
            for (var k = 0; k < 2; k++) {
                var ls = s * (k ? .72 : 1.05);
                dm.scale.set(ls, ls * .92, ls); dm.position.set(q[0] + (k ? .25 : 0) * s, (1.75 + k * .75) * s, q[1] + (k ? -.1 : 0)); dm.rotation.set(0, rnd(i + k) * 3, 0); dm.updateMatrix();
                leaves.setMatrixAt(i * 2 + k, dm.matrix); lc.setHSL(rnd(i * 7) < .5 ? .47 + rnd(i * 3 + k) * .06 : .76 + rnd(i * 3 + k) * .07, .75, .42 + rnd(i + k * 9) * .14); leaves.setColorAt(i * 2 + k, lc);
            }
        });
        [trunks, leaves].forEach(function (m) { m.castShadow = true; m.receiveShadow = true; scene.add(m); });
        var bushPos = [[-HW * .7, fz + .45], [-HW * .4, fz + .4], [HW * .4, fz + .4], [HW * .78, fz + .45], [fx0 + .45, fzb - .4], [fx1 - .45, fzb - .4]];
        var bushes = new T.InstancedMesh(new T.OctahedronGeometry(.42, 0), mat('#a78bfa', { roughness: .2, flatShading: true, emissive: '#7c3aed', emissiveIntensity: .6 }), bushPos.length * 2);
        bushPos.forEach(function (q, i) { for (var k = 0; k < 2; k++) { dm.rotation.set(0, i, 0); dm.scale.set(1.1 - k * .3, .8, 1); dm.position.set(q[0] + k * .45, .3, q[1] + k * .05); dm.updateMatrix(); bushes.setMatrixAt(i * 2 + k, dm.matrix); } });
        bushes.castShadow = true; scene.add(bushes);
        var rockM = mat('#4b5563', { roughness: .9, flatShading: true }), clouds = [];
        for (var ci = 0; ci < 9; ci++) {
            var cg = mesh(new T.IcosahedronGeometry(.8 + rnd(ci + 40) * 2.2, 1), rockM, false, false);
            cg.position.set(-40 + ci * 10 + rnd(ci) * 5, -8 + rnd(ci + 3) * 22, -32 - rnd(ci + 6) * 30); cg.scale.set(1, .75 + rnd(ci) * .3, .9); scene.add(cg); clouds.push(cg);
        }

        // ---------- الزحليقة ----------
        var L = W.LADDER, H = W.SLIDE_Z * S, tower = new T.Group(), tx = L.x + 72; // السلّم على يسار البرج بمكان LADDER بالضبط
        tower.position.copy(P(tx, L.y));
        var postM2 = mat('#8b5cf6', { roughness: .3, metalness: .45, emissive: '#4c1d95', emissiveIntensity: .45 }), red = mat('#22d3ee', { roughness: .3, metalness: .3, emissive: '#0891b2', emissiveIntensity: .7 }), steel = mat('#cbd5e1', { roughness: .3, metalness: .6 });
        [[-.42, -.42], [.42, -.42], [-.42, .42], [.42, .42]].forEach(function (q) { var p = mesh(new T.CylinderGeometry(.07, .07, H + 1.05, 10), postM2, true); p.position.set(q[0], (H + 1.05) / 2, q[1]); tower.add(p); });
        var deck = mesh(new T.BoxGeometry(1, .1, 1), mat('#334155', { roughness: .4, metalness: .5 }), true); deck.position.y = H - .05; tower.add(deck);
        var roof = mesh(new T.ConeGeometry(.92, .75, 4), red, true); roof.position.y = H + 1.4; roof.rotation.y = Math.PI / 4; tower.add(roof);
        [[0, -.46, 1], [0, .46, 1]].forEach(function (q) { var g2 = mesh(new T.BoxGeometry(.9, .06, .05), steel, true); g2.position.set(q[0], H + .45, q[1]); tower.add(g2); });
        // السلّم على جهة اليسار
        var lx = -.5 - .22;
        [-.22, .22].forEach(function (z) { var rl = mesh(new T.CylinderGeometry(.04, .04, H + .5, 8), steel, true); rl.position.set(lx, (H + .5) / 2, z); tower.add(rl); });
        for (var ry = .25; ry < H; ry += .3) { var rg = mesh(new T.CylinderGeometry(.03, .03, .44, 6), steel, true); rg.rotation.x = Math.PI / 2; rg.position.set(lx, ry, 0); tower.add(rg); }
        scene.add(tower);
        // المزلقة (شريط منحني بحواف)
        var N = 36, pos = [], idx = [], hw = .36, lip = .16, pts = [];
        for (var i = 0; i <= N; i++) { var s0 = W.slideAt(i / N); pts.push(P(s0.x, s0.y, s0.z)); }
        for (var i2 = 0; i2 <= N; i2++) {
            var a = pts[Math.max(0, i2 - 1)], b = pts[Math.min(N, i2 + 1)], dx = b.x - a.x, dz = b.z - a.z, l = Math.hypot(dx, dz) || 1, nx = -dz / l, nz = dx / l, p0 = pts[i2];
            pos.push(p0.x + nx * hw, p0.y + lip, p0.z + nz * hw, p0.x + nx * hw, p0.y, p0.z + nz * hw, p0.x - nx * hw, p0.y, p0.z - nz * hw, p0.x - nx * hw, p0.y + lip, p0.z - nz * hw);
            if (i2) for (var q = 0; q < 3; q++) { var c0 = (i2 - 1) * 4 + q, c1 = i2 * 4 + q; idx.push(c0, c1, c0 + 1, c1, c1 + 1, c0 + 1); }
        }
        var chG = new T.BufferGeometry(); chG.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); chG.setIndex(idx); chG.computeVertexNormals();
        var chute = mesh(chG, mat('#67e8f9', { roughness: .15, metalness: .3, emissive: '#0891b2', emissiveIntensity: .45, transparent: true, opacity: .88, side: T.DoubleSide }), true); scene.add(chute);
        var mid = pts[Math.round(N * .45)], leg = mesh(new T.CylinderGeometry(.07, .07, mid.y, 10), postM2, true); leg.position.set(mid.x, mid.y / 2, mid.z); scene.add(leg);

        // ---------- الترامبولين ----------
        var tramps = W.TRAMPS.map(function (Tr) {
            var g = new T.Group(); g.position.copy(P(Tr.x, Tr.y)); var R = Tr.rx * S;
            var frame = mesh(new T.TorusGeometry(R, .1, 10, 44), mat('#a78bfa', { roughness: .3, metalness: .3, emissive: '#7c3aed', emissiveIntensity: .8 }), true); frame.rotation.x = Math.PI / 2; frame.position.y = .45; g.add(frame);
            var springs = mesh(new T.TorusGeometry(R - .12, .035, 6, 44), mat('#67e8f9', { emissive: '#22d3ee', emissiveIntensity: 1 }), false); springs.rotation.x = Math.PI / 2; springs.position.y = .45; g.add(springs);
            var sheet = mesh(new T.CircleGeometry(R - .16, 36), mat('#0b1026', { roughness: .5, emissive: '#1e1b4b', emissiveIntensity: .6 })); sheet.rotation.x = -Math.PI / 2; sheet.position.y = .44; g.add(sheet);
            for (var k = 0; k < 6; k++) { var an = k / 6 * Math.PI * 2, lg = mesh(new T.CylinderGeometry(.05, .05, .45, 8), steel, true); lg.position.set(Math.cos(an) * R * .95, .225, Math.sin(an) * R * .95); g.add(lg); }
            scene.add(g); return { T: Tr, sheet: sheet };
        });

        // ---------- حوض الكور ----------
        var PT = W.PIT, pit = new T.Group(), pw = PT.w * S, pd = PT.h * S;
        pit.position.copy(P(PT.x + PT.w / 2, PT.y + PT.h / 2));
        var pad2 = mat('#334155', { roughness: .4, metalness: .5 }), padT = mat('#f472b6', { emissive: '#db2777', emissiveIntensity: .8 });
        [[0, -pd / 2 - .09, pw + .36, .18], [0, pd / 2 + .09, pw + .36, .18], [-pw / 2 - .09, 0, .18, pd], [pw / 2 + .09, 0, .18, pd]].forEach(function (e, i) {
            var b = mesh(new T.BoxGeometry(e[2], .38, e[3]), pad2, true); b.position.set(e[0], .19, e[1]); pit.add(b);
            var tp = mesh(new T.BoxGeometry(e[2] + .02, .07, e[3] + .02), padT, true); tp.position.set(e[0], .41, e[1]); pit.add(tp);
        });
        var pitFloor = mesh(new T.PlaneGeometry(pw, pd), mat('#0b1026')); pitFloor.rotation.x = -Math.PI / 2; pitFloor.position.y = .02; pit.add(pitFloor);
        scene.add(pit);
        var PB = W.PIT_BALLS, ballG = new T.SphereGeometry(.15, 14, 10);
        var pitBalls = new T.InstancedMesh(ballG, mat('#ffffff', { roughness: .2, emissive: '#1e1b4b', emissiveIntensity: .5 }), PB.length);
        var pbBase = PB.map(function (b, i) { return P(b.x, b.y, 12 + rnd(i + 300) * 16); });
        PB.forEach(function (b, i) { dm.rotation.set(0, 0, 0); dm.scale.set(1, 1, 1); dm.position.copy(pbBase[i]); dm.updateMatrix(); pitBalls.setMatrixAt(i, dm.matrix); pitBalls.setColorAt(i, lc.set(b.c)); });
        pitBalls.castShadow = true; pitBalls.receiveShadow = true; scene.add(pitBalls);

        function bar(a, b, r, m) {
            var d = new T.Vector3().subVectors(b, a), len = d.length(), c = mesh(new T.CylinderGeometry(r, r, len, 10), m, true);
            c.position.copy(a).addScaledVector(d, .5); c.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), d.normalize()); scene.add(c); return c;
        }
        // ---------- المرجيحة ----------
        var SW = W.SWING, swz = (SW.y - CY) * S, swH = SW.H * S, swL = SW.L * S;
        var swRed = mat('#e2e8f0', { roughness: .3, metalness: .6 }), swBlue = mat('#67e8f9', { emissive: '#22d3ee', emissiveIntensity: .9 }), ropeM = mat('#a5f3fc', { emissive: '#22d3ee', emissiveIntensity: .5 });
        [SW.x0, SW.x1].forEach(function (x) {
            var X = (x - CX) * S, tp = new T.Vector3(X, swH + .05, swz);
            bar(new T.Vector3(X, 0, swz - .8), tp, .065, swRed); bar(new T.Vector3(X, 0, swz + .8), tp, .065, swRed);
        });
        bar(new T.Vector3((SW.x0 - CX) * S - .12, swH + .05, swz), new T.Vector3((SW.x1 - CX) * S + .12, swH + .05, swz), .075, swBlue);
        var seats = SW.seats.map(function (sx) {
            var pv = new T.Group(); pv.position.set((sx - CX) * S, swH, swz);
            [-.25, .25].forEach(function (dx) { var rope = mesh(new T.CylinderGeometry(.013, .013, swL, 6), ropeM, true); rope.position.set(dx, -swL / 2, 0); pv.add(rope); });
            var seat = mesh(new T.BoxGeometry(.62, .06, .28), mat('#f472b6', { emissive: '#db2777', emissiveIntensity: .6 }), true); seat.position.y = -swL; pv.add(seat);
            scene.add(pv); return { pv: pv, a: 0, used: false };
        });

        // ---------- النطاطية ----------
        var CA = W.CASTLE, cw = CA.w * S, cd = CA.h * S, castle = new T.Group();
        castle.position.set((CA.x + CA.w / 2 - CX) * S, 0, (CA.y + CA.h / 2 - CY) * S);
        var cRed = mat('#7c3aed', { roughness: .35, emissive: '#4c1d95', emissiveIntensity: .5 }), cYel = mat('#67e8f9', { roughness: .3, emissive: '#0891b2', emissiveIntensity: .7 }), cBlu = mat('#334155', { roughness: .35, metalness: .55 }), cGrn = mat('#6366f1', { roughness: .35, emissive: '#3730a3', emissiveIntensity: .45 });
        var cBase = mesh(new T.BoxGeometry(cw, .3, cd), cBlu, true); cBase.position.y = .15; castle.add(cBase);
        var cBed = mesh(new T.BoxGeometry(cw - .3, .03, cd - .3), cYel, false); cBed.position.y = .31; castle.add(cBed);
        function cwall(len, h, x, z, ry, m, tube) {
            var q = new T.Group(); q.position.set(x, 0, z); q.rotation.y = ry; castle.add(q);
            var w = mesh(new T.BoxGeometry(len, h, .2), m, true); w.position.y = .3 + h / 2; q.add(w);
            var tb = mesh(new T.CylinderGeometry(.14, .14, len, 14), tube, true); tb.rotation.z = Math.PI / 2; tb.position.y = .3 + h; q.add(tb);
            return w;
        }
        var backW = cwall(cw, 1.15, 0, -cd / 2, 0, cRed, cYel);
        cwall(cd, .9, -cw / 2, 0, Math.PI / 2, cGrn, cYel);
        cwall(cw, .4, 0, cd / 2, 0, mat('#67e8f9', { transparent: true, opacity: .35, emissive: '#22d3ee', emissiveIntensity: .6 }), cRed);
        [[-cw / 2, -cd / 2, cBlu], [cw / 2, -cd / 2, cGrn], [-cw / 2, cd / 2, cGrn], [cw / 2, cd / 2, cBlu]].forEach(function (q, i) {
            var tw = mesh(new T.CylinderGeometry(.3, .34, 1.75, 18), q[2], true); tw.position.set(q[0], .875, q[1]); castle.add(tw);
            var tp = mesh(new T.ConeGeometry(.36, .5, 18), i % 2 ? cRed : cYel, true); tp.position.set(q[0], 2.0, q[1]); castle.add(tp);
        });
        var arch = mesh(new T.TorusGeometry(cd / 2, .13, 10, 24, Math.PI), cYel, true); arch.position.set(cw / 2, 1.2, 0); arch.rotation.y = Math.PI / 2; castle.add(arch);
        var cSign = tex(512, 128, function (g, w, h) { g.fillStyle = '#0f172a'; g.fillRect(0, 0, w, h); g.strokeStyle = '#22d3ee'; g.lineWidth = 10; g.strokeRect(5, 5, w - 10, h - 10); g.fillStyle = '#67e8f9'; g.font = '900 84px Zain, "IBM Plex Sans Arabic", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.direction = 'rtl'; g.fillText('النطّاطية', w / 2, h / 2 + 4); });
        var cs = mesh(new T.PlaneGeometry(1.9, .48), mat('#ffffff', { map: cSign, emissive: '#ffffff', emissiveMap: cSign, emissiveIntensity: .7 }), false); cs.position.set(0, 1.05, -cd / 2 + .11); castle.add(cs);
        scene.add(castle);
        function inCastle(x, y) { return x > CA.x && x < CA.x + CA.w && y > CA.y && y < CA.y + CA.h; }

        // ---------- الدوّارة ----------
        var MR = W.MERRY, merry = new T.Group(), mR = MR.r * S;
        merry.position.copy(P(MR.x, MR.y));
        var mBase = mesh(new T.CylinderGeometry(mR * .5, mR * .6, .1, 24), mat('#475569'), false); mBase.position.y = .05; merry.add(mBase);
        var mSpin = new T.Group(); merry.add(mSpin);
        var wedgeC = ['#7c3aed', '#22d3ee', '#db2777', '#6366f1'];
        for (var wi = 0; wi < 8; wi++) { var wg = mesh(new T.CylinderGeometry(mR, mR, .1, 8, 1, false, wi / 8 * Math.PI * 2, Math.PI / 4), mat(wedgeC[wi % 4], { roughness: .35, emissive: wedgeC[wi % 4], emissiveIntensity: .3 }), true); wg.position.y = .15; mSpin.add(wg); }
        var mRim = mesh(new T.TorusGeometry(mR, .05, 8, 40), steel, false); mRim.rotation.x = Math.PI / 2; mRim.position.y = .2; mSpin.add(mRim);
        var mPole = mesh(new T.CylinderGeometry(.07, .07, 1.2, 10), steel, true); mPole.position.y = .8; mSpin.add(mPole);
        var mTop = mesh(new T.SphereGeometry(.22, 16, 12), mat('#67e8f9', { emissive: '#22d3ee', emissiveIntensity: 1.2 }), true); mTop.position.y = 1.5; mSpin.add(mTop);
        for (var hi = 0; hi < 4; hi++) { var ha = hi / 4 * Math.PI * 2, hx = Math.cos(ha) * mR * .78, hz = Math.sin(ha) * mR * .78;
            var hb = mesh(new T.TorusGeometry(.28, .03, 6, 16, Math.PI), mat('#f472b6', { emissive: '#db2777', emissiveIntensity: .7 }), true); hb.position.set(hx, .2, hz); hb.rotation.y = -ha + Math.PI / 2; mSpin.add(hb);
            var hr = mesh(new T.CylinderGeometry(.025, .025, mR * .78, 6), steel, false); hr.rotation.z = Math.PI / 2; hr.rotation.y = -ha; hr.position.set(hx / 2, 1.05, hz / 2); mSpin.add(hr); }
        scene.add(merry);
        function onMerry(x, y) { return Math.hypot(x - MR.x, y - MR.y) < MR.r * .95; }

        // ---------- الميزان ----------
        var SE = W.SEESAW, seesaw = new T.Group(); seesaw.position.copy(P(SE.x, SE.y));
        var sBase = mesh(new T.CylinderGeometry(.08, .32, SE.H * S, 4), mat('#7c3aed', { roughness: .45 }), true); sBase.position.y = SE.H * S / 2; sBase.rotation.y = Math.PI / 4; seesaw.add(sBase);
        var ssBoard = new T.Group(); ssBoard.position.y = SE.H * S; seesaw.add(ssBoard);
        var bl = SE.half * S * 2 + .3;
        ssBoard.add(mesh(new T.BoxGeometry(bl, .06, .32), mat('#67e8f9', { roughness: .3, emissive: '#0891b2', emissiveIntensity: .55 }), true));
        [-1, 1].forEach(function (sd) {
            var seat = mesh(new T.BoxGeometry(.32, .05, .36), mat('#f472b6', { emissive: '#db2777', emissiveIntensity: .6 }), true); seat.position.set(sd * SE.half * S, .05, 0); ssBoard.add(seat);
            var hp = mesh(new T.CylinderGeometry(.025, .025, .32, 6), steel, true); hp.position.set(sd * (SE.half * S - .28), .2, 0); ssBoard.add(hp);
            var hh = mesh(new T.CylinderGeometry(.025, .025, .3, 6), steel, true); hh.rotation.x = Math.PI / 2; hh.position.set(sd * (SE.half * S - .28), .36, 0); ssBoard.add(hh);
        });
        scene.add(seesaw);

        // ---------- رشاش الماء ----------
        var FO = W.FOUNTAIN, fount = new T.Group(); fount.position.copy(P(FO.x, FO.y));
        var fPad = mesh(new T.CylinderGeometry(FO.r * S, FO.r * S + .08, .04, 32), mat('#38bdf8', { roughness: .15, metalness: .1 }), false); fPad.position.y = .02; fount.add(fPad);
        var fRing = mesh(new T.TorusGeometry(FO.r * S, .06, 8, 40), mat('#67e8f9', { emissive: '#22d3ee', emissiveIntensity: 1 }), false); fRing.rotation.x = Math.PI / 2; fRing.position.y = .04; fount.add(fRing);
        var waterM = mat('#a5f3fc', { transparent: true, opacity: .6, roughness: .05, emissive: '#22d3ee', emissiveIntensity: .8 });
        var jets = [];
        for (var ji = 0; ji < 7; ji++) {
            var jr = ji ? FO.r * S * .6 : 0, ja = ji / 6 * Math.PI * 2;
            var nz = mesh(new T.CylinderGeometry(.05, .06, .06, 10), steel, false); nz.position.set(Math.cos(ja) * jr, .05, Math.sin(ja) * jr); fount.add(nz);
            var jt = mesh(new T.CylinderGeometry(.03, .06, 1, 8, 1, true), waterM, false, false); jt.position.set(nz.position.x, .5, nz.position.z); fount.add(jt);
            jets.push({ m: jt, ph: ji * 1.3, hi: ji ? 1.0 : 1.6 });
        }
        var drops = new T.InstancedMesh(new T.SphereGeometry(.035, 6, 5), waterM, 60), dropD = [];
        for (var di = 0; di < 60; di++) dropD.push({ a: rnd(di) * Math.PI * 2, s: .6 + rnd(di + 9) * .9, ph: rnd(di + 3) });
        fount.add(drops); scene.add(fount);

        // ---------- حوض الرمل ----------
        var SA = W.SANDBOX, sand = new T.Group(); sand.position.copy(P(SA.x + SA.w / 2, SA.y + SA.h / 2));
        var sw2 = SA.w * S, sd2 = SA.h * S, wood = mat('#475569', { roughness: .4, metalness: .55 });
        var sPlane = mesh(new T.BoxGeometry(sw2, .08, sd2), mat('#a1a1aa', { roughness: 1 }), false); sPlane.position.y = .04; sand.add(sPlane);
        [[0, -sd2 / 2, sw2 + .2, .12], [0, sd2 / 2, sw2 + .2, .12], [-sw2 / 2, 0, .12, sd2], [sw2 / 2, 0, .12, sd2]].forEach(function (e) { var b = mesh(new T.BoxGeometry(e[2], .2, e[3]), wood, true); b.position.set(e[0], .1, e[1]); sand.add(b); });
        var sc2 = mat('#9ca3af', { roughness: 1 });
        [[-.4, .1, .22, .3], [-.12, .05, .14, .22], [-.62, .02, .12, .2]].forEach(function (q) { var t2 = mesh(new T.CylinderGeometry(q[2], q[2] * 1.1, q[3], 10), sc2, true); t2.position.set(q[0], .08 + q[3] / 2, q[1]); sand.add(t2); var cn = mesh(new T.ConeGeometry(q[2] * 1.1, .14, 10), sc2, true); cn.position.set(q[0], .08 + q[3] + .07, q[1]); sand.add(cn); });
        var bucket = mesh(new T.CylinderGeometry(.11, .08, .16, 14), mat('#ef4444', { roughness: .4 }), true); bucket.position.set(.5, .16, -.1); sand.add(bucket);
        var shovel = mesh(new T.BoxGeometry(.04, .02, .3), mat('#3b82f6'), true); shovel.position.set(.7, .1, .15); shovel.rotation.y = .6; sand.add(shovel);
        scene.add(sand);

        // ---------- زينة حول السور ----------
        var benchM = mat('#475569', { roughness: .35, metalness: .55 }), ironM = mat('#1f2937', { roughness: .4, metalness: .4 });
        function bench(x, z, ry) {
            var g = new T.Group(); g.position.set(x, 0, z); g.rotation.y = ry;
            var st2 = mesh(new T.BoxGeometry(1.3, .06, .4), benchM, true); st2.position.y = .42; g.add(st2);
            var bk = mesh(new T.BoxGeometry(1.3, .3, .05), benchM, true); bk.position.set(0, .65, -.18); g.add(bk);
            [-.55, .55].forEach(function (lx) { var lg = mesh(new T.BoxGeometry(.06, .42, .36), ironM, true); lg.position.set(lx, .21, 0); g.add(lg); });
            scene.add(g);
        }
        for (var bi = 0; bi < 4; bi++) bench(-HW * .75 + bi * HW * .5, fzb + 1.0, Math.PI);
        var lampM = mat('#a5f3fc', { emissive: '#22d3ee', emissiveIntensity: 1.3 });
        [[fx0, fz], [fx1, fz], [fx0, fzb], [fx1, fzb], [-HW * .5, fzb], [HW * .5, fzb], [fx0, 0], [fx1, 0]].forEach(function (q) {
            var pl2 = mesh(new T.CylinderGeometry(.05, .07, 2.6, 8), ironM, true); pl2.position.set(q[0], 1.3, q[1] + (q[1] === fzb ? .35 : 0)); scene.add(pl2);
            var lb = mesh(new T.SphereGeometry(.18, 12, 10), lampM, false); lb.position.set(q[0], 2.7, pl2.position.z); scene.add(lb);
        });
        var flowerC = ['#22d3ee', '#a78bfa', '#f472b6', '#67e8f9', '#c084fc', '#2dd4bf'], fls = [];  // كريستالات مضيئة
        for (var fi = -HW; fi <= HW; fi += .55) { fls.push([fi + (rnd(fi * 9) - .5) * .3, fzb + .45 + rnd(fi * 3) * .2]); }
        var flowers = new T.InstancedMesh(new T.OctahedronGeometry(.1, 0), mat('#ffffff', { roughness: .2, emissive: '#4338ca', emissiveIntensity: .7, flatShading: true }), fls.length);
        fls.forEach(function (q, i) { dm.rotation.set(0, i, 0); dm.scale.set(1, 2 + rnd(i) * 1.5, 1); dm.position.set(q[0], .2, q[1]); dm.updateMatrix(); flowers.setMatrixAt(i, dm.matrix); flowers.setColorAt(i, lc.set(flowerC[i % flowerC.length])); });
        scene.add(flowers);
        var hedge = mesh(new T.BoxGeometry(HW * 2, .06, .12), mat('#22d3ee', { emissive: '#0891b2', emissiveIntensity: 1 }), false); hedge.position.set(0, .03, fzb + .75); scene.add(hedge);
        // عربة آيس كريم + بالونات عند البوابة + بركة فيها بط
        var cart = new T.Group(); cart.position.set(HW * .72, 0, fzb + 2.0);
        var cb = mesh(new T.BoxGeometry(1.2, .7, .6), mat('#e2e8f0', { roughness: .3, metalness: .5 }), true); cb.position.y = .65; cart.add(cb);
        [-.45, .45].forEach(function (wx) { var wh = mesh(new T.TorusGeometry(.18, .05, 8, 16), ironM, true); wh.position.set(wx, .2, .31); cart.add(wh); });
        var um = mesh(new T.ConeGeometry(.9, .4, 10, 1, true), mat('#ffffff', { map: tex(64, 8, function (g2, w2) { for (var i = 0; i < 8; i++) { g2.fillStyle = i % 2 ? '#7c3aed' : '#22d3ee'; g2.fillRect(i * w2 / 8, 0, w2 / 8 + 1, 8); } }), side: T.DoubleSide }), true); um.position.y = 2.1; cart.add(um);
        var up2 = mesh(new T.CylinderGeometry(.03, .03, 1.2, 6), steel, false); up2.position.y = 1.5; cart.add(up2);
        [['#fef3c7', -.3], ['#fbcfe8', 0], ['#bbf7d0', .3]].forEach(function (q) { var sc3 = mesh(new T.SphereGeometry(.1, 10, 8), mat(q[0]), true); sc3.position.set(q[1], 1.07, 0); cart.add(sc3); });
        scene.add(cart);
        var balloonC = ['#ef4444', '#facc15', '#22c55e', '#3b82f6', '#ec4899', '#a855f7'], balloons = [];
        [-2.35, 2.35].forEach(function (bx, side) { for (var k = 0; k < 4; k++) { var bm = mesh(new T.SphereGeometry(.2, 12, 10), mat(balloonC[(k + side * 3) % 6], { roughness: .2, emissive: balloonC[(k + side * 3) % 6], emissiveIntensity: .7 }), true); bm.scale.y = 1.15; bm.position.set(bx + (k - 1.5) * .22, 3.35 + (k % 2) * .25, fz - .25); scene.add(bm); balloons.push(bm); } });
        var pond = mesh(new T.CircleGeometry(2.2, 28), mat('#22d3ee', { roughness: .1, metalness: .3, emissive: '#0e7490', emissiveIntensity: .9 }), false); pond.rotation.x = -Math.PI / 2; pond.position.set(-HW * .72, .02, fzb + 3.2); pond.scale.y = .55; scene.add(pond);
        var ducks = [];
        for (var dk = 0; dk < 3; dk++) { var dg = new T.Group(); var ufo = mesh(new T.SphereGeometry(.2, 16, 8), mat('#cbd5e1', { metalness: .7, roughness: .25 }), true); ufo.scale.set(1, .32, 1); dg.add(ufo); var dc = mesh(new T.SphereGeometry(.09, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), mat('#67e8f9', { emissive: '#22d3ee', emissiveIntensity: 1, transparent: true, opacity: .85 }), false); dc.position.y = .04; dg.add(dc); scene.add(dg); ducks.push(dg); } // صحون طائرة صغيرة فوق بركة الهولوقرام

        // ---------- نقطة البداية: بوابة مضيئة فوق المنصة ----------
        var spawnTex = tex(512, 128, function (g, w, h) {
            g.fillStyle = '#0f172a'; g.beginPath(); if (g.roundRect) g.roundRect(4, 4, w - 8, h - 8, 34); else g.rect(4, 4, w - 8, h - 8); g.fill();
            g.lineWidth = 8; g.strokeStyle = '#2dd4bf'; g.stroke();
            g.fillStyle = '#ccfbf1'; g.font = '900 62px Zain, "IBM Plex Sans Arabic", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.direction = 'rtl';
            g.fillText('✨ نقطة البداية', w / 2, h / 2 + 4);
        });
        var portal = new T.Group(); portal.position.copy(P(W.PAD.x, W.PAD.y - 110));
        var glowM = mat('#5eead4', { emissive: '#14b8a6', emissiveIntensity: 1.1, roughness: .3 });
        var arch = mesh(new T.TorusGeometry(1.35, .09, 12, 48, Math.PI), glowM, true); arch.position.y = .9; portal.add(arch);
        [-1.35, 1.35].forEach(function (x) { var pp = mesh(new T.CylinderGeometry(.09, .12, .9, 12), glowM, true); pp.position.set(x, .45, 0); portal.add(pp); });
        var spSign = mesh(new T.PlaneGeometry(1.7, .43), mat('#ffffff', { map: spawnTex, roughness: .5 }), false); spSign.position.set(0, 2.42, .05); portal.add(spSign);
        scene.add(portal);
        var beamGeo = new T.CylinderGeometry(.55, .75, 5, 24, 1, true); beamGeo.translate(0, 2.5, 0);
        var beamM = new T.MeshBasicMaterial({ color: '#99f6e4', transparent: true, opacity: .5, blending: T.AdditiveBlending, depthWrite: false, side: T.DoubleSide, fog: false });
        var burstGeo = new T.RingGeometry(.4, .62, 40); burstGeo.rotateX(-Math.PI / 2);

        // ---------- حبل الانزلاق ----------
        var ZP = W.ZIP, HANG = 125, zA = P(ZP.a.x, ZP.a.y), zB = P(ZP.b.x, ZP.b.y), towerH = ZP.TOWER * S;
        var zt = new T.Group(); zt.position.copy(zA);
        var ztM = mat('#cbd5e1', { roughness: .3, metalness: .6 }), roofM = mat('#a78bfa', { roughness: .3, emissive: '#7c3aed', emissiveIntensity: .8 });
        [[-.5, -.5], [.5, -.5], [-.5, .5], [.5, .5]].forEach(function (q) { var lg = mesh(new T.CylinderGeometry(.06, .07, towerH + 1.5, 10), ztM, true); lg.position.set(q[0], (towerH + 1.5) / 2, q[1]); zt.add(lg); });
        var zpl = mesh(new T.BoxGeometry(1.2, .1, 1.2), mat('#334155', { roughness: .4, metalness: .5, emissive: '#0e7490', emissiveIntensity: .3 }), true); zpl.position.y = towerH - .05; zt.add(zpl);
        var zroof = mesh(new T.ConeGeometry(.95, .6, 4), roofM, true); zroof.position.y = towerH + 1.8; zroof.rotation.y = Math.PI / 4; zt.add(zroof);
        for (var rg = .3; rg < towerH; rg += .32) { var rung = mesh(new T.BoxGeometry(.9, .05, .05), steel, false); rung.position.set(0, rg, -.52); zt.add(rung); }
        scene.add(zt);
        var zEnd = mesh(new T.CylinderGeometry(.08, .1, (ZP.END + HANG) * S + .5, 10), mat('#64748b'), true); zEnd.position.set(zB.x, ((ZP.END + HANG) * S + .5) / 2, zB.z); scene.add(zEnd);
        var cA = new T.Vector3(zA.x, (ZP.TOWER + HANG) * S + .05, zA.z), cB = new T.Vector3(zB.x, (ZP.END + HANG) * S + .05, zB.z);
        var cable = mesh(new T.CylinderGeometry(.025, .025, cA.distanceTo(cB), 6), mat('#67e8f9', { emissive: '#22d3ee', emissiveIntensity: 1.1 }), false);
        cable.position.copy(cA).add(cB).multiplyScalar(.5); cable.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), cB.clone().sub(cA).normalize()); scene.add(cable);
        var zMat = mesh(new T.CircleGeometry(.9, 24), mat('#f472b6', { emissive: '#db2777', emissiveIntensity: .8 }), false); zMat.rotation.x = -Math.PI / 2; zMat.position.set(zB.x + .4, .02, zB.z + .3); scene.add(zMat);
        var trolleyM = mat('#facc15', { roughness: .4 });
        function onZip(p) {
            var ax = ZP.a.x, ay = ZP.a.y, bx = ZP.b.x - ax, by = ZP.b.y - ay, k = ((p.x - ax) * bx + (p.y - ay) * by) / (bx * bx + by * by);
            if (k < .01 || k > 1.02 || (p.z || 0) < 25) return false;
            return Math.hypot(ax + bx * k - p.x, ay + by * k - p.y) < 22;
        }

        // ---------- الأحصنة الهزازة ----------
        var riders = W.RIDERS.map(function (R) {
            var g = new T.Group(); g.position.copy(P(R.x, R.y));
            var coil = mesh(new T.CylinderGeometry(.09, .09, .3, 8, 1), mat('#94a3b8', { metalness: .5, roughness: .35 }), true); coil.position.y = .15; g.add(coil);
            for (var ci2 = 0; ci2 < 4; ci2++) { var cr = mesh(new T.TorusGeometry(.13, .025, 6, 16), steel, false); cr.rotation.x = Math.PI / 2; cr.position.y = .05 + ci2 * .08; g.add(cr); }
            var rock = new T.Group(); rock.position.y = .32; g.add(rock);
            var cm = mat(R.c, { roughness: .25, metalness: .35, emissive: R.c, emissiveIntensity: .2 }), dk = mat('#1f2937', { roughness: .5 });
            if (R.k === 'horse') {
                var hb = mesh(new T.CapsuleGeometry(.16, .5, 6, 12), cm, true); hb.rotation.z = Math.PI / 2; hb.position.y = .08; rock.add(hb);
                var nk = mesh(new T.CapsuleGeometry(.09, .22, 6, 10), cm, true); nk.position.set(.33, .26, 0); nk.rotation.z = -.5; rock.add(nk);
                var hd = mesh(new T.CapsuleGeometry(.09, .16, 6, 10), cm, true); hd.position.set(.46, .4, 0); hd.rotation.z = Math.PI / 2 - .3; rock.add(hd);
                var mane = mesh(new T.BoxGeometry(.06, .26, .05), dk, false); mane.position.set(.27, .33, 0); mane.rotation.z = -.5; rock.add(mane);
                [-.06, .06].forEach(function (ez) { var ear = mesh(new T.ConeGeometry(.03, .08, 6), cm, false); ear.position.set(.42, .52, ez); rock.add(ear); var ey = mesh(new T.SphereGeometry(.022, 8, 6), dk, false); ey.position.set(.52, .44, ez * 1.4); rock.add(ey); });
                var tail = mesh(new T.ConeGeometry(.05, .26, 6), dk, false); tail.position.set(-.38, .1, 0); tail.rotation.z = 2.2; rock.add(tail);
            } else {
                var db = mesh(new T.SphereGeometry(.24, 16, 12), cm, true); db.scale.set(1.35, .8, .95); db.position.y = .08; rock.add(db);
                var dh2 = mesh(new T.SphereGeometry(.14, 14, 10), cm, true); dh2.position.set(.3, .36, 0); rock.add(dh2);
                var bk3 = mesh(new T.ConeGeometry(.05, .14, 8), mat('#f97316'), false); bk3.rotation.z = -Math.PI / 2; bk3.position.set(.46, .34, 0); rock.add(bk3);
                [-.07, .07].forEach(function (ez) { var ey = mesh(new T.SphereGeometry(.025, 8, 6), dk, false); ey.position.set(.4, .42, ez); rock.add(ey); });
            }
            [-.06, .06].forEach(function (hz) { var hd2 = mesh(new T.CylinderGeometry(.018, .018, .22, 6), steel, false); hd2.rotation.x = Math.PI / 2; hd2.position.set(.34, .34, 0); rock.add(hd2); });
            scene.add(g); return { R: R, rock: rock, a: 0 };
        });
        function onRider(p) { for (var i = 0; i < W.RIDERS.length; i++) { var R = W.RIDERS[i]; if (Math.hypot(p.x - R.x, p.y - R.y) < 14 && (p.z || 0) > 20) return i; } return -1; }

        // ---------- عجلة دوّارة كبيرة ورا السور ----------
        var wheel = new T.Group(); wheel.position.set(HW * .55, 0, fz - 9); var WR = 5.2;
        var wlegM = mat('#e2e8f0', { roughness: .4, metalness: .3 });
        [-1, 1].forEach(function (sd) { [-.35, .35].forEach(function (zz) { var lg = mesh(new T.CylinderGeometry(.12, .14, WR + 1.6, 10), wlegM, true); lg.position.set(sd * 1.5, (WR + 1.6) / 2, zz); lg.rotation.z = -sd * .27; wheel.add(lg); }); });
        var wSpin = new T.Group(); wSpin.position.y = WR + 1.3; wheel.add(wSpin);
        [-.3, .3].forEach(function (zz) { var rim = mesh(new T.TorusGeometry(WR, .08, 8, 64), mat('#f472b6', { emissive: '#db2777', emissiveIntensity: 1.1 }), false); rim.position.z = zz; wSpin.add(rim); });
        var gond = [], gondC = ['#ef4444', '#facc15', '#22c55e', '#3b82f6', '#a855f7', '#f97316', '#14b8a6', '#f472b6'];
        for (var gi = 0; gi < 12; gi++) {
            var ga = gi / 12 * Math.PI * 2, sp = mesh(new T.CylinderGeometry(.04, .04, WR, 6), wlegM, false); sp.position.set(Math.cos(ga) * WR / 2, Math.sin(ga) * WR / 2, 0); sp.rotation.z = ga - Math.PI / 2; wSpin.add(sp);
            var gc = mesh(new T.CylinderGeometry(.42, .42, .55, 12), mat(gondC[gi % 8], { roughness: .3, emissive: gondC[gi % 8], emissiveIntensity: .45 }), true); gc.position.set(Math.cos(ga) * WR, Math.sin(ga) * WR - .4, 0); wSpin.add(gc); gond.push({ m: gc, a: ga });
        }
        var hub = mesh(new T.CylinderGeometry(.35, .35, .8, 16), mat('#67e8f9', { emissive: '#22d3ee', emissiveIntensity: 1 }), false); hub.rotation.x = Math.PI / 2; wSpin.add(hub);
        scene.add(wheel);
        // سفن فضاء صغيرة تسبح ورا القبة
        var hotB = [[-HW * .6, 13, fz - 16, '#f472b6'], [HW * .1, 17, fz - 26, '#a78bfa'], [-HW * .15, 11, fz - 10, '#22d3ee']].map(function (q) {
            var g = new T.Group(); g.position.set(q[0], q[1], q[2]); g.rotation.z = -Math.PI / 2;
            var hull = mesh(new T.CylinderGeometry(.35, .45, 1.8, 16), mat('#e2e8f0', { metalness: .6, roughness: .25 }), false); g.add(hull);
            var nose = mesh(new T.ConeGeometry(.35, .8, 16), mat(q[3], { emissive: q[3], emissiveIntensity: .6 }), false); nose.position.y = 1.3; g.add(nose);
            var win = mesh(new T.SphereGeometry(.16, 12, 8), mat('#a5f3fc', { emissive: '#22d3ee', emissiveIntensity: 1 }), false); win.position.set(0, .35, .32); g.add(win);
            for (var f2 = 0; f2 < 3; f2++) { var fin = mesh(new T.BoxGeometry(.05, .55, .45), mat(q[3], { emissive: q[3], emissiveIntensity: .4 }), false); var fa = f2 / 3 * Math.PI * 2; fin.position.set(Math.cos(fa) * .45, -.75, Math.sin(fa) * .45); fin.rotation.y = -fa; g.add(fin); }
            var flame = glowSprite('rgba(251,146,60,.95)', 1.6); flame.position.y = -1.3; g.add(flame);
            scene.add(g); return { g: g, y: q[1], x: q[0] };
        });
        // طاولات نزهة بمظلات داخل الحديقة
        [[700, 1150], [2700, 1330], [2250, 2050]].forEach(function (q, i) {
            var g = new T.Group(); g.position.copy(P(q[0], q[1]));
            var top = mesh(new T.BoxGeometry(1.2, .06, .7), benchM, true); top.position.y = .72; g.add(top);
            [-.45, .45].forEach(function (z2) { var bn = mesh(new T.BoxGeometry(1.2, .05, .22), benchM, true); bn.position.set(0, .42, z2 > 0 ? .55 : -.55); g.add(bn); [-.5, .5].forEach(function (x2) { var lg = mesh(new T.BoxGeometry(.05, .72, .05), ironM, false); lg.position.set(x2, .36, z2 * .5); g.add(lg); }); });
            var pole = mesh(new T.CylinderGeometry(.025, .025, 2.1, 6), steel, false); pole.position.y = 1.05; g.add(pole);
            var umb = mesh(new T.ConeGeometry(1.05, .35, 8, 1, true), mat(['#22d3ee', '#a78bfa', '#f472b6'][i], { side: T.DoubleSide, roughness: .4, emissive: ['#0891b2', '#6d28d9', '#db2777'][i], emissiveIntensity: .5 }), true); umb.position.y = 2.15; g.add(umb);
            scene.add(g);
        });
        // بيت ألعاب صغير
        var house = new T.Group(); house.position.copy(P(2950, 330));
        var hw = mesh(new T.CylinderGeometry(.75, .8, 1.1, 24), mat('#e2e8f0', { roughness: .3, metalness: .5 }), true); hw.position.y = .55; house.add(hw);
        var hr2 = mesh(new T.SphereGeometry(.75, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), mat('#67e8f9', { emissive: '#0891b2', emissiveIntensity: .6, transparent: true, opacity: .8 }), true); hr2.position.y = 1.1; hr2.rotation.y = Math.PI / 4; house.add(hr2);
        var door = mesh(new T.BoxGeometry(.4, .65, .02), mat('#7c3aed', { emissive: '#4c1d95', emissiveIntensity: .6 }), false); door.position.set(0, .33, .79); house.add(door);
        [-.45, .45].forEach(function (x2) { var wn = mesh(new T.BoxGeometry(.28, .28, .02), mat('#7dd3fc', { emissive: '#38bdf8', emissiveIntensity: .3 }), false); wn.position.set(x2 * .9, .7, .62); wn.rotation.y = x2 > 0 ? .5 : -.5; house.add(wn); });
        scene.add(house);

        // ---------- الفاصوليا (شخصيات المحطة) ----------
        var G = {
            body: new T.CapsuleGeometry(.3, .4, 6, 16),
            leg: new T.CapsuleGeometry(.105, .12, 4, 10),
            visor: new T.SphereGeometry(.2, 20, 14),
            shine: new T.SphereGeometry(.06, 10, 8),
            pack: new T.BoxGeometry(.38, .44, .2),
            shadow: new T.CircleGeometry(.42, 24),
            arm: new T.CapsuleGeometry(.068, .16, 4, 10),
            hand: new T.SphereGeometry(.088, 12, 10),
            ring: new T.RingGeometry(.5, .6, 36)
        };
        var visorM = mat('#1e3a5f', { roughness: .12, metalness: .4 }), shineM = mat('#e0f2fe', { emissive: '#e0f2fe', emissiveIntensity: .6 });
        var gloveM = mat('#f8fafc', { roughness: .55 });
        var shadowM = new T.MeshBasicMaterial({ color: '#000000', transparent: true, opacity: .28, depthWrite: false });
        var meRingM = new T.MeshBasicMaterial({ color: '#2dd4bf', transparent: true, opacity: .85, depthWrite: false, side: T.DoubleSide });
        var mcache = {};
        function colMats(c) { if (!mcache[c]) mcache[c] = { body: mat(c, { roughness: .45 }), dark: mat(shade(c, -.28), { roughness: .55 }) }; return mcache[c]; }
        function makeBean(c, self) {
            var m = colMats(c), root = new T.Group(), tilt = new T.Group(); tilt.position.y = .62; root.add(tilt);
            var body = mesh(G.body, m.body, true); body.position.y = .72 - .62; tilt.add(body);
            var visor = mesh(G.visor, visorM, true); visor.scale.set(1.15, .75, .7); visor.position.set(0, .93 - .62, .22); tilt.add(visor);
            var shine = mesh(G.shine, shineM, false); shine.scale.set(1.4, .6, .5); shine.position.set(.08, .99 - .62, .345); tilt.add(shine);
            var pack = mesh(G.pack, m.dark, true); pack.position.set(0, .7 - .62, -.3); tilt.add(pack);
            // اليدين: كتف → ذراع → كف (قفاز أبيض). arms[0] يسار الشاشة لما يقابلك (+x)، arms[1] اليمين
            var armM = [], arms = [.33, -.33].map(function (x) { var piv = new T.Group(); piv.position.set(x, .84 - .62, 0); var ar = mesh(G.arm, m.body, true); ar.position.y = -.13; piv.add(ar); armM.push(ar); var hd = mesh(G.hand, gloveM, true); hd.position.y = -.29; piv.add(hd); tilt.add(piv); piv.rotation.z = x > 0 ? .15 : -.15; return piv; });
            var legM = [], legs = [-.14, .14].map(function (x) { var piv = new T.Group(); piv.position.set(x, .28 - .62, 0); var lg = mesh(G.leg, m.dark, true); lg.position.y = -.12; piv.add(lg); tilt.add(piv); legM.push(lg); return piv; });
            var sh = new T.Mesh(G.shadow, shadowM); sh.rotation.x = -Math.PI / 2; sh.renderOrder = 1;
            var ring = null; if (self) { ring = new T.Mesh(G.ring, meRingM); ring.rotation.x = -Math.PI / 2; ring.renderOrder = 2; scene.add(ring); }
            scene.add(root); scene.add(sh);
            return { root: root, tilt: tilt, legs: legs, legM: legM, arms: arms, armM: armM, bodyM: m.body, dark: m.dark, sh: sh, ring: ring, c: c, yaw: 0, base: 0, px: null, pz: null, wear: null, wk: null };
        }
        function dropBean(b) { if (b.wear) b.wear.dispose(); scene.remove(b.root); scene.remove(b.sh); if (b.ring) scene.remove(b.ring); if (b.trolley) scene.remove(b.trolley); if (b.beam) { scene.remove(b.beam); scene.remove(b.burst); } }
        var beans = {};

        // كور مرمية + رشّ (مجمّعة)
        var flyM = {}, flying = [], splashG = new T.SphereGeometry(.07, 8, 6), splashM = mat('#7dd3fc', { emissive: '#38bdf8', emissiveIntensity: .5, transparent: true }), splash = [];
        function flyMesh(i) { if (!flying[i]) { flying[i] = mesh(new T.SphereGeometry(.17, 16, 12), mat('#ffffff', { roughness: .25 }), true, false); scene.add(flying[i]); } return flying[i]; }
        function splashMesh(i) { if (!splash[i]) { splash[i] = mesh(splashG, splashM, false, false); scene.add(splash[i]); } return splash[i]; }

        // ---------- الكاميرا ----------
        var camPos = new T.Vector3(), camLook = new T.Vector3(), camInit = false, size = { w: 0, h: 0 }, camSpan = 10, shSpan = 0;
        function resize() {
            var w = canvas.clientWidth, h = canvas.clientHeight; if (!w || !h) return false;
            if (w !== size.w || h !== size.h) { size.w = w; size.h = h; r.setSize(w, h, false); cam.aspect = w / h; cam.updateProjectionMatrix(); }
            return true;
        }
        function aimCam(st, dt) {
            var tp = new T.Vector3(), tl = new T.Vector3();
            if (st.follow) {
                var f = P(st.follow.x, st.follow.y, 0); f.y = Math.min(1.2, (st.follow.z || 0) * S * .5);
                var narrow = cam.aspect < 1.2 ? 1.35 : 1;
                tl.set(f.x, f.y + .5, f.z - .3);
                tp.set(f.x, f.y + 5.6 * narrow, f.z + 6.6 * narrow);
                tp.x = Math.max(-HW + 2.5, Math.min(HW - 2.5, tp.x)); tl.x += (tp.x - f.x);
            } else {
                // شاشة البث: تلحق اللاعبين (كلهم داخل الكادر) مع نقطة البداية، وتتمايل الزاوية شوي شوي
                var x0 = W.PAD.x - 450, x1 = W.PAD.x + 450, y0 = W.PAD.y - 300, y1 = W.PAD.y + 250;
                (st.players || []).forEach(function (p) { x0 = Math.min(x0, p.x - 220); x1 = Math.max(x1, p.x + 220); y0 = Math.min(y0, p.y - 260); y1 = Math.max(y1, p.y + 160); });
                var mx2 = (x0 + x1) / 2, my2 = (y0 + y1) / 2, hw2 = Math.max((x1 - x0) / 2, 1150), hd2 = Math.max((y1 - y0) / 2, 600);
                hw2 = Math.min(hw2, W.WW / 2 + 140); hd2 = Math.min(hd2, (W.H - W.TOP) / 2 + 220);
                var c3 = P(mx2, my2), vf = cam.fov * Math.PI / 180, hf = 2 * Math.atan(Math.tan(vf / 2) * cam.aspect);
                // UI البث يغطي يسار الشاشة (الباركود) وتحتها (زر البدء): نوسّع الكادر شوي ونزيحه
                var padL = (st.ui && st.ui.l) || 0, padB = (st.ui && st.ui.b) || 0;
                var d = Math.max(hw2 * S / Math.tan(hf / 2) / (1 - padL), hd2 * S / Math.tan(vf / 2) / (1 - padB) * 1.15) * 1.05;
                var el = .66, yaw = Math.sin(st.now / 1000 * .07) * .22; // زاوية أوطى شوي عشان الفضاء والقبة يبانون ورا الصالة
                var sx = -Math.tan(hf / 2) * d * padL * .5;   // نزيح الكاميرا يسار عشان المشهد يطلع بالمساحة الفاضية
                tl.set(c3.x + sx * Math.cos(yaw), 0, c3.z + .5 - sx * Math.sin(yaw));
                tp.set(tl.x + Math.sin(yaw) * Math.cos(el) * d, Math.sin(el) * d, tl.z + Math.cos(yaw) * Math.cos(el) * d);
                camSpan = Math.max(hw2, hd2) * S + 3;
            }
            var k = camInit ? 1 - Math.exp(-dt * (st.follow ? 5 : 1.4)) : 1; camInit = true;
            camPos.lerp(tp, k); camLook.lerp(tl, k); cam.position.copy(camPos); cam.lookAt(camLook);
        }

        function inTramp(x, y) { for (var i = 0; i < W.TRAMPS.length; i++) { var Tr = W.TRAMPS[i], a = (x - Tr.x) / Tr.rx, b = (y - Tr.y) / Tr.ry; if (a * a + b * b < 1) return Tr; } return null; }
        function inPit(x, y) { return x > PT.x && x < PT.x + PT.w && y > PT.y && y < PT.y + PT.h; }

        var lastNow = 0, pbDirty = 0;
        function render(st) {
            if (!resize()) return;
            var now = st.now, t = now / 1000, dt = Math.min(.05, lastNow ? (now - lastNow) / 1000 : .016); lastNow = now;
            var seen = {};
            seats.forEach(function (o) { o.used = false; });
            st.players.forEach(function (p) {
                var id = p.id; seen[id] = 1;
                var b = beans[id];
                if (b && b.c !== p.c) { dropBean(b); b = null; }
                if (!b) b = beans[id] = makeBean(p.c, p.self);
                // اللبس من «مظهري» (يتبنى من جديد لما يتغير)
                var sk = p.sk || {}, wk = [sk.hat, sk.acc, sk.top, sk.pants, sk.back, sk.fx].join('|');
                if (b.wk !== wk && window.StationWear3D) {
                    if (b.wear) { b.tilt.remove(b.wear.g); b.wear.dispose(); }
                    try { b.wear = window.StationWear3D.build(T, sk); b.tilt.add(b.wear.g); } catch (e) { b.wear = null; }
                    var lc2 = b.wear && b.wear.legs ? colMats(b.wear.legs).body : b.dark;
                    b.legM.forEach(function (m) { m.material = lc2; m.visible = !(b.wear && b.wear.hideLegs); });
                    var ac = b.wear && b.wear.arms ? colMats(b.wear.arms).body : b.bodyM; b.armM.forEach(function (m) { m.material = ac; });
                    b.holdR = !!(b.wear && b.wear.holdR);
                    b.wk = wk;
                }
                var w = P(p.x, p.y, 0), tr = inTramp(p.x, p.y), pitIn = inPit(p.x, p.y), cIn = !tr && inCastle(p.x, p.y);
                // على المرجيحة؟ (من موقعه: عند كرسي ومرتفع)
                var swI = -1, swA = 0;
                SW.seats.forEach(function (sx, i) { if (Math.abs(p.x - sx) < 30 && (p.z || 0) > 15 && Math.abs(p.y - SW.y) < 190) { swI = i; swA = Math.asin(Math.max(-1, Math.min(1, (p.y - SW.y) / SW.L))); } });
                var ssI = 0, ssA = W.seesawAng();
                [-1, 1].forEach(function (sd) { if (Math.abs(p.y - SE.y) < 14 && Math.abs(p.x - (SE.x + sd * SE.half * Math.cos(ssA))) < 26 && (p.z || 0) > 0) ssI = sd; });
                var mIn = !tr && onMerry(p.x, p.y) && (p.z || 0) < 30;
                var zpOn = onZip(p), rdI = onRider(p), zClimb = !zpOn && (p.z || 0) > 5 && Math.hypot(p.x - ZP.a.x, p.y - ZP.a.y) < 40;
                if (rdI >= 0) riders[rdI].busy = true;
                var base = swI >= 0 || ssI || zpOn || rdI >= 0 || zClimb ? 0 : tr ? .45 : (pitIn ? -.24 : (cIn ? .32 : (mIn ? .2 : 0)));
                b.base += (base - b.base) * Math.min(1, dt * 14);
                var y = b.base + (p.z || 0) * S;
                // اتجاه الوجه من الحركة
                if (b.px !== null) { var mx = w.x - b.px, mz = w.z - b.pz; if (Math.hypot(mx, mz) > .004) { var want = Math.atan2(mx, mz), dd = want - b.yaw; dd = Math.atan2(Math.sin(dd), Math.cos(dd)); b.yaw += dd * Math.min(1, dt * 12); } }
                else b.yaw = p.f < 0 ? -Math.PI / 2 : Math.PI / 2;
                b.px = w.x; b.pz = w.z;
                if ((p.z || 0) > 5 && Math.abs(p.x - L.x) < 40 && Math.abs(p.y - L.y) < 40) b.yaw = Math.PI / 2; // يطلع السلّم ووجهه للبرج
                if (swI >= 0 || p.emo) { var d0 = Math.atan2(Math.sin(-b.yaw), Math.cos(-b.yaw)); b.yaw += d0 * Math.min(1, dt * (swI >= 0 ? 14 : 8)); } // وجهه للكاميرا
                if (ssI) b.yaw = ssI < 0 ? Math.PI / 2 : -Math.PI / 2; // على الميزان ووجهه للنص
                if (rdI >= 0) b.yaw = Math.PI / 2;                  // راكب الحصان ووجهه لراسه
                if (zClimb) b.yaw = Math.PI;                         // يطلع سلّم البرج
                if (zpOn) b.yaw = Math.atan2(zB.x - zA.x, zB.z - zA.z);
                b.root.position.set(w.x, y, w.z); b.root.rotation.y = b.yaw;
                var sc = p.sc * 1.05; b.root.scale.setScalar(sc);
                var walk = p.mv && (p.z || 0) < 2, ph = t * 13;
                b.legs[0].rotation.x = walk ? Math.sin(ph) * .7 : 0; b.legs[1].rotation.x = walk ? -Math.sin(ph) * .7 : 0;
                b.tilt.position.y = .62 + (walk ? Math.abs(Math.sin(ph)) * .05 : Math.sin(t * 2.2 + id.length) * .012);
                b.tilt.rotation.set(0, 0, 0);
                if (p.slide) b.tilt.rotation.x = -.35;
                if (p.flip && now - p.flip < 650) b.tilt.rotation.x = (now - p.flip) / 650 * Math.PI * 2;
                if (p.hitAt && now - p.hitAt < 450) b.tilt.rotation.z = Math.sin((now - p.hitAt) / 35) * .25;
                if (walk) b.tilt.rotation.z += Math.sin(ph) * .06;
                if (swI >= 0) { // جالس على الكرسي ورجوله لقدّام
                    seats[swI].a = swA; seats[swI].used = true;
                    b.tilt.rotation.x = -swA; b.legs[0].rotation.x = b.legs[1].rotation.x = -1.25;
                }
                if (ssI) b.legs[0].rotation.x = b.legs[1].rotation.x = -1.3;
                if (rdI >= 0) { b.legs[0].rotation.x = b.legs[1].rotation.x = -.5; b.legs[0].rotation.z = -.5; b.legs[1].rotation.z = .5; b.tilt.rotation.z = riders[rdI].a * .9; } else { b.legs[0].rotation.z = b.legs[1].rotation.z = 0; }
                if (zpOn) { b.legs[0].rotation.x = -.5 + Math.sin(t * 6) * .25; b.legs[1].rotation.x = -.5 - Math.sin(t * 6) * .25; }
                if (zClimb) { b.legs[0].rotation.x = Math.sin(t * 14) * .6; b.legs[1].rotation.x = -Math.sin(t * 14) * .6; }
                // البكرة فوق يدينه وهو على الحبل
                if (zpOn && !b.trolley) { b.trolley = mesh(new T.BoxGeometry(.18, .14, .32), trolleyM, true); scene.add(b.trolley); }
                if (b.trolley) { b.trolley.visible = zpOn; if (zpOn) { b.trolley.position.set(w.x, y + HANG * S + .02, w.z); b.trolley.rotation.y = b.yaw; } }
                // شعاع نقطة البداية لما يدخل لاعب جديد
                var bornK = p.age != null && p.age < 1500 ? p.age / 1500 : -1;
                if (bornK >= 0 && !b.beam) { b.beam = new T.Mesh(beamGeo, beamM.clone()); b.burst = new T.Mesh(burstGeo, beamM.clone()); scene.add(b.beam); scene.add(b.burst); }
                if (b.beam) {
                    if (bornK < 0) { scene.remove(b.beam); scene.remove(b.burst); b.beam.material.dispose(); b.burst.material.dispose(); b.beam = b.burst = null; }
                    else { b.beam.position.set(w.x, 0, w.z); b.beam.material.opacity = .6 * (1 - bornK); b.beam.scale.set(1 - bornK * .6, 1, 1 - bornK * .6);
                        b.burst.position.set(w.x, .05, w.z); b.burst.scale.setScalar(1 + bornK * 3.5); b.burst.material.opacity = .8 * (1 - bornK); }
                }
                // ---------- حركة اليدين ----------
                var A0 = { x: 0, z: .15 }, A1 = { x: 0, z: -.15 }, air = (p.z || 0) > 15 && swI < 0 && !ssI;
                var onSl = (p.z || 0) > 5 && p.x > L.x + 60 && p.x < W.LADDER.x + 480 && !tr;
                if (walk) { A0.x = Math.sin(ph) * .65; A1.x = -Math.sin(ph) * .65; A0.z = .12; A1.z = -.12; }
                else { A0.x = Math.sin(t * 2 + id.length) * .05; A1.x = -A0.x; }
                if (b.holdR && !walk) { A0.x = -.7; A0.z = .2; } // ماسك غرض بيده (شنطة/دبدوب/شمسية/بالون)
                if (air) { A0 = { x: -.3, z: 2.3 }; A1 = { x: -.3, z: -2.3 }; }
                if (onSl) { A0 = { x: -.6, z: 2.6 }; A1 = { x: -.6, z: -2.6 }; }
                if (swI >= 0) { A0 = { x: -2.85, z: .32 }; A1 = { x: -2.85, z: -.32 }; }
                if (ssI) { A0 = { x: -1.25, z: -.25 }; A1 = { x: -1.25, z: .25 }; }
                if (rdI >= 0) { A0 = { x: -1.15, z: -.3 }; A1 = { x: -1.15, z: .3 }; }
                if (zpOn) { A0 = { x: 0, z: 2.95 }; A1 = { x: 0, z: -2.95 }; }
                if (zClimb) { var cs2 = Math.sin(t * 14); A0 = { x: -2.6 + cs2 * .5, z: .2 }; A1 = { x: -2.6 - cs2 * .5, z: -.2 }; }
                if (p.hitAt && now - p.hitAt < 500) { var fl = Math.sin((now - p.hitAt) / 40); A0 = { x: fl * .8, z: 1.4 + fl * .6 }; A1 = { x: -fl * .8, z: -1.4 + fl * .6 }; }
                var thr = p.throwAt && now - p.throwAt < 420 ? (now - p.throwAt) / 420 : -1;
                if (thr >= 0) A1 = { x: 2.9 - thr * 4.2, z: -.25 };
                if (p.emo) {
                    var ea2 = (now - p.emo.t0) / 1000, e2 = p.emo.e, w2 = Math.sin(ea2 * 12);
                    if (e2 === 'wave') A1 = { x: -.2, z: -2.55 + w2 * .4 };
                    else if (e2 === 'clap') { var cl = .45 + Math.sin(ea2 * 16) * .3; A0 = { x: -1.45, z: -cl }; A1 = { x: -1.45, z: cl }; }
                    else if (e2 === 'dance') { A0 = { x: -.3, z: 2.2 + Math.sin(ea2 * 10) * .5 }; A1 = { x: -.3, z: -2.2 + Math.sin(ea2 * 10) * .5 }; }
                    else if (e2 === 'party') { A0 = { x: -.2, z: 2.75 + w2 * .15 }; A1 = { x: -.2, z: -2.75 + w2 * .15 }; }
                    else if (e2 === 'laugh') { A0 = { x: -.8, z: -.45 }; A1 = { x: -.8, z: .45 }; }
                    else if (e2 === 'love') { A0 = { x: -2.1, z: -.55 }; A1 = { x: -2.1, z: .55 }; }
                    else if (e2 === 'angry') { A0 = { x: .25 + w2 * .08, z: .4 }; A1 = { x: .25 - w2 * .08, z: -.4 }; }
                    else if (e2 === 'sleep') { A0 = { x: 0, z: .05 }; A1 = { x: 0, z: -.05 }; }
                }
                var ak = 1 - Math.exp(-dt * (thr >= 0 ? 40 : 16));
                b.arms[0].rotation.x += (A0.x - b.arms[0].rotation.x) * ak; b.arms[0].rotation.z += (A0.z - b.arms[0].rotation.z) * ak;
                b.arms[1].rotation.x += (A1.x - b.arms[1].rotation.x) * ak; b.arms[1].rotation.z += (A1.z - b.arms[1].rotation.z) * ak;
                if (p.emo) { // الحركات التعبيرية
                    var ea = (now - p.emo.t0) / 1000, e = p.emo.e;
                    if (e === 'wave') b.tilt.rotation.z = Math.sin(ea * 9) * .3;
                    else if (e === 'dance') { b.root.rotation.y = b.yaw + ea * 7; b.tilt.position.y += Math.abs(Math.sin(ea * 10)) * .12; b.tilt.rotation.z = Math.sin(ea * 10) * .15; b.legs[0].rotation.x = Math.sin(ea * 10) * .6; b.legs[1].rotation.x = -Math.sin(ea * 10) * .6; }
                    else if (e === 'laugh') b.tilt.rotation.x = -.3 + Math.sin(ea * 30) * .07;
                    else if (e === 'party') { b.root.position.y += Math.abs(Math.sin(ea * 5)) * .5; if (ea < .6) b.root.rotation.y = b.yaw + ea / .6 * Math.PI * 2; }
                    else if (e === 'love') { b.tilt.rotation.z = Math.sin(ea * 3) * .15; b.root.scale.setScalar(sc * (1 + .07 * Math.abs(Math.sin(ea * 7)))); }
                    else if (e === 'angry') { b.tilt.rotation.x = .18; b.tilt.position.y += Math.abs(Math.sin(ea * 14)) * .08; b.tilt.rotation.z = Math.sin(ea * 40) * .05; }
                    else if (e === 'clap') b.tilt.rotation.x = Math.max(0, Math.sin(ea * 10)) * .35;
                    else if (e === 'sleep') { b.tilt.rotation.z = Math.min(1, ea * 2) * .7; b.tilt.position.y -= Math.min(1, ea * 2) * .2; }
                }
                if (b.wear) b.wear.tick(t);
                var gy = (tr ? .455 : (pitIn ? .3 : (cIn ? .335 : .02)));
                b.sh.position.set(w.x, gy, w.z); var ss = Math.max(.45, 1 - (p.z || 0) * S * .25) * sc; b.sh.scale.setScalar(ss); b.sh.material.opacity = .28;
                if (b.ring) { b.ring.position.set(w.x, gy + .01, w.z); b.ring.material.opacity = .55 + .3 * Math.sin(t * 3.5); }
            });
            Object.keys(beans).forEach(function (id) { if (!seen[id]) { dropBean(beans[id]); delete beans[id]; } });
            seats.forEach(function (o) { if (!o.used) o.a *= Math.pow(.15, dt); o.pv.rotation.x = -o.a; });
            var wall = Date.now() / 1000;
            riders.forEach(function (rd) { var want = rd.busy ? Math.sin(wall * 5) * .28 : 0; rd.a += (want - rd.a) * Math.min(1, dt * 6); rd.rock.rotation.z = rd.a; rd.busy = false; });
            wSpin.rotation.z = wall * .12; gond.forEach(function (g) { var a = g.a + wall * .12; g.m.position.set(Math.cos(a) * WR, Math.sin(a) * WR - .4, 0); g.m.rotation.z = -wall * .12; });
            hotB.forEach(function (h, i) { h.g.position.y = h.y + Math.sin(wall * .4 + i * 2) * .5; h.g.position.x = h.x + Math.sin(wall * .05 + i) * 4; });
            arch.material.emissiveIntensity = .8 + .4 * Math.sin(wall * 3);
            mSpin.rotation.y = -wall * MR.w;
            ssBoard.rotation.z = W.seesawAng();
            jets.forEach(function (j) { var h2 = j.hi * (.55 + .45 * Math.abs(Math.sin(wall * 1.6 + j.ph))); j.m.scale.y = h2; j.m.position.y = h2 / 2 + .05; });
            dropD.forEach(function (d, i) { var k = (wall * .9 + d.ph) % 1, r2 = k * d.s * .6 * FO.r * S; dm.position.set(Math.cos(d.a) * r2, .1 + Math.sin(k * Math.PI) * 1.1 * d.s, Math.sin(d.a) * r2); dm.rotation.set(0, 0, 0); dm.scale.setScalar(1 - k * .5); dm.updateMatrix(); drops.setMatrixAt(i, dm.matrix); });
            drops.instanceMatrix.needsUpdate = true;
            balloons.forEach(function (bm, i) { bm.position.x += Math.sin(wall * 1.5 + i) * .0015; bm.rotation.z = Math.sin(wall * 1.2 + i) * .12; });
            ducks.forEach(function (dg, i) { var da = wall * (.25 + i * .07) + i * 2.1; dg.position.set(pond.position.x + Math.cos(da) * 1.5, .5 + Math.sin(wall * 2 + i) * .12, pond.position.z + Math.sin(da) * .7); dg.rotation.y = -da - Math.PI / 2; });
            var cdip = CA.dip && now - CA.dip < 380 ? Math.sin((now - CA.dip) / 380 * Math.PI) : 0;
            cBed.position.y = .31 - cdip * .08; cBase.scale.y = 1 - cdip * .12; cBase.position.y = .15 * cBase.scale.y;
            backW.scale.z = 1 + cdip * .15;

            // الترامبولين ينضغط
            tramps.forEach(function (o) { var d = o.T.dip && now - o.T.dip < 350 ? Math.sin((now - o.T.dip) / 350 * Math.PI) : 0; o.sheet.position.y = .44 - d * .14; });
            // كور الحوض تهتز
            var jig = false;
            PB.forEach(function (b, i) {
                var a = b.j ? now - b.j : 1e9;
                if (a < 520) { var j = Math.sin(a / 40) * .07 * (1 - a / 520); dm.position.set(pbBase[i].x + j * .5, pbBase[i].y + Math.abs(j) * 1.6, pbBase[i].z); dm.rotation.set(0, 0, 0); dm.scale.set(1, 1, 1); dm.updateMatrix(); pitBalls.setMatrixAt(i, dm.matrix); jig = true; b.jd = 1; }
                else if (b.jd) { dm.position.copy(pbBase[i]); dm.rotation.set(0, 0, 0); dm.scale.set(1, 1, 1); dm.updateMatrix(); pitBalls.setMatrixAt(i, dm.matrix); b.jd = 0; jig = true; }
            });
            if (jig) pitBalls.instanceMatrix.needsUpdate = true;

            // الكور المرمية
            st.balls.forEach(function (b, i) { var m = flyMesh(i); m.visible = true; m.position.copy(P(b.x, b.y, b.z)); if (m.userData.c !== b.c) { m.material.color.set(b.c); m.userData.c = b.c; } m.rotation.x += dt * 12; });
            for (var k = st.balls.length; k < flying.length; k++) flying[k].visible = false;
            st.fx.forEach(function (f, i) { var m = splashMesh(i); m.visible = true; m.position.copy(P(f.x, f.y, f.z)); m.scale.setScalar(Math.max(.2, 1 - f.a)); });
            for (var k2 = st.fx.length; k2 < splash.length; k2++) splash[k2].visible = false;

            clouds.forEach(function (c, i) { c.position.x += dt * (.15 + i * .03); c.rotation.x += dt * .1; c.rotation.y += dt * (.05 + i * .01); if (c.position.x > 50) c.position.x = -50; });
            padRing.material.emissiveIntensity = .5 + .5 * Math.sin(t * 3);

            aimCam(st, dt);
            sun.target.position.set(camLook.x, 0, camLook.z);
            if (host && Math.abs(camSpan - shSpan) > .8) { shSpan = camSpan; sc.left = -shSpan; sc.right = shSpan; sc.top = shSpan; sc.bottom = -shSpan; sc.updateProjectionMatrix(); } sun.position.set(sun.target.position.x - 7, 13, sun.target.position.z + 7);
            r.render(scene, cam);
        }

        var pv = new T.Vector3();
        function project(x, y, z) {
            pv.copy(P(x, y, z)).project(cam);
            return { x: (pv.x + 1) / 2 * size.w, y: (1 - pv.y) / 2 * size.h, ok: pv.z < 1 };
        }
        function heightOf(id) { var b = beans[id]; return b ? b.root.position.y / S : 0; }

        function dispose() {
            Object.keys(beans).forEach(function (id) { dropBean(beans[id]); });
            scene.traverse(function (o) { if (o.geometry) o.geometry.dispose(); [].concat(o.material || []).forEach(function (m) { for (var k in m) if (m[k] && m[k].isTexture) m[k].dispose(); m.dispose(); }); });
            Object.keys(G).forEach(function (k) { G[k].dispose(); });
            skyTex.dispose(); r.dispose();
        }
        return { render: render, project: project, heightOf: heightOf, dispose: dispose };
    }

    window.StationPark3D = { mount: mount };
})();
