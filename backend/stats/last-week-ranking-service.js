/**
 * AGP LAST WEEK RANKING — تصنيف «الأسبوع الماضي» المحفوظ.
 *
 * التصنيف الأسبوعي (توب الاستريمرز بالساعات، توب اللاعبين بالفوز) يتصفر
 * كل سبت 12:00 ص بتوقيت السعودية (getRankingPeriodStart بـauth-service)،
 * والقوائم العامة تعرض الأسبوع الحالي بس. هنا نحفظ نتيجة الأسبوع اللي
 * خلص كما هي بجدول ranking_snapshots، صف واحد لكل أسبوع، عشان تتعرض
 * بتبويب «الأسبوع الماضي» وما تتغير بعدها (حتى لو تغيّر اسم أو صورة).
 *
 * الحفظ كسول: أول طلب بعد بداية الأسبوع الجديد يحسب الفترة اللي قبله
 * [بدايتها، بداية الأسبوع الحالي) من نفس الجداول المؤرخة اللي يحسب منها
 * التصنيف الحالي، ويخزنها. الطلبات اللي بعده تقرأ الصف المحفوظ بس.
 * وعشان البيانات مؤرخة، أول تشغيل يحفظ الأسبوع الماضي مباشرة بدون انتظار.
 *
 * لو الأدمن صفّر التصنيف بنص الأسبوع (streamer_ranking_reset_at)، الفترة
 * السابقة تنتهي عند لحظة التصفير.
 */

'use strict';

var db = require('../db/database');
var authService = require('../auth/auth-service');
var pointsService = require('../points/points-service');

var RIYADH_OFFSET_MS = 3 * 60 * 60 * 1000;
var DAY_MS = 24 * 60 * 60 * 1000;
var SATURDAY = 6; // getUTCDay()
var SNAPSHOT_LIMIT = 10;

function now() { return Date.now(); }

/** بداية الأسبوع (سبت 12:00 ص بتوقيت السعودية) اللي فيه اللحظة ms — بدون تصفير الأدمن. */
function weekStartOf(ms) {
    var riyadh = new Date(ms + RIYADH_OFFSET_MS);
    var riyadhMidnight = Date.UTC(riyadh.getUTCFullYear(), riyadh.getUTCMonth(), riyadh.getUTCDate());
    var daysSinceSaturday = (riyadh.getUTCDay() - SATURDAY + 7) % 7;
    return riyadhMidnight - daysSinceSaturday * DAY_MS - RIYADH_OFFSET_MS;
}

/**
 * الفترة اللي خلصت قبل الفترة الحالية.
 * @returns {{start: number, end: number}}
 */
function previousPeriod(nowMs) {
    var end = authService.getRankingPeriodStart(nowMs || now());
    var start = weekStartOf(end - 1);
    var row = db.prepare("SELECT value FROM app_settings WHERE key = 'streamer_ranking_reset_at'").get();
    var resetAt = row ? Number(row.value) || 0 : 0;
    if (resetAt > start && resetAt < end) start = resetAt;
    return { start: start, end: end };
}

function computeSnapshot(period) {
    return {
        streamers: authService.computeTopStreamersByHours(SNAPSHOT_LIMIT, period.start, period.end),
        players: pointsService.getTopPlayersByWins(SNAPSHOT_LIMIT, period.start, period.end)
    };
}

/**
 * تصنيف الأسبوع الماضي — يحفظه أول مرة ويرجع المحفوظ بعدها.
 * @returns {{periodStart: number, periodEnd: number, streamers: Array, players: Array, savedAt: number}}
 */
/** صف الفترة المحفوظ، ويحسبه ويحفظه لو ما انحفظ (فترة منتهية بس). */
function ensureSnapshot(period) {
    var row = db.prepare('SELECT period_end, data, created_at FROM ranking_snapshots WHERE period_start = ?').get(period.start);
    if (!row) {
        var data = computeSnapshot(period);
        db.prepare('INSERT OR IGNORE INTO ranking_snapshots (period_start, period_end, data, created_at) VALUES (?, ?, ?, ?)')
            .run(period.start, period.end, JSON.stringify(data), now());
        row = db.prepare('SELECT period_end, data, created_at FROM ranking_snapshots WHERE period_start = ?').get(period.start);
    }
    return row;
}

