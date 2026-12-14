/**
 * التصاميم المرفوعة — إطارات وبطاقات إقصاء وبطاقات فوز يرفعها الأدمن من
 * صفحة admin-designs.html وتطلع بالموقع على طول، بدون نشر ولا تعديل كود.
 *
 * - الصورة والصوت على Cloudinary (نفس حساب رفع المتجر). هنا ينحفظ الرابط بس.
 * - layout = أماكن الصورة/الصور والاسم بالبكسل على الصورة نفسها (من محرّر السحب).
 * - effects = مؤثرات جاهزة يختارها الأدمن: توهج (لون)، لمعة، فراشات.
 * - الإطار المرفوع = صف في custom_frames (إطار حصري عادي)، فالمنح والتفعيل
 *   والأكواد كلها تشتغل عليه بدون أي تغيير. custom_frame_id يربطه هنا.
 * - البطاقة المرفوعة مفتاحها 'up-<id>'، وتنضاف لكتالوج بطاقات الإقصاء/الفوز
 *   بـcollectibles-service.js كـ«منح محدود» (ما تطلع بالمتجر).
 *
 * toTemplate() يحوّل التصميم لنفس صيغة القوالب المكتوبة بالكود في
 * js/agp-player-card.js (FRAME_TEMPLATES) وjs/agp-elim-card.js وjs/agp-win-card.js
 * (CARD_TEMPLATES)، فالعرض بالألعاب يستخدم نفس الكود الموجود.
 *
 * هذا الملف ما يعتمد على collectibles-service (هو اللي يعتمد عليه)، عشان
 * ما يصير اعتماد دائري.
 */

'use strict';

var crypto = require('crypto');
var db = require('../db/database');
var config = require('../config');
var logger = require('../utils/logger');

var KINDS = ['frame', 'elim', 'win'];
var MAX_IMAGE_BYTES = 15 * 1024 * 1024;
var MAX_AUDIO_BYTES = 8 * 1024 * 1024;
var IMAGE_EXT = ['png', 'webp', 'gif', 'jpg', 'jpeg'];
var AUDIO_EXT = ['mp3', 'wav', 'ogg', 'm4a', 'webm'];
var MAX_SIDE = 4096;
var NAME_MAX = 60;
var HEX = /^#[0-9a-f]{6}$/i;
// مؤثر الفراشات يستخدم أجنحة assets/butterflies/butterfly-wing-<skin>.webp
var BUTTERFLY_SKIN = 'red-lily';

db.exec(
  'CREATE TABLE IF NOT EXISTS uploaded_designs (' +
  ' id INTEGER PRIMARY KEY AUTOINCREMENT,' +
  " kind TEXT NOT NULL CHECK(kind IN ('frame','elim','win'))," +
  ' name_ar TEXT NOT NULL,' +
  ' image_url TEXT NOT NULL,' +
  ' sound_url TEXT,' +
  ' width INTEGER NOT NULL,' +
  ' height INTEGER NOT NULL,' +
  ' layout TEXT NOT NULL,' +
  " effects TEXT NOT NULL DEFAULT '{}'," +
  ' custom_frame_id INTEGER,' +
  ' created_by INTEGER,' +
  ' created_at INTEGER NOT NULL,' +
  ' updated_at INTEGER NOT NULL)'
);

function now() { return Date.now(); }

/* ----------------------------------------------------------------------
 * كاش بالذاكرة — getEquippedFrame/getElimCard تنقرأ مع كل تعليق بالبث،
 * فالقائمة تنقرأ من القاعدة مرة وحدة وتتصفّر مع أي إضافة/تعديل/حذف.
 * ---------------------------------------------------------------------- */
var _cache = null;
function all() {
  if (_cache) return _cache;
  _cache = db.prepare('SELECT * FROM uploaded_designs ORDER BY id DESC').all().map(parseRow);
  return _cache;
}
function invalidate() { _cache = null; }

function parseRow(row) {
  var layout = {}, effects = {};
  try { layout = JSON.parse(row.layout) || {}; } catch (e) { layout = {}; }
  try { effects = JSON.parse(row.effects) || {}; } catch (e) { effects = {}; }
  return {
    id: row.id,
    kind: row.kind,
    nameAr: row.name_ar,
    imageUrl: row.image_url,
    soundUrl: row.sound_url || null,
    width: row.width,
    height: row.height,
    layout: layout,
    effects: effects,
    customFrameId: row.custom_frame_id || null,
    createdAt: row.created_at,
    updatedAt: row.updated_at
  };
}

/* ----------------------------------------------------------------------
 * التحقق من المدخلات
 * ---------------------------------------------------------------------- */

