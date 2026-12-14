'use strict';

// «برا السالفة»: منطق المباراة والغرف — الدفعات، السرية، التصويت والتعادل، التخمين، الانقطاع، وإعادة اللعب.
var test = require('node:test');
var assert = require('node:assert/strict');
var Game = require('./coverage-game');
var Settings = require('./coverage-settings');
var Rooms = require('./coverage-rooms');
var Words = require('./coverage-words');

function clockAt(t) { var c = { t: t || 1000 }; c.fn = function () { return c.t; }; return c; }
function roster(n) { var a = []; for (var i = 0; i < n; i++) a.push({ id: 'p' + i, name: 'لاعب ' + i, look: i % 12 }); return a; }
function mk(n, over, opts) {
    var clk = clockAt(), s = Settings.validate(Object.assign({ parts: 1 }, over || {}));   // جولة وحدة إلا لو الاختبار طلب
    var g = Game.createGame(roster(n), s, Object.assign({ now: clk.fn }, opts || {}));
    return { g: g, clk: clk, s: s };
}
/** يقدّم الوقت لين تنتهي المرحلة الحالية */
function skip(x) { if (!x.g.G.stage.ends) return x.g.endStage(x.g.G.stage.seq); x.clk.t = x.g.G.stage.ends; x.g.tick(x.clk.t); }
function toStage(x, k) { for (var i = 0; i < 60 && x.g.G.stage.k !== k; i++) skip(x); assert.equal(x.g.G.stage.k, k); }
function outs(x) { return x.g.G.players.filter(function (p) { return p.out; }).map(function (p) { return p.id; }); }
function civs(x) { return x.g.G.players.filter(function (p) { return !p.out; }).map(function (p) { return p.id; }); }

test('الدفعات: 3 لاعبين بكل دفعة، بدون تكرار، وآخر دفعة بالباقي', function () {
    [[4, [3, 1]], [5, [3, 2]], [8, [3, 3, 2]], [10, [3, 3, 3, 1]]].forEach(function (c) {
        var x = mk(c[0]);
        assert.deepEqual(x.g.G.batches.map(function (b) { return b.length; }), c[1]);
        var all = [].concat.apply([], x.g.G.batches);
        assert.equal(new Set(all).size, c[0]);
    });
    var y = mk(7, { batchSize: 2 });
    assert.deepEqual(y.g.G.batches.map(function (b) { return b.length; }), [2, 2, 2, 1]);
});

test('السرية: شاشة البث وباقي اللاعبين ما يوصلهم أي كلمة أو دور', function () {
    var x = mk(6);
    toStage(x, 'write');
    var host = JSON.stringify(x.g.view('host'));
    assert.ok(host.indexOf(x.g.G.word) < 0);
    assert.ok(!/"out":/.test(host));
    var o = outs(x)[0], c = civs(x)[0];
    assert.equal(x.g.G.alt, null);
    assert.equal(x.g.view(o).me.word, null, 'برا السالفة ما توصله أي كلمة');
    assert.equal(x.g.view(o).me.out, true, 'يوصله بس إنه برا السالفة');
    assert.ok(JSON.stringify(x.g.view(o)).indexOf(x.g.G.word) < 0, 'ولا كلمة الأغلبية');
    assert.equal(x.g.view(c).me.word, x.g.G.word);
    var other = JSON.stringify(x.g.view(c));
    assert.ok(!/"out":true/.test(other.replace(/"me":\{[^}]*\}/, '')));
});

test('التلميح: الكل يكتب بنفس الوقت، ومخفي لين تنكشف دفعته، وممنوع ذكر الكلمة', function () {
    var x = mk(5);
    toStage(x, 'write');
    assert.equal(x.g.G.batch, -1, 'الكتابة مو لدفعة وحدة');
    var b = x.g.G.batches[0];
    // داخل السالفة ممنوع يكتب كلمته (برا السالفة ما عنده كلمة أصلاً). أول دفعة فيها دايم واحد داخل السالفة على الأقل
    var inB = b.find(function (id) { return !x.g.G.players.find(function (p) { return p.id === id; }).out; });
    assert.ok(x.g.act(inB, 'hint', 'هذي ' + x.g.G.word).err);
    assert.equal(x.g.act(b[0], 'hint', 'شي كبير'), undefined);
    assert.ok(x.g.act(b[0], 'hint', 'ثاني').err, 'ما يتغيّر بعد الإرسال');
    var later = x.g.G.batches[1][0];
    assert.equal(x.g.act(later, 'hint', 'من الدفعة الثانية'), undefined, 'الدفعة الثانية تكتب بنفس الوقت');
    var v = x.g.view(b[1]);
    assert.equal(v.players.find(function (p) { return p.id === b[0]; }).hint, undefined);
    assert.equal(v.players.find(function (p) { return p.id === b[0]; }).sent, true);
    assert.equal(v.players.find(function (p) { return p.id === later; }).sent, true);
    assert.equal(v.players.find(function (p) { return p.id === b[1]; }).sent, false);
    // الباقين ما أرسلوا: ينتهي الوقت ويبدأ الكشف بأول دفعة، واللي ما أرسل يطلع ''
    skip(x);
    assert.equal(x.g.G.stage.k, 'show'); assert.equal(x.g.G.batch, 0);
    assert.ok(x.g.act(b[1], 'hint', 'متأخر').err, 'الكتابة انقفلت');
    v = x.g.view('host');
    assert.equal(v.players.find(function (p) { return p.id === b[0]; }).hint, 'شي كبير');
    assert.equal(v.players.find(function (p) { return p.id === b[1]; }).hint, '');
    assert.equal(v.players.find(function (p) { return p.id === later; }).hint, undefined, 'الدفعة الثانية ما انكشفت');
    skip(x);
    assert.equal(x.g.G.stage.k, 'show'); assert.equal(x.g.G.batch, 1);
    assert.equal(x.g.view('host').players.find(function (p) { return p.id === later; }).hint, 'من الدفعة الثانية');
});

