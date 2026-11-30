'use strict';

// الدقائق المجانية اليومية: 30 دقيقة لغير المشترك بعد بدء القفل، تنحسب مرة وحدة
// مهما كثرت المصادر، تتجدد 12 بالليل بتوقيت السعودية، والمشترك والأدمن بدون حد.
// يستخدم قاعدة البيانات المحلية ويحذف اللي أضافه.

var test = require('node:test');
var assert = require('node:assert/strict');
var db = require('../db/database');
var config = require('../config');
var sub = require('./subscription-service');
var free = require('./free-minutes-service');

var MIN = 60 * 1000;
var tag = 'fmtest_' + Date.now();
var made = [];
function makeUser(suffix, role) {
    var info = db.prepare('INSERT INTO users (username, email, is_streamer, role, created_at) VALUES (?, ?, 1, ?, ?)')
        .run(tag + suffix, tag + suffix + '@test.local', role || 'streamer', Date.now());
    var id = Number(info.lastInsertRowid);
    made.push(id);
    return { id: id, role: role || 'streamer', permissions: {} };
}
// 2026-12-05 الساعة 10 الصباح بتوقيت السعودية
var clock = Date.UTC(2026, 11, 5, 7, 0, 0);
function setClock() { var fn = function () { return clock; }; free._setClock(fn); sub._setClock(fn); }
var oldEnf = config.subscriptionEnforcement, oldMin = config.freeDailyMinutes;
/** يمشي الوقت بدورات العد (كل 15 ثانية مثل الخادم). */
function run(ms) { for (var t = 0; t < ms; t += 15000) { clock += 15000; free.tick(); } }

test.before(function () { config.subscriptionEnforcement = true; config.freeDailyMinutes = 30; setClock(); });
test.after(function () {
    config.subscriptionEnforcement = oldEnf; config.freeDailyMinutes = oldMin;
    free._setClock(null); sub._setClock(null);
    free._active.clear();
    made.forEach(function (id) {
        db.prepare('DELETE FROM free_minutes_used WHERE key = ?').run('u:' + id);
        db.prepare('DELETE FROM streamer_subscriptions WHERE user_id = ?').run(id);
        db.prepare('DELETE FROM subscription_events WHERE user_id = ?').run(id);
        db.prepare('DELETE FROM users WHERE id = ?').run(id);
    });
    db.prepare("DELETE FROM free_minutes_used WHERE key LIKE ?").run('%' + tag + '%');
});

test('التجدد 12 بالليل بتوقيت السعودية', function () {
    assert.equal(free.dayKey(Date.UTC(2026, 11, 5, 20, 59)), '2026-12-05');
    assert.equal(free.dayKey(Date.UTC(2026, 11, 5, 21, 0)), '2026-12-06');
    assert.equal(free.resetAt(Date.UTC(2026, 11, 5, 7, 0)), Date.UTC(2026, 11, 5, 21, 0));
});

test('بدون اشتراك: 30 دقيقة، المصادر المتداخلة تنحسب مرة، وتنبيه ثم منع', function () {
    var u = makeUser('a');
    var exhausted = [];
    free.onExhausted(function (id) { if (id === u.id) exhausted.push(id); });
    var i = free.info(u);
    assert.equal(i.applies, true);
    assert.equal(i.remainingMs, 30 * MIN);
    // نبضة صفحة + اتصال بث بنفس الوقت = وقت واحد
    free.beat(u, 'bomb');
    free.hold(u, 'c1');
    for (var k = 0; k < 10; k++) { run(60 * 1000); free.beat(u, 'bomb'); }
    assert.equal(free.info(u).usedMs, 10 * MIN);
    for (k = 0; k < 16; k++) { run(60 * 1000); free.beat(u, 'bomb'); }
    assert.equal(free.info(u).warn, true);
    for (k = 0; k < 4; k++) { run(60 * 1000); free.beat(u, 'bomb'); }
    assert.equal(free.info(u).remainingMs, 0);
    assert.equal(free.blocked(u), true);
    assert.ok(exhausted.length >= 1);
    // اليوم الجديد: ترجع 30
    free.release(u.id, 'c1');
    clock = Date.UTC(2026, 11, 5, 21, 1);
    assert.equal(free.info(u).remainingMs, 30 * MIN);
    assert.equal(free.blocked(u), false);
});

