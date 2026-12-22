/**
 * «رقم الحظ» — محرك القواعد (بدون DOM). يشتغل بالمتصفح (window.LNEngine) وبـNode (module.exports).
 *
 * فريقين. كل فريق له خانات أساسية (لين 8)، والباقين احتياط بالترتيب. الدور يتبادل بين الفريقين،
 * وداخل الفريق يمشي على الخانات بالترتيب. صاحب الدور يختار ماكينة، فتطلع 3 أرقام:
 *   7 وحدة ← إقصاء لاعب · سبعتين ← لاعبين · 777 ← 5 لاعبين (السبعات بأي مكان)
 *   رقمين متشابهين متجاورين غير السبعة (22، 44...) ← إقصاء احتياطي واحد من الخصم يختاره صاحب الدور
 * بدل الإقصاء يقدر صاحب الدور يرجّع لاعبين طلعوا من فريقه بنفس العدد: يرجعون لخانة فاضية، أو آخر الاحتياط.
 * اللي يطلع من الأساسيين يدخل مكانه أول احتياطي بنفس الخانة. الفريق اللي ما يبقى له أحد يخسر.
 */
(function (root) {
    'use strict';
    var KILLS = [0, 1, 2, 5]; // حسب عدد السبعات
    var LUCK = { low: 0.1, mid: 0.2, high: 0.3 }; // احتمال السبعة بكل خانة

    function create(lists, size) {
        return {
            size: size, turn: 0, turns: 0,
            teams: lists.map(function (l) {
                var seats = l.slice(0, size);
                return { seats: seats, bench: l.slice(size), out: [], total: l.length, cur: 0 };
            })
        };
    }
    function occupied(team) { var r = []; team.seats.forEach(function (p, i) { if (p) r.push(i); }); return r; }
    function remaining(team) { return occupied(team).length + team.bench.length; }
    function current(g) { var t = g.teams[g.turn]; return t.seats[t.cur] || null; }

    /** ينتهي الدور: الفريق الحالي يتقدّم لخانته الجاية، والدور يروح للفريق الثاني */
    function next(g) {
        step(g.teams[g.turn]); g.turns++; g.turn = 1 - g.turn;
        var t = g.teams[g.turn]; if (!t.seats[t.cur]) step(t); // صاحب الخانة خرج وما له بديل
    }
    function step(t) {
        for (var i = 1; i <= t.seats.length; i++) { var k = (t.cur + i) % t.seats.length; if (t.seats[k]) { t.cur = k; return; } }
    }

    function roll(p7, rnd) {
        rnd = rnd || Math.random; var d = [];
        for (var i = 0; i < 3; i++) { if (rnd() < p7) d.push(7); else { var n = Math.floor(rnd() * 9); d.push(n >= 7 ? n + 1 : n); } }
        return d;
    }
    function evaluate(d) {
        var s = d.filter(function (x) { return x === 7; }).length;
        return { sevens: s, kills: KILLS[s], bench: (d[0] === d[1] && d[0] !== 7) || (d[1] === d[2] && d[1] !== 7) ? 1 : 0 };
    }

    /** يقصي أصحاب الخانات (كلهم مرة وحدة)، وبعدها يدخل الاحتياط مكانهم بالترتيب */
    function killSeats(g, k, seats) {
        var t = g.teams[k], gone = [], came = [];
        seats.forEach(function (i) { var p = t.seats[i]; if (p) { t.seats[i] = null; t.out.push(p); gone.push({ seat: i, player: p }); } });
        gone.forEach(function (x) { var p = t.bench.shift(); if (p) { t.seats[x.seat] = p; came.push({ seat: x.seat, player: p }); } });
        return { gone: gone, came: came };
    }
    /** يقصي احتياطي: i مكانه بالاحتياط، وبدونه عشوائي */
    function killBench(g, k, i) {
        var t = g.teams[k]; if (!t.bench.length) return null;
        var p = t.bench.splice(i >= 0 ? i : Math.floor(Math.random() * t.bench.length), 1)[0]; t.out.push(p); return p;
    }
    /** يرجّع لاعبين من اللي طلعوا (idx = أماكنهم بـout). seat = -1 لو راح للاحتياط */
    function revive(g, k, idx) {
        var t = g.teams[k], back = idx.map(function (i) { return t.out[i]; }).filter(Boolean);
        t.out = t.out.filter(function (p) { return back.indexOf(p) < 0; });
        return back.map(function (p) { var s = t.seats.indexOf(null); if (s >= 0) t.seats[s] = p; else t.bench.push(p); return { seat: s, player: p }; });
    }
    /** الفريق الفايز (0/1) أو -1. timeUp: خلص الوقت فيفوز اللي باقي له لاعبين أكثر، والتعادل يكمّل */
    function winner(g, timeUp) {
        var a = remaining(g.teams[0]), b = remaining(g.teams[1]);
        if (!b) return 0; if (!a) return 1;
        return timeUp && a !== b ? (a > b ? 0 : 1) : -1;
    }

    function digits(s) {
        return String(s == null ? '' : s).normalize('NFKC').replace(/[٠-٩]/g, function (d) { return d.charCodeAt(0) - 0x660; })
            .replace(/[۰-۹]/g, function (d) { return d.charCodeAt(0) - 0x6F0; }).trim();
    }
    /** أرقام من الشات بين 1 وmax: «3»، «٣»، «1 4 5»، «145». أي حرف بالرسالة ← فاضي */
    function parseNums(text, max) {
        var s = digits(text); if (/[^\d\s#.,،\-+]/.test(s)) return [];
        var out = []; (s.match(/\d+/g) || []).forEach(function (w) {
            (max < 10 && w.length > 1 ? w.split('') : [w]).forEach(function (x) { x = +x; if (x >= 1 && x <= max && out.indexOf(x) < 0) out.push(x); });
        });
        return out;
    }
    /** رقم الماكينة: لازم رقم واحد بس (1-3) */
    function parseMachine(text) { var m = /^#?([1-3])$/.exec(digits(text)); return m ? +m[1] : 0; }

    var E = { LUCK: LUCK, create: create, occupied: occupied, remaining: remaining, current: current, next: next, roll: roll, evaluate: evaluate,
        killSeats: killSeats, killBench: killBench, revive: revive, winner: winner, parseNums: parseNums, parseMachine: parseMachine, digits: digits };
    if (typeof module !== 'undefined' && module.exports) module.exports = E; else root.LNEngine = E;
}(typeof window !== 'undefined' ? window : this));
