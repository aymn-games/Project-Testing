/**
 * حجرة ورقة مقص — تعريف الإعدادات (شاشة الإعدادات الموحّدة js/agp-screens.js + game.html).
 * الحفظ بـ localStorage 'rps-settings' بنفس شكله القديم (who بالنص العربي) عشان game.html يقراه كما هو.
 */
(function (root) {
    'use strict';
    var PICKS = [['1', 'اكتب 1 للحجرة', 'الحجرة أقوى من المقص', '#5b6bff'], ['2', 'اكتب 2 للورقة', 'الورقة أقوى من الحجرة', '#9a6cf0'], ['3', 'اكتب 3 للمقص', 'المقص أقوى من الورقة', '#f08bf5']];
    var FIELDS = [
        { key: 'keyword', type: 'text', section: 1, label: 'كلمة الدخول', placeholder: 'اكتب كلمة الدخول', default: '', desc: 'المشاهد يكتبها بالشات عشان يدخل البطولة' },
        { key: 'who', type: 'choice', section: 1, label: 'المسموح لهم', default: 'الجميع', desc: 'مين يقدر يدخل بكلمة الدخول', options: [['الجميع', 'الجميع'], ['المتابعين فقط', 'المتابعين فقط']] },
        { key: 'maxPlayers', type: 'number', section: 1, label: 'الحد الأقصى للاعبين', min: 2, max: 64, step: 2, default: 32, desc: 'العدد الكبير يحتاج جهاز أقوى' },
        { key: 'pickSec', type: 'choice', section: 2, label: 'وقت الاختيار (ثانية)', default: 12, desc: 'لكل محاولة بالمواجهة', options: [[8, '8'], [10, '10'], [12, '12'], [15, '15'], [20, '20']] },
        { key: 'rounds', type: 'info', section: 2, label: 'عدد المحاولات', desc: 'اللي يكسب محاولتين يفوز، والتعادل ما ينحسب', badge: 'من 3' },
        { key: 'quality', type: 'choice', section: 2, label: 'جودة الرسومات', default: 'auto', options: [['auto', 'تلقائي'], ['min', 'ضعيفة جداً'], ['low', 'ضعيفة'], ['mid', 'متوازنة'], ['high', 'قوية']],
          descs: { auto: 'يختار اللي يناسب جهازك، ويخفف لحاله لو صار تقطيع.', min: 'لأضعف الأجهزة: أقل دقة وبدون توهّج.', low: 'للأجهزة الضعيفة: دقة أقل وبدون توهّج.', mid: 'مناسبة لأغلب الأجهزة.', high: 'أوضح صورة. للأجهزة القوية.' } }
    ].concat(PICKS.map(function (p) { return { key: 'pick' + p[0], type: 'info', section: 3, label: p[1], desc: p[2], badge: p[0], color: p[3] }; }))
     .concat([{ key: 'how', type: 'info', section: 3, label: 'البطولة', desc: 'المشاهد يكتب كلمة الدخول بالشات وتطلع شخصيته بالساحة، وبعد ما تضغط «ابدأ» ينختار كل مرة لاعبين عشوائياً للمواجهة، والخاسر ينقصى لين يبقى بطل واحد. البطل ياخذ نقاط الفوز، وكل المشاركين ياخذون نقاط المشاركة (لأصحاب الحسابات الموثّقة).' }]);
    var SECTIONS = [{ n: 1, title: 'الدخول' }, { n: 2, title: 'المواجهة' }, { n: 3, title: 'طريقة اللعب', full: true }];
    var KEY = 'rps-settings';

    function defaults() { var o = {}; FIELDS.forEach(function (f) { if (f.type !== 'info') o[f.key] = f.default; }); return o; }
    function sanitize(v) {
        var d = defaults(), out = {}; v = v || {};
        FIELDS.forEach(function (f) {
            if (f.type === 'info') return; var x = v[f.key];
            if (f.type === 'number') { x = Math.round(+x); out[f.key] = isFinite(x) ? Math.min(f.max, Math.max(f.min, x)) : d[f.key]; }
            else if (f.type === 'text') out[f.key] = typeof x === 'string' ? x.trim().slice(0, 40) : d[f.key];
            else out[f.key] = f.options.some(function (o) { return o[0] === x; }) ? x : d[f.key];
        });
        return out;
    }
    function load() { try { return sanitize(JSON.parse(localStorage.getItem(KEY) || '{}')); } catch (e) { return defaults(); } }
    function save(v) { v = sanitize(v); try { localStorage.setItem(KEY, JSON.stringify(v)); } catch (e) { } return v; }
    root.RPSSettings = { FIELDS: FIELDS, SECTIONS: SECTIONS, defaults: defaults, sanitize: sanitize, load: load, save: save };
}(window));
