'use strict';

// أكواد الدخوليات: الأدمن يولّدها (generateCardCodes بنوع 'entrance')، والعميل
// يستردها من خانة البروفايل، ومرة وحدة بس. تنحرق مثل باقي الأكواد، وتنفع داخل
// باكج. يستخدم قاعدة البيانات المحلية ويحذف اللي أضافه.

var test = require('node:test');
var assert = require('node:assert/strict');
var db = require('../db/database');
var svc = require('./collectibles-service');

var tag = 'enctest_' + Date.now();
var users = [], codes = [], bundles = [];
function makeUser(suffix) {
    var id = Number(db.prepare('INSERT INTO users (username, email, created_at) VALUES (?, ?, ?)').run(tag + suffix, tag + suffix + '@test.local', Date.now()).lastInsertRowid);
    users.push(id);
    return id;
}

test('توليد أكواد دخولية: مفتاح غلط وعدد غلط ينرفضون', function () {
    assert.equal(svc.generateCardCodes('entrance', 'nope', 1, '').error, 'unknown_entrance');
    assert.equal(svc.generateCardCodes('entrance', 'royal', 0, '').error, 'invalid_count');
    var r = svc.generateCardCodes('entrance', 'royal', 3, tag);
    assert.equal(r.success, true);
    assert.equal(r.codes.length, 3);
    r.codes.forEach(function (c) { assert.match(c, /^AGP-[A-Z0-9]{4}-[A-Z0-9]{4}$/); codes.push(c); });
});

test('استرداد كود دخولية: تنضاف وتتفعّل، والكود ما ينفع مرة ثانية', function () {
    var code = svc.generateEntranceCodes('nitro', 1, tag).codes[0]; codes.push(code);
    var a = makeUser('a'), b = makeUser('b');
    var r = svc.redeemFrameCode(a, code.toLowerCase());
    assert.equal(r.success, true);
    assert.equal(r.kind, 'entrance');
    assert.equal(r.entrance.key, 'nitro');
    assert.deepEqual(svc.getOwnedEntrances(a).map(function (e) { return e.key; }), ['nitro']);
    assert.equal(svc.getEntrance(a).template_key, 'nitro');
    assert.equal(svc.redeemFrameCode(b, code).error, 'code_used');

    var row = svc.listFrameCodes(2000).filter(function (x) { return x.code === code; })[0];
    assert.equal(row.kind, 'entrance');
    assert.equal(row.redeemedBy, a);
});

test('يملك الدخولية: الكود يُرفض ويبقى صالح لغيره', function () {
    var code = svc.generateEntranceCodes('storm', 1, tag).codes[0]; codes.push(code);
    var a = makeUser('c'), b = makeUser('d');
    svc.grantEntrance(a, 'storm', 'admin_manual');
    assert.equal(svc.redeemFrameCode(a, code).error, 'already_owned');
    assert.equal(svc.redeemFrameCode(b, code).success, true);
});

test('حرق كود دخولية', function () {
    var code = svc.generateEntranceCodes('princess', 1, tag).codes[0]; codes.push(code);
    assert.equal(svc.burnCode(code).success, true);
    assert.equal(svc.redeemFrameCode(makeUser('e'), code).error, 'code_burned');
});

test('باكج فيه دخولية + بطاقة', function () {
    var card = svc.getElimCardCatalog()[0];
    var res = svc.createBundle(tag, [{ kind: 'entrance', entranceKey: 'notes' }, { kind: 'elim', cardKey: card.key }]);
    assert.equal(res.success, true);
    bundles.push(res.bundle.id);
    var code = svc.generateBundleCodes(res.bundle.id, 1, tag).codes[0];
    var u = makeUser('f');
    var r = svc.redeemFrameCode(u, code);
    assert.equal(r.success, true);
    assert.equal(r.granted.length, 2);
    assert.ok(svc.getOwnedEntrances(u).some(function (e) { return e.key === 'notes'; }));
    db.prepare('DELETE FROM bundle_codes WHERE code = ?').run(code);
});

test.after(function () {
    codes.forEach(function (c) { db.prepare('DELETE FROM entrance_codes WHERE code = ?').run(c); });
    bundles.forEach(function (id) { db.prepare('DELETE FROM bundles WHERE id = ?').run(id); });
    users.forEach(function (id) {
        ['user_owned_entrances', 'user_entrances', 'user_elim_cards'].forEach(function (t) { db.prepare('DELETE FROM ' + t + ' WHERE user_id = ?').run(id); });
        db.prepare('DELETE FROM users WHERE id = ?').run(id);
    });
});
