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
 * المصمّمين (صلاحية 'upload_designs' يمنحها الأدمن يدوياً من «منح الصلاحيات»):
 * - يشوفون كل التصاميم ويعدّلونها، بس أي شي يرفعونه أو يعدّلونه ما يطلع
 *   بالموقع إلا بعد موافقة الأدمن:
 *   · تصميم جديد ينحفظ status='pending' (ما يطلع بالكتالوج ولا بالقوالب).
 *   · تعديل تصميم منشور ينحفظ بـpending_patch، والنسخة المنشورة تبقى لين يوافق.
 * - يحذفون بس التصاميم اللي ما انتشرت (بانتظار الموافقة/مرفوضة).
 * - يولّدون أكواد استرداد للتصاميم المنشورة اللي رفعوها هم بس.
 * الأدمن: كل شي يرفعه أو يعدّله ينشر على طول (مثل قبل).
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
// أعمدة الموافقة (تنضاف للجدول القديم). التصاميم القديمة كلها منشورة.
(function migrate() {
  var cols = db.prepare('PRAGMA table_info(uploaded_designs)').all().map(function (c) { return c.name; });
  if (cols.indexOf('status') === -1) db.exec("ALTER TABLE uploaded_designs ADD COLUMN status TEXT NOT NULL DEFAULT 'approved'");
  if (cols.indexOf('pending_patch') === -1) db.exec('ALTER TABLE uploaded_designs ADD COLUMN pending_patch TEXT');
  if (cols.indexOf('review_note') === -1) db.exec('ALTER TABLE uploaded_designs ADD COLUMN review_note TEXT');
  if (cols.indexOf('patch_by') === -1) db.exec('ALTER TABLE uploaded_designs ADD COLUMN patch_by INTEGER');
}());

var PERMISSION = 'upload_designs';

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
  var layout = {}, effects = {}, patch = null;
  try { layout = JSON.parse(row.layout) || {}; } catch (e) { layout = {}; }
  try { effects = JSON.parse(row.effects) || {}; } catch (e) { effects = {}; }
  try { patch = row.pending_patch ? JSON.parse(row.pending_patch) : null; } catch (e) { patch = null; }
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
    status: row.status || 'approved',
    pendingPatch: patch,
    patchBy: row.patch_by || null,
    reviewNote: row.review_note || null,
    createdBy: row.created_by || null,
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

// حجم العرض بالألعاب: 1 = الحجم العادي، لين 1.5 (يكبر بدون قص).
var MIN_ZOOM = 1, MAX_ZOOM = 1.5;
function cleanZoom(v) {
  var z = Math.round(num(v) * 100) / 100;
  return z > MIN_ZOOM ? Math.min(MAX_ZOOM, z) : MIN_ZOOM;
}

function cleanLayout(kind, l, W, H) {
  l = l || {};
  var out = { zoom: cleanZoom(l.zoom) };
  // صفحة الرفع تأكدت إن الصورة ثابتة (مو متحركة) — نقدّمها مضغوطة (deliveryImage).
  if (l.still === true) out.still = true;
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
    // اسم تحت كل دائرة (اختياري)
    out.actorName = l.actorName ? cleanBox(l.actorName, W, H) : null;
    out.targetName = l.targetName ? cleanBox(l.targetName, W, H) : null;
    out.textColor = cleanColor(l.textColor, '#ffe8a8');
    out.avatarBg = cleanColor(l.avatarBg, '#111216');
    // طول حركة الصورة وطول الصوت (ملّي ثانية) — البطاقة تظل بالألعاب لين يخلص الأطول.
    out.animMs = cleanMs(l.animMs);
    out.soundMs = cleanMs(l.soundMs);
    out.holdMs = cleanMs(l.holdMs); // مدة يحددها المصمّم (0 = تلقائي)
    return out;
  }
  // win
  out.photo = cleanBox(l.photo, W, H);
  out.name = cleanBox(l.name, W, H);
  if (!out.photo || !out.name) return null;
  out.detail = l.detail ? cleanBox(l.detail, W, H) : null;
  // الأسطر اللي تطلع بالكرت السفلي وترتيبها: مواقعها [0 النقاط، 1 الترتيب، 2 اسم اللعبة].
  out.lines = cleanLines(l.lines);
  out.textColor = cleanColor(l.textColor, '#ffffff');
  out.detailColor = cleanColor(l.detailColor, out.textColor);
  out.avatarBg = cleanColor(l.avatarBg, '#111216');
  return out;
}

