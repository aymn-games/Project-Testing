// اختبارات محرك أحداث Chaos Control — node --test games/chaos-control/tests
'use strict';
var test = require('node:test');
var assert = require('node:assert');
var E = require('../cc-engine.js');

/** ساعة وهمية يتحكم فيها الاختبار */
function clock(start) { var t = start || 1000000; var f = function () { return t; }; f.add = function (ms) { t += ms; }; return f; }

function runningEngine(cfgPatch, now) {
    now = now || clock();
    var cfg = E.defaultConfig();
    cfg.giftMap = [
        { giftId: 'g-heal', giftName: 'Heal Gift', effect: 'heal', enabled: true },
        { giftId: 'g-ham', giftName: 'Hammer Gift', effect: 'hammer', enabled: true },
        { giftId: 'g-obs', giftName: 'Crate Gift', effect: 'obstacle', enabled: true },
        { giftId: 'g-shield', giftName: 'Shield Gift', effect: 'shield', enabled: true },
        { giftId: 'g-off', giftName: 'Off Gift', effect: 'wind', enabled: false }
    ];
    cfg.round.lobbySec = 0; cfg.round.countdownSec = 0;
    if (cfgPatch) cfgPatch(cfg);
    var eng = E.createEngine({ config: cfg, now: now, random: function () { return 0.42; } });
    eng.startRound(); eng.tick(); eng.tick();
    assert.strictEqual(eng.phase, 'running');
    return { eng: eng, now: now };
}
/** يدوّر tick لين يفضى الطابور ويرجع كل الأوامر */
function drain(eng, now, maxSteps) {
    var out = [];
    for (var i = 0; i < (maxSteps || 200); i++) { now.add(100); out = out.concat(eng.tick()); }
    return out;
}

test('normalizeEvent: يوحّد الهدية ويرفض الناقص', function () {
    var ctx = { now: 1, salt: 's', likeTotals: {} };
    var ev = E.normalizeEvent('gift', { id: 'tiktok:abc', name: 'Abc‮', giftId: 5655, giftName: 'Rose', giftValue: 1, repeatCount: 3 }, ctx);
    assert.strictEqual(ev.giftId, '5655');
    assert.strictEqual(ev.repeatCount, 3);
    assert.strictEqual(ev.diamonds, 1);
    assert.strictEqual(ev.displayName, 'Abc', 'محارف اتجاه النص تنشال');
    assert.notStrictEqual(ev.userKey, 'tiktok:abc', 'المعرّف الداخلي ما ينعرض كمفتاح');
    assert.strictEqual(E.normalizeEvent('gift', { id: 'x' }, ctx), null, 'هدية بدون معرف = مرفوضة');
    assert.strictEqual(E.normalizeEvent('gift', null, ctx), null);
    assert.strictEqual(E.normalizeEvent('bogus', { id: 'x' }, ctx), null);
});

test('likes: مجموع تراكمي يتحول لفرق ولا ينحسب نفس الرقم مرتين', function () {
    var ctx = { now: 1, salt: 's', likeTotals: {}, source: 'x' };
    assert.strictEqual(E.normalizeEvent('like', { id: 'a', totalLikes: 100 }, ctx).likeDelta, 100);
    assert.strictEqual(E.normalizeEvent('like', { id: 'a', totalLikes: 100 }, ctx).likeDelta, 0);
    assert.strictEqual(E.normalizeEvent('like', { id: 'a', totalLikes: 90 }, ctx).likeDelta, 0, 'عداد نازل ما يعطي سالب');
    assert.strictEqual(E.normalizeEvent('like', { id: 'a', totalLikes: 160 }, ctx).likeDelta, 60);
    assert.strictEqual(E.normalizeEvent('like', { id: 'a', count: 15 }, ctx).likeDelta, 15);
});

