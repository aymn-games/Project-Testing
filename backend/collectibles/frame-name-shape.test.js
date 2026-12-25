'use strict';

// تخصيص الاسم على إطار «عزوز الثاني»: النص والخط واللون والحجم والشكل ينحفظون
// ويوصلون مع تعليق اللاعب، والشكل للإطارات اللي تدعمه بس.

var test = require('node:test');
var assert = require('node:assert/strict');
var db = require('../db/database');
var svc = require('./collectibles-service');

var tag = 'nameshape_' + Date.now();

test('شكل الاسم ينحفظ ويوصل للعبة، ومرفوض لو مفتاحه غلط', function () {
    var userId = Number(db.prepare('INSERT INTO users (username, email, created_at, tiktok_username, tiktok_verified) VALUES (?, ?, ?, ?, 1)')
        .run(tag, tag + '@test.local', Date.now(), tag).lastInsertRowid);
    function frameId(file) { return String(db.prepare('SELECT id FROM custom_frames WHERE image_filename = ?').get(file).id); }
    var boss = frameId('frame-azooz-boss.png'), silver = frameId('frame-silver.png');
    try {
        svc.grantFrame(userId, 'custom', boss, { grantedBy: 'admin_manual' });
        svc.grantFrame(userId, 'custom', silver, { grantedBy: 'admin_manual' });
        svc.setEquipped(userId, 'custom', boss);

        var style = { frameType: 'custom', frameRef: boss, text: 'أبو سعود', font: 'amiri', color: 'gold', size: 120, shape: 'glow' };
        var want = { text: 'أبو سعود', font: 'amiri', color: 'gold', size: 120, shape: 'glow' };
        assert.deepEqual(svc.setFrameName(userId, style), { success: true, customName: want });
        assert.deepEqual(svc.getEquippedFrameForVerifiedTikTok(tag).customName, want);
        assert.equal(svc.setFrameName(userId, Object.assign({}, style, { shape: 'x' })).error, 'invalid_shape');

        // إطار ما يدعم الشكل: يتجاهله ويحفظ الباقي
        var r = svc.setFrameName(userId, Object.assign({}, style, { frameRef: silver }));
        assert.equal(r.success, true);
        assert.equal(r.customName.shape, undefined);

        // نص فاضي = يرجع اسم تيك توك
        svc.setFrameName(userId, Object.assign({}, style, { text: '' }));
        assert.equal(svc.getEquippedFrameForVerifiedTikTok(tag).customName, undefined);
    } finally {
        db.prepare('DELETE FROM user_frames WHERE user_id = ?').run(userId);
        db.prepare('DELETE FROM users WHERE id = ?').run(userId);
    }
});