var MAX_CARD_MS = 15000;
function cleanMs(v) {
  var n = Math.round(num(v));
  return n > 0 ? Math.min(MAX_CARD_MS, n) : 0;
}

function cleanLines(v) {
  if (!Array.isArray(v)) return [0, 1, 2];
  var out = [];
  v.forEach(function (x) { x = Number(x); if ((x === 0 || x === 1 || x === 2) && out.indexOf(x) === -1) out.push(x); });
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

/**
 * روابط التقديم للألعاب (الملف المرفوع نفسه ما يتغير):
 * - الصورة الثابتة: f_auto,q_auto — Cloudinary يعطي كل جهاز أخف صيغة يدعمها
 *   (AVIF/WebP) بنفس الشفافية. نعرف إنها ثابتة من layout.still. المتحركة
 *   (أو القديمة اللي ما نعرف عنها) تنقدّم مثل ما هي، لأن تحويل المتحركة ثقيل
 *   وله حدود بالحساب — والمتحركة أصلاً ننضغط بصفحة الرفع.
 * - الصوت WAV: ينقدّم MP3 (أصغر بحوالي 8 مرات).
 */
function deliveryImage(d) {
  var L = d.layout || {};
  if (!config.designsOptimizeDelivery || L.still !== true) return d.imageUrl;
  return String(d.imageUrl).replace('/image/upload/', '/image/upload/f_auto,q_auto/');
}
function deliverySound(url) {
  if (!url || !config.designsOptimizeDelivery || !/\/video\/upload\//.test(url)) return url;
  return String(url).replace(/\.wav$/i, '.mp3');
}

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
    // الإطار المرفوع يطلع كامل: الزخارف اللي فوق وتحت البطاقة ما تنقص.
    t.overflowTop = true;
    if (L.zoom > 1) t.zoom = L.zoom;
    // رابط العرض المضغوط (مفتاح الإطار يظل رابط الملف الأصلي).
    var src = deliveryImage(d);
    if (src !== d.imageUrl) t.src = src;
    return t;
  }
  if (d.kind === 'elim') {
    var e = {
      image: deliveryImage(d), width: d.width, height: d.height,
      actorHole: L.actor, targetHole: L.target, holeBleed: Math.max(4, Math.round(Math.min(L.actor.w, L.target.w) * 0.025)),
      textColor: gradient(L.textColor), avatarBg: L.avatarBg
    };
    if (L.text) e.textBox = L.text;
    if (L.actorName) e.actorNameBox = L.actorName;
    if (L.targetName) e.targetNameBox = L.targetName;
    if (d.soundUrl) e.sound = deliverySound(d.soundUrl);
    // المدة: اللي حددها المصمّم، وإلا طول الحركة (والثابتة: طول صوتها).
    // التصاميم القديمة (بدون holdMs) تظل على القاعدة القديمة: الأطول بين الحركة والصوت.
    var snd = d.soundUrl ? (L.soundMs || 0) : 0;
    var dur = L.holdMs > 0 ? L.holdMs : ('holdMs' in L ? (L.animMs || snd) : Math.max(L.animMs || 0, snd));
    if (dur > 0) e.durationMs = Math.min(MAX_CARD_MS, dur);
    if (L.zoom > 1) e.zoom = L.zoom;
    e.up = { glow: E.glow ? rgbStr(E.glow) : null, shine: Boolean(E.shine), butterflies: E.butterflies ? BUTTERFLY_SKIN : null };
    return e;
  }
  var w = {
    image: deliveryImage(d), width: d.width, height: d.height,
    photoHole: L.photo, holeBleed: Math.max(4, Math.round(L.photo.w * 0.02)),
    nameBox: L.name, detailBox: L.detail || null,
    textColor: gradient(L.textColor), detailColor: gradient(L.detailColor),
    fallbackBg: L.avatarBg, fallbackColor: mix(L.textColor, '#ffffff', 0.4)
  };
  if (!L.detail) w.maxLines = 0;
  else if (L.lines && L.lines.join() !== '0,1,2') w.lineOrder = L.lines;
  if (d.soundUrl) w.sound = deliverySound(d.soundUrl);
  if (L.zoom > 1) w.zoom = L.zoom;
  w.up = { glow: E.glow ? rgbStr(E.glow) : null, shine: Boolean(E.shine), butterflies: E.butterflies ? BUTTERFLY_SKIN : null };
  return w;
}

