/**
 * «أكفش» — مخطط إعدادات المضيف والتحقق منها (الخادم هو المرجع).
 *
 * نفس شكل مخطط «برا السالفة» (coverage/coverage-settings.js): الخادم يرسل SCHEMA لشاشة
 * الإعدادات (games/akfash/index.html) فتبني صفوفها منه. الأنواع: num (عدّاد) · bool
 * (مفتاح) · pick (أزرار كبسولة، الخيارات بـ o). القيم الافتراضية جاهزة للعب مباشرة.
 */
'use strict';

var MIN_ROOM = 2, MAX_ROOM = 40, CENTER_RESERVE = 5;

var MODES = [{ v: 'race', n: 'التحدي الجماعي' }, { v: 'duel', n: 'المواجهات' }, { v: 'timed', n: 'التحدي الزمني' }];
var ANSWER = [{ v: 'tap', n: 'بالضغط' }, { v: 'text', n: 'بالكتابة' }, { v: 'both', n: 'الاثنين' }];
var CARDS = [{ v: 'fixed', n: 'ثابت' }, { v: 'winner', n: 'الفائز ياخذ الكرت' }, { v: 'all', n: 'كروت جديدة كل جولة' }];
var DECKS = [{ v: 57, n: '57 (كاملة)' }, { v: 55, n: '55' }, { v: 45, n: '45' }, { v: 31, n: '31' }];
var PENALTY = [{ v: 0, n: 'بدون' }, { v: 1, n: '1ث' }, { v: 2, n: '2ث' }, { v: 3, n: '3ث' }];

var SCHEMA = [
    { id: 'players', n: 'اللاعبين', f: [
        { k: 'maxPlayers', n: 'عدد اللاعبين', t: 'num', min: MIN_ROOM, max: MAX_ROOM, step: 1, d: 20, type: true,
            desc: 'من ' + MIN_ROOM + ' لين ' + MAX_ROOM + ' لاعب، وكل لاعب له كرت مختلف' },
        { k: 'mode', n: 'نمط اللعب', t: 'pick', d: 'race', o: MODES,
            desc: 'الجماعي: الأسرع ياخذ النقطة · المواجهات: لاعبين بالقرعة كل جولة · الزمني: كل إجابة صح بنقطة' },
        { k: 'duelSize', n: 'لاعبين كل مواجهة', t: 'num', min: 2, max: 6, step: 1, d: 2,
            desc: 'للمواجهات بس: القرعة تختارهم بالدور بعدالة' }
    ] },
    { id: 'match', n: 'المباراة', f: [
        { k: 'rounds', n: 'عدد الجولات', t: 'num', min: 3, max: 60, step: 1, d: 15, type: true },
        { k: 'targetScore', n: 'نقاط الفوز', t: 'num', min: 0, max: 40, step: 1, d: 0,
            desc: '0 = بدون، والمباراة تخلص بعدد الجولات' },
        { k: 'roundSec', n: 'مدة الجولة', t: 'num', min: 5, max: 60, step: 5, d: 20, u: 'ث' }
    ] },
    { id: 'answers', n: 'الإجابة', f: [
        { k: 'answerMode', n: 'طريقة الإجابة', t: 'pick', d: 'both', o: ANSWER,
            desc: 'الضغط على الرمز، أو كتابة اسمه (سيارة، سياره، عربية...)' },
        { k: 'penaltySec', n: 'عقوبة الإجابة الغلط', t: 'pick', d: 1, o: PENALTY,
            desc: 'وقت يتعطل فيه اللاعب بعد كل إجابة غلط' },
        { k: 'sound', n: 'المؤثرات الصوتية', t: 'bool', d: true }
    ] },
    { id: 'cards', n: 'الكروت', f: [
        { k: 'playerCards', n: 'كروت اللاعبين', t: 'pick', d: 'fixed', o: CARDS,
            desc: 'ثابت طول المباراة، أو الفائز بالجولة ياخذ الكرت المركزي، أو الكل يتبدل' },
        { k: 'deckSize', n: 'مجموعة الكروت', t: 'pick', d: 55, o: DECKS,
            desc: 'أي كرتين بالمجموعة بينهم رمز واحد مشترك بالضبط' }
    ] }
];

var ALL_FIELDS = [].concat.apply([], SCHEMA.map(function (g) { return g.f; }));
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
    // الكروت لازم تكفي: كرت لكل لاعب + احتياطي للكروت المركزية
    out.maxPlayers = Math.min(out.maxPlayers, out.deckSize - CENTER_RESERVE);
    return out;
}

/** أقل عدد لاعبين يبدأ فيه المضيف المباراة */
function minPlayers(s) { return s.mode === 'duel' ? Math.max(MIN_ROOM, s.duelSize) : MIN_ROOM; }

module.exports = { SCHEMA: SCHEMA, DEFAULTS: DEFAULTS, validate: validate, minPlayers: minPlayers, MIN_ROOM: MIN_ROOM, MAX_ROOM: MAX_ROOM, CENTER_RESERVE: CENTER_RESERVE };
