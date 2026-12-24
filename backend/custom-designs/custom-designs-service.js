/**
 * التصاميم الخاصة: العميل يختار عنصر أو أكثر (إطار، بطاقة إقصاء، بطاقة فوز) بمرفقات لكل
 * عنصر، وكم شخص غيره بيعطيه التصميم، يدفع مجموع أسعارها، والأدمن
 * يصمم ويرسل معاينة، والعميل يعتمد فينضاف التصميم لحسابه.
 *
 * المراحل: unpaid → new → working → review → delivered، و«أبي تعديل» يرجّع review
 * إلى working. الإلغاء قبل بدء التصميم: cancel_requested ثم الأدمن يرجّع المبلغ من
 * لوحة زيرو ويأكد (cancelled). الدفع عبر المتجر بمفتاح 'design:<رقم الطلب>'
 * (store-service.js)، والتصميم نفسه يترفع من admin-designs.html.
 *
 * التنبيهات: telegram.js للأدمن (الطلب الجديد يتكرر كل ساعة لين «استلمت»)، وإيميل للعميل.
 */
'use strict';

var crypto = require('crypto');
var db = require('../db/database');
var config = require('../config');
var logger = require('../utils/logger');
var emailService = require('../email/email-service');
var designs = require('../designs/designs-service');
var collectibles = require('../collectibles/collectibles-service');
var telegram = require('./telegram');

var KINDS = {
    frame: 'إطار', elim: 'بطاقة إقصاء', win: 'بطاقة فوز'
};
var PEOPLE = [1, 3, 5, 10]; // كم شخص غير صاحب الطلب
// نفس أسعار نموذج سلة. عنصر أو عدد بدون سعر ما ينعرض للعميل.
var DEFAULTS = { prices: { frame: 14.95, elim: 10, win: 10 }, people: { 1: 5.95, 3: 12.95, 5: 18.95, 10: 30.95 }, days: 3, revisions: 2 };
var OPEN = ['new', 'working', 'review', 'cancel_requested'];
var HOUR = 3600 * 1000, DAY = 24 * HOUR;
var MAX_FILES = 4, MAX_DRAFTS = 5, MAX_MSGS_PER_HOUR = 30, MAX_SIGNATURES_PER_HOUR = 60;
var FILES = {
    image: { ext: ['png', 'jpg', 'jpeg', 'webp', 'gif'], max: 10 * 1024 * 1024, res: 'image' },
    audio: { ext: ['mp3', 'wav', 'ogg', 'm4a', 'webm'], max: 8 * 1024 * 1024, res: 'video' }
};

db.exec(
    'CREATE TABLE IF NOT EXISTS custom_designs (' +
    ' id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL, items TEXT NOT NULL,' + // [{kind, files}]
    " people INTEGER NOT NULL DEFAULT 0, tiktok TEXT NOT NULL DEFAULT ''," +
    " status TEXT NOT NULL DEFAULT 'unpaid', name_text TEXT NOT NULL DEFAULT '', colors TEXT NOT NULL DEFAULT ''," +
    " idea TEXT NOT NULL, order_id INTEGER, paid REAL, revisions INTEGER NOT NULL DEFAULT 0," +
    ' revisions_max INTEGER, design_ids TEXT, created_at INTEGER NOT NULL, paid_at INTEGER, due_at INTEGER, acked_at INTEGER,' +
    ' alerted_at INTEGER, due_alert TEXT, delivered_at INTEGER, user_unread INTEGER NOT NULL DEFAULT 0, admin_unread INTEGER NOT NULL DEFAULT 0);' +
    'CREATE INDEX IF NOT EXISTS idx_custom_designs_user ON custom_designs (user_id);' +
    'CREATE INDEX IF NOT EXISTS idx_custom_designs_status ON custom_designs (status);' +
    'CREATE TABLE IF NOT EXISTS custom_design_messages (' +
    ' id INTEGER PRIMARY KEY AUTOINCREMENT, request_id INTEGER NOT NULL, author TEXT NOT NULL, body TEXT NOT NULL,' +
    " files TEXT NOT NULL DEFAULT '[]', created_at INTEGER NOT NULL);" +
    'CREATE INDEX IF NOT EXISTS idx_custom_design_messages ON custom_design_messages (request_id);' +
    // الأشخاص اللي عطاهم صاحب الطلب التصميم
    'CREATE TABLE IF NOT EXISTS custom_design_gifts (request_id INTEGER NOT NULL, user_id INTEGER NOT NULL, created_at INTEGER NOT NULL, PRIMARY KEY (request_id, user_id))'
);

