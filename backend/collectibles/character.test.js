'use strict';

// شخصية الأنمي بالألعاب (user_characters) — اختيار من البروفايل، وقراءتها لصاحب تعليق تيك توك موثّق.
// يستخدم قاعدة البيانات المحلية (backend/agp-data.sqlite، متجاهلة بـ .gitignore) ويحذف اللي أضافه.

var test = require('node:test');
var assert = require('node:assert/strict');
var db = require('../db/database');
var svc = require('./collectibles-service');
var builder = require('../protocol/message-builder');

var tag = 'chartest_' + Date.now();
function makeUser(suffix, tiktok, verified) {
    var info = db.prepare('INSERT INTO users (username, email, tiktok_username, tiktok_verified, created_at) VALUES (?, ?, ?, ?, ?)')
        .run(tag + suffix, tag + suffix + '@test.local', tiktok, verified ? 1 : 0, Date.now());
    return Number(info.lastInsertRowid);
}

test('اختيار الشخصية وقراءتها والرجوع للعشوائي', function () {
    var id = makeUser('a', tag + '_tt', true);
    try {
        assert.equal(svc.getCharacter(id), null);
        assert.deepEqual(svc.setCharacter(id, 'girl'), { success: true, character: 'girl' });
        assert.equal(svc.getCharacter(id), 'girl');
        assert.deepEqual(svc.setCharacter(id, 'boy'), { success: true, character: 'boy' });
        assert.equal(svc.getCharacter(id), 'boy');
        assert.equal(svc.setCharacter(id, 'dragon').success, false);
        assert.equal(svc.getCharacter(id), 'boy');
        assert.deepEqual(svc.setCharacter(id, null), { success: true, character: null });
        assert.equal(svc.getCharacter(id), null);
    } finally { db.prepare('DELETE FROM users WHERE id = ?').run(id); }
});

test('الشخصية توصل لصاحب التعليق بس لو تيك توك موثّق', function () {
    var ok = makeUser('b', tag + '_ok', true), no = makeUser('c', tag + '_no', false);
    try {
        svc.setCharacter(ok, 'boy'); svc.setCharacter(no, 'girl');
        assert.equal(svc.getCharacterForVerifiedTikTok(tag + '_OK'), 'boy'); // بدون حساسية للأحرف
        svc.setCharacter(ok, null);
        assert.equal(svc.getCharacterForVerifiedTikTok(tag + '_ok'), 'any'); // عضو ما اختار
        assert.equal(svc.getCharacterForVerifiedTikTok(tag + '_no'), null);
        assert.equal(svc.getCharacterForVerifiedTikTok('nobody_' + tag), null);
        assert.equal(svc.getCharacterForVerifiedTikTok(''), null);
    } finally { db.prepare('DELETE FROM users WHERE id IN (?, ?)').run(ok, no); }
});

test('رسالة التعليق تحمل الشخصية (والقيم الغريبة تصير null)', function () {
    var msg = function (c) { var e = builder.buildCommentMessage('tiktok', 'tiktok:x', 'x', 'hi', false, null, null, null, null, c); return (e.payload || e.data || e).character; };
    assert.equal(msg('girl'), 'girl');
    assert.equal(msg('boy'), 'boy');
    assert.equal(msg('any'), 'any');
    assert.equal(msg('dragon'), null);
    assert.equal(msg(undefined), null);
});

