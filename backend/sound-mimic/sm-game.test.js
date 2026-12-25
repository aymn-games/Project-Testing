'use strict';

// «قلّدها»: التقييم، مراحل الجولة، التسجيلات وخصوصيتها، والغرف.
var test = require('node:test');
var assert = require('node:assert/strict');
var Score = require('./sm-score');
var Game = require('./sm-game');
var Settings = require('./sm-settings');
var Rooms = require('./sm-rooms');
var FEAT = require('./sm-features.json');
var SR = Score.SR;

// صوت صناعي: نغمة تتحرك (f بالثانية ← هرتز) بنبضات
function synth(sec, f, amp) { var n = Math.round(sec * SR), o = new Float32Array(n), ph = 0; for (var i = 0; i < n; i++) { var t = i / SR, h = f(t); ph += h / SR; var env = Math.max(0, Math.sin(Math.PI * (t * 2.5 % 1))); o[i] = (amp || 0.4) * env * (Math.sin(6.283 * ph) + 0.4 * Math.sin(12.566 * ph) + 0.2 * Math.sin(18.85 * ph)); } return o; }
function pcm(f) { var b = Buffer.alloc(f.length * 2); for (var i = 0; i < f.length; i++) b.writeInt16LE(Math.round(Math.max(-1, Math.min(1, f[i])) * 32767), i * 2); return b; }
var UP = synth(1.6, function (t) { return 200 + 180 * t; }), DOWN = synth(1.6, function (t) { return 700 - 260 * t; }), QUIET = new Float32Array(SR);

function mk(n, over, opts) {
    var clk = { t: 1000 }, ros = []; for (var i = 0; i < n; i++) ros.push({ id: 'p' + i, name: 'لاعب ' + i });
    return { clk: clk, g: Game.createGame(ros, Settings.validate(over || {}), Object.assign({ now: function () { return clk.t; } }, opts || {})) };
}
function skip(x) { if (!x.g.G.stage.ends) return x.g.endStage(); x.clk.t = x.g.G.stage.ends; x.g.tick(x.clk.t); }
function toStage(x, k) { for (var i = 0; i < 60 && x.g.G.stage.k !== k; i++) skip(x); assert.equal(x.g.G.stage.k, k); }

test('التقييم: نفس الصوت عالي، صوت ثاني أقل بكثير، والسكوت مرفوض', function () {
    var a = Score.extract(UP), b = Score.extract(DOWN);
    assert.ok(Score.compare(a, a, 'normal').score >= 95);
    assert.ok(Score.compare(a, b, 'normal').score < 60);
    assert.equal(Score.extract(QUIET), null);
    // علو المايك ما يأثر
    assert.ok(Score.compare(a, Score.extract(UP.map(function (v) { return v * 0.15; })), 'normal').score >= 90);
    var e = Score.compare(a, b, 'easy').score, h = Score.compare(a, b, 'hard').score; assert.ok(e >= h);
});

test('التطابق مو عشوائي: نفس التسجيل نفس النسبة، والأصل يغلب أي صوت ثاني، و«آآآ» ثابتة ما تنفع', function () {
    var x = mk(3, { cat: 'effects', rounds: 1 }); toStage(x, 'record');
    ['p0', 'p1', 'p2'].forEach(function (p) { assert.equal(x.g.addTake(p, 1, pcm(UP)), true); });
    var T = x.g.G.takes; assert.deepEqual(T.p0.res, T.p1.res); assert.deepEqual(T.p0.res, T.p2.res);
    Game.LIB.forEach(function (s, i) {
        var ref = FEAT[s.id], self = Score.compare(ref, ref, 'normal', !!s.text).score; assert.ok(self >= 95, s.id + ' ' + self);
        for (var k = 1; k < 6; k++) { var o = Game.LIB[(i + k * 13) % Game.LIB.length], w = Score.compare(ref, FEAT[o.id], 'normal', !!s.text).score; if (o.id !== s.id) assert.ok(w <= self - 10, s.id + '<' + o.id + ' ' + w); }
    });
    var hum = Score.extract(Float32Array.from({ length: SR * 2 }, function (_, i) { var v = 0; for (var h = 1; h < 9; h++) v += Math.sin(2 * Math.PI * 150 * h * i / SR) * 0.1 / h; return v; }));
    var m = Game.LIB.map(function (s) { return Score.compare(FEAT[s.id], hum, 'normal', !!s.text).score; }).sort(function (p, q) { return p - q; });
    assert.ok(m[m.length >> 1] < 30 && m[m.length - 1] < 80, 'hum ' + m[m.length >> 1] + '/' + m[m.length - 1]);
});

