'use strict';

/**
 * كود إطار مجاني كل ساعة ونص بث — للستريمر المشترك.
 *
 * - الساعة = وقت المباريات المكتملة (نفس ساعات البث الرسمية، streamer-hours.js
 *   recordMatchTime). كل ما يتجمّع للستريمر 90 دقيقة (INTERVAL_MS) ينطلع له كود إطار.
 * - المشترك = اشتراك حقيقي فعّال (أو مفتوح/معلّق) — يوم التجربة المجاني ما ينحسب.
 * - الكود كود اختيار (choice_codes) لشخص واحد، فيه الإطارات اللي يختارها الأدمن
 *   (ناقص المستثناة دائماً من أكواد الاختيار): اللي يسترده يختار إطاره. القائمة
 *   تنحفظ وقت إنشاء الكود. الأدمن يشغّل/يوقف ويختار الإطارات من لوحة الإدارة
 *   ← الأكواد ← «كود اختيار إطار كل ساعة ونص بث».
 * - بدون حد: كود لكل 90 دقيقة مهما كثرت. الدقايق الباقية تنتقل لليوم الجاي
 *   (صف hourly_frame_progress لكل يوم بتوقيت السعودية، للعرض بالبروفايل بس).
 * - الستريمر يسترده لحسابه، أو ينسخه ويعطيه أي أحد يسترده من خانة الأكواد، أو
 *   يمنحه لعضو بفريقه (يوصله بقسم «أكوادي»). الأكواد القديمة قبل التحويل كانت
 *   أكواد إطار واحد (frame_codes) وتبقى شغّالة.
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

db.exec(
    'CREATE TABLE IF NOT EXISTS hourly_frame_progress (user_id INTEGER NOT NULL, day TEXT NOT NULL, carry_ms INTEGER NOT NULL DEFAULT 0, issued INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (user_id, day));' +
    'CREATE TABLE IF NOT EXISTS hourly_frame_codes (code TEXT PRIMARY KEY, user_id INTEGER NOT NULL, day TEXT NOT NULL, created_at INTEGER NOT NULL, notified_at INTEGER);' +
    'CREATE INDEX IF NOT EXISTS idx_hourly_frame_codes_user ON hourly_frame_codes(user_id, created_at);'
);

var _now = function () { return Date.now(); };
/** للاختبارات فقط: تثبيت الوقت. */
function _setClock(fn) { _now = fn || function () { return Date.now(); }; }

function ksaDay(t) { return new Date(t + KSA_OFFSET_MS).toISOString().slice(0, 10); }

/** كل الإطارات بصيغة "catalog:<slug>" / "custom:<id>". */
function allFrameKeys() {
    return collectibles.listAllFramesForChoice().map(function (f) { return f.frameType + ':' + f.frameRef; });
}

/**
 * الإعدادات: تشغيل/إيقاف + الإطارات اللي تطلع بالكود (يختارها الأدمن).
 * إعدادات محفوظة قبل اختيار الإطارات (بدون frames) = كل الإطارات، مثل ما كانت.
 */
function getConfig() {
    var row = db.prepare('SELECT value FROM app_settings WHERE key = ?').get(SETTINGS_KEY);
    var cfg = {};
    try { cfg = row ? JSON.parse(row.value) || {} : {}; } catch (e) { cfg = {}; }
    var known = {};
    allFrameKeys().forEach(function (k) { known[k] = true; });
    var frames = Array.isArray(cfg.frames) ? cfg.frames.map(String).filter(function (k) { return known[k]; }) : Object.keys(known);
    return { enabled: Boolean(cfg.enabled), frames: frames };
}

