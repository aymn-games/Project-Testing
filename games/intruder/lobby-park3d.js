/**
 * حديقة الألعاب الثري دي — طبقة العرض فقط للوبي محطة سهيل (lobby-park.js هو اللي يحرّك ويحسب).
 *
 * حديقة خارجية: عشب وأشجار وسور، زحليقة بسلّم، ترامبولينين، حوض كور، ومنصة دخول.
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
    var S = 0.01, CX = 900, CY = 595;

    function rnd(seed) { var x = Math.sin(seed * 127.1) * 43758.5453; return x - Math.floor(x); }
    function shade(hex, k) { var n = parseInt(String(hex || '#888').slice(1), 16) || 0x888888, r = n >> 16 & 255, g = n >> 8 & 255, b = n & 255; var f = function (v) { return Math.max(0, Math.min(255, Math.round(k < 0 ? v * (1 + k) : v + (255 - v) * k))); }; return '#' + ((1 << 24) + (f(r) << 16) + (f(g) << 8) + f(b)).toString(16).slice(1); }

    function mount(canvas, W) {
        return import(THREE_URL).then(function (T) { return build(T, canvas, W); });
    }

    function build(T, canvas, W) {
        var host = !!W.host;
        var r = new T.WebGLRenderer({ canvas: canvas, antialias: true, powerPreference: 'high-performance' });
        r.setPixelRatio(Math.min(window.devicePixelRatio || 1, host ? 1.5 : 1.25));
        r.outputColorSpace = T.SRGBColorSpace;
        r.toneMapping = T.ACESFilmicToneMapping; r.toneMappingExposure = 1.05;
        r.shadowMap.enabled = true; r.shadowMap.type = T.PCFSoftShadowMap;

        var scene = new T.Scene();
        var cam = new T.PerspectiveCamera(42, 1, 0.1, 160);
        var P = function (x, y, z) { return new T.Vector3((x - CX) * S, (z || 0) * S, (y - CY) * S); };

        // ---------- السماء والإضاءة ----------
        var sky = document.createElement('canvas'); sky.width = 4; sky.height = 256;
        var sg = sky.getContext('2d'), gr = sg.createLinearGradient(0, 0, 0, 256);
        gr.addColorStop(0, '#3d8fe0'); gr.addColorStop(.55, '#8fd0ff'); gr.addColorStop(1, '#dff3ff');
        sg.fillStyle = gr; sg.fillRect(0, 0, 4, 256);
        var skyTex = new T.CanvasTexture(sky); skyTex.colorSpace = T.SRGBColorSpace; scene.background = skyTex;
        scene.fog = new T.Fog('#cfeaff', 26, 70);
        scene.add(new T.HemisphereLight('#d6ecff', '#4f7a34', 1.15));
        var sun = new T.DirectionalLight('#fff1d6', 2.3);
        sun.position.set(-7, 13, 7); sun.castShadow = true;
        sun.shadow.mapSize.set(host ? 2048 : 1024, host ? 2048 : 1024);
        var sc = sun.shadow.camera; sc.left = -12; sc.right = 12; sc.top = 9; sc.bottom = -9; sc.near = 1; sc.far = 40;
        sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.02;
        scene.add(sun); scene.add(sun.target);

        function mat(c, o) { var m = new T.MeshStandardMaterial(Object.assign({ color: c, roughness: .7, metalness: 0 }, o || {})); return m; }
        function mesh(g, m, cast, recv) { var x = new T.Mesh(g, m); x.castShadow = !!cast; x.receiveShadow = recv !== false; return x; }
        function tex(w, h, draw, rep) { var c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); var t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 4; if (rep) { t.wrapS = t.wrapT = T.RepeatWrapping; t.repeat.set(rep[0], rep[1]); } return t; }

        // ---------- الأرض: عشب + أرضية مطاط ملوّنة لمنطقة اللعب ----------
        var grass = tex(256, 256, function (g, w, h) {
            g.fillStyle = '#5fae4a'; g.fillRect(0, 0, w, h);
            for (var i = 0; i < 2600; i++) { var x = rnd(i + 3) * w, y = rnd(i + 77) * h, k = rnd(i + 11); g.fillStyle = k < .5 ? 'rgba(46,120,40,.55)' : (k < .85 ? 'rgba(120,190,80,.5)' : 'rgba(170,215,110,.45)'); g.fillRect(x, y, 2, 4 + k * 4); }
        }, [40, 40]);
        var ground = mesh(new T.PlaneGeometry(120, 120), mat('#ffffff', { map: grass, roughness: .95 }));
        ground.rotation.x = -Math.PI / 2; scene.add(ground);

        var matTex = tex(1024, 460, function (g, w, h) {
            g.fillStyle = '#f2b84b'; g.fillRect(0, 0, w, h);
            var cols = ['#ef7d57', '#4cc3d9', '#7bd389', '#b28dff', '#ffd166', '#ff8fab'];
            for (var i = 0; i < 46; i++) { g.beginPath(); g.arc(rnd(i + 5) * w, rnd(i + 51) * h, 18 + rnd(i + 9) * 46, 0, 7); g.fillStyle = cols[i % cols.length]; g.globalAlpha = .55; g.fill(); }
            g.globalAlpha = 1;
            for (var j = 0; j < 9000; j++) { g.fillStyle = 'rgba(0,0,0,' + (rnd(j) * .06) + ')'; g.fillRect(rnd(j + 1) * w, rnd(j + 2) * h, 2, 2); }
            g.lineWidth = 10; g.strokeStyle = 'rgba(255,255,255,.65)'; g.strokeRect(6, 6, w - 12, h - 12);
        });
        var shp = new T.Shape(), mw = 17.9, md = 8.2, rr = 0.9;
        shp.moveTo(-mw / 2 + rr, -md / 2); shp.lineTo(mw / 2 - rr, -md / 2); shp.quadraticCurveTo(mw / 2, -md / 2, mw / 2, -md / 2 + rr);
        shp.lineTo(mw / 2, md / 2 - rr); shp.quadraticCurveTo(mw / 2, md / 2, mw / 2 - rr, md / 2); shp.lineTo(-mw / 2 + rr, md / 2);
        shp.quadraticCurveTo(-mw / 2, md / 2, -mw / 2, md / 2 - rr); shp.lineTo(-mw / 2, -md / 2 + rr); shp.quadraticCurveTo(-mw / 2, -md / 2, -mw / 2 + rr, -md / 2);
        var mg = new T.ShapeGeometry(shp, 6), uv = mg.attributes.uv, pa = mg.attributes.position;
        for (var u = 0; u < uv.count; u++) uv.setXY(u, pa.getX(u) / mw + .5, pa.getY(u) / md + .5);
        var playMat = mesh(mg, mat('#ffffff', { map: matTex, roughness: .9 }));
        playMat.rotation.x = -Math.PI / 2; playMat.position.set(0, 0.012, (W.MAT_CY - CY) * S); scene.add(playMat);
        // حافة المطاط
        var edgeM = mat('#e2e8f0', { roughness: .6 });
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
        var fenceM = mat('#f8fafc', { roughness: .55 });
        var picket = new T.BoxGeometry(.09, .62, .05), rail = new T.BoxGeometry(1, .07, .04);
        var fz = (W.TOP - 25 - CY) * S, fx0 = -9.35, fx1 = 9.35, fzb = (W.H + 25 - CY) * S;
        var pickets = [];
        for (var px = fx0; px <= fx1 + .01; px += .3) pickets.push([px, fz, 0]);
        for (var pz = fz + .3; pz <= fzb; pz += .3) { pickets.push([fx0, pz, 1]); pickets.push([fx1, pz, 1]); }
        var pim = new T.InstancedMesh(picket, fenceM, pickets.length), dm = new T.Object3D();
        pickets.forEach(function (q, i) { dm.position.set(q[0], .31, q[1]); dm.rotation.set(0, q[2] ? Math.PI / 2 : 0, 0); dm.updateMatrix(); pim.setMatrixAt(i, dm.matrix); });
        pim.castShadow = true; pim.receiveShadow = true; scene.add(pim);
        [[0, fz, fx1 - fx0, 0], [fx0, (fz + fzb) / 2, fzb - fz, 1], [fx1, (fz + fzb) / 2, fzb - fz, 1]].forEach(function (q) {
            [.18, .46].forEach(function (hy) { var rl = mesh(rail, fenceM, true); rl.scale.x = q[2]; rl.position.set(q[0], hy, q[1]); if (q[3]) rl.rotation.y = Math.PI / 2; rl.position.z += q[3] ? 0 : -.04; scene.add(rl); });
        });

        // ---------- لافتة بوابة الحديقة ----------
        var signTex = tex(1024, 220, function (g, w, h) {
            var gg = g.createLinearGradient(0, 0, 0, h); gg.addColorStop(0, '#7c3aed'); gg.addColorStop(1, '#db2777');
            g.fillStyle = gg; g.beginPath(); if (g.roundRect) g.roundRect(8, 8, w - 16, h - 16, 60); else g.rect(8, 8, w - 16, h - 16); g.fill();
            g.lineWidth = 14; g.strokeStyle = '#fde68a'; g.stroke();
            g.fillStyle = '#fff'; g.font = '900 118px Zain, "IBM Plex Sans Arabic", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.direction = 'rtl';
            g.shadowColor = 'rgba(0,0,0,.35)'; g.shadowBlur = 12; g.fillText('حديقة الألعاب', w / 2, h / 2 + 6);
        });
        var sign = new T.Group(); sign.position.set(0, 0, fz - .25);
        var postM = mat('#7c3aed', { roughness: .5 });
        [-2.35, 2.35].forEach(function (x) { var p = mesh(new T.CylinderGeometry(.11, .13, 2.9, 12), postM, true); p.position.set(x, 1.45, 0); sign.add(p); var b = mesh(new T.SphereGeometry(.2, 16, 12), mat('#fde047', { roughness: .35 }), true); b.position.set(x, 3, 0); sign.add(b); });
        var board = mesh(new T.PlaneGeometry(4.4, .95), mat('#ffffff', { map: signTex, roughness: .5 }), true); board.position.set(0, 2.35, .02); sign.add(board);
        var boardBack = mesh(new T.BoxGeometry(4.5, 1.02, .08), mat('#4c1d95'), true); boardBack.position.set(0, 2.35, -.05); sign.add(boardBack);
        scene.add(sign);

        // ---------- أشجار وشجيرات وتلال وغيوم ----------
        var trees = [];
        for (var ti = 0; ti < 15; ti++) trees.push([-12 + ti * 1.75 + (rnd(ti + 4) - .5) * .8, fz - 1.4 - rnd(ti + 8) * 3.2]);
        for (var tj = 0; tj < 6; tj++) { trees.push([fx0 - 1.3 - rnd(tj + 20) * 2, fz + tj * 1.6]); trees.push([fx1 + 1.3 + rnd(tj + 40) * 2, fz + tj * 1.6]); }
        trees.push([fx0 - 1, fzb + 1.4]); trees.push([fx1 + 1.2, fzb + 1.2]);
        var trunkG = new T.CylinderGeometry(.12, .18, 1.3, 8), leafG = new T.IcosahedronGeometry(1, 1);
        var trunks = new T.InstancedMesh(trunkG, mat('#8b5a2b', { roughness: .9 }), trees.length);
        var leaves = new T.InstancedMesh(leafG, mat('#ffffff', { roughness: .85, flatShading: true }), trees.length * 2);
        var lc = new T.Color();
        trees.forEach(function (q, i) {
            var s = .85 + rnd(i + 60) * .55;
            dm.rotation.set(0, 0, 0); dm.scale.set(s, s, s); dm.position.set(q[0], .65 * s, q[1]); dm.updateMatrix(); trunks.setMatrixAt(i, dm.matrix);
            for (var k = 0; k < 2; k++) {
                var ls = s * (k ? .72 : 1.05);
                dm.scale.set(ls, ls * .92, ls); dm.position.set(q[0] + (k ? .25 : 0) * s, (1.75 + k * .75) * s, q[1] + (k ? -.1 : 0)); dm.rotation.set(0, rnd(i + k) * 3, 0); dm.updateMatrix();
                leaves.setMatrixAt(i * 2 + k, dm.matrix); lc.setHSL(.27 + rnd(i * 3 + k) * .08, .55, .32 + rnd(i + k * 9) * .12); leaves.setColorAt(i * 2 + k, lc);
            }
        });
        [trunks, leaves].forEach(function (m) { m.castShadow = true; m.receiveShadow = true; scene.add(m); });
        var bushPos = [[-6.5, fz + .45], [-3.6, fz + .4], [3.6, fz + .4], [7.2, fz + .45], [fx0 + .45, fzb - .4], [fx1 - .45, fzb - .4]];
        var bushes = new T.InstancedMesh(new T.IcosahedronGeometry(.42, 1), mat('#3f9b3a', { roughness: .9, flatShading: true }), bushPos.length * 2);
        bushPos.forEach(function (q, i) { for (var k = 0; k < 2; k++) { dm.rotation.set(0, i, 0); dm.scale.set(1.1 - k * .3, .8, 1); dm.position.set(q[0] + k * .45, .3, q[1] + k * .05); dm.updateMatrix(); bushes.setMatrixAt(i * 2 + k, dm.matrix); } });
        bushes.castShadow = true; scene.add(bushes);
        var hillM = mat('#6fb556', { roughness: 1 });
        [[-24, -34, 14], [4, -40, 18], [30, -32, 13]].forEach(function (h) { var m = mesh(new T.SphereGeometry(h[2], 24, 12), hillM, false); m.scale.y = .32; m.position.set(h[0], -1, h[1]); scene.add(m); });
        var cloudM = mat('#ffffff', { roughness: 1, emissive: '#ffffff', emissiveIntensity: .25 }), clouds = [];
        for (var ci = 0; ci < 6; ci++) {
            var cg = new T.Group();
            for (var cj = 0; cj < 4; cj++) { var cs = mesh(new T.SphereGeometry(.9 + rnd(ci * 5 + cj) * .7, 14, 10), cloudM, false, false); cs.position.set(cj * 1.1 - 1.6, rnd(ci + cj * 7) * .5, rnd(ci * 2 + cj) * .6); cg.add(cs); }
            cg.position.set(-26 + ci * 10 + rnd(ci) * 4, 9 + rnd(ci + 3) * 4, -24 - rnd(ci + 6) * 10); cg.scale.y = .6; scene.add(cg); clouds.push(cg);
        }

        // ---------- الزحليقة ----------
        var L = W.LADDER, H = W.SLIDE_Z * S, tower = new T.Group(), tx = L.x + 72; // السلّم على يسار البرج بمكان LADDER بالضبط
        tower.position.copy(P(tx, L.y));
        var postM2 = mat('#7c3aed', { roughness: .45 }), red = mat('#ef4444', { roughness: .5 }), steel = mat('#cbd5e1', { roughness: .35, metalness: .5 });
        [[-.42, -.42], [.42, -.42], [-.42, .42], [.42, .42]].forEach(function (q) { var p = mesh(new T.CylinderGeometry(.07, .07, H + 1.05, 10), postM2, true); p.position.set(q[0], (H + 1.05) / 2, q[1]); tower.add(p); });
        var deck = mesh(new T.BoxGeometry(1, .1, 1), mat('#60a5fa', { roughness: .6 }), true); deck.position.y = H - .05; tower.add(deck);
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
        var chute = mesh(chG, mat('#facc15', { roughness: .3, side: T.DoubleSide }), true); scene.add(chute);
        var mid = pts[Math.round(N * .45)], leg = mesh(new T.CylinderGeometry(.07, .07, mid.y, 10), postM2, true); leg.position.set(mid.x, mid.y / 2, mid.z); scene.add(leg);

        // ---------- الترامبولين ----------
        var tramps = W.TRAMPS.map(function (Tr) {
            var g = new T.Group(); g.position.copy(P(Tr.x, Tr.y)); var R = Tr.rx * S;
            var frame = mesh(new T.TorusGeometry(R, .1, 10, 44), mat('#2563eb', { roughness: .4 }), true); frame.rotation.x = Math.PI / 2; frame.position.y = .45; g.add(frame);
            var springs = mesh(new T.TorusGeometry(R - .12, .035, 6, 44), mat('#fde047', { roughness: .4 }), false); springs.rotation.x = Math.PI / 2; springs.position.y = .45; g.add(springs);
            var sheet = mesh(new T.CircleGeometry(R - .16, 36), mat('#111827', { roughness: .8 })); sheet.rotation.x = -Math.PI / 2; sheet.position.y = .44; g.add(sheet);
            for (var k = 0; k < 6; k++) { var an = k / 6 * Math.PI * 2, lg = mesh(new T.CylinderGeometry(.05, .05, .45, 8), steel, true); lg.position.set(Math.cos(an) * R * .95, .225, Math.sin(an) * R * .95); g.add(lg); }
            scene.add(g); return { T: Tr, sheet: sheet };
        });

        // ---------- حوض الكور ----------
        var PT = W.PIT, pit = new T.Group(), pw = PT.w * S, pd = PT.h * S;
        pit.position.copy(P(PT.x + PT.w / 2, PT.y + PT.h / 2));
        var pad2 = mat('#a855f7', { roughness: .6 }), padT = mat('#f472b6', { roughness: .6 });
        [[0, -pd / 2 - .09, pw + .36, .18], [0, pd / 2 + .09, pw + .36, .18], [-pw / 2 - .09, 0, .18, pd], [pw / 2 + .09, 0, .18, pd]].forEach(function (e, i) {
            var b = mesh(new T.BoxGeometry(e[2], .38, e[3]), pad2, true); b.position.set(e[0], .19, e[1]); pit.add(b);
            var tp = mesh(new T.BoxGeometry(e[2] + .02, .07, e[3] + .02), padT, true); tp.position.set(e[0], .41, e[1]); pit.add(tp);
        });
        var pitFloor = mesh(new T.PlaneGeometry(pw, pd), mat('#2e1065')); pitFloor.rotation.x = -Math.PI / 2; pitFloor.position.y = .02; pit.add(pitFloor);
        scene.add(pit);
        var PB = W.PIT_BALLS, ballG = new T.SphereGeometry(.15, 14, 10);
        var pitBalls = new T.InstancedMesh(ballG, mat('#ffffff', { roughness: .25 }), PB.length);
        var pbBase = PB.map(function (b, i) { return P(b.x, b.y, 12 + rnd(i + 300) * 16); });
        PB.forEach(function (b, i) { dm.rotation.set(0, 0, 0); dm.scale.set(1, 1, 1); dm.position.copy(pbBase[i]); dm.updateMatrix(); pitBalls.setMatrixAt(i, dm.matrix); pitBalls.setColorAt(i, lc.set(b.c)); });
        pitBalls.castShadow = true; pitBalls.receiveShadow = true; scene.add(pitBalls);

        function bar(a, b, r, m) {
            var d = new T.Vector3().subVectors(b, a), len = d.length(), c = mesh(new T.CylinderGeometry(r, r, len, 10), m, true);
            c.position.copy(a).addScaledVector(d, .5); c.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), d.normalize()); scene.add(c); return c;
        }
        // ---------- المرجيحة ----------
        var SW = W.SWING, swz = (SW.y - CY) * S, swH = SW.H * S, swL = SW.L * S;
        var swRed = mat('#ef4444', { roughness: .45 }), swBlue = mat('#2563eb', { roughness: .45 }), ropeM = mat('#cbd5e1', { metalness: .5, roughness: .3 });
        [SW.x0, SW.x1].forEach(function (x) {
            var X = (x - CX) * S, tp = new T.Vector3(X, swH + .05, swz);
            bar(new T.Vector3(X, 0, swz - .8), tp, .065, swRed); bar(new T.Vector3(X, 0, swz + .8), tp, .065, swRed);
        });
        bar(new T.Vector3((SW.x0 - CX) * S - .12, swH + .05, swz), new T.Vector3((SW.x1 - CX) * S + .12, swH + .05, swz), .075, swBlue);
        var seats = SW.seats.map(function (sx) {
            var pv = new T.Group(); pv.position.set((sx - CX) * S, swH, swz);
            [-.25, .25].forEach(function (dx) { var rope = mesh(new T.CylinderGeometry(.013, .013, swL, 6), ropeM, true); rope.position.set(dx, -swL / 2, 0); pv.add(rope); });
            var seat = mesh(new T.BoxGeometry(.62, .06, .28), mat('#facc15', { roughness: .5 }), true); seat.position.y = -swL; pv.add(seat);
            scene.add(pv); return { pv: pv, a: 0, used: false };
        });

        // ---------- النطاطية ----------
        var CA = W.CASTLE, cw = CA.w * S, cd = CA.h * S, castle = new T.Group();
        castle.position.set((CA.x + CA.w / 2 - CX) * S, 0, (CA.y + CA.h / 2 - CY) * S);
        var cRed = mat('#ef4444', { roughness: .45 }), cYel = mat('#facc15', { roughness: .45 }), cBlu = mat('#3b82f6', { roughness: .45 }), cGrn = mat('#22c55e', { roughness: .45 });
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
        cwall(cw, .4, 0, cd / 2, 0, mat('#ffffff', { transparent: true, opacity: .45, roughness: .4 }), cRed);
        [[-cw / 2, -cd / 2, cBlu], [cw / 2, -cd / 2, cGrn], [-cw / 2, cd / 2, cGrn], [cw / 2, cd / 2, cBlu]].forEach(function (q, i) {
            var tw = mesh(new T.CylinderGeometry(.3, .34, 1.75, 18), q[2], true); tw.position.set(q[0], .875, q[1]); castle.add(tw);
            var tp = mesh(new T.ConeGeometry(.36, .5, 18), i % 2 ? cRed : cYel, true); tp.position.set(q[0], 2.0, q[1]); castle.add(tp);
        });
        var arch = mesh(new T.TorusGeometry(cd / 2, .13, 10, 24, Math.PI), cYel, true); arch.position.set(cw / 2, 1.2, 0); arch.rotation.y = Math.PI / 2; castle.add(arch);
        var cSign = tex(512, 128, function (g, w, h) { g.fillStyle = '#fde047'; g.fillRect(0, 0, w, h); g.fillStyle = '#b91c1c'; g.font = '900 84px Zain, "IBM Plex Sans Arabic", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.direction = 'rtl'; g.fillText('النطّاطية', w / 2, h / 2 + 4); });
        var cs = mesh(new T.PlaneGeometry(1.9, .48), mat('#ffffff', { map: cSign, roughness: .6 }), false); cs.position.set(0, 1.05, -cd / 2 + .11); castle.add(cs);
        scene.add(castle);
        function inCastle(x, y) { return x > CA.x && x < CA.x + CA.w && y > CA.y && y < CA.y + CA.h; }

        // ---------- الفاصوليا (شخصيات المحطة) ----------
        var G = {
            body: new T.CapsuleGeometry(.3, .4, 6, 16),
            leg: new T.CapsuleGeometry(.105, .12, 4, 10),
            visor: new T.SphereGeometry(.2, 20, 14),
            shine: new T.SphereGeometry(.06, 10, 8),
            pack: new T.BoxGeometry(.38, .44, .2),
            shadow: new T.CircleGeometry(.42, 24),
            ring: new T.RingGeometry(.5, .6, 36)
        };
        var visorM = mat('#1e3a5f', { roughness: .12, metalness: .4 }), shineM = mat('#e0f2fe', { emissive: '#e0f2fe', emissiveIntensity: .6 });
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
            var legM = [], legs = [-.14, .14].map(function (x) { var piv = new T.Group(); piv.position.set(x, .28 - .62, 0); var lg = mesh(G.leg, m.dark, true); lg.position.y = -.12; piv.add(lg); tilt.add(piv); legM.push(lg); return piv; });
            var sh = new T.Mesh(G.shadow, shadowM); sh.rotation.x = -Math.PI / 2; sh.renderOrder = 1;
            var ring = null; if (self) { ring = new T.Mesh(G.ring, meRingM); ring.rotation.x = -Math.PI / 2; ring.renderOrder = 2; scene.add(ring); }
            scene.add(root); scene.add(sh);
            return { root: root, tilt: tilt, legs: legs, legM: legM, dark: m.dark, sh: sh, ring: ring, c: c, yaw: 0, base: 0, px: null, pz: null, wear: null, wk: null };
        }
        function dropBean(b) { if (b.wear) b.wear.dispose(); scene.remove(b.root); scene.remove(b.sh); if (b.ring) scene.remove(b.ring); }
        var beans = {};

        // كور مرمية + رشّ (مجمّعة)
        var flyM = {}, flying = [], splashG = new T.SphereGeometry(.07, 8, 6), splashM = mat('#7dd3fc', { emissive: '#38bdf8', emissiveIntensity: .5, transparent: true }), splash = [];
        function flyMesh(i) { if (!flying[i]) { flying[i] = mesh(new T.SphereGeometry(.17, 16, 12), mat('#ffffff', { roughness: .25 }), true, false); scene.add(flying[i]); } return flying[i]; }
        function splashMesh(i) { if (!splash[i]) { splash[i] = mesh(splashG, splashM, false, false); scene.add(splash[i]); } return splash[i]; }

        // ---------- الكاميرا ----------
        var camPos = new T.Vector3(), camLook = new T.Vector3(), camInit = false, size = { w: 0, h: 0 };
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
                tp.x = Math.max(-7, Math.min(7, tp.x)); tl.x += (tp.x - f.x);
            } else {
                // المذيع: الحديقة كاملة من فوق بزاوية
                var vf = cam.fov * Math.PI / 180, hf = 2 * Math.atan(Math.tan(vf / 2) * cam.aspect);
                var d = Math.max(10.4 / Math.tan(hf / 2), 6.4 / Math.tan(vf / 2)) * 1.02, el = .9;
                tl.set(0, 0, .35); tp.set(0, Math.sin(el) * d, .35 + Math.cos(el) * d);
            }
            var k = camInit ? 1 - Math.exp(-dt * 5) : 1; camInit = true;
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
                    b.wk = wk;
                }
                var w = P(p.x, p.y, 0), tr = inTramp(p.x, p.y), pitIn = inPit(p.x, p.y), cIn = !tr && inCastle(p.x, p.y);
                // على المرجيحة؟ (من موقعه: عند كرسي ومرتفع)
                var swI = -1, swA = 0;
                SW.seats.forEach(function (sx, i) { if (Math.abs(p.x - sx) < 30 && (p.z || 0) > 15 && Math.abs(p.y - SW.y) < 190) { swI = i; swA = Math.asin(Math.max(-1, Math.min(1, (p.y - SW.y) / SW.L))); } });
                var base = swI >= 0 ? 0 : tr ? .45 : (pitIn ? -.24 : (cIn ? .32 : 0));
                b.base += (base - b.base) * Math.min(1, dt * 14);
                var y = b.base + (p.z || 0) * S;
                // اتجاه الوجه من الحركة
                if (b.px !== null) { var mx = w.x - b.px, mz = w.z - b.pz; if (Math.hypot(mx, mz) > .004) { var want = Math.atan2(mx, mz), dd = want - b.yaw; dd = Math.atan2(Math.sin(dd), Math.cos(dd)); b.yaw += dd * Math.min(1, dt * 12); } }
                else b.yaw = p.f < 0 ? -Math.PI / 2 : Math.PI / 2;
                b.px = w.x; b.pz = w.z;
                if ((p.z || 0) > 5 && Math.abs(p.x - L.x) < 40 && Math.abs(p.y - L.y) < 40) b.yaw = Math.PI / 2; // يطلع السلّم ووجهه للبرج
                if (swI >= 0 || p.emo) { var d0 = Math.atan2(Math.sin(-b.yaw), Math.cos(-b.yaw)); b.yaw += d0 * Math.min(1, dt * (swI >= 0 ? 14 : 8)); } // وجهه للكاميرا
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

            clouds.forEach(function (c, i) { c.position.x += dt * (.25 + i * .04); if (c.position.x > 34) c.position.x = -34; });
            padRing.material.emissiveIntensity = .5 + .5 * Math.sin(t * 3);

            aimCam(st, dt);
            sun.target.position.set(cam.position.x * .4, 0, 0); sun.position.set(sun.target.position.x - 7, 13, 7);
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
