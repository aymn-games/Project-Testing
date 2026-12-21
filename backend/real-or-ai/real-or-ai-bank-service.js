/**
 * AGP REAL-OR-AI BANK SERVICE — بنك أسئلة لعبة «حقيقية ولا ذكاء؟» (games/real-or-ai/).
 *
 * كل سؤال: نص + صورتين (A وB) + أي وحدة الصح + نوع السؤال (يسأل عن الحقيقية
 * أو عن المولّدة). الفريق يجهّزه من games/real-or-ai/admin-bank.html، وكل
 * حفظ يظهر للباقين مباشرة (الصفحة تسأل عن النسخة كل كم ثانية).
 *
 * الصلاحية: نفس صلاحية «إدارة أسئلة خلية الحروف» (can_manage_letters_cell) أو
 * أدمن المنصة — بطلب صاحب المنصة، بدون خيار صلاحية جديد. التحقق بـauth-router.js.
 *
 * - الصور تنضغط بالمتصفح (600×600 JPEG) وتنرفع وحدة وحدة (جسم الطلب = الصورة
 *   نفسها)، وتنحفظ على قرص السيرفر: <DB_DIR>/real-or-ai/<id> (قرص Render
 *   الدائم /var/data لو موجود)، وتنقرأ برابط عام بمعرّف عشوائي طويل:
 *     GET /api/real-or-ai/image?id=<id>
 * - النوع يتحدد من أول بايتات الملف (JPEG/PNG/WebP بس).
 * - صورة انرفعت وما انربطت بسؤال خلال يوم تنحذف تلقائياً.
 */

'use strict';

var fs = require('fs');
var path = require('path');
var crypto = require('crypto');

var MAX_IMAGE_BYTES = 1024 * 1024;   // 1MB — المتصفح يضغطها لأقل من 150KB أصلاً
var MAX_QUESTIONS = 3000;
var MAX_TEXT = 80;
var ORPHAN_MS = 24 * 60 * 60 * 1000;
var ID_RE = /^[a-f0-9]{32}$/;
var KINDS = ['real', 'ai'];
var ANSWERS = ['A', 'B'];

function defaultDir() {
    var disk = '/var/data';
    return path.join(fs.existsSync(disk) ? disk : path.join(__dirname, '..'), 'real-or-ai');
}

/** نوع الصورة من أول بايتات الملف، أو null لو مو صورة مدعومة. */
function sniff(head) {
    if (!head || head.length < 12) return null;
    if (head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff) return 'image/jpeg';
    if (head[0] === 0x89 && head.toString('ascii', 1, 4) === 'PNG') return 'image/png';
    if (head.toString('ascii', 0, 4) === 'RIFF' && head.toString('ascii', 8, 12) === 'WEBP') return 'image/webp';
    return null;
}

function cleanText(s) {
    return String(s == null ? '' : s).replace(/[\u0000-\u001f\u007f]/g, '').replace(/\s+/g, ' ').trim().slice(0, MAX_TEXT);
}

/**
 * يتحقق من حقول السؤال القادمة من المتصفح.
 * @returns {{value?: Object, error?: string}}
 */
function sanitizeQuestion(input) {
    input = input && typeof input === 'object' ? input : {};
    var text = cleanText(input.text);
    if (!text) return { error: 'empty_text' };
    if (KINDS.indexOf(input.kind) === -1) return { error: 'invalid_kind' };
    if (ANSWERS.indexOf(input.answer) === -1) return { error: 'invalid_answer' };
    var a = String(input.a || ''), b = String(input.b || '');
    if (!ID_RE.test(a) || !ID_RE.test(b)) return { error: 'missing_image' };
    if (a === b) return { error: 'same_image' };
    return { value: { text: text, kind: input.kind, answer: input.answer, a: a, b: b } };
}

/**
 * @param {Database} db
 * @param {string} [dir] مجلد الصور (للاختبارات)
 */
