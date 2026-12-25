/**
 * «المافيا» — مخطط إعدادات المباراة والتحقق منها (الخادم هو المرجع).
 *
 * الخادم يرسل SCHEMA لشاشة المذيع داخل welcome، فالواجهة تبني صفوف
 * الإعدادات منه مباشرة بدون نسخة ثانية بالمتصفح.
 * الأدوار يحددها المذيع يدوياً (قواعد «مدينة المافيا» 1.0): عدد المافيا
 * (ومنهم المتخفين) وعدد الأطباء والمحققين، والباقي مواطنين.
 * الغرفة من 10 إلى 200 لاعب، وفوق 25 لاعب تتوزع الأسماء على أحياء.
 */
'use strict';

var MIN_ROOM = 5, MAX_ROOM = 200;   // أقل شي 5: مافيا + طبيب + 3 مواطنين، والمحقق من 6 لاعبين وطالع

// أعداد الأدوار: ما تنعرض بشاشة الإعدادات — المذيع يختارها من بطاقات «اختر الأدوار» باللوبي (مثل نسخة القرية)
// قبل التوزيع (village-roles.js → openClassicPicker). mafia يشمل المتخفين.
var CLASSIC_ROLES = [
    { k: 'mafia', n: 'عدد المافيا', t: 'num', min: 1, max: 60, step: 1, d: 2 },
    { k: 'disguised', n: 'منهم متخفين', t: 'num', min: 0, max: 10, step: 1, d: 1 },
    { k: 'doctors', n: 'عدد الأطباء', t: 'num', min: 0, max: 10, step: 1, d: 1 },
    { k: 'detectives', n: 'عدد المحققين', t: 'num', min: 0, max: 10, step: 1, d: 1 }
];

var GFX_OPTIONS = [['auto', 'تلقائي'], ['min', 'ضعيفة جداً'], ['low', 'ضعيفة'], ['mid', 'متوازنة'], ['high', 'قوية']];
var SCHEMA = [
    { id: 'roles', n: 'الأدوار والمشاهد', f: [
        { k: 'fullReveal', n: 'كشف الأدوار', t: 'bool', d: true, desc: 'مشغّل: يطلع دور اللي يموت أو ينطرد بالضبط (طبيب، محقق…). مطفي: قتيل الليل دوره سر، والمطرود يطلع فريقه بس (مافيا أو مواطن). وبالنهاية تنكشف أدوار الكل' },
        { k: 'hideAttack', n: 'إخفاء مشهد المافيا', t: 'bool', d: false, desc: 'مشغّل: يتخطى مشهد السوق (هجوم المافيا وإنقاذ الطبيب) ويروح للمشاهد اللي بعده، والصبح يعلن مين مات ومين نجا' }
    ] },
    // كروت المافيا: المذيع يفعّل اللي يبيه، وكل مباراة تنسحب منها عشوائي بالعدد المحدد
    { id: 'cards', n: 'كروت المافيا', f: [
        { k: 'cardsCount', n: 'عدد الكروت بالمباراة', t: 'num', min: 0, max: 5, step: 1, d: 3, desc: 'تنسحب عشوائي من الكروت المفعّلة' },
        { k: 'card_recruit', n: '🤝 التجنيد', t: 'bool', d: true, desc: 'بدل القتل: مواطن يصير مافيا (من الليلة 3)' },
        { k: 'card_shield', n: '🛡️ الحماية', t: 'bool', d: true, desc: 'عضو مافيا يطلع للمحقق «مواطن» لليلتين' },
        { k: 'card_reveal', n: '👁️ كشف الهوية', t: 'bool', d: true, desc: 'المافيا يعرفون دور مواطن' },
        { k: 'card_mislead', n: '🎭 التضليل', t: 'bool', d: true, desc: 'لاعب بريء يطلع للمحقق «مافيا» لليلتين' },
        { k: 'card_silence', n: '🤐 الإسكات', t: 'bool', d: true, desc: 'لاعب ما يكتب بنقاش بكرة (يصوّت عادي)' }
    ] },
    // الليل كله بنفس الوقت (المافيا والطبيب والمحقق يختارون مع بعض) — فوقت واحد لليل
    { id: 'time', n: 'الوقت', f: [
        { k: 'nightSec', n: 'مدة الليل', t: 'num', min: 15, max: 120, step: 5, d: 40, u: 'ث', desc: 'المافيا والطبيب والمحقق يختارون بنفس الوقت' },
        { k: 'talkSec', n: 'مدة النقاش', t: 'num', min: 30, max: 600, step: 10, d: 60, u: 'ث' },
        { k: 'voteSec', n: 'مدة التصويت', t: 'num', min: 15, max: 180, step: 5, d: 30, u: 'ث' }
    ] },
    { id: 'gfx', n: 'الشاشة', f: [
        // نفس خيارات الرسوم الخمسة بكل ألعاب المنصة الثري دي (js/agp-gfx.js) — تنقرا بشاشة البث بس
        { k: 'gfx', n: 'الرسومات', t: 'pick', o: GFX_OPTIONS, d: 'auto', desc: 'تلقائي: يبدأ متوازن وينزل لحاله لو الجهاز ما لحق' }
    ] }
];

