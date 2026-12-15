/**
 * «جرّب بلعبة حقيقية» — وضع تجربة التصاميم المرفوعة (admin-designs.html).
 *
 * صفحة الرفع تحفظ التصميم اللي تشتغل عليه (إطار / بطاقة إقصاء / بطاقة فوز)
 * بـlocalStorage 'agp:design-test-payload' وتفتح لوبي روليت الإقصاء
 * بـ?designTest=1. هذا الملف (يُحمَّل بعد er-platform.js) يحوّل اللعبة لوضع تجربة:
 *  - ما يتصل بالبث، ومفاتيح الإعدادات واللاعبين منفصلة (er2-test-*) فما يلمس
 *    مباراة الستريمر الحقيقية.
 *  - لاعبين وهميين (معرّفاتهم test:<n>، فما تنحسب نقاط) لابسين التصميم، يدخلون
 *    اللوبي بكلمة الدخول، وباللعبة صاحب الدور يكتب رقم لاعب بالشات زي البث.
 *  - شريط صغير يوضح إنها تجربة، وزر «إنهاء التجربة».
 * الوضع يبقى بنفس التبويب (sessionStorage) لين ينتهي.
 */
(function () {
    'use strict';

    var AGP = window.AymanGamesPlatform || {};
    var FLAG = 'agp:design-test', PAYLOAD = 'agp:design-test-payload';
    var on = false;
    try {
        if (/[?&]designTest=1(&|$)/.test(location.search)) sessionStorage.setItem(FLAG, '1');
        on = sessionStorage.getItem(FLAG) === '1';
    } catch (e) { on = false; }
    if (!on) return;

    var payload = null;
    try { payload = JSON.parse(localStorage.getItem(PAYLOAD) || 'null'); } catch (e) { payload = null; }

    var NAMES = ['سارة', 'فهد', 'نورة', 'خالد', 'ريم', 'عبدالله', 'لمى', 'تركي'];
    var KEYWORD = 'دخول';

    function player(i) {
        var p = { id: 'test:' + (i + 1), name: NAMES[i], avatarUrl: null, isFollower: true };
        if (payload && payload.kind === 'frame') p.frame = payload.frame;
        if (payload && payload.kind === 'elim') p.elimCard = payload.card;
        if (payload && payload.kind === 'win') p.winCard = payload.card;
        return p;
    }
    function say(i, text) {
        if (!AGP.events || typeof AGP.events.emit !== 'function') return;
        AGP.events.emit('stream:commentReceived', Object.assign(player(i), { text: String(text) }));
    }

    function end() {
        try {
            sessionStorage.removeItem(FLAG);
            ['er2-test-settings', 'er2-test-roster', 'er2-test-players'].forEach(function (k) { localStorage.removeItem(k); });
        } catch (e) { /* ignore */ }
        window.close();
        // لو المتصفح ما سمح بالإغلاق
        setTimeout(function () { location.href = new URL('../../admin-designs.html', location.href).href; }, 150);
    }

    function banner(text) {
        var draw = function () {
            var el = document.createElement('div');
            el.setAttribute('role', 'status');
            el.style.cssText = 'position:fixed;left:12px;bottom:12px;z-index:2147483000;direction:rtl;max-width:min(440px,calc(100vw - 24px));' +
                'box-sizing:border-box;display:flex;gap:10px;align-items:center;padding:9px 12px;border-radius:12px;' +
                'background:rgba(12,10,24,.92);border:1px solid rgba(167,139,250,.6);color:#ede9fe;' +
                'font:600 13px/1.6 "IBM Plex Sans Arabic",system-ui,sans-serif;box-shadow:0 8px 24px rgba(0,0,0,.45)';
            var t = document.createElement('span');
            t.style.cursor = 'pointer';
            // الشرح يطلع أول 8 ثواني وبعدها يصير «🧪 تجربة» صغير بالزاوية (يرجع بالضغط عليه) عشان ما يغطي أزرار اللعبة.
            var full = true, timer = null;
            var show = function (open) {
                full = open;
                t.textContent = open ? '🧪 ' + text : '🧪 تجربة';
                clearTimeout(timer);
                if (open) timer = setTimeout(function () { show(false); }, 8000);
            };
            t.addEventListener('click', function () { show(!full); });
            show(true);
            var b = document.createElement('button');
            b.type = 'button';
            b.textContent = 'إنهاء التجربة';
            b.style.cssText = 'flex:none;border:0;border-radius:8px;padding:6px 10px;background:#a78bfa;color:#160f2e;font:700 12px "IBM Plex Sans Arabic",system-ui,sans-serif;cursor:pointer';
            b.addEventListener('click', end);
            el.appendChild(t);
            el.appendChild(b);
            document.body.appendChild(el);
        };
        if (document.body) draw(); else document.addEventListener('DOMContentLoaded', draw);
    }

    var KIND_AR = { frame: 'الإطار', elim: 'بطاقة الإقصاء', win: 'بطاقة الفوز' };
    var what = payload && KIND_AR[payload.kind] ? KIND_AR[payload.kind] + ' «' + (payload.name || 'التصميم') + '»' : 'التصميم';

    AGP.designTest = { active: true, payload: payload, say: say, end: end };

    // روليت الإقصاء (games/elimination-roulette/er-platform.js)
    var ER = window.ER;
    if (!ER) return;
    ER.keys = { setup: 'er2-test-settings', roster: 'er2-test-roster', players: 'er2-test-players' };
    ER.connect = function () { return false; };
    if (!ER.readJSON(ER.keys.setup, null)) {
        ER.writeJSON(ER.keys.setup, { keyword: KEYWORD, maxPlayers: 100, mode: 'روليت', elimSec: 20, sound: true, friendOn: false, supOn: false, who: 'الكل' });
    }

    var page = /lobby\.html$/.test(location.pathname) ? 'lobby' : /game\.html$/.test(location.pathname) ? 'game' : '';
    if (page === 'lobby') {
        banner('وضع تجربة ' + what + ': لاعبين وهميين لابسينه، بدون بث ولا نقاط. لما يدخلون اضغط «ابدأ».');
        var kw = (ER.readJSON(ER.keys.setup, {}) || {}).keyword || KEYWORD;
        // الشاشة تنبني بعد التحميل بشوي (support.js)، فنعيد كلمة الدخول لين يدخلون (اللوبي يتجاهل المكرر).
        var round = 0;
        var joinT = setInterval(function () {
            NAMES.forEach(function (n, i) { setTimeout(function () { say(i, kw); }, i * 250); });
            if (++round >= 12) clearInterval(joinT);
        }, 2500);
    } else if (page === 'game') {
        banner('وضع تجربة ' + what + ': اضغط «لف العجلة» (أو التلقائي)، وصاحب الدور يختار رقم لاعب من الشات لحاله.');
        // صاحب الدور يكتب رقم بالشات: كل لاعب وهمي يرسل رقم عشوائي، واللعبة تقبل بس من صاحب الدور ورقم لاعب موجود.
        setInterval(function () {
            var i = Math.floor(Math.random() * NAMES.length);
            say(i, String(1 + Math.floor(Math.random() * NAMES.length)));
        }, 350);
    }
}());
