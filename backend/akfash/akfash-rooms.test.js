'use strict';

// «أكفش»: الغرف — رقم من نطاق اللعبة، الدخول بالاسم، هوية اللاعب من الاتصال، والمضيف.
var test = require('node:test');
var assert = require('node:assert/strict');
var Rooms = require('./akfash-rooms');
var CodeRanges = require('../rooms/room-code-ranges');

function setup() {
    var clk = { t: 500000 };
    var hub = Rooms.createHub({
        now: function () { return clk.t; },
        allocate: function (isTaken) { return CodeRanges.allocate('akfash', isTaken); },
        accountOf: function (tok) { return tok === 'good' ? { uid: '7', name: 'حساب', tiktok: 'tk_user' } : null; }
    });
    function conn() { var c = { inbox: [] }; c.cl = hub.open(function (m) { c.inbox.push(m); }); c.say = function (m) { clk.t += 50; hub.message(c.cl, m); }; c.last = function (t) { for (var i = c.inbox.length - 1; i >= 0; i--) if (!t || c.inbox[i].t === t) return c.inbox[i]; return null; }; return c; }
    return { hub: hub, clk: clk, conn: conn };
}
function hostRoom(x, settings) {
    var h = x.conn(); h.say({ t: 'host', settings: settings || {} });
    var w = h.last('welcome'); return { h: h, code: w.code, token: w.token };
}
function joinAs(x, code, name, auth) { var p = x.conn(); p.say({ t: 'join', code: code, name: name, auth: auth }); return p; }
function play(x, room) {
    var g = room.game;
    for (var i = 0; i < 5 && g.G.stage.k !== 'play'; i++) { x.clk.t = Math.max(x.clk.t, g.G.stage.ends); x.hub.tick(); }
    assert.equal(g.G.stage.k, 'play');
    return g;
}

test('رقم الغرفة من نطاق أكفش (1800–1899)، والبحث يلقاها', function () {
    assert.deepEqual([CodeRanges.RANGES.akfash.from, CodeRanges.RANGES.akfash.to], [1800, 1899]);
    var x = setup(), r = hostRoom(x);
    assert.match(r.code, /^18\d\d$/);
    assert.equal(x.hub.hasRoom(r.code), true);
    assert.equal(x.hub.hasRoom('1899x'), false);
    var w = r.h.last('welcome'); assert.equal(w.symbols.length, 57);
    assert.ok(!('nameAr' in w.symbols[0]), 'الأسماء ما تنرسل مع الجدول');
});

test('الدخول بالاسم بس بدون حساب، ورقم غلط يطلع «الغرفة غير موجودة»', function () {
    var x = setup(), r = hostRoom(x);
    var p = joinAs(x, r.code, 'سارة');
    var w = p.last('welcome'); assert.equal(w.role, 'player'); assert.ok(w.id && w.key);
    var bad = joinAs(x, '1234', 'علي'); assert.equal(bad.last('err').err, 'الغرفة غير موجودة');
    var noName = joinAs(x, r.code, '  '); assert.equal(noName.last('err').step, 'name');
    var peek = x.conn(); peek.say({ t: 'peek', code: r.code }); assert.equal(peek.last('peek').ok, true);
});

test('الحساب اختياري: لو موثّق يوصل يوزر تيك توك، ونفس الحساب من جهاز ثاني يكمل بنفس اللاعب', function () {
    var x = setup(), r = hostRoom(x);
    var a = joinAs(x, r.code, 'أحمد', 'good');
    var room = x.hub.rooms[r.code];
    assert.equal(room.players[0].tiktok, 'tk_user');
    var b = joinAs(x, r.code, 'أحمد', 'good');
    assert.equal(room.players.length, 1);
    assert.equal(a.last().t, 'gone');
    assert.equal(b.last('welcome').id, a.last('welcome').id);
});

test('أسماء مكررة تتميز برقم', function () {
    var x = setup(), r = hostRoom(x);
    joinAs(x, r.code, 'نورة'); var b = joinAs(x, r.code, 'نورة');
    assert.equal(b.last('welcome').name, 'نورة 2');
});

test('هوية اللاعب من الاتصال: رقم لاعب مزوّر بالرسالة ما يأثر', function () {
    var x = setup(), r = hostRoom(x, { penaltySec: 0 });
    var a = joinAs(x, r.code, 'أ'), b = joinAs(x, r.code, 'ب');
    r.h.say({ t: 'start' });
    var room = x.hub.rooms[r.code], g = play(x, room);
    var aId = a.last('welcome').id, bId = b.last('welcome').id;
    var R = g._debug.R();
    // b يحاول يجاوب بإجابة a وباسمه
    b.say({ t: 'answer', id: aId, pid: aId, roundId: R.id, symbolId: R.answers[aId] });
    var res = b.last('ans');
    assert.equal(g.G.players.find(function (p) { return p.id === aId; }).score, 0);
    if (res.correct) assert.equal(R.answers[bId], R.answers[aId]);   // صح بس لو صدفة نفس الرمز
});

