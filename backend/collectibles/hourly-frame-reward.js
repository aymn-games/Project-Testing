'use strict';

/**
 * كود إطار مجاني كل ساعة ونص بث — للستريمر المشترك.
 *
 * - الساعة = وقت المباريات المكتملة (نفس ساعات البث الرسمية، streamer-hours.js
 *   recordMatchTime). كل ما يتجمّع للستريمر 90 دقيقة (INTERVAL_MS) باليوم ينطلع له كود إطار.
 * - المشترك = اشتراك حقيقي فعّال (أو مفتوح/معلّق) — يوم التجربة المجاني ما ينحسب.
 * - الإطار: واحد يختاره الأدمن (لوحة الإدارة ← الأكواد ← «كود كل ساعة بث»).
 * - الحد اليومي: الأدمن يحدده، ويتصفّر 12 بالليل بتوقيت السعودية. الوقت الزايد
 *   بعد الحد ما ينحفظ لليوم الجاي.
 * - الكود كود إطار عادي (frame_codes) — الستريمر يسترده لحسابه، أو ينسخه ويعطيه
 *   أي أحد يسترده من خانة الأكواد، أو يمنحه مباشرة لعضو بفريقه.
 * - الإشعار: notified_at = NULL يعني الستريمر ما شافه؛ يرجع مع رد نهاية المباراة
 *   (/api/points/round-complete) فيطلع إشعار بصفحة اللعبة، وبعدها ينعلّم مشاف.
 */

var db = require('../db/database');
var logger = require('../utils/logger');
var collectibles = require('./collectibles-service');

// المدة اللازمة لكل كود: ساعة ونص من وقت المباريات.
var INTERVAL_MS = 90 * 60 * 1000;
var KSA_OFFSET_MS = 3 * 60 * 60 * 1000;
var SETTINGS_KEY = 'hourly_frame_reward';
var DEFAULT_DAILY_CAP = 5;
var MAX_DAILY_CAP = 24;

db.exec(
    'CREATE TABLE IF NOT EXISTS hourly_frame_progress (user_id INTEGER NOT NULL, day TEXT NOT NULL, carry_ms INTEGER NOT NULL DEFAULT 0, issued INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (user_id, day));' +
    'CREATE TABLE IF NOT EXISTS hourly_frame_codes (code TEXT PRIMARY KEY, user_id INTEGER NOT NULL, day TEXT NOT NULL, created_at INTEGER NOT NULL, notified_at INTEGER);' +
    'CREATE INDEX IF NOT EXISTS idx_hourly_frame_codes_user ON hourly_frame_codes(user_id, created_at);'
);

var _now = function () { return Date.now(); };
/** للاختبارات فقط: تثبيت الوقت. */
function _setClock(fn) { _now = fn || function () { return Date.now(); }; }

function ksaDay(t) { return new Date(t + KSA_OFFSET_MS).toISOString().slice(0, 10); }

function getConfig() {
    var row = db.prepare('SELECT value FROM app_settings WHERE key = ?').get(SETTINGS_KEY);
    var cfg = {};
    try { cfg = row ? JSON.parse(row.value) || {} : {}; } catch (e) { cfg = {}; }
    var cap = Math.floor(Number(cfg.dailyCap));
    return {
        enabled: Boolean(cfg.enabled),
        frame: typeof cfg.frame === 'string' ? cfg.frame : '',
        dailyCap: cap >= 1 && cap <= MAX_DAILY_CAP ? cap : DEFAULT_DAILY_CAP
    };
}

function parseFrame(key) {
    var i = String(key || '').indexOf(':');
    if (i < 1) return null;
    return { frameType: key.slice(0, i), frameRef: key.slice(i + 1) };
}

function frameKnown(key) {
    var f = parseFrame(key);
    return Boolean(f) && collectibles.listAllFramesForChoice().some(function (x) { return x.frameType === f.frameType && x.frameRef === f.frameRef; });
}

