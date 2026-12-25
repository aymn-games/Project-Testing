/**
 * «طابق اللون» — مخطط إعدادات المباراة والتحقق منها (الخادم هو المرجع).
 *
 * نفس شكل مخطط «برا السالفة» (coverage/coverage-settings.js): الخادم يرسل SCHEMA
 * لشاشة الإعدادات فتبني صفوفها منه مباشرة. الأنواع: num (عدّاد) · pick (مجموعة أزرار كبسولة).
 * pick: كل خيار له وصف (d) يطلع تحت العنوان لما ينختار. show: الصف يطلع بس لو قيمة حقل ثاني تساوي كذا.
 * القيم الافتراضية جاهزة للعب بدون أي تعديل.
 */
'use strict';

var MIN_ROOM = 1, MAX_ROOM = 100;

var LEVELS = [
    { v: 'easy', n: 'سهل', d: 'اللون القريب من الأصلي ياخذ نسبة عالية' },
    { v: 'normal', n: 'متوسط', d: 'متوازن: كل ما قرّب اللون من الأصلي زادت النسبة' },
    { v: 'hard', n: 'صعب', d: 'لازم اللون يكون شبه مطابق للأصلي عشان ياخذ نسبة عالية' }
];
var REFS = [
    { v: 'show', n: 'ظاهر وقت التلوين', d: 'الشعار بألوانه الأصلية يبقى ظاهر فوق شاشة اللاعب طول وقت التلوين، ويطابق ألوانه وهو يشوفه' },
    { v: 'memory', n: 'من الذاكرة (أصعب)', d: 'أصعب: الشعار يطلع بألوانه الأصلية ثواني بس ويختفي، واللاعب يلوّنه من ذاكرته' }
];
var GFX = [
    { v: 'auto', n: 'تلقائي', d: 'يبدأ متوازن وينزل لوضع الأداء لحاله لو الجهاز ما لحق' },
    { v: 'min', n: 'ضعيفة جداً', d: 'لأضعف الأجهزة: بدون توهّج وظلال أخف ودقة منخفضة' },
    { v: 'low', n: 'ضعيفة', d: 'بدون توهّج وظلال أخف' },
    { v: 'mid', n: 'متوازنة', d: 'كل المؤثرات بدقة متوسطة' },
    { v: 'high', n: 'قوية', d: 'أعلى دقة وظلال' }
];
var HINTS = [
    { v: 'gray', n: 'رمادي بدرجات', d: 'كل جزء يطلع بدرجة رمادي تبيّن إذا لونه غامق أو فاتح، فتساعد اللاعب يقرّب الدرجة (أسهل)' },
    { v: 'outline', n: 'حدود بس', d: 'الشعار يطلع أبيض بحدوده بس، بدون أي تلميح عن الألوان (أصعب)' }
];

// كرتين متوازنين بشاشة الإعدادات: «المباراة» (اللاعبين والجولات والصعوبة ووقت التلوين) و«الشعار» (طريقة عرضه ووقت حفظه)
var SCHEMA = [
    { id: 'match', n: 'المباراة', f: [
        { k: 'maxPlayers', n: 'عدد اللاعبين بالغرفة', t: 'num', min: 2, max: MAX_ROOM, step: 1, d: 50, type: true,
            desc: 'من 2 لين ' + MAX_ROOM + ' لاعب، وتقدر تكتب الرقم' },
        { k: 'rounds', n: 'عدد الجولات', t: 'num', min: 1, max: 10, step: 1, d: 5,
            desc: 'كل جولة شعار جديد، والفوز لأعلى مجموع نسب' },
        { k: 'level', n: 'الصعوبة', t: 'pick', d: 'normal', o: LEVELS },
        { k: 'paintSec', n: 'وقت التلوين (ثانية)', t: 'num', min: 10, max: 600, step: 5, d: 120, u: 'ث', type: true,
            desc: 'من 10 ثواني لين 10 دقايق (600 ثانية)، وتقدر تكتب الرقم' }
    ] },
    { id: 'logo', n: 'الشعار', f: [
        { k: 'ref', n: 'عرض الشعار الأصلي', t: 'pick', d: 'show', o: REFS },
        // يطلع بس مع «من الذاكرة» (مع «ظاهر وقت التلوين» ما فيه وقت حفظ)
        { k: 'memoSec', n: 'وقت حفظ الألوان', t: 'num', min: 5, max: 60, step: 5, d: 30, u: 'ث', show: { k: 'ref', v: 'memory' },
            desc: 'كم ثانية يشوف اللاعب الشعار بألوانه قبل ما يختفي' },
        { k: 'hint', n: 'شكل الشعار وقت التلوين', t: 'pick', d: 'gray', o: HINTS },
        // نفس خيارات الرسوم الخمسة بكل ألعاب المنصة الثري دي (js/agp-gfx.js) — تنقرا بشاشة البث بس (game.html)
        { k: 'gfx', n: 'الرسومات', t: 'pick', d: 'auto', o: GFX }
    ] }
];
var ALL_FIELDS = [].concat.apply([], SCHEMA.map(function (g) { return g.f; }));

var DEFAULTS = {};
ALL_FIELDS.forEach(function (f) { DEFAULTS[f.k] = f.d; });

function validate(input) {
    var out = {}, src = input || {};
    ALL_FIELDS.forEach(function (f) {
        var v = src[f.k];
        if (f.t === 'pick') { var hit = f.o.filter(function (o) { return String(o.v) === String(v); })[0]; out[f.k] = hit ? hit.v : f.d; }
        else {
            v = Number(v);
            if (!isFinite(v)) v = f.d;
            v = Math.round(v / f.step) * f.step;
            out[f.k] = Math.max(f.min, Math.min(f.max, v));
        }
    });
    return out;
}

module.exports = { SCHEMA: SCHEMA, DEFAULTS: DEFAULTS, validate: validate, MIN_ROOM: MIN_ROOM, MAX_ROOM: MAX_ROOM };
