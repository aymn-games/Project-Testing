'use strict';

// «طابق اللون»: حساب التطابق، مراحل الجولة، سرية الألوان، والغرف.
var test = require('node:test');
var assert = require('node:assert/strict');
var Color = require('./cm-color');
var Game = require('./cm-game');
var Settings = require('./cm-settings');
var Rooms = require('./cm-rooms');

function clockAt(t) { var c = { t: t || 1000 }; c.fn = function () { return c.t; }; return c; }
function mk(n, over, opts) {
    var clk = clockAt(), s = Settings.validate(over || {}), ros = [];
    for (var i = 0; i < n; i++) ros.push({ id: 'p' + i, name: 'لاعب ' + i });
    var g = Game.createGame(ros, s, Object.assign({ now: clk.fn }, opts || {}));
    return { g: g, clk: clk };
}
function skip(x) { if (!x.g.G.stage.ends) return x.g.endStage(); x.clk.t = x.g.G.stage.ends; x.g.tick(x.clk.t); }
function toStage(x, k) { for (var i = 0; i < 50 && x.g.G.stage.k !== k; i++) skip(x); assert.equal(x.g.G.stage.k, k); }

test('CIEDE2000 يطابق قيم Sharma المرجعية', function () {
    assert.equal(Color.deltaE([50, 2.6772, -79.7751], [50, 0, -82.7485]).toFixed(4), '2.0425');
    assert.equal(Color.deltaE([50, 2.5, 0], [73, 25, -18]).toFixed(4), '27.1492');
});

test('نسبة اللون: نفس اللون 100، والقريب أعلى من البعيد', function () {
    assert.equal(Color.colorScore('#da291c', '#DA291C'), 100);
    var near = Color.colorScore('#da291c', '#c8201a'), far = Color.colorScore('#da291c', '#ff8800');
    assert.ok(near > 90 && far < 40 && near > far);
    assert.equal(Color.colorScore('#da291c', 'red'), 0);
});

test('نسبة الشعار موزونة بالمساحة، والمنطقة اللي ما تلوّنت صفر', function () {
    var regs = [{ c: '#ff0000', a: 0.9 }, { c: '#0000ff', a: 0.1 }];
    assert.equal(Color.logoScore(regs, { 0: '#ff0000', 1: '#0000ff' }).score, 100);
    var big = Color.logoScore(regs, { 0: '#ff0000' }).score, small = Color.logoScore(regs, { 1: '#0000ff' }).score;
    assert.ok(big > small && big < 100 && small > 0);
    assert.equal(Color.logoScore(regs, {}).score, 0);
});

