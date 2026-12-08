/**
 * «برا السالفة» — الغرف واللاعبين وتوجيه الرسائل، بدون أي شي خاص بالشبكة.
 *
 * coverage-server.js يلفّه على WebSocket ('/ws/coverage')، ونسخة التجربة المحلية
 * (بدون خادم) تلفّه على BroadcastChannel بالمتصفح — نفس المنطق بالمكانين.
 *
 * createHub(deps) — deps: {allocate(isTaken)→code|null, accountOf(auth)→{uid, name, avatar, tiktok, frame, entrance, look}|null,
 *                          cleanLook(look)→look|null, log, now}
 *   الدخول بحساب الموقع إلزامي (نفس المافيا): الاسم والصورة والإطار والدخولية من الحساب نفسه.
 *   cl = شكل الشخصية: اللي اختاره بمحرر الشخصية بالجوال (ينحفظ ببروفايله من الجوال نفسه)، وإلا المحفوظ بالبروفايل
 *   → { open(sendFn) → client, message(client, msg), close(client), tick(), hasRoom(code), rooms }
 *
 * بروتوكول (JSON، كل رسالة فيها t):
 *   عميل → schema · host {code?,token?,settings?} · peek {code} · ping {k}
 *          join {code,auth,look?} ← welcome {id,key}   (auth إلزامي: بدونه err step 'auth')
 *          resume {code,id,key} · leave · look {look} (يغيّر شكل شخصيته باللوبي) · lchat {text} (شات الانتظار)
 *   اللاعب → act {a: hint|vote|guess, arg}
 *   المذيع → drop {id} (إقصاء اللي ما كتب تلميحه وقت دوره) · settings {settings} (وقت المباراة: الجولات والتلميحات والأوقات بس ← game.adjust) · kick {id} · endStage {seq} · start · again · lobby {reset?} · close
 *          (endStage بمرحلة show = زر «التالي» تحت التلميحات · unmask = «التالي» بعد مشهد برا السالفة · بمرحلة ready = «ابدأ التوزيع» · lobby reset = «مباراة جديدة» تصفّر نقاط الغرفة)
 *   شاشة المذيع السرية (control.html، ما تطلع بالبث):
 *          ctrl {code,token} ← welcome {role:'ctrl', cats} · pick {cat, word?, alt?, custom?, blind?} (word فاضي = عشوائي)
 *          blind = «ألعب معهم»: الكلمة عشوائية، وأسرار المباراة ما توصل حتى لشاشة المذيع لين تخلص
 *          ← ctrl {pick, cur}: اختيار المباراة الجاية، والمباراة الحالية (الكلمتين ومين برا السالفة)
 *   خادم → schema · welcome · room {room} · state {G,now} · err {err} · kicked · lobby · closed · gone · pong
 */
'use strict';

var crypto = require('crypto');
var Settings = require('./coverage-settings');
var Game = require('./coverage-game');
var Words = require('./coverage-words');

var LOOK_COUNT = 12;                 // «رقم الشكل» للي بدون حساب: بذرة الشكل الثابت (oc-looks.js)، وزر «غيّر شكلي» يغيّره
var HOST_GRACE_MS = 30 * 60 * 1000;  // غرفة بدون مذيع متصل أكثر من كذا ← تنقفل
var LIVE_SEND_MS = 250, IDLE_SEND_MS = 1000;
var RECENT_PAIRS = 40;

