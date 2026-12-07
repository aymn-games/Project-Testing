/**
 * «برا السالفة» — بنك الكلمات.
 *
 * كل فئة فيها أزواج كلمات متقاربة: الأغلبية تاخذ وحدة، واللاعب برا السالفة
 * ياخذ الثانية (بنمط «كلمة مختلفة»)، أو ما ياخذ شي (بنمط «بدون كلمة»).
 * الأزواج متقاربة عن قصد: التلميح العام يمشي على الكلمتين، والتلميح الدقيق يفضح.
 * الملف يشتغل بالخادم (CommonJS) ونسخة التجربة المحلية تحمّله كما هو.
 */
'use strict';

var CATEGORIES = [
    { id: 'places', n: 'أماكن', pairs: [
        ['مطار', 'محطة قطار'], ['مستشفى', 'صيدلية'], ['مدرسة', 'جامعة'], ['مطعم', 'كافيه'], ['شاطئ', 'مسبح'],
        ['سينما', 'مسرح'], ['مكتبة', 'مكتبة قرطاسية'], ['حديقة حيوان', 'محمية'], ['ملعب', 'صالة رياضية'], ['سوق شعبي', 'مول'],
        ['فندق', 'شاليه'], ['مخيم', 'استراحة'], ['بنك', 'صراف آلي'], ['مسجد', 'مصلى'], ['صالون حلاقة', 'مشغل نسائي'],
        ['محطة بنزين', 'مغسلة سيارات'], ['سجن', 'مركز شرطة'], ['مدينة ملاهي', 'منتزه'], ['صحراء', 'جبل'], ['جزيرة', 'سفينة']
    ] },
    { id: 'food', n: 'أكل وشرب', pairs: [
        ['كبسة', 'مندي'], ['شاورما', 'برجر'], ['بيتزا', 'معكرونة'], ['قهوة عربية', 'شاي'], ['كنافة', 'بسبوسة'],
        ['تمر', 'زبيب'], ['آيسكريم', 'ميلك شيك'], ['عصير برتقال', 'عصير ليمون'], ['فلافل', 'فول'], ['سمبوسة', 'سبرينغ رول'],
        ['كيك', 'دونات'], ['شوكولاتة', 'حلاو'], ['رز', 'برغل'], ['خبز', 'صامولي'], ['حليب', 'لبن'],
        ['جبن', 'زبدة'], ['عسل', 'مربى'], ['بطاطس مقلية', 'شيبس'], ['بيض', 'شكشوكة'], ['سلطة', 'تبولة']
    ] },
    { id: 'animals', n: 'حيوانات', pairs: [
        ['قطة', 'نمر'], ['كلب', 'ذئب'], ['حصان', 'حمار وحشي'], ['جمل', 'زرافة'], ['أسد', 'فهد'],
        ['صقر', 'نسر'], ['دلفين', 'حوت'], ['قرد', 'غوريلا'], ['أرنب', 'سنجاب'], ['بطريق', 'بطة'],
        ['تمساح', 'سحلية'], ['ثعبان', 'دودة'], ['نحلة', 'دبور'], ['فراشة', 'عصفور'], ['خروف', 'ماعز'],
        ['بقرة', 'جاموس'], ['دب', 'باندا'], ['فيل', 'وحيد القرن'], ['ببغاء', 'طاووس'], ['سمكة قرش', 'أخطبوط']
    ] },
    { id: 'things', n: 'أشياء', pairs: [
        ['جوال', 'تابلت'], ['ساعة', 'سوار'], ['نظارة', 'عدسات'], ['مفتاح', 'قفل'], ['شمسية', 'قبعة'],
        ['مخدة', 'بطانية'], ['كرسي', 'كنب'], ['مراية', 'شباك'], ['شاحن', 'سماعة'], ['قلم', 'فرشاة'],
        ['شنطة', 'محفظة'], ['مكنسة', 'ممسحة'], ['ثلاجة', 'فريزر'], ['مكيف', 'مروحة'], ['تلفزيون', 'بروجكتر'],
        ['كاميرا', 'منظار'], ['شمعة', 'فانوس'], ['مقص', 'سكين'], ['صابون', 'شامبو'], ['عطر', 'بخور']
    ] },
    { id: 'jobs', n: 'مهن', pairs: [
        ['طبيب', 'ممرض'], ['معلم', 'مدير مدرسة'], ['طيار', 'مضيف طيران'], ['شرطي', 'حارس أمن'], ['طباخ', 'خباز'],
        ['مهندس', 'نجار'], ['رسام', 'مصور'], ['محامي', 'قاضي'], ['ممثل', 'مذيع'], ['لاعب كرة', 'حكم'],
        ['إطفائي', 'مسعف'], ['مزارع', 'راعي غنم'], ['حلاق', 'خياط'], ['صياد', 'بحّار'], ['ستريمر', 'يوتيوبر']
    ] },
    { id: 'sports', n: 'رياضة وألعاب', pairs: [
        ['كرة قدم', 'كرة سلة'], ['تنس', 'بادل'], ['سباحة', 'غوص'], ['ملاكمة', 'مصارعة'], ['شطرنج', 'دامة'],
        ['بلوت', 'بلايستيشن'], ['دراجة', 'سكيت بورد'], ['ركض', 'مشي'], ['تزلج', 'ركوب أمواج'], ['بولينج', 'بلياردو'],
        ['كرة طائرة', 'كرة يد'], ['قولف', 'هوكي'], ['رماية', 'سهام'], ['يوغا', 'تمارين ضغط'], ['سباق سيارات', 'تطعيس']
    ] },
    { id: 'transport', n: 'مواصلات', pairs: [
        ['طيارة', 'هليكوبتر'], ['سيارة', 'تاكسي'], ['باص', 'مترو'], ['قارب', 'جت سكي'], ['دباب', 'دراجة نارية'],
        ['قطار', 'ترام'], ['شاحنة', 'ونيت'], ['سيارة إسعاف', 'سيارة شرطة'], ['منطاد', 'مظلة'], ['صاروخ', 'قمر صناعي']
    ] },
    { id: 'life', n: 'مناسبات وحياة', pairs: [
        ['عرس', 'ملكة'], ['عيد', 'رمضان'], ['تخرج', 'حفلة ميلاد'], ['سفر', 'رحلة بر'], ['امتحان', 'واجب'],
        ['نوم', 'قيلولة'], ['مطر', 'غبار'], ['صيف', 'ربيع'], ['شروق', 'غروب'], ['زحمة', 'إشارة مرور']
    ] }
];

