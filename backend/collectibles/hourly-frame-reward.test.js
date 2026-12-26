'use strict';

// كود إطار كل ساعة بث: يطلع للمشترك بس، كل 90 دقيقة مباريات، بدون حد،
// والإشعار يرجع مرة وحدة. يستخدم قاعدة البيانات المحلية ويحذف اللي أضافه.

var test = require('node:test');
var assert = require('node:assert/strict');
var db = require('../db/database');
var collectibles = require('./collectibles-service');
var reward = require('./hourly-frame-reward');

var tag = 'hourlytest_' + Date.now();
var MIN = 60 * 1000;
function makeUser(suffix) {
    return Number(db.prepare('INSERT INTO users (username, email, created_at) VALUES (?, ?, ?)')
        .run(tag + suffix, tag + suffix + '@test.local', Date.now()).lastInsertRowid);
}
function subscribe(userId, trial) {
    var t = Date.now();
    db.prepare('INSERT INTO streamer_subscriptions (user_id, started_at, ends_at, months_total, pauses_allowed, updated_at, is_trial) VALUES (?, ?, ?, 1, 1, ?, ?)')
        .run(userId, t, t + 30 * 24 * 60 * MIN, t, trial ? 1 : 0);
}

test('كود اختيار إطار (إطارات يحددها الأدمن) كل ساعة ونص للمشترك، بدون حد، والإشعار مرة وحدة', function () {
    var before = db.prepare("SELECT value FROM app_settings WHERE key = 'hourly_frame_reward'").get();
    var sub = makeUser('s'), free = makeUser('f'), trial = makeUser('t'), member = makeUser('m');
    subscribe(sub); subscribe(trial, true);
    try {
        // الأدمن يختار الإطارات: تشغيل بدون إطارات مرفوض
        var perm = collectibles.getPermanentExcluded();
        var picked = collectibles.listAllFramesForChoice().map(function (f) { return f.frameType + ':' + f.frameRef; })
            .filter(function (k) { return perm.indexOf(k) < 0; }).slice(0, 2);
        assert.equal(reward.setConfig({ enabled: true, frames: [] }).error, 'no_frames');
        assert.deepEqual(reward.setConfig({ enabled: true, frames: picked.concat(['catalog:no-such-frame']) }).config.frames, picked);
        assert.deepEqual(reward.getConfig().frames, picked);

        // غير مشترك / يوم تجربة: ولا كود
        assert.deepEqual(reward.onMatchTime(free, 120 * MIN), []);
        assert.deepEqual(reward.onMatchTime(trial, 120 * MIN), []);

        // 60 دقيقة ما تكفي، و60 + 40 = كود واحد ويبقى 10 دقايق رصيد
        assert.equal(reward.onMatchTime(sub, 60 * MIN).length, 0);
        assert.equal(reward.onMatchTime(sub, 40 * MIN).length, 1);
        assert.equal(reward.listForUser(sub).today.carryMs, 10 * MIN);
        // ثلاث ساعات زيادة: كودين (بدون حد)، ويبقى 10 دقايق
        assert.equal(reward.onMatchTime(sub, 180 * MIN).length, 2);
        var info = reward.listForUser(sub);
        assert.equal(info.codes.length, 3);
        assert.equal(info.today.issued, 3);
        assert.equal(info.today.carryMs, 10 * MIN);

        // الإشعار: الثلاثة مرة وحدة بس
        assert.equal(reward.takeUnnotified(sub).length, 3);
        assert.equal(reward.takeUnnotified(sub).length, 0);

        // يوم جديد: الـ10 دقايق تنتقل له، و80 دقيقة تكمّل كود
        var tomorrow = Date.now() + 24 * 60 * MIN;
        reward._setClock(function () { return tomorrow; });
        assert.equal(reward.listForUser(sub).today.carryMs, 10 * MIN);
        assert.equal(reward.onMatchTime(sub, 80 * MIN).length, 1);
        assert.equal(reward.listForUser(sub).today.issued, 1);
        reward._setClock(null);

        // الكود كود اختيار: أي أحد يسترده ويختار من كل الإطارات
        var code = info.codes[0].code;
        assert.equal(info.codes[0].kind, 'choice');
        var preview = collectibles.redeemFrameCode(member, code);
        assert.equal(preview.kind, 'choice');
        // الاختيار من الإطارات اللي حددها الأدمن بس
        assert.deepEqual(preview.choices.map(function (f) { return f.frameType + ':' + f.frameRef; }).sort(), picked.slice().sort());
        var pick = preview.choices[0];
        assert.ok(collectibles.claimChoiceCode(member, code, pick.frameType, pick.frameRef).success);
        var after = reward.listForUser(sub).codes.filter(function (c) { return c.code === code; })[0];
        assert.ok(after.redeemed && !after.redeemedBySelf);
        assert.equal(after.frame.frameRef, pick.frameRef);
        // يستخدم مرة وحدة بس
        assert.equal(collectibles.redeemFrameCode(free, code).error, 'code_full');

        // المنح: لكود مو له مرفوض، ولعضو بفريقه يوصله ويختار هو
        assert.equal(reward.grantToMember(free, info.codes[1].code, 1).error, 'not_your_code');
        var cid = tag.slice(-8) + 'm';
        db.prepare('UPDATE users SET custom_id = ? WHERE id = ?').run(cid, member);
        assert.equal(reward.grantToMember(sub, info.codes[1].code, cid).error, 'not_team_member');
        db.prepare('INSERT INTO team_members (streamer_id, member_id, joined_at) VALUES (?, ?, ?)').run(sub, member, Date.now());
        assert.equal(reward.grantToMember(sub, info.codes[1].code, cid).kind, 'choice');
        var granted = reward.listForUser(sub).codes.filter(function (c) { return c.code === info.codes[1].code; })[0];
        assert.ok(granted.redeemed && granted.grantedTo && !granted.grantedTo.redeemed);
        var g = collectibles.redeemFrameCode(member, info.codes[1].code);
        assert.equal(g.kind, 'choice');
        assert.ok(collectibles.claimChoiceCode(member, info.codes[1].code, g.choices[0].frameType, g.choices[0].frameRef).success);
        assert.ok(reward.listForUser(sub).codes.filter(function (c) { return c.code === info.codes[1].code; })[0].grantedTo.redeemed);
    } finally {
        ['choice_code_redemptions', 'code_grants', 'choice_codes'].forEach(function (t) {
            db.prepare('DELETE FROM ' + t + ' WHERE code IN (SELECT code FROM hourly_frame_codes WHERE user_id IN (?, ?, ?))').run(sub, free, trial);
        });
        db.prepare('DELETE FROM user_frames WHERE user_id = ?').run(member);
        db.prepare('DELETE FROM team_members WHERE streamer_id = ?').run(sub);
        db.prepare('DELETE FROM hourly_frame_codes WHERE user_id IN (?, ?, ?)').run(sub, free, trial);
        db.prepare('DELETE FROM hourly_frame_progress WHERE user_id IN (?, ?, ?)').run(sub, free, trial);
        db.prepare("DELETE FROM users WHERE username LIKE ?").run(tag + '%');
        if (before) db.prepare("UPDATE app_settings SET value = ? WHERE key = 'hourly_frame_reward'").run(before.value);
        else db.prepare("DELETE FROM app_settings WHERE key = 'hourly_frame_reward'").run();
    }
});
