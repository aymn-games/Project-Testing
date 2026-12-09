/**
 * «أكفش» — منطق مباراة الشات (فريقين).
 *
 * كل فريق يبدأ بكرت، وبالنص كرت مشترك. أي لاعب يكتب بالشات اسم الرمز المشترك بين
 * كرت فريقه وكرت النص ← فريقه ياخذ كرت النص (يصير هو كرت الفريق الجديد، والقديم يروح
 * للكومة المستعملة) + نقطة، ويطلع كرت جديد بالنص. لو خلص وقت الكرت وما أحد أخذه،
 * يحترق ويطلع غيره. أول فريق يوصل نقاط الفوز يكسب.
 *
 * هذا الملف ما يعرف شي عن الشاشة ولا عن البث: الشاشة (game.html) تنادي:
 *   start() · answer(user, team, text) · tick() · next() · finish()
 * وتقرا الحالة من view(). يشتغل بالمتصفح (window.AKFASH.Match) وبـ Node (للاختبارات).
 *
 * الحماية:
 *  - الرمز الصحيح لكل فريق (getCommonSymbol) ما يطلع بـ view() إلا بعد ما ينقفل الكرت.
 *  - أول إجابة صحيحة تقفل الكرت فوراً (JS خيط واحد، والتحقق والقفل بنفس الاستدعاء)،
 *    فما يمكن فريقين ياخذون نفس الكرت.
 *  - الكلام العادي بالشات (مو اسم رمز) يتجاهل. اسم رمز غلط = عقوبة: اللاعب ما يقدر
 *    يجاوب لمدة penaltySec. وحد سرعة: أكثر من RATE.burst أسماء خلال RATE.windowMs ← يتجاهل لفترة.
 *  - إجابة توصل بأول GRACE_MS من ظهور الكرت تتجاهل (غالباً كانت مكتوبة للكرت اللي قبله).
 *  - لو كرتين طلع بينهم أكثر/أقل من رمز مشترك (مستحيل رياضياً) الكرت يتوقف ويتسجل خطأ.
 */