function rid(n) { return crypto.randomBytes(n || 12).toString('hex'); }
function cleanName(n) { return String(n == null ? '' : n).replace(/[\u0000-\u001f<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, 18); }
/** اسم اللاعب بالغرفة: اسم حسابه، ولو تكرر مع لاعب ثاني نميّزه برقم (نفس المافيا) */
function uniqueName(room, name, self) {
    var base = cleanName(name) || 'لاعب', out = base;
    for (var k = 2; room.players.some(function (q) { return q !== self && q.name.toLowerCase() === out.toLowerCase(); }); k++) out = base.slice(0, 15) + ' ' + k;
    return out;
}
var CHAT_KEEP = 40, CHAT_GAP_MS = 1500;

function createHub(deps) {
    var now = deps.now || Date.now, log = deps.log || function () { };
    var cleanLook = deps.cleanLook || function (l) { return l && typeof l === 'object' && !Array.isArray(l) ? l : null; };
    var rooms = {}, clients = [];

    function send(c, obj) { if (c && !c.closed) { try { c.send(obj); } catch (e) { } } }
    function roomClients(room) { return clients.filter(function (c) { return c.code === room.code && !c.closed; }); }
    function isOnline(room, id) { return roomClients(room).some(function (c) { return c.id === id; }); }
    function freeLook(room, after) {
        var used = room.players.map(function (p) { return p.look; });
        for (var i = 1; i <= LOOK_COUNT; i++) { var l = ((after == null ? -1 : after) + i) % LOOK_COUNT; if (used.indexOf(l) < 0) return l; }
        return Math.floor(Math.random() * LOOK_COUNT);
    }

    function publicRoom(room) {
        var ingame = room.game ? room.game.G.players.map(function (p) { return p.id; }) : [];
        return {
            code: room.code, started: room.started, settings: room.settings, minPlayers: Settings.MIN_ROOM,   // اللوبي يحتاج 4، وعدد برا السالفة ينحد بعدد اللاعبين بنافذة «إعدادات المباراة»
            hostOnline: !!room.hostConn, matches: room.matches, scores: room.scores,
            players: room.players.map(function (p) { return { id: p.id, name: p.name, look: p.look, cl: p.cl || null, avatar: p.avatar || null, frame: p.frame || null, entrance: p.entrance || null, tiktok: p.tiktok || null, online: isOnline(room, p.id), inGame: ingame.indexOf(p.id) >= 0 }; }),
            chat: room.chat.slice(-CHAT_KEEP)
        };
    }
    function broadcastRoom(room) { var msg = { t: 'room', room: publicRoom(room) }; roomClients(room).forEach(function (c) { send(c, msg); }); sendCtrl(room); }

    /** شاشة المذيع السرية بس: الكلمة الجاية، وأسرار المباراة الحالية. ما توصل لشاشة البث ولا للاعبين. */
    function ctrlView(room) {
        var G = room.game && room.game.G;
        // المذيع يلعب معهم: ولا سر من المباراة يطلع (الكلمة ولا مين برا السالفة) لين تخلص — حتى لو طفّى الخيار بنصها
        if (G && G.blind && !G.result) return { t: 'ctrl', pick: room.pick, cur: { mid: G.mid, blind: true, cat: G.cat, stage: G.stage ? G.stage.k : null } };
        return {
            t: 'ctrl', pick: room.pick,
            cur: G ? { mid: G.mid, cat: G.cat, word: G.word, alt: G.alt, stage: G.stage ? G.stage.k : null, round: G.round, rounds: G.rounds, part: G.part, parts: G.parts,
                outs: G.players.filter(function (p) { return p.out; }).map(function (p) { return p.name; }), fromHost: !!G.fromHost } : null
        };
    }
    function sendCtrl(room) {
        var cs = roomClients(room).filter(function (c) { return c.role === 'ctrl'; });
        if (!cs.length) return;
        var msg = ctrlView(room); room.ctrlKey = JSON.stringify(msg);
        cs.forEach(function (c) { send(c, msg); });
    }

    function sendStates(room) {
        if (!room.game) return;
        var t = now(), cache = {};
        roomClients(room).forEach(function (c) {
            if (!c.id || c.role === 'ctrl') return;
            var key = c.role === 'host' ? 'host' : c.id;
            send(c, { t: 'state', now: t, G: cache[key] || (cache[key] = room.game.view(key)) });
        });
        room.lastSend = t; room.dirty = false;
        if (room.game.G.stage && room.ctrlStage !== room.game.G.stage.seq) { room.ctrlStage = room.game.G.stage.seq; sendCtrl(room); }
    }

    function createRoom() {
        var code = deps.allocate(function (c) { return !!rooms[c]; });
        if (!code) return null;
        var room = { code: code, token: rid(16), settings: Settings.validate({}), players: [], started: false, game: null, hostConn: null, hostGoneAt: 0, dirty: false, lastSend: 0, matches: 0, scores: {}, recent: [], pick: { cat: 'all', word: null, blind: false }, chat: [], chatN: 0 };
        rooms[code] = room;
        log('Coverage: room ' + code + ' created');
        return room;
    }
    function closeRoom(room, reason) {
        roomClients(room).forEach(function (c) { if (c.role !== 'host') send(c, { t: 'closed', reason: reason || '' }); c.code = null; c.id = null; });
        delete rooms[room.code];
        log('Coverage: room ' + room.code + ' closed (' + (reason || '') + ')');
    }

    function startGame(room) {
        var roster = room.players.map(function (p) { return { id: p.id, name: p.name, look: p.look, cl: p.cl || null, tiktok: p.tiktok }; });
        // اختيار المذيع من شاشته: الفئة تبقى لين يغيّرها، والكلمة لمباراة وحدة بس
        var chosen = room.pick.word && !room.pick.blind ? Words.resolvePick(room.pick.word) : null;
        if (chosen && chosen.err) chosen = null;
        room.game = Game.createGame(roster, Object.assign({}, room.settings, { cat: room.pick.cat || 'all' }), {
            now: now, recent: room.recent, pick: chosen, intro: room.matches ? 'short' : 'long',
            // كل كلمة تطلع بأي جولة تنحفظ عشان ما تتكرر بالمباريات الجاية
            onPair: function (key) { room.recent.push(key); if (room.recent.length > RECENT_PAIRS) room.recent.shift(); },
            isOnline: function (id) { return isOnline(room, id); },
            onChange: function () { room.dirty = true; onGameChange(room); }
        });
        room.game.G.fromHost = !!chosen; room.game.G.blind = !!room.pick.blind;
        room.pick.word = null;
        room.started = true; room.dirty = true; room.scored = false;
        broadcastRoom(room); sendStates(room);
    }
    // نقاط الغرفة التراكمية (عبر المباريات) تنحسب مرة وحدة لما تخلص المباراة
    function onGameChange(room) {
        var G = room.game && room.game.G;
        if (!G || room.scored || !G.result) return;
        room.scored = true; room.matches++;
        Object.keys(G.result.points).forEach(function (id) { room.scores[id] = (room.scores[id] || 0) + G.result.points[id]; });
        broadcastRoom(room);
    }
    function toLobby(room) {
        room.game = null; room.started = false;
        roomClients(room).forEach(function (c) { if (c.role === 'player') send(c, { t: 'lobby' }); });
        broadcastRoom(room);
    }
    function attach(c, room, role, id) {
        c.code = room.code; c.role = role; c.id = id;
        if (role === 'host') { if (room.hostConn && room.hostConn !== c) send(room.hostConn, { t: 'gone', reason: 'host-elsewhere' }); room.hostConn = c; room.hostGoneAt = 0; }
    }

    function message(c, msg) {
        var t = msg && msg.t, room = c.code ? rooms[c.code] : null;
        if (t === 'ping') return send(c, { t: 'pong', k: msg.k, now: now() });
        if (t === 'schema') return send(c, { t: 'schema', schema: Settings.SCHEMA, lobby: Settings.LOBBY, live: Settings.LIVE });

        if (t === 'host') {
            var r = msg.code && rooms[msg.code];
            if (!(r && msg.token && r.token === msg.token)) r = createRoom();
            if (!r) return send(c, { t: 'err', err: 'الغرف ممتلئة الحين، جرّب بعد شوي' });
            if (msg.settings && !r.started) r.settings = Settings.validate(msg.settings);
            attach(c, r, 'host', 'host');
            send(c, { t: 'welcome', role: 'host', id: 'host', code: r.code, token: r.token });
            broadcastRoom(r); if (r.game) sendStates(r);
            return;
        }
        if (t === 'ctrl') {
            var cr = rooms[String(msg.code || '')];
            if (!(cr && msg.token && cr.token === msg.token)) return send(c, { t: 'err', err: 'رابط شاشة المذيع انتهى أو غلط', step: 'ctrl' });
            c.code = cr.code; c.role = 'ctrl'; c.id = 'ctrl';
            send(c, { t: 'welcome', role: 'ctrl', id: 'ctrl', code: cr.code, cats: Words.CATEGORIES.map(function (x) { return { id: x.id, n: x.n, pairs: x.pairs }; }) });
            send(c, { t: 'room', room: publicRoom(cr) }); send(c, ctrlView(cr));
            return;
        }
        if (t === 'peek') {
            var pr = rooms[String(msg.code || '')];
            if (!pr) return send(c, { t: 'peek', ok: false, err: 'الغرفة غير موجودة' });
            c.code = pr.code; c.role = 'peek'; c.id = null;
            return send(c, { t: 'peek', ok: true, room: publicRoom(pr) });
        }
        if (t === 'join') {
            var jr = rooms[String(msg.code || '')];
            if (!jr) return send(c, { t: 'err', err: 'الغرفة غير موجودة', step: 'code' });
            // الدخول بحساب الموقع إلزامي (نفس المافيا)، والاسم والصورة والإطار والدخولية من الحساب نفسه
            var acc = null; try { acc = msg.auth && deps.accountOf ? deps.accountOf(msg.auth) : null; } catch (e) { acc = null; }
            if (!acc || !acc.uid) return send(c, { t: 'err', err: 'لازم تسجّل دخول بحساب الموقع عشان تلعب', step: 'auth' });
            var look = cleanLook(msg.look) || acc.look || null;
            var mine = jr.players.find(function (q) { return q.uid === String(acc.uid); });
            if (mine) {   // نفس الحساب من جهاز ثاني (أو رجع للصفحة) ← يكمل بنفس اللاعب، والقديم يطلع
                if (!jr.started) { mine.name = uniqueName(jr, acc.name, mine); if (look) mine.cl = look; }
                mine.avatar = acc.avatar || null; mine.frame = acc.frame || null; mine.entrance = acc.entrance || null; mine.tiktok = acc.tiktok || null;
                clients.forEach(function (o) { if (o !== c && o.code === jr.code && o.id === mine.id) { send(o, { t: 'gone', reason: 'elsewhere' }); o.code = null; o.id = null; } });
                attach(c, jr, 'player', mine.id);
                send(c, { t: 'welcome', role: 'player', id: mine.id, key: mine.key, code: jr.code });
                broadcastRoom(jr); if (jr.game) sendStates(jr);
                return;
            }
            if (jr.players.length >= jr.settings.maxPlayers) return send(c, { t: 'err', err: 'الغرفة ممتلئة' });
            var p = { id: 'p' + rid(5), key: rid(16), uid: String(acc.uid), name: uniqueName(jr, acc.name, null), look: freeLook(jr), cl: look,
                tiktok: acc.tiktok || null, avatar: acc.avatar || null, frame: acc.frame || null, entrance: acc.entrance || null };
            jr.players.push(p); attach(c, jr, 'player', p.id);
            send(c, { t: 'welcome', role: 'player', id: p.id, key: p.key, code: jr.code });
            broadcastRoom(jr); if (jr.game) sendStates(jr);
            return;
        }
        if (t === 'resume') {
            var rr = rooms[String(msg.code || '')], rp = rr && rr.players.find(function (q) { return q.id === msg.id && q.key === msg.key; });
            if (!rp) return send(c, { t: 'gone', reason: rr ? 'kicked' : 'closed' });
            // نفس اللاعب من تبويب ثاني ← القديم يطلع
            clients.forEach(function (o) { if (o !== c && o.code === rr.code && o.id === rp.id) { send(o, { t: 'gone', reason: 'elsewhere' }); o.code = null; o.id = null; } });
            attach(c, rr, 'player', rp.id);
            send(c, { t: 'welcome', role: 'player', id: rp.id, key: rp.key, code: rr.code });
            broadcastRoom(rr); if (rr.game) sendStates(rr);
            return;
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
        if (t === 'look' && c.role === 'player') {
            var me = room.players.find(function (q) { return q.id === c.id; });
            if (!me || room.started) return;
            var nl = cleanLook(msg.look);
            if (nl) me.cl = nl; else me.look = freeLook(room, me.look);
            return broadcastRoom(room);
        }
        if (t === 'lchat' && c.role === 'player') {
            // شات الانتظار باللوبي (قبل بداية المباراة) — نفس المافيا
            var who = room.players.find(function (q) { return q.id === c.id; }), tn = now();
            var text = String(msg.text == null ? '' : msg.text).replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, 140);
            if (!who || room.started || !text || (who.lastChat && tn - who.lastChat < CHAT_GAP_MS)) return;
            who.lastChat = tn; room.chatN++;
            room.chat.push({ n: room.chatN, from: who.id, text: text, at: tn });
            if (room.chat.length > CHAT_KEEP) room.chat.shift();
            return broadcastRoom(room);
        }
        if (t === 'act' && c.role === 'player') {
            if (!room.game) return;
            var res = room.game.act(c.id, String(msg.a || ''), typeof msg.arg === 'string' ? msg.arg.slice(0, 200) : null);
            if (res && res.err) send(c, { t: 'err', err: res.err });
            room.game.tick(now());
            return;
        }

        if (t === 'pick' && c.role === 'ctrl') {
            var cat = String(msg.cat || 'all');
            if (cat !== 'all' && !Words.CATEGORIES.some(function (x) { return x.id === cat; })) cat = 'all';
            var w = null, blind = msg.blind == null ? !!room.pick.blind : !!msg.blind;
            if (msg.word && blind) return send(c, { t: 'err', err: 'طفّ «ألعب معهم» عشان تختار الكلمة' });
            if (msg.word) {
                var req = { cat: cat, word: msg.word, alt: msg.alt, custom: !!msg.custom }, rp = Words.resolvePick(req);
                if (rp.err) return send(c, { t: 'err', err: rp.err });
                w = { cat: cat, word: rp.word, alt: rp.alt, custom: !!msg.custom };
            }
            room.pick = { cat: cat, word: w, blind: blind };
            return sendCtrl(room);
        }

        if (!isHost) return;
        if (t === 'settings') {
            // وقت المباراة: بس الجولات والتلميحات والأوقات (Settings.LIVE)، وتنحفظ بالغرفة للمباراة الجاية بعد
            if (room.started) {
                if (!room.game) return;
                var live = {}, src = msg.settings || {};
                Settings.LIVE.forEach(function (k) { live[k] = src[k] != null ? src[k] : room.settings[k]; });
                var ok = Settings.validate(Object.assign({}, room.settings, live)), patch = {};
                Settings.LIVE.forEach(function (k) { patch[k] = ok[k]; room.settings[k] = ok[k]; });
                room.game.adjust(patch);
                return broadcastRoom(room);
            }
            room.settings = Settings.validate(msg.settings); return broadcastRoom(room);
        }
        if (t === 'kick') {
            var kid = String(msg.id || '');
            room.players = room.players.filter(function (q) { return q.id !== kid; });
            clients.forEach(function (o) { if (o.code === room.code && o.id === kid) { send(o, { t: 'kicked' }); o.code = null; o.id = null; } });
            if (room.game) room.game.remove(kid);
            return broadcastRoom(room);
        }
        if (t === 'drop') {   // ❌ إقصاء لاعب ما كتب وقت دوره: من المباراة كلها (ونقاطها)، ويبقى بالغرفة
            if (!room.game) return;
            var dr = room.game.drop(String(msg.id || ''));
            if (dr && dr.err) send(c, { t: 'err', err: dr.err });
            return;
        }
        if (t === 'endStage') { if (room.game) room.game.endStage(msg.seq); return; }
        if (t === 'start' || t === 'again') {
            // ما نبدأ مباراة فوق مباراة شغالة (ضغطات مكررة أو تأخر الشبكة)
            if (room.game && room.game.G.stage.k !== 'over') return;
            if (t === 'start' && room.started) return;
            var need = Settings.minPlayers(room.settings);
            if (room.players.length < need) return send(c, { t: 'err', err: 'تحتاج ' + need + ' لاعبين على الأقل' });
            if (t === 'again') room.scores = {};   // «إعادة بنفس اللاعبين»: كل النقاط والحسبة تبدأ من صفر
            return startGame(room);
        }
        if (t === 'lobby') {
            // «مباراة جديدة»: رجوع للوبي ونقاط الغرفة تبدأ من صفر (و«كمّل بنفس اللاعبين» = again)
            if (msg.reset) { room.scores = {}; room.matches = 0; }
            return toLobby(room);
        }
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
            try { room.game.tick(t); } catch (err) { log('Coverage: tick error: ' + (err && err.stack || err)); }
            var gap = t - room.lastSend, live = room.game.G.stage.k !== 'over';
            if ((room.dirty && gap >= 120) || gap >= (live ? LIVE_SEND_MS * 4 : IDLE_SEND_MS * 3)) sendStates(room);
        });
    }

    function hasRoom(code) { return Object.prototype.hasOwnProperty.call(rooms, String(code || '')); }

    return { open: open, message: message, close: close, tick: tick, hasRoom: hasRoom, rooms: rooms };
}

module.exports = { createHub: createHub, LOOK_COUNT: LOOK_COUNT };