/** كل الأزواج (لفئة معيّنة أو الكل) كمفاتيح ثابتة 'فئة:رقم' عشان ما يتكرر الزوج بنفس الروم. */
function allKeys(cat) {
    var out = [];
    CATEGORIES.forEach(function (c) {
        if (cat && cat !== 'all' && c.id !== cat) return;
        c.pairs.forEach(function (p, i) { out.push(c.id + ':' + i); });
    });
    return out;
}

function byKey(key) {
    var parts = String(key).split(':'), c = CATEGORIES.find(function (x) { return x.id === parts[0]; });
    var p = c && c.pairs[Number(parts[1])];
    return p ? { cat: c.id, catName: c.n, a: p[0], b: p[1] } : null;
}

/**
 * يختار زوج بعيد عن آخر الأزواج المستخدمة بالروم، ويقلب الترتيب عشوائياً
 * (فمرة «مطار» للأغلبية ومرة للبرا السالفة).
 * @returns {{cat, catName, word, alt, key}}
 */
function pick(cat, recent, rnd) {
    rnd = rnd || Math.random;
    var keys = allKeys(cat);
    if (!keys.length) keys = allKeys('all');
    var fresh = keys.filter(function (k) { return (recent || []).indexOf(k) < 0; });
    if (!fresh.length) fresh = keys;
    var key = fresh[Math.floor(rnd() * fresh.length)], p = byKey(key), flip = rnd() < 0.5;
    return { cat: p.cat, catName: p.catName, word: flip ? p.b : p.a, alt: flip ? p.a : p.b, key: key };
}

/**
 * توحيد الكتابة العربية للمقارنة: بدون تشكيل وتطويل ومسافات، والهمزات ألف،
 * والتاء المربوطة هاء، والألف المقصورة ياء، وبدون «ال» بالبداية.
 */
