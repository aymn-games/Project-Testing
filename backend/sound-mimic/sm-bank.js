/**
 * «قلّدها» — الأصوات المرفوعة: مقاطع يرفعها أدمن المنصة من games/sound-mimic/admin-sounds.html (صوت أو فيديو)،
 * وتدخل المباريات على طول مع الأصوات الأساسية (sm-library.json).
 *
 * المتصفح يفك الملف ويقصّه ويرسل عينات PCM 16-bit أحادي بـ24kHz بس (ما نحتاج ffmpeg بالخادم).
 * الخادم يحسب بصمته (sm-score.js) ويحفظه WAV على القرص: <قرص Render أو backend>/sound-mimic-uploads/<id>.wav
 * وصورة المقطع (لقطة من الفيديو نفسه، اختيارية) جنبه <id>.jpg، ووجودها بـ meta.img (وقت الرفع)
 */
'use strict';

var fs = require('fs'), path = require('path'), crypto = require('crypto');
var Score = require('./sm-score');
var CATS = require('./sm-settings').CATS.map(function (c) { return c.v; }).filter(function (v) { return v !== 'mix'; });

var MAX_SEC = 6, MAX_BYTES = Math.ceil((MAX_SEC + 0.2) * Score.SR) * 2, MAX_SOUNDS = 500, ID_RE = /^u_[a-f0-9]{16}$/;

function clean(s, n) { return String(s == null ? '' : s).replace(/[\u0000-\u001f\u007f<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, n); }

/** شكل الموجة للعرض: 48 عمود 0..100 */
function envOf(x) {
    var N = 48, env = [], mx = 0, i;
    for (i = 0; i < N; i++) { var a = Math.floor(i * x.length / N), b = Math.floor((i + 1) * x.length / N), t = 0; for (var j = a; j < b; j++) t += x[j] * x[j]; env.push(Math.sqrt(t / (b - a))); mx = Math.max(mx, env[i]); }
    return env.map(function (v) { return Math.round(v / mx * 100); });
}
function wav(pcm) {
    var h = Buffer.alloc(44);
    h.write('RIFF', 0); h.writeUInt32LE(36 + pcm.length, 4); h.write('WAVEfmt ', 8); h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22);
    h.writeUInt32LE(Score.SR, 24); h.writeUInt32LE(Score.SR * 2, 28); h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34); h.write('data', 36); h.writeUInt32LE(pcm.length, 40);
    return Buffer.concat([h, pcm]);
}

function createBank(db, dir) {
    dir = dir || path.join(fs.existsSync('/var/data') ? '/var/data' : path.join(__dirname, '..'), 'sound-mimic-uploads');
    db.exec('CREATE TABLE IF NOT EXISTS sound_mimic_sounds (id TEXT PRIMARY KEY, cat TEXT NOT NULL, meta TEXT NOT NULL, feat TEXT NOT NULL, created_by INTEGER, created_at INTEGER NOT NULL)');
    var cache = null;

    /** الأصوات المرفوعة بنفس شكل sm-library.json، الأحدث أول */
    function list() {
        if (!cache) cache = db.prepare('SELECT meta FROM sound_mimic_sounds ORDER BY created_at DESC, rowid DESC').all().map(function (r) { return JSON.parse(r.meta); });
        return cache.slice();
    }
    function feat(id) { var r = db.prepare('SELECT feat FROM sound_mimic_sounds WHERE id = ?').get(String(id)); return r ? JSON.parse(r.feat) : null; }

    /** @returns {{success, sound?}|{success:false, error:'name'|'cat'|'too_long'|'silent'|'full'|'storage_unavailable'}} */
    function add(userId, meta, pcm) {
        meta = meta || {}; var name = clean(meta.name, 40), text = clean(meta.text, 80), fail = function (e) { return { success: false, error: e }; };
        if (!name) return fail('name');
        if (CATS.indexOf(meta.cat) < 0) return fail('cat');
        if (pcm.length > MAX_BYTES) return fail('too_long');
        if (pcm.length % 2) pcm = pcm.subarray(0, -1);
        var x = Score.fromPcm16(pcm), f = x.length ? Score.extract(x) : null;
        if (!f) return fail('silent');
        if (list().length >= MAX_SOUNDS) return fail('full');
        var s = { id: 'u_' + crypto.randomBytes(8).toString('hex'), cat: meta.cat, name: name, emoji: clean(meta.emoji, 8) || '🎬' };
        if (text) s.text = text;
        s.dur = Math.round(x.length / Score.SR * 100) / 100; s.env = envOf(x);
        try { fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(path.join(dir, s.id + '.wav'), wav(pcm)); } catch (e) { return fail('storage_unavailable'); }
        db.prepare('INSERT INTO sound_mimic_sounds (id, cat, meta, feat, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?)').run(s.id, s.cat, JSON.stringify(s), JSON.stringify(f), userId || null, Date.now());
        cache = null;
        return { success: true, sound: s };
    }
    function remove(id) {
        if (!ID_RE.test(String(id || '')) || !db.prepare('DELETE FROM sound_mimic_sounds WHERE id = ?').run(id).changes) return false;
        cache = null; ['.wav', '.jpg'].forEach(function (x) { fs.unlink(path.join(dir, id + x), function () { }); });
        return true;
    }
    /** صورة المقطع: JPEG بس. @returns {boolean} */
    function setImage(id, jpg) {
        var r = ID_RE.test(String(id || '')) && db.prepare('SELECT meta FROM sound_mimic_sounds WHERE id = ?').get(id);
        if (!r || !jpg || jpg.length < 100 || jpg[0] !== 0xff || jpg[1] !== 0xd8 || jpg[2] !== 0xff) return false;
        try { fs.writeFileSync(path.join(dir, id + '.jpg'), jpg); } catch (e) { return false; }
        db.prepare('UPDATE sound_mimic_sounds SET meta = ? WHERE id = ?').run(JSON.stringify(Object.assign(JSON.parse(r.meta), { img: Date.now() })), id);
        cache = null; return true;
    }
    function fileOf(id, ext) { var f = ID_RE.test(String(id || '')) && path.join(dir, id + (ext || '.wav')); return f && fs.existsSync(f) ? f : null; }
    return { list: list, feat: feat, add: add, remove: remove, fileOf: fileOf, setImage: setImage };
}

/** يقرأ جسم الطلب كامل، أو null لو أكبر من الحد */
function readBody(req) {
    return new Promise(function (ok, no) {
        var parts = [], n = 0;
        req.on('data', function (c) { n += c.length; if (n <= MAX_BYTES) parts.push(c); });
        req.on('end', function () { ok(n <= MAX_BYTES ? Buffer.concat(parts) : null); });
        req.on('error', no);
    });
}

var inst = null;
function get() { return inst || (inst = createBank(require('../db/database'))); }

module.exports = { createBank: createBank, envOf: envOf, readBody: readBody, MAX_SEC: MAX_SEC,
    list: function () { return get().list(); }, feat: function (id) { return get().feat(id); }, add: function (u, m, p) { return get().add(u, m, p); },
    remove: function (id) { return get().remove(id); }, fileOf: function (id, x) { return get().fileOf(id, x); }, setImage: function (id, j) { return get().setImage(id, j); } };
