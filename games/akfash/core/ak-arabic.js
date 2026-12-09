/**
 * «أكفش» — تطبيع النص العربي ومطابقة الإجابة الكتابية باسم الرمز.
 *
 * التطبيع (normalize): أحرف إنجليزية صغيرة، بدون تشكيل ولا تطويل، أشكال الألف كلها
 * «ا»، التاء المربوطة «ه»، الألف المقصورة «ي»، ؤ←و ئ←ي، الحروف الخليجية (چ←ك گ←ق
 * ڤ←ف پ←ب)، بدون علامات ترقيم أو إيموجي، مسافة وحدة بين الكلمات، و«ال» التعريف
 * تنشال من أول كل كلمة أطول من 3 حروف (السيارة = سيارة).
 *
 * المطابقة تامة بعد التطبيع فقط (مع أو بدون مسافات) — لا مطابقة جزئية ولا تقريبية،
 * فكلمات عامة مثل «شيء» أو «حيوان» ما تطابق أي رمز. الفهرس ينبني مرة وحدة، ولو اسم
 * يشير لرمزين يرمي خطأ عند التحميل (والاختبارات تتأكد).
 */
(function (root, factory) {
    if (typeof module === 'object' && module.exports) module.exports = factory(require('./ak-symbols'));
    else { root.AKFASH = root.AKFASH || {}; root.AKFASH.Arabic = factory(root.AKFASH.Symbols); }
})(typeof self !== 'undefined' ? self : this, function (Symbols) {
    'use strict';


    var TASHKEEL = /[ؐ-ًؚ-ٰٟۖ-ۭ]/g;
    var MAP = { 'أ': 'ا', 'إ': 'ا', 'آ': 'ا', 'ٱ': 'ا', 'ة': 'ه', 'ى': 'ي', 'ؤ': 'و', 'ئ': 'ي', 'چ': 'ك', 'گ': 'ق', 'ڤ': 'ف', 'پ': 'ب', 'ک': 'ك', 'ی': 'ي', 'ھ': 'ه' };
    var MAP_RE = new RegExp('[' + Object.keys(MAP).join('') + ']', 'g');

    function normalize(text) {
        var s = String(text == null ? '' : text).toLowerCase();
        s = s.replace(TASHKEEL, '').replace(/ـ/g, '');
        s = s.replace(/[٠-٩]/g, function (d) { return String(d.charCodeAt(0) - 0x660); });
        s = s.replace(MAP_RE, function (c) { return MAP[c]; });
        s = s.replace(/[^\p{L}\p{N}\s]/gu, ' ');
        s = s.replace(/\s+/g, ' ').trim();
        if (!s) return '';
        return s.split(' ').map(function (w) { return w.length > 3 && w.indexOf('ال') === 0 ? w.slice(2) : w; }).join(' ');
    }

    /** كل الأسماء المقبولة لرمز (قبل التطبيع): الاسم الرسمي، البدائل، والاسم الإنجليزي */
    function namesOf(sym) { return [sym.nameAr].concat(sym.aliases, [sym.nameEn]); }

    function buildIndex(symbols) {
        var index = new Map(), conflicts = [];
        function put(k, id, src) {
            if (!k) return;
            if (index.has(k) && index.get(k) !== id) conflicts.push('"' + src + '" → ' + index.get(k) + ' & ' + id);
            else index.set(k, id);
        }
        symbols.forEach(function (sym) {
            namesOf(sym).forEach(function (n) {
                var k = normalize(n);
                put(k, sym.id, n);
                put(k.replace(/ /g, ''), sym.id, n);
            });
        });
        return { index: index, conflicts: conflicts };
    }

    var BUILT = buildIndex(Symbols.SYMBOLS);
    if (BUILT.conflicts.length) throw new Error('akfash-arabic: conflicting aliases: ' + BUILT.conflicts.join('; '));
    var INDEX = BUILT.index;

    /**
     * رقم الرمز اللي يطابق النص بالضبط بعد التطبيع، أو null.
     * @param {string} text
     * @returns {number|null}
     */
    function matchAnswer(text) {
        var k = normalize(String(text == null ? '' : text).slice(0, 80));
        if (!k) return null;
        if (INDEX.has(k)) return INDEX.get(k);
        var compact = k.replace(/ /g, '');
        return INDEX.has(compact) ? INDEX.get(compact) : null;
    }

    return { normalize: normalize, matchAnswer: matchAnswer, buildIndex: buildIndex, namesOf: namesOf, INDEX: INDEX };
});
