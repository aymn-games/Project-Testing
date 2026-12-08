'use strict';

// «أكفش»: منطق المباراة — التوزيع، الإجابات والتحقق، الأنماط، الكروت، والحالات الاستثنائية.
var test = require('node:test');
var assert = require('node:assert/strict');
var Game = require('./akfash-game');
var Settings = require('./akfash-settings');
var Deck = require('./akfash-deck');
var Symbols = require('./akfash-symbols');

function clock(t) { var c = { t: t || 100000 }; c.fn = function () { return c.t; }; return c; }
function roster(n) { var a = []; for (var i = 0; i < n; i++) a.push({ id: 'p' + i, name: 'لاعب ' + i }); return a; }
function mk(n, over, deps) {
    var clk = clock(), s = Settings.validate(Object.assign({ penaltySec: 0 }, over || {}));
    var logs = [];
    var g = Game.createGame(roster(n), s, Object.assign({ now: clk.fn, log: function (m) { logs.push(m); } }, deps || {}));
    return { g: g, clk: clk, s: s, logs: logs };
}
/** يقدّم الوقت لين تنتهي المرحلة الحالية */
function skip(x) { x.clk.t = Math.max(x.clk.t, x.g.G.stage.ends); x.g.tick(x.clk.t); }
function toPlay(x) { for (var i = 0; i < 10 && x.g.G.stage.k !== 'play'; i++) skip(x); assert.equal(x.g.G.stage.k, 'play'); }
function R(x) { return x.g._debug.R(); }
function ans(x, pid) { return R(x).answers[pid]; }
function wrongFor(x, pid) {
    var mine = x.g._debug.cards[x.g._debug.hands[pid]];
    return mine.filter(function (s) { return s !== ans(x, pid); })[0];
}
function tap(x, pid, sym, roundId) { x.clk.t += 300; return x.g.answer(pid, { roundId: roundId || R(x).id, symbolId: sym }); }

test('التوزيع: كرت مختلف لكل لاعب، والكرت المركزي مو بيد أحد', function () {
    var x = mk(30, { maxPlayers: 40, deckSize: 57 });
    var hands = x.g._debug.hands, vals = Object.keys(hands).map(function (k) { return hands[k]; });
    assert.equal(vals.length, 30);
    assert.equal(new Set(vals).size, 30);
    assert.ok(vals.indexOf(x.g._debug.center()) < 0);
    assert.ok(x.g._debug.activeOk());
});

test('الرمز الصحيح لكل لاعب = getCommonSymbol(كرته، المركزي) ويختلف بين اللاعبين', function () {
    var x = mk(12);
    var d = x.g._debug, center = d.cards[d.center()], diff = new Set();
    Object.keys(d.hands).forEach(function (pid) {
        var exp = Deck.getCommonSymbol(d.cards[d.hands[pid]], center);
        assert.equal(R(x).answers[pid], exp);
        assert.ok(d.cards[d.hands[pid]].indexOf(exp) >= 0 && center.indexOf(exp) >= 0);
        diff.add(exp);
    });
    assert.ok(diff.size >= 1);
});

test('السرية: الإجابات والأسماء ما توصل لأي شاشة قبل الكشف، والكرت المركزي مخفي بالاستعداد', function () {
    var x = mk(4);
    assert.equal(x.g.G.stage.k, 'intro');
    var v = x.g.view('p0');
    assert.equal(v.round.center, undefined);
    toPlay(x);
    ['host', 'p0', 'p1'].forEach(function (k) {
        var view = x.g.view(k), js = JSON.stringify(view);
        assert.equal(view.round.answers, undefined); assert.equal(view.round.names, undefined);
        assert.ok(!/"answer"/.test(js));
        Symbols.SYMBOLS.forEach(function (s) { assert.ok(js.indexOf(s.nameAr) < 0, 'name leaked: ' + s.nameAr); });
    });
    assert.equal(x.g.view('p0').round.center.length, 8);
    assert.equal(x.g.view('p0').me.card.length, 8);
    tap(x, 'p0', ans(x, 'p0'));
    assert.equal(x.g.G.stage.k, 'reveal');
    var after = x.g.view('p1');
    assert.equal(after.me.answer, ans(x, 'p1'));
    assert.equal(after.me.answerName, Symbols.SYMBOLS[ans(x, 'p1')].nameAr);
    assert.ok(after.round.answers && after.round.names);
});

