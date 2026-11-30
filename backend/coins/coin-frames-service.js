'use strict';

/**
 * إطارات الاسترداد بعملات أيمن — قائمة يديرها الأدمن يدوياً (admin.html ← أكواد
 * الاسترداد ← «الاسترداد بالعملات»): يضيف الإطار وسعره بالعملات، ويظهر فوراً
 * بمحفظة البروفايل (قسم «عملات أيمن»). ما ينضاف أي إطار تلقائياً.
 *
 * نظام العملات نفسه (الرصيد والكسب والصرف) ما انبنى للحين: config.coinsEnabled
 * مطفي، فالقائمة تظهر للمستخدم بزر «قريباً» والاسترداد الفعلي ينبني مع العملات.
 * الجدول coin_frames (هنا).
 */

var db = require('../db/database');
var config = require('../config');
var logger = require('../utils/logger');
var collectibles = require('../collectibles/collectibles-service');

var MAX_PRICE = 1000000;

db.exec('CREATE TABLE IF NOT EXISTS coin_frames (' +
    'id INTEGER PRIMARY KEY AUTOINCREMENT, frame_type TEXT NOT NULL, frame_ref TEXT NOT NULL, price INTEGER NOT NULL, ' +
    'created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL, UNIQUE (frame_type, frame_ref))');

function mapRow(r) {
    var d = collectibles.frameDisplay(r.frame_type, r.frame_ref);
    if (!d) return null; // الإطار انحذف من الموقع
    return { id: r.id, frameType: r.frame_type, frameRef: r.frame_ref, price: r.price, displayNameAr: d.displayNameAr || r.frame_ref, imageFilename: d.imageFilename || '', createdAt: r.created_at };
}

/** القائمة (الأحدث إضافة أول). */
function list() {
    return db.prepare('SELECT * FROM coin_frames ORDER BY created_at DESC, id DESC').all().map(mapRow).filter(Boolean);
}

/** للمحفظة بالبروفايل: الإطارات + هل الاسترداد شغّال. */
function publicList() {
    return { success: true, enabled: Boolean(config.coinsEnabled), frames: list() };
}

function cleanPrice(price) {
    price = Number(price);
    return Number.isInteger(price) && price >= 1 && price <= MAX_PRICE ? price : null;
}

/** الأدمن: إضافة إطار بسعره. */
function add(frameType, frameRef, price) {
    frameType = String(frameType || ''); frameRef = String(frameRef || '');
    if ((frameType !== 'catalog' && frameType !== 'custom') || !collectibles.frameDisplay(frameType, frameRef)) return { success: false, error: 'unknown_frame' };
    var p = cleanPrice(price);
    if (!p) return { success: false, error: 'invalid_price' };
    if (db.prepare('SELECT 1 FROM coin_frames WHERE frame_type = ? AND frame_ref = ?').get(frameType, frameRef)) return { success: false, error: 'already_added' };
    var t = Date.now();
    var info = db.prepare('INSERT INTO coin_frames (frame_type, frame_ref, price, created_at, updated_at) VALUES (?, ?, ?, ?, ?)').run(frameType, frameRef, p, t, t);
    logger.log('CoinFrames: added ' + frameType + ':' + frameRef + ' for ' + p + ' coins');
    return { success: true, frame: mapRow(db.prepare('SELECT * FROM coin_frames WHERE id = ?').get(info.lastInsertRowid)) };
}

/** الأدمن: تعديل السعر. */
function setPrice(id, price) {
    var p = cleanPrice(price);
    if (!p) return { success: false, error: 'invalid_price' };
    var r = db.prepare('UPDATE coin_frames SET price = ?, updated_at = ? WHERE id = ?').run(p, Date.now(), Number(id));
    return r.changes ? { success: true } : { success: false, error: 'not_found' };
}

/** الأدمن: شيل الإطار من القائمة (المستخدمين اللي أخذوه يبقى لهم). */
function remove(id) {
    var r = db.prepare('DELETE FROM coin_frames WHERE id = ?').run(Number(id));
    if (r.changes) logger.log('CoinFrames: removed #' + id);
    return r.changes ? { success: true } : { success: false, error: 'not_found' };
}

module.exports = { list: list, publicList: publicList, add: add, setPrice: setPrice, remove: remove, MAX_PRICE: MAX_PRICE };