test('الإعدادات: حقول الشاشة (games/sound-mimic/sm-settings.js) نفس مخطط الخادم', function () {
    require('../../games/sound-mimic/sm-settings.js'); var UI = globalThis.SMSettings, n = 0;
    Settings.SCHEMA.forEach(function (g) { g.f.forEach(function (f) {
        var u = UI.FIELDS.filter(function (x) { return x.key === f.k; })[0]; n++; assert.ok(u, f.k); assert.equal(u.default, f.d);
        if (f.t === 'pick') { assert.deepEqual(u.options, f.o.map(function (o) { return [o.v, o.n]; })); f.o.forEach(function (o) { assert.equal(u.descs[o.v], o.d); }); }
        else assert.deepEqual([u.min, u.max, u.step], [f.min, f.max, f.step]);
    }); });
    assert.equal(UI.FIELDS.length, n + 1);   // + جودة الرسومات (للمتصفح بس)
});

test('المكتبة: كل صوت له ملف وبصمة وطول، وأصوات المباراة ما تتكرر', function () {
    var fs = require('node:fs'), path = require('node:path');
    Game.LIB.forEach(function (s) {
        assert.ok(FEAT[s.id], s.id); assert.ok(s.dur > 0.2 && s.dur <= 8, s.id); assert.equal(s.env.length, 48);
        assert.ok(fs.existsSync(path.join(__dirname, '../../games/sound-mimic/sounds', s.id + '.mp3')), s.id);
    });
    ['mix', 'clips', 'reactions', 'quotes', 'animals', 'effects', 'phrases'].forEach(function (c) { var p = Game.pickSounds(10, c); assert.equal(p.length, 10); assert.equal(new Set(p).size, 10); });
    var seen = Game.pickSounds(10, 'phrases'), nxt = Game.pickSounds(6, 'phrases', seen); nxt.forEach(function (id) { assert.ok(seen.indexOf(id) < 0); });
});

test('الأصوات المرفوعة: تنرفع وتدخل المباراة وتكمل لو انحذفت بنصها', function () {
    var fs = require('node:fs'), os = require('node:os'), path = require('node:path'), dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sm-'));
    var bank = require('./sm-bank').createBank(new (require('better-sqlite3'))(':memory:'), dir);
    assert.equal(bank.add(1, { name: ' ', cat: 'clips' }, pcm(UP)).error, 'name');
    assert.equal(bank.add(1, { name: 'x', cat: 'zzz' }, pcm(UP)).error, 'cat');
    assert.equal(bank.add(1, { name: 'x', cat: 'clips' }, pcm(QUIET)).error, 'silent');
    assert.equal(bank.add(1, { name: 'x', cat: 'clips' }, Buffer.alloc(24000 * 2 * 9)).error, 'too_long');
    var s = bank.add(1, { name: 'مقطع <b>', cat: 'clips', emoji: '🎬' }, pcm(UP)).sound;
    assert.match(s.id, /^u_/); assert.equal(s.name, 'مقطع b'); assert.equal(s.env.length, 48); assert.equal(fs.readFileSync(bank.fileOf(s.id)).toString('ascii', 0, 4), 'RIFF');
    assert.equal(bank.fileOf('../x'), null);
    assert.equal(bank.setImage(s.id, Buffer.from('<svg>'.repeat(40))), false); assert.equal(bank.setImage('u_x', Buffer.alloc(200, 255)), false);
    var jpg = Buffer.alloc(200); jpg[0] = 0xff; jpg[1] = 0xd8; jpg[2] = 0xff; assert.equal(bank.setImage(s.id, jpg), true); assert.ok(bank.list()[0].img); assert.ok(bank.fileOf(s.id, '.jpg'));
    assert.ok(Game.pickSounds(3, 'mix', [], bank.list()).indexOf(s.id) >= 0, 'المقاطع من أول الخليط');
    var t = 0, g = Game.createGame([{ id: 'a', name: 'a' }], require('./sm-settings').validate({ rounds: 1, cat: 'clips' }), { now: function () { return t; }, bank: bank });
    assert.equal(g.view('host').sound.id, s.id); assert.ok(g.view('host').sound.img); assert.equal(bank.remove(s.id), true); assert.equal(bank.remove(s.id), false); assert.equal(bank.list().length, 0);
    g.endStage(); g.endStage(); g.endStage(); assert.equal(g.addTake('a', 1, pcm(UP)), true); assert.ok(g.G.takes.a.res.score >= 90);
    fs.rmSync(dir, { recursive: true });
});

