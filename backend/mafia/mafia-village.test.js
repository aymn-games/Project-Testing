'use strict';

// المافيا — نظام القرية (mafia-village.js): الأدوار والليل والتصويت والفوز.
var test = require('node:test');
var assert = require('node:assert/strict');
var Settings = require('./mafia-settings');
var Village = require('./mafia-village');

function roster(n) { var a = []; for (var i = 0; i < n; i++) a.push({ id: 'p' + i, name: 'لاعب ' + i, look: {} }); return a; }
function setup(n, roles, extra) {
    var s = { system: 'village' }; Object.keys(roles).forEach(function (k) { s['v_' + k] = roles[k]; });
    Object.assign(s, extra || {});
    var S = Settings.validate(s);
    var g = Village.createGame(roster(n), S, {});
    return { g: g, G: g.G, S: S };
}
function byRole(G, r) { return G.players.filter(function (p) { return p.role === r; }); }
function next(g) { g.endStage(); }
function toNight(g) { while (g.G.phase !== 'night') next(g); }

test('الإعدادات: نظام القرية يتحقق ويحسب أقل عدد', function () {
    var s = Settings.validate({ system: 'village', v_mafia: 3, v_forger: 1, v_mayor: 4, killMode: 'x' });
    assert.equal(s.system, 'village');
    assert.equal(s.v_mayor, 1);           // العمدة واحد بالكثير
    assert.equal(s.killMode, 'each');   // الافتراضي: كل مافيا يقتل لاعبًا
    assert.equal(Settings.minPlayers(s), 9);   // فريق المافيا 4 ← لازم 9 على الأقل
    assert.equal(Settings.validate({}).system, undefined);   // النظام الحالي ما تغيّر
});

test('توزيع الأدوار بالأعداد المختارة والباقي مواطنين', function () {
    var t = setup(12, { mafia: 2, doctor: 1, detective: 1, mayor: 1, bodyguard: 1, sniper: 1, forger: 1, jester: 1 });
    var c = {}; t.G.players.forEach(function (p) { c[p.role] = (c[p.role] || 0) + 1; });
    assert.deepEqual(c, { mafia: 2, doctor: 1, detective: 1, mayor: 1, bodyguard: 1, sniper: 1, forger: 1, jester: 1, citizen: 3 });
    assert.equal(byRole(t.G, 'forger')[0].team, 'mafia');
    assert.equal(byRole(t.G, 'jester')[0].team, 'neutral');
});

test('الحارس يقتل المافيا المهاجم والمحروس ينجو', function () {
    var t = setup(8, { mafia: 2, doctor: 0, detective: 0, bodyguard: 1 }, { killMode: 'agree' }), g = t.g, G = t.G;
    toNight(g);
    var maf = byRole(G, 'mafia'), bg = byRole(G, 'bodyguard')[0], victim = G.players.find(function (p) { return p.role === 'citizen'; });
    maf.forEach(function (m) { g.act(m.id, 'pick', victim.id); });
    g.act(bg.id, 'pick', victim.id);
    next(g);
    assert.equal(G.phase, 'dawn');
    assert.equal(victim.alive, true);
    var dead = maf.filter(function (m) { return !m.alive; });
    assert.equal(dead.length, 1);
    assert.equal(dead[0].cause, 'guard');
    assert.equal(dead[0].causeRef, victim.id);
    assert.ok(G.morning.items.some(function (i) { return i.id === victim.id && i.kind === 'saved-guard'; }));
    assert.equal(bg.alive, true);
});

test('كل مافيا يقتل لاعب، والطبيب ينقذ واحد', function () {
    var t = setup(10, { mafia: 2, doctor: 1, detective: 0 }, { killMode: 'each' }), g = t.g, G = t.G;
    toNight(g);
    var maf = byRole(G, 'mafia'), doc = byRole(G, 'doctor')[0], cits = byRole(G, 'citizen');
    g.act(maf[0].id, 'pick', cits[0].id); g.act(maf[1].id, 'pick', cits[1].id);
    g.act(doc.id, 'pick', cits[1].id);
    next(g);
    assert.equal(cits[0].alive, false); assert.equal(cits[0].cause, 'mafia');
    assert.equal(cits[1].alive, true);
    assert.ok(G.morning.items.some(function (i) { return i.id === cits[1].id && i.kind === 'saved-doctor'; }));
    // الطبيب ما يكرر نفس الشخص الليلة الجاية
    while (G.phase !== 'night') next(g);
    var v = g.view(doc.id);
    assert.ok(v.me.allowed.indexOf(cits[1].id) < 0);
});

