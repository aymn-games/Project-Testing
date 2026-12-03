/**
 * «خارج التغطية» — مخطط إعدادات المباراة والتحقق منها (الخادم هو المرجع).
 *
 * نفس شكل مخطط «المافيا» (mafia/mafia-settings.js): الخادم يرسل SCHEMA لشاشة
 * الإعدادات فتبني صفوفها منه مباشرة. الأنواع: num (عدّاد) · bool (مفتاح)
 * · pick (مجموعة أزرار كبسولة، الخيارات بـ o).
 * القيم الافتراضية جاهزة للعب بدون أي تعديل.
 */
'use strict';

var Words = require('./coverage-words');

var MIN_ROOM = 4, MAX_ROOM = 100;

// نفس ترتيب شاشة إعدادات «روليت الإقصاء»: «الدخول» ثم «المباراة»، والباقي بقسم إضافي ينطوي (extra).
// text = خانة نص (max = أطول عدد حروف). gfx خاص بشاشة المذيع (جودة الرسومات) والخادم يحفظه بس.
var ALLOW_OPTIONS = [{ v: 'all', n: 'الجميع' }, { v: 'account', n: 'بحساب الموقع' }, { v: 'tiktok', n: 'موثّق تيك توك' }];
var GFX_OPTIONS = [{ v: 'auto', n: 'تلقائي' }, { v: 'low', n: 'ضعيف' }, { v: 'mid', n: 'متوازن' }, { v: 'high', n: 'قوي' }];
var PASS_MAX = 16;

var SCHEMA = [
    { id: 'entry', n: 'الدخول', f: [
        { k: 'password', n: 'كلمة الدخول', t: 'text', d: '', max: PASS_MAX, ph: 'بدون كلمة',
            desc: 'اختيارية: اللي يدخل برقم الغرفة لازم يكتبها، والباركود يدخل بدونها' },
        { k: 'maxPlayers', n: 'عدد اللاعبين بالمباراة', t: 'num', min: MIN_ROOM, max: MAX_ROOM, step: 1, d: 16 },
        { k: 'allow', n: 'المسموح لهم', t: 'pick', d: 'all', o: ALLOW_OPTIONS }
    ] },
    { id: 'match', n: 'المباراة', f: [
        { k: 'outsiders', n: 'كم واحد برا السالفة', t: 'num', min: 1, max: 3, step: 1, d: 1 },
        { k: 'gfx', n: 'الرسومات', t: 'pick', d: 'auto', o: GFX_OPTIONS, desc: 'تلقائي: يختارها النظام حسب قوة جهازك' }
    ] },
    { id: 'more', n: 'إعدادات إضافية', extra: true, f: [
        { k: 'mode', n: 'نمط اللعب', t: 'pick', d: 'different', o: [{ v: 'different', n: 'كلمة مختلفة' }, { v: 'blank', n: 'بدون كلمة' }],
            desc: 'اللي برا السالفة تجيه كلمة قريبة من كلمة الباقين، أو ما تجيه كلمة أبداً' },
        { k: 'cat', n: 'فئة الكلمات', t: 'pick', d: 'all', o: Words.CATEGORY_OPTIONS },
        { k: 'finalGuess', n: 'التخمين الأخير', t: 'bool', d: true, desc: 'لو انكشف، يقدر يفوز إذا خمّن كلمة الباقين' },
        { k: 'batchSize', n: 'لاعبين بكل دفعة', t: 'num', min: 1, max: 5, step: 1, d: 3, desc: 'يكتبون تلميحاتهم بنفس الوقت، وتنكشف مع بعض' },
        { k: 'hintSec', n: 'وقت كتابة التلميح', t: 'num', min: 10, max: 60, step: 5, d: 15, u: 'ث' },
        { k: 'talkSec', n: 'مدة النقاش', t: 'num', min: 0, max: 120, step: 5, d: 25, u: 'ث', desc: '0 = بدون نقاش، ويقدر المذيع ينهيه بدري' },
        { k: 'voteSec', n: 'مدة التصويت', t: 'num', min: 10, max: 60, step: 5, d: 20, u: 'ث' },
        { k: 'guessSec', n: 'مدة التخمين الأخير', t: 'num', min: 10, max: 60, step: 5, d: 20, u: 'ث' }
    ] }
];

var DEFAULTS = {};
SCHEMA.forEach(function (g) { g.f.forEach(function (f) { DEFAULTS[f.k] = f.d; }); });

function validate(input) {
    var out = {}, src = input || {};
    SCHEMA.forEach(function (g) {
        g.f.forEach(function (f) {
            var v = src[f.k];
            if (f.t === 'bool') out[f.k] = typeof v === 'boolean' ? v : f.d;
            else if (f.t === 'text') out[f.k] = cleanText(v, f.max);
            else if (f.t === 'pick') out[f.k] = f.o.some(function (o) { return o.v === v; }) ? v : f.d;
            else {
                v = Number(v);
                if (!isFinite(v)) v = f.d;
                v = Math.round(v / f.step) * f.step;
                out[f.k] = Math.max(f.min, Math.min(f.max, v));
            }
        });
    });
    // الغرفة لازم تكفي لأقل عدد تحتاجه المباراة
    out.maxPlayers = Math.max(out.maxPlayers, minPlayers(out));
    return out;
}

function cleanText(v, max) { return String(v == null ? '' : v).replace(/[\u0000-\u001f<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, max || PASS_MAX); }

/** كلمة الدخول تنقارن بدون فرق الحروف الكبيرة/الصغيرة والهمزات والتشكيل (نفس مقارنة الكلمات) */
function passOk(settings, typed) {
    var want = settings && settings.password;
    if (!want) return true;
    var w = Words.normalize(want);
    if (!w) return String(typed || '').trim().toLowerCase() === String(want).trim().toLowerCase();   // كلمة رموز بس
    return Words.normalize(String(typed || '')) === w;
}

/** نسخة الإعدادات اللي تطلع للجوالات: بدون كلمة الدخول (بس hasPass) */
function publicSettings(s) {
    var o = {}; Object.keys(s || {}).forEach(function (k) { if (k !== 'password') o[k] = s[k]; });
    o.hasPass = !!(s && s.password);
    return o;
}

/** أقل عدد: 4، وخارج التغطية دايم أقل من نص اللاعبين (عشان الأغلبية لها معنى). */
function minPlayers(s) { return Math.max(MIN_ROOM, (s.outsiders || 1) * 2 + 2); }

module.exports = { SCHEMA: SCHEMA, passOk: passOk, publicSettings: publicSettings, DEFAULTS: DEFAULTS, validate: validate, minPlayers: minPlayers, MIN_ROOM: MIN_ROOM, MAX_ROOM: MAX_ROOM };
