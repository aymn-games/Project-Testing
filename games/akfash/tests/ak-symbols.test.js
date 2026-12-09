'use strict';

// «أكفش»: سجل الرموز، تطبيع العربي، المطابقة الكتابية، وتوزيع الرموز داخل الكرت.
var test = require('node:test');
var assert = require('node:assert/strict');
var fs = require('fs');
var path = require('path');
var Symbols = require('../core/ak-symbols');
var Arabic = require('../core/ak-arabic');
var Layout = require('../core/ak-layout');
var Deck = require('../core/ak-deck');

var ROOT = path.join(__dirname, '..', '..', '..');

test('السجل: 57 رمز، id = الترتيب، key فريد، وكل الحقول موجودة', function () {
    assert.equal(Symbols.SYMBOLS.length, Deck.SYMBOLS);
    var keys = new Set();
    Symbols.SYMBOLS.forEach(function (s, i) {
        assert.equal(s.id, i);
        assert.match(s.key, /^[a-z]+$/);
        assert.ok(!keys.has(s.key)); keys.add(s.key);
        assert.ok(s.nameAr && s.nameEn && Array.isArray(s.aliases) && s.aliases.length >= 1, s.key);
        assert.ok(Symbols.CATEGORIES[s.category], s.key + ' category');
        assert.equal(s.asset, '/games/akfash/assets/symbols/' + s.key + '.svg');
        assert.equal(s.assetType, 'svg');
        assert.ok(/Original artwork/.test(s.license));
    });
});