test('توزيع رموز الكرت ثابت طول الجولة مهما انعاد العرض', function () {
    var x = mk(3); toPlay(x);
    var a = x.g.view('p0'), b = x.g.view('p0');
    assert.deepEqual(a.me.card, b.me.card); assert.deepEqual(a.round.center, b.round.center);
});

test('الإجابة الصحيحة بالضغط تاخذ نقطة وتقفل الجولة (التحدي الجماعي)', function () {
    var x = mk(3); toPlay(x);
    var r = tap(x, 'p1', ans(x, 'p1'));
    assert.equal(r.ok, true); assert.equal(r.correct, true);
    assert.equal(x.g.G.players[1].score, 1);
    assert.deepEqual(R(x).winners, ['p1']);
    assert.equal(x.g.G.stage.k, 'reveal');
});

test('فائز واحد بس حتى لو وصلت إجابتين صحيحتين بنفس اللحظة', function () {
    for (var k = 0; k < 30; k++) {
        var x = mk(6); toPlay(x);
        var t = x.clk.t + 500; x.clk.t = t;
        var res = ['p0', 'p1', 'p2', 'p3', 'p4', 'p5'].map(function (pid) { return x.g.answer(pid, { roundId: R(x).id, symbolId: ans(x, pid) }); });
        assert.equal(res.filter(function (r) { return r.ok && r.correct; }).length, 1);
        assert.equal(x.g.G.players.reduce(function (s, p) { return s + p.score; }, 0), 1);
        res.slice(1).forEach(function (r) { assert.equal(r.err, 'not-active'); });
    }
});

test('رفض إجابات الجولات السابقة ومعرّف جولة غلط', function () {
    var x = mk(3); toPlay(x);
    var old = R(x).id;
    tap(x, 'p0', ans(x, 'p0'));
    skip(x); toPlay(x);
    assert.notEqual(R(x).id, old);
    assert.equal(tap(x, 'p1', ans(x, 'p1'), old).err, 'stale');
    assert.equal(x.g.answer('p1', { roundId: 'zzz', symbolId: 1 }).err, 'stale');
    assert.equal(x.g.answer('p1', {}).err, 'stale');
});

test('رفض الإجابة قبل بداية البحث وبعد قفل الجولة', function () {
    var x = mk(3);
    assert.equal(x.g.answer('p0', { roundId: R(x).id, symbolId: ans(x, 'p0') }).err, 'not-active');
    toPlay(x); tap(x, 'p0', ans(x, 'p0'));
    assert.equal(tap(x, 'p1', ans(x, 'p1')).err, 'not-active');
});

test('الإجابة الخاطئة ما تعطي نقطة، والرمز المكرر ينرفض', function () {
    var x = mk(3); toPlay(x);
    var w = wrongFor(x, 'p0');
    var r = tap(x, 'p0', w);
    assert.equal(r.correct, false); assert.equal(x.g.G.players[0].score, 0); assert.equal(x.g.G.players[0].wrong, 1);
    assert.equal(tap(x, 'p0', w).err, 'duplicate');
    assert.equal(x.g.G.stage.k, 'play');
});

test('عقوبة الإجابة الغلط تعطّل اللاعب ثانية', function () {
    var x = mk(3, { penaltySec: 1 }); toPlay(x);
    var r = tap(x, 'p0', wrongFor(x, 'p0'));
    assert.ok(r.lockUntil > x.clk.t);
    assert.equal(tap(x, 'p0', ans(x, 'p0')).err, 'locked');
    x.clk.t += 1000;
    assert.equal(x.g.answer('p0', { roundId: R(x).id, symbolId: ans(x, 'p0') }).correct, true);
});

