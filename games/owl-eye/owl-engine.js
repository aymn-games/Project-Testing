/**
 * «عين الحارس» — منطق اللعبة (بدون واجهة ولا Three.js).
 *
 * جولات، وكل جولة أربع مراحل:
 *   choose  وقت الاختيار (20 ثانية افتراضياً): كل لاعب يكتب رقم من 1 إلى 5 = عدد خطواته. أول رقم هو المحسوب.
 *   warn    الحارس يلف راسه ويختار (التعليقات ما تنحسب)
 *   watch   ينكشف الرقم المختار (من 2 إلى 5) ويطلع كل من اختاره أو اختار الرقم اللي قبله أو بعده. رقم 1 آمن دايم.
 *           الإقصاء بالليزر لاعب لاعب: outAt = وقت ضربة كل واحد، والمرحلة تطول على قد عددهم.
 *   walk    السالمين يتقدمون بعدد خطواتهم
 * اللي ما اختار يبقى بمكانه. أول واصل يفوز (أو كل الواصلين حسب الإعداد)، ولو بقى لاعب واحد بس يفوز.
 *
 * الشاشة (game.html) تمسك الساعة وتنادي tick(now). يشتغل بالمتصفح (window.OwlEngine) وبـ node.
 */
(function (root) {
    'use strict';
    var MAX_PICK = 5, WARN = 4000, WALK = 3000;
    var AIM = 2200, SHOT = 1200, SHOT_MIN = 620, SHOTS_MAX = 15000, AFTER = 2200; // الليزر: قبل أول ضربة، بين الضربات، أقل فاصل، أقصى مجموع، بعد آخر ضربة

    /** نفس تطبيع كلمة الدخول ببقية الألعاب (rps-engine.js) */
    function norm(x) {
        return String(x == null ? '' : x).normalize('NFKC').trim()
            .replace(/[\u064B-\u0652\u0640\u200B-\u200F\u202A-\u202E]/g, '')
            .replace(/[٠-٩]/g, function (d) { return String(d.charCodeAt(0) - 0x660); })
            .replace(/[۰-۹]/g, function (d) { return String(d.charCodeAt(0) - 0x6F0); })
            .replace(/[أإآ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه').replace(/\s+/g, ' ').toLowerCase();
    }
    /** رقم من 1 إلى 5، وإلا 0 */
    function parsePick(t) { t = norm(t); return /^[1-5]$/.test(t) ? +t : 0; }
    /** الأرقام اللي تطلع لو الحارس اختار n: هو واللي قبله واللي بعده، بدون 1 */
    function hitBy(n) { return [n - 1, n, n + 1].filter(function (x) { return x >= 2 && x <= MAX_PICK; }); }

    function create(o) {
        o = o || {};
        var rnd = o.random || Math.random, players = [], byId = {};
        var goal = o.goal || 20, chooseMs = o.chooseMs || 20000, winMode = o.winMode === 'all' ? 'all' : 'first';
        var limit = o.limitMs || 0, max = o.maxPlayers || 24;
        var G = { players: players, phase: 'join', phaseEnds: 0, phaseLen: 0, cycle: 0, startedAt: 0, winners: [], reason: '', goal: goal, pick: 0, hit: [], caught: [], shotGap: SHOT };

        function active() { return players.filter(function (p) { return !p.out && !p.home; }); }
        function set(ph, now, ms) { G.phase = ph; G.phaseLen = ms; G.phaseEnds = now + ms; }
        function finish(reason, ids) { G.reason = reason; G.winners = ids; G.phase = 'over'; G.phaseEnds = 0; return true; }
        function homeIds() { return players.filter(function (p) { return p.home; }).sort(function (a, b) { return a.home - b.home; }).map(function (p) { return p.id; }); }
        function lead() { // الأبعد، ولو تساووا اللي وصلها أول
            var a = active().filter(function (p) { return p.steps > 0; }).sort(function (x, y) { return y.steps - x.steps || x.lastAt - y.lastAt; });
            return a.length ? [a[0].id] : [];
        }
        function checkEnd() {
            if (G.phase === 'over' || G.phase === 'join') return true;
            var h = homeIds(), a = active();
            if (winMode === 'first' && h.length) return finish('home', [h[0]]);
            if (!a.length) return finish(h.length ? 'home' : 'owl', h);
            if (a.length === 1 && !h.length) return finish('last', [a[0].id]);
            return false;
        }
        function timeUp(now) {
            if (!limit || now - G.startedAt < limit) return false;
            var h = homeIds(); return finish('time', h.length ? h : lead());
        }
        function choose(now) { G.cycle++; G.pick = 0; G.hit = []; G.caught = []; players.forEach(function (p) { p.choice = 0; }); set('choose', now, chooseMs); }
        function reveal(now) {
            G.pick = 2 + Math.min(MAX_PICK - 2, Math.floor(rnd() * (MAX_PICK - 1))); G.hit = hitBy(G.pick);
            var c = active().filter(function (p) { return G.hit.indexOf(p.choice) >= 0; });
            G.shotGap = Math.max(SHOT_MIN, Math.min(SHOT, SHOTS_MAX / Math.max(1, c.length)));
            G.caught = c.map(function (p, i) { p.out = true; p.outAt = now + AIM + i * G.shotGap; return p.id; });
            set('watch', now, AIM + Math.max(0, c.length - 1) * G.shotGap + AFTER);
        }
        function walk(now) {
            var arrived = [];
            active().forEach(function (p) {
                if (!p.choice) return; p.lastAt = p.choseAt; var total = p.steps + p.choice; p.steps = Math.min(goal, total);
                if (total >= goal) arrived.push([total, p]);
            });
            // وصلوا بنفس الجولة: اللي خطواته أبعد، وبعدها اللي اختار أول
            arrived.sort(function (a, b) { return b[0] - a[0] || a[1].choseAt - b[1].choseAt; }).forEach(function (x, i) { x[1].home = now + i; });
            set('walk', now, WALK);
        }

        /** طلع فعلاً؟ اللي ينتظر دوره بالليزر للحين واقف */
        G.gone = function (p, now) { return p.out && now >= (p.outAt || 0); };
        G.player = function (id) { return byId[id] || null; };
        G.active = active;
        G.ranking = function () { return players.slice().sort(function (a, b) { return (b.home ? 1 : 0) - (a.home ? 1 : 0) || (a.home || 0) - (b.home || 0) || (a.out ? 1 : 0) - (b.out ? 1 : 0) || b.steps - a.steps || a.lastAt - b.lastAt; }); };
        G.join = function (p) {
            if (G.phase !== 'join' || !p || !p.id || byId[p.id] || players.length >= max) return null;
            var q = { id: p.id, name: String(p.name || p.id), avatarUrl: p.avatarUrl || '', steps: 0, lastAt: 0, choice: 0, choseAt: 0, out: false, home: 0 };
            players.push(q); byId[q.id] = q; return q;
        };
        G.start = function (now) {
            if (G.phase !== 'join' || players.length < 2) return false;
            G.startedAt = now; choose(now); return true;
        };
        /** اختيار اللاعب لهالجولة. ترجع true لو انحسب */
        G.choose = function (id, n, now) {
            var p = byId[id]; if (G.phase !== 'choose' || !p || p.out || p.home || p.choice || !(n >= 1 && n <= MAX_PICK)) return false;
            p.choice = n; p.choseAt = now;
            if (active().every(function (x) { return x.choice; })) G.phaseEnds = Math.min(G.phaseEnds, now + 1200); // الكل اختار: ما فيه داعي ننتظر
            return true;
        };
        G.kick = function (id) {
            var p = byId[id]; if (!p) return false;
            if (G.phase === 'join') { players.splice(players.indexOf(p), 1); delete byId[id]; return true; }
            if (p.out || G.phase === 'over') return false;
            p.out = true; p.outAt = 0; p.home = 0; p.kicked = true; checkEnd(); return true;
        };
        /** ترجع اسم المرحلة الجديدة لو تغيّرت، وإلا null */
        G.tick = function (now) {
            if (G.phase === 'join' || G.phase === 'over' || now < G.phaseEnds) return null;
            if (G.phase === 'choose') set('warn', now, WARN);
            else if (G.phase === 'warn') reveal(now);
            else if (G.phase === 'watch') { if (!checkEnd()) walk(now); }
            else if (!checkEnd() && !timeUp(now)) choose(now);
            return G.phase;
        };
        return G;
    }
    var api = { create: create, norm: norm, parsePick: parsePick, hitBy: hitBy };
    if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.OwlEngine = api;
}(typeof window !== 'undefined' ? window : this));
