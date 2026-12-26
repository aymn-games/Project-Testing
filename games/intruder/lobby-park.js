/**
 * صالة الألعاب — لوبي الانتظار بمحطة سهيل (قبل ما يبدأ المذيع الجولة).
 *
 * كل لاعب يتحرك من جواله (جويستك أو الأسهم)، ينط (وعلى الترامبولين ينط أعلى)،
 * يطلع الزحليقة من سلّمها ويتزحلق، يتمرجح، ينط بالنطاطية، يسوي حركات (إيموت)، ويرمي كور
 * على الباقين. اللي تجيه كورة تنرشّ وتدفّه. اللبس من «مظهري» يطلع عليه (lobby-wear3d.js).
 * شاشة المذيع تعرض الصالة كاملة بكل اللاعبين.
 *
 * الخادم (backend/station/station-lobby.js) يوزع المواقع ويحسب الإصابات — نفس الثوابت تحت.
 *
 *   const park = StationPark.create({ me: '<id اللاعب>'|null, send: msg => ws.send(msg) });
 *   park.players(list)          // لاعبين الروم [{id,name,c,...لبس}]
 *   park.msg(m)                 // رسائل الخادم: lob / lball / lhit — ترجع true لو تخصها
 *   park.frame(canvas, t, opts) // الرسم كل فريم. opts: { sel: id للطرد, onJoin(), gl: كانفس الثري دي, ui: { l, b } نسبة الشاشة اللي تغطيها واجهة البث يسار/تحت }
 *   park.jump(); park.toss();   // أزرار الجوال
 *   park.emote('wave')          // حركة تعبيرية — StationPark.EMOTES فيها القائمة
 *   park.pick(x, y)             // id اللاعب تحت نقطة (إحداثيات الكانفس) — للطرد بشاشة المذيع
 */
