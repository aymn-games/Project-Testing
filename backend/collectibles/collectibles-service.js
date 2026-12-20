/**
 * AGP COLLECTIBLES SERVICE — إطارات + دخوليات (منح/سحب/تفعيل). يدير 3
 * أشياء منفصلة لكل مستخدم:
 * 1) كتالوج الإطارات الثابت (frame_catalog) — 4 "خاصة" + 7 "مستوى".
 * 2) إطارات حصرية حرة (custom_frames) — اسم ملف حر يكتبه الأدمن كل منح.
 * 3) الدخولية (user_entrances) — نموذج أنيميشن (gold/neon/fire/ice) + نص
 *    حر، مع عمود enabled (تفعيل/إيقاف ذاتي من صاحب الحساب).
 * 4) بطاقات الإقصاء (user_elim_cards) — منح يدوي من الأدمن، المستخدم يقدر
 *    يملك أكثر من بطاقة ويفعّل وحدة منها (أو يوقفها)، مستقلة عن الإطارات.
 * 5) بطاقة الفوز (user_win_cards) — نفس نمط بطاقة الإقصاء بالضبط، تظهر
 *    بدل شاشة الفوز العادية لو الفائز يملكها ومفعّلها.
 *
 * قاعدة "الحزمة التلقائية": منح أي إطار من الأربعة "الخاصة" يمنح تلقائياً
 * دخولية مطابقة (من frame_catalog.default_entrance_*، أو مخصصة). أي إطار
 * آخر (مستوى أو حصري) لا يمنح دخولية — فقط الأدمن يضيفها عبر setEntrance().
 *
 * ⚠️ grantFrame لا تتحقق من level_points_required — أي إطار يُمنح فوراً
 * بصرف النظر عن نقاط المستخدم؛ فتح المستوى تلقائياً (autoGrantOnLevelUp)
 * مسار إضافي منفصل، وليس القيد الوحيد.
 */

'use strict';

var crypto = require('crypto');
var db = require('../db/database');
var logger = require('../utils/logger');
// التصاميم المرفوعة من صفحة admin-designs.html (إطارات وبطاقات) — راجع backend/designs/.
var designs = require('../designs/designs-service');

function now() { return Date.now(); }

/* ----------------------------------------------------------------------
 * كتالوج الإطارات الثابت
 * ---------------------------------------------------------------------- */

function getCatalog() {
  return db.prepare("SELECT * FROM frame_catalog ORDER BY (kind = 'level'), slug").all();
}

function getCatalogEntry(slug) {
  return db.prepare('SELECT * FROM frame_catalog WHERE slug = ?').get(slug);
}

/**
 * تعديل الأدمن لصف كتالوج موجود مسبقاً (لا إنشاء صفوف جديدة هنا — الكتالوج
 * ثابت من حيث العدد والملفات، فقط بياناته الوصفية قابلة للتعديل).
 * @returns {{success: boolean, error?: string}}
 */
function updateCatalogEntry(slug, fields) {
  var entry = getCatalogEntry(slug);
  if (!entry) return { success: false, error: 'unknown_slug' };

  var displayName = fields.displayNameAr !== undefined ? String(fields.displayNameAr).trim() : entry.display_name_ar;
  var levelPoints = entry.level_points_required;
  if (fields.levelPointsRequired !== undefined) {
    var n = Number(fields.levelPointsRequired);
    levelPoints = (fields.levelPointsRequired === null || fields.levelPointsRequired === '') ? null : (isNaN(n) ? entry.level_points_required : n);
  }
  var entranceTemplate = fields.defaultEntranceTemplate !== undefined ? (fields.defaultEntranceTemplate || null) : entry.default_entrance_template;
  var entranceText = fields.defaultEntranceText !== undefined ? (fields.defaultEntranceText || null) : entry.default_entrance_text;

  db.prepare(
    'UPDATE frame_catalog SET display_name_ar = ?, level_points_required = ?, default_entrance_template = ?, default_entrance_text = ? WHERE slug = ?'
  ).run(displayName, levelPoints, entranceTemplate, entranceText, slug);

  return { success: true };
}

/* ----------------------------------------------------------------------
 * إطارات حصرية حرة
 * ---------------------------------------------------------------------- */

function listCustomFrames() {
  return db.prepare('SELECT * FROM custom_frames ORDER BY created_at DESC').all();
}

/**
 * @returns {{success: boolean, id?: number, error?: string}}
 */
function createCustomFrame(imageFilename, displayNameAr) {
  imageFilename = (imageFilename || '').trim();
  if (!imageFilename) return { success: false, error: 'empty_filename' };

  var info = db.prepare('INSERT INTO custom_frames (image_filename, display_name_ar, created_at) VALUES (?, ?, ?)')
    .run(imageFilename, (displayNameAr || '').trim(), now());

  return { success: true, id: info.lastInsertRowid };
}

/* ----------------------------------------------------------------------
 * منح/سحب/تفعيل الإطارات
 * ---------------------------------------------------------------------- */

/**
 * منح إطار لمستخدم. لا يتحقق من شرط المستوى إطلاقاً (راجع الملاحظة أعلى
 * الملف) — الاستدعاء نفسه هو التفويض. يمنح دخولية تلقائياً لو كان الإطار
 * من الأربعة "الخاصة" (frame_catalog.bundles_entrance = 1)، إلا لو
 * opts.skipEntranceBundle صراحة.
 *
 * @param {number} userId
 * @param {'catalog'|'custom'} frameType
 * @param {string} frameRef - slug (catalog) أو id كنص (custom)
 * @param {Object} [opts] - {grantedBy, entranceTemplate, entranceText, skipEntranceBundle}
 * @returns {{success: boolean, error?: string}}
 */
function grantFrame(userId, frameType, frameRef, opts) {
  opts = opts || {};
  frameRef = String(frameRef);

  if (frameType !== 'catalog' && frameType !== 'custom') return { success: false, error: 'invalid_frame_type' };

  var catalogEntry = null;
  if (frameType === 'catalog') {
    catalogEntry = getCatalogEntry(frameRef);
    if (!catalogEntry) return { success: false, error: 'unknown_catalog_slug' };
  } else {
    var customExists = db.prepare('SELECT id FROM custom_frames WHERE id = ?').get(frameRef);
    if (!customExists) return { success: false, error: 'unknown_custom_frame' };
  }

  db.prepare(
    'INSERT OR IGNORE INTO user_frames (user_id, frame_type, frame_ref, granted_by, equipped, granted_at) VALUES (?, ?, ?, ?, 0, ?)'
  ).run(userId, frameType, frameRef, opts.grantedBy || 'admin_manual', now());

  // الإطار ما يمنح دخولية بعد الآن (الدخوليات الجديدة تُمنح يدوياً فقط — grantEntrance).

  logger.log('Collectibles: granted frame ' + frameType + ':' + frameRef + ' to user ' + userId);

  return { success: true };
}

/**
 * سحب إطار من مستخدم — لا يزيل الدخولية المرتبطة تلقائياً (قد تكون
 * الدخولية شيء يبيه الأدمن يبقى رغم سحب الإطار)؛ لسحبها أيضاً استدعِ
 * clearEntrance بشكل منفصل.
 * @returns {{success: boolean}}
 */
function revokeFrame(userId, frameType, frameRef) {
  db.prepare('DELETE FROM user_frames WHERE user_id = ? AND frame_type = ? AND frame_ref = ?')
    .run(userId, frameType, String(frameRef));

  return { success: true };
}

/**
 * تفعيل إطار مملوك كالإطار الظاهر الوحيد (يُلغي تفعيل أي إطار آخر لنفس
 * المستخدم أولاً). يُستخدَم من صفحة البروفايل من صاحب الحساب نفسه.
 * @returns {{success: boolean, error?: string}}
 */
function setEquipped(userId, frameType, frameRef) {
  var owned = db.prepare('SELECT id FROM user_frames WHERE user_id = ? AND frame_type = ? AND frame_ref = ?')
    .get(userId, frameType, String(frameRef));

  if (!owned) return { success: false, error: 'not_owned' };

  var tx = db.transaction(function () {
    db.prepare('UPDATE user_frames SET equipped = 0 WHERE user_id = ?').run(userId);
    db.prepare('UPDATE user_frames SET equipped = 1 WHERE id = ?').run(owned.id);
  });

  tx();

  return { success: true };
}

/**
 * كل الإطارات المملوكة لمستخدم، مع بيانات العرض (اسم عربي + ملف الصورة)
 * مدموجة من الكتالوج أو من custom_frames حسب النوع.
 * @returns {Array<Object>}
 */
function getUserFrames(userId) {
  var rows = db.prepare('SELECT * FROM user_frames WHERE user_id = ? ORDER BY granted_at DESC').all(userId);

  return rows.map(function (row) {
    var display = { image_filename: null, display_name_ar: '' };

    if (row.frame_type === 'catalog') {
      var cat = getCatalogEntry(row.frame_ref);
      if (cat) display = { image_filename: cat.image_filename, display_name_ar: cat.display_name_ar };
    } else {
      var custom = db.prepare('SELECT * FROM custom_frames WHERE id = ?').get(row.frame_ref);
      if (custom) display = { image_filename: custom.image_filename, display_name_ar: custom.display_name_ar };
    }

    var customizable = isNameStyleFrame(display.image_filename);
    var skin = skinOfFrame(display.image_filename);
    return {
      frameType: row.frame_type,
      frameRef: row.frame_ref,
      equipped: Boolean(row.equipped),
      grantedBy: row.granted_by,
      grantedAt: row.granted_at,
      imageFilename: display.image_filename,
      displayNameAr: display.display_name_ar,
      nameCustomizable: customizable,
      customName: customizable ? rowCustomName(row) : null,
      // باكج ملوّن: الألوان المتاحة واللون الحالي (يتغير من البروفايل).
      skin: skin,
      skinColors: skin ? SKIN_COLORS[skin].colors.slice() : null,
      color: skin ? getSkinColor(userId, skin) : null,
      previewImage: skin ? skinPreview(skin, getSkinColor(userId, skin), 'frame') : null,
      // إطار مرفوع من صفحة التصاميم — قالبه لمعاينة البروفايل.
      tpl: row.frame_type === 'custom' ? designs.frameTemplateByCustomId(row.frame_ref) : null
    };
  });
}

/* ------------------------------------------------------------------
 * تخصيص الاسم على الإطار — صاحب الإطار يكتب اسم (عربي أو إنقلش) ويختار
 * الخط واللون والحجم، ويطلع هذا الاسم على إطاره باللوبي بدل اسم تيك توك.
 *
 * يشتغل بس للإطارات اللي بـNAME_STYLE_FRAME_FILES (باسم ملف الصورة، نفس
 * مفتاح FRAME_TEMPLATES بـjs/agp-player-card.js). لتفعيله على إطار جديد:
 * أضف اسم ملفه هنا — والخطوط/الألوان نفس المفاتيح بـNAME_FONTS/NAME_COLORS
 * بـjs/agp-player-card.js.
 * ------------------------------------------------------------------ */
var NAME_STYLE_FRAME_FILES = ['frame-naif.png', 'frame-red-lily.png', 'frame-hathat.png', 'frame-hathat1.png', 'frame-pink-kitty.png', 'frame-spider-hero.png'];
var NAME_FONTS = ['cairo', 'tajawal', 'reem-kufi', 'lalezar', 'amiri', 'diwany'];
var NAME_COLORS = ['silver', 'gold', 'white', 'red', 'pink', 'purple', 'blue', 'sky', 'green'];
var NAME_TEXT_MAX = 16;
var NAME_SIZE_MIN = 80;
var NAME_SIZE_MAX = 220;

/* ------------------------------------------------------------------
 * لون الباكج — صاحب باكج ملوّن (مثل الزنبق الأحمر) يختار لون واحد يطبق على
 * الإطار وبطاقتي الإقصاء والفوز مع بعض. أول لون = الأصلي (ما ينحفظ له صف).
 * الصور الملونة ومؤثراتها معرّفة بـtpl.colors بـjs/agp-player-card.js
 * وjs/agp-elim-card.js وjs/agp-win-card.js بنفس المفاتيح.
 * ------------------------------------------------------------------ */
var SKIN_COLORS = {
  'red-lily': {
    frameFile: 'frame-red-lily.png', cardKey: 'red-lily', colors: ['red', 'blue', 'purple', 'pink', 'green', 'gold'],
    // صور الألوان (غير الأصلي) — للمعاينات المصغّرة بالبروفايل.
    previews: { frame: 'assets/frames/frame-red-lily-%s.webp', elim: 'assets/elim-cards/elim-card-red-lily-%s.webp', win: 'assets/win-cards/win-card-red-lily-%s.webp' }
  }
};

/** صورة المعاينة باللون المختار، أو null لو اللون الأصلي. */
function skinPreview(skin, color, kind) {
  var def = SKIN_COLORS[skin];
  if (!def || !color || color === def.colors[0] || !def.previews || !def.previews[kind]) return null;
  return def.previews[kind].replace('%s', color);
}

function skinOfFrame(imageFilename) {
  var k = Object.keys(SKIN_COLORS).filter(function (s) { return SKIN_COLORS[s].frameFile === imageFilename; })[0];
  return k || null;
}
function skinOfCard(cardKey) {
  var k = Object.keys(SKIN_COLORS).filter(function (s) { return SKIN_COLORS[s].cardKey === cardKey; })[0];
  return k || null;
}

/** اللون المحفوظ للباكج، أو الأصلي (أول لون). */
function getSkinColor(userId, skin) {
  var def = SKIN_COLORS[skin];
  if (!def) return null;
  var row = db.prepare('SELECT color FROM user_skin_colors WHERE user_id = ? AND skin = ?').get(userId, skin);
  return row && def.colors.indexOf(row.color) >= 0 ? row.color : def.colors[0];
}

/** يضيف color للحمولة لو المستخدم مختار لون غير الأصلي (الألعاب تتجاهله لو ما تعرفه). */
function withSkinColor(out, userId, skin) {
  if (!skin) return out;
  var c = getSkinColor(userId, skin);
  if (c && c !== SKIN_COLORS[skin].colors[0]) out.color = c;
  return out;
}

function ownsSkin(userId, skin) {
  var def = SKIN_COLORS[skin];
  if (!def) return false;
  if (db.prepare('SELECT 1 FROM user_elim_cards WHERE user_id = ? AND card_key = ?').get(userId, def.cardKey)) return true;
  if (db.prepare('SELECT 1 FROM user_win_cards WHERE user_id = ? AND card_key = ?').get(userId, def.cardKey)) return true;
  return getUserFrames(userId).some(function (f) { return f.imageFilename === def.frameFile; });
}

/**
 * صاحب الباكج يغيّر لونه (الإطار + البطاقتين).
 * @returns {{success: boolean, color?: string, error?: 'invalid_skin'|'invalid_color'|'not_owned'}}
 */
function setSkinColor(userId, skin, color) {
  skin = String(skin || ''); color = String(color || '');
  var def = SKIN_COLORS[skin];
  if (!def) return { success: false, error: 'invalid_skin' };
  if (def.colors.indexOf(color) < 0) return { success: false, error: 'invalid_color' };
  if (!ownsSkin(userId, skin)) return { success: false, error: 'not_owned' };
  db.prepare('INSERT INTO user_skin_colors (user_id, skin, color, updated_at) VALUES (?, ?, ?, ?) ' +
    'ON CONFLICT(user_id, skin) DO UPDATE SET color = excluded.color, updated_at = excluded.updated_at')
    .run(userId, skin, color, now());
  return { success: true, color: color };
}

function isNameStyleFrame(imageFilename) {
  return NAME_STYLE_FRAME_FILES.indexOf(String(imageFilename || '')) >= 0;
}

/** التخصيص المحفوظ بصف user_frames، أو null لو ما كتب اسم. */
function rowCustomName(row) {
  if (!row || !row.name_text) return null;
  return {
    text: row.name_text,
    font: NAME_FONTS.indexOf(row.name_font) >= 0 ? row.name_font : NAME_FONTS[0],
    color: NAME_COLORS.indexOf(row.name_color) >= 0 ? row.name_color : NAME_COLORS[0],
    size: Math.max(NAME_SIZE_MIN, Math.min(NAME_SIZE_MAX, parseInt(row.name_size, 10) || 100))
  };
}

/**
 * ينظّف الاسم: حروف (أي لغة) وأرقام ومسافات و _ - . بس، بحد 16 حرف،
 * وبدون روابط. يرجع {text} أو {error}.
 */