test('Rate limiting: الإرسال الآلي السريع ينرفض', function () {
    var x = mk(2); toPlay(x);
    var card = x.g._debug.cards[x.g._debug.hands.p0].filter(function (s) { return s !== ans(x, 'p0'); });
    var errs = card.map(function (s) { x.clk.t += 20; return x.g.answer('p0', { roundId: R(x).id, symbolId: s }).err; });
    assert.ok(errs.indexOf('rate') >= 0);
    // حتى الإجابة الصح تنرفض وقت التجميد
    x.clk.t += 50;
    assert.equal(x.g.answer('p0', { roundId: R(x).id, symbolId: ans(x, 'p0') }).err, 'rate');
    x.clk.t += Game.RATE.blockMs + 1000;
    assert.equal(x.g.answer('p0', { roundId: R(x).id, symbolId: ans(x, 'p0') }).correct, true);
});

test('الإجابة الكتابية: الأسماء البديلة تنقبل، والاسم المجهول ما يعاقب', function () {
    var x = mk(3, { penaltySec: 3 }); toPlay(x);
    var sym = Symbols.SYMBOLS[ans(x, 'p2')];
    assert.equal(tap(x, 'p2', null).err, 'bad');
    x.clk.t += 400;
    var u = x.g.answer('p2', { roundId: R(x).id, answerText: 'شيء' });
    assert.equal(u.err, 'unknown');
    x.clk.t += 400;
    var r = x.g.answer('p2', { roundId: R(x).id, answerText: '  ' + sym.aliases[0] + '!' });
    assert.equal(r.correct, true, sym.key + ' / ' + sym.aliases[0]);
});

test('طريقة الإجابة: بالضغط بس، أو بالكتابة بس', function () {
    var x = mk(2, { answerMode: 'tap' }); toPlay(x);
    assert.equal(x.g.answer('p0', { roundId: R(x).id, answerText: 'سيارة' }).err, 'mode');
    var y = mk(2, { answerMode: 'text' }); toPlay(y);
    assert.equal(y.g.answer('p0', { roundId: R(y).id, symbolId: 1 }).err, 'mode');
    assert.equal(y.g.answer('p0', { roundId: R(y).id, symbolId: 1, answerText: 'x' }).err, 'bad');
});

test('لاعب مو بالمباراة ينرفض', function () {
    var x = mk(2); toPlay(x);
    assert.equal(x.g.answer('ghost', { roundId: R(x).id, symbolId: 1 }).err, 'not-player');
});

test('انتهاء المؤقت بدون إجابة: كشف بدون نقاط ثم الجولة الجاية', function () {
    var x = mk(3); toPlay(x);
    skip(x);
    assert.equal(x.g.G.stage.k, 'reveal');
    assert.equal(R(x).endedBy, 'time');
    assert.deepEqual(R(x).winners, []);
    var n = x.g.G.n; skip(x);
    assert.equal(x.g.G.n, n + 1);
});

test('التحدي الزمني: كل واحد يلقى رمزه ياخذ نقطة وزمنه، والجولة تقفل لما يخلصون', function () {
    var x = mk(3, { mode: 'timed' }); toPlay(x);
    x.clk.t += 1200; assert.equal(x.g.answer('p0', { roundId: R(x).id, symbolId: ans(x, 'p0') }).correct, true);
    assert.equal(x.g.G.stage.k, 'play');
    assert.equal(x.g.answer('p0', { roundId: R(x).id, symbolId: ans(x, 'p0') }).err, 'done');
    x.clk.t += 800; x.g.answer('p1', { roundId: R(x).id, symbolId: ans(x, 'p1') });
    x.clk.t += 800; x.g.answer('p2', { roundId: R(x).id, symbolId: ans(x, 'p2') });
    assert.equal(x.g.G.stage.k, 'reveal');
    assert.deepEqual(x.g.G.players.map(function (p) { return p.score; }), [1, 1, 1]);
    assert.ok(R(x).hits.p0 < R(x).hits.p1 && R(x).hits.p1 < R(x).hits.p2);
});