(function () {
    'use strict';

    var WW = 4000, WH = 2200, TOP = 190;               // نفس station-lobby.js (الحديقة ~40×20 متر)
    var BALL_SPEED = 950, BALL_LIFE = 750;
    var SPEED = 430, G = 1700, JUMP = 560, TRAMP = 760, TRAMP_HI = 1020, CS = 1.15;
    var LADDER = { x: 420, y: 720 }, SLIDE_Z = 240, SLIDE_END = { x: 890, y: 790 };
    var TRAMPS = [{ x: 3400, y: 520, rx: 115, ry: 115 }, { x: 3720, y: 780, rx: 108, ry: 108 }, { x: 3420, y: 1040, rx: 100, ry: 100 }, { x: 3760, y: 1300, rx: 105, ry: 105 }]; // دوائر حقيقية بالثري دي
    var PIT = { x: 1450, y: 1660, w: 460, h: 230 };
    var PAD = { x: 2000, y: 1150 };                     // نقطة البداية: كل لاعب يطلع منها أول ما يدخل
    // المرجيحة: عارضة على عرض x، والكراسي تتأرجح لقدّام/ورا (y). L طول الحبل وH ارتفاع العارضة
    var SWING = { y: 470, x0: 1500, x1: 1780, seats: [1590, 1690], L: 160, H: 205 };
    // النطاطية: جدرانها يمين/يسار/ورا، ومدخلها من اليمين (جهة منصة الدخول)
    var CASTLE = { x: 150, y: 1500, w: 580, h: 270 }, CASTLE_V = 610, CASTLE_HI = 900;
    // الدوّارة: تلف اللي واقف عليها (السرعة بالراديان/ثانية، والزاوية من ساعة الجهاز فتطلع متقاربة عند الكل)
    var MERRY = { x: 2520, y: 1850, r: 175, w: 1.1, h: 20 };
    // الميزان: لوح يتأرجح حول نصه، وكل طرف فيه كرسي. half نص الطول وH ارتفاع النص
    var SEESAW = { x: 3050, y: 1720, half: 140, H: 45, amp: .28, w: 2.1 };
    var FOUNTAIN = { x: 1050, y: 1990, r: 130 };         // رشاش ماء يرشّ اللي يمشي فيه
    var SANDBOX = { x: 3420, y: 1820, w: 400, h: 230 };  // حوض رمل
    // حبل الانزلاق: يطلع البرج عند a وينزلق معلّق بالحبل لين b. TOWER ارتفاع منصة البرج
    var ZIP = { a: { x: 2420, y: 560 }, b: { x: 3150, y: 1080 }, TOWER: 260, END: 60, CLIMB: .8, RIDE: 2.4 };
    // الحصان الهزاز (نابض): يركب عليه ويتمرجح لقدّام وورا
    var RIDERS = [{ x: 1420, y: 1130, c: '#ef4444', k: 'horse' }, { x: 1560, y: 1230, c: '#facc15', k: 'duck' }, { x: 1700, y: 1130, c: '#22c55e', k: 'horse' }, { x: 1560, y: 1030, c: '#3b82f6', k: 'duck' }], RIDER_Z = 45;
    var EMOTES = [{ id: 'wave', i: '👋', n: 'هلا' }, { id: 'dance', i: '💃', n: 'رقص' }, { id: 'laugh', i: '😂', n: 'ضحك' }, { id: 'party', i: '🎉', n: 'احتفال' },
        { id: 'love', i: '😍', n: 'حب' }, { id: 'angry', i: '😡', n: 'زعلان' }, { id: 'clap', i: '👏', n: 'تصفيق' }, { id: 'sleep', i: '😴', n: 'نوم' }];
    var EMOJI_F = '"Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif'; // الإيموجي بالكانفس يحتاج خطه صريح
    var EMO_I = {}; EMOTES.forEach(function (e) { EMO_I[e.id] = e.i; });
    var PIT_C = ['#ef4444', '#facc15', '#22c55e', '#3b82f6', '#a855f7', '#f97316', '#ec4899', '#14b8a6'];

    function rnd(seed) { var x = Math.sin(seed * 127.1) * 43758.5453; return x - Math.floor(x); }
    function inTramp(x, y) { for (var i = 0; i < TRAMPS.length; i++) { var T = TRAMPS[i], a = (x - T.x) / T.rx, b = (y - T.y) / T.ry; if (a * a + b * b < .8) return T; } return null; }
    function inCastle(x, y) { return x > CASTLE.x && x < CASTLE.x + CASTLE.w && y > CASTLE.y && y < CASTLE.y + CASTLE.h; }
    function zipAt(k) { var A = ZIP.a, B = ZIP.b; return { x: A.x + (B.x - A.x) * k, y: A.y + (B.y - A.y) * k, z: ZIP.TOWER + (ZIP.END - ZIP.TOWER) * Math.pow(k, 1.15) }; }
    function onMerry(x, y) { return Math.hypot(x - MERRY.x, y - MERRY.y) < MERRY.r * .95; }
    function inFountain(x, y) { return Math.hypot(x - FOUNTAIN.x, y - FOUNTAIN.y) < FOUNTAIN.r; }
    function seesawAng(ms) { return SEESAW.amp * Math.sin((ms || Date.now()) / 1000 * SEESAW.w); }
    // ارتفاع كرسي طرف الميزان (side = -1 يسار، 1 يمين)
    function seesawZ(side, ms) { return SEESAW.H + side * SEESAW.half * Math.sin(seesawAng(ms)) + 8; }
    function inPit(x, y) { return x > PIT.x && x < PIT.x + PIT.w && y > PIT.y && y < PIT.y + PIT.h; }
    function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
    function ease(k) { return k < .5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2; }
    // مسار الزحليقة (أرض) + ارتفاعها
    function slideAt(k) {
        var sx = LADDER.x + 122, sy = LADDER.y, cx = LADDER.x + 310, cy = LADDER.y - 70; // تبدأ من حافة البرج
        var x = (1 - k) * (1 - k) * sx + 2 * (1 - k) * k * cx + k * k * SLIDE_END.x;
        var y = (1 - k) * (1 - k) * sy + 2 * (1 - k) * k * cy + k * k * SLIDE_END.y;
        return { x: x, y: y, z: SLIDE_Z * (1 - ease(k)) + 18 * Math.sin(k * Math.PI) * (1 - k) };
    }

    // كور حوض الكور (ثابتة بمكانها، تهتز لما أحد يمشي فيها)
    var PIT_BALLS = [];
    for (var i = 0; i < 90; i++) PIT_BALLS.push({ x: PIT.x + 14 + rnd(i + 1) * (PIT.w - 28), y: PIT.y + 14 + rnd(i + 99) * (PIT.h - 28), c: PIT_C[i % PIT_C.length], j: 0 });
    PIT_BALLS.sort(function (a, b) { return a.y - b.y; });

    function create(opts) {
        var meId = opts.me ? String(opts.me) : null, send = opts.send || function () { };
        var list = [], disp = {}, target = {}, balls = [], fx = [], born = {};
        var me = null, keys = {}, joy = { x: 0, y: 0, on: false, ox: 0, oy: 0, px: 0, py: 0, pid: null };
        var startT = performance.now(), lastSend = 0, lastSent = '', lastT = 0, lastToss = 0, view = null, bound = null, wantJump = false;
        var g3 = null, g3p = null, g3fail = false, shots = null; // الحديقة الثري دي (lobby-park3d.js) — لو فشلت يكمل الرسم الـ2D

        function spawn() { return { x: PAD.x + (Math.random() - .5) * 260, y: PAD.y + (Math.random() - .5) * 120, z: 0, vz: 0, f: 1, ride: 0, kx: 0, ky: 0, stun: 0, mv: false, flip: 0 }; }

        function players(l) {
            list = (l || []).slice();
            var ids = {};
            list.forEach(function (p) { ids[String(p.id)] = 1; });
            Object.keys(disp).forEach(function (id) { if (!ids[id]) { delete disp[id]; delete target[id]; } });
        }

        function msg(m) {
            if (!m) return false;
            if (m.t === 'lob') {
                Object.keys(m.p || {}).forEach(function (id) {
                    var q = m.p[id];
                    if (id === meId) { if (!me) { me = spawn(); me.x = q[0]; me.y = q[1]; } return; }
                    target[id] = { x: q[0], y: q[1], z: q[2], f: q[3] };
                    if (!disp[id]) disp[id] = { x: q[0], y: q[1], z: q[2], f: q[3], mv: false };
                });
                return true;
            }
            if (m.t === 'lball') {
                var from = m.by === meId && me ? me : (disp[m.by] || { x: m.x, y: m.y, z: 0 });
                balls.push({ id: m.id, x: m.x, y: m.y, dx: m.dx, dy: m.dy, t0: performance.now(), z0: (from.z || 0) + 55, c: m.c || PIT_C[m.id % PIT_C.length] });
                var th = m.by === meId ? me : disp[m.by]; if (th) th.throwAt = performance.now();
                return true;
            }
            if (m.t === 'lemo') {
                var em = m.id === meId ? me : disp[m.id];
                if (em && EMO_I[m.e]) em.emo = { e: m.e, t0: performance.now() };
                return true;
            }
            if (m.t === 'lhit') {
                balls = balls.filter(function (b) { return b.id !== m.ball; });
                var who = m.id === meId ? me : disp[m.id], now = performance.now();
                if (who) {
                    who.hitAt = now;
                    for (var k = 0; k < 14; k++) { var a = Math.random() * Math.PI * 2, sp = 120 + Math.random() * 260; fx.push({ x: who.x, y: who.y, z: (who.z || 0) + 60, vx: Math.cos(a) * sp + m.dx * 150, vy: Math.sin(a) * sp * .5 + m.dy * 150, vz: 200 + Math.random() * 300, t0: now, c: '#7dd3fc' }); }
                }
                if (m.id === meId && me && !me.ride && !me.sw && !me.ss && !me.zp && !me.rd) { me.kx = m.dx * 620; me.ky = m.dy * 620; me.stun = .45; if (me.z < 1) me.vz = 330; }
                return true;
            }
            return false;
        }

        function wet(o, now) { // رشّة ماء على اللي يمشي بالرشاش
            for (var k = 0; k < 3; k++) { var a = Math.random() * Math.PI * 2, sp = 60 + Math.random() * 120; fx.push({ x: o.x, y: o.y, z: (o.z || 0) + 110, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp * .5, vz: 120 + Math.random() * 160, t0: now, c: '#7dd3fc' }); }
        }
        function jump() { wantJump = true; }
        function emote(e) { if (meId && EMO_I[e]) send({ t: 'lemo', e: e }); }
        function toss() {
            if (!me || !meId) return;
            var now = performance.now(); if (now - lastToss < 560) return; lastToss = now;
            var dx = 0, dy = 0, jl = Math.hypot(joy.x, joy.y);
            // مثل ألعاب الجوال: يصوّب تلقائياً على أقرب لاعب، وإلا باتجاه الجويستك أو الوجه
            var best = null, bd = 760;
            Object.keys(disp).forEach(function (id) { var o = disp[id], d = Math.hypot(o.x - me.x, o.y - me.y); if (d < bd && d > 20) { bd = d; best = o; } });
            if (best) { dx = best.x - me.x; dy = best.y - me.y; }
            else if (jl > .3) { dx = joy.x; dy = joy.y; }
            else { dx = me.f; dy = 0; }
            if (Math.abs(dx) > 2) me.f = dx < 0 ? -1 : 1;
            send({ t: 'lthrow', dx: dx, dy: dy, c: PIT_C[Math.floor(Math.random() * PIT_C.length)] });
        }

        // ---------- الحركة (لاعب الجوال بس) ----------
        function step(dt, now) {
            if (!meId) return;
            if (!me) me = spawn();
            var vx = joy.x + ((keys.arrowright || keys.d) ? 1 : 0) - ((keys.arrowleft || keys.a) ? 1 : 0);
            var vy = joy.y + ((keys.arrowdown || keys.s) ? 1 : 0) - ((keys.arrowup || keys.w) ? 1 : 0);
            var l = Math.hypot(vx, vy); if (l > 1) { vx /= l; vy /= l; }
            if (l < .12) { vx = 0; vy = 0; }
            var ox = me.x, oy = me.y;
            if (me.zp) { // حبل الانزلاق: يطلع البرج ثم ينزلق معلّق
                var zt = (now - me.zp) / 1000, A = ZIP.a;
                if (zt < ZIP.CLIMB) { me.x += (A.x - me.x) * Math.min(1, dt * 10); me.y += (A.y - me.y) * Math.min(1, dt * 10); me.z = ZIP.TOWER * zt / ZIP.CLIMB; }
                else if (zt < ZIP.CLIMB + ZIP.RIDE) { var zk = (zt - ZIP.CLIMB) / ZIP.RIDE, zq = zipAt(zk * zk * (3 - 2 * zk) * .3 + zk * .7); me.x = zq.x; me.y = zq.y; me.z = zq.z; }
                else { me.zp = 0; me.vz = 0; me.cool = now + 1000; me.kx = 160; me.ky = 110; }
                me.f = 1; wantJump = false;
            } else if (me.rd) { // الحصان الهزاز
                var rdt = (now - me.rd.t0) / 1000, R = RIDERS[me.rd.i];
                me.x = R.x; me.y = R.y; me.z = RIDER_Z + Math.sin(rdt * 5) * 10; me.f = 1;
                if (wantJump || rdt > 12 || (l > .5 && rdt > .8)) { me.rd = null; me.vz = 520; me.kx = 120; me.cool = now + 1100; }
                wantJump = false;
            } else if (me.ss) { // الميزان: جالس على طرف، يطلع وينزل مع اللوح
                var sst = (now - me.ss.t0) / 1000, sd = me.ss.side;
                me.x = SEESAW.x + sd * SEESAW.half * Math.cos(seesawAng()); me.y = SEESAW.y; me.z = Math.max(0, seesawZ(sd)); me.f = -sd;
                if (wantJump || sst > 10 || (l > .5 && sst > .8)) { me.ss = null; me.vz = 480; me.kx = sd * 120; me.cool = now + 1100; }
                wantJump = false;
            } else if (me.sw) { // المرجيحة: تزيد قوتها شوي شوي، ونط = تنقذف لقدّام
                var st = (now - me.sw.t0) / 1000, amp = Math.min(.85, .25 + st * .3), w = 2.7, a = amp * Math.sin(st * w);
                me.x = SWING.seats[me.sw.i]; me.y = SWING.y + SWING.L * Math.sin(a); me.z = SWING.H - SWING.L * Math.cos(a) - 2; me.f = 1;
                if (wantJump || st > 9 || (l > .5 && st > .8)) {
                    var va = amp * w * Math.cos(st * w) * SWING.L;      // سرعة الكرسي
                    me.sw = null; me.vz = 380 + Math.abs(va) * .35; me.ky = va * .9; me.kx = 0; me.cool = now + 1100;
                }
                wantJump = false;
            } else if (me.ride) { // الزحليقة: يطلع السلّم ثم يتزحلق
                var rt = (now - me.ride) / 1000;
                if (rt < .7) { var k = rt / .7; me.x += (LADDER.x - me.x) * Math.min(1, dt * 10); me.y += (LADDER.y - me.y) * Math.min(1, dt * 10); me.z = SLIDE_Z * k; me.f = 1; }
                else if (rt < .9) { var c2 = (rt - .7) / .2; me.x = LADDER.x + 122 * c2; me.y = LADDER.y; me.z = SLIDE_Z; me.f = 1; } // يمشي على منصة البرج
                else if (rt < 1.95) { var s = slideAt((rt - .9) / 1.05); me.x = s.x; me.y = s.y; me.z = s.z; me.f = 1; }
                else { me.ride = 0; me.z = 0; me.vz = 0; me.cool = now + 900; me.kx = 260; me.ky = 60; }
                wantJump = false;
            } else {
                me.stun = Math.max(0, me.stun - dt);
                var ctl = me.stun > 0 ? 0 : 1;
                me.x += (vx * SPEED * ctl + me.kx) * dt; me.y += (vy * SPEED * ctl + me.ky) * dt;
                var dec = Math.pow(.02, dt); me.kx *= dec; me.ky *= dec;
                me.x = clamp(me.x, 40, WW - 40); me.y = clamp(me.y, TOP + 40, WH - 30);
                // جدران النطاطية (تدخلها من فتحتها اليمين، أو تنط فوق الجدار)
                var wasC = inCastle(ox, oy), nowC = inCastle(me.x, me.y);
                if (wasC !== nowC && me.z < 130) { var gate = CASTLE.x + CASTLE.w; if (!((wasC ? me.x : ox) >= gate - 2)) { me.x = ox; me.y = oy; me.kx = 0; me.ky = 0; } }
                if (Math.abs(vx) > .15 && ctl) me.f = vx < 0 ? -1 : 1;
                var T = inTramp(me.x, me.y), CB = !T && inCastle(me.x, me.y);
                if (me.z <= 0) {
                    me.z = 0;
                    if (T) { me.vz = wantJump ? TRAMP_HI : TRAMP; me.flip = wantJump ? now : 0; T.dip = now; }
                    else if (CB) { me.vz = wantJump ? CASTLE_HI : CASTLE_V * (.9 + Math.random() * .2); me.flip = wantJump ? now : 0; CASTLE.dip = now; }
                    else if (wantJump) me.vz = JUMP;
                    wantJump = false;
                } else if (wantJump && (T || CB)) { /* يحفظها للنطة الجاية على الترامبولين */ } else if (me.z > 0) wantJump = false;
                me.vz -= G * dt; me.z = Math.max(0, me.z + me.vz * dt); if (me.z === 0 && me.vz < 0) me.vz = 0;
                // يطلع الزحليقة لما يوصل لسلّمها وهو على الأرض
                if (me.z === 0 && !(me.cool > now) && me.x > LADDER.x - 60 && me.x < LADDER.x + 115 && Math.abs(me.y - LADDER.y) < 75) me.ride = now; // السلّم أو تحت البرج
                // يطلع برج حبل الانزلاق
                if (me.z === 0 && !(me.cool > now) && Math.hypot(me.x - ZIP.a.x, me.y - ZIP.a.y) < 70) me.zp = now;
                // يركب الحصان الهزاز لو فاضي
                if (me.z === 0 && !(me.cool > now) && !me.rd) RIDERS.forEach(function (R, i) {
                    if (me.rd || Math.hypot(me.x - R.x, me.y - R.y) > 36) return;
                    var busy = Object.keys(disp).some(function (id) { var o = disp[id]; return Math.hypot(o.x - R.x, o.y - R.y) < 14 && o.z > 20; });
                    if (!busy) { me.rd = { i: i, t0: now }; me.kx = me.ky = 0; }
                });
                // الدوّارة تلفّه وهو واقف عليها
                if (me.z < 6 && onMerry(me.x, me.y)) { var ma = MERRY.w * dt, rx = me.x - MERRY.x, ry = me.y - MERRY.y; me.x = MERRY.x + rx * Math.cos(ma) - ry * Math.sin(ma); me.y = MERRY.y + rx * Math.sin(ma) + ry * Math.cos(ma); }
                // يجلس على طرف الميزان
                if (me.z === 0 && !(me.cool > now) && Math.abs(me.y - SEESAW.y) < 40) [-1, 1].forEach(function (sd) {
                    if (me.ss || Math.abs(me.x - (SEESAW.x + sd * SEESAW.half)) > 40) return;
                    var busy = Object.keys(disp).some(function (id) { var o = disp[id]; return Math.abs(o.x - (SEESAW.x + sd * SEESAW.half * Math.cos(seesawAng()))) < 22 && Math.abs(o.y - SEESAW.y) < 10 && o.z > 0; });
                    if (!busy) { me.ss = { side: sd, t0: now }; me.kx = me.ky = 0; }
                });
                // يركب المرجيحة لما يوصل لكرسي فاضي
                if (me.z === 0 && !(me.cool > now) && Math.abs(me.y - SWING.y) < 45) SWING.seats.forEach(function (sx, i) {
                    if (me.sw || Math.abs(me.x - sx) > 38) return;
                    var busy = Object.keys(disp).some(function (id) { var o = disp[id]; return Math.abs(o.x - sx) < 30 && o.z > 20; });
                    if (!busy) { me.sw = { i: i, t0: now }; me.kx = me.ky = 0; }
                });
                if (inFountain(me.x, me.y) && me.z < 30 && Math.random() < dt * 7) wet(me, now);
                if (inPit(me.x, me.y) && me.z < 40) PIT_BALLS.forEach(function (b) { if (Math.hypot(b.x - me.x, b.y - me.y) < 60) b.j = now; });
            }
            me.mv = Math.hypot(me.x - ox, me.y - oy) > 1;
            var pk = Math.round(me.x) + ',' + Math.round(me.y) + ',' + Math.round(me.z) + ',' + me.f;
            if ((pk !== lastSent && now - lastSend > 90) || now - lastSend > 1000) { lastSend = now; lastSent = pk; send({ t: 'lpos', x: Math.round(me.x), y: Math.round(me.y), z: Math.round(me.z), f: me.f }); }
        }

        function stepOthers(dt, now) {
            Object.keys(target).forEach(function (id) {
                var d = disp[id], q = target[id]; if (!d) return;
                var k = Math.min(1, dt * 12), ox = d.x, oy = d.y;
                d.x += (q.x - d.x) * k; d.y += (q.y - d.y) * k; d.z += (q.z - d.z) * Math.min(1, dt * 18); d.f = q.f;
                d.mv = Math.hypot(d.x - ox, d.y - oy) > .6;
                if (inFountain(d.x, d.y) && d.z < 30 && Math.random() < dt * 7) wet(d, now);
                if (inPit(d.x, d.y) && d.z < 40) PIT_BALLS.forEach(function (b) { if (Math.hypot(b.x - d.x, b.y - d.y) < 60) b.j = now; });
                var T = inTramp(d.x, d.y); if (d.z < 8 && (d.lastZ || 0) >= 8) { if (T) T.dip = now; else if (inCastle(d.x, d.y)) CASTLE.dip = now; } d.lastZ = d.z;
            });
        }

        // ---------- الرسم ----------
        function drawFloor(ctx, t) {
            // الجدار الخلفي بنوافذ الفضاء
            var g = ctx.createLinearGradient(0, 0, 0, TOP); g.addColorStop(0, '#05070d'); g.addColorStop(1, '#0b1020');
            ctx.fillStyle = g; ctx.fillRect(-200, -400, WW + 400, TOP + 400);
            for (var i = 0; i < 90; i++) { var x = rnd(i + 7) * WW, y = -380 + rnd(i + 31) * (TOP + 330), tw = .4 + .6 * Math.abs(Math.sin(t / 900 + i)); ctx.fillStyle = 'rgba(255,255,255,' + (.25 + .5 * tw) + ')'; ctx.fillRect(x, y, i % 9 ? 3 : 5, i % 9 ? 3 : 5); }
            ctx.beginPath(); ctx.arc(WW * .84, 40, 120, 0, 7); var pg = ctx.createRadialGradient(WW * .82, 10, 8, WW * .84, 40, 120); pg.addColorStop(0, '#5eead4'); pg.addColorStop(1, '#0f3b46'); ctx.fillStyle = pg; ctx.fill();
            ctx.fillStyle = '#2a3446'; for (var x2 = 0; x2 <= WW; x2 += WW / 6) ctx.fillRect(x2 - 9, -400, 18, TOP + 400);
            ctx.fillStyle = '#2a3446'; ctx.fillRect(-200, TOP - 14, WW + 400, 22);
            // لافتة
            ctx.save(); ctx.font = '900 46px Zain'; ctx.textAlign = 'center'; var lw = ctx.measureText('🎪 صالة الألعاب').width + 70;
            ctx.fillStyle = 'rgba(6,8,13,.85)'; ctx.beginPath(); if (ctx.roundRect) ctx.roundRect(WW / 2 - lw / 2, TOP - 96, lw, 70, 22); else ctx.rect(WW / 2 - lw / 2, TOP - 96, lw, 70); ctx.fill();
            ctx.strokeStyle = 'rgba(244,114,182,' + (.55 + .35 * Math.sin(t / 260)) + ')'; ctx.lineWidth = 4; ctx.stroke();
            ctx.fillStyle = '#fce7f3'; ctx.shadowColor = '#f472b6'; ctx.shadowBlur = 18; ctx.fillText('🎪 صالة الألعاب', WW / 2, TOP - 45); ctx.restore();
            // أرضية مطاط ملونة
            var fg = ctx.createLinearGradient(0, TOP, 0, WH); fg.addColorStop(0, '#1b2236'); fg.addColorStop(1, '#262f48');
            ctx.fillStyle = fg; ctx.fillRect(-200, TOP + 8, WW + 400, WH - TOP + 300);
            var tiles = ['rgba(167,139,250,.10)', 'rgba(45,212,191,.08)', 'rgba(250,204,21,.07)', 'rgba(244,114,182,.08)'];
            for (var ty = TOP + 8, r = 0; ty < WH; ty += 100, r++) for (var tx = 0, c = 0; tx < WW; tx += 120, c++) { ctx.fillStyle = tiles[(r + c) % 4]; ctx.fillRect(tx + 3, ty + 3, 114, 94); }
            // منصة الدخول
            var beam = .5 + .5 * Math.sin(t / 300);
            ctx.beginPath(); ctx.ellipse(PAD.x, PAD.y, 120, 36, 0, 0, 7); ctx.fillStyle = '#0f141d'; ctx.fill(); ctx.lineWidth = 6; ctx.strokeStyle = 'rgba(45,212,191,' + (.4 + .4 * beam) + ')'; ctx.stroke();
        }
        // الرسم الاحتياطي (لو الثري دي ما اشتغل): النطاطية والمرجيحة بشكل بسيط
        function drawExtras(ctx, now) {
            var C = CASTLE, dip = C.dip && now - C.dip < 380 ? Math.sin((now - C.dip) / 380 * Math.PI) * 6 : 0;
            ctx.save(); ctx.lineWidth = 6; ctx.strokeStyle = '#06080d';
            ctx.fillStyle = '#3b82f6'; ctx.fillRect(C.x, C.y, C.w, C.h); ctx.strokeRect(C.x, C.y, C.w, C.h);
            ctx.fillStyle = '#facc15'; ctx.fillRect(C.x + 16, C.y + 16 + dip, C.w - 32, C.h - 32 - dip);
            ctx.fillStyle = '#ef4444'; ctx.fillRect(C.x, C.y - 70, C.w, 70); ctx.strokeRect(C.x, C.y - 70, C.w, 70);
            ctx.fillStyle = '#fff'; ctx.font = '900 40px Zain'; ctx.textAlign = 'center'; ctx.fillText('النطّاطية', C.x + C.w / 2, C.y - 22);
            var S = SWING; ctx.strokeStyle = '#ef4444'; ctx.lineWidth = 10;
            ctx.beginPath(); ctx.moveTo(S.x0, S.y + 20); ctx.lineTo(S.x0, S.y - S.H); ctx.lineTo(S.x1, S.y - S.H); ctx.lineTo(S.x1, S.y + 20); ctx.stroke();
            ctx.strokeStyle = '#cbd5e1'; ctx.lineWidth = 3; ctx.fillStyle = '#facc15';
            S.seats.forEach(function (sx) { ctx.beginPath(); ctx.moveTo(sx - 25, S.y - S.H); ctx.lineTo(sx - 25, S.y - 45); ctx.moveTo(sx + 25, S.y - S.H); ctx.lineTo(sx + 25, S.y - 45); ctx.stroke(); ctx.fillRect(sx - 32, S.y - 48, 64, 10); });
            // حبل الانزلاق والأحصنة
            var ZA = ZIP.a, ZB = ZIP.b;
            ctx.fillStyle = '#0ea5e9'; ctx.fillRect(ZA.x - 40, ZA.y - ZIP.TOWER, 80, ZIP.TOWER); ctx.fillStyle = '#ef4444'; ctx.fillRect(ZA.x - 55, ZA.y - ZIP.TOWER - 30, 110, 30);
            ctx.fillStyle = '#64748b'; ctx.fillRect(ZB.x - 8, ZB.y - ZIP.END - 150, 16, ZIP.END + 150);
            ctx.strokeStyle = '#e2e8f0'; ctx.lineWidth = 4; ctx.beginPath(); ctx.moveTo(ZA.x, ZA.y - ZIP.TOWER - 140); ctx.lineTo(ZB.x, ZB.y - ZIP.END - 140); ctx.stroke();
            RIDERS.forEach(function (R) { ctx.fillStyle = '#94a3b8'; ctx.fillRect(R.x - 5, R.y - 30, 10, 30); ctx.fillStyle = R.c; ctx.beginPath(); ctx.ellipse(R.x, R.y - 40, 38, 18, 0, 0, 7); ctx.fill(); ctx.beginPath(); ctx.arc(R.x + 34, R.y - 62, 16, 0, 7); ctx.fill(); });
            // الدوّارة
            var M = MERRY, ma = Date.now() / 1000 * M.w;
            ctx.beginPath(); ctx.arc(M.x, M.y, M.r, 0, 7); ctx.fillStyle = '#f97316'; ctx.fill(); ctx.strokeStyle = '#06080d'; ctx.lineWidth = 6; ctx.stroke();
            for (var i = 0; i < 4; i++) { var a = ma + i * Math.PI / 2; ctx.fillStyle = i % 2 ? '#facc15' : '#ef4444'; ctx.beginPath(); ctx.moveTo(M.x, M.y); ctx.arc(M.x, M.y, M.r - 6, a, a + Math.PI / 4); ctx.fill(); }
            // الميزان
            var E = SEESAW, ea = seesawAng(), ex = Math.cos(ea) * E.half, ez = Math.sin(ea) * E.half;
            ctx.strokeStyle = '#2563eb'; ctx.lineWidth = 14; ctx.beginPath(); ctx.moveTo(E.x - ex, E.y - E.H + ez); ctx.lineTo(E.x + ex, E.y - E.H - ez); ctx.stroke();
            ctx.fillStyle = '#7c3aed'; ctx.fillRect(E.x - 12, E.y - E.H, 24, E.H);
            // رشاش الماء وحوض الرمل
            var F = FOUNTAIN; ctx.beginPath(); ctx.arc(F.x, F.y, F.r, 0, 7); ctx.fillStyle = 'rgba(56,189,248,.45)'; ctx.fill(); ctx.strokeStyle = '#0ea5e9'; ctx.lineWidth = 5; ctx.stroke();
            var B = SANDBOX; ctx.fillStyle = '#e9c46a'; ctx.fillRect(B.x, B.y, B.w, B.h); ctx.strokeStyle = '#92400e'; ctx.lineWidth = 12; ctx.strokeRect(B.x, B.y, B.w, B.h);
            ctx.restore();
        }
        function drawPit(ctx, now) {
            ctx.fillStyle = '#3b1d5e'; ctx.strokeStyle = '#06080d'; ctx.lineWidth = 6;
            ctx.beginPath(); if (ctx.roundRect) ctx.roundRect(PIT.x - 14, PIT.y - 14, PIT.w + 28, PIT.h + 28, 26); else ctx.rect(PIT.x - 14, PIT.y - 14, PIT.w + 28, PIT.h + 28); ctx.fill(); ctx.stroke();
            ctx.fillStyle = '#1e1033'; ctx.fillRect(PIT.x, PIT.y, PIT.w, PIT.h);
            PIT_BALLS.forEach(function (b) {
                var j = b.j && now - b.j < 500 ? Math.sin((now - b.j) / 40) * 7 * (1 - (now - b.j) / 500) : 0;
                ctx.beginPath(); ctx.arc(b.x + j * .5, b.y - Math.abs(j), 15, 0, 7); ctx.fillStyle = b.c; ctx.fill();
                ctx.beginPath(); ctx.arc(b.x - 5 + j * .5, b.y - 5 - Math.abs(j), 5, 0, 7); ctx.fillStyle = 'rgba(255,255,255,.45)'; ctx.fill();
            });
        }
        function drawTramp(ctx, T, now) {
            var dip = T.dip && now - T.dip < 350 ? Math.sin((now - T.dip) / 350 * Math.PI) * 16 : 0;
            ctx.save();
            for (var i = 0; i < 6; i++) { var a = Math.PI * (.15 + i * .14); ctx.fillStyle = '#334155'; ctx.fillRect(T.x + Math.cos(a) * T.rx * .92 - 5, T.y + Math.sin(a) * T.ry * .92, 10, 34); }
            ctx.beginPath(); ctx.ellipse(T.x, T.y, T.rx + 14, T.ry + 8, 0, 0, 7); ctx.fillStyle = '#2563eb'; ctx.fill(); ctx.lineWidth = 6; ctx.strokeStyle = '#06080d'; ctx.stroke();
            ctx.beginPath(); ctx.ellipse(T.x, T.y + dip * .4, T.rx, T.ry - 2 + dip * .2, 0, 0, 7); var g = ctx.createRadialGradient(T.x, T.y + dip, 4, T.x, T.y, T.rx); g.addColorStop(0, '#0b0f1a'); g.addColorStop(1, '#1f2937'); ctx.fillStyle = g; ctx.fill();
            ctx.strokeStyle = 'rgba(250,204,21,.8)'; ctx.lineWidth = 4; ctx.setLineDash([14, 12]); ctx.beginPath(); ctx.ellipse(T.x, T.y + dip * .4, T.rx - 4, T.ry - 6 + dip * .2, 0, 0, 7); ctx.stroke(); ctx.setLineDash([]);
            ctx.restore();
        }
        function drawSlide(ctx) {
            var L = LADDER, top = L.y - SLIDE_Z;
            ctx.save(); ctx.lineCap = 'round'; ctx.lineJoin = 'round';
            // السلّم
            ctx.strokeStyle = '#94a3b8'; ctx.lineWidth = 9;
            ctx.beginPath(); ctx.moveTo(L.x - 34, L.y); ctx.lineTo(L.x - 34, top - 10); ctx.moveTo(L.x + 2, L.y); ctx.lineTo(L.x + 2, top - 10); ctx.stroke();
            ctx.lineWidth = 6; for (var y = L.y - 22; y > top; y -= 30) { ctx.beginPath(); ctx.moveTo(L.x - 34, y); ctx.lineTo(L.x + 2, y); ctx.stroke(); }
            // المنصة والسقف
            ctx.fillStyle = '#7c3aed'; ctx.strokeStyle = '#06080d'; ctx.lineWidth = 5;
            ctx.fillRect(L.x - 6, top - 20, 18, SLIDE_Z + 20); ctx.strokeRect(L.x - 6, top - 20, 18, SLIDE_Z + 20);
            ctx.beginPath(); ctx.moveTo(L.x - 60, top - 16); ctx.lineTo(L.x + 130, top - 16); ctx.lineTo(L.x + 130, top + 6); ctx.lineTo(L.x - 60, top + 6); ctx.closePath(); ctx.fill(); ctx.stroke();
            ctx.fillStyle = '#ef4444'; ctx.beginPath(); ctx.moveTo(L.x - 66, top - 80); ctx.lineTo(L.x + 4, top - 130); ctx.lineTo(L.x + 76, top - 80); ctx.closePath(); ctx.fill(); ctx.stroke();
            ctx.strokeStyle = '#94a3b8'; ctx.lineWidth = 7; ctx.beginPath(); ctx.moveTo(L.x - 56, top - 16); ctx.lineTo(L.x - 56, top - 82); ctx.moveTo(L.x + 66, top - 16); ctx.lineTo(L.x + 66, top - 82); ctx.stroke();
            // الزحليقة (شريط أصفر بحواف)
            var N = 24, up = [], dn = [];
            for (var i = 0; i <= N; i++) { var s = slideAt(i / N), sy = s.y - s.z; up.push([s.x, sy - 22]); dn.push([s.x, sy + 22]); }
            ctx.beginPath(); ctx.moveTo(up[0][0], up[0][1]); up.forEach(function (p) { ctx.lineTo(p[0], p[1]); }); for (var j = dn.length - 1; j >= 0; j--) ctx.lineTo(dn[j][0], dn[j][1]); ctx.closePath();
            var g = ctx.createLinearGradient(LADDER.x, top, SLIDE_END.x, SLIDE_END.y); g.addColorStop(0, '#fde047'); g.addColorStop(1, '#f59e0b'); ctx.fillStyle = g; ctx.fill(); ctx.strokeStyle = '#06080d'; ctx.lineWidth = 5; ctx.stroke();
            ctx.strokeStyle = 'rgba(255,255,255,.55)'; ctx.lineWidth = 4; ctx.beginPath(); up.forEach(function (p, k) { if (k) ctx.lineTo(p[0], p[1] + 8); else ctx.moveTo(p[0], p[1] + 8); }); ctx.stroke();
            // رجل الزحليقة
            var m = slideAt(.5); ctx.fillStyle = '#7c3aed'; ctx.fillRect(m.x - 7, m.y - m.z + 20, 14, m.z - 20); ctx.strokeStyle = '#06080d'; ctx.lineWidth = 4; ctx.strokeRect(m.x - 7, m.y - m.z + 20, 14, m.z - 20);
            ctx.restore();
        }

        function camera(W, H, host) {
            if (host || !me) { var s = Math.min(W / WW, H / (WH - TOP + 260)); return { s: s, cx: WW / 2, cy: (TOP - 230 + WH) / 2 + 20 }; }
            var s2 = Math.min(W / 1100, H / 650), vw = W / s2, vh = H / s2;
            var cx = vw >= WW ? WW / 2 : clamp(me.x, vw / 2, WW - vw / 2), cy = clamp(me.y - me.z * .3 - 40, -260 + vh / 2, WH + 40 - vh / 2);
            if (vh > WH + 300) cy = (WH - 260) / 2;
            return { s: s2, cx: cx, cy: cy };
        }

        // مواقع الكور المرمية والرشّ — نفسها للـ2D والثري دي
        function ballList(now) {
            var out = [];
            balls = balls.filter(function (b) {
                var age = now - b.t0; if (age > BALL_LIFE) return false;
                var k = age / 1000 * BALL_SPEED;
                out.push({ x: b.x + b.dx * k, y: b.y + b.dy * k, z: b.z0 + Math.sin(Math.min(1, age / BALL_LIFE) * Math.PI) * 70 - (age / BALL_LIFE) * 30, c: b.c });
                return true;
            });
            return out;
        }
        function fxList(now) {
            var out = [];
            fx = fx.filter(function (p) {
                var a = (now - p.t0) / 1000; if (a > .7) return false;
                var z = p.z + p.vz * a - 900 * a * a; out.push({ x: p.x + p.vx * a, y: p.y + p.vy * a, z: z < 0 ? 0 : z, a: a / .7, c: p.c });
                return true;
            });
            return out;
        }
        function cfg3() { return { host: !meId, WW: WW, ZIP: ZIP, zipAt: zipAt, RIDERS: RIDERS, RIDER_Z: RIDER_Z, SWING: SWING, CASTLE: CASTLE, MERRY: MERRY, SEESAW: SEESAW, seesawAng: seesawAng, FOUNTAIN: FOUNTAIN, SANDBOX: SANDBOX, TOP: TOP, H: WH, MAT_CY: (TOP + WH) / 2, PIT: PIT, TRAMPS: TRAMPS, LADDER: LADDER, SLIDE_Z: SLIDE_Z, slideAt: slideAt, PAD: PAD, PIT_BALLS: PIT_BALLS }; }
        function use3d(gl) {
            if (!gl || g3fail || !window.StationPark3D) return null;
            if (!g3p) g3p = window.StationPark3D.mount(gl, cfg3()).then(function (v) { g3 = v; }, function (e) {
                g3fail = true; gl.style.display = 'none';
                try { console.warn('[station park] 3D off:', e && e.message); } catch (er) { }
            });
            return g3;
        }

        function frame3d(cv, ctx, W, H, dpr, t, now, o) {
            var pl = [];
            list.forEach(function (p) {
                var id = String(p.id), self = id === meId, d = self ? me : disp[id];
                if (!d) { if (self) return; d = disp[id] = { x: PAD.x + (rnd(id.length + id.charCodeAt(1)) - .5) * 240, y: PAD.y + 30, z: 0, f: 1, mv: false }; }
                var age = now - born[id];
                pl.push({ id: id, name: p.name, c: p.c || '#f4f2f8', self: self, sk: p, throwAt: d.throwAt, age: now - (born[id] || 0), seat: self && me ? !!(me.ss || me.sw) : undefined, emo: d.emo && now - d.emo.t0 < (d.emo.e === 'sleep' ? 4000 : 2600) ? d.emo : null, x: d.x, y: d.y, z: d.z || 0, f: d.f || 1, mv: !!d.mv, hitAt: d.hitAt, flip: d.flip, sc: age < 500 ? .5 + .5 * age / 500 : 1, al: Math.min(1, age / 500) });
            });
            try { g3.render({ now: now, players: pl, balls: ballList(now), fx: fxList(now), follow: meId ? me : null, ui: o.ui }); }
            catch (e) { g3fail = true; g3 = null; o.gl.style.display = 'none'; try { console.warn('[station park] 3D render:', e && e.message); } catch (er) { } return; }
            ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, W, H);
            // الأسماء والإصابات فوق الشخصيات (نص عربي حاد بالـ2D)
            shots = [];
            var fs = Math.round(meId ? 17 : Math.max(13, Math.min(18, W / 70)));
            pl.forEach(function (q) {
                var h = g3.heightOf(q.id), head = g3.project(q.x, q.y, h + 138 * q.sc), foot = g3.project(q.x, q.y, h);
                if (!head.ok) return;
                shots.push({ id: q.id, x: foot.x, top: head.y, bot: foot.y, w: Math.max(26, (foot.y - head.y) * .45) });
                ctx.globalAlpha = q.al; ctx.textAlign = 'center'; ctx.font = '800 ' + fs + 'px Zain'; ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(6,8,13,.8)'; ctx.lineJoin = 'round';
                ctx.strokeText(q.name, head.x, head.y - 6); ctx.fillStyle = q.self ? '#99f6e4' : '#fff'; ctx.fillText(q.name, head.x, head.y - 6);
                if (q.hitAt && now - q.hitAt < 450) { ctx.font = '400 ' + (fs + 12) + 'px ' + EMOJI_F; ctx.fillText('💦', head.x + fs * 1.6, head.y + fs); }
                if (q.hitAt && now - q.hitAt < 900) for (var k = 0; k < 3; k++) { var a = now / 160 + k * 2.1; ctx.font = '400 ' + fs + 'px ' + EMOJI_F; ctx.fillText('⭐', head.x + Math.cos(a) * fs * 1.7, head.y - fs * 1.5 + Math.sin(a) * 5); }
                if (q.emo) { var ea = (now - q.emo.t0) / 1000, es = Math.min(1, ea * 6); ctx.font = '400 ' + Math.round((fs + 16) * es) + 'px ' + EMOJI_F; ctx.fillText(EMO_I[q.emo.e], head.x, head.y - fs * 1.4 - Math.sin(ea * 4) * 4); }
                if (o.sel === q.id) { var my = head.y - fs * 2.2; ctx.beginPath(); ctx.arc(head.x, my, 15, 0, 7); ctx.fillStyle = '#dc2626'; ctx.fill(); ctx.strokeStyle = '#06080d'; ctx.lineWidth = 3; ctx.stroke(); ctx.fillStyle = '#fff'; ctx.font = '900 17px Zain'; ctx.fillText('✕', head.x, my + 6); }
                ctx.globalAlpha = 1;
            });
            drawJoy(ctx);
        }
        function drawJoy(ctx) {
            if (!(meId && joy.on)) return;
            ctx.beginPath(); ctx.arc(joy.ox, joy.oy, 62, 0, 7); ctx.fillStyle = 'rgba(255,255,255,.14)'; ctx.fill(); ctx.strokeStyle = 'rgba(255,255,255,.45)'; ctx.lineWidth = 2; ctx.stroke();
            ctx.beginPath(); ctx.arc(joy.ox + joy.x * 50, joy.oy + joy.y * 50, 28, 0, 7); ctx.fillStyle = 'rgba(167,139,250,.8)'; ctx.fill(); ctx.strokeStyle = 'rgba(221,214,254,.9)'; ctx.stroke();
        }

        function frame(cv, t, o) {
            o = o || {};
            var SK = window.StationSkins; if (!cv || !SK) return;
            var W = cv.clientWidth, H = cv.clientHeight; if (!W || !H) return;
            var dpr = Math.min(2, window.devicePixelRatio || 1);
            if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(H * dpr)) { cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); }
            var now = performance.now(), dt = Math.min(.05, (now - (lastT || now)) / 1000); lastT = now;
            if (meId && !bound) bindInput(cv);
            step(dt, now); stepOthers(dt, now);
            list.forEach(function (p) { var id = String(p.id); if (!born[id]) { born[id] = now; if (now - startT > 1500 && o.onJoin) o.onJoin(); } }); // صوت دخول لاعب جديد (مو اللي كانوا موجودين)
            if (use3d(o.gl) && !g3fail) { view = null; frame3d(cv, cv.getContext('2d'), W, H, dpr, t, now, o); return; }
            shots = null;
            var host = !meId, cam = camera(W, H, host), s = cam.s;
            view = { W: W, H: H, s: s, cx: cam.cx, cy: cam.cy };
            var ctx = cv.getContext('2d');
            ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.fillStyle = '#05070d'; ctx.fillRect(0, 0, W, H);
            ctx.setTransform(dpr * s, 0, 0, dpr * s, dpr * (W / 2 - cam.cx * s), dpr * (H / 2 - cam.cy * s));
            drawFloor(ctx, t); drawExtras(ctx, now); drawPit(ctx, now); TRAMPS.forEach(function (T) { drawTramp(ctx, T, now); });

            // اللاعبين + الزحليقة مرتبين بالعمق
            var items = [{ y: LADDER.y + 6, draw: function () { drawSlide(ctx); } }];
            list.forEach(function (p) {
                var id = String(p.id), self = id === meId, d = self ? me : disp[id];
                if (!d) { if (self) return; d = disp[id] = { x: PAD.x + (rnd(id.length + id.charCodeAt(1)) - .5) * 240, y: PAD.y + 30, z: 0, f: 1, mv: false }; }
                var onSlide = d.z > 4 && Math.hypot(d.x - LADDER.x, d.y - LADDER.y) < 520 && d.x < SLIDE_END.x + 30 && !inTramp(d.x, d.y);
                items.push({ y: onSlide ? Math.max(d.y, LADDER.y + 10) : d.y, draw: function () { drawPlayer(ctx, p, d, self, t, now, o); } });
            });
            items.sort(function (a, b) { return a.y - b.y; }).forEach(function (it) { it.draw(); });

            // الكور
            ballList(now).forEach(function (b) {
                var x = b.x, y = b.y, z = b.z;
                ctx.beginPath(); ctx.ellipse(x, y + 6, 16, 6, 0, 0, 7); ctx.fillStyle = 'rgba(0,0,0,.35)'; ctx.fill();
                ctx.beginPath(); ctx.arc(x, y - z, 17, 0, 7); ctx.fillStyle = b.c; ctx.fill(); ctx.lineWidth = 3; ctx.strokeStyle = '#06080d'; ctx.stroke();
                ctx.beginPath(); ctx.arc(x - 6, y - z - 6, 5, 0, 7); ctx.fillStyle = 'rgba(255,255,255,.6)'; ctx.fill();
            });
            // رشّ الإصابة
            fxList(now).forEach(function (p) {
                ctx.globalAlpha = 1 - p.a; ctx.beginPath(); ctx.arc(p.x, p.y - p.z, 8, 0, 7); ctx.fillStyle = p.c; ctx.fill(); ctx.globalAlpha = 1;
            });

            // جويستك الجوال
            ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
            drawJoy(ctx);
        }

        function drawPlayer(ctx, p, d, self, t, now, o) {
            var SK = window.StationSkins, z = d.z || 0, sink = inPit(d.x, d.y) && z < 30 ? 22 : 0, age = now - (born[String(p.id)] || 0);
            var al = Math.min(1, age / 500), sc = CS * (age < 500 ? .5 + .5 * age / 500 : 1);
            // ظل
            ctx.beginPath(); ctx.ellipse(d.x, d.y + 30 * CS, Math.max(14, 36 - z * .06) * CS, Math.max(5, 11 - z * .02) * CS, 0, 0, 7); ctx.fillStyle = 'rgba(0,0,0,' + (.35 - Math.min(.2, z / 1500)) + ')'; ctx.fill();
            if (self) { ctx.save(); ctx.globalAlpha = .55 + .25 * Math.sin(t / 300); ctx.strokeStyle = '#5eead4'; ctx.lineWidth = 5; ctx.beginPath(); ctx.ellipse(d.x, d.y + 30 * CS, 40 * CS, 13 * CS, 0, 0, 7); ctx.stroke(); ctx.restore(); }
            ctx.save(); ctx.translate(d.x, d.y - z + sink);
            if (d.flip && now - d.flip < 650) { ctx.translate(0, -40); ctx.rotate((now - d.flip) / 650 * Math.PI * 2 * (d.f || 1)); ctx.translate(0, 40); }
            var hit = d.hitAt && now - d.hitAt < 450; if (hit) ctx.rotate(Math.sin((now - d.hitAt) / 35) * .18);
            ctx.scale(sc, sc);
            if (sink) { ctx.beginPath(); ctx.rect(-80, -200, 160, 220 - sink / sc); ctx.clip(); }
            SK.bean(ctx, 0, 0, p.c, d.f || 1, t, !!d.mv && z < 2, al, p);
            ctx.restore();
            if (hit) { ctx.font = '900 40px ' + EMOJI_F; ctx.textAlign = 'center'; ctx.fillText('💦', d.x + 30, d.y - z - 95); }
            if (d.emo && now - d.emo.t0 < 2600) { ctx.font = '400 40px ' + EMOJI_F; ctx.textAlign = 'center'; ctx.fillText(EMO_I[d.emo.e], d.x, d.y - z - 140); }
            if (d.hitAt && now - d.hitAt < 900) for (var k = 0; k < 3; k++) { var a = now / 160 + k * 2.1; ctx.font = '400 22px ' + EMOJI_F; ctx.fillText('⭐', d.x + Math.cos(a) * 34, d.y - z - 118 + Math.sin(a) * 8); }
            ctx.globalAlpha = al; ctx.font = '800 ' + Math.round(19 * CS) + 'px Zain'; ctx.textAlign = 'center'; ctx.lineWidth = 5; ctx.strokeStyle = 'rgba(6,8,13,.85)';
            var ny = d.y - z + sink - 82 * CS; ctx.strokeText(p.name, d.x, ny); ctx.fillStyle = self ? '#99f6e4' : '#fff'; ctx.fillText(p.name, d.x, ny);
            if (o.sel === String(p.id)) { ctx.beginPath(); ctx.arc(d.x, ny - 30, 16, 0, 7); ctx.fillStyle = '#dc2626'; ctx.fill(); ctx.strokeStyle = '#06080d'; ctx.lineWidth = 3; ctx.stroke(); ctx.fillStyle = '#fff'; ctx.font = '900 18px Zain'; ctx.fillText('✕', d.x, ny - 24); }
            ctx.globalAlpha = 1;
        }

        function pick(x, y) {
            if (shots) { var h3 = null; shots.forEach(function (q) { if (Math.abs(x - q.x) < q.w && y > q.top - 10 && y < q.bot + 10) h3 = q.id; }); return h3; }
            if (!view) return null;
            var wx = (x - view.W / 2) / view.s + view.cx, wy = (y - view.H / 2) / view.s + view.cy, hit = null;
            list.forEach(function (p) { var id = String(p.id), d = id === meId ? me : disp[id]; if (!d) return; var py = d.y - (d.z || 0); if (Math.abs(wx - d.x) < 45 && wy < py + 40 && wy > py - 120) hit = id; });
            return hit;
        }

        // ---------- التحكم: جويستك بالسحب على يسار الشاشة + الأسهم/WASD، مسافة = نط، F = رمي ----------
        function bindInput(cv) {
            bound = cv;
            cv.addEventListener('pointerdown', function (e) {
                var r = cv.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
                if (joy.pid !== null) return;
                joy.pid = e.pointerId; joy.on = true; joy.ox = x; joy.oy = y; joy.x = 0; joy.y = 0;
                try { cv.setPointerCapture(e.pointerId); } catch (err) { }
            });
            cv.addEventListener('pointermove', function (e) {
                if (e.pointerId !== joy.pid) return;
                var r = cv.getBoundingClientRect(), dx = e.clientX - r.left - joy.ox, dy = e.clientY - r.top - joy.oy, l = Math.hypot(dx, dy);
                if (l > 50) { dx = dx / l * 50; dy = dy / l * 50; }
                joy.x = dx / 50; joy.y = dy / 50;
            });
            var up = function (e) { if (e.pointerId !== joy.pid) return; joy.pid = null; joy.on = false; joy.x = 0; joy.y = 0; };
            cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up); cv.addEventListener('lostpointercapture', up);
            window.addEventListener('keydown', function (e) {
                var k = (e.key || '').toLowerCase(); if (e.target && /input|textarea/i.test(e.target.tagName)) return;
                if (k === ' ' ) { jump(); e.preventDefault(); return; }
                if (k === 'f' || k === 'enter') { toss(); return; }
                keys[k] = true;
            });
            window.addEventListener('keyup', function (e) { keys[(e.key || '').toLowerCase()] = false; });
            window.addEventListener('blur', function () { keys = {}; });
        }

        function dispose() { if (g3) { try { g3.dispose(); } catch (e) { } } g3 = null; g3fail = true; }

        return { players: players, msg: msg, frame: frame, jump: jump, toss: toss, emote: emote, pick: pick, dispose: dispose };
    }

    window.StationPark = { create: create, EMOTES: EMOTES, WORLD_W: WW, WORLD_H: WH };
})();
