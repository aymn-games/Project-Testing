/**
 * «أكفش» — الغرف واللاعبين وتوجيه الرسائل، بدون أي شي خاص بالشبكة.
 * akfash-server.js يلفّه على WebSocket ('/ws/akfash').
 *
 * createHub(deps) — deps: { allocate(isTaken)→code|null, accountOf(token)→{uid,name,tiktok}|null, log, now, rand }
 *   → { open(sendFn) → client, message(client, msg), close(client), tick(), hasRoom(code), rooms }
 *
 * الدخول باسم بس (الحساب اختياري — لو اللاعب مسجّل وموثّق بتيك توك تنحسب له نقاط المنصة).
 * هوية اللاعب والغرفة من الاتصال نفسه (client.id/client.code اللي يحددها الخادم عند join/resume)،
 * والخادم ما يثق بأي رقم لاعب يجي بالرسالة.
 *
 * بروتوكول (JSON، كل رسالة فيها t):
 *   عميل → schema · ping {k} · peek {code} · host {code?, token?, settings?}
 *          join {code, name, auth?} ← welcome {role:'player', id, key, code, symbols}
 *          resume {code, id, key} · leave
 *   اللاعب → answer {roundId, symbolId} أو {roundId, answerText} ← ans {...نتيجة}
 *   المضيف → settings {settings} · kick {id} · start · again · lobby · endStage {seq} · close
 *   خادم → schema · welcome · room {room} · state {G, now} · ans · err {err} · kicked · lobby · closed · gone · pong
 *
 * تغيير المضيف: شاشة المضيف تقدر ترجع من أي جهاز برقم الغرفة والتوكن (host {code, token})،
 * والاتصال القديم يطلع (gone). المؤقتات كلها بالخادم، فالمباراة تكمل حتى لو شاشة المضيف
 * انقطعت، والغرفة تنقفل لو المضيف غاب أكثر من HOST_GRACE_MS.
 */
'use strict';

var crypto = require('crypto');
var Settings = require('./akfash-settings');
var Game = require('./akfash-game');
var Symbols = require('./akfash-symbols');

var HOST_GRACE_MS = 30 * 60 * 1000;
var LIVE_SEND_MS = 1000;
var MSG_PER_SEC = 25;             // حد رسائل كل اتصال (فوقه تنرمى) — حماية عامة فوق حد الإجابات بالمباراة