var DEFAULTS = {};
SCHEMA.forEach(function (g) { g.f.forEach(function (f) { DEFAULTS[f.k] = f.d; }); });
CLASSIC_ROLES.forEach(function (f) { DEFAULTS[f.k] = f.d; });

// ---------------------------------------------------------------- «نظام القرية» (النظام الجديد)
// المذيع يختار النظام أول ما يفتح اللعبة (games/mafia/index.html). الإعدادات تحمل system: 'village'،
// وmafia-server يشغّل mafia-village.js بدل mafia-game.js. أعداد الأدوار تنختار بشاشة «اختر الأدوار» قبل التوزيع،
// والوقت وحجم الروم بشاشة الإعدادات (VILLAGE_SCHEMA).
// team: town = فريق القرية · mafia = فريق المافيا · neutral = محايد. core = بطاقة أساسية (الباقي «الأدوار الإضافية»)
var VILLAGE_ROLES = [
    { k: 'mafia', n: 'مافيا', team: 'mafia', core: true, min: 1, max: 60, d: 2 },
    { k: 'doctor', n: 'الطبيب', team: 'town', core: true, min: 0, max: 20, d: 1 },
    { k: 'detective', n: 'المحقق', team: 'town', core: true, min: 0, max: 20, d: 1 },
    { k: 'mayor', n: 'العمدة', team: 'town', min: 0, max: 1, d: 0 },
    { k: 'bodyguard', n: 'الحارس الشخصي', team: 'town', min: 0, max: 5, d: 0 },
    { k: 'sniper', n: 'القنّاص', team: 'town', min: 0, max: 5, d: 0 },
    { k: 'forger', n: 'المزوّر', team: 'mafia', min: 0, max: 5, d: 0 },
    { k: 'jester', n: 'المهرّج', team: 'neutral', min: 0, max: 3, d: 0 }
];
var KILL_MODES = ['agree', 'each'];   // agree = يتفقون على واحد · each = كل مافيا يقتل لاعب
// t: 'pick' = أزرار اختيار (o = [[قيمة، اسم]...]) — شاشة الإعدادات ترسمها صف أزرار تحت العنوان
var VILLAGE_SCHEMA = [
    { id: 'game', n: 'اللعبة', f: [
        { k: 'mafiaCount', n: 'عدد المافيا', t: 'pick', o: [['auto', 'تلقائي'], [1, '1'], [2, '2'], [3, '3'], [4, '4']], d: 'auto',
            desc: 'التلقائي: مافيا واحد لكل 4 لاعبين. ومعهم دائمًا طبيب ومحقق، وتقدر تضيف أدوار ثانية من «اختر الأدوار» باللوبي.' },
        { k: 'sceneNext', n: 'الانتقال بين المشاهد', t: 'pick', o: [['auto', 'تلقائي'], ['manual', 'أنا أضغط «التالي»']], d: 'auto',
            desc: 'مع «أنا أضغط» ينتظر كل مشهد زرك «التالي ⏭» بشاشة البث.' },
        { k: 'cinema', n: 'المشاهد السينمائية', t: 'pick', o: [['on', 'مفعّلة'], ['off', 'معطّلة']], d: 'on',
            desc: 'مشاهد الليل على البث: القاتل والمحقق والطبيب. عند تعطيلها ينتقل الليل مباشرة إلى الصبح ويُعلن مين مات ومين نجا.' },
        { k: 'maxPlayers', n: 'الحد الأقصى للاعبين', t: 'num', min: MIN_ROOM, max: MAX_ROOM, step: 5, d: 40,
            desc: 'كل لاعب يمسح باركود اللوبي بجواله مرة وحدة. تبدأ اللعبة من 5 لاعبين.' },
        // نفس خيارات الرسوم الخمسة بكل ألعاب المنصة الثري دي (js/agp-gfx.js) — تنقرا بشاشة البث بس
        { k: 'gfx', n: 'الرسومات', t: 'pick', o: GFX_OPTIONS, d: 'auto', desc: 'تلقائي: يبدأ متوازن وينزل لحاله لو الجهاز ما لحق' }
    ] },
    { id: 'time', n: 'الوقت', extra: true, f: [
        { k: 'nightSec', n: 'مدة الليل', t: 'num', min: 15, max: 120, step: 5, d: 40, u: 'ث', desc: 'كل الأدوار تختار بنفس الوقت من جوالاتها' },
        { k: 'talkSec', n: 'مدة النقاش', t: 'num', min: 0, max: 600, step: 10, d: 60, u: 'ث', desc: '0 = التصويت على طول بعد الصبح' },
        { k: 'voteSec', n: 'مدة التصويت', t: 'num', min: 15, max: 180, step: 5, d: 30, u: 'ث' }
    ] }
];
var VILLAGE_DEFAULTS = { system: 'village', killMode: 'each' };   // الافتراضي: كل مافيا يقتل لاعبًا
VILLAGE_SCHEMA.forEach(function (g) { g.f.forEach(function (f) { VILLAGE_DEFAULTS[f.k] = f.d; }); });
VILLAGE_ROLES.forEach(function (r) { VILLAGE_DEFAULTS['v_' + r.k] = r.d; });

