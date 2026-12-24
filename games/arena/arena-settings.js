/**
 * الحلبة — حقول شاشة الإعدادات الموحّدة (js/agp-screens.js، نفس روليت الإقصاء).
 * القيم تنحفظ بنفس مفتاح اللعبة (agp-arena-settings-v1) عن طريق arena-game.js.
 * هدايا القوى لها كرت خاص (اختيار هدية لكل قوة) ينضاف بعد هالكروت.
 */
(function (root) {
    'use strict';
    var FIELDS = [
        { key: 'ringSize', section: 1, type: 'choice', label: 'عدد اللاعبين داخل الحلبة', desc: 'بدون حد للدخول · الباقين بالدور، وكل ما يُقصى لاعب يدخل اللي بعده',
            options: [[2, '2'], [4, '4'], [6, '6'], [8, '8']] },
        { key: 'keyword', section: 1, type: 'text', label: 'كلمة الدخول', desc: 'يكتبها المشاهد بالشات ويدخل الحلبة', placeholder: 'دخول' },
        { key: 'joinMode', section: 1, type: 'choice', label: 'من يمكنه الانضمام؟', desc: 'صلاحية المشاركة من شات TikTok',
            options: [['all', 'الجميع'], ['followers', 'المتابعون فقط']] },
        { key: 'autoJoin', section: 1, type: 'toggle', label: 'الدخول التلقائي', desc: 'اللي يكتب الكلمة وقت القتال يدخل بالدور تلقائياً' },
        { key: 'quality', section: 2, type: 'choice', label: 'جودة الرسوم',
            options: [['auto', 'تلقائي'], ['min', 'ضعيفة جداً'], ['low', 'ضعيفة'], ['balanced', 'متوازنة'], ['high', 'قوية']],
            descs: { auto: 'يختار الأنسب لجهازك ويخفّف إذا صار تقطيع', min: 'لأضعف الأجهزة: بدون ظلال ولا توهج ولا جمهور', low: 'للأجهزة الضعيفة: بدون ظلال ولا توهج',
                balanced: 'ظلال وتوهج بدقة متوسطة', high: 'أعلى جودة: ظلال دقيقة ودقة الشاشة كاملة' } },
        { key: 'sfx', section: 2, type: 'toggle', label: 'أصوات الضربات والهدايا', desc: 'اللكمات، الشحن، الانفجار، جرس الحلبة' },
        { key: 'taps', section: 2, type: 'info', label: 'التكبيس', desc: 'كل تكبيسة لكمة، وكل 50 تكبيسة متتالية ركلة', badge: 'مفعّل دائماً' }
    ];
    var DEFAULTS = { ringSize: 4, keyword: 'دخول', joinMode: 'all', autoJoin: true, quality: 'auto', sfx: true };
    function defaults() { return Object.assign({}, DEFAULTS); }
    var SECTIONS = [{ n: 1, title: 'إعدادات الحلبة' }, { n: 2, title: 'الرسوم والصوت' }];
    function sanitize(v) {
        var o = Object.assign({}, v);
        o.ringSize = [2, 4, 6, 8].indexOf(+o.ringSize) >= 0 ? +o.ringSize : 4;
        o.keyword = String(o.keyword || '').trim().slice(0, 20) || 'دخول';
        return o;
    }
    root.ArenaSettings = { FIELDS: FIELDS, SECTIONS: SECTIONS, defaults: defaults, sanitize: sanitize };
}(window));