test('القنّاص رصاصة وحدة، والمزوّر يقلب نتيجة المحقق', function () {
    var t = setup(10, { mafia: 1, doctor: 0, detective: 1, sniper: 1, forger: 1 }), g = t.g, G = t.G;
    toNight(g);
    var sn = byRole(G, 'sniper')[0], det = byRole(G, 'detective')[0], fg = byRole(G, 'forger')[0], maf = byRole(G, 'mafia')[0];
    var cit = byRole(G, 'citizen');
    g.act(sn.id, 'pick', cit[0].id);
    g.act(det.id, 'pick', cit[1].id); g.act(fg.id, 'pick', cit[1].id);
    next(g);
    assert.equal(cit[0].cause, 'sniper');
    assert.equal(sn.bullets, 0);
    assert.equal(det.inspections[0].res, 'mafia');   // بريء بس مزوّر
    while (G.phase !== 'night') next(g);
    assert.equal(g.view(sn.id).me.actor, false);   // خلصت الرصاصة
    g.act(det.id, 'pick', fg.id);
    next(g);
    assert.equal(det.inspections[1].res, 'innocent');   // المزوّر يطلع بريء
    assert.ok(maf);
});

test('العمدة صوته بصوتين، والتعادل ما يطلّع أحد', function () {
    var t = setup(6, { mafia: 1, doctor: 0, detective: 0, mayor: 1 }, { talkSec: 0 }), g = t.g, G = t.G;
    toNight(g); next(g);   // ليلة بدون اختيار
    next(g);               // الصبح ← التصويت (بدون نقاش)
    assert.equal(G.phase, 'vote');
    var mayor = byRole(G, 'mayor')[0], others = G.players.filter(function (p) { return p !== mayor; });
    g.act(mayor.id, 'vote', others[0].id);
    g.act(others[1].id, 'vote', others[2].id);
    g.act(others[2].id, 'vote', others[1].id);
    g.act(others[1].id, 'vote', others[0].id);   // الصوت ما يتغيّر
    assert.equal(g.view('host').tally[others[0].id], 2);
    next(g);
    assert.equal(G.verdict.id, others[0].id);
    assert.equal(G.verdict.votes, 2);
});

test('المهرّج يفوز لو طردوه واللعبة تكمل، والقرية تفوز لما تطلع المافيا كلها', function () {
    var t = setup(7, { mafia: 1, doctor: 0, detective: 0, jester: 1 }, { talkSec: 0 }), g = t.g, G = t.G;
    var jester = byRole(G, 'jester')[0], maf = byRole(G, 'mafia')[0];
    toNight(g); next(g); next(g);
    G.players.forEach(function (p) { if (p !== jester) g.act(p.id, 'vote', jester.id); });
    next(g);
    assert.equal(G.verdict.jester, true);
    assert.deepEqual(G.jesterWins, [jester.id]);
    next(g);
    assert.equal(G.phase, 'night');
    next(g); next(g);
    G.players.forEach(function (p) { if (p.alive && p !== maf) g.act(p.id, 'vote', maf.id); });
    next(g); next(g);
    assert.equal(G.phase, 'over');
    assert.equal(G.winner, 'town');
});

test('المذيع ما يشوف أدوار الأحياء (إلا العمدة)، والمافيا يعرفون بعض', function () {
    var t = setup(9, { mafia: 2, doctor: 1, detective: 0, mayor: 1, forger: 1 }), g = t.g, G = t.G;
    var hv = g.view('host');
    hv.players.forEach(function (p) {
        var real = G.players.find(function (q) { return q.id === p.id; });
        assert.equal(p.role, real.role === 'mayor' ? 'mayor' : null);
    });
    var m = byRole(G, 'mafia')[0], mv = g.view(m.id);
    var known = mv.players.filter(function (p) { return p.team === 'mafia'; }).length;
    assert.equal(known, 3);   // مافيا 2 + المزوّر
});

test('الحفظ والترجيع يكمل نفس المباراة', function () {
    var t = setup(8, { mafia: 2, doctor: 1, detective: 1 }), g = t.g;
    toNight(g);
    var saved = JSON.parse(JSON.stringify(g.serialize()));
    var g2 = Village.createGame(null, null, {}, saved);
    assert.equal(g2.G.phase, 'night');
    assert.equal(g2.G.players.length, 8);
    var m = byRole(g2.G, 'mafia')[0], c = byRole(g2.G, 'citizen')[0];
    g2.act(m.id, 'pick', c.id);
    assert.equal(g2.G.night.picks[m.id], c.id);
});