function clampNum(v, f) {
    v = Number(v); if (!isFinite(v)) v = f.d;
    v = Math.round(v / (f.step || 1)) * (f.step || 1);
    return Math.max(f.min, Math.min(f.max, v));
}
function validateVillage(src) {
    var out = { system: 'village' };
    VILLAGE_SCHEMA.forEach(function (g) { g.f.forEach(function (f) {
        if (f.t === 'pick') { var hit = f.o.filter(function (o) { return String(o[0]) === String(src[f.k]); })[0]; out[f.k] = hit ? hit[0] : f.d; }
        else out[f.k] = clampNum(src[f.k], f);
    }); });
    VILLAGE_ROLES.forEach(function (r) { out['v_' + r.k] = clampNum(src['v_' + r.k], r); });
    out.killMode = KILL_MODES.indexOf(src.killMode) >= 0 ? src.killMode : 'each';
    return out;
}
/** عدد كل دور بنظام القرية (بدون المواطنين) */
function villageCounts(s) { var o = {}; VILLAGE_ROLES.forEach(function (r) { o[r.k] = s['v_' + r.k] || 0; }); return o; }
function villageMin(s) {
    var c = villageCounts(s), sum = 0, maf = 0;
    VILLAGE_ROLES.forEach(function (r) { sum += c[r.k]; if (r.team === 'mafia') maf += c[r.k]; });
    // فريق المافيا لازم يكون أقل من الباقين من البداية، وكل دور يحتاج لاعب
    return Math.max(MIN_ROOM, sum, maf * 2 + 1);
}