function rid(n) { return crypto.randomBytes(n || 12).toString('hex'); }
function cleanName(n) { return String(n == null ? '' : n).replace(/[\u0000-\u001f<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, 18); }
function uniqueName(room, name, self) {
    var base = cleanName(name) || 'لاعب', out = base;
    for (var k = 2; room.players.some(function (q) { return q !== self && q.name.toLowerCase() === out.toLowerCase(); }); k++) out = base.slice(0, 15) + ' ' + k;
    return out;
}

function createHub(deps) {
    deps = deps || {};
    var now = deps.now || Date.now, log = deps.log || function () { };
    var rooms = {}, clients = [];

    function send(c, obj) { if (c && !c.closed) { try { c.send(obj); } catch (e) { } } }
    function roomClients(room) { return clients.filter(function (c) { return c.code === room.code && !c.closed; }); }
    function isOnline(room, id) { return roomClients(room).some(function (c) { return c.id === id; }); }

    function publicRoom(room) {
        return {
            code: room.code, started: room.started, settings: room.settings, minPlayers: Settings.minPlayers(room.settings),
            hostOnline: !!room.hostConn, matches: room.matches,
            players: room.players.map(function (p) { return { id: p.id, name: p.name, tiktok: p.tiktok || null, online: isOnline(room, p.id) }; })
        };
    }
    function broadcastRoom(room) { var msg = { t: 'room', room: publicRoom(room) }; roomClients(room).forEach(function (c) { send(c, msg); }); }

    function sendStates(room) {
        if (!room.game) return;
        var t = now(), hostView = null;
        var online = {};
        room.players.forEach(function (p) { online[p.id] = isOnline(room, p.id); });
        roomClients(room).forEach(function (c) {
            if (!c.id) return;
            var G = c.role === 'host' ? (hostView || (hostView = room.game.view('host'))) : room.game.view(c.id);
            send(c, { t: 'state', now: t, G: G, online: online });
        });
        room.lastSend = t; room.dirty = false;
    }

    function createRoom() {
        var code = deps.allocate(function (c) { return !!rooms[c]; });
        if (!code) return null;
        var room = { code: code, token: rid(16), settings: Settings.validate({}), players: [], started: false, game: null, hostConn: null, hostGoneAt: 0, dirty: false, lastSend: 0, matches: 0 };
        rooms[code] = room;
        log('Akfash: room ' + code + ' created');
        return room;
    }
    function closeRoom(room, reason) {
        roomClients(room).forEach(function (c) { if (c.role !== 'host') send(c, { t: 'closed', reason: reason || '' }); c.code = null; c.id = null; });
        delete rooms[room.code];
        log('Akfash: room ' + room.code + ' closed (' + (reason || '') + ')');
    }

    function startGame(room) {
        var roster = room.players.slice(0, room.settings.maxPlayers).map(function (p) { return { id: p.id, name: p.name, tiktok: p.tiktok }; });
        room.game = Game.createGame(roster, room.settings, {
            now: now, rand: deps.rand, log: log,
            isOnline: function (id) { return isOnline(room, id); },
            onChange: function () { room.dirty = true; }
        });
        room.started = true; room.dirty = true; room.matches++;
        broadcastRoom(room); sendStates(room);
    }
    function toLobby(room) {
        room.game = null; room.started = false;
        roomClients(room).forEach(function (c) { if (c.role === 'player') send(c, { t: 'lobby' }); });
        broadcastRoom(room);
    }
    function attach(c, room, role, id) {
        c.code = room.code; c.role = role; c.id = id;
        if (role === 'host') { var old = room.hostConn; if (old && old !== c) { send(old, { t: 'gone', reason: 'host-elsewhere' }); old.code = null; old.id = null; } room.hostConn = c; room.hostGoneAt = 0; }
    }
    function kickOthers(c, room, id) {
        clients.forEach(function (o) { if (o !== c && o.code === room.code && o.id === id) { send(o, { t: 'gone', reason: 'elsewhere' }); o.code = null; o.id = null; } });
    }
    function welcomePlayer(c, room, p) {
        attach(c, room, 'player', p.id);
        send(c, { t: 'welcome', role: 'player', id: p.id, key: p.key, code: room.code, name: p.name, symbols: Symbols.publicTable() });
        broadcastRoom(room); if (room.game) sendStates(room);
    }

    function message(c, msg) {
        // حد عام للرسائل لكل اتصال
        var t0 = now();
        if (!c.win || t0 - c.win >= 1000) { c.win = t0; c.cnt = 0; }
        if (++c.cnt > MSG_PER_SEC) return;

        var t = msg && msg.t, room = c.code ? rooms[c.code] : null;
        if (t === 'ping') return send(c, { t: 'pong', k: msg.k, now: now() });
        if (t === 'schema') return send(c, { t: 'schema', schema: Settings.SCHEMA });

        if (t === 'host') {
            var r = msg.code && rooms[msg.code];
            if (!(r && msg.token && r.token === msg.token)) r = createRoom();
            if (!r) return send(c, { t: 'err', err: 'الغرف ممتلئة الحين، جرّب بعد شوي' });
            if (msg.settings && !r.started) r.settings = Settings.validate(msg.settings);
            attach(c, r, 'host', 'host');
            send(c, { t: 'welcome', role: 'host', id: 'host', code: r.code, token: r.token, symbols: Symbols.publicTable() });
            broadcastRoom(r); if (r.game) sendStates(r);
            return;
        }
        if (t === 'peek') {
            var pr = rooms[String(msg.code || '')];
            return send(c, pr ? { t: 'peek', ok: true, started: pr.started, players: pr.players.length, max: pr.settings.maxPlayers } : { t: 'peek', ok: false, err: 'الغرفة غير موجودة' });
        }
        if (t === 'join') {
            var jr = rooms[String(msg.code || '')];
            if (!jr) return send(c, { t: 'err', err: 'الغرفة غير موجودة', step: 'code' });
            // الحساب اختياري: لو فيه جلسة صالحة نربط اللاعب بحسابه (يوزر تيك توك للنقاط)
            var acc = null; try { acc = msg.auth && deps.accountOf ? deps.accountOf(msg.auth) : null; } catch (e) { acc = null; }
            var name = cleanName(msg.name) || (acc && cleanName(acc.name)) || '';
            if (!name) return send(c, { t: 'err', err: 'اكتب اسمك', step: 'name' });
            var mine = acc && acc.uid ? jr.players.find(function (q) { return q.uid === String(acc.uid); }) : null;
            if (mine) {   // نفس الحساب من جهاز ثاني ← يكمل بنفس اللاعب
                kickOthers(c, jr, mine.id);
                return welcomePlayer(c, jr, mine);
            }
            if (jr.players.length >= jr.settings.maxPlayers) return send(c, { t: 'err', err: 'الغرفة ممتلئة', step: 'code' });
            var p = { id: 'p' + rid(5), key: rid(16), uid: acc && acc.uid ? String(acc.uid) : null, tiktok: acc && acc.tiktok || null, name: '' };
            p.name = uniqueName(jr, name, p);
            jr.players.push(p);
            if (jr.game) jr.game.add({ id: p.id, name: p.name, tiktok: p.tiktok });
            return welcomePlayer(c, jr, p);
        }
        if (t === 'resume') {
            var rr = rooms[String(msg.code || '')], rp = rr && rr.players.find(function (q) { return q.id === msg.id && q.key === msg.key; });
            if (!rp) return send(c, { t: 'gone', reason: rr ? 'kicked' : 'closed' });
            kickOthers(c, rr, rp.id);
            return welcomePlayer(c, rr, rp);
        }

        if (!room || !c.id) return;
        var isHost = c.role === 'host' && room.hostConn === c;

        if (t === 'leave' && c.role === 'player') {
            var lid = c.id;
            room.players = room.players.filter(function (q) { return q.id !== lid; });
            if (room.game) room.game.remove(lid);
            c.code = null; c.id = null; broadcastRoom(room); room.dirty = true;
            return;
        }
        if (t === 'answer' && c.role === 'player') {
            if (!room.game) return send(c, { t: 'ans', err: 'not-active', msg: 'المباراة ما بدأت' });
            // رقم اللاعب من الاتصال (c.id)، مو من الرسالة
            var res = room.game.answer(c.id, { roundId: msg.roundId, symbolId: msg.symbolId, answerText: typeof msg.answerText === 'string' ? msg.answerText.slice(0, 80) : undefined });
            send(c, Object.assign({ t: 'ans', roundId: msg.roundId }, res));
            if (room.dirty) sendStates(room);
            return;
        }

        if (!isHost) return;
        if (t === 'settings') {
            if (room.started) return send(c, { t: 'err', err: 'الإعدادات تتغير قبل بداية المباراة' });
            room.settings = Settings.validate(msg.settings); return broadcastRoom(room);
        }
        if (t === 'kick') {
            var kid = String(msg.id || '');
            room.players = room.players.filter(function (q) { return q.id !== kid; });
            clients.forEach(function (o) { if (o.code === room.code && o.id === kid) { send(o, { t: 'kicked' }); o.code = null; o.id = null; } });
            if (room.game) room.game.remove(kid);
            return broadcastRoom(room);
        }
        if (t === 'endStage') { if (room.game) { room.game.endStage(msg.seq); sendStates(room); } return; }
        if (t === 'start' || t === 'again') {
            if (room.game && room.game.G.stage.k !== 'over') return;   // ضغطات مكررة
            var need = Settings.minPlayers(room.settings);
            if (room.players.length < need) return send(c, { t: 'err', err: 'تحتاج ' + need + ' لاعبين على الأقل' });
            return startGame(room);
        }
        if (t === 'lobby') return toLobby(room);
        if (t === 'close') return closeRoom(room, 'host-exit');
    }

    function open(sendFn) { var c = { send: sendFn, code: null, role: null, id: null, closed: false }; clients.push(c); return c; }
    function close(c) {
        if (!c || c.closed) return;
        c.closed = true; clients = clients.filter(function (x) { return x !== c; });
        var room = c.code && rooms[c.code];
        if (room && room.hostConn === c) { room.hostConn = null; room.hostGoneAt = now(); }
        if (room) { broadcastRoom(room); room.dirty = true; }
    }

    function tick() {
        var t = now();
        Object.keys(rooms).forEach(function (code) {
            var room = rooms[code];
            if (!room.hostConn && room.hostGoneAt && t - room.hostGoneAt > HOST_GRACE_MS) return closeRoom(room, 'host-timeout');
            if (!room.game) return;
            try { room.game.tick(t); } catch (err) { log('Akfash: tick error: ' + (err && err.stack || err)); }
            if (room.dirty || t - room.lastSend >= LIVE_SEND_MS * 3) sendStates(room);
        });
    }

    function hasRoom(code) { return Object.prototype.hasOwnProperty.call(rooms, String(code || '')); }

    return { open: open, message: message, close: close, tick: tick, hasRoom: hasRoom, rooms: rooms };
}

module.exports = { createHub: createHub, HOST_GRACE_MS: HOST_GRACE_MS, MSG_PER_SEC: MSG_PER_SEC };
