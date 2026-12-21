/**
 * «صِدها» — اختبارات مباراة الشات (فريقين): التوزيع، أخذ الكرت، الأخطاء، الوقت، الفوز.
 * التشغيل: node --test games/akfash/tests/*.test.js
 */
'use strict';
var test = require('node:test');
var assert = require('node:assert/strict');
var Deck = require('../core/ak-deck');
var Layout = require('../core/ak-layout');
var Match = require('../core/ak-match');
var Symbols = require('../core/ak-symbols');

function setup(settings, seed) {
    var clock = { t: 1000000 };
    var r = Layout.rng('test:' + (seed || 1));
    var logs = [];
    var m = Match.createMatch(Object.assign({ target: 5, cardSec: 30, penaltySec: 1, deckSize: 55 }, settings || {}), {
        now: function () { return clock.t; },
        rand: function (n) { return Math.floor(r() * n); },
        log: function (s) { logs.push(s); },
        seed: 'seed' + (seed || 1)
    });
    return { m: m, clock: clock, logs: logs, adv: function (ms) { clock.t += ms; } };
}
function nameOf(id) { return Symbols.SYMBOLS[id].nameAr; }
// اسم رمز موجود بكرت الفريق بس (مو بالنص) — يعني إجابة غلط أكيد
function wrongName(x, team) {
    var M = x.m._debug.M, ok = x.m._debug.commons()[team];
    var id = x.m._debug.cards[M.hands[team]].find(function (s) { return s !== ok; });
    return nameOf(id);
}

test('البداية: كرت لكل فريق وكرت بالنص، كلها مختلفة، والباقي بالكومة', function () {
    var x = setup();
    assert.equal(x.m.start(), true);
    var v = x.m.view();
    assert.equal(v.stage, 'play');
    var cards = [v.hands[0].card, v.hands[1].card, v.center.card];
    assert.equal(new Set(cards).size, 3);
    assert.equal(v.pile, 55 - 3);
    assert.equal(v.cardNo, 1);
    v.hands.concat([v.center]).forEach(function (c) { assert.equal(c.layout.length, 8); assert.deepEqual(Layout.verifyLayout(c.layout), []); });
});

test('الرمز الصحيح لكل فريق = الرمز المشترك الوحيد بين كرته وكرت النص', function () {
    for (var s = 1; s <= 30; s++) {
        var x = setup({}, s); x.m.start();
        var M = x.m._debug.M, c = x.m._debug.commons();
        [0, 1].forEach(function (t) {
            assert.equal(c[t], Deck.getCommonSymbol(x.m._debug.cards[M.hands[t]], x.m._debug.cards[M.center]));
            var both = x.m._debug.cards[M.hands[t]].filter(function (id) { return x.m._debug.cards[M.center].indexOf(id) >= 0; });
            assert.deepEqual(both, [c[t]]);
        });
    }
});

test('الإجابة الصحيحة ما تنكشف بـ view() قبل ما ينقفل الكرت', function () {
    var x = setup(); x.m.start();
    var v = JSON.stringify(x.m.view());
    assert.ok(!/commons/.test(v));
    assert.equal(x.m.view().last, null);
});

test('اللاعب يكتب الاسم الصحيح ← فريقه ياخذ كرت النص + نقطة، وكرته القديم يروح للمستعمل', function () {
    var x = setup(); x.m.start();
    var M = x.m._debug.M, center = M.center, old = M.hands[1], ok = x.m._debug.commons()[1];
    x.adv(2500);
    var r = x.m.answer('sara', 1, nameOf(ok));
    assert.equal(r.code, 'taken'); assert.equal(r.symbolId, ok);
    var v = x.m.view();
    assert.equal(v.stage, 'taken');
    assert.deepEqual(v.scores, [0, 1]);
    assert.equal(v.hands[1].card, center);
    assert.equal(v.center, null);
    assert.equal(v.last.team, 1); assert.equal(v.last.user, 'sara'); assert.equal(v.last.ms, 2500);
    assert.deepEqual(v.last.commons, x.m._debug.commons());
    assert.equal(v.last.hands[1], old);
    assert.ok(M.discard.indexOf(old) >= 0);
    // نفس التوزيع للكرت بعد ما انتقل للفريق (ما تتغير مواضع الرموز)
    assert.deepEqual(v.hands[1].layout, v.last.centerLayout);
});

