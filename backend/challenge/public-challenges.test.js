'use strict';

// بطاقة التحدي بـ«بثوث شغّالة الآن»: /api/public/live-streams يرجع challenges بحقول عامة بس.
var test = require('node:test');
var assert = require('node:assert/strict');
var http = require('node:http');
var db = require('../db/database');
var authService = require('../auth/auth-service');
var connectorRouter = require('../platforms/connector-router');
var challengeMatch = require('./challenge-match');
var router = require('../http/auth-router');

var IDS = [990000001, 990000002];
function cleanup() {
    db.pragma('foreign_keys = OFF');
    IDS.forEach(function (id) {
        db.prepare('DELETE FROM broadcasts WHERE user_id = ?').run(id);
        db.prepare('DELETE FROM users WHERE id = ?').run(id);
    });
    db.pragma('foreign_keys = ON');
}
function wait(fn) {
    return new Promise(function (resolve, reject) {
        var t0 = Date.now();
        (function poll() { if (fn()) return resolve(); if (Date.now() - t0 > 5000) return reject(new Error('timeout')); setTimeout(poll, 20); })();
    });
}

test('التحدي يطلع بعد اتصال البث، بدون بيانات داخلية، ويختفي بعد النهاية', async function () {
    cleanup();
    IDS.forEach(function (id, i) {
        db.prepare("INSERT INTO users (id, username, email, created_at, custom_id, tiktok_username, tiktok_verified, tiktok_display_name) VALUES (?, ?, ?, '2026-01-01T00:00:00.000Z', ?, ?, 1, ?)")
            .run(id, 'duel_test_' + i, 'duel' + i + '@test.invalid', 'DT' + i, 'duel_tt_' + i, 'ستريمر ' + i);
    });
    var saved = { create: connectorRouter.createConnectorForPlatform, session: authService.validateSession };
    var handlers = {};
    connectorRouter.createConnectorForPlatform = function () {
        return { connect: function (o, h) { handlers[o.username] = h; }, disconnect: function () {}, getRoomId: function () { return null; } };
    };
    authService.validateSession = function (t) { var i = IDS.indexOf(Number(t)); return i < 0 ? null : { id: IDS[i] }; };

    var server = http.createServer(function (req, res) { router.handle(req, res); });
    server.on('upgrade', challengeMatch.handleUpgrade);
    await new Promise(function (r) { server.listen(0, '127.0.0.1', r); });
    var host = '127.0.0.1:' + server.address().port, sockets = [];
    function read() { return fetch('http://' + host + '/api/public/live-streams').then(function (r) { return r.json(); }); }
    try {
        var m = challengeMatch.createMatch({
            game: 'penalty', settings: { rounds: 3 },
            sides: IDS.map(function (id, i) { return { userId: id, customId: 'DT' + i, name: 'موقع ' + i, tiktok: 'duel_tt_' + i, avatar: null }; })
        });
        assert.deepEqual((await read()).challenges, []); // ما اتصل ولا بث

        IDS.forEach(function (id) {
            var ws = new WebSocket('ws://' + host + '/ws/challenge');
            ws.onopen = function () { ws.send(JSON.stringify({ type: 'join', matchId: m.id, token: String(id) })); };
            sockets.push(ws);
        });
        await wait(function () { return handlers.duel_tt_0 && handlers.duel_tt_1; });
        handlers.duel_tt_0.onStatus('connected');
        handlers.duel_tt_0.onViewerUpdate({ current: 120 });

        var r = await read();
        assert.equal(r.success, true);
        assert.ok(Array.isArray(r.streams));
        assert.deepEqual(r.challenges, [{
            id: m.id, game: 'penalty', gameName: 'بلنتي', status: 'lobby', round: 0,
            sides: [
                { name: 'ستريمر 0', tiktok: 'duel_tt_0', customId: 'DT0', score: 0, viewers: 120, live: true },
                { name: 'ستريمر 1', tiktok: 'duel_tt_1', customId: 'DT1', score: 0, viewers: null, live: false }
            ]
        }]);

        challengeMatch.endMatch(m, 'left', 0);
        assert.deepEqual((await read()).challenges, []);
    } finally {
        sockets.forEach(function (s) { s.close(); });
        connectorRouter.createConnectorForPlatform = saved.create;
        authService.validateSession = saved.session;
        server.closeAllConnections(); server.close();
        cleanup();
    }
});
