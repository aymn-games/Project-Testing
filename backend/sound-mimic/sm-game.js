/**
 * «قلّدها» — منطق المباراة (بدون شبكة، الوقت من deps.now عشان الاختبارات).
 *
 * intro (بداية المباراة: الستارة تنفتح والجمهور يصفّق، وتنتظر المذيع يضغط «ابدأ». بدون وقت) ← الجولات.
 * كل جولة صوت:
 *   count (عد تنازلي، والجوالات تحمّل الصوت) ← listen (الصوت بالبث والجوالات بنفس الوقت، plays مرات)
 *   ← record (الكل يسجّل بنفس الوقت من جواله، ويقدر يعيد؛ ينتهي بدري لو كل المتصلين أرسلوا)
 *   ← collect (التسجيلات اللي بالطريق توصل) ← turn لكل لاعب سجّل: يمشي للمايك (walk)، يشتغل تقليده (clip)،
 *   ويطلع تقييمه (reveal) ← board (ترتيب الجولة) ← الجولة الجاية، وبعد آخر جولة final.
 * المذيع يختصر أي مرحلة بـ endStage(seq).
 *
 * الخصوصية: التسجيلات بالذاكرة بس، وتنحذف كلها مع بداية ترتيب الجولة.
 */
'use strict';

var crypto = require('crypto');
var Score = require('./sm-score');
var LIB = require('./sm-library.json');
var FEAT = require('./sm-features.json');

var COUNT_MS = 3500, GAP_MS = 900, COLLECT_MS = 4000, WALK_MS = 3000, REVEAL_MS = 5200, BOARD_MS = 12000;
var MAX_TAKES = 15;   // حد تسجيلات اللاعب بالجولة (كل تسجيل يكلّف الخادم حساب)

function shuffle(a) { for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)); var t = a[i]; a[i] = a[j]; a[j] = t; } return a; }

/**
 * أصوات المباراة: ما تتكرر لين تخلص الفئة (seen = اللي طلعت بالغرفة، الأقدم أول).
 * «خليط» يوزّع الفئات بالتساوي، ويبدأ بالمقاطع والريأكشنات والمقولات. extra = الأصوات المرفوعة (sm-bank.js).
 * فئة أصواتها أقل من الجولات (مثل المقاطع قبل ما ينرفع شي) تكمّل من الريأكشنات والمقولات.
 */
function pickSounds(n, cat, seen, extra) {
    seen = seen || []; var lib = LIB.concat(extra || []);
    function pool(c) {
        var all = lib.filter(function (s) { return s.cat === c; }).map(function (s) { return s.id; });
        var old = seen.filter(function (id) { return all.indexOf(id) >= 0; });
        return shuffle(all.filter(function (id) { return old.indexOf(id) < 0; })).concat(old);
    }
    function deal(cats, k) {
        var pools = cats.map(pool), out = [];
        while (out.length < k && pools.some(function (p) { return p.length; })) pools.forEach(function (p) { if (p.length && out.length < k) out.push(p.shift()); });
        return out;
    }
    if (cat === 'mix') return deal(shuffle(['clips', 'reactions', 'quotes']).concat(shuffle(['effects', 'animals', 'phrases'])), n);
    var out = pool(cat).slice(0, n);
    return out.length < n ? shuffle(out.concat(deal(shuffle(['reactions', 'quotes']), n - out.length))) : out;
}

/** أقصى طول لتسجيل اللاعب: طول الصوت وشوي زيادة */
function maxTakeMs(s) { return Math.min(8000, Math.round(s.dur * 1000) + 1800); }

/**
 * @param {{id,name,tiktok?}[]} roster
 * @param {object} settings من sm-settings.validate
 * @param {{now, sounds?, seen?, isOnline?, onChange?, bank?: {list(), feat(id)}}} deps
 */