test('الكتابة تنتهي بدري لما الكل يرسل، وبعدها الكشف دفعة دفعة', function () {
    var x = mk(4);
    toStage(x, 'write');
    x.g.G.batches[0].forEach(function (id) { x.g.act(id, 'hint', 'تلميح ' + id); });
    x.g.tick(x.clk.t);
    assert.equal(x.g.G.stage.k, 'write', 'باقي الدفعة الثانية ما كتبت');
    x.g.G.batches[1].forEach(function (id) { x.g.act(id, 'hint', 'تلميح ' + id); });
    x.g.tick(x.clk.t);
    assert.equal(x.g.G.stage.k, 'show'); assert.equal(x.g.G.batch, 0);
    skip(x); assert.equal(x.g.G.stage.k, 'show'); assert.equal(x.g.G.batch, 1);
    skip(x); assert.equal(x.g.G.stage.k, 'vote', 'بعد آخر دفعة يبدأ التصويت على طول، بدون نقاش');
});

function playToVote(x) { toStage(x, 'vote'); }

test('التصويت: سري، ما يصوّت لنفسه، ما يتغيّر — والمكشوف يخمّن', function () {
    var x = mk(5);
    playToVote(x);
    var o = outs(x)[0], cs = civs(x);
    assert.ok(x.g.act(cs[0], 'vote', cs[0]).err);
    cs.forEach(function (id) { x.g.act(id, 'vote', o); });
    assert.ok(x.g.act(cs[0], 'vote', cs[1]).err, 'التصويت نهائي');
    var hv = x.g.view('host');
    assert.equal(hv.tally, null); assert.ok(hv.players.every(function (p) { return p.vote === undefined; }));
    x.g.act(o, 'vote', cs[0]);
    x.g.tick(x.clk.t);
    assert.equal(x.g.G.stage.k, 'reveal');
    assert.equal(x.g.view('host').accused, o);
    assert.equal(x.g.view('host').accusedOut, null, 'الدور ما ينكشف قبل لحظة الكشف');
    // بعد قفل التصويت: مين صوّت على مين يبان (لوحة «نتيجة التصويت»)، بدون الأدوار
    var rv = x.g.view('host');
    cs.forEach(function (id) { assert.equal(rv.players.find(function (p) { return p.id === id; }).vote, o); });
    assert.equal(rv.players.find(function (p) { return p.id === o; }).vote, cs[0]);
    assert.ok(rv.players.every(function (p) { return p.out === undefined; }), 'الأدوار ما تنكشف مع الأصوات');
    assert.deepEqual(rv.outs, [o], 'شاشة البث تاخذه من بداية الكشف (مشهد «الحكم»)');
    assert.equal(x.g.view(cs[0]).outs, null, 'الجوالات ما تعرف مين برا السالفة قبل الانكشاف');
    skip(x); assert.equal(x.g.G.stage.k, 'unmask'); assert.equal(x.g.view('host').accusedOut, true);
    assert.deepEqual(x.g.view('host').outs, [o]);
    skip(x); assert.equal(x.g.G.stage.k, 'guess');
    assert.equal(x.g.view('host').words, null);
    assert.ok(x.g.act(cs[0], 'guess', 'x').err);
    assert.ok(x.g.act(o, 'guess', 'كلمة مو من الخيارات').err);
    x.g.act(o, 'guess', x.g.G.choices.indexOf(x.g.G.word));
    x.g.tick(x.clk.t);
    assert.equal(x.g.G.stage.k, 'guessed'); assert.equal(x.g.G.guessOk, true);
    skip(x);
    var r = x.g.G.result;
    assert.equal(x.g.G.stage.k, 'over'); assert.equal(x.g.G.last.reason, 'caught');
    assert.equal(r.points[o], 1);   // الكل صوّت عليه (0) + اختار الكلمة الصح (+1)
    cs.forEach(function (id) { assert.equal(r.points[id], 1); });   // صوّتوا صح +1
    assert.deepEqual(r.winners, [x.g.G.players[0].id], 'فائز واحد: التعادل الكامل ينكسر برقم اللاعب');
});

test('بعد التصويت: برا السالفة يختار من ٨ كلمات قريبة، والصح يعطيه نقاط حتى لو فريقه فايز', function () {
    var x = mk(7, { outsiders: 2 }), G = x.g.G;
    assert.equal(G.choices.length, 8);
    assert.equal(new Set(G.choices.map(Words.normalize)).size, 8, 'بدون تكرار');
    var pk = G.pairKey.split(':'), pair = Words.CATEGORIES.find(function (c) { return c.id === pk[0]; }).pairs[+pk[1]];
    var partner = pair[0] === G.word ? pair[1] : pair[0];
    assert.ok(G.choices.indexOf(G.word) >= 0 && G.choices.indexOf(partner) >= 0, 'فيها كلمة الأغلبية وأقرب كلمة لها');
    var cat = Words.CATEGORIES.find(function (c) { return c.n === G.cat; }), inCat = [].concat.apply([], cat.pairs);
    assert.ok(G.choices.every(function (w) { return inCat.indexOf(w) >= 0; }), 'كلها من نفس الفئة');
    playToVote(x);
    assert.equal(x.g.view('host').choices, null, 'الخيارات ما تطلع قبل التخمين');
    var os = outs(x), cs = civs(x);
    // الأصوات على بريء ← برا السالفة فايزين، وبعدها يختارون
    x.g.G.players.forEach(function (p) { x.g.act(p.id, 'vote', p.id === cs[0] ? cs[1] : cs[0]); });
    skip(x); skip(x); skip(x);
    assert.equal(G.stage.k, 'guess');
    var hv = x.g.view('host');
    assert.deepEqual(hv.guessers.slice().sort(), os.slice().sort()); assert.equal(hv.choices.length, 8);
    assert.ok(x.g.act(cs[0], 'guess', 0).err, 'داخل السالفة ما يختار');
    x.g.act(os[0], 'guess', G.word);                                           // صح (بالكلمة)
    assert.equal(x.g.view('host').players.find(function (p) { return p.id === os[0]; }).picked, true);
    assert.ok(x.g.act(os[0], 'guess', 1).err, 'الاختيار نهائي');
    x.g.act(os[1], 'guess', G.choices.findIndex(function (w) { return w !== G.word; })); // غلط
    x.g.tick(x.clk.t);
    assert.equal(G.stage.k, 'guessed');
    var gv = x.g.view('host').players;
    assert.equal(gv.find(function (p) { return p.id === os[0]; }).guessOk, true);
    assert.equal(gv.find(function (p) { return p.id === os[1]; }).guessOk, false);
    skip(x);
    var r = G.result;
    assert.equal(G.last.reason, 'wrong');
    assert.equal(r.points[os[0]], 3.5);   // 5 من الأغلبية ما صوّتوا عليه (2.5) + الكلمة الصح (+1)
    assert.equal(r.points[os[1]], 2.5);   // 2.5 بس، وغلطه يعطي كل الأغلبية +1
    cs.forEach(function (id) { assert.equal(r.points[id], 1); });   // ما صوّتوا صح، بس os[1] غلط ← +1
    assert.deepEqual(r.winners, [os[0]]);
    assert.equal(G.last.guesses.length, 2);
});

