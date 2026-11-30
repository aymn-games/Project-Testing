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
 * - الجدول free_minutes_usage (user_id + اليوم بتوقيت السعودية).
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

db.exec('CREATE TABLE IF NOT EXISTS free_minutes_usage (user_id INTEGER NOT NULL, day TEXT NOT NULL, used_ms INTEGER NOT NULL DEFAULT 0, updated_at INTEGER NOT NULL, PRIMARY KEY (user_id, day))');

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

function usedMs(userId, t) {
    var r = db.prepare('SELECT used_ms FROM free_minutes_usage WHERE user_id = ? AND day = ?').get(userId, dayKey(t));
    return r ? r.used_ms : 0;
}
function addUsed(userId, ms, t) {
    db.prepare('INSERT INTO free_minutes_usage (user_id, day, used_ms, updated_at) VALUES (?, ?, ?, ?) ' +
        'ON CONFLICT(user_id, day) DO UPDATE SET used_ms = used_ms + excluded.used_ms, updated_at = excluded.updated_at')
        .run(userId, dayKey(t), Math.round(ms), t);
}

/** هل الحد اليومي ينطبق على هالحساب الحين؟ (القفل شغّال، مو أدمن، وبدون اشتراك فعّال) */
function applies(user) {
    if (!user || user.role === 'admin') return false;
    if (!subscriptionService.isEnforced()) return false;
    return !subscriptionService.hasActiveSubscription(user.id);
}

/**
 * حالة الدقائق للعرض (البروفايل، /api/auth/me، الحارس).
 * @returns {{applies: boolean, limitMs?: number, usedMs?: number, remainingMs?: number, resetAt?: number, warn?: boolean}}
 */
function info(user) {
    if (!applies(user)) return { applies: false };
    var t = _now(), lim = limitMs(), used = Math.min(lim, usedMs(user.id, t));
    var remaining = Math.max(0, lim - used);
    return { applies: true, limitMs: lim, usedMs: used, remainingMs: remaining, resetAt: resetAt(t), warn: remaining > 0 && remaining <= WARN_MS };
}

/** ممنوع يشغّل الحين؟ (الحد ينطبق وخلصت دقائقه) */
function blocked(user) {
    var i = info(user);
    return i.applies && i.remainingMs <= 0;
}

/** رسالة المنع (عربية، تنعرض للمستخدم كما هي). */
function blockedMessage() {
    return 'خلصت دقائقك المجانية اليوم (' + config.freeDailyMinutes + ' دقيقة) — تتجدد الساعة 12 بالليل بتوقيت السعودية. ' +
        'اشترك أو فعّل كود الاشتراك من صفحة حسابي (قسم الاشتراك) عشان تلعب بدون حد.';
}

/* ---------- العدّاد ---------- */

// userId → { user, sources: { key: expiresAt (Infinity = اتصال بث) }, last }
var active = new Map();
var listeners = [];

function track(user) {
    var a = active.get(user.id);
    if (!a) { a = { user: user, sources: {}, last: _now() }; active.set(user.id, a); }
    else a.user = user;
    return a;
}

/** نبضة صفحة لعبة. @returns حالة الدقائق بعد النبضة */
function beat(user, pageKey) {
    if (!user) return { applies: false };
    if (applies(user)) track(user).sources['beat:' + String(pageKey || 'page').slice(0, 80)] = _now() + BEAT_TTL_MS;
    return info(user);
}

/** اتصال بث بدأ (ws-server.js) — ينحسب لين release. */
function hold(user, key) {
    if (!user || user.role === 'admin') return;
    track(user).sources['ws:' + key] = Infinity;
}
function release(userId, key) {
    var a = active.get(userId);
    if (a) delete a.sources['ws:' + key];
}

/** يُستدعى لما تخلص دقائق حساب: fn(userId). */
function onExhausted(fn) { listeners.push(fn); }

/** دورة العد: يضيف الوقت لكل حساب عنده مصدر شغّال (مرة وحدة مهما كثرت المصادر). */
function tick() {
    var t = _now();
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
            var before = usedMs(userId, t);
            if (before >= limitMs()) { notify(userId); return; }
            addUsed(userId, step, t);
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
