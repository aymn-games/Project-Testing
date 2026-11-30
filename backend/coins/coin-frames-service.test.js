'use strict';

// إطارات الاسترداد بالعملات: الأدمن يضيف الإطار وسعره يدوياً، يعدّل السعر ويشيله.
// يستخدم قاعدة البيانات المحلية ويحذف اللي أضافه.

var test = require('node:test');
var assert = require('node:assert/strict');
var db = require('../db/database');
var collectibles = require('../collectibles/collectibles-service');
var coinFrames = require('./coin-frames-service');

var tag = 'cointest_' + Date.now();

test('إضافة إطار بسعره، تعديل السعر، والإزالة', function () {
    var id = String(collectibles.createCustomFrame(tag + '.png', tag).id);
    var row = null;
    try {
        assert.equal(coinFrames.add('custom', id, 0).error, 'invalid_price');
        assert.equal(coinFrames.add('custom', id, 2.5).error, 'invalid_price');
        assert.equal(coinFrames.add('custom', '99999999', 100).error, 'unknown_frame');
        var r = coinFrames.add('custom', id, 500);
        assert.equal(r.success, true);
        row = r.frame;
        assert.equal(row.price, 500);
        assert.equal(row.displayNameAr, tag);
        assert.equal(coinFrames.add('custom', id, 300).error, 'already_added');
        var pub = coinFrames.publicList();
        assert.equal(pub.enabled, false); // نظام العملات ما انطلق
        assert.ok(pub.frames.some(function (f) { return f.id === row.id; }));
        assert.equal(coinFrames.setPrice(row.id, 750).success, true);
        assert.equal(coinFrames.list().filter(function (f) { return f.id === row.id; })[0].price, 750);
        assert.equal(coinFrames.remove(row.id).success, true);
        assert.equal(coinFrames.remove(row.id).error, 'not_found');
        row = null;
    } finally {
        if (row) db.prepare('DELETE FROM coin_frames WHERE id = ?').run(row.id);
        db.prepare('DELETE FROM custom_frames WHERE id = ?').run(Number(id));
    }
});