test('التخمين الغلط = فوز الأغلبية، ومدة التخمين تنتهي بدون إرسال', function () {
    var x = mk(6);
    playToVote(x);
    var o = outs(x)[0], cs = civs(x);
    cs.forEach(function (id) { x.g.act(id, 'vote', o); }); x.g.act(o, 'vote', cs[0]);
    x.g.tick(x.clk.t); toStage(x, 'guess'); skip(x); skip(x);
    var r = x.g.G.result;
    cs.forEach(function (id) { assert.equal(r.points[id], 2); });   // صوّت صح +1، وما اختار الكلمة ← +1
    assert.equal(r.points[o] || 0, 0);
    assert.deepEqual(r.winners, [cs[0]], 'فائز واحد بس من المتعادلين (أول واحد برقم اللاعب)');
});

test('التعادل: ما فيه تصويت فاصل، الكشف على طول وما أحد متّهم', function () {
    var x = mk(6, { finalGuess: false });
    playToVote(x);
    var ids = x.g.G.players.map(function (p) { return p.id; });
    // p0 وp1 كل واحد صوتين
    x.g.act(ids[2], 'vote', ids[0]); x.g.act(ids[3], 'vote', ids[0]);
    x.g.act(ids[4], 'vote', ids[1]); x.g.act(ids[5], 'vote', ids[1]);
    skip(x);
    assert.equal(x.g.G.stage.k, 'reveal', 'بدون تصويت فاصل'); assert.equal(x.g.G.accused, null); assert.equal(x.g.G.runoff, null);
    skip(x);
    assert.equal(x.g.G.stage.k, 'unmask', 'مشهد برا السالفة يطلع حتى لو ما أحد انكشف'); assert.equal(x.g.G.accusedOut, false);
    assert.equal(x.g.G.stage.ends, 0, 'يبقى لين المذيع يضغط «التالي»'); x.clk.t += 60000; x.g.tick(x.clk.t); assert.equal(x.g.G.stage.k, 'unmask');
    skip(x);
    assert.equal(x.g.G.stage.k, 'over'); assert.equal(x.g.G.last.reason, 'tie');
    // اللي صوّتوا على برا السالفة ياخذون +1 حتى بالتعادل، وبرا السالفة +0.5 عن كل واحد من الأغلبية ما صوّت عليه
    var o = outs(x)[0], votes = x.g.G.tally.votes, cs = civs(x), civN = cs.filter(function (id) { return votes[id] !== o; }).length;
    assert.equal(x.g.G.result.points[o] || 0, civN * 0.5);
    cs.forEach(function (id) { assert.equal(x.g.G.result.points[id] || 0, votes[id] === o ? 1 : 0); });
});

test('اتهام بريء = فوز برا السالفة', function () {
    var x = mk(5);
    playToVote(x);
    var cs = civs(x);
    x.g.G.players.forEach(function (p) { x.g.act(p.id, 'vote', p.id === cs[0] ? cs[1] : cs[0]); });
    skip(x); toStage(x, 'over');
    var o = outs(x)[0], r = x.g.G.result;
    assert.equal(x.g.G.last.reason, 'wrong');
    assert.equal(r.points[o], 2);   // 4 ما صوّتوا عليه × 0.5، وما اختار الكلمة
    cs.forEach(function (id) { assert.equal(r.points[id], 1); });   // صوّتوا غلط، بس ما اختار الكلمة ← +1
    assert.deepEqual(r.winners, [o]);
});

test('لاعب منقطع ما يوقف الدفعة، ولاعب يطلع يكمل بدونه', function () {
    var offline = {};
    var x = mk(5, {}, { isOnline: function (id) { return !offline[id]; } });
    toStage(x, 'write');
    var all = x.g.G.players.map(function (p) { return p.id; });
    offline[all[2]] = true;
    all.forEach(function (id, i) { if (i !== 2) x.g.act(id, 'hint', 'تلميح' + i); });
    x.g.tick(x.clk.t);
    assert.equal(x.g.G.stage.k, 'show');
    // برا السالفة يطلع ← الجولة تخلص بدون نقاط (وهذي آخر جولة) ← بدون فايز
    x.g.remove(outs(x)[0]);
    assert.equal(x.g.G.stage.k, 'over'); assert.deepEqual(x.g.G.result.winners, []);
    assert.equal(x.g.G.last.reason, 'abort');
});

