'use strict';

var test = require('node:test');
var assert = require('node:assert/strict');
var handoff = require('./login-handoff');

var H = 'a'.repeat(32);

test('التذكرة ترجع التوكن مرة وحدة بس', function () {
    handoff._reset();
    assert.equal(handoff.put(H, 'tok1'), true);
    assert.equal(handoff.take(H), 'tok1');
    assert.equal(handoff.take(H), null);
});

test('تذكرة بصيغة غلط ما تنحفظ ولا تنقرا', function () {
    handoff._reset();
    assert.equal(handoff.put('short', 'tok'), false);
    assert.equal(handoff.put('Z'.repeat(32), 'tok'), false);
    assert.equal(handoff.take('short'), null);
    assert.equal(handoff.take(undefined), null);
});

test('تذكرة ما انحفظت ترجع null', function () {
    handoff._reset();
    assert.equal(handoff.take('b'.repeat(32)), null);
});
