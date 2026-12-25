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
var MAX_SIMILAR = 10;
var MAX_FEATURED = 12;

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

/** الأرقام المأخوذة أو المحجوزة بفئة وحدة: { '77': true, ... } */
function takenSet(tier) {
    var taken = {};
    db.prepare('SELECT custom_id AS id FROM users WHERE custom_id GLOB ? UNION SELECT custom_id AS id FROM premium_id_reserved')
        .all(globFor(tier.tier)).forEach(function (r) { taken[r.id] = true; });
    return taken;
}

/** أرقام متوفرة قريبة من الرقم المطلوب بنفس الفئة (اقتراحات لو المطلوب مأخوذ). */
function suggestions(tier, around, taken) {
    taken = taken || takenSet(tier);
    var out = [], center = Math.min(Math.max(Number(around) || tier.min, tier.min), tier.max);
    for (var d = 1; out.length < MAX_SUGGESTIONS && (center - d >= tier.min || center + d <= tier.max); d++) {
        [center + d, center - d].forEach(function (n) {
            if (out.length < MAX_SUGGESTIONS && n >= tier.min && n <= tier.max && !taken[String(n)]) out.push(String(n));
        });
    }
    return out;
}

/*
 * «حلاوة» الرقم: كل ما كان شكله أسهل يتذكّر، صار أعلى. 0 = رقم عادي.
 * يستخدمها «أرقام مميزة متوفرة» وترتيب «مشابهة لرقمك».
 */
function patternScore(s) {
    if (s.length < 2) return 50;                                   // الفردي كله مميز
    if (/^(\d)\1+$/.test(s)) return 100;                            // 777، 5555
    if ('0123456789'.indexOf(s) >= 0 || '9876543210'.indexOf(s) >= 0) return s.length > 2 ? 85 : 20; // 123، 4321
    if (/^\d0+$/.test(s)) return 80;                                // 500، 7000
    if (s.length > 2 && s === s.split('').reverse().join('')) return 70; // 121، 12321
    if (/^(\d\d)\1+\d?$/.test(s) && s.length > 3) return 65;        // 1212، 12121
    if (/^(\d)\1+(\d)\2+$/.test(s)) return 60;                      // 1100، 7744
    if (/^\d\d0+$/.test(s) && s.length > 3) return 55;              // 2500، 47000
    if (/(\d)\1\1/.test(s)) return 40;                              // فيه ثلاث أرقام ورا بعض
    if (s.length === 2 && s === s.split('').reverse().join('')) return 0;
    if (/0{2,}$/.test(s)) return 35;                                // 3400
    return 0;
}

/** عشوائية خفيفة بين المتساوين عشان ما تطلع نفس الاقتراحات لكل الناس. */
function shuffle(a) {
    for (var i = a.length - 1; i > 0; i--) { var j = crypto.randomInt(i + 1); var x = a[i]; a[i] = a[j]; a[j] = x; }
    return a;
}

/** أرقام مميزة الشكل ومتوفرة بالفئة (الأحلى أول، ومخلوطة بين المتساوين). */
function featured(tier, taken, limit, exclude) {
    taken = taken || takenSet(tier);
    exclude = exclude || {};
    var out = [];
    patternLevels(tier).forEach(function (lvl) {
        if (out.length >= limit) return;
        var free = lvl.filter(function (x) { return !taken[x] && !exclude[x]; });
        out = out.concat(shuffle(free).slice(0, limit - out.length));
    });
    return out;
}

/* الأرقام المميزة بكل فئة، مجمّعة حسب الدرجة (الأعلى أول). شكل الرقم ما يتغيّر، فتنحسب مرة
   وحدة وتنحفظ — مسح الخماسي كامل ياخذ ~40ms، فما نعيده مع كل بحث. */
var _levels = {};
function patternLevels(tier) {
    if (_levels[tier.tier]) return _levels[tier.tier];
    var byScore = {};
    for (var n = tier.min; n <= tier.max; n++) {
        var s = String(n), sc = patternScore(s);
        if (sc > 0) (byScore[sc] = byScore[sc] || []).push(s);
    }
    _levels[tier.tier] = Object.keys(byScore).map(Number).sort(function (a, b) { return b - a; }).map(function (sc) { return byScore[sc]; });
    return _levels[tier.tier];
}

/*
 * أرقام «مشابهة» للمطلوب ومتوفرة: نفس أرقامه بترتيب ثاني، أو تغيير خانة وحدة.
 * الترتيب: اللي يشبهه أكثر أول (نفس الأرقام)، وبعدها الأحلى شكلاً.
 */
