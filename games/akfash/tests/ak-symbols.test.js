'use strict';

// «صِدها»: سجل الرموز، تطبيع العربي، المطابقة الكتابية، وتوزيع الرموز داخل الكرت.
var test = require('node:test');
var assert = require('node:assert/strict');
var fs = require('fs');
var path = require('path');
var Symbols = require('../core/ak-symbols');
var Arabic = require('../core/ak-arabic');
var Layout = require('../core/ak-layout');
var Deck = require('../core/ak-deck');

var ROOT = path.join(__dirname, '..', '..', '..');

test('السجل: أكثر من 57 رمز (المباراة تختار 57)، id = الترتيب، key فريد، وكل الحقول موجودة', function () {
    assert.ok(Symbols.SYMBOLS.length >= Deck.SYMBOLS + 20, 'enough symbols to vary between matches');
    var keys = new Set();
    Symbols.SYMBOLS.forEach(function (s, i) {
        assert.equal(s.id, i);
        assert.match(s.key, /^[a-z]+$/);
        assert.ok(!keys.has(s.key)); keys.add(s.key);
        assert.ok(s.nameAr && s.nameEn && Array.isArray(s.aliases) && s.aliases.length >= 1, s.key);
        assert.ok(Symbols.CATEGORIES[s.category], s.key + ' category');
        if (s.assetType === 'svg') {
            assert.equal(s.asset, '/games/akfash/assets/symbols/' + s.key + '.svg');
            assert.ok(/Original artwork/.test(s.license));
        } else {
            assert.equal(s.assetType, 'raster-3d');
            assert.equal(s.asset, '/games/akfash/assets/symbols/' + s.key + '.webp');
            assert.ok(/MIT — Microsoft Fluent Emoji/.test(s.license), s.key + ' license');
        }
    });
});

test('كل رمز له ملف صورة: WebP 256×256 شفاف، أو SVG بدون نصوص أو صور خارجية', function () {
    var svg = 0;
    Symbols.SYMBOLS.forEach(function (s) {
        var f = path.join(ROOT, s.asset);
        assert.ok(fs.existsSync(f), f);
        var b = fs.readFileSync(f);
        if (s.assetType === 'svg') {
            svg++;
            var t = b.toString('utf8');
            assert.match(t, /^<svg[^>]+viewBox="0 0 100 100"/);
            assert.ok(!/<text|<image|href="http/.test(t), s.key + ' has text or external refs');
        } else {
            assert.equal(b.toString('ascii', 0, 4), 'RIFF'); assert.equal(b.toString('ascii', 8, 12), 'WEBP', s.key);
            assert.ok(b.length < 40000, s.key + ' is small enough');
        }
    });
    assert.ok(svg <= 3, 'only symbols without an emoji keep original SVG art');
});

test('الفئات متنوعة (كل فئات الطلب موجودة)', function () {
    var cats = new Set(Symbols.SYMBOLS.map(function (s) { return s.category; }));
    ['food', 'animal', 'landmark', 'plant', 'transport', 'electronics', 'tool', 'space', 'sport', 'shape', 'sign'].forEach(function (c) { assert.ok(cats.has(c), c); });
    var threeD = Symbols.SYMBOLS.filter(function (s) { return s.style === '3d'; }).length;
    assert.ok(threeD >= Symbols.SYMBOLS.length - 3, 'رسومات 3D بنمط إيموجي');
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

// ============================================================
//  القراءة المرنة: حروف مكررة، حروف تختلط، كلمة مكررة، وغلطات كتابة
// ============================================================
function idOf(key) { return Symbols.BY_KEY[key].id; }

test('الصيغ والغلطات الشائعة تنقبل لرمزها', function () {
    var ok = {
        car: ['سيااارة', 'سيارع', 'السياره', 'سيارة سيارة', 'CAR'],
        penguin: ['بنقوين', 'بطريق'], dinosaur: ['ديناصو', 'ديناصوور'], giraffe: ['زرافا', 'ذرافة'],
        helicopter: ['هلكوبتر', 'هليكوبتير'], football: ['كورة القدم', 'كره القدم', 'football'],
        noentry: ['ممنوع الدخوول'], rainbow: ['قوس قزخ'], pizza: ['بيتزااا'], burger: ['برقر', 'همبرقر'],
        apple: ['تفاحة!!!', 'Apple', 'تُفّاحة'], icecream: ['ايسكريم', 'آيس كريم'], bus: ['باس', 'باص'],
        satellite: ['قمرصناعي', 'قمر صناعي']
    };
    Object.keys(ok).forEach(function (k) {
        ok[k].forEach(function (t) { assert.equal(Arabic.matchAnswer(t), idOf(k), t + ' → ' + k); });
    });
});

test('الكلام العادي والكلمات القصيرة القريبة ما تنقبل', function () {
    ['قلبي', 'سيارتي', 'حيوان', 'شي', 'اكل', 'هلا والله', 'ظفدع', 'قمر', 'ههههه', 'يلا', 'تمام', 'صح', 'كيفكم', 'سلام عليكم', 'لا', 'نعم']
        .forEach(function (t) { assert.equal(Arabic.matchAnswer(t), null, t); });
});

test('غلطة حرف وحدة بأي اسم طويل: إما ترجع لرمزها، أو تطابق بالضبط اسم رمز ثاني، أو ما تنقبل', function () {
    var letters = Array.from('ابتثجحخدذرزسشصضطظعغفقكلمنهوي'), checked = 0;
    Symbols.SYMBOLS.forEach(function (sym) {
        Arabic.namesOf(sym).forEach(function (name) {
            var k = Arabic.normalize(name).replace(/ /g, '');
            var ch = Array.from(k);
            if (ch.length < 5 || !/[ء-ي]/.test(k)) return;
            for (var i = 0; i < ch.length; i++) {
                var typo = ch.slice(); typo[i] = letters[(i * 7 + ch.length) % letters.length];
                var t = typo.join(''), got = Arabic.matchAnswer(t); checked++;
                if (got == null || got === sym.id) continue;
                assert.ok(Arabic.INDEX.get(Arabic.normalize(t)) === got || Arabic.INDEX.get(t) === got,
                    name + ' + typo «' + t + '» went to ' + Symbols.SYMBOLS[got].nameAr);
            }
        });
    });
    assert.ok(checked > 1000, 'typos checked: ' + checked);
});

test('كل رمز له إيموجي (غير الثلاثة المرسومة) يطلع بصورة أبل من نفس مصدر المنصة، وما يتكرر', function () {
    var Symbols = require('../core/ak-symbols');
    var seen = {};
    Symbols.SYMBOLS.forEach(function (s) {
        if (s.assetType === 'svg') { assert.equal(s.appleAsset, null, s.key); return; }
        assert.ok(s.emoji, 'emoji for ' + s.key);
        assert.ok(s.appleAsset.indexOf(Symbols.APPLE_CDN) === 0 && /\/[0-9a-f-]+\.png$/.test(s.appleAsset), s.key + ' ' + s.appleAsset);
        assert.ok(!seen[s.emoji], 'emoji repeated: ' + s.key + ' / ' + seen[s.emoji]);
        seen[s.emoji] = s.key;
    });
    // نفس قاعدة اسم الملف بـjs/agp-apple-emoji.js
    assert.ok(Symbols.BY_KEY.car.appleAsset.endsWith('/1f697.png'));
    assert.ok(Symbols.BY_KEY.airplane.appleAsset.endsWith('/2708-fe0f.png'));
    assert.ok(Symbols.BY_KEY.heart.appleAsset.endsWith('/2764-fe0f.png'));
});