/* ----------------------------------------------------------------------
 * القراءة — للكتالوج والألعاب
 * ---------------------------------------------------------------------- */

// اللي يطلع بالموقع: المنشور بس (بنسخته المنشورة، مو التعديل اللي ينتظر).
function live() { return all().filter(function (d) { return d.status === 'approved'; }); }

function list() { return all().map(function (d) { return Object.assign({ template: toTemplate(d), cardKey: d.kind === 'frame' ? null : cardKey(d) }, d); }); }

function byCardKey(kind, key) {
  var m = /^up-(\d+)$/.exec(String(key || ''));
  if (!m) return null;
  var id = Number(m[1]);
  return live().filter(function (d) { return d.id === id && d.kind === kind; })[0] || null;
}

/** بطاقات مرفوعة بصيغة كتالوج collectibles (key/displayNameAr/imageFilename/limited). */
function catalogEntries(kind) {
  return live().filter(function (d) { return d.kind === kind; }).map(function (d) {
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
  var d = live().filter(function (x) { return x.kind === 'frame' && x.customFrameId === id; })[0];
  return d ? toTemplate(d) : null;
}

/**
 * كل القوالب (مسار عام): الألعاب تحمّلها مرة وحدة عشان تعرض التصميم حتى لو
 * لعبة ما نقلت القالب مع اللاعب. الإطارات بمفتاح رابط الصورة، والبطاقات بالمفتاح.
 */
function publicTemplates() {
  var out = { frames: {}, elim: {}, win: {} };
  live().forEach(function (d) {
    if (d.kind === 'frame') out.frames[d.imageUrl] = toTemplate(d);
    else out[d.kind][cardKey(d)] = toTemplate(d);
  });
  return out;
}

/* ----------------------------------------------------------------------
 * الإدارة — الأدمن، أو صاحب صلاحية 'upload_designs' (المصمّم)
 * ---------------------------------------------------------------------- */

/** المستخدم يقدر يدخل صفحة رفع التصاميم؟ (أدمن أو عنده الصلاحية) */
function canDesign(user) {
  return Boolean(user) && (user.role === 'admin' || Boolean(user.permissions && user.permissions[PERMISSION]));
}

// actor = المستخدم كامل {id, role}، أو رقم (= أدمن، للاستدعاءات القديمة والاختبارات).
function actorOf(user) {
  if (typeof user === 'number' || typeof user === 'string' || user === undefined || user === null) return { id: Number(user) || null, admin: true };
  return { id: user.id || null, admin: user.role === 'admin' };
}

function withTemplate(d) {
  return Object.assign({ template: toTemplate(d), cardKey: d.kind === 'frame' ? null : cardKey(d) }, d);
}

function insertCustomFrame(d) {
  var id = Number(db.prepare('INSERT INTO custom_frames (image_filename, display_name_ar, created_at) VALUES (?, ?, ?)').run(d.imageUrl, d.nameAr, now()).lastInsertRowid);
  db.prepare('UPDATE uploaded_designs SET custom_frame_id = ? WHERE id = ?').run(id, d.id);
  return id;
}

// الإطار المرفوع حصري من البداية (نفس الإطار الحصري اليدوي): ما يطلع
// بالأكواد الجماعية لين الأدمن يرجّعه بنفسه. require متأخر = بدون اعتماد دائري.
function excludeFrame(customFrameId) {
  if (customFrameId) require('../collectibles/collectibles-service').excludeFromChoiceCodes('custom', customFrameId);
}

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

/**
 * رفع تصميم جديد. الأدمن: ينشر على طول. المصمّم: ينحفظ «بانتظار الموافقة».
 * صف custom_frames للإطار ينضاف بس لما ينشر (فالإطار المعلّق ما يطلع بأي قائمة).
 */
function create(input, user) {
  var who = actorOf(user);
  var v = validate(input, null);
  if (v.error) return { success: false, error: v.error };
  var t = now();
  var id = db.transaction(function () {
    var newId = Number(db.prepare(
      'INSERT INTO uploaded_designs (kind, name_ar, image_url, sound_url, width, height, layout, effects, created_by, status, created_at, updated_at) ' +
      'VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
    ).run(v.kind, v.name, v.imageUrl, v.soundUrl, v.W, v.H, JSON.stringify(v.layout), JSON.stringify(v.effects), who.id, who.admin ? 'approved' : 'pending', t, t).lastInsertRowid);
    if (who.admin && v.kind === 'frame') insertCustomFrame({ id: newId, imageUrl: v.imageUrl, nameAr: v.name });
    return newId;
  })();
  invalidate();
  var d = getById(id);
  excludeFrame(d.customFrameId);
  logger.log('Designs: ' + (who.admin ? 'admin ' : 'designer ') + who.id + ' uploaded ' + v.kind + ' design #' + id + (who.admin ? '' : ' (pending)'));
  return { success: true, pending: !who.admin, design: withTemplate(d) };
}

function writeValues(id, v, customFrameId) {
  db.prepare('UPDATE uploaded_designs SET name_ar = ?, image_url = ?, sound_url = ?, width = ?, height = ?, layout = ?, effects = ?, updated_at = ? WHERE id = ?')
    .run(v.name, v.imageUrl, v.soundUrl, v.W, v.H, JSON.stringify(v.layout), JSON.stringify(v.effects), now(), id);
  if (customFrameId) {
    db.prepare('UPDATE custom_frames SET image_filename = ?, display_name_ar = ? WHERE id = ?').run(v.imageUrl, v.name, customFrameId);
  }
}

/**
 * تعديل تصميم.
 * - الأدمن: يتطبّق على طول (ويلغي أي تعديل معلّق للمصمّم على نفس التصميم).
 * - المصمّم على تصميم منشور: ينحفظ كتعديل معلّق، والمنشور يبقى زي ما هو.
 * - المصمّم على تصميم ما انتشر: يتطبّق ويرجع «بانتظار الموافقة».
 */
function update(input, user) {
  var who = actorOf(user);
  input = input || {};
  var existing = getById(input.id);
  if (!existing) return { success: false, error: 'not_found' };
  // المصمّم يكمل على تعديله المعلّق نفسه (مو على النسخة المنشورة).
  var base = (!who.admin && existing.pendingPatch) ? Object.assign({}, existing, patchAsDesign(existing.pendingPatch)) : existing;
  var v = validate(input, base);
  if (v.error) return { success: false, error: v.error };
  var pending = false;
  db.transaction(function () {
    if (who.admin) {
      writeValues(existing.id, v, existing.customFrameId);
      db.prepare('UPDATE uploaded_designs SET pending_patch = NULL, patch_by = NULL WHERE id = ?').run(existing.id);
    } else if (existing.status === 'approved') {
      pending = true;
      db.prepare('UPDATE uploaded_designs SET pending_patch = ?, patch_by = ?, review_note = NULL WHERE id = ?').run(JSON.stringify(v), who.id, existing.id);
    } else {
      pending = true;
      writeValues(existing.id, v, null);
      db.prepare("UPDATE uploaded_designs SET status = 'pending', review_note = NULL WHERE id = ?").run(existing.id);
    }
  })();
  invalidate();
  logger.log('Designs: ' + (who.admin ? 'admin ' : 'designer ') + who.id + ' updated design #' + existing.id + (pending ? ' (pending)' : ''));
  return { success: true, pending: pending, design: withTemplate(getById(existing.id)) };
}

// التعديل المعلّق محفوظ بصيغة validate() — يتحوّل لحقول التصميم.
function patchAsDesign(p) {
  return { nameAr: p.name, imageUrl: p.imageUrl, soundUrl: p.soundUrl, width: p.W, height: p.H, layout: p.layout, effects: p.effects };
}

/**
 * موافقة الأدمن: تنشر تصميم جديد، و/أو تطبّق التعديل المعلّق على المنشور.
 */
function approve(input, user) {
  var who = actorOf(user);
  if (!who.admin) return { success: false, error: 'forbidden' };
  var d = getById(input && input.id);
  if (!d) return { success: false, error: 'not_found' };
  if (d.status === 'approved' && !d.pendingPatch) return { success: false, error: 'nothing_pending' };
  var v = null;
  if (d.pendingPatch) {
    // نعيد التحقق وقت الموافقة (القيم انحفظت متحققة، بس الاحتياط ما يضر).
    v = validate(patchAsDesign(d.pendingPatch), d);
    if (v.error) return { success: false, error: v.error };
  }
  db.transaction(function () {
    if (v) writeValues(d.id, v, d.customFrameId);
    db.prepare("UPDATE uploaded_designs SET status = 'approved', pending_patch = NULL, patch_by = NULL, review_note = NULL WHERE id = ?").run(d.id);
  })();
  invalidate();
  var after = getById(d.id);
  if (after.kind === 'frame' && !after.customFrameId) {
    insertCustomFrame(after);
    invalidate();
    after = getById(d.id);
    excludeFrame(after.customFrameId);
  }
  logger.log('Designs: admin ' + who.id + ' approved design #' + d.id);
  return { success: true, design: withTemplate(after) };
}

/**
 * رفض الأدمن مع ملاحظة اختيارية للمصمّم. التصميم الجديد يصير «مرفوض» (المصمّم
 * يعدّله ويرجع يرسله)، والتعديل المعلّق ينشال والمنشور يبقى زي ما هو.
 */
function reject(input, user) {
  var who = actorOf(user);
  if (!who.admin) return { success: false, error: 'forbidden' };
  var d = getById(input && input.id);
  if (!d) return { success: false, error: 'not_found' };
  var note = String((input && input.note) || '').replace(/[\u0000-\u001f<>]/g, ' ').trim().slice(0, 300) || null;
  if (d.pendingPatch) {
    db.prepare('UPDATE uploaded_designs SET pending_patch = NULL, patch_by = NULL, review_note = ? WHERE id = ?').run(note, d.id);
  } else if (d.status === 'pending') {
    db.prepare("UPDATE uploaded_designs SET status = 'rejected', review_note = ? WHERE id = ?").run(note, d.id);
  } else {
    return { success: false, error: 'nothing_pending' };
  }
  invalidate();
  logger.log('Designs: admin ' + who.id + ' rejected design #' + d.id);
  return { success: true, design: withTemplate(getById(d.id)) };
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
function remove(input, user) {
  var who = actorOf(user);
  var d = getById(input && input.id);
  if (!d) return { success: false, error: 'not_found' };
  // المصمّم يحذف بس اللي ما انتشر.
  if (!who.admin && d.status === 'approved') return { success: false, error: 'forbidden' };
  var u = usage(d);
  if (u.owners || u.codes || u.bundles) return { success: false, error: 'design_in_use', usage: u };
  db.transaction(function () {
    db.prepare('DELETE FROM uploaded_designs WHERE id = ?').run(d.id);
    if (d.customFrameId) db.prepare('DELETE FROM custom_frames WHERE id = ?').run(d.customFrameId);
  })();
  invalidate();
  logger.log('Designs: ' + (who.admin ? 'admin ' : 'designer ') + who.id + ' deleted design #' + d.id);
  return { success: true };
}

function usernames(ids) {
  var out = {};
  ids.filter(Boolean).forEach(function (id) {
    if (out[id] !== undefined) return;
    var u = db.prepare('SELECT username, display_name FROM users WHERE id = ?').get(id);
    out[id] = u ? (u.display_name || u.username) : null;
  });
  return out;
}

function adminList(user) {
  var who = actorOf(user);
  var rows = list();
  var names = usernames(rows.map(function (d) { return d.createdBy; }).concat(rows.map(function (d) { return d.patchBy; })));
  return {
    success: true,
    isAdmin: who.admin,
    designs: rows.map(function (d) {
      d.usage = usage(d);
      d.mine = Boolean(who.id) && d.createdBy === who.id;
      d.createdByName = d.createdBy ? names[d.createdBy] : null;
      d.patchByName = d.patchBy ? names[d.patchBy] : null;
      // التعديل المعلّق بصيغة التصميم (عشان المعاينة والتعديل بالصفحة).
      d.pending = d.pendingPatch ? withTemplate(Object.assign({}, d, patchAsDesign(d.pendingPatch))) : null;
      delete d.pendingPatch;
      return d;
    }),
    uploadsConfigured: Boolean(config.cloudinaryCloudName && config.cloudinaryApiKey && config.cloudinaryApiSecret)
  };
}

/* ----------------------------------------------------------------------
 * أكواد الاسترداد — الأدمن لأي تصميم منشور، والمصمّم لتصاميمه هو بس.
 * نفس جداول أكواد الإطارات/البطاقات وخانة الاسترداد بالبروفايل.
 * ---------------------------------------------------------------------- */

function codeTarget(input, user) {
  var who = actorOf(user);
  var d = getById(input && input.id);
  if (!d) return { error: 'not_found' };
  if (!who.admin && d.createdBy !== who.id) return { error: 'forbidden' };
  if (d.status !== 'approved') return { error: 'not_approved' };
  return { d: d, who: who };
}

function generateCodes(input, user) {
  var t = codeTarget(input, user);
  if (t.error) return { success: false, error: t.error };
  var c = require('../collectibles/collectibles-service');
  var note = String((input && input.note) || '').slice(0, 120);
  if (!t.who.admin) note = ('مصمّم #' + t.who.id + (note ? ' — ' + note : '')).slice(0, 200);
  var r = t.d.kind === 'frame'
    ? c.generateFrameCodes('custom', String(t.d.customFrameId), input.count, note)
    : c.generateCardCodes(t.d.kind, cardKey(t.d), input.count, note);
  if (r.success) logger.log('Designs: ' + (t.who.admin ? 'admin ' : 'designer ') + t.who.id + ' generated ' + r.codes.length + ' codes for design #' + t.d.id);
  return r;
}

/** أكواد تصميم واحد (الأحدث أولاً) مع حالة الاسترداد. */
function listCodes(input, user) {
  var t = codeTarget(input, user);
  if (t.error) return { success: false, error: t.error };
  var rows = t.d.kind === 'frame'
    ? db.prepare("SELECT code, note, created_at, redeemed_at, burned_at FROM frame_codes WHERE frame_type = 'custom' AND frame_ref = ? ORDER BY created_at DESC, code ASC LIMIT 1000").all(String(t.d.customFrameId))
    : db.prepare('SELECT code, note, created_at, redeemed_at, burned_at FROM card_codes WHERE card_kind = ? AND card_key = ? ORDER BY created_at DESC, code ASC LIMIT 1000').all(t.d.kind, cardKey(t.d));
  var bid = singleBundleId(t.d);
  return {
    success: true,
    codes: rows.map(function (r) { return { code: r.code, note: r.note, createdAt: r.created_at, redeemedAt: r.redeemed_at || null, burnedAt: r.burned_at || null }; }),
    // الأكواد المشتركة (كود واحد لعدد) — من باكج التصميم الواحد.
    shared: bid ? bundleCodes(bid) : []
  };
}

/* ----------------------------------------------------------------------
 * كود واحد لعدد من الناس، والباكجات (أكثر من تصميم بكود واحد) — من نفس الصفحة.
 * الاثنين على نظام الباكجات الموجود (bundles + bundle_codes بـcollectibles-service):
 * - كود التصميم الواحد المشترك = باكج فيه عنصر واحد ينسوى مرة وحدة لكل تصميم.
 * - الباكج: الأدمن من أي تصاميم منشورة، والمصمّم من تصاميمه هو بس (bundles.created_by).
 * ---------------------------------------------------------------------- */

var MAX_SHARED_USES = 100000;

// عنصر الباكج بنفس صيغة normalizeBundleItem (نفس ترتيب المفاتيح، يعتمد عليه usage()).
function designItem(d) {
  return d.kind === 'frame'
    ? { kind: 'frame', frameType: 'custom', frameRef: String(d.customFrameId) }
    : { kind: d.kind, cardKey: cardKey(d) };
}

function bundleRow(id) {
  var row = db.prepare('SELECT * FROM bundles WHERE id = ?').get(Number(id));
  if (!row) return null;
  var items = [];
  try { items = JSON.parse(row.items) || []; } catch (e) { items = []; }
  return { id: row.id, name: row.name, items: items, createdBy: row.created_by || null, createdAt: row.created_at };
}

function insertBundle(name, items, whoId) {
  var info = db.prepare('INSERT INTO bundles (name, items, created_at, created_by) VALUES (?, ?, ?, ?)')
    .run(String(name).slice(0, 100), JSON.stringify(items), now(), whoId || null);
  return Number(info.lastInsertRowid);
}

// uses = 1: كود لشخص واحد، 2+: كود واحد يستخدمه هالعدد (كل حساب مرة وحدة).
function bundleCode(bundleId, uses, note) {
  uses = Math.floor(Number(uses));
  if (!(uses >= 1 && uses <= MAX_SHARED_USES)) return { success: false, error: 'invalid_uses' };
  var c = require('../collectibles/collectibles-service');
  if (uses === 1) {
    var r = c.generateBundleCodes(bundleId, 1, note);
    return r.success ? { success: true, code: r.codes[0], maxUses: 1 } : r;
  }
  var s = c.createSharedBundleCode(bundleId, uses, note);
  return s.success ? { success: true, code: s.code, maxUses: uses } : s;
}

function codeNote(who, note) {
  note = String(note || '').slice(0, 120);
  return who.admin ? note : ('مصمّم #' + who.id + (note ? ' — ' + note : '')).slice(0, 200);
}

function bundleCodes(bundleId) {
  return db.prepare('SELECT code, note, created_at, redeemed_at, burned_at, max_uses, uses FROM bundle_codes WHERE bundle_id = ? ORDER BY created_at DESC, code ASC LIMIT 500')
    .all(Number(bundleId)).map(function (r) {
      return { code: r.code, note: r.note, createdAt: r.created_at, redeemedAt: r.redeemed_at || null, burnedAt: r.burned_at || null,
        maxUses: r.max_uses || 1, uses: r.max_uses > 1 ? r.uses : (r.redeemed_at ? 1 : 0) };
    });
}

// باكج التصميم الواحد (للكود المشترك) — أو null لو لسا ما انسوى.
function singleBundleId(d) {
  var row = db.prepare('SELECT id FROM bundles WHERE items = ? ORDER BY id ASC LIMIT 1').get(JSON.stringify([designItem(d)]));
  return row ? row.id : null;
}

/** كود واحد لتصميم واحد يستخدمه input.uses شخص. */
function sharedCode(input, user) {
  var t = codeTarget(input, user);
  if (t.error) return { success: false, error: t.error };
  var bid = singleBundleId(t.d) || insertBundle('تصميم: ' + t.d.nameAr, [designItem(t.d)], t.who.id);
  var r = bundleCode(bid, input && input.uses, codeNote(t.who, input && input.note));
  if (r.success) logger.log('Designs: ' + (t.who.admin ? 'admin ' : 'designer ') + t.who.id + ' made a ' + r.maxUses + '-use code for design #' + t.d.id);
  return r;
}

function packageView(b) {
  var byKey = {};
  all().forEach(function (d) {
    var it = designItem(d);
    byKey[it.kind === 'frame' ? 'frame:' + it.frameRef : it.kind + ':' + it.cardKey] = d;
  });
  return {
    id: b.id, name: b.name, createdAt: b.createdAt, createdBy: b.createdBy,
    items: b.items.map(function (it) {
      var d = byKey[it.kind === 'frame' ? 'frame:' + it.frameRef : it.kind + ':' + it.cardKey];
      return { kind: it.kind, designId: d ? d.id : null, name: d ? d.nameAr : (it.cardKey || it.frameRef), imageUrl: d ? d.imageUrl : null };
    }),
    codes: bundleCodes(b.id)
  };
}

/** الباكجات اللي انسوت من صفحة التصاميم (المصمّم: حقته بس). باكج التصميم الواحد ما يطلع هنا. */
function listPackages(user) {
  var who = actorOf(user);
  var rows = who.admin
    ? db.prepare('SELECT id FROM bundles WHERE created_by IS NOT NULL ORDER BY created_at DESC, id DESC').all()
    : db.prepare('SELECT id FROM bundles WHERE created_by = ? ORDER BY created_at DESC, id DESC').all(who.id);
  var out = rows.map(function (r) { return bundleRow(r.id); }).filter(function (b) { return b && b.items.length > 1; }).map(packageView);
  var names = usernames(out.map(function (p) { return p.createdBy; }));
  out.forEach(function (p) { p.createdByName = names[p.createdBy] || null; p.mine = p.createdBy === who.id; });
  return { success: true, packages: out };
}

/** باكج جديد من تصميمين منشورين أو أكثر (input.ids)، باسم input.name. */
function createPackage(input, user) {
  var who = actorOf(user);
  var name = cleanName(input && input.name);
  if (!name) return { success: false, error: 'missing_name' };
  var ids = Array.isArray(input && input.ids) ? input.ids : [];
  var seen = {}, items = [];
  for (var i = 0; i < ids.length; i++) {
    var d = getById(ids[i]);
    if (!d) return { success: false, error: 'not_found' };
    if (d.status !== 'approved') return { success: false, error: 'not_approved' };
    if (!who.admin && d.createdBy !== who.id) return { success: false, error: 'forbidden' };
    if (seen[d.id]) continue;
    seen[d.id] = true;
    items.push(designItem(d));
  }
  if (items.length < 2) return { success: false, error: 'too_few_items' };
  var id = insertBundle(name, items, who.id);
  logger.log('Designs: ' + (who.admin ? 'admin ' : 'designer ') + who.id + ' created package bundle #' + id + ' (' + items.length + ' designs)');
  return { success: true, package: packageView(bundleRow(id)) };
}

/**
 * أكواد لأشخاص يعطيهم صاحب التصميم الخاص (custom-designs/): كود لشخص واحد، وفيه كل القطع.
 * باكج بدون created_by، فما يطلع مع باكجات المصممين.
 */
function giftCodes(ids, count, name) {
  var items = ids.map(getById);
  if (!items.length || items.some(function (d) { return !d || d.status !== 'approved'; })) return { success: false, error: 'not_approved' };
  var c = require('../collectibles/collectibles-service'), bundleId = insertBundle(name, items.map(designItem), null), codes = [];
  while (codes.length < count) { // الدفعة الوحدة لها حد بالخدمة
    var r = c.generateBundleCodes(bundleId, Math.min(500, count - codes.length), name);
    if (!r.success) return r;
    codes = codes.concat(r.codes);
  }
  return { success: true, codes: codes };
}

/** كود لباكج انسوى من الصفحة: input.uses = 1 لشخص، أو أكثر لكود واحد مشترك. */
function packageCode(input, user) {
  var who = actorOf(user);
  var b = bundleRow(input && input.bundleId);
  if (!b || !b.createdBy || b.items.length < 2) return { success: false, error: 'not_found' };
  if (!who.admin && b.createdBy !== who.id) return { success: false, error: 'forbidden' };
  var r = bundleCode(b.id, input.uses, codeNote(who, input.note));
  if (r.success) logger.log('Designs: ' + (who.admin ? 'admin ' : 'designer ') + who.id + ' made a ' + r.maxUses + '-use code for package #' + b.id);
  return r;
}

module.exports = {
  KINDS: KINDS,
  PERMISSION: PERMISSION,
  sharedCode: sharedCode,
  listPackages: listPackages,
  createPackage: createPackage,
  packageCode: packageCode,
  canDesign: canDesign,
  catalogEntries: catalogEntries,
  giftCodes: giftCodes,
  // تصميم واحد مع قالبه ومفتاحه (طلبات التصميم الخاص — custom-designs/)
  getById: function (id) { var d = getById(id); return d ? Object.assign({}, d, { template: toTemplate(d), cardKey: d.kind === 'frame' ? null : cardKey(d) }) : null; },
  cardTemplate: cardTemplate,
  frameTemplateByCustomId: frameTemplateByCustomId,
  publicTemplates: publicTemplates,
  uploadSignature: uploadSignature,
  adminList: adminList,
  create: create,
  update: update,
  remove: remove,
  approve: approve,
  reject: reject,
  generateCodes: generateCodes,
  listCodes: listCodes,
  // للاختبارات
  _toTemplate: toTemplate,
  _invalidate: invalidate
};
