'use strict';

// شرط المباراة المحسوبة: 7 لاعبين و5 دقائق على الأقل (نقاط خبرة + عملات + فوز).

var test = require('node:test');
var assert = require('node:assert/strict');
var config = require('../config');
var points = require('./points-service');

test('شرط المباراة: 7 لاعبين و5 دقائق، وقابل للتعديل من الإعدادات', function () {
    var saved = { p: config.matchMinPlayers, m: config.matchMinMinutes };
    try {
        config.matchMinPlayers = 7; config.matchMinMinutes = 5;
        assert.deepEqual(points.matchQualifies(3, 20 * 60000), { ok: false, reason: 'too_few_players', minPlayers: 7, minMinutes: 5 });
        assert.equal(points.matchQualifies(6, 10 * 60000).reason, 'too_few_players');
        assert.equal(points.matchQualifies(7, 4 * 60000 + 59000).reason, 'too_short');
        assert.equal(points.matchQualifies(7, 5 * 60000).ok, true);
        assert.equal(points.matchQualifies(30, 12 * 60000).ok, true);
        assert.equal(points.matchQualifies(7, undefined).reason, 'too_short');
        config.matchMinPlayers = 2; config.matchMinMinutes = 0;
        assert.equal(points.matchQualifies(2, 0).ok, true);
    } finally {
        config.matchMinPlayers = saved.p; config.matchMinMinutes = saved.m;
    }
});
