/**
 * «برا السالفة» — منطق المباراة (الخادم يملكه، والشاشات تعرض بس).
 *
 * مباراة = جولات (1–3، الإعداد parts). كل جولة كلمة جديدة وبرا السالفة جديد (ما يتكرر لين
 * ياخذ الكل دوره): توزيع سري ← تلميحات على دفعات ← تصويت (وتصويت فاصل لو تعادل)
 * ← كشف ← تخمين أخير ← نقاط الجولة (score). بعد آخر جولة النتيجة النهائية (over): الفوز
 * لأكثر واحد نقاط (والمتعادلين بالأعلى يفوزون كلهم). كل مرحلة لها وقت نهاية من ساعة
 * الخادم (stage.ends)، والشاشات تحسب العدّاد منه — ما تعتمد على ساعة الجهاز.
 *
 * نقاط كل جولة (roundPoints):
 *   لاعب من الأغلبية صوّت على اللي برا السالفة +1
 *   اللي برا السالفة +0.5 عن كل لاعب من الأغلبية ما صوّت عليه
 *   التخمين الأخير: اللي برا السالفة اختار الكلمة الصح +1، ولو غلط (أو ما اختار) كل الأغلبية +1
 *
 * السرية: view(id) يبني نسخة لكل طرف. الكلمات والأدوار ما تطلع بالنسخة العامة
 * (شاشة البث وباقي الجوالات) إلا بعد الكشف، والتلميح ما يطلع إلا لما تخلص دفعته.
 *
 * createGame(players, settings, opts)
 *   players: [{id, name, look, tiktok}]   opts: {onChange, now, rnd, recent, pick, onPair(key), intro:'long'|'short'}
 *   → { G, tick(now), act(id, a, arg) → {err}|undefined, endStage(seq), remove(id), view(id) }
 *
 * المراحل (G.stage.k) ومددها بالملّي ثانية (لازم تطابق لقطات games/out-of-coverage/oc-scene.js):
 *   intro · deal · write · show · vote · runoff · reveal · unmask · guess · guessed · score · over
 *   (score بين الجولات بس، وبعدها deal للجولة الجاية؛ آخر جولة تروح لـ over على طول)
 *   show ما لها وقت: تلميحات الدفعة تبقى على شاشة البث لين المذيع يضغط «التالي».
 */
'use strict';

var Words = require('./coverage-words');

// show (تلميحات الدفعة على الشاشة) بدون وقت: تبقى لين المذيع يضغط «التالي» (endStage)
// unmask (برا السالفة واللي صوّتوا عليه صح) بدون وقت بعد: تبقى لين المذيع يضغط «التالي»
// ready (بعد الافتتاحية) بدون وقت: المباراة توقف لين المذيع يضغط «ابدأ التوزيع» (endStage)، وقبلها الكلمات ما توصل للجوالات
var DUR = {
    introLong: 8000, introShort: 4000, deal: 4200,
    // مشاهد ما بعد التصويت بشاشة البث (game.html ← renderShow)، كل مشهد 5 ثواني عشان المشاهد يلحق:
    // reveal = «الأكثر تصويت» (أعلى 3) ثم «الحكم» (مين منهم برا السالفة أو كلهم أبرياء)،
    // unmask = برا السالفة وشخصيته واللي صوّتوا عليه وأخذوا النقاط (بدون وقت: لين «التالي»)،
    // guessed = اختار ولا ما اختار، ثم وش كانت كلمتنا
    reveal: 10000, unmask: null, guessed: 10000,
    score: 10000   // نقاط الجولة بين الجولات
};
var HINT_MAX = 40, GUESS_MAX = 30;
// المراحل اللي يقدر المذيع ينهيها بدري (بدون ما تخرب حالة المباراة).
// الكشف والتخمين ما ينتخطون: الكشف لقطة قصيرة، والتخمين فرصة اللاعب. مشهد برا السالفة (unmask) يخلص بـ«التالي» بس.
var SKIPPABLE = { intro: 1, ready: 1, deal: 1, write: 1, show: 1, vote: 1, runoff: 1, unmask: 1, score: 1 };
var MAX_PARTS = 3;