test('شكل الشخصية كامل (محرر البروفايل): حفظ وقراءة، والجنس يتبعه، والقيم الغلط مرفوضة', function () {
    var id = makeUser('d', tag + '_lk', true);
    var look = { girl: 1, skin: 2, hair: 3, hairC: 4, shirt: 5, pants: 1, outfit: 4, accs: 3, accC: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 0, 1, 2, 3] };
    try {
        assert.equal(svc.getCharacterLook(id), null);
        var r = svc.setCharacterLook(id, look);
        assert.equal(r.success, true);
        assert.equal(r.character, 'girl');
        assert.deepEqual(svc.getCharacterLook(id), look);
        assert.equal(svc.getCharacter(id), 'girl');
        assert.deepEqual(svc.getCharacterLookForVerifiedTikTok(tag + '_LK'), look);
        assert.equal(svc.getCharacterForVerifiedTikTok(tag + '_lk'), 'girl');
        // ولد: الجنس يتغيّر معه
        assert.equal(svc.setCharacterLook(id, Object.assign({}, look, { girl: 0 })).character, 'boy');
        assert.equal(svc.getCharacter(id), 'boy');
        // قيم برا الحدود ← مرفوض والمحفوظ ما يتغيّر
        assert.equal(svc.setCharacterLook(id, Object.assign({}, look, { hair: 99 })).success, false);
        assert.equal(svc.setCharacterLook(id, 'x').success, false);
        assert.equal(svc.getCharacterLook(id).girl, 0);
        // ألوان الزينة الغلط تصير -1 (اللون الافتراضي)
        assert.equal(svc.setCharacterLook(id, Object.assign({}, look, { accC: [99, 'a'] })).look.accC.join(','), '-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1');
        // ألوان مخصّصة "#rrggbb" للبشرة والشعر واللبس والبنطلون والزينة (تنحفظ بحروف صغيرة)، والنص الغلط مرفوض
        var custom = Object.assign({}, look, { hairC: '#FF66AA', shirt: '#1a2b3c', accC: ['#00ff00', 2] });
        var rc = svc.setCharacterLook(id, custom);
        assert.equal(rc.success, true);
        assert.equal(rc.look.hairC, '#ff66aa');
        assert.equal(rc.look.shirt, '#1a2b3c');
        assert.equal(rc.look.accC.slice(0, 3).join(','), '#00ff00,2,-1');
        assert.equal(svc.getCharacterLook(id).hairC, '#ff66aa');
        assert.equal(svc.setCharacterLook(id, Object.assign({}, look, { hairC: 'red' })).success, false);
        assert.equal(svc.setCharacterLook(id, Object.assign({}, look, { hair: '#ff0000' })).success, false);   // القصة رقم بس
        assert.equal(svc.setCharacterLook(id, Object.assign({}, look, { hair: 12, outfit: 13, face: 448 })).success, true);   // غترة، سديري، شنب ولحية وسكسوكة
        assert.equal(svc.setCharacterLook(id, Object.assign({}, look, { hair: 13 })).success, false);
        assert.equal(svc.setCharacterLook(id, Object.assign({}, look, { accC: ['#ff00000'] })).look.accC[0], -1);
        // القطع الاختيارية: السفلية والحذاء ولونه (رقم أو "#rrggbb")، والقيمة الغلط تنشال بس والشكل يبقى مقبول
        var rp = svc.setCharacterLook(id, Object.assign({}, look, { bottom: 1, shoes: 2, shoeC: '#AA5500' }));
        assert.equal(rp.success, true);
        assert.equal(rp.look.bottom, 1); assert.equal(rp.look.shoes, 2); assert.equal(rp.look.shoeC, '#aa5500');
        assert.equal(svc.getCharacterLook(id).shoes, 2);
        var rb = svc.setCharacterLook(id, Object.assign({}, look, { bottom: 9, shoes: 'x', shoeC: 3 }));
        assert.equal(rb.success, true);
        assert.equal('bottom' in rb.look, false); assert.equal('shoes' in rb.look, false); assert.equal(rb.look.shoeC, 3);
        // الأشياء الجديدة: لبس وزينة أكثر (عباية، سكارف)، ووجه (مكياج) بألوانه — اختيارية
        var rn = svc.setCharacterLook(id, Object.assign({}, look, { outfit: 8, accs: (1 << 13) | 1, bottom: 4, shoes: 5, face: 7, lipC: '#C0FFEE', eyeC: 2 }));
        assert.equal(rn.success, true);
        assert.equal(rn.look.outfit, 8); assert.equal(rn.look.accs, 8193); assert.equal(rn.look.face, 7); assert.equal(rn.look.lipC, '#c0ffee'); assert.equal(rn.look.eyeC, 2);
        assert.equal(svc.setCharacterLook(id, Object.assign({}, look, { outfit: 16 })).success, true);   // لبس المهن: 14 محقق، 15 طبيب، و16 كاوبوي
        assert.equal(svc.setCharacterLook(id, Object.assign({}, look, { outfit: 17 })).success, false);
        assert.equal('face' in svc.setCharacterLook(id, Object.assign({}, look, { face: 512 })).look, false);
        // null ← يرجع عشوائي
        assert.equal(svc.setCharacterLook(id, null).success, true);
        assert.equal(svc.getCharacterLook(id), null);
        assert.equal(svc.getCharacterForVerifiedTikTok(tag + '_lk'), 'any');
    } finally { db.prepare('DELETE FROM users WHERE id = ?').run(id); }
});

test('رسالة التعليق تحمل شكل الشخصية (أو null)', function () {
    var lk = { girl: 0, skin: 1, hair: 0, hairC: 0, shirt: 0, pants: 0, outfit: 1, accs: 0, accC: [] };
    var msg = function (l) { var e = builder.buildCommentMessage('tiktok', 'tiktok:x', 'x', 'hi', false, null, null, null, null, 'boy', null, l); return (e.payload || e.data || e).characterLook; };
    assert.deepEqual(msg(lk), lk);
    assert.equal(msg(undefined), null);
    assert.equal(msg('bad'), null);
});
