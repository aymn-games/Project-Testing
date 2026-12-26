/**
 * إعدادات اللعبة لكل مذيع بحسابه (مو بالمتصفح بس): اللي يضبطه المذيع بشاشة إعدادات
 * لعبة ينحفظ بحسابه، ويرجع له مهما مرت أيام أو غيّر جهازه أو انمسح متصفحه
 * (سفاري يمسح بيانات الموقع بعد 7 أيام بدون زيارة).
 *
 * كل لعبة لازم تنضاف لـGAMES بدالة تحقق من مخططها (نفس تحقق خادمها)، فما ينحفظ
 * إلا إعدادات معروفة وبقيم سليمة. الاستخدام من المتصفح:
 *   AGPAuth.getGameSettings('intruder')            → { success, settings|null, updatedAt }
 *   AGPAuth.saveGameSettings('intruder', settings) → { success, settings, updatedAt }
 *
 * تُخزَّن JSON بعمود users.game_settings (database.js): { <game>: { s: {...}, at: ms } }.
 */

'use strict';

var MAX_BYTES = 8 * 1024; // حد لكل لعبة

var GAMES = {
    // محطة سهيل — نفس مخطط وتحقق الخادم (backend/station/station-settings.js)
    intruder: function (v) { return require('../station/station-settings').validate(v); }
};

function db() { return require('../db/database'); }

function readAll(userId) {
    var row = db().prepare('SELECT game_settings FROM users WHERE id = ?').get(userId);
    if (!row) return null;
    try { var o = JSON.parse(row.game_settings || '{}'); return o && typeof o === 'object' && !Array.isArray(o) ? o : {}; } catch (e) { return {}; }
}

/**
 * @param {string} game
 * @param {object} input
 * @returns {object|null} الإعدادات بعد التحقق، أو null لو اللعبة غير معروفة أو المدخل غلط
 */
function clean(game, input) {
    if (!Object.prototype.hasOwnProperty.call(GAMES, game)) return null;
    if (!input || typeof input !== 'object' || Array.isArray(input)) return null;
    var out = GAMES[game](input);
    return JSON.stringify(out).length <= MAX_BYTES ? out : null;
}

/** @returns {{success: boolean, settings?: object|null, updatedAt?: number, error?: string}} */
function get(userId, game) {
    if (!Object.prototype.hasOwnProperty.call(GAMES, game)) return { success: false, error: 'unknown_game' };
    var all = readAll(userId);
    if (!all) return { success: false, error: 'not_found' };
    var e = all[game];
    if (!e || !e.s) return { success: true, settings: null, updatedAt: 0 };
    return { success: true, settings: GAMES[game](e.s), updatedAt: Number(e.at) || 0 };
}

/** @returns {{success: boolean, settings?: object, updatedAt?: number, error?: string}} */
function save(userId, game, input) {
    if (!Object.prototype.hasOwnProperty.call(GAMES, game)) return { success: false, error: 'unknown_game' };
    var s = clean(game, input);
    if (!s) return { success: false, error: 'invalid' };
    var all = readAll(userId);
    if (!all) return { success: false, error: 'not_found' };
    var at = Date.now();
    all[game] = { s: s, at: at };
    db().prepare('UPDATE users SET game_settings = ? WHERE id = ?').run(JSON.stringify(all), userId);
    return { success: true, settings: s, updatedAt: at };
}

module.exports = { GAMES: GAMES, clean: clean, get: get, save: save };
