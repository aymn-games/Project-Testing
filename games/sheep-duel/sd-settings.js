/**
 * نطحة — تعريف الإعدادات (شاشة الإعدادات + منطق اللعبة + التحكم عن بعد).
 * نفس شكل cowboy-duel/cd-settings.js: text · number · choice · toggle. الحفظ في localStorage.
 */
(function (root) {
    'use strict';
    var FIELDS = [
        { key: 'keyword', type: 'text', section: 1, label: 'كلمة الدخول', placeholder: 'اكتب كلمة الدخول', default: 'دخول', desc: 'المشاهد يكتبها بالشات عشان يدخل، وياخذ رقم و5 أغنام.' },
        { key: 'maxPlayers', type: 'number', section: 1, label: 'الحد الأقصى للاعبين', min: 2, max: 40, default: 40 },
        { key: 'who', type: 'choice', section: 1, label: 'المسموح لهم', default: 'all', options: [['followers', 'المتابعون فقط'], ['all', 'الجميع']] },
        { key: 'pickSec', type: 'choice', section: 2, label: 'وقت الاختيار', default: 25, options: [[15, '15 ث'], [25, '25 ث'], [40, '40 ث']], desc: 'لكتابة عدد الأغنام، ونفسه لكتابة رقم الخصم. اللي ما يختار تختار القرعة عنه.' },
        { key: 'buttSec', type: 'choice', section: 2, label: 'وقت كتابة «نطح»', default: 15, options: [[10, '10 ث'], [15, '15 ث'], [20, '20 ث']], desc: 'اللي ما يكتب بالوقت يخسر النطحة.' },
        { key: 'limit', type: 'choice', section: 2, label: 'نهاية المباراة (عدد النطحات)', default: 0, options: [[0, 'آخر واحد'], [10, '10'], [20, '20'], [30, '30']],
          descs: { 0: 'تستمر لين لاعب واحد ياخذ كل الأغنام.', 10: 'بعد 10 نطحات يفوز صاحب أكثر أغنام.', 20: 'بعد 20 نطحة يفوز صاحب أكثر أغنام.', 30: 'بعد 30 نطحة يفوز صاحب أكثر أغنام.' } },
        { key: 'quality', type: 'choice', section: 3, label: 'جودة الرسومات', default: 'mid', options: [['high', 'عالية'], ['mid', 'متوازنة'], ['low', 'ضعيفة']],
          descs: { high: 'أوضح صورة وظلال ناعمة. للأجهزة القوية.', mid: 'مناسبة لأغلب الأجهزة.', low: 'للأجهزة الضعيفة: دقة أقل وبدون ظلال و30 إطار بالثانية.' } },
        { key: 'sound', type: 'toggle', section: 3, label: 'الأصوات', default: true, desc: 'ثغاء الأغنام والحوافر والنطحة والطبول.', options: [[false, 'متوقفة'], [true, 'مفعّلة']] }
    ];
    var SECTIONS = [{ n: 1, title: 'الدخول' }, { n: 2, title: 'النطحات' }, { n: 3, title: 'العرض والصوت', full: true }];
    var KEY = 'sheep-duel:settings';

    function defaults() { var o = {}; FIELDS.forEach(function (f) { o[f.key] = f.default; }); return o; }
    function sanitize(v) {
        var d = defaults(), out = {}; v = v || {};
        FIELDS.forEach(function (f) {
            var x = v[f.key];
            if (f.type === 'number') { x = Math.round(+x); out[f.key] = isFinite(x) ? Math.min(f.max, Math.max(f.min, x)) : d[f.key]; }
            else if (f.type === 'text') out[f.key] = typeof x === 'string' && x.trim() ? x.trim().slice(0, 40) : d[f.key];
            else out[f.key] = f.options.some(function (o) { return o[0] === x; }) ? x : d[f.key];
        });
        return out;
    }
    function load() { try { return sanitize(JSON.parse(localStorage.getItem(KEY) || '{}')); } catch (e) { return defaults(); } }
    function save(v) { v = sanitize(v); try { localStorage.setItem(KEY, JSON.stringify(v)); } catch (e) { } return v; }

    root.SDSettings = { FIELDS: FIELDS, SECTIONS: SECTIONS, defaults: defaults, sanitize: sanitize, load: load, save: save };
}(window));