test('كل الشعارات سليمة: مناطق بألوان صالحة، وكل منطقة مرسومة بالـSVG', function () {
    assert.ok(Game.LOGOS.length >= 20);
    var ids = {};
    Game.LOGOS.forEach(function (l) {
        assert.ok(!ids[l.id]); ids[l.id] = 1;
        assert.ok(l.name && l.regions.length >= 1);
        l.regions.forEach(function (r, i) {
            assert.ok(Color.parseHex(r.c), l.id);
            assert.ok(l.svg.indexOf('data-r="' + i + '"') >= 0, l.id + ' region ' + i);
        });
        assert.ok(!/fill="#/.test(l.svg), l.id + ' ما يكون فيه ألوان بالـSVG');
    });
});

test('مراحل الجولة: عد ← حفظ ← تلوين ← كشف، وبعد آخر جولة النتيجة', function () {
    var x = mk(2, { rounds: 2, memoSec: 5, paintSec: 30, ref: 'memory' });
    assert.equal(x.g.G.stage.k, 'count');
    skip(x); assert.equal(x.g.G.stage.k, 'memo'); assert.equal(x.g.G.stage.ends - x.g.G.stage.at, 5000);
    skip(x); assert.equal(x.g.G.stage.k, 'paint'); assert.equal(x.g.G.stage.ends - x.g.G.stage.at, 30000);
    skip(x); assert.equal(x.g.G.stage.k, 'reveal'); assert.equal(x.g.G.stage.ends, 0);
    x.clk.t += 600000; x.g.tick(x.clk.t); assert.equal(x.g.G.stage.k, 'reveal');   // ما ينتقل لحاله
    skip(x); assert.equal(x.g.G.round, 2); assert.equal(x.g.G.stage.k, 'count');
    toStage(x, 'final');
    assert.ok(x.g.G.result);
});

test('الصور ما تتكرر بالمباراة، ولا تطلع للمذيع صورة شافها لين يخلص المكتبة كلها', function () {
    var x = mk(1, { rounds: 10 });
    assert.equal(new Set(x.g.G.logos).size, 10);
    assert.ok(Game.LOGOS.length >= 500);
    var seen = [], all = Game.LOGOS.length, shown = {};
    // مباريات ورا بعض لين تخلص المكتبة: ولا صورة تتكرر
    while (Object.keys(shown).length < all) {
        var left = all - Object.keys(shown).length;
        Game.pickLogos(5, seen).forEach(function (id, i) {
            // آخر مباراة بالدورة: الباقي من المكتبة أول، وبعده تبدأ الدورة الجديدة
            if (i < left) { assert.ok(!shown[id], 'تكررت قبل ما تخلص المكتبة: ' + id); shown[id] = 1; }
            seen = Game.markSeen(seen, id);
        });
    }
    // بعدها دورة جديدة، وآخر الصور اللي طلعت ما ترجع ببدايتها
    assert.ok(seen.length <= Game.SEEN_KEEP + 5);
    var next = Game.pickLogos(10, seen);
    assert.equal(next.length, 10);
    next.forEach(function (id) { assert.ok(seen.indexOf(id) < 0); });
    // سجل فيه صور انشالت من المكتبة ما يخرب شي
    assert.equal(Game.pickLogos(3, ['ما-موجود']).length, 3);
});

test('الألوان الصحيحة ما توصل وقت التلوين، وشاشة البث تاخذ الشعار وألوان كل لاعب بدون الصحيحة', function () {
    var x = mk(1, { hint: 'gray', ref: 'memory' });
    toStage(x, 'memo');
    assert.ok(x.g.view('p0').logo.colors);
    assert.equal(x.g.view('host').logo.svg, undefined);
    skip(x);
    var v = x.g.view('p0');
    assert.equal(v.logo.colors, undefined);
    assert.ok(v.logo.svg && v.logo.hints.length === v.logo.n);
    var hv = x.g.view('host');
    assert.equal(hv.logo.colors, undefined);
    assert.ok(hv.logo.svg && hv.logo.hints.length === hv.logo.n);
    x.g.paint(x.g.G.players[0].id, x.g.G.round, 0, '#123456');
    hv = x.g.view('host');
    assert.equal(hv.players[0].paint[0], '#123456');
    skip(x); hv = x.g.view('host');
    assert.ok(hv.logo.colors && hv.logo.colors.length === hv.logo.n);
    var o = mk(1, { hint: 'outline' }); toStage(o, 'paint');
    assert.equal(o.g.view('p0').logo.hints, null);
});

test('التلوين: بس وقت التلوين وبالجولة الحالية، والنسبة تنحسب بالكشف', function () {
    var x = mk(2, { rounds: 1 });
    var lg = Game.logoById(x.g.G.logos[0]);
    assert.equal(x.g.paint('p0', 1, 0, lg.regions[0].c), false);   // مو وقته
    toStage(x, 'paint');
    assert.equal(x.g.paint('p0', 2, 0, '#000000'), false);          // جولة غلط
    assert.equal(x.g.paint('p0', 1, 99, '#000000'), false);         // منطقة غلط
    assert.equal(x.g.paint('p0', 1, 0, 'blue'), false);             // لون غلط
    lg.regions.forEach(function (r, i) { assert.equal(x.g.paint('p0', 1, i, r.c), true); });
    skip(x);
    assert.equal(x.g.G.stage.k, 'reveal');
    assert.equal(x.g.view('p0').me.last.score, 100);
    assert.equal(x.g.view('p1').me.last.score, 0);
    skip(x);
    assert.deepEqual(x.g.G.result.winners, ['p0']);
});

test('«خلصت»: لما كل المتصلين يخلصون التلوين ينتهي بدري، وبعدها ما يقدر يغيّر', function () {
    var online = { p0: true, p1: true, p2: false };
    var x = mk(3, {}, { isOnline: function (id) { return online[id]; } });
    toStage(x, 'paint');
    x.g.paint('p0', 1, 0, '#123456');
    assert.ok(x.g.markDone('p0', 1));
    assert.equal(x.g.paint('p0', 1, 0, '#654321'), false);
    assert.equal(x.g.G.stage.k, 'paint');
    x.g.markDone('p1', 1);
    assert.equal(x.g.G.stage.k, 'reveal');
});

test('المذيع يختصر المرحلة مرة وحدة بنفس seq', function () {
    var x = mk(1, { ref: 'memory' });
    var seq = x.g.G.stage.seq;
    assert.ok(x.g.endStage(seq));
    assert.equal(x.g.endStage(seq), false);
    assert.equal(x.g.G.stage.k, 'memo');
});

test('التعادل: الفايزين كلهم، ولو كل النسب صفر ما فيه فايز', function () {
    var x = mk(2, { rounds: 1 });
    toStage(x, 'final');
    assert.deepEqual(x.g.G.result.winners, []);
    var y = mk(2, { rounds: 1 });
    toStage(y, 'paint');
    y.g.paint('p0', 1, 0, '#808080'); y.g.paint('p1', 1, 0, '#808080');
    toStage(y, 'final');
    assert.deepEqual(y.g.G.result.winners.sort(), ['p0', 'p1']);
});

test('الإعدادات: الجولات من 1 لين 10، والشكل رمادي أو حدود', function () {
    assert.equal(Settings.validate({ rounds: 0 }).rounds, 1);
    assert.equal(Settings.validate({ rounds: 15 }).rounds, 10);
    assert.equal(Settings.validate({}).rounds, 5);
    assert.equal(Settings.validate({ hint: 'outline' }).hint, 'outline');
    assert.equal(Settings.validate({ hint: 'x' }).hint, 'gray');
});

// ---------------------------------------------------------------- الغرف
function hub(clk) {
    var n = 1800;
    return Rooms.createHub({ now: clk.fn, allocate: function (taken) { while (taken(String(n))) n++; return String(n); },
        accountOf: function (t) { return t === 'good' ? { tiktok: 'tkuser', name: 'حساب', look: { girl: 1, hair: 2 }, avatar: 'data:image/png;base64,AAA', winCard: { cardKey: 'rais-blue' }, frame: { imageFilename: 'frame-x.png' }, entrance: { templateKey: 'royal' } } : null; } });
}
function cli(h) { var c = { box: [] }; c.c = h.open(function (m) { c.box.push(m); }); c.last = function (t) { for (var i = c.box.length - 1; i >= 0; i--) if (c.box[i].t === t) return c.box[i]; return null; }; return c; }

test('الغرف: إنشاء برقم، دخول باسم بس، حساب اختياري، ورقم غلط', function () {
    var clk = clockAt(), h = hub(clk);
    var host = cli(h); h.message(host.c, { t: 'host', settings: { rounds: 3 } });
    var code = host.last('welcome').code;
    assert.equal(code, '1800'); assert.ok(h.hasRoom('1800')); assert.equal(h.hasRoom('1801'), false);
    var a = cli(h); h.message(a.c, { t: 'join', code: '9999', name: 'سارة' });
    assert.equal(a.last('err').err, 'noroom');
    h.message(a.c, { t: 'join', code: code, name: '' });
    assert.equal(a.last('err').err, 'name');
    h.message(a.c, { t: 'join', code: code, name: 'سارة' });
    assert.ok(a.last('welcome').id);
    var b = cli(h); h.message(b.c, { t: 'join', code: code, name: 'سارة', auth: 'good' });
    var room = host.last('room').room;
    assert.equal(room.players.length, 2);
    assert.equal(room.players[1].name, 'حساب');   // الحساب الموثّق: اسم تيك توك بدل المكتوب
    assert.equal(room.players[1].tiktok, 'tkuser');
    assert.equal(room.players[0].tiktok, null);
    assert.deepEqual(room.players[1].cl, { girl: 1, hair: 2 });   // شكل شخصية البروفايل يوصل للمذيع
    assert.equal(room.players[0].cl, null);                        // بدون حساب: شكل ثابت من الاسم بالشاشة
    assert.equal(room.players[1].av, 'data:image/png;base64,AAA');   // صورة الحساب للمذيع
    assert.deepEqual(room.players[1].wc, { cardKey: 'rais-blue' });  // بطاقة الفوز المملوكة لشاشة الفوز
    assert.equal(room.players[0].wc, null);
    assert.deepEqual(room.players[1].frame, { imageFilename: 'frame-x.png' });   // الإطار المفعّل للوبي الدخول
    assert.deepEqual(room.players[1].entrance, { templateKey: 'royal' });        // الدخولية المفعّلة
    assert.equal(room.players[0].frame, null); assert.equal(room.players[0].entrance, null);
    var c3 = cli(h); h.message(c3.c, { t: 'join', code: code, name: 'ريم' });
    assert.equal('av' in host.last('room').room.players[1], false);   // الصورة وصلت قبل: ما تنرسل مرة ثانية لنفس الشاشة
    var host2 = cli(h); h.message(host2.c, { t: 'host', code: code, token: host.last('welcome').token });
    assert.equal(host2.last('room').room.players[1].av, 'data:image/png;base64,AAA');   // شاشة جديدة (ريفرش) تاخذها
    assert.deepEqual(b.last('room').room.players, []);                // الجوالات ما توصلها القائمة (خفيفة مع الغرف الكبيرة)
    assert.equal(b.last('room').room.count, 3);
});

test('الغرف: بدء المباراة، الرجوع بعد الانقطاع، والتلوين يوصل للعبة', function () {
    var clk = clockAt(), h = hub(clk);
    var host = cli(h); h.message(host.c, { t: 'host', settings: { rounds: 1, ref: 'memory' } });
    var code = host.last('welcome').code;
    var a = cli(h); h.message(a.c, { t: 'join', code: code, name: 'علي' });
    var me = a.last('welcome');
    h.message(a.c, { t: 'start' });                       // اللاعب ما يقدر يبدأ
    assert.equal(h.rooms[code].game, null);
    h.message(host.c, { t: 'start' });
    var G = h.rooms[code].game.G;
    assert.equal(G.stage.k, 'count');
    clk.t = G.stage.ends; h.tick(); clk.t = G.stage.ends; h.tick();
    assert.equal(G.stage.k, 'paint');
    h.close(a.c);
    var a2 = cli(h); h.message(a2.c, { t: 'resume', code: code, id: me.id, key: me.key });
    assert.equal(a2.last('welcome').id, me.id);
    h.message(a2.c, { t: 'paint', round: 1, r: 0, c: '#abcdef' });
    assert.equal(G.paint[me.id][0], '#abcdef');
    h.message(a2.c, { t: 'done', round: 1 });
    assert.equal(G.stage.k, 'reveal');
    h.message(host.c, { t: 'next', seq: G.stage.seq });
    assert.equal(G.stage.k, 'final');
    h.message(host.c, { t: 'again' });
    assert.equal(h.rooms[code].game, null);
    h.message(host.c, { t: 'close' });
    assert.equal(h.hasRoom(code), false);
    assert.equal(a2.last('closed').reason, 'host');
});

test('الغرف: المذيع يرجع بالتوكن لنفس الغرفة، والطرد', function () {
    var clk = clockAt(), h = hub(clk);
    var host = cli(h); h.message(host.c, { t: 'host' });
    var w = host.last('welcome');
    var a = cli(h); h.message(a.c, { t: 'join', code: w.code, name: 'نورة' });
    h.close(host.c);
    var host2 = cli(h); h.message(host2.c, { t: 'host', code: w.code, token: w.token });
    assert.equal(host2.last('welcome').code, w.code);
    h.message(host2.c, { t: 'kick', id: a.last('welcome').id });
    assert.ok(a.last('kicked'));
    assert.equal(host2.last('room').room.players.length, 0);
});

test('الشعار ظاهر فوق: ما فيه وقت حفظ، والألوان توصل وقت التلوين للاعب بس', function () {
    var x = mk(1, { ref: 'show' });
    assert.equal(x.g.G.stage.k, 'count');
    skip(x); assert.equal(x.g.G.stage.k, 'paint');
    var v = x.g.view('p0');
    assert.ok(v.logo.colors && v.logo.colors.length === v.logo.n);
    assert.equal(x.g.view('host').logo.colors, undefined);
    assert.equal(mk(1, {}).g.G.ref, 'show');   // الافتراضي: الشعار ظاهر وقت التلوين
});

test('الصعوبة: نفس اللون ياخذ نسبة أعلى بالسهل وأقل بالصعب', function () {
    assert.deepEqual(Settings.validate({}).level, 'normal');
    assert.equal(Settings.validate({ level: 'x' }).level, 'normal');
    var lvl = {};
    function shift(hex) { return '#' + Color.parseHex(hex).map(function (v) { v = v > 127 ? v - 28 : v + 28; return ('0' + v.toString(16)).slice(-2); }).join(''); }
    ['easy', 'normal', 'hard'].forEach(function (L) {
        var x = mk(1, { rounds: 1, level: L, ref: 'show' }, { logos: ['mcdonalds'] });
        var lg = Game.logoById(x.g.G.logos[0]);
        toStage(x, 'paint');
        lg.regions.forEach(function (r, i) { x.g.paint('p0', 1, i, shift(r.c)); });
        skip(x); lvl[L] = x.g.G.players[0].total;
    });
    assert.ok(lvl.easy > lvl.normal && lvl.normal > lvl.hard, JSON.stringify(lvl));
    assert.equal(Color.colorScore('#DA291C', '#DA291C', Color.LEVELS.hard), 100);
});

test('بعد «خلصت» يقدر يرجع يعدّل ما دام وقت التلوين باقي', function () {
    var x = mk(2, { rounds: 1 });
    toStage(x, 'paint');
    assert.equal(x.g.unmarkDone('p0', 1), false);                  // ما ضغط خلصت
    assert.ok(x.g.markDone('p0', 1));
    assert.equal(x.g.paint('p0', 1, 0, '#112233'), false);         // مقفول
    assert.ok(x.g.unmarkDone('p0', 1));
    assert.ok(x.g.paint('p0', 1, 0, '#112233'));
    assert.ok(x.g.markDone('p0', 1)); assert.ok(x.g.markDone('p1', 1));
    assert.equal(x.g.G.stage.k, 'reveal');                          // الكل خلص
    assert.equal(x.g.unmarkDone('p0', 1), false);
});

test('نهاية الوقت: كل لاعب ينحسب بآخر ألوانه ضغط «خلصت» أو لا، واللون المتأخر شوي ينقبل', function () {
    var x = mk(2, { rounds: 2, ref: 'show' }); toStage(x, 'paint');
    var g = x.g, c = Game.logoById(g.G.logos[0]).regions[0].c;
    assert.ok(g.paint('p0', 1, 0, c)); assert.ok(g.markDone('p0', 1));
    assert.ok(g.paint('p1', 1, 0, '#808080'));   // ما ضغط «خلصت»
    skip(x); assert.equal(g.G.stage.k, 'reveal');
    assert.ok(g.G.last.p1.score >= 0 && g.G.players[1].total === g.G.last.p1.score);
    var before = g.G.last.p1.score;
    x.clk.t += Game.LATE_MS - 100;
    assert.ok(g.paint('p1', 1, 0, c));   // آخر سحبة كانت بالطريق
    assert.ok(g.G.last.p1.score > before);
    assert.equal(g.G.players[1].total, g.G.last.p1.score);   // ما ينحسب مرتين
    x.clk.t += 200;
    assert.equal(g.paint('p1', 1, 0, '#000000'), false);     // بعد المهلة ما ينقبل
});

test('الغرف: سجل الصور يتحفظ للمذيع (حسابه أو جهازه) ويتحمّل بغرفته الجاية', function () {
    var clk = clockAt(), n = 1800, db = {};
    var store = { get: function (o) { return (db[o] || []).slice(); }, set: function (o, ids) { db[o] = ids.slice(); } };
    function mkHub() {
        return Rooms.createHub({ now: clk.fn, allocate: function (taken) { while (taken(String(n))) n++; return String(n); }, seen: store,
            ownerOf: function (auth, dev) { return auth === 'good' ? 'u:7' : dev ? 'd:' + dev : null; } });
    }
    function play(h, hostMsg, rounds) {
        var host = cli(h); h.message(host.c, Object.assign({ t: 'host', settings: { rounds: rounds } }, hostMsg));
        var code = host.last('welcome').code;
        var a = cli(h); h.message(a.c, { t: 'join', code: code, name: 'علي' });
        h.message(host.c, { t: 'start' });
        var G = h.rooms[code].game.G;
        for (var i = 0; i < 40 && !G.result; i++) { if (G.stage.ends) { clk.t = G.stage.ends; h.tick(); } else h.message(host.c, { t: 'next', seq: G.stage.seq }); }
        h.message(host.c, { t: 'close' });
        return G.logos;
    }
    var first = play(mkHub(), { auth: 'good' }, 3);
    assert.deepEqual(db['u:7'], first);                          // انحفظت بحسابه
    var second = play(mkHub(), { auth: 'good' }, 3);              // «بعد يومين»: خادم/غرفة جديدة
    second.forEach(function (id) { assert.ok(first.indexOf(id) < 0); });
    assert.equal(db['u:7'].length, 6);
    play(mkHub(), { dev: 'abc' }, 2);                             // بدون حساب: سجل الجهاز
    assert.equal(db['d:abc'].length, 2);
    // مذيع قفل بنص المباراة: الصور اللي ما بدت جولتها ما تنحسب
    var h = mkHub(), host = cli(h); h.message(host.c, { t: 'host', settings: { rounds: 5 }, dev: 'zzz' });
    var code = host.last('welcome').code, a = cli(h); h.message(a.c, { t: 'join', code: code, name: 'علي' });
    h.message(host.c, { t: 'start' });
    assert.deepEqual(db['d:zzz'], [h.rooms[code].game.G.logos[0]]);
});

test('الغرف الكبيرة: تلوين الباقين ما يوصل للجوالات، والجوال ياخذ قائمة اللاعبين بالنهاية بس', function () {
    var clk = clockAt(), h = hub(clk);
    var host = cli(h); h.message(host.c, { t: 'host', settings: { rounds: 1, maxPlayers: 100 } });
    var code = host.last('welcome').code, ps = [];
    for (var i = 0; i < 30; i++) { var c = cli(h); h.message(c.c, { t: 'join', code: code, name: 'p' + i }); ps.push(c); }
    h.message(host.c, { t: 'start' });
    var G = h.rooms[code].game.G;
    while (G.stage.k !== 'paint') { clk.t = G.stage.ends; h.tick(); }
    clk.t += 300; h.tick();
    var before = ps[0].box.length;
    for (var s = 1; s < ps.length; s++) { h.message(ps[s].c, { t: 'paint', round: 1, r: 0, c: '#123456' }); clk.t += 300; h.tick(); }
    assert.equal(ps[0].box.length, before);                       // ما وصله شي من تلوين الباقين
    assert.ok(host.box.length > 5);                               // وشاشة البث تتحدّث
    h.message(ps[0].c, { t: 'paint', round: 1, r: 0, c: '#654321' }); clk.t += 300; h.tick();
    assert.equal(ps[0].last('state').G.me.paint[0], '#654321');   // تلوينه هو يوصله
    assert.deepEqual(ps[0].last('state').G.players, []);
    assert.equal(ps[0].last('state').G.count, 30);
    while (G.stage.k !== 'reveal') { clk.t = G.stage.ends; h.tick(); }
    clk.t += 300; h.tick();
    var rv = ps[5].last('state').G;
    assert.equal(rv.board.length, 30);                            // بعد التلوين: نتيجة الكل توصل لكل جوال
    assert.ok(rv.board.every(function (p, i) { return !i || rv.board[i - 1].last >= p.last; }));
    assert.equal('paint' in rv.board[0], false);                  // بدون تلوين الباقين
    while (!G.result) { if (G.stage.ends) { clk.t = G.stage.ends; h.tick(); } else h.message(host.c, { t: 'next', seq: G.stage.seq }); }
    clk.t += 300; h.tick();
    var fin = ps[29].last('state').G;
    assert.equal(fin.stage.k, 'final');
    assert.ok(fin.players.length <= 11 && fin.players.some(function (p) { return p.id === ps[29].last('welcome').id; }));
    assert.equal(fin.result.ranking.length, 10);
    assert.equal(fin.board, undefined);
});

test('وقت التلوين: يوصل لين 10 دقايق', function () {
    var S = require('./cm-settings');
    assert.equal(S.validate({ paintSec: 600 }).paintSec, 600);
    assert.equal(S.validate({ paintSec: 900 }).paintSec, 600);
    assert.equal(S.validate({ paintSec: 123 }).paintSec, 125);
    assert.equal(S.validate({ paintSec: 2 }).paintSec, 10);
});

test('النهاية: الجوال برا أول 10 ياخذ مركزه (والمتعادلين بنفس المركز)', function () {
    var x = mk(14, { rounds: 1 });
    toStage(x, 'final');
    x.g.G.players.forEach(function (p, i) { p.total = 100 - i * 5; });
    x.g.G.players[13].total = x.g.G.players[12].total;   // تعادل بالمركز 13
    assert.equal(x.g.view('p13').me.pos, 13);
    assert.equal(x.g.view('p12').me.pos, 13);
    assert.equal(x.g.view('p0').me.pos, 1);
    assert.equal(x.g.view('p13').result.ranking.indexOf('p13'), -1);
});

test('الطرد وسط المباراة يطلّع اللاعب من الترتيب والفوز، والطالع بنفسه يبقى بمجموعه', function () {
    var x = mk(3, { rounds: 1, ref: 'show' });
    toStage(x, 'paint');
    var regs = Game.logoById(x.g.G.logos[0]).regions;
    regs.forEach(function (r, i) { x.g.paint('p2', 1, i, r.c); });
    assert.equal(x.g.removePlayer('p2'), true);
    assert.equal(x.g.paint('p2', 1, 0, regs[0].c), false);
    assert.ok(!x.g.G.players.some(function (p) { return p.id === 'p2'; }));
    toStage(x, 'final');
    assert.equal(x.g.G.result.ranking.indexOf('p2'), -1);
    assert.equal(x.g.G.result.winners.indexOf('p2'), -1);
    assert.equal(x.g.removePlayer('p0'), false, 'بعد النهاية ما تتغير النتيجة');
});

test('الحساب الموثّق: يدخل باسم تيك توك بدون كتابة، ولو دخل بنفس الحساب من متصفح ثاني يرجع لمكانه ونقاطه', function () {
    var clk = clockAt(), h = hub(clk);
    var host = cli(h); h.message(host.c, { t: 'host', settings: { maxPlayers: 2, rounds: 2 } });
    var code = host.last('welcome').code;
    var a = cli(h); h.message(a.c, { t: 'join', code: code, auth: 'good' });
    var wa = a.last('welcome');
    assert.equal(wa.name, 'حساب', 'بدون اسم: ياخذ اسم الحساب');
    var b = cli(h); h.message(b.c, { t: 'join', code: code, name: 'نورة' });
    var room = h.rooms[code];
    h.message(host.c, { t: 'start' });
    room.game.G.players[0].total = 42;
    // نفس الحساب من متصفح ثاني (الغرفة ممتلئة 2 من 2، ويكتب اسم ثاني)
    var a2 = cli(h); h.message(a2.c, { t: 'join', code: code, name: 'اسم ثاني', auth: 'good' });
    var w2 = a2.last('welcome');
    assert.ok(w2, 'يرجع حتى لو الغرفة ممتلئة');
    assert.equal(w2.id, wa.id); assert.equal(w2.key, wa.key); assert.equal(w2.name, 'حساب');
    assert.equal(room.players.length, 2);
    assert.equal(room.game.G.players.length, 2);
    assert.equal(room.game.G.players.filter(function (p) { return p.id === wa.id; })[0].total, 42);
    // المتصفح القديم انفك عن اللاعب
    assert.equal(a.c.id, null);
    // اللي بدون حساب بنفس الاسم ما ياخذ مكان أحد
    var c3 = cli(h); h.message(c3.c, { t: 'join', code: code, name: 'حساب' });
    assert.equal(c3.last('err').err, 'roomfull');
});

test('الإعدادات الافتراضية: الشعار ظاهر، التلوين دقيقتين، والحفظ 30 ثانية ويطلع بس مع «من الذاكرة»', function () {
    var S = require('./cm-settings');
    assert.equal(S.DEFAULTS.ref, 'show'); assert.equal(S.DEFAULTS.paintSec, 120); assert.equal(S.DEFAULTS.memoSec, 30);
    var ref = S.SCHEMA[1].f.map(function (f) { return f.k; });
    assert.deepEqual(ref, ['ref', 'memoSec', 'hint', 'gfx'], 'وقت الحفظ تحت خيار الشعار مباشرة');
    assert.equal(S.SCHEMA[1].f[0].o[0].v, 'show', 'ظاهر وقت التلوين أول خيار');
    assert.deepEqual(S.SCHEMA[1].f[1].show, { k: 'ref', v: 'memory' });
    [].concat.apply([], S.SCHEMA.map(function (g) { return g.f; })).forEach(function (f) { if (f.t === 'pick') f.o.forEach(function (o) { assert.ok(o.d, f.k + ':' + o.v + ' له وصف'); }); });
    assert.equal(S.validate({ memoSec: 45 }).memoSec, 45); assert.equal(S.validate({ memoSec: 90 }).memoSec, 60);
    assert.equal(S.DEFAULTS.gfx, 'auto'); assert.deepEqual(S.SCHEMA[1].f[3].o.map(function (o) { return o.v; }), ['auto', 'min', 'low', 'mid', 'high'], 'خيارات الرسوم الخمسة');
});