test('الأسماء البديلة والتطبيع تنقبل بالشات (مع «ال» وتشكيل ومسافات)', function () {
    var x = setup(); x.m.start();
    var ok = x.m._debug.commons()[0], s = Symbols.SYMBOLS[ok];
    x.adv(1500);
    var text = '  ال' + (s.aliases[0] || s.nameAr) + '!! ';
    assert.equal(x.m.answer('a', 0, text).code, 'taken');
});

test('الكلام العادي بالشات يتجاهل، والكلمات العامة ما تحسب', function () {
    var x = setup(); x.m.start(); x.adv(2000);
    ['هلا والله', 'شيء', 'حيوان', 'أكل', '😂😂', '', '123'].forEach(function (t) {
        assert.equal(x.m.answer('a', 0, t).code, 'ignored', t);
    });
    assert.equal(x.m.view().stage, 'play');
});

test('اسم رمز غلط = عقوبة: اللاعب يتقفل penaltySec، وبعدها يقدر يجاوب', function () {
    var x = setup({ penaltySec: 2 }); x.m.start(); x.adv(1500);
    assert.equal(x.m.answer('a', 0, wrongName(x, 0)).code, 'wrong');
    var ok = nameOf(x.m._debug.commons()[0]);
    assert.equal(x.m.answer('a', 0, ok).code, 'locked');
    x.adv(2001);
    assert.equal(x.m.answer('a', 0, ok).code, 'taken');
});

test('رمز صحيح للفريق الثاني بس ← غلط للفريق الأول (كل فريق يدور رمز كرته)', function () {
    var x = setup({ penaltySec: 0 });
    for (var s = 1; s < 60; s++) {
        x = setup({ penaltySec: 0 }, s); x.m.start();
        var c = x.m._debug.commons(); if (c[0] !== c[1]) break;
    }
    x.adv(1500);
    var c2 = x.m._debug.commons();
    assert.notEqual(c2[0], c2[1]);
    assert.equal(x.m.answer('a', 0, nameOf(c2[1])).code, 'wrong');
    assert.equal(x.m.answer('b', 1, nameOf(c2[1])).code, 'taken');
});

test('أول إجابة صحيحة بس تحسب: الثانية (حتى بنفس اللحظة) ترجع not-active', function () {
    var x = setup(); x.m.start(); x.adv(1200);
    var c = x.m._debug.commons();
    assert.equal(x.m.answer('a', 0, nameOf(c[0])).code, 'taken');
    assert.equal(x.m.answer('b', 1, nameOf(c[1])).code, 'not-active');
    assert.deepEqual(x.m.view().scores, [1, 0]);
});

test('إجابة بأول لحظات الكرت تتجاهل (غالباً للكرت اللي قبله)', function () {
    var x = setup(); x.m.start();
    var c = x.m._debug.commons();
    x.adv(Match.GRACE_MS - 1);
    assert.equal(x.m.answer('a', 0, nameOf(c[0])).code, 'early');
    x.adv(2);
    assert.equal(x.m.answer('a', 0, nameOf(c[0])).code, 'taken');
});

test('إجابات الكرت القديم ترفض: بعد ما ينقفل ما تحسب لين يطلع الجديد', function () {
    var x = setup(); x.m.start(); x.adv(1000);
    var c = x.m._debug.commons();
    x.m.answer('a', 0, nameOf(c[0]));
    assert.equal(x.m.answer('b', 1, nameOf(c[1])).code, 'not-active');
    x.m.next();
    assert.equal(x.m.view().stage, 'play');
    // رسالة متأخرة وصلت مع ظهور الكرت الجديد ← تتجاهل (مهلة GRACE_MS)
    assert.equal(x.m.answer('b', 1, nameOf(x.m._debug.commons()[1])).code, 'early');
});

