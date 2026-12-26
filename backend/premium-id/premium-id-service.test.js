'use strict';

// الآيدي المميز: الكود مربوط بفئة، البحث داخل الفئة بس، الأخذ نهائي ويحرق الكود،
// والرقم المأخوذ/المحجوز ما يتكرر. يستخدم قاعدة البيانات المحلية ويحذف اللي أضافه.

var test = require('node:test');
var assert = require('node:assert/strict');
var db = require('../db/database');
var pid = require('./premium-id-service');

var tag = 'pidtest_' + Date.now();
var made = [], codes = [], reserved = [];
function makeUser(suffix, customId) {
    var info = db.prepare('INSERT INTO users (username, email, custom_id, created_at) VALUES (?, ?, ?, ?)')
        .run(tag + suffix, tag + suffix + '@test.local', customId, Date.now());
    made.push(Number(info.lastInsertRowid));
    return Number(info.lastInsertRowid);
}
function gen(tier) { var r = pid.generateCodes(tier, 1, 'test'); codes.push(r.codes[0]); return r.codes[0]; }
// رقم فاضي بالفئة (قاعدة البيانات المحلية ممكن فيها أرقام مأخوذة)
function freeId(tier) {
    var t = pid.TIERS[tier];
    for (var n = t.max; n >= t.min; n--) {
        var s = String(n);
        if (!db.prepare('SELECT 1 FROM users WHERE custom_id = ?').get(s) && !db.prepare('SELECT 1 FROM premium_id_reserved WHERE custom_id = ?').get(s)) return s;
    }
    throw new Error('no free id');
}

test.after(function () {
    codes.forEach(function (c) { db.prepare('DELETE FROM premium_id_codes WHERE code = ?').run(c); });
    reserved.forEach(function (id) { db.prepare('DELETE FROM premium_id_reserved WHERE custom_id = ?').run(id); });
    made.forEach(function (id) {
        db.prepare('DELETE FROM premium_id_codes WHERE owner_user_id = ?').run(id);
        db.prepare('DELETE FROM users WHERE id = ?').run(id);
    });
});

test('الفئة تنحسب من عدد خانات الرقم', function () {
    assert.equal(pid.tierOfId('7'), 1);
    assert.equal(pid.tierOfId('42'), 2);
    assert.equal(pid.tierOfId('99999'), 5);
    assert.equal(pid.tierOfId('12345678'), null);
    assert.equal(pid.tierOfId('07'), null);
    assert.equal(pid.tierOfId('abc'), null);
});

test('فحص الكود يرجع فئته ونطاقها بدون ما يستهلكه', function () {
    var u = makeUser('a', '9' + String(Date.now()).slice(-7));
    var code = gen(2);
    var r = pid.checkCode(u, code.toLowerCase().replace(/-/g, ''));
    assert.equal(r.success, true);
    assert.equal(r.tier.tier, 2);
    assert.equal(r.tier.min, 10);
    assert.equal(r.tier.max, 99);
    assert.equal(pid.checkCode(u, code).success, true, 'ما انستهلك');
});

test('كود ثنائي ما يبحث ولا ياخذ من فئة ثانية', function () {
    var u = makeUser('b', '8' + String(Date.now()).slice(-7));
    var code = gen(2);
    assert.equal(pid.checkAvailability(u, code, '5').error, 'wrong_tier');
    assert.equal(pid.checkAvailability(u, code, '123').error, 'wrong_tier');
    assert.equal(pid.checkAvailability(u, code, '05').error, 'leading_zero');
    assert.equal(pid.claim(u, code, '777').error, 'wrong_tier');
    assert.equal(pid.checkCode(u, code).success, true, 'الكود باقي صالح');
});

test('الأخذ يغيّر الآيدي ويحرق الكود، والرقم ما يتكرر', function () {
    var oldId = '7' + String(Date.now()).slice(-7);
    var u1 = makeUser('c', oldId), u2 = makeUser('d', '6' + String(Date.now()).slice(-7));
    var want = freeId(3);
    var c1 = gen(3), c2 = gen(3);
    var av = pid.checkAvailability(u1, c1, want);
    assert.equal(av.available, true);

    var r = pid.claim(u1, c1, want);
    assert.equal(r.success, true);
    assert.equal(r.previousId, oldId);
    assert.equal(db.prepare('SELECT custom_id FROM users WHERE id = ?').get(u1).custom_id, want);
    assert.equal(pid.claim(u1, c1, freeId(3)).error, 'code_used', 'الكود مرة وحدة');

    var taken = pid.checkAvailability(u2, c2, want);
    assert.equal(taken.available, false);
    assert.equal(taken.reason, 'taken');
    assert.ok(taken.suggestions.length > 0 && taken.suggestions.every(function (s) { return pid.tierOfId(s) === 3; }));
    assert.equal(pid.claim(u2, c2, want).error, 'not_available');

    // اقتراحات مقسّمة: كلها متوفرة وبنفس الفئة، بدون تكرار، وما فيها الرقم المأخوذ
    assert.ok(taken.groups.length >= 2);
    var all = [];
    taken.groups.forEach(function (g) { assert.ok(g.title && g.ids.length); all = all.concat(g.ids); });
    assert.equal(new Set(all).size, all.length, 'ما يتكرر رقم بمجموعتين');
    all.forEach(function (s) {
        assert.equal(pid.tierOfId(s), 3);
        assert.notEqual(s, want);
        assert.ok(!db.prepare('SELECT 1 FROM users WHERE custom_id = ?').get(s), 'المقترح لازم يكون فاضي: ' + s);
    });
    var sim = taken.groups.filter(function (g) { return g.key === 'similar'; })[0];
    assert.ok(sim, 'فيه «مشابهة لرقمك»');
    sim.ids.forEach(function (s) {
        var diff = 0; for (var i = 0; i < 3; i++) if (s[i] !== want[i]) diff++;
        var samePerm = s.split('').sort().join('') === want.split('').sort().join('');
        assert.ok(samePerm || diff === 1, 'المشابه نفس الأرقام أو خانة وحدة مختلفة: ' + s);
    });
});

