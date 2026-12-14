/**
 * «طابق اللون» — منطق المباراة (بدون شبكة، الوقت من deps.now عشان الاختبارات).
 *
 * كل جولة شعار:
 *   count (3 ث عد تنازلي) ← memo (الشعار بألوانه الصحيحة بالجوالات، memoSec)
 *   ← paint (الشعار بدون ألوان، كل لاعب يضبط لون كل منطقة، paintSec؛ ينتهي بدري لو كل
 *     المتصلين ضغطوا «خلصت») ← reveal (نسبة كل لاعب والألوان الصحيحة) ← الجولة الجاية
 *   وبعد آخر جولة: final (الترتيب والفائز، ما لها وقت).
 * المذيع يقدر يختصر أي مرحلة بـ endStage(seq) (زر «التالي» / «إنهاء التلوين»).
 *
 * سرية الألوان: الألوان الصحيحة ما تطلع بـ view() إلا بمرحلة memo و reveal و final،
 * وشاشة المذيع (البث) ما يوصلها الشعار نفسه أبداً — بس اسمه بعد الكشف.
 */
'use strict';

var crypto = require('crypto');
var Color = require('./cm-color');
var LOGOS = require('./cm-images');

// الكشف بدون مؤقت: الانتقال للشعار التالي يدوي من المذيع (زر «الجولة الجاية»)
var COUNT_MS = 3000, REVEAL_MS = 0;
// بعد نهاية الوقت: لون كان بالطريق (آخر سحبة بالجوال) ينقبل خلال هالمدة ويتعدّل حساب صاحبه، فنتيجة كل لاعب هي آخر شي وصله
var LATE_MS = 2000;
// بعد ما تخلص المكتبة: آخر هالعدد من الصور ما ترجع ببداية الدورة الجديدة
var SEEN_KEEP = 30;

function shuffle(a) { for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)); var t = a[i]; a[i] = a[j]; a[j] = t; } return a; }
var BY_ID = {}; LOGOS.forEach(function (l) { BY_ID[l.id] = l; });
function logoById(id) { return Object.prototype.hasOwnProperty.call(BY_ID, id) ? BY_ID[id] : null; }

/**
 * يختار صور المباراة: اللي ما طلعت للمذيع قبل (seen = اللي طلعت له، الأقدم أول) عشوائياً.
 * لو خلصت المكتبة يكمّل من اللي طلعت، ويبعد عن آخرها طلوعاً قدر الإمكان.
 */
function pickLogos(n, seen) {
    seen = (seen || []).filter(function (id) { return !!logoById(id); });
    var fresh = shuffle(LOGOS.filter(function (l) { return seen.indexOf(l.id) < 0; }).map(function (l) { return l.id; }));
    if (fresh.length >= n) return fresh.slice(0, n);
    var keep = Math.max(0, seen.length - SEEN_KEEP);
    return fresh.concat(shuffle(seen.slice(0, keep)), seen.slice(keep)).slice(0, n);
}

/**
 * يضيف صورة لسجل المذيع. لو طلعت له كل صور المكتبة تبدأ دورة جديدة،
 * ونخلي آخر SEEN_KEEP منها بالسجل عشان ما ترجع على طول ببداية الدورة.
 */
function markSeen(seen, id) {
    var ids = (seen || []).filter(function (x) { return x !== id && !!logoById(x); });
    ids.push(id);
    if (ids.length >= LOGOS.length) ids = ids.slice(-SEEN_KEEP);
    return ids;
}

/**
 * @param {{id,name,tiktok?}[]} roster
 * @param {object} settings من cm-settings.validate
 * @param {{now, seen?, logos?, isOnline?, onChange?}} deps
 */
