/**
 * «برا السالفة» — مخطط إعدادات المباراة والتحقق منها (الخادم هو المرجع).
 *
 * نفس شكل مخطط «المافيا» (mafia/mafia-settings.js): الخادم يرسل SCHEMA لشاشة
 * الإعدادات فتبني صفوفها منه مباشرة. الأنواع: num (عدّاد) · bool (مفتاح)
 * · pick (مجموعة أزرار كبسولة، الخيارات بـ o).
 * القيم الافتراضية جاهزة للعب بدون أي تعديل.
 */
'use strict';

var Words = require('./coverage-words');

var MIN_ROOM = 4, MAX_ROOM = 100;

// شاشة الإعدادات (بشكل «روليت الإقصاء») تعرض قسمين بس: «اللاعبين» و«المباراة» (فيها أوقات التلميح والتصويت واختيار الكلمة). الدخول مفتوح للجميع بدون كلمة دخول.
// gfx خاص بشاشة المذيع (جودة الرسومات) والخادم يحفظه بس.
// نفس خيارات الرسوم الخمسة بكل ألعاب المنصة الثري دي (js/agp-gfx.js): تلقائي، ضعيفة جداً، ضعيفة، متوازنة، قوية
var GFX_OPTIONS = [{ v: 'auto', n: 'تلقائي' }, { v: 'min', n: 'ضعيفة جداً' }, { v: 'low', n: 'ضعيفة' }, { v: 'mid', n: 'متوازنة' }, { v: 'high', n: 'قوية' }];
var MAX_OUTSIDERS = 3;

var SCHEMA = [
    { id: 'players', n: 'اللاعبين', f: [
        { k: 'maxPlayers', n: 'عدد اللاعبين بالمباراة', t: 'num', min: MIN_ROOM, max: MAX_ROOM, step: 1, d: 16, type: true,
            desc: 'من ' + MIN_ROOM + ' لين ' + MAX_ROOM + ' لاعب، وتقدر تكتب الرقم' }
    ] },
    { id: 'match', n: 'المباراة', f: [
        { k: 'gfx', n: 'الرسومات', t: 'pick', d: 'auto', o: GFX_OPTIONS, desc: 'تلقائي: يختارها النظام حسب قوة جهازك' },
        { k: 'hintSec', n: 'وقت كتابة التلميح', t: 'num', min: 10, max: 60, step: 5, d: 15, u: 'ث',
            desc: 'كل اللاعبين يكتبون تلميحهم بنفس الوقت' },
        { k: 'voteSec', n: 'وقت التصويت', t: 'num', min: 10, max: 90, step: 5, d: 20, u: 'ث',
            desc: 'وقت التصويت على اللي برا السالفة' },
        { k: 'guessSec', n: 'وقت اختيار الكلمة', t: 'num', min: 10, max: 60, step: 5, d: 20, u: 'ث',
            desc: 'وقت اللي برا السالفة وهو يختار الكلمة الصح من 8 كلمات' }
    ] }
];

// إعدادات المباراة اللي تنختار من اللوبي بعد ما يدخل اللاعبين (نافذة «إعدادات المباراة» بزر «ابدأ المباراة»
// بـgames/out-of-coverage/game.html، نفس نافذة «اختر الأدوار» بنسخة القرية بالمافيا). الخادم يرسلها مع المخطط بـ lobby.
// عدد برا السالفة بالنافذة ينحد كمان بعدد اللاعبين الحالي (minPlayers تحت).
var LOBBY = [
    { k: 'outsiders', n: 'كم واحد برا السالفة', t: 'num', min: 1, max: MAX_OUTSIDERS, step: 1, d: 1,
        desc: 'بحد أعلى ' + MAX_OUTSIDERS + '، ودايم أقل من نص اللاعبين' },
    { k: 'parts', n: 'عدد الجولات', t: 'pick', d: 2, o: [{ v: 1, n: '1' }, { v: 2, n: '2' }, { v: 3, n: '3' }],
        desc: 'كل جولة كلمة جديدة وبرا السالفة جديد، والفوز لأكثر واحد نقاط' },
    { k: 'rounds', n: 'عدد التلميحات', t: 'pick', d: 1, o: [{ v: 1, n: '1' }, { v: 2, n: '2' }, { v: 3, n: '3' }],
        desc: 'كل لاعب يكتب هالعدد من التلميحات بكل جولة' }
];

// اللي يقدر المذيع يغيّره وقت المباراة (زر «⚙️ الإعدادات» بالهيدر ← coverage-game.adjust): الجولات والتلميحات والأوقات
var LIVE = ['parts', 'rounds', 'hintSec', 'voteSec', 'guessSec'];

// خيارات اللعب الثابتة: ما تطلع بالشاشة، وتاخذ قيمها الافتراضية (الخادم يقبلها بس للاختبارات)
var HIDDEN = [
    // برا السالفة ما توصله أي كلمة: يعرف بس إنه برا السالفة (النمط الوحيد — أي قيمة قديمة محفوظة ترجع له)
    { k: 'mode', t: 'pick', d: 'blank', o: [{ v: 'blank' }] },
    { k: 'cat', t: 'pick', d: 'all', o: Words.CATEGORY_OPTIONS },
    { k: 'finalGuess', t: 'bool', d: true },
    { k: 'batchSize', t: 'num', min: 1, max: 5, step: 1, d: 3 }
];
var ALL_FIELDS = [].concat.apply([], SCHEMA.map(function (g) { return g.f; })).concat(LOBBY, HIDDEN);

var DEFAULTS = {};
ALL_FIELDS.forEach(function (f) { DEFAULTS[f.k] = f.d; });

function validate(input) {
    var out = {}, src = input || {};
    ALL_FIELDS.forEach(function (f) {
            var v = src[f.k];
            if (f.t === 'bool') out[f.k] = typeof v === 'boolean' ? v : f.d;
            else if (f.t === 'pick') { var hit = f.o.filter(function (o) { return String(o.v) === String(v); })[0]; out[f.k] = hit ? hit.v : f.d; }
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

/** أقل عدد: 4، وبرا السالفة دايم أقل من نص اللاعبين (عشان الأغلبية لها معنى). */
function minPlayers(s) { return Math.max(MIN_ROOM, (s.outsiders || 1) * 2 + 2); }

module.exports = { SCHEMA: SCHEMA, LOBBY: LOBBY, LIVE: LIVE, HIDDEN: HIDDEN, DEFAULTS: DEFAULTS, validate: validate, minPlayers: minPlayers, MIN_ROOM: MIN_ROOM, MAX_ROOM: MAX_ROOM };
