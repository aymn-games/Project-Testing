'use strict';

/**
 * الدقائق المجانية اليومية — لأي حساب ما عنده اشتراك فعّال بعد بدء القفل.
 *
 * - كل حساب ياخذ config.freeDailyMinutes (30 دقيقة) باليوم، وتتجدد 12 بالليل
 *   بتوقيت السعودية (UTC+3). الأدمن والمشترك (حتى بأيام السماح أو التجربة) بدون حد.
 * - الوقت ينحسب بالخادم من مصدرين، والمتداخل ينحسب مرة وحدة لكل حساب:
 *     1. نبضة صفحة اللعبة (auth/game-access-guard.js ← POST /api/subscription/free-tick)
 *        — كل صفحة لعبة فيها الحارس، حتى الألعاب اللي ما تتصل بالبث.
 *     2. اتصال البث من صفحة لعبة أو غرفة الجوالات (websocket/ws-server.js hold/release)
 *        — يضمن الحساب حتى لو النبضة انوقفت.
 * - عند 5 دقائق باقية: تنبيه بالصفحة (الحارس). عند الصفر: الحارس يطلّعه من اللعبة،
 *   والخادم يقطع اتصالات البث (onExhausted) ويرفض أي اتصال جديد (blocked).
 * - منع التحايل: الوقت ينكتب على «مفاتيح» (جدول free_minutes_used: المفتاح + اليوم):
 *     الحساب نفسه 'u:<id>'، وحساباته المربوطة (تيك توك open_id واليوزر، كيك، تويتش)،
 *     والبث اللي متصل فيه 'st:<منصة>:<يوزر>'. المستخدم = أعلى قيمة بين مفاتيحه.
 *     فك الربط وربطه بحساب جديد ما يرجّع الدقائق (المفتاح يبقى لين نهاية اليوم)،
 *     وكل بث له 30 دقيقة باليوم مهما كثرت الحسابات اللي تلعب عليه.
 */

var db = require('../db/database');
var config = require('../config');
var logger = require('../utils/logger');
var subscriptionService = require('./subscription-service');

var MIN_MS = 60 * 1000;
var KSA_OFFSET_MS = 3 * 60 * 60 * 1000;
var WARN_MS = 5 * MIN_MS;
var TICK_MS = 15 * 1000;
/** أقصى مدة تنحسب بين دورتين (لو الخادم تأخر ما تنحسب فجوة كبيرة). */
var MAX_STEP_MS = 60 * 1000;
/** النبضة تبقى «شغّالة» هالمدة بعد آخر وصول (الحارس ينبض كل 30 ثانية). */
var BEAT_TTL_MS = 75 * 1000;

db.exec('CREATE TABLE IF NOT EXISTS free_minutes_used (key TEXT NOT NULL, day TEXT NOT NULL, used_ms INTEGER NOT NULL DEFAULT 0, updated_at INTEGER NOT NULL, PRIMARY KEY (key, day))');

var _now = function () { return Date.now(); };
/** للاختبارات فقط: تثبيت الوقت. */
function _setClock(fn) { _now = fn || function () { return Date.now(); }; }

function limitMs() { return Math.max(0, config.freeDailyMinutes) * MIN_MS; }

/** اليوم بتوقيت السعودية 'YYYY-MM-DD'. */
function dayKey(t) { return new Date(t + KSA_OFFSET_MS).toISOString().slice(0, 10); }
/** وقت التجدد الجاي (12 بالليل بتوقيت السعودية) بالـms. */
function resetAt(t) {
    var d = new Date(t + KSA_OFFSET_MS);
    return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + 1) - KSA_OFFSET_MS;
}

/** مفاتيح الحساب: نفسه + حساباته المربوطة الموثّقة (تيك توك/كيك/تويتش). */
function keysFor(userId) {
    var keys = ['u:' + userId];
    var u = db.prepare('SELECT tiktok_verified, tiktok_open_id, tiktok_username, kick_verified, kick_user_id, twitch_verified, twitch_user_id FROM users WHERE id = ?').get(userId);
    if (!u) return keys;
    if (u.tiktok_verified && u.tiktok_open_id) keys.push('tt:' + u.tiktok_open_id);
    if (u.tiktok_verified && u.tiktok_username) keys.push('st:tiktok:' + String(u.tiktok_username).trim().replace(/^@+/, '').toLowerCase());
    if (u.kick_verified && u.kick_user_id) keys.push('kk:' + u.kick_user_id);
    if (u.twitch_verified && u.twitch_user_id) keys.push('tw:' + u.twitch_user_id);
    return keys;
}
/** مفتاح البث اللي يتصل فيه (تيك توك/كيك/تويتش) — null لغيرها (غرفة الجوالات). */
function streamKey(platform, username) {
    if (platform !== 'tiktok' && platform !== 'kick' && platform !== 'twitch') return null;
    var name = String(username || '').trim().replace(/^@+/, '').toLowerCase();
    return name ? 'st:' + platform + ':' + name : null;
}
/** أعلى استهلاك بين المفاتيح اليوم. */
function usedMs(keys, t) {
    var day = dayKey(t), q = db.prepare('SELECT used_ms FROM free_minutes_used WHERE key = ? AND day = ?');
    return keys.reduce(function (m, k) { var r = q.get(k, day); return Math.max(m, r ? r.used_ms : 0); }, 0);
}
function addUsed(keys, ms, t) {
    var day = dayKey(t), ins = db.prepare('INSERT INTO free_minutes_used (key, day, used_ms, updated_at) VALUES (?, ?, ?, ?) ' +
        'ON CONFLICT(key, day) DO UPDATE SET used_ms = used_ms + excluded.used_ms, updated_at = excluded.updated_at');
    db.transaction(function () { keys.forEach(function (k) { ins.run(k, day, Math.round(ms), t); }); })();
}

