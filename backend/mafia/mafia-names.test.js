'use strict';

// المافيا: اسم اللاعب باللعبة (النسختين — نفس الدخول بـmafia-server.js):
// الاسم الظاهر بحساب الموقع أول، وبعده اسم تيك توك، وبعده اليوزر؛ «لاعب» بس لو ما فيه أي اسم،
// ولو عدّل اسمه بالموقع ورجع للروم قبل البداية يتحدّث.
var test = require('node:test');
var assert = require('node:assert/strict');
var http = require('node:http');
var path = require('node:path');

var USERS = {}, SITE = {};
function freshServer() {
    ['mafia-server.js', 'mafia-game.js'].forEach(function (f) { delete require.cache[path.join(__dirname, f)]; });
    var srv = require('./mafia-server');
    srv._setStore({ save: function () {}, loadAll: function () { return []; }, remove: function () {} });
    srv._setSessionValidator(function (tok) { return USERS[tok] || null; });
    srv._setSiteNameLookup(function (uid) { return SITE[uid] || null; });
    srv._setPhotoLookup(function () { return null; });
    srv._setFrameLookup(function () { return null; });
    srv._setTikTokPhotoLookup(function () { return Promise.resolve(null); });
    srv._setProfileFetcher(function () { return Promise.resolve(null); });
    srv._setSeenStore({ hasSeen: function () { return true; }, markSeen: function () {} });
    var server = http.createServer();
    server.on('upgrade', function (req, socket) { srv.handleUpgrade(req, socket); });
    return new Promise(function (res) { server.listen(0, '127.0.0.1', function () { res({ srv: srv, server: server, url: 'ws://127.0.0.1:' + server.address().port + '/ws/mafia' }); }); });
}
function client(url) {
    return new Promise(function (res, rej) {
        var ws = new WebSocket(url), msgs = [], waiters = [];
        ws.onmessage = function (e) { var m = JSON.parse(e.data); msgs.push(m); waiters = waiters.filter(function (w) { if (w.f(m)) { w.r(m); return false; } return true; }); };
        ws.onerror = rej;
        ws.onopen = function () {
            ws.send(JSON.stringify({ t: 'caps', chatDelta: false, v: 2 }));   // مثل MafiaNet: نسخة الصفحة (MIN_CLIENT_V)
            res({
                send: function (o) { ws.send(JSON.stringify(o)); },
                next: function (t) {
                    var hit = msgs.find(function (m) { return m.t === t; }); if (hit) { msgs.splice(msgs.indexOf(hit), 1); return Promise.resolve(hit); }
                    return new Promise(function (r, j) { var to = setTimeout(function () { j(new Error('timeout ' + t)); }, 4000); waiters.push({ f: function (m) { return m.t === t; }, r: function (m) { clearTimeout(to); msgs.splice(msgs.indexOf(m), 1); r(m); } }); });
                },
                close: function () { ws.close(); }
            });
        };
    });
}

test('اسم اللاعب: الموقع أول، ثم تيك توك، ثم اليوزر، ويتحدّث لو رجع', async function () {
    USERS = {
        a: { id: 'a', username: 'user_a', tiktok_verified: 1, tiktok_username: 'tk_a', tiktok_display_name: 'اسم تيك توك' },   // عدّل اسمه بالموقع
        b: { id: 'b', username: 'user_b', tiktok_verified: 1, tiktok_username: 'tk_b', tiktok_display_name: 'نجم التيك' },     // ما عدّل بالموقع
        c: { id: 'c', username: 'user_c' },                                                                                     // بدون تيك توك ولا اسم بالموقع
        d: { id: 'd', username: '' },                                                                                           // ما عنده أي اسم
        e: { id: 'e', username: 'user_e' }, f: { id: 'f', username: 'user_f' },                                                 // اسمه بالموقع نقطة / حرف واحد
        g: { id: 'g', username: 'user_g', tiktok_verified: 1, tiktok_username: 'tk_g', tiktok_display_name: 'ㅤ' }              // اسم مخفي بالموقع وتيك توك
    };
    SITE = { a: 'سارة', e: '.', f: 'K', g: '\u200B ' };
    var A = await freshServer();
    var host = await client(A.url); host.send({ t: 'host' });
    var w = await host.next('welcome');
    var cs = {};
    for (var k of ['a', 'b', 'c', 'd', 'e', 'f', 'g']) { cs[k] = await client(A.url); cs[k].send({ t: 'join', code: w.code, auth: k, look: {} }); await cs[k].next('welcome'); }
    var names = function () { var o = {}; A.srv._rooms[w.code].players.forEach(function (p) { o[p.uid] = p.name; }); return o; };
    assert.deepEqual(names(), { a: 'سارة', b: 'نجم التيك', c: 'user_c', d: 'لاعب', e: '.', f: 'K', g: 'tk_g' });   // النقطة والحرف ينعرضون، والمخفي يروح للي بعده
    // سارة عدّلت اسمها بالموقع ورجعت للروم (تحديث الصفحة) ← اسمها الجديد
    SITE.a = 'سارة الجديدة';
    var again = await client(A.url); again.send({ t: 'join', code: w.code, auth: 'a', look: {} }); await again.next('welcome');
    assert.equal(names().a, 'سارة الجديدة');
    [host, again].concat(Object.values(cs)).forEach(function (c) { c.close(); });
    await new Promise(function (r) { A.server.close(r); A.server.closeAllConnections && A.server.closeAllConnections(); });
});

test('صفحة قديمة (بدون نسخة أو أقدم) ما تدخل، وتنقال لها «حدّث الصفحة»', async function () {
    USERS = { z: { id: 'z', username: 'user_z' } }; SITE = {};
    var A = await freshServer();
    var host = await client(A.url); host.send({ t: 'host' });
    var w = await host.next('welcome');
    // صفحة جوال قديمة: ما ترسل caps بنسخة (مثل الصفحة اللي قبل التحديث)
    var old = await new Promise(function (res) {
        var ws = new WebSocket(A.url), msgs = [];
        ws.onmessage = function (e) { msgs.push(JSON.parse(e.data)); };
        ws.onopen = function () { ws.send(JSON.stringify({ t: 'join', code: w.code, auth: 'z', look: {} })); setTimeout(function () { res({ ws: ws, msgs: msgs }); }, 300); };
    });
    assert.ok(old.msgs.some(function (m) { return m.t === 'reload'; }));
    var err = old.msgs.find(function (m) { return m.t === 'err'; });
    assert.ok(err && /حدّث الصفحة/.test(err.err) && err.step === 'code');
    assert.equal(A.srv._rooms[w.code].players.length, 0);   // ما دخل الروم
    old.ws.close(); host.close();
    await new Promise(function (r) { A.server.close(r); A.server.closeAllConnections && A.server.closeAllConnections(); });
});
