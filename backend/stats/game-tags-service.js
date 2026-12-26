/**
 * AGP GAME TAGS — شارات مكتبة الألعاب الآلية: «جديدة» و«محدّثة» و«رائجة».
 *
 * كل شي هنا يصير لحاله، وأي لعبة تنضاف لـREAL_GAMES (js/agp-games-library.js) تدخل
 * بالنظام بدون أي كود إضافي. الواجهة تقرأ النتيجة من GET /api/public/game-tags.
 *
 * رائجة: كل دقيقة نسجّل مين من الستريمرز يبث بأي لعبة (من الذاكرة: اتصالات البث،
 *   حضور ألعاب الباركود، ومباريات التحدي)، وأكثر HOT_MAX ألعاب بآخر HOT_DAYS أيام
 *   تاخذ الشارة، بشرط HOT_MIN_MINUTES دقيقة وHOT_MIN_STREAMERS ستريمرز على الأقل.
 *
 * جديدة ومحدّثة: السيرفر منشور من مجلد backend بس وما يشوف مجلد games، فيقرأ من الموقع
 *   نفسه كل SCAN_EVERY_MS: قائمة المكتبة، وصفحة كل لعبة وملفات الكود اللي داخل مجلدها،
 *   ويقارن بصمة محتواها بالمحفوظ. تغيّرت = محدّثة، وأول مرة نشوفها = جديدة. الشارة
 *   TAG_DAYS أيام وتختفي.
 *   - أول فحص بحياة القاعدة يحفظ البصمات بس (ما يعلّم شي).
 *   - لو تغيّرت أكثر من MASS_CHANGE لعبة بنفس الفحص فهو تعديل عام على المنصة، مو تحديث
 *     لعبة، فما ياخذ شارة. ورقم النسخة (?v=) بروابط الملفات ما ينحسب تغيير.
 */

'use strict';

var crypto = require('crypto');
var db = require('../db/database');
var logger = require('../utils/logger');

