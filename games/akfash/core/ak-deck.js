/**
 * «صِدها» — مجموعة الكروت الرياضية (Finite Projective Plane).
 *
 * المستوي الإسقاطي المنتهي من الرتبة q (q عدد أولي):
 *   عدد الرموز = عدد الكروت = q² + q + 1، وكل كرت فيه q + 1 رمز،
 *   وأي كرتين مختلفين يشتركون في رمز واحد بالضبط.
 * مع q = 7: 57 رمز، 57 كرت، 8 رموز بكل كرت.
 *
 * البناء (الحساب بباقي القسمة على q):
 *   النقاط (= الرموز): (x, y) لكل x, y ← رقمها x·q + y   (49 رمز)
 *                      نقطة الميل m باللانهاية ← q² + m   (7 رموز)
 *                      نقطة اللانهاية الرأسية ← q² + q     (رمز واحد)
 *   الخطوط (= الكروت): y = m·x + b لكل m, b ← نقاطها (x, m·x+b) + نقطة الميل m
 *                      x = c ← نقاطها (c, y) + نقطة اللانهاية الرأسية
 *                      خط اللانهاية ← كل نقاط الميل + اللانهاية الرأسية
 *
 * الملف يشتغل بالمتصفح (window.AKFASH.Deck) وبـ Node (للاختبارات).
 * المجموعة تنبني مرة وحدة عند تحميل الملف (FULL_DECK) وتنتحقق بالكامل، ولا
 * تنعاد بأي جولة. الخلط (Fisher-Yates) يغيّر ترتيب الكروت بس، فما يأثر على
 * القاعدة الرياضية. وأي مجموعة فرعية من كروت صحيحة تبقى صحيحة.
 */
(function (root, factory) {
    if (typeof module === 'object' && module.exports) module.exports = factory();
    else { root.AKFASH = root.AKFASH || {}; root.AKFASH.Deck = factory(); }
})(typeof self !== 'undefined' ? self : this, function () {
    'use strict';


    var ORDER = 7;

    function isPrime(n) {
        if (n < 2 || n !== Math.floor(n)) return false;
        for (var i = 2; i * i <= n; i++) if (n % i === 0) return false;
        return true;
    }

    /** يبني كل كروت المستوي الإسقاطي من الرتبة q. كل كرت مصفوفة أرقام رموز مرتبة. */
    function buildDeck(q) {
        if (!isPrime(q)) throw new Error('akfash-deck: order must be prime, got ' + q);
        var cards = [], m, b, x, c, y;
        var slope = function (k) { return q * q + k; }, vertical = q * q + q;
        for (m = 0; m < q; m++) {
            for (b = 0; b < q; b++) {
                var card = [];
                for (x = 0; x < q; x++) card.push(x * q + ((m * x + b) % q));
                card.push(slope(m));
                cards.push(card);
            }
        }
        for (c = 0; c < q; c++) {
            var vcard = [];
            for (y = 0; y < q; y++) vcard.push(c * q + y);
            vcard.push(vertical);
            cards.push(vcard);
        }
        var inf = [];
        for (m = 0; m < q; m++) inf.push(slope(m));
        inf.push(vertical);
        cards.push(inf);
        return cards.map(function (cd) { return cd.slice().sort(function (a, z) { return a - z; }); });
    }

    /**
     * الرمز المشترك الوحيد بين كرتين (مصفوفتين أرقام رموز).
     * @returns {number} رقم الرمز
     * @throws لو ما فيه رمز مشترك أو فيه أكثر من واحد — الجولة المتأثرة لازم تتوقف
     */
    function getCommonSymbol(a, b) {
        if (!Array.isArray(a) || !Array.isArray(b)) throw new Error('getCommonSymbol: cards must be arrays');
        var set = new Set(a), common = [];
        for (var i = 0; i < b.length; i++) if (set.has(b[i]) && common.indexOf(b[i]) < 0) common.push(b[i]);
        if (common.length !== 1) {
            var err = new Error('getCommonSymbol: expected exactly 1 common symbol, found ' + common.length);
            err.code = common.length ? 'MULTIPLE_COMMON' : 'NO_COMMON';
            err.common = common;
            throw err;
        }
        return common[0];
    }

    /**
     * تحقق كامل (كل الأزواج، مو عينة) من مجموعة كروت.
     * @returns {{ok:boolean, errors:string[], pairs:number, symbols:number}}
     */
    function verifyDeck(cards, perCard) {
        var errors = [], pairs = 0, all = new Set();
        cards.forEach(function (cd, i) {
            if (perCard && cd.length !== perCard) errors.push('card ' + i + ' has ' + cd.length + ' symbols');
            if (new Set(cd).size !== cd.length) errors.push('card ' + i + ' repeats a symbol');
            cd.forEach(function (s) { all.add(s); });
        });
        for (var i = 0; i < cards.length; i++) {
            var si = new Set(cards[i]);
            for (var j = i + 1; j < cards.length; j++) {
                pairs++;
                var n = 0;
                for (var k = 0; k < cards[j].length; k++) if (si.has(cards[j][k])) n++;
                if (n !== 1) errors.push('cards ' + i + ',' + j + ' share ' + n + ' symbols');
            }
        }
        return { ok: errors.length === 0, errors: errors, pairs: pairs, symbols: all.size };
    }

    /** رقم عشوائي آمن بين 0 و n-1 (للخلط) */
    function randInt(n) {
        var c = (typeof globalThis !== 'undefined' && globalThis.crypto) || null;
        if (!c || !c.getRandomValues) return Math.floor(Math.random() * n);
        // رفض العينات الزايدة عشان التوزيع يبقى متساوي تماماً
        var lim = Math.floor(0x100000000 / n) * n, buf = new Uint32Array(1);
        do { c.getRandomValues(buf); } while (buf[0] >= lim);
        return buf[0] % n;
    }

    /** خلط Fisher-Yates — يرجع نسخة جديدة ولا يغيّر الأصل. rand(n) اختياري للاختبارات. */
    function shuffle(arr, rand) {
        var a = arr.slice(), r = rand || randInt;
        for (var i = a.length - 1; i > 0; i--) {
            var j = r(i + 1), t = a[i]; a[i] = a[j]; a[j] = t;
        }
        return a;
    }

    var FULL_DECK = buildDeck(ORDER);
    var CHECK = verifyDeck(FULL_DECK, ORDER + 1);
    if (!CHECK.ok || FULL_DECK.length !== ORDER * ORDER + ORDER + 1) throw new Error('akfash-deck: invalid deck: ' + CHECK.errors.slice(0, 3).join('; '));
    Object.freeze(FULL_DECK); FULL_DECK.forEach(Object.freeze);

    return {
        ORDER: ORDER,
        SYMBOLS: ORDER * ORDER + ORDER + 1,     // 57
        PER_CARD: ORDER + 1,                    // 8
        FULL_DECK: FULL_DECK,
        buildDeck: buildDeck,
        verifyDeck: verifyDeck,
        getCommonSymbol: getCommonSymbol,
        shuffle: shuffle,
        randInt: randInt,
        isPrime: isPrime
    };
});
