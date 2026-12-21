/**
 * «المافيا» — خادم الرومات والمباريات (WebSocket على '/ws/mafia').
 *
 * نفس نموذج «الدخيل» (station/station-server.js): شاشة البث تنشئ روم برقم من
 * 4 أرقام، والجوالات تدخل بالرقم (QR)، والخادم يملك حالة المباراة
 * (mafia-game.js) ويرسل لكل طرف نسخته المفلترة. المذيع راوي وليس لاعباً.
 *
 * بروتوكول (JSON، كل رسالة فيها t):
 *   عميل → host {code?,token?,settings?} إنشاء روم أو رجوع المذيع لرومه
 *   عميل → peek {code}                  شاشة الدخول: معلومات الروم
 *   عميل → schema                       مخطط الإعدادات (شاشة الإعدادات قبل إنشاء الروم)
 *   عميل → join {code,look,auth}        دخول لاعب ← welcome {id,key}
 *                                       (auth = توكن حساب الموقع — إلزامي. الاسم والصورة والإطار من الحساب،
 *                                        والموثّق بتيك توك تنحسب له النقاط)
 *   عميل → resume {code,id,key} · leave · look {look} · lchat {text} (شات الانتظار، باللوبي) · ping {k}
 *   اللاعب → act {a,arg}   a: kill|recruit|card ('كرت|هدف' أو 'none')|protect|inspect|vote|confirm (تأكيد الاختيار: نهائي)|chat ('city|district|mafia' + '|' + النص)
 *   المذيع → settings {settings} · kick {id} · endStage · nextShot · start · again · lobby · close
 *   خادم → welcome · room {room} · state {G,now} · err {err} · kicked · lobby · closed · gone · pong
 */
'use strict';

var crypto = require('crypto');
var frame = require('../websocket/ws-frame');
var handshake = require('../websocket/ws-handshake');
var logger = require('../utils/logger');
var CodeRanges = require('../rooms/room-code-ranges');
var Settings = require('./mafia-settings');
var Game = require('./mafia-game');
var Village = require('./mafia-village');
/** المحرك حسب النظام اللي اختاره المذيع: «القرية» (النظام الجديد) أو الحالي */
// أقل نسخة صفحات نقبلها (MafiaNet.V بـgames/mafia/mafia-net.js — ترسل مع caps). 2 = النسختين، والليل بنفس الوقت، وشاشة جوال القرية
var MIN_CLIENT_V = 2;
function engineFor(settings) { return settings && settings.system === 'village' ? Village : Game; }

// حدود ملامح الشخصية (لازم تطابق اللوحات في games/mafia/mafia-looks.js)
var LOOK_CUSTOM = { skin: 1, hairC: 1, shirt: 1, pants: 1, shoeC: 1, lipC: 1, eyeC: 1 }, LOOK_HEX = /^#[0-9a-f]{6}$/i;
var LOOK_OPTIONAL = { bottom: 5, shoes: 6, shoeC: 8, face: 512, lipC: 8, eyeC: 8 };   // القطعة السفلية، الحذاء ولونه (اختيارية؛ الغلط ينشال) — نفس collectibles-service.js
var LOOK_LIMITS = { skin: 6, hair: 13, hairC: 8, shirt: 12, pants: 6, outfit: 17, accs: 16384, girl: 2 };   // girl = 0 ولد · 1 بنت   // outfit = نوع اللبس (OUTFITS)، accs = الزينة المفعّلة (bitmask على ACCS) بـmafia-looks.js
var ACC_N = 14, ACC_COLORS = 10;   // accC = لون كل زينة (ACCS.length و ACC_C.length بـmafia-looks.js)
var HOST_GRACE_MS = 30 * 60 * 1000;
var TICK_MS = 100, LIVE_SEND_MS = 250, IDLE_SEND_MS = 1000;
var MAX_MSG = 8 * 1024;
// تعليق الشات بالجوالات: الجوال البطيء أو اللي رجع من الخلفية كانت التحديثات تتكدس له (كل state نسخة كاملة)
// فيوصله الشات متأخر أكثر وأكثر. الحين لو عنده تحديثات ما انرسلت بعد نتخطاه (اللي بعدها يحمل كل شي)،
// ولو تكدس عليه كثير أو ما وصلنا منه شي مدة طويلة (العميل يرسل ping كل 8 ثواني، والمتصفح بالخلفية ممكن يأخرها لدقيقة) نقفل اتصاله ويرجع باتصال جديد.
var SLOW_BYTES = 256 * 1024, STUCK_BYTES = 4 * 1024 * 1024, SILENT_MS = 75 * 1000;
// أقل فاصل بين تحديثين وقت النشاط (شات/اختيارات): يجمع التغييرات بدل نسخة مع كل رسالة. وحالة ما تغيّرت ما تنعاد إلا كل HEARTBEAT_MS
var BURST_GAP_MS = 300, BIG_BURST_GAP_MS = 600, HEARTBEAT_MS = 5000;

