/**
 * فورمولا ون — حقول شاشة الإعدادات الموحّدة (js/agp-screens.js، نفس روليت الإقصاء).
 * القيم تنحفظ بمفتاح اللعبة (formula-race-settings) عن طريق f1-game.js.
 * مربعات «هدية لكل تأثير» تنضاف تحت تفعيل هدايا السباق بالكرت الثالث.
 */
(function (root) {
    'use strict';
    var FIELDS = [
        { key: 'maxDrivers', section: 1, type: 'number', min: 1, max: 50, label: 'الحد الأقصى للمتسابقين', desc: 'ابدأ من أول لاعب: لا يلزم اكتمال العدد' },
        { key: 'laps', section: 1, type: 'number', min: 1, max: 20, label: 'عدد اللفات', desc: 'اللفة نحو دقيقة ونصف دون تكبيس أو هدايا' },
        { key: 'keyword', section: 1, type: 'text', label: 'كلمة الدخول', desc: 'يكتبها المشاهد بالشات وياخذ سيارة', placeholder: 'سباق' },
        { key: 'autoCam', section: 1, type: 'toggle', label: 'المخرج التلقائي', desc: 'الكاميرا تتنقل بين اللقطات والمعارك لحالها' },
        { key: 'joinMode', section: 2, type: 'choice', label: 'من يمكنه الانضمام؟', desc: 'صلاحية المشاركة من شات TikTok',
            options: [['all', 'الجميع'], ['followers', 'المتابعون فقط']] },
        { key: 'quality', section: 2, type: 'choice', label: 'جودة الرسوم',
            options: [['auto', 'تلقائي'], ['min', 'ضعيفة جداً'], ['low', 'ضعيفة'], ['balanced', 'متوازنة'], ['high', 'قوية']],
            descs: { auto: 'يختار الأنسب لجهازك', min: 'لأضعف الأجهزة: دقة أقل، بدون ظلال ولا ديكور', low: 'للأجهزة الضعيفة: بدون ظلال ولا ديكور',
                balanced: 'ظلال وديكور بدقة متوسطة', high: 'أعلى جودة: ظلال دقيقة ودقة أعلى · تتغير وقت السباق من «التحكم»' } },
        { key: 'taps', section: 2, type: 'info', label: 'التكبيس', desc: 'كل تكبيسة تزوّد السرعة، وكل 50 تكبيسة نيترو', badge: 'مفعّل دائماً' },
        { key: 'giftsOn', section: 3, type: 'toggle', label: 'تفعيل هدايا السباق', desc: 'عند الإيقاف يبقى التكبيس والنيترو فقط' }
    ];
    var SECTIONS = [{ n: 1, title: 'إعدادات السباق' }, { n: 2, title: 'المشاركة والرسوم' }, { n: 3, title: 'هدايا السباق', full: true }];
    var DEFAULTS = { maxDrivers: 50, laps: 3, keyword: 'سباق', autoCam: true, joinMode: 'all', quality: 'auto', giftsOn: true };
    function defaults() { return Object.assign({}, DEFAULTS); }
    function clamp(v, a, b, fb) { v = parseInt(v, 10); return isNaN(v) ? fb : Math.max(a, Math.min(b, v)); }
    function sanitize(v) {
        var o = Object.assign({}, DEFAULTS, v);
        o.maxDrivers = clamp(o.maxDrivers, 1, 50, DEFAULTS.maxDrivers); o.laps = clamp(o.laps, 1, 20, DEFAULTS.laps);
        o.keyword = String(o.keyword || '').trim().slice(0, 20) || DEFAULTS.keyword;
        return o;
    }
    root.F1Settings = { FIELDS: FIELDS, SECTIONS: SECTIONS, defaults: defaults, sanitize: sanitize };
}(window));
