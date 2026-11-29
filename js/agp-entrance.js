/**
 * AGP ENTRANCE — دخولية اللاعب: مشهد 4 ثواني فوق الشاشة كلها لما يدخل لاعب
 * عنده دخولية مفعّلة (backend/collectibles: user_entrances + user_owned_entrances).
 *
 * 6 نماذج: 4 بمؤثرات حقيقية مصوّرة (assets/entrances/<key>/، مصادرها
 * بـCREDITS.md) تنحط فوق اللوبي بـmix-blend-mode: screen:
 *   nitro    — نيترو: جزيئات زرقاء، لهب ينفجر، كرة نار، جمر. بصوت (مخفّف).
 *   royal    — ملكي: عمود ضوء ذهبي، غبار ولمعات ذهبية. بدون صوت.
 *   princess — الأميرة: أضواء ولمعات وردية، دخان ناعم، فراشات مضيئة تطير. بدون صوت.
 *   storm    — العاصفة: غيوم وصواعق حقيقية، الإطار يطلع مع الصاعقة. بصوت (مخفّف).
 *   notes    — النوتات: موجة نوتات موسيقية مضيئة (مرسومة بالكود على canvas، بدون
 *              ملفات فيديو) مع خطوط المدرج، والإطار يركب الموجة ويستقر بالنص. بدون صوت.
 *   cloud    — الغيمة: دخولية ناعمة مقتبسة من قصر أبيض بين الغيوم — سماء زرقاء،
 *              أعمدة بيضاء بتيجان ذهبية وقوس، ورد أزرق ووردي، فراشات، والإطار يطلع
 *              من منصة دائرية مع عمود ضوء. مرسومة بالكود على canvas (بدون ملفات). بدون صوت.
 * المشهد يعرض إطار اللاعب نفسه (AGP.playerCard، أي إطار — مو مربوط بإطار
 * معيّن)، واسمه كبير، ونص الدخولية اللي يكتبه من بروفايله، وبلونه اللي اختاره
 * (entrance.color من ألوان النموذج الجاهزة).
 *
 * متى تشتغل:
 *  - ألعاب الشِل المشترك (agp-game-shell): مع حدث player:joined.
 *  - صفحات اللوبي (games/<id>/lobby.html): أول ما يظهر اللاعب بالشات وصفحة
 *    اللوبي مفتوحة (مثل دخوليات تيك توك) — بدون تعديل كود انضمام كل لعبة.
 *  مرة وحدة لكل لاعب (ما تتكرر لو انفتحت الصفحة من جديد خلال 20 دقيقة)،
 *  وأكثر من دخولية بنفس الوقت تنعرض ورا بعض.
 *
 * AGP.entrance.play(player) / AGP.entrance.preview(player) لأي صفحة ثانية
 * (البروفايل يستخدم preview). player = {id, name, avatarUrl, frame, entrance:{templateKey, entranceText, color}}.
 *
 * Requires js/agp-core.js + js/agp-events.js. js/agp-player-card.js اختياري (بدونه بطاقة بسيطة).
 */

window.AymanGamesPlatform = window.AymanGamesPlatform || {};