// الرابط لازم يكون من حساب Cloudinary حقنا نفسه (ما نقبل روابط خارجية).
function isOurCloudUrl(url) {
  if (typeof url !== 'string' || url.length > 600) return false;
  var cloud = config.cloudinaryCloudName;
  if (!cloud) return false;
  return url.indexOf('https://res.cloudinary.com/' + cloud + '/') === 0 && !/["'<>\s()\\]/.test(url);
}

function num(v) { var n = Number(v); return isFinite(n) ? n : NaN; }

// مربع {x,y,w,h} داخل حدود الصورة، بأرقام صحيحة.
function cleanBox(b, W, H) {
  if (!b || typeof b !== 'object') return null;
  var x = Math.round(num(b.x)), y = Math.round(num(b.y)), w = Math.round(num(b.w)), h = Math.round(num(b.h));
  if ([x, y, w, h].some(isNaN)) return null;
  if (w < 4 || h < 4) return null;
  // مسموح يطلع شوي برا الصورة (حافة الدائرة)، بس مو كثير.
  if (x < -W * 0.1 || y < -H * 0.1 || x + w > W * 1.1 || y + h > H * 1.1) return null;
  return { x: x, y: y, w: w, h: h };
}

function cleanColor(c, fallback) { return typeof c === 'string' && HEX.test(c) ? c.toLowerCase() : fallback; }

function cleanLayout(kind, l, W, H) {
  l = l || {};
  var out = {};
  if (kind === 'frame') {
    out.avatar = cleanBox(l.avatar, W, H);
    out.name = cleanBox(l.name, W, H);
    if (!out.avatar || !out.name) return null;
    var c = cleanBox(l.content, W, H) || { x: 0, y: 0, w: W, h: H };
    out.content = { x: 0, y: Math.max(0, c.y), w: W, h: Math.min(H - Math.max(0, c.y), c.h) };
    out.textColor = cleanColor(l.textColor, '#ffffff');
    out.printedName = Boolean(l.printedName);
    return out;
  }
  if (kind === 'elim') {
    out.actor = cleanBox(l.actor, W, H);
    out.target = cleanBox(l.target, W, H);
    if (!out.actor || !out.target) return null;
    out.text = l.text ? cleanBox(l.text, W, H) : null;
    out.textColor = cleanColor(l.textColor, '#ffe8a8');
    out.avatarBg = cleanColor(l.avatarBg, '#111216');
    return out;
  }
  // win
  out.photo = cleanBox(l.photo, W, H);
  out.name = cleanBox(l.name, W, H);
  if (!out.photo || !out.name) return null;
  out.detail = l.detail ? cleanBox(l.detail, W, H) : null;
  out.textColor = cleanColor(l.textColor, '#ffffff');
  out.detailColor = cleanColor(l.detailColor, out.textColor);
  out.avatarBg = cleanColor(l.avatarBg, '#111216');
  return out;
}

function cleanEffects(e) {
  e = e || {};
  return {
    glow: e.glow ? cleanColor(e.glow, null) : null,
    shine: Boolean(e.shine),
    butterflies: Boolean(e.butterflies)
  };
}

function cleanName(s) {
  return String(s || '').replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, NAME_MAX);
}

function validate(input, existing) {
  input = input || {};
  var kind = existing ? existing.kind : String(input.kind || '');
  if (KINDS.indexOf(kind) === -1) return { error: 'unknown_kind' };
  var name = input.nameAr !== undefined ? cleanName(input.nameAr) : (existing ? existing.nameAr : '');
  if (!name) return { error: 'empty_name' };

  var imageUrl = input.imageUrl !== undefined ? input.imageUrl : (existing && existing.imageUrl);
  if (!isOurCloudUrl(imageUrl)) return { error: 'invalid_image_url' };
  var W = input.width !== undefined ? Math.round(num(input.width)) : (existing && existing.width);
  var H = input.height !== undefined ? Math.round(num(input.height)) : (existing && existing.height);
  if (!(W >= 64 && H >= 64 && W <= MAX_SIDE && H <= MAX_SIDE)) return { error: 'invalid_size' };

  var soundUrl = null;
  if (kind !== 'frame') {
    soundUrl = input.soundUrl !== undefined ? input.soundUrl : (existing && existing.soundUrl);
    if (soundUrl === '' || soundUrl === undefined) soundUrl = null;
    if (soundUrl !== null && !isOurCloudUrl(soundUrl)) return { error: 'invalid_sound_url' };
  }

  var layout = cleanLayout(kind, input.layout !== undefined ? input.layout : (existing && existing.layout), W, H);
  if (!layout) return { error: 'invalid_layout' };
  var effects = cleanEffects(input.effects !== undefined ? input.effects : (existing && existing.effects));

  return { kind: kind, name: name, imageUrl: imageUrl, soundUrl: soundUrl, W: W, H: H, layout: layout, effects: effects };
}