test('«تخطّى» بالتصويت: لو أخذ نفس أصوات الأعلى أو أكثر ما أحد يطلع', function () {
    var t = setup(6, { mafia: 1, doctor: 0, detective: 0 }, { talkSec: 0 }), g = t.g, G = t.G;
    toNight(g); next(g); next(g);
    var ps = G.players;
    g.act(ps[0].id, 'vote', ps[1].id); g.act(ps[2].id, 'vote', ps[1].id);
    g.act(ps[3].id, 'vote', 'skip'); g.act(ps[4].id, 'vote', 'skip');
    g.act(ps[3].id, 'vote', ps[1].id);   // ما يتغيّر
    assert.equal(g.view('host').skipVotes, 2);
    next(g);
    assert.equal(G.verdict.skip, true);
    assert.equal(G.verdict.id, null);
    assert.equal(ps[1].alive, true);
});

test('مشاهد الصبح: كل حدث بمشهد لحاله، وبدون هوية المفحوص أو المحمي', function () {
    var K = function (G) { return G.morning.shots.map(function (x) { return x.k; }); };
    var sum = function (G) { return G.morning.shots.reduce(function (n, x) { return n + x.play; }, 0); };
    // كل مافيا يقتل: هدفين، والطبيب أنقذ الثاني ← هجوم، هجوم، إنقاذ (بعد هجومه مباشرة)
    var t = setup(10, { mafia: 2, doctor: 1, detective: 0 }, { killMode: 'each' }), g = t.g, G = t.G;
    toNight(g);
    var maf = byRole(G, 'mafia'), doc = byRole(G, 'doctor')[0], cits = byRole(G, 'citizen');
    g.act(maf[0].id, 'pick', cits[0].id); g.act(maf[1].id, 'pick', cits[1].id); g.act(doc.id, 'pick', cits[1].id);
    var before = Date.now(); next(g);
    assert.deepEqual(K(G), ['attack', 'attack', 'save']);
    assert.equal(G.morning.shots[0].target, cits[0].id); assert.equal(G.morning.shots[0].saved, false);
    assert.equal(G.morning.shots[1].target, cits[1].id); assert.equal(G.morning.shots[1].saved, true);
    assert.equal(G.morning.shots[2].target, cits[1].id);
    assert.equal(G.morning.shotMs, sum(G));
    assert.equal(G.morning.shots[0].play, Village.SHOT_BASE.attack - 1000);   // كل مشهد أقصر بثانية
    assert.ok(G.endsAt - before >= G.morning.shotMs);   // سطور الصبح بعد المشاهد
    // محققين اثنين وطبيبين حموا ناس ما انهاجموا: تحقيق لكل محقق وعيادة لكل طبيب، بدون أي id للمفحوص أو المحمي
    var d = setup(12, { mafia: 2, doctor: 2, detective: 2 }, { killMode: 'agree' });
    toNight(d.g);
    var dm = byRole(d.G, 'mafia'), dets = byRole(d.G, 'detective'), docs = byRole(d.G, 'doctor'), dc = byRole(d.G, 'citizen');
    dm.forEach(function (m) { d.g.act(m.id, 'pick', dc[0].id); });
    d.g.act(dets[0].id, 'pick', dm[0].id); d.g.act(dets[1].id, 'pick', dc[1].id);
    d.g.act(docs[0].id, 'pick', dc[2].id); d.g.act(docs[1].id, 'pick', dc[3].id);
    next(d.g);
    assert.deepEqual(K(d.G), ['inspect', 'inspect', 'attack', 'heal', 'heal']);
    assert.deepEqual(d.G.morning.shots.slice(0, 2).map(function (x) { return x.res; }), ['mafia', 'innocent']);
    var json = JSON.stringify(d.G.morning.shots.filter(function (x) { return x.k === 'inspect'; }));
    [dm[0].id, dc[1].id].forEach(function (id) { assert.equal(json.indexOf('"' + id + '"'), -1); });   // المفحوص ما ينكشف
    assert.deepEqual(d.G.morning.shots.filter(function (x) { return x.k === 'heal'; }).map(function (x) { return x.protect; }), [dc[2].id, dc[3].id]);   // اسم المحمي يطلع بالبث
    assert.equal(G.morning.shots[1].by, 'doctor');   // الهدف الثاني أنقذه الطبيب
    // ليلة ما صار فيها شي: بدون مشاهد
    var q = setup(8, { mafia: 1, doctor: 0, detective: 0 });
    toNight(q.g); next(q.g);
    assert.deepEqual(q.G.morning.shots, []); assert.equal(q.G.morning.shotMs, 0);
});

