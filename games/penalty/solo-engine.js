/**
 * منطق "بلنتي" بوضع «في بثي» — في المتصفح (بث واحد بدون خادم المباريات).
 *
 * نفس قواعد مباراة البثين (backend/challenge/penalty-logic.js) حرفياً،
 * الفرق الوحيد إن الفريقين من جمهور نفس البث: كلمة الدخول 1 = الفريق
 * الأول و2 = الفريق الثاني، كلها من شات بث الستريمر. اللي ينضم لفريق ما
 * يقدر ينضم للثاني. أي تعديل على القواعد هناك لازم ينعكس هنا.
 *
 * عدد الجولات يختاره الستريمر (1 أو 3 أو 5، الافتراضي 3): أول فريق ياخذ أغلبها يفوز. كل جولة لها وقت، وكل فريق
 * يسدد بالدور على مرماه: صاحب الدور يكتب رقم الزاوية (1–4) بالشات خلال
 * وقت الركلة، والحارس يرتمي لزاوية عشوائية — زاوية مختلفة = هدف، نفس
 * الزاوية = صدّها، بدون رقم = ضاعت. التعادل بنهاية الجولة = ركلات ترجيح
 * حاسمة لين يسجل فريق ويضيّع الثاني.
 *
 * window.AGPPenaltySolo.create(settings, hooks) — hooks: {onChange(), onWin(winnerIdx, durationMs)}
 */
