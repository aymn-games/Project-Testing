'use strict';

// شرط المباراة المحسوبة: 4 لاعبين و3 دقائق على الأقل (نقاط خبرة + عملات + فوز).

var test = require('node:test');
var assert = require('node:assert/strict');
var config = require('../config');
var points = require('./points-service');

test('شرط المباراة: 4 لاعبين و3 دقائق، وقابل للتعديل من الإعدادات', function () {
    var saved = { p: config.matchMinPlayers, m: config.matchMinMinutes };
    try {
        config.matchMinPlayers = 4; config.matchMinMinutes = 3;
        assert.deepEqual(points.matchQualifies(3, 20 * 60000), { ok: false, reason: 'too_few_players', minPlayers: 4, minMinutes: 3 });
        assert.equal(points.matchQualifies(3, 10 * 60000).reason, 'too_few_players');
        assert.equal(points.matchQualifies(4, 2 * 60000 + 59000).reason, 'too_short');
        assert.equal(points.matchQualifies(4, 3 * 60000).ok, true);
        assert.equal(points.matchQualifies(30, 12 * 60000).ok, true);
        assert.equal(points.matchQualifies(4, undefined).reason, 'too_short');
        config.matchMinPlayers = 2; config.matchMinMinutes = 0;
        assert.equal(points.matchQualifies(2, 0).ok, true);
    } finally {
        config.matchMinPlayers = saved.p; config.matchMinMinutes = saved.m;
    }
});
