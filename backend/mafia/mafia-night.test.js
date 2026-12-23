'use strict';

// المافيا — نسخة ألعاب أيمن (mafia-game.js): الليل كله بنفس الوقت — المافيا والطبيب والمحقق يختارون مع بعض،
// ونتيجة المحقق توصل بعد قرار المافيا (مع الصبح)، والليلة وحدة بدل أدوار متتالية.
var test = require('node:test');
var assert = require('node:assert/strict');
var Settings = require('./mafia-settings');
var Game = require('./mafia-game');

function roster(n) { var a = []; for (var i = 0; i < n; i++) a.push({ id: 'p' + i, name: 'لاعب ' + i, look: {} }); return a; }
function toNight(g) { for (var k = 0; k < 5 && g.G.phase !== 'night'; k++) g.endStage(); }

test('نسخة ألعاب أيمن: الليل كله بنفس الوقت', function () {
    var S = Settings.validate({ mafia: 1, disguised: 0, doctors: 1, detectives: 1, cardsCount: 0 });   // بدون متخفي (أول فحص له يطلع «مواطن»)
    var g = Game.createGame(roster(8), S, {}), G = g.G;
    toNight(g);
    assert.equal(G.phase, 'night');
    assert.equal(G.turn, 'all');
    var maf = G.players.find(function (p) { return p.role === 'mafia'; });
    var doc = G.players.find(function (p) { return p.role === 'doctor'; });
    var det = G.players.find(function (p) { return p.role === 'detective'; });
    var cit = G.players.filter(function (p) { return p.role === 'citizen'; });
    // كل صاحب دور يشوف دوره هو بجواله، والمواطن يشوف «all»
    assert.equal(g.view(maf.id).turn, 'mafia'); assert.equal(g.view(doc.id).turn, 'doctor'); assert.equal(g.view(det.id).turn, 'detective');
    assert.equal(g.view(cit[0].id).turn, 'all');
    // الكل يختار مع بعض
    g.act(maf.id, 'kill', cit[0].id); g.act(doc.id, 'protect', cit[1].id); g.act(det.id, 'inspect', maf.id);
    assert.equal(G.night.ops[maf.id].target, cit[0].id); assert.equal(G.night.actions[doc.id], cit[1].id); assert.equal(G.night.actions[det.id], maf.id);
    g.act(maf.id, 'confirm'); g.act(doc.id, 'confirm'); g.act(det.id, 'confirm');
    // نتيجة المحقق ما توصل قبل نهاية الليل
    assert.equal(det.inspections.length, 0);
    g.endStage();   // نهاية الليل
    assert.equal(G.phase, 'dawn');
    assert.deepEqual(det.inspections.map(function (r) { return r.res; }), ['mafia']);
    assert.equal(cit[0].alive, false); assert.equal(cit[1].alive, true);
});

// وقت واحد لليل، إخفاء مشهد المافيا، ختم المحقق على البث، ولوحة التصويت قبل مشهد الطرد
test('نسخة ألعاب أيمن: مدة الليل وحدة (nightSec)، والإعدادات القديمة تتحول لها', function () {
    var S = Settings.validate({ nightSec: 55 });
    assert.equal(S.nightSec, 55);
    assert.equal(S.fullReveal, true);    // كشف الأدوار مشغّل افتراضياً
    assert.equal(S.hideAttack, false);
    assert.equal(Settings.validate({ mafiaSec: 30, doctorSec: 50, detectiveSec: 25 }).nightSec, 50);
    var g = Game.createGame(roster(8), Settings.validate({ nightSec: 55, cardsCount: 0 }), {});
    toNight(g);
    assert.equal(g.G.endsAt - g.G.phaseAt, 55000);
});

function playNight(S) {
    var g = Game.createGame(roster(8), S, {}), G = g.G;
    toNight(g);
    var maf = G.players.find(function (p) { return p.faction === 'mafia'; });
    var doc = G.players.find(function (p) { return p.role === 'doctor'; });
    var det = G.players.find(function (p) { return p.role === 'detective'; });
    var cit = G.players.filter(function (p) { return p.role === 'citizen'; });
    g.act(maf.id, 'kill', cit[0].id); g.act(doc.id, 'protect', cit[0].id); g.act(det.id, 'inspect', maf.id);
    g.endStage();
    return { g: g, G: G, cit: cit };
}

test('المحقق: لقطة التحقيق فيها النتيجة (ختم مافيا/بريء) بدون مين', function () {
    var r = playNight(Settings.validate({ mafia: 1, disguised: 0, doctors: 1, detectives: 1, cardsCount: 0 }));
    var ins = r.G.seq.filter(function (s) { return s.k === 'inspect'; });
    assert.equal(ins.length, 1);
    assert.equal(ins[0].res, 'mafia');
    assert.equal(ins[0].target, undefined);
});

test('إخفاء مشهد المافيا: بدون لقطات السوق، والإنقاذ يطلع بالعيادة', function () {
    var r = playNight(Settings.validate({ mafia: 1, disguised: 0, doctors: 1, detectives: 1, cardsCount: 0, hideAttack: true }));
    var ks = r.G.seq.map(function (s) { return s.k; });
    assert.ok(ks.indexOf('attack') < 0 && ks.indexOf('save') < 0, ks.join(','));
    var heal = r.G.seq.find(function (s) { return s.k === 'heal'; });
    assert.deepEqual(heal.protect, [r.cit[0].id]);
    var res = r.G.seq.find(function (s) { return s.k === 'result'; });
    assert.deepEqual(res.saveds, [r.cit[0].id]);
});

test('التصويت: لوحة النتيجة أول showMs وبعدها مشهد الطرد', function () {
    var g = Game.createGame(roster(8), Settings.validate({ mafia: 1, disguised: 0, doctors: 1, detectives: 1, cardsCount: 0 }), {}), G = g.G;
    toNight(g); g.endStage(); g.endStage();   // الليل ← الصبح ← النقاش
    g.endStage();                             // التصويت
    assert.equal(G.phase, 'vote');
    var alive = G.players.filter(function (p) { return p.alive; }), t = alive[0];
    alive.slice(1).forEach(function (p) { g.act(p.id, 'vote', t.id); });
    g.endStage();
    assert.equal(G.phase, 'verdict');
    assert.equal(G.verdict.id, t.id);
    assert.equal(G.verdict.showMs, Game.VOTE_SHOW_MS);
    assert.equal(G.endsAt - G.phaseAt, Game.VOTE_SHOW_MS + Game.EXILE_SCENE_MS);
});