(function () {
    'use strict';

    var KEYWORDS = ['1', '2'];
    var ROUND_COUNTS = [1, 3, 5], ROUNDS_DEF = 3;   // نفس backend/challenge/penalty-logic.js
    function cleanRounds(v) { return ROUND_COUNTS.indexOf(Number(v)) >= 0 ? Number(v) : ROUNDS_DEF; }
    var ROUND_MINUTES = [3, 4, 5];
    var LOBBY_MIN_SEC = 15, LOBBY_MAX_SEC = 300, LOBBY_DEF_SEC = 60;
    var MAX_PLAYERS = 25;                   // حد ثابت لكل فريق
    var SHOT_SECS = [10, 15, 20];
    var RUN_MS = 800, FLIGHT_MS = 750, NEXT_MS = 1900;
    var FIRST_TURN_MS = [800, 3800];        // الفريق الثاني يبدأ بعد الأول بـ3 ثواني
    var INTRO_MS = 30000;
    var COUNTDOWN_MS = 3300;
    var ROUND_END_MS = 7000;
    var SUDDEN_GAP_MS = 2500;
    var MAX_LOG = 60;

    function rand(n) { return Math.floor(Math.random() * n); }

    function clampInt(v, min, max, def) {
        var n = Math.floor(Number(v));
        return isNaN(n) ? def : Math.min(max, Math.max(min, n));
    }

    function cleanTeamName(v) { return String(v || '').trim().slice(0, 24); }

    function cornerOf(text) {
        var t = String(text == null ? '' : text).normalize('NFKC').trim()
            .replace(/[٠-٩]/g, function (d) { return String(d.charCodeAt(0) - 0x0660); })
            .replace(/[۰-۹]/g, function (d) { return String(d.charCodeAt(0) - 0x06F0); });
        return /^[1-4]$/.test(t) ? Number(t) : 0;
    }

    /** إعدادات المباراة من شاشة الإعدادات. اسم الفريق الفاضي = الفريق 1 / الفريق 2. */
    function sanitizeSettings(raw) {
        raw = raw || {};
        var fo = Boolean(raw.followersOnly);
        return {
            team1: cleanTeamName(raw.team1) || 'الفريق 1',
            team2: cleanTeamName(raw.team2) || 'الفريق 2',
            keywords: KEYWORDS.slice(),
            followersOnly: [fo, fo],
            roundMinutes: ROUND_MINUTES.indexOf(Number(raw.roundMinutes)) >= 0 ? Number(raw.roundMinutes) : 4,
            lobbySec: clampInt(raw.lobbySec, LOBBY_MIN_SEC, LOBBY_MAX_SEC, LOBBY_DEF_SEC),
            rounds: cleanRounds(raw.rounds),
            roundsToWin: Math.floor(cleanRounds(raw.rounds) / 2) + 1,
            shotSec: SHOT_SECS.indexOf(Number(raw.shotSec)) >= 0 ? Number(raw.shotSec) : 10,
            maxPlayers: MAX_PLAYERS
        };
    }

    function blankTurn() {
        return { seq: 0, idx: -1, shooter: null, next: null, endsAt: null, shot: 0, dive: 0, res: '', ph: 'idle' };
    }

    function create(settings, hooks) {
        var timers = [];
        function schedule(fn, ms) { timers.push(setTimeout(fn, ms)); }

        var S = {
            teams: [
                { name: settings.team1, players: [], score: 0 },
                { name: settings.team2, players: [], score: 0 }
            ],
            // lobby | intro | countdown | playing | sudden | roundEnd | over
            phase: 'lobby',
            round: 0,
            roundsWon: [0, 0],
            lobbyEndsAt: null,
            phaseEndsAt: null,
            roundEndsAt: null,
            clockOver: false,
            suddenPair: 0,
            turns: [blankTurn(), blankTurn()],
            lastRound: null,
            forfeit: null,          // الفريق اللي خسر لأن كل لاعبينه انقصوا
            playerGoals: {},
            winner: null,
            log: []
        };
        var players = {};           // name -> {id, side, avatar, frame}
        var nameById = {};          // id -> name
        var sideById = {};          // id -> الفريق اللي انضم له
        var turnIdx = [-1, -1];
        var roundToken = 0;
        var lobbyExpired = false;
        var matchStartedAt = null;

        function log(kind, text) {
            S.log.unshift({ kind: kind, text: text, at: Date.now() });
            if (S.log.length > MAX_LOG) S.log.length = MAX_LOG;
        }

        function nameFor(p) {
            var key = String(p.id);
            if (nameById[key]) {
                var known = players[nameById[key]];
                if (p.avatarUrl && !known.avatar) known.avatar = p.avatarUrl;
                if (p.frame) known.frame = p.frame;
                return nameById[key];
            }
            var base = String(p.name || p.id).trim() || key, name = base, k = 2;
            while (players[name]) name = base + ' ' + (k++);
            players[name] = { id: p.id, side: null, avatar: p.avatarUrl || null, frame: p.frame || null };
            nameById[key] = name;
            return name;
        }

        function durationMs() { return matchStartedAt ? Date.now() - matchStartedAt : 0; }

        /* ---- اللوبي ---- */
        function canStart() { return S.teams.every(function (t) { return t.players.length > 0; }); }

        function startMatch() {
            if (S.phase !== 'lobby') return { ok: false, error: 'busy' };
            if (!canStart()) return { ok: false, error: 'need_players' };
            S.phase = 'intro';
            S.lobbyEndsAt = null;
            S.phaseEndsAt = Date.now() + INTRO_MS;
            matchStartedAt = Date.now();
            log('round', 'بدأت المباراة: ' + S.teams[0].name + ' (' + S.teams[0].players.length + ') ضد ' + S.teams[1].name + ' (' + S.teams[1].players.length + ')');
            var tk = ++roundToken;
            schedule(function () { if (tk === roundToken && S.phase === 'intro') beginCountdown(); }, INTRO_MS);
            hooks.onChange();
            return { ok: true };
        }

        function beginCountdown() {
            S.phase = 'countdown';
            S.round++;
            S.teams.forEach(function (t) { t.score = 0; });
            S.turns = [blankTurn(), blankTurn()];
            S.clockOver = false;
            S.suddenPair = 0;
            S.roundEndsAt = null;
            S.phaseEndsAt = Date.now() + COUNTDOWN_MS;
            var tk = ++roundToken;
            schedule(function () { if (tk === roundToken) beginRound(tk); }, COUNTDOWN_MS);
            hooks.onChange();
        }

        /* ---- الجولة ---- */
        function beginRound(tk) {
            S.phase = 'playing';
            S.phaseEndsAt = null;
            S.roundEndsAt = Date.now() + settings.roundMinutes * 60000;
            log('round', 'الجولة ' + S.round + ' بدأت');
            [0, 1].forEach(function (k) {
                schedule(function () { if (tk === roundToken && !S.clockOver) startTurn(k, tk); }, FIRST_TURN_MS[k]);
            });
            schedule(function () { if (tk === roundToken) clockDone(tk); }, settings.roundMinutes * 60000);
            hooks.onChange();
        }

        function startTurn(k, tk) {
            var P = S.teams[k].players;
            if (!P.length) return;
            turnIdx[k]++;
            var i = turnIdx[k];
            var t = S.turns[k];
            S.turns[k] = {
                seq: t.seq + 1, idx: i,
                shooter: P[i % P.length], next: P[(i + 1) % P.length],
                endsAt: Date.now() + settings.shotSec * 1000,
                shot: 0, dive: 0, res: '', ph: 'ready'
            };
            var seq = S.turns[k].seq;
            schedule(function () {
                var cur = S.turns[k];
                if (tk !== roundToken || cur.seq !== seq || cur.ph !== 'ready') return;
                resolve(k, tk, 'miss');
            }, settings.shotSec * 1000);
            hooks.onChange();
        }

        function shoot(k, corner, tk) {
            var t = S.turns[k], seq = t.seq;
            t.shot = corner;
            t.ph = 'run';
            t.endsAt = null;
            schedule(function () {
                var cur = S.turns[k];
                if (tk !== roundToken || cur.seq !== seq) return;
                cur.dive = 1 + rand(4);
                cur.ph = 'kick';
                hooks.onChange();
                schedule(function () {
                    if (tk !== roundToken || S.turns[k].seq !== seq) return;
                    resolve(k, tk, cur.shot !== cur.dive ? 'goal' : 'save');
                }, FLIGHT_MS);
            }, RUN_MS);
            hooks.onChange();
        }

        function resolve(k, tk, res) {
            var t = S.turns[k], team = S.teams[k];
            t.res = res;
            t.ph = 'done';
            t.endsAt = null;
            if (res === 'goal') { team.score++; S.playerGoals[t.shooter] = (S.playerGoals[t.shooter] || 0) + 1; }
            log(res, t.shooter + (res === 'goal' ? ' سجّل هدف لـ ' + team.name : res === 'save' ? ' — صدّها الحارس' : ' — ضاعت الركلة (انتهى الوقت)'));
            if (S.phase === 'sudden') {
                hooks.onChange();
                if (S.turns.every(function (x) { return x.ph === 'done'; })) schedule(function () { if (tk === roundToken) suddenPairDone(tk); }, NEXT_MS);
                return;
            }
            var seq = t.seq;
            schedule(function () {
                if (tk !== roundToken || S.turns[k].seq !== seq) return;
                if (S.clockOver) { S.turns[k].ph = 'idle'; S.turns[k].res = ''; maybeEndRound(tk); hooks.onChange(); return; }
                startTurn(k, tk);
            }, NEXT_MS);
            hooks.onChange();
        }

        // انتهى وقت الجولة: الأدوار اللي ما سددت تنلغي، والركلات اللي بالهواء تكمل.
        function clockDone(tk) {
            if (S.phase !== 'playing') return;
            S.clockOver = true;
            S.roundEndsAt = Date.now();
            S.turns.forEach(function (t) {
                if (t.ph === 'ready') { t.ph = 'idle'; t.endsAt = null; t.seq++; }
            });
            maybeEndRound(tk);
            hooks.onChange();
        }

        function maybeEndRound(tk) {
            if (S.phase !== 'playing' || !S.clockOver) return;
            if (S.turns.some(function (t) { return t.ph === 'run' || t.ph === 'kick' || t.ph === 'done'; })) return;
            var g = S.teams.map(function (t) { return t.score; });
            if (g[0] !== g[1]) { endRound(g[0] > g[1] ? 0 : 1, false); return; }
            S.phase = 'sudden';
            log('round', 'تعادل ' + g[0] + '-' + g[1] + ' — ركلات ترجيح حاسمة');
            schedule(function () { if (tk === roundToken) suddenPair(tk); }, SUDDEN_GAP_MS);
        }

        function suddenPair(tk) {
            S.suddenPair++;
            S.turns.forEach(function (t) { t.res = ''; });
            startTurn(0, tk);
            startTurn(1, tk);
        }

        function suddenPairDone(tk) {
            var r = S.turns.map(function (t) { return t.res === 'goal'; });
            if (r[0] !== r[1]) { endRound(r[0] ? 0 : 1, true); return; }
            S.turns.forEach(function (t) { t.ph = 'idle'; t.res = ''; });
            hooks.onChange();
            schedule(function () { if (tk === roundToken) suddenPair(tk); }, SUDDEN_GAP_MS);
        }

        // فريق فضى من اللاعبين (كلهم انقصوا) = يخسر المباراة مباشرة.
        function forfeit(w) {
            roundToken++;
            S.phase = 'over';
            S.phaseEndsAt = null;
            S.winner = w;
            S.forfeit = 1 - w;
            S.turns.forEach(function (t) { t.endsAt = null; });
            log('win', 'فوز ' + S.teams[w].name + ' بالمباراة — ما بقى لاعبين بـ ' + S.teams[1 - w].name);
            hooks.onWin(w, durationMs());
            hooks.onChange();
        }

        // إقصاء يدوي وسط المباراة: يطلع من دور التسديد وما يرجع. لو كان دوره الحين
        // وما سدد تنحسب ركلته ضايعة، والدور يكمل للي بعده.
        function eliminate(k, i) {
            var team = S.teams[k], old = team.players.slice(), n = old.length, name = old[i], t = S.turns[k];
            var cur = turnIdx[k] < 0 ? -1 : turnIdx[k] % n, nextName = null;
            for (var s = 1; s <= n; s++) { var c = old[(cur + s) % n]; if (c !== name) { nextName = c; break; } }
            team.players.splice(i, 1);
            log('kick', name + ' انقصى من ' + team.name);
            if (!team.players.length) { forfeit(1 - k); return; }
            turnIdx[k] = team.players.indexOf(nextName) - 1;
            if (t.shooter) t.next = nextName;
            if (t.shooter === name && t.ph === 'ready') resolve(k, roundToken, 'miss');
            hooks.onChange();
        }

        function endRound(w, sudden) {
            roundToken++;
            S.roundsWon[w]++;
            S.lastRound = { winner: w, goals: S.teams.map(function (t) { return t.score; }), sudden: sudden, round: S.round };
            S.turns.forEach(function (t) { t.endsAt = null; });
            log('win', 'الجولة ' + S.round + ' لـ ' + S.teams[w].name + (sudden ? ' (بالترجيح الحاسم)' : '') + ' · ' + S.roundsWon[0] + '-' + S.roundsWon[1]);
            if (S.roundsWon[w] >= settings.roundsToWin || S.round >= settings.rounds) {
                S.phase = 'over';
                S.phaseEndsAt = null;
                S.winner = S.roundsWon[0] > S.roundsWon[1] ? 0 : 1;
                log('win', 'فوز ' + S.teams[S.winner].name + ' بالمباراة ' + S.roundsWon[S.winner] + '-' + S.roundsWon[1 - S.winner]);
                hooks.onWin(S.winner, durationMs());
                hooks.onChange();
                return;
            }
            S.phase = 'roundEnd';
            S.phaseEndsAt = Date.now() + ROUND_END_MS;
            var tk = roundToken;
            schedule(function () { if (tk === roundToken && S.phase === 'roundEnd') beginCountdown(); }, ROUND_END_MS);
            hooks.onChange();
        }

        return {
            state: function () {
                var view = JSON.parse(JSON.stringify(S));
                view.playerInfo = {};
                S.teams.forEach(function (t) {
                    t.players.forEach(function (n) { var p = players[n]; view.playerInfo[n] = { id: p.id, avatar: p.avatar, frame: p.frame }; });
                });
                view.settings = {
                    keywords: settings.keywords, followersOnly: settings.followersOnly, roundMinutes: settings.roundMinutes,
                    lobbySec: settings.lobbySec, rounds: settings.rounds, roundsToWin: settings.roundsToWin,
                    shotSec: settings.shotSec, maxPlayers: settings.maxPlayers
                };
                return view;
            },

            /** البث اتصل: يبدأ عدّاد انتظار اللوبي (مرة وحدة). */
            onStreamReady: function () {
                if (S.phase !== 'lobby' || S.lobbyEndsAt || lobbyExpired) return;
                S.lobbyEndsAt = Date.now() + settings.lobbySec * 1000;
                schedule(function () {
                    if (S.phase !== 'lobby') return;
                    lobbyExpired = true;
                    S.lobbyEndsAt = null;
                    if (canStart()) startMatch();
                    else log('round', 'انتهى وقت اللوبي — المباراة تبدأ أول ما يصير بكل فريق لاعب');
                    hooks.onChange();
                }, settings.lobbySec * 1000);
                hooks.onChange();
            },

            /** تعليق من شات البث ({id, name, text, avatarUrl, frame, isFollower}). */
            onChat: function (p) {
                if (!p || typeof p.text !== 'string' || !p.id) return false;
                var id = String(p.id);
                var corner = cornerOf(p.text);

                // الانضمام بلوبي الدخول بس: 1 للفريق الأول و2 للفريق الثاني.
                if (S.phase === 'lobby') {
                    var side = settings.keywords.indexOf(String(corner));
                    if (side < 0) return false;
                    if (sideById[id] !== undefined && sideById[id] !== side) return false; // انضم للفريق الثاني من قبل
                    var user = nameFor(p), team = S.teams[side];
                    if (team.players.indexOf(user) >= 0) return false;
                    if (settings.followersOnly[side] && !p.isFollower) return false;
                    if (team.players.length >= settings.maxPlayers) return false;
                    sideById[id] = side;
                    players[user].side = side;
                    team.players.push(user);
                    log('join', user + ' انضم لـ ' + team.name);
                    var AE = typeof window !== 'undefined' && window.AymanGamesPlatform && window.AymanGamesPlatform.entrance; if (AE) AE.play(p, { rejoin: true }); // دخولية اللاعب
                    if (lobbyExpired && canStart()) startMatch();
                    hooks.onChange();
                    return true;
                }

                // الركلة: بس صاحب الدور بفريقه، خلال وقت الركلة.
                if ((S.phase !== 'playing' && S.phase !== 'sudden') || !corner) return false;
                var k = sideById[id];
                if (k === undefined) return false;
                var t = S.turns[k];
                if (t.ph !== 'ready' || t.shooter !== nameById[id]) return false;
                shoot(k, corner, roundToken);
                return true;
            },

            startMatch: startMatch,

            skipIntro: function () {
                if (S.phase !== 'intro') return { ok: false, error: 'busy' };
                beginCountdown();
                return { ok: true };
            },

            /** إخراج لاعب من فريقه: باللوبي يطلع (ويقدر يرجع لنفس فريقه)، وبعد البدء ينقصى. */
            kick: function (side, name) {
                if (S.phase === 'over') return { ok: false, error: 'ended' };
                var team = S.teams[side], i = team ? team.players.indexOf(name) : -1;
                if (i < 0) return { ok: false, error: 'not_found' };
                if (S.phase !== 'lobby') { eliminate(side, i); return { ok: true }; }
                team.players.splice(i, 1);
                log('kick', name + ' طلع من ' + team.name);
                hooks.onChange();
                return { ok: true };
            },

            /** كل اللاعبين لنظام النقاط: [{id, name, team}] */
            participants: function () {
                var out = [];
                S.teams.forEach(function (t, i) {
                    t.players.forEach(function (n) { if (players[n]) out.push({ id: players[n].id, name: n, team: i }); });
                });
                return out;
            },

            /** إيقاف كل المؤقتات (الخروج من المباراة). */
            stop: function () {
                roundToken++;
                timers.forEach(clearTimeout);
                timers = [];
            }
        };
    }

    window.AGPPenaltySolo = { create: create, sanitizeSettings: sanitizeSettings, _cornerOf: cornerOf };
})();