var DAY_MS = 24 * 60 * 60 * 1000;
var TAG_DAYS = 3;
var HOT_DAYS = 7;
var HOT_MAX = 5;
var HOT_MIN_MINUTES = 60;
var HOT_MIN_STREAMERS = 2;
var MASS_CHANGE = 10;
var SAMPLE_EVERY_MS = 60 * 1000;
var SCAN_EVERY_MS = 2 * 60 * 60 * 1000;
var FIRST_SCAN_MS = 3 * 60 * 1000;
var CACHE_MS = 60 * 1000;
var FETCH_TIMEOUT_MS = 20 * 1000;
var SITE_URL = require('../config').frontendBaseUrl.replace(/\/*$/, '/');
var SLUG_RE = /^[a-z0-9-]{1,60}$/;

db.exec(
    'CREATE TABLE IF NOT EXISTS game_usage_daily (' +
    ' day INTEGER NOT NULL, slug TEXT NOT NULL, user_id INTEGER NOT NULL, minutes INTEGER NOT NULL DEFAULT 0,' +
    ' PRIMARY KEY (day, slug, user_id));' +
    'CREATE TABLE IF NOT EXISTS game_versions (' +
    ' slug TEXT PRIMARY KEY, hash TEXT NOT NULL, added_at INTEGER, updated_at INTEGER)'
);

// ————— رائجة —————

/** الستريمرز اللي يبثون بلعبة الحين: [{ slug, userId }] بدون تكرار. */
function currentUsage() {
    var seen = {}, out = [];
    function add(slug, userId) {
        slug = String(slug || '').toLowerCase();
        if (!userId || !SLUG_RE.test(slug) || seen[slug + ':' + userId]) return;
        seen[slug + ':' + userId] = true;
        out.push({ slug: slug, userId: userId });
    }
    // require متأخر لتفادي حلقة استيراد، وكل مصدر لحاله عشان عطل واحد ما يوقف الباقي
    try {
        require('../websocket/ws-server').listLiveConnections().forEach(function (c) { if (c.status === 'connected' && c.user) add(c.gameSlug, c.user.id); });
    } catch (err) { logger.error('Game tags: connections failed:', err); }
    try {
        require('./live-presence').listLive().forEach(function (p) { add(p.gameSlug, p.userId); });
    } catch (err) { logger.error('Game tags: presence failed:', err); }
    try {
        require('../challenge/challenge-match').listActiveMatches().forEach(function (m) {
            m.sides.forEach(function (s) { if (s.stream === 'connected') add(m.game, s.userId); });
        });
    } catch (err) { logger.error('Game tags: matches failed:', err); }
    return out;
}

function recordUsage(rows, now) {
    if (!rows.length) return;
    var day = Math.floor((now || Date.now()) / DAY_MS);
    var up = db.prepare('INSERT INTO game_usage_daily (day, slug, user_id, minutes) VALUES (?, ?, ?, 1) ON CONFLICT(day, slug, user_id) DO UPDATE SET minutes = minutes + 1');
    db.transaction(function () { rows.forEach(function (r) { up.run(day, r.slug, r.userId); }); })();
}

function hotGames(now) {
    return db.prepare(
        'SELECT slug FROM game_usage_daily WHERE day > ? GROUP BY slug' +
        ' HAVING SUM(minutes) >= ? AND COUNT(DISTINCT user_id) >= ? ORDER BY SUM(minutes) DESC, slug LIMIT ?'
    ).all(Math.floor(now / DAY_MS) - HOT_DAYS, HOT_MIN_MINUTES, HOT_MIN_STREAMERS, HOT_MAX).map(function (r) { return r.slug; });
}

// ————— جديدة ومحدّثة —————

var MAX_FILES = 80; // حد احتياطي لملفات اللعبة الوحدة
var _files = {}; // url -> { etag, hash, refs }: الملف اللي ما تغيّر يرجع 304 بدون تنزيل

function digest(text) { return crypto.createHash('sha1').update(text).digest('hex'); }

/** أي مسار ملف كود مكتوب بين علامتين (script/link، import، أو تحميل ديناميكي من ملف ثاني). */
function fileRefs(text) {
    var out = {}, m, re = /["'`]([^"'`\s<>${}]+\.(?:js|mjs|css|html))(?:\?[^"'`]*)?["'`]/g;
    while ((m = re.exec(text))) out[m[1]] = true;
    return Object.keys(out);
}

/** ملف من الموقع: { hash, refs, text? }، أو null لو مو موجود (404). أي عطل ثاني يرمي خطأ، فما نحكم على لعبة بنسخة ناقصة. */
function fetchFile(url) {
    var known = _files[url];
    return fetch(url, {
        headers: known && known.etag ? { 'If-None-Match': known.etag } : {},
        signal: AbortSignal.timeout(FETCH_TIMEOUT_MS)
    }).then(function (res) {
        if (res.status === 304 && known) return known;
        if (res.status === 404) return null;
        if (!res.ok) throw new Error('HTTP ' + res.status + ' ' + url);
        return res.text().then(function (text) {
            _files[url] = { etag: res.headers.get('etag'), hash: digest(text.replace(/\?v=[\w.-]+/g, '')), refs: fileRefs(text) };
            return _files[url];
        });
    });
}

function parseLibrary(source) {
    var m = /var REAL_GAMES = (\[.*?\]);\r?\n/s.exec(source);
    if (!m) throw new Error('REAL_GAMES not found');
    return JSON.parse(m[1]).map(function (g) {
        var h = /^games\/([a-z0-9-]+)\//.exec(g.href || '');
        return h ? { slug: h[1], href: g.href } : null;
    }).filter(Boolean);
}

/** بصمة اللعبة: صفحتها وكل ملفات الكود داخل مجلدها، بالتتبّع من ملف لملف (المشتركة ../../js ما تنحسب تحديث للعبة). */
async function gameHash(base, game) {
    var pageUrl = new URL(game.href, base).href, dir = new URL('.', pageUrl).href;
    var queue = [pageUrl], seen = {}, parts = [];
    seen[pageUrl] = true;
    for (var i = 0; i < queue.length && i < MAX_FILES; i++) {
        var file = await fetchFile(queue[i]);
        if (!file) {
            if (i === 0) throw new Error('HTTP 404 ' + pageUrl);
            continue; // مسار مكتوب بالكود ومو ملف فعلي
        }
        parts.push(queue[i].slice(dir.length) + ':' + file.hash);
        file.refs.forEach(function (ref) {
            // التحميل الديناميكي مساره من الصفحة، والـimport مساره من الملف نفسه
            [pageUrl, queue[i]].forEach(function (from) {
                var u;
                try { u = new URL(ref, from).href; } catch (e) { return; }
                if (u.indexOf(dir) === 0 && !seen[u]) { seen[u] = true; queue.push(u); }
            });
        });
    }
    return digest(parts.sort().join('\n'));
}

/** مقارنة البصمات بالمحفوظ وتسجيل الجديد والمتغيّر. */
function applyVersions(hashes, now) {
    var known = {};
    db.prepare('SELECT slug, hash FROM game_versions').all().forEach(function (r) { known[r.slug] = r.hash; });
    var baseline = !Object.keys(known).length;
    var added = [], changed = [];
    Object.keys(hashes).forEach(function (slug) {
        if (!known[slug]) added.push(slug);
        else if (known[slug] !== hashes[slug]) changed.push(slug);
    });
    var mass = changed.length > MASS_CHANGE;
    db.transaction(function () {
        added.forEach(function (slug) {
            db.prepare('INSERT INTO game_versions (slug, hash, added_at) VALUES (?, ?, ?)').run(slug, hashes[slug], baseline ? null : now);
        });
        changed.forEach(function (slug) {
            db.prepare('UPDATE game_versions SET hash = ?, updated_at = COALESCE(?, updated_at) WHERE slug = ?').run(hashes[slug], mass ? null : now, slug);
        });
    })();
    _cache = null;
    return { baseline: baseline, mass: mass, added: baseline ? [] : added, changed: changed };
}

var _scanning = false;
/** فحص كامل. لعبة ما انجابت ملفاتها تتخطى لين الفحص الجاي. */
async function scan(base, now) {
    if (_scanning) return null;
    _scanning = true;
    try {
        var lib = await fetch(new URL('js/agp-games-library.js', base).href, { signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) });
        if (!lib.ok) throw new Error('HTTP ' + lib.status + ' library');
        var games = parseLibrary(await lib.text()), hashes = {}, failed = 0;
        for (var i = 0; i < games.length; i++) {
            try { hashes[games[i].slug] = await gameHash(base, games[i]); }
            catch (err) { failed++; logger.info('Game tags: skipped "' + games[i].slug + '": ' + err.message); }
        }
        // أول فحص لازم يكون كامل، وإلا اللعبة الناقصة تنحسب «جديدة» بالفحص الثاني
        if (failed && !db.prepare('SELECT 1 FROM game_versions LIMIT 1').get()) return null;
        return applyVersions(hashes, now || Date.now());
    } finally { _scanning = false; }
}

