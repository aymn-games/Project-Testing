/**
 * الطمع — تعريف الإعدادات: مصدر واحد لشاشة الإعدادات (index.html)، والإعدادات داخل اللعبة (game.html)،
 * والتحكم عن بعد (RC.fieldSettings). بنفس شكل الشاشة الموحّدة (js/agp-screens.js — docs/SETTINGS_LOBBY_STYLE.md).
 * جودة الرسومات (quality) بخيارات AGPGfx.OPTIONS الخمسة بنفس ترتيب كل ألعاب الثري دي.
 * الحفظ بـ localStorage['greed-settings'] (GR.keys.setup)، و sanitize تقرأ القيم القديمة (نصوص مثل «50» و«لاعبان معًا · أسرع»).
 */
(function (root) {
    'use strict';
    // نفس AGPGfx.OPTIONS (js/agp-gfx.js) — منسوخة هنا عشان الملف يشتغل حتى لو agp-gfx.js تأخر
    var QUALITY = (root.AGPGfx && root.AGPGfx.OPTIONS) || [['auto', 'تلقائي'], ['min', 'ضعيفة جداً'], ['low', 'ضعيفة'], ['mid', 'متوازنة'], ['high', 'قوية']];
    var FIELDS = [
        { key: 'winPoints', type: 'choice', section: 1, label: 'نقاط الفوز', default: 50, options: [[30, '30'], [50, '50'], [100, '100'], [150, '150']],
          desc: 'أول لاعب يوصل هذا الرصيد يفوز.' },
        { key: 'turnSec', type: 'choice', section: 1, label: 'مهلة صاحب الدور (ثانية)', default: 15, options: [[10, '10'], [15, '15'], [20, '20'], [30, '30']],
          desc: 'تتجدد مع كل لفّة. اللي ما يكتب «لف» أو «توقف» بالمهلة يرجع لمكانه وتضيع نقاط دوره.' },
        { key: 'perTurn', type: 'choice', section: 1, label: 'عدد اللاعبين في الدور', default: 1, options: [[1, 'لاعب'], [2, 'لاعبان'], [3, '3 لاعبين']],
          desc: 'لكل لاعب ماكينته ونقاطه، واللي يخلص دوره يدخل اللي بعده مكانه. يتغيّر حتى وسط المباراة.' },
        { key: 'keyword', type: 'text', section: 2, label: 'كلمة الدخول', placeholder: 'اكتب كلمة الدخول', default: '', desc: 'يكتبها المشاهد بالشات عشان يدخل.' },
        { key: 'maxPlayers', type: 'number', section: 2, label: 'الحد الأقصى للاعبين', min: 2, max: 200, default: 100 },
        { key: 'who', type: 'choice', section: 2, label: 'من يقدر يدخل؟', default: 'all', options: [['all', 'الجميع'], ['followers', 'المتابعون فقط']] },
        { key: 'quality', type: 'choice', section: 3, label: 'جودة الرسومات', default: 'auto', options: QUALITY,
          descs: { auto: 'يختار اللي يناسب جهازك، ويخفف لحاله لو صار تقطيع.', min: 'لأضعف الأجهزة: أقل دقة، وبدون ظلال، وشخصيات أخف وأقل بالخلف.', low: 'للأجهزة الضعيفة: دقة أقل وبدون ظلال.', mid: 'مناسبة لأغلب الأجهزة.', high: 'أوضح صورة وظلال ناعمة. للأجهزة القوية.' } },
        { key: 'volume', type: 'number', section: 3, label: 'مستوى الصوت', min: 0, max: 100, step: 10, default: 40, desc: '0 يعني بدون صوت.' }
    ];
    var SECTIONS = [{ n: 1, title: 'المباراة' }, { n: 2, title: 'الدخول' }, { n: 3, title: 'الرسومات والصوت', full: true }];
    var KEY = 'greed-settings';
    // القيم القديمة: gfx رقم (0 تلقائية · 1 ضعيفة · 2 متوازنة · 3 قوية) أو نص الخيار
    var OLD_GFX = ['auto', 'low', 'mid', 'high'], BY_NAME = { 'تلقائي': 'auto', 'تلقائية': 'auto', 'ضعيفة جداً': 'min', 'ضعيفة': 'low', 'متوازنة': 'mid', 'قوية': 'high' };

    function num(s) { return parseInt(String(s == null ? '' : s).replace(/[٠-٩]/g, function (c) { return '٠١٢٣٤٥٦٧٨٩'.indexOf(c); }).replace(/\D+/g, ' ').trim(), 10); }
    function defaults() { var o = {}; FIELDS.forEach(function (f) { o[f.key] = f.default; }); return o; }
    /** يرجّع القيم القديمة (نصوص الخيارات) لقيمها الحالية. */
    function legacy(k, x) {
        if (typeof x !== 'string') return x;
        if (k === 'winPoints' || k === 'turnSec') return num(x);
        if (k === 'perTurn') return num(x) || (/^لاعبان/.test(x) ? 2 : 1);
        if (k === 'who') return x === 'المتابعون فقط' ? 'followers' : x === 'الجميع' ? 'all' : x;
        if (k === 'volume' || k === 'maxPlayers') return x === '' ? NaN : +x;
        return x;
    }
    function sanitize(v) {
        var d = defaults(), out = {}; v = v || {};
        if (v.quality == null && v.gfx != null) v = Object.assign({}, v, { quality: typeof v.gfx === 'number' ? OLD_GFX[v.gfx] : BY_NAME[String(v.gfx).trim()] });
        FIELDS.forEach(function (f) {
            var x = legacy(f.key, v[f.key]);
            if (f.type === 'number') { x = Math.round(+x); out[f.key] = isFinite(x) ? Math.min(f.max, Math.max(f.min, x)) : d[f.key]; }
            else if (f.type === 'text') out[f.key] = typeof x === 'string' ? x.trim().slice(0, 40) : d[f.key];
            else out[f.key] = f.options.some(function (o) { return o[0] === x; }) ? x : d[f.key];
        });
        return out;
    }
    function load() { try { return sanitize(JSON.parse(localStorage.getItem(KEY) || '{}')); } catch (e) { return defaults(); } }
    function save(v) { v = sanitize(v); try { localStorage.setItem(KEY, JSON.stringify(v)); } catch (e) { } return v; }
    /** يحفظ قيمة وحدة فوق المحفوظ. */
    function put(k, x) { var v = load(); v[k] = x; return save(v); }
    function has() { try { return !!localStorage.getItem(KEY); } catch (e) { return false; } }

    root.GreedSettings = { FIELDS: FIELDS, SECTIONS: SECTIONS, defaults: defaults, sanitize: sanitize, load: load, save: save, put: put, has: has };
}(window));
