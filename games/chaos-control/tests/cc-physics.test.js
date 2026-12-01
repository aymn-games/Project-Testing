// اختبارات الخريطة والفيزياء — node --test games/chaos-control/tests
'use strict';
var test = require('node:test');
var assert = require('node:assert');
var PH = require('../cc-physics.js');
var AD = require('../cc-adapters.js');

function run(sim, sec, input, buffs) {
    var all = [];
    for (var i = 0; i < Math.round(sec * 60); i++) all = all.concat(sim.step(1 / 60, input ? (typeof input === 'function' ? input(sim) : input) : {}, buffs));
    return all;
}

test('الخريطة: خمس مناطق، نقاط حفظ، وخط نهاية', function () {
    var m = PH.buildMap('normal');
    assert.strictEqual(m.zones.length, 5);
    assert.strictEqual(m.checkpoints.length, 5);
    assert.ok(m.finishZ >= 250 && m.finishZ <= 350, 'طول المسار 250–350 وحدة');
    assert.ok(m.width >= 18 && m.width <= 24);
    // كل منطقة فيها عقبات متحركة أو قابلة للتصادم
    [1, 2, 3, 4, 5].forEach(function (z) {
        var moving = m.colliders.filter(function (c) { return c.zone === z && (c.motion || c.toggle); }).length
            + m.hazards.filter(function (h) { return h.zone === z; }).length + m.fans.filter(function (f) { return f.zone === z; }).length;
        assert.ok(moving > 0, 'المنطقة ' + z + ' فيها عقبات متحركة');
    });
    // نقطة حفظ واقفة فوق أرض
    var sim = PH.createSim();
    m.checkpoints.forEach(function (cp) { assert.ok(sim.groundTop(cp.x, cp.z) != null, 'checkpoint ' + cp.idx + ' فوق أرض'); });
});

test('كل قفزة على المسار الأساسي ممكنة بسرعة الجري والقفز الحقيقية', function () {
    var P = PH.P, m = PH.buildMap('normal');
    var apex = P.JUMP_V * P.JUMP_V / (2 * P.GRAVITY);
    var air = 2 * P.JUMP_V / P.GRAVITY;
    var maxGap = P.RUN * air * 0.85; // هامش أمان 15%
    var route = m.colliders.filter(function (c) { return c.route != null; }).sort(function (a, b) { return a.route - b.route; });
    for (var i = 1; i < route.length; i++) {
        var a = route[i - 1], b = route[i];
        var gap = b.z0 - a.z1, rise = b.y1 - a.y1;
        assert.ok(gap <= maxGap, a.id + ' → ' + b.id + ' فجوة ' + gap.toFixed(2) + 'م > ' + maxGap.toFixed(2));
        assert.ok(rise <= apex - 0.4, a.id + ' → ' + b.id + ' ارتفاع ' + rise);
    }
    assert.ok(apex > 2 && apex < 2.6, 'ارتفاع القفزة ≈ 2.25م (' + apex.toFixed(2) + ')');
});

test('القفز: ارتفاع ومدة ثابتين تقريباً', function () {
    var sim = PH.createSim();
    run(sim, 0.2, {});
    var maxY = 0, input = { jumpPressed: true, jump: true };
    for (var i = 0; i < 90; i++) { sim.step(1 / 60, input); maxY = Math.max(maxY, sim.player.y); }
    assert.ok(maxY > 2.0 && maxY < 2.4, 'apex ' + maxY);
    assert.ok(sim.player.onGround, 'رجع للأرض');
});