function validate(input) {
    if (input && input.system === 'village') return validateVillage(input);
    var out = {}, src = Object.assign({}, input || {});
    // إعدادات قديمة (قبل الوقت الواحد لليل): مدة الليل = أطول وقت دور كان محفوظ
    if (src.nightSec == null && (src.mafiaSec != null || src.doctorSec != null || src.detectiveSec != null))
        src.nightSec = Math.max(Number(src.mafiaSec) || 0, Number(src.doctorSec) || 0, Number(src.detectiveSec) || 0);
    var fields = CLASSIC_ROLES.slice();
    SCHEMA.forEach(function (g) { fields = fields.concat(g.f); });
    fields.forEach(function (f) {
        var v = src[f.k];
        if (f.t === 'bool') out[f.k] = typeof v === 'boolean' ? v : f.d;
        else if (f.t === 'pick') { var hit = f.o.filter(function (o) { return String(o[0]) === String(v); })[0]; out[f.k] = hit ? hit[0] : f.d; }
        else {
            v = Number(v);
            if (!isFinite(v)) v = f.d;
            v = Math.round(v / f.step) * f.step;
            out[f.k] = Math.max(f.min, Math.min(f.max, v));
        }
    });
    out.disguised = out.detectives ? Math.min(out.disguised, out.mafia) : 0;   // المتخفين من ضمن المافيا، ولا لهم معنى بدون محقق
    out.cardsCount = Math.min(out.cardsCount, enabledCards(out).length);   // ما يتعدى عدد الكروت المفعّلة
    return out;
}

var CARD_IDS = ['recruit', 'shield', 'reveal', 'mislead', 'silence'];
/** هل للكرت فايدة بهالإعدادات؟ الحماية والتضليل يحتاجون محقق، وكشف الهوية يحتاج دور خاص بالمدينة (طبيب/محقق)،
 *  والتجنيد يحتاج روم كبيرة كفاية عشان ما يتعدى 30% (n = عدد اللاعبين لو معروف). */
function cardUseful(c, s, n) {
    if (c === 'shield' || c === 'mislead') return s.detectives > 0;
    if (c === 'reveal') return s.doctors + s.detectives > 0;
    if (c === 'recruit' && n) return (s.mafia + 1) / n <= 0.30;
    return true;
}
/** الكروت المفعّلة بالإعدادات واللي لها فايدة */
function enabledCards(s, n) { return CARD_IDS.filter(function (c) { return s['card_' + c] !== false && cardUseful(c, s, n); }); }

/** أقل عدد لاعبين لهالإعدادات: 5 على الأقل، والمافيا أقل من الباقين، ومواطن واحد على الأقل، والمحقق من 6 لاعبين. */
function minPlayers(s) {
    if (s && s.system === 'village') return villageMin(s);
    return Math.max(MIN_ROOM, s.mafia * 2 + 1, s.mafia + s.doctors + s.detectives + 1, s.detectives > 0 ? 6 : 0);
}

module.exports = { CLASSIC_ROLES: CLASSIC_ROLES, VILLAGE_SCHEMA: VILLAGE_SCHEMA, VILLAGE_ROLES: VILLAGE_ROLES, VILLAGE_DEFAULTS: VILLAGE_DEFAULTS, KILL_MODES: KILL_MODES, villageCounts: villageCounts, SCHEMA: SCHEMA, DEFAULTS: DEFAULTS, validate: validate, minPlayers: minPlayers, enabledCards: enabledCards, cardUseful: cardUseful, MIN_ROOM: MIN_ROOM, MAX_ROOM: MAX_ROOM };