var _rooms = {};
var _clients = {};
// الحفظ في SQLite (mafia-store): الروم والمباراة ترجع بعد إعادة تشغيل السيرفر (نشر جديد على Render).
// مجمّع: مرة كل SAVE_MS بالأكثر لكل روم، وكل شي معلّق ينكتب عند SIGTERM. _store = null ← بدون حفظ (الاختبارات، أو القاعدة ما اشتغلت)
var SAVE_MS = 2000;
var _store = null, _sigHooked = false;
var _validateSession = function (token) { return require('../auth/auth-service').validateSession(String(token || '')); };
// الإطار المفعّل بحساب اللاعب (لحسابات تيك توك الموثّقة) — نفس مصدر بطاقات اللوبي بباقي الألعاب
// «وش الجديد بالمافيا» يطلع لكل حساب مرة وحدة (محفوظ بحسابه). إعلان جديد = غيّر المفتاح (ونفس المفتاح بـjoin.html)
var NEWS_KEY = 'mafia-news-2026-11';
var _seen = require('../notices/seen-notices');
function newsFor(uid) { return !_seen.hasSeen(uid, NEWS_KEY); }
var _frameOf = function (tiktok) { return require('../collectibles/collectibles-service').getEquippedFrameForVerifiedTikTok(tiktok); };

