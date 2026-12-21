/**
 * «صِدها» — منطق مباراة الشات (فريقين).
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
 * التوزيع (Unique Match Per Player — إلزامي): كل فريق يشترك مع كرت النص برمز واحد،
 * والرمز الصحيح لكل فريق يختلف عن رمز أي فريق ثاني، فما يمكن إجابة وحدة تصلح لفريقين.
 * أول جولة: كرت نص ← رمز مختلف من رموزه لكل فريق ← كرت فيه هذا الرمز لكل فريق. بعدها كروت
 * الفرق ثابتة (إلا اللي ياخذ الكرت)، وكرت النص الجاي يختار من الكومة اللي يحقق الشرط مع الكل،
 * ولو ما فيه ينعاد توزيع كروت الفرق. والجولة ما تبدأ إلا بعد checkRound() ناجح.
 * محتوى الكروت الرياضية ما يتغيّر أبداً — التعديل بالاختيار والتوزيع بس. أقصى عدد متنافسين 8.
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
    var MAX_COMPETITORS = 8;   // الكرت فيه 8 رموز، فما يمكن أكثر من 8 إجابات صحيحة مختلفة

    /**
     * Unique Match Per Player — شرط إلزامي قبل أي جولة:
     * كل متنافس (كرت فريق) يشترك مع كرت النص برمز واحد بالضبط، والرموز الصحيحة كلها مختلفة
     * (عددها = عدد المتنافسين)، وما فيه كرت مكرر ولا كرت متنافس هو نفس كرت النص.
     * @param {number[]} hands أرقام كروت المتنافسين (index في الكروت)
     * @param {number} center رقم كرت النص
     * @param {number[][]} [cards] رموز كل كرت (كروت المباراة؛ الافتراضي FULL_DECK)
     * @returns {{ok:boolean, answers:number[], errors:string[]}}
     */
    function checkRound(hands, center, cards) {
        cards = cards || Deck.FULL_DECK;
        var errors = [], answers = [];
        if (!Array.isArray(hands) || hands.length < 1 || hands.length > MAX_COMPETITORS) errors.push('competitors must be 1..' + MAX_COMPETITORS);
        var C = cards[center];
        if (!C) { errors.push('no center card'); return { ok: false, answers: answers, errors: errors }; }
        var cset = new Set(C);
        if (new Set(hands).size !== hands.length) errors.push('a card is dealt twice');
        hands.forEach(function (h, i) {
            var H = cards[h];
            if (!H) { errors.push('competitor ' + i + ' has no card'); return; }
            if (h === center) errors.push('competitor ' + i + ' holds the center card');
            var inter = H.filter(function (x) { return cset.has(x); });
            if (inter.length !== 1) errors.push('competitor ' + i + ' shares ' + inter.length + ' symbols with the center');
            else answers.push(inter[0]);
        });
        if (answers.length === hands.length && new Set(answers).size !== hands.length) errors.push('two competitors have the same correct symbol');
        return { ok: errors.length === 0, answers: answers, errors: errors };
    }

    function clampInt(v, lo, hi, d) { v = Math.round(+v); return isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d; }

    function normalizeSettings(o) {
        o = o || {};
        return {
            target: clampInt(o.target, 1, 50, 10),
            cardSec: clampInt(o.cardSec, 5, 120, 30),
            penaltySec: clampInt(o.penaltySec, 0, 10, 1),
            deckSize: DECK_SIZES.indexOf(+o.deckSize) >= 0 ? +o.deckSize : 55,
            teams: clampInt(o.teams, 2, MAX_COMPETITORS, 2)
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

        // رموز هذي المباراة: 57 رمز عشوائي من كل الرموز، وكل نقطة بالمستوي الإسقاطي تاخذ واحد منها
        // بترتيب عشوائي. فالأشياء اللي تطلع، واللي تجي مع بعض بنفس الكرت، تتغير كل مباراة،
        // والقاعدة الرياضية ثابتة لأن التبديل واحد لواحد (محتوى FULL_DECK نفسه ما يتغير).
        var POOL = deps.symbolIds || Symbols.SYMBOLS.map(function (x) { return x.id; });
        if (POOL.length < Deck.SYMBOLS) throw new Error('akfash: need at least ' + Deck.SYMBOLS + ' symbols');
        var PICK = Deck.shuffle(POOL, rand).slice(0, Deck.SYMBOLS);
        var CARDS = Deck.FULL_DECK.map(function (card) { return card.map(function (p) { return PICK[p]; }); });

        var M = {
            stage: 'ready',        // ready · play · taken · burned · error · over
            cardNo: 0,             // كم كرت طلع بالنص
            scores: [],
            hands: [],             // رقم كرت كل فريق (index في CARDS)
            redealAt: 0,           // آخر كرت انعاد قبله توزيع كروت الفرق (0 = ما صار)
            center: null,
            shownAt: 0, endsAt: 0,
            pile: [], discard: [],
            last: null,            // آخر كرت انقفل (للكشف): {kind, team, user, symbolId, ms, center, hands, commons}
            winner: null,          // رقم الفريق الفايز
            startedAt: 0
        };
        var N = S.teams;
        for (var z = 0; z < N; z++) { M.scores.push(0); M.hands.push(null); }
        var commons = [];               // الرمز الصحيح لكل فريق — سري لين ينقفل الكرت، ومختلف لكل فريق
        var layouts = {};               // توزيع كل كرت (ثابت من لما يطلع)
        var draws = 0;
        var locks = {}, rate = {}, stats = {};

        function layoutOf(ci) { return layouts[ci] || (layouts[ci] = Layout.layoutCard(CARDS[ci], seedBase + ':' + ci + ':' + draws)); }

        function fresh(ci) { draws++; delete layouts[ci]; layoutOf(ci); return ci; }
        function takeFromPile(ci) { M.pile.splice(M.pile.indexOf(ci), 1); return fresh(ci); }

        /**
         * توزيع جديد (الخطوات 1-6): نختار كرت النص، ثم رمز مختلف من رموزه لكل فريق، ثم لكل فريق
         * كرت من الكومة فيه رمزه (غير كرت النص). كروت تمر برموز مختلفة من كرت النص تكون مختلفة
         * تلقائياً، وكل واحد يشترك مع النص بهذاك الرمز بس (قاعدة المستوي الإسقاطي).
         * @returns {{center:number, hands:number[]}|null}
         */
        function dealFresh() {
            var centers = Deck.shuffle(M.pile, rand);
            for (var c = 0; c < centers.length; c++) {
                var C = centers[c], syms = Deck.shuffle(CARDS[C], rand), hands = [];
                for (var k = 0; k < syms.length && hands.length < N; k++) {
                    var opts = M.pile.filter(function (ci) { return ci !== C && hands.indexOf(ci) < 0 && CARDS[ci].indexOf(syms[k]) >= 0; });
                    if (opts.length) hands.push(opts[rand(opts.length)]);
                }
                if (hands.length === N && checkRound(hands, C, CARDS).ok) return { center: C, hands: hands };
            }
            return null;
        }

        function validCenterIn(list) {
            for (var i = list.length - 1; i >= 0; i--) if (checkRound(M.hands, list[i], CARDS).ok) return list[i];
            return null;
        }

        /**
         * كرت النص الجاي (الخطوة 8): كروت الفرق ثابتة، فنختار من الكومة كرت يحقق الشرط مع كل
         * الفرق. ما فيه؟ نرجّع المستعمل للكومة ونخلطها ونحاول. ما زال ما فيه؟ نعيد توزيع كروت الفرق.
         */
        function pickCenter() {
            var ci = validCenterIn(M.pile);
            if (ci == null && M.discard.length) {
                M.pile = Deck.shuffle(M.pile.concat(M.discard), rand); M.discard = [];
                log('akfash: center pile reshuffled (' + M.pile.length + ' cards)');
                ci = validCenterIn(M.pile);
            }
            if (ci != null) return takeFromPile(ci);
            // إعادة توزيع: كروت الفرق ترجع للكومة وتتوزع من جديد مع كرت نص يحقق الشرط
            M.pile = Deck.shuffle(M.pile.concat(M.hands.filter(function (h) { return h != null; }), M.discard), rand); M.discard = [];
            var d = dealFresh();
            if (!d) return null;
            log('akfash: team cards redealt — no center card fitted all teams');
            d.hands.forEach(takeFromPile);
            M.hands = d.hands; M.redealAt = M.cardNo + 1;
            return takeFromPile(d.center);
        }

        /** الخطوة 7: الجولة ما تبدأ إلا لو الشرط كامل متحقق */
        function computeCommons() {
            var r = checkRound(M.hands, M.center, CARDS);
            if (!r.ok) {
                log('akfash: card ' + M.center + ' stopped — ' + r.errors.join('; '));
                commons = [];
                return false;
            }
            commons = r.answers;
            return true;
        }

        function showCenter(given) {
            var ci = given != null ? given : pickCenter();
            if (ci == null) { M.stage = 'error'; log('akfash: no center card can give every team a different symbol'); return false; }
            M.center = ci; M.cardNo++;
            M.cardMs = S.cardSec * 1000; M.shownAt = now(); M.endsAt = M.shownAt + M.cardMs;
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

        /** الفريق المتصدر لحاله، أو null لو تعادل على الصدارة */
        function leader() {
            var top = Math.max.apply(null, M.scores), at = [];
            M.scores.forEach(function (v, i) { if (v === top) at.push(i); });
            return at.length === 1 ? at[0] : null;
        }

        function stat(user, team) { return stats[user] || (stats[user] = { name: user, team: team, correct: 0, wrong: 0, totalMs: 0, best: null }); }

        var api = {
            settings: S,

            /** خلط الكروت وتوزيع كرت لكل فريق وأول كرت بالنص */
            start: function () {
                if (M.stage !== 'ready') return false;
                var all = Deck.shuffle(CARDS.map(function (_, i) { return i; }), rand).slice(0, S.deckSize);
                M.pile = all; M.discard = [];
                var d = dealFresh();
                if (!d) { M.stage = 'error'; log('akfash: could not deal a valid first round'); return false; }
                d.hands.forEach(takeFromPile);
                M.hands = d.hands;
                M.startedAt = now();
                // أول كرت نص هو اللي انختار بالتوزيع نفسه (الخطوة 1)
                return showCenter(takeFromPile(d.center));
            },

            /**
             * رسالة شات من لاعب منضم لفريق team (0 أو 1).
             * @returns {{code:string, symbolId?:number}} code:
             *   ignored (مو اسم رمز) · not-active · early · locked · rate · wrong · taken
             */
            answer: function (user, team, text) {
                if (!(team >= 0 && team < N) || team !== Math.floor(team)) return { code: 'not-player' };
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
                if (M.winner == null && Math.max.apply(null, M.scores) >= S.target) M.winner = leader();
                if (M.winner != null) { M.stage = 'over'; return false; }
                return showCenter();
            },

            /** إنهاء يدوي: الفايز صاحب النقاط الأعلى (والتعادل بدون فايز) */
            finish: function () {
                if (M.stage === 'ready' || M.stage === 'over') return M.winner;
                if (M.stage === 'play') { M.discard.push(M.center); M.center = null; }
                M.winner = leader();
                M.stage = 'over';
                return M.winner;
            },

            /** تغيير نقاط الفوز وسط المباراة (من إعدادات الشاشة) — يطبّق عند الكرت الجاي */
            setTarget: function (n) { S.target = clampInt(n, 1, 50, S.target); return S.target; },

            /** وقت الكرت وعقوبة الغلط وسط المباراة — يطبّق من الكرت الجاي (الكرت الحالي يكمل وقته) */
            setOptions: function (o) {
                o = o || {};
                if (o.cardSec != null) S.cardSec = clampInt(o.cardSec, 5, 120, S.cardSec);
                if (o.penaltySec != null) S.penaltySec = clampInt(o.penaltySec, 0, 10, S.penaltySec);
                if (o.target != null) api.setTarget(o.target);
                return { target: S.target, cardSec: S.cardSec, penaltySec: S.penaltySec, deckSize: S.deckSize };
            },

            /** رموز كرت من كروت هذي المباراة (للاختبارات والشاشة) */
            cardSymbols: function (ci) { return CARDS[ci] ? CARDS[ci].slice() : null; },
            /** الـ57 رمز اللي انختارت لهذي المباراة */
            symbolsInPlay: function () { return PICK.slice(); },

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
                    cardMs: M.cardMs || S.cardSec * 1000,
                    pile: M.pile.length, discard: M.discard.length, redealAt: M.redealAt,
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
            _debug: { M: M, commons: function () { return commons.slice(); }, layouts: layouts, cards: CARDS }
        };
        return api;
    }

    /** اسم الرمز بالعربي (للكشف بعد نهاية الكرت) */
    function symbolName(id) { var s = Symbols.SYMBOLS[id]; return s ? s.nameAr : ''; }
    function assetOf(id) { var s = Symbols.SYMBOLS[id]; return s ? s.asset.replace(/^\/games\/akfash\//, '') : ''; }
    /** صورة إيموجي أبل للرمز (نفس مصدر إيموجي المنصة)، أو '' للرموز اللي رسمتها أصلية. */
    function appleOf(id) { var s = Symbols.SYMBOLS[id]; return s && s.appleAsset ? s.appleAsset : ''; }

    return { createMatch: createMatch, normalizeSettings: normalizeSettings, checkRound: checkRound, MAX_COMPETITORS: MAX_COMPETITORS, symbolName: symbolName, assetOf: assetOf, appleOf: appleOf, GRACE_MS: GRACE_MS, RATE: RATE, DECK_SIZES: DECK_SIZES };
});
