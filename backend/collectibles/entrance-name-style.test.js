'use strict';

// شكل اسم اللاعب بالدخولية (nameStyle): يتحقق، ينحفظ، ويوصل مع الدخولية للبث.
// يستخدم قاعدة البيانات المحلية ويحذف اللي أضافه.

var test = require('node:test');
var assert = require('node:assert/strict');
var db = require('../db/database');
var svc = require('./collectibles-service');

var tag = 'entnametest_' + Date.now();

test('شكل اسم الدخولية: ينحفظ، والغلط ينرفض، وnull يرجّع الافتراضي', function () {
    var id = Number(db.prepare('INSERT INTO users (username, email, created_at, tiktok_username, tiktok_verified) VALUES (?, ?, ?, ?, 1)')
        .run(tag, tag + '@test.local', Date.now(), tag).lastInsertRowid);
    try {
        assert.equal(svc.grantEntrance(id, 'nitro', 'test').success, true);
        // ما خصّص: null
        assert.equal(svc.getEntrance(id).name_style, null);
        assert.equal(svc.getEquippedEntranceForVerifiedTikTok(tag).nameStyle, null);

        var r = svc.updateEntranceSettings(id, { nameStyle: { text: 'فهد', font: 'nastaliq', style: 'neon', anim: 'slam', size: 130, avatar: false, avatarPos: 'left', namePos: 'up' } });
        assert.equal(r.success, true);
        assert.deepEqual(r.entrance.name_style, { text: 'فهد', font: 'nastaliq', style: 'neon', anim: 'slam', avatarPos: 'left', namePos: 'up', size: 130, avatar: false });
        // يوصل مع الدخولية للبث
        assert.equal(svc.getEquippedEntranceForVerifiedTikTok(tag).nameStyle.style, 'neon');

        // تعديل حقل واحد يحافظ على الباقي، والحجم ينحصر بين 60 و160
        var r2 = svc.updateEntranceSettings(id, { nameStyle: { size: 999 } });
        assert.equal(r2.entrance.name_style.size, 160);
        assert.equal(r2.entrance.name_style.font, 'nastaliq');
        assert.equal(r2.entrance.name_style.text, 'فهد');

        // القيم الغلط تنرفض والمحفوظ يبقى
        [{ font: 'comic-sans' }, { style: 'x' }, { anim: 'spin' }, { avatarPos: 'middle' }, { namePos: 'side' }, { size: 'big' }, 'neon', [1]].forEach(function (bad) {
            var b = svc.updateEntranceSettings(id, { nameStyle: bad });
            assert.equal(b.success, false, JSON.stringify(bad));
        });
        assert.equal(svc.updateEntranceSettings(id, { nameStyle: { text: 'www.x.com' } }).error, 'invalid_name');
        assert.equal(svc.updateEntranceSettings(id, { nameStyle: { text: 'اسم طويل جداً جداً جداً' } }).error, 'name_too_long');
        assert.equal(svc.getEntrance(id).name_style.style, 'neon');

        // تعديل النص/اللون ما يلمس شكل الاسم
        assert.equal(svc.updateEntranceSettings(id, { text: 'وصلت' }).entrance.name_style.anim, 'slam');
        // null = يرجع للافتراضي
        assert.equal(svc.updateEntranceSettings(id, { nameStyle: null }).entrance.name_style, null);
    } finally {
        db.prepare('DELETE FROM user_entrances WHERE user_id = ?').run(id);
        db.prepare('DELETE FROM user_owned_entrances WHERE user_id = ?').run(id);
        db.prepare('DELETE FROM users WHERE id = ?').run(id);
    }
});