/** @returns {{success: boolean, config?: Object, error?: string}} */
function setConfig(input) {
    input = input || {};
    var cap = Math.floor(Number(input.dailyCap));
    if (!(cap >= 1 && cap <= MAX_DAILY_CAP)) return { success: false, error: 'invalid_daily_cap' };
    var frame = String(input.frame || '');
    if (frame && !frameKnown(frame)) return { success: false, error: 'unknown_frame' };
    var enabled = Boolean(input.enabled);
    if (enabled && !frame) return { success: false, error: 'no_frame' };
    var cfg = { enabled: enabled, frame: frame, dailyCap: cap };
    db.prepare('INSERT INTO app_settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').run(SETTINGS_KEY, JSON.stringify(cfg));
    return { success: true, config: cfg };
}

/** مشترك فعلي: اشتراك فعّال أو مفتوح أو معلّق، ومو يوم التجربة. */
function isSubscriber(userId) {
    var row = db.prepare('SELECT ends_at, open_ended, paused_at, is_trial FROM streamer_subscriptions WHERE user_id = ?').get(userId);
    if (!row || row.is_trial) return false;
    return Boolean(row.open_ended) || Boolean(row.paused_at) || _now() < row.ends_at;
}

/**
 * تُستدعى بعد تسجيل وقت مباراة للستريمر. تضيف الوقت لرصيد اليوم وتطلع كود
 * لكل ساعة كاملة (لين الحد اليومي).
 * @returns {string[]} الأكواد الجديدة
 */
function onMatchTime(userId, recordedMs) {
    var ms = Math.max(0, Math.floor(Number(recordedMs) || 0));
    if (!userId || !ms) return [];
    var cfg = getConfig();
    if (!cfg.enabled || !cfg.frame) return [];
    var f = parseFrame(cfg.frame);
    if (!f || !isSubscriber(userId)) return [];
    var t = _now(), day = ksaDay(t), codes = [];
    db.transaction(function () {
        db.prepare('INSERT OR IGNORE INTO hourly_frame_progress (user_id, day) VALUES (?, ?)').run(userId, day);
        var p = db.prepare('SELECT carry_ms, issued FROM hourly_frame_progress WHERE user_id = ? AND day = ?').get(userId, day);
        if (p.issued >= cfg.dailyCap) return;
        var carry = p.carry_ms + ms, issued = p.issued;
        while (carry >= INTERVAL_MS && issued < cfg.dailyCap) {
            var r = collectibles.generateFrameCodes(f.frameType, f.frameRef, 1, 'كود ساعة بث — ستريمر #' + userId);
            if (!r.success) { logger.error('Hourly frame reward: code generation failed: ' + r.error); break; }
            db.prepare('INSERT INTO hourly_frame_codes (code, user_id, day, created_at) VALUES (?, ?, ?, ?)').run(r.codes[0], userId, day, t);
            codes.push(r.codes[0]);
            carry -= INTERVAL_MS; issued++;
        }
        if (issued >= cfg.dailyCap) carry = 0; // الزايد بعد الحد ما ينحفظ
        db.prepare('UPDATE hourly_frame_progress SET carry_ms = ?, issued = ? WHERE user_id = ? AND day = ?').run(carry, issued, userId, day);
    })();
    if (codes.length) logger.log('Hourly frame reward: ' + codes.length + ' code(s) for user ' + userId);
    return codes;
}

function frameInfo(frameType, frameRef) {
    var f = collectibles.listAllFramesForChoice().filter(function (x) { return x.frameType === frameType && x.frameRef === String(frameRef); })[0];
    return f ? { imageFilename: f.imageFilename, displayNameAr: f.displayNameAr } : { imageFilename: '', displayNameAr: '' };
}