test('إعدادات النسخة المعروفة: عدد المافيا، والمشاهد معطّلة، و«أنا أضغط التالي»', function () {
    // كل إعداد مرة وحدة بالمخطط (تكرار maxPlayers كان يرجّع الافتراضي 200 بدل 40)
    var keys = []; Settings.VILLAGE_SCHEMA.forEach(function (g) { g.f.forEach(function (f) { keys.push(f.k); }); });
    assert.equal(new Set(keys).size, keys.length);
    assert.equal(Settings.validate({ system: 'village' }).maxPlayers, 40);
    var s = Settings.validate({ system: 'village', mafiaCount: '3', sceneNext: 'manual', cinema: 'off', maxPlayers: 42 });
    assert.equal(s.mafiaCount, 3); assert.equal(s.sceneNext, 'manual'); assert.equal(s.cinema, 'off'); assert.equal(s.maxPlayers, 40);
    var d = Settings.validate({ system: 'village', mafiaCount: 'x', sceneNext: 1 });
    assert.equal(d.mafiaCount, 'auto'); assert.equal(d.sceneNext, 'auto'); assert.equal(d.cinema, 'on');
    function night(extra) {
        var t = setup(8, { mafia: 1, doctor: 0, detective: 0 }, extra); toNight(t.g);
        var m = byRole(t.G, 'mafia')[0], c = byRole(t.G, 'citizen')[0]; t.g.act(m.id, 'pick', c.id); next(t.g); return t;
    }
    // المشاهد معطّلة: الصبح بدون مشاهد
    var off = night({ cinema: 'off' });
    assert.deepEqual(off.G.morning.shots, []); assert.equal(off.G.morning.shotMs, 0);
    // «أنا أضغط»: الصبح بدون مؤقت، ويمشي بـnextShot لين آخر مشهد ثم يبدأ وقت سطور الصبح
    var man = night({ sceneNext: 'manual' });
    assert.equal(man.G.phase, 'dawn'); assert.equal(man.G.endsAt, 0); assert.equal(man.G.morning.cursor.i, 0);
    man.g.tick(Date.now() + 3600 * 1000); assert.equal(man.G.phase, 'dawn');   // ما يمشي لحاله
    man.g.nextShot();
    assert.equal(man.G.morning.cursor.i, 1); assert.ok(man.G.endsAt > 0);   // مشهد واحد بس (الهجوم) ← خلصت المشاهد
    man.g.tick(man.G.endsAt + 1); assert.notEqual(man.G.phase, 'dawn');
});

test('الشات السري: كل دور لحاله (الأطباء لحالهم، والمحققين لحالهم) والمافيا لحالهم', function () {
    var o = setup(12, { mafia: 2, doctor: 2, detective: 2 }), g = o.g, G = o.G;
    var dc = byRole(G, 'doctor'), dt = byRole(G, 'detective'), mf = byRole(G, 'mafia'), ct = byRole(G, 'citizen');
    g.act(dc[0].id, 'chat', 'doctor|نحمي مين؟');
    g.act(dt[0].id, 'chat', 'detective|أفحص ٣');
    g.act(ct[0].id, 'chat', 'doctor|أبي أدخل');      // مواطن: مرفوض
    g.act(dt[1].id, 'chat', 'doctor|أتجسس');         // محقق بشات الأطباء: مرفوض
    var texts = function (id) { return g.view(id).chat.filter(function (c) { return !c.sys; }).map(function (c) { return c.text; }); };
    assert.deepEqual(texts(dc[1].id), ['نحمي مين؟']);
    assert.deepEqual(texts(dt[1].id), ['أفحص ٣']);
    assert.deepEqual(texts(mf[0].id), []);
    assert.deepEqual(texts(ct[0].id), []);
    assert.deepEqual(texts('host'), []);
    assert.equal(g.view(dc[0].id).me.secret, 'doctor');
    assert.equal(g.view(ct[0].id).me.secret, null);
    // الأطباء يعرفون بعض
    var mates = g.view(dc[0].id).players.filter(function (p) { return p.mate; }).map(function (p) { return p.id; });
    assert.deepEqual(mates, [dc[1].id]);
    // آخر طبيب حي: بدون شات
    dc[1].alive = false;
    assert.equal(g.view(dc[0].id).me.secret, null);
});
