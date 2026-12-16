/**
 * AGP PREMIUM ID SERVICE — الآيدي المميز للبروفايل (custom_id) بأكواد تُباع حسب الفئة.
 *
 * الآيدي العادي رقم عشوائي من 8 خانات (auth-service.js generatePublicId)، فكل
 * الأرقام من 1 لين 99999 محجوزة للبيع. الفئة = عدد خانات الرقم:
 *   1 فردي 1–9 | 2 ثنائي 10–99 | 3 ثلاثي 100–999 | 4 رباعي 1000–9999 | 5 خماسي 10000–99999
 *
 * الكود (PID-XXXX-XXXX) مربوط بفئة وحدة: صاحبه يبحث بس داخل نطاق فئته،
 * ويختار رقم متوفر، ويأكّد. الأخذ نهائي: آيديه القديم يتحرر ولا يرجع،
 * والكود ينحرق. الشكل المميز بالواجهة يُحسب من الرقم نفسه (js/agp-premium-id.js).
 *
 * التوليد: الأدمن (admin.html ← الأكواد ← الآيدي المميز) أو المتجر تلقائياً
 * (تسليم 'premium-id:<فئة>' بـ store-service.js ← grantFromStore)، والكود
 * يطلع للمشتري بصفحة redeem.html ← «أكواد الآيدي حقتك».
 */

'use strict';

var crypto = require('crypto');
var db = require('../db/database');
var logger = require('../utils/logger');

var TIERS = {
    1: { tier: 1, key: 'single', name: 'فردي', min: 1, max: 9 },
    2: { tier: 2, key: 'double', name: 'ثنائي', min: 10, max: 99 },
    3: { tier: 3, key: 'triple', name: 'ثلاثي', min: 100, max: 999 },
    4: { tier: 4, key: 'quad', name: 'رباعي', min: 1000, max: 9999 },
    5: { tier: 5, key: 'penta', name: 'خماسي', min: 10000, max: 99999 }
};
var CODE_ALPHABET = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
var MAX_CODES_PER_BATCH = 200;
var FAIL_WINDOW_MS = 15 * 60 * 1000;
var MAX_FAILS = 10;
var MAX_SUGGESTIONS = 8;

var _now = function () { return Date.now(); };
var fails = {};

function tierInfo(t) { return TIERS[Number(t)] || null; }

/** الفئة من الآيدي نفسه: رقم بدون أصفار بالبداية من 1 لين 5 خانات، وإلا null. */
function tierOfId(id) {
    var s = String(id == null ? '' : id);
    return /^[1-9][0-9]{0,4}$/.test(s) ? s.length : null;
}

function toLatinDigits(v) {
    return String(v == null ? '' : v)
        .replace(/[٠-٩]/g, function (d) { return String(d.charCodeAt(0) - 1632); })
        .replace(/[۰-۹]/g, function (d) { return String(d.charCodeAt(0) - 1776); });
}

