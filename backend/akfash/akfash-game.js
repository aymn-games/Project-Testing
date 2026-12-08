/**
 * «أكفش» — منطق المباراة كامل بدون أي شي خاص بالشبكة (الخادم هو المرجع لكل شي).
 *
 * createGame(roster, settings, deps)
 *   roster: [{id, name, tiktok?}] · settings: akfash-settings.validate(...)
 *   deps: { now(), rand(n)→0..n-1, log(msg), isOnline(id)→bool, onChange(), deck? }
 *   → { G, view(key), answer(pid, msg), tick(now), add(player), remove(pid), endStage(seq) }
 *
 * الكروت: المجموعة الرياضية تنبني مرة وحدة (akfash-deck.FULL_DECK)، وكل مباراة تخلط
 * ترتيبها بـ Fisher-Yates وتاخذ أول deckSize كرت (مجموعة فرعية صحيحة). أول الكروت
 * للاعبين (كرت مختلف لكل واحد)، والباقي كومة الكروت المركزية. الكرت المركزي المستعمل
 * يروح للمرمى، ولما تخلص الكومة يتخلط المرمى ويرجع كومة — بدون كروت اللاعبين.
 *
 * الجولة: intro (استعداد) ← play (البحث) ← reveal (كشف رمز كل لاعب) ← الجولة الجاية أو over.
 * الإجابة الصحيحة لكل لاعب = getCommonSymbol(كرته، الكرت المركزي)، تنحسب بالخادم وما
 * توصل لأي شاشة قبل مرحلة reveal. لو كرتين طلع بينهم أكثر من رمز أو ولا رمز (ما يصير
 * رياضياً) الجولة تتوقف (stage 'error') وينسجّل الخطأ، وتكمل المباراة بجولة جديدة.
 *
 * الأنماط:
 *   race  — التحدي الجماعي: أول إجابة صحيحة تقفل الجولة وتاخذ النقطة (القفل متزامن بنفس
 *           الاستدعاء، فما يمكن فائزين بنفس الجولة).
 *   duel  — المواجهات: القرعة تختار duelSize لاعبين (الأقل مشاركة أول، بعدالة)، وبس هم يجاوبون.
 *   timed — التحدي الزمني: كل لاعب يلقى رمزه بالوقت ياخذ نقطة، ويتسجّل زمن استجابته.
 */
'use strict';

var crypto = require('crypto');
var Deck = require('./akfash-deck');
var Layout = require('./akfash-layout');
var Arabic = require('./akfash-arabic');
var Symbols = require('./akfash-symbols');

var INTRO_MS = 3000, FIRST_INTRO_MS = 4000, REVEAL_MS = 5000, ERROR_MS = 2500;
// منع الإرسال الآلي: أقل فرق بين إجابتين، ودلو رموز (سعة 4، يتعبى 2 بالثانية)، وتجميد قصير لو تعدّى
var RATE = { minGapMs: 250, burst: 4, perSec: 2, blockMs: 1500 };
var FEED_KEEP = 30;

function rid() { return crypto.randomBytes(6).toString('hex'); }