test('تلميحات الدفعة تبقى على الشاشة لين المذيع يضغط «التالي»', function () {
    var x = mk(5);
    toStage(x, 'write');
    x.g.G.players.forEach(function (p) { x.g.act(p.id, 'hint', 'تلميح ' + p.id); });
    x.g.tick(x.clk.t);
    assert.equal(x.g.G.stage.k, 'show');
    assert.equal(x.g.G.stage.ends, 0, 'بدون وقت');
    x.clk.t += 10 * 60 * 1000; x.g.tick(x.clk.t);
    assert.equal(x.g.G.stage.k, 'show', 'ما تكمل لحالها');
    assert.equal(x.g.endStage(x.g.G.stage.seq), true);
    assert.equal(x.g.G.stage.k, 'show'); assert.equal(x.g.G.batch, 1);
});

test('المذيع ينهي الدفعة مرة وحدة بس حتى مع الضغط المكرر', function () {
    var x = mk(4);
    toStage(x, 'write');
    var seq = x.g.G.stage.seq;
    assert.equal(x.g.endStage(seq), true);
    assert.equal(x.g.G.stage.k, 'show');
    assert.equal(x.g.endStage(seq), false);
    assert.equal(x.g.G.stage.k, 'show');
});

test('بدون كلمة: برا السالفة ما توصله كلمة', function () {
    var x = mk(5);
    var o = outs(x)[0];
    toStage(x, 'deal');   // الكلمة توصل من «ابدأ التوزيع»
    assert.equal(x.g.view(o).me.word, null);
    assert.equal(x.g.view(o).me.out, true);
});

test('توحيد الكتابة بالتخمين', function () {
    assert.ok(Words.matches('المطار', 'مطار'));
    assert.ok(Words.matches('مَطَار ', 'مطار'));
    assert.ok(Words.matches('محطه القطار', 'محطة قطار'));
    assert.ok(!Words.matches('قطار', 'مطار'));
    assert.ok(Words.containsWord('اسمه المطار الكبير', 'مطار'));
});

// ---------------------------------------------------------------- الغرف (بدون شبكة)
function hub(accounts) {
    var clk = clockAt(), n = 0;
    var h = Rooms.createHub({ now: clk.fn, accountOf: function (a) { return accounts ? accounts[a] || null : (a ? { uid: 'u-' + a, name: a } : null); }, allocate: function (taken) { var c = String(1700 + (n++)); return taken(c) ? null : c; } });
    function client() { var c = { box: [] }; c.c = h.open(function (m) { c.box.push(m); }); c.send = function (m) { h.message(c.c, m); }; c.last = function (t) { for (var i = c.box.length - 1; i >= 0; i--) if (c.box[i].t === t) return c.box[i]; }; return c; }
    return { h: h, clk: clk, client: client };
}

test('الغرفة: رقم من نطاق اللعبة، الدخول بحساب إلزامي، ومنع بدء مباراتين', function () {
    var H = hub(), host = H.client();
    host.send({ t: 'host' });
    var code = host.last('welcome').code;
    assert.equal(code, '1700');
    var ps = [];
    for (var i = 0; i < 4; i++) { var p = H.client(); p.send({ t: 'join', code: code, auth: 'لاعب' + i }); assert.ok(p.last('welcome')); ps.push(p); }
    var noAcc = H.client(); noAcc.send({ t: 'join', code: code, name: 'ضيف' }); assert.equal(noAcc.last('err').step, 'auth', 'الحساب إلزامي');
    var bad = H.client(); bad.send({ t: 'join', code: '9999', auth: 'س' }); assert.equal(bad.last('err').step, 'code');
    host.send({ t: 'start' });
    var mid = H.h.rooms[code].game.G.mid;
    host.send({ t: 'start' }); host.send({ t: 'again' });
    assert.equal(H.h.rooms[code].game.G.mid, mid, 'ما تنبدأ مباراة فوق مباراة شغالة');
    assert.ok(H.h.hasRoom(code));
    // كل جوال يوصله نسخته، وشاشة البث بدون كلمات
    H.h.tick();
    var hs = JSON.stringify(host.last('state'));
    var G = H.h.rooms[code].game.G;
    assert.ok(hs.indexOf(G.word) < 0);
    ps.forEach(function (p) { assert.ok(p.last('state').G.me); });
});

