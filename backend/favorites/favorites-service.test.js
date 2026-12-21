'use strict';

var test = require('node:test');
var assert = require('node:assert/strict');
var svc = require('./favorites-service');

test('validId accepts game folder ids only', function () {
    assert.equal(svc.validId('word-hive'), true);
    assert.equal(svc.validId('xo'), true);
    assert.equal(svc.validId('../etc'), false);
    assert.equal(svc.validId('Word'), false);
    assert.equal(svc.validId(''), false);
    assert.equal(svc.validId(5), false);
});

test('sanitizeList drops bad ids and duplicates', function () {
    assert.deepEqual(svc.sanitizeList(['xo', 'xo', '<b>', 'mafia', null]), ['xo', 'mafia']);
    assert.deepEqual(svc.sanitizeList('xo'), []);
});

test('sanitizeList caps the list length', function () {
    var many = [];
    for (var i = 0; i < 150; i++) many.push('g' + i);
    assert.equal(svc.sanitizeList(many).length, svc.MAX_FAVORITES);
});