function similar(tier, wanted, taken, limit, exclude) {
    taken = taken || takenSet(tier);
    exclude = exclude || {};
    var seen = {}, cands = [];
    function add(s, base) {
        if (s === wanted || seen[s] || taken[s] || exclude[s] || tierOfId(s) !== tier.tier) return;
        seen[s] = true;
        cands.push({ id: s, score: base + patternScore(s) / 10 });
    }
    // نفس الأرقام بترتيب ثاني (5 خانات = 120 ترتيب كحد أقصى)
    (function perm(prefix, rest) {
        if (!rest.length) { add(prefix, 30); return; }
        for (var i = 0; i < rest.length; i++) perm(prefix + rest[i], rest.slice(0, i) + rest.slice(i + 1));
    }('', wanted));
    // تغيير خانة وحدة — الأفضل اللي يكرر رقم موجود فيه (43 ← 44 أو 33)
    for (var i = 0; i < wanted.length; i++) {
        for (var d = 0; d <= 9; d++) {
            var s = wanted.slice(0, i) + d + wanted.slice(i + 1);
            add(s, (wanted.indexOf(String(d)) >= 0 ? 20 : 10) + (i === 0 ? 0 : 1));
        }
    }
    cands.sort(function (a, b) { return b.score - a.score || Math.abs(a.id - wanted) - Math.abs(b.id - wanted); });
    return cands.slice(0, limit).map(function (c) { return c.id; });
}

/** اقتراحات مقسّمة لما يكون الرقم المطلوب مأخوذ: مشابهة، قريبة، ومميزة. ما يتكرر رقم بمجموعتين. */
function suggestionGroups(tier, wanted, taken) {
    var used = {};
    function mark(list) { list.forEach(function (x) { used[x] = true; }); return list; }
    var groups = [];
    var sim = tier.tier > 1 ? mark(similar(tier, wanted, taken, MAX_SIMILAR, used)) : [];
    if (sim.length) groups.push({ key: 'similar', title: 'مشابهة لرقمك', ids: sim });
    var near = suggestions(tier, wanted, taken).filter(function (x) { return !used[x]; });
    mark(near);
    if (near.length) groups.push({ key: 'near', title: 'قريبة من رقمك', ids: near });
    var feat = mark(featured(tier, taken, MAX_FEATURED, used));
    if (feat.length) groups.push({ key: 'special', title: 'أرقام مميزة متوفرة', ids: feat });
    return groups;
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

/** كم رقم ينباع بالفئة: المتوفر ناقص الأكواد اللي مع ناس وما اختاروا رقمهم للحين. */
function sellableCount(tier) {
    var t = tierInfo(tier);
    if (!t) return 0;
    return freeCount(t) - db.prepare('SELECT COUNT(*) AS n FROM premium_id_codes WHERE tier = ? AND redeemed_at IS NULL AND burned_at IS NULL').get(t.tier).n;
}
function sellableCounts() {
    var out = {};
    Object.keys(TIERS).forEach(function (k) { out[k] = Math.max(0, sellableCount(k)); });
    return out;
}

function checkCode(userId, rawCode) {
    var c = loadCode(userId, rawCode);
    if (!c.success) return c;
    var me = db.prepare('SELECT custom_id FROM users WHERE id = ?').get(userId);
    return {
        success: true, code: c.row.code, tier: publicTier(c.tier),
        freeCount: freeCount(c.tier),
        currentId: me ? me.custom_id : null,
        // أرقام مميزة متوفرة تطلع أول ما ينفتح مربع البحث، يختار منها بدون ما يبحث
        featured: featured(c.tier, null, MAX_FEATURED)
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
    var taken = reason ? takenSet(c.tier) : null;
    return {
        success: true, id: w.id, available: !reason, reason: reason || null,
        suggestions: reason ? suggestions(c.tier, w.id, taken) : [],
        groups: reason ? suggestionGroups(c.tier, w.id, taken) : []
    };
}

/* ---------- البحث قبل الشراء (المتجر، بدون كود ولا تسجيل دخول) ---------- */

var lookups = {}, lookupsSince = 0;
var LOOKUP_WINDOW_MS = 60 * 1000, MAX_LOOKUPS = 60;
function lookupLimited(key) {
    if (_now() - lookupsSince > LOOKUP_WINDOW_MS) { lookups = {}; lookupsSince = _now(); }
    lookups[key] = (lookups[key] || 0) + 1;
    return lookups[key] > MAX_LOOKUPS;
}

/**
 * {id}: الرقم متوفر أو لا (الفئة من عدد خاناته) مع بدائل. {tier}: أرقام مميزة متوفرة بالفئة.
 * @returns {{success, tier?, id?, available?, groups?, error?}}
 */
function lookup(clientKey, input) {
    if (lookupLimited(clientKey)) return { success: false, error: 'rate_limited' };
    var id = toLatinDigits(input.id).trim();
    var t = tierInfo(id ? tierOfId(id) : input.tier);
    if (!t) return { success: false, error: /^0/.test(id) ? 'leading_zero' : 'invalid_id' };
    var taken = takenSet(t), out = { success: true, tier: t.tier };
    if (id) { out.id = id; out.available = !taken[id]; }
    if (id && !out.available) out.groups = suggestionGroups(t, id, taken);
    else if (!id) {
        var ids = featured(t, taken, MAX_FEATURED);
        out.groups = ids.length ? [{ key: 'special', title: 'أرقام مميزة متوفرة', ids: ids }] : [];
    }
    return out;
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
    patternScore: patternScore,
    freeCounts: freeCounts,
    sellableCount: sellableCount,
    sellableCounts: sellableCounts,
    normalizeCode: normalizeCode,
    checkCode: checkCode,
    checkAvailability: checkAvailability,
    lookup: lookup,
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
    _resetFails: function () { fails = {}; lookups = {}; }
};