function normalizeCode(raw) {
    return String(raw == null ? '' : raw).toUpperCase().replace(/[^A-Z0-9]/g, '').replace(/^PID/, '').replace(/^(.{4})(.{4})$/, 'PID-$1-$2');
}
function isCodeShape(code) { return /^PID-[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(code); }
function randomCode() {
    var bytes = crypto.randomBytes(8), s = '';
    for (var i = 0; i < 8; i++) s += CODE_ALPHABET[bytes[i] % CODE_ALPHABET.length];
    return 'PID-' + s.slice(0, 4) + '-' + s.slice(4);
}

function isLimited(userId) {
    var e = fails[userId];
    return Boolean(e && _now() - e.since <= FAIL_WINDOW_MS && e.count >= MAX_FAILS);
}
function recordFail(userId) {
    var e = fails[userId];
    if (!e || _now() - e.since > FAIL_WINDOW_MS) e = fails[userId] = { count: 0, since: _now() };
    e.count++;
}

function publicTier(t) { return { tier: t.tier, key: t.key, name: t.name, min: t.min, max: t.max }; }

/** يقرأ الكود ويتأكد إنه صالح للاستخدام. */
function loadCode(userId, rawCode) {
    if (isLimited(userId)) return { success: false, error: 'rate_limited' };
    var code = normalizeCode(rawCode);
    var row = isCodeShape(code) ? db.prepare('SELECT * FROM premium_id_codes WHERE code = ?').get(code) : null;
    if (!row) { recordFail(userId); return { success: false, error: 'invalid_code' }; }
    if (row.burned_at) return { success: false, error: 'code_burned' };
    if (row.redeemed_at) return { success: false, error: 'code_used' };
    return { success: true, row: row, tier: TIERS[row.tier] };
}

/** null = متوفر، وإلا سبب عدم التوفر. */
function unavailableReason(id) {
    if (db.prepare('SELECT 1 FROM premium_id_reserved WHERE custom_id = ?').get(id)) return 'reserved';
    if (db.prepare('SELECT 1 FROM users WHERE custom_id = ?').get(id)) return 'taken';
    return null;
}

/** أرقام متوفرة قريبة من الرقم المطلوب بنفس الفئة (اقتراحات لو المطلوب مأخوذ). */
function suggestions(tier, around) {
    var taken = {};
    db.prepare('SELECT custom_id AS id FROM users WHERE custom_id GLOB ? UNION SELECT custom_id AS id FROM premium_id_reserved')
        .all(globFor(tier.tier)).forEach(function (r) { taken[r.id] = true; });
    var out = [], center = Math.min(Math.max(Number(around) || tier.min, tier.min), tier.max);
    for (var d = 1; out.length < MAX_SUGGESTIONS && (center - d >= tier.min || center + d <= tier.max); d++) {
        [center + d, center - d].forEach(function (n) {
            if (out.length < MAX_SUGGESTIONS && n >= tier.min && n <= tier.max && !taken[String(n)]) out.push(String(n));
        });
    }
    return out;
}

/**
 * يفحص الكود: الفئة ونطاقها وكم رقم متوفر فيها. ما يستهلك الكود.
 * @returns {{success, code?, tier?, freeCount?, currentId?, error?}}
 */
function freeCount(tier) {
    var g = globFor(tier.tier);
    var taken = db.prepare('SELECT COUNT(*) AS n FROM (SELECT custom_id FROM users WHERE custom_id GLOB ? UNION SELECT custom_id FROM premium_id_reserved WHERE custom_id GLOB ?)').get(g, g).n;
    return (tier.max - tier.min + 1) - taken;
}
/** الأدمن: كم رقم متوفر بكل فئة. */
function freeCounts() {
    var out = {};
    Object.keys(TIERS).forEach(function (k) { out[k] = freeCount(TIERS[k]); });
    return out;
}

function checkCode(userId, rawCode) {
    var c = loadCode(userId, rawCode);
    if (!c.success) return c;
    var me = db.prepare('SELECT custom_id FROM users WHERE id = ?').get(userId);
    return {
        success: true, code: c.row.code, tier: publicTier(c.tier),
        freeCount: freeCount(c.tier),
        currentId: me ? me.custom_id : null
    };
}
function globFor(t) { return '[1-9]' + new Array(t).join('[0-9]'); }

/** يتحقق إن الرقم المطلوب ضمن فئة الكود. @returns {{id}|{error}} */
function validateWanted(tier, rawId) {
    var id = toLatinDigits(rawId).trim();
    if (!/^[0-9]+$/.test(id)) return { error: 'invalid_id' };
    if (id.length > 1 && id[0] === '0') return { error: 'leading_zero' };
    if (tierOfId(id) !== tier.tier) return { error: 'wrong_tier' };
    return { id: id };
}

/**
 * البحث عن توفر رقم بفئة الكود. ما يستهلك الكود.
 * @returns {{success, id?, available?, reason?, suggestions?, error?}}
 */
function checkAvailability(userId, rawCode, rawId) {
    var c = loadCode(userId, rawCode);
    if (!c.success) return c;
    var w = validateWanted(c.tier, rawId);
    if (w.error) return { success: false, error: w.error, tier: publicTier(c.tier) };
    var reason = unavailableReason(w.id);
    return {
        success: true, id: w.id, available: !reason, reason: reason || null,
        suggestions: reason ? suggestions(c.tier, w.id) : []
    };
}

/**
 * أخذ الرقم نهائياً: يصير custom_id للحساب، والكود ينحرق بنفس المعاملة.
 * @returns {{success, id?, previousId?, tier?, error?}}
 */
function claim(userId, rawCode, rawId) {
    var c = loadCode(userId, rawCode);
    if (!c.success) return c;
    var w = validateWanted(c.tier, rawId);
    if (w.error) return { success: false, error: w.error };
    var result;
    try {
        result = db.transaction(function () {
            var reason = unavailableReason(w.id);
            if (reason) return { success: false, error: 'not_available', reason: reason };
            var me = db.prepare('SELECT custom_id FROM users WHERE id = ?').get(userId);
            if (!me) return { success: false, error: 'not_found' };
            var used = db.prepare('UPDATE premium_id_codes SET redeemed_by = ?, redeemed_at = ?, redeemed_id = ?, previous_id = ? WHERE code = ? AND redeemed_at IS NULL AND burned_at IS NULL')
                .run(userId, _now(), w.id, me.custom_id || null, c.row.code);
            if (used.changes !== 1) return { success: false, error: 'code_used' };
            db.prepare('UPDATE users SET custom_id = ? WHERE id = ?').run(w.id, userId);
            return { success: true, id: w.id, previousId: me.custom_id || null, tier: publicTier(c.tier) };
        })();
    } catch (err) {
        // UNIQUE على custom_id: أحد أخذه بنفس اللحظة
        if (/UNIQUE/i.test(String(err && err.message))) return { success: false, error: 'not_available', reason: 'taken' };
        throw err;
    }
    if (result.success) require('../auth/auth-service').customIdChanged();
    if (result.success) logger.log('PremiumId: user ' + userId + ' took #' + w.id + ' (was #' + result.previousId + ') with ' + c.row.code);
    return result;
}

/** أكواد الحساب اللي ما استخدمها (المشتراة من المتجر). */
function myCodes(userId) {
    return db.prepare('SELECT code, tier, created_at, order_id FROM premium_id_codes WHERE owner_user_id = ? AND redeemed_at IS NULL AND burned_at IS NULL ORDER BY created_at DESC')
        .all(userId).map(function (r) { return { code: r.code, tier: publicTier(TIERS[r.tier]), createdAt: r.created_at, orderId: r.order_id || null }; });
}

/* ---------- التوليد (أدمن + متجر) ---------- */

function insertCodes(tier, count, note, ownerUserId, orderId) {
    var insert = db.prepare('INSERT OR IGNORE INTO premium_id_codes (code, tier, note, created_at, owner_user_id, order_id) VALUES (?, ?, ?, ?, ?, ?)');
    var codes = [], tries = 0;
    while (codes.length < count && tries++ < count * 20) {
        var c = randomCode();
        if (insert.run(c, tier, String(note || '').slice(0, 200), _now(), ownerUserId || null, orderId || null).changes === 1) codes.push(c);
    }
    return codes;
}

/** الأدمن: توليد أكواد لفئة. */
function generateCodes(tier, count, note) {
    var t = tierInfo(tier);
    count = Math.floor(Number(count));
    if (!t) return { success: false, error: 'invalid_tier' };
    if (!count || count < 1 || count > MAX_CODES_PER_BATCH) return { success: false, error: 'invalid_count' };
    var codes = db.transaction(function () { return insertCodes(t.tier, count, note, null, null); })();
    logger.log('PremiumId: generated ' + codes.length + ' codes (tier ' + t.tier + ')');
    return { success: true, codes: codes };
}

/** المتجر: كود للمشتري، يطلع له بصفحة الاسترداد. */
function grantFromStore(userId, tier, orderId) {
    var t = tierInfo(tier);
    if (!t) return { success: false, error: 'invalid_tier' };
    var codes = insertCodes(t.tier, 1, 'متجر #' + orderId, userId, orderId);
    logger.log('PremiumId: store order #' + orderId + ' → ' + codes[0] + ' (tier ' + t.tier + ') for user ' + userId);
    return { success: Boolean(codes[0]), code: codes[0] };
}

/** الأدمن: آخر الأكواد مع حالتها. */
function listCodes() {
    return db.prepare(
        'SELECT c.*, u.username, u.display_name, o.username AS owner_username, o.display_name AS owner_display ' +
        'FROM premium_id_codes c LEFT JOIN users u ON u.id = c.redeemed_by LEFT JOIN users o ON o.id = c.owner_user_id ' +
        'ORDER BY c.created_at DESC LIMIT 500'
    ).all().map(function (r) {
        return {
            code: r.code, tier: r.tier, note: r.note, createdAt: r.created_at,
            redeemedAt: r.redeemed_at || null, burnedAt: r.burned_at || null,
            redeemedId: r.redeemed_id || null, previousId: r.previous_id || null,
            redeemedBy: r.redeemed_at ? { name: r.display_name || r.username || '—' } : null,
            owner: r.owner_user_id ? { name: r.owner_display || r.owner_username || '—' } : null,
            orderId: r.order_id || null
        };
    });
}

function burnCode(rawCode) {
    var r = db.prepare('UPDATE premium_id_codes SET burned_at = ? WHERE code = ? AND redeemed_at IS NULL AND burned_at IS NULL').run(_now(), normalizeCode(rawCode));
    return r.changes === 1 ? { success: true } : { success: false, error: 'not_burnable' };
}

/* ---------- أرقام محجوزة (ما تنعطى بأي كود) ---------- */

function listReserved() {
    return db.prepare('SELECT custom_id AS id, note, created_at AS createdAt FROM premium_id_reserved ORDER BY LENGTH(custom_id), CAST(custom_id AS INTEGER)').all();
}
function reserve(rawId, note) {
    var id = toLatinDigits(rawId).trim();
    if (!tierOfId(id)) return { success: false, error: 'invalid_id' };
    db.prepare('INSERT OR REPLACE INTO premium_id_reserved (custom_id, note, created_at) VALUES (?, ?, ?)').run(id, String(note || '').slice(0, 120), _now());
    return { success: true };
}
function unreserve(rawId) {
    var r = db.prepare('DELETE FROM premium_id_reserved WHERE custom_id = ?').run(toLatinDigits(rawId).trim());
    return r.changes ? { success: true } : { success: false, error: 'not_found' };
}

function tiersList() { return Object.keys(TIERS).map(function (k) { return publicTier(TIERS[k]); }); }

module.exports = {
    TIERS: TIERS,
    tierOfId: tierOfId,
    tiersList: tiersList,
    freeCounts: freeCounts,
    normalizeCode: normalizeCode,
    checkCode: checkCode,
    checkAvailability: checkAvailability,
    claim: claim,
    myCodes: myCodes,
    generateCodes: generateCodes,
    grantFromStore: grantFromStore,
    listCodes: listCodes,
    burnCode: burnCode,
    listReserved: listReserved,
    reserve: reserve,
    unreserve: unreserve,
    _setClock: function (fn) { _now = fn || function () { return Date.now(); }; },
    _resetFails: function () { fails = {}; }
};