test('الجولة: يسمعون ← الكل يسجّل سوا ← كل واحد دوره ← الترتيب', function () {
    var x = mk(3, { rounds: 1 }), g = x.g, G = g.G;
    assert.equal(g.addTake('p0', 1, pcm(UP)), 'late');
    toStage(x, 'listen'); toStage(x, 'record');
    assert.equal(g.addTake('p0', 1, pcm(UP)), true); assert.equal(g.addTake('p1', 1, pcm(DOWN)), true);
    assert.equal(g.addTake('p2', 1, pcm(QUIET)), 'silent'); assert.equal(g.addTake('p2', 2, pcm(UP)), 'late');
    assert.equal(g.markDone('p2', 1), false);
    // ما تنعرف أي نتيجة وقت التسجيل
    assert.ok(g.view('p0').players.every(function (p) { return p.res === null; }));
    skip(x); assert.equal(G.stage.k, 'turn', 'ما فيه أحد يرسل: ما ننتظر');
    var first = G.stage.pid; assert.equal(G.stage.of, 2); assert.ok(G.stage.playAt < G.stage.revealAt && G.stage.revealAt < G.stage.ends);
    skip(x); assert.equal(G.stage.k, 'turn'); assert.notEqual(G.stage.pid, first);
    skip(x); assert.equal(G.stage.k, 'board'); assert.deepEqual(G.takes, {}, 'التسجيلات انحذفت');
    var v = g.view('host'), p2 = v.players[2]; assert.equal(p2.total, 0); assert.equal(p2.res, null); assert.equal(v.players[0].total, v.players[0].res.score);
    skip(x); assert.equal(G.stage.k, 'final'); assert.equal(G.result.winners.length >= 1, true); assert.ok(G.result.winners.indexOf('p2') < 0);
});

test('الكل أرسلوا: الدور يبدأ على طول، واللي يسجّل بآخر لحظة ننتظره', function () {
    var x = mk(2, { rounds: 1 }), g = x.g; toStage(x, 'record');
    g.addTake('p0', 1, pcm(UP)); g.addTake('p1', 1, pcm(UP)); g.markDone('p0', 1); assert.equal(g.G.stage.k, 'record'); g.markDone('p1', 1); assert.equal(g.G.stage.k, 'turn');
    x = mk(2, { rounds: 1 }); g = x.g; toStage(x, 'record'); g.addTake('p0', 1, pcm(UP)); g.setStatus('p1', 1, 'rec');
    skip(x); assert.equal(g.G.stage.k, 'collect'); assert.equal(g.addTake('p1', 1, pcm(DOWN)), true); assert.equal(g.G.stage.k, 'turn'); assert.equal(g.G.stage.of, 2);
    x = mk(2, { rounds: 1 }); g = x.g; toStage(x, 'record'); g.setStatus('p1', 1, 'rec'); skip(x); skip(x); assert.equal(g.G.stage.k, 'board', 'ما وصل شي: ما تعلّق');
});