function shuffle(a, rnd) {
    for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(rnd() * (i + 1)), t = a[i]; a[i] = a[j]; a[j] = t; }
    return a;
}
function clean(s, max) { return String(s == null ? '' : s).replace(/[\u0000-\u001f<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max); }

function createGame(roster, settings, opts) {
    opts = opts || {};
    var clock = opts.now || Date.now, rnd = opts.rnd || Math.random;
    var onChange = opts.onChange || function () { };
    var S = settings;

    var ids = roster.map(function (p) { return p.id; });
    var nOut = Math.min(S.outsiders, Math.max(1, Math.floor((ids.length - 1) / 2)));
    var used = (opts.recent || []).slice();   // الكلمات اللي طلعت قبل (بالغرفة وبهالمباراة) عشان ما تتكرر

    var G = {
        mid: Math.random().toString(36).slice(2, 10),
        startedAt: clock(), endedAt: 0,
        settings: { mode: S.mode, rounds: S.rounds || 1, parts: Math.max(1, Math.min(MAX_PARTS, S.parts || 1)), batchSize: S.batchSize, finalGuess: S.finalGuess, outsiders: nOut, hintSec: S.hintSec, voteSec: S.voteSec, guessSec: S.guessSec },
        // الجولات: part = رقم الجولة الحالية (من 0)، وparts = عددها
        part: 0, parts: Math.max(1, Math.min(MAX_PARTS, S.parts || 1)),
        cat: null, pairKey: null, word: null, alt: null,
        // seat = مكان الشخصية على المسرح (ترتيب الدخول)، ثابت طول المباراة
        players: roster.map(function (p, i) {
            return { id: p.id, name: p.name, look: p.look, cl: p.cl || null, tiktok: p.tiktok || null, seat: i, out: false, left: false, hint: null, hintAt: 0, hints: [], vote: null, guess: null, guessOk: false };
        }),
        wasOut: [],   // اللي كانوا برا السالفة بجولات قبل (ما يتكررون لين ياخذ الكل دوره)
        batches: [], batch: -1, shown: [],   // shown = أرقام الدفعات اللي انكشفت تلميحاتها (بجولة التلميح الحالية)
        // عدد التلميحات: كل لاعب يكتب هالعدد من التلميحات بكل جولة (round = جولة التلميح الحالية).
        // p.hint = تلميح جولة التلميح الحالية، p.hints = تلميحات اللي خلصت
        round: 0, rounds: Math.max(1, Math.min(3, S.rounds || 1)),
        stage: null, seq: 0,
        tally: null, tally1: null, runoff: null, accused: null, accusedOut: null, guessOk: null,
        // التخمين الأخير: ٨ خيارات (كلمة الأغلبية + ٧ قريبة منها من نفس الفئة) يختار منها كل لاعب برا السالفة
        choices: [], guessers: [], outcome: null,
        // النقاط: scores = مجموع كل لاعب بالمباراة، last = ملخص آخر جولة خلصت (نقاطها والكلمتين ومين كان برا السالفة)
        scores: {}, last: null, history: [],
        result: null
    };
    G.players.forEach(function (p) { G.scores[p.id] = 0; });

    function chunk(a, n) { var out = []; for (var i = 0; i < a.length; i += n) out.push(a.slice(i, i + n)); return out; }
    var needSetup = false;   // true = جولة جديدة بانتظار «ابدأ التوزيع» وما توزّعت للحين
    function P(id) { return G.players.find(function (p) { return p.id === id; }); }
    function active() { return G.players.filter(function (p) { return !p.left; }); }
    function online(id) { return opts.isOnline ? opts.isOnline(id) : true; }

    /** تجهيز جولة: كلمة جديدة (أول جولة ممكن اختيار المذيع)، وبرا السالفة جديد، وكل شي يتصفّر */
    function setupRound(pair) {
        G.cat = pair.catName; G.pairKey = pair.key;
        G.word = pair.word; G.alt = S.mode === 'blank' ? null : pair.alt;
        used.push(pair.key); if (opts.onPair) opts.onPair(pair.key);
        // برا السالفة: من اللي ما كانوا قبل (لين ياخذ الكل دوره)
        var here = active().map(function (p) { return p.id; });
        var fresh = shuffle(here.filter(function (id) { return G.wasOut.indexOf(id) < 0; }), rnd);
        var rest = shuffle(here.filter(function (id) { return G.wasOut.indexOf(id) >= 0; }), rnd);
        var n = Math.min(nOut, Math.max(1, Math.floor((here.length - 1) / 2)));
        var outIds = fresh.concat(rest).slice(0, n);
        if (fresh.length <= n) G.wasOut = [];   // الكل أخذ دوره ← نبدأ من جديد
        outIds.forEach(function (id) { if (G.wasOut.indexOf(id) < 0) G.wasOut.push(id); });
        G.players.forEach(function (p) { p.out = outIds.indexOf(p.id) >= 0; p.hint = null; p.hintAt = 0; p.hints = []; p.vote = null; p.guess = null; p.guessOk = false; });
        // دفعات التلميح: ترتيب عشوائي جديد كل جولة، وكل لاعب بدفعة وحدة بس
        G.batches = chunk(shuffle(here.slice(), rnd), S.batchSize);
        G.batch = -1; G.shown = []; G.round = 0;
        G.rounds = G.settings.rounds = Math.max(1, Math.min(3, S.rounds || 1));   // ممكن يتغيّر وقت المباراة (adjust)
        G.tally = null; G.tally1 = null; G.runoff = null; G.accused = null; G.accusedOut = null; G.guessOk = null;
        G.choices = Words.choices(pair.cat, pair.word, pair.alt, rnd, 8); G.guessers = []; G.outcome = null;
    }

    function setStage(k, ms) {
        var now = clock();
        G.seq++;
        G.stage = { k: k, at: now, ends: ms == null ? 0 : now + ms, seq: G.seq };
        onChange();
    }

    // ---------------------------------------------------------------- تسلسل المراحل
    function startBatch(i) {
        // دفعة كل لاعبينها طلعوا من الغرفة ← نتخطاها
        while (i < G.batches.length && !G.batches[i].some(function (id) { var p = P(id); return p && !p.left; })) i++;
        if (i >= G.batches.length) return G.round + 1 < G.rounds ? nextRound() : startVote();
        G.batch = i;
        setStage('write', S.hintSec * 1000);
    }
    /** جولة تلميح جديدة: تلميحات الجولة اللي خلصت تنحفظ، وترتيب الدفعات يتغيّر */
    function nextRound() {
        G.players.forEach(function (p) { p.hints.push(p.hint || ''); p.hint = null; p.hintAt = 0; });
        G.round++; G.shown = [];
        G.batches = chunk(shuffle(G.batches.reduce(function (a, b) { return a.concat(b); }, []), rnd), S.batchSize);
        startBatch(0);
    }
    function startVote() {
        G.batch = -1;
        G.players.forEach(function (p) { p.vote = null; });
        G.runoff = null;
        setStage('vote', S.voteSec * 1000);
    }

    /** ينتقل للمرحلة اللي بعد الحالية — المكان الوحيد اللي يغيّر التسلسل (ما يصير انتقالين مع بعض). */
    function next() {
        var k = G.stage.k;
        if (k === 'intro') return setStage('ready', null);
        if (k === 'ready') {
            // جولة جديدة: التوزيع (كلمة وبرا السالفة ودفعات وعدد تلميحات) يتجهّز هنا بالإعدادات الحالية، عشان أي تعديل
            // من زر الإعدادات وقت «ابدأ التوزيع» ينطبق عليه
            if (needSetup) { needSetup = false; setupRound(Words.pick(S.cat, used, rnd)); }
            return setStage('deal', DUR.deal);
        }
        if (k === 'deal') return startBatch(0);
        if (k === 'write') { G.shown.push(G.batch); return setStage('show', null); }
        if (k === 'show') return startBatch(G.batch + 1);
        if (k === 'vote' || k === 'runoff') return closeVote();
        if (k === 'reveal') {   // مشهد برا السالفة يطلع دايم، حتى لو ما أحد انكشف
            G.accusedOut = G.accused ? !!P(G.accused).out : false;
            return setStage('unmask', DUR.unmask);
        }
        if (k === 'unmask') return afterVote(G.accused ? (G.accusedOut ? 'caught' : 'wrong') : (G.tally && G.tally.top ? 'tie' : 'novote'));
        if (k === 'guess') {
            G.guessers.forEach(function (id) { var g = P(id); g.guessOk = !!(g.guess && Words.matches(g.guess, G.word)); });
            G.guessOk = G.guessers.some(function (id) { return P(id).guessOk; });
            return setStage('guessed', DUR.guessed);
        }
        if (k === 'guessed') return endRound(G.outcome);
        if (k === 'score') { if (G.part + 1 >= G.parts) return finish();   // المذيع نقّص الجولات وقت المباراة
            // الجولة الجاية تنتظر «ابدأ التوزيع» مثل أول جولة (التوزيع نفسه بـ ready فوق)
            G.part++; needSetup = true;
            G.players.forEach(function (p) { p.out = false; p.hint = null; p.vote = null; p.guess = null; });
            return setStage('ready', null); }
    }

    /**
     * بعد نتيجة التصويت (أياً كانت): كل لاعب برا السالفة يطلع له ٨ خيارات ويختار كلمة الأغلبية.
     * الاختيار الصح يعطيه +1، والغلط يعطي كل الأغلبية +1 (roundPoints).
     */
    function afterVote(outcome) {
        G.outcome = outcome;
        G.guessers = active().filter(function (p) { return p.out; }).map(function (p) { return p.id; });
        if (S.finalGuess && G.guessers.length) return setStage('guess', S.guessSec * 1000);
        return endRound(outcome);
    }

    function tallyVotes(candidates) {
        var counts = {}, top = 0;
        candidates.forEach(function (id) { counts[id] = 0; });
        active().forEach(function (p) { if (p.vote && counts[p.vote] != null) counts[p.vote]++; });
        Object.keys(counts).forEach(function (id) { top = Math.max(top, counts[id]); });
        var leaders = top ? Object.keys(counts).filter(function (id) { return counts[id] === top; }) : [];
        var votes = {};
        active().forEach(function (p) { if (p.vote && counts[p.vote] != null) votes[p.id] = p.vote; });
        return { counts: counts, top: top, leaders: leaders, votes: votes };
    }

    /**
     * قفل التصويت. التعادل بالتصويت الأول ← جولة فاصلة قصيرة بين المتعادلين.
     * التعادل بالتصويت الفاصل (أو ما أحد صوّت) ← ما أحد ينكشف.
     */
    function closeVote() {
        var isRunoff = G.stage.k === 'runoff';
        var cands = isRunoff ? G.runoff.slice() : active().map(function (p) { return p.id; });
        var t = tallyVotes(cands);
        if (!isRunoff) G.tally1 = t;
        G.tally = t;
        if (!isRunoff && t.leaders.length > 1) {
            G.runoff = t.leaders;
            G.players.forEach(function (p) { p.vote = null; });
            return setStage('runoff', Math.max(10, Math.round(S.voteSec * 0.75)) * 1000);
        }
        G.accused = t.leaders.length === 1 ? t.leaders[0] : null;
        setStage('reveal', DUR.reveal);
    }

    /**
     * نقاط الجولة (نقاط الغرفة، مو نقاط المنصة). الأصوات = التصويت الأخير (الفاصل لو صار).
     *   الأغلبية: صوّت على اللي برا السالفة +1
     *   برا السالفة: +0.5 عن كل لاعب من الأغلبية ما صوّت عليه
     *   التخمين: برا السالفة اختار الصح +1، ولو غلط أو ما اختار كل الأغلبية +1 (عن كل واحد منهم)
     * اللي طلعوا من الغرفة ما ياخذون ولا يُحسبون.
     */
    function roundPoints() {
        var votes = (G.tally && G.tally.votes) || {}, pts = {};
        var civ = active().filter(function (p) { return !p.out; }), outs = active().filter(function (p) { return p.out; });
        function add(id, n) { pts[id] = (pts[id] || 0) + n; }
        civ.forEach(function (c) { var t = votes[c.id] && P(votes[c.id]); if (t && t.out) add(c.id, 1); });
        outs.forEach(function (o) { var n = civ.filter(function (c) { return votes[c.id] !== o.id; }).length; if (n) add(o.id, n * 0.5); });
        if (S.finalGuess) G.guessers.forEach(function (id) {
            var g = P(id); if (!g || g.left) return;
            if (g.guessOk) add(id, 1); else civ.forEach(function (c) { add(c.id, 1); });
        });
        return pts;
    }

    /** نهاية الجولة: النقاط تنضاف، وبعدها نقاط الجولة (score) أو النتيجة النهائية لو هذي آخر جولة */
    function endRound(reason) {
        var pts = reason === 'abort' ? {} : roundPoints();
        Object.keys(pts).forEach(function (id) { var q = P(id); if (q && q.dropped) return; G.scores[id] = (G.scores[id] || 0) + pts[id]; });   // المنقصى ما ياخذ شي
        G.last = {
            part: G.part, reason: reason, pts: pts, word: G.word, alt: G.alt, cat: G.cat,
            outs: G.players.filter(function (p) { return p.out; }).map(function (p) { return p.id; }),
            guesses: G.guessers.map(function (id) { var g = P(id); return { id: id, guess: g.guess || null, ok: !!g.guessOk }; })
        };
        G.history.push({ part: G.part, word: G.word, outs: G.last.outs, pts: pts });
        G.batch = -1;
        if (G.part + 1 < G.parts && active().length >= 3) return setStage('score', DUR.score);
        finish();
    }

    /** النتيجة النهائية: الفوز لأكثر واحد نقاط (المتعادلين بالأعلى يفوزون كلهم، واللي طلعوا ما يفوزون) */
    function finish() {
        // فائز واحد بس: الأول بالترتيب. التعادل بالمجموع ينكسر بنقاط آخر جولة، وبعدها برقم اللاعب (الأقدم دخولاً)
        var lastPts = (G.last && G.last.pts) || {};
        var order = active().slice().sort(function (a, b) {
            return (G.scores[b.id] || 0) - (G.scores[a.id] || 0) || (lastPts[b.id] || 0) - (lastPts[a.id] || 0) || a.seat - b.seat;
        });
        var top = order.length ? G.scores[order[0].id] || 0 : 0;
        var winners = top > 0 ? [order[0].id] : [];
        var points = {}; Object.keys(G.scores).forEach(function (id) { if (G.scores[id]) points[id] = G.scores[id]; });
        G.result = { winners: winners, top: top, points: points, parts: G.part + 1 };
        G.endedAt = clock();
        G.batch = -1;
        setStage('over', null);
    }

    // ---------------------------------------------------------------- واجهة الخادم
    function tick(now) {
        if (!G.stage || G.stage.k === 'over') return;
        now = now || clock();
        if (G.stage.ends && now >= G.stage.ends) return next();
        // نهاية مبكرة: كل اللي باقي عليهم الدور خلّصوا (والطالعين/المنقطعين ما نستناهم)
        var k = G.stage.k;
        if (k === 'write') {
            var batch = G.batches[G.batch].map(P).filter(function (p) { return p && !p.left; });
            if (!batch.length || (batch.every(function (p) { return p.hint || !online(p.id); }) && batch.some(function (p) { return p.hint; }))) return next();
        }
        if (k === 'vote' || k === 'runoff') {
            var voters = active().filter(function (p) { return online(p.id); });
            if (voters.length && voters.every(function (p) { return p.vote; })) return next();
        }
        if (k === 'guess') {
            var gs = G.guessers.map(P).filter(function (p) { return p && !p.left && online(p.id); });
            if (!gs.length || gs.every(function (p) { return p.guess; })) return next();
        }
    }

    function act(id, a, arg) {
        var p = P(id); if (!p || p.left || !G.stage) return;
        var k = G.stage.k;
        if (a === 'hint') {
            if (k !== 'write' || G.batches[G.batch].indexOf(id) < 0) return { err: 'مو دورك الحين' };
            if (p.hint) return { err: 'أرسلت تلميحك' };
            var h = clean(arg, HINT_MAX);
            if (!h) return { err: 'اكتب تلميح' };
            var mine = p.out ? G.alt : G.word;
            if (mine && Words.containsWord(h, mine)) return { err: 'لا تكتب الكلمة نفسها 😉' };
            if (p.hints.some(function (x) { return x && Words.normalize(x) === Words.normalize(h); })) return { err: 'كتبت هالتلميح قبل، اكتب شي جديد' };
            p.hint = h; p.hintAt = clock(); onChange();
            return;
        }
        if (a === 'vote') {
            if (k !== 'vote' && k !== 'runoff') return { err: 'التصويت مقفل' };
            if (p.vote) return { err: 'صوتك انحسب' };
            var t = P(String(arg || ''));
            if (!t || t.left) return { err: 'اختار لاعب' };
            if (t.id === id) return { err: 'ما تقدر تصوّت لنفسك' };
            if (k === 'runoff' && G.runoff.indexOf(t.id) < 0) return { err: 'التصويت الفاصل بين المتعادلين بس' };
            p.vote = t.id; onChange();
            return;
        }
        if (a === 'guess') {
            if (k !== 'guess' || G.guessers.indexOf(id) < 0) return { err: 'مو وقت التخمين' };
            if (p.guess) return { err: 'اخترت كلمتك' };
            // الاختيار برقمه (0-7) أو بالكلمة نفسها، ولازم يكون من الخيارات
            var gs = typeof arg === 'number' || /^\d+$/.test(String(arg)) ? G.choices[Number(arg)] : G.choices.find(function (w) { return Words.matches(String(arg || ''), w); });
            if (!gs) return { err: 'اختار كلمة من الخيارات' };
            p.guess = gs; onChange();
            return;
        }
    }

    /** المذيع ينهي المرحلة الحالية. seq لازم يطابق المرحلة اللي شافها، فالضغط المكرر أو المتأخر ما ينهي مرحلتين. */
    function endStage(seq) {
        if (!G.stage || !SKIPPABLE[G.stage.k]) return false;
        if (seq != null && Number(seq) !== G.stage.seq) return false;
        next();
        return true;
    }

    /** لاعب طلع أو انطرد: شخصيته تبقى بالمشهد (باهتة) لين تخلص المباراة، والمباراة تكمل بدونه. */
    function remove(id) {
        var p = P(id); if (!p || p.left) return;
        p.left = true; p.vote = null;
        G.players.forEach(function (q) { if (q.vote === id) q.vote = null; });
        if (G.runoff) G.runoff = G.runoff.filter(function (x) { return x !== id; });
        onChange();
        if (G.stage.k === 'over') return;
        var left = active();
        if (left.length < 3) return endRound('abort');   // ما يكفون: المباراة تخلص بالنقاط اللي معهم (endRound يشيّك العدد)
        if (!needSetup && !left.some(function (q) { return q.out; }) && ['score', 'guessed'].indexOf(G.stage.k) < 0) return endRound('abort');   // برا السالفة طلع: الجولة تخلص بدون نقاط
        if (G.stage.k === 'runoff' && G.runoff.length < 2) return closeVote();
    }

    /**
     * المذيع يقصي لاعب ما كتب تلميحه وقت دوره (زر ❌ بشاشة البث): يطلع من المباراة كلها (باقي الجولات والتصويت والنتيجة)،
     * ونقاطه بالمباراة تنمسح فما يطلع بالترتيب ولا ينحسب له شي، ويبقى بالغرفة للمباراة الجاية.
     * مسموح بس وقت كتابة التلميح، للاعب بالدفعة الحالية اللي ما أرسل. باقي القواعد نفس اللي يطلع (remove).
     */
    function drop(id) {
        var p = P(id);
        if (!p || p.left) return { err: 'اللاعب مو بالمباراة' };
        if (G.stage.k !== 'write' || G.batches[G.batch].indexOf(id) < 0) return { err: 'تقدر تقصيه بس وقت دوره بكتابة التلميح' };
        if (p.hint) return { err: 'أرسل تلميحه' };
        p.dropped = true; G.scores[id] = 0;
        remove(id);
    }

    /**
     * نسخة اللاعب id (أو 'host' لشاشة البث). المعلومات السرية ما تنحط أصلاً بالنسخة العامة.
     */
    function view(id) {
        var k = G.stage ? G.stage.k : 'intro', over = k === 'over', scored = k === 'score' || over;
        var curBatch = G.batch >= 0 ? G.batches[G.batch] : [];
        var unmasked = k === 'unmask' || k === 'guess' || k === 'guessed' || over;
        var guessing = k === 'guess' || k === 'guessed' || over;
        var showTally = k === 'reveal' || unmasked;
        var players = G.players.map(function (p) {
            var bi = -1; G.batches.forEach(function (b, i) { if (b.indexOf(p.id) >= 0) bi = i; });
            var o = { id: p.id, name: p.name, look: p.look, cl: p.cl, seat: p.seat, left: p.left, dropped: !!p.dropped, batch: bi, tiktok: p.tiktok };
            if (G.shown.indexOf(bi) >= 0) o.hint = p.hint || '';           // '' = ما أرسل تلميح
            if (p.hints.length) o.hints = p.hints.slice();                   // تلميحات الجولات اللي خلصت (كلها مكشوفة)
            if (k === 'write' && curBatch.indexOf(p.id) >= 0) o.sent = !!p.hint;
            if (k === 'vote' || k === 'runoff') o.voted = !!p.vote;
            // مين صوّت على مين: يبان بعد قفل التصويت (لوحة «نتيجة التصويت» بشاشة البث)، مو قبل
            if (showTally) o.vote = (G.tally && G.tally.votes[p.id]) || null;
            if (over || k === 'score') o.out = p.out;
            if (k === 'guess' && G.guessers.indexOf(p.id) >= 0) o.picked = !!p.guess;   // اختار ولا لا (بدون الكلمة)
            if ((k === 'guessed' || over) && G.guessers.indexOf(p.id) >= 0) { o.guess = p.guess || null; o.guessOk = !!p.guessOk; }
            return o;
        });
        var v = {
            mid: G.mid, startedAt: G.startedAt, endedAt: G.endedAt, settings: G.settings, cat: G.cat,
            stage: G.stage, batches: G.batches.length, batch: G.batch, shownCount: G.shown.length, round: G.round, rounds: G.rounds,
            part: G.part, parts: G.parts, scores: G.scores, last: scored ? G.last : null,
            players: players, runoff: G.runoff,
            tally: showTally && G.tally ? { counts: G.tally.counts, top: G.tally.top } : null,
            tally1: showTally && G.tally1 && G.runoff ? { counts: G.tally1.counts } : null,
            accused: showTally ? G.accused : null,
            accusedOut: unmasked ? G.accusedOut : null,
            guess: (k === 'guessed' || over) && G.accused ? P(G.accused).guess || null : null,
            // بعد التصويت يبين مين برا السالفة (اللي يختارون) والخيارات الثمانية للكل
            guessers: guessing ? G.guessers.slice() : null, choices: guessing ? G.choices.slice() : null, outcome: guessing ? G.outcome : null,
            guessOk: k === 'guessed' || over ? G.guessOk : null,
            // مين برا السالفة: ينكشف مع الانكشاف (لوحة النتيجة، والكاميرا تروح له)
            // شاشة البث تاخذه من بداية الكشف لمشهد «الحكم» (يطلع بعد 5 ثواني)، والجوالات من الانكشاف
            outs: unmasked || k === 'score' || (k === 'reveal' && id === 'host') ? G.players.filter(function (p) { return p.out; }).map(function (p) { return p.id; }) : null,
            words: k === 'guessed' || scored ? { word: G.word, alt: G.alt } : null,
            result: over ? G.result : null
        };
        var me = P(id);
        if (me) {
            var hidden = k === 'intro' || k === 'ready';   // الكلمة (ومين برا السالفة) توصل للجوال من «ابدأ التوزيع»
            v.me = {
                id: me.id, out: hidden ? null : me.out, word: hidden ? null : (me.out ? G.alt : G.word), mode: G.settings.mode,
                batch: players.find(function (q) { return q.id === me.id; }).batch,
                hint: me.hint, hints: me.hints.slice(), vote: me.vote, guess: me.guess, left: me.left, dropped: !!me.dropped
            };
        }
        return v;
    }

    // أول جولة: كلمة المذيع من شاشته (opts.pick) أو عشوائية من الفئة
    /**
     * تغيير الإعدادات وقت المباراة (المذيع من زر «⚙️ الإعدادات» بالهيدر). patch بعد التحقق (coverage-settings.validate).
     * الأوقات تنطبق من المرحلة الجاية (العداد الشغّال ما يتغيّر). عدد الجولات ما ينزل تحت الجولة الحالية.
     * عدد التلميحات: وقت التلميحات بالجولة الحالية ما ينزل تحت التلميح الحالي، وبعدها ينطبق من الجولة الجاية.
     */
    function adjust(patch) {
        if (!G.stage || G.stage.k === 'over' || !patch) return false;
        ['hintSec', 'voteSec', 'guessSec'].forEach(function (k) { if (patch[k] != null) S[k] = G.settings[k] = patch[k]; });
        if (patch.parts != null) G.parts = G.settings.parts = Math.max(G.part + 1, Math.min(MAX_PARTS, patch.parts | 0 || 1));
        if (patch.rounds != null) {
            S.rounds = Math.max(1, Math.min(3, patch.rounds | 0 || 1));
            var hinting = ['intro', 'ready', 'deal', 'write', 'show'].indexOf(G.stage.k) >= 0;
            if (hinting) G.rounds = Math.max(G.round + 1, S.rounds);
            G.settings.rounds = S.rounds;
        }
        onChange();
        return true;
    }

    setupRound(opts.pick || Words.pick(S.cat, used, rnd));
    setStage('intro', opts.intro === 'short' ? DUR.introShort : DUR.introLong);

    return { G: G, tick: tick, act: act, endStage: endStage, remove: remove, view: view, finish: finish, adjust: adjust, drop: drop };
}

module.exports = { createGame: createGame, DUR: DUR, HINT_MAX: HINT_MAX, GUESS_MAX: GUESS_MAX, MAX_PARTS: MAX_PARTS };