function createService(db, dir) {
    dir = dir || defaultDir();
    db.exec(
        'CREATE TABLE IF NOT EXISTS real_or_ai_images (' +
        '    id TEXT PRIMARY KEY,' +
        '    mime TEXT NOT NULL,' +
        '    size INTEGER NOT NULL,' +
        '    created_by INTEGER,' +
        '    created_at INTEGER NOT NULL' +
        ');' +
        'CREATE TABLE IF NOT EXISTS real_or_ai_questions (' +
        '    id INTEGER PRIMARY KEY AUTOINCREMENT,' +
        '    text TEXT NOT NULL,' +
        "    kind TEXT NOT NULL CHECK(kind IN ('real','ai'))," +
        "    answer TEXT NOT NULL CHECK(answer IN ('A','B'))," +
        '    image_a TEXT NOT NULL,' +
        '    image_b TEXT NOT NULL,' +
        '    created_by INTEGER,' +
        '    created_at INTEGER NOT NULL,' +
        '    updated_by INTEGER,' +
        '    updated_at INTEGER NOT NULL' +
        ');' +
        // نسخة البنك: تزيد مع كل إضافة/تعديل/حذف، والصفحة ترسلها فما يرجع لها شي لو ما تغيّر
        'CREATE TABLE IF NOT EXISTS real_or_ai_meta (id INTEGER PRIMARY KEY CHECK (id = 1), version INTEGER NOT NULL);' +
        'INSERT OR IGNORE INTO real_or_ai_meta (id, version) VALUES (1, 0);'
    );

    function fileOf(id) { return path.join(dir, id); }
    function version() { return db.prepare('SELECT version FROM real_or_ai_meta WHERE id = 1').get().version; }
    function bump() { db.prepare('UPDATE real_or_ai_meta SET version = version + 1 WHERE id = 1').run(); }
    function imageExists(id) { return !!db.prepare('SELECT 1 FROM real_or_ai_images WHERE id = ?').get(id); }
    function isUsed(id) {
        return !!db.prepare('SELECT 1 FROM real_or_ai_questions WHERE image_a = ? OR image_b = ? LIMIT 1').get(id, id);
    }
    function dropImage(id) {
        if (!id || isUsed(id)) return;
        db.prepare('DELETE FROM real_or_ai_images WHERE id = ?').run(id);
        fs.unlink(fileOf(id), function () {});
    }
    /** صور انرفعت وما انربطت بسؤال خلال ORPHAN_MS (اللي رفع وطلع بدون حفظ). */
    function sweepOrphans() {
        var old = db.prepare(
            'SELECT id FROM real_or_ai_images WHERE created_at < ? AND id NOT IN ' +
            '(SELECT image_a FROM real_or_ai_questions UNION SELECT image_b FROM real_or_ai_questions)'
        ).all(Date.now() - ORPHAN_MS);
        old.forEach(function (r) { dropImage(r.id); });
    }

    function shape(r) {
        return {
            id: r.id, text: r.text, kind: r.kind, answer: r.answer, a: r.image_a, b: r.image_b,
            createdBy: r.created_name || null, updatedBy: r.updated_name || null,
            createdAt: r.created_at, updatedAt: r.updated_at
        };
    }

    /**
     * @param {number} [since] نسخة عند المتصفح — لو هي نفسها يرجع changed:false بدون القائمة
     */
    function list(since) {
        var v = version();
        if (since != null && Number(since) === v) return { success: true, version: v, changed: false };
        var rows = db.prepare(
            'SELECT q.*, cu.username AS created_name, uu.username AS updated_name FROM real_or_ai_questions q ' +
            'LEFT JOIN users cu ON cu.id = q.created_by LEFT JOIN users uu ON uu.id = q.updated_by ' +
            'ORDER BY q.created_at DESC, q.id DESC'
        ).all();
        return { success: true, version: v, changed: true, questions: rows.map(shape) };
    }

    /**
     * يقرأ جسم الطلب (الصورة نفسها) بحد أقصى، يتأكد من نوعها، ويحفظها.
     * @returns {Promise<{success:boolean, error?:string, id?:string}>}
     */
    function uploadImage(userId, input, declared) {
        return new Promise(function (resolve) {
            if (declared && declared > MAX_IMAGE_BYTES) { input.resume(); resolve({ success: false, error: 'file_too_large' }); return; }
            try { fs.mkdirSync(dir, { recursive: true }); } catch (e) { input.resume(); resolve({ success: false, error: 'storage_unavailable' }); return; }
            var chunks = [], size = 0, done = false;
            function finish(r) { if (!done) { done = true; resolve(r); } }
            input.on('data', function (c) {
                if (done) return;
                size += c.length;
                if (size > MAX_IMAGE_BYTES) { finish({ success: false, error: 'file_too_large' }); input.resume(); return; }
                chunks.push(c);
            });
            input.on('error', function () { finish({ success: false, error: 'upload_failed' }); });
            input.on('end', function () {
                if (done) return;
                var buf = Buffer.concat(chunks);
                if (!buf.length) { finish({ success: false, error: 'empty_file' }); return; }
                var mime = sniff(buf.subarray(0, 16));
                if (!mime) { finish({ success: false, error: 'unsupported_type' }); return; }
                var id = crypto.randomBytes(16).toString('hex');
                fs.writeFile(fileOf(id), buf, function (err) {
                    if (err) { finish({ success: false, error: 'storage_unavailable' }); return; }
                    db.prepare('INSERT INTO real_or_ai_images (id, mime, size, created_by, created_at) VALUES (?, ?, ?, ?, ?)')
                        .run(id, mime, buf.length, userId || null, Date.now());
                    try { sweepOrphans(); } catch (e) { /* التنظيف ما يوقف الرفع */ }
                    finish({ success: true, id: id });
                });
            });
        });
    }

    function create(userId, input) {
        var s = sanitizeQuestion(input);
        if (s.error) return { success: false, error: s.error };
        var q = s.value;
        if (!imageExists(q.a) || !imageExists(q.b)) return { success: false, error: 'missing_image' };
        if (db.prepare('SELECT COUNT(*) AS n FROM real_or_ai_questions').get().n >= MAX_QUESTIONS) return { success: false, error: 'bank_full' };
        var t = Date.now();
        var r = db.prepare(
            'INSERT INTO real_or_ai_questions (text, kind, answer, image_a, image_b, created_by, created_at, updated_by, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'
        ).run(q.text, q.kind, q.answer, q.a, q.b, userId || null, t, userId || null, t);
        bump();
        return { success: true, id: Number(r.lastInsertRowid) };
    }

    function update(userId, id, input) {
        var row = db.prepare('SELECT * FROM real_or_ai_questions WHERE id = ?').get(Number(id));
        if (!row) return { success: false, error: 'not_found' };
        var s = sanitizeQuestion(input);
        if (s.error) return { success: false, error: s.error };
        var q = s.value;
        if (!imageExists(q.a) || !imageExists(q.b)) return { success: false, error: 'missing_image' };
        db.prepare('UPDATE real_or_ai_questions SET text = ?, kind = ?, answer = ?, image_a = ?, image_b = ?, updated_by = ?, updated_at = ? WHERE id = ?')
            .run(q.text, q.kind, q.answer, q.a, q.b, userId || null, Date.now(), row.id);
        // الصور القديمة اللي تبدّلت وما عاد يستخدمها أي سؤال
        if (row.image_a !== q.a && row.image_a !== q.b) dropImage(row.image_a);
        if (row.image_b !== q.a && row.image_b !== q.b) dropImage(row.image_b);
        bump();
        return { success: true };
    }

    function remove(id) {
        var row = db.prepare('SELECT * FROM real_or_ai_questions WHERE id = ?').get(Number(id));
        if (!row) return { success: false, error: 'not_found' };
        db.prepare('DELETE FROM real_or_ai_questions WHERE id = ?').run(row.id);
        dropImage(row.image_a);
        dropImage(row.image_b);
        bump();
        return { success: true };
    }

    /** للرابط العام: نوع الصورة ومسارها، أو null. */
    function findImage(id) {
        if (!ID_RE.test(String(id || ''))) return null;
        var r = db.prepare('SELECT * FROM real_or_ai_images WHERE id = ?').get(id);
        if (!r) return null;
        var file = fileOf(id);
        if (!fs.existsSync(file)) return null;
        return { mime: r.mime, size: r.size, file: file };
    }

    return { list: list, uploadImage: uploadImage, create: create, update: update, remove: remove, findImage: findImage };
}

var instance = null;
function get() {
    if (!instance) instance = createService(require('../db/database'));
    return instance;
}

module.exports = {
    MAX_IMAGE_BYTES: MAX_IMAGE_BYTES,
    createService: createService,
    sniff: sniff,
    sanitizeQuestion: sanitizeQuestion,
    list: function (since) { return get().list(since); },
    uploadImage: function (userId, input, declared) { return get().uploadImage(userId, input, declared); },
    create: function (userId, input) { return get().create(userId, input); },
    update: function (userId, id, input) { return get().update(userId, id, input); },
    remove: function (id) { return get().remove(id); },
    findImage: function (id) { return get().findImage(id); }
};