function now() { return Date.now(); }
function fail(error) { return { success: false, error: error }; }
function parse(s, d) { try { return JSON.parse(s) || d; } catch (e) { return d; } }
function row(id) { id = Number(id); return Number.isInteger(id) ? db.prepare('SELECT * FROM custom_designs WHERE id = ?').get(id) : undefined; }
function mine(user, id) { var r = row(id); return r && r.user_id === user.id ? r : null; }
function clean(v, max) {
    return String(v == null ? '' : v).replace(/\r\n?/g, '\n').replace(/[\u0000-\u0009\u000b-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g, ' ').trim().slice(0, max);
}
/** يغيّر المرحلة لو الطلب للحين بوحدة من from (ضغطتين بنفس اللحظة = وحدة تمشي). */
function move(id, from, to) {
    return db.prepare('UPDATE custom_designs SET status = ? WHERE id = ? AND status IN (' + from.map(function () { return '?'; }).join() + ')').run(to, id, ...from).changes === 1;
}

function kindsOf(r) { return parse(r.items, []).map(function (i) { return i.kind; }); }
function titleOf(r) { return kindsOf(r).map(function (k) { return KINDS[k]; }).join(' + ') + (r.people ? ' لك و' + peopleName(r.people) : ''); }
function peopleName(n) { return n === 1 ? 'شخص واحد' : n + ' أشخاص'; }
/** سعر الطلب = مجموع العناصر + سعر عدد الأشخاص. null = فيه شي ما عاد له سعر. */
function priceOf(r) {
    var s = settings(), parts = kindsOf(r).map(function (k) { return s.prices[k]; }).concat(r.people ? s.people[r.people] : []);
    if (!parts.length || parts.some(function (p) { return !p; })) return null;
    return Math.round(parts.reduce(function (a, p) { return a + p; }, 0) * 100) / 100;
}

/* ---------- الإعدادات ---------- */

function settings() {
    var r = db.prepare("SELECT value FROM app_settings WHERE key = 'custom_designs'").get();
    var s = r ? parse(r.value, {}) : {};
    return { prices: Object.assign({}, DEFAULTS.prices, s.prices), people: Object.assign({}, DEFAULTS.people, s.people), days: s.days || DEFAULTS.days, revisions: s.revisions == null ? DEFAULTS.revisions : s.revisions };
}

function saveSettings(b) {
    var out = { prices: {}, people: {}, days: Number(b.days), revisions: Number(b.revisions) }, bad = false;
    function price(group, k) {
        var v = b[group] && b[group][k];
        if (v === null || v === undefined || v === '') { out[group][k] = null; return; }
        v = Math.round(Number(v) * 100) / 100;
        if (!(v >= 1 && v <= 10000)) bad = true;
        out[group][k] = v;
    }
    Object.keys(KINDS).forEach(function (k) { price('prices', k); });
    PEOPLE.forEach(function (n) { price('people', n); });
    if (bad) return fail('invalid_price');
    if (!(Number.isInteger(out.days) && out.days >= 1 && out.days <= 30)) return fail('invalid_days');
    if (!(Number.isInteger(out.revisions) && out.revisions >= 0 && out.revisions <= 10)) return fail('invalid_revisions');
    db.prepare("INSERT INTO app_settings (key, value) VALUES ('custom_designs', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").run(JSON.stringify(out));
    return { success: true, settings: settings() };
}

/* ---------- المرفقات (المتصفح يرفع مباشرة لـCloudinary، ونحفظ الرابط بس) ---------- */

function uploadsReady() { return Boolean(config.cloudinaryCloudName && config.cloudinaryApiKey && config.cloudinaryApiSecret); }

var hits = new Map();
function allowSignature(userId) {
    var t = now(), list = (hits.get(userId) || []).filter(function (x) { return t - x < HOUR; });
    if (list.length >= MAX_SIGNATURES_PER_HOUR) return false;
    hits.set(userId, list.concat(t));
    if (hits.size > 5000) hits.clear();
    return true;
}
function extOf(name) { return String(name || '').split('.').pop().toLowerCase(); }

function uploadSignature(user, b) {
    if (!uploadsReady()) return fail('uploads_not_configured');
    var t = FILES[b.type];
    if (!t || t.ext.indexOf(extOf(b.fileName)) === -1) return fail('file_type_not_allowed');
    var size = Number(b.fileSize);
    if (!(size > 0)) return fail('invalid_file_size');
    if (size > t.max) return fail('file_too_large');
    if (!allowSignature(user.id)) return fail('rate_limited');
    var params = { allowed_formats: t.ext.join(','), public_id: 'agp-custom/u' + user.id + '/' + crypto.randomBytes(12).toString('hex'), timestamp: Math.floor(now() / 1000) };
    var str = Object.keys(params).sort().map(function (k) { return k + '=' + params[k]; }).join('&');
    return {
        success: true, apiKey: config.cloudinaryApiKey, params: params,
        uploadUrl: 'https://api.cloudinary.com/v1_1/' + encodeURIComponent(config.cloudinaryCloudName) + '/' + t.res + '/upload',
        signature: crypto.createHash('sha1').update(str + config.cloudinaryApiSecret).digest('hex')
    };
}

/** @returns {Array|null} المرفقات بعد التحقق إنها من مجلد نفس المستخدم، أو null لو فيها رابط غريب */
function cleanFiles(userId, list, imagesOnly) {
    if (list == null) return [];
    if (!Array.isArray(list) || list.length > MAX_FILES) return null;
    var base = 'https://res.cloudinary.com/' + config.cloudinaryCloudName + '/', ok = true;
    var out = list.map(function (f) {
        var url = String((f && f.url) || '');
        var m = url.indexOf(base) === 0 && /^(image|video)\/upload\/v\d{1,12}\/agp-custom\/u(\d+)\/[a-f0-9]{24}\.([a-z0-9]{3,4})$/.exec(url.slice(base.length));
        var type = m && (m[1] === 'image' ? 'image' : 'audio');
        if (!config.cloudinaryCloudName || !m || Number(m[2]) !== userId || FILES[type].ext.indexOf(m[3]) === -1 || (imagesOnly && type !== 'image')) { ok = false; return null; }
        return { url: url, type: type, name: clean(f.name, 80) || 'ملف' };
    });
    return ok ? out : null;
}

/* ---------- العرض ---------- */

function previewOf(r) {
    return parse(r.design_ids, []).map(function (id) { return designs.getById(id); }).filter(function (d) { return d && d.status === 'approved'; }).map(function (d) {
        return { id: d.id, kind: d.kind, name: d.nameAr, ref: d.kind === 'frame' ? d.imageUrl : d.cardKey, tpl: d.template };
    });
}

function view(r, full) {
    var o = {
        id: r.id, title: titleOf(r), items: parse(r.items, []), people: r.people, tiktok: r.tiktok, status: r.status, name: r.name_text, colors: r.colors, idea: r.idea,
        orderId: r.order_id, paid: r.paid, price: priceOf(r), revisions: r.revisions, revisionsMax: r.revisions_max == null ? settings().revisions : r.revisions_max,
        createdAt: r.created_at, paidAt: r.paid_at, dueAt: r.due_at, deliveredAt: r.delivered_at, unread: r.user_unread
    };
    if (full) {
        o.preview = r.status === 'review' || r.status === 'delivered' ? previewOf(r) : [];
        o.messages = db.prepare('SELECT author, body, files, created_at AS at FROM custom_design_messages WHERE request_id = ? ORDER BY id').all(r.id)
            .map(function (m) { m.files = parse(m.files, []); return m; });
        o.gifts = db.prepare('SELECT u.username, u.custom_id AS customId FROM custom_design_gifts g JOIN users u ON u.id = g.user_id WHERE g.request_id = ? ORDER BY g.created_at').all(r.id);
    }
    return o;
}

function overview(user) {
    var s = settings();
    return {
        success: true, days: s.days, revisions: s.revisions, uploads: uploadsReady(),
        kinds: Object.keys(KINDS).filter(function (k) { return s.prices[k]; }).map(function (k) { return { key: k, name: KINDS[k], price: s.prices[k] }; }),
        people: PEOPLE.filter(function (n) { return s.people[n]; }).map(function (n) { return { n: n, name: peopleName(n), price: s.people[n] }; }),
        requests: user ? db.prepare('SELECT * FROM custom_designs WHERE user_id = ? ORDER BY id DESC LIMIT 100').all(user.id).map(function (r) { return view(r); }) : []
    };
}

function getMine(user, id) {
    var r = mine(user, id);
    if (!r) return fail('not_found');
    if (r.user_unread) db.prepare('UPDATE custom_designs SET user_unread = 0 WHERE id = ?').run(r.id);
    return { success: true, request: view(r, true) };
}

/* ---------- العميل ---------- */

/** طلب جديد، أو تعديل طلب ما اندفع. */
function save(user, b) {
    var list = Array.isArray(b.items) ? b.items.slice(0, 10) : [], idea = clean(b.idea, 3000), tiktok = clean(b.tiktok, 60).replace(/^@/, '');
    // الترتيب ثابت (إطار، إقصاء، فوز) والمكرر ينشال
    var items = Object.keys(KINDS).map(function (k) { return list.filter(function (i) { return i && i.kind === k; })[0]; }).filter(Boolean)
        .map(function (i) { return { kind: i.kind, files: cleanFiles(user.id, i.files, i.kind === 'frame') }; });
    var draft = { items: JSON.stringify(items), people: Number(b.people) || 0 };
    if (!items.length) return fail('no_items');
    if (draft.people && PEOPLE.indexOf(draft.people) === -1 || !priceOf(draft)) return fail('kind_unavailable');
    if (!/^[\w.]{2,24}$/.test(tiktok)) return fail('invalid_tiktok');
    if (idea.length < 10) return fail('idea_too_short');
    if (items.some(function (i) { return !i.files; })) return fail('invalid_files');
    var v = [draft.items, draft.people, tiktok, clean(b.name, 60).replace(/\n/g, ' '), clean(b.colors, 120).replace(/\n/g, ' '), idea];
    if (b.id) {
        var old = mine(user, b.id);
        if (!old || old.status !== 'unpaid') return fail('not_found');
        // رابط الدفع المفتوح بالسعر القديم: ما نخلي العناصر ولا العدد يتغيرون تحته
        if ((kindsOf(old).join() !== kindsOf(draft).join() || old.people !== draft.people) && payOpen(old, 0)) return fail('payment_open_edit');
        var done = db.prepare("UPDATE custom_designs SET items = ?, people = ?, tiktok = ?, name_text = ?, colors = ?, idea = ? WHERE id = ? AND user_id = ? AND status = 'unpaid'").run(...v, Number(b.id), user.id).changes;
        return done ? { success: true, id: Number(b.id) } : fail('not_found');
    }
    if (db.prepare("SELECT COUNT(*) AS n FROM custom_designs WHERE user_id = ? AND status = 'unpaid'").get(user.id).n >= MAX_DRAFTS) return fail('too_many_drafts');
    return { success: true, id: Number(db.prepare('INSERT INTO custom_designs (items, people, tiktok, name_text, colors, idea, user_id, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)').run(...v, user.id, now()).lastInsertRowid) };
}

function payOpen(r, since) {
    return Boolean(db.prepare("SELECT 1 FROM store_orders WHERE user_id = ? AND status = 'pending' AND created_at > ? AND items LIKE ?").get(r.user_id, since, '%"design:' + r.id + '"%'));
}

function removeDraft(user, id) {
    var r = mine(user, id);
    if (!r || r.status !== 'unpaid') return fail('not_found');
    // له رابط دفع مفتوح: حذفه ممكن يضيّع مبلغ اندفع
    if (payOpen(r, now() - DAY)) return fail('payment_open');
    db.prepare('DELETE FROM custom_designs WHERE id = ?').run(r.id);
    return { success: true };
}

function addMessage(r, author, body, files) {
    db.prepare('INSERT INTO custom_design_messages (request_id, author, body, files, created_at) VALUES (?, ?, ?, ?, ?)').run(r.id, author, body, JSON.stringify(files || []), now());
    if (author !== 'system') db.prepare('UPDATE custom_designs SET ' + (author === 'user' ? 'admin' : 'user') + '_unread = ' + (author === 'user' ? 'admin' : 'user') + '_unread + 1 WHERE id = ?').run(r.id);
}

function message(user, b) {
    var r = mine(user, b.id), body = clean(b.body, 2000), files = cleanFiles(user.id, b.files);
    if (!r) return fail('not_found');
    if (OPEN.indexOf(r.status) === -1) return fail('closed');
    if (!files) return fail('invalid_files');
    if (!body && !files.length) return fail('empty_message');
    if (tooMany(user.id)) return fail('rate_limited');
    addMessage(r, 'user', body, files);
    alertAdmin('رسالة جديدة من العميل', r);
    return getMine(user, r.id);
}
function tooMany(userId) {
    return db.prepare("SELECT COUNT(*) AS n FROM custom_design_messages m JOIN custom_designs r ON r.id = m.request_id WHERE r.user_id = ? AND m.author = 'user' AND m.created_at > ?").get(userId, now() - HOUR).n >= MAX_MSGS_PER_HOUR;
}

function grantPieces(userId, list) {
    list.forEach(function (p) {
        var g = p.kind === 'frame' ? collectibles.grantFrame(userId, 'custom', String(designs.getById(p.id).customFrameId), { grantedBy: 'custom_design' })
            : p.kind === 'elim' ? collectibles.grantElimCard(userId, p.ref, 'custom_design') : collectibles.grantWinCard(userId, p.ref, 'custom_design');
        if (!g.success && g.error !== 'already_owned') throw new Error('grant ' + p.kind + ' failed: ' + g.error);
    });
}

/**
 * صاحب الطلب يعطي التصميم لشخص برقم آيديه (بعد الاعتماد، وبالعدد اللي دفعه).
 * بدون confirm يرجّع اسم الحساب بس عشان يتأكد قبل ما يعطيه.
 */
function gift(user, b) {
    var r = mine(user, b.id), id = clean(b.customId, 20);
    if (!r) return fail('not_found');
    if (r.status !== 'delivered') return fail('wrong_status');
    var to = /^\d+$/.test(id) && db.prepare('SELECT id, username FROM users WHERE custom_id = ?').get(id);
    if (!to) return fail('user_not_found');
    if (to.id === user.id) return fail('gift_self');
    if (db.prepare('SELECT 1 FROM custom_design_gifts WHERE request_id = ? AND user_id = ?').get(r.id, to.id)) return fail('gift_twice');
    if (db.prepare('SELECT COUNT(*) AS n FROM custom_design_gifts WHERE request_id = ?').get(r.id).n >= r.people) return fail('no_gifts_left');
    if (b.confirm !== true) return { success: true, name: to.username };
    var list = previewOf(r);
    if (list.length !== kindsOf(r).length) return fail('delivery_failed');
    db.transaction(function () {
        db.prepare('INSERT INTO custom_design_gifts (request_id, user_id, created_at) VALUES (?, ?, ?)').run(r.id, to.id, now());
        grantPieces(to.id, list);
    })();
    return getMine(user, r.id);
}

/** العميل اعتمد: كل قطع التصميم تنضاف لحسابه دفعة وحدة. */
var grantAll = db.transaction(function (r) {
    if (!move(r.id, ['review'], 'delivered')) return false;
    var need = kindsOf(r).length, list = previewOf(r);
    if (list.length !== need) throw new Error('design missing for request ' + r.id);
    grantPieces(r.user_id, list);
    db.prepare('UPDATE custom_designs SET delivered_at = ? WHERE id = ?').run(now(), r.id);
    addMessage(r, 'system', 'اعتمد العميل التصميم وانضاف لحسابه.');
    return true;
});

function approve(user, id) {
    var r = mine(user, id);
    if (!r) return fail('not_found');
    try { if (!grantAll(r)) return fail('wrong_status'); } catch (err) {
        logger.error('Custom designs: delivery failed for #' + r.id + ':', err.message);
        alertAdmin('العميل اعتمد التصميم وتعذّر تسليمه، أرسل المعاينة مرة ثانية', r);
        return fail('delivery_failed');
    }
    alertAdmin('العميل اعتمد التصميم وانضاف لحسابه ✅', r);
    emailUser(r, 'تصميمك صار بحسابك', 'انضاف لمقتنياتك، وتقدر تفعّله من صفحة ملفك.');
    return getMine(user, r.id);
}

function revise(user, b) {
    var r = mine(user, b.id), body = clean(b.body, 2000), files = cleanFiles(user.id, b.files);
    if (!r) return fail('not_found');
    if (body.length < 5) return fail('note_too_short');
    if (!files) return fail('invalid_files');
    if (r.revisions >= r.revisions_max) return fail('no_revisions_left');
    if (!move(r.id, ['review'], 'working')) return fail('wrong_status');
    db.prepare('UPDATE custom_designs SET revisions = revisions + 1, due_at = ?, due_alert = NULL WHERE id = ?').run(now() + settings().days * DAY, r.id);
    addMessage(r, 'user', body, files);
    alertAdmin('العميل يبي تعديل على التصميم', row(r.id));
    return getMine(user, r.id);
}

function requestCancel(user, id) {
    var r = mine(user, id);
    if (!r) return fail('not_found');
    if (!move(r.id, ['new'], 'cancel_requested')) return fail('already_started');
    addMessage(r, 'system', 'طلب العميل إلغاء الطلب واسترجاع المبلغ.');
    alertAdmin('العميل طلب إلغاء الطلب. رجّع المبلغ من لوحة زيرو ثم أكّد الإلغاء', r);
    return getMine(user, r.id);
}

/* ---------- الدفع (يناديها store-service.js) ---------- */

/** صف منتج مؤقت للسلة من المفتاح 'design:<id>'. السعر الحالي من الإعدادات. */
function storeRow(id) {
    var r = row(id), price = r && priceOf(r);
    if (!r || !price) return null;
    return { id: 'design:' + r.id, name: 'تصميم خاص: ' + titleOf(r) + ' (طلب ' + r.id + ')', price: price, delivery: 'design:' + r.id };
}

function payBlock(user, id) {
    var r = mine(user, id);
    return !r ? 'product_unavailable' : r.status !== 'unpaid' ? 'design_paid' : null;
}

/** اندفع: يبدأ العد. تنادى داخل معاملة إكمال الطلب. */
function markPaid(id, orderId, amount) {
    var r = row(id);
    if (!r || !move(r.id, ['unpaid'], 'new')) {
        logger.error('Custom designs: order #' + orderId + ' paid for request ' + id + ' that is ' + (r ? r.status : 'missing'));
        telegram.notify('⚠️ دفعة مكررة: الطلب #' + orderId + ' اندفع لتصميم رقم ' + id + ' وهو مدفوع من قبل. راجعه ورجّع المبلغ من لوحة زيرو.');
        return { success: true };
    }
    var t = now(), s = settings();
    db.prepare('UPDATE custom_designs SET order_id = ?, paid = ?, revisions_max = ?, paid_at = ?, due_at = ? WHERE id = ?').run(orderId, amount, s.revisions, t, t + s.days * DAY, r.id);
    r = row(r.id);
    if (alertAdmin('🎨 طلب تصميم جديد', r, true)) db.prepare('UPDATE custom_designs SET alerted_at = ? WHERE id = ?').run(t, r.id);
    // بعد ما تنحفظ المعاملة
    setImmediate(function () { var x = row(r.id); if (x && x.status !== 'unpaid') emailUser(x, 'وصلنا طلبك', 'بدأ العد: تصميمك يجهز خلال ' + (s.days === 1 ? 'يوم' : 'مدة أقصاها ' + s.days + ' أيام') + '، ونرسل لك أول ما تكون المعاينة جاهزة.'); });
    return { success: true };
}

/* ---------- الأدمن ---------- */

function adminView(r, full) {
    var u = db.prepare('SELECT username, custom_id, tiktok_username FROM users WHERE id = ?').get(r.user_id);
    var o = Object.assign(view(r, full), { unread: r.admin_unread, acked: Boolean(r.acked_at), user: u ? { username: u.username, customId: u.custom_id, tiktok: u.tiktok_username || null } : null });
    if (full) { o.preview = previewOf(r); o.needs = kindsOf(r); }
    return o;
}

function adminList(q) {
    var open = q.view !== 'done';
    var list = db.prepare('SELECT * FROM custom_designs WHERE status IN (' + (open ? "'new','working','review','cancel_requested') ORDER BY due_at" : "'delivered','cancelled') ORDER BY id DESC") + ' LIMIT 200').all();
    // اللي ينتظر العميل ينزل تحت، والباقي الأقرب للتأخير أول
    if (open) list.sort(function (a, b) { return (a.status === 'review') - (b.status === 'review') || a.due_at - b.due_at; });
    return { success: true, requests: list.map(function (r) { return adminView(r); }), settings: settings(), telegram: { configured: telegram.configured(), linked: telegram.linked() } };
}

function adminGet(id) {
    var r = row(id);
    if (!r || r.status === 'unpaid') return fail('not_found');
    if (r.admin_unread) db.prepare('UPDATE custom_designs SET admin_unread = 0 WHERE id = ?').run(r.id);
    return { success: true, request: adminView(r, true) };
}

function ack(id) {
    db.prepare("UPDATE custom_designs SET acked_at = ? WHERE id = ? AND acked_at IS NULL AND status != 'unpaid'").run(now(), Number(id));
    return adminGet(id);
}

function adminDo(id, from, to, fn) {
    var r = row(id);
    if (!r) return fail('not_found');
    var ok = db.transaction(function () { if (!move(r.id, from, to)) return false; fn(r); return true; })();
    if (!ok) return fail('wrong_status');
    return adminGet(r.id);
}

function begin(id) {
    return adminDo(id, ['new'], 'working', function (r) {
        db.prepare('UPDATE custom_designs SET acked_at = COALESCE(acked_at, ?) WHERE id = ?').run(now(), r.id);
        emailUser(r, 'بدأنا تصميمك', 'نرسل لك المعاينة أول ما تجهز.');
    });
}

/** يرسل المعاينة: لازم تصميم منشور لكل قطعة يحتاجها نوع الطلب. */
function sendPreview(b) {
    var r = row(b.id), ids = Array.isArray(b.designIds) ? b.designIds.map(Number) : [];
    if (!r) return fail('not_found');
    var kinds = ids.map(function (i) { var d = designs.getById(i); return d && d.status === 'approved' ? d.kind : ''; }).sort().join();
    if (kinds !== kindsOf(r).sort().join()) return fail('designs_mismatch');
    return adminDo(r.id, ['new', 'working', 'review'], 'review', function () {
        db.prepare('UPDATE custom_designs SET design_ids = ?, acked_at = COALESCE(acked_at, ?), user_unread = user_unread + 1 WHERE id = ?').run(JSON.stringify(ids), now(), r.id);
        addMessage(r, 'system', 'المعاينة جاهزة للعميل.');
        emailUser(r, 'تصميمك جاهز للمعاينة', 'جرّبه باسمك وصورتك، واعتمده أو اطلب تعديل.');
    });
}

function adminMessage(b) {
    var r = row(b.id), body = clean(b.body, 2000);
    if (!r) return fail('not_found');
    if (OPEN.indexOf(r.status) === -1) return fail('closed');
    if (!body) return fail('empty_message');
    addMessage(r, 'admin', body);
    emailUser(r, 'رسالة جديدة على طلبك', body);
    return adminGet(r.id);
}

/** بعد ما الأدمن يرجّع المبلغ من لوحة زيرو: الطلب يتقفل وما ينحسب بالمبيعات ولا العمولات. */
function confirmCancel(id) {
    return adminDo(id, ['new', 'working', 'review', 'cancel_requested'], 'cancelled', function (r) {
        // جدول الطلبات ما فيه حالة «مسترجع»، و'failed' تطلعه من المبيعات والعمولات
        db.prepare("UPDATE store_orders SET status = 'failed' WHERE id = ? AND status = 'completed'").run(r.order_id);
        addMessage(r, 'system', 'انلغى الطلب ورجع المبلغ.');
        emailUser(r, 'انلغى طلبك', 'رجّعنا لك المبلغ. مدة ظهوره في حسابك تعتمد على البنك.');
    });
}

function keepOrder(id) {
    return adminDo(id, ['cancel_requested'], 'new', function (r) { addMessage(r, 'system', 'الطلب مستمر.'); });
}

/* ---------- التنبيهات ---------- */

function adminUrl(id) { return String(config.frontendBaseUrl || '').replace(/\/+$/, '') + '/admin-custom-designs.html?id=' + id; }
function when(t) { return new Date(t).toLocaleString('ar-SA-u-ca-gregory-nu-latn', { timeZone: 'Asia/Riyadh', weekday: 'long', day: 'numeric', month: 'long', hour: 'numeric', minute: '2-digit' }); }

/** رقم الطلب ونوعه ورابطه بس؛ تفاصيل العميل ما تطلع من الموقع. */
function alertAdmin(title, r, withAck) {
    return telegram.notify(title + '\nطلب ' + r.id + ' · ' + titleOf(r) + '\nالتسليم قبل: ' + when(r.due_at),
        (withAck ? [{ text: 'استلمت', callback_data: 'ack:' + r.id }] : []).concat({ text: 'افتح الطلب', url: adminUrl(r.id) }));
}

function emailUser(r, heading, body) {
    var u = db.prepare('SELECT email FROM users WHERE id = ?').get(r.user_id);
    if (!u || !u.email || !config.resendApiKey) return;
    emailService.sendCustomDesignNotification({
        toEmail: u.email, heading: heading, id: r.id, kind: titleOf(r), body: body,
        link: String(config.frontendBaseUrl || '').replace(/\/+$/, '') + '/custom-design.html?id=' + r.id
    });
}

/** كل دقيقة: يعيد التنبيه كل ساعة لين «استلمت»، وينبّه قبل الموعد بـ24 ساعة، ويومياً لو تأخر. */
function tick(t) {
    t = t || now();
    if (!telegram.linked()) return;
    db.prepare("SELECT * FROM custom_designs WHERE status IN ('new', 'working')").all().forEach(function (r) {
        if (r.status === 'new' && !r.acked_at && t - (r.alerted_at || 0) >= HOUR) {
            alertAdmin(r.alerted_at ? '⏰ تذكير: طلب ما استلمته للحين' : '🎨 طلب تصميم جديد', r, true);
            db.prepare('UPDATE custom_designs SET alerted_at = ? WHERE id = ?').run(t, r.id);
        }
        var late = Math.floor((t - r.due_at) / DAY);
        var mark = late >= 0 ? 'late' + late : r.due_at - t <= DAY ? 'soon' : null;
        // مدة يوم واحد: تنبيه «باقي 24 ساعة» بيطلع مع الطلب نفسه، فما له داعي
        if (!mark || mark === r.due_alert || (mark === 'soon' && t - r.paid_at < HOUR)) return;
        alertAdmin(late >= 0 ? '🔴 تأخر موعد التسليم' : '⏳ باقي أقل من 24 ساعة على التسليم', r);
        db.prepare('UPDATE custom_designs SET due_alert = ? WHERE id = ?').run(mark, r.id);
    });
    telegram.flush();
}

telegram.onAction('ack', function (id) { var r = ack(id); return r.success ? 'تمام، وقفنا التذكير للطلب ' + id : 'الطلب غير موجود'; });

var timer = null;
function start() {
    if (timer) return;
    telegram.start();
    timer = setInterval(function () { try { tick(); } catch (err) { logger.error('Custom designs: tick failed:', err); } }, 60 * 1000);
    if (timer.unref) timer.unref();
}

module.exports = {
    overview: overview, getMine: getMine, save: save, removeDraft: removeDraft, uploadSignature: uploadSignature, message: message,
    approve: approve, revise: revise, requestCancel: requestCancel, gift: gift,
    storeRow: storeRow, payBlock: payBlock, markPaid: markPaid,
    adminList: adminList, adminGet: adminGet, ack: ack, begin: begin, sendPreview: sendPreview, adminMessage: adminMessage,
    confirmCancel: confirmCancel, keepOrder: keepOrder, saveSettings: saveSettings,
    start: start, _tick: tick
};
