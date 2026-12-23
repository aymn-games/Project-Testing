/**
 * «قلّدها» — الغرف واللاعبين وتوجيه الرسائل، بدون أي شي خاص بالشبكة (نفس نموذج color-match/cm-rooms.js).
 * sm-server.js يلفّه على WebSocket ('/ws/sound-mimic').
 *
 * createHub(deps) — deps: {bank? (sm-bank.js), allocate(isTaken)→code|null, accountOf(token)→{tiktok, name...}|null, log, now}
 *   → { open(sendFn) → client, message(client, msg), close(client), tick(), hasRoom(code), rooms }
 *
 * بروتوكول (JSON، كل رسالة فيها t):
 *   عميل → schema · host {code?,token?,settings?} · peek {code} · ping {k}
 *          join {code,name,auth?} ← welcome · resume {code,id,key} · leave
 *   اللاعب → st {round,s} (rec يسجّل · up يرسل · idle) · clip {round,u,i,n,d} (التسجيل PCM16 بـ24kHz مقسّم base64) · done {round}
 *            ← clipok {round,u,ok,err?}
 *   المذيع → settings {settings} · start · next {seq} · kick {id} · again · close
 *   خادم → schema · welcome · peek · room {room} · state {G,now} · take {mid,round,id,d} (للمذيع بس) · err · kicked · closed · pong
 */
'use strict';

var crypto = require('crypto');
var Settings = require('./sm-settings');
var Game = require('./sm-game');

var HOST_GRACE_MS = 30 * 60 * 1000;  // غرفة بدون مذيع متصل أكثر من كذا ← تنقفل
var LIVE_SEND_MS = 250;
// أكبر تسجيل: 8.7 ثواني × 24000 × 2 بايت، مقسّم قطع
var MAX_PCM = 430 * 1024, MAX_CHUNKS = 40;
var PHONE_REFRESH_MS = 10000;   // حالة ما تغيّرت توصل الجوال مرة كل كذا بس (احتياط)