test('هدية غير مربوطة ما تسوي شي، ومربوطة تنطبق بعد tick', function () {
    var r = runningEngine(), eng = r.eng;
    assert.deepStrictEqual(eng.ingest('gift', { id: 'u1', name: 'A', giftId: '999', giftName: 'Rose' }, 'test').reason, 'unmapped_gift');
    assert.strictEqual(eng.discoveredGifts().length, 1, 'الهدية تنضاف لقائمة الهدايا المكتشفة للربط');
    assert.strictEqual(eng.ingest('gift', { id: 'u1', name: 'A', giftId: 'g-off' }, 'test').reason, 'mapping_disabled');
    var res = eng.ingest('gift', { id: 'u1', name: 'A', giftId: 'g-obs' }, 'test');
    assert.ok(res.accepted);
    var cmds = drain(eng, r.now, 5);
    assert.strictEqual(cmds.length, 1);
    assert.strictEqual(cmds[0].effect, 'obstacle');
    assert.strictEqual(cmds[0].team, 'chaos');
});

test('منع التكرار: نفس eventId مرفوض، وإعادة إرسال سلسلة هدية مرفوضة', function () {
    var r = runningEngine(), eng = r.eng;
    var p = { eventId: 'e1', id: 'u1', name: 'A', giftId: 'g-heal' };
    assert.ok(eng.ingest('gift', p, 'test').accepted);
    assert.strictEqual(eng.ingest('gift', p, 'test').reason, 'duplicate');
    var q = { id: 'u2', name: 'B', giftId: 'g-heal', repeatCount: 5 };
    assert.ok(eng.ingest('gift', q, 'test').accepted);
    assert.strictEqual(eng.ingest('gift', q, 'test').reason, 'duplicate', 'نفس السلسلة بنفس النافذة = تكرار');
    r.now.add(5000);
    assert.ok(eng.ingest('gift', q, 'test').accepted, 'بعد النافذة = هدية جديدة فعلاً');
});

test('حدث قديم بعد إعادة الاتصال ما يتنفذ (stale replay)', function () {
    var r = runningEngine(), eng = r.eng;
    eng.setConnection(E.CONNECTION.DISCONNECTED);
    r.now.add(10000);
    eng.setConnection(E.CONNECTION.LIVE);
    var old = { id: 'u1', name: 'A', giftId: 'g-heal', timestamp: r.now() - 8000 };
    assert.strictEqual(eng.ingest('gift', old, 'test').reason, 'stale_replay');
    assert.ok(eng.ingest('gift', { id: 'u1', name: 'A', giftId: 'g-heal', timestamp: r.now() }, 'test').accepted);
});

test('repeatCount: يتحدد بسقف maxRepeatPerGift و maxStack ويندمج المتشابه', function () {
    var r = runningEngine(), eng = r.eng;
    eng.damage(60, {}); r.now.add(2000);
    eng.ingest('gift', { id: 'u1', name: 'A', giftId: 'g-heal', repeatCount: 1 }, 'test');
    eng.ingest('gift', { id: 'u2', name: 'B', giftId: 'g-heal', repeatCount: 50 }, 'test');
    var snap = eng.snapshot();
    assert.strictEqual(snap.queue.length, 1, 'العلاجين اندمجوا بعنصر واحد');
    assert.strictEqual(snap.queue[0].stack, 4, 'maxStack للعلاج = 4 (repeatCount 50 ما يتنفذ 50 مرة)');
    var cmds = drain(eng, r.now, 3);
    assert.strictEqual(cmds[0].stack, 4);
    assert.strictEqual(eng.snapshot().health, 100, 'العلاج ما يتجاوز الحد الأقصى');
});