test('البوت يعبر منطقة الإحماء ويوصل أول نقطة حفظ', function () {
    var sim = PH.createSim();
    var ev = run(sim, 25, function (s) {
        var p = s.player, inp = { forward: true, sprint: false, jump: false, jumpPressed: false };
        var aheadGround = s.groundTop(p.x, p.z + 1.4);
        var wall = s.map.colliders.some(function (c) { var b = s.bounds(c); return c.solid && p.z + 1.6 > b.z0 && p.z < b.z0 && p.x > b.x0 - 0.4 && p.x < b.x1 + 0.4 && b.y1 > p.y + 0.45 && b.y0 < p.y + 1.7; });
        if (p.onGround && (aheadGround == null || wall || (aheadGround - p.y) > 0.45)) { inp.jumpPressed = true; inp.jump = true; }
        if (!p.onGround) inp.jump = true; // ماسك المسافة طول القفزة (مثل اللاعب الحقيقي)
        return inp;
    });
    var cps = ev.filter(function (e) { return e.type === 'checkpoint'; });
    assert.ok(cps.length >= 1 && cps[0].idx === 1, 'وصل CHECKPOINT 1 (z=' + sim.player.z.toFixed(1) + ')');
});

test('السقوط من الحافة → fell ثم Respawn بآخر نقطة حفظ خلال 2–3 ثواني', function () {
    var sim = PH.createSim();
    var ev = run(sim, 3, { left: true });
    var fell = ev.filter(function (e) { return e.type === 'fell'; });
    assert.strictEqual(fell.length, 1);
    assert.ok(sim.player.respawning);
    ev = run(sim, 3, {});
    assert.ok(ev.some(function (e) { return e.type === 'respawned'; }));
    assert.strictEqual(sim.player.z, 0);
});

test('الجليد ينزلق لكن ما يستمر بلا نهاية', function () {
    var sim = PH.createSim();
    sim.player.z = 60; sim.player.y = 0;
    run(sim, 1.2, { forward: true });
    var z0 = sim.player.z;
    run(sim, 2.5, {});
    var slide = sim.player.z - z0;
    assert.ok(slide > 1, 'فيه انزلاق (' + slide.toFixed(2) + ')');
    assert.ok(slide < 8, 'الانزلاق محدود');
    assert.ok(sim.player.speed < 0.5, 'وقف بالنهاية');
});

test('السير الناقل يدفع للخلف', function () {
    var sim = PH.createSim();
    sim.player.x = -5; sim.player.z = 126; sim.player.y = 0;
    run(sim, 1, {});
    assert.ok(sim.player.z < 124, 'z=' + sim.player.z);
});

test('ضربة العقبة اقتراح فقط: بدون موافقة المحرك ما فيه صعق، والصعق بسقف 1.5ث', function () {
    var sim = PH.createSim({ maxStunSec: 1.5 });
    sim.player.z = 44; sim.player.x = 0;
    var cmd = { id: 7, effect: 'meteor', stack: 1, strength: 25, durationSec: 2 };
    sim.spawn(cmd);
    var ev = run(sim, 2.5, {});
    var hit = ev.filter(function (e) { return e.type === 'hit'; })[0];
    assert.ok(hit, 'النيزك ضرب اللاعب الواقف بمنطقة التحذير');
    assert.strictEqual(hit.commandId, 7);
    assert.strictEqual(hit.amount, 25);
    assert.ok(sim.player.stunUntil <= sim.rt, 'ما فيه صعق قبل موافقة المحرك');
    sim.applyHit(Object.assign({}, hit, { stun: 9 }), { blocked: false, protectedHit: false, applied: 25 });
    assert.ok(sim.player.stunUntil - sim.rt <= 1.5 + 1e-9);
});

test('النيزك قابل للتفادي: التحذير ثانيتين يكفي للهرب', function () {
    var sim = PH.createSim();
    sim.player.z = 44;
    sim.spawn({ id: 1, effect: 'meteor', stack: 1, strength: 25, durationSec: 2 });
    var ev = run(sim, 2.6, { left: true });
    assert.strictEqual(ev.filter(function (e) { return e.type === 'hit'; }).length, 0);
});