/** @returns {{success: boolean, config?: Object, error?: string}} */
function setConfig(input) {
    input = input || {};
    var known = {};
    allFrameKeys().forEach(function (k) { known[k] = true; });
    var frames = (Array.isArray(input.frames) ? input.frames : []).map(String).filter(function (k, i, arr) { return known[k] && arr.indexOf(k) === i; });
    var enabled = Boolean(input.enabled);
    if (enabled && !frames.length) return { success: false, error: 'no_frames' };
    var cfg = { enabled: enabled, frames: frames };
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
 * لكل 90 دقيقة كاملة، بدون حد.
 * @returns {string[]} الأكواد الجديدة
 */
function onMatchTime(userId, recordedMs) {
    var ms = Math.max(0, Math.floor(Number(recordedMs) || 0));
    if (!userId || !ms) return [];
    var cfg = getConfig();
    if (!cfg.enabled || !cfg.frames.length || !isSubscriber(userId)) return [];
    var t = _now(), day = ksaDay(t), codes = [];
    db.transaction(function () {
        // يوم جديد: الدقايق الباقية من آخر يوم تنتقل له
        var prev = db.prepare('SELECT carry_ms FROM hourly_frame_progress WHERE user_id = ? AND day < ? ORDER BY day DESC LIMIT 1').get(userId, day);
        db.prepare('INSERT OR IGNORE INTO hourly_frame_progress (user_id, day, carry_ms) VALUES (?, ?, ?)').run(userId, day, prev ? prev.carry_ms : 0);
        var p = db.prepare('SELECT carry_ms, issued FROM hourly_frame_progress WHERE user_id = ? AND day = ?').get(userId, day);
        var carry = p.carry_ms + ms, issued = p.issued;
        while (carry >= INTERVAL_MS) {
            // كود اختيار لشخص واحد، فيه الإطارات اللي اختارها الأدمن: اللي يسترده يختار إطاره
            var r = collectibles.generateChoiceCode(1, cfg.frames, 'كود ساعة ونص بث — ستريمر #' + userId);
            if (!r.success) { logger.error('Hourly frame reward: code generation failed: ' + r.error); break; }
            db.prepare('INSERT INTO hourly_frame_codes (code, user_id, day, created_at) VALUES (?, ?, ?, ?)').run(r.code, userId, day, t);
            codes.push(r.code);
            carry -= INTERVAL_MS; issued++;
        }
        db.prepare('UPDATE hourly_frame_progress SET carry_ms = ?, issued = ? WHERE user_id = ? AND day = ?').run(carry, issued, userId, day);
    })();
    if (codes.length) logger.log('Hourly frame reward: ' + codes.length + ' code(s) for user ' + userId);
    return codes;
}

function frameInfo(frameType, frameRef) {
    var f = collectibles.listAllFramesForChoice().filter(function (x) { return x.frameType === frameType && x.frameRef === String(frameRef); })[0];
    return f ? { imageFilename: f.imageFilename, displayNameAr: f.displayNameAr } : { imageFilename: '', displayNameAr: '' };
}

function person(u) {
    return u ? { customId: u.custom_id || null, name: u.display_name || u.username || null } : null;
}

var CHOICE_TAKER_SQL = 'SELECT r.user_id, r.frame_type, r.frame_ref, u.custom_id, u.display_name, u.username FROM choice_code_redemptions r LEFT JOIN users u ON u.id = r.user_id WHERE r.code = ? LIMIT 1';
var GRANT_SQL = 'SELECT g.redeemed_at, u.custom_id, u.display_name, u.username FROM code_grants g LEFT JOIN users u ON u.id = g.to_user_id WHERE g.code = ? LIMIT 1';

/**
 * صف كود للواجهة. الأكواد الجديدة أكواد اختيار (choice_codes)، والقديمة (قبل
 * التحويل) أكواد إطار واحد (frame_codes) — الاثنين يطلعون بنفس الشكل.
 */
function rowToCode(r) {
    if (r.max_uses != null) {
        var taker = db.prepare(CHOICE_TAKER_SQL).get(r.code);
        var grant = db.prepare(GRANT_SQL).get(r.code);
        return {
            code: r.code, createdAt: r.created_at, kind: 'choice',
            frame: taker ? Object.assign({ frameType: taker.frame_type, frameRef: taker.frame_ref }, frameInfo(taker.frame_type, taker.frame_ref)) : null,
            burned: Boolean(r.c_burned),
            redeemed: r.uses >= r.max_uses,
            redeemedBySelf: Boolean(taker) && taker.user_id === r.user_id,
            redeemedBy: taker && taker.user_id !== r.user_id ? person(taker) : null,
            grantedTo: grant ? Object.assign(person(grant), { redeemed: Boolean(grant.redeemed_at) }) : null
        };
    }
    return {
        code: r.code, createdAt: r.created_at, kind: 'frame',
        frame: Object.assign({ frameType: r.frame_type, frameRef: r.frame_ref }, frameInfo(r.frame_type, r.frame_ref)),
        burned: Boolean(r.f_burned),
        redeemed: Boolean(r.redeemed_at),
        redeemedBySelf: Boolean(r.redeemed_at) && r.redeemed_by === r.user_id,
        redeemedBy: r.redeemed_at && r.redeemed_by !== r.user_id ? person(r) : null,
        grantedTo: null
    };
}

var LIST_SQL =
    'SELECT h.code, h.user_id, h.created_at, f.frame_type, f.frame_ref, f.redeemed_by, f.redeemed_at, f.burned_at AS f_burned, ' +
    'c.uses, c.max_uses, c.burned_at AS c_burned, u.custom_id, u.display_name, u.username ' +
    'FROM hourly_frame_codes h LEFT JOIN frame_codes f ON f.code = h.code LEFT JOIN choice_codes c ON c.code = h.code ' +
    'LEFT JOIN users u ON u.id = f.redeemed_by WHERE (f.code IS NOT NULL OR c.code IS NOT NULL) AND ';

/** أكواد الستريمر (بروفايله) + تقدّم اليوم. */
function listForUser(userId) {
    var cfg = getConfig();
    var p = db.prepare('SELECT carry_ms, issued FROM hourly_frame_progress WHERE user_id = ? AND day = ?').get(userId, ksaDay(_now()))
        || { carry_ms: (db.prepare('SELECT carry_ms FROM hourly_frame_progress WHERE user_id = ? ORDER BY day DESC LIMIT 1').get(userId) || {}).carry_ms || 0, issued: 0 };
    return {
        codes: db.prepare(LIST_SQL + 'h.user_id = ? ORDER BY h.created_at DESC LIMIT 200').all(userId).map(rowToCode),
        today: { carryMs: p.carry_ms, issued: p.issued, intervalMs: INTERVAL_MS },
        enabled: cfg.enabled,
        subscriber: isSubscriber(userId)
    };
}

/** الأكواد اللي ما انعرض لها إشعار — ترجع وتنعلّم مشافة. */
function takeUnnotified(userId) {
    if (!userId) return [];
    var rows = db.prepare(LIST_SQL + 'h.user_id = ? AND h.notified_at IS NULL ORDER BY h.created_at ASC LIMIT 20').all(userId);
    if (!rows.length) return [];
    var mark = db.prepare('UPDATE hourly_frame_codes SET notified_at = ? WHERE code = ?'), t = _now();
    rows.forEach(function (r) { mark.run(t, r.code); });
    return rows.map(rowToCode);
}

/**
 * الستريمر يمنح كوده لعضو بفريقه. كود الاختيار يوصل للعضو بقسم «أكوادي»
 * (code_grants، نفس منح أكواد جوائز الفوز) ويختار إطاره بنفسه؛ والكود القديم
 * (إطار واحد) يوصل إطاره لحسابه مباشرة.
 * @returns {{success: boolean, error?: string}}
 */
function grantToMember(fromUserId, rawCode, memberCustomId) {
    var teams = require('../teams/team-service'); // متأخر: تجنّب الاعتماد الدائري
    var code = String(rawCode || '').toUpperCase().trim();
    if (!db.prepare('SELECT 1 FROM hourly_frame_codes WHERE code = ? AND user_id = ?').get(code, fromUserId)) return { success: false, error: 'not_your_code' };
    var member = teams.byCustomId(memberCustomId);
    if (!member) return { success: false, error: 'member_not_found' };
    if (member.id === fromUserId) return { success: false, error: 'self' };
    if (!teams.isMember(fromUserId, member.id)) return { success: false, error: 'not_team_member' };
    var result;
    if (db.prepare('SELECT 1 FROM choice_codes WHERE code = ?').get(code)) {
        result = db.transaction(function () {
            var row = db.prepare('SELECT * FROM choice_codes WHERE code = ?').get(code);
            if (row.burned_at) return { success: false, error: 'code_burned' };
            var used = db.prepare('UPDATE choice_codes SET uses = uses + 1 WHERE code = ? AND uses < max_uses AND burned_at IS NULL').run(code);
            if (used.changes !== 1) return { success: false, error: 'code_used' };
            db.prepare('INSERT INTO code_grants (code, from_user_id, to_user_id, created_at) VALUES (?, ?, ?, ?)').run(code, fromUserId, member.id, _now());
            return { success: true, kind: 'choice' };
        })();
    } else {
        var r = collectibles.redeemFrameCode(member.id, code);
        result = r.success ? { success: true, kind: 'frame', frame: r.frame } : { success: false, error: r.error };
    }
    if (result.success) logger.log('Hourly frame reward: user ' + fromUserId + ' granted ' + code + ' to user ' + member.id);
    return result;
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