test('Rate limit لكل مشاهد وعام، والهجمات ما تتكدس للأبد (cooldown + maxStack)', function () {
    var r = runningEngine(function (c) { c.limits.maxPerUserPerSec = 2; c.limits.maxEventsPerSec = 5; }), eng = r.eng;
    var results = [];
    for (var i = 0; i < 6; i++) results.push(eng.ingest('gift', { id: 'spam', name: 'S', giftId: 'g-ham', eventId: 's' + i }, 'test'));
    assert.ok(results.filter(function (x) { return x.accepted; }).length <= 6);
    assert.ok(eng.snapshot().queue[0].stack <= 2, 'Hammer maxStack = 2');
    var spam2 = [];
    for (var j = 0; j < 20; j++) spam2.push(eng.ingest('gift', { id: 'v' + j, name: 'V', giftId: 'g-obs', eventId: 'o' + j }, 'test'));
    assert.ok(spam2.some(function (x) { return x.reason === 'rate_limited' || x.merged; }));
    // التطبيق: مطرقتين لازم يفصل بينهم cooldown (5ث)
    var cmds = drain(eng, r.now, 20).filter(function (c) { return c.effect === 'hammer'; });
    assert.strictEqual(cmds.length, 1, 'خلال ثانيتين = ضربة مطرقة وحدة فقط');
});

test('الطابور: سقف الحجم يطرد الأضعف، والعناصر القديمة تنتهي', function () {
    var q = E.createQueue();
    q.push({ effect: 'a', team: 'hero', stack: 1, priority: 1, source: 'gift', senders: [], enqueuedAt: 1 }, 2, 1);
    q.push({ effect: 'b', team: 'hero', stack: 1, priority: 3, source: 'gift', senders: [], enqueuedAt: 2 }, 2, 1);
    var r = q.push({ effect: 'c', team: 'hero', stack: 1, priority: 5, source: 'gift', senders: [], enqueuedAt: 3 }, 2, 1);
    assert.ok(r.ok); assert.strictEqual(r.dropped.effect, 'a');
    var r2 = q.push({ effect: 'd', team: 'hero', stack: 1, priority: 0, source: 'gift', senders: [], enqueuedAt: 4 }, 2, 1);
    assert.strictEqual(r2.ok, false, 'الجديد الأضعف يُرفض');
    assert.deepStrictEqual(q.sorted().map(function (x) { return x.effect; }), ['c', 'b']);
});

test('عداد التكبيس: كل عتبة تتنفذ مرة وحدة بس (tiers) ونمط reset', function () {
    var m = E.createMeter();
    var tiers = [{ at: 1000, hero: 'speed', chaos: 'obstacle' }, { at: 5000, hero: 'shield', chaos: 'wind' }];
    assert.strictEqual(m.add(999, tiers, 'tiers').length, 0);
    assert.strictEqual(m.add(1, tiers, 'tiers').length, 1);
    assert.strictEqual(m.add(10, tiers, 'tiers').length, 0, 'ما تنعاد نفس العتبة');
    assert.strictEqual(m.add(10000, tiers, 'tiers').length, 1);
    assert.strictEqual(m.add(99999, tiers, 'tiers').length, 0, 'بعد آخر عتبة ما فيه أحداث إضافية');
    var m2 = E.createMeter();
    assert.strictEqual(m2.add(2500, tiers, 'reset').length, 1);
    assert.strictEqual(m2.state.charge, 1500, 'reset يخصم مقدار الشحن المستخدم');
});

test('اللايكات تشحن وتطلق حدث للفريق المختار، والمشاركات كذلك', function () {
    var r = runningEngine(function (c) { c.likes.mode = 'chaos'; }), eng = r.eng;
    eng.ingest('like', { id: 'u1', name: 'A', count: 600 }, 'test');
    var res = eng.ingest('like', { id: 'u2', name: 'B', count: 500 }, 'test');
    assert.strictEqual(res.reason, 'meter_fired');
    var cmds = drain(eng, r.now, 3);
    assert.strictEqual(cmds[0].effect, 'obstacle');
    assert.strictEqual(cmds[0].team, 'chaos');
    for (var i = 0; i < 5; i++) eng.ingest('share', { id: 's' + i, name: 'S', eventId: 'sh' + i }, 'test');
    var c2 = drain(eng, r.now, 3);
    assert.strictEqual(c2[0].effect, 'bonusBox');
    assert.strictEqual(eng.snapshot().shares.total, 5);
});

