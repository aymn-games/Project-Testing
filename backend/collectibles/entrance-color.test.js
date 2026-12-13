'use strict';

// لون الدخولية: ألوانها الجاهزة أو أي لون حر #rrggbb، وأي شي ثاني ينرفض.
// يستخدم قاعدة البيانات المحلية ويحذف اللي أضافه.

var test = require('node:test');
var assert = require('node:assert/strict');
var db = require('../db/database');
var svc = require('./collectibles-service');

var tag = 'entcolortest_' + Date.now();

test('لون الدخولية: جاهز أو حر #rrggbb، والغلط ينرفض', function () {
    var id = Number(db.prepare('INSERT INTO users (username, email, created_at) VALUES (?, ?, ?)')
        .run(tag, tag + '@test.local', Date.now()).lastInsertRowid);
    try {
        assert.equal(svc.grantEntrance(id, 'royal', 'test').success, true);
        // الافتراضي: أول لون جاهز
        assert.equal(svc.getEntrance(id).color, 'gold');

        // لون جاهز
        assert.equal(svc.updateEntranceSettings(id, { color: 'silver' }).entrance.color, 'silver');
        // لون حر (يتخزّن بحروف صغيرة)
        assert.equal(svc.updateEntranceSettings(id, { color: '#12AB9F' }).entrance.color, '#12ab9f');

        // الغلط ينرفض واللون يبقى على حاله
        ['blue', '#12ab9', '#12ab9fz', 'red; x', '<b>'].forEach(function (bad) {
            var r = svc.updateEntranceSettings(id, { color: bad });
            assert.equal(r.success, false, bad);
            assert.equal(r.error, 'invalid_color');
        });
        assert.equal(svc.getEntrance(id).color, '#12ab9f');

        // تغيير النص أو الصوت ما يلمس اللون الحر
        assert.equal(svc.updateEntranceSettings(id, { volume: 40 }).entrance.color, '#12ab9f');
    } finally {
        db.prepare('DELETE FROM user_entrances WHERE user_id = ?').run(id);
        db.prepare('DELETE FROM user_owned_entrances WHERE user_id = ?').run(id);
        db.prepare('DELETE FROM users WHERE id = ?').run(id);
    }
});