test('حدود: تسجيل طويل، كثرة المحاولات، وطرد اللي على المسرح', function () {
    var x = mk(3, { rounds: 1 }), g = x.g; toStage(x, 'record');
    assert.equal(g.addTake('p0', 1, Buffer.alloc(SR * 2 * 12)), 'long');
    for (var i = 0; i < 14; i++) assert.equal(g.addTake('p0', 1, pcm(UP)), true);
    assert.equal(g.addTake('p0', 1, pcm(UP)), 'tries');
    g.addTake('p1', 1, pcm(UP)); g.addTake('p2', 1, pcm(UP)); toStage(x, 'turn');
    var on = g.G.stage.pid; g.removePlayer(on); assert.equal(g.G.stage.k, 'turn'); assert.notEqual(g.G.stage.pid, on);
    toStage(x, 'board'); assert.equal(g.G.players.length, 2);
    x = mk(2); toStage(x, 'final'); assert.deepEqual(x.g.G.result.winners, [], 'ما أحد سجّل: ما فيه فائز');
});

test('الإعدادات: 7 لاعبين حد أقصى', function () {
    assert.equal(Settings.validate({ maxPlayers: 50 }).maxPlayers, 7); assert.equal(Settings.validate({}).maxPlayers, 7);
    assert.equal(Settings.validate({ cat: 'x', rounds: 99 }).cat, 'mix');
});

function cli(h) { var c = { box: [] }; c.c = h.open(function (m) { c.box.push(m); }); c.last = function (t) { for (var i = c.box.length - 1; i >= 0; i--) if (c.box[i].t === t) return c.box[i]; return null; }; return c; }
test('الغرفة: رقم من النطاق، 7 لاعبين، والتسجيل يوصل للمذيع بس', function () {
    var clk = { t: 1e6 }, h = Rooms.createHub({ now: function () { return clk.t; }, allocate: function (taken) { return taken('1900') ? '1901' : '1900'; }, accountOf: function () { return null; } }), host = cli(h);
    h.message(host.c, { t: 'host', settings: { rounds: 1 } }); var code = host.last('welcome').code; assert.match(code, /^19\d\d$/); assert.ok(h.hasRoom(code)); assert.equal(h.hasRoom('1999'), false);
    var ps = []; for (var i = 0; i < 8; i++) { ps[i] = cli(h); h.message(ps[i].c, { t: 'join', code: code, name: 'ل' + i }); }
    assert.ok(ps[6].last('welcome')); assert.equal(ps[7].last('welcome'), null); assert.ok(ps[7].last('err'));
    h.message(host.c, { t: 'start' });
    function go(k) { for (var i = 0; i < 400 && host.last('state').G.stage.k !== k; i++) { clk.t += 250; h.tick(); } assert.equal(host.last('state').G.stage.k, k); }
    // المباراة تنتظر «ابدأ» من المذيع بس، مهما طال الوقت
    for (i = 0; i < 400; i++) { clk.t += 250; h.tick(); }
    var in0 = host.last('state').G.stage; assert.equal(in0.k, 'intro'); h.message(ps[0].c, { t: 'next', seq: in0.seq }); assert.equal(host.last('state').G.stage.k, 'intro');
    h.message(host.c, { t: 'next', seq: in0.seq }); assert.equal(host.last('state').G.stage.k, 'count');
    go('record');
    var b = pcm(UP), n = Math.ceil(b.length / 18000);
    for (i = 0; i < n; i++) h.message(ps[0].c, { t: 'clip', round: 1, u: 'aa', i: i, n: n, d: b.subarray(i * 18000, (i + 1) * 18000).toString('base64') });
    assert.equal(ps[0].last('clipok').ok, true);
    h.message(ps[1].c, { t: 'clip', round: 1, u: 'bb', i: 0, n: 1, d: 'AAAA' }); assert.notEqual(ps[1].last('clipok').ok, true);
    go('turn');
    var tk = host.last('take'); assert.ok(tk); assert.ok(Buffer.from(tk.d, 'base64').equals(b)); assert.ok(ps.every(function (p) { return !p.last('take'); }));
    assert.equal(JSON.stringify(ps[1].last('state')).indexOf(tk.d.slice(0, 60)), -1);
});
