/**
 * منطق "القنبلة" لتحدي البثوث — على الخادم (الخادم هو الحكم).
 *
 * الفريق = البث: الفريق 0 = جمهور بث منشئ التحدي، والفريق 1 = جمهور بث
 * الخصم. كلمة الدخول وحدة للبثين (يختارها المنشئ، الافتراضي «دخول»)، وكل
 * لاعب ينضم لفريق البث اللي كتبها بشاته. اللي انضم لفريق ما يقدر ينضم للثاني.
 *
 * اللعب: كل فريق أرقامه من 1. المنشئ يبدأ كل جولة، والقنبلة تبدأ مع لاعب
 * عشوائي من الفريقين. صاحب القنبلة يكتب بشات بثه رقم لاعب من الفريق الثاني
 * فتنتقل له. لما يخلص الوقت تنفجر بيد صاحبها وينقصى. الفريق اللي ما يبقى
 * فيه لاعب يخسر.
 *
 * هذا الملف منطق خالص: ما يعرف شي عن تيك توك أو WebSocket. المؤقتات يديرها
 * challenge-match.js عبر hooks.schedule/onChange/onWin/onRoundStart.
 */
'use strict';

var BOMB_SECS = [20, 25, 30, 35];
var LOBBY_MIN_SEC = 15, LOBBY_MAX_SEC = 300, LOBBY_DEF_SEC = 60;
var MAX_PLAYERS = 50;                   // حد ثابت لكل فريق
var BOOM_MS = 3300;                     // عرض الانفجار قبل الجولة اللي بعدها
var MAX_LOG = 40;

function clampInt(v, min, max, def) {
    var n = Math.floor(Number(v));
    return isNaN(n) ? def : Math.min(max, Math.max(min, n));
}

function cleanBombSec(v) {
    var n = parseInt(v, 10);
    return BOMB_SECS.indexOf(n) >= 0 ? n : 20;
}

// تطبيع النص قبل المقارنة — نفس norm بـ games/bomb/bm-platform.js.
function norm(s) {
    return String(s == null ? '' : s).normalize('NFKC').trim()
        .replace(/[٠-٩]/g, function (d) { return String(d.charCodeAt(0) - 0x0660); })
        .replace(/[۰-۹]/g, function (d) { return String(d.charCodeAt(0) - 0x06F0); })
        .replace(/[\u064B-\u0670\u065F\u06D6-\u06ED\u0640]/g, '').replace(/[\u200B-\u200F\u202A-\u202E\u2066-\u2069\uFEFF]/g, '')
        .replace(/[أإآٱٲٳ]/g, 'ا').replace(/[ةۃہە]/g, 'ه')
        .replace(/[ىیېۍ]/g, 'ي').replace(/ؤ/g, 'و').replace(/ئ/g, 'ي').replace(/ء/g, '').replace(/ک/g, 'ك')
        .toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, '')
        .split(/\s+/).map(function (w) { return w.replace(/^ال/, ''); }).join('')
        .replace(/(\p{L})\1+/gu, '$1');
}

/** رقم لاعب من تعليق (يقبل الأرقام العربية والفارسية). */
function numberOf(text) {
    var t = String(text == null ? '' : text).normalize('NFKC').trim()
        .replace(/[٠-٩]/g, function (d) { return String(d.charCodeAt(0) - 0x0660); })
        .replace(/[۰-۹]/g, function (d) { return String(d.charCodeAt(0) - 0x06F0); });
    return /^\d{1,3}$/.test(t) ? Number(t) : 0;
}

function cleanKeyword(v) { return String(v == null ? '' : v).replace(/\s+/g, ' ').trim().slice(0, 24); }

/** جزء المنشئ (مع الدعوة): كلمة الدخول + المسموح لهم + وقت القنبلة + خلط الأرقام + وقت انتظار اللوبي. */
function sanitizeHostSettings(raw) {
    raw = raw || {};
    return {
        keyword: cleanKeyword(raw.keyword) || 'دخول',
        followers1: Boolean(raw.followersOnly),
        bombSec: cleanBombSec(raw.bombSec),
        shuffle: Boolean(raw.shuffle),
        lobbySec: clampInt(raw.lobbySec, LOBBY_MIN_SEC, LOBBY_MAX_SEC, LOBBY_DEF_SEC)
    };
}

/** جزء الخصم (بعد القبول): المسموح لهم بفريقه. */
function sanitizeGuestSettings(raw) {
    raw = raw || {};
    return { followers2: Boolean(raw.followersOnly) };
}

