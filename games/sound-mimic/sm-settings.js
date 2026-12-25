/**
 * «قلّدها» — حقول شاشة الإعدادات الموحّدة (js/agp-screens.js). الحفظ بـ localStorage 'sm-setup'، وgame.html يرسلها للخادم.
 * القيم والحدود لازم تطابق backend/sound-mimic/sm-settings.js (الخادم هو المرجع، والاختبار sm-game.test.js يقارنهم).
 * quality للمتصفح بس (sm-scene.js)، والخادم يتجاهلها.
 */
(function (root) {
    'use strict';
    var FIELDS = [
        { key: 'maxPlayers', type: 'number', section: 1, label: 'عدد اللاعبين بالغرفة', min: 2, max: 7, step: 1, default: 7, desc: 'من 2 لين 7 لاعبين' },
        { key: 'rounds', type: 'number', section: 1, label: 'عدد الجولات', min: 1, max: 10, step: 1, default: 3, desc: 'كل جولة صوت جديد، والفوز لأعلى مجموع' },
        { key: 'level', type: 'choice', section: 1, label: 'صعوبة التقييم', default: 'normal', options: [['easy', 'سهل'], ['normal', 'متوسط'], ['hard', 'صعب']],
          descs: { easy: 'التقليد القريب ياخذ نسبة عالية', normal: 'متوازن: كل ما قرّب التقليد من الأصلي زادت النسبة', hard: 'لازم النطق والنغمة والتوقيت يكونون قريبين جداً' } },
        { key: 'quality', type: 'choice', section: 1, label: 'جودة الرسومات', default: 'auto', options: (root.AGPGfx && root.AGPGfx.OPTIONS) || [['auto', 'تلقائي'], ['min', 'ضعيفة جداً'], ['low', 'ضعيفة'], ['mid', 'متوازنة'], ['high', 'قوية']] },
        { key: 'cat', type: 'choice', section: 2, label: 'نوع الأصوات', default: 'mix', options: [['mix', 'خليط'], ['clips', 'مقاطع'], ['reactions', 'ريأكشنات'], ['quotes', 'مقولات'], ['animals', 'حيوانات'], ['effects', 'مؤثرات'], ['phrases', 'لهجات']],
          descs: { mix: 'من كل الأنواع، وأولها المقاطع والريأكشنات والمقولات', clips: 'مقاطع من فيديوهات تنرفع من صفحة الأصوات. لو فاضية تطلع ريأكشنات ومقولات', reactions: 'ضحكات، شهقة، صرخة، بكي، «احم احم» وغيرها', quotes: 'أمثال وجمل مشهورة: «جبتك يا عبد المعين تعين»...', animals: 'قطة، ديك، حمار، ذيب، أسد وغيرها', effects: 'با دم تس، قيم أوفر، سيارة شرطة، بوري المهرّج وغيرها', phrases: 'جمل قصيرة بلهجات عربية: سعودي، مصري، عراقي، مغربي...' } },
        { key: 'plays', type: 'number', section: 2, label: 'كم مرة يشتغل الصوت', min: 1, max: 3, step: 1, default: 2, desc: 'يشتغل بشاشة البث وبجوالات اللاعبين بنفس الوقت' },
        { key: 'recordSec', type: 'number', section: 2, label: 'وقت التسجيل (ث)', min: 10, max: 60, step: 5, default: 25, desc: 'يقدر اللاعب يعيد تسجيله خلاله، وينتهي بدري لو الكل أرسلوا' }
    ];
    var SECTIONS = [{ n: 1, title: 'المباراة' }, { n: 2, title: 'الأصوات' }], KEY = 'sm-setup';

    function sanitize(v) {
        var out = {}; v = v || {};
        FIELDS.forEach(function (f) {
            var x = v[f.key];
            if (f.type === 'number') { x = x == null || x === '' ? NaN : +x; out[f.key] = isFinite(x) ? Math.max(f.min, Math.min(f.max, Math.round(x / f.step) * f.step)) : f.default; }
            else out[f.key] = f.options.some(function (o) { return o[0] === x; }) ? x : f.default;
        });
        return out;
    }
    function load() { try { return sanitize(JSON.parse(localStorage.getItem(KEY) || '{}')); } catch (e) { return sanitize({}); } }
    function save(v) { v = sanitize(v); try { localStorage.setItem(KEY, JSON.stringify(v)); } catch (e) { } return v; }
    root.SMSettings = { FIELDS: FIELDS, SECTIONS: SECTIONS, defaults: function () { return sanitize({}); }, sanitize: sanitize, load: load, save: save };
}(typeof window === 'undefined' ? globalThis : window));
