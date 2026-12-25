/**
 * «قلّدها» — مخطط إعدادات المباراة والتحقق منها (الخادم هو المرجع).
 * نفس شكل مخطط «طابق اللون» (color-match/cm-settings.js): وحقول شاشة الإعدادات games/sound-mimic/sm-settings.js لازم تطابقه (الاختبار يقارنهم).
 * الأنواع: num (عدّاد) · pick (مجموعة أزرار كبسولة، ولكل خيار وصف d).
 */
'use strict';

var MAX_ROOM = 7;

var CATS = [
    { v: 'mix', n: 'خليط', d: 'من كل الأنواع، وأولها المقاطع والريأكشنات والمقولات' },
    { v: 'clips', n: 'مقاطع', d: 'مقاطع من فيديوهات تنرفع من صفحة الأصوات. لو فاضية تطلع ريأكشنات ومقولات' },
    { v: 'reactions', n: 'ريأكشنات', d: 'ضحكات، شهقة، صرخة، بكي، «احم احم» وغيرها' },
    { v: 'quotes', n: 'مقولات', d: 'أمثال وجمل مشهورة: «جبتك يا عبد المعين تعين»...' },
    { v: 'animals', n: 'حيوانات', d: 'قطة، ديك، حمار، ذيب، أسد وغيرها' },
    { v: 'effects', n: 'مؤثرات', d: 'با دم تس، قيم أوفر، سيارة شرطة، بوري المهرّج وغيرها' },
    { v: 'phrases', n: 'لهجات', d: 'جمل قصيرة بلهجات عربية: سعودي، مصري، عراقي، مغربي...' }
];
var LEVELS = [
    { v: 'easy', n: 'سهل', d: 'التقليد القريب ياخذ نسبة عالية' },
    { v: 'normal', n: 'متوسط', d: 'متوازن: كل ما قرّب التقليد من الأصلي زادت النسبة' },
    { v: 'hard', n: 'صعب', d: 'لازم النطق والنغمة والتوقيت يكونون قريبين جداً' }
];

var SCHEMA = [
    { id: 'match', n: 'المباراة', f: [
        { k: 'maxPlayers', n: 'عدد اللاعبين بالغرفة', t: 'num', min: 2, max: MAX_ROOM, step: 1, d: 7, desc: 'من 2 لين 7 لاعبين' },
        { k: 'rounds', n: 'عدد الجولات', t: 'num', min: 1, max: 10, step: 1, d: 3, desc: 'كل جولة صوت جديد، والفوز لأعلى مجموع' },
        { k: 'level', n: 'صعوبة التقييم', t: 'pick', d: 'normal', o: LEVELS }
    ] },
    { id: 'sound', n: 'الأصوات', f: [
        { k: 'cat', n: 'نوع الأصوات', t: 'pick', d: 'mix', o: CATS },
        { k: 'plays', n: 'كم مرة يشتغل الصوت', t: 'num', min: 1, max: 3, step: 1, d: 2, desc: 'يشتغل بشاشة البث وبجوالات اللاعبين بنفس الوقت' },
        { k: 'recordSec', n: 'وقت التسجيل', t: 'num', min: 10, max: 60, step: 5, d: 25, u: 'ث', desc: 'يقدر اللاعب يعيد تسجيله خلاله، وينتهي بدري لو الكل أرسلوا' }
    ] }
];
var ALL = [].concat.apply([], SCHEMA.map(function (g) { return g.f; }));

function validate(input) {
    var out = {}, src = input || {};
    ALL.forEach(function (f) {
        var v = src[f.k];
        if (f.t === 'pick') { out[f.k] = f.o.some(function (o) { return o.v === v; }) ? v : f.d; return; }
        v = v == null || v === '' ? f.d : Number(v); if (!isFinite(v)) v = f.d;
        out[f.k] = Math.max(f.min, Math.min(f.max, Math.round(v / f.step) * f.step));
    });
    return out;
}

module.exports = { CATS: CATS, SCHEMA: SCHEMA, validate: validate, MAX_ROOM: MAX_ROOM };
