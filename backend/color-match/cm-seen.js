/**
 * «طابق اللون» — سجل الصور اللي طلعت لكل مذيع (عشان ما تتكرر عليه لين يخلص المكتبة كلها).
 *
 * المالك: 'u:<رقم الحساب>' لو المذيع داخل بحسابه (يمشي معه على أي جهاز)، وإلا 'd:<معرّف الجهاز>'
 * (CMNet.deviceId بالمتصفح). القائمة مرتبة: الأقدم أول. جدول color_match_seen بـ db/database.js.
 */
'use strict';

var MAX_IDS = 2000;
var _db = null;
function db() { if (!_db) _db = require('../db/database'); return _db; }

function get(owner) {
    if (!owner) return [];
    try {
        var row = db().prepare('SELECT ids FROM color_match_seen WHERE owner = ?').get(String(owner));
        var ids = row ? JSON.parse(row.ids) : [];
        return Array.isArray(ids) ? ids.filter(function (x) { return typeof x === 'string'; }) : [];
    } catch (e) { return []; }
}

function set(owner, ids) {
    if (!owner) return;
    try {
        db().prepare('INSERT INTO color_match_seen (owner, ids, updated_at) VALUES (?, ?, ?) ON CONFLICT(owner) DO UPDATE SET ids = excluded.ids, updated_at = excluded.updated_at')
            .run(String(owner), JSON.stringify((ids || []).slice(-MAX_IDS)), Date.now());
    } catch (e) { }
}

module.exports = { get: get, set: set };