test('حد السرعة: سيل أسماء رموز من نفس اللاعب ينقفل', function () {
    var x = setup({ penaltySec: 0 }); x.m.start(); x.adv(1000);
    var M = x.m._debug.M, ok = x.m._debug.commons()[0];
    var wrong = x.m._debug.cards[M.hands[0]].filter(function (s) { return s !== ok; });
    var codes = wrong.slice(0, 5).map(function (id) { x.adv(50); return x.m.answer('bot', 0, nameOf(id)).code; });
    assert.deepEqual(codes, ['wrong', 'wrong', 'wrong', 'wrong', 'rate']);
    assert.equal(x.m.answer('bot', 0, nameOf(ok)).code, 'rate');
});

test('خلص الوقت بدون إجابة ← الكرت يحترق ويطلع غيره، والنقاط ما تتغير', function () {
    var x = setup({ cardSec: 10 }); x.m.start();
    var first = x.m.view().center.card;
    x.adv(9999); assert.equal(x.m.tick(), false);
    x.adv(2); assert.equal(x.m.tick(), true);
    var v = x.m.view();
    assert.equal(v.stage, 'burned'); assert.equal(v.last.kind, 'burned'); assert.equal(v.last.center, first);
    assert.equal(v.last.commons.length, 2);
    assert.equal(x.m.next(), true);
    assert.notEqual(x.m.view().center.card, first);
    assert.deepEqual(x.m.view().scores, [0, 0]);
    assert.equal(x.m.view().cardNo, 2);
});

test('ما يتكرر كرت: كرت النص عمره ما يكون بيد فريق، حتى بعد إعادة خلط الكومة', function () {
    // 31 كرت: الكومة تخلص وتنخلط أكثر من مرة
    var x = setup({ target: 50, deckSize: 31, cardSec: 5 }, 7); x.m.start();
    var seen = 0;
    for (var i = 0; i < 300; i++) {
        var M = x.m._debug.M;
        assert.notEqual(M.hands[0], M.hands[1]);
        assert.ok(M.hands.indexOf(M.center) < 0);
        // كل كرت بمكان واحد بس (يد، نص، كومة، مستعمل)
        var all = M.hands.concat([M.center], M.pile, M.discard);
        assert.equal(all.length, 31); assert.equal(new Set(all).size, 31);
        x.adv(1000);
        var c = x.m._debug.commons(), t = i % 3 === 2 ? null : i % 2;
        if (t == null) { x.adv(5000); x.m.tick(); } else x.m.answer('p' + t, t, nameOf(c[t]));
        x.m.next();
        if (x.m.view().stage === 'over') break;
        seen++;
    }
    assert.ok(seen > 100);
    assert.ok(x.logs.some(function (l) { return /reshuffled/.test(l); }));
});

test('أول فريق يوصل نقاط الفوز يكسب، والمباراة تنتهي بعد الكشف', function () {
    var x = setup({ target: 3 }); x.m.start();
    for (var i = 0; i < 3; i++) {
        x.adv(1500);
        assert.equal(x.m.answer('noor', 0, nameOf(x.m._debug.commons()[0])).code, 'taken');
        x.m.next();
    }
    var v = x.m.view();
    assert.equal(v.stage, 'over'); assert.equal(v.winner, 0); assert.deepEqual(v.scores, [3, 0]);
    var r = x.m.result();
    assert.equal(r.winner, 0); assert.equal(r.fastest.name, 'noor'); assert.equal(r.fastest.avgMs, 1500); assert.equal(r.players[0].correct, 3);
});

test('الإنهاء اليدوي: الأعلى نقاط يفوز، والتعادل بدون فايز', function () {
    var x = setup(); x.m.start(); x.adv(1500);
    x.m.answer('a', 1, nameOf(x.m._debug.commons()[1])); x.m.next();
    assert.equal(x.m.finish(), 1);
    var y = setup(); y.m.start();
    assert.equal(y.m.finish(), null);
    assert.equal(y.m.view().stage, 'over');
});

test('الإعدادات تتقيد بحدود آمنة', function () {
    var s = Match.normalizeSettings({ target: 999, cardSec: 1, penaltySec: -3, deckSize: 40 });
    assert.deepEqual(s, { target: 50, cardSec: 5, penaltySec: 0, deckSize: 55, teams: 2 });
    assert.equal(Match.normalizeSettings({ deckSize: '57' }).deckSize, 57);
});

