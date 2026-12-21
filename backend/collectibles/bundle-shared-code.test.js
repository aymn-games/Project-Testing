'use strict';

// كود باكج مشترك: كود واحد يستخدمه عدد محدد من الناس، كل واحد ياخذ الباكج كامل
// مرة وحدة، والكود يقفل لما يكتمل. يستخدم قاعدة البيانات المحلية ويحذف اللي أضافه.

var test = require('node:test');
var assert = require('node:assert/strict');
var db = require('../db/database');
var svc = require('./collectibles-service');

var tag = 'bshtest_' + Date.now();
var users = [], frames = [];
function makeUser(suffix) {
    var id = Number(db.prepare('INSERT INTO users (username, email, created_at) VALUES (?, ?, ?)').run(tag + suffix, tag + suffix + '@test.local', Date.now()).lastInsertRowid);
    users.push(id);
    return id;
}

test('كود باكج مشترك: 2 أشخاص، كل واحد مرة، ويكتمل', function () {
    var f1 = String(svc.createCustomFrame(tag + '1.png', tag + '1').id), f2 = String(svc.createCustomFrame(tag + '2.png', tag + '2').id);
    frames.push(f1, f2);
    var bundle = svc.createBundle(tag, [{ kind: 'frame', frameType: 'custom', frameRef: f1 }, { kind: 'frame', frameType: 'custom', frameRef: f2 }]).bundle;
    var code = null;
    try {
        assert.equal(svc.createSharedBundleCode(bundle.id, 1, '').error, 'invalid_max_uses');
        code = svc.createSharedBundleCode(bundle.id, 2, tag).code;
        var a = makeUser('a'), b = makeUser('b'), c = makeUser('c');
        var r = svc.redeemFrameCode(a, code);
        assert.equal(r.success, true);
        assert.equal(r.granted.length, 2);
        assert.equal(svc.redeemFrameCode(a, code).error, 'already_redeemed');
        assert.equal(svc.redeemFrameCode(b, code).success, true);
        assert.equal(svc.redeemFrameCode(c, code).error, 'code_full');
        var row = svc.listFrameCodes(500).filter(function (x) { return x.code === code; })[0];
        assert.equal(row.maxUses, 2);
        assert.equal(row.uses, 2);
        // الكود العادي للباكج ما تغيّر: مرة وحدة
        var single = svc.generateBundleCodes(bundle.id, 1, tag).codes[0];
        assert.equal(svc.redeemFrameCode(c, single).success, true);
        assert.equal(svc.redeemFrameCode(makeUser('d'), single).error, 'code_used');
        db.prepare('DELETE FROM bundle_codes WHERE code = ?').run(single);
    } finally {
        if (code) { db.prepare('DELETE FROM bundle_code_uses WHERE code = ?').run(code); db.prepare('DELETE FROM bundle_codes WHERE code = ?').run(code); }
        db.prepare('DELETE FROM bundles WHERE id = ?').run(bundle.id);
    }
});

test.after(function () {
    users.forEach(function (id) {
        db.prepare('DELETE FROM user_frames WHERE user_id = ?').run(id);
        db.prepare('DELETE FROM users WHERE id = ?').run(id);
    });
    frames.forEach(function (id) { db.prepare('DELETE FROM custom_frames WHERE id = ?').run(Number(id)); });
});