var MAX_BACKFILL_WEEKS = 260;

/**
 * يتأكد إن كل أسبوع منتهي له صف محفوظ — الحفظ الكسول يفوّت الأسبوع اللي ما أحد
 * طلب فيه «الأسبوع الماضي». يرجع لين أول بث مسجّل (حتى قبل تصفير التصنيف
 * streamer_ranking_reset_at — عشان ألقاب التوب القديمة تنحسب). البيانات مؤرخة،
 * فحساب أسبوع قديم الحين يطلع نفس نتيجته وقتها.
 * الأسبوع اللي انقسم بالتصفير: يُحفظ الجزء اللي بعد التصفير بس (هو الرسمي)،
 * والجزء اللي قبله يتخطّى عشان ما ينحسب نفس الأسبوع مرتين.
 * يستخدمه عدّاد أبطال التوب (live-cards/champions-service.js).
 */
function ensureAllSnapshots(nowMs) {
    var end = authService.getRankingPeriodStart(nowMs || now());
    var row = db.prepare("SELECT value FROM app_settings WHERE key = 'streamer_ranking_reset_at'").get();
    var resetAt = row ? Number(row.value) || 0 : 0;
    var first = db.prepare('SELECT MIN(started_at) AS t FROM broadcasts').get();
    var earliest = Math.min((first && first.t) || end, resetAt || end);
    for (var i = 0; i < MAX_BACKFILL_WEEKS && end > earliest; i++) {
        var weekStart = weekStartOf(end - 1);
        if (end === resetAt && weekStart < resetAt) { end = weekStart; continue; } // جزء ما قبل التصفير من أسبوعه
        var start = resetAt > weekStart && resetAt < end ? resetAt : weekStart;
        ensureSnapshot({ start: start, end: end });
        end = start;
    }
}

/*
 * الآيدي الحالي لصف محفوظ. الصف ينحفظ بالآيدي اللي كان وقتها، والآيدي يتغيّر
 * (كود آيدي مميز، أو من البروفايل، أو الأدمن) — فنرجع لصاحبه الحين بهويته الثابتة:
 * يوزر تيك توك الموثّق للاستريمرز، واسم الحساب للاعبين. كذا ما يضيع على
 * أحد لقبه بعد ما يغيّر آيديه، وما ياخذه اللي أخذ آيديه القديم.
 * يرجع null لو ما عرفنا صاحبه والآيدي المحفوظ صار لحساب ثاني.
 */
function currentCustomId(row, kind) {
    if (!row) return null;
    var saved = row.customId || null, u = null;
    try {
        if (kind === 'streamers' && row.tiktokUsername) {
            var list = db.prepare('SELECT custom_id FROM users WHERE tiktok_verified = 1 AND tiktok_username = ? COLLATE NOCASE').all(String(row.tiktokUsername));
            u = list.filter(function (x) { return x.custom_id === saved; })[0] || list[0] || null;
        } else if (kind === 'players' && row.username) {
            u = db.prepare('SELECT custom_id FROM users WHERE username = ?').get(String(row.username)) || null;
        }
    } catch (err) { u = null; }
    if (u) return u.custom_id || null;
    if (saved && db.prepare('SELECT 1 FROM users WHERE custom_id = ?').get(saved)) return null;
    return saved;
}

function withCurrentIds(rows, kind) {
    return (rows || []).map(function (r) {
        var id = currentCustomId(r, kind);
        return id === (r.customId || null) ? r : Object.assign({}, r, { customId: id });
    });
}

function getLastWeekRanking(nowMs) {
    var period = previousPeriod(nowMs);
    var row = ensureSnapshot(period);
    var saved = JSON.parse(row.data);
    return {
        periodStart: period.start,
        periodEnd: row.period_end,
        streamers: withCurrentIds(saved.streamers, 'streamers'),
        players: withCurrentIds(saved.players, 'players'),
        savedAt: row.created_at
    };
}

module.exports = {
    getLastWeekRanking: getLastWeekRanking,
    ensureAllSnapshots: ensureAllSnapshots,
    currentCustomId: currentCustomId,
    previousPeriod: previousPeriod,
    weekStartOf: weekStartOf
};