test('المواجهات: بس المختارين يجاوبون، والقرعة عادلة (الفرق بالمشاركة ما يتعدى 1)', function () {
    var x = mk(7, { mode: 'duel', duelSize: 2, rounds: 21 });
    var counts = {};
    for (var r = 0; r < 21; r++) {
        toPlay(x);
        var el = R(x).eligible;
        assert.equal(el.length, 2); assert.notEqual(el[0], el[1]);
        el.forEach(function (id) { counts[id] = (counts[id] || 0) + 1; });
        var out = x.g.G.players.map(function (p) { return p.id; }).filter(function (id) { return el.indexOf(id) < 0; })[0];
        assert.equal(tap(x, out, ans(x, out)).err, 'not-eligible');
        var vals = Object.keys(counts).length === 7 ? Object.keys(counts).map(function (k) { return counts[k]; }) : null;
        if (vals) assert.ok(Math.max.apply(null, vals) - Math.min.apply(null, vals) <= 1, JSON.stringify(counts));
        tap(x, el[0], ans(x, el[0]));
        if (x.g.G.stage.k !== 'over') skip(x);
    }
    assert.equal(x.g.G.stage.k, 'over');
    assert.deepEqual(Object.keys(counts).sort(), ['p0', 'p1', 'p2', 'p3', 'p4', 'p5', 'p6']);
    Object.keys(counts).forEach(function (k) { assert.equal(counts[k], 6); });
});

test('نفاد الكروت المركزية: المستعمل يتخلط ويرجع بدون كروت اللاعبين، وما يتكرر كرت نشط', function () {
    var x = mk(20, { deckSize: 31, maxPlayers: 26, rounds: 60 });   // 11 كرت مركزي بس لـ 60 جولة
    var seen = 0;
    for (var r = 0; r < 60; r++) {
        toPlay(x);
        var d = x.g._debug, hands = Object.keys(d.hands).map(function (k) { return d.hands[k]; });
        assert.ok(d.activeOk(), 'round ' + r);
        assert.ok(hands.indexOf(d.center()) < 0);
        d.draw().concat(d.discard()).forEach(function (ci) { assert.ok(hands.indexOf(ci) < 0); });
        seen++;
        skip(x); if (x.g.G.stage.k !== 'over') skip(x);
    }
    assert.equal(seen, 60); assert.equal(x.g.G.stage.k, 'over');
    assert.equal(x.logs.filter(function (l) { return /reshuffled/.test(l); }).length > 0, true);
});

test('«الفائز ياخذ الكرت»: كرت الفائز يتبدل بالمركزي، والكروت النشطة تبقى مختلفة', function () {
    var x = mk(5, { playerCards: 'winner', rounds: 20 });
    for (var r = 0; r < 19; r++) {
        toPlay(x);
        var c = x.g._debug.center(), w = 'p' + (r % 5);
        tap(x, w, ans(x, w)); skip(x);
        assert.equal(x.g._debug.hands[w], c);
        assert.ok(x.g._debug.activeOk());
    }
});

test('«كروت جديدة كل جولة»: كل اللاعبين يتبدل كرتهم بدون تكرار', function () {
    var x = mk(10, { playerCards: 'all', rounds: 20, deckSize: 31, maxPlayers: 20 });
    for (var r = 0; r < 15; r++) {
        toPlay(x);
        var before = JSON.stringify(x.g._debug.hands);
        skip(x); skip(x);
        assert.ok(x.g._debug.activeOk());
        assert.equal(Object.keys(x.g._debug.hands).length, 10);
        assert.notEqual(JSON.stringify(x.g._debug.hands), before);
    }
});