test('مباراة كاملة عشوائية (200 مرة): كل كرت يتاخذ له رمز مشترك واحد بالضبط مع كرت الفريق', function () {
    for (var s = 1; s <= 200; s++) {
        var x = setup({ target: 6, deckSize: [57, 55, 45, 31][s % 4] }, s); x.m.start();
        var guard = 0;
        while (x.m.view().stage !== 'over' && guard++ < 100) {
            var M = x.m._debug.M, t = s % 2 ? guard % 2 : 0;
            var hand = x.m._debug.cards[M.hands[t]], center = x.m._debug.cards[M.center];
            var common = hand.filter(function (id) { return center.indexOf(id) >= 0; });
            assert.equal(common.length, 1);
            x.adv(1000);
            assert.equal(x.m.answer('u' + t, t, nameOf(common[0])).code, 'taken');
            x.m.next();
        }
        assert.equal(x.m.view().stage, 'over');
    }
});

test('تغيير نقاط الفوز وسط المباراة: لو صار المتقدم فوقها، المباراة تنتهي بعد الكشف', function () {
    var x = setup({ target: 10 }); x.m.start();
    for (var i = 0; i < 2; i++) { x.adv(1500); x.m.answer('a', 0, nameOf(x.m._debug.commons()[0])); x.m.next(); }
    assert.equal(x.m.setTarget(2), 2);
    assert.equal(x.m.view().stage, 'play');
    x.adv(31000); x.m.tick(); x.m.next();
    assert.equal(x.m.view().stage, 'over'); assert.equal(x.m.view().winner, 0);
    assert.equal(x.m.setTarget(999), 50);
});

// ============================================================
//  Unique Match Per Player — شرط إلزامي: كل فريق له رمز صحيح مختلف بكل جولة
// ============================================================
function setupN(n, settings, seed) { return setup(Object.assign({ teams: n }, settings || {}), seed); }
function assertRoundValid(x, where) {
    var M = x.m._debug.M, c = x.m._debug.commons();
    var r = Match.checkRound(M.hands, M.center, x.m._debug.cards);
    assert.ok(r.ok, where + ': ' + r.errors.join('; '));
    assert.deepEqual(c, r.answers, where + ': engine answers = checked answers');
    assert.equal(new Set(c).size, M.hands.length, where + ': correct symbols are unique');
    M.hands.forEach(function (h, i) {
        var inter = x.m._debug.cards[h].filter(function (s) { return x.m._debug.cards[M.center].indexOf(s) >= 0; });
        assert.deepEqual(inter, [c[i]], where + ': team ' + i + ' shares exactly its own symbol');
    });
}

test('checkRound يرفض: رمز صحيح مكرر بين فريقين، كرت النص بيد فريق، كرت مكرر، وأكثر من 8', function () {
    var D = Deck.FULL_DECK;
    // كرتين يمرون بنفس رمز النص ← نفس الإجابة
    var center = 0, s = D[0][0];
    var same = D.map(function (_, i) { return i; }).filter(function (i) { return i !== center && D[i].indexOf(s) >= 0; }).slice(0, 2);
    var r = Match.checkRound(same, center);
    assert.equal(r.ok, false); assert.ok(r.errors.some(function (e) { return /same correct symbol/.test(e); }));
    assert.equal(Match.checkRound([center, 5], center).ok, false);
    assert.equal(Match.checkRound([5, 5], center).ok, false);
    var nine = D.map(function (_, i) { return i; }).filter(function (i) { return i !== center; }).slice(0, 9);
    assert.ok(Match.checkRound(nine, center).errors.some(function (e) { return /competitors/.test(e); }));
    // كرت لكل رمز من رموز النص ← 8 إجابات مختلفة = صحيح
    var eight = D[center].map(function (sym) { return D.findIndex(function (cd, i) { return i !== center && cd.indexOf(sym) >= 0; }); });
    var ok = Match.checkRound(eight, center);
    assert.ok(ok.ok, ok.errors.join('; ')); assert.deepEqual(ok.answers.slice().sort(), D[center].slice().sort());
});