// ————— النتيجة —————

var _cache = null;
/** { hot: [slug], updated: [slug], added: { slug: وقت النزول } } — added كلها عشان عمر اللعبة، والواجهة تحسب الأيام الثلاث. */
function getTags(now) {
    var t = now || Date.now();
    if (!now && _cache && t - _cache.at < CACHE_MS) return _cache.tags;
    var added = {};
    db.prepare('SELECT slug, added_at FROM game_versions WHERE added_at IS NOT NULL').all().forEach(function (r) { added[r.slug] = r.added_at; });
    var tags = {
        hot: hotGames(t),
        updated: db.prepare('SELECT slug FROM game_versions WHERE updated_at > ? ORDER BY updated_at DESC').all(t - TAG_DAYS * DAY_MS).map(function (r) { return r.slug; }),
        added: added
    };
    if (!now) _cache = { at: t, tags: tags };
    return tags;
}

function start() {
    function sample() {
        try { recordUsage(currentUsage()); } catch (err) { logger.error('Game tags: usage sample failed:', err); }
    }
    function check() {
        try { db.prepare('DELETE FROM game_usage_daily WHERE day <= ?').run(Math.floor(Date.now() / DAY_MS) - HOT_DAYS); } catch (err) { logger.error('Game tags: cleanup failed:', err); }
        scan(SITE_URL).then(function (r) {
            if (r && (r.added.length || r.changed.length)) logger.info('Game tags: new [' + r.added + '] changed [' + r.changed + ']' + (r.mass ? ' (platform-wide, not tagged)' : ''));
        }, function (err) { logger.error('Game tags: scan failed:', err); });
    }
    setInterval(sample, SAMPLE_EVERY_MS).unref();
    setTimeout(check, FIRST_SCAN_MS).unref();
    setInterval(check, SCAN_EVERY_MS).unref();
}

module.exports = {
    start: start, getTags: getTags, scan: scan,
    recordUsage: recordUsage, currentUsage: currentUsage, applyVersions: applyVersions, _files: _files // للاختبارات
};
