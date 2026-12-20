/**
 * AGP ENTRANCE — دخولية اللاعب: مشهد 4 ثواني فوق الشاشة كلها لما يدخل لاعب
 * عنده دخولية مفعّلة (backend/collectibles: user_entrances + user_owned_entrances).
 *
 * 5 نماذج: 4 بمؤثرات حقيقية مصوّرة (assets/entrances/<key>/، مصادرها
 * بـCREDITS.md) تنحط فوق اللوبي بـmix-blend-mode: screen:
 *   nitro    — نيترو: جزيئات زرقاء، لهب ينفجر، كرة نار، جمر. بصوت (مخفّف).
 *   royal    — ملكي: عمود ضوء ذهبي، غبار ولمعات ذهبية. بدون صوت.
 *   princess — الأميرة: أضواء ولمعات وردية، دخان ناعم، فراشات مضيئة تطير. بدون صوت.
 *   storm    — العاصفة: غيوم وصواعق حقيقية، الاسم يطلع مع الصاعقة. بصوت (مخفّف).
 *   notes    — النوتات: موجة نوتات موسيقية مضيئة (مرسومة بالكود على canvas، بدون
 *              ملفات فيديو) مع خطوط المدرج، والاسم يركب الموجة ويستقر بالنص. بدون صوت.
 * المشهد يعرض اسم اللاعب كبير بدل إطاره (nameHtml): اللاعب يختار من بروفايله نصه وخطه وطريقة
 * كتابته وظهوره وحجمه، وصورته (تطلع أو لا، ومكانها) ومكان الاسم (entrance.nameStyle — شوف
 * «اسم اللاعب» تحت). وتحته نص الدخولية اللي يكتبه من بروفايله، وبلونه اللي اختاره
 * (entrance.color: من ألوان النموذج الجاهزة، أو أي لون حر #rrggbb — resolveColor).
 *
 * متى تشتغل:
 *  - ألعاب الشِل المشترك (agp-game-shell): مع حدث player:joined.
 *  - صفحات اللوبي (games/<id>/lobby.html): بس لما يكتب اللاعب كلمة الدخول وينضاف
 *    للوبي (اسمه يطلع باللوبي بعد تعليقه) — الدردشة العادية ما تشغّلها.
 *  مرة وحدة لكل لاعب (ما تتكرر لو انفتحت الصفحة من جديد خلال 20 دقيقة)،
 *  وأكثر من دخولية بنفس الوقت تنعرض ورا بعض.
 *
 * AGP.entrance.play(player) / AGP.entrance.preview(player) لأي صفحة ثانية
 * (البروفايل يستخدم preview). player = {id, name, avatarUrl, entrance:{templateKey, entranceText, color, volume, nameStyle}}.
 * AGP.entrance.renderPreview(el, player) معاينة ثابتة، وnameOptions() خيارات تخصيص الاسم.
 *
 * Requires js/agp-core.js + js/agp-events.js.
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
        silk:     { pearl: 'pearl', blush: 338, lilac: 272, sky: 200 },
        crystal:  { ice: 'silver', sky: 200, lilac: 272, blush: 338 },
        stardust: { ice: 'silver', sky: 200, blush: 338, lilac: 272, mint: 160 },
        velvet:   { midnight: 220, lilac: 272, blush: 338, ice: 'silver' }
    };
    var GLOW = {
        blue: '110,180,255', red: '255,95,95', green: '90,230,150', purple: '185,125,255', gold: '255,205,110', silver: '220,228,240',
        rose: '255,170,150', pink: '255,140,205', sky: '130,200,255', white: '200,215,255',
        pearl: '255,232,240', blush: '255,170,205', lilac: '205,175,255', ice: '215,235,255', mint: '150,240,210', midnight: '150,185,255'
    };
    var MODELS = {
        nitro: {
            tag: 'دخول نيترو', sound: 'sound.mp3', gain: .5, dim: 'radial-gradient(ellipse at 50% 45%, rgba(2,8,22,.55), rgba(0,2,8,.95) 72%)',
            layers: [
                { n: 'particles', z: 'back', t0: 0, t1: 1.05, fi: .25, fo: .3, op: .95, hue: 210, s: function (t) { return 1.1 + .35 * t; } },
                { n: 'flame', lite: 1, z: 'front', t0: .36, t1: 1.15, fi: .06, fo: .35, op: .9, hue: 30, sat: 1.25, s: function () { return 1.25; } },
                { n: 'blast', z: 'back', t0: .8, t1: 1.9, fi: .05, fo: .7, op: .6, hue: 30, sat: 1.25, s: function () { return 1.25; } },
                { n: 'embers', lite: 1, z: 'back', t0: 1.0, t1: 3.7, fi: .5, fo: .4, op: .6, hue: 18, sat: 1.25 },
                { n: 'smoke', z: 'back', t0: 1.0, t1: 3.7, fi: .6, fo: .4, op: .12, hue: null },
                { n: 'flame2', lite: 1, z: 'front', t0: 2.92, t1: 3.75, fi: .08, fo: .4, op: .85, hue: 30, sat: 1.25, s: function () { return 1.2; } }
            ]
        },
        royal: {
            tag: 'دخول ملكي', dim: 'radial-gradient(ellipse at 50% 45%, rgba(20,12,2,.5), rgba(4,2,0,.95) 72%)',
            layers: [
                { n: 'beam', lite: 1, z: 'back', t0: .05, t1: 3.85, fi: .7, fo: .45, op: .8, hue: 45, s: function (t) { return 1.05 + .03 * t; } },
                { n: 'glitter', z: 'back', t0: .9, t1: 3.85, fi: .6, fo: .45, op: .45, hue: 40, sat: .8 },
                { n: 'flare', z: 'front', t0: .45, t1: 2.3, fi: .2, fo: .6, op: .9, hue: 120, sat: 1.6, br: 1.4 },
                { n: 'rain', z: 'back', t0: 1.0, t1: 3.85, fi: .6, fo: .45, op: .28, hue: 45 },
                { n: 'sparkles', lite: 1, z: 'front', t0: 1.3, t1: 3.85, fi: .5, fo: .4, op: .7, hue: 30, sat: .8, br: 1.2 }
            ]
        },
        princess: {
            tag: 'دخول الأميرة', butterflies: true, dim: 'radial-gradient(ellipse at 50% 45%, rgba(26,6,20,.5), rgba(8,2,6,.95) 72%)',
            layers: [
                { n: 'bokeh', lite: 1, z: 'back', t0: .05, t1: 3.85, fi: .7, fo: .45, op: .9, hue: 325, s: function (t) { return 1.05 + .04 * t; } },
                { n: 'smoke', z: 'back', t0: .3, t1: 3.8, fi: .8, fo: .5, op: .35, hue: null, tint: true },
                { n: 'light', z: 'front', t0: .45, t1: 1.6, fi: .25, fo: .5, op: .55, hue: null, tint: true },
                { n: 'sparkles', lite: 1, z: 'front', t0: .9, t1: 3.85, fi: .5, fo: .45, op: .85, hue: 25, br: 1.25 }
            ]
        },
        storm: {
            tag: 'دخول العاصفة', sound: 'sound.mp3', gain: .35, dim: 'radial-gradient(ellipse at 50% 40%, rgba(6,8,14,.65), rgba(0,0,3,.97) 72%)',
            layers: [
                { n: 'clouds', z: 'back', t0: 0, t1: 3.9, fi: .4, fo: .4, op: .45, hue: null, tint: true, base: 'brightness(.8) contrast(1.2)', s: function (t) { return 1.1 + .03 * t; } },
                { n: 'strike1', lite: 1, z: 'back', t0: 0, t1: 1.5, fi: .05, fo: .4, op: 1, hue: null, tint: true, base: 'saturate(.6) brightness(1.1)' },
                { n: 'strike2', lite: 1, z: 'back', t0: 1.2, t1: 2.7, fi: .2, fo: .4, op: .95, hue: null, tint: true, base: 'saturate(.6)' },
                { n: 'strike1', lite: 1, z: 'back', t0: 2.8, t1: 3.95, fi: .05, fo: .3, op: 1, hue: null, tint: true, base: 'saturate(.6) brightness(1.1)' },
                { n: 'smoke', z: 'front', t0: .5, t1: 3.85, fi: .5, fo: .4, op: .35, hue: null, tint: true }
            ]
        },
        // ---- الدخوليات الفخمة الهادئة: مقاطع حقيقية من الدخوليات الثانية (dir) + لمسات مرسومة بالكود
        // على لوحتين بنص الدقة (cv: ورا الاسم وقدّامه)، بدون صوت. FX[key] يرسمها.
        silk: {   // الحرير: دخان أبيض ناعم وأشرطة حرير تنساب ببطء، والاسم يطلع من وسطها
            tag: 'دخول الحرير', cv: true, reveal: 1.05, dim: 'radial-gradient(ellipse at 50% 45%, rgba(18,10,20,.75), rgba(3,2,5,.97) 72%)',
            layers: [
                { n: 'smoke', dir: 'princess', lite: 1, z: 'back', t0: 0, t1: 3.95, fi: .9, fo: .5, op: .26, hue: null, tint: true, tintSat: 1.4, s: function (t) { return 1.3 + .05 * t; } },
                { n: 'light', dir: 'princess', z: 'back', t0: .3, t1: 3.9, fi: .9, fo: .5, op: .22, hue: null, tint: true, tintSat: 1.6 },
                { n: 'sparkles', dir: 'princess', z: 'front', t0: 1.2, t1: 3.85, fi: .7, fo: .45, op: .35, hue: 328, base: 'saturate(.6)' }
            ]
        },
        crystal: {   // الكريستال: غبار ألماس، تسربات ضوء بألوان الطيف، ولمعات ألماس على الاسم
            tag: 'دخول الكريستال', cv: true, reveal: .95, dim: 'radial-gradient(ellipse at 50% 45%, rgba(10,14,22,.5), rgba(2,3,6,.95) 72%)',
            layers: [
                { n: 'glitter', dir: 'royal', lite: 1, z: 'back', t0: .1, t1: 3.9, fi: .8, fo: .45, op: .45, hue: 45, base: 'saturate(.3)', sat: .6 },
                { n: 'light', dir: 'princess', z: 'back', t0: .5, t1: 3.9, fi: .8, fo: .5, op: .3, hue: null, tint: true, tintSat: 1.3 },
                { n: 'sparkles', dir: 'royal', lite: 1, z: 'front', t0: .9, t1: 3.85, fi: .5, fo: .4, op: .55, hue: 30, base: 'saturate(.25)', sat: .6, br: 1.2 },
                { n: 'flare', dir: 'royal', z: 'front', t0: .85, t1: 2.2, fi: .2, fo: .6, op: .45, hue: null, tint: true, tintSat: 1.2, base: 'grayscale(1) brightness(1.2)' }
            ]
        },
        stardust: {   // الغبار المضيء: ذرات نور تطفو وتتجمّع شوي شوي لين تصير اسمك
            tag: 'دخول النور', cv: true, reveal: 1.15, dim: 'radial-gradient(ellipse at 50% 45%, rgba(6,8,18,.55), rgba(1,2,6,.96) 72%)',
            layers: [
                { n: 'particles', dir: 'nitro', lite: 1, z: 'back', t0: 0, t1: 3.9, fi: .6, fo: .5, op: .55, hue: 210, base: 'saturate(.5)', sat: .8 },
                { n: 'beam', dir: 'royal', z: 'back', t0: .9, t1: 3.9, fi: .9, fo: .45, op: .28, hue: 45, base: 'saturate(.35)', sat: .8 },
                { n: 'rain', dir: 'royal', z: 'back', t0: 1.1, t1: 3.9, fi: .7, fo: .45, op: .25, hue: 45, base: 'saturate(.4)', sat: .8 }
            ]
        },
        velvet: {   // الليل المخملي: سماء كحلية بنجوم تلمع، أضواء بعيدة، وشهاب يمر
            tag: 'دخول الليل', cv: true, reveal: .85, dim: 'radial-gradient(ellipse at 50% 35%, rgba(10,16,40,.7), rgba(1,2,8,.97) 75%)',
            layers: [
                { n: 'particles', dir: 'nitro', lite: 1, z: 'back', t0: 0, t1: 3.95, fi: .9, fo: .5, op: .35, hue: 210, base: 'saturate(.6)', sat: .9, s: function (t) { return 1.2 + .03 * t; } },
                { n: 'smoke', dir: 'nitro', z: 'back', t0: .2, t1: 3.9, fi: .9, fo: .5, op: .14, hue: null, tint: true, tintSat: 1.2, base: 'brightness(.8)' },
                { n: 'sparkles', dir: 'princess', z: 'front', t0: 1.0, t1: 3.85, fi: .6, fo: .4, op: .3, hue: 328, base: 'saturate(.5)' }
            ]
        },
        notes: {
            tag: 'دخول النوتات', notes: true, dim: 'radial-gradient(ellipse at 50% 45%, rgba(22,8,44,.6), rgba(4,2,10,.95) 72%)',
            layers: []
        }
    };

    // ---------------------------------------------------------------- quality (حسب الجهاز)
    // ثلاث مستويات، والمشهد نفسه (الإطار، النص، اللون، المدة 4 ثواني) ثابت بكلها:
    //  full — كامل: كل طبقات الفيديو والفلاتر (الأجهزة القوية).
    //  lite — خفيف: طبقات الفيديو المهمة بس (lite:1 بالكتالوج، ما يشتغل منها أكثر من 2–3 بنفس الوقت)،
    //         بدون تنعيم/ظل على الإطار، نوتات أقل، فراشات بدون ذيل، ودقة رسم عادية.
    //  min  — بسيط جداً: بدون فيديو أبداً — توهّج بلون الدخولية ولمعات خفيفة مرسومة بالكود.
    // البداية: من مواصفات الجهاز (detectTier). وهي شغّالة: تقيس السلاسة، ولو الجهاز يعلّق
    // تنزل مستوى بنفس اللحظة (degrade)، والدخوليات الجاية بنفس الجلسة تبدأ من المستوى الأخف.
    // التنزيل التلقائي يوقف عند lite: min بدون فيديو فتطلع الدخولية بدون ألوانها، وكان الآيباد
    // ينزل له من تعليقة تحميل الفيديو بأول ثانية. min بس لجهاز ضعيف فعلاً (detectTier) أو بالرابط.
    // للتجربة: ?entrance-quality=full|lite|min بالرابط يثبّت المستوى.
    var TIERS = ['full', 'lite', 'min'];
    var TIER_KEY = 'agp-entrance-tier2';   // اسم جديد: يتجاهل min المحفوظ من النسخة القديمة
    var NOTES_COUNT = { full: 700, lite: 280, min: 120 };
    var SLOW_FRAME_MS = 34;   // متوسط أبطأ من ~30 إطار بالثانية = يعلّق
    var CHECKS = [[.15, .9], [1.0, 1.8]];   // نوافذ القياس (بالثواني من بداية الدخولية)
    function forcedTier() {
        try { var m = /[?&]entrance-quality=(full|lite|min)\b/.exec(location.search); return m ? m[1] : null; } catch (e) { return null; }
    }
    function detectTier() {
        try { if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return 'min'; } catch (e) { /* ignore */ }
        var nav = window.navigator || {}, cores = nav.hardwareConcurrency || 0, mem = nav.deviceMemory || 0;
        var mobile = /Android|iPhone|iPad|iPod|Mobile/i.test(nav.userAgent || '') || (nav.maxTouchPoints > 1 && /Macintosh/i.test(nav.userAgent || ''));
        if ((mem && mem <= 2) || (cores && cores <= 2)) return 'min';
        if (mobile || (mem && mem <= 4) || (cores && cores <= 4)) return 'lite';
        return 'full';
    }
    function worse(a, b) { return TIERS[Math.max(TIERS.indexOf(a), TIERS.indexOf(b))]; }
    function sessionTier() { try { var v = sessionStorage.getItem(TIER_KEY); return TIERS.indexOf(v) >= 0 ? v : 'full'; } catch (e) { return 'full'; } }
    function currentTier() { return forcedTier() || worse(detectTier(), sessionTier()); }
    function rememberTier(tier) { try { sessionStorage.setItem(TIER_KEY, worse(tier, sessionTier())); } catch (e) { /* storage blocked */ } }

    // ---------------------------------------------------------------- helpers
    function clamp(v, a, b) { return Math.max(a === undefined ? 0 : a, Math.min(b === undefined ? 1 : b, v)); }
    function seg(t, a, b) { return clamp((t - a) / (b - a)); }
    function expoOut(x) { return x >= 1 ? 1 : 1 - Math.pow(2, -10 * x); }
    function expoIn(x) { return x <= 0 ? 0 : Math.pow(2, 10 * x - 10); }
    function cubicOut(x) { return 1 - Math.pow(1 - x, 3); }
    function bump(t, c, w) { return Math.exp(-Math.pow((t - c) / w, 2)); }
    function hash(n) { var x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); }
    function esc(t) { var d = document.createElement('div'); d.textContent = t == null ? '' : String(t); return d.innerHTML; }

    /**
     * لون الدخولية: مفتاح جاهز (COLORS[key]) أو أي لون حر #rrggbb يختاره اللاعب.
     * يرجع {target: درجة hue (أو 'silver' أو null = بدون تلوين), glow: 'r,g,b', cls}.
     * اللون الحر: درجته هي target، والرمادي/الأبيض/الأسود (تشبّع قليل) يصير فضي
     * (والعاصفة: أبيض بدون تلوين). الغامق جداً يتفتّح للتوهّج عشان يبان.
     */
    function resolveColor(key, color) {
        var set = COLORS[key], c = String(color || '').toLowerCase();
        if (Object.prototype.hasOwnProperty.call(set, c)) return { target: set[c], glow: GLOW[c] || '255,255,255', cls: c };
        var m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/.exec(c);
        if (!m) { var first = Object.keys(set)[0]; return { target: set[first], glow: GLOW[first] || '255,255,255', cls: first }; }
        var r = parseInt(m[1], 16) / 255, g = parseInt(m[2], 16) / 255, b = parseInt(m[3], 16) / 255;
        var mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn, l = (mx + mn) / 2;
        var sat = d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1)), hue = 0;
        if (d) hue = mx === r ? 60 * (((g - b) / d) % 6) : mx === g ? 60 * ((b - r) / d + 2) : 60 * ((r - g) / d + 4);
        if (hue < 0) hue += 360;
        var lift = l < .45 ? (.45 - l) / (1 - l) : 0;   // يفتّح الغامق باتجاه الأبيض للتوهّج
        var glow = [r, g, b].map(function (v) { return Math.round((v + (1 - v) * lift) * 255); }).join(',');
        var target = sat < .18 ? (key === 'storm' ? null : 'silver') : Math.round(hue);
        return { target: target, glow: glow, cls: 'custom' };
    }

    /** CSS filter that recolours a clip to the chosen colour (target from resolveColor). */
    function layerFilter(L, target) {
        var parts = [];
        if (L.base) parts.push(L.base);
        if (target === 'silver') { parts.push('grayscale(1) brightness(1.15)'); return parts.join(' '); }
        if (target === 'pearl') { parts.push('grayscale(1) sepia(.25) hue-rotate(-45deg) saturate(1.3) brightness(1.12)'); return parts.join(' '); }
        if (L.hue === null || L.hue === undefined) {
            if (L.tint && target !== null && target !== undefined) parts.push('sepia(1) saturate(' + (L.tintSat || 3.5) + ') hue-rotate(' + (target - 38) + 'deg)');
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
            link.href = 'https://fonts.googleapis.com/css2?family=Aref+Ruqaa:wght@700&family=Cairo:wght@700;900&display=swap';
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
            '.agp-ent-title{position:absolute;left:0;right:0;top:79%;text-align:center;opacity:0;}',
            '.agp-ent-title::before{content:"";position:absolute;left:50%;top:50%;width:900px;height:260px;margin:-130px 0 0 -450px;z-index:-1;background:radial-gradient(ellipse,rgba(0,0,0,.72),rgba(0,0,0,.4) 45%,transparent 70%);}',
            '.agp-ent-tag{font-size:18px;font-weight:700;letter-spacing:6px;color:rgba(255,255,255,.85);}',
            '.agp-ent-tag::before,.agp-ent-tag::after{content:"";display:inline-block;vertical-align:middle;width:70px;height:1px;margin:0 16px;background:linear-gradient(90deg,transparent,rgba(255,255,255,.8));}',
            '.agp-ent-tag::after{background:linear-gradient(270deg,transparent,rgba(255,255,255,.8));}',
            // اسم اللاعب يطلع مرة وحدة بس: كبير مكان البطاقة (nameHtml)، فالاسم تحت مخفي.
            '.agp-ent-name{display:none!important;white-space:nowrap;vertical-align:top;font-size:86px;font-weight:900;line-height:1.2;color:#fff;}',
            '.agp-ent-msg{font-size:32px;font-weight:800;color:#fff;margin-top:6px;text-shadow:0 2px 8px rgba(0,0,0,.8);}',
            '.agp-ent-royal .agp-ent-name{font-family:"Aref Ruqaa",serif;font-weight:700;font-size:100px;line-height:1.35;-webkit-background-clip:text;background-clip:text;color:transparent;',
            'background-image:linear-gradient(180deg,#fff8dc 0%,#f3d27a 35%,#c8952f 60%,#fff0bf 75%,#9c6b1c 100%);filter:drop-shadow(0 2px 0 rgba(50,25,0,.9)) drop-shadow(0 0 18px rgba(255,200,90,.45));text-shadow:none!important;}',
            '.agp-ent-royal.agp-ent-c-silver .agp-ent-name{background-image:linear-gradient(180deg,#ffffff 0%,#e6ebf2 35%,#9aa6b6 60%,#f4f7fb 75%,#6c7787 100%);}',
            '.agp-ent-royal.agp-ent-c-rose .agp-ent-name{background-image:linear-gradient(180deg,#fff2ec 0%,#f6c1a8 35%,#c9806a 60%,#ffe2d6 75%,#8e4d3e 100%);}',
            '.agp-ent-royal .agp-ent-tag{font-family:"Aref Ruqaa",serif;font-size:24px;letter-spacing:2px;color:#e9cf8a;}',
            '.agp-ent-flash{position:absolute;inset:0;opacity:0;mix-blend-mode:screen;}',
            '.agp-ent-trail{position:absolute;inset:0;}',
            '.agp-ent-notecv{position:absolute;left:0;top:0;width:1280px;height:720px;}',
            '.agp-ent-cvb,.agp-ent-cvf{position:absolute;left:0;top:0;width:1280px;height:720px;mix-blend-mode:screen;pointer-events:none;}',
            '.agp-ent-silk .agp-ent-cvb{filter:blur(1.2px);}',
            '.agp-ent-glow{position:absolute;inset:-10%;opacity:0;}',
            '.agp-ent-spark{position:absolute;left:0;top:0;width:1280px;height:720px;mix-blend-mode:screen;}',
            '.agp-ent-bfs{position:absolute;inset:0;}',
            '.agp-ent-bf{position:absolute;left:0;top:0;width:0;height:0;perspective:520px;}',
            '.agp-ent-bf .w{position:absolute;top:-70px;width:100px;height:140px;filter:drop-shadow(0 0 6px rgba(255,170,220,.9)) drop-shadow(0 0 16px rgba(255,120,200,.55));}',
            '.agp-ent-bf .w.r{left:0;transform-origin:0 50%;}',
            '.agp-ent-bf .w.l{left:-100px;transform-origin:100% 50%;}',
            '.agp-ent-bf .w svg{width:100%;height:100%;display:block;overflow:visible;}',
            '.agp-ent-bf .bd{position:absolute;left:-3px;top:-16px;width:6px;height:34px;border-radius:3px;background:linear-gradient(#fff,#f7b6d9 40%,#7a2a55);box-shadow:0 0 8px rgba(255,200,235,.9);}',
            NAME_CSS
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
    function drawButterflies(els, g, t, noTrail) {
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
            for (var k = 1; k < 14 && !noTrail; k++) {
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
        var cv = o.root.querySelector('.agp-ent-notecv'), dpr = o.tier === 'full' ? Math.min(2, window.devicePixelRatio || 1) : 1;
        cv.width = 1280 * dpr; cv.height = 720 * dpr;
        var g = cv.getContext('2d'); g.scale(dpr, dpr);
        var parts = [];
        for (var i = 0; i < NOTES_COUNT[o.tier]; i++) {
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

    // ---------------------------------------------------------------- per-model motion of card + title
    function title(o, t, tIn, tOut, rise) {
        var a = cubicOut(seg(t, tIn, tIn + .7)), out = seg(t, tOut, tOut + .35);
        o.title.style.opacity = a * (1 - out);
        o.title.style.transform = 'translateY(' + ((1 - a) * rise - out * 8) + 'px)';
        o.name.style.letterSpacing = ((1 - a) * 10) + 'px';
        o.tag.style.opacity = seg(t, tIn + .15, tIn + .6);
        o.msg.style.opacity = seg(t, tIn + .35, tIn + .8);
    }
    function card(o, x, y, sc, filter, op) {
        // خفيف/بسيط: بدون blur وdrop-shadow على الإطار المكبّر (أغلى فلاتر بالمشهد) — يبقى السطوع بس
        if (o.tier !== 'full') filter = filter.replace(/(blur|drop-shadow)\((?:[^()]|\([^()]*\))*\)/g, '').trim() || 'none';
        o.card.style.transform = 'translate(' + x + 'px,' + y + 'px) scale(' + sc + ')'; o.card.style.filter = filter; o.card.style.opacity = op;
    }

    // ---------------------------------------------------------------- اسم اللاعب (بدل الإطار)
    // الدخولية تعرض اسم اللاعب بدل إطاره. اللاعب يخصّصه من بروفايله (entrance.nameStyle):
    // {text, font, style, anim, size, avatar, avatarPos, namePos}. المفاتيح نفسها بـ
    // backend/collectibles/collectibles-service.js (ENTRANCE_NAME_*) — أي إضافة هنا تنضاف هناك.
    // اللي ما خصّص ياخذ الشكل الافتراضي لدخوليته (MODEL_LOOK + MODEL_ANIM)، والباقي من NAME_DEFAULT.
    // كل خط = خط إنجليزي + خط عربي بنفس الروح. الإنجليزي أول بالـstack وما فيه حروف عربية،
    // فالمتصفح ياخذ الحروف الإنجليزية منه والعربية من الخط الثاني.
    var NAME_FONTS = {
        heavy: { label: 'عريض حديث', css: "'Outfit','Alexandria'", g: ['Outfit:wght@800', 'Alexandria:wght@800'], w: 800 },
        round: { label: 'دائري', css: "'Fredoka','Baloo Bhaijaan 2'", g: ['Fredoka:wght@700', 'Baloo+Bhaijaan+2:wght@800'], w: 800 },
        block: { label: 'بلوك', css: "'Bungee','Lemonada'", g: ['Bungee', 'Lemonada:wght@700'], w: 700 },
        kufi: { label: 'كوفي', css: "'Russo One','Noto Kufi Arabic'", g: ['Russo+One', 'Noto+Kufi+Arabic:wght@900'], w: 900 },
        sport: { label: 'رياضي', css: "'Kanit','Changa'", g: ['Kanit:ital,wght@1,900', 'Changa:wght@800'], w: 800 },
        poster: { label: 'بوستر', css: "'Bebas Neue','Lalezar'", g: ['Bebas+Neue', 'Lalezar'], w: 400 },
        fun: { label: 'مرح', css: "'Righteous','Marhey'", g: ['Righteous', 'Marhey:wght@700'], w: 700 },
        tech: { label: 'تقني', css: "'Orbitron','Handjet'", g: ['Orbitron:wght@800', 'Handjet:wght@700'], w: 700 },
        modern: { label: 'نظيف', css: "'Comfortaa','Readex Pro'", g: ['Comfortaa:wght@700', 'Readex+Pro:wght@600'], w: 600 },
        thin: { label: 'رفيع أنيق', css: "'Cormorant Garamond','IBM Plex Sans Arabic'", g: ['Cormorant+Garamond:ital,wght@1,600', 'IBM+Plex+Sans+Arabic:wght@300'], w: 300 },
        hand: { label: 'خط يد', css: "'Caveat','Playpen Sans Arabic'", g: ['Caveat:wght@700', 'Playpen+Sans+Arabic:wght@700'], w: 700 },
        deco: { label: 'مزخرف', css: "'Monoton','Reem Kufi Fun'", g: ['Monoton', 'Reem+Kufi+Fun:wght@700'], w: 700 },
        ruqaa: { label: 'رقعة', css: "'Cinzel','Aref Ruqaa'", g: ['Cinzel:wght@700', 'Aref+Ruqaa:wght@700'], w: 700, lh: 1.65 },
        nastaliq: { label: 'نستعليق', css: "'Great Vibes','Noto Nastaliq Urdu'", g: ['Great+Vibes', 'Noto+Nastaliq+Urdu:wght@700'], w: 700, lh: 2 }
    };
    // طريقة الكتابة (شكل النص) — كلها تاخذ لون الدخولية المختار.
    var NAME_STYLES = {
        glow: 'توهّج', neon: 'نيون', metal: 'معدني', outline: 'مفرّغ', extrude: 'ثلاثي الأبعاد', shine: 'لمعان متحرك',
        glitch: 'تشويش رقمي', long: 'ظل طويل', plate: 'لوحة', comic: 'ملصق', emboss: 'محفور', glass: 'زجاجي'
    };
    // طريقة الظهور (حركة الاسم أول ما يطلع). d = مدتها بالثواني.
    var NAME_ANIMS = {
        burst: { label: 'انفجار ضوء', d: 1.25 }, drop: { label: 'سقوط بثقل', d: 1.15 },
        slide: { label: 'مسح ضوئي', d: 1.3 }, fade: { label: 'ظهور من الضباب', d: 1.6 },
        bounce: { label: 'ارتداد مرن', d: 1.3 }, write: { label: 'رسم بالقلم', d: 1.9 },
        flip: { label: 'شرائح ثلاثية الأبعاد', d: 1.3 }, slam: { label: 'ضربة قوية', d: 1.05 },
        split: { label: 'شرائح متقاطعة', d: 1.2 }, glitch: { label: 'تشويش رقمي', d: 1.1 }
    };
    var NAME_SLICES = 6, NAME_PTS = 26, NAME_GLOSS = .9;   // عدد الشرائح والجزيئات، ومدة اللمعة بعد ما يستقر الاسم
    var NAME_AV_POS = { top: 'فوق الاسم', right: 'يمين الاسم', left: 'يسار الاسم', bottom: 'تحت الاسم' };
    var NAME_POS = { up: 'فوق', center: 'بالوسط', down: 'تحت' };
    var NAME_SIZE_MIN = 60, NAME_SIZE_MAX = 160, NAME_TEXT_MAX = 16;
    var NAME_DEFAULT = { text: '', font: 'heavy', style: 'glow', anim: '', size: 100, avatar: true, avatarPos: 'top', namePos: 'center' };
    // الشكل الافتراضي لكل دخولية (للي ما اختار) — يناسب طابعها
    var MODEL_ANIM = { nitro: 'slide', royal: 'fade', princess: 'fade', storm: 'glitch', notes: 'burst', silk: 'fade', crystal: 'slide', stardust: 'fade', velvet: 'fade' };
    var MODEL_LOOK = {
        nitro: { font: 'sport', style: 'extrude' }, royal: { font: 'ruqaa', style: 'metal' }, princess: { font: 'round', style: 'shine' },
        storm: { font: 'tech', style: 'neon' }, notes: { font: 'block', style: 'plate' },
        silk: { font: 'nastaliq', style: 'glow' }, crystal: { font: 'modern', style: 'shine' }, stardust: { font: 'heavy', style: 'glow' }, velvet: { font: 'ruqaa', style: 'metal' }
    };
    var MODEL_REVEAL = { nitro: .45, royal: .75, princess: .7, storm: .42, notes: .45, silk: 1.05, crystal: .95, stardust: 1.15, velvet: .85 };   // متى يبان الاسم بكل دخولية

    function pick(v, set, def) { return Object.prototype.hasOwnProperty.call(set, v) ? v : def; }
    /** تخصيص الاسم بعد التحقق (أي قيمة غلط ترجع للافتراضي). */
    function nameStyleOf(key, ns) {
        ns = ns && typeof ns === 'object' ? ns : {};
        var size = parseInt(ns.size, 10);
        var text = String(ns.text == null ? '' : ns.text).replace(/[\u0000-\u001f\u007f<>]/g, '').replace(/\s+/g, ' ').trim();
        return {
            text: Array.from(text).slice(0, NAME_TEXT_MAX).join(''),
            font: pick(ns.font, NAME_FONTS, (MODEL_LOOK[key] || NAME_DEFAULT).font),
            style: pick(ns.style, NAME_STYLES, (MODEL_LOOK[key] || NAME_DEFAULT).style),
            anim: pick(ns.anim, NAME_ANIMS, MODEL_ANIM[key] || 'fade'),
            size: isNaN(size) ? 100 : Math.max(NAME_SIZE_MIN, Math.min(NAME_SIZE_MAX, size)),
            avatar: ns.avatar === undefined ? NAME_DEFAULT.avatar : ns.avatar !== false && ns.avatar !== 0 && ns.avatar !== '0',
            avatarPos: pick(ns.avatarPos, NAME_AV_POS, NAME_DEFAULT.avatarPos),
            namePos: pick(ns.namePos, NAME_POS, NAME_DEFAULT.namePos)
        };
    }

    var _fontState = {};
    /** يحمّل خط الاسم وقت الحاجة بس. يرجّع Promise تنحل لما يجهز (أو بعد مهلة). */
    function loadNameFont(key, sample) {
        var f = NAME_FONTS[key];
        if (!f) return Promise.resolve();
        if (!_fontState[key]) {
            if (f.local) {
                var st = document.createElement('style');
                st.textContent = '@font-face{font-family:"' + f.local.family + '";src:url("' + ROOT + f.local.src + '");font-display:swap;}';
                document.head.appendChild(st);
            }
            f.g.forEach(function (g) {
                if (_fontState['g:' + g]) return;
                _fontState['g:' + g] = true;
                var link = document.createElement('link');
                link.rel = 'stylesheet';
                link.href = 'https://fonts.googleapis.com/css2?family=' + g + '&display=swap';
                document.head.appendChild(link);
            });
            _fontState[key] = true;
        }
        if (!document.fonts || !document.fonts.load) return Promise.resolve();
        var spec = f.w + ' 120px ' + f.css;
        var tries = 0;
        // الـlink يحتاج وقت قبل ما يعرف المتصفح الخط، فنعيد المحاولة كم مرة
        return new Promise(function (resolve) {
            (function attempt() {
                document.fonts.load(spec, (sample || '') + 'اسم Name').then(function (list) {
                    if ((list && list.length >= Math.min(2, f.g.length + (f.local ? 1 : 0))) || ++tries > 15) resolve(); else setTimeout(attempt, 120);
                }, function () { resolve(); });
            }());
        });
    }

    function rgbArr(s) { return String(s).split(',').map(function (v) { return parseInt(v, 10) || 0; }); }
    function mixRgb(a, b, k) { return a.map(function (v, i) { return Math.round(v + (b[i] - v) * k); }).join(','); }
    function escAttr(t) { return esc(t).replace(/"/g, '&quot;').replace(/'/g, '&#39;'); }
    function stackShadow(n, dx, dy, rgb, fade) {
        var out = [];
        for (var i = 1; i <= n; i++) out.push(i * dx + 'px ' + i * dy + 'px 0 rgba(' + rgb + ',' + (fade ? (1 - i / (n + 1)).toFixed(2) : 1) + ')');
        return out.join(',');
    }

    /** بلوك الاسم اللي يطلع بمكان الإطار. */
    function nameHtml(player, ns, glow) {
        var g = rgbArr(glow), gl = mixRgb(g, [255, 255, 255], .45), gd = mixRgb(g, [0, 0, 0], .6), f = NAME_FONTS[ns.font];
        var name = ns.text || player.name || '';
        function mk(cls) { return '<span class="agp-nb-t' + (cls ? ' ' + cls : '') + '" dir="auto" data-text="' + escAttr(name) + '">' + esc(name) + '</span>'; }
        // طبقات المؤثرات: نسخ كاملة من الاسم (مو حروف مقطّعة) عشان يبقى العربي متصل
        var A = ns.anim, fx = '', i;
        if (A === 'flip' || A === 'split' || A === 'glitch') for (i = 0; i < NAME_SLICES; i++) fx += mk('agp-nb-x agp-nb-sl');
        if (A === 'glitch' || A === 'slam') fx += mk('agp-nb-x agp-nb-rgb agp-nb-r') + mk('agp-nb-x agp-nb-rgb agp-nb-c');
        if (A === 'write') fx += mk('agp-nb-x agp-nb-ol');
        fx += mk('agp-nb-x agp-nb-gloss') + '<i class="agp-nb-streak"></i><i class="agp-nb-flare"></i>';
        if (A !== 'flip' && A !== 'split') fx += '<b class="agp-nb-pts">' + new Array(NAME_PTS + 1).join('<i></i>') + '</b>';
        // ظلال مرسومة هنا لأنها تعتمد على اللون: ثلاثي الأبعاد، الظل الطويل، الملصق
        var sh = '';
        if (ns.style === 'extrude') sh = stackShadow(12, 1, 1, gd, false) + ',14px 18px 26px rgba(0,0,0,.65)';
        else if (ns.style === 'long') sh = stackShadow(36, 1.4, 1.4, gd, true);
        else if (ns.style === 'comic') sh = '-4px -4px 0 #111,4px -4px 0 #111,-4px 4px 0 #111,4px 4px 0 #111,0 -5px 0 #111,0 5px 0 #111,-5px 0 0 #111,5px 0 0 #111,10px 10px 0 rgb(' + glow + '),12px 12px 0 #111';
        var av = '';
        if (ns.avatar) {
            av = '<div class="agp-nb-av">' + (player.avatarUrl ? '<img src="' + escAttr(player.avatarUrl) + '" alt="" referrerpolicy="no-referrer">' : '<i>' + esc(Array.from(name)[0] || '') + '</i>') + '</div>';
        }
        return '<div class="agp-nb agp-nb-av-' + ns.avatarPos + ' agp-nb-pos-' + ns.namePos + '" style="--g:' + glow + ';--gl:' + gl + ';--gd:' + gd + ';--sz:' + (ns.size / 100) + '">' +
            av +
            '<div class="agp-nb-nm agp-ns-' + ns.style + '" style="font-family:' + f.css.replace(/'/g, '&#39;') + ',Cairo,sans-serif;font-weight:' + f.w + (f.lh ? ';--lh:' + f.lh : '') + (sh ? ';--sh:' + sh : '') + '">' +
            mk('agp-nb-main') + fx + '</div>' +
            '<div class="agp-nb-ring"></div></div>';
    }

    var NAME_CSS = [
        '.agp-ent-card-in{line-height:1.2;}',
        '.agp-nb{position:relative;display:flex;align-items:center;justify-content:center;gap:28px;direction:rtl;}',
        '.agp-nb-av-top{flex-direction:column;gap:22px;}.agp-nb-av-bottom{flex-direction:column-reverse;gap:22px;}',
        '.agp-nb-av-right{flex-direction:row;}.agp-nb-av-left{flex-direction:row-reverse;}',
                '.agp-nb-av{flex:none;width:calc(150px * min(max(var(--sz),.8),1.25));height:calc(150px * min(max(var(--sz),.8),1.25));border-radius:50%;padding:5px;',
        'background:linear-gradient(160deg,#fff,rgb(var(--gl)) 35%,rgb(var(--g)) 65%,rgb(var(--gd)));box-shadow:0 0 30px rgba(var(--g),.75),0 10px 30px rgba(0,0,0,.6);}',
        '.agp-nb-av img,.agp-nb-av i{width:100%;height:100%;border-radius:50%;object-fit:cover;display:grid;place-items:center;background:#1c1530;color:#fff;font:900 64px Cairo,sans-serif;font-style:normal;}',
        '.agp-nb-nm{position:relative;max-width:1220px;font-synthesis:none;}',
        // الحشوة الرأسية مع هامش سالب بنفس القدر: الصندوق أكبر من السطر عشان أطراف الحروف العالية (نقاط ش وف، النستعليق)
        // ما تنقص بالستايلات اللي ترسم بـbackground-clip:text أو بالأقنعة، والمسافات حول الاسم ما تتغيّر.
        '.agp-nb-t{display:block;white-space:nowrap;font-size:calc(150px * var(--sz));line-height:var(--lh,1.45);padding:.45em .14em .35em;margin:-.45em 0 -.35em;color:#fff;text-align:center;}',
        // ---- طبقات حركة الظهور
        '.agp-nb-nm .agp-nb-x{position:absolute!important;left:0;top:-.45em;width:100%;opacity:0;pointer-events:none;will-change:transform,opacity;}',
        '.agp-nb-rgb,.agp-nb-ol,.agp-nb-gloss{text-shadow:none!important;filter:none!important;animation:none!important;}',
        '.agp-nb-rgb::before,.agp-nb-rgb::after,.agp-nb-ol::before,.agp-nb-ol::after,.agp-nb-gloss::before,.agp-nb-gloss::after{display:none!important;}',
        '.agp-nb-rgb{background:none!important;-webkit-text-stroke:0!important;mix-blend-mode:screen;}',
        '.agp-nb-r{color:rgb(255,40,96)!important;}.agp-nb-c{color:rgb(0,226,255)!important;}',
        '.agp-nb-ol{color:transparent!important;background:none!important;-webkit-text-stroke:3px rgb(var(--gl))!important;filter:drop-shadow(0 0 8px rgb(var(--g))) drop-shadow(0 0 22px rgba(var(--g),.7))!important;}',
        '.agp-nb-gloss{color:transparent!important;-webkit-text-fill-color:transparent;-webkit-text-stroke:0!important;mix-blend-mode:screen;',
        'background:linear-gradient(105deg,transparent 42%,rgba(255,255,255,.95) 50%,transparent 58%) no-repeat!important;background-size:260% 100%!important;-webkit-background-clip:text!important;background-clip:text!important;}',
        '.agp-nb-streak{position:absolute;left:0;top:-20%;width:12px;height:140%;margin-left:-6px;border-radius:8px;opacity:0;pointer-events:none;mix-blend-mode:screen;',
        'background:linear-gradient(180deg,transparent,#fff 25%,#fff 75%,transparent);box-shadow:0 0 18px #fff,0 0 46px rgb(var(--g)),0 0 110px rgb(var(--g));}',
        '.agp-nb-flare{position:absolute;left:50%;top:50%;width:1900px;height:8px;margin:-4px 0 0 -950px;opacity:0;pointer-events:none;mix-blend-mode:screen;border-radius:50%;',
        'background:radial-gradient(ellipse at center,#fff 0,rgba(var(--gl),.95) 18%,rgba(var(--g),.45) 42%,transparent 70%);}',
        '.agp-nb-flare::after{content:"";position:absolute;left:50%;top:50%;width:260px;height:260px;margin:-130px 0 0 -130px;border-radius:50%;background:radial-gradient(circle,#fff 0,rgba(var(--g),.65) 28%,transparent 66%);}',
        '.agp-nb-pts{position:absolute;left:50%;top:50%;width:0;height:0;pointer-events:none;}',
        '.agp-nb-pts i{position:absolute;left:-5px;top:-5px;width:10px;height:10px;border-radius:50%;opacity:0;background:#fff;box-shadow:0 0 10px #fff,0 0 24px rgb(var(--g));}',
        '.agp-nb-ring{position:absolute;left:50%;top:50%;width:300px;height:300px;margin:-150px 0 0 -150px;border-radius:50%;opacity:0;pointer-events:none;',
        'background:radial-gradient(circle,rgba(255,255,255,.95) 0,rgba(var(--g),.8) 22%,rgba(var(--g),.25) 45%,transparent 62%);mix-blend-mode:screen;}',
        // ---- طريقة الكتابة
        '.agp-ns-glow .agp-nb-t{text-shadow:0 0 16px rgba(var(--g),.95),0 0 40px rgba(var(--g),.75),0 0 90px rgba(var(--g),.5),0 4px 10px rgba(0,0,0,.6);}',
        '.agp-ns-neon .agp-nb-t{color:rgb(var(--gl));-webkit-text-stroke:2px #fff;text-shadow:0 0 5px #fff,0 0 14px rgb(var(--g)),0 0 32px rgb(var(--g)),0 0 70px rgb(var(--g)),0 0 120px rgba(var(--g),.6);animation:agp-nb-flick 2.6s infinite;}',
        '@keyframes agp-nb-flick{0%,18%,22%,62%,64%,100%{filter:none}20%,63%{filter:brightness(.55)}}',
        '.agp-ns-metal .agp-nb-t{color:transparent;-webkit-background-clip:text;background-clip:text;',
        'background-image:linear-gradient(180deg,#fff 0%,rgb(var(--gl)) 28%,rgb(var(--g)) 50%,rgb(var(--gd)) 54%,rgb(var(--gl)) 76%,#fff 100%);filter:drop-shadow(0 0 1.5px #000) drop-shadow(0 0 3px rgba(0,0,0,.85)) drop-shadow(0 4px 0 rgb(var(--gd))) drop-shadow(0 10px 16px rgba(0,0,0,.8));}',
        '.agp-ns-outline .agp-nb-t{color:rgba(0,0,0,.35);-webkit-text-stroke:4px #fff;filter:drop-shadow(0 0 6px rgb(var(--g))) drop-shadow(0 0 18px rgb(var(--g))) drop-shadow(0 0 40px rgba(var(--g),.7));}',
        '.agp-ns-extrude .agp-nb-t,.agp-ns-long .agp-nb-t{text-shadow:var(--sh);}',
        '.agp-ns-extrude .agp-nb-t{color:rgb(var(--gl));}',
        '.agp-ns-long .agp-nb-t{color:#fff;}',
        '.agp-ns-shine .agp-nb-t{color:transparent;-webkit-background-clip:text;background-clip:text;background-size:260% 100%;',
        'background-image:linear-gradient(100deg,rgb(var(--g)) 25%,#fff 45%,rgb(var(--gl)) 52%,rgb(var(--g)) 75%);animation:agp-nb-shine 1.8s linear infinite;filter:drop-shadow(0 0 18px rgba(var(--g),.6)) drop-shadow(0 4px 8px rgba(0,0,0,.7));}',
        '@keyframes agp-nb-shine{from{background-position:120% 0}to{background-position:-120% 0}}',
        '.agp-ns-glitch .agp-nb-t{position:relative;text-shadow:0 0 20px rgba(var(--g),.6);}',
        '.agp-ns-glitch .agp-nb-t::before,.agp-ns-glitch .agp-nb-t::after{content:attr(data-text);position:absolute;inset:0;padding:0 .14em;mix-blend-mode:screen;}',
        '.agp-ns-glitch .agp-nb-t::before{color:rgb(var(--g));animation:agp-nb-gl1 1.4s infinite steps(1);}',
        '.agp-ns-glitch .agp-nb-t::after{color:#36f1ff;animation:agp-nb-gl2 1.1s infinite steps(1);}',
        '@keyframes agp-nb-gl1{0%{transform:translate(-5px,2px);clip-path:inset(10% 0 60% 0)}25%{transform:translate(6px,-2px);clip-path:inset(55% 0 20% 0)}50%{transform:translate(-3px,0);clip-path:inset(30% 0 45% 0)}75%{transform:translate(4px,3px);clip-path:inset(70% 0 5% 0)}}',
        '@keyframes agp-nb-gl2{0%{transform:translate(5px,-2px);clip-path:inset(60% 0 15% 0)}30%{transform:translate(-6px,1px);clip-path:inset(5% 0 70% 0)}60%{transform:translate(3px,2px);clip-path:inset(40% 0 35% 0)}}',
        '.agp-ns-plate .agp-nb-x,.agp-ns-glass .agp-nb-x{top:0;}',
        '.agp-ns-plate .agp-nb-t{border-radius:.28em;padding:0 .45em;margin:0;background:linear-gradient(180deg,rgb(var(--gl)),rgb(var(--g)) 55%,rgb(var(--gd)));',
        'box-shadow:inset 0 3px 0 rgba(255,255,255,.55),inset 0 -6px 0 rgba(0,0,0,.25),0 14px 34px rgba(var(--g),.55),0 8px 18px rgba(0,0,0,.6);text-shadow:0 3px 0 rgb(var(--gd)),0 6px 12px rgba(0,0,0,.45);}',
        '.agp-ns-comic .agp-nb-t{color:#fff;text-shadow:var(--sh);}',
        '.agp-ns-emboss .agp-nb-t{color:rgb(var(--gl));text-shadow:-3px -3px 0 rgba(255,255,255,.85),4px 4px 0 rgb(var(--gd)),6px 7px 0 rgba(0,0,0,.6),8px 12px 18px rgba(0,0,0,.6),0 0 46px rgba(var(--g),.5);}',
        '.agp-ns-glass .agp-nb-t{color:rgba(255,255,255,.16);-webkit-text-stroke:1.6px rgba(255,255,255,.92);border-radius:.3em;padding:0 .45em;margin:0;',
        'background:linear-gradient(160deg,rgba(255,255,255,.18),rgba(var(--g),.12) 50%,rgba(255,255,255,.05));border:1.5px solid rgba(255,255,255,.35);',
        'box-shadow:inset 0 1px 0 rgba(255,255,255,.5),0 18px 40px rgba(0,0,0,.45),0 0 40px rgba(var(--g),.35);text-shadow:0 0 22px rgba(var(--g),.85);}'
    ].join('\n');

    function backOut(x) { var c = 1.70158; return 1 + (c + 1) * Math.pow(x - 1, 3) + c * Math.pow(x - 1, 2); }
    function bounceOut(x) {
        var n = 7.5625, d = 2.75;
        if (x < 1 / d) return n * x * x;
        if (x < 2 / d) return n * (x -= 1.5 / d) * x + .75;
        if (x < 2.5 / d) return n * (x -= 2.25 / d) * x + .9375;
        return n * (x -= 2.625 / d) * x + .984375;
    }

    /** حركة ظهور الاسم (والصورة) — تنحسب كل إطار من وقت الدخولية t. */
    function stl(el, tr, op, fl, extra) {
        if (!el) return;
        var st = el.style;
        st.transform = tr || 'none'; st.opacity = op; st.filter = fl || 'none';
        if (extra) for (var k in extra) st[k] = extra[k];
    }
    function featherMask(el, frac, ltr, soft) {   // يكشف النص من جهة بداية الكتابة بحافة ناعمة
        var v = frac >= 1 ? 'none' : 'linear-gradient(' + (ltr ? 'to right' : 'to left') + ',#000 ' + (frac * (100 + soft) - soft) + '%,transparent ' + (frac * (100 + soft)) + '%)';
        el.style.webkitMaskImage = v; el.style.maskImage = v;
    }
    function nameFrame(o, t) {
        var nb = o.nb;
        if (!nb) return;
        var A = NAME_ANIMS[nb.ns.anim], lt = t - nb.t0, p = clamp(lt / A.d), done = p >= 1;
        var W = nb.nm.offsetWidth || 900, H = nb.nm.offsetHeight || 220, dir = nb.ltr ? 1 : -1, i, q, k, x, y;
        var tr = '', op = 1, fl = '', mainOp = 1, ring = 0, ringS = 1, fla = 0, flaT = '', stk = 0, stkX = 0, stkS = 1;
        var pt = null;   // function(i) -> [x, y, opacity, scale]
        featherMask(nb.main, 1, nb.ltr, 0);
        nb.main.style.filter = '';
        switch (nb.ns.anim) {
            case 'burst':   // وميض عدسة أفقي، ثم الاسم يطلع من الضوء وتتطاير شرارات وموجة
                fla = p < .07 ? seg(p, 0, .07) : 1 - seg(p, .07, .55);
                flaT = 'scaleX(' + (.08 + 1.1 * expoOut(seg(p, 0, .3))) + ') scaleY(' + (1 + 3 * (1 - seg(p, 0, .45))) + ')';
                q = seg(p, .05, .75);
                tr = 'scale(' + (1.4 - .4 * expoOut(q)) + ')'; op = seg(p, .04, .16);
                fl = 'blur(' + (16 * (1 - seg(p, .05, .5))) + 'px) brightness(' + (1 + 2.6 * (1 - seg(p, .05, .65))) + ')';
                ring = (1 - seg(p, .06, .7)) * seg(p, .03, .08); ringS = .2 + 4.2 * expoOut(seg(p, .05, .95));
                pt = function (i) {
                    var an = hash(i + 1) * 6.283, d = (200 + hash(i + 40) * 560) * expoOut(seg(p, .05, 1));
                    return [Math.cos(an) * d, Math.sin(an) * d * .55, seg(p, .05, .09) * (1 - seg(p, .25 + hash(i + 7) * .3, .95)), 1.5 - p];
                };
                break;
            case 'drop':    // يسقط بتسارع، يرتطم وينضغط، غبار على الجنبين واهتزاز
                var hit = .42;
                if (p < hit) { q = p / hit; tr = 'translateY(' + (-640 * (1 - q * q)) + 'px) scaleY(' + (1 + .28 * q) + ') scaleX(' + (1 - .1 * q) + ')'; fl = 'blur(' + (5 * q) + 'px)'; }
                else {
                    k = p - hit; var sp = Math.exp(-k * 8) * Math.cos(k * 30), sh = 26 * Math.exp(-k * 12);
                    tr = 'translate(' + ((hash(Math.floor(t * 40)) - .5) * sh) + 'px,' + ((hash(Math.floor(t * 40) + 5) - .5) * sh) + 'px) scaleY(' + (1 - .22 * sp) + ') scaleX(' + (1 + .12 * sp) + ')';
                }
                op = seg(p, 0, .1); nb.nm.style.transformOrigin = '50% 88%';
                fla = bump(p, hit + .02, .05) * .85; flaT = 'translateY(' + (H * .34) + 'px) scaleX(' + (.3 + .9 * seg(p, hit, hit + .2)) + ')';
                pt = function (i) {
                    var s2 = i % 2 ? 1 : -1, e = expoOut(seg(p, hit, 1)), hh = hash(i + 3);
                    return [s2 * (W * .15 + hh * W * .55) * e, H * .34 - (40 + hash(i + 9) * 120) * Math.sin(Math.PI * Math.min(1, e * 1.1)), p > hit ? 1 - seg(p, hit + .1, .9 + hh * .1) : 0, .6 + hh];
                };
                break;
            case 'slide':   // خط ضوء يمر من جهة بداية الكتابة ويكشف الاسم وراه
                q = easeInOut(seg(p, 0, .82));
                featherMask(nb.main, q, nb.ltr, 14);
                stk = seg(p, 0, .06) * (1 - seg(p, .82, .95)); stkX = (nb.ltr ? q : 1 - q) * W;
                tr = 'translateX(' + (-dir * 40 * (1 - expoOut(p))) + 'px)';
                fl = 'brightness(' + (1 + .5 * (1 - seg(p, .7, 1))) + ')';
                pt = function (i) {
                    var ti = hash(i + 2) * .8, a2 = seg(p, ti, ti + .35), px = (nb.ltr ? ti / .82 : 1 - ti / .82) * W - W / 2;
                    return [px - dir * 60 * a2, (hash(i + 8) - .5) * H * .8 - 50 * a2, p > ti ? 1 - a2 : 0, .5 + hash(i + 4) * .7];
                };
                break;
            case 'fade':    // يطلع من ضباب: قناع دائري ناعم يتوسّع، تشويش يروح، وغبار ضوئي يطفو
                q = cubicOut(seg(p, 0, .85));
                var rv = q >= 1 ? 'none' : 'radial-gradient(ellipse 60% 120% at 50% 50%,#000 ' + (-30 + 130 * q) + '%,transparent ' + (-30 + 130 * q + 30) + '%)';
                nb.main.style.webkitMaskImage = rv; nb.main.style.maskImage = rv;
                op = seg(p, 0, .5); tr = 'translateY(' + (34 * (1 - cubicOut(p))) + 'px) scale(' + (1.06 - .06 * cubicOut(p)) + ')';
                fl = 'blur(' + (20 * (1 - cubicOut(seg(p, 0, .8)))) + 'px) brightness(' + (1 + .8 * bump(p, .78, .14)) + ')';
                pt = function (i) {
                    var hh = hash(i + 11);
                    return [(hash(i + 1) - .5) * W, (hash(i + 21) - .2) * H * .7 - 140 * p * (.5 + hh), bump(p, .25 + hh * .5, .22) * .9, .4 + hh * .7];
                };
                break;
            case 'bounce':  // ينط من الصفر بزنبرك: ينضغط ويتمدد لين يستقر، وشرارات صغيرة
                var e2 = Math.exp(-p * 6.5), w2 = Math.sin(p * 22);
                var s3 = done ? 1 : 1 - Math.exp(-p * 7) * Math.cos(p * 17);
                tr = 'translateY(' + (-90 * Math.exp(-p * 5) * Math.abs(Math.cos(p * 11))) + 'px) scale(' + (s3 * (1 + .16 * e2 * w2)) + ',' + (s3 * (1 - .16 * e2 * w2)) + ')';
                op = seg(p, 0, .06);
                pt = function (i) {
                    var an = hash(i + 5) * 6.283, d = (140 + hash(i + 50) * 380) * cubicOut(seg(p, .12, .7));
                    return [Math.cos(an) * d, Math.sin(an) * d * .6 + 120 * seg(p, .3, .9), bump(p, .35, .16), .7];
                };
                break;
            case 'write':   // القلم يرسم حدود الاسم أول، وبعدين يتعبّى باللون
                q = easeInOut(seg(p, 0, .6));
                featherMask(nb.ol, q, nb.ltr, 6);
                stl(nb.ol, '', p < .78 ? 1 : 1 - seg(p, .78, 1));
                mainOp = seg(p, .52, .88);
                nb.main.style.filter = p < .9 ? 'blur(' + (8 * (1 - seg(p, .52, .9))) + 'px)' : '';   // التعبئة بس، عشان الحدود تبقى حادة
                fl = 'brightness(' + (1 + .7 * bump(p, .8, .08)) + ')';
                stk = (p > 0 && p < .6 ? 1 : 0) * seg(p, 0, .04); stkX = (nb.ltr ? q : 1 - q) * W; stkS = .55;
                pt = function (i) {
                    var ti = i / NAME_PTS * .6, a2 = seg(p, ti, ti + .3), qx = easeInOut(seg(ti, 0, .6));
                    return [(nb.ltr ? qx : 1 - qx) * W - W / 2 + (hash(i) - .5) * 40 * a2, (hash(i + 6) - .5) * 40 + 90 * a2 * a2, p > ti ? (1 - a2) : 0, .5 + hash(i + 2) * .6];
                };
                break;
            case 'flip':    // شرائح أفقية تنقلب ثلاثية الأبعاد ورا بعض
                mainOp = done ? 1 : 0;
                for (i = 0; i < nb.sls.length; i++) {
                    var t1 = i * .075, qq = seg(p, t1, t1 + .52), c = (i + .5) / nb.sls.length * 100;
                    var ang = 1.66 * (1 - (qq >= 1 ? 1 : backOut(qq)));   // انقلاب ثلاثي الأبعاد مرسوم بـscaleY (rotateX يخرب النص المتدرّج)
                    stl(nb.sls[i], 'translateY(' + (-30 * Math.sin(ang)) + 'px) scaleY(' + Math.max(.02, Math.abs(Math.cos(ang))) + ') skewX(' + (-12 * Math.sin(ang)) + 'deg)', done ? 0 : seg(qq, 0, .25),
                        'brightness(' + (1 + 1.4 * (1 - seg(qq, .2, 1))) + ')', { transformOrigin: '50% ' + c + '%', clipPath: 'inset(' + (i / nb.sls.length * 100) + '% 0 ' + (100 - (i + 1) / nb.sls.length * 100) + '% 0)' });
                }
                fla = bump(p, .9, .06) * .55;
                break;
            case 'slam':    // ينزل من الشاشة بحجم ضخم، ضربة بوميض وموجة وفصل ألوان واهتزاز
                var hs = .36;
                if (p < hs) { q = p / hs; tr = 'scale(' + (4.2 - 3.2 * q * q * q) + ')'; fl = 'blur(' + (12 * (1 - q)) + 'px)'; op = seg(p, 0, .14); }
                else {
                    k = p - hs; var sh2 = 34 * Math.exp(-k * 9);
                    tr = 'translate(' + ((hash(Math.floor(t * 45)) - .5) * sh2) + 'px,' + ((hash(Math.floor(t * 45) + 3) - .5) * sh2) + 'px) scale(' + (1 + .06 * Math.exp(-k * 12) * Math.sin(k * 42)) + ')';
                    fl = 'brightness(' + (1 + 2.4 * bump(p, hs + .02, .05)) + ')';
                }
                fla = bump(p, hs + .02, .05); flaT = 'scaleX(' + (.6 + .8 * seg(p, hs, hs + .3)) + ') scaleY(4)';
                ring = p > hs ? 1 - seg(p, hs, .95) : 0; ringS = .4 + 4.4 * expoOut(seg(p, hs, 1));
                k = p > hs ? Math.exp(-(p - hs) * 7) : 0;
                stl(nb.rgb[0], 'translate(' + (-22 * k) + 'px,' + (4 * k) + 'px)', k * .9);
                stl(nb.rgb[1], 'translate(' + (22 * k) + 'px,' + (-4 * k) + 'px)', k * .9);
                pt = function (i) {
                    var an = hash(i + 13) * 6.283, d = (220 + hash(i + 60) * 620) * expoOut(seg(p, hs, 1));
                    return [Math.cos(an) * d, Math.sin(an) * d * .45, p > hs ? 1 - seg(p, hs + .15, .95) : 0, 1.2 - .6 * p];
                };
                break;
            case 'split':   // شرائح تدخل من الجهتين بالتناوب وتتركّب على بعض
                mainOp = done ? 1 : 0;
                for (i = 0; i < nb.sls.length; i++) {
                    var t2 = i * .065, q2 = seg(p, t2, t2 + .55), side = i % 2 ? 1 : -1;
                    stl(nb.sls[i], 'translateX(' + (side * 1300 * (1 - expoOut(q2))) + 'px) skewX(' + (side * -18 * (1 - q2)) + 'deg)', done ? 0 : seg(q2, 0, .12),
                        'blur(' + (7 * (1 - seg(q2, 0, .6))) + 'px)', { clipPath: 'inset(' + (i / nb.sls.length * 100) + '% 0 ' + (100 - (i + 1) / nb.sls.length * 100) + '% 0)' });
                }
                fla = bump(p, .88, .05) * .6;
                break;
            case 'glitch':  // شرائح تتخربط وألوان تنفصل، وبعدين يثبت بومضة
                var fr = Math.floor(t * 24), j = 1 - seg(p, 0, .85);
                mainOp = p >= .85 ? 1 : 0;
                for (i = 0; i < nb.sls.length; i++) {
                    var on = hash(fr * 7 + i) > .25 * j;
                    stl(nb.sls[i], 'translateX(' + ((hash(fr * 13 + i) - .5) * 220 * j) + 'px)', p < .85 && on ? seg(p, 0, .05) : 0, '',
                        { clipPath: 'inset(' + (i / nb.sls.length * 100) + '% 0 ' + (100 - (i + 1) / nb.sls.length * 100) + '% 0)' });
                }
                stl(nb.rgb[0], 'translate(' + (-(8 + hash(fr) * 30) * j) + 'px,' + ((hash(fr + 1) - .5) * 14 * j) + 'px)', .85 * j * (hash(fr + 2) > .2 ? 1 : 0));
                stl(nb.rgb[1], 'translate(' + ((8 + hash(fr + 3) * 30) * j) + 'px,' + ((hash(fr + 4) - .5) * 14 * j) + 'px)', .85 * j * (hash(fr + 5) > .2 ? 1 : 0));
                fl = 'brightness(' + (1 + 1.8 * bump(p, .88, .05)) + ')';
                fla = bump(p, .87, .04) * .7;
                break;
        }
        if (lt < 0) op = 0;
        if (nb.ns.anim !== 'drop') nb.nm.style.transformOrigin = '';
        stl(nb.nm, tr, op, fl);
        nb.main.style.opacity = mainOp;
        if (done) for (i = 0; i < nb.sls.length; i++) nb.sls[i].style.opacity = 0;
        if (done || lt < 0) { for (i = 0; i < nb.rgb.length; i++) nb.rgb[i].style.opacity = 0; if (nb.ol) nb.ol.style.opacity = 0; }
        stl(nb.flare, flaT, lt < 0 || done ? 0 : fla);
        stl(nb.streak, 'translateX(' + stkX + 'px) scaleY(' + stkS + ')', lt < 0 ? 0 : stk, '', { left: '0' });
        if (nb.ring) { nb.ring.style.opacity = lt < 0 ? 0 : ring; nb.ring.style.transform = 'scale(' + ringS + ')'; }
        for (i = 0; i < nb.pts.length; i++) {
            var v = pt && lt >= 0 && !done ? pt(i) : null;
            if (!v || v[2] <= 0) { nb.pts[i].style.opacity = 0; continue; }
            nb.pts[i].style.opacity = v[2];
            nb.pts[i].style.transform = 'translate(' + v[0].toFixed(1) + 'px,' + v[1].toFixed(1) + 'px) scale(' + Math.max(.1, v[3]) + ')';
        }
        // لمعة تمر على الاسم مرة وحدة بعد ما يستقر
        var g2 = seg(lt - A.d, 0, NAME_GLOSS);
        if (nb.gloss) {
            nb.gloss.style.opacity = g2 > 0 && g2 < 1 ? 1 : 0;
            nb.gloss.style.backgroundPosition = (nb.ltr ? -40 + 180 * easeInOut(g2) : 140 - 180 * easeInOut(g2)) + '% 0';
        }
        // الصورة تطلع قبل الاسم بشوي، بحركة «بوب» خفيفة
        if (nb.av) {
            var pa = clamp((t - nb.t0 + .15) / .45);
            nb.av.style.opacity = seg(pa, 0, .3);
            nb.av.style.transform = 'scale(' + (pa >= 1 ? 1 : backOut(pa) * .9 + .1 * pa) + ')';
        }
    }

    /** الاسم يبدأ بحرف لاتيني (قبل أي حرف عربي)؟ — لاتجاه حركتي الكتابة والدخول من الجنب. */
    function isLtrName(t) { var m = /[A-Za-z\u00C0-\u024F]|[\u0590-\u08FF\uFB1D-\uFEFC]/.exec(t || ''); return !!m && /[A-Za-z\u00C0-\u024F]/.test(m[0]); }

    /** يركّب بلوك الاسم بالمرجع o (بعد build). */
    function attachName(o, player, ns) {
        var nb = o.card.querySelector('.agp-nb');
        if (!nb) return;
        o.nb = {
            ns: ns, t0: MODEL_REVEAL[o.key] || .5,
            nm: nb.querySelector('.agp-nb-nm'), av: nb.querySelector('.agp-nb-av'), ring: nb.querySelector('.agp-nb-ring'),
            main: nb.querySelector('.agp-nb-main'), sls: nb.querySelectorAll('.agp-nb-sl'), rgb: nb.querySelectorAll('.agp-nb-rgb'),
            ol: nb.querySelector('.agp-nb-ol'), gloss: nb.querySelector('.agp-nb-gloss'), streak: nb.querySelector('.agp-nb-streak'),
            flare: nb.querySelector('.agp-nb-flare'), pts: nb.querySelectorAll('.agp-nb-pts i'),
            ltr: isLtrName(nb.querySelector('.agp-nb-t').textContent)
        };
        nameFrame(o, 0);
    }
    /**
     * معاينة ثابتة (للبروفايل): شكل الدخولية لحظة ما يستقر الاسم، مصغّرة بعرض el.
     * player = {name, avatarUrl, entrance:{templateKey, color, entranceText, nameStyle}}.
     * ترجّع {resize} لو تغيّر عرض el.
     */
    function renderPreview(el, player) {
        injectStyles();
        var e = player.entrance || {}, key = MODELS[e.templateKey] ? e.templateKey : 'royal', M = MODELS[key];
        var col = resolveColor(key, e.color), ns = nameStyleOf(key, e.nameStyle);
        el.innerHTML = '<div class="agp-ent-pv" style="position:relative;overflow:hidden;width:100%;aspect-ratio:16/9;border-radius:14px;background:' + M.dim + ',#05030a">' +
            '<div class="agp-ent-pv-st agp-ent-' + key + ' agp-ent-c-' + col.cls + '" style="position:absolute;left:0;top:0;width:1280px;height:720px;transform-origin:0 0;font-family:Cairo,sans-serif;direction:rtl">' +
            '<div class="agp-ent-card" style="opacity:1"><div class="agp-ent-card-in agp-nb-in">' + nameHtml(player, ns, col.glow) + '</div></div>' +
            '<div class="agp-ent-title" style="opacity:1"><div class="agp-ent-tag">' + esc(M.tag) + '</div>' +
            '<div class="agp-ent-msg" style="opacity:1">' + esc(e.entranceText || '') + '</div></div></div></div>';
        var st = el.querySelector('.agp-ent-pv-st');
        var o = { card: st.querySelector('.agp-ent-card'), key: key };
        attachName(o, player, ns);
        nameFrame(o, 99);   // الحالة النهائية بعد حركة الظهور
        var resize = function () { st.style.transform = 'scale(' + ((el.clientWidth || 320) / 1280) + ')'; };
        resize(); fitName(o);
        loadNameFont(ns.font, o.nb && o.nb.nm.textContent).then(function () { fitName(o); });
        return { resize: resize };
    }

    /** الأسماء الطويلة تصغر عشان ما تنقص من أطراف الشاشة. */
    function fitName(o) {
        if (!o.nb) return;
        var t = o.nb.nm.querySelector('.agp-nb-t'), blk = o.card.querySelector('.agp-nb');
        var room = 1220 - (o.nb.av && /right|left/.test(blk.className) ? 220 : 0);
        var w = t.scrollWidth;
        if (w > room) o.nb.nm.querySelectorAll('.agp-nb-t').forEach(function (x) { x.style.fontSize = (parseFloat(getComputedStyle(x).fontSize) * room / w) + 'px'; });
        // وبالطول: الاسم مع الصورة لازم يدخلون بمساحة البطاقة، وإلا الصورة تطلع برا الشاشة فوق
        var over = blk.offsetHeight - 530, nh = o.nb.nm.offsetHeight;
        if (over > 0 && nh > over) {
            var k = (nh - over) / nh;
            o.nb.nm.querySelectorAll('.agp-nb-t').forEach(function (x) { x.style.fontSize = (parseFloat(getComputedStyle(x).fontSize) * k) + 'px'; });
        }
        // مكان الاسم (فوق/تحت): نزيحه بقدر المساحة الفاضية بس، عشان ما يطلع شي برا البطاقة
        var want = /agp-nb-pos-up/.test(blk.className) ? -110 : /agp-nb-pos-down/.test(blk.className) ? 80 : 0;
        if (want) {
            var free = Math.max(0, (576 - blk.offsetHeight) / 2 - 8);
            blk.style.transform = 'translateY(' + (want < 0 ? -Math.min(-want, free) : Math.min(want, free)) + 'px)';
        }
    }

    // ---------------------------------------------------------------- min tier: glow + light sparkles (no video)
    function buildMinFx(o) {
        if (o.minfx) return;
        var back = o.root.querySelector('.agp-ent-back');
        var glow = document.createElement('div');
        glow.className = 'agp-ent-glow';
        glow.style.background = 'radial-gradient(ellipse at 50% 42%, rgba(' + o.glow + ',.55), rgba(' + o.glow + ',.18) 38%, transparent 68%)';
        var cv = document.createElement('canvas');
        cv.className = 'agp-ent-spark'; cv.width = 640; cv.height = 360;   // نص الدقة وتتكبّر بالـCSS — رخيصة
        back.appendChild(glow); back.appendChild(cv);
        var dots = [];
        for (var i = 0; i < 40; i++) dots.push({ x: hash(i * 3.1) * 640, y: 360 + hash(i * 7.7) * 60, v: 40 + hash(i * 1.3) * 70, r: 1 + hash(i * 5.9) * 2.2, d: hash(i * 2.2) * 1.5 });
        o.minfx = { glow: glow, g: cv.getContext('2d'), dots: dots };
    }
    function drawMinFx(o, t) {
        var m = o.minfx, a = seg(t, .1, .6) * (1 - seg(t, 3.4, 3.9)), g = m.g;
        m.glow.style.opacity = a * (.75 + .25 * Math.sin(t * 3));
        g.clearRect(0, 0, 640, 360);
        g.fillStyle = 'rgb(' + o.glow + ')';
        for (var i = 0; i < m.dots.length; i++) {
            var p = m.dots[i], tt = t - p.d; if (tt < 0) continue;
            var y = p.y - p.v * tt, x = p.x + 8 * Math.sin(tt * 2 + i);
            g.globalAlpha = a * clamp(.9 - tt / 4) * (.5 + .5 * Math.sin(tt * 6 + i));
            g.beginPath(); g.arc(x, y, p.r, 0, 7); g.fill();
        }
        g.globalAlpha = 1;
    }

    /** ينزّل الدخولية الشغّالة لمستوى أخف بنفس اللحظة (والجاية بنفس الجلسة تبدأ منه). */
    function applyTier(o, tier) {
        o.tier = tier;
        o.root.setAttribute('data-tier', tier);
        o.vids = o.vids.filter(function (x) {
            if (tier === 'lite' && x.L.lite) return true;
            try { x.v.pause(); x.v.removeAttribute('src'); x.v.innerHTML = ''; } catch (e) { /* ignore */ }
            if (x.v.parentNode) x.v.parentNode.removeChild(x.v);
            return false;
        });
        if (o.notes) o.notes.parts = o.notes.parts.slice(0, NOTES_COUNT[tier]);
        if (tier === 'min') {
            if (o.bfs) { o.bfs.forEach(function (el) { el.style.display = 'none'; }); o.trail.clearRect(0, 0, 1280, 720); o.bfs = null; }
            if (!o.notes) buildMinFx(o);
        }
    }
    function degrade(o) {
        var next = TIERS[TIERS.indexOf(o.tier) + 1];
        if (!next || next === 'min') return;   // أخف شي تلقائياً lite (فيه فيديو ملوّن)
        applyTier(o, next);
        rememberTier(next);
        AGP.log('AGP Entrance: slow device — switched to ' + next);
    }
    function shake(o, t, amp) { o.world.style.transform = amp > .3 ? 'translate(' + ((hash(t * 997) - .5) * amp * 2) + 'px,' + ((hash(t * 991 + 7) - .5) * amp * 2) + 'px)' : 'none'; }
    function flash(o, op, rgb) { o.flash.style.opacity = op; o.flash.style.background = 'radial-gradient(circle at 50% 42%, rgba(255,255,255,1), rgba(' + rgb + ',.5) 35%, transparent 70%)'; }

    // ---------------------------------------------------------------- الدخوليات الفخمة: رسم اللوحتين (640×360)
    function spriteOf(o) {   // نقطة نور ناعمة بلون الدخولية، ترتسم مرة وحدة وتنسخ
        if (o._spr) return o._spr;
        var c = document.createElement('canvas'); c.width = c.height = 32;
        var g = c.getContext('2d'), gr = g.createRadialGradient(16, 16, 0, 16, 16, 16);
        gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(.22, 'rgba(' + o.glow + ',.75)'); gr.addColorStop(1, 'rgba(' + o.glow + ',0)');
        g.fillStyle = gr; g.fillRect(0, 0, 32, 32);
        return (o._spr = c);
    }
    function lighten(rgb, k) { return rgbArr(rgb).map(function (v) { return Math.round(v + (255 - v) * k); }).join(','); }
    function glint(g, x, y, r, a, rot, disp) {   // لمعة ألماس: هالة + نجمة رباعية، ومع disp تفرّق ألوان خفيف
        if (a <= 0) return;
        var b = g.createRadialGradient(x, y, 0, x, y, r);
        b.addColorStop(0, 'rgba(255,255,255,' + a + ')'); b.addColorStop(.18, 'rgba(235,245,255,' + (.45 * a) + ')'); b.addColorStop(1, 'rgba(200,220,255,0)');
        g.fillStyle = b; g.fillRect(x - r, y - r, 2 * r, 2 * r);
        g.save(); g.translate(x, y); g.rotate(rot);
        var rays = disp ? [[0, '255,255,255', 1], [1.1, '255,120,150', .45], [-1.1, '120,170,255', .45]] : [[0, '255,255,255', 1]];
        for (var k = 0; k < 2; k++) {
            if (k) g.rotate(Math.PI / 2);
            var len = r * (k ? 1.5 : 2.4);
            for (var d = 0; d < rays.length; d++) {
                var ln = g.createLinearGradient(-len, 0, len, 0), c = rays[d][1], al = a * rays[d][2];
                ln.addColorStop(0, 'rgba(' + c + ',0)'); ln.addColorStop(.5, 'rgba(' + c + ',' + al + ')'); ln.addColorStop(1, 'rgba(' + c + ',0)');
                g.fillStyle = ln; g.fillRect(-len, rays[d][0] - .6, 2 * len, 1.2);
            }
        }
        g.restore();
    }
    function seeded(o, n, make) { if (!o._pts) { o._pts = []; for (var i = 0; i < n; i++) o._pts.push(make(i)); } return o._pts; }
    var FX = {
        silk: function (o, t) {
            var g = o.cb, hot = lighten(o.glow, .6), out = 1 - seg(t, 3.35, 3.9);
            g.clearRect(0, 0, 640, 360); g.globalCompositeOperation = 'lighter';
            var RB = [[215, 30, .010, .7, 0, 70], [262, 22, .013, .55, 2.1, 46], [150, 34, .008, .9, 4.2, 40]];
            for (var r = 0; r < RB.length; r++) {
                var B = RB[r], pr = easeInOut(seg(t, .05 + r * .18, 1.5 + r * .18)), x0 = 660 - pr * 720, a = .95 * out * seg(t, .05 + r * .18, .4 + r * .18);
                if (a <= 0) continue;
                for (var j = 0; j <= 26; j++) {   // خيوط كثيرة متقاربة = قماش، ولمعة الحرير بالنص وعند الالتواء
                    var f = j / 26, sheen = Math.pow(Math.sin(Math.PI * f), 3);
                    g.strokeStyle = 'rgba(' + (j === 13 ? '255,255,255' : hot) + ',' + (a * (.025 + .085 * sheen + (j === 13 ? .05 : 0))) + ')';
                    g.lineWidth = 2.4;
                    g.beginPath();
                    for (var x = 660; x >= x0; x -= 10) {
                        var y = B[0] + B[1] * Math.sin(x * B[2] + t * B[3] + B[4]) + (f - .5) * B[5] * Math.cos(x * .008 + t * .8 + B[4] * 2);
                        if (x === 660) g.moveTo(x, y); else g.lineTo(x, y);
                    }
                    g.stroke();
                }
            }
            g.globalCompositeOperation = 'source-over';
        },
        crystal: function (o, t) {
            var g = o.cb, out = 1 - seg(t, 3.35, 3.9);
            g.clearRect(0, 0, 640, 360); g.globalCompositeOperation = 'lighter';
            // تسربات ضوء بألوان الطيف (منشور) تمر مايلة ببطء
            for (var k = 0; k < 2; k++) {
                var cx = -160 + 960 * easeInOut(seg(t, .15 + k * .9, 2.6 + k * .9)), a = .11 * out * (k ? .8 : 1);
                if (cx < -150 || cx > 790) continue;
                g.save(); g.translate(cx, 180); g.rotate(-.42);
                var lg = g.createLinearGradient(-80, 0, 80, 0);
                [[0, '255,255,255', 0], [.18, '255,90,110', a], [.34, '255,210,90', a], [.5, '120,255,170', a], [.66, '90,170,255', a], [.82, '185,120,255', a], [1, '255,255,255', 0]]
                    .forEach(function (s2) { lg.addColorStop(s2[0], 'rgba(' + s2[1] + ',' + s2[2] + ')'); });
                g.fillStyle = lg; g.fillRect(-80, -420, 160, 840); g.restore();
            }
            // لمعات ألماس على الاسم وحوله، وحدة ورا الثانية
            var f = o.cf; f.clearRect(0, 0, 640, 360); f.globalCompositeOperation = 'lighter';
            var P = seeded(o, 16, function (i) { return { x: 150 + hash(i * 3.7 + 1) * 340, y: 120 + hash(i * 5.1 + 2) * 120, r: 10 + hash(i * 2.3 + 3) * 14, t: .95 + i * .16 + hash(i + 9) * .1 }; });
            for (var i = 0; i < P.length; i++) {
                var u = seg(t, P[i].t, P[i].t + .6);
                if (u > 0 && u < 1) glint(f, P[i].x, P[i].y, P[i].r, Math.pow(Math.sin(Math.PI * u), 2) * out, u * .8, true);
            }
            glint(f, 320, 170, 60 * bump(t, 1.0, .12) + 1, .9 * bump(t, 1.0, .12), .3, true);   // ومضة كبيرة لما يظهر
            g.globalCompositeOperation = 'source-over'; f.globalCompositeOperation = 'source-over';
        },
        stardust: function (o, t) {
            var g = o.cb, spr = spriteOf(o), out = 1 - seg(t, 3.35, 3.9), N = o.tier === 'full' ? 260 : 150;
            g.clearRect(0, 0, 640, 360); g.globalCompositeOperation = 'lighter';
            var P = seeded(o, N, function (i) {
                var u = hash(i * 1.7 + 1), v = hash(i * 2.9 + 2);
                return { sx: -40 + u * 720, sy: -40 + v * 440, tx: 140 + hash(i * 3.3 + 3) * 360, ty: 190 + (hash(i * 4.4 + 4) + hash(i * 6.1 + 5) - 1) * 48,
                         d: hash(i * 5.5 + 6) * .4, s: .35 + hash(i * 7.3 + 7) * .9, ph: hash(i * 8.1 + 8) * 6.28, dir: hash(i + 11) > .5 ? 1 : -1, life: 1 + hash(i * 9.7 + 9) * 2.2 };
            });
            for (var i = 0; i < P.length; i++) {
                var p = P[i], k = easeInOut(seg(t, .1 + p.d, .95 + p.d)), sw = Math.sin(Math.PI * k) * 55 * p.dir;
                var dx = p.tx - p.sx, dy = p.ty - p.sy, L = Math.sqrt(dx * dx + dy * dy) || 1;
                var x = p.sx + dx * k - dy / L * sw, y = p.sy + dy * k + dx / L * sw;
                var after = t - 1.15;
                if (after > 0) { x += Math.cos(p.ph) * after * 22; y += Math.sin(p.ph) * after * 14 - after * 6; }
                var a = seg(t, p.d, p.d + .35) * (after > 0 ? 1 - .85 * seg(after, 0, p.life) : 1) * (.65 + .35 * Math.sin(t * 7 + p.ph)) * out;
                if (a <= .01) continue;
                var sz = 9 * p.s * (1 + .6 * bump(t, 1.12, .1));
                g.globalAlpha = a; g.drawImage(spr, x - sz / 2, y - sz / 2, sz, sz);
            }
            g.globalAlpha = 1;
            var bl = bump(t, 1.12, .14);   // توهّج لما تكتمل
            if (bl > .02) { var gr = g.createRadialGradient(320, 190, 0, 320, 190, 260); gr.addColorStop(0, 'rgba(' + lighten(o.glow, .5) + ',' + (.35 * bl) + ')'); gr.addColorStop(1, 'rgba(' + o.glow + ',0)'); g.fillStyle = gr; g.fillRect(0, 0, 640, 360); }
            g.globalCompositeOperation = 'source-over';
        },
        velvet: function (o, t) {
            var g = o.cb, spr = spriteOf(o), out = 1 - seg(t, 3.35, 3.9);
            g.clearRect(0, 0, 640, 360); g.globalCompositeOperation = 'lighter';
            // هالة قمر خفيفة فوق يمين
            var mg = g.createRadialGradient(540, 40, 0, 540, 40, 170);
            mg.addColorStop(0, 'rgba(' + lighten(o.glow, .6) + ',' + (.16 * seg(t, 0, .8) * out) + ')'); mg.addColorStop(1, 'rgba(' + o.glow + ',0)');
            g.fillStyle = mg; g.fillRect(340, 0, 300, 220);
            var S = seeded(o, 170, function (i) { return { x: hash(i * 1.3 + 1) * 660, y: hash(i * 2.1 + 2) * 300, z: .3 + hash(i * 3.1 + 3) * .7, ph: hash(i * 4.7 + 4) * 6.28, sp: 1.5 + hash(i * 5.9 + 5) * 4 }; });
            for (var i = 0; i < S.length; i++) {
                var st = S[i], a = seg(t, .05 + st.z * .4, .6 + st.z * .4) * out * (.35 + .65 * Math.pow(.5 + .5 * Math.sin(t * st.sp + st.ph), 2)) * st.z;
                var sz = 2 + 7 * st.z * st.z, x = st.x - t * 4 * st.z;
                g.globalAlpha = a; g.drawImage(spr, x - sz / 2, st.y - sz / 2, sz, sz);
            }
            g.globalAlpha = 1;
            // شهابين: واحد قبل الاسم وواحد بعده
            [[.45, 620, 20, 250, 130], [2.3, 560, 60, 330, 120]].forEach(function (M) {
                var u = seg(t, M[0], M[0] + .75);
                if (u <= 0 || u >= 1) return;
                var e = cubicOut(u), hx = M[1] + (M[3] - M[1]) * e, hy = M[2] + (M[4] - M[2]) * e;
                var ang = Math.atan2(M[4] - M[2], M[3] - M[1]), tl = 120 * Math.sin(Math.PI * Math.min(1, u * 1.4)), a = Math.sin(Math.PI * u) * out;
                var tx = hx - Math.cos(ang) * tl, ty = hy - Math.sin(ang) * tl, ln = g.createLinearGradient(hx, hy, tx, ty);
                ln.addColorStop(0, 'rgba(255,255,255,' + a + ')'); ln.addColorStop(.3, 'rgba(' + lighten(o.glow, .4) + ',' + (.5 * a) + ')'); ln.addColorStop(1, 'rgba(' + o.glow + ',0)');
                g.strokeStyle = ln; g.lineWidth = 1.8; g.lineCap = 'round'; g.beginPath(); g.moveTo(hx, hy); g.lineTo(tx, ty); g.stroke();
                g.globalAlpha = a; g.drawImage(spr, hx - 9, hy - 9, 18, 18); g.globalAlpha = 1;
            });
            g.globalCompositeOperation = 'source-over';
        }
    };
    // حركة هادئة مشتركة: الاسم يطلع بنعومة بوقت R ويبقى، والعنوان بعده
    function gentle(o, t) {
        var M = MODELS[o.key], R0 = M.reveal;
        o.dim.style.opacity = seg(t, 0, .45) * (1 - seg(t, 3.55, 4));
        if (o.cb && o.tier !== 'min') FX[o.key](o, t);
        var ci = cubicOut(seg(t, R0, R0 + .9)), co = seg(t, 3.15, 3.55);
        card(o, 0, (1 - ci) * 14 - co * 6, (.98 + .02 * ci) * (1 + .012 * seg(t, R0 + .9, 3.15)),
             'blur(' + (co * 6) + 'px) drop-shadow(0 0 26px rgba(' + o.glow + ',.35))', seg(t, R0 - .05, R0 + .05) * (1 - co));
        shake(o, t, 0);
        flash(o, .16 * bump(t, R0 + .1, .25), o.glow);
        title(o, t, R0 + .5, 3.05, 14);
    }

    var RUN = {
        silk: gentle, crystal: gentle, stardust: gentle, velvet: gentle,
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
            if (o.bfs) drawButterflies(o.bfs, o.trail, t, o.tier !== 'full');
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
        }
    };

    // ---------------------------------------------------------------- building + playing one entrance
    function build(player, key, col, tier) {
        injectStyles();
        var M = MODELS[key], glow = col.glow, ns = nameStyleOf(key, player.entrance && player.entrance.nameStyle);
        var root = document.createElement('div');
        root.className = 'agp-ent agp-ent-' + key + ' agp-ent-c-' + col.cls;
        root.innerHTML =
            '<div class="agp-ent-dim" style="background:' + M.dim + '"></div>' +
            '<div class="agp-ent-stage"><div class="agp-ent-world">' +
            '<div class="agp-ent-back"></div>' +
            (M.notes ? '<canvas class="agp-ent-notecv"></canvas>' : '') +
            (M.cv ? '<canvas class="agp-ent-cvb" width="640" height="360"></canvas>' : '') +
            '<div class="agp-ent-card"><div class="agp-ent-card-in agp-nb-in">' + nameHtml(player, ns, glow) + '</div></div>' +
            '<div class="agp-ent-title"><div class="agp-ent-tag">' + esc(M.tag) + '</div>' +
            '<div class="agp-ent-name" style="text-shadow:0 0 24px rgba(' + glow + ',.75),0 4px 12px rgba(0,0,0,.8)">' + esc(player.name || '') + '</div>' +
            '<div class="agp-ent-msg">' + esc((player.entrance && player.entrance.entranceText) || '') + '</div></div>' +
            '<div class="agp-ent-front"></div>' +
            (M.cv ? '<canvas class="agp-ent-cvf" width="640" height="360"></canvas>' : '') +
            (M.butterflies ? '<canvas class="agp-ent-trail" width="1280" height="720"></canvas><div class="agp-ent-bfs"></div>' : '') +
            '<div class="agp-ent-flash"></div></div></div>';
        var q = function (c) { return root.querySelector('.agp-ent-' + c); };
        var o = { root: root, key: key, glow: glow, dim: q('dim'), stage: q('stage'), world: q('world'), card: q('card'), title: q('title'), tag: q('tag'), name: q('name'), msg: q('msg'), flash: q('flash'), vids: [], tier: tier };
        root.setAttribute('data-tier', tier);
        attachName(o, player, ns);
        M.layers.forEach(function (L) {
            if (tier === 'min' || (tier === 'lite' && !L.lite)) return;   // الطبقات حسب مستوى الجهاز
            var v = document.createElement('video');
            v.className = 'agp-ent-fx'; v.muted = true; v.playsInline = true; v.preload = 'auto';
            v.setAttribute('muted', ''); v.setAttribute('playsinline', '');
            var vsrc = ASSETS + (L.dir || key) + '/' + L.n;   // dir: طبقة مستعارة من دخولية ثانية
            v.innerHTML = '<source src="' + vsrc + '.mp4" type="video/mp4"><source src="' + vsrc + '.webm" type="video/webm">';
            v.style.filter = layerFilter(L, col.target);
            q(L.z).appendChild(v);
            o.vids.push({ L: L, v: v, started: false });
        });
        if (M.butterflies && tier !== 'min') {
            var shift = typeof col.target === 'number' ? col.target - 328 : 0;
            o.bfs = buildButterflies(q('bfs'), shift);
            o.trail = q('trail').getContext('2d');
            if (shift) q('trail').style.filter = 'hue-rotate(' + shift + 'deg)';
        }
        if (M.notes) buildNotes(o);
        if (M.cv) { o.cb = q('cvb').getContext('2d'); o.cf = q('cvf').getContext('2d'); }
        if (tier === 'min' && !M.notes) buildMinFx(o);   // النوتات مرسومة بالكود أصلاً، ما تحتاج بديل
        // gain بالكتالوج يخفّض صوت الدخولية نفسها (نيترو نص، العاصفة أعلى أصلاً فـ35%)، وفوقه
        // مستوى الصوت من إعدادات صاحب الدخولية (entrance.volume 0–100، الافتراضي 100) — 0 = بدون صوت.
        var vol = player.entrance && player.entrance.volume !== undefined && player.entrance.volume !== null ? Number(player.entrance.volume) : 100;
        if (isNaN(vol)) vol = 100;
        if (M.sound && vol > 0) { o.audio = new Audio(ASSETS + key + '/' + M.sound); o.audio.preload = 'auto'; o.audio.volume = Math.max(0, Math.min(1, vol / 100)) * (M.gain || 1);
            // آيباد/آيفون: الصوت ما يشتغل إلا لو بدأ بنفس ضغطة الزر — نفتحه صامت هنا ونشغّله بعدين
            if (player.unlockAudio) { var au = o.audio; au.muted = true; try { var up = au.play(); if (up && up.then) up.then(function () { if (!o.soundOn) { au.pause(); au.currentTime = 0; } au.muted = false; }, function () { au.muted = false; }); else au.muted = false; } catch (err) { au.muted = false; } } }
        return o;
    }

    // الصفحات اللي تكبّر نفسها بـ body{zoom} على الشاشات الكبيرة (المتجر والرئيسية):
    // الدخولية داخل body فتتكبّر معها، فنقسم على التكبير عشان ما تتكبّر مرتين.
    function pageZoom() {
        var z = 1;
        [document.documentElement, document.body].forEach(function (el) {
            if (!el) return;
            var v = parseFloat(getComputedStyle(el).zoom);
            if (v > 0 && isFinite(v)) z *= v;
        });
        return z;
    }

    function fit(o) {
        var s = Math.min(window.innerWidth / 1280, window.innerHeight / 720) / pageZoom();
        o.stage.style.transform = 'scale(' + s + ')';
    }

    function whenReady(o, cb) {
        var left = o.vids.length + 1, done = false;
        var go = function () { if (!done) { done = true; cb(); } };
        var ok0 = function () { if (--left <= 0) go(); };
        if (o.fontReady) o.fontReady.then(ok0, ok0); else ok0();
        o.vids.forEach(function (x) {
            var ok = function () { if (--left <= 0) go(); };
            if (x.v.readyState >= 3) ok(); else { x.v.addEventListener('canplaythrough', ok, { once: true }); x.v.addEventListener('error', ok, { once: true }); }
        });
        setTimeout(go, o.vids.length ? 3000 : 2000);   // slow connection: start anyway, late clips just join in
    }

    function run(player, done) {
        var e = player.entrance || {}, key = e.templateKey;
        // player.quality (اختياري): مستوى البداية لصفحة معيّنة (المتجر يعرضها كاملة). يبقى
        // ينزل لحاله لو الجهاز يعلّق، ويحترم مستوى أخف انحفظ بنفس الجلسة.
        var start = TIERS.indexOf(player.quality) >= 0 && !forcedTier() ? worse(player.quality, sessionTier()) : currentTier();
        var o = build(player, key, resolveColor(key, e.color), start);
        document.body.appendChild(o.root);
        fit(o);
        fitName(o);
        // long names shrink to fit the stage instead of being cut
        var nw = o.name.scrollWidth;
        if (nw > 1100) o.name.style.fontSize = Math.max(34, parseFloat(getComputedStyle(o.name).fontSize) * 1100 / nw) + 'px';
        var onResize = function () { fit(o); };
        window.addEventListener('resize', onResize);
        // خط الاسم: ننتظره (بحد أقصى ثانيتين داخل whenReady) عشان ما يطلع بخط ثاني ثم يتغيّر
        o.fontReady = loadNameFont(o.nb && o.nb.ns.font, o.nb && o.nb.nm.textContent).then(function () { fitName(o); });
        whenReady(o, function () {
            var t0 = performance.now(), lastNow = t0, slow = { sum: 0, n: 0, check: 0 }, locked = !!forcedTier();
            if (o.audio) { o.soundOn = true; o.audio.muted = false; try { if (o.audio.currentTime > 0.3) o.audio.currentTime = 0; var p = o.audio.play(); if (p && p.catch) p.catch(function () {}); } catch (err) { /* autoplay blocked */ } }
            (function frame() {
                var now = performance.now(), t = (now - t0) / 1000, dt = now - lastNow;
                lastNow = now;
                // قياس السلاسة: متوسط زمن الإطار بنافذة القياس؛ لو يعلّق تنزل مستوى (والتبويب المخفي ما ينحسب)
                var win = CHECKS[slow.check];
                if (win && !locked && !document.hidden) {
                    if (t >= win[0] && t < win[1]) { slow.sum += dt; slow.n++; }
                    else if (t >= win[1]) {
                        if (slow.n >= 6 && slow.sum / slow.n > SLOW_FRAME_MS) degrade(o);
                        slow = { sum: 0, n: 0, check: slow.check + 1 };
                    }
                }
                if (o.minfx) drawMinFx(o, t);
                o.vids.forEach(function (x) {
                    var L = x.L, on = t >= L.t0 && t <= L.t1;
                    if (on && !x.started) { x.started = true; try { x.v.currentTime = 0; var pp = x.v.play(); if (pp && pp.catch) pp.catch(function () {}); } catch (err) { /* ignore */ } }
                    var a = on ? Math.min(seg(t, L.t0, L.t0 + L.fi), 1 - seg(t, L.t1 - L.fo, L.t1)) * L.op : 0;
                    x.v.style.opacity = a;
                    if (L.s) x.v.style.transform = 'scale(' + L.s(t - L.t0) + ')';
                    if (t > L.t1 && !x.v.paused) x.v.pause();
                });
                RUN[key](o, t);
                nameFrame(o, t);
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
    //  - صفحات اللوبي: بس لما التعليق يدخّل اللاعب اللوبي (كلمة الدخول).
    //    لو انطرد/طلع ورجع بكلمة الدخول تطلع له من جديد.
    //  - ألعاب الشِل: كل player:joined حقيقي.
    // ودردشة لاعب موجود باللوبي ما تكررها.
    var _queue = [], _busy = false, _seen = {};
    var SEEN_KEY = 'agp-entrance-seen';
    var SAME_JOIN_GUARD_MS = 3000;   // نفس الحدث يوصل مرتين (تعليق + انضمام) — ما تنعرض مرتين
    function signature(p) { var e = p.entrance || {}; return [e.templateKey, e.color || '', e.entranceText || '', JSON.stringify(e.nameStyle || null)].join('|'); }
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
        // تشتغل بس لو هذا التعليق دخّل اللاعب اللوبي فعلاً (كتب كلمة الدخول): اسمه ما كان
        // باللوبي قبل التعليق وصار موجود بعده. الدردشة العادية ما تشغّلها أبداً.
        var before = nameShown(payload.name);
        if (before) return;
        setTimeout(function () { if (nameShown(payload.name)) play(payload, { rejoin: true }); }, 700);
    });

    AGP.entrance = {
        play: play,
        /** Plays right away for previews (profile page): no once-per-player rule. */
        preview: function (player) { if (!valid(player)) return false; _queue.push(player); next(); return true; },
        /** مستوى الأداء اللي تبدأ فيه الدخولية الجاية: 'full' | 'lite' | 'min'. */
        quality: currentTier,
        models: function () { return Object.keys(MODELS).map(function (k) { return { key: k, colors: Object.keys(COLORS[k]) }; }); },
        /** خيارات تخصيص الاسم (للبروفايل): الخطوط وطرق الكتابة والظهور والأماكن والحجم. */
        nameOptions: function () {
            var list = function (o, f) { return Object.keys(o).map(function (k) { return f(k, o[k]); }); };
            return {
                fonts: list(NAME_FONTS, function (k, v) { return { key: k, label: v.label, family: v.css, weight: v.w }; }),
                styles: list(NAME_STYLES, function (k, v) { return { key: k, label: v }; }),
                anims: list(NAME_ANIMS, function (k, v) { return { key: k, label: v.label }; }),
                avatarPos: list(NAME_AV_POS, function (k, v) { return { key: k, label: v }; }),
                namePos: list(NAME_POS, function (k, v) { return { key: k, label: v }; }),
                sizeMin: NAME_SIZE_MIN, sizeMax: NAME_SIZE_MAX, textMax: NAME_TEXT_MAX,
                defaults: function (key) { return nameStyleOf(key, null); }
            };
        },
        loadNameFont: loadNameFont,
        renderPreview: renderPreview
    };
    // Kept for js/agp-game-shell.js (the old small badges are gone; the full-screen entrance replaces them).
    AGP.playerEntrance = { syncSettled: function () {} };

    AGP.log('AGP Entrance loaded (9 entrances: nitro/royal/princess/storm/notes/silk/crystal/stardust/velvet).');

}(window.AymanGamesPlatform));