function cleanFrameName(text) {
  var t = String(text == null ? '' : text).replace(/[\u0000-\u001f\u007f]/g, '').replace(/\s+/g, ' ').trim();
  if (!t) return { text: '' };
  if (Array.from(t).length > NAME_TEXT_MAX) return { error: 'name_too_long' };
  if (!/^[\p{L}\p{M}\p{N} _.\-]+$/u.test(t)) return { error: 'invalid_chars' };
  if (/https?|www\.|\.(com|net|org|sa|me|io|gg|ly)\b/i.test(t)) return { error: 'invalid_name' };
  return { text: t };
}

/**
 * صاحب الإطار يحفظ تخصيص اسمه. text فاضي = يرجع لاسم تيك توك.
 * @param {{frameType, frameRef, text, font, color, size}} input
 */
function setFrameName(userId, input) {
  input = input || {};
  var row = db.prepare('SELECT * FROM user_frames WHERE user_id = ? AND frame_type = ? AND frame_ref = ?')
    .get(userId, String(input.frameType || ''), String(input.frameRef == null ? '' : input.frameRef));
  if (!row) return { success: false, error: 'not_owned' };
  var display = frameDisplay(row.frame_type, row.frame_ref);
  if (!display || !isNameStyleFrame(display.imageFilename)) return { success: false, error: 'not_customizable' };

  var cleaned = cleanFrameName(input.text);
  if (cleaned.error) return { success: false, error: cleaned.error };
  var font = String(input.font || NAME_FONTS[0]);
  var color = String(input.color || NAME_COLORS[0]);
  if (NAME_FONTS.indexOf(font) < 0) return { success: false, error: 'invalid_font' };
  if (NAME_COLORS.indexOf(color) < 0) return { success: false, error: 'invalid_color' };
  var size = parseInt(input.size, 10);
  if (!(size >= NAME_SIZE_MIN && size <= NAME_SIZE_MAX)) size = 100;

  db.prepare('UPDATE user_frames SET name_text = ?, name_font = ?, name_color = ?, name_size = ? WHERE id = ?')
    .run(cleaned.text || null, font, color, size, row.id);
  return { success: true, customName: rowCustomName({ name_text: cleaned.text || null, name_font: font, name_color: color, name_size: size }) };
}

/** الأدمن يصفّر اسم مستخدم على إطار (يرجع لاسم تيك توك). */
function resetFrameName(userId, frameType, frameRef) {
  var info = db.prepare('UPDATE user_frames SET name_text = NULL WHERE user_id = ? AND frame_type = ? AND frame_ref = ?')
    .run(userId, String(frameType || ''), String(frameRef == null ? '' : frameRef));
  if (!info.changes) return { success: false, error: 'not_owned' };
  logger.log('Collectibles: admin reset frame name for user ' + userId + ' on ' + frameType + ':' + frameRef);
  return { success: true };
}

/**
 * الإطار المفعَّل حالياً لمستخدم مسجَّل، فقط لو ربط ووثَّق (tiktok_verified
 * = 1) نفس يوزرنيم التيك توك الممرَّر. يُستخدَم عند كل تعليق وارد بالشات.
 *
 * ⚠️ الاستعلام مكرَّر عمداً (بدل authService.findVerifiedUserByTikTok)
 * لتفادي اعتمادية دائرية — auth-service.js يستورد هذا الملف أصلاً.
 *
 * @param {string} tiktokUsername - يوزرنيم تيك توك خام (بدون بادئة 'tiktok:')
 * @returns {{frameType: string, frameRef: string, imageFilename: string}|null}
 */
function getEquippedFrameForVerifiedTikTok(tiktokUsername) {
  tiktokUsername = (tiktokUsername || '').trim();
  if (!tiktokUsername) return null;

  // "= ? COLLATE NOCASE" بدل LOWER() — يسمح باستخدام فهرس
  // idx_users_tiktok_username_nocase بدل مسح جدول users كاملاً كل تعليق.
  var user = db.prepare(
    'SELECT id FROM users WHERE tiktok_verified = 1 AND tiktok_username = ? COLLATE NOCASE'
  ).get(tiktokUsername);

  if (!user) return null;

  var row = db.prepare('SELECT * FROM user_frames WHERE user_id = ? AND equipped = 1').get(user.id);
  if (!row) return null;

  var imageFilename = null;
  if (row.frame_type === 'catalog') {
    var cat = getCatalogEntry(row.frame_ref);
    if (cat) imageFilename = cat.image_filename;
  } else {
    var custom = db.prepare('SELECT * FROM custom_frames WHERE id = ?').get(row.frame_ref);
    if (custom) imageFilename = custom.image_filename;
  }

  if (!imageFilename) return null;

  var out = { frameType: row.frame_type, frameRef: row.frame_ref, imageFilename: imageFilename };
  // إطار مرفوع من صفحة التصاميم: قالبه (أماكن الصورة والاسم والمؤثرات) يوصل مع التعليق — js/agp-player-card.js.
  var uploadedTpl = row.frame_type === 'custom' ? designs.frameTemplateByCustomId(row.frame_ref) : null;
  if (uploadedTpl) out.tpl = uploadedTpl;
  // الاسم المخصص (لو الإطار يسمح وكتب اسم) — اللوبي يكتبه بدل اسم تيك توك.
  var customName = isNameStyleFrame(imageFilename) ? rowCustomName(row) : null;
  if (customName) out.customName = customName;
  return withSkinColor(out, user.id, skinOfFrame(imageFilename));
}

/**
 * الدخولية النشطة حالياً لمستخدم مسجَّل، فقط لو ربط ووثَّق نفس يوزرنيم
 * التيك توك الممرَّر — نظير getEquippedFrameForVerifiedTikTok أعلاه.
 *
 * تُستبعَد أي دخولية مُطفأة ذاتياً (enabled = 0)، وأيضاً أي دخولية بلا
 * إطار مُجهَّز فعلاً (user_frames.equipped = 1) لنفس المستخدم — تفعيل
 * الدخولية ذاتياً وتجهيز إطار شيئان منفصلان، وكلاهما مطلوب للظهور باللوبي.
 * لا حذف بيانات — enabled يبقى كما هو، فقط شرط عرض إضافي هنا.
 * @param {string} tiktokUsername - يوزرنيم تيك توك خام (بدون بادئة 'tiktok:')
 * @returns {{templateKey: string, entranceText: string}|null}
 */
function getEquippedEntranceForVerifiedTikTok(tiktokUsername) {
  tiktokUsername = (tiktokUsername || '').trim();
  if (!tiktokUsername) return null;

  var user = db.prepare(
    'SELECT id FROM users WHERE tiktok_verified = 1 AND tiktok_username = ? COLLATE NOCASE'
  ).get(tiktokUsername);

  if (!user) return null;

  // الدخولية مستقلة عن الإطار (ما يحتاج إطار مُجهَّز)، ولازم يكون يملكها.
  var row = db.prepare(
    'SELECT e.template_key, e.entrance_text, e.color, e.volume, e.name_style FROM user_entrances e ' +
    'JOIN user_owned_entrances o ON o.user_id = e.user_id AND o.entrance_key = e.template_key ' +
    'WHERE e.user_id = ? AND e.enabled = 1'
  ).get(user.id);
  if (!row || !ENTRANCE_BY_KEY[row.template_key]) return null;

  return { templateKey: row.template_key, entranceText: row.entrance_text || '', color: validColor(row.template_key, row.color), volume: cleanVolume(row.volume), nameStyle: parseNameStyle(row.name_style) };
}

/* ----------------------------------------------------------------------
 * الدخوليات — 9 نماذج (مؤثرات حقيقية + اسم + نص، 4 ثواني، js/agp-entrance.js).
 * تُمنح يدوياً من الأدمن مثل الإطارات (اللاعب يقدر يملك أكثر من وحدة ويفعّل
 * وحدة)، ومستقلة عن الإطار. اللاعب يعدّل نصها ولونها (ألوانها الجاهزة أو أي لون حر #rrggbb)
 * من بروفايله. المفاتيح القديمة (gold/neon/fire/ice) تتحوّل للجديدة.
 * ---------------------------------------------------------------------- */
var ENTRANCE_CATALOG = [
  { key: 'nitro', displayNameAr: 'نيترو', colors: ['blue', 'red', 'green', 'purple'], defaultText: 'وصل… افسحوا الطريق' },
  { key: 'royal', displayNameAr: 'ملكي', colors: ['gold', 'silver', 'rose'], defaultText: 'حيّوا الملك' },
  { key: 'princess', displayNameAr: 'الأميرة', colors: ['pink', 'purple', 'sky'], defaultText: 'نوّرت الأميرة' },
  { key: 'storm', displayNameAr: 'العاصفة', colors: ['white', 'blue', 'purple', 'red'], defaultText: 'العاصفة وصلت' },
  { key: 'notes', displayNameAr: 'النوتات', colors: ['gold', 'silver', 'pink', 'sky'], defaultText: 'دخل على أنغام' },
  { key: 'silk', displayNameAr: 'الحرير', colors: ['pearl', 'blush', 'lilac', 'sky'], defaultText: 'وصل بهدوء' },
  { key: 'crystal', displayNameAr: 'الكريستال', colors: ['ice', 'sky', 'lilac', 'blush'], defaultText: 'حضور يلمع' },
  { key: 'stardust', displayNameAr: 'النور', colors: ['ice', 'sky', 'blush', 'lilac', 'mint'], defaultText: 'نوّر المكان' },
  { key: 'velvet', displayNameAr: 'الليل المخملي', colors: ['midnight', 'lilac', 'blush', 'ice'], defaultText: 'ليلة وصوله' }
];
var ENTRANCE_BY_KEY = {};
ENTRANCE_CATALOG.forEach(function (e) { ENTRANCE_BY_KEY[e.key] = e; });
var ENTRANCE_TEXT_MAX = 40;
// وقت إطلاق الدخوليات الجديدة (دمج #455). أي ملكية قبله جت من الدخوليات القديمة.
var ENTRANCES_V2_SINCE = 1795225384000;