test('الدخول بحساب الموقع (نفس المافيا): الاسم والإطار والدخولية من الحساب، ونفس الحساب ما يتكرر، وشات الانتظار', function () {
    var acc = {
        t1: { uid: 1, name: 'سعد', avatar: '/a.png', tiktok: 'saad', frame: { imageFilename: 'f.png' }, entrance: { templateKey: 'royal' }, look: { hair: 2 } },
        t2: { uid: 2, name: 'سعد' }, t1b: { uid: 1, name: 'سعد' }
    };
    var H = hub(acc), host = H.client();
    host.send({ t: 'host', settings: { password: 'البحر', maxPlayers: 8 } });
    var code = host.last('welcome').code;
    assert.equal(H.h.rooms[code].settings.password, undefined, 'ما فيه كلمة دخول أصلاً');
    var bad = H.client(); bad.send({ t: 'join', code: code, auth: 'غلط' }); assert.equal(bad.last('err').step, 'auth');
    var a = H.client(); a.send({ t: 'join', code: code, auth: 't1', look: { hair: 5 } }); assert.ok(a.last('welcome'));
    var b = H.client(); b.send({ t: 'join', code: code, auth: 't2' });
    var r = host.last('room').room;
    assert.deepEqual(r.players.map(function (p) { return p.name; }), ['سعد', 'سعد 2'], 'الاسم المكرر يتميّز برقم');
    var pa = r.players[0];
    assert.equal(pa.frame.imageFilename, 'f.png'); assert.equal(pa.entrance.templateKey, 'royal'); assert.equal(pa.avatar, '/a.png');
    assert.equal(pa.cl.hair, 5, 'الشكل اللي اختاره بالمحرر');
    var a2 = H.client(); a2.send({ t: 'join', code: code, auth: 't1b' });
    assert.equal(a2.last('welcome').id, a.last('welcome').id, 'نفس الحساب يكمل بنفس اللاعب');
    assert.equal(a.last('gone').reason, 'elsewhere');
    assert.equal(H.h.rooms[code].players.length, 2);
    b.send({ t: 'lchat', text: 'هلا والله' }); b.send({ t: 'lchat', text: 'سبام' });
    var chat = host.last('room').room.chat;
    assert.equal(chat.length, 1); assert.equal(chat[0].text, 'هلا والله');
    b.send({ t: 'look', look: { hair: 7 } });
    assert.equal(host.last('room').room.players[1].cl.hair, 7);
    var Set = require('./coverage-settings'), S = Set.validate({ gfx: 'turbo', outsiders: 9, maxPlayers: 500, rounds: '2' });
    assert.equal(S.gfx, 'auto'); assert.equal(S.outsiders, 3); assert.equal(S.maxPlayers, 100); assert.equal(S.rounds, 2);
    assert.equal(Set.validate({ rounds: 7 }).rounds, 1);
    assert.equal(S.batchSize, 3); assert.equal(S.mode, 'blank');
    assert.equal(Set.validate({ mode: 'different' }).mode, 'blank', 'إعداد قديم محفوظ ما يرجّع الكلمة المختلفة');
    var shown = []; Set.SCHEMA.forEach(function (g) { g.f.forEach(function (f) { shown.push(f.k); }); });
    assert.deepEqual(shown, ['maxPlayers', 'gfx', 'hintSec', 'voteSec', 'guessSec']);
    assert.deepEqual(Set.LOBBY.map(function (f) { return f.k; }), ['outsiders', 'parts', 'rounds']);   // تنختار من اللوبي
});

test('عدد التلميحات = عدد الجولات: كل لاعب يكتب تلميح بكل جولة، وبعدها التصويت', function () {
    var x = mk(7, { rounds: 3 }), G = x.g.G, seen = [];
    toStage(x, 'write');
    for (var r = 0; r < 3; r++) {
        assert.equal(G.round, r);
        var wrote = {};
        while (G.round === r && (G.stage.k === 'write' || G.stage.k === 'show')) {
            if (G.stage.k === 'write') G.players.forEach(function (p) { if (!x.g.act(p.id, 'hint', 'تلميح' + r + p.id)) wrote[p.id] = 1; });
            skip(x);
        }
        assert.equal(Object.keys(wrote).length, 7, 'الكل كتب بالجولة ' + (r + 1));
        seen.push(G.batches.map(function (b) { return b.join(','); }).join('|'));
    }
    assert.equal(G.stage.k, 'vote');
    var p = G.players[0];
    assert.deepEqual(p.hints, ['تلميح0p0', 'تلميح1p0']); assert.equal(p.hint, 'تلميح2p0');
    var v = x.g.view('host').players.find(function (q) { return q.id === 'p0'; });
    assert.deepEqual(v.hints, ['تلميح0p0', 'تلميح1p0']); assert.equal(v.hint, 'تلميح2p0');
    // ما يكرر نفس التلميح بجولة ثانية
    var y = mk(4, { rounds: 2 }); toStage(y, 'write');
    var Y = y.g.G;
    while (Y.round === 0) { if (Y.stage.k === 'write') Y.players.forEach(function (p) { y.g.act(p.id, 'hint', 'نفس'); }); skip(y); }
    while (Y.stage.k !== 'write') skip(y);
    var id = Y.players[0].id;
    assert.ok(y.g.act(id, 'hint', 'نفس').err);
    assert.ok(!y.g.act(id, 'hint', 'جديد'));
});

test('إعادة اللعب نظيفة: النقاط والكلمات والأصوات تتصفّر', function () {
    var H = hub(), host = H.client();
    host.send({ t: 'host' });
    var code = host.last('welcome').code, ps = [];
    for (var i = 0; i < 4; i++) { var p = H.client(); p.send({ t: 'join', code: code, auth: 'لاعب' + i }); ps.push(p); }
    var seen = {};
    for (var m = 0; m < 3; m++) {
        host.send({ t: m ? 'again' : 'start' });
        var room = H.h.rooms[code], G = room.game.G;
        if (m) assert.deepEqual(room.scores, {}, '«إعادة بنفس اللاعبين» تصفّر النقاط');
        assert.ok(!seen[G.pairKey], 'زوج كلمات جديد كل مباراة'); seen[G.pairKey] = 1;
        assert.ok(G.players.every(function (p) { return !p.hint && !p.vote; }));
        for (var k = 0; k < 80 && G.stage.k !== 'over'; k++) { if (G.stage.k === 'show' || G.stage.k === 'ready' || G.stage.k === 'unmask') { host.send({ t: 'endStage', seq: G.stage.seq }); continue; } H.clk.t = G.stage.ends || H.clk.t + 1000; H.h.tick(); }
        assert.equal(G.stage.k, 'over');
        assert.equal(room.matches, m + 1);
    }
    assert.ok(Object.keys(H.h.rooms[code].scores).length > 0);
    host.send({ t: 'lobby' });
    assert.equal(H.h.rooms[code].started, false);
    assert.ok(Object.keys(H.h.rooms[code].scores).length > 0, 'الرجوع للوبي العادي يخلي النقاط');
    host.send({ t: 'start' }); H.h.rooms[code].game.finish('abort');
    host.send({ t: 'lobby', reset: true });
    assert.deepEqual(H.h.rooms[code].scores, {}, '«مباراة جديدة» تصفّر نقاط الغرفة');
    assert.equal(H.h.rooms[code].matches, 0);
    host.send({ t: 'close' });
    assert.equal(H.h.hasRoom(code), false);
});

