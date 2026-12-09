'use strict';

// «صِدها»: صحة المجموعة الرياضية (المستوي الإسقاطي من الرتبة 7) — كل الأزواج، مو عينة.
var test = require('node:test');
var assert = require('node:assert/strict');
var Deck = require('../core/ak-deck');

function sharedCount(a, b) { var s = new Set(a); return b.filter(function (x) { return s.has(x); }).length; }
function allPairs(cards) {
    var n = 0;
    for (var i = 0; i < cards.length; i++) for (var j = i + 1; j < cards.length; j++) {
        n++;
        assert.equal(sharedCount(cards[i], cards[j]), 1, 'cards ' + i + ',' + j);
    }
    return n;
}

test('المعادلات: N = q² + q + 1 = 57، والرموز بكل كرت q + 1 = 8', function () {
    assert.equal(Deck.ORDER, 7);
    assert.equal(Deck.SYMBOLS, 7 * 7 + 7 + 1);
    assert.equal(Deck.SYMBOLS, 57);
    assert.equal(Deck.PER_CARD, 8);
});

test('عدد الكروت 57، وعدد الرموز الفريدة 57', function () {
    assert.equal(Deck.FULL_DECK.length, 57);
    var all = new Set();
    Deck.FULL_DECK.forEach(function (c) { c.forEach(function (s) { all.add(s); }); });
    assert.equal(all.size, 57);
    all.forEach(function (s) { assert.ok(s >= 0 && s < 57 && Number.isInteger(s)); });
});

test('كل كرت فيه 8 رموز بالضبط وبدون تكرار داخل الكرت', function () {
    Deck.FULL_DECK.forEach(function (c, i) {
        assert.equal(c.length, 8, 'card ' + i);
        assert.equal(new Set(c).size, 8, 'card ' + i + ' repeats');
    });
});

test('كل رمز يطلع بـ 8 كروت بالضبط (توازن المستوي الإسقاطي)', function () {
    var cnt = new Array(57).fill(0);
    Deck.FULL_DECK.forEach(function (c) { c.forEach(function (s) { cnt[s]++; }); });
    cnt.forEach(function (n, s) { assert.equal(n, 8, 'symbol ' + s); });
});

test('كل المقارنات الـ1,596 بين 57 كرت: رمز مشترك واحد بالضبط', function () {
    assert.equal(allPairs(Deck.FULL_DECK), 1596);
    var v = Deck.verifyDeck(Deck.FULL_DECK, 8);
    assert.equal(v.ok, true); assert.equal(v.pairs, 1596); assert.equal(v.symbols, 57);
});

test('كل المقارنات الـ1,485 عند استخدام 55 كرت (عدة مجموعات فرعية مخلوطة)', function () {
    for (var k = 0; k < 25; k++) {
        var sub = Deck.shuffle(Deck.FULL_DECK).slice(0, 55);
        assert.equal(allPairs(sub), 1485);
    }
});

test('الخلط ما يغيّر القاعدة: نفس الكروت، وكل الأزواج سليمة', function () {
    for (var k = 0; k < 20; k++) {
        var sh = Deck.shuffle(Deck.FULL_DECK);
        assert.equal(sh.length, 57);
        assert.deepEqual(sh.map(String).sort(), Deck.FULL_DECK.map(String).sort());
        assert.equal(Deck.verifyDeck(sh, 8).ok, true);
    }
    var a = [1, 2, 3, 4, 5]; Deck.shuffle(a); assert.deepEqual(a, [1, 2, 3, 4, 5], 'الأصل ما يتغير');
});

test('Fisher-Yates: كل ترتيب ممكن (توزيع منتظم تقريباً على 3 عناصر)', function () {
    var counts = {};
    for (var i = 0; i < 6000; i++) { var k = Deck.shuffle([0, 1, 2]).join(''); counts[k] = (counts[k] || 0) + 1; }
    assert.equal(Object.keys(counts).length, 6);
    Object.keys(counts).forEach(function (k) { assert.ok(counts[k] > 800 && counts[k] < 1200, k + ':' + counts[k]); });
});

test('getCommonSymbol يرجع الرمز المشترك الوحيد لكل زوج', function () {
    for (var i = 0; i < 57; i++) for (var j = i + 1; j < 57; j++) {
        var s = Deck.getCommonSymbol(Deck.FULL_DECK[i], Deck.FULL_DECK[j]);
        assert.ok(Deck.FULL_DECK[i].indexOf(s) >= 0 && Deck.FULL_DECK[j].indexOf(s) >= 0);
    }
});

test('getCommonSymbol يرمي خطأ لو ما فيه رمز مشترك أو فيه أكثر من واحد', function () {
    assert.throws(function () { Deck.getCommonSymbol([1, 2, 3], [4, 5, 6]); }, function (e) { return e.code === 'NO_COMMON'; });
    assert.throws(function () { Deck.getCommonSymbol([1, 2, 3], [2, 3, 9]); }, function (e) { return e.code === 'MULTIPLE_COMMON'; });
    assert.equal(Deck.getCommonSymbol([1, 2, 3], [3, 7, 8]), 3);
});

test('المولّد صحيح لأي رتبة أولية (2، 3، 5) ويرفض غير الأولية', function () {
    [2, 3, 5].forEach(function (q) {
        var d = Deck.buildDeck(q), v = Deck.verifyDeck(d, q + 1);
        assert.equal(d.length, q * q + q + 1); assert.equal(v.ok, true); assert.equal(v.symbols, q * q + q + 1);
    });
    assert.throws(function () { Deck.buildDeck(6); });
});

test('verifyDeck يكتشف كرت خربان', function () {
    var bad = Deck.FULL_DECK.map(function (c) { return c.slice(); });
    bad[3][0] = bad[3][1];
    assert.equal(Deck.verifyDeck(bad, 8).ok, false);
});