test('أقصى عدد متنافسين 8، والأقل 2', function () {
    assert.equal(Match.MAX_COMPETITORS, 8);
    assert.equal(Match.normalizeSettings({ teams: 12 }).teams, 8);
    assert.equal(Match.normalizeSettings({ teams: 1 }).teams, 2);
});

test('أول توزيع (الخطوات 1-6): كرت النص، ثم رمز مختلف من رموزه لكل متنافس — لكل عدد من 2 إلى 8', function () {
    for (var n = 2; n <= 8; n++) {
        for (var s = 1; s <= 40; s++) {
            var x = setupN(n, { deckSize: [57, 55][s % 2] }, s * 10 + n);
            assert.equal(x.m.start(), true, 'n=' + n + ' seed=' + s);
            var M = x.m._debug.M;
            assert.equal(M.hands.length, n);
            assertRoundValid(x, 'n=' + n + ' s=' + s);
            x.m._debug.commons().forEach(function (sym) { assert.ok(x.m._debug.cards[M.center].indexOf(sym) >= 0); });
        }
    }
});

test('كل الجولات بكل المباريات: ما يتكرر الرمز الصحيح بين الفرق أبداً (أخذ، احتراق، إعادة خلط، أحجام كروت مختلفة)', function () {
    var rounds = 0;
    for (var s = 1; s <= 120; s++) {
        var n = 2 + (s % 3 === 0 ? s % 7 : 0);        // أغلبها فريقين، وبعضها لين 8
        var x = setupN(n, { target: 15, cardSec: 5, deckSize: [57, 55, 45, 31][s % 4] }, s);
        if (!x.m.start()) { assert.ok(n > 2, 'start failed with 2 teams, seed ' + s); continue; }
        for (var g = 0; g < 80 && x.m.view().stage !== 'over'; g++) {
            assert.equal(x.m.view().stage, 'play', 'seed ' + s + ' round ' + g + ' stage ' + x.m.view().stage);
            assertRoundValid(x, 'seed ' + s + ' round ' + g); rounds++;
            var c = x.m._debug.commons(), t = (s + g) % (n + 1);
            x.adv(1000);
            if (t === n) { x.adv(5000); x.m.tick(); }
            else {
                // إجابة فريق t تصلح له بس: نفس الاسم من أي فريق ثاني = غلط
                var other = (t + 1) % n;
                assert.equal(x.m.answer('o' + other + '_' + g, other, nameOf(c[t])).code, 'wrong');
                assert.equal(x.m.answer('p' + t, t, nameOf(c[t])).code, 'taken');
            }
            x.m.next();
        }
    }
    assert.ok(rounds > 3000, 'rounds checked: ' + rounds);
});

test('ما فيه كرت نص يناسب الفرق ← تنعاد كروت الفرق وتبقى الجولة صحيحة (الخطوة 8)', function () {
    // مع فريقين: لو ما فيه كرت نص يناسب، كل الباقي يمر برمز الفريقين المشترك فما يفيد التوزيع
    // (الحالة اللي بعدها). مع 3 متنافسين: نخلي الكومة بس كروت تمر بنقاط تقاطع كروتهم.
    var redeals = 0;
    for (var s = 1; s <= 30; s++) {
        var x = setupN(3, { cardSec: 5, deckSize: 57 }, s); x.m.start();
        var D = x.m._debug.cards;
        var M = x.m._debug.M;
        x.adv(6000); x.m.tick();
        var pts = [[0, 1], [0, 2], [1, 2]].map(function (p) { return Deck.getCommonSymbol(D[M.hands[p[0]]], D[M.hands[p[1]]]); });
        var rest = M.pile.concat(M.discard);
        var bad = rest.filter(function (i) { return pts.some(function (p) { return D[i].indexOf(p) >= 0; }); });
        rest.forEach(function (i) { if (bad.indexOf(i) < 0) assert.ok(Match.checkRound(M.hands, i, D).ok); });
        bad.forEach(function (i) { assert.equal(Match.checkRound(M.hands, i, D).ok, false); });
        M.pile = bad; M.discard = [];
        var oldHands = M.hands.slice();
        if (!x.m.next()) { assert.equal(x.m.view().stage, 'error'); continue; }
        redeals++;
        assert.equal(x.m.view().redealAt, x.m.view().cardNo);
        assert.notDeepEqual(M.hands, oldHands);
        assertRoundValid(x, 'after redeal seed ' + s);
        var all = M.hands.concat([M.center], M.pile, M.discard);
        assert.equal(new Set(all).size, all.length, 'no card in two places');
    }
    assert.ok(redeals > 20, 'redeals: ' + redeals);
});