test('أرقام مميزة: تطلع مع فحص الكود، متوفرة ومرتبة من الأحلى', function () {
    var u = makeUser('feat', '4' + String(Date.now()).slice(-7));
    var c = pid.checkCode(u, gen(4));
    assert.ok(c.featured.length > 0 && c.featured.length <= 12);
    c.featured.forEach(function (s) {
        assert.equal(pid.tierOfId(s), 4);
        assert.ok(pid.patternScore(s) > 0);
        assert.ok(!db.prepare('SELECT 1 FROM users WHERE custom_id = ?').get(s));
    });
    for (var i = 1; i < c.featured.length; i++) assert.ok(pid.patternScore(c.featured[i - 1]) >= pid.patternScore(c.featured[i]));
    assert.equal(pid.patternScore('7777'), 100);
    assert.equal(pid.patternScore('1234'), 85);
    assert.equal(pid.patternScore('2026'), 0);
});

test('الرقم المحجوز من الأدمن ما ينعطى', function () {
    var u = makeUser('e', '5' + String(Date.now()).slice(-7));
    var want = freeId(4);
    pid.reserve(want, 'test'); reserved.push(want);
    var code = gen(4);
    assert.equal(pid.checkAvailability(u, code, want).reason, 'reserved');
    assert.equal(pid.claim(u, code, want).error, 'not_available');
    pid.unreserve(want);
    assert.equal(pid.checkAvailability(u, code, want).available, true);
});

test('كود المتجر يطلع بأكواد المشتري، والكود الموقوف ما يشتغل', function () {
    var u = makeUser('f', '4' + String(Date.now()).slice(-7));
    var g = pid.grantFromStore(u, 1, 999001);
    assert.equal(g.success, true);
    var mine = pid.myCodes(u);
    assert.equal(mine.length, 1);
    assert.equal(mine[0].tier.tier, 1);
    assert.equal(pid.burnCode(g.code).success, true);
    assert.equal(pid.myCodes(u).length, 0);
    assert.equal(pid.checkCode(u, g.code).error, 'code_burned');
});

test('محاولات أكواد غلط كثيرة تنقفل مؤقتاً', function () {
    pid._resetFails();
    var u = makeUser('g', '3' + String(Date.now()).slice(-7));
    for (var i = 0; i < 10; i++) pid.checkCode(u, 'PID-ZZZZ-ZZZ' + (i % 9 + 1));
    assert.equal(pid.checkCode(u, 'PID-AAAA-AAAA').error, 'rate_limited');
    pid._resetFails();
});

test('البحث قبل الشراء: بدون كود، يعرف الفئة، ويقترح المتوفر', function () {
    var key = tag + 'ip', id = freeId(3);
    var r = pid.lookup(key, { id: id });
    assert.deepEqual(r, { success: true, tier: 3, id: id, available: true });
    assert.ok(pid.reserve(id, 'test').success); reserved.push(id);
    r = pid.lookup(key, { id: id.replace(/\d/g, function (d) { return String.fromCharCode(1632 + Number(d)); }) });
    assert.equal(r.available, false);
    assert.equal(r.reason, undefined, 'ما نكشف السبب');
    var ids = r.groups.reduce(function (a, g) { return a.concat(g.ids); }, []);
    assert.ok(ids.length && ids.indexOf(id) === -1);
    ids.forEach(function (x) { assert.equal(pid.lookup(tag + 'z' + x, { id: x }).available, true); });
    assert.ok(pid.lookup(key, { tier: '4' }).groups[0].ids.every(function (x) { return x.length === 4; }));
    assert.equal(pid.lookup(key, { id: '012' }).error, 'leading_zero');
    ['123456', 'abc', '1 OR 1'].forEach(function (x) { assert.equal(pid.lookup(key, { id: x }).error, 'invalid_id'); });
    assert.equal(pid.lookup(key, { tier: '9' }).error, 'invalid_id');
    for (var i = 0; i < 60; i++) r = pid.lookup(key, { id: '5' });
    assert.equal(r.error, 'rate_limited');
    assert.equal(pid.lookup(key + '2', { id: '5' }).success, true);
});
