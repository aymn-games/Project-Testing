/**
 * الألعاب المفضّلة — اللاعب يضغط القلب على بطاقة اللعبة بمكتبة الألعاب
 * (js/agp-games-library.js) وتنحفظ بحسابه، فتطلع له بتصنيف «المفضلة» من أي
 * جهاز وبعد تسجيل الخروج والدخول.
 *
 * تُخزَّن JSON (مصفوفة معرّفات ألعاب، الأحدث أول) بعمود users.favorite_games
 * (database.js). NULL = ما فضّل شي.
 */

'use strict';

var MAX_FAVORITES = 100;
var ID_RE = /^[a-z0-9][a-z0-9-]{0,59}$/;

/** معرّف لعبة صالح (نفس شكل مجلدات games/<id>). */
function validId(id) {
    return typeof id === 'string' && ID_RE.test(id);
}

/** ينظّف القائمة: معرّفات صالحة، بدون تكرار، بحد أقصى. */
function sanitizeList(list) {
    var out = [];
    if (!Array.isArray(list)) return out;
    list.forEach(function (id) {
        if (validId(id) && out.indexOf(id) === -1 && out.length < MAX_FAVORITES) out.push(id);
    });
    return out;
}

function parse(raw) {
    try { return sanitizeList(JSON.parse(raw || '[]')); } catch (e) { return []; }
}

function db() { return require('../db/database'); }

/**
 * @param {number} userId
 * @returns {string[]} معرّفات الألعاب المفضّلة
 */
function get(userId) {
    var row = db().prepare('SELECT favorite_games FROM users WHERE id = ?').get(userId);
    return row ? parse(row.favorite_games) : [];
}

/**
 * يضيف لعبة للمفضلة أو يشيلها. تبديل لعبة وحدة (مو استبدال القائمة كاملة)
 * عشان جهازين مفتوحين بنفس الوقت ما يمسح واحد تعديل الثاني.
 * @param {number} userId
 * @param {string} gameId
 * @param {boolean} favorite
 * @returns {{success: boolean, favorites?: string[], error?: string}}
 */
function set(userId, gameId, favorite) {
    if (!validId(gameId)) return { success: false, error: 'invalid_game' };
    var list = get(userId).filter(function (id) { return id !== gameId; });
    if (favorite) {
        if (list.length >= MAX_FAVORITES) return { success: false, error: 'too_many' };
        list.unshift(gameId);
    }
    var r = db().prepare('UPDATE users SET favorite_games = ? WHERE id = ?').run(JSON.stringify(list), userId);
    if (!r.changes) return { success: false, error: 'not_found' };
    return { success: true, favorites: list };
}

module.exports = { MAX_FAVORITES: MAX_FAVORITES, validId: validId, sanitizeList: sanitizeList, get: get, set: set };