function rid(n) { return crypto.randomBytes(n || 12).toString('hex'); }
function cleanName(n) { return String(n == null ? '' : n).replace(/[\u0000-\u001f<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, 24); }
// اسم ما يبان (حروف مخفية بس — مثل «ㅤ» الكوري أو المسافة الصفرية) نعتبره فاضي. أي حرف أو رمز يبان (حتى «.» أو حرف واحد) اسم صالح
var INVISIBLE = /[\s\u00AD\u115F\u1160\u180E\u200B-\u200F\u202A-\u202E\u2060-\u206F\u2800\u3164\uFEFF\uFFA0]/g;
function visibleName(n) { var c = cleanName(n); return c.replace(INVISIBLE, '').length ? c : ''; }
function cleanLook(l) {
    var o = {};
    Object.keys(LOOK_LIMITS).forEach(function (k) {
        // لون مخصّص "#rrggbb" (من البروفايل) — نفس mafia-looks.js (CUSTOM_KEYS)
        if (LOOK_CUSTOM[k] && l && typeof l[k] === 'string' && LOOK_HEX.test(l[k])) { o[k] = l[k].toLowerCase(); return; }
        var v = Math.floor(Number(l && l[k]));
        o[k] = isFinite(v) && v >= 0 && v < LOOK_LIMITS[k] ? v : Math.floor(Math.random() * (k === 'outfit' ? 14 : LOOK_LIMITS[k]));   // العشوائي بدون لبس المهن (14 محقق، 15 طبيب) عشان ما يلخبط الأدوار
    });
    // الزينة: لو ما وصلت (شكل قديم) نحوّل acc القديم أو بدون، وألوانها أرقام داخل اللوحة
    if (!(l && l.girl != null)) o.girl = [1, 2, 3].indexOf(o.hair) >= 0 ? 1 : 0;   // شكل قديم بدون ولد/بنت: من التسريحة (مو عشوائي)
    var am = Math.floor(Number(l && l.accs));
    if (!(l && l.accs != null)) { var old = Math.floor(Number(l && l.acc)); o.accs = old >= 1 && old <= 6 ? 1 << (old - 1) : 0; }
    else if (!(isFinite(am) && am >= 0 && am < LOOK_LIMITS.accs)) o.accs = 0;   // قيمة غلط ← بدون زينة (مو زينة عشوائية كثيرة)
    var cs = l && Array.isArray(l.accC) ? l.accC : [];
    o.accC = [];
    for (var i = 0; i < ACC_N; i++) { if (typeof cs[i] === 'string' && LOOK_HEX.test(cs[i])) { o.accC.push(cs[i].toLowerCase()); continue; } var c = Math.floor(Number(cs[i])); o.accC.push(isFinite(c) && c >= 0 && c < ACC_COLORS ? c : -1); }
    Object.keys(LOOK_OPTIONAL).forEach(function (k) {
        if (!l || l[k] == null) return;
        if (LOOK_CUSTOM[k] && typeof l[k] === 'string' && LOOK_HEX.test(l[k])) { o[k] = l[k].toLowerCase(); return; }
        var v = Math.floor(Number(l[k]));
        if (isFinite(v) && v >= 0 && v < LOOK_OPTIONAL[k]) o[k] = v;
    });
    return o;
}

function send(client, obj) {
    if (!client || client.closed) return;
    try { client.socket.write(frame.encodeTextFrame(JSON.stringify(obj))); } catch (err) { logger.error('Mafia: write failed:', err); }
}
function roomClients(room) { return Object.keys(_clients).map(function (k) { return _clients[k]; }).filter(function (c) { return c.code === room.code; }); }
function isOnline(room, id) { return roomClients(room).some(function (c) { return c.id === id && !c.closed; }); }

function publicRoom(room) {
    return {
        code: room.code, started: room.started, settings: room.settings, minPlayers: Settings.minPlayers(room.settings),
        hostOnline: !!room.hostConn,
        players: room.players.map(function (p) { return { id: p.id, name: p.name, look: p.look, tiktok: p.tiktok, avatar: p.avatar, frame: p.frame, online: isOnline(room, p.id) }; }),
        chat: room.lobbyChat.slice(-40)
    };
}
function broadcastRoom(room) { markSave(room); var msg = { t: 'room', room: publicRoom(room) }; roomClients(room).forEach(function (c) { send(c, msg); }); sendAvatars(room); }

// صورة بروفايل اللاعب بالموقع (المرفوعة أو صورة تيك توك المحفوظة) — لشاشة المذيع بس (اللوبي وشاشة الفوز)،
// وترسل مرة وحدة لكل لاعب بدل ما تتكرر مع كل تحديث
function profilePhoto(uid) {
    try { var row = require('../db/database').prepare('SELECT avatar_image_base64 FROM users WHERE id = ?').get(uid); return (row && row.avatar_image_base64) || null; } catch (e) { return null; }
}
// الاسم الظاهر بحساب الموقع (display_name — يتعدّل من صفحة البروفايل). validateSession ما يرجعه، فنقراه هنا
var _siteNameOf = function (uid) {
    try { var row = require('../db/database').prepare('SELECT display_name FROM users WHERE id = ?').get(uid); return (row && String(row.display_name || '').trim()) || null; } catch (e) { return null; }
};
function sendAvatars(room) {
    var h = room.hostConn; if (!h || h.closed) return;
    h.avSent = h.avSent || {};
    var map = {}, any = false;
    room.players.forEach(function (p) { if (p.photo && h.avSent[p.id] !== p.photo.length) { map[p.id] = p.photo; h.avSent[p.id] = p.photo.length; any = true; } });
    if (any) send(h, { t: 'avatars', map: map });
}

/**
 * نسخة الحالة لكل طرف — بس لو تغيّر فيها شي من آخر مرة انرسلت له (أو مرت HEARTBEAT_MS).
 * قبل كانت كل رسالة شات (حتى بشات المافيا/الأطباء السري) أو اختيار بالليل يرسل نسخة كاملة (10–20KB)
 * لكل الجوالات لين 10 مرات بالثانية؛ مع مافيا/أطباء/محققين أكثر يكثر الشات السري والاختيارات،
 * فالجوال على بيانات الجوال يتكدس عليه وينقطع («جاري إعادة الاتصال») والشات يعلق.
 * الحين المواطن ما يوصله شي لما المافيا يكتبون بسرهم، والوقت يتزامن من ping/pong.
 */
function sendStates(room) {
    if (!room.game) return;
    var now = Date.now(), cache = {};
    roomClients(room).forEach(function (c) {
        if (!c.id || c.closed) return;
        if (backlogged(c)) return;
        var e = cache[c.id];
        if (!e) {
            var vw = room.game.view(c.id), chat = vw.chat || [];
            e = cache[c.id] = { chat: chat, ns: chat.map(function (m) { return m.n; }), rest: JSON.stringify(Object.assign({}, vw, { chat: undefined })), full: null };
            e.key = e.rest + '|' + e.ns.join(',');
        }
        if (e.key === c.lastView && now - (c.lastViewAt || 0) < HEARTBEAT_MS) return;
        var out = chatDelta(c, e);
        if (out == null) out = (e.full || (e.full = JSON.stringify(Object.assign(JSON.parse(e.rest), { chat: e.chat })))) + '}';
        try { c.socket.write(frame.encodeTextFrame('{"t":"state","now":' + now + ',"G":' + out)); c.lastView = e.key; c.lastViewAt = now; c.chatNs = e.ns; } catch (err) { }
    });
    room.lastSend = now; room.dirty = false;
}

/**
 * الشات بالتحديثات: بدل ما نعيد آخر 120 رسالة مع كل تحديث (أغلب حجم التحديث)، نرسل الرسائل الجديدة بس (chatAdd)
 * والجوال يضيفها على اللي عنده (mafia-net.js). يشتغل بس للصفحات اللي تدعمه (caps)، ولو اللي عند الجوال
 * مو نفس اللي انرسل له (رسالة انحذفت من نظره، أو اتصال جديد) نرسل الشات كامل. يرجع نهاية الرسالة، أو null = كامل.
 */
function chatDelta(c, e) {
    var prev = c.chatNs;
    if (!c.chatDelta || !prev) return null;
    var prevMax = prev.length ? prev[prev.length - 1] : 0, i = e.chat.length;
    while (i > 0 && e.chat[i - 1].n > prevMax) i--;
    if (i > prev.length) return null;
    for (var j = 0; j < i; j++) if (e.ns[j] !== prev[prev.length - i + j]) return null;
    return e.rest + ',"chatAdd":' + JSON.stringify(e.chat.slice(i)) + ',"chatLen":' + e.chat.length + ',"chatBase":' + prevMax + '}';
}

/** العميل عنده بيانات ما انرسلت بعد؟ نتخطاه هالمرة، ولو تكدس عليه كثير نقفل اتصاله (العميل يرجع لحاله). */
function backlogged(c) {
    var w = (c.socket && c.socket.writableLength) || 0;
    if (w > STUCK_BYTES) { try { c.socket.destroy(); } catch (e) { } return true; }
    return w > SLOW_BYTES;
}

/** رسالة شات معادة بعد انقطاع (نفس cid) وصلت قبل؟ ← تنتجاهل عشان ما تتكرر. */
function dupChat(room, client, cid) {
    if (typeof cid !== 'string' || !cid) return false;
    var p = room.players.find(function (q) { return q.id === client.id; });
    if (!p) return false;
    p._cids = p._cids || [];
    if (p._cids.indexOf(cid) >= 0) return true;
    p._cids.push(cid); if (p._cids.length > 40) p._cids.shift();
    return false;
}

// ---- الحفظ والترجيع
function markSave(room) { if (_store && room) room.saveDirty = true; }
// صورة البروفايل (Data URL كبير) والحقول المؤقتة (_cids/_lastChat) ما تنحفظ — الصورة ترجع من الحساب بعد الترجيع
function serializeRoom(room) {
    return {
        v: 1, code: room.code, token: room.token, settings: room.settings, started: room.started,
        lobbyChat: room.lobbyChat, lobbyChatN: room.lobbyChatN || 0,
        players: room.players.map(function (p) { return { id: p.id, key: p.key, uid: p.uid, name: p.name, look: p.look, tiktok: p.tiktok || null, avatar: p.avatar || null, frame: p.frame || null }; }),
        game: room.game ? room.game.serialize() : null, savedAt: Date.now()
    };
}
function flushSave(room, force) {
    if (!_store || !room.saveDirty || _rooms[room.code] !== room) return;
    var now = Date.now(); if (!force && now - (room.savedAt || 0) < SAVE_MS) return;
    room.savedAt = now; room.saveDirty = false;
    try { _store.save(room.code, serializeRoom(room)); } catch (err) { logger.error('Mafia: save failed for ' + room.code + ':', err); }
}
function flushAll() { Object.keys(_rooms).forEach(function (code) { flushSave(_rooms[code], true); }); }
function restoreRoom(o) {
    if (!o || o.v !== 1 || typeof o.code !== 'string' || _rooms[o.code]) return false;
    // المذيع ما رجع خلال مهلته (نفس HOST_GRACE_MS) ← الروم منتهية
    if (!o.savedAt || Date.now() - o.savedAt > HOST_GRACE_MS) return false;
    var room = { code: o.code, token: o.token, settings: Settings.validate(o.settings || {}), players: [], lobbyChat: o.lobbyChat || [], lobbyChatN: o.lobbyChatN || 0, started: false, game: null, hostConn: null, hostGoneAt: Date.now(), dirty: true, lastSend: 0 };
    room.players = (o.players || []).map(function (p) { var q = Object.assign({}, p); q.photo = q.uid != null ? _photoOf(q.uid) : null; return q; });
    if (o.started && o.game) {
        room.game = engineFor(room.settings).createGame(null, room.settings, { onChange: function () { room.dirty = true; markSave(room); } }, o.game);
        room.started = true;
    }
    _rooms[room.code] = room;
    return true;
}
/** عند تشغيل السيرفر (ws-server): نرجّع الرومات المحفوظة، ونكتب الحفظ المعلّق عند الإيقاف */
function boot() {
    if (!_store) { try { _store = require('./mafia-store').createStore(require('../db/database')); } catch (err) { logger.error('Mafia: store unavailable:', err); return; } }
    var rows = [], n = 0;
    try { rows = _store.loadAll(); } catch (err) { logger.error('Mafia: load failed:', err); }
    // كل روم لحالها: صف تالف ما يوقف رجوع الباقي
    rows.forEach(function (o) {
        try { if (restoreRoom(o)) n++; else if (o && typeof o.code === 'string' && !_rooms[o.code]) _store.remove(o.code); }
        catch (err) { logger.error('Mafia: restore failed for ' + (o && o.code) + ':', err); try { _store.remove(o.code); } catch (e) { } }
    });
    if (n) { logger.log('Mafia: restored ' + n + ' rooms'); ensureTicker(); }
    if (!_sigHooked) {
        _sigHooked = true;
        process.once('SIGTERM', function () { try { flushAll(); } catch (e) { } process.kill(process.pid, 'SIGTERM'); });
    }
}

function createRoom() {
    // رقم من نطاق المافيا (rooms/room-code-ranges.js) عشان خانة «رقم الغرفة» بالرئيسية توصل للعبة الصح
    var code = CodeRanges.allocate('mafia', function (c) { return !!_rooms[c]; });
    if (!code) return null;
    var room = { code: code, token: rid(16), settings: Settings.validate({}), players: [], lobbyChat: [], started: false, game: null, hostConn: null, hostGoneAt: 0, dirty: false, lastSend: 0 };
    _rooms[code] = room;
    logger.log('Mafia: room ' + code + ' created');
    return room;
}

function closeRoom(room, reason) {
    roomClients(room).forEach(function (c) { if (c.role !== 'host') send(c, { t: 'closed', reason: reason || '' }); c.code = null; c.id = null; });
    delete _rooms[room.code];
    if (_store) { try { _store.remove(room.code); } catch (err) { logger.error('Mafia: store remove failed:', err); } }
    logger.log('Mafia: room ' + room.code + ' closed (' + (reason || '') + ')');
}

function startGame(room) {
    room.game = engineFor(room.settings).createGame(room.players.map(function (p) { return { id: p.id, name: p.name, look: p.look, tiktok: p.tiktok }; }), room.settings, {
        onChange: function () { room.dirty = true; markSave(room); }
    });
    room.started = true; room.dirty = true;
    broadcastRoom(room); sendStates(room);
}

function toLobby(room) {
    room.game = null; room.started = false;
    roomClients(room).forEach(function (c) { if (c.role === 'player') send(c, { t: 'lobby' }); });
    broadcastRoom(room);
}

function attach(client, room, role, id) {
    client.code = room.code; client.role = role; client.id = id;
    if (role === 'host') { if (room.hostConn && room.hostConn !== client) send(room.hostConn, { t: 'gone', reason: 'host-elsewhere' }); room.hostConn = client; room.hostGoneAt = 0; }
}

/**
 * حساب الموقع (إلزامي للدخول) ← {uid, name, avatar, tiktok, frame}، أو null لو الجلسة مو صالحة.
 * tiktok (للنقاط) والإطار لحسابات تيك توك الموثّقة فقط.
 */
function accountOf(auth) {
    if (!auth) return null;
    var u;
    try { u = _validateSession(auth); } catch (err) { logger.error('Mafia: auth check failed:', err); return null; }
    if (!u) return null;
    var tk = u.tiktok_verified && u.tiktok_username ? String(u.tiktok_username) : null, fr = null;
    if (tk) { try { fr = _frameOf(tk) || null; } catch (err) { logger.error('Mafia: frame lookup failed:', err); } }
    // الاسم (بالشات واللوبي وفوق الشخصية): الاسم الظاهر بحساب الموقع أول (اللاعب يعدّله من صفحة البروفايل ويبي يشوفه باللعبة)،
    // وبعده الاسم الظاهر بتيك توك (للحسابات الموثّقة)، وبعده اليوزر. أول اسم مو فاضي بعد التنظيف هو اللي ينعرض
    // («لاعب» بس لو ما فيه أي اسم أبداً). اسم تيك توك يتكمّل من البروفايل العام بالخلفية لو ما فيه اسم بالموقع — enrichPlayer
    var siteName = _siteNameOf(u.id);
    var name = [siteName, tk ? u.tiktok_display_name : null, tk, u.username].map(visibleName).filter(function (x) { return x.length > 0; })[0] || '';   // حرف أو نقطة ينعرض كما هو
    return { uid: String(u.id), name: name, hasSiteName: !!visibleName(siteName), hasTkName: !!u.tiktok_display_name, tkAvatarUrl: tk ? u.tiktok_avatar_url || null : null, avatar: tk ? '/api/public/streamer-avatar?u=' + encodeURIComponent(tk) : null, tiktok: tk, frame: fr };   // روابط صور تيك توك تنتهي، فنستخدم الصورة المحفوظة عند الخادم
}

// ---- تكملة اسم وصورة تيك توك اللي ناقصة بالحساب (مرة وحدة لكل يوزر بكل تشغيل للسيرفر)
// بعض الحسابات الموثّقة ما عندها اسم بروفايل أو صورة محفوظة (رابط صورة تيك توك انتهى)، فنجيبها من
// صفحة البروفايل العامة بالخلفية، ونحفظ الصورة بالحساب، ونحدّث بطاقة اللاعب باللوبي.
var _enriched = new Set();
var _photoOf = profilePhoto;
var _profileFetcher = function (tk) {
    var auth = require('../auth/auth-service');
    return auth.fetchPublicProfileHtml(tk).then(function (html) {
        var title = auth.extractProfileDisplayNameFromHtml(html) || '';
        var name = String(title).replace(/\s*\|\s*TikTok.*$/i, '').replace(/\s*\(@[^)]*\)\s*$/, '').trim();
        return { name: name || null, avatar: auth.extractProfileAvatarFromHtml(html) || null };
    });
};
function enrichPlayer(room, p, acc) {
    if (!p.tiktok || _enriched.has(p.tiktok.toLowerCase())) return;
    var db, row;
    try { db = require('../db/database'); row = db.prepare('SELECT avatar_image_base64 IS NOT NULL AS hasAv FROM users WHERE id = ?').get(acc.uid); } catch (e) { return; }
    var needAv = !(row && row.hasAv), needName = !acc.hasTkName;
    if (!needAv && !needName) return;
    _enriched.add(p.tiktok.toLowerCase());
    Promise.resolve().then(function () { return _profileFetcher(p.tiktok); }).then(function (prof) {
        if (!prof) return;
        var jobs = [];
        if (needName && prof.name) {
            try { db.prepare('UPDATE users SET tiktok_display_name = ? WHERE id = ? AND tiktok_display_name IS NULL').run(prof.name, acc.uid); } catch (e) { }
            if (!room.started && !acc.hasSiteName) { var nm = visibleName(prof.name); if (nm.length >= 1 && !room.players.some(function (q) { return q !== p && q.name.toLowerCase() === nm.toLowerCase(); })) p.name = nm; }   // اسم الموقع له الأولوية
        }
        if (needAv && prof.avatar) jobs.push(require('../auth/tiktok-avatar-sync').saveAvatarIfMissing(acc.uid, prof.avatar).then(function (ok) { if (ok) { p.avatar = p.avatar.split('&v=')[0] + '&v=' + Date.now(); if (!p.tkPhoto) p.photo = _photoOf(acc.uid) || p.photo; } }));
        return Promise.all(jobs).then(function () { if (_rooms[room.code] === room) broadcastRoom(room); });
    }).catch(function (err) { logger.error('Mafia: TikTok profile fetch failed for ' + p.tiktok + ': ' + (err && err.message)); });
}