(function (AGP) {
    'use strict';

    if (!AGP.log) { AGP.log = function () {}; }
    if (!AGP.events) { AGP.events = { emit: function () {}, on: function () { return function () {}; } }; }

    var ROOT = (function () {
        var s = document.currentScript, src = s && s.src;
        return src ? src.replace(/js\/agp-entrance\.js(\?.*)?$/, '') : '../../';
    }());
    var ASSETS = ROOT + 'assets/entrances/';
    var DURATION = 4.0;
    var REPLAY_GAP_MS = 20 * 60 * 1000;
    var STYLE_ID = 'agp-entrance-styles';

    // ---------------------------------------------------------------- catalog
    // layer: n = file name, z = back|front, t0/t1 = window on the 4s timeline, fi/fo = fades,
    // op = max opacity, hue = the clip's own hue (null = neutral grey/white), s = scale fn(t-t0)
    var COLORS = {
        nitro:    { blue: 210, red: 2, green: 135, purple: 272 },
        royal:    { gold: 45, silver: 'silver', rose: 18 },
        princess: { pink: 328, purple: 282, sky: 200 },
        storm:    { white: null, blue: 215, purple: 270, red: 0 },
        notes:    { gold: 45, silver: 'silver', pink: 328, sky: 200 },
        cloud:    { sky: 222, pink: 328, purple: 268, mint: 165 }
    };
    var GLOW = {
        blue: '110,180,255', red: '255,95,95', green: '90,230,150', purple: '185,125,255', gold: '255,205,110', silver: '220,228,240',
        rose: '255,170,150', pink: '255,140,205', sky: '130,200,255', white: '200,215,255', mint: '120,225,190'
    };
    var MODELS = {
        nitro: {
            tag: 'دخول نيترو', sound: 'sound.mp3', dim: 'radial-gradient(ellipse at 50% 45%, rgba(2,8,22,.55), rgba(0,2,8,.95) 72%)',
            layers: [
                { n: 'particles', z: 'back', t0: 0, t1: 1.05, fi: .25, fo: .3, op: .95, hue: 210, s: function (t) { return 1.1 + .35 * t; } },
                { n: 'flame', z: 'front', t0: .36, t1: 1.15, fi: .06, fo: .35, op: .9, hue: 30, sat: 1.25, s: function () { return 1.25; } },
                { n: 'blast', z: 'back', t0: .8, t1: 1.9, fi: .05, fo: .7, op: .6, hue: 30, sat: 1.25, s: function () { return 1.25; } },
                { n: 'embers', z: 'back', t0: 1.0, t1: 3.7, fi: .5, fo: .4, op: .6, hue: 18, sat: 1.25 },
                { n: 'smoke', z: 'back', t0: 1.0, t1: 3.7, fi: .6, fo: .4, op: .12, hue: null },
                { n: 'flame2', z: 'front', t0: 2.92, t1: 3.75, fi: .08, fo: .4, op: .85, hue: 30, sat: 1.25, s: function () { return 1.2; } }
            ]
        },
        royal: {
            tag: 'دخول ملكي', dim: 'radial-gradient(ellipse at 50% 45%, rgba(20,12,2,.5), rgba(4,2,0,.95) 72%)',
            layers: [
                { n: 'beam', z: 'back', t0: .05, t1: 3.85, fi: .7, fo: .45, op: .8, hue: 45, s: function (t) { return 1.05 + .03 * t; } },
                { n: 'glitter', z: 'back', t0: .9, t1: 3.85, fi: .6, fo: .45, op: .45, hue: 40, sat: .8 },
                { n: 'flare', z: 'front', t0: .45, t1: 2.3, fi: .2, fo: .6, op: .9, hue: 120, sat: 1.6, br: 1.4 },
                { n: 'rain', z: 'back', t0: 1.0, t1: 3.85, fi: .6, fo: .45, op: .28, hue: 45 },
                { n: 'sparkles', z: 'front', t0: 1.3, t1: 3.85, fi: .5, fo: .4, op: .7, hue: 30, sat: .8, br: 1.2 }
            ]
        },
        princess: {
            tag: 'دخول الأميرة', butterflies: true, dim: 'radial-gradient(ellipse at 50% 45%, rgba(26,6,20,.5), rgba(8,2,6,.95) 72%)',
            layers: [
                { n: 'bokeh', z: 'back', t0: .05, t1: 3.85, fi: .7, fo: .45, op: .9, hue: 325, s: function (t) { return 1.05 + .04 * t; } },
                { n: 'smoke', z: 'back', t0: .3, t1: 3.8, fi: .8, fo: .5, op: .35, hue: null, tint: true },
                { n: 'light', z: 'front', t0: .45, t1: 1.6, fi: .25, fo: .5, op: .55, hue: null, tint: true },
                { n: 'sparkles', z: 'front', t0: .9, t1: 3.85, fi: .5, fo: .45, op: .85, hue: 25, br: 1.25 }
            ]
        },
        storm: {
            tag: 'دخول العاصفة', sound: 'sound.mp3', dim: 'radial-gradient(ellipse at 50% 40%, rgba(6,8,14,.65), rgba(0,0,3,.97) 72%)',
            layers: [
                { n: 'clouds', z: 'back', t0: 0, t1: 3.9, fi: .4, fo: .4, op: .45, hue: null, tint: true, base: 'brightness(.8) contrast(1.2)', s: function (t) { return 1.1 + .03 * t; } },
                { n: 'strike1', z: 'back', t0: 0, t1: 1.5, fi: .05, fo: .4, op: 1, hue: null, tint: true, base: 'saturate(.6) brightness(1.1)' },
                { n: 'strike2', z: 'back', t0: 1.2, t1: 2.7, fi: .2, fo: .4, op: .95, hue: null, tint: true, base: 'saturate(.6)' },
                { n: 'strike1', z: 'back', t0: 2.8, t1: 3.95, fi: .05, fo: .3, op: 1, hue: null, tint: true, base: 'saturate(.6) brightness(1.1)' },
                { n: 'smoke', z: 'front', t0: .5, t1: 3.85, fi: .5, fo: .4, op: .35, hue: null, tint: true }
            ]
        },
        notes: {
            tag: 'دخول النوتات', notes: true, dim: 'radial-gradient(ellipse at 50% 45%, rgba(22,8,44,.6), rgba(4,2,10,.95) 72%)',
            layers: []
        },
        cloud: {
            tag: 'دخول الغيمة', cloud: true, butterflies: true, dim: 'none',
            layers: []
        }
    };

    // ---------------------------------------------------------------- helpers
    function clamp(v, a, b) { return Math.max(a === undefined ? 0 : a, Math.min(b === undefined ? 1 : b, v)); }
    function seg(t, a, b) { return clamp((t - a) / (b - a)); }
    function expoOut(x) { return x >= 1 ? 1 : 1 - Math.pow(2, -10 * x); }
    function expoIn(x) { return x <= 0 ? 0 : Math.pow(2, 10 * x - 10); }
    function cubicOut(x) { return 1 - Math.pow(1 - x, 3); }
    function bump(t, c, w) { return Math.exp(-Math.pow((t - c) / w, 2)); }
    function hash(n) { var x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); }
    function esc(t) { var d = document.createElement('div'); d.textContent = t == null ? '' : String(t); return d.innerHTML; }

    /** CSS filter that recolours a clip to the chosen preset. */
    function layerFilter(key, L, color) {
        var target = COLORS[key][color];
        var parts = [];
        if (L.base) parts.push(L.base);
        if (target === 'silver') { parts.push('grayscale(1) brightness(1.15)'); return parts.join(' '); }
        if (L.hue === null || L.hue === undefined) {
            if (L.tint && target !== null && target !== undefined) parts.push('sepia(1) saturate(3.5) hue-rotate(' + (target - 38) + 'deg)');
            return parts.join(' ') || 'none';
        }
        if (target !== null && target !== undefined) parts.push('hue-rotate(' + (target - L.hue) + 'deg)');
        parts.push('saturate(' + (L.sat || 1.1) + ')');
        if (L.br) parts.push('brightness(' + L.br + ')');
        return parts.join(' ');
    }

    function injectStyles() {
        if (document.getElementById(STYLE_ID)) return;
        if (!document.querySelector('link[data-agp-entrance-fonts]')) {
            var link = document.createElement('link');
            link.rel = 'stylesheet'; link.setAttribute('data-agp-entrance-fonts', '1');
            link.href = 'https://fonts.googleapis.com/css2?family=Aref+Ruqaa:wght@700&family=Baloo+Bhaijaan+2:wght@800&family=Cairo:wght@700;900&display=swap';
            document.head.appendChild(link);
        }
        var st = document.createElement('style');
        st.id = STYLE_ID;
        st.textContent = [
            '.agp-ent{position:fixed;inset:0;z-index:2147483000;pointer-events:none;overflow:hidden;direction:rtl;}',
            '.agp-ent-dim{position:absolute;inset:0;opacity:0;}',
            '.agp-ent-stage{position:absolute;left:50%;top:50%;width:1280px;height:720px;margin:-360px 0 0 -640px;font-family:Cairo,"IBM Plex Sans Arabic",sans-serif;}',
            '.agp-ent-world{position:absolute;inset:0;}',
            '.agp-ent-fx{position:absolute;left:0;top:0;width:1280px;height:720px;object-fit:cover;mix-blend-mode:screen;opacity:0;}',
            '.agp-ent-card{position:absolute;left:0;right:0;top:0;height:576px;display:flex;align-items:center;justify-content:center;opacity:0;}',
            '.agp-ent-card-in{transform:scale(2.6);transform-origin:50% 50%;line-height:0;}',
            '.agp-ent-basic{display:inline-flex;align-items:center;gap:8px;padding:5px 14px 5px 6px;border-radius:999px;background:rgba(255,255,255,.08);border:1.5px solid rgba(255,255,255,.8);line-height:1.2;}',
            '.agp-ent-basic img,.agp-ent-basic i{width:38px;height:38px;border-radius:50%;object-fit:cover;background:#3b2a6b;display:block;}',
            '.agp-ent-basic b{color:#fff;font-size:15px;font-weight:800;white-space:nowrap;}',
            '.agp-ent-title{position:absolute;left:0;right:0;top:65%;text-align:center;opacity:0;}',
            '.agp-ent-title::before{content:"";position:absolute;left:50%;top:50%;width:900px;height:260px;margin:-130px 0 0 -450px;z-index:-1;background:radial-gradient(ellipse,rgba(0,0,0,.72),rgba(0,0,0,.4) 45%,transparent 70%);}',
            '.agp-ent-tag{font-size:18px;font-weight:700;letter-spacing:6px;color:rgba(255,255,255,.85);}',
            '.agp-ent-tag::before,.agp-ent-tag::after{content:"";display:inline-block;vertical-align:middle;width:70px;height:1px;margin:0 16px;background:linear-gradient(90deg,transparent,rgba(255,255,255,.8));}',
            '.agp-ent-tag::after{background:linear-gradient(270deg,transparent,rgba(255,255,255,.8));}',
            '.agp-ent-name{display:inline-block;white-space:nowrap;vertical-align:top;font-size:86px;font-weight:900;line-height:1.2;color:#fff;}',
            '.agp-ent-msg{font-size:22px;font-weight:700;color:rgba(255,255,255,.92);margin-top:2px;text-shadow:0 2px 8px rgba(0,0,0,.8);}',
            '.agp-ent-royal .agp-ent-name{font-family:"Aref Ruqaa",serif;font-weight:700;font-size:100px;line-height:1.35;-webkit-background-clip:text;background-clip:text;color:transparent;',
            'background-image:linear-gradient(180deg,#fff8dc 0%,#f3d27a 35%,#c8952f 60%,#fff0bf 75%,#9c6b1c 100%);filter:drop-shadow(0 2px 0 rgba(50,25,0,.9)) drop-shadow(0 0 18px rgba(255,200,90,.45));text-shadow:none!important;}',
            '.agp-ent-royal.agp-ent-c-silver .agp-ent-name{background-image:linear-gradient(180deg,#ffffff 0%,#e6ebf2 35%,#9aa6b6 60%,#f4f7fb 75%,#6c7787 100%);}',
            '.agp-ent-royal.agp-ent-c-rose .agp-ent-name{background-image:linear-gradient(180deg,#fff2ec 0%,#f6c1a8 35%,#c9806a 60%,#ffe2d6 75%,#8e4d3e 100%);}',
            '.agp-ent-royal .agp-ent-tag{font-family:"Aref Ruqaa",serif;font-size:24px;letter-spacing:2px;color:#e9cf8a;}',
            '.agp-ent-flash{position:absolute;inset:0;opacity:0;mix-blend-mode:screen;}',
            '.agp-ent-trail{position:absolute;inset:0;}',
            '.agp-ent-notecv{position:absolute;left:0;top:0;width:1280px;height:720px;}',
            '.agp-ent-skyb,.agp-ent-skyf{position:absolute;left:0;top:0;width:1280px;height:720px;}',
            '.agp-ent-cloud .agp-ent-name{font-family:"Baloo Bhaijaan 2",Cairo,sans-serif;font-weight:800;line-height:1.25;color:#fff;text-shadow:0 0 18px rgba(60,110,220,.9),0 3px 0 rgba(36,70,160,.85),0 6px 18px rgba(20,40,110,.6)!important;}',
            '.agp-ent-cloud .agp-ent-tag{letter-spacing:3px;color:#fff;text-shadow:0 1px 6px rgba(30,60,150,.8);}',
            '.agp-ent-cloud .agp-ent-tag::before,.agp-ent-cloud .agp-ent-tag::after{content:"\\2661";width:auto;height:auto;margin:0 12px;background:none;font-size:20px;color:#ffe7a3;}',
            '.agp-ent-cloud .agp-ent-msg{text-shadow:0 2px 8px rgba(20,40,120,.85);}',
            '.agp-ent-cloud .agp-ent-title::before{background:radial-gradient(ellipse,rgba(30,55,130,.5),rgba(30,55,130,.22) 45%,transparent 70%);}',
            '.agp-ent-bfs{position:absolute;inset:0;}',
            '.agp-ent-bf{position:absolute;left:0;top:0;width:0;height:0;perspective:520px;}',
            '.agp-ent-bf .w{position:absolute;top:-70px;width:100px;height:140px;filter:drop-shadow(0 0 6px rgba(255,170,220,.9)) drop-shadow(0 0 16px rgba(255,120,200,.55));}',
            '.agp-ent-bf .w.r{left:0;transform-origin:0 50%;}',
            '.agp-ent-bf .w.l{left:-100px;transform-origin:100% 50%;}',
            '.agp-ent-bf .w svg{width:100%;height:100%;display:block;overflow:visible;}',
            '.agp-ent-bf .bd{position:absolute;left:-3px;top:-16px;width:6px;height:34px;border-radius:3px;background:linear-gradient(#fff,#f7b6d9 40%,#7a2a55);box-shadow:0 0 8px rgba(255,200,235,.9);}'
        ].join('\n');
        document.head.appendChild(st);
    }

    // ---------------------------------------------------------------- butterflies (princess)
    var WING = '<svg viewBox="0 0 100 140"><defs>' +
        '<radialGradient id="__G" cx="0" cy="0.5" r="1"><stop offset="0" stop-color="#ffffff" stop-opacity=".98"/><stop offset=".35" stop-color="#ffd3ea" stop-opacity=".92"/>' +
        '<stop offset=".75" stop-color="#ff79bf" stop-opacity=".8"/><stop offset="1" stop-color="#b8277a" stop-opacity=".75"/></radialGradient>' +
        '<linearGradient id="__S" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff" stop-opacity="0"/><stop offset=".5" stop-color="#fff" stop-opacity=".55"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient></defs>' +
        '<path d="M0 66 C 18 18 66 2 92 22 C 106 34 96 58 64 70 C 40 76 16 74 0 72 Z" fill="url(#__G)" stroke="rgba(255,255,255,.85)" stroke-width="1.2"/>' +
        '<path d="M0 76 C 20 80 54 86 66 108 C 74 126 52 140 32 130 C 16 122 6 102 0 84 Z" fill="url(#__G)" stroke="rgba(255,255,255,.85)" stroke-width="1.2"/>' +
        '<g stroke="rgba(150,30,95,.55)" stroke-width=".9" fill="none"><path d="M0 68 C 30 50 58 32 88 24"/><path d="M0 69 C 32 60 62 54 90 48"/><path d="M0 70 C 26 66 46 66 66 68"/>' +
        '<path d="M0 80 C 22 90 40 104 52 126"/><path d="M0 80 C 18 96 26 112 30 128"/></g>' +
        '<g fill="#fff" opacity=".9"><circle cx="80" cy="30" r="3"/><circle cx="88" cy="44" r="2.2"/><circle cx="56" cy="118" r="2.4"/><circle cx="40" cy="128" r="1.8"/></g>' +
        '<path d="M6 64 C 30 30 60 16 86 22 L 70 40 C 50 44 26 54 6 64 Z" fill="url(#__S)"/></svg>';
    // [start x, start y, orbit phase, size, speed, enter time, orbit rx, ry, cx, cy]
    var BF = [[-160, 560, 3.6, 1.0, .55, .75, 600, 160, 640, 280], [1440, 140, .4, .82, .62, .95, 540, 220, 650, 260],
              [-160, 120, 2.5, .72, .5, 1.15, 560, 150, 620, 250], [1440, 640, 5.5, .9, .58, 1.3, 590, 150, 660, 300],
              [700, 860, 4.6, .64, .66, 1.5, 600, 140, 640, 240]];
    var _uid = 0;
    function bfPos(i, t) {
        var b = BF[i], a = b[2] + (t - b[5]) * 1.6 * b[4];
        var ox = b[8] + Math.cos(a) * b[6] + 30 * Math.sin(t * 2.3 + i), oy = b[9] + Math.sin(a * (1 + .15 * i)) * b[7] + 18 * Math.sin(t * 3.1 + i * 2);
        var k = cubicOut(seg(t, b[5], b[5] + .9)), e = expoIn(seg(t, 3.0 + i * .04, 3.75));
        return [b[0] + (ox - b[0]) * k + (ox > 640 ? 1 : -1) * 700 * e, b[1] + (oy - b[1]) * k - 420 * e];
    }
    function buildButterflies(box, hueShift) {
        var els = [];
        for (var i = 0; i < BF.length; i++) {
            var id = 'agpbf' + (++_uid), d = document.createElement('div');
            d.className = 'agp-ent-bf';
            d.innerHTML = '<div class="w l"><div style="width:100%;height:100%;transform:scaleX(-1)">' + WING.replace(/__G/g, id + 'g').replace(/__S/g, id + 's') + '</div></div>' +
                '<div class="w r">' + WING.replace(/__G/g, id + 'G').replace(/__S/g, id + 'S') + '</div><div class="bd"></div>';
            box.appendChild(d); els.push(d);
        }
        if (hueShift) box.style.filter = 'hue-rotate(' + hueShift + 'deg)';
        return els;
    }
    function drawButterflies(els, g, t) {
        g.clearRect(0, 0, 1280, 720);
        g.globalCompositeOperation = 'lighter';
        for (var i = 0; i < els.length; i++) {
            var b = BF[i], el = els[i];
            if (t < b[5] || t > 3.9) { el.style.opacity = 0; continue; }
            var p = bfPos(i, t), p2 = bfPos(i, t + .02), head = Math.atan2(p2[1] - p[1], p2[0] - p[0]) * 180 / Math.PI + 90;
            var flap = 14 + 58 * (.5 + .5 * Math.sin(t * 2 * Math.PI * (5.5 + i * .5) + i));
            el.style.opacity = seg(t, b[5], b[5] + .25) * (1 - seg(t, 3.55, 3.85));
            el.style.transform = 'translate(' + p[0] + 'px,' + p[1] + 'px) rotateZ(' + (head * .35) + 'deg) scale(' + (.78 * b[3]) + ')';
            el.children[1].style.transform = 'rotateX(18deg) rotateY(' + (-flap) + 'deg)';
            el.children[0].style.transform = 'rotateX(18deg) rotateY(' + flap + 'deg)';
            for (var k = 1; k < 14; k++) {
                var tt = t - k * .035; if (tt < b[5]) break;
                var q = bfPos(i, tt), a = Math.pow(1 - k / 14, 1.5) * .7 * (1 - seg(t, 3.5, 3.85));
                var jx = (hash(i * 97 + Math.floor(tt * 60)) - .5) * 10, jy = (hash(i * 31 + Math.floor(tt * 60)) - .5) * 10 + k * 1.2;
                var r = 1.8 + 2.6 * (1 - k / 14), gr = g.createRadialGradient(q[0] + jx, q[1] + jy, 0, q[0] + jx, q[1] + jy, r * 3);
                gr.addColorStop(0, 'rgba(255,235,248,' + a + ')'); gr.addColorStop(1, 'rgba(255,120,200,0)');
                g.fillStyle = gr; g.beginPath(); g.arc(q[0] + jx, q[1] + jy, r * 3, 0, 7); g.fill();
            }
        }
        g.globalCompositeOperation = 'source-over';
    }

    // ---------------------------------------------------------------- notes (music wave)
    // موجة نوتات تعبر المسرح (1280×720) من اليسار لليمين: النوتات تطلع من رأس
    // الموجة وتتطاير وتختفي، ووراها 5 خطوط مدرج. كل شي محسوب من الزمن t مباشرة
    // (بذرة عشوائية ثابتة)، فالحركة ناعمة بأي معدل إطارات.
    var NOTE_HEAD_END = 2.1;
    function notesWaveY(x, t) {   // x: 0..1 من العرض → y: 0..1 من الطول، تمر بمكان الإطار (0.4) عند x=0.5
        return .4 + .16 * Math.sin((x - .5) * 5.2 + .9) * (1 - .35 * x) - .16 * Math.sin(.9) * (1 - .35 * .5) +
            .015 * Math.sin(t * 2.2 + x * 7) + .13 * (1 - smooth(-.2, .55, x));
    }
    function notesSlope(x, t) { return (notesWaveY(x + .002, t) - notesWaveY(x - .002, t)) / .004; }
    function notesHead(t) { return -.1 + 1.25 * easeInOut(t / NOTE_HEAD_END); }
    function smooth(a, b, x) { x = clamp((x - a) / (b - a)); return x * x * (3 - 2 * x); }
    function easeInOut(x) { x = clamp(x); return x < .5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2; }
    function noteSprites(glow) {
        var px = 64, sz = Math.round(px * 2.2), out = [];
        function sprite(draw) {
            var c = document.createElement('canvas'); c.width = c.height = sz; var g = c.getContext('2d');
            g.translate(sz / 2, sz / 2); g.shadowColor = 'rgba(' + glow + ',.95)'; g.shadowBlur = px * .35;
            g.fillStyle = '#fffaf0'; g.strokeStyle = '#fffaf0'; g.lineCap = 'round';
            draw(g, px * .5); draw(g, px * .5); return c;
        }
        function head(g, u, x, y) { g.save(); g.translate(x, y); g.rotate(-.45); g.beginPath(); g.ellipse(0, 0, u * .42, u * .3, 0, 0, Math.PI * 2); g.fill(); g.restore(); }
        out.push(sprite(function (g, u) { head(g, u, -u * .2, u * .55); g.lineWidth = u * .12; g.beginPath(); g.moveTo(u * .17, u * .5); g.lineTo(u * .17, -u * .85); g.quadraticCurveTo(u * .3, -u * .35, u * .7, -u * .2); g.stroke(); }));
        out.push(sprite(function (g, u) { head(g, u, -u * .62, u * .62); head(g, u, u * .42, u * .45); g.lineWidth = u * .11; g.beginPath(); g.moveTo(-u * .25, u * .58); g.lineTo(-u * .25, -u * .7); g.moveTo(u * .79, u * .4); g.lineTo(u * .79, -u * .88); g.stroke(); g.lineWidth = u * .2; g.beginPath(); g.moveTo(-u * .25, -u * .66); g.lineTo(u * .79, -u * .84); g.stroke(); }));
        out.push(sprite(function (g, u) { head(g, u, -u * .1, u * .6); g.lineWidth = u * .12; g.beginPath(); g.moveTo(u * .27, u * .55); g.lineTo(u * .27, -u * .85); g.stroke(); }));
        out.push(sprite(function (g, u) { g.beginPath(); for (var i = 0; i < 8; i++) { var r = i % 2 ? u * .14 : u * .55, a = i * Math.PI / 4; g.lineTo(Math.cos(a) * r, Math.sin(a) * r); } g.closePath(); g.fill(); }));
        return out;
    }
    function buildNotes(o) {
        var cv = o.root.querySelector('.agp-ent-notecv'), dpr = Math.min(2, window.devicePixelRatio || 1);
        cv.width = 1280 * dpr; cv.height = 720 * dpr;
        var g = cv.getContext('2d'); g.scale(dpr, dpr);
        var parts = [];
        for (var i = 0; i < 700; i++) {
            var r = function (k) { return hash(i * 13.7 + k * 101.3); };
            parts.push({ born: Math.pow(r(1), .9) * NOTE_HEAD_END, life: 1.1 + r(2) * .9, off: (r(3) + r(4) + r(5) - 1.5) * .14,
                dx: (r(6) - .3) * .05, dy: -(.02 + r(7) * .06), k: r(8) < .12 ? 3 : Math.floor(r(9) * 3), sc: .45 + r(10) * .7,
                rot: (r(11) - .5) * .6, spin: (r(12) - .5) * 1.2, ph: r(13) * 6.28, lag: r(14) * .08 });
        }
        o.notes = { g: g, parts: parts, sprites: noteSprites(o.glow) };
    }
    function drawNotes(o, t) {
        var N = o.notes, g = N.g, W = 1280, H = 720, fadeAll = 1 - smooth(3.4, 3.9, t);
        g.clearRect(0, 0, W, H);
        var hx = notesHead(t), tail = Math.max(-.1, hx - .75), lineA = smooth(0, .3, t) * (1 - smooth(2.4, 3.2, t));
        if (lineA > 0) {
            g.lineWidth = 1.2; g.shadowColor = 'rgba(' + o.glow + ',.8)'; g.shadowBlur = 6;
            for (var L = -2; L <= 2; L++) {
                g.beginPath();
                for (var x = tail; x <= Math.min(hx, 1.12); x += .006) { var y = (notesWaveY(x, t) + L * .018) * H; if (x === tail) g.moveTo(x * W, y); else g.lineTo(x * W, y); }
                var gr = g.createLinearGradient(tail * W, 0, hx * W, 0);
                gr.addColorStop(0, 'rgba(255,245,225,0)'); gr.addColorStop(.6, 'rgba(255,245,225,' + (.35 * lineA) + ')'); gr.addColorStop(1, 'rgba(255,250,235,' + (.7 * lineA) + ')');
                g.strokeStyle = gr; g.stroke();
            }
            g.shadowBlur = 0;
        }
        for (var i = 0; i < N.parts.length; i++) {
            var p = N.parts[i], age = t - p.born; if (age < 0 || age > p.life) continue;
            var u = age / p.life, a = smooth(0, .12, u) * (1 - smooth(.55, 1, u)) * fadeAll; if (a <= 0) continue;
            var x0 = notesHead(p.born) - p.lag;
            var px = x0 + p.dx * age + .012 * Math.sin(p.ph + age * 3);
            var py = notesWaveY(x0, p.born) + p.off * (.6 + .8 * Math.pow(Math.sin(x0 * 3.1 + 1.2), 2)) + p.dy * age;
            var d = 30 * p.sc * (.8 + .35 * smooth(0, .25, u)) * 2.2;
            g.save(); g.globalAlpha = a; g.translate(px * W, py * H); g.rotate(p.rot + p.spin * age + .12 * Math.sin(p.ph + age * 4));
            g.drawImage(N.sprites[p.k], -d / 2, -d / 2, d, d); g.restore();
        }
    }

    // ---------------------------------------------------------------- cloud (sky palace)
    // مقتبسة من قصر أبيض بين الغيوم: سماء زرقاء صافية وغيوم، أعمدة بيضاء بتيجان
    // ذهبية تدخل من الجوانب، قوس ينزل من فوق، رواق خلفي وأرضية مضيئة، قوس ورد
    // أزرق ووردي، ومنصة دائرية بإطار ذهبي يطلع منها الإطار مع عمود ضوء. الفراشات
    // نفس فراشات الأميرة بلون الدخولية. كل الأجزاء sprites مرسومة مرة وحدة بالكود،
    // وكل حركة محسوبة من الزمن t (بذرة ثابتة)، فالحركة ناعمة بأي معدل إطارات.
    var SKY_PAL = {   // لون الورد والبتلات: [غامق، أساسي، فاتح]
        sky:    ['38,78,190', '78,128,235', '160,196,255'],
        pink:   ['200,80,140', '255,135,190', '255,205,228'],
        purple: ['96,70,190', '150,120,240', '208,194,255'],
        mint:   ['28,140,112', '80,200,168', '172,240,220']
    };
    var SKY_BG = 'linear-gradient(180deg,#3f86e6 0%,#6ea8f5 30%,#a9cbff 58%,#dde8ff 80%,#f1efff 100%)';
    function skyMk(w, h, draw) { var c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); return c; }
    function goldGrad(g, x0, y0, x1, y1) {
        var gr = g.createLinearGradient(x0, y0, x1, y1);
        gr.addColorStop(0, '#fff1bd'); gr.addColorStop(.35, '#e8be5a'); gr.addColorStop(.6, '#b9862a'); gr.addColorStop(1, '#ffe9a6');
        return gr;
    }
    function skySprites(pal) {
        var S = {};
        S.cloud = skyMk(460, 260, function (g) {
            var puffs = [[130, 160, 72], [205, 120, 88], [290, 130, 78], [350, 165, 60], [85, 180, 46], [230, 180, 84], [330, 190, 48]];
            g.shadowColor = 'rgba(150,170,230,.6)'; g.shadowBlur = 26;
            var gr = g.createLinearGradient(0, 40, 0, 250);
            gr.addColorStop(0, '#ffffff'); gr.addColorStop(.6, '#f3f6ff'); gr.addColorStop(1, '#c9d4f4');
            g.fillStyle = gr; g.beginPath();
            puffs.forEach(function (p) { g.moveTo(p[0] + p[2], p[1]); g.arc(p[0], p[1], p[2], 0, Math.PI * 2); });
            g.fill();
        });
        // عمود أمامي 120×640: تاج ذهبي بحلزونات، ساق مخدّد، حلقات ذهب، قاعدة
        S.column = skyMk(140, 640, function (g) {
            var x0 = 25, x1 = 115, i;
            var sh = g.createLinearGradient(x0, 0, x1, 0);
            sh.addColorStop(0, '#aebde3'); sh.addColorStop(.3, '#ffffff'); sh.addColorStop(.62, '#e6ecfa'); sh.addColorStop(1, '#9fb0da');
            g.fillStyle = sh; g.fillRect(x0, 80, x1 - x0, 520);
            for (i = x0 + 8; i < x1 - 4; i += 11) {
                g.strokeStyle = 'rgba(120,140,200,.38)'; g.lineWidth = 3; g.beginPath(); g.moveTo(i, 86); g.lineTo(i, 594); g.stroke();
                g.strokeStyle = 'rgba(255,255,255,.7)'; g.lineWidth = 1; g.beginPath(); g.moveTo(i + 2.5, 86); g.lineTo(i + 2.5, 594); g.stroke();
            }
            g.fillStyle = goldGrad(g, 0, 70, 0, 86); g.fillRect(x0 - 4, 70, x1 - x0 + 8, 14);
            g.fillStyle = goldGrad(g, 0, 586, 0, 600); g.fillRect(x0 - 4, 586, x1 - x0 + 8, 12);
            var cap = g.createLinearGradient(0, 0, 140, 0);
            cap.addColorStop(0, '#c3cfee'); cap.addColorStop(.4, '#ffffff'); cap.addColorStop(1, '#b3c1e6');
            g.fillStyle = cap; g.fillRect(2, 4, 136, 20); g.fillRect(14, 24, 112, 46);
            g.fillStyle = goldGrad(g, 0, 22, 0, 30); g.fillRect(6, 22, 128, 6);
            [[20, 46], [120, 46]].forEach(function (v) {   // حلزونات التاج
                g.fillStyle = cap; g.beginPath(); g.arc(v[0], v[1], 17, 0, Math.PI * 2); g.fill();
                g.strokeStyle = '#d2a346'; g.lineWidth = 2.5; g.beginPath();
                for (var a = 0; a < 11; a += .2) { var r = 15 - a * 1.25; g.lineTo(v[0] + Math.cos(a) * r, v[1] + Math.sin(a) * r); }
                g.stroke();
            });
            g.fillStyle = goldGrad(g, 50, 30, 90, 68);   // ورقة ذهبية بالنص
            g.beginPath(); g.moveTo(70, 32); g.quadraticCurveTo(92, 50, 70, 68); g.quadraticCurveTo(48, 50, 70, 32); g.fill();
            g.fillStyle = cap; g.fillRect(16, 598, 108, 16); g.fillRect(8, 614, 124, 22);
            g.fillStyle = 'rgba(110,130,190,.35)'; g.fillRect(8, 632, 124, 4);
        });
        // القوس الأمامي فوق (نصف قطع ناقص على تيجان الأعمدة)
        S.arch = skyMk(1280, 260, function (g) {
            g.save(); g.shadowColor = 'rgba(70,100,180,.45)'; g.shadowBlur = 24; g.shadowOffsetY = 8;
            var gr = g.createLinearGradient(0, 0, 0, 230);
            gr.addColorStop(0, '#c8d4f2'); gr.addColorStop(.5, '#ffffff'); gr.addColorStop(1, '#dfe6f8');
            g.fillStyle = gr; g.beginPath();
            g.ellipse(640, 240, 640, 250, 0, Math.PI, 0); g.lineTo(1225, 240); g.ellipse(640, 240, 585, 190, 0, 0, Math.PI, true); g.closePath(); g.fill();
            g.restore();
            g.strokeStyle = goldGrad(g, 0, 0, 1280, 0); g.lineWidth = 5;
            g.beginPath(); g.ellipse(640, 240, 612, 222, 0, Math.PI, 0); g.stroke();
            g.lineWidth = 2; g.strokeStyle = 'rgba(160,175,220,.8)';
            g.beginPath(); g.ellipse(640, 240, 588, 193, 0, Math.PI, 0); g.stroke();
            for (var k = 0; k < 2; k++) {   // زخرفة ذهبية بالزوايا
                var cx = k ? 1010 : 270;
                g.save(); g.translate(cx, 52); g.scale(k ? -1 : 1, 1);
                g.fillStyle = goldGrad(g, -60, -20, 60, 20);
                for (var j = 0; j < 5; j++) { g.beginPath(); g.ellipse(-50 + j * 24, 4 - Math.abs(j - 2) * 6, 16, 7, -.5 + j * .25, 0, Math.PI * 2); g.fill(); }
                g.restore();
            }
        });
        // الرواق الخلفي + الأرضية (ثابتين)
        S.hall = skyMk(1280, 720, function (g) {
            var fl = g.createLinearGradient(0, 560, 0, 720);
            fl.addColorStop(0, '#d7e1fb'); fl.addColorStop(1, '#f6f4ff');
            g.fillStyle = fl; g.fillRect(0, 560, 1280, 160);
            g.strokeStyle = 'rgba(140,158,210,.35)'; g.lineWidth = 1.5;
            [588, 618, 658, 708].forEach(function (y) { g.beginPath(); g.moveTo(0, y); g.lineTo(1280, y); g.stroke(); });
            for (var x = -1600; x <= 2880; x += 240) { g.beginPath(); g.moveTo(640 + (x - 640) * .16, 560); g.lineTo(x, 720); g.stroke(); }
            var beam = g.createLinearGradient(0, 300, 0, 345);
            beam.addColorStop(0, '#ffffff'); beam.addColorStop(1, '#c9d5f3');
            [250, 420, 860, 1030].forEach(function (cx) {   // أعمدة الرواق البعيدة
                var sg = g.createLinearGradient(cx - 22, 0, cx + 22, 0);
                sg.addColorStop(0, '#b6c5ea'); sg.addColorStop(.35, '#ffffff'); sg.addColorStop(1, '#aebde4');
                g.fillStyle = sg; g.fillRect(cx - 22, 340, 44, 225);
                g.fillStyle = 'rgba(255,255,255,.9)'; g.fillRect(cx - 30, 330, 60, 14); g.fillRect(cx - 28, 560, 56, 10);
                g.fillStyle = goldGrad(g, 0, 344, 0, 350); g.fillRect(cx - 24, 344, 48, 5);
            });
            g.fillStyle = beam; g.fillRect(140, 300, 1000, 32);
            g.fillStyle = goldGrad(g, 140, 0, 1140, 0); g.fillRect(140, 329, 1000, 4);
        });
        // المنصة الدائرية بإطار ذهبي
        S.podium = skyMk(600, 130, function (g) {
            var side = g.createLinearGradient(0, 40, 0, 120);
            side.addColorStop(0, '#ffffff'); side.addColorStop(1, '#c4cfee');
            g.fillStyle = side; g.beginPath(); g.ellipse(300, 82, 270, 42, 0, 0, Math.PI); g.lineTo(30, 52); g.ellipse(300, 52, 270, 42, 0, Math.PI, 0, true); g.closePath(); g.fill();
            g.fillStyle = '#f7f8ff'; g.beginPath(); g.ellipse(300, 52, 270, 42, 0, 0, Math.PI * 2); g.fill();
            g.strokeStyle = goldGrad(g, 30, 0, 570, 0); g.lineWidth = 6; g.beginPath(); g.ellipse(300, 52, 222, 32, 0, 0, Math.PI * 2); g.stroke();
            var glass = g.createRadialGradient(300, 46, 10, 300, 52, 215);
            glass.addColorStop(0, 'rgba(255,255,255,.95)'); glass.addColorStop(1, 'rgba(200,215,250,.8)');
            g.fillStyle = glass; g.beginPath(); g.ellipse(300, 52, 218, 30, 0, 0, Math.PI * 2); g.fill();
        });
        // باقات ورد (هايدرنجيا) زرقاء فيها ورد وردي
        S.flowers = [0, 1].map(function (v) {
            return skyMk(260, 200, function (g) {
                var i, R = function (k) { return hash(v * 913 + i * 7.31 + k * 51.7); };
                for (i = 0; i < 16; i++) {   // أوراق
                    g.fillStyle = 'rgba(' + pal[0] + ',' + (.55 + R(1) * .3) + ')';
                    g.save(); g.translate(30 + R(2) * 200, 90 + R(3) * 100); g.rotate(R(4) * 6.28); g.beginPath(); g.ellipse(0, 0, 22, 10, 0, 0, Math.PI * 2); g.fill(); g.restore();
                }
                for (i = 0; i < 150; i++) {   // زهيرات بأربع بتلات
                    var a = R(5) * 6.28, d = Math.sqrt(R(6)), x = 130 + Math.cos(a) * d * 110, y = 105 + Math.sin(a) * d * 85;
                    var col = R(7) < .14 ? '255,180,210' : pal[R(8) < .3 ? 0 : R(8) < .7 ? 1 : 2], s = 6 + R(9) * 5;
                    g.fillStyle = 'rgba(' + col + ',.95)';
                    for (var p = 0; p < 4; p++) { var pa = p * Math.PI / 2 + R(10); g.beginPath(); g.ellipse(x + Math.cos(pa) * s * .55, y + Math.sin(pa) * s * .55, s * .55, s * .4, pa, 0, Math.PI * 2); g.fill(); }
                    g.fillStyle = 'rgba(255,255,255,.85)'; g.beginPath(); g.arc(x, y, 1.6, 0, Math.PI * 2); g.fill();
                }
            });
        });
        S.petals = [pal[1], '255,175,205'].map(function (c) {
            return skyMk(40, 40, function (g) {
                g.translate(20, 20); g.fillStyle = 'rgb(' + c + ')'; g.shadowColor = 'rgba(255,255,255,.8)'; g.shadowBlur = 4;
                g.beginPath(); g.ellipse(0, 0, 11, 6.5, 0, 0, Math.PI * 2); g.fill();
            });
        });
        S.glint = skyMk(64, 64, function (g) {
            g.translate(32, 32); g.shadowColor = 'rgba(255,255,255,1)'; g.shadowBlur = 10; g.fillStyle = '#fff';
            g.beginPath(); for (var i = 0; i < 8; i++) { var r = i % 2 ? 4 : 20, a = i * Math.PI / 4; g.lineTo(Math.cos(a) * r, Math.sin(a) * r); } g.closePath(); g.fill();
        });
        return S;
    }
    // [x, y, scale, variant, grow time] — قوس الورد ورا الإطار، وباقات الزوايا قدام
    var SKY_ARCH_FLOWERS = (function () {
        var out = [];
        for (var i = 0; i <= 12; i++) {
            var a = Math.PI + i / 12 * Math.PI;
            out.push([640 + Math.cos(a) * 480, 590 + Math.sin(a) * 470, .62 - .14 * Math.sin(i / 12 * Math.PI), i % 2, .55 + (6 - Math.abs(i - 6)) * .055]);
        }
        return out;
    }());
    var SKY_FRONT_FLOWERS = [[70, 650, 1.25, 0, .5], [235, 700, .95, 1, .62], [1210, 650, 1.25, 1, .55], [1045, 700, .95, 0, .68]];
    var SKY_CLOUDS = [[260, 150, .9, 0], [760, 95, 1.15, 1.9], [1080, 230, .7, 3.4], [480, 270, .55, 4.6], [980, 420, .45, 2.4], [330, 450, .4, 5.3]];

    function buildCloud(o, color) {
        var pal = SKY_PAL[color] || SKY_PAL.sky;
        o.dim.style.background = SKY_BG;
        var dpr = Math.min(2, window.devicePixelRatio || 1);
        var mkG = function (cls) { var cv = o.root.querySelector(cls); cv.width = 1280 * dpr; cv.height = 720 * dpr; var g = cv.getContext('2d'); g.scale(dpr, dpr); return g; };
        var R = function (i, k) { return hash(i * 17.3 + k * 91.7); }, petals = [], dapples = [], glints = [], burst = [], i;
        for (i = 0; i < 34; i++) petals.push({ born: .4 + R(i, 1) * 2.6, x: R(i, 2) * 1280, sp: 50 + R(i, 3) * 60, ph: R(i, 4) * 6.28, k: R(i, 5) < .35 ? 1 : 0, sc: .55 + R(i, 6) * .5, spin: 1.5 + R(i, 7) * 2 });
        for (i = 0; i < 26; i++) dapples.push({ x: R(i, 8) * 1280, y: 600 + R(i, 9) * 115, w: 18 + R(i, 10) * 40, ph: R(i, 11) * 6.28 });
        for (i = 0; i < 18; i++) glints.push({ x: 120 + R(i, 12) * 1040, y: 40 + R(i, 13) * 420, ph: R(i, 14) * 6.28, sp: 2 + R(i, 15) * 2.2, sc: .3 + R(i, 16) * .4 });
        for (i = 0; i < 14; i++) burst.push({ a: Math.PI + (i + .5) / 14 * Math.PI + (R(i, 17) - .5) * .3, d: 200 + R(i, 18) * 140, k: i % 3 ? 0 : 1, sc: .7 + R(i, 19) * .5 });
        o.sky = { b: mkG('.agp-ent-skyb'), f: mkG('.agp-ent-skyf'), S: skySprites(pal), petals: petals, dapples: dapples, glints: glints, burst: burst };
    }
    function drawCloud(o, t) {
        var K = o.sky, S = K.S, b = K.b, f = K.f, i, p, a, d, w, h;
        b.clearRect(0, 0, 1280, 720); f.clearRect(0, 0, 1280, 720);
        // ---- خلف الإطار: غيوم، أشعة، رواق وأرضية، قوس ورد، منصة، عمود ضوء
        for (i = 0; i < SKY_CLOUDS.length; i++) {
            p = SKY_CLOUDS[i]; w = 460 * p[2]; h = 260 * p[2];
            b.globalAlpha = seg(t, .05 + i * .05, .7 + i * .05) * .95;
            b.drawImage(S.cloud, p[0] + 14 * t + 8 * Math.sin(t * .8 + p[3]) - w / 2, p[1] + 4 * Math.sin(t * 1.1 + p[3]) - h / 2, w, h);
        }
        b.save(); b.globalCompositeOperation = 'lighter'; b.globalAlpha = .1 * seg(t, .2, 1);
        for (i = 0; i < 5; i++) {
            var ra = -.55 + i * .27 + .05 * Math.sin(t * .7 + i);
            b.fillStyle = '#fff'; b.beginPath(); b.moveTo(640, -60);
            b.lineTo(640 + Math.sin(ra - .06) * 900, -60 + Math.cos(ra - .06) * 900); b.lineTo(640 + Math.sin(ra + .06) * 900, -60 + Math.cos(ra + .06) * 900); b.fill();
        }
        b.restore();
        var hk = cubicOut(seg(t, .15, .85));
        b.globalAlpha = hk; b.drawImage(S.hall, 0, (1 - hk) * 30, 1280, 720);
        b.save(); b.globalCompositeOperation = 'lighter';   // بقع ضوء على الأرض
        for (i = 0; i < K.dapples.length; i++) {
            p = K.dapples[i]; b.globalAlpha = hk * (.22 + .12 * Math.sin(t * 1.6 + p.ph));
            b.fillStyle = '#fff'; b.beginPath(); b.ellipse(p.x + 6 * Math.sin(t + p.ph), p.y, p.w, p.w * .28, 0, 0, Math.PI * 2); b.fill();
        }
        b.restore();
        for (i = 0; i < SKY_ARCH_FLOWERS.length; i++) {
            p = SKY_ARCH_FLOWERS[i]; var gk = cubicOut(seg(t, p[4], p[4] + .55)); if (gk <= 0) continue;
            w = 260 * p[2] * gk; h = 200 * p[2] * gk;
            b.globalAlpha = Math.min(1, gk * 1.5); b.drawImage(S.flowers[p[3]], p[0] - w / 2, p[1] - h / 2, w, h);
        }
        var pk = cubicOut(seg(t, .35, 1.0));
        b.globalAlpha = pk; b.drawImage(S.podium, 340, 588 + (1 - pk) * 60, 600, 130);
        var beam = bump(t, 1.05, .32) * .85 + .18 * smooth(1.2, 1.8, t) * (1 - smooth(3, 3.6, t));
        if (beam > .01) {
            var bg = b.createLinearGradient(0, 640, 0, 60);
            bg.addColorStop(0, 'rgba(255,255,255,' + beam + ')'); bg.addColorStop(1, 'rgba(255,255,255,0)');
            b.globalAlpha = 1; b.fillStyle = bg; b.beginPath(); b.moveTo(420, 640); b.lineTo(860, 640); b.lineTo(760, 60); b.lineTo(520, 60); b.fill();
        }
        // ---- قدام الإطار: أعمدة، قوس، باقات الزوايا، بتلات، لمعات
        var ck = cubicOut(seg(t, .1, .95)), ak = cubicOut(seg(t, .25, 1.05)), out = easeInOut(seg(t, 3.2, 3.95));
        f.globalAlpha = 1;
        f.drawImage(S.arch, 0, -240 * (1 - ak) - 200 * out - 4, 1280, 260);
        f.drawImage(S.column, -30 - 260 * (1 - ck) - 220 * out, 100, 140, 640);
        f.drawImage(S.column, 1170 + 260 * (1 - ck) + 220 * out, 100, 140, 640);
        for (i = 0; i < SKY_FRONT_FLOWERS.length; i++) {
            p = SKY_FRONT_FLOWERS[i]; var fk = cubicOut(seg(t, p[4], p[4] + .6)) * (1 - out); if (fk <= 0) continue;
            w = 260 * p[2] * fk; h = 200 * p[2] * fk;
            f.save(); f.translate(p[0], p[1] + 10 * out); f.rotate(.03 * Math.sin(t * 1.4 + i)); f.drawImage(S.flowers[p[3]], -w / 2, -h * .65, w, h); f.restore();
        }
        var bt = t - 1.15;   // دفعة بتلات لما يطلع الإطار
        if (bt > 0 && bt < 1.4) {
            var bk = cubicOut(clamp(bt / 1.2)), ba = smooth(0, .1, bt) * (1 - smooth(.7, 1.4, bt));
            for (i = 0; i < K.burst.length; i++) {
                p = K.burst[i]; d = 40 * p.sc;
                f.save(); f.globalAlpha = ba; f.translate(640 + Math.cos(p.a) * p.d * bk, 300 + Math.sin(p.a) * p.d * bk * .7 + 60 * bt * bt);
                f.rotate(bt * 4 + i); f.scale(1, Math.cos(bt * 5 + i)); f.drawImage(S.petals[p.k], -d / 2, -d / 2, d, d); f.restore();
            }
        }
        var all = 1 - smooth(3.4, 3.95, t);
        for (i = 0; i < K.petals.length; i++) {
            p = K.petals[i]; var age = t - p.born; if (age < 0) continue;
            var py = -30 + p.sp * age; if (py > 740) continue;
            a = smooth(0, .3, age) * all; if (a <= 0) continue;
            d = 34 * p.sc;
            f.save(); f.globalAlpha = a; f.translate(p.x + 40 * Math.sin(p.ph + age * 1.3), py); f.rotate(p.ph + age * p.spin);
            f.scale(1, .35 + .65 * Math.abs(Math.cos(age * p.spin + p.ph))); f.drawImage(S.petals[p.k], -d / 2, -d / 2, d, d); f.restore();
        }
        f.save(); f.globalCompositeOperation = 'lighter';
        for (i = 0; i < K.glints.length; i++) {
            p = K.glints[i]; a = Math.pow(Math.max(0, Math.sin(t * p.sp + p.ph)), 4) * smooth(.8, 1.4, t) * all; if (a <= .02) continue;
            d = 64 * p.sc; f.globalAlpha = a; f.drawImage(S.glint, p.x - d / 2, p.y - d / 2, d, d);
        }
        f.restore();
        f.globalAlpha = 1; b.globalAlpha = 1;
        o.skyB.style.opacity = o.skyF.style.opacity = 1 - smooth(3.5, 3.97, t);
    }

    // ---------------------------------------------------------------- per-model motion of card + title
    function title(o, t, tIn, tOut, rise) {
        var a = cubicOut(seg(t, tIn, tIn + .7)), out = seg(t, tOut, tOut + .35);
        o.title.style.opacity = a * (1 - out);
        o.title.style.transform = 'translateY(' + ((1 - a) * rise - out * 8) + 'px)';
        o.name.style.letterSpacing = ((1 - a) * 10) + 'px';
        o.tag.style.opacity = seg(t, tIn + .15, tIn + .6);
        o.msg.style.opacity = seg(t, tIn + .35, tIn + .8);
    }
    function card(o, x, y, sc, filter, op) { o.card.style.transform = 'translate(' + x + 'px,' + y + 'px) scale(' + sc + ')'; o.card.style.filter = filter; o.card.style.opacity = op; }
    function shake(o, t, amp) { o.world.style.transform = amp > .3 ? 'translate(' + ((hash(t * 997) - .5) * amp * 2) + 'px,' + ((hash(t * 991 + 7) - .5) * amp * 2) + 'px)' : 'none'; }
    function flash(o, op, rgb) { o.flash.style.opacity = op; o.flash.style.background = 'radial-gradient(circle at 50% 42%, rgba(255,255,255,1), rgba(' + rgb + ',.5) 35%, transparent 70%)'; }

    var RUN = {
        nitro: function (o, t) {
            o.dim.style.opacity = seg(t, 0, .3) * (1 - seg(t, 3.55, 4));
            var X = function (s) { return s < .4 ? 1500 : s < .87 ? 1500 * (1 - expoOut(seg(s, .4, .87))) : s < 3.0 ? 0 : -1700 * expoIn(seg(s, 3.0, 3.45)); };
            var v = (X(t + 1 / 120) - X(t - 1 / 120)) * 60, imp = bump(t, .9, .12);
            card(o, X(t), t > 1.2 && t < 3 ? Math.sin((t - 1.2) * 2.6) * 3 : 0, 1 + .06 * imp,
                 'blur(' + clamp(Math.abs(v) / 2600, 0, 5) + 'px) brightness(' + (1 + .5 * imp) + ')', t < .4 || t > 3.45 ? 0 : 1);
            o.card.style.transform += ' skewX(' + clamp(-v / 1100, -14, 14) + 'deg)';
            shake(o, t, Math.max(bump(t, .88, .08) * 12, bump(t, .42, .06) * 5, bump(t, 3.02, .07) * 8));
            flash(o, Math.max(.8 * bump(t, .88, .05), .45 * bump(t, .4, .05)), o.glow);
            title(o, t, 1.05, 2.95, 18);
        },
        royal: function (o, t) {
            o.dim.style.opacity = seg(t, 0, .45) * (1 - seg(t, 3.55, 4));
            var ci = cubicOut(seg(t, .7, 1.5)), co = seg(t, 3.15, 3.55);
            card(o, 0, (1 - ci) * 30 - co * 6 + (t > 1.5 && t < 3.15 ? Math.sin((t - 1.5) * 2) * 2 : 0), .97 + .03 * ci,
                 'blur(' + ((1 - ci) * 8 + co * 6) + 'px) brightness(' + (1 + .35 * bump(t, 1.2, .3)) + ') drop-shadow(0 0 22px rgba(' + o.glow + ',.35))', ci * (1 - co));
            shake(o, t, 0);
            flash(o, .25 * bump(t, 1.05, .25), o.glow);
            title(o, t, 1.5, 3.05, 14);
        },
        princess: function (o, t) {
            o.dim.style.opacity = seg(t, 0, .45) * (1 - seg(t, 3.55, 4));
            var ci = cubicOut(seg(t, .65, 1.35)), co = seg(t, 3.1, 3.5);
            card(o, 0, t > 1.35 && t < 3.1 ? Math.sin((t - 1.35) * 2.2) * 3 : 0, (.9 + .1 * ci) * (1 + .04 * co),
                 'blur(' + ((1 - ci) * 12 + co * 10) + 'px) brightness(' + (1 + .3 * bump(t, 1.05, .3)) + ') drop-shadow(0 0 24px rgba(' + o.glow + ',.45))', ci * (1 - co));
            shake(o, t, 0);
            flash(o, .3 * bump(t, .95, .25), o.glow);
            title(o, t, 1.35, 3.0, 14);
            if (o.bfs) drawButterflies(o.bfs, o.trail, t);
        },
        storm: function (o, t) {
            o.dim.style.opacity = seg(t, 0, .25) * (1 - seg(t, 3.6, 4));
            var ap = seg(t, .4, .55), ex = seg(t, 3.2, 3.32);
            var flick = t > .4 && t < .62 ? (hash(Math.floor(t * 30)) > .3 ? 1 : .25) : 1;
            card(o, 0, t > .7 && t < 3.2 ? Math.sin((t - .7) * 2.4) * 2 : 0, 1.04 - .04 * cubicOut(ap),
                 'brightness(' + (1 + 1.1 * bump(t, .42, .07) + .5 * bump(t, 2.0, .06) + 1.2 * bump(t, 3.2, .05)) + ')', t < .4 ? 0 : flick * (1 - ex));
            shake(o, t, Math.max(bump(t, .42, .07) * 14, bump(t, 2.0, .06) * 5, bump(t, 3.2, .06) * 11));
            flash(o, Math.max(.95 * bump(t, .41, .035), .5 * bump(t, .48, .03), .45 * bump(t, 2.0, .04), .9 * bump(t, 3.2, .035)), o.glow);
            title(o, t, 1.0, 3.0, 12);
        },
        notes: function (o, t) {
            o.dim.style.opacity = seg(t, 0, .35) * (1 - seg(t, 3.55, 4));
            drawNotes(o, t);
            // الإطار يركب الموجة من خارج اليسار، يميل مع اتجاهها، ويستقر بمكانه بنعومة
            var T0 = .4, T1 = 2.0, u = seg(t, T0, T1), e = easeInOut(u);
            var fx = -.22 + .72 * e, w = smooth(.55, 1, e);
            var cy = .4 + (notesWaveY(fx, t) - .4) * .7 * (1 - w);
            var ang = Math.atan(notesSlope(fx, t) * 720 / 1280) * (1 - w) * .55;
            var sc = .5 + .5 * cubicOut(u), st = t - T1;
            if (st > 0) sc *= 1 + .028 * Math.exp(-st * 5) * Math.sin(st * 11);
            var co = seg(t, 3.1, 3.5);
            card(o, fx * 1280 - 640, cy * 720 - 288, sc * (1 - .06 * co),
                 'brightness(' + (1 + .3 * bump(t, 2.05, .2)) + ') drop-shadow(0 0 22px rgba(' + o.glow + ',' + (.45 * smooth(1.6, 2.2, t)) + '))',
                 seg(t, T0, T0 + .35) * (1 - co));
            o.card.style.transform += ' rotate(' + ang + 'rad)';
            shake(o, t, 0);
            flash(o, .22 * bump(t, 2.05, .2), o.glow);
            title(o, t, 2.0, 3.05, 14);
        },
        cloud: function (o, t) {
            o.dim.style.opacity = seg(t, 0, .45) * (1 - seg(t, 3.55, 4));
            drawCloud(o, t);
            // الإطار يطلع من المنصة مع عمود الضوء، ينط نطّة ناعمة، ويتمايل كأنه طاير
            var u = seg(t, .85, 1.45), bk = 1 + 2.2 * Math.pow(u - 1, 3) + 1.2 * Math.pow(u - 1, 2);
            var st = t - 1.45, sq = st > 0 ? .06 * Math.exp(-st * 5.5) * Math.sin(st * 14) : 0;
            var co = seg(t, 3.1, 3.5), fl = t > 1.45 ? Math.sin((t - 1.45) * 2.4) * 5 * (1 - co) : 0, sc = .55 + .45 * cubicOut(u);
            o.card.style.transform = 'translate(0px,' + ((1 - bk) * 300 + fl - co * 40) + 'px) scale(' + (sc * (1 + sq)) + ',' + (sc * (1 - sq)) + ')';
            o.card.style.filter = 'brightness(' + (1 + .35 * bump(t, 1.2, .25)) + ') drop-shadow(0 0 24px rgba(255,255,255,' + (.7 * smooth(1.0, 1.6, t)) + ')) drop-shadow(0 8px 22px rgba(30,60,150,.45))';
            o.card.style.opacity = seg(t, .85, 1.1) * (1 - co);
            shake(o, t, 0);
            flash(o, .25 * bump(t, 1.2, .22), '255,255,255');
            title(o, t, 1.65, 3.05, 22);
            if (o.bfs) drawButterflies(o.bfs, o.trail, t);
        }
    };

    // ---------------------------------------------------------------- building + playing one entrance
    function cardHtml(player) {
        if (AGP.playerCard && typeof AGP.playerCard.renderHtml === 'function') {
            try {
                var html = AGP.playerCard.renderHtml({ id: player.id, name: player.name, avatarUrl: player.avatarUrl, frame: player.frame }, { showFrame: true, basePath: ROOT });
                if (html) return html;
            } catch (e) { /* fall back to the simple card */ }
        }
        var av = player.avatarUrl ? '<img src="' + esc(player.avatarUrl) + '" alt="" referrerpolicy="no-referrer">' : '<i></i>';
        return '<div class="agp-ent-basic">' + av + '<b>' + esc(player.name || '') + '</b></div>';
    }

    function build(player, key, color) {
        injectStyles();
        var M = MODELS[key], glow = GLOW[color] || '255,255,255';
        var root = document.createElement('div');
        root.className = 'agp-ent agp-ent-' + key + ' agp-ent-c-' + color;
        root.innerHTML =
            '<div class="agp-ent-dim" style="background:' + M.dim + '"></div>' +
            '<div class="agp-ent-stage"><div class="agp-ent-world">' +
            '<div class="agp-ent-back"></div>' +
            (M.notes ? '<canvas class="agp-ent-notecv"></canvas>' : '') +
            (M.cloud ? '<canvas class="agp-ent-skyb"></canvas>' : '') +
            '<div class="agp-ent-card"><div class="agp-ent-card-in">' + cardHtml(player) + '</div></div>' +
            '<div class="agp-ent-title"><div class="agp-ent-tag">' + esc(M.tag) + '</div>' +
            '<div class="agp-ent-name" style="text-shadow:0 0 24px rgba(' + glow + ',.75),0 4px 12px rgba(0,0,0,.8)">' + esc(player.name || '') + '</div>' +
            '<div class="agp-ent-msg">' + esc((player.entrance && player.entrance.entranceText) || '') + '</div></div>' +
            '<div class="agp-ent-front"></div>' +
            (M.cloud ? '<canvas class="agp-ent-skyf"></canvas>' : '') +
            (M.butterflies ? '<canvas class="agp-ent-trail" width="1280" height="720"></canvas><div class="agp-ent-bfs"></div>' : '') +
            '<div class="agp-ent-flash"></div></div></div>';
        var q = function (c) { return root.querySelector('.agp-ent-' + c); };
        var o = { root: root, key: key, glow: glow, dim: q('dim'), stage: q('stage'), world: q('world'), card: q('card'), title: q('title'), tag: q('tag'), name: q('name'), msg: q('msg'), flash: q('flash'), vids: [] };
        M.layers.forEach(function (L) {
            var v = document.createElement('video');
            v.className = 'agp-ent-fx'; v.muted = true; v.playsInline = true; v.preload = 'auto';
            v.setAttribute('muted', ''); v.setAttribute('playsinline', '');
            v.innerHTML = '<source src="' + ASSETS + key + '/' + L.n + '.mp4" type="video/mp4"><source src="' + ASSETS + key + '/' + L.n + '.webm" type="video/webm">';
            v.style.filter = layerFilter(key, L, color);
            q(L.z).appendChild(v);
            o.vids.push({ L: L, v: v, started: false });
        });
        if (M.butterflies) {
            var shift = (COLORS[key][color] || 328) - 328;
            o.bfs = buildButterflies(q('bfs'), shift);
            o.trail = q('trail').getContext('2d');
            if (shift) q('trail').style.filter = 'hue-rotate(' + shift + 'deg)';
        }
        if (M.notes) buildNotes(o);
        if (M.cloud) { buildCloud(o, color); o.skyB = q('skyb'); o.skyF = q('skyf'); }
        if (M.sound) { o.audio = new Audio(ASSETS + key + '/' + M.sound); o.audio.preload = 'auto'; }
        return o;
    }

    function fit(o) {
        var s = Math.min(window.innerWidth / 1280, window.innerHeight / 720);
        o.stage.style.transform = 'scale(' + s + ')';
    }

    function whenReady(o, cb) {
        var left = o.vids.length, done = false;
        var go = function () { if (!done) { done = true; cb(); } };
        if (!left) return go();
        o.vids.forEach(function (x) {
            var ok = function () { if (--left <= 0) go(); };
            if (x.v.readyState >= 3) ok(); else { x.v.addEventListener('canplaythrough', ok, { once: true }); x.v.addEventListener('error', ok, { once: true }); }
        });
        setTimeout(go, 3000);   // slow connection: start anyway, late clips just join in
    }

    function run(player, done) {
        var e = player.entrance || {}, key = e.templateKey;
        var color = COLORS[key] && Object.prototype.hasOwnProperty.call(COLORS[key], e.color) ? e.color : Object.keys(COLORS[key])[0];
        var o = build(player, key, color);
        document.body.appendChild(o.root);
        fit(o);
        // long names shrink to fit the stage instead of being cut
        var nw = o.name.scrollWidth;
        if (nw > 1100) o.name.style.fontSize = Math.max(34, parseFloat(getComputedStyle(o.name).fontSize) * 1100 / nw) + 'px';
        var onResize = function () { fit(o); };
        window.addEventListener('resize', onResize);
        whenReady(o, function () {
            var t0 = performance.now();
            if (o.audio) { try { var p = o.audio.play(); if (p && p.catch) p.catch(function () {}); } catch (err) { /* autoplay blocked */ } }
            (function frame() {
                var t = (performance.now() - t0) / 1000;
                o.vids.forEach(function (x) {
                    var L = x.L, on = t >= L.t0 && t <= L.t1;
                    if (on && !x.started) { x.started = true; try { x.v.currentTime = 0; var pp = x.v.play(); if (pp && pp.catch) pp.catch(function () {}); } catch (err) { /* ignore */ } }
                    var a = on ? Math.min(seg(t, L.t0, L.t0 + L.fi), 1 - seg(t, L.t1 - L.fo, L.t1)) * L.op : 0;
                    x.v.style.opacity = a;
                    if (L.s) x.v.style.transform = 'scale(' + L.s(t - L.t0) + ')';
                    if (t > L.t1 && !x.v.paused) x.v.pause();
                });
                RUN[key](o, t);
                if (t < DURATION) return requestAnimationFrame(frame);
                window.removeEventListener('resize', onResize);
                o.vids.forEach(function (x) { x.v.pause(); x.v.removeAttribute('src'); x.v.innerHTML = ''; });
                if (o.root.parentNode) o.root.parentNode.removeChild(o.root);
                done();
            }());
        });
    }

    // ---------------------------------------------------------------- queue + triggers
    // متى تتكرر: الدخولية تطلع مرة لكل «دخول» حقيقي، مو مع كل تعليق:
    //  - أول مرة يظهر اللاعب، أو لو غيّر دخوليته/لونها/نصها (توقيع مختلف).
    //  - لو انطرد/طلع ورجع: اسمه ما كان باللوبي قبل التعليق وصار موجود بعده.
    //  - ألعاب الشِل: كل player:joined حقيقي.
    // ودردشة لاعب موجود باللوبي ما تكررها.
    var _queue = [], _busy = false, _seen = {};
    var SEEN_KEY = 'agp-entrance-seen';
    var SAME_JOIN_GUARD_MS = 3000;   // نفس الحدث يوصل مرتين (تعليق + انضمام) — ما تنعرض مرتين
    function signature(p) { var e = p.entrance || {}; return [e.templateKey, e.color || '', e.entranceText || ''].join('|'); }
    function readSeen() { try { return JSON.parse(sessionStorage.getItem(SEEN_KEY) || '{}') || {}; } catch (e) { return {}; } }
    function lastSeen(id) { return _seen[id] || readSeen()[id] || null; }
    function markSeen(id, sig) {
        _seen[id] = { t: Date.now(), sig: sig };
        try { var m = readSeen(); m[id] = _seen[id]; sessionStorage.setItem(SEEN_KEY, JSON.stringify(m)); } catch (e) { /* storage blocked */ }
    }
    function valid(player) { var k = player && player.entrance && player.entrance.templateKey; return Boolean(k && MODELS[k]); }
    function next() {
        if (_busy || !_queue.length) return;
        _busy = true;
        run(_queue.shift(), function () { _busy = false; setTimeout(next, 350); });
    }
    function enqueue(player) {
        markSeen(player.id, signature(player));
        if (_queue.length >= 6) return false;   // a flood of joins: skip the rest rather than block the lobby for minutes
        _queue.push(player); next();
        return true;
    }
    /** Plays unless this exact entrance already played for this player and nothing changed. */
    function play(player, opts) {
        if (!valid(player) || !player.id) return false;
        var last = lastSeen(player.id);
        if (last && typeof last === 'object' && Date.now() - last.t < SAME_JOIN_GUARD_MS) return false;
        if (!(opts && opts.rejoin) && last && (typeof last !== 'object' || last.sig === signature(player)) && Date.now() - (last.t || last) < REPLAY_GAP_MS) return false;
        return enqueue(player);
    }
    // Is this player's name currently shown on the lobby page (outside our own overlay)?
    function nameShown(name) {
        name = String(name || '').trim();
        if (name.length < 2 || !document.body) return false;
        var w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, {
            acceptNode: function (n) {
                var el = n.parentElement;
                if (!el || el.closest('.agp-ent, script, style, template')) return NodeFilter.FILTER_REJECT;
                return NodeFilter.FILTER_ACCEPT;
            }
        });
        for (var n = w.nextNode(); n; n = w.nextNode()) if (n.nodeValue.indexOf(name) >= 0) return true;
        return false;
    }

    // Shared-shell games: a player actually joined — every real join plays.
    AGP.events.on('player:joined', function (payload) { if (payload && payload.player) play(payload.player, { rejoin: true }); });
    // Lobby pages (games/<id>/lobby.html): first time the owner shows up, after a change, or when they (re)join the lobby.
    var ON_LOBBY = /\/lobby(\.html)?\/?$/i.test(location.pathname) || document.documentElement.hasAttribute('data-agp-entrance-on-comment');
    AGP.events.on('stream:commentReceived', function (payload) {
        if (!ON_LOBBY || !payload || !valid(payload)) return;
        if (play(payload)) return;
        // already seen with the same entrance: play again only if this comment (re)joined them to the lobby
        var before = nameShown(payload.name);
        if (before) return;
        setTimeout(function () { if (nameShown(payload.name)) play(payload, { rejoin: true }); }, 700);
    });

    AGP.entrance = {
        play: play,
        /** Plays right away for previews (profile page): no once-per-player rule. */
        preview: function (player) { if (!valid(player)) return false; _queue.push(player); next(); return true; },
        models: function () { return Object.keys(MODELS).map(function (k) { return { key: k, colors: Object.keys(COLORS[k]) }; }); }
    };
    // Kept for js/agp-game-shell.js (the old small badges are gone; the full-screen entrance replaces them).
    AGP.playerEntrance = { syncSettled: function () {} };

    AGP.log('AGP Entrance loaded (6 entrances: nitro/royal/princess/storm/notes/cloud).');

}(window.AymanGamesPlatform));
