'use strict';

var test = require('node:test');
var assert = require('node:assert/strict');
var svc = require('./game-settings-service');

test('clean validates intruder settings with the game schema', function () {
    var out = svc.clean('intruder', { impostors: 3, killCd: 999, evil: 'x', vents: 'yes' });
    assert.equal(out.impostors, 3);
    assert.equal(out.killCd, 60);          // مقصوص على الحد الأعلى
    assert.equal(out.vents, true);          // قيمة غلط ← الافتراضي
    assert.equal(out.evil, undefined);      // حقل غير معروف ما ينحفظ
});

test('clean refuses unknown games and bad input', function () {
    assert.equal(svc.clean('nope', { a: 1 }), null);
    assert.equal(svc.clean('__proto__', {}), null);
    assert.equal(svc.clean('intruder', null), null);
    assert.equal(svc.clean('intruder', [1, 2]), null);
});

test('get/save refuse unknown games before touching the database', function () {
    assert.deepEqual(svc.get(1, 'nope'), { success: false, error: 'unknown_game' });
    assert.deepEqual(svc.save(1, 'nope', {}), { success: false, error: 'unknown_game' });
});