// ---- صورة اللاعب (بالشات وفوق الشخصية وشاشة الفوز): لو الحساب مربوط بتيك توك = صورة حساب تيك توك أولاً،
// وإلا (أو لو ما انجابت) = صورة البروفايل بالموقع (p.photo من البداية)، وإلا الشخصية المرسومة بالمتصفح.
// صورة تيك توك تنجاب بالخلفية (رابطها المحفوظ، ولو انتهى من البروفايل العام) كـData URL، وتوصل لشاشة البث بـ'avatars'
var _tkPhotoOf = function (url, tk) {
    var stats = require('../stats/live-session-stats');
    return stats.cachedAvatar(url).then(function (a) {
        return a || _profileFetcher(tk).then(function (prof) { return prof && prof.avatar ? stats.cachedAvatar(prof.avatar) : null; });
    });
};
function tiktokPhoto(room, p, acc) {
    if (!p.tiktok) return;
    Promise.resolve().then(function () { return _tkPhotoOf(acc.tkAvatarUrl, p.tiktok); }).then(function (d) {
        if (!d || !/^data:image\//.test(d) || d === p.photo) return;
        p.photo = d; p.tkPhoto = true;
        if (_rooms[room.code] === room) broadcastRoom(room);
    }).catch(function (err) { logger.error('Mafia: TikTok photo failed for ' + p.tiktok + ': ' + (err && err.message)); });
}

/** اسم اللاعب بالروم: اسم الحساب (أو «لاعب» لو فاضي)، ولو تكرر مع لاعب ثاني نميّزه برقم */
function uniqueName(room, name, self) {
    var base = name || 'لاعب', out = base;
    for (var k = 2; room.players.some(function (q) { return q !== self && q.name.toLowerCase() === out.toLowerCase(); }); k++) out = base.slice(0, 21) + ' ' + k;
    return out;
}

function onMessage(client, msg) {
    var t = msg && msg.t, room = client.code ? _rooms[client.code] : null;

    if (t === 'ping') return send(client, { t: 'pong', k: msg.k, now: Date.now() });
    // الصفحة تدعم الشات بالإضافات (chatAdd) — وresync لو اللي عندها ما يطابق: الشات الكامل بالتحديث الجاي
    if (t === 'caps') { client.chatDelta = !!msg.chatDelta; client.v = Number(msg.v) || 0; return; }
    // صفحة قديمة (بالكاش من قبل آخر تحديث) تعرض شاشة غلط، مثل جوال يطلع له تصميم نسخة ألعاب أيمن وهو بالنسخة المعروفة:
    // ما ندخّلها، ونقول لها تتحدّث. الصفحات الجديدة تتحدّث لحالها (reload)، والقديمة تعرض الرسالة بشاشة رقم الروم
    if ((t === 'host' || t === 'join' || t === 'resume') && !(client.v >= MIN_CLIENT_V)) {
        send(client, { t: 'reload' });
        return send(client, { t: 'err', err: 'صفحة اللعبة قديمة — حدّث الصفحة (اسحب الصفحة لتحت أو اضغط تحديث) وادخل من جديد', step: 'code' });
    }
    if (t === 'resync') { client.chatNs = null; client.lastView = null; if (room) room.dirty = true; return; }

    if (t === 'schema') return send(client, { t: 'schema', schema: Settings.SCHEMA, village: Settings.VILLAGE_SCHEMA, villageRoles: Settings.VILLAGE_ROLES });
    if (t === 'host') {
        var r = msg.code && _rooms[msg.code];
        if (!(r && msg.token && r.token === msg.token)) r = createRoom();
        if (!r) return send(client, { t: 'err', err: 'كل الرومات مشغولة، جرّب بعد شوي' });
        // إعدادات شاشة الإعدادات تنطبق قبل البداية بس
        if (msg.settings && !r.started) r.settings = Settings.validate(msg.settings);
        attach(client, r, 'host', 'host');
        send(client, { t: 'welcome', role: 'host', id: 'host', code: r.code, token: r.token, schema: Settings.SCHEMA, villageRoles: Settings.VILLAGE_ROLES });
        broadcastRoom(r); if (r.game) sendStates(r);
        return;
    }
    if (t === 'peek') {
        var pr = _rooms[String(msg.code || '')];
        if (!pr) return send(client, { t: 'peek', ok: false, err: 'ما لقينا روم بهالرقم' });
        client.code = pr.code; client.role = 'peek'; client.id = null;
        return send(client, { t: 'peek', ok: true, room: publicRoom(pr) });
    }
    if (t === 'join') {
        var jr = _rooms[String(msg.code || '')]; if (!jr) return send(client, { t: 'err', err: 'الروم انقفل', step: 'code' });
        if (jr.started) return send(client, { t: 'err', err: 'المباراة بدأت، انتظر الجولة الجاية' });
        // الدخول بحساب الموقع إلزامي، والاسم والصورة والإطار من الحساب نفسه
        var acc = accountOf(msg.auth);
        if (!acc) return send(client, { t: 'err', err: 'لازم تسجّل دخول بحساب الموقع عشان تلعب', step: 'auth' });
        var mine = jr.players.find(function (q) { return q.uid === acc.uid; });
        if (mine) {   // نفس الحساب من جهاز ثاني (أو رجع بعد ما عدّل اسمه بالموقع) ← يكمل بنفس اللاعب، واسمه يتحدّث لو المباراة ما بدأت
            if (!jr.started) mine.name = uniqueName(jr, acc.name, mine);
            mine.look = cleanLook(msg.look || mine.look); mine.avatar = acc.avatar; mine.frame = acc.frame; if (!mine.tkPhoto) mine.photo = _photoOf(acc.uid) || mine.photo;
            tiktokPhoto(jr, mine, acc);
            roomClients(jr).forEach(function (c) { if (c.id === mine.id && c !== client) { send(c, { t: 'gone', reason: 'elsewhere' }); c.code = null; c.id = null; } });
            attach(client, jr, 'player', mine.id);
            send(client, { t: 'welcome', role: 'player', id: mine.id, key: mine.key, code: jr.code, tiktok: mine.tiktok, news: newsFor(mine.uid) });
            return broadcastRoom(jr);
        }
        if (jr.players.length >= jr.settings.maxPlayers) return send(client, { t: 'err', err: 'الروم ممتلئ' });
        var name = uniqueName(jr, acc.name, null);
        var p = { id: 'p' + rid(5), key: rid(16), uid: acc.uid, name: name, look: cleanLook(msg.look), tiktok: acc.tiktok, avatar: acc.avatar, frame: acc.frame, photo: _photoOf(acc.uid) };
        jr.players.push(p); attach(client, jr, 'player', p.id);
        enrichPlayer(jr, p, acc);
        tiktokPhoto(jr, p, acc);
        send(client, { t: 'welcome', role: 'player', id: p.id, key: p.key, code: jr.code, tiktok: acc.tiktok, news: newsFor(acc.uid) });
        broadcastRoom(jr);
        return;
    }
    if (t === 'resume') {
        var rr = _rooms[String(msg.code || '')], rp = rr && rr.players.find(function (q) { return q.id === msg.id && q.key === msg.key; });
        if (!rp) return send(client, { t: 'gone', reason: rr ? 'kicked' : 'closed' });
        attach(client, rr, 'player', rp.id);
        send(client, { t: 'welcome', role: 'player', id: rp.id, key: rp.key, code: rr.code, tiktok: rp.tiktok, news: newsFor(rp.uid) });
        broadcastRoom(rr); if (rr.game) sendStates(rr);
        return;
    }
    if (t === 'news-seen') {   // اللاعب قفل «وش الجديد» ← ما يطلع له مرة ثانية أبداً
        var nr = client.code && _rooms[client.code], np = nr && nr.players.find(function (q) { return q.id === client.id; });
        if (np && np.uid) _seen.markSeen(np.uid, NEWS_KEY);
        return;
    }

    if (!room || !client.id) return;
    var isHost = client.role === 'host' && room.hostConn === client;

    if (t === 'leave') {
        if (client.role === 'player') {
            room.players = room.players.filter(function (q) { return q.id !== client.id; });
            if (room.game) room.game.remove(client.id);
            client.code = null; client.id = null; broadcastRoom(room);
        }
        return;
    }
    if (t === 'lchat') {
        // شات الانتظار (قبل بداية المباراة) — الشات العام للمدينة حسب القواعد
        var who = room.players.find(function (q) { return q.id === client.id; }), now = Date.now();
        var text = String(msg.text == null ? '' : msg.text).replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, 140);
        if (!who || room.started || !text || (who._lastChat && now - who._lastChat < 1500)) return;
        if (dupChat(room, client, msg.cid)) return;
        who._lastChat = now;
        room.lobbyChatN = (room.lobbyChatN || 0) + 1;
        room.lobbyChat.push({ n: room.lobbyChatN, from: who.id, text: text, at: now });
        if (room.lobbyChat.length > 60) room.lobbyChat.shift();
        return broadcastRoom(room);
    }
    if (t === 'look') {
        var mine = room.players.find(function (q) { return q.id === client.id; });
        if (!mine || room.started) return;
        mine.look = cleanLook(msg.look);
        return broadcastRoom(room);
    }
    if (t === 'act') {
        if (!room.game || client.role !== 'player') return;
        var arg = msg.arg;
        if (typeof arg === 'string') arg = arg.slice(0, 200); else arg = null;
        if (msg.a === 'chat' && dupChat(room, client, msg.cid)) return;
        room.game.act(client.id, String(msg.a || ''), arg);
        return;
    }

    if (!isHost) return;
    if (t === 'settings') { if (room.started) return; room.settings = Settings.validate(msg.settings); return broadcastRoom(room); }
    if (t === 'kick') {
        var kid = String(msg.id || '');
        room.players = room.players.filter(function (q) { return q.id !== kid; });
        roomClients(room).forEach(function (c) { if (c.id === kid) { send(c, { t: 'kicked' }); c.code = null; c.id = null; } });
        if (room.game) room.game.remove(kid);
        return broadcastRoom(room);
    }
    if (t === 'endStage') { if (room.game) room.game.endStage(); return; }
    if (t === 'nextShot') { if (room.game && room.game.nextShot) room.game.nextShot(); return; }   // نظام القرية: «التالي ⏭» بين مشاهد الصبح
    if (t === 'start' || t === 'again') {
        if (room.players.length < Settings.minPlayers(room.settings)) return send(client, { t: 'err', err: 'تحتاج ' + Settings.minPlayers(room.settings) + ' لاعبين على الأقل لهالإعدادات' });
        return startGame(room);
    }
    if (t === 'lobby') return toLobby(room);
    if (t === 'close') return closeRoom(room, 'host-exit');
}