test('شاشة المذيع السرية: بالتوكن بس، تختار الفئة والكلمة، والكلمة ما توصل لشاشة البث', function () {
    var H = hub(), host = H.client();
    host.send({ t: 'host' });
    var w = host.last('welcome'), code = w.code;
    var bad = H.client(); bad.send({ t: 'ctrl', code: code, token: 'غلط' }); assert.equal(bad.last('err').step, 'ctrl');
    var ctl = H.client(); ctl.send({ t: 'ctrl', code: code, token: w.token });
    assert.equal(ctl.last('welcome').role, 'ctrl'); assert.ok(ctl.last('welcome').cats.length > 5);
    var ps = [];
    for (var i = 0; i < 5; i++) { var p = H.client(); p.send({ t: 'join', code: code, auth: 'لاعب' + i }); ps.push(p); }
    // لاعب ما يقدر يختار
    ps[0].send({ t: 'pick', cat: 'food', word: 'كبسة' }); assert.equal(H.h.rooms[code].pick.word, null);
    ctl.send({ t: 'pick', cat: 'places', word: 'كلمة مو بالبنك' }); assert.ok(ctl.last('err'));
    ctl.send({ t: 'pick', cat: 'places', word: 'مطار' });
    assert.equal(ctl.last('ctrl').pick.word.alt, 'محطة قطار');
    host.send({ t: 'start' });
    var G = H.h.rooms[code].game.G;
    assert.equal(G.word, 'مطار'); assert.equal(G.alt, null); assert.equal(G.cat, 'أماكن');
    assert.ok(G.choices.indexOf('مطار') >= 0);
    H.h.tick();
    assert.ok(JSON.stringify(host.box).indexOf('مطار') < 0, 'شاشة البث ما يوصلها شي من الكلمة');
    var cur = ctl.last('ctrl').cur;
    assert.equal(cur.word, 'مطار'); assert.equal(cur.outs.length, 1); assert.equal(cur.fromHost, true);
    assert.equal(H.h.rooms[code].pick.word, null, 'الكلمة لمباراة وحدة بس');
    assert.equal(H.h.rooms[code].pick.cat, 'places', 'والفئة تبقى');
    // كلمة من عنده بدون كلمة لبرا السالفة
    ctl.send({ t: 'pick', cat: 'all', word: 'كأس العالم', custom: true });
    var g = H.h.rooms[code].game; g.finish('abort');
    host.send({ t: 'again' });
    G = H.h.rooms[code].game.G;
    assert.equal(G.word, 'كأس العالم'); assert.equal(G.alt, null); assert.equal(G.choices.length, 8);
    var o = G.players.find(function (p) { return p.out; });
    assert.equal(H.h.rooms[code].game.view(o.id).me.word, null);
});

test('«ألعب معهم»: الكلمة عشوائية، وشاشة المذيع ما توصلها الكلمة ولا مين برا السالفة لين تخلص', function () {
    var H = hub(), host = H.client();
    host.send({ t: 'host' });
    var w = host.last('welcome'), code = w.code;
    var ctl = H.client(); ctl.send({ t: 'ctrl', code: code, token: w.token });
    for (var i = 0; i < 5; i++) H.client().send({ t: 'join', code: code, auth: 'لاعب' + i });
    ctl.send({ t: 'pick', cat: 'places', word: 'مطار' });
    ctl.send({ t: 'pick', cat: 'places', blind: true });
    assert.equal(H.h.rooms[code].pick.word, null, 'الكلمة اللي شافها تنشال');
    ctl.send({ t: 'pick', cat: 'places', word: 'مطار' }); assert.ok(ctl.last('err'), 'ما يختار كلمة وهو يلعب');
    host.send({ t: 'start' });
    var G = H.h.rooms[code].game.G;
    assert.equal(G.cat, 'أماكن');
    ctl.box.length = 0;
    ctl.send({ t: 'pick', cat: 'places', blind: false });           // يطفّيه بنص المباراة
    H.h.tick();
    var seen = JSON.stringify(ctl.box);
    assert.ok(seen.indexOf(G.word) < 0, 'ما تنكشف الكلمة');
    assert.ok(!G.players.filter(function (p) { return p.out; }).some(function (p) { return seen.indexOf(p.name) >= 0 && /outs/.test(seen); }));
    assert.equal(ctl.last('ctrl').cur.blind, true);
    H.h.rooms[code].game.finish('abort'); H.h.tick();
    ctl.send({ t: 'pick', cat: 'places', blind: false });
    assert.equal(ctl.last('ctrl').cur.word, G.word, 'بعد النهاية تنكشف');
});

/** يلعب جولة لين التخمين: الأغلبية تصوّت على اللي برا السالفة، وهو يختار الكلمة الصح لو right */
function playRound(x, right) {
    toStage(x, 'vote');
    var o = outs(x)[0], cs = civs(x);
    cs.forEach(function (id) { x.g.act(id, 'vote', o); }); x.g.act(o, 'vote', cs[0]);
    x.g.tick(x.clk.t); toStage(x, 'guess');
    if (right) x.g.act(o, 'guess', x.g.G.choices.indexOf(x.g.G.word));
    skip(x); skip(x);
    return { o: o, cs: cs };
}

