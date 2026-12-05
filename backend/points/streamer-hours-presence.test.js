'use strict';

// ساعات الاستريمر بألعاب الباركود (المافيا…): ما فيها اتصال تيك توك (جدول broadcasts)،
// فالمباراة تنحسب لو نبضات الحضور مأكّدة إن المذيع يبث (stats/live-presence.js).
// يستخدم قاعدة البيانات المحلية ويحذف اللي أضافه.

var test = require('node:test');
var assert = require('node:assert/strict');
var db = require('../db/database');
var liveCheck = require('../platforms/tiktok/tiktok-live-check');
var presence = require('../stats/live-presence');
var streamerHours = require('./streamer-hours');

function fakeLive(isLive) {
    liveCheck._setLib({
        TikTokLiveConnection: function () { this.webClient = {}; this.fetchIsLive = function () { return Promise.resolve(isLive); }; },
        fetchRoomInfoFromHtmlRoute: function () { return Promise.resolve({ liveRoom: { status: isLive ? 2 : 4, liveRoomStats: { userCount: 5 } } }); }
    });
    liveCheck._clearCache(); presence._clear();
}

var tag = 'shptest_' + Date.now();
var userId = Number(db.prepare('INSERT INTO users (username, email, tiktok_username, tiktok_verified, is_streamer, created_at) VALUES (?, ?, ?, 1, 1, ?)')
    .run(tag, tag + '@test.local', tag, Date.now()).lastInsertRowid);
var USER = { id: userId, tiktok_verified: true, tiktok_username: tag };
test.after(function () {
    db.prepare('DELETE FROM streamer_match_time WHERE user_id = ?').run(userId);
    db.prepare('DELETE FROM users WHERE id = ?').run(userId);
});

test('بدون حضور ولا بث: ما تنحسب ساعات', function () {
    presence._clear();
    assert.equal(streamerHours.recordMatchTime(userId, 60000), 0);
});

test('حضور مؤكَّد إنه يبث: مدة المباراة تنحسب (مقصوصة لبداية الحضور)', async function () {
    fakeLive(true);
    var r = await presence.report(USER, 'mafia');
    assert.equal(r.live, true);
    await new Promise(function (r) { setTimeout(r, 30); });   // المباراة تخلص بعد ما فتحت الصفحة
    var w = presence.liveWindow(userId);
    assert.ok(w && w.startedAt <= Date.now());
    var rec = streamerHours.recordMatchTime(userId, 10 * 60000);
    assert.ok(rec > 0 && rec <= 10 * 60000);
});

test('حضور بس المذيع ما يبث: ما تنحسب', async function () {
    fakeLive(false);
    await presence.report(USER, 'mafia');
    assert.equal(presence.liveWindow(userId), null);
    assert.equal(streamerHours.recordMatchTime(userId, 60000), 0);
});