function normalizeEntranceKey(key) {
  key = String(key || '');
  return ENTRANCE_BY_KEY[key] ? key : null;
}
// لون الدخولية: واحد من ألوانها الجاهزة، أو أي لون حر يختاره اللاعب (#rrggbb).
var ENTRANCE_HEX_RE = /^#[0-9a-f]{6}$/;
function isEntranceColor(key, color) {
  var e = ENTRANCE_BY_KEY[key];
  color = String(color || '').toLowerCase();
  return Boolean(e && (e.colors.indexOf(color) >= 0 || ENTRANCE_HEX_RE.test(color)));
}
function validColor(key, color) {
  var e = ENTRANCE_BY_KEY[key];
  return isEntranceColor(key, color) ? String(color).toLowerCase() : (e ? e.colors[0] : '');
}
/** مستوى الصوت 0–100 (الافتراضي 100). */
function cleanVolume(v) {
  var n = parseInt(v, 10);
  return isNaN(n) ? 100 : Math.max(0, Math.min(100, n));
}
function cleanEntranceText(text) {
  return String(text == null ? '' : text).replace(/[\u0000-\u001f\u007f<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, ENTRANCE_TEXT_MAX);
}
/* شكل اسم اللاعب بالدخولية (الاسم يطلع بدل الإطار). نفس المفاتيح بـjs/agp-entrance.js
 * (NAME_FONTS / NAME_STYLES / NAME_ANIMS / NAME_AV_POS / NAME_POS) — أي إضافة تنضاف بالمكانين. */
var ENTRANCE_NAME_FONTS = ['heavy', 'round', 'block', 'kufi', 'sport', 'poster', 'fun', 'tech', 'modern', 'thin', 'hand', 'deco', 'ruqaa', 'nastaliq'];
var ENTRANCE_NAME_STYLES = ['glow', 'neon', 'metal', 'outline', 'extrude', 'shine', 'glitch', 'long', 'plate', 'comic', 'emboss', 'glass'];
var ENTRANCE_NAME_ANIMS = ['burst', 'drop', 'slide', 'fade', 'bounce', 'write', 'flip', 'slam', 'split', 'glitch'];
var ENTRANCE_NAME_AV_POS = ['top', 'right', 'left', 'bottom'];
var ENTRANCE_NAME_POS = ['up', 'center', 'down'];
var ENTRANCE_NAME_SIZE_MIN = 60, ENTRANCE_NAME_SIZE_MAX = 160;

/**
 * يتحقق من شكل الاسم. يرجّع {style} أو {error}. الحقول الغايبة تاخذ القيمة الحالية
 * (cur)، وanim فاضي = حركة الدخولية الافتراضية. النص بنفس شروط اسم الإطار (16 حرف).
 */
function cleanEntranceNameStyle(input, cur) {
  cur = cur || {};
  if (!input || typeof input !== 'object' || Array.isArray(input)) return { error: 'invalid_name_style' };
  var out = {};
  var text = input.text !== undefined ? cleanFrameName(input.text) : { text: cur.text || '' };
  if (text.error) return { error: text.error };
  out.text = text.text;
  function oneOf(field, list, def) {
    var v = input[field] !== undefined ? input[field] : cur[field];
    if (v === undefined || v === null || v === '') return def;
    return list.indexOf(v) >= 0 ? v : null;
  }
  // فاضي = الافتراضي اللي يناسب الدخولية (MODEL_LOOK بـjs/agp-entrance.js)
  out.font = oneOf('font', ENTRANCE_NAME_FONTS, '');
  out.style = oneOf('style', ENTRANCE_NAME_STYLES, '');
  out.anim = oneOf('anim', ENTRANCE_NAME_ANIMS, '');
  out.avatarPos = oneOf('avatarPos', ENTRANCE_NAME_AV_POS, 'top');
  out.namePos = oneOf('namePos', ENTRANCE_NAME_POS, 'center');
  if ([out.font, out.style, out.anim, out.avatarPos, out.namePos].indexOf(null) >= 0) return { error: 'invalid_name_style' };
  var size = input.size !== undefined ? parseInt(input.size, 10) : (cur.size || 100);
  if (isNaN(size)) return { error: 'invalid_name_style' };
  out.size = Math.max(ENTRANCE_NAME_SIZE_MIN, Math.min(ENTRANCE_NAME_SIZE_MAX, size));
  var av = input.avatar !== undefined ? input.avatar : cur.avatar;
  out.avatar = av === undefined ? true : Boolean(av);
  return { style: out };
}
/** شكل الاسم المحفوظ (JSON) — أو null لو ما خصّصه أو تالف. */
function parseNameStyle(raw) {
  if (!raw) return null;
  try { var o = JSON.parse(raw); var c = cleanEntranceNameStyle(o, {}); return c.style || null; } catch (e) { return null; }
}

function getEntranceCatalog() {
  return ENTRANCE_CATALOG.map(function (e) { return { key: e.key, displayNameAr: e.displayNameAr, colors: e.colors.slice(), defaultText: e.defaultText }; });
}

// الدخوليات القديمة (gold/neon/fire/ice، ومنها اللي جت مع الإطارات) ما تشتغل:
// تنحذف هي، وأي ملكية انضافت قبل إطلاق الدخوليات الجديدة أو جت تلقائياً مع
// إطار (auto_bundle). تبقى بس الدخوليات اللي منحها الأدمن يدوياً بعد الإطلاق.
// آمن للتكرار مع كل تشغيل.
(function removeLegacyEntrances() {
  db.transaction(function () {
    var owned = db.prepare("DELETE FROM user_owned_entrances WHERE granted_at < ? OR granted_by = 'auto_bundle'").run(ENTRANCES_V2_SINCE).changes;
    var active = db.prepare(
      "DELETE FROM user_entrances WHERE template_key NOT IN ('nitro','royal','princess','storm','notes','silk','crystal','stardust','velvet') " +
      "OR NOT EXISTS (SELECT 1 FROM user_owned_entrances o WHERE o.user_id = user_entrances.user_id AND o.entrance_key = user_entrances.template_key)"
    ).run().changes;
    if (owned || active) logger.log('Collectibles: removed legacy entrances (' + owned + ' owned, ' + active + ' active)');
  })();
})();

/** يمنح دخولية (ملكية). لو ما عنده دخولية مفعّلة، تصير هي المفعّلة بنصها الافتراضي. */
function grantEntrance(userId, key, grantedBy) {
  key = normalizeEntranceKey(key);
  if (!key) return { success: false, error: 'unknown_entrance' };
  if (!db.prepare('SELECT id FROM users WHERE id = ?').get(userId)) return { success: false, error: 'unknown_user' };
  var info = db.prepare('INSERT OR IGNORE INTO user_owned_entrances (user_id, entrance_key, granted_by, granted_at) VALUES (?, ?, ?, ?)')
    .run(userId, key, grantedBy || 'admin_manual', now());
  if (!db.prepare('SELECT user_id FROM user_entrances WHERE user_id = ?').get(userId)) {
    db.prepare("INSERT INTO user_entrances (user_id, template_key, entrance_text, source, enabled, color, updated_at) VALUES (?, ?, ?, ?, 1, '', ?)")
      .run(userId, key, ENTRANCE_BY_KEY[key].defaultText, grantedBy || 'admin_manual', now());
  }
  logger.log('Collectibles: granted entrance ' + key + ' to user ' + userId);
  return info.changes ? { success: true } : { success: false, error: 'already_owned' };
}

/** يسحب دخولية. لو كانت المفعّلة، تتفعّل غيرها من اللي يملكها (أو ما يبقى شي). */
function revokeEntrance(userId, key) {
  key = normalizeEntranceKey(key);
  if (!key) return { success: false, error: 'unknown_entrance' };
  db.prepare('DELETE FROM user_owned_entrances WHERE user_id = ? AND entrance_key = ?').run(userId, key);
  var cur = db.prepare('SELECT template_key FROM user_entrances WHERE user_id = ?').get(userId);
  if (cur && cur.template_key === key) {
    var other = db.prepare('SELECT entrance_key FROM user_owned_entrances WHERE user_id = ? ORDER BY granted_at DESC LIMIT 1').get(userId);
    if (other) db.prepare("UPDATE user_entrances SET template_key = ?, entrance_text = ?, color = '', updated_at = ? WHERE user_id = ?").run(other.entrance_key, ENTRANCE_BY_KEY[other.entrance_key].defaultText, now(), userId);
    else db.prepare('DELETE FROM user_entrances WHERE user_id = ?').run(userId);
  }
  return { success: true };
}

/** منح + تفعيل دخولية بنص معيّن (الأدمن). كل تعيين جديد يعيد enabled = 1. */
function setEntrance(userId, templateKey, entranceText, source) {
  var key = normalizeEntranceKey(templateKey);
  if (!key) return { success: false, error: 'unknown_entrance' };
  db.prepare('INSERT OR IGNORE INTO user_owned_entrances (user_id, entrance_key, granted_by, granted_at) VALUES (?, ?, ?, ?)')
    .run(userId, key, source || 'admin_manual', now());
  var text = cleanEntranceText(entranceText) || ENTRANCE_BY_KEY[key].defaultText;
  db.prepare(
    "INSERT INTO user_entrances (user_id, template_key, entrance_text, source, enabled, color, updated_at) VALUES (?, ?, ?, ?, 1, '', ?) " +
    "ON CONFLICT(user_id) DO UPDATE SET template_key = excluded.template_key, entrance_text = excluded.entrance_text, source = excluded.source, enabled = 1, color = '', updated_at = excluded.updated_at"
  ).run(userId, key, text, source || 'admin_manual', now());

  return { success: true };
}

/** يسحب كل دخوليات المستخدم. */
function clearEntrance(userId) {
  db.prepare('DELETE FROM user_entrances WHERE user_id = ?').run(userId);
  db.prepare('DELETE FROM user_owned_entrances WHERE user_id = ?').run(userId);

  return { success: true };
}

/** الدخولية المفعّلة (أو null). */
function getEntrance(userId) {
  var row = db.prepare('SELECT template_key, entrance_text, source, enabled, color, volume, name_style FROM user_entrances WHERE user_id = ?').get(userId);
  if (!row) return null;
  row.color = validColor(row.template_key, row.color);
  row.volume = cleanVolume(row.volume);
  row.name_style = parseNameStyle(row.name_style);
  return row;
}

/** الدخوليات اللي يملكها المستخدم، بترتيب الكتالوج. */
function getOwnedEntrances(userId) {
  var owned = {};
  db.prepare('SELECT entrance_key, granted_at FROM user_owned_entrances WHERE user_id = ?').all(userId).forEach(function (r) { owned[r.entrance_key] = r.granted_at; });
  return getEntranceCatalog().filter(function (e) { return owned[e.key]; }).map(function (e) { e.grantedAt = owned[e.key]; return e; });
}

/** اللاعب يختار دخولية من اللي يملكها. النص يبقى لو كان معدّل، واللون يرجع للأساسي. */
function equipEntrance(userId, key) {
  key = normalizeEntranceKey(key);
  if (!key || !db.prepare('SELECT 1 FROM user_owned_entrances WHERE user_id = ? AND entrance_key = ?').get(userId, key)) return { success: false, error: 'not_owned' };
  var cur = db.prepare('SELECT template_key, entrance_text FROM user_entrances WHERE user_id = ?').get(userId);
  var keepText = cur && cur.entrance_text && !ENTRANCE_CATALOG.some(function (e) { return e.defaultText === cur.entrance_text; });
  var text = keepText ? cur.entrance_text : ENTRANCE_BY_KEY[key].defaultText;
  db.prepare(
    "INSERT INTO user_entrances (user_id, template_key, entrance_text, source, enabled, color, updated_at) VALUES (?, ?, ?, 'player', 1, '', ?) " +
    "ON CONFLICT(user_id) DO UPDATE SET template_key = excluded.template_key, entrance_text = excluded.entrance_text, enabled = 1, color = '', updated_at = excluded.updated_at"
  ).run(userId, key, text, now());
  return { success: true, entrance: getEntrance(userId) };
}

/** اللاعب يعدّل نص دخوليته ولونها (جاهز أو حر #rrggbb) ومستوى صوتها (0–100) وشكل اسمه (nameStyle). */
function updateEntranceSettings(userId, input) {
  input = input || {};
  var cur = db.prepare('SELECT template_key, entrance_text, color, volume, name_style FROM user_entrances WHERE user_id = ?').get(userId);
  if (!cur) return { success: false, error: 'no_entrance' };
  var text = input.text !== undefined ? cleanEntranceText(input.text) : cur.entrance_text;
  var color = cur.color;
  if (input.color !== undefined) {
    if (!isEntranceColor(cur.template_key, input.color)) return { success: false, error: 'invalid_color' };
    color = String(input.color).toLowerCase();
  }
  var volume = input.volume !== undefined ? cleanVolume(input.volume) : cleanVolume(cur.volume);
  var nameStyle = cur.name_style || '';
  if (input.nameStyle === null) nameStyle = '';   // يرجع للافتراضي
  else if (input.nameStyle !== undefined) {
    var ns = cleanEntranceNameStyle(input.nameStyle, parseNameStyle(cur.name_style) || {});
    if (ns.error) return { success: false, error: ns.error };
    nameStyle = JSON.stringify(ns.style);
  }
  db.prepare('UPDATE user_entrances SET entrance_text = ?, color = ?, volume = ?, name_style = ?, updated_at = ? WHERE user_id = ?').run(text, color, volume, nameStyle, now(), userId);
  return { success: true, entrance: getEntrance(userId) };
}

function setEntranceEnabled(userId, enabled) {
  var existing = db.prepare('SELECT user_id FROM user_entrances WHERE user_id = ?').get(userId);
  if (!existing) return { success: false, error: 'no_entrance' };

  db.prepare('UPDATE user_entrances SET enabled = ?, updated_at = ? WHERE user_id = ?')
    .run(enabled ? 1 : 0, now(), userId);

  return { success: true };
}

/* ----------------------------------------------------------------------
 * بطاقة الإقصاء — منح/سحب يدوي من الأدمن فقط، مستقلة عن الإطارات. تظهر
 * بدل بطاقة إعلان الإقصاء العادية فقط لو "المُقصي" يملكها ومفعّلها.
 * ---------------------------------------------------------------------- */

// المفاتيح المسموحة — تصميم كل بطاقة (صورة + مواضع الدوائر والنص) معرَّف
// بنفس المفتاح في js/agp-elim-card.js.
var ELIM_CARD_CATALOG = [
  { key: 'ksa-green', displayNameAr: 'بطاقة الإقصاء — السعودية الخضراء', imageFilename: 'assets/elim-cards/elim-card-ksa-green.png' },
  { key: 'blue-bunny', displayNameAr: 'بطاقة الإقصاء — الأرنب الأزرق', imageFilename: 'assets/elim-cards/elim-card-blue-bunny.png' },
  { key: 'crystal-crown', displayNameAr: 'بطاقة الإقصاء — الريس الكريستالي', imageFilename: 'assets/elim-cards/elim-card-crystal-crown.png' },
  // limited = منح محدود: تُمنح يدوياً من الأدمن فقط، ولا تظهر كخيار تسليم بالمتجر.
  { key: 'pink-swan', displayNameAr: 'بطاقة الإقصاء — البجعة الوردية (منح محدود)', imageFilename: 'assets/elim-cards/elim-card-pink-swan.png', limited: true },
  { key: 'azooz', displayNameAr: 'بطاقة الإقصاء — عزوز (منح محدود)', imageFilename: 'assets/elim-cards/elim-card-azooz.png', limited: true },
  { key: 'blue-kitty', displayNameAr: 'بطاقة الإقصاء — القطة الزرقاء (منح محدود)', imageFilename: 'assets/elim-cards/elim-card-blue-kitty-stitch.png', limited: true },
  { key: 'black-pegasus', displayNameAr: 'بطاقة الإقصاء — الفرس المجنّح الأسود (منح محدود)', imageFilename: 'assets/elim-cards/elim-card-black-pegasus.png', limited: true },
  { key: 'gold-bat', displayNameAr: 'بطاقة الإقصاء — الخفاش الذهبي (منح محدود)', imageFilename: 'assets/elim-cards/elim-card-gold-bat.png', limited: true },
  { key: 'winged-crown', displayNameAr: 'بطاقة الإقصاء — التاج المجنّح (منح محدود)', imageFilename: 'assets/elim-cards/elim-card-winged-crown.png', limited: true },
  { key: 'operation', displayNameAr: 'بطاقة الإقصاء — عملية إقصاء (منح محدود)', imageFilename: 'assets/elim-cards/elim-card-operation.png', limited: true },
  { key: 'red-lily', displayNameAr: 'بطاقة الإقصاء — الزنبق الأحمر (منح محدود)', imageFilename: 'assets/elim-cards/elim-card-red-lily.png', limited: true },
  { key: 'pink-kitty', displayNameAr: 'بطاقة الإقصاء — القطة الوردية (منح محدود)', imageFilename: 'assets/elim-cards/elim-card-pink-kitty.png', limited: true },
  { key: 'phoenix', displayNameAr: 'بطاقة الإقصاء — الفينيق الناري', imageFilename: 'assets/elim-cards/elim-card-phoenix.png' },
  { key: 'black-serpent', displayNameAr: 'بطاقة الإقصاء — الثعبان الأسود (منح محدود)', imageFilename: 'assets/elim-cards/elim-card-black-serpent.webp', limited: true },
  { key: 'spider', displayNameAr: 'بطاقة الإقصاء — سبايدر (منح محدود)', imageFilename: 'assets/elim-cards/elim-card-spider.webp', limited: true },
  { key: 'cerberus', displayNameAr: 'بطاقة الإقصاء — ذئاب الجحيم (منح محدود)', imageFilename: 'assets/elim-cards/elim-card-cerberus.webp', limited: true },
  { key: 'hathat', displayNameAr: 'بطاقة الإقصاء — حتحت (منح محدود)', imageFilename: 'assets/elim-cards/elim-card-hathat.webp', limited: true }
];

// الثابتة + المرفوعة من صفحة التصاميم (مفتاحها 'up-<id>'، «منح محدود»).
function getElimCardCatalog() {
  return ELIM_CARD_CATALOG.concat(designs.catalogEntries('elim'));
}

function isValidElimCardKey(cardKey) {
  return getElimCardCatalog().some(function (c) { return c.key === cardKey; });
}

/**
 * منح بطاقة الإقصاء لمستخدم — يقدر يملك أكثر من بطاقة (نفس نمط الإطارات).
 * البطاقة الجديدة تصير المفعّلة فقط لو ما عنده بطاقة مفعّلة حالياً.
 * @returns {{success: boolean, error?: string}}
 */
function grantElimCard(userId, cardKey, grantedBy) {
  cardKey = String(cardKey || '');
  if (!isValidElimCardKey(cardKey)) return { success: false, error: 'unknown_card_key' };

  var userExists = db.prepare('SELECT id FROM users WHERE id = ?').get(userId);
  if (!userExists) return { success: false, error: 'unknown_user' };

  var hasActive = db.prepare('SELECT id FROM user_elim_cards WHERE user_id = ? AND enabled = 1').get(userId);

  var info = db.prepare(
    'INSERT OR IGNORE INTO user_elim_cards (user_id, card_key, enabled, granted_by, granted_at) VALUES (?, ?, ?, ?, ?)'
  ).run(userId, cardKey, hasActive ? 0 : 1, grantedBy || 'admin_manual', now());

  if (info.changes === 0) return { success: false, error: 'already_owned' };

  logger.log('Collectibles: granted elimination card ' + cardKey + ' to user ' + userId);

  return { success: true };
}

/** سحب بطاقة محددة (cardKey)، أو كل بطاقات المستخدم لو ما انمرَّر cardKey. */
function revokeElimCard(userId, cardKey) {
  if (cardKey) {
    db.prepare('DELETE FROM user_elim_cards WHERE user_id = ? AND card_key = ?').run(userId, String(cardKey));
  } else {
    db.prepare('DELETE FROM user_elim_cards WHERE user_id = ?').run(userId);
  }

  return { success: true };
}

/** للبروفايل — كل البطاقات المملوكة (مصفوفة فاضية لو ما يملك شي). */
function getElimCards(userId) {
  var rows = db.prepare('SELECT card_key, enabled, granted_at FROM user_elim_cards WHERE user_id = ? ORDER BY granted_at DESC').all(userId);

  return rows.map(function (row) {
    var entry = getElimCardCatalog().filter(function (c) { return c.key === row.card_key; })[0];

    return {
      cardKey: row.card_key,
      displayNameAr: entry ? entry.displayNameAr : row.card_key,
      imageFilename: entry ? entry.imageFilename : null,
      enabled: Boolean(row.enabled),
      grantedAt: row.granted_at,
      color: skinOfCard(row.card_key) ? getSkinColor(userId, skinOfCard(row.card_key)) : null,
      previewImage: skinOfCard(row.card_key) ? skinPreview(skinOfCard(row.card_key), getSkinColor(userId, skinOfCard(row.card_key)), 'elim') : null,
      // بطاقة مرفوعة من صفحة التصاميم — قالبها لمعاينة البروفايل.
      tpl: designs.cardTemplate('elim', row.card_key)
    };
  });
}

/**
 * تفعيل بطاقة مملوكة كالبطاقة المفعّلة الوحيدة (يلغي تفعيل الباقي) أو
 * إيقافها — من صاحب الحساب بالبروفايل، نفس نمط setEquipped للإطارات.
 * @returns {{success: boolean, error?: string}}
 */
function setElimCardEnabled(userId, cardKey, enabled) {
  var owned = db.prepare('SELECT id FROM user_elim_cards WHERE user_id = ? AND card_key = ?').get(userId, String(cardKey || ''));
  if (!owned) return { success: false, error: 'no_elim_card' };

  if (!enabled) {
    db.prepare('UPDATE user_elim_cards SET enabled = 0 WHERE id = ?').run(owned.id);
    return { success: true };
  }

  db.transaction(function () {
    db.prepare('UPDATE user_elim_cards SET enabled = 0 WHERE user_id = ?').run(userId);
    db.prepare('UPDATE user_elim_cards SET enabled = 1 WHERE id = ?').run(owned.id);
  })();

  return { success: true };
}

/**
 * بطاقة الإقصاء المفعّلة لصاحب تعليق — فقط لحساب مسجَّل وثَّق نفس يوزرنيم
 * التيك توك، ونفس نمط getEquippedFrameForVerifiedTikTok أعلاه.
 * @param {string} tiktokUsername - يوزرنيم تيك توك خام (بدون بادئة 'tiktok:')
 * @returns {{cardKey: string}|null}
 */
function getElimCardForVerifiedTikTok(tiktokUsername) {
  tiktokUsername = (tiktokUsername || '').trim();
  if (!tiktokUsername) return null;

  var user = db.prepare(
    'SELECT id FROM users WHERE tiktok_verified = 1 AND tiktok_username = ? COLLATE NOCASE'
  ).get(tiktokUsername);

  if (!user) return null;

  var row = db.prepare('SELECT card_key FROM user_elim_cards WHERE user_id = ? AND enabled = 1').get(user.id);
  if (!row || !isValidElimCardKey(row.card_key)) return null;

  // بطاقة مرفوعة: قالبها (الصورة والأماكن والصوت) يوصل مع التعليق — js/agp-elim-card.js.
  var uploaded = designs.cardTemplate('elim', row.card_key);
  if (uploaded) return { cardKey: row.card_key, tpl: uploaded };
  return withSkinColor({ cardKey: row.card_key }, user.id, skinOfCard(row.card_key));
}

/* ----------------------------------------------------------------------
 * بطاقة الفوز — منح/سحب يدوي من الأدمن فقط، نفس نمط بطاقة الإقصاء. تظهر
 * بدل شاشة الفوز العادية فقط لو "الفائز" يملكها ومفعّلها.
 * ---------------------------------------------------------------------- */

// المفاتيح المسموحة — تصميم كل بطاقة (صورة + موضع الدائرة والنصوص) معرَّف
// بنفس المفتاح في js/agp-win-card.js.
var WIN_CARD_CATALOG = [
  { key: 'rais-blue', displayNameAr: 'بطاقة الفوز — فوز الريس (أزرق)', imageFilename: 'assets/win-cards/win-card-rais-blue.png' },
  { key: 'girls-blue', displayNameAr: 'بطاقة الفوز — بنات (أزرق)', imageFilename: 'assets/win-cards/win-card-girls-blue.png' },
  // limited = منح محدود: تُمنح يدوياً من الأدمن فقط، ولا تظهر كخيار تسليم بالمتجر.
  { key: 'sakura-pink', displayNameAr: 'بطاقة الفوز — ساكورا الوردي (منح محدود)', imageFilename: 'assets/win-cards/win-card-sakura-pink.png', limited: true },
  { key: 'blue-kitty', displayNameAr: 'بطاقة الفوز — القطة الزرقاء (منح محدود)', imageFilename: 'assets/win-cards/win-card-blue-kitty-stitch.png', limited: true },
  { key: 'gold-bat', displayNameAr: 'بطاقة الفوز — الخفاش الذهبي (منح محدود)', imageFilename: 'assets/win-cards/win-card-gold-bat.png', limited: true },
  { key: 'winged-crown', displayNameAr: 'بطاقة الفوز — التاج المجنّح (منح محدود)', imageFilename: 'assets/win-cards/win-card-winged-crown.png', limited: true },
  { key: 'operation', displayNameAr: 'بطاقة الفوز — عملية إقصاء (منح محدود)', imageFilename: 'assets/win-cards/win-card-operation.png', limited: true },
  { key: 'red-lily', displayNameAr: 'بطاقة الفوز — الزنبق الأحمر (منح محدود)', imageFilename: 'assets/win-cards/win-card-red-lily.png', limited: true },
  { key: 'hathat', displayNameAr: 'بطاقة الفوز — حتحت (منح محدود)', imageFilename: 'assets/win-cards/win-card-hathat.png', limited: true },
  { key: 'pink-kitty', displayNameAr: 'بطاقة الفوز — القطة الوردية (منح محدود)', imageFilename: 'assets/win-cards/win-card-pink-kitty.png', limited: true },
  { key: 'phoenix', displayNameAr: 'بطاقة الفوز — الفينيق الناري', imageFilename: 'assets/win-cards/win-card-phoenix.png' },
  { key: 'black-serpent', displayNameAr: 'بطاقة الفوز — الثعبان الأسود (منح محدود)', imageFilename: 'assets/win-cards/win-card-black-serpent.webp', limited: true },
  { key: 'spider', displayNameAr: 'بطاقة الفوز — سبايدر (منح محدود)', imageFilename: 'assets/win-cards/win-card-spider.webp', limited: true },
  { key: 'cerberus', displayNameAr: 'بطاقة الفوز — ذئاب الجحيم (منح محدود)', imageFilename: 'assets/win-cards/win-card-cerberus.webp', limited: true },
  { key: 'hathat1', displayNameAr: 'بطاقة الفوز — حتحت1 (منح محدود)', imageFilename: 'assets/win-cards/win-card-hathat1.png', limited: true }
];

// الثابتة + المرفوعة من صفحة التصاميم (مفتاحها 'up-<id>'، «منح محدود»).
function getWinCardCatalog() {
  return WIN_CARD_CATALOG.concat(designs.catalogEntries('win'));
}

function isValidWinCardKey(cardKey) {
  return getWinCardCatalog().some(function (c) { return c.key === cardKey; });
}

/**
 * منح بطاقة الفوز لمستخدم — يقدر يملك أكثر من بطاقة (نفس نمط الإطارات).
 * البطاقة الجديدة تصير المفعّلة فقط لو ما عنده بطاقة مفعّلة حالياً.
 * @returns {{success: boolean, error?: string}}
 */
function grantWinCard(userId, cardKey, grantedBy) {
  cardKey = String(cardKey || '');
  if (!isValidWinCardKey(cardKey)) return { success: false, error: 'unknown_card_key' };

  var userExists = db.prepare('SELECT id FROM users WHERE id = ?').get(userId);
  if (!userExists) return { success: false, error: 'unknown_user' };

  var hasActive = db.prepare('SELECT id FROM user_win_cards WHERE user_id = ? AND enabled = 1').get(userId);

  var info = db.prepare(
    'INSERT OR IGNORE INTO user_win_cards (user_id, card_key, enabled, granted_by, granted_at) VALUES (?, ?, ?, ?, ?)'
  ).run(userId, cardKey, hasActive ? 0 : 1, grantedBy || 'admin_manual', now());

  if (info.changes === 0) return { success: false, error: 'already_owned' };

  logger.log('Collectibles: granted win card ' + cardKey + ' to user ' + userId);

  return { success: true };
}

/** سحب بطاقة محددة (cardKey)، أو كل بطاقات المستخدم لو ما انمرَّر cardKey. */
function revokeWinCard(userId, cardKey) {
  if (cardKey) {
    db.prepare('DELETE FROM user_win_cards WHERE user_id = ? AND card_key = ?').run(userId, String(cardKey));
  } else {
    db.prepare('DELETE FROM user_win_cards WHERE user_id = ?').run(userId);
  }

  return { success: true };
}

/** للبروفايل — كل البطاقات المملوكة (مصفوفة فاضية لو ما يملك شي). */
function getWinCards(userId) {
  var rows = db.prepare('SELECT card_key, enabled, granted_at FROM user_win_cards WHERE user_id = ? ORDER BY granted_at DESC').all(userId);

  return rows.map(function (row) {
    var entry = getWinCardCatalog().filter(function (c) { return c.key === row.card_key; })[0];

    return {
      cardKey: row.card_key,
      displayNameAr: entry ? entry.displayNameAr : row.card_key,
      imageFilename: entry ? entry.imageFilename : null,
      enabled: Boolean(row.enabled),
      grantedAt: row.granted_at,
      color: skinOfCard(row.card_key) ? getSkinColor(userId, skinOfCard(row.card_key)) : null,
      previewImage: skinOfCard(row.card_key) ? skinPreview(skinOfCard(row.card_key), getSkinColor(userId, skinOfCard(row.card_key)), 'win') : null,
      // بطاقة مرفوعة من صفحة التصاميم — قالبها لمعاينة البروفايل.
      tpl: designs.cardTemplate('win', row.card_key)
    };
  });
}

/**
 * تفعيل بطاقة مملوكة كالبطاقة المفعّلة الوحيدة (يلغي تفعيل الباقي) أو
 * إيقافها — من صاحب الحساب بالبروفايل، نفس نمط setEquipped للإطارات.
 * @returns {{success: boolean, error?: string}}
 */
function setWinCardEnabled(userId, cardKey, enabled) {
  var owned = db.prepare('SELECT id FROM user_win_cards WHERE user_id = ? AND card_key = ?').get(userId, String(cardKey || ''));
  if (!owned) return { success: false, error: 'no_win_card' };

  if (!enabled) {
    db.prepare('UPDATE user_win_cards SET enabled = 0 WHERE id = ?').run(owned.id);
    return { success: true };
  }

  db.transaction(function () {
    db.prepare('UPDATE user_win_cards SET enabled = 0 WHERE user_id = ?').run(userId);
    db.prepare('UPDATE user_win_cards SET enabled = 1 WHERE id = ?').run(owned.id);
  })();

  return { success: true };
}

/**
 * بطاقة الفوز المفعّلة لصاحب تعليق — فقط لحساب مسجَّل وثَّق نفس يوزرنيم
 * التيك توك (نفس نمط getElimCardForVerifiedTikTok).
 * @param {string} tiktokUsername - يوزرنيم تيك توك خام (بدون بادئة 'tiktok:')
 * @returns {{cardKey: string}|null}
 */
function getWinCardForVerifiedTikTok(tiktokUsername) {
  tiktokUsername = (tiktokUsername || '').trim();
  if (!tiktokUsername) return null;

  var user = db.prepare(
    'SELECT id FROM users WHERE tiktok_verified = 1 AND tiktok_username = ? COLLATE NOCASE'
  ).get(tiktokUsername);

  if (!user) return null;

  var row = db.prepare('SELECT card_key FROM user_win_cards WHERE user_id = ? AND enabled = 1').get(user.id);
  if (!row || !isValidWinCardKey(row.card_key)) return null;

  // بطاقة مرفوعة: قالبها يوصل مع التعليق — js/agp-win-card.js.
  var uploaded = designs.cardTemplate('win', row.card_key);
  if (uploaded) return { cardKey: row.card_key, tpl: uploaded };
  return withSkinColor({ cardKey: row.card_key }, user.id, skinOfCard(row.card_key));
}

/* ----------------------------------------------------------------------
 * شخصية اللاعب بالألعاب (شخصيات المافيا: ولد أو بنت، والشعر واللبس والألوان
 * والزينة) — مجانية لكل حساب، المستخدم يخصّصها من البروفايل ← «الشخصيات»،
 * وتوصل للعبة مع تعليقه (character = الجنس، characterLook = الشكل كامل) لو
 * حسابه موثّق بتيك توك. بدون اختيار = اللعبة تعطيه شكل ثابت من معرّفه.
 * نفس الشكل يستخدمه المافيا (النسخة المعروفة) لما يدخل اللاعب بحسابه.
 * ---------------------------------------------------------------------- */

// حدود ملامح الشكل — لازم تطابق games/mafia/mafia-looks.js (وLOOK_LIMITS بـbackend/mafia/mafia-server.js)
var LOOK_LIMITS = { skin: 6, hair: 13, hairC: 8, shirt: 12, pants: 6, outfit: 17, accs: 16384, girl: 2 };
var LOOK_ACC_N = 14, LOOK_ACC_COLORS = 10;
// الألوان تقدر تكون رقم من اللوحة أو لون مخصّص "#rrggbb" (يختاره اللاعب يدوي) — نفس mafia-looks.js (CUSTOM_KEYS)
var LOOK_CUSTOM = { skin: 1, hairC: 1, shirt: 1, pants: 1, shoeC: 1, lipC: 1, eyeC: 1 }, LOOK_HEX = /^#[0-9a-f]{6}$/i;
// قطع اختيارية (القطعة السفلية، الحذاء ولونه): الشكل القديم بدونها مقبول، والقيمة الغلط تنشال بس (ما ترفض الشكل كامل)
var LOOK_OPTIONAL = { bottom: 5, shoes: 6, shoeC: 8, face: 512, lipC: 8, eyeC: 8 };

/** ينظّف شكل جاي من المستخدم: أرقام داخل الحدود فقط، وإلا null */
function sanitizeLook(l) {
  if (!l || typeof l !== 'object') return null;
  var o = {};
  var keys = Object.keys(LOOK_LIMITS);
  for (var i = 0; i < keys.length; i++) {
    var k = keys[i];
    if (LOOK_CUSTOM[k] && typeof l[k] === 'string' && LOOK_HEX.test(l[k])) { o[k] = l[k].toLowerCase(); continue; }
    var v = Math.floor(Number(l[k]));
    if (!isFinite(v) || v < 0 || v >= LOOK_LIMITS[k]) return null;
    o[k] = v;
  }
  var cs = Array.isArray(l.accC) ? l.accC : [];
  o.accC = [];
  for (var j = 0; j < LOOK_ACC_N; j++) {
    if (typeof cs[j] === 'string' && LOOK_HEX.test(cs[j])) { o.accC.push(cs[j].toLowerCase()); continue; }
    var c = Math.floor(Number(cs[j]));
    o.accC.push(isFinite(c) && c >= 0 && c < LOOK_ACC_COLORS ? c : -1);
  }
  optionalLookKeys(l, o);
  return o;
}

function optionalLookKeys(l, o) {
  Object.keys(LOOK_OPTIONAL).forEach(function (k) {
    if (l[k] == null) return;
    if (LOOK_CUSTOM[k] && typeof l[k] === 'string' && LOOK_HEX.test(l[k])) { o[k] = l[k].toLowerCase(); return; }
    var v = Math.floor(Number(l[k]));
    if (isFinite(v) && v >= 0 && v < LOOK_OPTIONAL[k]) o[k] = v;
  });
}

/** الشكل المحفوظ (أو null لو ما خصّص) */
function getCharacterLook(userId) {
  var row = db.prepare('SELECT look FROM user_characters WHERE user_id = ?').get(userId);
  if (!row || !row.look) return null;
  try { return sanitizeLook(JSON.parse(row.look)); } catch (e) { return null; }
}

/**
 * يحفظ الشكل كامل (ومعه الجنس بعمود kind). null يرجّع الشكل العشوائي.
 * @returns {{success: boolean, character?: string|null, look?: object|null, error?: string}}
 */
function setCharacterLook(userId, look) {
  if (look === null || look === undefined || look === '') {
    db.prepare('DELETE FROM user_characters WHERE user_id = ?').run(userId);
    return { success: true, character: null, look: null };
  }
  var clean = sanitizeLook(look);
  if (!clean) return { success: false, error: 'invalid_look' };
  var kind = clean.girl ? 'girl' : 'boy';
  db.prepare(
    'INSERT INTO user_characters (user_id, kind, look, updated_at) VALUES (?, ?, ?, ?) ' +
    'ON CONFLICT(user_id) DO UPDATE SET kind = excluded.kind, look = excluded.look, updated_at = excluded.updated_at'
  ).run(userId, kind, JSON.stringify(clean), now());
  return { success: true, character: kind, look: clean };
}

var CHARACTER_KINDS = ['girl', 'boy'];

/** @returns {'girl'|'boy'|null} */
function getCharacter(userId) {
  var row = db.prepare('SELECT kind FROM user_characters WHERE user_id = ?').get(userId);
  return row && CHARACTER_KINDS.indexOf(row.kind) !== -1 ? row.kind : null;
}

/**
 * kind: 'girl' أو 'boy'، أو null/'' يرجّع الشكل العشوائي.
 * @returns {{success: boolean, character?: string|null, error?: string}}
 */
function setCharacter(userId, kind) {
  if (kind === null || kind === undefined || kind === '' || kind === 'random') {
    db.prepare('DELETE FROM user_characters WHERE user_id = ?').run(userId);
    return { success: true, character: null };
  }
  kind = String(kind);
  if (CHARACTER_KINDS.indexOf(kind) === -1) return { success: false, error: 'unknown_character' };
  db.prepare(
    'INSERT INTO user_characters (user_id, kind, updated_at) VALUES (?, ?, ?) ' +
    'ON CONFLICT(user_id) DO UPDATE SET kind = excluded.kind, updated_at = excluded.updated_at'
  ).run(userId, kind, now());
  return { success: true, character: kind };
}

/**
 * شخصية صاحب تعليق — فقط لحساب مسجَّل وثَّق نفس يوزرنيم التيك توك
 * (نفس نمط getWinCardForVerifiedTikTok). 'any' = عنده حساب موثّق بس ما اختار
 * (اللعبة تعطيه وحدة من الشخصيتين عشوائي)، و null = ما عنده حساب (الشكل القديم
 * للعبة). بطلب صاحب المنصة: الشخصيات الجديدة لأصحاب الحسابات بس.
 * @param {string} tiktokUsername - يوزرنيم تيك توك خام (بدون بادئة 'tiktok:')
 * @returns {'girl'|'boy'|'any'|null}
 */
function getCharacterForVerifiedTikTok(tiktokUsername) {
  tiktokUsername = (tiktokUsername || '').trim();
  if (!tiktokUsername) return null;
  var user = db.prepare(
    'SELECT id FROM users WHERE tiktok_verified = 1 AND tiktok_username = ? COLLATE NOCASE'
  ).get(tiktokUsername);
  return user ? (getCharacter(user.id) || 'any') : null;
}

/** شكل الشخصية كامل لصاحب تعليق موثّق (أو null) — يوصل للعبة مع character */
function getCharacterLookForVerifiedTikTok(tiktokUsername) {
  tiktokUsername = (tiktokUsername || '').trim();
  if (!tiktokUsername) return null;
  var user = db.prepare(
    'SELECT id FROM users WHERE tiktok_verified = 1 AND tiktok_username = ? COLLATE NOCASE'
  ).get(tiktokUsername);
  return user ? getCharacterLook(user.id) : null;
}

/* ----------------------------------------------------------------------
 * فتح تلقائي عند بلوغ مستوى (يُستدعى من points-service.js بعد كل زيادة
 * بالنقاط — لا معرفة هنا بكيفية حساب النقاط نفسها).
 * ---------------------------------------------------------------------- */

/**
 * يمنح تلقائياً أي إطار "مستوى" لم يمتلكه المستخدم بعد وبلغ شرط نقاطه
 * (level_points_required قد تكون NULL لمستوى لم يحدده الأدمن بعد — يُتجاهَل).
 * لا يمنح دخولية (إطارات المستوى لا تأتي بحزمة دخولية — راجع ملاحظة أعلى
 * الملف)، ولا يسحب أي إطار مستوى سابق.
 */
function autoGrantOnLevelUp(userId, totalPoints) {
  var levelRows = db.prepare("SELECT slug, level_points_required FROM frame_catalog WHERE kind = 'level' AND level_points_required IS NOT NULL").all();

  levelRows.forEach(function (row) {
    if (totalPoints < row.level_points_required) return;

    var owned = db.prepare("SELECT id FROM user_frames WHERE user_id = ? AND frame_type = 'catalog' AND frame_ref = ?").get(userId, row.slug);
    if (owned) return;

    grantFrame(userId, 'catalog', row.slug, { grantedBy: 'auto_level', skipEntranceBundle: true });
  });
}

/* ----------------------------------------------------------------------
 * أكواد استرداد الإطارات (بيع عبر متجر خارجي)
 * الأدمن يولّد دفعة أكواد لإطار معيّن ويرفعها للمتجر، والمتجر يرسل كوداً
 * واحداً لكل مشتري. الاسترداد يمنح الإطار فقط (بدون دخولية) ويُعلِّم الكود
 * كمستخدَم مرة واحدة فقط.
 * ---------------------------------------------------------------------- */

// بدون أحرف متشابهة (0/O، 1/I/L) لتقليل أخطاء الكتابة.
var CODE_ALPHABET = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
var MAX_CODES_PER_BATCH = 500;

function randomCodeChunk(length) {
  var out = '';
  for (var i = 0; i < length; i++) out += CODE_ALPHABET[crypto.randomInt(CODE_ALPHABET.length)];
  return out;
}

/** "agp 7k3m-q9xd" / "AGP7K3MQ9XD" → "AGP-7K3M-Q9XD" */
function normalizeFrameCode(raw) {
  var compact = String(raw || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (compact.indexOf('AGP') === 0) compact = compact.slice(3);
  if (compact.length !== 8) return null;
  return 'AGP-' + compact.slice(0, 4) + '-' + compact.slice(4);
}

function frameExists(frameType, frameRef) {
  if (frameType === 'catalog') return Boolean(getCatalogEntry(frameRef));
  if (frameType === 'custom') return Boolean(db.prepare('SELECT id FROM custom_frames WHERE id = ?').get(frameRef));
  return false;
}

function frameDisplay(frameType, frameRef) {
  if (frameType === 'catalog') {
    var cat = getCatalogEntry(frameRef);
    return cat ? { imageFilename: cat.image_filename, displayNameAr: cat.display_name_ar } : null;
  }
  var custom = db.prepare('SELECT image_filename, display_name_ar FROM custom_frames WHERE id = ?').get(frameRef);
  return custom ? { imageFilename: custom.image_filename, displayNameAr: custom.display_name_ar } : null;
}

/**
 * توليد دفعة أكواد لإطار واحد.
 * @returns {{success: boolean, codes?: string[], error?: string}}
 */
function generateFrameCodes(frameType, frameRef, count, note) {
  frameRef = String(frameRef);
  count = Math.floor(Number(count));
  if (!count || count < 1 || count > MAX_CODES_PER_BATCH) return { success: false, error: 'invalid_count' };
  if (!frameExists(frameType, frameRef)) return { success: false, error: 'unknown_frame' };

  var insert = db.prepare('INSERT OR IGNORE INTO frame_codes (code, frame_type, frame_ref, note, created_at) VALUES (?, ?, ?, ?, ?)');
  var codes = [];
  var createdAt = now();
  db.transaction(function () {
    while (codes.length < count) {
      var code = 'AGP-' + randomCodeChunk(4) + '-' + randomCodeChunk(4);
      if (codeTakenElsewhere(code, 'frame_codes')) continue;
      if (insert.run(code, frameType, frameRef, String(note || '').slice(0, 200), createdAt).changes === 1) codes.push(code);
    }
  })();

  logger.log('Collectibles: generated ' + codes.length + ' redeem codes for frame ' + frameType + ':' + frameRef);
  return { success: true, codes: codes };
}

/* ----------------------------------------------------------------------
 * أكواد بطاقات الإقصاء والفوز (card_codes) — نفس صيغة أكواد الإطارات
 * ونفس خانة الاسترداد بالبروفايل (redeemFrameCode يبحث بالجدولين).
 * ---------------------------------------------------------------------- */
var CARD_KINDS = {
  elim: { table: 'user_elim_cards', catalog: getElimCardCatalog, grant: function (u, k, by) { return grantElimCard(u, k, by); } },
  win: { table: 'user_win_cards', catalog: getWinCardCatalog, grant: function (u, k, by) { return grantWinCard(u, k, by); } }
};

function cardCatalogEntry(kind, cardKey) {
  var spec = CARD_KINDS[kind];
  return spec ? spec.catalog().filter(function (c) { return c.key === cardKey; })[0] || null : null;
}

// كل الأكواد (إطارات/بطاقات/باكجات) بنفس الصيغة — الكود لازم يكون فريد عبر الجداول كلها.
var CODE_TABLES = ['frame_codes', 'card_codes', 'bundle_codes', 'entrance_codes'];
function codeTakenElsewhere(code, ownTable) {
  return CODE_TABLES.concat(['choice_codes']).some(function (t) {
    return t !== ownTable && Boolean(db.prepare('SELECT code FROM ' + t + ' WHERE code = ?').get(code));
  });
}

/**
 * توليد دفعة أكواد لبطاقة إقصاء أو فوز واحدة.
 * @returns {{success: boolean, codes?: string[], error?: string}}
 */
function generateCardCodes(kind, cardKey, count, note) {
  kind = String(kind || '');
  cardKey = String(cardKey || '');
  if (kind === 'entrance') return generateEntranceCodes(cardKey, count, note);
  count = Math.floor(Number(count));
  if (!CARD_KINDS[kind]) return { success: false, error: 'unknown_card_kind' };
  if (!count || count < 1 || count > MAX_CODES_PER_BATCH) return { success: false, error: 'invalid_count' };
  if (!cardCatalogEntry(kind, cardKey)) return { success: false, error: 'unknown_card_key' };

  var insert = db.prepare('INSERT OR IGNORE INTO card_codes (code, card_kind, card_key, note, created_at) VALUES (?, ?, ?, ?, ?)');
  var codes = [];
  var createdAt = now();
  db.transaction(function () {
    while (codes.length < count) {
      var code = 'AGP-' + randomCodeChunk(4) + '-' + randomCodeChunk(4);
      if (codeTakenElsewhere(code, 'card_codes')) continue;
      if (insert.run(code, kind, cardKey, String(note || '').slice(0, 200), createdAt).changes === 1) codes.push(code);
    }
  })();

  logger.log('Collectibles: generated ' + codes.length + ' redeem codes for ' + kind + ' card ' + cardKey);
  return { success: true, codes: codes };
}

/* ----------------------------------------------------------------------
 * أكواد الدخوليات (entrance_codes) — نفس صيغة الأكواد الثانية ونفس خانة
 * الاسترداد بالبروفايل. تتولّد من لوحة الأدمن ← أكواد الاسترداد (generateCardCodes
 * بنوع 'entrance')، وتنباع بالمتجر الخارجي مثل أكواد الإطارات.
 * ---------------------------------------------------------------------- */
function generateEntranceCodes(key, count, note) {
  key = normalizeEntranceKey(key);
  count = Math.floor(Number(count));
  if (!key) return { success: false, error: 'unknown_entrance' };
  if (!count || count < 1 || count > MAX_CODES_PER_BATCH) return { success: false, error: 'invalid_count' };

  var insert = db.prepare('INSERT OR IGNORE INTO entrance_codes (code, entrance_key, note, created_at) VALUES (?, ?, ?, ?)');
  var codes = [];
  var createdAt = now();
  db.transaction(function () {
    while (codes.length < count) {
      var code = 'AGP-' + randomCodeChunk(4) + '-' + randomCodeChunk(4);
      if (codeTakenElsewhere(code, 'entrance_codes')) continue;
      if (insert.run(code, key, String(note || '').slice(0, 200), createdAt).changes === 1) codes.push(code);
    }
  })();

  logger.log('Collectibles: generated ' + codes.length + ' redeem codes for entrance ' + key);
  return { success: true, codes: codes };
}

/** استرداد كود دخولية (من داخل redeemFrameCode). لو يملكها يُرفض ويبقى الكود صالح. */
function redeemEntranceCode(userId, code, row) {
  if (row.burned_at) return { success: false, error: 'code_burned' };
  if (row.redeemed_at) return { success: false, error: 'code_used' };
  var key = normalizeEntranceKey(row.entrance_key);
  if (!key) return { success: false, error: 'invalid_code' };
  if (db.prepare('SELECT 1 FROM user_owned_entrances WHERE user_id = ? AND entrance_key = ?').get(userId, key)) {
    return { success: false, error: 'already_owned' };
  }

  var result = db.transaction(function () {
    var claimed = db.prepare('UPDATE entrance_codes SET redeemed_by = ?, redeemed_at = ? WHERE code = ? AND redeemed_at IS NULL AND burned_at IS NULL')
      .run(userId, now(), code);
    if (claimed.changes !== 1) return { success: false, error: 'code_used' };
    var granted = grantEntrance(userId, key, 'redeem_code');
    if (!granted.success) throw new Error('grant_failed:' + granted.error); // يلغي تعليم الكود
    return { success: true };
  })();
  if (!result.success) return result;

  logger.log('Collectibles: user ' + userId + ' redeemed entrance code ' + code);
  return { success: true, kind: 'entrance', entrance: { key: key, displayNameAr: ENTRANCE_BY_KEY[key].displayNameAr } };
}

/** آخر الأكواد (الأحدث أولاً) مع اسم الإطار/البطاقة ومن استردها — إطارات وبطاقات معاً. */
function listFrameCodes(limit) {
  limit = Math.min(Math.max(Math.floor(Number(limit)) || 300, 1), 2000);
  var rows = db.prepare(
    'SELECT c.*, u.username AS redeemed_username, u.custom_id AS redeemed_custom_id ' +
    'FROM frame_codes c LEFT JOIN users u ON u.id = c.redeemed_by ' +
    'ORDER BY c.created_at DESC, c.code ASC LIMIT ?'
  ).all(limit);
  var frameRows = rows.map(function (row) {
    var display = frameDisplay(row.frame_type, row.frame_ref) || {};
    return {
      code: row.code,
      kind: 'frame',
      frameType: row.frame_type,
      frameRef: row.frame_ref,
      displayNameAr: display.displayNameAr || '',
      note: row.note,
      createdAt: row.created_at,
      redeemedAt: row.redeemed_at,
      redeemedBy: row.redeemed_by,
      redeemedUsername: row.redeemed_username || null,
      redeemedCustomId: row.redeemed_custom_id || null,
      burnedAt: row.burned_at || null
    };
  });
  var cardRows = db.prepare(
    'SELECT c.*, u.username AS redeemed_username, u.custom_id AS redeemed_custom_id ' +
    'FROM card_codes c LEFT JOIN users u ON u.id = c.redeemed_by ' +
    'ORDER BY c.created_at DESC, c.code ASC LIMIT ?'
  ).all(limit).map(function (row) {
    var entry = cardCatalogEntry(row.card_kind, row.card_key) || {};
    return {
      code: row.code,
      kind: row.card_kind,
      cardKey: row.card_key,
      displayNameAr: entry.displayNameAr || '',
      note: row.note,
      createdAt: row.created_at,
      redeemedAt: row.redeemed_at,
      redeemedBy: row.redeemed_by,
      redeemedUsername: row.redeemed_username || null,
      redeemedCustomId: row.redeemed_custom_id || null,
      burnedAt: row.burned_at || null
    };
  });
  var bundleRows = db.prepare(
    'SELECT c.*, u.username AS redeemed_username, u.custom_id AS redeemed_custom_id ' +
    'FROM bundle_codes c LEFT JOIN users u ON u.id = c.redeemed_by ' +
    'ORDER BY c.created_at DESC, c.code ASC LIMIT ?'
  ).all(limit).map(function (row) {
    var bundle = getBundle(row.bundle_id);
    return {
      code: row.code,
      kind: 'bundle',
      bundleId: row.bundle_id,
      displayNameAr: bundle ? 'باكج — ' + bundle.name : 'باكج #' + row.bundle_id,
      // كود مشترك (عدة أشخاص): maxUses > 1 وuses = كم استخدمه
      maxUses: row.max_uses || 1,
      uses: row.max_uses > 1 ? row.uses : (row.redeemed_at ? 1 : 0),
      note: row.note,
      createdAt: row.created_at,
      redeemedAt: row.redeemed_at,
      redeemedBy: row.redeemed_by,
      redeemedUsername: row.redeemed_username || null,
      redeemedCustomId: row.redeemed_custom_id || null,
      burnedAt: row.burned_at || null
    };
  });
  var entranceRows = db.prepare(
    'SELECT c.*, u.username AS redeemed_username, u.custom_id AS redeemed_custom_id ' +
    'FROM entrance_codes c LEFT JOIN users u ON u.id = c.redeemed_by ' +
    'ORDER BY c.created_at DESC, c.code ASC LIMIT ?'
  ).all(limit).map(function (row) {
    var e = ENTRANCE_BY_KEY[row.entrance_key];
    return {
      code: row.code,
      kind: 'entrance',
      entranceKey: row.entrance_key,
      displayNameAr: 'دخولية ' + (e ? e.displayNameAr : row.entrance_key),
      note: row.note,
      createdAt: row.created_at,
      redeemedAt: row.redeemed_at,
      redeemedBy: row.redeemed_by,
      redeemedUsername: row.redeemed_username || null,
      redeemedCustomId: row.redeemed_custom_id || null,
      burnedAt: row.burned_at || null
    };
  });
  return frameRows.concat(cardRows, bundleRows, entranceRows).sort(function (a, b) {
    return (b.createdAt - a.createdAt) || (a.code < b.code ? -1 : a.code > b.code ? 1 : 0);
  }).slice(0, limit);
}

/** استرداد كود بطاقة (من داخل redeemFrameCode بعد ما ما يلقاه بأكواد الإطارات). */
function redeemCardCode(userId, code, row) {
  if (row.burned_at) return { success: false, error: 'code_burned' };
  if (row.redeemed_at) return { success: false, error: 'code_used' };
  var spec = CARD_KINDS[row.card_kind];
  if (!spec) return { success: false, error: 'invalid_code' };

  var owned = db.prepare('SELECT id FROM ' + spec.table + ' WHERE user_id = ? AND card_key = ?').get(userId, row.card_key);
  if (owned) return { success: false, error: 'already_owned' };

  var result = db.transaction(function () {
    var claimed = db.prepare('UPDATE card_codes SET redeemed_by = ?, redeemed_at = ? WHERE code = ? AND redeemed_at IS NULL AND burned_at IS NULL')
      .run(userId, now(), code);
    if (claimed.changes !== 1) return { success: false, error: 'code_used' };
    var granted = spec.grant(userId, row.card_key, 'redeem_code');
    if (!granted.success) throw new Error('grant_failed:' + granted.error); // يلغي تعليم الكود
    return { success: true };
  })();
  if (!result.success) return result;

  logger.log('Collectibles: user ' + userId + ' redeemed ' + row.card_kind + ' card code ' + code);
  var entry = cardCatalogEntry(row.card_kind, row.card_key) || {};
  return { success: true, kind: row.card_kind, card: { kind: row.card_kind, cardKey: row.card_key, displayNameAr: entry.displayNameAr || '', imageFilename: entry.imageFilename || '' } };
}

// حد المحاولات الفاشلة لكل مستخدم (ذاكرة فقط — يتصفّر مع إعادة تشغيل
// الخادم، وهذا كافٍ لمنع تخمين الأكواد).
var REDEEM_MAX_FAILS = 10;
var REDEEM_WINDOW_MS = 15 * 60 * 1000;
var redeemFails = {};

function isRedeemRateLimited(userId) {
  var entry = redeemFails[userId];
  if (!entry || now() - entry.since > REDEEM_WINDOW_MS) return false;
  return entry.count >= REDEEM_MAX_FAILS;
}

function recordRedeemFail(userId) {
  var entry = redeemFails[userId];
  if (!entry || now() - entry.since > REDEEM_WINDOW_MS) entry = redeemFails[userId] = { count: 0, since: now() };
  entry.count++;
}

/**
 * استرداد كود من صاحب الحساب. لو يملك الإطار مسبقاً يُرفض ويبقى الكود صالحاً.
 * @returns {{success: boolean, frame?: Object, error?: string}}
 */
function redeemFrameCode(userId, rawCode) {
  if (isRedeemRateLimited(userId)) return { success: false, error: 'rate_limited' };

  var code = normalizeFrameCode(rawCode);
  var row = code ? db.prepare('SELECT * FROM frame_codes WHERE code = ?').get(code) : null;
  if (!row) {
    var cardRow = code ? db.prepare('SELECT * FROM card_codes WHERE code = ?').get(code) : null;
    if (cardRow) return redeemCardCode(userId, code, cardRow);
    var entranceRow = code ? db.prepare('SELECT * FROM entrance_codes WHERE code = ?').get(code) : null;
    if (entranceRow) return redeemEntranceCode(userId, code, entranceRow);
    var bundleRow = code ? db.prepare('SELECT * FROM bundle_codes WHERE code = ?').get(code) : null;
    if (bundleRow) return redeemBundleCode(userId, code, bundleRow);
    var choiceRow = code ? db.prepare('SELECT * FROM choice_codes WHERE code = ?').get(code) : null;
    if (choiceRow) return previewChoiceCode(userId, code, choiceRow);
    recordRedeemFail(userId);
    return { success: false, error: 'invalid_code' };
  }
  if (row.burned_at) return { success: false, error: 'code_burned' };
  if (row.redeemed_at) return { success: false, error: 'code_used' };

  var owned = db.prepare('SELECT id FROM user_frames WHERE user_id = ? AND frame_type = ? AND frame_ref = ?')
    .get(userId, row.frame_type, row.frame_ref);
  if (owned) return { success: false, error: 'already_owned' };

  var result = db.transaction(function () {
    var claimed = db.prepare('UPDATE frame_codes SET redeemed_by = ?, redeemed_at = ? WHERE code = ? AND redeemed_at IS NULL AND burned_at IS NULL')
      .run(userId, now(), code);
    if (claimed.changes !== 1) return { success: false, error: 'code_used' };
    var granted = grantFrame(userId, row.frame_type, row.frame_ref, { grantedBy: 'redeem_code', skipEntranceBundle: true });
    if (!granted.success) throw new Error('grant_failed:' + granted.error); // يلغي تعليم الكود
    return { success: true };
  })();
  if (!result.success) return result;

  logger.log('Collectibles: user ' + userId + ' redeemed code ' + code);
  return { success: true, kind: 'frame', frame: Object.assign({ frameType: row.frame_type, frameRef: row.frame_ref }, frameDisplay(row.frame_type, row.frame_ref)) };
}

/* ----------------------------------------------------------------------
 * الباكجات — كود واحد يمنح أكثر من عنصر (إطارات + بطاقات إقصاء + بطاقات فوز).
 * لو العميل يملك بعض العناصر مسبقاً: ياخذ الباقي والكود ينحسب مستخدم؛ لو
 * يملكها كلها يُرفض الكود ويبقى صالحاً (already_owned).
 * ---------------------------------------------------------------------- */
function normalizeBundleItem(item) {
  item = item || {};
  if (item.kind === 'frame') {
    var frameType = String(item.frameType || ''), frameRef = String(item.frameRef || '');
    return frameExists(frameType, frameRef) ? { kind: 'frame', frameType: frameType, frameRef: frameRef } : null;
  }
  if (item.kind === 'elim' || item.kind === 'win') {
    var cardKey = String(item.cardKey || '');
    return cardCatalogEntry(item.kind, cardKey) ? { kind: item.kind, cardKey: cardKey } : null;
  }
  if (item.kind === 'entrance') {
    var entranceKey = normalizeEntranceKey(item.entranceKey);
    return entranceKey ? { kind: 'entrance', entranceKey: entranceKey } : null;
  }
  return null;
}

function bundleItemKey(item) {
  if (item.kind === 'frame') return 'frame:' + item.frameType + ':' + item.frameRef;
  return item.kind === 'entrance' ? 'entrance:' + item.entranceKey : item.kind + ':' + item.cardKey;
}

function bundleItemDisplay(item) {
  if (item.kind === 'frame') {
    var d = frameDisplay(item.frameType, item.frameRef) || {};
    return { kind: 'frame', displayNameAr: 'إطار ' + (d.displayNameAr || item.frameRef), imageFilename: d.imageFilename || '' };
  }
  if (item.kind === 'entrance') {
    var e = ENTRANCE_BY_KEY[item.entranceKey];
    return { kind: 'entrance', displayNameAr: 'دخولية ' + (e ? e.displayNameAr : item.entranceKey), imageFilename: '' };
  }
  var entry = cardCatalogEntry(item.kind, item.cardKey) || {};
  return { kind: item.kind, displayNameAr: entry.displayNameAr || item.cardKey, imageFilename: entry.imageFilename || '' };
}

function getBundle(id) {
  var row = db.prepare('SELECT * FROM bundles WHERE id = ?').get(id);
  if (!row) return null;
  var items = [];
  try { items = JSON.parse(row.items) || []; } catch (e) { items = []; }
  return { id: row.id, name: row.name, items: items, createdAt: row.created_at };
}

/** كل الباكجات مع أسماء عناصرها (للأدمن). */
function listBundles() {
  return db.prepare('SELECT id FROM bundles ORDER BY created_at DESC, id DESC').all().map(function (r) {
    var b = getBundle(r.id);
    b.itemsDisplay = b.items.map(bundleItemDisplay);
    return b;
  });
}

/**
 * إنشاء باكج. items: مصفوفة عناصر (تُتجاهل المكررة)، لازم عنصرين على الأقل.
 * @returns {{success: boolean, bundle?: Object, error?: string}}
 */
function createBundle(name, items) {
  name = String(name || '').trim().slice(0, 100);
  if (!name) return { success: false, error: 'missing_name' };
  if (!Array.isArray(items)) return { success: false, error: 'invalid_items' };
  var seen = {}, clean = [];
  for (var i = 0; i < items.length; i++) {
    var it = normalizeBundleItem(items[i]);
    if (!it) return { success: false, error: 'unknown_item' };
    var key = bundleItemKey(it);
    if (!seen[key]) { seen[key] = true; clean.push(it); }
  }
  if (clean.length < 2) return { success: false, error: 'too_few_items' };
  var info = db.prepare('INSERT INTO bundles (name, items, created_at) VALUES (?, ?, ?)').run(name, JSON.stringify(clean), now());
  logger.log('Collectibles: created bundle #' + info.lastInsertRowid + ' (' + clean.length + ' items)');
  return { success: true, bundle: getBundle(info.lastInsertRowid) };
}

/** توليد دفعة أكواد لباكج. */
function generateBundleCodes(bundleId, count, note) {
  count = Math.floor(Number(count));
  if (!count || count < 1 || count > MAX_CODES_PER_BATCH) return { success: false, error: 'invalid_count' };
  if (!getBundle(bundleId)) return { success: false, error: 'unknown_bundle' };

  var insert = db.prepare('INSERT OR IGNORE INTO bundle_codes (code, bundle_id, note, created_at) VALUES (?, ?, ?, ?)');
  var codes = [];
  var createdAt = now();
  db.transaction(function () {
    while (codes.length < count) {
      var code = 'AGP-' + randomCodeChunk(4) + '-' + randomCodeChunk(4);
      if (codeTakenElsewhere(code, 'bundle_codes')) continue;
      if (insert.run(code, Number(bundleId), String(note || '').slice(0, 200), createdAt).changes === 1) codes.push(code);
    }
  })();

  logger.log('Collectibles: generated ' + codes.length + ' redeem codes for bundle #' + bundleId);
  return { success: true, codes: codes };
}

/**
 * كود باكج مشترك: كود واحد يستخدمه maxUses شخص (2..MAX_CHOICE_CODE_USES)، وكل
 * واحد ياخذ الباكج كامل — مرة وحدة لكل حساب.
 * @returns {{success: boolean, code?: string, error?: string}}
 */
function createSharedBundleCode(bundleId, maxUses, note) {
  maxUses = Math.floor(Number(maxUses));
  if (!maxUses || maxUses < 2 || maxUses > MAX_CHOICE_CODE_USES) return { success: false, error: 'invalid_max_uses' };
  if (!getBundle(bundleId)) return { success: false, error: 'unknown_bundle' };
  var insert = db.prepare('INSERT OR IGNORE INTO bundle_codes (code, bundle_id, note, created_at, max_uses, uses) VALUES (?, ?, ?, ?, ?, 0)');
  for (var tries = 0; tries < 50; tries++) {
    var code = 'AGP-' + randomCodeChunk(4) + '-' + randomCodeChunk(4);
    if (codeTakenElsewhere(code, 'bundle_codes')) continue;
    if (insert.run(code, Number(bundleId), String(note || '').slice(0, 200), now(), maxUses).changes === 1) {
      logger.log('Collectibles: created shared bundle code ' + code + ' for bundle #' + bundleId + ' (' + maxUses + ' uses)');
      return { success: true, code: code };
    }
  }
  return { success: false, error: 'code_generation_failed' };
}

function userOwnsItem(userId, item) {
  if (item.kind === 'frame') {
    return Boolean(db.prepare('SELECT id FROM user_frames WHERE user_id = ? AND frame_type = ? AND frame_ref = ?').get(userId, item.frameType, item.frameRef));
  }
  if (item.kind === 'entrance') {
    return Boolean(db.prepare('SELECT 1 FROM user_owned_entrances WHERE user_id = ? AND entrance_key = ?').get(userId, item.entranceKey));
  }
  return Boolean(db.prepare('SELECT id FROM ' + CARD_KINDS[item.kind].table + ' WHERE user_id = ? AND card_key = ?').get(userId, item.cardKey));
}

function grantItem(userId, item) {
  if (item.kind === 'frame') return grantFrame(userId, item.frameType, item.frameRef, { grantedBy: 'redeem_code', skipEntranceBundle: true });
  if (item.kind === 'entrance') return grantEntrance(userId, item.entranceKey, 'redeem_code');
  return CARD_KINDS[item.kind].grant(userId, item.cardKey, 'redeem_code');
}

function redeemBundleCode(userId, code, row) {
  if (row.burned_at) return { success: false, error: 'code_burned' };
  var shared = row.max_uses > 1;
  if (shared) {
    if (db.prepare('SELECT 1 FROM bundle_code_uses WHERE code = ? AND user_id = ?').get(code, userId)) return { success: false, error: 'already_redeemed' };
    if (row.uses >= row.max_uses) return { success: false, error: 'code_full' };
  } else if (row.redeemed_at) return { success: false, error: 'code_used' };
  var bundle = getBundle(row.bundle_id);
  if (!bundle || !bundle.items.length) return { success: false, error: 'invalid_code' };

  var granted = [], alreadyOwned = [];
  var result;
  try { result = db.transaction(function () {
    bundle.items.forEach(function (item) {
      if (userOwnsItem(userId, item)) alreadyOwned.push(item); else granted.push(item);
    });
    if (!granted.length) return { success: false, error: 'already_owned' }; // يملك كل شي — الكود يبقى صالح
    if (shared) {
      // المشترك: استخدام لكل حساب، والعداد ما يتجاوز الحد
      var counted = db.prepare('UPDATE bundle_codes SET uses = uses + 1 WHERE code = ? AND uses < max_uses AND burned_at IS NULL').run(code);
      if (counted.changes !== 1) return { success: false, error: 'code_full' };
      var mine = db.prepare('INSERT OR IGNORE INTO bundle_code_uses (code, user_id, redeemed_at) VALUES (?, ?, ?)').run(code, userId, now());
      if (mine.changes !== 1) throw new Error('already_redeemed');
    } else {
      var claimed = db.prepare('UPDATE bundle_codes SET redeemed_by = ?, redeemed_at = ? WHERE code = ? AND redeemed_at IS NULL AND burned_at IS NULL')
        .run(userId, now(), code);
      if (claimed.changes !== 1) return { success: false, error: 'code_used' };
    }
    granted.forEach(function (item) {
      var g = grantItem(userId, item);
      if (!g.success) throw new Error('grant_failed:' + g.error); // يلغي كل شي ويرجع الكود غير مستخدم
    });
    return { success: true };
  })(); } catch (err) {
    // نفس الحساب استخدم الكود المشترك بنفس اللحظة من طلبين
    if (err && err.message === 'already_redeemed') return { success: false, error: 'already_redeemed' };
    throw err;
  }
  if (!result.success) return result;

  logger.log('Collectibles: user ' + userId + ' redeemed bundle #' + bundle.id + ' code ' + code + ' (' + granted.length + ' granted, ' + alreadyOwned.length + ' already owned)');
  return {
    success: true,
    kind: 'bundle',
    bundle: { id: bundle.id, name: bundle.name },
    granted: granted.map(bundleItemDisplay),
    alreadyOwned: alreadyOwned.map(bundleItemDisplay)
  };
}

/* ----------------------------------------------------------------------
 * أكواد "اختيار إطار" (choice_codes) — كود واحد لعدد محدد من المستخدمين،
 * وكل واحد يختار إطاره بنفسه. الاسترداد على خطوتين: redeemFrameCode يرجع
 * قائمة الاختيار (kind: 'choice') بدون ما يستهلك الكود، وclaimChoiceCode
 * يمنح الإطار المختار ويحسب الاستخدام.
 * ---------------------------------------------------------------------- */
var MAX_CHOICE_CODE_USES = 100000;

function frameKey(frameType, frameRef) { return frameType + ':' + frameRef; }

/** كل الإطارات (الكتالوج + الحصرية) بصيغة موحّدة. */
function listAllFramesForChoice() {
  return getCatalog().map(function (c) {
    return { frameType: 'catalog', frameRef: c.slug, imageFilename: c.image_filename, displayNameAr: c.display_name_ar || '' };
  }).concat(listCustomFrames().map(function (c) {
    return { frameType: 'custom', frameRef: String(c.id), imageFilename: c.image_filename, displayNameAr: c.display_name_ar || '' };
  }));
}

/* ----------------------------------------------------------------------
 * الإطارات المستثناة دائماً من أكواد الاختيار (app_settings) — الأدمن يحددها
 * مرة وحدة، وتنطبق على كل أكواد الاختيار (الجديدة والقديمة) وقت الاستخدام،
 * فوق استثناءات كل كود. ما تأثر على المنح اليدوي ولا أكواد الإطار الواحد.
 * ---------------------------------------------------------------------- */
var PERMANENT_EXCLUDED_KEY = 'choice_excluded_frames';

function getPermanentExcluded() {
  var row = db.prepare('SELECT value FROM app_settings WHERE key = ?').get(PERMANENT_EXCLUDED_KEY);
  try { var list = row ? JSON.parse(row.value) : []; return Array.isArray(list) ? list.map(String) : []; } catch (e) { return []; }
}

/** @returns {{success: boolean, frames?: string[], error?: string}} */
function setPermanentExcluded(frames) {
  var known = {};
  listAllFramesForChoice().forEach(function (f) { known[frameKey(f.frameType, f.frameRef)] = true; });
  var clean = (Array.isArray(frames) ? frames : []).map(String).filter(function (k, i, arr) { return known[k] && arr.indexOf(k) === i; });
  db.prepare('INSERT INTO app_settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value')
    .run(PERMANENT_EXCLUDED_KEY, JSON.stringify(clean));
  logger.log('Collectibles: permanent choice-code exclusions = ' + clean.length + ' frames');
  return { success: true, frames: clean };
}

function parseExcluded(row) {
  try { var list = JSON.parse(row.excluded || '[]'); return Array.isArray(list) ? list : []; } catch (e) { return []; }
}

function parseAllowed(row) {
  if (row.allowed == null) return null;
  try { var list = JSON.parse(row.allowed); return Array.isArray(list) ? list.map(String) : []; } catch (e) { return []; }
}

/**
 * الإطارات المتاحة لهذا المستخدم بهذا الكود: اللي بقائمة الكود المحفوظة وقت
 * إنشائه بس (allowed)، غير المستثناة دائماً، وما يملكها. الكود القديم بدون
 * قائمة (ما يفترض يوجد بعد التثبيت) يرجع للطريقة القديمة: الكل ناقص المستثنى.
 */
function choiceCodeOptions(userId, row) {
  var allowedList = parseAllowed(row);
  var allowed = null;
  if (allowedList) { allowed = {}; allowedList.forEach(function (k) { allowed[k] = true; }); }
  var excluded = {};
  parseExcluded(row).concat(getPermanentExcluded()).forEach(function (k) { excluded[k] = true; });
  var owned = {};
  db.prepare('SELECT frame_type, frame_ref FROM user_frames WHERE user_id = ?').all(userId)
    .forEach(function (r) { owned[frameKey(r.frame_type, r.frame_ref)] = true; });
  return listAllFramesForChoice().filter(function (f) {
    var k = frameKey(f.frameType, f.frameRef);
    if (allowed && !allowed[k]) return false;
    return !excluded[k] && !owned[k];
  });
}

/* ----------------------------------------------------------------------
 * قائمة الكود الجماعي (app_settings 'choice_pool_frames') — الأدمن يضيف لها
 * الإطارات بيده، وكل كود جماعي جديد ياخذ نسخة منها وقت إنشائه. أي إطار
 * ما هو بالقائمة ما يطلع بأي كود جماعي أبداً.
 * ---------------------------------------------------------------------- */
var CHOICE_POOL_KEY = 'choice_pool_frames';

function knownFrameKeys() {
  var known = {};
  listAllFramesForChoice().forEach(function (f) { known[frameKey(f.frameType, f.frameRef)] = true; });
  return known;
}

function cleanFrameKeys(list) {
  var known = knownFrameKeys();
  return (Array.isArray(list) ? list : []).map(String).filter(function (k, i, arr) { return known[k] && arr.indexOf(k) === i; });
}

function getChoicePool() {
  var row = db.prepare('SELECT value FROM app_settings WHERE key = ?').get(CHOICE_POOL_KEY);
  try { var list = row ? JSON.parse(row.value) : []; return cleanFrameKeys(list); } catch (e) { return []; }
}

/** @returns {{success: boolean, frames?: string[]}} */
function setChoicePool(frames) {
  var clean = cleanFrameKeys(frames);
  db.prepare('INSERT INTO app_settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value')
    .run(CHOICE_POOL_KEY, JSON.stringify(clean));
  logger.log('Collectibles: choice-code pool = ' + clean.length + ' frames');
  return { success: true, frames: clean };
}

/**
 * تثبيت الأكواد الجماعية القديمة (مرة وحدة): كل كود بدون قائمة ياخذ الإطارات
 * اللي كانت موجودة يوم انسوى (الحصرية بتاريخ إنشائها، والكتالوج دائماً)
 * ناقص اللي كان مستثنى بالكود نفسه. الإطارات اللي انضافت بعده تطلع منه.
 */
(function freezeLegacyChoiceCodes() {
  var rows = db.prepare('SELECT code, excluded, created_at FROM choice_codes WHERE allowed IS NULL').all();
  if (!rows.length) return;
  var catalogKeys = getCatalog().map(function (c) { return frameKey('catalog', c.slug); });
  var customs = db.prepare('SELECT id, created_at FROM custom_frames').all();
  var update = db.prepare('UPDATE choice_codes SET allowed = ? WHERE code = ? AND allowed IS NULL');
  db.transaction(function () {
    rows.forEach(function (r) {
      var ex = {};
      parseExcluded(r).forEach(function (k) { ex[String(k)] = true; });
      var keys = catalogKeys.concat(customs.filter(function (c) { return c.created_at <= r.created_at; })
        .map(function (c) { return frameKey('custom', String(c.id)); }));
      update.run(JSON.stringify(keys.filter(function (k) { return !ex[k]; })), r.code);
    });
  })();
  logger.log('Collectibles: froze ' + rows.length + ' legacy choice codes to the frames that existed when each was created');
})();

/** فحوصات مشتركة بين العرض والاستلام — يرجع خطأ أو null. */
function choiceCodeBlocker(userId, code, row) {
  if (row.burned_at) return 'code_burned';
  if (db.prepare('SELECT 1 FROM choice_code_redemptions WHERE code = ? AND user_id = ?').get(code, userId)) return 'already_redeemed';
  // الكود الممنوح محجوز له استخدام من وقت المنح، فامتلاء الكود ما يمنعه.
  if (row.uses >= row.max_uses && !pendingGrant(code, userId)) return 'code_full';
  return null;
}

/** منح معلّق (ما انسترد بعد) لهذا الكود لهذا المستخدم. */
function pendingGrant(code, userId) {
  return db.prepare('SELECT * FROM code_grants WHERE code = ? AND to_user_id = ? AND redeemed_at IS NULL').get(code, userId) || null;
}

function previewChoiceCode(userId, code, row) {
  var blocker = choiceCodeBlocker(userId, code, row);
  if (blocker) return { success: false, error: blocker };
  var choices = choiceCodeOptions(userId, row);
  if (!choices.length) return { success: false, error: 'already_owned' };
  return { success: true, kind: 'choice', code: code, choices: choices };
}

/**
 * المستخدم اختار إطاره من كود الاختيار.
 * @returns {{success: boolean, frame?: Object, error?: string}}
 */
function claimChoiceCode(userId, rawCode, frameType, frameRef) {
  var code = normalizeFrameCode(rawCode);
  frameRef = String(frameRef == null ? '' : frameRef);
  if (!code) return { success: false, error: 'invalid_code' };

  var result = db.transaction(function () {
    // كل الفحوصات داخل المعاملة — آخر استخدام ما يروح لشخصين بنفس اللحظة.
    var row = db.prepare('SELECT * FROM choice_codes WHERE code = ?').get(code);
    if (!row) return { success: false, error: 'invalid_code' };
    var blocker = choiceCodeBlocker(userId, code, row);
    if (blocker) return { success: false, error: blocker };
    var allowed = choiceCodeOptions(userId, row).some(function (f) { return f.frameType === frameType && f.frameRef === frameRef; });
    if (!allowed) return { success: false, error: 'invalid_frame' };

    var grant = pendingGrant(code, userId);
    if (grant) {
      // استخدامه محجوز وقت المنح — نسجّل الاسترداد بس.
      db.prepare('UPDATE code_grants SET redeemed_at = ? WHERE code = ? AND to_user_id = ?').run(now(), code, userId);
    } else {
      var used = db.prepare('UPDATE choice_codes SET uses = uses + 1 WHERE code = ? AND uses < max_uses AND burned_at IS NULL').run(code);
      if (used.changes !== 1) return { success: false, error: 'code_full' };
    }
    db.prepare('INSERT INTO choice_code_redemptions (code, user_id, frame_type, frame_ref, redeemed_at) VALUES (?, ?, ?, ?, ?)')
      .run(code, userId, frameType, frameRef, now());
    var granted = grantFrame(userId, frameType, frameRef, { grantedBy: 'redeem_code', skipEntranceBundle: true });
    if (!granted.success) throw new Error('grant_failed:' + granted.error); // يلغي الاستخدام
    return { success: true };
  })();
  if (!result.success) return result;

  logger.log('Collectibles: user ' + userId + ' redeemed choice code ' + code + ' for frame ' + frameType + ':' + frameRef);
  return { success: true, kind: 'frame', frame: Object.assign({ frameType: frameType, frameRef: frameRef }, frameDisplay(frameType, frameRef)) };
}

/**
 * توليد كود اختيار واحد (كود جماعي).
 * @param {number} maxUses - كم شخص يقدر يستخدمه
 * @param {string[]} allowed - الإطارات المسموحة بالكود ("catalog:<slug>" / "custom:<id>").
 *   تنحفظ مع الكود، وأي إطار ينضاف بعدين ما يدخل فيه.
 * @returns {{success: boolean, code?: string, frames?: number, error?: string}}
 */
function generateChoiceCode(maxUses, allowed, note) {
  maxUses = Math.floor(Number(maxUses));
  if (!maxUses || maxUses < 1 || maxUses > MAX_CHOICE_CODE_USES) return { success: false, error: 'invalid_max_uses' };
  var perm = {};
  getPermanentExcluded().forEach(function (k) { perm[k] = true; });
  var cleanAllowed = cleanFrameKeys(allowed).filter(function (k) { return !perm[k]; });
  if (!cleanAllowed.length) return { success: false, error: 'no_frames' };

  var insert = db.prepare('INSERT OR IGNORE INTO choice_codes (code, max_uses, uses, excluded, allowed, note, created_at) VALUES (?, ?, 0, \'[]\', ?, ?, ?)');
  var code = null;
  db.transaction(function () {
    while (!code) {
      var candidate = 'AGP-' + randomCodeChunk(4) + '-' + randomCodeChunk(4);
      if (codeTakenElsewhere(candidate, 'choice_codes')) continue;
      if (insert.run(candidate, maxUses, JSON.stringify(cleanAllowed), String(note || '').slice(0, 200), now()).changes === 1) code = candidate;
    }
  })();

  logger.log('Collectibles: generated choice code ' + code + ' (max ' + maxUses + ' uses, ' + cleanAllowed.length + ' frames)');
  return { success: true, code: code, frames: cleanAllowed.length };
}

/** كود جماعي من قائمة الكود الجماعي المحفوظة (أدمن). */
function generateChoiceCodeFromPool(maxUses, note) {
  if (!getChoicePool().length) return { success: false, error: 'empty_pool' };
  return generateChoiceCode(maxUses, getChoicePool(), note);
}

/** قائمة أكواد الاختيار للأدمن، الأحدث أولاً. */
function listChoiceCodes() {
  return db.prepare('SELECT * FROM choice_codes ORDER BY created_at DESC LIMIT 500').all().map(function (r) {
    var allowed = parseAllowed(r);
    return { code: r.code, maxUses: r.max_uses, uses: r.uses, excluded: parseExcluded(r), allowed: allowed, framesCount: allowed ? allowed.length : null, note: r.note, createdAt: r.created_at, burnedAt: r.burned_at || null };
  });
}

/**
 * يضيف إطار للاستثناء الدائم من أكواد الاختيار (لو مو موجود). يُستدعى عند
 * إنشاء إطار حصري من لوحة الأدمن، عشان الإطارات الخاصة ما تطلع بالأكواد
 * الجماعية إلا لو الأدمن رجّعها بنفسه.
 */
function excludeFromChoiceCodes(frameType, frameRef) {
  var key = frameKey(frameType, String(frameRef));
  var list = getPermanentExcluded();
  if (list.indexOf(key) >= 0) return { success: true, frames: list };
  return setPermanentExcluded(list.concat([key]));
}

/* ----------------------------------------------------------------------
 * مين عنده الإطار؟ (أدمن) — كل ملّاك إطار معيّن، مع طريقة حصوله عليه والكود
 * اللي استخدمه، وسحب جماعي من كل اللي أخذوه بكود.
 * ---------------------------------------------------------------------- */
var GRANT_SOURCE_LABELS = {
  redeem_code: 'كود', admin_manual: 'منح يدوي', store: 'المتجر', auto_level: 'مستوى',
  auto_permission: 'صلاحية', auto_founders_month: 'شهر المؤسسين'
};

/** الكود اللي استخدمه المستخدم لهذا الإطار (إطار واحد / اختيار / باكج) أو null. */
function codeUsedForFrame(userId, frameType, frameRef) {
  var single = db.prepare('SELECT code FROM frame_codes WHERE redeemed_by = ? AND frame_type = ? AND frame_ref = ? ORDER BY redeemed_at DESC LIMIT 1')
    .get(userId, frameType, frameRef);
  if (single) return { code: single.code, kind: 'frame' };
  var choice = db.prepare('SELECT code FROM choice_code_redemptions WHERE user_id = ? AND frame_type = ? AND frame_ref = ? ORDER BY redeemed_at DESC LIMIT 1')
    .get(userId, frameType, frameRef);
  if (choice) return { code: choice.code, kind: 'choice' };
  var bundles = db.prepare('SELECT code, bundle_id FROM bundle_codes WHERE redeemed_by = ? ' +
    'UNION ALL SELECT c.code, c.bundle_id FROM bundle_code_uses x JOIN bundle_codes c ON c.code = x.code WHERE x.user_id = ?').all(userId, userId);
  for (var i = 0; i < bundles.length; i++) {
    var b = getBundle(bundles[i].bundle_id);
    if (b && b.items.some(function (it) { return it.kind === 'frame' && it.frameType === frameType && String(it.frameRef) === frameRef; })) {
      return { code: bundles[i].code, kind: 'bundle' };
    }
  }
  return null;
}

/**
 * @returns {{success: boolean, owners?: Object[], error?: string}}
 */
function listFrameOwners(frameType, frameRef) {
  frameRef = String(frameRef == null ? '' : frameRef);
  if (!frameExists(frameType, frameRef)) return { success: false, error: 'unknown_frame' };
  var rows = db.prepare(
    'SELECT f.user_id, f.granted_by, f.granted_at, f.equipped, f.name_text, u.username, u.custom_id, u.tiktok_username, u.tiktok_verified ' +
    'FROM user_frames f LEFT JOIN users u ON u.id = f.user_id ' +
    'WHERE f.frame_type = ? AND f.frame_ref = ? ORDER BY f.granted_at DESC'
  ).all(frameType, frameRef);
  return {
    success: true,
    owners: rows.map(function (r) {
      var used = r.granted_by === 'redeem_code' ? codeUsedForFrame(r.user_id, frameType, frameRef) : null;
      return {
        userId: r.user_id,
        username: r.username || null,
        customId: r.custom_id || null,
        tiktokUsername: r.tiktok_username || null,
        tiktokVerified: !!r.tiktok_verified,
        grantedBy: r.granted_by,
        grantedByLabel: GRANT_SOURCE_LABELS[r.granted_by] || r.granted_by,
        grantedAt: r.granted_at,
        equipped: !!r.equipped,
        customNameText: r.name_text || null,
        code: used ? used.code : null,
        codeKind: used ? used.kind : null
      };
    })
  };
}

/**
 * سحب الإطار من كل اللي أخذوه بكود (granted_by = 'redeem_code'). اللي أخذه
 * بمنح يدوي أو من المتجر أو بمستوى يبقى عنده.
 * @returns {{success: boolean, revoked?: number, error?: string}}
 */
function revokeFrameFromCodeRedeemers(frameType, frameRef) {
  frameRef = String(frameRef == null ? '' : frameRef);
  if (!frameExists(frameType, frameRef)) return { success: false, error: 'unknown_frame' };
  var info = db.prepare("DELETE FROM user_frames WHERE frame_type = ? AND frame_ref = ? AND granted_by = 'redeem_code'")
    .run(frameType, frameRef);
  logger.log('Collectibles: revoked frame ' + frameType + ':' + frameRef + ' from ' + info.changes + ' code redeemers');
  return { success: true, revoked: info.changes };
}

/* ----------------------------------------------------------------------
 * جائزة فوز مباريات البثين — الأدمن يحدد الإطارات المسموحة وعدد مرات
 * الاستخدام (app_settings 'challenge_win_reward')، وكل مباراة تنتهي بفائز
 * تنشئ كود اختيار جديد بهذي الإعدادات لستريمر الفريق الفائز. الإطارات اللي
 * تنضاف بعدين ما تدخل بالجائزة لين الأدمن يختارها.
 * ---------------------------------------------------------------------- */
var WIN_REWARD_KEY = 'challenge_win_reward';
var WIN_REWARD_DEFAULT = { enabled: false, maxUses: 10, frames: [] };

// الإطارات المبدئية للجائزة (اختيار الأدمن) — تنطبق لين يحفظ الأدمن إعدادات ثانية.
// أغلبها إطارات حصرية منشأة من لوحة الإدارة (معرّفها يختلف من قاعدة لقاعدة)،
// فتنطابق بالاسم: بالضبط، أو ببداية الاسم للي آخرها «…».
var WIN_REWARD_PRESET_SLUGS = ['level-7'];
var WIN_REWARD_PRESET_NAMES = [
  'إطار الكاوبوي', 'إطار النار والماء', 'إطار الثلج الكريستالي', 'إطار الدبدوب', 'إطار القط الخفاش',
  'إطار البطة الوردية', 'إطار الولد الكول', 'الارنب الازرق',
  'الهلال-ذئب الزعيم', 'الهلال - ذئب الزعيم', 'الملاك و القمر', 'الهلال الوردي', 'القطة والقلوب',
  'الاهلي - النخبوي', 'الهلال - زعيم اسيا', 'لمسة وردية', 'التنين الثائر', 'عرش الكورة',
  'بنات - القطة الوردية', 'الاتحاد - التاج والنمر', 'النصر - أفق الرياض', 'النصر - النسر الملكي',
  'النصر - التاج الملكي', 'الهلال - النجوم', 'الهلال - أفق الرياض',
  'السعودية - رؤية و…', 'السعودية - أصالة…', 'الهلال - الكأس وال…', 'الهلال - التاج والو…'
];

function presetWinRewardFrames() {
  var norm = function (t) { return String(t || '').replace(/\s+/g, ' ').trim(); };
  return listAllFramesForChoice().filter(function (f) {
    if (f.frameType === 'catalog' && WIN_REWARD_PRESET_SLUGS.indexOf(f.frameRef) >= 0) return true;
    var name = norm(f.displayNameAr);
    if (!name) return false;
    return WIN_REWARD_PRESET_NAMES.some(function (n) {
      n = norm(n);
      return n.slice(-1) === '…' ? name.indexOf(norm(n.slice(0, -1))) === 0 : name === n;
    });
  }).map(function (f) { return frameKey(f.frameType, f.frameRef); });
}

function getWinRewardConfig() {
  var row = db.prepare('SELECT value FROM app_settings WHERE key = ?').get(WIN_REWARD_KEY);
  var cfg = {};
  try { cfg = row ? JSON.parse(row.value) || {} : {}; } catch (e) { cfg = {}; }
  return {
    enabled: Boolean(cfg.enabled),
    maxUses: Math.floor(Number(cfg.maxUses)) || WIN_REWARD_DEFAULT.maxUses,
    frames: Array.isArray(cfg.frames) ? cfg.frames.map(String) : (row ? [] : presetWinRewardFrames())
  };
}

/** @returns {{success: boolean, config?: Object, error?: string}} */
function setWinRewardConfig(input) {
  input = input || {};
  var maxUses = Math.floor(Number(input.maxUses));
  if (!maxUses || maxUses < 1 || maxUses > MAX_CHOICE_CODE_USES) return { success: false, error: 'invalid_max_uses' };
  var known = {};
  listAllFramesForChoice().forEach(function (f) { known[frameKey(f.frameType, f.frameRef)] = true; });
  var frames = (Array.isArray(input.frames) ? input.frames : []).map(String).filter(function (k, i, arr) { return known[k] && arr.indexOf(k) === i; });
  var enabled = Boolean(input.enabled);
  if (enabled && !frames.length) return { success: false, error: 'no_frames' };
  var cfg = { enabled: enabled, maxUses: maxUses, frames: frames };
  db.prepare('INSERT INTO app_settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').run(WIN_REWARD_KEY, JSON.stringify(cfg));
  return { success: true, config: cfg };
}

/**
 * كود جائزة لستريمر الفريق الفائز. كل ستريمر ياخذ كود واحد بس طول الوقت
 * (أول فوز له) — بعدها الفوز ما يعطيه كود ثاني.
 * @returns {{success: boolean, code?: string, error?: string}}
 */
function createWinRewardCode(userId, meta) {
  meta = meta || {};
  var cfg = getWinRewardConfig();
  if (!cfg.enabled) return { success: false, error: 'disabled' };
  if (db.prepare('SELECT 1 FROM challenge_reward_codes WHERE user_id = ?').get(userId)) return { success: false, error: 'already_rewarded' };
  // قائمة الكود تنحفظ وقت إنشائه — الإطارات اللي تنضاف بعدين ما تدخل فيه.
  var r = generateChoiceCode(cfg.maxUses, cfg.frames, 'جائزة فوز — ' + String(meta.gameName || meta.game || '') + ' — ' + String(meta.teamName || ''));
  if (!r.success) return r;
  db.prepare('INSERT INTO challenge_reward_codes (code, user_id, match_id, game, team_name, created_at) VALUES (?, ?, ?, ?, ?, ?)')
    .run(r.code, userId, String(meta.matchId || ''), String(meta.game || ''), String(meta.teamName || '').slice(0, 40), now());
  logger.log('Collectibles: win reward code ' + r.code + ' for user ' + userId + ' (match ' + meta.matchId + ')');
  return { success: true, code: r.code };
}

/** أكواد جوائز الفوز لستريمر (بروفايله)، الأحدث أولاً — مع اللي انمنح لهم كل كود. */
function listWinRewardCodes(userId) {
  var grantsStmt = db.prepare(
    'SELECT g.created_at, g.redeemed_at, u.custom_id, u.display_name, u.username FROM code_grants g JOIN users u ON u.id = g.to_user_id ' +
    'WHERE g.code = ? ORDER BY g.created_at DESC'
  );
  var selfStmt = db.prepare('SELECT 1 FROM choice_code_redemptions WHERE code = ? AND user_id = ?');
  return db.prepare(
    'SELECT r.code, r.game, r.team_name, r.created_at, c.uses, c.max_uses, c.burned_at FROM challenge_reward_codes r ' +
    'JOIN choice_codes c ON c.code = r.code WHERE r.user_id = ? ORDER BY r.created_at DESC LIMIT 100'
  ).all(userId).map(function (r) {
    return {
      code: r.code, game: r.game, teamName: r.team_name, createdAt: r.created_at, uses: r.uses, maxUses: r.max_uses, burnedAt: r.burned_at || null,
      redeemedBySelf: Boolean(selfStmt.get(r.code, userId)),
      grants: grantsStmt.all(r.code).map(function (g) {
        return { customId: g.custom_id, name: g.display_name || g.username, grantedAt: g.created_at, redeemed: Boolean(g.redeemed_at) };
      })
    };
  });
}

/**
 * الستريمر يمنح استخدام واحد من كود جائزة فوز (حقه) لعضو بفريقه. المنح
 * يحجز الاستخدام فوراً، والكود يطلع للاعب بقسم «أكوادي» يسترده ويختار إطاره.
 * @returns {{success: boolean, error?: string}}
 */
function grantWinCode(fromUserId, rawCode, memberCustomId) {
  var teams = require('../teams/team-service'); // متأخر: تجنّب الاعتماد الدائري وقت التحميل
  var code = normalizeFrameCode(rawCode);
  if (!code) return { success: false, error: 'invalid_code' };
  var member = teams.byCustomId(memberCustomId);
  if (!member) return { success: false, error: 'member_not_found' };
  if (member.id === fromUserId) return { success: false, error: 'self' };
  if (!teams.isMember(fromUserId, member.id)) return { success: false, error: 'not_team_member' };
  var result = db.transaction(function () {
    if (!db.prepare('SELECT 1 FROM challenge_reward_codes WHERE code = ? AND user_id = ?').get(code, fromUserId)) return { success: false, error: 'not_your_code' };
    var row = db.prepare('SELECT * FROM choice_codes WHERE code = ?').get(code);
    if (!row) return { success: false, error: 'invalid_code' };
    if (row.burned_at) return { success: false, error: 'code_burned' };
    if (db.prepare('SELECT 1 FROM code_grants WHERE code = ? AND to_user_id = ?').get(code, member.id)) return { success: false, error: 'already_granted' };
    if (db.prepare('SELECT 1 FROM choice_code_redemptions WHERE code = ? AND user_id = ?').get(code, member.id)) return { success: false, error: 'already_redeemed' };
    var used = db.prepare('UPDATE choice_codes SET uses = uses + 1 WHERE code = ? AND uses < max_uses AND burned_at IS NULL').run(code);
    if (used.changes !== 1) return { success: false, error: 'code_full' };
    db.prepare('INSERT INTO code_grants (code, from_user_id, to_user_id, created_at) VALUES (?, ?, ?, ?)').run(code, fromUserId, member.id, now());
    return { success: true };
  })();
  if (result.success) logger.log('Collectibles: user ' + fromUserId + ' granted code ' + code + ' to user ' + member.id);
  return result;
}

/** الأكواد اللي انمنحت لي (الأحدث أولاً). */
function listMyGrants(userId) {
  return db.prepare(
    'SELECT g.code, g.created_at, g.redeemed_at, c.burned_at, u.custom_id, u.display_name, u.username, u.avatar_image_base64, u.tiktok_avatar_url ' +
    'FROM code_grants g JOIN users u ON u.id = g.from_user_id JOIN choice_codes c ON c.code = g.code ' +
    'WHERE g.to_user_id = ? ORDER BY g.created_at DESC LIMIT 100'
  ).all(userId).map(function (g) {
    return {
      code: g.code, grantedAt: g.created_at, redeemed: Boolean(g.redeemed_at), burned: Boolean(g.burned_at),
      from: { customId: g.custom_id, name: g.display_name || g.username, avatar: g.avatar_image_base64 || g.tiktok_avatar_url || null }
    };
  });
}

/**
 * حرق كود (إلغاؤه نهائياً — استرجاع مبلغ مثلاً). يشتغل على كل أنواع الأكواد.
 * الكود المستخدم ما ينحرق (العناصر صارت عند العميل — تُسحب يدوياً لو لزم).
 * @returns {{success: boolean, code?: string, error?: string}}
 */
function burnCode(rawCode) {
  var code = normalizeFrameCode(rawCode);
  if (!code) return { success: false, error: 'invalid_code' };
  // كود الاختيار متعدد الاستخدام: الحرق يوقف أي استخدام جاي، واللي استخدموه يبقى لهم إطارهم.
  var choiceRow = db.prepare('SELECT burned_at FROM choice_codes WHERE code = ?').get(code);
  if (choiceRow) {
    if (choiceRow.burned_at) return { success: false, error: 'already_burned' };
    db.prepare('UPDATE choice_codes SET burned_at = ? WHERE code = ?').run(now(), code);
    logger.log('Collectibles: burned choice code ' + code);
    return { success: true, code: code };
  }
  for (var i = 0; i < CODE_TABLES.length; i++) {
    var table = CODE_TABLES[i];
    var row = db.prepare('SELECT * FROM ' + table + ' WHERE code = ?').get(code);
    if (!row) continue;
    if (row.burned_at) return { success: false, error: 'already_burned' };
    if (row.redeemed_at) return { success: false, error: 'code_used' };
    var res = db.prepare('UPDATE ' + table + ' SET burned_at = ? WHERE code = ? AND redeemed_at IS NULL AND burned_at IS NULL').run(now(), code);
    if (res.changes !== 1) return { success: false, error: 'code_used' };
    logger.log('Collectibles: burned code ' + code);
    return { success: true, code: code };
  }
  return { success: false, error: 'invalid_code' };
}

/* ----------------------------------------------------------------------
 * إطارات ملفاتها بالمستودع وتنضاف تلقائياً كإطارات حصرية (custom_frames)،
 * عشان تطلع بقائمة المنح اليدوي (لوحة الأدمن ← منح) بدون إنشاء يدوي.
 * ما يضيف إطار صورته موجودة أصلاً.
 * ---------------------------------------------------------------------- */
// [ملف الصورة، الاسم، حصري؟] — الحصري ينضاف لـ«الاستثناء الدائم» مثل لوحة
// الأدمن، فما يطلع بالأكواد الجماعية (أكواده الخاصة والمنح اليدوي عادي).
var REPO_CUSTOM_FRAMES = [
  ['frame-joker-circus.svg', 'إطار الجوكر'],
  ['frame-naif.png', 'إطار نايف', true]
];

(function ensureRepoCustomFrames() {
  REPO_CUSTOM_FRAMES.forEach(function (f) {
    if (db.prepare('SELECT id FROM custom_frames WHERE image_filename = ?').get(f[0])) return;
    var r = createCustomFrame(f[0], f[1]);
    if (r.success && f[2]) excludeFromChoiceCodes('custom', r.id);
    logger.log('Collectibles: added custom frame #' + r.id + ' ' + f[0]);
  });
})();


module.exports = {
  getCatalog: getCatalog,
  getCatalogEntry: getCatalogEntry,
  updateCatalogEntry: updateCatalogEntry,
  listCustomFrames: listCustomFrames,
  createCustomFrame: createCustomFrame,
  grantFrame: grantFrame,
  revokeFrame: revokeFrame,
  setEquipped: setEquipped,
  getUserFrames: getUserFrames,
  getEquippedFrameForVerifiedTikTok: getEquippedFrameForVerifiedTikTok,
  getEquippedEntranceForVerifiedTikTok: getEquippedEntranceForVerifiedTikTok,
  setEntrance: setEntrance,
  clearEntrance: clearEntrance,
  getEntrance: getEntrance,
  getEntranceCatalog: getEntranceCatalog,
  getOwnedEntrances: getOwnedEntrances,
  grantEntrance: grantEntrance,
  revokeEntrance: revokeEntrance,
  equipEntrance: equipEntrance,
  updateEntranceSettings: updateEntranceSettings,
  setEntranceEnabled: setEntranceEnabled,
  autoGrantOnLevelUp: autoGrantOnLevelUp,
  getElimCardCatalog: getElimCardCatalog,
  grantElimCard: grantElimCard,
  revokeElimCard: revokeElimCard,
  getElimCards: getElimCards,
  setElimCardEnabled: setElimCardEnabled,
  getElimCardForVerifiedTikTok: getElimCardForVerifiedTikTok,
  setSkinColor: setSkinColor,
  getSkinColor: getSkinColor,
  getWinCardCatalog: getWinCardCatalog,
  grantWinCard: grantWinCard,
  revokeWinCard: revokeWinCard,
  getWinCards: getWinCards,
  setWinCardEnabled: setWinCardEnabled,
  getWinCardForVerifiedTikTok: getWinCardForVerifiedTikTok,
  getCharacter: getCharacter,
  setCharacter: setCharacter,
  getCharacterForVerifiedTikTok: getCharacterForVerifiedTikTok,
  getCharacterLook: getCharacterLook,
  setCharacterLook: setCharacterLook,
  getCharacterLookForVerifiedTikTok: getCharacterLookForVerifiedTikTok,
  sanitizeLook: sanitizeLook,
  generateFrameCodes: generateFrameCodes,
  listAllFramesForChoice: listAllFramesForChoice,
  generateCardCodes: generateCardCodes,
  generateEntranceCodes: generateEntranceCodes,
  createBundle: createBundle,
  listBundles: listBundles,
  generateBundleCodes: generateBundleCodes,
  createSharedBundleCode: createSharedBundleCode,
  burnCode: burnCode,
  claimChoiceCode: claimChoiceCode,
  generateChoiceCode: generateChoiceCode,
  generateChoiceCodeFromPool: generateChoiceCodeFromPool,
  getChoicePool: getChoicePool,
  setChoicePool: setChoicePool,
  listChoiceCodes: listChoiceCodes,
  getPermanentExcluded: getPermanentExcluded,
  setPermanentExcluded: setPermanentExcluded,
  excludeFromChoiceCodes: excludeFromChoiceCodes,
  listFrameOwners: listFrameOwners,
  setFrameName: setFrameName,
  resetFrameName: resetFrameName,
  revokeFrameFromCodeRedeemers: revokeFrameFromCodeRedeemers,
  getWinRewardConfig: getWinRewardConfig,
  setWinRewardConfig: setWinRewardConfig,
  createWinRewardCode: createWinRewardCode,
  listWinRewardCodes: listWinRewardCodes,
  grantWinCode: grantWinCode,
  listMyGrants: listMyGrants,
  listFrameCodes: listFrameCodes,
  redeemFrameCode: redeemFrameCode
};
