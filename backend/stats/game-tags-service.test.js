'use strict';

// شارات المكتبة الآلية: «جديدة» و«محدّثة» من فحص الموقع، و«رائجة» من وقت البث.
var test = require('node:test');
var assert = require('node:assert/strict');
var http = require('node:http');
var db = require('../db/database');
var tags = require('./game-tags-service');

var DAY = 86400000;
function clear() { db.exec('DELETE FROM game_usage_daily; DELETE FROM game_versions'); }

test('فحص الموقع: أول مرة حفظ بس، وبعدها جديدة ومحدّثة 3 أيام وتختفي', async function () {
    clear();
    var files = {}, broken = {};
    function lib(ids) { files['/js/agp-games-library.js'] = 'x\n  var REAL_GAMES = ' + JSON.stringify(ids.map(function (i) { return { id: i, href: 'games/' + i + '/index.html' }; })) + ';\n  y'; }
    function game(id, js, v) {
        files['/games/' + id + '/index.html'] = '<link href="../../css/shared.css"><script src="../../js/shared.js"></script><script src="' + id + '.js?v=' + (v || 1) + '"></script>';
        files['/games/' + id + '/' + id + '.js'] = "load('core/scene.js?v=1'); load('ghost.js')"; // ghost مو موجود
        files['/games/' + id + '/core/scene.js'] = js;
    }
    var many = []; for (var i = 0; i < 12; i++) many.push('m' + i);
    lib(['aa', 'bb'].concat(many)); game('aa', '1'); game('bb', '1'); many.forEach(function (m) { game(m, '1'); });
    var srv = http.createServer(function (req, res) {
        var p = req.url.split('?')[0];
        if (broken[p] || !(p in files)) { res.writeHead(broken[p] ? 503 : 404); return res.end(); }
        res.end(files[p]);
    });
    await new Promise(function (r) { srv.listen(0, '127.0.0.1', r); });
    var base = 'http://127.0.0.1:' + srv.address().port + '/', t = 1800000000000;
    try {
        broken['/games/bb/bb.js'] = true;
        assert.equal(await tags.scan(base, t), null);           // أول فحص ناقص ما ينحفظ
        broken = {};
        assert.equal((await tags.scan(base, t)).baseline, true);
        assert.deepEqual(tags.getTags(t), { hot: [], updated: [], added: {} });

        game('bb', '1', 2);                                      // رقم النسخة بس = مو تحديث
        assert.deepEqual((await tags.scan(base, t)).changed, []);

        game('aa', '2'); lib(['aa', 'bb', 'cc'].concat(many)); game('cc', '1');
        await tags.scan(base, t + DAY);
        assert.deepEqual(tags.getTags(t + DAY + 1), { hot: [], updated: ['aa'], added: { cc: t + DAY } });
        assert.deepEqual(tags.getTags(t + 4 * DAY - 1).updated, ['aa']);
        assert.deepEqual(tags.getTags(t + 4 * DAY).updated, []);

        broken['/games/aa/aa.js'] = true;                        // عطل مؤقت = بدون شارة
        assert.deepEqual((await tags.scan(base, t + 5 * DAY)).changed, []);
        broken = {};

        many.forEach(function (m) { game(m, '2'); });            // تعديل عام على المنصة
        assert.equal((await tags.scan(base, t + 5 * DAY)).mass, true);
        assert.deepEqual(tags.getTags(t + 5 * DAY + 1).updated, []);
    } finally { srv.close(); clear(); }
});

test('رائجة: الأعلى بوقت البث آخر 7 أيام، بأكثر من ستريمر، وأعلى 5 بس', function () {
    clear();
    var t = 1800000000000;
    function play(slug, user, min, at) { for (var i = 0; i < min; i++) tags.recordUsage([{ slug: slug, userId: user }], at || t); }
    play('solo', 1, 200);                          // ستريمر واحد
    play('short', 1, 20); play('short', 2, 20);    // أقل من ساعة
    play('old', 1, 90, t - 7 * DAY); play('old', 2, 90, t - 7 * DAY);
    ['g1', 'g2', 'g3', 'g4', 'g5', 'g6'].forEach(function (g, i) { play(g, 1, 40 + i); play(g, 2, 40); });
    assert.deepEqual(tags.getTags(t).hot, ['g6', 'g5', 'g4', 'g3', 'g2']);
    clear();
});

test('عينة الاستخدام: مرة وحدة لكل ستريمر ولعبة، والاتصال اللي ما اكتمل ما ينحسب', function () {
    var ws = require('../websocket/ws-server'), pr = require('./live-presence'), ch = require('../challenge/challenge-match');
    var saved = [ws.listLiveConnections, pr.listLive, ch.listActiveMatches];
    ws.listLiveConnections = function () { return [{ status: 'connected', gameSlug: 'xo', user: { id: 1 } }, { status: 'connected', gameSlug: 'xo', user: { id: 1 } }, { status: 'connecting', gameSlug: 'bomb', user: { id: 2 } }, { status: 'connected', gameSlug: null, user: { id: 3 } }]; };
    pr.listLive = function () { return [{ gameSlug: 'mafia', userId: 4 }]; };
    ch.listActiveMatches = function () { return [{ game: 'penalty', sides: [{ userId: 5, stream: 'connected' }, { userId: 6, stream: 'connecting' }] }]; };
    try {
        assert.deepEqual(tags.currentUsage(), [{ slug: 'xo', userId: 1 }, { slug: 'mafia', userId: 4 }, { slug: 'penalty', userId: 5 }]);
    } finally { ws.listLiveConnections = saved[0]; pr.listLive = saved[1]; ch.listActiveMatches = saved[2]; }
});