function createGame(roster, settings, deps) {
    deps = deps || {};
    var now = deps.now || Date.now;
    var rand = deps.rand || Deck.randInt;
    var log = deps.log || function () { };
    var isOnline = deps.isOnline || function () { return true; };
    var onChange = deps.onChange || function () { };
    var S = settings;

    // ---------------------------------------------------------------- الكروت
    // deps.deck للاختبارات فقط (مثلاً مجموعة خربانة عشان نتأكد إن الجولة تتوقف)
    var base = deps.deck || Deck.FULL_DECK;
    var order = Deck.shuffle(base.map(function (_, i) { return i; }), rand).slice(0, S.deckSize);
    var cards = order.map(function (i) { return base[i]; });   // كروت هالمباراة (فهارس محلية)
    var draw = [], discard = [], center = -1;

    var G = {
        mid: rid(), mode: S.mode, settings: S, startedAt: now(), endedAt: 0,
        players: [], stage: { k: 'intro', seq: 0, at: now(), ends: 0 },
        n: 0, total: S.rounds, round: null, feed: [], result: null, errors: 0, deckSize: cards.length
    };
    var hands = {};          // pid → فهرس الكرت
    var pending = [];        // لاعبين دخلوا وقت المباراة ينتظرون كرت بالجولة الجاية
    var picks = {};          // المواجهات: كم مرة انختار كل لاعب، وآخر جولة

    function mkPlayer(p) {
        return { id: p.id, name: p.name, tiktok: p.tiktok || null, score: 0, correct: 0, wrong: 0, totalMs: 0, best: 0, joinedRound: G.n,
            lockUntil: 0, rl: { tokens: RATE.burst, at: now(), last: 0, blockUntil: 0 } };
    }
    function player(id) { for (var i = 0; i < G.players.length; i++) if (G.players[i].id === id) return G.players[i]; return null; }

    // توزيع: أول الكروت للاعبين، والباقي كومة مركزية مخلوطة
    var nextCard = 0;
    roster.forEach(function (p) {
        if (nextCard >= cards.length - 1) return;   // ما يصير (الإعدادات تحد عدد اللاعبين)
        G.players.push(mkPlayer(p)); hands[p.id] = nextCard++;
    });
    for (var c = nextCard; c < cards.length; c++) draw.push(c);
    draw = Deck.shuffle(draw, rand);

    /** الكروت النشطة (بأيدي اللاعبين + المركزي) لازم تكون كلها مختلفة */
    function activeOk() {
        var seen = {}, list = Object.keys(hands).map(function (k) { return hands[k]; });
        if (center >= 0) list.push(center);
        for (var i = 0; i < list.length; i++) { if (seen[list[i]]) return false; seen[list[i]] = 1; }
        return true;
    }
    function isActive(ci) {
        if (ci === center) return true;
        for (var k in hands) if (hands[k] === ci) return true;
        return false;
    }
    /** يسحب كرت من الكومة، ولو خلصت يخلط المرمى ويرجعه كومة (بدون أي كرت نشط) */
    function drawCard() {
        if (!draw.length) {
            draw = Deck.shuffle(discard.filter(function (ci) { return !isActive(ci); }), rand);
            discard = [];
            if (draw.length) log('Akfash: reshuffled ' + draw.length + ' used center cards');
        }
        while (draw.length) { var ci = draw.pop(); if (!isActive(ci)) return ci; }
        return -1;
    }
    function release(ci) { if (ci >= 0 && discard.indexOf(ci) < 0 && draw.indexOf(ci) < 0) discard.push(ci); }

    // ---------------------------------------------------------------- الجولات
    function stage(k, ms) {
        var t = now();
        G.stage = { k: k, seq: G.stage.seq + 1, at: t, ends: ms ? t + ms : 0 };
        onChange();
    }

    /** المواجهات: الأقل مشاركة أول، ثم الأقدم مشاركة، ثم القرعة — المتصل أولى من المنقطع */
    function pickDuel() {
        var k = Math.min(S.duelSize, G.players.length);
        var pool = G.players.filter(function (p) { return isOnline(p.id) && hands[p.id] != null; });
        if (pool.length < k) pool = G.players.filter(function (p) { return hands[p.id] != null; });
        var ranked = Deck.shuffle(pool, rand).sort(function (a, b) {
            var pa = picks[a.id] || { n: 0, last: -1 }, pb = picks[b.id] || { n: 0, last: -1 };
            return pa.n - pb.n || pa.last - pb.last;
        });
        var out = ranked.slice(0, k).map(function (p) { return p.id; });
        out.forEach(function (id) { var r = picks[id] || (picks[id] = { n: 0, last: -1 }); r.n++; r.last = G.n; });
        return out;
    }

    function startRound() {
        // اللي دخلوا وقت المباراة ياخذون كروتهم الحين
        pending = pending.filter(function (p) {
            if (player(p.id)) return false;
            var ci = drawCard();
            if (ci < 0) return true;
            var np = mkPlayer(p); np.joinedRound = G.n + 1;
            G.players.push(np); hands[p.id] = ci;
            return false;
        });
        if (center >= 0) release(center);
        center = drawCard();
        G.n++;
        var R = { id: rid(), n: G.n, center: center, centerLayout: null, answers: {}, eligible: [], closed: false, winners: [], hits: {}, tried: {}, playAt: 0, endedBy: null, error: null };
        G.round = R;
        if (center < 0 || !activeOk()) return roundError(R, center < 0 ? 'no center card available' : 'active cards are not unique');
        try {
            G.players.forEach(function (p) { if (hands[p.id] != null) R.answers[p.id] = Deck.getCommonSymbol(cards[hands[p.id]], cards[center]); });
        } catch (err) {
            return roundError(R, err.message);
        }
        R.centerLayout = Layout.layoutCard(cards[center], G.mid + ':c:' + R.id);
        R.eligible = G.mode === 'duel' ? pickDuel() : G.players.filter(function (p) { return hands[p.id] != null; }).map(function (p) { return p.id; });
        stage('intro', G.n === 1 ? FIRST_INTRO_MS : INTRO_MS);
    }
    function roundError(R, why) {
        R.error = why; G.errors++;
        log('Akfash: round ' + R.n + ' of match ' + G.mid + ' stopped: ' + why);
        stage('error', ERROR_MS);
    }
    function play() { G.round.playAt = now(); stage('play', S.roundSec * 1000); }

    function closeRound(by) {
        var R = G.round;
        if (!R || G.stage.k !== 'play') return;
        R.closed = true; R.endedBy = by;
        stage('reveal', REVEAL_MS);
    }

    /** بعد الكشف: تبديل الكروت حسب الإعداد، ثم الجولة الجاية أو نهاية المباراة */
    function afterReveal() {
        var R = G.round;
        if (S.playerCards === 'winner' && R && R.winners.length && G.mode !== 'timed') {
            // الفائز ياخذ الكرت المركزي، وكرته القديم يروح للمرمى
            var w = R.winners[0];
            if (hands[w] != null) { release(hands[w]); hands[w] = center; center = -1; }
        } else if (S.playerCards === 'winner' && R && G.mode === 'timed') {
            // بالتحدي الزمني: أسرع واحد لقى رمزه ياخذ الكرت المركزي
            var fastest = Object.keys(R.hits).sort(function (a, b) { return R.hits[a] - R.hits[b]; })[0];
            if (fastest && hands[fastest] != null) { release(hands[fastest]); hands[fastest] = center; center = -1; }
        } else if (S.playerCards === 'all') {
            // كروت جديدة للكل: الكروت القديمة ترجع للمرمى أول، وكل لاعب ياخذ كرت غير نشط
            var ids = Object.keys(hands);
            ids.forEach(function (id) { release(hands[id]); delete hands[id]; });
            ids.forEach(function (id) { var ci = drawCard(); if (ci >= 0) hands[id] = ci; });
        }
        if (isOver()) return finish();
        startRound();
    }
    function isOver() {
        if (G.n >= G.total) return true;
        if (S.targetScore > 0 && G.players.some(function (p) { return p.score >= S.targetScore; })) return true;
        return G.players.length === 0;
    }

    function avg(p) { return p.correct ? Math.round(p.totalMs / p.correct) : 0; }
    function finish() {
        G.endedAt = now();
        var ranking = G.players.slice().sort(function (a, b) {
            return b.score - a.score || (avg(a) || 1e12) - (avg(b) || 1e12) || a.name.localeCompare(b.name);
        });
        var top = ranking.length ? ranking[0].score : 0;
        var fast = G.players.filter(function (p) { return p.correct > 0; }).sort(function (a, b) { return avg(a) - avg(b); })[0] || null;
        var points = {};
        G.players.forEach(function (p) { points[p.id] = p.score; });
        G.result = {
            winners: top > 0 ? ranking.filter(function (p) { return p.score === top; }).map(function (p) { return p.id; }) : [],
            ranking: ranking.map(function (p) { return { id: p.id, name: p.name, score: p.score, correct: p.correct, wrong: p.wrong, avgMs: avg(p), best: p.best }; }),
            fastest: fast ? { id: fast.id, name: fast.name, avgMs: avg(fast), best: fast.best } : null,
            points: points, rounds: G.n
        };
        stage('over', 0);
    }

    function tick(t) {
        t = t || now();
        var st = G.stage;
        if (!st.ends || t < st.ends) return;
        if (st.k === 'intro') return play();
        if (st.k === 'play') return closeRound('time');
        if (st.k === 'reveal' || st.k === 'error') return afterReveal();
    }

    /** المضيف يتخطى المرحلة الحالية (seq يمنع ضغطة متأخرة تتخطى مرحلة ثانية) */
    function endStage(seq) {
        if (seq != null && Number(seq) !== G.stage.seq) return;
        var k = G.stage.k;
        if (k === 'intro') play();
        else if (k === 'play') closeRound('host');
        else if (k === 'reveal' || k === 'error') afterReveal();
    }

    // ---------------------------------------------------------------- الإجابات
    function feed(item) { G.feed.push(item); if (G.feed.length > FEED_KEEP) G.feed.shift(); }

    function rateOk(p, t) {
        var rl = p.rl;
        if (t < rl.blockUntil) return false;
        rl.tokens = Math.min(RATE.burst, rl.tokens + (t - rl.at) / 1000 * RATE.perSec); rl.at = t;
        if (t - rl.last < RATE.minGapMs || rl.tokens < 1) { rl.blockUntil = t + RATE.blockMs; return false; }
        rl.tokens -= 1; rl.last = t;
        return true;
    }

    /**
     * إجابة لاعب. pid من جلسة الاتصال بالخادم (مو من الرسالة).
     * msg: { roundId, symbolId } (ضغط) أو { roundId, answerText } (كتابة)
     * @returns {{ok:true, correct:boolean, symbolId?:number, ms?:number, lockUntil?:number}|{err:string, msg:string}}
     */
    function answer(pid, msg) {
        var t = now(), R = G.round, p = player(pid);
        msg = msg || {};
        if (!p) return { err: 'not-player', msg: 'أنت مو مشارك بهالمباراة' };
        if (!R || String(msg.roundId || '') !== R.id) return { err: 'stale', msg: 'هالإجابة من جولة سابقة' };
        if (G.stage.k !== 'play') return { err: 'not-active', msg: G.stage.k === 'intro' ? 'الجولة ما بدأت للحين' : 'الجولة انقفلت' };
        if (R.eligible.indexOf(pid) < 0) return { err: 'not-eligible', msg: 'هالجولة مو دورك' };
        if (R.closed) return { err: 'closed', msg: 'سبقك أحد' };
        if (R.hits[pid] != null) return { err: 'done', msg: 'لقيت رمزك بهالجولة' };
        if (t < p.lockUntil) return { err: 'locked', msg: 'استنى شوي.. عقوبة الإجابة الغلط', lockUntil: p.lockUntil };
        var hasSym = msg.symbolId != null && msg.symbolId !== '', hasText = typeof msg.answerText === 'string';
        if (hasSym === hasText) return { err: 'bad', msg: 'إجابة غير صالحة' };
        if (hasSym && S.answerMode === 'text') return { err: 'mode', msg: 'الإجابة بالكتابة بس' };
        if (hasText && S.answerMode === 'tap') return { err: 'mode', msg: 'الإجابة بالضغط بس' };
        if (!rateOk(p, t)) return { err: 'rate', msg: 'بشويش! لا تضغط بسرعة كذا' };

        var sym;
        if (hasText) {
            sym = Arabic.matchAnswer(msg.answerText);
            if (sym == null) return { err: 'unknown', msg: 'ما عرفنا هالاسم، جرّب اسم ثاني' };
        } else {
            sym = Number(msg.symbolId);
            if (!(sym >= 0 && sym < Deck.SYMBOLS && Math.floor(sym) === sym)) return { err: 'bad', msg: 'رمز غير صالح' };
        }
        var tried = R.tried[pid] || (R.tried[pid] = []);
        if (tried.indexOf(sym) >= 0) return { err: 'duplicate', msg: 'جرّبت هالرمز قبل' };
        tried.push(sym);

        if (sym !== R.answers[pid]) {
            p.wrong++;
            if (S.penaltySec > 0) p.lockUntil = t + S.penaltySec * 1000;
            onChange();
            return { ok: true, correct: false, symbolId: sym, lockUntil: p.lockUntil };
        }
        // صح — كل اللي تحت متزامن بنفس الاستدعاء، فأول إجابة توصل الخادم هي اللي تقفل الجولة
        var ms = Math.max(0, t - R.playAt);
        R.hits[pid] = ms;
        p.score++; p.correct++; p.totalMs += ms; if (!p.best || ms < p.best) p.best = ms;
        feed({ r: R.n, id: pid, ms: ms });
        if (G.mode === 'timed') {
            var waiting = R.eligible.filter(function (id) { return R.hits[id] == null && player(id) && isOnline(id); });
            if (!waiting.length) closeRound('all');
            else onChange();
        } else {
            R.winners = [pid];
            closeRound('win');
        }
        return { ok: true, correct: true, symbolId: sym, ms: ms };
    }

    // ---------------------------------------------------------------- اللاعبين
    /** لاعب دخل الغرفة وقت المباراة: ياخذ كرت بأول جولة جاية (لو فيه كرت متاح) */
    function add(p) {
        if (player(p.id) || pending.some(function (q) { return q.id === p.id; }) || G.stage.k === 'over') return;
        pending.push({ id: p.id, name: p.name, tiktok: p.tiktok || null });
        onChange();
    }
    /** لاعب طلع من الغرفة: كرته يرجع للمرمى، ولو كان آخر واحد بمواجهة الجولة تنقفل */
    function remove(pid) {
        pending = pending.filter(function (q) { return q.id !== pid; });
        var p = player(pid);
        if (!p) return;
        G.players = G.players.filter(function (q) { return q.id !== pid; });
        if (hands[pid] != null) { release(hands[pid]); delete hands[pid]; }
        var R = G.round;
        if (R) {
            R.eligible = R.eligible.filter(function (id) { return id !== pid; });
            delete R.answers[pid];
            if (G.stage.k === 'play' && !R.closed) {
                var open = R.eligible.filter(function (id) { return R.hits[id] == null; });
                if (!open.length) closeRound('left');
            }
        }
        if (!G.players.length && G.stage.k !== 'over') finish();
        onChange();
    }
    function rename(pid, name) { var p = player(pid); if (p) p.name = name; }

    // ---------------------------------------------------------------- العرض
    function pub(p) {
        return { id: p.id, name: p.name, score: p.score, correct: p.correct, wrong: p.wrong, avgMs: avg(p), best: p.best, hasCard: hands[p.id] != null };
    }
    var symName = function (id) { var s = Symbols.SYMBOLS[id]; return s ? s.nameAr : ''; };
    var layoutMemo = {};
    /** توزيع كرت اللاعب ثابت طول ما الكرت معه (نفس البذرة = نفس المواضع) */
    function handLayout(ci) { return layoutMemo[ci] || (layoutMemo[ci] = Layout.layoutCard(cards[ci], G.mid + ':p:' + order[ci])); }

    /**
     * اللي تشوفه كل شاشة. key = 'host' أو رقم لاعب.
     * الإجابات (answers) والأسماء ما تطلع إلا بمرحلة reveal/over.
     */
    function view(key) {
        var R = G.round, st = G.stage, open = st.k === 'reveal' || st.k === 'over' || st.k === 'error';
        var v = {
            mid: G.mid, mode: G.mode, n: G.n, total: G.total, target: S.targetScore, answerMode: S.answerMode, penaltySec: S.penaltySec,
            sound: S.sound, roundSec: S.roundSec, deckSize: G.deckSize, playerCards: S.playerCards,
            stage: { k: st.k, seq: st.seq, ends: st.ends, at: st.at },
            players: G.players.map(pub), waiting: pending.map(function (q) { return { id: q.id, name: q.name }; }),
            feed: G.feed.slice(-12), result: G.result, startedAt: G.startedAt, endedAt: G.endedAt
        };
        if (R) {
            v.round = { id: R.id, n: R.n, eligible: R.eligible, hits: R.hits, closed: R.closed, error: R.error ? 'خطأ بالكروت — الجولة توقفت' : null };
            // الكرت المركزي ما ينكشف إلا لما تبدأ مرحلة البحث
            if (st.k !== 'intro' && R.centerLayout) v.round.center = R.centerLayout;
            if (open && !R.error) {
                v.round.answers = R.answers; v.round.winners = R.winners; v.round.endedBy = R.endedBy;
                var names = {};
                Object.keys(R.answers).forEach(function (pid) { names[R.answers[pid]] = symName(R.answers[pid]); });
                v.round.names = names;
            }
        }
        if (key !== 'host') {
            var p = player(key);
            if (p && hands[key] != null) {
                var ci = hands[key];
                v.me = { id: key, card: handLayout(ci), lockUntil: p.lockUntil,
                    eligible: !!(R && R.eligible.indexOf(key) >= 0), tried: R && R.tried[key] ? R.tried[key].slice() : [], hit: R ? R.hits[key] : null };
                if (R && open && R.answers[key] != null) { v.me.answer = R.answers[key]; v.me.answerName = symName(R.answers[key]); }
            } else if (pending.some(function (q) { return q.id === key; }) || p) {
                v.me = { id: key, waiting: true };
            }
        }
        return v;
    }

    // أول جولة
    startRound();

    return {
        G: G, view: view, answer: answer, tick: tick, add: add, remove: remove, rename: rename, endStage: endStage,
        // للاختبارات فقط
        _debug: { hands: hands, cards: cards, order: order, draw: function () { return draw.slice(); }, discard: function () { return discard.slice(); }, center: function () { return center; }, activeOk: activeOk, R: function () { return G.round; } }
    };
}

module.exports = { createGame: createGame, RATE: RATE, INTRO_MS: INTRO_MS, FIRST_INTRO_MS: FIRST_INTRO_MS, REVEAL_MS: REVEAL_MS };