/** هل الحد اليومي ينطبق على هالحساب الحين؟ (القفل شغّال، مو أدمن، وبدون اشتراك فعّال) */
function applies(user) {
    if (!user || user.role === 'admin') return false;
    if (!subscriptionService.isEnforced()) return false;
    return !subscriptionService.hasActiveSubscription(user.id);
}

/**
 * حالة الدقائق للعرض (البروفايل، /api/auth/me، الحارس). stream (اختياري) = مفتاح البث
 * اللي بيتصل فيه (streamKey) — ينحسب معه.
 * @returns {{applies: boolean, limitMs?: number, usedMs?: number, remainingMs?: number, resetAt?: number, warn?: boolean}}
 */
function info(user, stream) {
    if (!applies(user)) return { applies: false };
    var keys = keysFor(user.id);
    if (stream) keys.push(stream);
    var t = _now(), lim = limitMs(), used = Math.min(lim, usedMs(keys, t));
    var remaining = Math.max(0, lim - used);
    return { applies: true, limitMs: lim, usedMs: used, remainingMs: remaining, resetAt: resetAt(t), warn: remaining > 0 && remaining <= WARN_MS };
}

/** ممنوع يشغّل الحين؟ (الحد ينطبق وخلصت دقائقه، أو دقائق البث stream) */
function blocked(user, stream) {
    var i = info(user, stream);
    return i.applies && i.remainingMs <= 0;
}

/** رسالة المنع (عربية، تنعرض للمستخدم كما هي). */
function blockedMessage() {
    return 'خلصت دقائقك المجانية اليوم (' + config.freeDailyMinutes + ' دقيقة) — تتجدد الساعة 12 بالليل بتوقيت السعودية. ' +
        'اشترك أو فعّل كود الاشتراك من صفحة حسابي (قسم الاشتراك) عشان تلعب بدون حد.';
}

/* ---------- العدّاد ---------- */

// userId → { user, sources: { key: expiresAt (Infinity = اتصال بث) }, streams: { key: مفتاح البث }, last }
var active = new Map();
var listeners = [];

function track(user) {
    var a = active.get(user.id);
    if (!a) { a = { user: user, sources: {}, streams: {}, last: _now() }; active.set(user.id, a); }
    else a.user = user;
    return a;
}

/** نبضة صفحة لعبة. @returns حالة الدقائق بعد النبضة */
function beat(user, pageKey) {
    if (!user) return { applies: false };
    if (applies(user)) track(user).sources['beat:' + String(pageKey || 'page').slice(0, 80)] = _now() + BEAT_TTL_MS;
    return info(user);
}

/** اتصال بث بدأ (ws-server.js) — ينحسب لين release. stream = مفتاح البث (streamKey) أو null. */
function hold(user, key, stream) {
    if (!user || user.role === 'admin') return;
    var a = track(user);
    a.sources['ws:' + key] = Infinity;
    if (stream) a.streams['ws:' + key] = stream;
}
function release(userId, key) {
    var a = active.get(userId);
    if (a) { delete a.sources['ws:' + key]; delete a.streams['ws:' + key]; }
}

/** يُستدعى لما تخلص دقائق حساب: fn(userId). */
function onExhausted(fn) { listeners.push(fn); }

/**
 * دورة العد: يضيف الوقت لكل حساب عنده مصدر شغّال (مرة وحدة مهما كثرت المصادر)،
 * على كل مفاتيحه. المفتاح المشترك (نفس البث من حسابين) ينحسب مرة بالدورة.
 */
function tick() {
    var t = _now();
    var done = {};
    active.forEach(function (a, userId) {
        var step = Math.min(MAX_STEP_MS, Math.max(0, t - a.last));
        a.last = t;
        var live = false;
        Object.keys(a.sources).forEach(function (k) {
            if (a.sources[k] > t) live = true;
            else delete a.sources[k];
        });
        if (!live) { active.delete(userId); return; }
        try {
            if (!applies(a.user)) return; // اشترك وهو داخل: ما ينحسب
            var keys = keysFor(userId);
            Object.keys(a.streams).forEach(function (k) { if (a.sources[k] && keys.indexOf(a.streams[k]) === -1) keys.push(a.streams[k]); });
            var before = usedMs(keys, t);
            if (before >= limitMs()) { notify(userId); return; }
            var fresh = keys.filter(function (k) { return !done[k]; });
            fresh.forEach(function (k) { done[k] = true; });
            if (fresh.length) addUsed(fresh, step, t);
            if (before + step >= limitMs()) notify(userId);
        } catch (err) { logger.error('FreeMinutes: tick failed for user ' + userId + ':', err); }
    });
}
function notify(userId) {
    logger.log('FreeMinutes: user ' + userId + ' used all free minutes today');
    listeners.forEach(function (fn) { try { fn(userId); } catch (e) { logger.error('FreeMinutes: listener failed:', e); } });
}

var timer = null;
function start() {
    if (timer) return;
    timer = setInterval(tick, TICK_MS);
    if (timer.unref) timer.unref();
}

module.exports = {
    applies: applies,
    info: info,
    blocked: blocked,
    blockedMessage: blockedMessage,
    streamKey: streamKey,
    keysFor: keysFor,
    beat: beat,
    hold: hold,
    release: release,
    onExhausted: onExhausted,
    tick: tick,
    start: start,
    dayKey: dayKey,
    resetAt: resetAt,
    _setClock: _setClock,
    _active: active
};
