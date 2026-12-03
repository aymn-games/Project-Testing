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

// شاشة الإعدادات (بشكل «روليت الإقصاء») تعرض قسمين بس: «الدخول» و«المباراة». الدخول مفتوح للجميع.
// text = خانة نص (max = أطول عدد حروف). gfx خاص بشاشة المذيع (جودة الرسومات) والخادم يحفظه بس.
var GFX_OPTIONS = [{ v: 'auto', n: 'تلقائي' }, { v: 'low', n: 'ضعيف' }, { v: 'mid', n: 'متوازن' }, { v: 'high', n: 'قوي' }];
var PASS_MAX = 16, MAX_OUTSIDERS = 3;

var SCHEMA = [
    { id: 'entry', n: 'الدخول', f: [
        { k: 'password', n: 'كلمة الدخول', t: 'text', d: '', max: PASS_MAX, ph: 'اكتب كلمة الدخول',
            desc: 'اختيارية: اللي يدخل برقم الغرفة لازم يكتبها، والباركود يدخل بدونها' },
        { k: 'maxPlayers', n: 'عدد اللاعبين بالمباراة', t: 'num', min: MIN_ROOM, max: MAX_ROOM, step: 1, d: 16, type: true,
            desc: 'من ' + MIN_ROOM + ' لين ' + MAX_ROOM + ' لاعب، وتقدر تكتب الرقم' }
    ] },
    { id: 'match', n: 'المباراة', f: [
        { k: 'outsiders', n: 'كم واحد برا السالفة', t: 'num', min: 1, max: MAX_OUTSIDERS, step: 1, d: 1,
            desc: 'بحد أعلى ' + MAX_OUTSIDERS + ' لاعبين' },
        { k: 'gfx', n: 'الرسومات', t: 'pick', d: 'auto', o: GFX_OPTIONS, desc: 'تلقائي: يختارها النظام حسب قوة جهازك' }
    ] }
];

// خيارات اللعب الثابتة: ما تطلع بالشاشة، وتاخذ قيمها الافتراضية (الخادم يقبلها بس للاختبارات)
var HIDDEN = [
    { k: 'mode', t: 'pick', d: 'different', o: [{ v: 'different' }, { v: 'blank' }] },
    { k: 'cat', t: 'pick', d: 'all', o: Words.CATEGORY_OPTIONS },
    { k: 'finalGuess', t: 'bool', d: true },
    { k: 'batchSize', t: 'num', min: 1, max: 5, step: 1, d: 3 },
    { k: 'hintSec', t: 'num', min: 10, max: 60, step: 5, d: 15 },
    { k: 'talkSec', t: 'num', min: 0, max: 120, step: 5, d: 25 },
    { k: 'voteSec', t: 'num', min: 10, max: 60, step: 5, d: 20 },
    { k: 'guessSec', t: 'num', min: 10, max: 60, step: 5, d: 20 }
];
var ALL_FIELDS = [].concat.apply([], SCHEMA.map(function (g) { return g.f; })).concat(HIDDEN);

var DEFAULTS = {};
ALL_FIELDS.forEach(function (f) { DEFAULTS[f.k] = f.d; });

function validate(input) {
    var out = {}, src = input || {};
    ALL_FIELDS.forEach(function (f) {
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

module.exports = { SCHEMA: SCHEMA, HIDDEN: HIDDEN, passOk: passOk, publicSettings: publicSettings, DEFAULTS: DEFAULTS, validate: validate, minPlayers: minPlayers, MIN_ROOM: MIN_ROOM, MAX_ROOM: MAX_ROOM };