function removeClient(id) {
    var c = _clients[id]; if (!c) return;
    c.closed = true; delete _clients[id];
    var room = c.code && _rooms[c.code];
    if (room && room.hostConn === c) { room.hostConn = null; room.hostGoneAt = Date.now(); broadcastRoom(room); }
    else if (room && c.role === 'player' && c.id) broadcastRoom(room);
}

var _lastSweep = 0;
/** اتصالات ميتة (جوال طلع من المتصفح بدون ما يقفل الاتصال): ما وصلنا منها شي من SILENT_MS ← نقفلها. */
function sweepSilent(now) {
    if (now - _lastSweep < 5000) return;
    _lastSweep = now;
    Object.keys(_clients).forEach(function (k) {
        var c = _clients[k];
        if (c && now - (c.lastRx || 0) > SILENT_MS) { try { c.socket.destroy(); } catch (e) { } removeClient(k); }
    });
}

function tickAll() {
    var now = Date.now();
    sweepSilent(now);
    Object.keys(_rooms).forEach(function (code) {
        var room = _rooms[code];
        if (!room.hostConn && room.hostGoneAt && now - room.hostGoneAt > HOST_GRACE_MS) return closeRoom(room, 'host-timeout');
        flushSave(room, false);
        if (!room.game) return;
        try { room.game.tick(now); } catch (err) { logger.error('Mafia: tick error:', err); }
        // الرومات الكبيرة (لين 200 لاعب): نجمع التغييرات بدل ما نرسل نسخة لكل لاعب مع كل رسالة شات
        var gap = now - room.lastSend, live = room.game.G.phase === 'dawn', minGap = room.players.length > 40 ? BIG_BURST_GAP_MS : BURST_GAP_MS;
        if ((room.dirty && gap >= minGap) || gap >= (live ? LIVE_SEND_MS : IDLE_SEND_MS)) sendStates(room);
    });
}
var _ticker = null;
function ensureTicker() { if (!_ticker) { _ticker = setInterval(tickAll, TICK_MS); if (_ticker.unref) _ticker.unref(); } }