function rid(n) { return crypto.randomBytes(n || 12).toString('hex'); }
function cleanName(n) { return String(n == null ? '' : n).replace(/[\u0000-\u001f<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, 18); }

function createHub(deps) {
    var now = deps.now || Date.now, log = deps.log || function () { };
    var accountOf = deps.accountOf || function () { return null; };
    var rooms = {}, clients = [];

    function send(c, obj) { if (c && !c.closed) { try { c.send(obj); } catch (e) { } } }
    function roomClients(room) { return clients.filter(function (c) { return c.code === room.code && !c.closed; }); }
    function isOnline(room, id) { return roomClients(room).some(function (c) { return c.id === id; }); }
    function uniqueName(room, name) {
        var base = cleanName(name) || 'لاعب', out = base;
        for (var k = 2; room.players.some(function (q) { return q.name.toLowerCase() === out.toLowerCase(); }); k++) out = base.slice(0, 15) + ' ' + k;
        return out;
    }

    /**
     * الغرفة للعرض. host = اتصال شاشة البث: معها قائمة اللاعبين (أشكال شخصياتهم وصورهم)، والجوالات العدد بس.
     * صورة الحساب (ممكن 300KB) توصل الشاشة مرة وحدة لكل لاعب (host.avSent)، وبعدها av ما ينرسل والشاشة تتذكرها
     */
    function publicRoom(room, host) {
        var out = { code: room.code, started: room.started, settings: room.settings, hostOnline: !!room.hostConn, matches: room.matches, count: room.players.length };
        if (host) host.avSent = host.avSent || {};
        out.players = !host ? [] : room.players.map(function (p) {
            var o = { id: p.id, name: p.name, tiktok: p.tiktok || null, cl: p.cl || null, wc: p.wc || null, frame: p.fr || null, entrance: p.en || null, online: isOnline(room, p.id) };
            var av = p.av || null;
            if (host.avSent[p.id] !== av) { o.av = av; host.avSent[p.id] = av; }
            return o;
        });
        return out;
    }
    function broadcastRoom(room) {
        var msg = { t: 'room', room: publicRoom(room) };
        roomClients(room).forEach(function (c) {
            if (c.role === 'host') send(c, { t: 'room', room: publicRoom(room, c) });
            else send(c, msg);
        });
    }

    function sendStates(room) {
        if (!room.game) return;
        var t = now();
        roomClients(room).forEach(function (c) {
            if (c.role === 'host') send(c, { t: 'state', now: t, G: room.game.view('host') });
            else if (c.id) {
                // الجوال ياخذ الحالة بس لو تغيّر فيها شي يخصه 
                var G = room.game.view(c.id), sig = JSON.stringify(G);
                if (sig === c.lastState && t - (c.lastStateAt || 0) < PHONE_REFRESH_MS) return;
                c.lastState = sig; c.lastStateAt = t;
                send(c, { t: 'state', now: t, G: G });
            }
        });
        room.lastSend = t; room.dirty = false;
    }

    function createRoom(settings) {
        var code = deps.allocate(function (c) { return !!rooms[c]; });
        if (!code) return null;
        var room = { code: code, token: rid(16), settings: Settings.validate(settings), players: [], started: false, game: null, hostConn: null, hostGoneAt: 0, dirty: false, lastSend: 0, matches: 0, seen: [] };
        rooms[code] = room;
        log('SoundMimic: room ' + code + ' created');
        return room;
    }
    function closeRoom(room, reason) {
        roomClients(room).forEach(function (c) { if (c.role !== 'host') send(c, { t: 'closed', reason: reason || '' }); c.code = null; c.id = null; });
        delete rooms[room.code];
        log('SoundMimic: room ' + room.code + ' closed (' + (reason || '') + ')');
    }

    function startGame(room) {
        var roster = room.players.map(function (p) { return { id: p.id, name: p.name, tiktok: p.tiktok }; });
        room.game = Game.createGame(roster, room.settings, {
            now: now, seen: room.seen, bank: deps.bank,
            isOnline: function (id) { return isOnline(room, id); },
            onChange: function () { room.dirty = true; onGameChange(room); }
        });
        // الأصوات اللي طلعت بالغرفة تصير آخر الطابور بالمباراة الجاية
        room.seen = room.seen.filter(function (id) { return room.game.G.sounds.indexOf(id) < 0; }).concat(room.game.G.sounds);
        room.started = true; room.dirty = true; room.counted = false;
        broadcastRoom(room); sendStates(room);
    }
    function onGameChange(room) {
        var G = room.game && room.game.G;
        if (!G || room.counted || !G.result) return;
        room.counted = true; room.matches++;
    }
    // ---- التسجيلات
    function sendTake(room, id) {
        var G = room.game && room.game.G, tk = G && G.takes[id];
        if (tk && room.hostConn) send(room.hostConn, { t: 'take', mid: G.mid, round: G.round, id: id, d: tk.pcm.toString('base64') });
    }
    function onClip(c, room, m) {
        var round = Number(m.round), n = Number(m.n), i = Number(m.i), u = String(m.u || '').slice(0, 12);
        var fail = function (err) { c.up = null; send(c, { t: 'clipok', round: round, u: u, ok: false, err: err }); };
        if (!(n >= 1 && n <= MAX_CHUNKS && i >= 0 && i < n) || typeof m.d !== 'string') return fail('bad');
        if (i === 0) c.up = { u: u, round: round, next: 0, size: 0, parts: [] };
        var up = c.up;
        if (!up || up.u !== u || up.next !== i || up.round !== round) return;
        var b = Buffer.from(m.d, 'base64'); up.parts.push(b); up.size += b.length; up.next++;
        if (up.size > MAX_PCM) return fail('long');
        if (up.next < n) return;
        c.up = null;
        var pcm = Buffer.concat(up.parts); if (pcm.length % 2) pcm = pcm.slice(0, -1);
        var r = room.game.addTake(c.id, round, pcm);
        room.dirty = true;
        if (r !== true) return fail(r);
        send(c, { t: 'clipok', round: round, u: u, ok: true });
        sendTake(room, c.id);
    }

    function hostOf(c) { var room = c.code && rooms[c.code]; return room && c.role === 'host' && room.hostConn === c ? room : null; }

    function onHost(c, m) {
        var room = m.code && rooms[String(m.code)];
        if (room && m.token && m.token === room.token) {
            if (room.hostConn && room.hostConn !== c) { room.hostConn.code = null; room.hostConn.role = null; }
        } else {
            room = createRoom(m.settings);
            if (!room) return send(c, { t: 'err', err: 'full' });
        }
        c.code = room.code; c.role = 'host'; c.id = null; room.hostConn = c; room.hostGoneAt = 0;
        send(c, { t: 'welcome', role: 'host', code: room.code, token: room.token });
        broadcastRoom(room);
        if (room.game) { sendStates(room); Object.keys(room.game.G.takes).forEach(function (id) { sendTake(room, id); }); }   // رجعت شاشة البث بنص الجولة
    }

    function onJoin(c, m) {
        var room = rooms[String(m.code || '')];
        if (!room) return send(c, { t: 'err', err: 'noroom', step: 'code' });
        var name = cleanName(m.name);
        var acc = null;
        if (m.auth) { try { acc = accountOf(m.auth); } catch (e) { acc = null; } }
        // داخل بحساب موثّق بتيك توك: اسمه اسم تيك توك على طول (ما يكتب اسم)
        if (acc && acc.tiktok && acc.name) name = cleanName(acc.name) || name;
        if (!name && acc && acc.name) name = cleanName(acc.name);
        if (!name) return send(c, { t: 'err', err: 'name', step: 'name' });
        // نفس الحساب دخل من جديد (متصفح ثاني، أو مسح بيانات المتصفح): يرجع لمكانه ونقاطه بدل لاعب جديد
        var tk = acc && acc.tiktok ? String(acc.tiktok).toLowerCase() : null;
        var same = tk && room.players.filter(function (q) { return q.tiktok && String(q.tiktok).toLowerCase() === tk; })[0];
        if (same) {
            same.cl = acc.look && typeof acc.look === 'object' ? acc.look : same.cl;
            same.av = acc.avatar ? String(acc.avatar) : same.av;
            same.wc = acc.winCard && typeof acc.winCard === 'object' ? acc.winCard : same.wc;
            same.fr = acc.frame && typeof acc.frame === 'object' ? acc.frame : same.fr;
            same.en = acc.entrance && typeof acc.entrance === 'object' ? acc.entrance : same.en;
            return bindPlayer(c, room, same);
        }
        if (room.players.length >= room.settings.maxPlayers) return send(c, { t: 'err', err: 'roomfull', step: 'code' });
        var p = { id: rid(6), key: rid(12), name: uniqueName(room, name), tiktok: acc && acc.tiktok ? String(acc.tiktok) : null,
            cl: acc && acc.look && typeof acc.look === 'object' ? acc.look : null,   // شكل شخصية البروفايل (null = شكل ثابت من الاسم)
            av: acc && acc.avatar ? String(acc.avatar) : null,                       // صورة الحساب (لشاشة البث بس)
            wc: acc && acc.winCard && typeof acc.winCard === 'object' ? acc.winCard : null,   // بطاقة الفوز المملوكة (لشاشة الفوز)
            fr: acc && acc.frame && typeof acc.frame === 'object' ? acc.frame : null,          // الإطار المفعّل (لوبي الدخول)
            en: acc && acc.entrance && typeof acc.entrance === 'object' ? acc.entrance : null }; // الدخولية المفعّلة (لوبي الدخول)
        room.players.push(p);
        c.code = room.code; c.role = 'player'; c.id = p.id;
        if (room.game && !room.game.G.result) room.game.addPlayer(p);
        send(c, { t: 'welcome', role: 'player', id: p.id, key: p.key, name: p.name, code: room.code });
        broadcastRoom(room);
        if (room.game) { room.dirty = true; sendStates(room); }
    }
    function onResume(c, m) {
        var room = rooms[String(m.code || '')];
        var p = room && room.players.filter(function (q) { return q.id === m.id && q.key === m.key; })[0];
        if (!p) return send(c, { t: 'err', err: 'gone', step: 'code' });
        bindPlayer(c, room, p);
    }
    /** يربط الاتصال باللاعب (رجوع أو نفس الحساب من جهاز/متصفح ثاني): الاتصال القديم ينفك عنه */
    function bindPlayer(c, room, p) {
        clients.forEach(function (o) { if (o !== c && o.code === room.code && o.id === p.id) { o.code = null; o.id = null; } });
        c.code = room.code; c.role = 'player'; c.id = p.id;
        if (room.game && !room.game.G.result) room.game.addPlayer(p);   // ما ينضاف مرتين (addPlayer يتجاهل الموجود)
        send(c, { t: 'welcome', role: 'player', id: p.id, key: p.key, name: p.name, code: room.code });
        broadcastRoom(room);
        if (room.game) { room.dirty = true; sendStates(room); }
    }
    function onLeave(c) {
        var room = c.code && rooms[c.code];
        if (room && c.role === 'player') {
            room.players = room.players.filter(function (p) { return p.id !== c.id; });
            c.code = null; c.id = null; c.role = null;
            broadcastRoom(room);
            if (room.game) { room.game.checkAllDone(); room.dirty = true; }
        }
    }

    function message(c, m) {
        if (!m || typeof m.t !== 'string') return;
        var room;
        switch (m.t) {
            case 'ping': return send(c, { t: 'pong', k: m.k, now: now() });
            case 'schema': return send(c, { t: 'schema', schema: Settings.SCHEMA });
            case 'peek':
                room = rooms[String(m.code || '')];
                return send(c, { t: 'peek', code: String(m.code || ''), ok: !!room, full: !!room && room.players.length >= room.settings.maxPlayers });
            case 'host': return onHost(c, m);
            case 'join': return onJoin(c, m);
            case 'resume': return onResume(c, m);
            case 'leave': return onLeave(c);
            case 'st': case 'clip': case 'done':
                room = c.code && rooms[c.code];
                if (!room || !room.game || c.role !== 'player') return;
                if (m.t === 'clip') return onClip(c, room, m);
                if (m.t === 'st' ? room.game.setStatus(c.id, Number(m.round), m.s) : room.game.markDone(c.id, Number(m.round))) room.dirty = true;
                return;
        }
        // أوامر المذيع
        room = hostOf(c); if (!room) return;
        switch (m.t) {
            case 'settings':
                if (room.game && !room.game.G.result) return;
                room.settings = Settings.validate(Object.assign({}, room.settings, m.settings || {}));
                return broadcastRoom(room);
            case 'start':
                if (room.game && !room.game.G.result) return;
                if (!room.players.length) return send(c, { t: 'err', err: 'noplayers' });
                return startGame(room);
            case 'next':
                if (room.game && room.game.endStage(m.seq == null ? null : Number(m.seq))) sendStates(room);
                return;
            case 'kick':
                var kicked = room.players.filter(function (p) { return p.id === m.id; })[0]; if (!kicked) return;
                room.players = room.players.filter(function (p) { return p !== kicked; });
                roomClients(room).forEach(function (o) { if (o.id === kicked.id) { send(o, { t: 'kicked' }); o.code = null; o.id = null; o.role = null; } });
                broadcastRoom(room);
                if (room.game) { room.game.removePlayer(kicked.id); room.game.checkAllDone(); room.dirty = true; }
                return;
            case 'again':
                room.game = null; room.started = false;
                return broadcastRoom(room);
            case 'close':
                closeRoom(room, 'host');
                c.code = null; c.role = null;
                return;
        }
    }

    function open(sendFn) { var c = { send: sendFn, code: null, id: null, role: null, closed: false }; clients.push(c); return c; }
    function close(c) {
        if (c.closed) return;
        c.closed = true; clients = clients.filter(function (x) { return x !== c; });
        var room = c.code && rooms[c.code];
        if (!room) return;
        if (room.hostConn === c) { room.hostConn = null; room.hostGoneAt = now(); }
        broadcastRoom(room);
        // لاعب طلع وقت التسجيل: لو كل الباقين أرسلوا ننهي الوقت
        if (room.game && c.role === 'player') room.game.checkAllDone();
    }

    function tick() {
        var t = now();
        Object.keys(rooms).forEach(function (code) {
            var room = rooms[code];
            if (!room.hostConn && room.hostGoneAt && t - room.hostGoneAt > HOST_GRACE_MS) return closeRoom(room, 'idle');
            if (room.game) room.game.tick(t);
            if (room.dirty && t - room.lastSend >= LIVE_SEND_MS) sendStates(room);
        });
    }

    function hasRoom(code) { return Object.prototype.hasOwnProperty.call(rooms, String(code)); }

    return { open: open, message: message, close: close, tick: tick, hasRoom: hasRoom, rooms: rooms };
}

module.exports = { createHub: createHub };
