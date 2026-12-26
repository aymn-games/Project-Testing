/**
 * صالة الألعاب (لوبي الانتظار) بمحطة سهيل — قبل ما يبدأ المذيع الجولة: كل لاعب يتحرك
 * بجواله، ينط، يتزحلق، ويرمي كور على الباقين. الواجهة بـgames/intruder/lobby-park.js
 * (نفس الثوابت تحت — أي تعديل هنا يتعدّل هناك).
 *
 * الخادم:
 *  - يستقبل موقع كل لاعب (lpos) ويوزعه على الكل 10 مرات بالثانية ({t:'lob'}).
 *  - يستقبل الرمي (lthrow)، يوزعه ({t:'lball'})، ويحسب الإصابة بنفسه ({t:'lhit'})
 *  - يستقبل الحركات التعبيرية (lemo {e}) ويوزعها للكل ({t:'lemo', id, e}) — مرة كل 0.7 ثانية للاعب.
 *    عشان تكون نفسها عند الكل وما أحد يقدر يدّعي إصابة.
 * ما فيه أي أثر على المباراة: كله يتصفّر لما تبدأ الجولة.
 */

'use strict';

var WORLD_W = 2800, WORLD_H = 1600, FLOOR_TOP = 190;
var BALL_SPEED = 950, BALL_LIFE_MS = 750, HIT_R = 58, HIT_MAX_Z = 150, THROW_CD_MS = 550;
var SEND_MS = 100;

function num(v, lo, hi) { v = Number(v); if (!isFinite(v)) return null; return Math.max(lo, Math.min(hi, v)); }

function state(room) {
    if (!room.lob) room.lob = { pos: {}, balls: [], seq: 0, dirty: false, sentAt: 0, lastThrow: {} };
    return room.lob;
}

/** موقع لاعب من جواله. */
function pos(room, id, msg) {
    var x = num(msg.x, 0, WORLD_W), y = num(msg.y, FLOOR_TOP, WORLD_H), z = num(msg.z, 0, 400);
    if (x === null || y === null || z === null) return;
    var L = state(room);
    L.pos[id] = { x: Math.round(x), y: Math.round(y), z: Math.round(z), f: msg.f === -1 ? -1 : 1 };
    L.dirty = true;
}

/** رمي كورة. @returns {object|null} رسالة lball للكل */
function toss(room, id, msg, now) {
    var L = state(room), me = L.pos[id];
    if (!me || now - (L.lastThrow[id] || 0) < THROW_CD_MS) return null;
    var dx = Number(msg.dx), dy = Number(msg.dy), d = Math.hypot(dx, dy);
    if (!isFinite(d) || d < 1e-3) return null;
    dx /= d; dy /= d;
    L.lastThrow[id] = now;
    var b = { id: ++L.seq, by: id, x: me.x, y: me.y, dx: dx, dy: dy, t0: now, c: String(msg.c || '').slice(0, 9) };
    L.balls.push(b);
    return { t: 'lball', id: b.id, by: id, x: b.x, y: b.y, dx: Math.round(dx * 1000) / 1000, dy: Math.round(dy * 1000) / 1000, c: b.c };
}

var EMOTES = { wave: 1, dance: 1, laugh: 1, party: 1, love: 1, angry: 1, clap: 1, sleep: 1 }, EMOTE_CD_MS = 700;

/** حركة تعبيرية (إيموت). @returns {object|null} رسالة lemo للكل */
function emote(room, id, msg, now) {
    var L = state(room), e = String(msg.e || '');
    if (!EMOTES[e] || now - (L.lastEmo && L.lastEmo[id] || 0) < EMOTE_CD_MS) return null;
    if (!L.lastEmo) L.lastEmo = {};
    L.lastEmo[id] = now;
    return { t: 'lemo', id: id, e: e };
}

/**
 * يمشّي الكور ويحسب الإصابات.
 * @returns {{hits: object[], send: object|null}} رسائل الإصابة + رسالة المواقع لو حان وقتها
 */
function tick(room, now) {
    var L = room.lob; if (!L) return { hits: [], send: null };
    var hits = [];
    L.balls = L.balls.filter(function (b) {
        var age = now - b.t0; if (age > BALL_LIFE_MS) return false;
        var k = age / 1000 * BALL_SPEED, bx = b.x + b.dx * k, by = b.y + b.dy * k;
        if (bx < 0 || bx > WORLD_W || by < FLOOR_TOP - 40 || by > WORLD_H + 40) return false;
        var hit = null;
        Object.keys(L.pos).forEach(function (pid) {
            if (hit || pid === b.by) return;
            var p = L.pos[pid];
            if (p.z < HIT_MAX_Z && Math.hypot(p.x - bx, p.y - by) < HIT_R) hit = pid;
        });
        if (!hit) return true;
        hits.push({ t: 'lhit', id: hit, by: b.by, ball: b.id, dx: Math.round(b.dx * 1000) / 1000, dy: Math.round(b.dy * 1000) / 1000 });
        return false;
    });
    var send = null;
    if (L.dirty && now - L.sentAt >= SEND_MS) {
        var p = {};
        Object.keys(L.pos).forEach(function (pid) { var q = L.pos[pid]; p[pid] = [q.x, q.y, q.z, q.f]; });
        send = { t: 'lob', p: p }; L.dirty = false; L.sentAt = now;
    }
    return { hits: hits, send: send };
}

/** لاعب طلع أو انطرد. */
function drop(room, id) { if (room.lob) { delete room.lob.pos[id]; room.lob.dirty = true; } }

/** بداية الجولة: الصالة تتصفّر. */
function reset(room) { room.lob = null; }

/** المواقع الحالية (للي يدخل أو يرجع). */
function snapshot(room) {
    var L = room.lob, p = {};
    if (L) Object.keys(L.pos).forEach(function (pid) { var q = L.pos[pid]; p[pid] = [q.x, q.y, q.z, q.f]; });
    return { t: 'lob', p: p };
}

module.exports = {
    emote: emote, EMOTES: EMOTES, WORLD_W: WORLD_W, WORLD_H: WORLD_H, FLOOR_TOP: FLOOR_TOP, BALL_SPEED: BALL_SPEED, BALL_LIFE_MS: BALL_LIFE_MS,
    pos: pos, toss: toss, tick: tick, drop: drop, reset: reset, snapshot: snapshot
};