function handleUpgrade(req, socket) {
    var key = req.headers['sec-websocket-key'];
    if (!key || (req.headers.upgrade || '').toLowerCase() !== 'websocket') { socket.destroy(); return; }
    socket.write(['HTTP/1.1 101 Switching Protocols', 'Upgrade: websocket', 'Connection: Upgrade', 'Sec-WebSocket-Accept: ' + handshake.computeAcceptKey(key), '', ''].join('\r\n'));
    try { socket.setNoDelay(true); } catch (e) { }
    ensureTicker();

    var id = 'mf_' + Date.now().toString(36) + '_' + rid(3);
    var client = _clients[id] = { socket: socket, code: null, role: null, id: null, closed: false, lastRx: Date.now() };
    var buffer = Buffer.alloc(0);

    socket.on('data', function (chunk) {
        client.lastRx = Date.now();
        buffer = Buffer.concat([buffer, chunk]);
        if (buffer.length > MAX_MSG * 4) { socket.destroy(); removeClient(id); return; }
        var result;
        while ((result = frame.tryDecodeFrame(buffer)) !== null) {
            buffer = buffer.slice(result.bytesConsumed);
            if (result.opcode === frame.OPCODES.CLOSE) { socket.end(); removeClient(id); return; }
            if (result.opcode === frame.OPCODES.PING) { socket.write(frame.encodeControlFrame(frame.OPCODES.PONG)); continue; }
            if (result.opcode !== frame.OPCODES.TEXT || result.payload.length > MAX_MSG) continue;
            var msg; try { msg = JSON.parse(result.payload.toString('utf8')); } catch (err) { continue; }
            try { onMessage(client, msg); } catch (err) { logger.error('Mafia: message error:', err); }
        }
    });
    socket.on('close', function () { removeClient(id); });
    socket.on('error', function () { removeClient(id); });
}

/** لزر «دخول غرفة» (rooms/room-lookup-service.js): فيه روم مافيا مفتوحة بهالرقم؟ الروم المقفلة تنحذف من _rooms فما تنحسب. */
function hasRoom(code) { return Object.prototype.hasOwnProperty.call(_rooms, String(code || '')); }

module.exports = { handleUpgrade: handleUpgrade, hasRoom: hasRoom, boot: boot, _rooms: _rooms, _setStore: function (s) { _store = s; }, _flushAll: flushAll, _setProfileFetcher: function (fn) { _profileFetcher = fn; }, _setPhotoLookup: function (fn) { _photoOf = fn; }, _setSiteNameLookup: function (fn) { _siteNameOf = fn; }, _setTikTokPhotoLookup: function (fn) { _tkPhotoOf = fn; }, _enriched: _enriched, _setSessionValidator: function (fn) { _validateSession = fn; }, _setFrameLookup: function (fn) { _frameOf = fn; }, _setSeenStore: function (s) { _seen = s; }, NEWS_KEY: NEWS_KEY };