function rowToCode(r) {
    return {
        code: r.code,
        createdAt: r.created_at,
        frame: Object.assign({ frameType: r.frame_type, frameRef: r.frame_ref }, frameInfo(r.frame_type, r.frame_ref)),
        burned: Boolean(r.burned_at),
        redeemed: Boolean(r.redeemed_at),
        redeemedBySelf: Boolean(r.redeemed_at) && r.redeemed_by === r.user_id,
        redeemedBy: r.redeemed_at && r.redeemed_by !== r.user_id ? { customId: r.custom_id || null, name: r.display_name || r.username || null } : null
    };
}

var LIST_SQL =
    'SELECT h.code, h.user_id, h.created_at, c.frame_type, c.frame_ref, c.redeemed_by, c.redeemed_at, c.burned_at, u.custom_id, u.display_name, u.username ' +
    'FROM hourly_frame_codes h JOIN frame_codes c ON c.code = h.code LEFT JOIN users u ON u.id = c.redeemed_by ';

/** أكواد الستريمر (بروفايله) + تقدّم اليوم. */
function listForUser(userId) {
    var cfg = getConfig();
    var p = db.prepare('SELECT carry_ms, issued FROM hourly_frame_progress WHERE user_id = ? AND day = ?').get(userId, ksaDay(_now())) || { carry_ms: 0, issued: 0 };
    var f = parseFrame(cfg.frame);
    return {
        codes: db.prepare(LIST_SQL + 'WHERE h.user_id = ? ORDER BY h.created_at DESC LIMIT 200').all(userId).map(rowToCode),
        today: { carryMs: p.carry_ms, issued: p.issued, dailyCap: cfg.dailyCap, intervalMs: INTERVAL_MS },
        enabled: cfg.enabled && Boolean(f),
        subscriber: isSubscriber(userId),
        frame: f ? Object.assign(f, frameInfo(f.frameType, f.frameRef)) : null
    };
}

/** الأكواد اللي ما انعرض لها إشعار — ترجع وتنعلّم مشافة. */
function takeUnnotified(userId) {
    if (!userId) return [];
    var rows = db.prepare(LIST_SQL + 'WHERE h.user_id = ? AND h.notified_at IS NULL ORDER BY h.created_at ASC LIMIT 20').all(userId);
    if (!rows.length) return [];
    var mark = db.prepare('UPDATE hourly_frame_codes SET notified_at = ? WHERE code = ?'), t = _now();
    rows.forEach(function (r) { mark.run(t, r.code); });
    return rows.map(rowToCode);
}

/**
 * الستريمر يمنح كوده لعضو بفريقه: الإطار يوصل لحساب العضو مباشرة.
 * @returns {{success: boolean, error?: string, frame?: Object}}
 */
function grantToMember(fromUserId, rawCode, memberCustomId) {
    var teams = require('../teams/team-service'); // متأخر: تجنّب الاعتماد الدائري
    var code = String(rawCode || '').toUpperCase().trim();
    if (!db.prepare('SELECT 1 FROM hourly_frame_codes WHERE code = ? AND user_id = ?').get(code, fromUserId)) return { success: false, error: 'not_your_code' };
    var member = teams.byCustomId(memberCustomId);
    if (!member) return { success: false, error: 'member_not_found' };
    if (member.id === fromUserId) return { success: false, error: 'self' };
    if (!teams.isMember(fromUserId, member.id)) return { success: false, error: 'not_team_member' };
    var r = collectibles.redeemFrameCode(member.id, code);
    if (r.success) logger.log('Hourly frame reward: user ' + fromUserId + ' granted ' + code + ' to user ' + member.id);
    return r.success ? { success: true, frame: r.frame } : { success: false, error: r.error };
}

module.exports = {
    getConfig: getConfig,
    setConfig: setConfig,
    onMatchTime: onMatchTime,
    listForUser: listForUser,
    takeUnnotified: takeUnnotified,
    grantToMember: grantToMember,
    isSubscriber: isSubscriber,
    INTERVAL_MS: INTERVAL_MS,
    _setClock: _setClock
};
