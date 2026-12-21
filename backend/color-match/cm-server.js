/**
 * «طابق اللون» — خادم WebSocket ('/ws/color-match').
 *
 * نفس نموذج «برا السالفة» (coverage/coverage-server.js): شاشة البث تنشئ غرفة برقم من 4 أرقام
 * (نطاق 'colormatch' بـ rooms/room-code-ranges.js)، والجوالات تدخل بالباركود أو الرقم.
 * كل منطق الغرف والمباراة بـ cm-rooms.js و cm-game.js (بدون شبكة)، وهنا بس فك وتغليف إطارات WebSocket.
 *
 * الدخول باسم بس. الحساب اختياري: لو اللاعب داخل بحساب موثّق بتيك توك يوصل يوزره
 * لشاشة البث عشان نقاط المنصة (reportMatchPoints).
 */
'use strict';

var frame = require('../websocket/ws-frame');
var handshake = require('../websocket/ws-handshake');
var logger = require('../utils/logger');
var CodeRanges = require('../rooms/room-code-ranges');
var Rooms = require('./cm-rooms');

var TICK_MS = 100, MAX_MSG = 4 * 1024, SILENT_MS = 75 * 1000;

// حساب الموقع ← {tiktok, name, look}: اليوزر للحسابات الموثّقة بتيك توك بس، والشكل شخصية البروفايل
// المحفوظة (docs/CHARACTERS.md) عشان تطلع بشاشة البث الثري دي (نفس «برا السالفة»)
var _accountOf = function (token) {
    var u = require('../auth/auth-service').validateSession(String(token || ''));
    if (!u) return null;
    var tk = u.tiktok_verified && u.tiktok_username ? String(u.tiktok_username) : null;
    var look = null;
    try { look = require('../collectibles/collectibles-service').getCharacterLook(u.id) || null; } catch (e) { look = null; }
    // صورة الحساب (المرفوعة أو صورة تيك توك) للدائرة جنب راس اللاعب بشاشة البث
    var av = tk ? (u.avatar_image_base64 || u.tiktok_avatar_url || null) : null;
    if (av && (typeof av !== 'string' || av.length > 300000 || !/^(data:image\/|https:\/\/)/.test(av))) av = null;
    // بطاقة الفوز المملوكة المفعّلة (js/agp-win-card.js) — للموثّقين بتيك توك بس، نفس اللي يوصل مع تعليقات البث
    var wc = null;
    if (tk) { try { wc = require('../collectibles/collectibles-service').getWinCardForVerifiedTikTok(tk) || null; } catch (e) { wc = null; } }
    // الإطار والدخولية المفعّلين (لوبي الدخول بشاشة البث — js/agp-player-card.js وjs/agp-entrance.js) — للموثّقين بس، نفس «برا السالفة»
    var fr = null, ent = null;
    if (tk) {
        try { fr = require('../collectibles/collectibles-service').getEquippedFrameForVerifiedTikTok(tk) || null; } catch (e) { fr = null; }
        try { ent = require('../collectibles/collectibles-service').getEquippedEntranceForVerifiedTikTok(tk) || null; } catch (e) { ent = null; }
    }
    return { tiktok: tk, name: String((tk && u.tiktok_display_name) || tk || u.username || '').trim(), look: look, avatar: av, winCard: wc, frame: fr, entrance: ent };
};

// صاحب سجل الصور (ما تتكرر عليه صورة): حساب المذيع لو داخل، وإلا معرّف جهازه
var _ownerOf = function (token, dev) {
    if (token) { var u = null; try { u = require('../auth/auth-service').validateSession(String(token)); } catch (e) { u = null; } if (u && u.id) return 'u:' + u.id; }
    return typeof dev === 'string' && /^[A-Za-z0-9]{16,40}$/.test(dev) ? 'd:' + dev : null;
};

var hub = Rooms.createHub({
    allocate: function (isTaken) { return CodeRanges.allocate('colormatch', isTaken); },
    accountOf: function (t) { return _accountOf(t); },
    ownerOf: function (t, d) { return _ownerOf(t, d); },
    seen: require('./cm-seen'),
    log: function (m) { logger.log(m); }
});

var _sockets = new Set(), _ticker = null;
function ensureTicker() {
    if (_ticker) return;
    _ticker = setInterval(function () {
        var t = Date.now();
        _sockets.forEach(function (s) { if (t - s.lastRx > SILENT_MS) { try { s.socket.destroy(); } catch (e) { } s.done(); } });
        hub.tick();
    }, TICK_MS);
    if (_ticker.unref) _ticker.unref();
}

function handleUpgrade(req, socket) {
    var key = req.headers['sec-websocket-key'];
    if (!key || (req.headers.upgrade || '').toLowerCase() !== 'websocket') { socket.destroy(); return; }
    socket.write(['HTTP/1.1 101 Switching Protocols', 'Upgrade: websocket', 'Connection: Upgrade', 'Sec-WebSocket-Accept: ' + handshake.computeAcceptKey(key), '', ''].join('\r\n'));
    try { socket.setNoDelay(true); } catch (e) { }
    ensureTicker();

    var client = hub.open(function (obj) { socket.write(frame.encodeTextFrame(JSON.stringify(obj))); });
    var entry = { socket: socket, lastRx: Date.now(), done: function () { _sockets.delete(entry); hub.close(client); } };
    _sockets.add(entry);
    var buffer = Buffer.alloc(0);

    socket.on('data', function (chunk) {
        entry.lastRx = Date.now();
        buffer = Buffer.concat([buffer, chunk]);
        if (buffer.length > MAX_MSG * 4) { socket.destroy(); entry.done(); return; }
        var result;
        while ((result = frame.tryDecodeFrame(buffer)) !== null) {
            buffer = buffer.slice(result.bytesConsumed);
            if (result.opcode === frame.OPCODES.CLOSE) { socket.end(); entry.done(); return; }
            if (result.opcode === frame.OPCODES.PING) { socket.write(frame.encodeControlFrame(frame.OPCODES.PONG)); continue; }
            if (result.opcode !== frame.OPCODES.TEXT || result.payload.length > MAX_MSG) continue;
            var msg; try { msg = JSON.parse(result.payload.toString('utf8')); } catch (err) { continue; }
            try { hub.message(client, msg); } catch (err) { logger.error('ColorMatch: message error:', err); }
        }
    });
    socket.on('close', function () { entry.done(); });
    socket.on('error', function () { entry.done(); });
}

/** لزر «دخول غرفة» (rooms/room-lookup-service.js). */
function hasRoom(code) { return hub.hasRoom(code); }

module.exports = { handleUpgrade: handleUpgrade, hasRoom: hasRoom, _hub: hub, _setAccountLookup: function (fn) { _accountOf = fn; } };