function createGame(roster, settings, deps) {
    deps = deps || {};
    var now = deps.now || Date.now, onChange = deps.onChange || function () { };
    var isOnline = deps.isOnline || function () { return true; };
    var rounds = Math.max(1, Math.min(10, settings.rounds || 5));
    var logos = deps.logos || pickLogos(Math.min(rounds, LOGOS.length), deps.seen);
    rounds = logos.length;

    var G = {
        mid: crypto.randomBytes(6).toString('hex'), startedAt: now(), endedAt: 0,
        rounds: rounds, round: 0, hint: settings.hint === 'outline' ? 'outline' : 'gray',
        level: Color.LEVELS[settings.level] ? settings.level : 'normal', ref: settings.ref === 'show' ? 'show' : 'memory',
        memoMs: settings.memoSec * 1000, paintMs: settings.paintSec * 1000,
        logos: logos, players: [], stage: null, paint: {}, done: {}, last: {}, result: null
    };
    roster.forEach(addPlayer);

    function addPlayer(p) {
        if (G.players.some(function (q) { return q.id === p.id; })) return;
        G.players.push({ id: p.id, name: p.name, tiktok: p.tiktok || null, total: 0, scores: [] });
    }
    function setStage(k, ms) {
        var t = now();
        G.stage = { k: k, seq: (G.stage ? G.stage.seq : 0) + 1, at: t, ends: ms ? t + ms : 0 };
        onChange();
    }
    function logo() { return logoById(G.logos[G.round - 1]); }

    function startRound() {
        G.round++; G.paint = {}; G.done = {}; G.last = {};
        setStage('count', COUNT_MS);
    }
    // نتيجة الجولة لكل لاعب من آخر ألوان وصلت منه، ضغط «خلصت» أو لا
    function scoreOne(p) {
        var lg = logo(), mine = G.paint[p.id] || {}, old = G.last[p.id];
        var r = Color.logoScore(lg.regions, mine, Color.LEVELS[G.level]);
        if (!Object.keys(mine).length) r.score = 0;
        G.last[p.id] = r;
        p.scores[G.round - 1] = r.score;
        p.total = Math.round((p.total - (old ? old.score : 0) + r.score) * 10) / 10;
    }
    function scoreRound() { G.players.forEach(scoreOne); }
    function finish() {
        G.endedAt = now();
        var top = Math.max.apply(null, G.players.map(function (p) { return p.total; }).concat([0]));
        G.result = {
            winners: top > 0 ? G.players.filter(function (p) { return p.total === top; }).map(function (p) { return p.id; }) : [],
            ranking: G.players.slice().sort(function (a, b) { return b.total - a.total; }).map(function (p) { return p.id; })
        };
        setStage('final', 0);
    }
    function advance() {
        var k = G.stage.k;
        if (k === 'count') { if (G.ref === 'show') setStage('paint', G.paintMs); else setStage('memo', G.memoMs); }
        else if (k === 'memo') setStage('paint', G.paintMs);
        else if (k === 'paint') { scoreRound(); setStage('reveal', REVEAL_MS); }
        else if (k === 'reveal') { if (G.round >= G.rounds) finish(); else startRound(); }
    }

    function tick(t) {
        t = t || now();
        if (G.stage && G.stage.ends && t >= G.stage.ends) advance();
    }
    /** المذيع يختصر المرحلة الحالية (seq يمنع ضغطتين تتخطى مرحلتين). */
    function endStage(seq) {
        if (!G.stage || G.stage.k === 'final' || (seq != null && seq !== G.stage.seq)) return false;
        advance(); return true;
    }

    /** لون منطقة وحدة. يرجع false لو مو وقته أو قيمة غلط. */
    function paint(pid, round, r, c) {
        var late = !!G.stage && G.stage.k === 'reveal' && now() - G.stage.at <= LATE_MS;
        if (!G.stage || !(G.stage.k === 'paint' || late) || round !== G.round || G.done[pid]) return false;
        var pl = G.players.filter(function (p) { return p.id === pid; })[0];
        if (!pl) return false;
        var lg = logo(); r = Number(r);
        if (!(r >= 0 && r < lg.regions.length && Math.floor(r) === r)) return false;
        var hex = Color.normHex(c); if (!hex) return false;
        (G.paint[pid] = G.paint[pid] || {})[r] = hex;
        if (late) { scoreOne(pl); onChange(); }
        return true;
    }
    function markDone(pid, round) {
        if (!G.stage || G.stage.k !== 'paint' || round !== G.round || G.done[pid]) return false;
        if (!G.players.some(function (p) { return p.id === pid; })) return false;
        G.done[pid] = true;
        checkAllDone();
        return true;
    }
    /** اللاعب يرجع يعدّل بعد «خلصت» ما دام وقت التلوين باقي. */
    function unmarkDone(pid, round) {
        if (!G.stage || G.stage.k !== 'paint' || round !== G.round || !G.done[pid]) return false;
        delete G.done[pid];
        return true;
    }
    /** المذيع طرد لاعب: يطلع من الترتيب والنتيجة كلها (الطالع بنفسه يبقى بمجموعه). بعد النهاية ما يتغير شي. */
    function removePlayer(pid) {
        if (G.result || !G.players.some(function (p) { return p.id === pid; })) return false;
        G.players = G.players.filter(function (p) { return p.id !== pid; });
        delete G.paint[pid]; delete G.done[pid]; delete G.last[pid];
        checkAllDone();
        return true;
    }
    function checkAllDone() {
        if (!G.stage || G.stage.k !== 'paint') return;
        var online = G.players.filter(function (p) { return isOnline(p.id); });
        if (online.length && online.every(function (p) { return G.done[p.id]; })) advance();
    }

    function view(key) {
        var k = G.stage ? G.stage.k : null, lg = logo(), host = key === 'host';
        var showScores = k === 'reveal' || k === 'final';
        var v = {
            mid: G.mid, round: G.round, rounds: G.rounds, hint: G.hint, level: G.level, ref: G.ref, stage: G.stage, startedAt: G.startedAt, endedAt: G.endedAt,
            players: G.players.map(function (p) {
                var mine = G.paint[p.id];
                return { id: p.id, name: p.name, tiktok: p.tiktok, total: p.total, done: !!G.done[p.id], painted: mine ? Object.keys(mine).length : 0,
                    last: showScores && G.last[p.id] ? G.last[p.id].score : null };
            }),
            result: G.result
        };
        if (lg) {
            var n = lg.regions.length;
            if (host) {
                // شاشة البث: لوحة كل لاعب عليها الشعار بألوانه هو وقت التلوين (بدون الألوان الصحيحة)،
                // والألوان الصحيحة بس بالكشف والنهاية. وقت الحفظ ما يطلع الشعار بالبث
                v.logo = { n: n, name: showScores ? lg.name : null };
                if (k === 'paint' || showScores) {
                    v.logo.svg = lg.svg;
                    v.logo.hints = G.hint === 'gray' ? lg.regions.map(function (r) { return Color.grayOf(r.c); }) : null;
                    if (showScores) v.logo.colors = lg.regions.map(function (r) { return r.c; });
                    v.players.forEach(function (p) { p.paint = G.paint[p.id] || {}; });
                }
            }
            else if (k === 'count') v.logo = { n: n };
            else if (k === 'paint') {
                v.logo = { n: n, svg: lg.svg, hints: G.hint === 'gray' ? lg.regions.map(function (r) { return Color.grayOf(r.c); }) : null };
                if (G.ref === 'show') { v.logo.name = lg.name; v.logo.colors = lg.regions.map(function (r) { return r.c; }); }   // الشعار الأصلي ظاهر فوق
            }
            else v.logo = { n: n, name: lg.name, svg: lg.svg, colors: lg.regions.map(function (r) { return r.c; }) };
        }
        if (!host) {
            // الجوال: بيانات كل اللاعبين ما يحتاجها إلا بالنهاية (أول 10 وهو)، فالرسالة تبقى خفيفة مع الغرف الكبيرة
            v.count = v.players.length;
            v.players = k === 'final' && G.result ? v.players.filter(function (p) { return p.id === key || G.result.ranking.indexOf(p.id) < 10; }) : [];
            if (G.result) v.result = { winners: G.result.winners, ranking: G.result.ranking.slice(0, 10) };
            // بعد التلوين: نتيجة الجولة لكل اللاعبين (الاسم ونسبة الجولة والمجموع بس، بدون التلوين) مرتبة من الأعلى
            if (k === 'reveal') v.board = G.players.filter(function (p) { return G.last[p.id]; })
                .map(function (p) { return { id: p.id, name: p.name, last: G.last[p.id].score, total: p.total }; })
                .sort(function (a, b) { return b.last - a.last || b.total - a.total; });
            var me = G.players.filter(function (p) { return p.id === key; })[0];
            v.me = me ? { inGame: true, paint: G.paint[key] || {}, done: !!G.done[key], last: showScores ? G.last[key] || null : null, total: me.total } : { inGame: false };
            // مركزه بالنهاية حتى لو برا أول 10 (المتعادلين بنفس المركز)
            if (me && G.result) v.me.pos = 1 + G.players.filter(function (q) { return q.total > me.total; }).length;
        }
        return v;
    }

    startRound();
    return { G: G, tick: tick, endStage: endStage, paint: paint, markDone: markDone, unmarkDone: unmarkDone, checkAllDone: checkAllDone, removePlayer: removePlayer, addPlayer: addPlayer, view: view };
}

module.exports = { createGame: createGame, pickLogos: pickLogos, markSeen: markSeen, logoById: logoById, SEEN_KEEP: SEEN_KEEP, COUNT_MS: COUNT_MS, REVEAL_MS: REVEAL_MS, LATE_MS: LATE_MS, LOGOS: LOGOS };