function normalize(s) {
    var t = String(s == null ? '' : s).toLowerCase()
        .replace(/[ً-ْٰـ]/g, '')
        .replace(/[أإآٱ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي').replace(/ؤ/g, 'و').replace(/ئ/g, 'ي')
        .replace(/[^ء-يa-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
    return t.split(' ').map(function (w) { return w.length > 3 && w.indexOf('ال') === 0 ? w.slice(2) : w; }).join('');
}

/** تخمين الكلمة: يطابق بعد التوحيد (مطار = المطار = مطار.) */
function matches(guess, word) {
    var g = normalize(guess), w = normalize(word);
    return !!g && g === w;
}

/** التلميح فيه الكلمة نفسها؟ (ممنوع ذكرها مباشرة) */
function containsWord(hint, word) {
    var h = normalize(hint), w = normalize(word);
    return w.length >= 2 && h.indexOf(w) >= 0;
}

var WORD_MAX = 24;
function cleanWord(w) { return String(w == null ? '' : w).replace(/[\u0000-\u001f<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, WORD_MAX); }

/**
 * كلمة يختارها المذيع من شاشته (للمباراة الجاية) ← نفس شكل pick().
 *   {cat, word}: كلمة من البنك، وبرا السالفة ياخذ الكلمة اللي معها بالزوج
 *   {cat, word, alt, custom:true}: كلمة من عنده، وكلمة برا السالفة اختيارية (بدونها ما توصله كلمة)
 * @returns {{cat, catName, word, alt, key}|{err}}
 */
function resolvePick(req) {
    req = req || {};
    var cat = CATEGORIES.find(function (c) { return c.id === req.cat; });
    var word = cleanWord(req.word);
    if (!req.custom) {
        var hit = null;
        (cat ? [cat] : CATEGORIES).some(function (c) {
            return c.pairs.some(function (p, i) {
                var j = normalize(p[0]) === normalize(word) ? 0 : normalize(p[1]) === normalize(word) ? 1 : -1;
                if (j < 0) return false;
                hit = { cat: c.id, catName: c.n, word: p[j], alt: p[1 - j], key: c.id + ':' + i };
                return true;
            });
        });
        return hit || { err: 'الكلمة مو موجودة بالفئة' };
    }
    var alt = cleanWord(req.alt) || null;
    if (word.length < 2) return { err: 'اكتب كلمة من حرفين أو أكثر' };
    if (alt && normalize(alt) === normalize(word)) return { err: 'كلمة برا السالفة لازم تختلف' };
    return { cat: cat ? cat.id : 'custom', catName: cat ? cat.n : 'كلمة من المذيع', word: word, alt: alt, key: 'custom:' + normalize(word), custom: true };
}

/**
 * خيارات التخمين الأخير: كلمة الأغلبية + ٧ كلمات قريبة منها، كلها من نفس الفئة
 * (وأولها كلمة برا السالفة نفسها لو عنده كلمة، لأنها أقرب وحدة). الترتيب عشوائي.
 * @returns {string[]} n كلمات بدون تكرار
 */
function choices(key, word, alt, rnd, n) {
    rnd = rnd || Math.random; n = n || 8;
    var c = CATEGORIES.find(function (x) { return x.id === String(key).split(':')[0]; });
    var seen = {}, out = [];
    function add(w) { var k = normalize(w); if (!w || seen[k]) return; seen[k] = 1; out.push(w); }
    add(word); add(alt);
    var pool = [];
    (c ? [c] : CATEGORIES).forEach(function (cat) { cat.pairs.forEach(function (p) { pool.push(p[0], p[1]); }); });
    shuffleIn(pool, rnd).forEach(function (w) { if (out.length < n) add(w); });
    return shuffleIn(out, rnd);
}
function shuffleIn(a, rnd) {
    a = a.slice();
    for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(rnd() * (i + 1)), t = a[i]; a[i] = a[j]; a[j] = t; }
    return a;
}

var CATEGORY_OPTIONS = [{ v: 'all', n: 'كل الفئات' }].concat(CATEGORIES.map(function (c) { return { v: c.id, n: c.n }; }));

module.exports = { CATEGORIES: CATEGORIES, CATEGORY_OPTIONS: CATEGORY_OPTIONS, pick: pick, normalize: normalize, matches: matches, containsWord: containsWord, allKeys: allKeys, choices: choices, resolvePick: resolvePick };