test('كل رمز له ملف SVG، والرسمة بدون نصوص أو صور خارجية', function () {
    Symbols.SYMBOLS.forEach(function (s) {
        var f = path.join(ROOT, s.asset);
        assert.ok(fs.existsSync(f), f);
        var svg = fs.readFileSync(f, 'utf8');
        assert.match(svg, /^<svg[^>]+viewBox="0 0 100 100"/);
        assert.ok(!/<text|<image|href="http/.test(svg), s.key + ' has text or external refs');
    });
});

test('الفئات متنوعة (كل فئات الطلب موجودة)', function () {
    var cats = new Set(Symbols.SYMBOLS.map(function (s) { return s.category; }));
    ['food', 'animal', 'landmark', 'plant', 'transport', 'electronics', 'tool', 'space', 'sport', 'shape', 'sign'].forEach(function (c) { assert.ok(cats.has(c), c); });
    var styles = new Set(Symbols.SYMBOLS.map(function (s) { return s.style; }));
    assert.ok(styles.size >= 5, 'أنماط رسم متنوعة');
});

test('التطبيع: تشكيل، تطويل، ألف، تاء مربوطة، ألف مقصورة، ترقيم، مسافات، حروف إنجليزية، «ال»', function () {
    var N = Arabic.normalize;
    assert.equal(N('السَّيَّارَة'), N('سياره'));
    assert.equal(N('تفاحـــة'), N('تفاحه'));
    assert.equal(N('أسد'), N('اسد')); assert.equal(N('إسد'), N('آسد'));
    assert.equal(N('مستشفى'), N('مستشفي'));
    assert.equal(N('  كرة   قدم!! '), 'كره قدم');
    assert.equal(N('CAR'), 'car');
    assert.equal(N('الصاروخ'), 'صاروخ');
    assert.equal(N('؟؟؟'), '');
});

test('الأمثلة المطلوبة تنقبل', function () {
    var M = Arabic.matchAnswer, id = function (k) { return Symbols.BY_KEY[k].id; };
    ['سيارة', 'سياره', 'السيارة', 'عربية'].forEach(function (t) { assert.equal(M(t), id('car'), t); });
    ['صاروخ', 'الصاروخ'].forEach(function (t) { assert.equal(M(t), id('rocket'), t); });
    ['جوال', 'هاتف', 'موبايل', 'تليفون', 'الجوال'].forEach(function (t) { assert.equal(M(t), id('phone'), t); });
    ['نظارة', 'نظاره', 'نظارات', 'النظارة'].forEach(function (t) { assert.equal(M(t), id('glasses'), t); });
    ['أسد', 'اسد', 'الأسد'].forEach(function (t) { assert.equal(M(t), id('lion'), t); });
    ['كرة قدم', 'كوره قدم', 'كورة قدم', 'كرة القدم'].forEach(function (t) { assert.equal(M(t), id('football'), t); });
    ['تفاحة', 'تفاح', 'التفاحة', 'التفاح'].forEach(function (t) { assert.equal(M(t), id('apple'), t); });
});

test('كل اسم رسمي وبديل يطابق رمزه هو (مع وبدون «ال» وتشكيل)', function () {
    Symbols.SYMBOLS.forEach(function (s) {
        Arabic.namesOf(s).forEach(function (n) {
            assert.equal(Arabic.matchAnswer(n), s.id, s.key + ': ' + n);
            assert.equal(Arabic.matchAnswer(' ' + n + ' ؟'), s.id, s.key + ': ' + n + ' مع ترقيم');
        });
    });
});

test('ما فيه اسم بديل يشير لرمزين', function () {
    assert.deepEqual(Arabic.buildIndex(Symbols.SYMBOLS).conflicts, []);
    // والفحص نفسه يشتغل: نضيف رمز وهمي بنفس الاسم
    var fake = Symbols.SYMBOLS.concat([{ id: 99, nameAr: 'سياره', nameEn: 'X', aliases: [] }]);
    assert.ok(Arabic.buildIndex(fake).conflicts.length > 0);
});

test('رفض الكلمات العامة والأسماء الغلط والمطابقة الجزئية', function () {
    ['شيء', 'شي', 'حيوان', 'أكل', 'اكل', 'طعام', 'فاكهة', 'رمز', 'شكل', 'لعبة', 'كرة', 'سيار', 'سيارةة ب', 'تفاحة سيارة', '', '   ', '😀', 'ا', 'ال'].forEach(function (t) {
        assert.equal(Arabic.matchAnswer(t), null, JSON.stringify(t));
    });
});

test('التوزيع: 8 رموز، داخل الكرت، بدون تداخل، وما فيه رمز صغير مرة — لكل الكروت وبذور كثيرة', function () {
    var n = 0;
    Deck.FULL_DECK.forEach(function (card, ci) {
        for (var s = 0; s < 60; s++) {
            var l = Layout.layoutCard(card, 'seed-' + ci + '-' + s);
            assert.equal(l.length, 8);
            assert.deepEqual(l.map(function (x) { return x.id; }).sort(function (a, b) { return a - b; }), card.slice().sort(function (a, b) { return a - b; }));
            assert.deepEqual(Layout.verifyLayout(l), [], 'card ' + ci + ' seed ' + s);
            l.forEach(function (x) { assert.ok(x.rot >= 0 && x.rot < 360); });
            n++;
        }
    });
    assert.equal(n, 57 * 60);
});

test('التوزيع ثابت لنفس البذرة، ويختلف بين البذور (مواضع وأحجام وزوايا)', function () {
    var c = Deck.FULL_DECK[5];
    assert.deepEqual(Layout.layoutCard(c, 'abc'), Layout.layoutCard(c, 'abc'));
    var a = Layout.layoutCard(c, 'abc'), b = Layout.layoutCard(c, 'xyz');
    assert.notDeepEqual(a, b);
    var sizes = a.map(function (x) { return x.h; });
    assert.ok(Math.max.apply(null, sizes) / Math.min.apply(null, sizes) > 1.3, 'أحجام مختلفة');
    assert.ok(new Set(a.map(function (x) { return x.rot; })).size >= 6, 'زوايا مختلفة');
});

test('verifyLayout يكتشف التداخل والخروج من الكرت والحجم الصغير', function () {
    assert.ok(Layout.verifyLayout([{ id: 1, x: 0, y: 0, h: 0.3 }, { id: 2, x: 0.1, y: 0, h: 0.3 }]).length > 0);
    assert.ok(Layout.verifyLayout([{ id: 1, x: 0.9, y: 0, h: 0.3 }]).length > 0);
    assert.ok(Layout.verifyLayout([{ id: 1, x: 0, y: 0, h: 0.05 }]).length > 0);
});