function createGame(roster, settings, deps) {
    deps = deps || {};
    var now = deps.now || Date.now, onChange = deps.onChange || function () { }, isOnline = deps.isOnline || function () { return true; };
    var extra = deps.bank ? deps.bank.list() : [], sounds = deps.sounds || pickSounds(settings.rounds, settings.cat, deps.seen, extra);
    // نسخة من أصوات المباراة وبصماتها: لو انحذف صوت مرفوع بنص المباراة تكمل عادي
    var SND = {}; sounds.forEach(function (id) {
        var s = LIB.concat(extra).filter(function (x) { return x.id === id; })[0]; SND[id] = { s: s, f: FEAT[id] || deps.bank.feat(id) };
    });

    var G = { mid: crypto.randomBytes(6).toString('hex'), startedAt: now(), endedAt: 0, rounds: sounds.length, round: 0, level: settings.level,
        plays: settings.plays, recordMs: settings.recordSec * 1000, sounds: sounds, players: [], stage: null,
        takes: {}, status: {}, tries: {}, queue: [], shown: {}, result: null };
    roster.forEach(addPlayer);

    function addPlayer(p) { if (!G.players.some(function (q) { return q.id === p.id; })) G.players.push({ id: p.id, name: p.name, tiktok: p.tiktok || null, total: 0 }); }
    function has(pid) { return G.players.some(function (p) { return p.id === pid; }); }
    function setStage(k, ms, extra) {
        var t = now();
        G.stage = Object.assign({ k: k, seq: (G.stage ? G.stage.seq : 0) + 1, at: t, ends: ms ? t + ms : 0 }, extra || {});
        onChange();
    }
    function sound() { return SND[G.sounds[G.round - 1]].s; }

    function startRound() { G.round++; G.takes = {}; G.status = {}; G.tries = {}; G.shown = {}; G.queue = []; if (G.round === 1) setStage('intro', 0); else setStage('count', COUNT_MS); }
    function startTurns() { G.queue = shuffle(G.players.filter(function (p) { return G.takes[p.id]; }).map(function (p) { return p.id; })); G.turns = G.queue.length; nextTurn(); }
    function nextTurn() {
        var pid = G.queue.shift();
        while (pid && !has(pid)) pid = G.queue.shift();
        if (!pid) return toBoard();
        var tk = G.takes[pid], t = now(), r = tk.res;
        G.shown[pid] = r;
        setStage('turn', WALK_MS + tk.ms + REVEAL_MS, { pid: pid, res: r, n: G.turns - G.queue.length, of: G.turns, playAt: t + WALK_MS, revealAt: t + WALK_MS + tk.ms });
    }
    function toBoard() {
        // اللي ما وصل دوره (المذيع اختصر) تنحسب نتيجته بعد، واللي ما سجّل صفر
        G.players.forEach(function (p) { var tk = G.takes[p.id]; G.shown[p.id] = tk ? tk.res : null; p.total += tk ? tk.res.score : 0; });
        G.takes = {}; G.queue = [];
        setStage('board', BOARD_MS);
    }
    function finish() {
        G.endedAt = now();
        var top = Math.max.apply(null, G.players.map(function (p) { return p.total; }).concat([0]));
        G.result = { winners: top > 0 ? G.players.filter(function (p) { return p.total === top; }).map(function (p) { return p.id; }) : [],
            ranking: G.players.slice().sort(function (a, b) { return b.total - a.total; }).map(function (p) { return p.id; }) };
        setStage('final', 0);
    }
    function advance() {
        var k = G.stage.k;
        if (k === 'intro') setStage('count', COUNT_MS);
        else if (k === 'count') setStage('listen', G.plays * (Math.round(sound().dur * 1000) + GAP_MS) + 300, { gap: GAP_MS });
        else if (k === 'listen') setStage('record', G.recordMs);
        else if (k === 'record') { setStage('collect', COLLECT_MS); checkCollect(); }
        else if (k === 'collect') startTurns();
        else if (k === 'turn') nextTurn();
        else if (k === 'board') { if (G.round >= G.rounds) finish(); else startRound(); }
    }
    function tick(t) { t = t || now(); if (G.stage && G.stage.ends && t >= G.stage.ends) advance(); }
    function endStage(seq) { if (!G.stage || G.stage.k === 'final' || (seq != null && seq !== G.stage.seq)) return false; advance(); return true; }

    // ---- التسجيل
    function open(round) { return !!G.stage && round === G.round && (G.stage.k === 'record' || G.stage.k === 'collect'); }
    /** حالة اللاعب: rec (يسجّل) · up (تسجيله بالطريق) · idle */
    function setStatus(pid, round, st) {
        if (!open(round) || !has(pid) || ['rec', 'up', 'idle'].indexOf(st) < 0) return false;
        G.status[pid] = st; checkCollect(); return true;
    }
    /** تسجيل كامل (PCM 16-bit، 24kHz): ينحسب تقييمه على طول، والأخير يحل محل اللي قبله. يرجع true أو سبب الرفض */
    function addTake(pid, round, pcm) {
        if (!open(round) || !has(pid)) return 'late';
        G.tries[pid] = (G.tries[pid] || 0) + 1;
        if (G.tries[pid] > MAX_TAKES) return 'tries';
        var ms = Math.round(pcm.length / 2 / Score.SR * 1000);
        if (ms > maxTakeMs(sound()) + 700) return 'long';
        var f = Score.extract(Score.fromPcm16(pcm));
        if (!f) { G.status[pid] = G.takes[pid] ? 'has' : 'idle'; checkCollect(); return 'silent'; }
        G.takes[pid] = { ms: ms, pcm: pcm, res: Score.compare(SND[sound().id].f, f, G.level, !!sound().text) };
        G.status[pid] = 'has';
        checkCollect();
        return true;
    }
    function markDone(pid, round) {
        if (!open(round) || !G.takes[pid]) return false;
        G.status[pid] = 'done'; checkAllDone(); return true;
    }
    function checkAllDone() {
        if (!G.stage) return;
        if (G.stage.k === 'record') {
            var on = G.players.filter(function (p) { return isOnline(p.id); });
            if (on.length && on.every(function (p) { return G.status[p.id] === 'done'; })) advance();
        } else checkCollect();
    }
    // بعد نهاية الوقت: ننتظر بس اللي كان يسجّل أو يرسل
    function checkCollect() {
        if (!G.stage || G.stage.k !== 'collect') return;
        if (!G.players.some(function (p) { return isOnline(p.id) && (G.status[p.id] === 'rec' || G.status[p.id] === 'up'); })) startTurns();
    }
    function removePlayer(pid) {
        if (G.result || !has(pid)) return false;
        G.players = G.players.filter(function (p) { return p.id !== pid; });
        delete G.takes[pid]; delete G.status[pid]; delete G.shown[pid];
        if (G.stage.k === 'turn' && G.stage.pid === pid) nextTurn(); else checkAllDone();
        return true;
    }

    function view(key) {
        var s = sound(), k = G.stage.k, early = k === 'record' || k === 'collect';
        var v = { mid: G.mid, round: G.round, rounds: G.rounds, plays: G.plays, stage: G.stage, startedAt: G.startedAt, endedAt: G.endedAt, result: G.result,
            sound: { id: s.id, cat: s.cat, name: s.name, emoji: s.emoji, text: s.text || null, img: s.img || null, dur: s.dur, env: s.env, maxMs: maxTakeMs(s) },
            players: G.players.map(function (p) {
                return { id: p.id, name: p.name, tiktok: p.tiktok, total: p.total, st: early ? G.status[p.id] || 'idle' : null, res: G.shown[p.id] || null, played: p.id in G.shown };
            }) };
        if (key !== 'host') v.inGame = has(key);
        return v;
    }

    startRound();
    return { G: G, tick: tick, endStage: endStage, setStatus: setStatus, addTake: addTake, markDone: markDone, checkAllDone: checkAllDone, removePlayer: removePlayer, addPlayer: addPlayer, view: view };
}

module.exports = { createGame: createGame, pickSounds: pickSounds, maxTakeMs: maxTakeMs, LIB: LIB,
    COUNT_MS: COUNT_MS, COLLECT_MS: COLLECT_MS, WALK_MS: WALK_MS, REVEAL_MS: REVEAL_MS, BOARD_MS: BOARD_MS };
