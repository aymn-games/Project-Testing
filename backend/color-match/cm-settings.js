/**
 * «طابق اللون» — مخطط إعدادات المباراة والتحقق منها (الخادم هو المرجع).
 *
 * نفس شكل مخطط «برا السالفة» (coverage/coverage-settings.js): الخادم يرسل SCHEMA
 * لشاشة الإعدادات فتبني صفوفها منه مباشرة. الأنواع: num (عدّاد) · pick (مجموعة أزرار كبسولة).
 * القيم الافتراضية جاهزة للعب بدون أي تعديل.
 */
'use strict';

var MIN_ROOM = 1, MAX_ROOM = 100;

var LEVELS = [{ v: 'easy', n: 'سهل' }, { v: 'normal', n: 'متوسط' }, { v: 'hard', n: 'صعب' }];
var REFS = [{ v: 'memory', n: 'من الذاكرة' }, { v: 'show', n: 'ظاهر فوق' }];
var HINTS = [{ v: 'gray', n: 'رمادي بدرجات' }, { v: 'outline', n: 'حدود بس' }];

// كرتين متوازنين بشاشة الإعدادات: «المباراة» (اللاعبين والجولات والصعوبة ووقت التلوين) و«الشعار» (طريقة عرضه ووقت حفظه)
var SCHEMA = [
    { id: 'match', n: 'المباراة', f: [
        { k: 'maxPlayers', n: 'عدد اللاعبين بالغرفة', t: 'num', min: 2, max: MAX_ROOM, step: 1, d: 50, type: true,
            desc: 'من 2 لين ' + MAX_ROOM + ' لاعب، وتقدر تكتب الرقم' },
        { k: 'rounds', n: 'عدد الجولات', t: 'num', min: 1, max: 10, step: 1, d: 5,
            desc: 'كل جولة شعار جديد، والفوز لأعلى مجموع نسب' },
        { k: 'level', n: 'الصعوبة', t: 'pick', d: 'normal', o: LEVELS,
            desc: 'دقة حساب التطابق: بالسهل اللون القريب ياخذ نسبة عالية، وبالصعب لازم يكون شبه مطابق' },
        { k: 'paintSec', n: 'وقت التلوين (ثانية)', t: 'num', min: 10, max: 600, step: 5, d: 30, u: 'ث', type: true,
            desc: 'من 10 ثواني لين 10 دقايق (600 ثانية)، وتقدر تكتب الرقم' }
    ] },
    { id: 'logo', n: 'الشعار', f: [
        { k: 'ref', n: 'الشعار الأصلي وقت التلوين', t: 'pick', d: 'memory', o: REFS,
            desc: 'ظاهر فوق: الشعار بألوانه يبقى قدام اللاعب طول التلوين، وما فيه وقت حفظ' },
        { k: 'hint', n: 'شكل الشعار وقت التلوين', t: 'pick', d: 'gray', o: HINTS,
            desc: 'رمادي بدرجات أسهل (يبين غمق كل لون)، والحدود بس أصعب' },
        { k: 'memoSec', n: 'وقت حفظ الألوان', t: 'num', min: 3, max: 15, step: 1, d: 5, u: 'ث',
            desc: 'الشعار يطلع بألوانه الصحيحة بجوالات اللاعبين (ما يُستخدم لو الشعار ظاهر فوق)' }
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