/** إعدادات المباراة النهائية. اسم الفريق = اسم حساب الستريمر. */
function sanitizeSettings(raw, sideNames) {
    raw = raw || {};
    return {
        team1: (sideNames && sideNames[0]) || 'الفريق 1',
        team2: (sideNames && sideNames[1]) || 'الفريق 2',
        keyword: cleanKeyword(raw.keyword) || 'دخول',
        followersOnly: [Boolean(raw.followers1), Boolean(raw.followers2)],
        bombSec: cleanBombSec(raw.bombSec),
        shuffle: Boolean(raw.shuffle),
        lobbySec: clampInt(raw.lobbySec, LOBBY_MIN_SEC, LOBBY_MAX_SEC, LOBBY_DEF_SEC),
        maxPlayers: MAX_PLAYERS
    };
}

/**
 * @param {Object} settings - ناتج sanitizeSettings
 * @param {{schedule: function(fn, ms), onChange: function(), onRoundStart: function(), onWin: function(winnerIdx, durationMs)}} hooks
 */
function createBomb(settings, hooks) {
    var S = {
        // teams: الاسم وعدد الباقين (score) — challenge-match يقراها لقائمة المباريات وجائزة الفوز.
        teams: [
            { name: settings.team1, players: [], score: 0 },
            { name: settings.team2, players: [], score: 0 }
        ],
        players: [],            // [{id, name, team, tnum, out, avatar, frame}]
        // lobby | idle | live | boom | over
        phase: 'lobby',
        round: 1,
        lobbyEndsAt: null,      // يبدأ العد لما يتصل البثين
        holder: null,           // id صاحب القنبلة
        holderSeq: 0,
        endsAt: null,           // وقت الانفجار (وقت الخادم)
        total: settings.bombSec * 1000,
        paused: false,
        pauseLeft: 0,
        passes: 0,
        throws: [],             // رميات الجولة الحالية (الأحدث أول) [{from, to, left}]
        victim: null,
        killer: null,           // {name, num}
        winner: null,
        log: []
    };
    var byName = {};            // name -> player
    var nameByUid = {};         // معرّف تيك توك -> name
    var sideByUid = {};         // معرّف تيك توك -> الفريق اللي انضم له
    var nextId = 1;
    var token = 0;              // يلغي مؤقتات الجولة القديمة
    var lobbyExpired = false;
    var matchStartedAt = null;

    function log(kind, text) {
        S.log.unshift({ kind: kind, text: text, at: Date.now() });
        if (S.log.length > MAX_LOG) S.log.length = MAX_LOG;
    }
    function alive(team) { return S.players.filter(function (p) { return !p.out && (team == null || p.team === team); }); }
    function syncTeams() {
        S.teams.forEach(function (t, i) {
            t.players = S.players.filter(function (p) { return p.team === i; }).map(function (p) { return p.name; });
            t.score = alive(i).length;
        });
    }
    function durationMs() { return matchStartedAt ? Date.now() - matchStartedAt : 0; }

    function nameFor(p) {
        var key = String(p.id);
        if (nameByUid[key]) {
            var known = byName[nameByUid[key]];
            if (known) { if (p.avatarUrl && !known.avatar) known.avatar = p.avatarUrl; if (p.frame) known.frame = p.frame; }
            return nameByUid[key];
        }
        var base = String(p.name || p.id).trim() || key, name = base, k = 2;
        while (byName[name]) name = base + ' ' + (k++);
        nameByUid[key] = name;
        return name;
    }

    /* ---- اللوبي ---- */
    function canStart() { return [0, 1].every(function (t) { return alive(t).length > 0; }); }

    function startMatch() {
        if (S.phase !== 'lobby') return { ok: false, error: 'busy' };
        if (!canStart()) return { ok: false, error: 'need_players' };
        S.phase = 'idle';
        S.lobbyEndsAt = null;
        matchStartedAt = Date.now();
        if (settings.shuffle) renumber();
        log('round', 'بدأت المباراة: ' + S.teams[0].name + ' (' + alive(0).length + ') ضد ' + S.teams[1].name + ' (' + alive(1).length + ')');
        hooks.onChange();
        return { ok: true };
    }

    // «تغيير الأرقام كل جولة»: الباقين بكل فريق ياخذون 1..k بترتيب عشوائي، والمقصيين بعدهم.
    function renumber() {
        [0, 1].forEach(function (t) {
            var al = alive(t), nums = al.map(function (_, i) { return i + 1; });
            for (var i = nums.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)), x = nums[i]; nums[i] = nums[j]; nums[j] = x; }
            al.forEach(function (p, i) { p.tnum = nums[i]; });
            var nx = al.length;
            S.players.filter(function (p) { return p.team === t && p.out; }).sort(function (a, b) { return a.tnum - b.tnum; }).forEach(function (p) { p.tnum = ++nx; });
        });
    }

    /* ---- الجولة ---- */
    function startRound() {
        if (S.phase !== 'idle') return { ok: false, error: S.phase === 'over' ? 'match_over' : S.phase === 'lobby' ? 'in_lobby' : 'busy' };
        if (!canStart()) return { ok: false, error: 'need_players' };
        var A = alive();
        var h = A[Math.floor(Math.random() * A.length)];
        S.phase = 'live';
        S.paused = false;
        S.pauseLeft = 0;
        S.holder = h.id;
        S.holderSeq++;
        S.total = settings.bombSec * 1000;
        S.endsAt = Date.now() + S.total;
        S.throws = [];
        S.victim = null;
        S.killer = null;
        log('round', 'الجولة ' + S.round + ' بدأت — القنبلة مع ' + h.name);
        armTimer(S.total);
        hooks.onChange();
        return { ok: true };
    }

    function armTimer(ms) {
        var tk = ++token;
        hooks.schedule(function () { if (tk === token && S.phase === 'live' && !S.paused) explode(); }, ms);
    }

    function togglePause() {
        if (S.phase !== 'live') return { ok: false, error: 'not_live' };
        if (!S.paused) {
            token++;
            S.paused = true;
            S.pauseLeft = Math.max(0, S.endsAt - Date.now());
            S.endsAt = null;
            log('round', 'إيقاف مؤقت');
        } else {
            S.paused = false;
            S.endsAt = Date.now() + S.pauseLeft;
            armTimer(S.pauseLeft);
            log('round', 'استئناف');
        }
        hooks.onChange();
        return { ok: true };
    }

    function pass(from, num) {
        var to = S.players.filter(function (p) { return !p.out && p.team !== from.team && p.tnum === num; })[0];
        if (!to) return false;
        S.holder = to.id;
        S.holderSeq++;
        S.passes++;
        S.throws.unshift({ from: from.name, to: to.name, left: Math.max(0, S.endsAt - Date.now()) });
        if (S.throws.length > 5) S.throws.length = 5;
        return true;
    }

    function explode() {
        token++;
        var v = byId(S.holder);
        if (!v) return;
        v.out = true;
        // اللي أقصاه = آخر لاعب رمى القنبلة عليه بهذي الجولة، وإلا ما فيه أحد (انفجرت بيده من البداية).
        var last = S.throws[0], kp = last && last.to === v.name ? byName[last.from] : null;
        S.phase = 'boom';
        S.endsAt = null;
        S.victim = v.id;
        S.killer = kp ? { name: kp.name, num: kp.tnum } : null;
        syncTeams();
        log('boom', 'انفجرت القنبلة بيد ' + v.name + (kp ? ' — رماها عليه ' + kp.name : ''));
        var tk = token;
        hooks.schedule(function () { if (tk === token && S.phase === 'boom') afterBoom(); }, BOOM_MS);
        hooks.onChange();
    }

    function afterBoom() {
        var down = [0, 1].filter(function (t) { return !alive(t).length; });
        if (down.length) { win(down[0] === 0 ? 1 : 0); return; }
        S.phase = 'idle';
        S.holder = null;
        S.round++;
        if (settings.shuffle) renumber();
        hooks.onChange();
    }

    function win(w) {
        token++;
        S.phase = 'over';
        S.holder = null;
        S.endsAt = null;
        S.paused = false;
        S.winner = w;
        syncTeams();
        log('win', 'فوز ' + S.teams[w].name + ' — ما بقى لاعبين بـ ' + S.teams[1 - w].name);
        hooks.onWin(w, durationMs());
        hooks.onChange();
    }

    function byId(id) { return S.players.filter(function (p) { return p.id === id; })[0] || null; }

    /** مباراة جديدة بنفس اللاعبين (بعد الفوز). */
    function newGame() {
        if (S.phase !== 'over') return { ok: false, error: 'busy' };
        token++;
        S.players.forEach(function (p) { p.out = false; });
        [0, 1].forEach(function (t) {
            S.players.filter(function (p) { return p.team === t; }).sort(function (a, b) { return a.tnum - b.tnum; }).forEach(function (p, i) { p.tnum = i + 1; });
        });
        if (settings.shuffle) renumber();
        S.phase = 'idle';
        S.round = 1;
        S.holder = null;
        S.passes = 0;
        S.throws = [];
        S.victim = null;
        S.killer = null;
        S.winner = null;
        matchStartedAt = Date.now();
        syncTeams();
        hooks.onRoundStart();
        log('round', 'مباراة جديدة بنفس اللاعبين');
        hooks.onChange();
        return { ok: true };
    }

    var api = {
        state: function () {
            var view = JSON.parse(JSON.stringify(S));
            view.settings = {
                keyword: settings.keyword, followersOnly: settings.followersOnly, bombSec: settings.bombSec,
                shuffle: settings.shuffle, lobbySec: settings.lobbySec, maxPlayers: settings.maxPlayers
            };
            return view;
        },

        /** البثين اتصلوا: يبدأ عدّاد انتظار اللوبي (مرة وحدة). */
        onStreamsReady: function () {
            if (S.phase !== 'lobby' || S.lobbyEndsAt || lobbyExpired) return;
            S.lobbyEndsAt = Date.now() + settings.lobbySec * 1000;
            hooks.schedule(function () {
                if (S.phase !== 'lobby') return;
                lobbyExpired = true;
                S.lobbyEndsAt = null;
                if (canStart()) startMatch();
                else log('round', 'انتهى وقت اللوبي — المباراة تبدأ أول ما يصير بكل فريق لاعب');
                hooks.onChange();
            }, settings.lobbySec * 1000);
            hooks.onChange();
        },

        /** تعليق من شات البث رقم side (0 أو 1). */
        onChat: function (side, p) {
            if (!p || typeof p.text !== 'string' || !p.id) return false;
            var uid = String(p.id);

            // الانضمام بلوبي الدخول: كلمة الدخول من شات بثه هو.
            if (S.phase === 'lobby') {
                if (norm(p.text) !== norm(settings.keyword)) return false;
                if (sideByUid[uid] !== undefined && sideByUid[uid] !== side) return false;
                var name = nameFor(p);
                if (byName[name]) return false;
                if (settings.followersOnly[side] && !p.isFollower) return false;
                if (S.players.filter(function (x) { return x.team === side; }).length >= settings.maxPlayers) return false;
                sideByUid[uid] = side;
                var pl = { id: nextId++, uid: uid, name: name, team: side, tnum: S.players.filter(function (x) { return x.team === side; }).length + 1, out: false, avatar: p.avatarUrl || null, frame: p.frame || null };
                byName[name] = pl;
                S.players.push(pl);
                syncTeams();
                log('join', name + ' انضم لـ ' + S.teams[side].name);
                if (lobbyExpired && canStart()) startMatch();
                return true;
            }

            // الرمي: بس صاحب القنبلة، ومن شات بثه، والرقم لاعب من الفريق الثاني.
            if (S.phase !== 'live' || S.paused) return false;
            if (sideByUid[uid] !== side) return false;
            var holder = byId(S.holder);
            if (!holder || holder.uid !== uid) return false;
            var n = numberOf(p.text);
            if (!n) return false;
            return pass(holder, n);
        },

        /** إنهاء لوبي الدخول وبدء المباراة قبل انتهاء الوقت (المنشئ). */
        startMatch: startMatch,
        /** بدء جولة (المنشئ). */
        startRound: startRound,
        /** إيقاف مؤقت / استئناف (المنشئ). */
        togglePause: togglePause,
        /** مباراة جديدة بنفس اللاعبين بعد الفوز (المنشئ). */
        newGame: newGame,

        /** إخراج لاعب من فريق بثه: باللوبي يطلع (ويقدر يرجع)، وبعد البدء ينقصى. */
        kick: function (side, name) {
            if (S.phase === 'over') return { ok: false, error: 'ended' };
            var p = byName[name];
            if (!p || p.team !== side) return { ok: false, error: 'not_found' };
            if (S.phase === 'lobby') {
                S.players = S.players.filter(function (x) { return x !== p; });
                delete byName[name];
                S.players.filter(function (x) { return x.team === side; }).forEach(function (x, i) { x.tnum = i + 1; });
                syncTeams();
                log('kick', name + ' طلع من ' + S.teams[side].name);
                return { ok: true };
            }
            if (p.out) return { ok: false, error: 'not_found' };
            if (S.phase === 'live' && S.holder === p.id) return { ok: false, error: 'holder' };
            p.out = true;
            syncTeams();
            log('kick', name + ' انقصى من ' + S.teams[side].name);
            if (!alive(side).length) win(1 - side);
            return { ok: true };
        },

        /** كل اللاعبين للنقاط: [{tiktokUsername, team}] */
        participants: function () {
            return S.players.map(function (p) {
                return { tiktokUsername: String(p.uid || '').replace(/^tiktok:/, ''), team: p.team };
            }).filter(function (x) { return x.tiktokUsername; });
        }
    };
    return api;
}

module.exports = {
    sanitizeHostSettings: sanitizeHostSettings,
    sanitizeGuestSettings: sanitizeGuestSettings,
    sanitizeSettings: sanitizeSettings,
    createBomb: createBomb,
    _norm: norm,
    _numberOf: numberOf
};