test('المؤثرات تنضاف وتختفي بعد مدتها (حاجز، جسر، جليد)', function () {
    var sim = PH.createSim();
    var n0 = sim.map.colliders.length;
    sim.spawn({ id: 1, effect: 'obstacle', stack: 3, strength: 1, durationSec: 2 });
    sim.spawn({ id: 2, effect: 'bridge', stack: 1, strength: 1, durationSec: 2 });
    sim.spawn({ id: 3, effect: 'ice', stack: 1, strength: 1, durationSec: 2 });
    assert.strictEqual(sim.map.colliders.length, n0 + 4);
    assert.strictEqual(sim.fx.icePatches.length, 1);
    run(sim, 2.5, {});
    assert.strictEqual(sim.map.colliders.length, n0);
    assert.strictEqual(sim.fx.icePatches.length, 0);
});

test('المكبس ينزل على اللاعب = اقتراح ضربة ويطلعه من تحته', function () {
    var sim = PH.createSim();
    sim.player.x = -7; sim.player.z = 138.5;
    var ev = run(sim, 4, {});
    var hit = ev.filter(function (e) { return e.type === 'hit' && e.cause === 'crusher'; });
    assert.ok(hit.length >= 1);
    assert.ok(sim.player.z < 136 || sim.player.z > 141, 'اللاعب طلع من تحت المكبس');
});

test('زر E يفتح الأبواب', function () {
    var sim = PH.createSim();
    sim.player.x = 8; sim.player.z = 103;
    run(sim, 0.1, {});
    assert.ok(sim.player.nearButton);
    sim.interact();
    run(sim, 0.2, {});
    var doors = sim.map.colliders.filter(function (c) { return c.tag === 'door'; });
    doors.forEach(function (d) { assert.ok(d.oy >= 4.2, 'الباب مفتوح'); });
});

test('MockTikTokAdapter: هدايا تجريبية بمعرّفات demo وإعادة الإرسال للاختبار', function () {
    var m = AD.createMockAdapter({ random: function () { return 0.1; } });
    var got = [];
    m.onGift(function (p) { got.push(p); });
    m.emitGift({ giftId: 'demo-3', repeatCount: 4 });
    assert.strictEqual(got[0].giftId, 'demo-3');
    assert.strictEqual(got[0].repeatCount, 4);
    assert.ok(got[0].eventId);
    assert.strictEqual(m.replayLast(1), 1);
    assert.strictEqual(got[1].eventId, got[0].eventId, 'نفس الحدث بالضبط (المحرك يرفضه كمكرر)');
    assert.strictEqual(m.getStatus(), AD.STATUS.DEMO);
});

test('AgpTikTokAdapter: يحوّل حالات موصّل المنصة لحالات الوثيقة', function () {
    var handlers = {};
    var fake = {
        events: { on: function (n, f) { handlers[n] = f; return function () {}; } },
        streamConnector: { status: 'disconnected', connect: function () { this.status = 'connecting'; }, disconnect: function () {}, getStatus: function () { return this.status; } }
    };
    var a = AD.createAgpTikTokAdapter(fake);
    var seen = [];
    a.onStatus(function (s) { seen.push(s); });
    a.connect({ username: 'someone' });
    handlers['stream:statusChanged']({ platform: 'tiktok', status: 'connected' });
    handlers['stream:statusChanged']({ platform: 'tiktok', status: 'connecting' });
    handlers['stream:statusChanged']({ platform: 'tiktok', status: 'connected' });
    assert.deepStrictEqual(seen, ['CONNECTING', 'LIVE CONNECTED', 'RECONNECTING', 'LIVE CONNECTED']);
    assert.strictEqual(a.capabilities().shares, 'unverified', 'المشاركة غير مؤكدة لين يوصل أول حدث حقيقي');
    var shares = 0; a.onShare(function () { shares++; });
    handlers['stream:shareReceived']({ id: 'x' });
    assert.strictEqual(shares, 1);
    assert.strictEqual(a.capabilities().shares, 'supported');
    return a.connect({}).then(function () { assert.fail('بدون يوزر لازم يرفض'); }, function (e) { assert.ok(e); });
});