test('المضيف فقط يبدأ ويطرد ويغيّر الإعدادات، واللاعب ما يقدر', function () {
    var x = setup(), r = hostRoom(x);
    var a = joinAs(x, r.code, 'أ'); joinAs(x, r.code, 'ب');
    a.say({ t: 'start' }); assert.equal(x.hub.rooms[r.code].started, false);
    a.say({ t: 'settings', settings: { rounds: 50 } }); assert.equal(x.hub.rooms[r.code].settings.rounds, 15);
    r.h.say({ t: 'settings', settings: { rounds: 7, mode: 'timed' } });
    assert.equal(x.hub.rooms[r.code].settings.rounds, 7);
    r.h.say({ t: 'kick', id: a.last('welcome').id });
    assert.equal(a.last().t, 'kicked'); assert.equal(x.hub.rooms[r.code].players.length, 1);
    r.h.say({ t: 'start' }); assert.equal(r.h.last('err').err, 'تحتاج 2 لاعبين على الأقل');
});

test('الانقطاع والرجوع: resume يرجع نفس اللاعب ونفس الكرت', function () {
    var x = setup(), r = hostRoom(x);
    var a = joinAs(x, r.code, 'أ'); joinAs(x, r.code, 'ب');
    r.h.say({ t: 'start' });
    var room = x.hub.rooms[r.code]; play(x, room);
    var w = a.last('welcome'), cardBefore = a.last('state').G.me.card;
    x.hub.close(a.cl);
    var a2 = x.conn(); a2.say({ t: 'resume', code: r.code, id: w.id, key: w.key });
    assert.equal(a2.last('welcome').id, w.id);
    assert.deepEqual(a2.last('state').G.me.card, cardBefore);
    var bad = x.conn(); bad.say({ t: 'resume', code: r.code, id: w.id, key: 'nope' }); assert.equal(bad.last().t, 'gone');
});

test('تغيير المضيف: الرجوع بالتوكن من جهاز ثاني ياخذ التحكم، والقديم يطلع', function () {
    var x = setup(), r = hostRoom(x);
    var h2 = x.conn(); h2.say({ t: 'host', code: r.code, token: r.token });
    assert.equal(h2.last('welcome').code, r.code);
    assert.equal(r.h.last().t, 'gone');
    var fake = x.conn(); fake.say({ t: 'host', code: r.code, token: 'wrong' });
    assert.notEqual(fake.last('welcome').code, r.code, 'توكن غلط ينشئ غرفة ثانية');
});

test('المباراة تكمل بمؤقتات الخادم حتى لو المضيف انقطع، والغرفة تنقفل بعد مهلة طويلة', function () {
    var x = setup(), r = hostRoom(x, { rounds: 3, roundSec: 5 });
    var a = joinAs(x, r.code, 'أ'); joinAs(x, r.code, 'ب');
    r.h.say({ t: 'start' });
    x.hub.close(r.h.cl);
    var room = x.hub.rooms[r.code];
    for (var i = 0; i < 40 && room.game.G.stage.k !== 'over'; i++) { x.clk.t += 2000; x.hub.tick(); }
    assert.equal(room.game.G.stage.k, 'over');
    assert.equal(a.last('state').G.stage.k, 'over');
    x.clk.t += Rooms.HOST_GRACE_MS + 1000; x.hub.tick();
    assert.equal(x.hub.hasRoom(r.code), false);
    assert.equal(a.last().t, 'closed');
});

test('حد الرسائل لكل اتصال يرمي الزايد', function () {
    var x = setup(), r = hostRoom(x), p = x.conn();
    for (var i = 0; i < Rooms.MSG_PER_SEC + 10; i++) x.hub.message(p.cl, { t: 'ping', k: i });
    assert.equal(p.inbox.filter(function (m) { return m.t === 'pong'; }).length, Rooms.MSG_PER_SEC);
    assert.ok(r.code);
});

test('الدخول وقت المباراة: ينتظر ثم ياخذ كرت', function () {
    var x = setup(), r = hostRoom(x);
    joinAs(x, r.code, 'أ'); joinAs(x, r.code, 'ب');
    r.h.say({ t: 'start' });
    var room = x.hub.rooms[r.code]; play(x, room);
    var c = joinAs(x, r.code, 'ج');
    assert.equal(c.last('state').G.me.waiting, true);
    x.clk.t = room.game.G.stage.ends; x.hub.tick(); x.clk.t = room.game.G.stage.ends; x.hub.tick();
    assert.equal(c.last('state').G.me.card.length, 8);
});

test('زر «دخول غرفة»: البحث برقم الغرفة يرجع akfash، والرقم الغلط ما يرجعها', async function () {
    var Server = require('./akfash-server'), Lookup = require('../rooms/room-lookup-service');
    var c = { inbox: [] }, cl = Server._hub.open(function (m) { c.inbox.push(m); });
    Server._hub.message(cl, { t: 'host' });
    var code = c.inbox.filter(function (m) { return m.t === 'welcome'; })[0].code;
    assert.deepEqual(await Lookup.lookup(code), ['akfash']);
    var free = String(code === '1899' ? 1898 : 1899);
    assert.ok((await Lookup.lookup(free)).indexOf('akfash') < 0);
    Server._hub.message(cl, { t: 'close' });
    assert.equal(Server.hasRoom(code), false);
});