test('الجولات: كل جولة كلمة جديدة وبرا السالفة جديد، والنقاط تتجمع، والفوز لأكثر واحد نقاط', function () {
    var x = mk(6, { parts: 3 }), G = x.g.G;
    assert.equal(G.parts, 3); assert.equal(G.part, 0);
    var words = [], seenOut = [];
    var r1 = playRound(x, true); words.push(G.word); seenOut.push(r1.o);
    assert.equal(G.stage.k, 'score', 'بين الجولات: نقاط الجولة');
    var sv = x.g.view('host');
    assert.equal(sv.last.pts[r1.o], 1); assert.equal(sv.scores[r1.o], 1);
    assert.equal(sv.result, null, 'النتيجة النهائية بعد آخر جولة بس');
    skip(x);   // المذيع يقدر يتخطى نقاط الجولة
    assert.equal(G.stage.k, 'ready', 'الجولة الجديدة تنتظر «ابدأ التوزيع»'); assert.equal(G.part, 1);
    assert.ok(!G.stage.ends, 'بدون وقت: تنتظر الزر');
    assert.equal(x.g.view(G.players[0].id).me.word, null, 'الكلمة ما توصل قبل الزر');
    skip(x);   // «ابدأ التوزيع»
    assert.equal(G.stage.k, 'deal');
    assert.ok(words.indexOf(G.word) < 0, 'كلمة جديدة');
    assert.ok(seenOut.indexOf(outs(x)[0]) < 0, 'برا السالفة جديد');
    assert.ok(G.players.every(function (p) { return !p.vote && !p.guess && !p.hint && !p.hints.length; }), 'كل شي يتصفّر');
    var r2 = playRound(x, false); words.push(G.word); seenOut.push(r2.o);
    skip(x); skip(x);
    var r3 = playRound(x, false); seenOut.push(r3.o);
    assert.equal(new Set(seenOut).size, 3, 'ما تكرر برا السالفة');
    assert.equal(G.stage.k, 'over');
    var tot = {}; G.players.forEach(function (p) { tot[p.id] = 0; });
    G.history.forEach(function (h) { Object.keys(h.pts).forEach(function (id) { tot[id] += h.pts[id]; }); });
    G.players.forEach(function (p) { assert.equal(G.result.points[p.id] || 0, tot[p.id]); });
    var top = Math.max.apply(null, G.players.map(function (p) { return tot[p.id]; }));
    var lp = G.last.pts, best = G.players.filter(function (p) { return tot[p.id] === top; }).sort(function (a, b) { return (lp[b.id] || 0) - (lp[a.id] || 0) || a.seat - b.seat; })[0];
    assert.deepEqual(G.result.winners, [best.id], 'فائز واحد: الأعلى مجموع، والتعادل بنقاط آخر جولة ثم رقم اللاعب');
    assert.equal(G.history.length, 3);
});

test('الجولات: لو بقى أقل من 3 لاعبين المباراة تخلص بالنقاط اللي معهم', function () {
    var x = mk(4, { parts: 3 });
    playRound(x, true);
    assert.equal(x.g.G.stage.k, 'score');
    var before = JSON.stringify(x.g.G.scores);
    skip(x);
    var cs = civs(x);
    x.g.remove(cs[0]); x.g.remove(cs[1]);
    assert.equal(x.g.G.stage.k, 'over');
    assert.equal(JSON.stringify(x.g.G.scores), before, 'الجولة الناقصة ما تعطي نقاط');
});

test('بعد الافتتاحية: المباراة توقف لين «ابدأ التوزيع»، والكلمة ما توصل قبله', function () {
    var x = mk(5), G = x.g.G, id = G.players[0].id;
    assert.equal(G.stage.k, 'intro');
    assert.equal(x.g.view(id).me.word, null);
    skip(x);
    assert.equal(G.stage.k, 'ready'); assert.equal(G.stage.ends, 0);
    x.clk.t += 600000; x.g.tick(x.clk.t);
    assert.equal(G.stage.k, 'ready');   // بدون وقت: ما تتحرك لحالها
    var v = x.g.view(id); assert.equal(v.me.word, null); assert.equal(v.me.out, null);
    assert.equal(x.g.endStage(G.stage.seq), true);
    assert.equal(G.stage.k, 'deal');
    v = x.g.view(id); assert.ok(v.me.word); assert.equal(typeof v.me.out, 'boolean');
});

test('«مباراة جديدة» من بطاقة الفوز: اللوبي بنقاط صفر، والرجوع من الإعدادات لنفس الغرفة ولاعبينها', function () {
    var H = hub(), host = H.client();
    host.send({ t: 'host' });
    var w = host.last('welcome'), code = w.code;
    for (var i = 0; i < 4; i++) H.client().send({ t: 'join', code: code, auth: 'لاعب' + i });
    host.send({ t: 'start' });
    var room = H.h.rooms[code]; room.game.finish();
    host.send({ t: 'lobby', reset: true });
    assert.equal(room.started, false); assert.deepEqual(room.scores, {});
    H.h.close(host.c);   // المذيع راح لشاشة الإعدادات
    var host2 = H.client();
    host2.send({ t: 'host', code: code, token: w.token, settings: { parts: 3, outsiders: 1 } });
    assert.equal(host2.last('welcome').code, code, 'نفس رقم الغرفة');
    assert.equal(H.h.rooms[code].players.length, 4, 'اللاعبين باقين');
    assert.equal(H.h.rooms[code].settings.parts, 3, 'الإعدادات الجديدة');
});

test('تغيير الإعدادات وقت المباراة: الأوقات من المرحلة الجاية، والجولات والتلميحات ما تنزل تحت اللي صار', function () {
    var x = mk(6, { parts: 2, rounds: 1, hintSec: 15, voteSec: 20 });
    toStage(x, 'write');
    var ends = x.g.G.stage.ends;
    assert.ok(x.g.adjust({ hintSec: 45, voteSec: 60, guessSec: 30, rounds: 2, parts: 3 }));
    assert.equal(x.g.G.stage.ends, ends, 'العداد الشغّال ما يتغيّر');
    assert.equal(x.g.G.rounds, 2, 'تلميح زيادة بنفس الجولة');
    assert.equal(x.g.G.parts, 3);
    assert.deepEqual([x.g.G.settings.hintSec, x.g.G.settings.voteSec, x.g.G.settings.guessSec], [45, 60, 30]);
    skip(x); toStage(x, 'write');
    assert.equal(x.g.G.round, 1, 'التلميح الثاني'); assert.equal(x.g.G.stage.ends - x.clk.t, 45000, 'وقت التلميح الجديد');
    toStage(x, 'vote');
    assert.equal(x.g.G.stage.ends - x.clk.t, 60000, 'وقت التصويت الجديد');
    // بعد التلميحات: تقليل التلميحات ينطبق من الجولة الجاية، والجولات ما تنزل تحت الحالية
    x.g.adjust({ rounds: 1, parts: 1 });
    assert.equal(x.g.G.parts, 1);
    toStage(x, 'over');
    var y = mk(6, { parts: 2, rounds: 2 });
    toStage(y, 'vote'); y.g.adjust({ rounds: 1 }); toStage(y, 'score'); skip(y); toStage(y, 'write');
    assert.equal(y.g.G.rounds, 1, 'التلميحات الجديدة بالجولة الثانية');
});