test('بدون مصدر شغّال ما ينحسب شي (النبضة تنتهي بعد 75 ثانية)', function () {
    var u = makeUser('b');
    free.beat(u, 'xo');
    run(5 * 60 * 1000);
    var used = free.info(u).usedMs;
    assert.ok(used >= 60 * 1000 && used <= 90 * 1000, 'used ' + used);
});

test('المشترك والأدمن بدون حد، وقبل القفل ما ينطبق', function () {
    var s = makeUser('s');
    sub.grantDays(s.id, 30);
    assert.equal(free.info(s).applies, false);
    free.hold(s, 'c2');
    run(40 * MIN);
    assert.equal(free.blocked(s), false);
    free.release(s.id, 'c2');
    var adm = makeUser('adm', 'admin');
    assert.equal(free.info(adm).applies, false);
    config.subscriptionEnforcement = false;
    assert.equal(free.info(makeUser('c')).applies, false);
    config.subscriptionEnforcement = true;
});

test('اشترك وهو داخل اللعبة: يوقف العد', function () {
    var u = makeUser('d');
    free.hold(u, 'c3');
    run(5 * MIN);
    var used = free.info(u).usedMs;
    assert.equal(used, 5 * MIN);
    sub.grantDays(u.id, 30);
    run(5 * MIN);
    assert.equal(free.info(u).applies, false);
    free.release(u.id, 'c3');
    assert.equal(db.prepare('SELECT used_ms FROM free_minutes_used WHERE key = ?').get('u:' + u.id).used_ms, used);
});

test('فك ربط التيك توك وربطه بحساب جديد ما يرجّع الدقائق', function () {
    var a = makeUser('ta'), b = makeUser('tb');
    var link = function (id) { db.prepare('UPDATE users SET tiktok_verified = 1, tiktok_open_id = ?, tiktok_username = ? WHERE id = ?').run('oid_' + tag, 'TT_' + tag, id); };
    var unlink = function (id) { db.prepare('UPDATE users SET tiktok_verified = 0, tiktok_open_id = NULL, tiktok_username = NULL WHERE id = ?').run(id); };
    link(a.id);
    free.hold(a, 'ca');
    run(20 * MIN);
    free.release(a.id, 'ca');
    unlink(a.id); link(b.id);
    assert.equal(free.info(b).usedMs, 20 * MIN);
    // الحساب الجديد بدون التيك توك يبقى عنده 30
    unlink(b.id);
    assert.equal(free.info(b).usedMs, 0);
});

test('نفس البث من أكثر من حساب: 30 دقيقة للبث كله، والمتزامن ما ينحسب مرتين', function () {
    var a = makeUser('sa'), b = makeUser('sb'), c = makeUser('sc');
    var st = free.streamKey('tiktok', '@Live_' + tag);
    assert.equal(st, 'st:tiktok:live_' + tag.toLowerCase());
    // حسابين بنفس الوقت على نفس البث 10 دقائق = 10 على البث
    free.hold(a, 'c-a', st); free.hold(b, 'c-b', st);
    run(10 * MIN);
    assert.equal(free.info(c, st).usedMs, 10 * MIN);
    free.release(a.id, 'c-a'); free.release(b.id, 'c-b');
    // حساب ثالث يكمل على نفس البث لين تخلص دقائق البث
    var cut = [];
    free.onExhausted(function (id) { if (id === c.id) cut.push(id); });
    free.hold(c, 'c-c', st);
    run(21 * MIN);
    assert.ok(cut.length >= 1);
    assert.equal(free.blocked(makeUser('sd'), st), true);
    assert.equal(free.blocked(makeUser('se'), null), false); // حساب جديد على بث ثاني يقدر
    free.release(c.id, 'c-c');
});