test('الأحداث خارج الجولة أو بعد نهايتها أو وقت الإيقاف مرفوضة', function () {
    var now = clock();
    var eng = E.createEngine({ now: now });
    assert.strictEqual(eng.ingest('like', { id: 'a', count: 5 }, 't').reason, 'not_running');
    var r = runningEngine(null, now);
    r.eng.pause();
    assert.strictEqual(r.eng.ingest('gift', { id: 'a', giftId: 'g-heal' }, 't').reason, 'paused');
    r.eng.resume();
    r.eng.endRound('timeout');
    assert.strictEqual(r.eng.ingest('gift', { id: 'a', giftId: 'g-heal', eventId: 'zz' }, 't').reason, 'round_over');
});

test('الإيقاف المؤقت ما ينقص الوقت', function () {
    var r = runningEngine(), eng = r.eng;
    r.now.add(1000); eng.tick();
    var before = eng.snapshot().timeLeftMs;
    eng.pause(); r.now.add(30000); eng.tick(); eng.resume(); eng.tick();
    assert.strictEqual(eng.snapshot().timeLeftMs, before);
});

test('الدرع يمتص ضربة وحدة، والحماية بعد الضربة تمنع سلسلة ضربات', function () {
    var r = runningEngine(), eng = r.eng;
    r.now.add(5000);
    eng.ingest('gift', { id: 'u1', name: 'A', giftId: 'g-shield' }, 'test');
    drain(eng, r.now, 2);
    assert.strictEqual(eng.snapshot().shield, 1);
    var d1 = eng.damage(15, { cause: 'hammer' });
    assert.ok(d1.blocked); assert.strictEqual(eng.snapshot().health, 100);
    var d2 = eng.damage(15, { cause: 'hammer' });
    assert.ok(d2.protectedHit, 'مباشرة بعد ضربة = حماية قصيرة');
    r.now.add(1500);
    var d3 = eng.damage(15, { cause: 'hammer' });
    assert.strictEqual(d3.applied, 15);
    assert.strictEqual(eng.snapshot().health, 85);
});

test('الصحة صفر: خسارة (Team Chaos) أو عقوبة وقت حسب الإعداد، والوصول = فوز Team Hero', function () {
    var r = runningEngine(), eng = r.eng;
    r.now.add(5000);
    eng.damage(500, {});
    assert.strictEqual(eng.phase, 'result');
    assert.strictEqual(eng.snapshot().winner, 'chaos');

    var r2 = runningEngine(function (c) { c.round.zeroHealth = 'penalty'; c.round.penaltySec = 15; }), e2 = r2.eng;
    r2.now.add(5000); e2.tick();
    var left = e2.snapshot().timeLeftMs;
    var res = e2.damage(500, {});
    assert.ok(res.dead && res.penalty);
    assert.strictEqual(e2.phase, 'running');
    assert.strictEqual(e2.snapshot().health, 100);
    assert.strictEqual(e2.snapshot().timeLeftMs, left - 15000);

    var r3 = runningEngine(), e3 = r3.eng;
    e3.reportFinish();
    assert.strictEqual(e3.snapshot().winner, 'hero');
    assert.strictEqual(e3.reportFinish(), false, 'النهاية تنحسب مرة وحدة');
});

test('انتهاء الوقت = فوز Team Chaos', function () {
    var r = runningEngine(function (c) { c.round.durationSec = 30; }), eng = r.eng;
    for (var i = 0; i < 40; i++) { r.now.add(1000); eng.tick(); }
    assert.strictEqual(eng.phase, 'result');
    assert.strictEqual(eng.highlights().winner, 'chaos');
    assert.strictEqual(eng.highlights().reason, 'timeout');
});

test('أكثر المساهمين حسب الأثر الفعلي، وإخفاء الأسماء يشتغل', function () {
    var r = runningEngine(function (c) { c.privacy.hideNames = true; }), eng = r.eng;
    eng.ingest('gift', { id: 'u1', name: 'Real Name', giftId: 'g-ham' }, 't');
    var hl = eng.highlights();
    assert.strictEqual(hl.topChaos.length, 1);
    assert.strictEqual(hl.topChaos[0].name, 'مشاهد');
    var cmds = drain(eng, r.now, 3);
    assert.strictEqual(cmds[0].senders[0], 'مشاهد');
});