test('الغرف: «الإعدادات» وقت المباراة تغيّر الجولات والتلميحات والأوقات بس، وتنحفظ للمباراة الجاية', function () {
    var H = hub(), host = H.client();
    host.send({ t: 'host' });
    var code = host.last('welcome').code;
    for (var i = 0; i < 4; i++) H.client().send({ t: 'join', code: code, auth: 'لاعب' + i });
    host.send({ t: 'start' });
    var room = H.h.rooms[code], maxBefore = room.settings.maxPlayers;
    host.send({ t: 'settings', settings: { voteSec: 45, rounds: 3, maxPlayers: 4, outsiders: 3 } });
    assert.equal(room.settings.voteSec, 45); assert.equal(room.settings.rounds, 3);
    assert.equal(room.settings.maxPlayers, maxBefore, 'باقي الإعدادات ما تتغيّر وقت المباراة');
    assert.equal(room.game.G.settings.voteSec, 45);
    assert.equal(room.game.G.rounds, 3);
});

test('❌ إقصاء اللي ما كتب: بس وقت كتابة التلميح (أي لاعب ما أرسل)، ويطلع من المباراة كلها (ونقاطها) ويبقى بالغرفة', function () {
    var x = mk(8, { outsiders: 1 });
    assert.ok(x.g.drop(x.g.G.players[0].id).err, 'قبل التلميح ممنوع');
    toStage(x, 'write');
    var civ = civs(x);
    assert.equal(x.g.act(civ[0], 'hint', 'تلميح'), undefined);
    assert.ok(x.g.drop(civ[0]).err, 'أرسل تلميحه');
    var lazy = civ[1];
    var wasOut = outs(x).indexOf(lazy) >= 0;
    assert.equal(x.g.drop(lazy), undefined);
    var p = x.g.G.players.find(function (q) { return q.id === lazy; });
    assert.ok(p.left && p.dropped);
    assert.equal(x.g.view('host').players.find(function (q) { return q.id === lazy; }).dropped, true);
    if (!wasOut) { assert.equal(x.g.view(lazy).me.dropped, true); assert.notEqual(x.g.G.stage.k, 'over'); }
    // يطلع من المباراة كلها: ما ياخذ نقاط ولا يطلع بالنتيجة، وما يرجع بالجولات الجاية
    if (!wasOut) {
        for (var k = 0; k < 80 && x.g.G.stage.k !== 'over'; k++) skip(x);
        assert.equal(x.g.G.stage.k, 'over');
        assert.equal(x.g.G.scores[lazy], 0);
        assert.ok(!(lazy in x.g.G.result.points) && x.g.G.result.winners.indexOf(lazy) < 0);
    }
    // من الغرفة: المذيع بس
    var H = hub(), host = H.client();
    host.send({ t: 'host' });
    var code = host.last('welcome').code, pl = [];
    for (var i = 0; i < 6; i++) { var c = H.client(); c.send({ t: 'join', code: code, auth: 'لاعب' + i }); pl.push(c); }
    host.send({ t: 'start' });
    var room = H.h.rooms[code], g = room.game;
    for (var j = 0; j < 30 && g.G.stage.k !== 'write'; j++) g.endStage(g.G.stage.seq);
    var tgt = g.G.batches[1][0];
    pl[0].send({ t: 'drop', id: tgt });
    assert.ok(!g.G.players.find(function (q) { return q.id === tgt; }).left, 'اللاعب ما يقدر يقصي');
    host.send({ t: 'drop', id: tgt });
    assert.ok(g.G.players.find(function (q) { return q.id === tgt; }).left);
    assert.ok(room.players.some(function (q) { return q.id === tgt; }), 'باقي بالغرفة');
});

test('«ابدأ التوزيع» بكل جولة: تعديل الإعدادات قبل الزر ينطبق على التوزيع الجديد، واللي يطلع قبله ما يلغي الجولة', function () {
    var x = mk(8, { parts: 2, rounds: 1 }), G = x.g.G;
    toStage(x, 'score'); skip(x);
    assert.equal(G.stage.k, 'ready'); var w1 = G.word;
    x.g.adjust({ rounds: 3, hintSec: 30 });
    var leaver = G.players.find(function (p) { return G.wasOut.indexOf(p.id) >= 0; }).id;   // برا السالفة بالجولة اللي فاتت
    x.g.remove(leaver);
    assert.equal(G.stage.k, 'ready', 'ما تلغى: التوزيع ما صار للحين');
    skip(x);
    assert.equal(G.stage.k, 'deal'); assert.notEqual(G.word, w1);
    assert.equal(G.rounds, 3, 'عدد التلميحات الجديد');
    assert.ok([].concat.apply([], G.batches).indexOf(leaver) < 0, 'اللي طلع مو بالدفعات');
    assert.equal(outs(x).length, 1); assert.ok(outs(x)[0] !== leaver);
    toStage(x, 'write'); assert.equal(G.stage.ends - x.clk.t, 30000);
});
