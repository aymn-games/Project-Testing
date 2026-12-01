// اختبارات الجودة المتكيّفة — node --test games/chaos-control/tests
'use strict';
var test = require('node:test');
var assert = require('node:assert');
var Q = require('../cc-quality.js');

function clock() { var t = 0; var f = function () { return t; }; f.add = function (ms) { t += ms; }; return f; }
/** يشغّل إطارات بزمن ثابت (fps) لمدة sec ويرجع آخر مستوى */
function run(c, now, fps, sec) { var ms = 1000 / fps; for (var i = 0; i < sec * fps; i++) { now.add(ms); c.sample(ms); } return c.level; }

test('تقدير الجهاز: كرت ضعيف يبدأ خفيف، وقوي يبدأ عالي', function () {
    assert.ok(Q.profileDevice({ gpu: 'ANGLE (Intel, Intel(R) UHD Graphics 620 Direct3D11)', cores: 4, memory: 8 }).level <= 1);
    assert.ok(Q.profileDevice({ gpu: 'Google SwiftShader', cores: 8, memory: 8 }).tier === 'low');
    assert.strictEqual(Q.profileDevice({ gpu: 'ANGLE (NVIDIA, NVIDIA GeForce RTX 3070 Direct3D11)', cores: 12, memory: 8 }).level, 5);
    assert.strictEqual(Q.profileDevice({ gpu: 'Apple M2', cores: 8, memory: 8 }).tier, 'high');
    assert.strictEqual(Q.profileDevice({ gpu: '', cores: 8, memory: 8 }).level, 3, 'غير معروف = متوسط');
    assert.ok(Q.profileDevice({ gpu: 'RTX 4090', cores: 16, memory: 8, width: 3840, height: 2160, dpr: 1 }).level < 5, 'شاشة 4K تنزل مستوى');
});

test('FPS منخفض ينزل المستوى بسرعة، ومنخفض جداً ينزل مستويين', function () {
    var now = clock(), c = Q.createController({ mode: 'auto', start: 4, now: now });
    run(c, now, 60, 3);
    assert.strictEqual(c.level, 4);
    run(c, now, 42, 3);
    assert.strictEqual(c.level, 3);
    run(c, now, 20, 3);
    assert.strictEqual(c.level, 1);
    run(c, now, 10, 20);
    assert.strictEqual(c.level, 0, 'ما ينزل تحت أقل مستوى');
});

test('FPS عالي ثابت يرفع ببطء، والمستوى اللي فشل ينقفل (بدون تذبذب)', function () {
    var now = clock(), c = Q.createController({ mode: 'auto', start: 2, now: now });
    run(c, now, 60, 4);
    assert.strictEqual(c.level, 2, 'أقل من 4.5 ثانية = ما يرفع');
    run(c, now, 60, 6);
    assert.strictEqual(c.level, 3);
    run(c, now, 40, 3); // المستوى 3 ثقيل على الجهاز
    assert.strictEqual(c.level, 2);
    run(c, now, 60, 30);
    assert.strictEqual(c.level, 2, 'خلال 45 ثانية ما يرجع للمستوى اللي فشل');
    run(c, now, 60, 30);
    assert.ok(c.level >= 3, 'بعدها يجرب مرة ثانية');
});

test('الوضع اليدوي ثابت ما يتغير مع الـ FPS، والإطارات المعلّقة تنتجاهل', function () {
    var now = clock(), c = Q.createController({ mode: 'high', start: 1, now: now });
    assert.strictEqual(c.level, 5);
    run(c, now, 15, 10);
    assert.strictEqual(c.level, 5);
    c.setMode('auto');
    assert.strictEqual(c.level, 1, 'تلقائي يرجع لتقدير الجهاز');
    now.add(5000);
    assert.strictEqual(c.sample(4000), -1, 'تبويب كان مخفي = إطار مُتجاهل');
    assert.strictEqual(c.level, 1);
});