/* ----------------------------------------------------------------------
 * تحويل التصميم لقالب العرض (نفس صيغة القوالب المكتوبة بالكود)
 * ---------------------------------------------------------------------- */

function hexToRgb(hex) {
  var n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
function rgbStr(hex) { return hexToRgb(hex).join(','); }
function mix(hex, to, t) {
  var a = hexToRgb(hex), b = hexToRgb(to);
  return '#' + a.map(function (v, i) {
    var c = Math.round(v + (b[i] - v) * t);
    return (c < 16 ? '0' : '') + c.toString(16);
  }).join('');
}
// نفس أسلوب ألوان البطاقات الحالية: فاتح فوق، اللون بالنص، أغمق تحت.
function gradient(hex) {
  return 'linear-gradient(180deg,' + mix(hex, '#ffffff', 0.6) + ' 0%,' + hex + ' 50%,' + mix(hex, '#000000', 0.3) + ' 100%)';
}

function pct(v, total) { return Math.round(v / total * 10000) / 100; }

function cardKey(d) { return 'up-' + d.id; }

function toTemplate(d) {
  var L = d.layout, E = d.effects || {};
  if (d.kind === 'frame') {
    var top = L.content.y, ch = L.content.h;
    var t = {
      canvasW: d.width, canvasH: d.height, contentTop: top, contentHeight: ch,
      avatarLeftPct: pct(L.avatar.x, d.width), avatarTopPct: pct(L.avatar.y - top, ch),
      avatarWidthPct: pct(L.avatar.w, d.width), avatarHeightPct: pct(L.avatar.h, ch),
      nameLeftPct: pct(L.name.x, d.width), nameTopPct: pct(L.name.y - top, ch),
      nameWidthPct: pct(L.name.w, d.width), nameHeightPct: pct(L.name.h, ch),
      textColor: L.textColor
    };
    if (L.printedName) t.printedName = true;
    if (E.glow) t.edgeGlow = rgbStr(E.glow);
    if (E.shine) t.shine = true;
    if (E.butterflies) t.butterflies = BUTTERFLY_SKIN;
    return t;
  }
  if (d.kind === 'elim') {
    var e = {
      image: d.imageUrl, width: d.width, height: d.height,
      actorHole: L.actor, targetHole: L.target, holeBleed: Math.max(4, Math.round(Math.min(L.actor.w, L.target.w) * 0.025)),
      textColor: gradient(L.textColor), avatarBg: L.avatarBg
    };
    if (L.text) e.textBox = L.text;
    if (d.soundUrl) e.sound = d.soundUrl;
    e.up = { glow: E.glow ? rgbStr(E.glow) : null, shine: Boolean(E.shine), butterflies: E.butterflies ? BUTTERFLY_SKIN : null };
    return e;
  }
  var w = {
    image: d.imageUrl, width: d.width, height: d.height,
    photoHole: L.photo, holeBleed: Math.max(4, Math.round(L.photo.w * 0.02)),
    nameBox: L.name, detailBox: L.detail || null,
    textColor: gradient(L.textColor), detailColor: gradient(L.detailColor),
    fallbackBg: L.avatarBg, fallbackColor: mix(L.textColor, '#ffffff', 0.4)
  };
  if (!L.detail) w.maxLines = 0;
  if (d.soundUrl) w.sound = d.soundUrl;
  w.up = { glow: E.glow ? rgbStr(E.glow) : null, shine: Boolean(E.shine), butterflies: E.butterflies ? BUTTERFLY_SKIN : null };
  return w;
}

/* ----------------------------------------------------------------------
 * القراءة — للكتالوج والألعاب
 * ---------------------------------------------------------------------- */

function list() { return all().map(function (d) { return Object.assign({ template: toTemplate(d), cardKey: d.kind === 'frame' ? null : cardKey(d) }, d); }); }

function byCardKey(kind, key) {
  var m = /^up-(\d+)$/.exec(String(key || ''));
  if (!m) return null;
  var id = Number(m[1]);
  return all().filter(function (d) { return d.id === id && d.kind === kind; })[0] || null;
}

/** بطاقات مرفوعة بصيغة كتالوج collectibles (key/displayNameAr/imageFilename/limited). */
function catalogEntries(kind) {
  return all().filter(function (d) { return d.kind === kind; }).map(function (d) {
    return { key: cardKey(d), displayNameAr: d.nameAr, imageFilename: d.imageUrl, limited: true, uploaded: true };
  });
}

/** قالب بطاقة مرفوعة بمفتاحها ('up-<id>') — أو null. */
function cardTemplate(kind, key) {
  var d = byCardKey(kind, key);
  return d ? toTemplate(d) : null;
}

/** قالب إطار مرفوع بمعرّف صفه في custom_frames — أو null. */
function frameTemplateByCustomId(customFrameId) {
  var id = Number(customFrameId);
  var d = all().filter(function (x) { return x.kind === 'frame' && x.customFrameId === id; })[0];
  return d ? toTemplate(d) : null;
}

/**
 * كل القوالب (مسار عام): الألعاب تحمّلها مرة وحدة عشان تعرض التصميم حتى لو
 * لعبة ما نقلت القالب مع اللاعب. الإطارات بمفتاح رابط الصورة، والبطاقات بالمفتاح.
 */
function publicTemplates() {
  var out = { frames: {}, elim: {}, win: {} };
  all().forEach(function (d) {
    if (d.kind === 'frame') out.frames[d.imageUrl] = toTemplate(d);
    else out[d.kind][cardKey(d)] = toTemplate(d);
  });
  return out;
}

/* ----------------------------------------------------------------------
 * الإدارة (الأدمن فقط)
 * ---------------------------------------------------------------------- */

function uploadSignature(input) {
  if (!(config.cloudinaryCloudName && config.cloudinaryApiKey && config.cloudinaryApiSecret)) return { success: false, error: 'uploads_not_configured' };
  input = input || {};
  var type = input.type === 'audio' ? 'audio' : 'image';
  var ext = String(input.fileName || '').split('.').pop().toLowerCase();
  var allowed = type === 'audio' ? AUDIO_EXT : IMAGE_EXT;
  if (allowed.indexOf(ext) === -1) return { success: false, error: 'file_type_not_allowed' };
  var size = Number(input.fileSize);
  if (!isFinite(size) || size <= 0) return { success: false, error: 'invalid_file_size' };
  if (size > (type === 'audio' ? MAX_AUDIO_BYTES : MAX_IMAGE_BYTES)) return { success: false, error: 'file_too_large' };
  var params = {
    allowed_formats: allowed.join(','),
    public_id: 'agp-designs/' + (type === 'audio' ? 'sounds/' : '') + crypto.randomBytes(12).toString('hex'),
    timestamp: Math.floor(now() / 1000)
  };
  var toSign = Object.keys(params).sort().map(function (k) { return k + '=' + params[k]; }).join('&');
  return {
    success: true,
    apiKey: config.cloudinaryApiKey,
    // الصوت ينرفع على مسار video (هذا نظام Cloudinary للصوتيات).
    uploadUrl: 'https://api.cloudinary.com/v1_1/' + encodeURIComponent(config.cloudinaryCloudName) + '/' + (type === 'audio' ? 'video' : 'image') + '/upload',
    params: params,
    signature: crypto.createHash('sha1').update(toSign + config.cloudinaryApiSecret).digest('hex')
  };
}

function getById(id) {
  id = Number(id);
  return all().filter(function (d) { return d.id === id; })[0] || null;
}

function create(input, adminId) {
  var v = validate(input, null);
  if (v.error) return { success: false, error: v.error };
  var t = now();
  var id = db.transaction(function () {
    var customId = null;
    if (v.kind === 'frame') {
      customId = Number(db.prepare('INSERT INTO custom_frames (image_filename, display_name_ar, created_at) VALUES (?, ?, ?)').run(v.imageUrl, v.name, t).lastInsertRowid);
    }
    return Number(db.prepare(
      'INSERT INTO uploaded_designs (kind, name_ar, image_url, sound_url, width, height, layout, effects, custom_frame_id, created_by, created_at, updated_at) ' +
      'VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
    ).run(v.kind, v.name, v.imageUrl, v.soundUrl, v.W, v.H, JSON.stringify(v.layout), JSON.stringify(v.effects), customId, adminId || null, t, t).lastInsertRowid);
  })();
  invalidate();
  var created = getById(id);
  // الإطار المرفوع حصري من البداية (نفس الإطار الحصري اليدوي): ما يطلع
  // بالأكواد الجماعية لين الأدمن يرجّعه بنفسه. require متأخر = بدون اعتماد دائري.
  if (created.customFrameId) require('../collectibles/collectibles-service').excludeFromChoiceCodes('custom', created.customFrameId);
  logger.log('Designs: admin ' + adminId + ' uploaded ' + v.kind + ' design #' + id);
  var d = getById(id);
  return { success: true, design: Object.assign({ template: toTemplate(d), cardKey: d.kind === 'frame' ? null : cardKey(d) }, d) };
}

function update(input, adminId) {
  input = input || {};
  var existing = getById(input.id);
  if (!existing) return { success: false, error: 'not_found' };
  var v = validate(input, existing);
  if (v.error) return { success: false, error: v.error };
  db.transaction(function () {
    db.prepare('UPDATE uploaded_designs SET name_ar = ?, image_url = ?, sound_url = ?, width = ?, height = ?, layout = ?, effects = ?, updated_at = ? WHERE id = ?')
      .run(v.name, v.imageUrl, v.soundUrl, v.W, v.H, JSON.stringify(v.layout), JSON.stringify(v.effects), now(), existing.id);
    if (existing.customFrameId) {
      db.prepare('UPDATE custom_frames SET image_filename = ?, display_name_ar = ? WHERE id = ?').run(v.imageUrl, v.name, existing.customFrameId);
    }
  })();
  invalidate();
  logger.log('Designs: admin ' + adminId + ' updated design #' + existing.id);
  var d = getById(existing.id);
  return { success: true, design: Object.assign({ template: toTemplate(d), cardKey: d.kind === 'frame' ? null : cardKey(d) }, d) };
}

/** عدد اللي يملكون التصميم — الحذف مسموح بس لو ما أحد يملكه. */
function ownersCount(d) {
  if (d.kind === 'frame') {
    return d.customFrameId ? db.prepare("SELECT COUNT(*) AS n FROM user_frames WHERE frame_type = 'custom' AND frame_ref = ?").get(String(d.customFrameId)).n : 0;
  }
  var table = d.kind === 'elim' ? 'user_elim_cards' : 'user_win_cards';
  return db.prepare('SELECT COUNT(*) AS n FROM ' + table + ' WHERE card_key = ?').get(cardKey(d)).n;
}

// كل الأشياء اللي تمنع الحذف: ملّاك، أو أكواد انولّدت له، أو باكج فيه التصميم.
function usage(d) {
  var codes = 0, bundles = 0;
  if (d.kind === 'frame') {
    if (d.customFrameId) {
      codes = db.prepare("SELECT COUNT(*) AS n FROM frame_codes WHERE frame_type = 'custom' AND frame_ref = ?").get(String(d.customFrameId)).n;
      bundles = db.prepare('SELECT COUNT(*) AS n FROM bundles WHERE items LIKE ?').get('%"frameType":"custom","frameRef":' + JSON.stringify(String(d.customFrameId)) + '%').n;
    }
  } else {
    codes = db.prepare('SELECT COUNT(*) AS n FROM card_codes WHERE card_kind = ? AND card_key = ?').get(d.kind, cardKey(d)).n;
    bundles = db.prepare('SELECT COUNT(*) AS n FROM bundles WHERE items LIKE ?').get('%"kind":' + JSON.stringify(d.kind) + ',"cardKey":' + JSON.stringify(cardKey(d)) + '%').n;
  }
  return { owners: ownersCount(d), codes: codes, bundles: bundles };
}

/**
 * الحذف مسموح بس لتصميم ما انستخدم: ما أحد يملكه، وما له أكواد ولا باكج.
 * غير كذا يرجع design_in_use مع الأعداد (والتعديل يبقى متاح دائماً).
 */
function remove(input, adminId) {
  var d = getById(input && input.id);
  if (!d) return { success: false, error: 'not_found' };
  var u = usage(d);
  if (u.owners || u.codes || u.bundles) return { success: false, error: 'design_in_use', usage: u };
  db.transaction(function () {
    db.prepare('DELETE FROM uploaded_designs WHERE id = ?').run(d.id);
    if (d.customFrameId) db.prepare('DELETE FROM custom_frames WHERE id = ?').run(d.customFrameId);
  })();
  invalidate();
  logger.log('Designs: admin ' + adminId + ' deleted design #' + d.id);
  return { success: true };
}

function adminList() {
  return { success: true, designs: list().map(function (d) { d.usage = usage(d); return d; }), uploadsConfigured: Boolean(config.cloudinaryCloudName && config.cloudinaryApiKey && config.cloudinaryApiSecret) };
}

module.exports = {
  KINDS: KINDS,
  catalogEntries: catalogEntries,
  cardTemplate: cardTemplate,
  frameTemplateByCustomId: frameTemplateByCustomId,
  publicTemplates: publicTemplates,
  uploadSignature: uploadSignature,
  adminList: adminList,
  create: create,
  update: update,
  remove: remove,
  // للاختبارات
  _toTemplate: toTemplate,
  _invalidate: invalidate
};