test('مجموعة خربانة: الجولة المتأثرة تتوقف ويتسجل خطأ، والمباراة تكمل', function () {
    var bad = Deck.FULL_DECK.map(function (c) { return c.slice(); });
    for (var i = 0; i < bad.length; i++) bad[i] = [100 + i, 200 + i, 300 + i, 400 + i, 500 + i, 600 + i, 700 + i, 800 + i];   // ولا رمز مشترك
    var x = mk(3, {}, { deck: bad });
    assert.equal(x.g.G.stage.k, 'error');
    assert.ok(x.logs.some(function (l) { return /stopped/.test(l); }));
    assert.equal(x.g.view('p0').round.answers, undefined);
    skip(x);
    assert.equal(x.g.G.n, 2);
});

test('نهاية المباراة بعدد الجولات أو نقاط الفوز، والنتيجة فيها الأسرع ومتوسط زمنه', function () {
    var x = mk(3, { targetScore: 3, rounds: 30 });
    var times = [];
    for (var r = 0; r < 3; r++) {
        toPlay(x); x.clk.t += 1000 + r * 500; times.push(1000 + r * 500);
        x.g.answer('p2', { roundId: R(x).id, symbolId: ans(x, 'p2') });
        skip(x);
    }
    assert.equal(x.g.G.stage.k, 'over');
    var res = x.g.G.result;
    assert.deepEqual(res.winners, ['p2']);
    assert.equal(res.ranking[0].id, 'p2'); assert.equal(res.ranking[0].score, 3);
    assert.equal(res.fastest.id, 'p2'); assert.equal(res.fastest.avgMs, 1500); assert.equal(res.fastest.best, 1000);
    assert.equal(res.rounds, 3);

    var y = mk(2, { rounds: 3 });
    for (var k = 0; k < 3; k++) { toPlay(y); skip(y); skip(y); }
    assert.equal(y.g.G.stage.k, 'over'); assert.deepEqual(y.g.G.result.winners, []);
});

test('مغادرة لاعب: كرته يرجع، ولو كان آخر واحد بالمواجهة الجولة تنقفل', function () {
    var x = mk(4, { mode: 'duel', duelSize: 2 }); toPlay(x);
    var el = R(x).eligible.slice(), ci = x.g._debug.hands[el[0]];
    x.g.remove(el[0]);
    assert.equal(x.g._debug.hands[el[0]], undefined);
    assert.ok(x.g._debug.discard().indexOf(ci) >= 0);
    assert.equal(x.g.G.stage.k, 'play');
    x.g.remove(el[1]);
    assert.equal(x.g.G.stage.k, 'reveal'); assert.equal(R(x).endedBy, 'left');
});

test('لاعب يدخل وقت المباراة ياخذ كرت مختلف من الجولة الجاية', function () {
    var x = mk(3); toPlay(x);
    x.g.add({ id: 'late', name: 'متأخر' });
    assert.equal(x.g.view('late').me.waiting, true);
    skip(x); skip(x);
    assert.ok(x.g._debug.hands.late != null);
    assert.ok(x.g._debug.activeOk());
    toPlay(x);
    assert.equal(tap(x, 'late', ans(x, 'late')).correct, true);
});

test('اللاعب المنقطع: المواجهات تختار المتصلين أولاً، والزمني يقفل لما يخلص المتصلين', function () {
    var online = { p0: true, p1: true, p2: false, p3: false };
    var x = mk(4, { mode: 'duel', duelSize: 2 }, { isOnline: function (id) { return !!online[id]; } });
    toPlay(x);
    assert.deepEqual(R(x).eligible.slice().sort(), ['p0', 'p1']);
    var y = mk(3, { mode: 'timed' }, { isOnline: function (id) { return id !== 'p2'; } }); toPlay(y);
    y.clk.t += 500; y.g.answer('p0', { roundId: R(y).id, symbolId: ans(y, 'p0') });
    y.clk.t += 500; y.g.answer('p1', { roundId: R(y).id, symbolId: ans(y, 'p1') });
    assert.equal(y.g.G.stage.k, 'reveal');
});