(function (root, factory) {
    if (typeof module === 'object' && module.exports) module.exports = factory(require('./ak-deck'), require('./ak-layout'), require('./ak-arabic'), require('./ak-symbols'));
    else { root.AKFASH = root.AKFASH || {}; root.AKFASH.Match = factory(root.AKFASH.Deck, root.AKFASH.Layout, root.AKFASH.Arabic, root.AKFASH.Symbols); }
})(typeof self !== 'undefined' ? self : this, function (Deck, Layout, Arabic, Symbols) {
    'use strict';

    var GRACE_MS = 800;
    var RATE = { windowMs: 3000, burst: 4, blockMs: 4000 };
    var DECK_SIZES = [57, 55, 45, 31];

    function clampInt(v, lo, hi, d) { v = Math.round(+v); return isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d; }

    function normalizeSettings(o) {
        o = o || {};
        return {
            target: clampInt(o.target, 1, 50, 10),
            cardSec: clampInt(o.cardSec, 5, 120, 30),
            penaltySec: clampInt(o.penaltySec, 0, 10, 1),
            deckSize: DECK_SIZES.indexOf(+o.deckSize) >= 0 ? +o.deckSize : 55,
            teams: 2
        };
    }

    /**
     * @param {object} settings {target, cardSec, penaltySec, deckSize}
     * @param {object} [deps] {now():ms, rand(n):int, log(msg), seed}
     */
    function createMatch(settings, deps) {
        deps = deps || {};
        var S = normalizeSettings(settings);
        var now = deps.now || function () { return Date.now(); };
        var rand = deps.rand || Deck.randInt;
        var log = deps.log || function () {};
        var seedBase = String(deps.seed != null ? deps.seed : now() + ':' + rand(1e9));

        var M = {
            stage: 'ready',        // ready · play · taken · burned · error · over
            cardNo: 0,             // كم كرت طلع بالنص
            scores: [0, 0],
            hands: [null, null],   // رقم كرت كل فريق (index في FULL_DECK)
            center: null,
            shownAt: 0, endsAt: 0,
            pile: [], discard: [],
            last: null,            // آخر كرت انقفل (للكشف): {kind, team, user, symbolId, ms, center, hands, commons}
            winner: null,          // رقم الفريق الفايز
            startedAt: 0
        };
        var commons = [null, null];     // الرمز الصحيح لكل فريق — سري لين ينقفل الكرت
        var layouts = {};               // توزيع كل كرت (ثابت من لما يطلع)
        var draws = 0;
        var locks = {}, rate = {}, stats = {};

        function layoutOf(ci) { return layouts[ci] || (layouts[ci] = Layout.layoutCard(Deck.FULL_DECK[ci], seedBase + ':' + ci + ':' + draws)); }

        function draw() {
            if (!M.pile.length) {
                if (!M.discard.length) return null;
                M.pile = Deck.shuffle(M.discard, rand); M.discard = [];
                log('akfash: center pile reshuffled (' + M.pile.length + ' cards)');
            }
            var ci = M.pile.pop();
            draws++; delete layouts[ci]; layoutOf(ci);
            return ci;
        }

        function computeCommons() {
            try {
                commons = M.hands.map(function (h) { return Deck.getCommonSymbol(Deck.FULL_DECK[h], Deck.FULL_DECK[M.center]); });
                return true;
            } catch (e) {
                log('akfash: card ' + M.center + ' stopped — ' + e.message);
                commons = [null, null];
                return false;
            }
        }

        function showCenter() {
            var ci = draw();
            if (ci == null) { M.stage = 'error'; log('akfash: no center card available'); return false; }
            M.center = ci; M.cardNo++;
            M.shownAt = now(); M.endsAt = M.shownAt + S.cardSec * 1000;
            if (!computeCommons()) { M.stage = 'error'; M.discard.push(ci); M.center = null; return false; }
            M.stage = 'play';
            return true;
        }

        function close(kind, extra) {
            M.last = Object.assign({
                kind: kind, center: M.center, hands: M.hands.slice(), commons: commons.slice(), cardNo: M.cardNo,
                centerLayout: layoutOf(M.center), handLayouts: M.hands.map(layoutOf)
            }, extra || {});
            M.stage = kind;
        }

        function stat(user, team) { return stats[user] || (stats[user] = { name: user, team: team, correct: 0, wrong: 0, totalMs: 0, best: null }); }

        var api = {
            settings: S,

            /** خلط الكروت وتوزيع كرت لكل فريق وأول كرت بالنص */
            start: function () {
                if (M.stage !== 'ready') return false;
                var all = Deck.shuffle(Deck.FULL_DECK.map(function (_, i) { return i; }), rand).slice(0, S.deckSize);
                M.pile = all; M.discard = [];
                M.hands = [draw(), draw()];
                M.startedAt = now();
                return showCenter();
            },

            /**
             * رسالة شات من لاعب منضم لفريق team (0 أو 1).
             * @returns {{code:string, symbolId?:number}} code:
             *   ignored (مو اسم رمز) · not-active · early · locked · rate · wrong · taken
             */
            answer: function (user, team, text) {
                if (team !== 0 && team !== 1) return { code: 'not-player' };
                var sid = Arabic.matchAnswer(text);
                if (sid == null) return { code: 'ignored' };
                if (M.stage !== 'play') return { code: 'not-active', symbolId: sid };
                var t = now();
                if (t >= M.endsAt) { api.tick(); return { code: 'not-active', symbolId: sid }; }
                if (t - M.shownAt < GRACE_MS) return { code: 'early', symbolId: sid };
                if (locks[user] && t < locks[user]) return { code: 'locked', symbolId: sid };
                var r = rate[user] || (rate[user] = { hits: [], until: 0 });
                if (t < r.until) return { code: 'rate', symbolId: sid };
                r.hits = r.hits.filter(function (x) { return t - x < RATE.windowMs; }); r.hits.push(t);
                if (r.hits.length > RATE.burst) { r.until = t + RATE.blockMs; r.hits = []; return { code: 'rate', symbolId: sid }; }

                var st = stat(user, team);
                if (sid !== commons[team]) {
                    st.wrong++;
                    if (S.penaltySec) locks[user] = t + S.penaltySec * 1000;
                    return { code: 'wrong', symbolId: sid };
                }
                // أول إجابة صحيحة: نقفل الكرت بنفس الخطوة
                var ms = t - M.shownAt;
                st.correct++; st.totalMs += ms; st.best = st.best == null ? ms : Math.min(st.best, ms);
                close('taken', { team: team, user: user, symbolId: sid, ms: ms });
                M.scores[team]++;
                M.discard.push(M.hands[team]);
                M.hands[team] = M.center;
                M.center = null;
                if (M.scores[team] >= S.target) M.winner = team;
                return { code: 'taken', symbolId: sid };
            },

            /** يقفل الكرت لو خلص وقته (الشاشة تناديه كل شوي) */
            tick: function () {
                if (M.stage === 'play' && now() >= M.endsAt) {
                    close('burned');
                    M.discard.push(M.center); M.center = null;
                    return true;
                }
                return false;
            },

            /** بعد الكشف: كرت جديد بالنص، أو نهاية المباراة لو فيه فايز */
            next: function () {
                if (M.stage !== 'taken' && M.stage !== 'burned' && M.stage !== 'error') return false;
                // نقاط الفوز ممكن تنقص من الإعدادات وسط المباراة
                if (M.winner == null && Math.max(M.scores[0], M.scores[1]) >= S.target && M.scores[0] !== M.scores[1]) M.winner = M.scores[0] > M.scores[1] ? 0 : 1;
                if (M.winner != null) { M.stage = 'over'; return false; }
                return showCenter();
            },

            /** إنهاء يدوي: الفايز صاحب النقاط الأعلى (والتعادل بدون فايز) */
            finish: function () {
                if (M.stage === 'ready' || M.stage === 'over') return M.winner;
                if (M.stage === 'play') { M.discard.push(M.center); M.center = null; }
                M.winner = M.scores[0] === M.scores[1] ? null : (M.scores[0] > M.scores[1] ? 0 : 1);
                M.stage = 'over';
                return M.winner;
            },

            /** تغيير نقاط الفوز وسط المباراة (من إعدادات الشاشة) — يطبّق عند الكرت الجاي */
            setTarget: function (n) { S.target = clampInt(n, 1, 50, S.target); return S.target; },

            /** لاعب طلع من فريقه: نشيل عقوباته */
            forget: function (user) { delete locks[user]; delete rate[user]; },

            /** الحالة للشاشة — الرمز الصحيح بس بعد ما ينقفل الكرت */
            view: function () {
                var t = now();
                return {
                    stage: M.stage, cardNo: M.cardNo, scores: M.scores.slice(), target: S.target, winner: M.winner,
                    hands: M.hands.map(function (h) { return h == null ? null : { card: h, layout: layoutOf(h) }; }),
                    center: M.center == null ? null : { card: M.center, layout: layoutOf(M.center) },
                    msLeft: M.stage === 'play' ? Math.max(0, M.endsAt - t) : 0,
                    cardMs: S.cardSec * 1000,
                    pile: M.pile.length, discard: M.discard.length,
                    last: M.last && M.stage !== 'play' ? M.last : (M.last ? { kind: M.last.kind, team: M.last.team, user: M.last.user, cardNo: M.last.cardNo } : null)
                };
            },

            lockedFor: function (user) { var x = locks[user] || 0, t = now(); return x > t ? x - t : 0; },

            /** إحصائيات نهاية المباراة */
            result: function () {
                var list = Object.keys(stats).map(function (k) {
                    var s = stats[k];
                    return { name: s.name, team: s.team, correct: s.correct, wrong: s.wrong, best: s.best, avgMs: s.correct ? Math.round(s.totalMs / s.correct) : null };
                }).sort(function (a, b) { return b.correct - a.correct || (a.avgMs || 1e12) - (b.avgMs || 1e12); });
                var fastest = list.filter(function (p) { return p.correct; }).sort(function (a, b) { return a.avgMs - b.avgMs; })[0] || null;
                return { winner: M.winner, scores: M.scores.slice(), cards: M.cardNo, players: list, fastest: fastest, durationMs: M.startedAt ? now() - M.startedAt : 0 };
            },

            /** للاختبارات فقط */
            _debug: { M: M, commons: function () { return commons.slice(); }, layouts: layouts }
        };
        return api;
    }

    /** اسم الرمز بالعربي (للكشف بعد نهاية الكرت) */
    function symbolName(id) { var s = Symbols.SYMBOLS[id]; return s ? s.nameAr : ''; }
    function assetOf(id) { var s = Symbols.SYMBOLS[id]; return s ? 'assets/symbols/' + s.key + '.svg' : ''; }

    return { createMatch: createMatch, normalizeSettings: normalizeSettings, symbolName: symbolName, assetOf: assetOf, GRACE_MS: GRACE_MS, RATE: RATE, DECK_SIZES: DECK_SIZES };
});