test('ولا كرت يقدر يحقق الشرط ← الجولة ما تبدأ (stage error) وما ينكشف رمز', function () {
    var x = setup({ cardSec: 5 }, 4); x.m.start();
    var M = x.m._debug.M;
    x.adv(6000); x.m.tick();
    M.pile = []; M.discard = [];           // ما بقى إلا كروت الفريقين
    assert.equal(x.m.next(), false);
    assert.equal(x.m.view().stage, 'error');
    assert.equal(x.m.view().center, null);
    assert.equal(x.m.answer('a', 0, 'تفاحة').code, 'not-active');
});

test('محتوى الكروت الرياضية ما يتغيّر بعد مباريات كثيرة', function () {
    var before = JSON.stringify(Deck.FULL_DECK);
    for (var s = 1; s <= 20; s++) { var x = setup({ deckSize: 31, target: 50, cardSec: 5 }, s); x.m.start(); for (var g = 0; g < 60; g++) { x.adv(6000); x.m.tick(); x.m.next(); } }
    assert.equal(JSON.stringify(Deck.FULL_DECK), before);
    assert.deepEqual(Deck.FULL_DECK, Deck.buildDeck(7));
    assert.ok(Deck.verifyDeck(Deck.FULL_DECK, 8).ok);
});

// ============================================================
//  الرموز تتغير كل مباراة، والقاعدة الرياضية ثابتة
// ============================================================
test('كل مباراة تختار 57 رمز مختلف من كل الرموز وتوزعها من جديد، وكل كرتين بالمباراة يشتركون برمز واحد', function () {
    assert.ok(Symbols.SYMBOLS.length > 57, 'pool is bigger than one match');
    var picks = [], pairs = [];
    for (var s = 1; s <= 12; s++) {
        var x = setup({}, s), C = x.m._debug.cards, P = x.m.symbolsInPlay();
        assert.equal(P.length, 57); assert.equal(new Set(P).size, 57);
        P.forEach(function (id) { assert.ok(Symbols.SYMBOLS[id]); });
        var v = Deck.verifyDeck(C, 8);
        assert.ok(v.ok, v.errors.join('; ')); assert.equal(v.pairs, 1596);
        picks.push(P.slice().sort().join()); pairs.push(C[0].slice().sort().join());
    }
    assert.ok(new Set(picks).size > 10, 'different symbols each match');
    assert.ok(new Set(pairs).size > 10, 'different cards each match');
});

test('setOptions: وقت الكرت والعقوبة يتغيرون وسط المباراة من الكرت الجاي', function () {
    var x = setup({ cardSec: 30, penaltySec: 1 }); x.m.start();
    assert.equal(x.m.view().cardMs, 30000);
    var o = x.m.setOptions({ cardSec: 15, penaltySec: 3 });
    assert.equal(o.cardSec, 15); assert.equal(o.penaltySec, 3);
    assert.equal(x.m.view().cardMs, 30000, 'current card keeps its time');
    x.adv(1000);
    assert.equal(x.m.answer('w', 0, wrongName(x, 0)).code, 'wrong');
    x.adv(2000); assert.equal(x.m.answer('w', 0, nameOf(x.m._debug.commons()[0])).code, 'locked', '3s penalty');
    x.adv(30000); x.m.tick(); x.m.next();
    assert.equal(x.m.view().cardMs, 15000, 'next card uses the new time');
    assert.equal(x.m.setOptions({ cardSec: 999 }).cardSec, 120);
});
