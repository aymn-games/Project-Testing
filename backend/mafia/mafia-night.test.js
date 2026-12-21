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