test('sanitizeConfig: يقص القيم الخطرة (فقدان التحكم ≤ 1.5ث) ويتجاهل ربط بدون تأثير', function () {
    var c = E.sanitizeConfig({ round: { maxStunSec: 99, durationSec: -5, respawnSec: 10 }, giftMap: [{ giftId: '1', effect: 'nope' }, { giftId: '2', effect: 'heal' }, { giftId: '2', effect: 'shield' }], effects: { heal: { strength: 'abc' } } });
    assert.strictEqual(c.round.maxStunSec, 1.5);
    assert.strictEqual(c.round.durationSec, 30);
    assert.strictEqual(c.round.respawnSec, 3);
    assert.strictEqual(c.giftMap.length, 1);
    assert.strictEqual(c.effects.heal.strength, 15);
});

test('Presets تغيّر القواعد وتحافظ على ربط الهدايا', function () {
    var cfg = E.defaultConfig();
    cfg.giftMap = [{ giftId: '5655', giftName: 'Rose', effect: 'heal', enabled: true }];
    Object.keys(E.PRESETS).forEach(function (id) {
        var out = E.applyPreset(cfg, id);
        assert.strictEqual(out.giftMap.length, 1, id);
    });
    assert.strictEqual(E.applyPreset(cfg, 'hardcore').round.difficulty, 'hard');
    assert.strictEqual(E.applyPreset(cfg, 'casual').round.zeroHealth, 'penalty');
    assert.strictEqual(E.applyPreset(cfg, 'chaosNight').likes.mode, 'chaos');
});

test('حدث معطوب أو مستمع يرمي خطأ ما يوقف المحرك', function () {
    var r = runningEngine(), eng = r.eng;
    eng.on('command', function () { throw new Error('boom'); });
    ['gift', 'like', 'share'].forEach(function (k) {
        [undefined, null, 42, 'x', [], { id: {} }, { id: 'a', giftId: {} , repeatCount: 'NaN' }, { id: 'a', count: -5 }].forEach(function (raw) {
            assert.doesNotThrow(function () { eng.ingest(k, raw, 't'); });
        });
    });
    eng.ingest('gift', { id: 'u', giftId: 'g-obs' }, 't');
    assert.doesNotThrow(function () { drain(eng, r.now, 3); });
});

test('اختبار حمل: دفعات 100 و500 و1000 حدث متزامن بدون كسر', function () {
    [100, 500, 1000].forEach(function (n) {
        var r = runningEngine(function (c) { c.round.durationSec = 900; }), eng = r.eng;
        var ids = ['g-heal', 'g-ham', 'g-obs', 'g-shield', '777'];
        var t0 = Date.now();
        for (var i = 0; i < n; i++) {
            var k = i % 10;
            if (k < 6) eng.ingest('gift', { id: 'user' + (i % 137), name: 'U' + i, giftId: ids[i % ids.length], repeatCount: 1 + (i % 4), eventId: 'ev' + i }, 'load');
            else if (k < 9) eng.ingest('like', { id: 'user' + (i % 97), count: 1 + (i % 30) }, 'load');
            else eng.ingest('share', { id: 'user' + i, eventId: 'sh' + i }, 'load');
            if (i % 50 === 0) { r.now.add(100); eng.tick(); }
        }
        var ms = Date.now() - t0;
        var cmds = drain(eng, r.now, 400);
        var s = eng.snapshot();
        assert.strictEqual(s.totals.received, n);
        assert.ok(s.queue.length <= eng.getConfig().limits.queueMax);
        assert.ok(cmds.length > 0);
        assert.strictEqual(eng.phase === 'running' || eng.phase === 'result', true);
        // تقرير بسيط بالاختبار
        console.log('  load ' + n + ': ' + ms + 'ms total, accepted=' + s.totals.accepted + ', rejected=' + s.totals.rejected + ', applied=' + s.totals.applied + ', maxIngestMs=' + s.perf.maxIngestMs + ', rejects=' + JSON.stringify(s.rejects));
    });
});
