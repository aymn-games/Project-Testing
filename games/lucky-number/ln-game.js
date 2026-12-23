/**
 * «رقم الحظ» — الشاشات وسير المباراة وربط البث. القواعد نفسها بـln-engine.js.
 *
 * فريقين، كل فريق له كلمة دخول. أول N لاعبين (الإعداد «الأساسيين»، لين 8) يلعبون والباقين احتياط.
 * صاحب الدور يكتب رقم ماكينة (1-3) ← الماكينتين الباقيات تختفي ← الأرقام تطلع وحدة وحدة ← النتيجة على الخصم.
 * التجربة بدون بث: ?demo=1 يطلّع زر لاعبين وهميين يلعبون لحالهم.
 */
(function (AGP) {
    'use strict';
    if (!AGP.log) { AGP.log = function () {}; }

    var E = window.LNEngine, SFX = window.LNSfx;
    var DEMO = /[?&]demo=1(&|$)/.test(location.search);
    var LIBRARY = '../../games.html', KEY = 'lucky-number-settings', CONN_KEY = 'agp:agp-stream-connection';
    var CFG = { name1: 'الفريق الأول', kw1: '1', name2: 'الفريق الثاني', kw2: '2', size: 8, max: 30, turn: 15, mins: 15, target: 'pick', luck: 'mid', vol: 50 };
    try { Object.assign(CFG, JSON.parse(localStorage.getItem(KEY) || '{}')); } catch (e) {}
    CFG.size = CFG.size <= 4 ? 4 : CFG.size <= 6 ? 6 : 8; // 4 أو 6 أو 8 بس (الإعداد القديم كان أي رقم من 1 لين 8)
    function save() { try { localStorage.setItem(KEY, JSON.stringify(CFG)); } catch (e) {} }

    function $(s, r) { return (r || document).querySelector(s); }
    function $$(s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); }
    function el(tag, cls, html) { var d = document.createElement(tag); if (cls) d.className = cls; if (html != null) d.innerHTML = html; return d; }
    function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return '&#' + c.charCodeAt(0) + ';'; }); }
    function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
    function shuffle(a) { a = a.slice(); for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)), t = a[i]; a[i] = a[j]; a[j] = t; } return a; }
    function initial(n) { return Array.from(n).find(function (c) { return /[^\s_\d]/.test(c); }) || Array.from(n)[0] || '؟'; }
    function avatar(p, cls) { return '<span class="' + cls + '">' + esc(initial(p.name)) + (p.avatar ? '<img src="' + esc(p.avatar) + '" alt="" referrerpolicy="no-referrer" onerror="this.remove()">' : '') + '</span>'; }
    function countWord(n) { return n === 1 ? 'لاعب' : n === 2 ? 'لاعبين' : n + ' لاعبين'; }

    var phase = 'menu', rosters = [[], []];
    function setPhase(p) { phase = p; document.body.dataset.phase = p; }
    function teamName(k) { return (k ? CFG.name2 : CFG.name1).trim() || (k ? 'الفريق الثاني' : 'الفريق الأول'); }
    function keyword(k) { return (k ? CFG.kw2 : CFG.kw1).trim() || String(k + 1); }

    // تطبيع كلمة الدخول: الأرقام العربية، الهمزات، التشكيل، «ال»
    function norm(t) {
        return E.digits(t).replace(/[\u064B-\u065F\u0670\u0640]/g, '').replace(/[أإآٱ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي').toLowerCase()
            .replace(/[^\p{L}\p{N}\s]/gu, '').split(/\s+/).map(function (w) { return w.replace(/^ال/, ''); }).join('');
    }

    // ================================================================ وقت المباراة: يوقف كله مع الإيقاف المؤقت
    var paused = false, now = 0, last = performance.now(), run = 0, waits = [], onTick = null;
    setInterval(function () {
        var t = performance.now(), dt = (t - last) / 1000; last = t; if (paused) return;
        now += dt; if (onTick) onTick(dt);
        waits = waits.filter(function (w) { if (w.id !== run) return false; if (now >= w.at) { w.go(); return false; } return true; });
    }, 50);
    /** انتظار بوقت المباراة. لو انتهت المباراة (run تغيّر) ما يكمّل أبداً، فما يصير شي بعد الخروج */
    function wait(s, id) { return new Promise(function (go) { waits.push({ at: now + s, id: id, go: go }); }); }

    function setPause(on) {
        if (on && phase !== 'play') return; paused = on; last = performance.now(); $('#pz').hidden = !on;
        if (document.getAnimations) document.getAnimations().forEach(function (a) { var n = a.effect && a.effect.target; if (n && n.closest && n.closest('#play')) { if (on) { if (a.playState === 'running') { a.pause(); a._ln = 1; } } else if (a._ln) { a._ln = 0; a.play(); } } });
        (on ? $('#pzGo') : $('#pause')).focus({ preventScroll: true });
    }

    // ================================================================ الإعدادات (css/agp-settings-screen.css)
    var SETS = [
        { t: 'الفريق الأول', rows: [{ k: 'name1', type: 'text', l: 'اسم الفريق', max: 18 }, { k: 'kw1', type: 'text', l: 'كلمة الدخول', d: 'يكتبها المشاهد بالشات ويدخل هالفريق', max: 16 }] },
        { t: 'الفريق الثاني', rows: [{ k: 'name2', type: 'text', l: 'اسم الفريق', max: 18 }, { k: 'kw2', type: 'text', l: 'كلمة الدخول', d: 'يكتبها المشاهد بالشات ويدخل هالفريق', max: 16 }] },
        { t: 'اللاعبين', rows: [
            { k: 'size', type: 'seg', l: 'عدد اللاعبين بكل فريق', d: 'هذولا الأساسيين ويلعبون بالدور، والباقين احتياط', opts: [[4, '4'], [6, '6'], [8, '8']] },
            { k: 'max', type: 'num', l: 'الحد الأقصى لكل فريق', d: 'الأساسيين مع الاحتياط', min: 1, max: 50 }] },
        { t: 'المباراة', rows: [
            { k: 'turn', type: 'seg', l: 'وقت الدور (ثانية)', opts: [[10, '10'], [15, '15'], [20, '20'], [30, '30']] },
            { k: 'mins', type: 'seg', l: 'مدة المواجهة (دقيقة)', d: 'لو خلص الوقت يفوز الفريق اللي باقي له لاعبين أكثر', opts: [[10, '10'], [15, '15'], [20, '20'], [30, '30']] }] },
        { t: 'قواعد الحظ', full: true, rows: [
            { k: 'target', type: 'seg', l: 'مين يطلع من الخصم؟', d: 'صاحب الدور يكتب رقم اللاعب أو الاحتياطي بالشات، أو تختار اللعبة عشوائي', opts: [['pick', 'صاحب الدور يختار'], ['random', 'عشوائي']] },
            { k: 'luck', type: 'seg', l: 'كم مرة يطلع الرقم 7؟', d: 'احتماله بكل خانة: قليل 10%، متوسط 20%، كثير 30%', opts: [['low', 'قليل'], ['mid', 'متوسط'], ['high', 'كثير']] }] }
    ];
    var ACC = 'linear-gradient(90deg, #7c3aed, #a855f7)';
    function segStyle(b, on) { b.setAttribute('aria-pressed', on); b.style.background = on ? ACC : 'transparent'; b.style.color = on ? '#fff' : '#a8a3b5'; b.style.boxShadow = on ? '0 6px 20px rgba(139,92,246,.4)' : 'none'; }
    function control(r) {
        var c;
        if (r.type === 'seg') {
            c = el('div', 'agps-seg');
            r.opts.forEach(function (o) {
                var b = el('button', 'agps-seg-btn', o[1]); b.type = 'button'; segStyle(b, CFG[r.k] === o[0]);
                b.onclick = function () { CFG[r.k] = o[0]; save(); $$('button', c).forEach(function (x) { segStyle(x, x === b); }); }; c.append(b);
            });
        } else if (r.type === 'num') {
            c = el('div', 'agps-stepper', '<button type="button" class="agps-step" aria-label="إنقاص">−</button><input class="agps-num" type="text" inputmode="numeric" aria-label="' + r.l + '"><button type="button" class="agps-step" aria-label="زيادة">+</button>');
            var inp = c.children[1], set = function (v) { CFG[r.k] = clamp(Math.round(+v || r.min), r.min, r.max); inp.value = CFG[r.k]; save(); };
            inp.value = CFG[r.k]; c.children[0].onclick = function () { set(CFG[r.k] - 1); }; c.children[2].onclick = function () { set(CFG[r.k] + 1); }; inp.onchange = function () { set(E.digits(inp.value)); };
        } else {
            c = el('input', 'agps-input'); c.value = CFG[r.k]; c.maxLength = r.max; c.setAttribute('aria-label', r.l); c.oninput = function () { CFG[r.k] = c.value; save(); };
        }
        return c;
    }
    function renderSets() {
        var box = $('#sets'); box.innerHTML = '';
        SETS.forEach(function (sec, i) {
            var C = el('section', 'agps-card', '<div class="agps-card-head"><span class="agps-card-ico" data-t="' + sec.t + '" aria-hidden="true"></span><span class="agps-card-title">' + sec.t + '</span></div>');
            C.style.animationDelay = (i * 0.06).toFixed(2) + 's'; if (sec.full) C.style.gridColumn = '1 / -1';
            sec.rows.forEach(function (r) {
                var row = el('div', 'agps-row', '<div class="agps-label"><div class="agps-label-text"><span class="agps-name">' + r.l + '</span>' + (r.d ? '<span class="agps-hint">' + r.d + '</span>' : '') + '</div></div>');
                row.append(control(r)); C.append(row);
            });
            box.append(C);
        });
    }
    function buildFx() {
        var h = '<i style="top:-20%;right:-10%;width:900px;height:900px;background:radial-gradient(circle, rgba(124,58,237,.22), transparent 65%)"></i><i style="bottom:-30%;left:20%;width:1000px;height:700px;background:radial-gradient(circle, rgba(168,85,247,.1), transparent 65%)"></i>';
        $$('.agps-fx').forEach(function (f) { f.innerHTML = h; });
    }
    var toastT = 0;
    function toast(t) { var e = $('.lob-toast'); if (!e) { e = el('div', 'lob-toast'); e.setAttribute('role', 'status'); document.body.append(e); } e.textContent = t; e.hidden = false; clearTimeout(toastT); toastT = setTimeout(function () { e.hidden = true; }, 2400); }

    function menu() {
        run++; onTick = null; pkReset(); if (paused) { paused = false; $('#pz').hidden = true; } $('#winscr').hidden = true;
        try { document.documentElement.setAttribute('data-agps-theme', localStorage.getItem('agp-theme') === 'dark' ? 'dark' : 'light'); } catch (e) {}
        setPhase('menu');
    }

    // ================================================================ اللوبي
    function toLobby() {
        if (norm(keyword(0)) === norm(keyword(1))) return toast('كلمة الدخول لازم تختلف بين الفريقين');
        if (!norm(keyword(0)) || !norm(keyword(1))) return toast('كلمة الدخول لازم يكون فيها حرف أو رقم');
        if (CFG.max < CFG.size) { CFG.max = CFG.size; save(); renderSets(); }
        rosters = rosters.map(function (l) { return l.slice(0, CFG.max); });
        document.documentElement.removeAttribute('data-agps-theme'); setPhase('lobby');
        $$('.lob-grid').forEach(function (g) { g.innerHTML = ''; }); lobbyUI();
    }
    /** كلمة فريق ← يدخله. كلمة الفريق الثاني ← ينتقل له */
    function join(k, id, name, x) {
        if (rosters[k].some(function (p) { return p.id === id; })) return;
        if (rosters[k].length >= CFG.max) return toast(teamName(k) + ' ممتلئ');
        x = x || {}; var o = 1 - k, moved = rosters[o].some(function (p) { return p.id === id; });
        rosters[o] = rosters[o].filter(function (p) { return p.id !== id; });
        var p = { id: id, name: String(name || id).slice(0, 24), avatar: x.avatarUrl || null, winCard: x.winCard || null, elimCard: x.elimCard || null, frame: x.frame && x.frame.imageFilename ? x.frame : null, demo: !!x.demo };
        rosters[k].push(p); if (AGP.elimCard) AGP.elimCard.preloadFor(p); SFX.cue('join'); lobbyUI(); if (moved) return toast(p.name + ' انتقل إلى ' + teamName(k));
        if (AGP.entrance && x.entrance && x.entrance.templateKey) try { AGP.entrance.play({ id: id, name: p.name, avatarUrl: p.avatar, frame: p.frame, entrance: x.entrance }, { rejoin: true }); } catch (e) { AGP.log('lucky-number: entrance', e); }
    }
    function kick(id) { rosters = rosters.map(function (l) { return l.filter(function (p) { return p.id !== id; }); }); lobbyUI(); }
    var X = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>';
    function lobbyCard(p, cell) {
        var PC = AGP.playerCard, w = cell.clientWidth, x = el('button', 'lob-kick', X); x.type = 'button'; x.setAttribute('aria-label', 'إقصاء ' + p.name); x.onclick = function () { kick(p.id); };
        if (p.frame && PC && w) {
            var f = el('div', 'lob-frame', PC.renderHtml({ id: p.id, name: p.name, avatarUrl: p.avatar, frame: p.frame }, { showFrame: true, basePath: '../../', size: Math.max(20, Math.floor((w - 34) / 4.96)) }));
            cell.append(f); requestAnimationFrame(function () { try { PC.fitAllNames(f); } catch (e) {} });
        } else cell.append(el('div', 'lob-pill', avatar(p, 'lob-av') + '<span class="lob-nm">' + esc(p.name) + '</span>'));
        cell.append(x);
    }
    function lobbyUI() {
        if (phase !== 'lobby') return;
        rosters.forEach(function (list, k) {
            var C = $('.lob-card[data-team="' + k + '"]'), G = $('.lob-grid', C);
            $('.lob-title', C).textContent = teamName(k); $('.lob-kw', C).textContent = keyword(k); $('.lob-max', C).textContent = CFG.max; $('.lob-count b', C).textContent = list.length;
            C.classList.toggle('has', list.length > 0);
            var have = {}; $$('.lob-cell', G).forEach(function (c) { if (list.some(function (p) { return p.id === c.dataset.id; })) have[c.dataset.id] = c; else c.remove(); });
            list.forEach(function (p, i) {
                var c = have[p.id]; if (!c) { c = el('div', 'lob-cell'); c.dataset.id = p.id; G.append(c); lobbyCard(p, c); }
                c.classList.toggle('res', i >= CFG.size); // بعد عدد الأساسيين ← احتياط
            });
        });
        $('#start').style.opacity = rosters[0].length && rosters[1].length ? 1 : 0.4;
    }

    // ================================================================ المباراة
    var g = null, all = [], startedAt = 0, reported = false, left = 0, ask = null;
    function panel(k) { return $('.tm[data-team="' + k + '"]'); }
    function seatEl(k, i) { return $('.tm-seats', panel(k)).children[i]; }

    /** يحدّث لوحة الفريق. الخانة تنرسم من جديد بس لو تغيّر لاعبها، عشان الحركة تطلع للداخل الجديد بس */
    function teamUI(k) {
        var t = g.teams[k], P = panel(k), S = $('.tm-seats', P);
        $('.tm-left b', P).textContent = E.remaining(t); $('.tm-left small', P).textContent = 'باقي من ' + t.total;
        $('.tm-bn', P).textContent = t.bench.length; $('.tm-on', P).textContent = t.out.length;
        $('.tm-bench', P).innerHTML = t.bench.slice(0, 7).map(function (p) { return avatar(p, 'bn'); }).join('') + (t.bench.length > 7 ? '<em>+' + (t.bench.length - 7) + '</em>' : '');
        var was = Array.from(S.children).map(function (s) { return [s.offsetLeft, s.offsetTop, s.offsetWidth, s.offsetHeight]; });
        t.seats.forEach(function (p, i) {
            var s = S.children[i], id = p ? p.id : ''; if (s.dataset.id === id) return; var first = s.dataset.id === undefined; s.dataset.id = id;
            s.className = 'st' + (p ? (first ? '' : ' in') : ' off');
            s.setAttribute('aria-label', p ? (i + 1) + ' ' + p.name : 'خانة فاضية');
            s.innerHTML = p ? '<div class="st-c">' + (p.avatar ? '<span class="st-bg"><img src="' + esc(p.avatar) + '" alt="" referrerpolicy="no-referrer" onerror="this.remove()"></span>' : '') + '<span class="st-no">' + (i + 1) + '</span><span class="st-tag"></span>' + avatar(p, 'st-av') + '<b class="st-nm' + (Array.from(p.name).length > 8 ? ' lg-n' : '') + '" dir="auto">' + esc(p.name) + '</b></div>' : '';
        });
        fitSeats(S, was);
    }
    /** الخانات الفاضية تختفي والباقين تكبر بطاقاتهم وتملأ اللوحة (الرقم ما يتغيّر)، بحركة من مكانها القديم */
    function fitSeats(S, was) {
        var on = Array.from(S.children).filter(function (s) { return !s.classList.contains('off'); }), m = on.length, cols = m > 3 ? 2 : 1;
        S.style.setProperty('--cols', cols); S.style.setProperty('--rows', Math.max(1, Math.ceil(m / cols)));
        on.forEach(function (s, i) { s.style.gridColumn = cols === 2 && m % 2 && i === m - 1 ? '1/-1' : ''; });
        if (matchMedia('(prefers-reduced-motion:reduce)').matches) return;
        Array.from(S.children).forEach(function (s, i) {
            var a = was[i], w = s.offsetWidth, h = s.offsetHeight; if (!a || !a[2] || !w || !h) return;
            var x = a[0] - s.offsetLeft, y = a[1] - s.offsetTop; if (!x && !y && a[2] === w && a[3] === h) return;
            s.animate([{ transformOrigin: '0 0', transform: 'translate(' + x + 'px,' + y + 'px) scale(' + a[2] / w + ',' + a[3] / h + ')' }, { transformOrigin: '0 0', transform: 'none' }], { duration: 550, easing: 'cubic-bezier(.2,.85,.25,1)' });
        });
    }
    function buildTeams() {
        [0, 1].forEach(function (k) {
            var P = panel(k), n = g.teams[k].seats.length, S = $('.tm-seats', P); $('h2', P).textContent = teamName(k); S.innerHTML = '';
            S.dataset.n = n;
            g.teams[k].seats.forEach(function (_, i) { S.append(el('div', 'st')); });
            teamUI(k);
        });
    }
    function markTurn(k, i) {
        [0, 1].forEach(function (x) { panel(x).classList.toggle('on', x === k); });
        $$('.st.me').forEach(function (s) { s.classList.remove('me'); $('.st-tag', s) && ($('.st-tag', s).textContent = ''); });
        if (k >= 0 && i >= 0) { var s = seatEl(k, i); s.classList.add('me'); $('.st-tag', s).textContent = 'صاحب الدور'; }
    }
    function say(html, cls) { var s = $('#say'); s.className = cls || ''; s.innerHTML = html; }
    function reelsIdle() { $$('.mc').forEach(function (m) { m.className = 'mc'; $$('.rl', m).forEach(function (r) { r.className = 'rl'; r.innerHTML = '<span>?</span>'; }); }); $('.mcs').classList.remove('one'); }
    function clockUI() { var s = Math.max(0, Math.ceil(left)); $('#clock').textContent = String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0'); $('#clockL').textContent = s ? 'مدة المواجهة · ' + CFG.mins + ' دقيقة' : 'خلص الوقت · أول فرق يحسمها'; $('.clk').classList.toggle('end', s <= 30); }

    /** سؤال لصاحب الدور بعدّاد. need = كم رقم مطلوب. يرجع اللي انكتب (ممكن أقل من المطلوب لو خلص الوقت) */
    function askTurn(kind, player, need, secs, text, max, valid, id) {
        return new Promise(function (go) {
            var till = now + secs, got = [], shown = -1; $('#tbText').textContent = text; document.body.dataset.ask = kind;
            function end() { ask = null; delete document.body.dataset.ask; $('#secs').textContent = ''; $('#bar').style.transform = 'scaleX(0)'; go(got); }
            ask = { kind: kind, max: max, player: player, end: end, give: function (n) { if (got.length < need && valid(n) && got.indexOf(n) < 0) { got.push(n); if (kind !== 'machine') { var c = $('#pkG [data-n="' + n + '"]'); if (c) c.classList.add('hit'); SFX.cue('choose'); } if (got.length >= need) end(); } },
                tick: function () { var r = Math.max(0, till - now), s = Math.ceil(r); if (s !== shown) { shown = s; $('#secs').textContent = s; if (s && s <= 5) SFX.cue('tick'); } $('.tb').classList.toggle('hot', s <= 5); $('#bar').style.transform = 'scaleX(' + (r / secs).toFixed(3) + ')'; if (!r) end(); } };
            if (player.demo) demoAnswer(kind, id, need, max, valid);
        });
    }
    /** ضغطة المذيع على الشاشة (عن صاحب الدور) */
    function answer(kind, n) { if (ask && !paused && ask.kind === kind) ask.give(n); }
    function verb() { return 'اكتب'; }

    // الأرقام تطلع وحدة وحدة، والثالثة تطوّل لو أول ثنتين تفتح النفس (سبعتين أو سبعة)
    async function spin(m, d, id) {
        var box = $('.mc[data-m="' + m + '"]'), R = $$('.rl', box), hot = d[0] === 7 || d[1] === 7, dur = [1.2, 2.1, hot ? 4.1 : 3.1];
        R.forEach(function (r, i) {
            var n = Math.round(dur[i] * 14), h = '<span>?</span>'; for (var j = 1; j < n; j++) h += '<span>' + (1 + Math.floor(Math.random() * 7)) + '</span>';
            var strip = el('div', 'strip', h + '<span class="fin">' + d[i] + '</span>'); r.innerHTML = ''; r.append(strip); r.classList.add('go');
            strip.animate([{ transform: 'translateY(0)' }, { transform: 'translateY(' + (-100 * n / (n + 1)) + '%)' }], { duration: dur[i] * 1000, easing: 'cubic-bezier(.22,.6,.3,1)', fill: 'forwards' });
        });
        var beat = 0, base = now; onTickSpin = function () { var p = (now - base) / dur[2]; if (p < 0.96) SFX.whirl(p); if (now > beat && p < 0.96) { SFX.cue('spin'); beat = now + 0.11 + p * p * 0.28; } };
        for (var i = 0; i < 3; i++) {
            await wait(dur[i] - (i ? dur[i - 1] : 0), id);
            R[i].className = 'rl done' + (d[i] === 7 ? ' s7' : ''); R[i].innerHTML = '<span>' + d[i] + '</span>'; SFX.cue(d[i] === 7 ? 'seven' : 'land');
        }
        onTickSpin = null;
        if (d[0] === d[1] && d[0] !== 7) { R[0].classList.add('pr'); R[1].classList.add('pr'); }
        if (d[1] === d[2] && d[1] !== 7) { R[1].classList.add('pr'); R[2].classList.add('pr'); }
    }
    var onTickSpin = null, clockOn = false;

    // ---------------------------------------------------------------- شاشة الاختيار (#pk)
    /** تفتح الشاشة بانتقال: اللوحة تبعد، ولمعة تمر، والبطاقات تطيح وحدة وحدة. لو مفتوحة يتبدّل محتواها بس */
    async function pkShow(title, sub, cls, cards, cols, id) {
        var P = $('#pk'), G = $('#pkG'), fresh = P.hidden;
        if (fresh) { document.body.dataset.pk = '1'; SFX.cue('open'); await wait(0.38, id); }
        else { P.classList.add('swap'); await wait(0.25, id); }
        $('#pkT').innerHTML = title; $('#pkS').innerHTML = sub; P.className = cls; P.hidden = false; G.innerHTML = '';
        G.style.setProperty('--cols', cols); G.style.setProperty('--rows', Math.ceil(cards.length / cols));
        cards.forEach(function (c, i) { c.style.setProperty('--n', i); G.append(c); });
        await wait(0.45 + Math.min(cards.length, 10) * 0.05, id);
    }
    async function pkHide(id) {
        var P = $('#pk'); if (P.hidden) return;
        P.classList.add('bye'); delete document.body.dataset.pk; await wait(0.35, id); P.hidden = true;
    }
    function pkReset() { ekReset(); opReset(); delete document.body.dataset.ask; $('.tb').classList.remove('hot'); $('#bar').style.transform = 'scaleX(0)'; $('#pk').hidden = true; delete document.body.dataset.pk; }
    function pkCard(kind, n, p) {
        var b = el('button', 'pc', '<div class="st-c">' + (p.avatar ? '<span class="st-bg"><img src="' + esc(p.avatar) + '" alt="" referrerpolicy="no-referrer" onerror="this.remove()"></span>' : '') + '<span class="pc-no">' + n + '</span>' + avatar(p, 'st-av') + '<b class="st-nm" dir="auto">' + esc(p.name) + '</b><span class="pc-st">' + 'خرج' + '</span></div>');
        b.type = 'button'; b.dataset.n = n; b.setAttribute('aria-label', n + ' ' + p.name); b.onclick = function () { answer(kind, n); }; return b;
    }
    function pkCols(n) { return n <= 4 ? n : n <= 8 ? 4 : n <= 10 ? 5 : n <= 12 ? 6 : n <= 15 ? 5 : n <= 24 ? 8 : 10; }
    /** بطاقات بأرقام، ويختار صاحب الدور واحد منها. لو خلص وقته يصير عشوائي. يرجع الرقم. الشاشة تبقى مفتوحة */
    async function pkPick(me, list, step, of, title, cls, id) {
        var nums = list.map(function (x) { return x.n; }), many = list.length > 1, sub = many ? '<b dir="auto">' + esc(me.name) + '</b> ' + verb(me) + ' رقم اللاعب' : 'ما فيه غيره';
        if (of > 1) sub += '<span class="pk-n">' + step + ' من ' + of + '</span>';
        await pkShow(title, sub, cls, list.map(function (x) { return pkCard('seat', x.n, x.p); }), pkCols(list.length), id);
        var got = many ? (await askTurn('seat', me, 1, 12, 'صاحب الدور يختار مين يطلع', Math.max.apply(null, nums), function (x) { return nums.indexOf(x) >= 0; }, id))[0] : 0;
        got = got || shuffle(nums)[0]; $('.tb').classList.remove('hot');
        $('#pk').classList.add('done'); $('#pkG [data-n="' + got + '"]').classList.add('hit', 'end'); await wait(0.6, id); return got;
    }

    /** نافذة الإقصاء (مثل روليت الإقصاء): بطاقة الإقصاء المملوكة بصوتها لو صاحب الدور مفعّل وحدة، وإلا النافذة العادية */
    async function elimShow(me, p, id) {
        var K = $('#ek'), B = $('#ekB'), EC = AGP.elimCard, a = { name: me.name, avatarUrl: me.avatar, elimCard: me.elimCard }, own = !!(EC && EC.canShow(a));
        function side(q, cls, label) { return '<div class="ek-p ' + cls + '">' + avatar(q, 'ek-av') + '<b dir="auto">' + esc(q.name) + '</b><small>' + label + '</small></div>'; }
        B.className = own ? 'own' : 'std b' + g.turn; // b0/b1 = فريق صاحب الدور، عشان كل جهة بلون فريقها
        B.innerHTML = own ? EC.renderHtml(a, { name: p.name, avatarUrl: p.avatar }) : '<span class="ek-t">عملية إقصاء</span><div class="ek-r">' + side(me, 'by', 'صاحب الدور') + '<span class="ek-z" aria-hidden="true">⚡️</span>' + side(p, 'gone', 'مُقصى') + '</div>';
        K.classList.remove('bye'); K.hidden = false;
        if (!(own && CFG.vol > 0 && EC.playSound(a, CFG.vol / 100))) SFX.cue('out');
        await wait((own ? EC.holdMs(a, 3000) : 3000) / 1000, id); // لين تخلص حركة البطاقة
        K.classList.add('bye'); await wait(0.28, id); ekReset();
    }
    /** سبعة ومعها رقمين متشابهين (7-2-2): بعد إقصاء الأساسي تطلع «×2 باقي لك دور» قبل شاشة الاحتياط */
    async function againShow(me, id) {
        var K = $('#ek'), B = $('#ekB'); B.className = 'again';
        B.innerHTML = '<div class="ag-p">' + avatar(me, 'ek-av') + '<span class="ag-x" dir="ltr">×2</span></div><div class="ag-t"><small dir="auto">' + esc(me.name) + '</small><b>باقي لك دور</b><span>اقصِ لاعب من الاحتياط</span></div>';
        K.classList.remove('bye'); K.hidden = false; SFX.cue('again'); await wait(2.8, id);
        K.classList.add('bye'); await wait(0.28, id); ekReset();
    }
    function ekReset() { $('#ek').hidden = true; $('#ekB').innerHTML = ''; }

    /** إقصاء count لاعبين واحد واحد: اختيار (بعدّاد جديد) ← نافذة الإقصاء ← يدخل الاحتياط مكانه ← اللي بعده */
    async function killRound(k, count, me, id) {
        var t = g.teams[k], of = Math.min(count, E.remaining(t)), names = [], came = null;
        for (var i = 1; i <= of; i++) {
            var occ = E.occupied(t), seat;
            if (CFG.target === 'pick') seat = await pkPick(me, occ.map(function (x) { return { n: x + 1, p: t.seats[x] }; }), i, of, 'مين يطلع من ' + esc(teamName(k)) + '؟', 'kill t' + k, id) - 1;
            else { seat = shuffle(occ)[0]; seatEl(k, seat).classList.add('dead'); $('.st-tag', seatEl(k, seat)).textContent = 'خرج'; await wait(0.6, id); }
            var p = t.seats[seat]; names.push(p.name); await elimShow(me, p, id);
            came = E.killSeats(g, k, [seat]).came[0]; teamUI(k);
        }
        await pkHide(id);
        say('<b class="bad">خرج ' + (of > 1 ? countWord(of) : 'من ' + esc(teamName(k))) + '</b><span dir="auto">' + names.map(esc).join('، ') + '</span>', 'r');
        var tag = came && $('.st-tag', seatEl(k, came.seat)); if (tag) { SFX.cue('sub'); tag.textContent = 'من الاحتياط'; }
        await wait(1.6, id); if (tag) tag.textContent = '';
    }

    // ---------------------------------------------------------------- سحبة البداية (#op)
    /** شريط أرقام يتكرر (الفريقين بالتناوب، كل واحد بلونه). المذيع يضغط «تحريك»، واللي يوقف عليه السهم يبدأ المباراة */
    async function opener(id) {
        var P = $('#op'), R = $('#opR'), go = $('#opGo'), W = $('#opW'), L = [0, 1].map(function (k) { return E.occupied(g.teams[k]).map(function (i) { return { k: k, i: i }; }); });
        var seq = L[0].concat(L[1]), reps = Math.ceil(110 / seq.length) + 1, N = seq.length * reps, k = Math.random() < 0.5 ? 0 : 1, pick = shuffle(L[k])[0]; // كل فريق حظه نفس الثاني، مهما كان عدده
        var from = 5, at = seq.indexOf(pick); while (at < 90) at += seq.length;
        R.innerHTML = ''; for (var i = 0; i < N; i++) { var q = seq[i % seq.length]; R.append(el('span', 'op-c t' + q.k, '<b>' + (q.i + 1) + '</b>')); }
        R.style.setProperty('--n', N); function pos(i) { return 'translateX(' + ((i + 0.5) / N * 100) + '%)'; }
        R.getAnimations().forEach(function (a) { a.cancel(); }); R.style.transform = pos(from);
        $('#opT').textContent = 'مين يبدأ؟'; $('#opS').textContent = 'حرّك الشريط، والرقم اللي يوقف عليه يبدأ المباراة'; $('#tbText').textContent = 'سحبة البداية';
        [0, 1].forEach(function (x) { $('.op-k .t' + x).textContent = teamName(x); }); W.innerHTML = ''; P.className = ''; P.hidden = false; go.hidden = false; go.disabled = false; document.body.dataset.op = '1'; go.focus({ preventScroll: true });
        await new Promise(function (ok) { go.onclick = function () { if (paused) return; go.disabled = true; ok(); }; });
        if (id !== run) return;
        var secs = 8.5, last = from; P.classList.add('go'); SFX.cue('choose'); $('#opS').textContent = 'الشريط يدور…';
        R.animate([{ transform: pos(from) }, { transform: pos(at) }], { duration: secs * 1000, easing: 'cubic-bezier(.12,.62,.16,1)', fill: 'forwards' });
        onTickSpin = function () { var m = new DOMMatrixReadOnly(getComputedStyle(R).transform).m41, c = Math.floor(m / R.offsetWidth * N); if (c !== last) { last = c; SFX.cue('spin'); } };
        await wait(secs + 0.1, id); onTickSpin = null;
        var p = g.teams[pick.k].seats[pick.i]; E.begin(g, pick.k, pick.i); R.children[at].classList.add('won'); P.classList.add('end', 't' + pick.k); SFX.cue('jackpot'); go.hidden = true;
        $('#opT').innerHTML = '<span dir="auto">' + esc(p.name) + '</span> يبدأ!'; $('#opS').textContent = 'رقم ' + (pick.i + 1) + ' من ' + teamName(pick.k); W.innerHTML = avatar(p, 'op-av');
        await wait(2.4, id); P.classList.add('bye'); delete document.body.dataset.op; await wait(0.35, id); P.hidden = true;
    }
    function opReset() { $('#op').hidden = true; delete document.body.dataset.op; }

    async function match(id) {
        var w; await opener(id); if (id !== run) return;
        startedAt = Date.now(); clockOn = true; // الوقت ينحسب من بعد السحبة
        while ((w = E.winner(g, left <= 0)) < 0) {
            var k = g.turn, foe = 1 - k, me = E.current(g);
            reelsIdle(); markTurn(k, g.teams[k].cur); SFX.cue('turn');
            say('<b dir="auto">' + esc(me.name) + '</b><span>' + verb(me) + ' 1 أو 2 أو 3</span>', 'q');
            var m = (await askTurn('machine', me, 1, CFG.turn, 'صاحب الدور يكتب في الشات: 1 أو 2 أو 3', 3, function (x) { return x >= 1 && x <= 3; }, id))[0];
            if (id !== run) return;
            $('.tb').classList.remove('hot');
            if (!m) { $('#tbText').textContent = 'راح الدور'; SFX.cue('miss'); say('<b>راح الدور!</b><span dir="auto">' + esc(me.name) + ' ما اختار ماكينة</span>', 'r'); await wait(1.5, id); E.next(g); continue; }
            $('#tbText').textContent = 'الماكينة ' + m + ' تشتغل…'; SFX.cue('choose'); say('');
            $('.mcs').classList.add('one'); $$('.mc').forEach(function (x) { x.classList.add(+x.dataset.m === m ? 'on' : 'gone'); });
            await wait(0.75, id);
            var d = E.roll(E.LUCK[CFG.luck] || 0.2), res = E.evaluate(d);
            await spin(m, d, id); await wait(0.35, id);
            var box = $('.mc.on'), foeT = g.teams[foe]; $('#tbText').textContent = 'النتيجة: \u2066' + d.join(' · ') + '\u2069';
            if (res.kills) {
                box.classList.add(res.sevens === 3 ? 'jack' : 'hit'); if (res.sevens === 3) SFX.cue('jackpot');
                say('<b class="good">' + '7'.repeat(res.sevens) + '</b><span>' + (res.sevens === 3 ? 'ضربة الحظ! ' : '') + countWord(res.kills) + '</span>', 'r big'); await wait(1.5, id);
                await killRound(foe, res.kills, me, id); if (id !== run) return;
            }
            if (res.bench && E.remaining(foeT)) {
                var dd = d[0] === d[1] && d[0] !== 7 ? d[0] : d[1], B = foeT.bench, at; if (!res.kills || !B.length) SFX.cue('pair');
                if (B.length) {
                    say('<b class="pair">' + dd + '' + dd + '</b><span>إقصاء احتياطي</span>', 'r big');
                    if (res.kills) await againShow(me, id); else await wait(1.3, id);
                    // شاشة احتياط الخصم: يختار واحد منهم
                    if (CFG.target === 'pick') at = await pkPick(me, B.map(function (x, i) { return { n: i + 1, p: x }; }), 1, 1, 'مين يطلع من احتياط ' + esc(teamName(foe)) + '؟', 'kill t' + foe, id) - 1;
                    else at = Math.floor(Math.random() * B.length);
                    await elimShow(me, B[at], id);
                }
                var p = E.killBench(g, foe, at); teamUI(foe); await pkHide(id);
                say('<b class="pair">' + dd + '' + dd + '</b><span dir="auto">' + (p ? 'خرج من الاحتياط: ' + esc(p.name) : esc(teamName(foe)) + ' ما عندهم احتياط') + '</span>', 'r big'); await wait(2, id);
            }
            if (!res.kills && !res.bench) { SFX.cue('miss'); say('<b>ما ضبطت</b><span>الدور يروح للفريق الثاني</span>', 'r'); await wait(1.4, id); }
            if (E.winner(g, left <= 0) < 0) E.next(g);
        }
        markTurn(-1); await wait(0.6, id); finish(w, left <= 0 && E.remaining(g.teams[1 - w]) > 0);
    }

    function start() {
        if (!rosters[0].length || !rosters[1].length) return toast('كل فريق يحتاج لاعب واحد على الأقل');
        document.documentElement.removeAttribute('data-agps-theme');
        $('#winscr').hidden = true; if ($('.lob-toast')) $('.lob-toast').hidden = true; all = rosters[0].concat(rosters[1]); g = E.create(rosters, CFG.size);
        startedAt = Date.now(); reported = false; left = CFG.mins * 60; ask = null; waits = []; clockOn = false; onTickSpin = null; pkReset(); var id = ++run;
        setPhase('play'); buildTeams(); clockUI(); SFX.cue('start');
        onTick = function (dt) { if (clockOn && left > 0) { left -= dt; clockUI(); } if (ask) ask.tick(); if (onTickSpin) onTickSpin(); };
        match(id).catch(function (e) { AGP.log('lucky-number: match', e); console.error(e); });
    }

    // ================================================================ الفوز ونقاط المنصة
    /** كل لاعبي الفريق الفايز (اللي طلعوا والاحتياط بعد) ياخذون فوز الفريق. لاعبين تيك توك بس */
    function report(w) {
        if (reported) return null; reported = true;
        var real = function (p) { return /^tiktok:/.test(p.id); }, players = all.filter(real);
        if (!players.length || !window.AGPAuth || typeof window.AGPAuth.reportMatchPoints !== 'function') return null;
        return window.AGPAuth.reportMatchPoints({ players: players.map(function (p) { return { id: p.id, name: p.name }; }), winnerIds: rosters[w].filter(real).map(function (p) { return p.id; }), teamGame: true, durationMs: Date.now() - startedAt });
    }
    function finish(w, byTime) {
        run++; onTick = null; onTickSpin = null; ask = null; var pr = report(w), t = g.teams[w];
        setPhase('win'); SFX.cue('win'); $('#winscr').style.setProperty('--c', w ? 'var(--t2)' : 'var(--t1)');
        $('#wsTitle').textContent = 'فاز ' + teamName(w) + '!';
        $('#wsSub').textContent = (byTime ? 'خلص الوقت وباقي لهم أكثر · ' : 'طلّعوا كل ' + teamName(1 - w) + ' · ') + 'باقي منهم ' + E.remaining(t) + ' من ' + t.total;
        var list = t.seats.concat(t.bench).filter(Boolean) /* اللي باقين بس، والنقاط لكل الفريق */, WC = AGP.winCard, box = $('#wsCards'); box.innerHTML = ''; box.classList.toggle('few', list.length <= 4);
        function own(p) { return { name: p.name, avatarUrl: p.avatar, winCard: p.winCard }; }
        list.forEach(function (p, i) {
            var c; if (WC && WC.canShow(own(p))) { c = el('div', 'ws-own', WC.renderHtml(own(p), ['فوز ' + teamName(w), 'رقم الحظ'], { pop: false })); }
            else c = el('div', 'ws-p', avatar(p, 'ws-av') + '<b dir="auto">' + esc(p.name) + '</b><small>' + 'صمد للنهاية' + '</small>');
            c.dataset.id = p.id; c.style.animationDelay = Math.min(i * 0.05, 0.8) + 's'; box.append(c);
        });
        $('#winscr').hidden = false; $('#again').focus({ preventScroll: true });
        if (pr) pr.then(function (r) {
            if (!r || !r.success || !Array.isArray(r.awarded)) return;
            r.awarded.forEach(function (a) { $$('.ws-p', box).forEach(function (c) { if (typeof a.added === 'number' && a.added > 0 && c.dataset.id.slice(7).toLowerCase() === String(a.tiktokUsername || '').toLowerCase()) $('small', c).textContent = '+' + a.added + ' نقطة'; }); });
        }, function () {});
    }

    // ================================================================ لاعبين التجربة (?demo=1)
    var DEMO_NAMES = ['سعود', 'Noura', 'فهد', 'ريم', 'Turki', 'لولو', 'عبدالرحمن الطويل', 'Sara', 'بدر', 'هيفاء', 'مشعل', 'Dana', 'ماجد', 'جود', 'راكان', 'Lama', 'نواف', 'شهد', 'Omar', 'غلا'], demoN = 0;
    function demoAdd() { for (var i = 0; i < 2; i++) { var n = demoN++; join(n % 2, 'demo:' + n, DEMO_NAMES[n % DEMO_NAMES.length] + (n >= DEMO_NAMES.length ? ' ' + (n + 1) : ''), { demo: true }); } }
    function demoAnswer(kind, id, need, max, valid) {
        wait(1.2 + Math.random() * 2, id).then(function () { if (!ask || ask.kind !== kind) return; var a = ask, l = []; for (var i = 1; i <= max; i++) if (valid(i)) l.push(i); var o = shuffle(l).slice(0, need); o.forEach(function (n) { if (ask === a) a.give(n); }); });
    }

    // ================================================================ البث (تيك توك / غرفة الجوالات)
    function stream() {
        if (!AGP.events) return; var on = false;
        function live() {
            var st = null; try { st = AGP.streamConnector && AGP.streamConnector.getStatus('tiktok'); } catch (e) {}
            var ok = st === 'connected', c = ok ? '#34d399' : on ? '#fbbf24' : '#f87171', b = $('#live');
            b.style.cssText = 'background:' + c + '14;border-color:' + c + '4d;color:' + c; $('.agps-live-dot', b).style.background = c; $('.agps-live-txt', b).textContent = ok ? 'متصل بالبث' : on ? 'جاري الاتصال…' : 'غير متصل بالبث'; $('#golive').hidden = ok;
        }
        function connect() {
            var s = null; try { s = JSON.parse(localStorage.getItem(CONN_KEY) || 'null'); } catch (e) {}
            if (!on && s && s.username && AGP.streamConnector) { on = true; try { AGP.streamConnector.connect('tiktok', { username: s.username }); } catch (e) { AGP.log('lucky-number: connect', e); } } live();
        }
        AGP.events.on('stream:commentReceived', chat); AGP.events.on('stream:statusChanged', live);
        addEventListener('storage', function (e) { if (e.key === CONN_KEY) connect(); }); addEventListener('agp:stream-connected', connect); connect();
    }
    function chat(p) {
        if (!p || !p.id || typeof p.text !== 'string') return;
        if (phase === 'lobby') { var t = norm(p.text), k = t === norm(keyword(0)) ? 0 : t === norm(keyword(1)) ? 1 : -1; if (k >= 0) join(k, p.id, p.name, p); return; }
        // اللي يفعّل بطاقة إقصاء أو يغيّرها وقت المباراة تطلع له من أول تعليق
        if (phase === 'play' && p.elimCard !== undefined) all.forEach(function (x) { if (x.id === p.id && JSON.stringify(x.elimCard) !== JSON.stringify(p.elimCard || null)) { x.elimCard = p.elimCard || null; if (AGP.elimCard) AGP.elimCard.preloadFor(x); } });
        if (phase !== 'play' || paused || !ask || p.id !== ask.player.id) return; // بس صاحب الدور
        if (ask.kind === 'machine') { var m = E.parseMachine(p.text); if (m) ask.give(m); }
        else { var a = ask; E.parseNums(p.text, a.max).forEach(function (n) { if (ask === a) a.give(n); }); }
    }

    // ================================================================ الأزرار
    buildFx(); renderSets(); menu(); stream();
    $('[data-exit]').onclick = $('#winExit').onclick = function () { location.href = LIBRARY; };
    $('#toLobby').onclick = toLobby; $('[data-back]').onclick = menu; $('#start').onclick = start; $('#again').onclick = start;
    $('#newMatch').onclick = function () { rosters = [[], []]; menu(); };
    $('#demoAdd').hidden = !DEMO; $('#demoAdd').onclick = demoAdd;
    $('#pause').onclick = function () { setPause(true); }; $('#pzGo').onclick = function () { setPause(false); };
    $('#pzEnd').onclick = menu;
    $('#skip').onclick = function () { if (ask) ask.end(); };
    $$('.mc').forEach(function (m) { m.onclick = function () { answer('machine', +m.dataset.m); }; });
    var V = $('#vol'); V.value = CFG.vol; SFX.volume(CFG.vol / 100); V.oninput = function () { CFG.vol = +V.value; SFX.volume(CFG.vol / 100); save(); };
    addEventListener('keydown', function (e) { if (e.key === 'Escape' && phase === 'play') setPause(!paused); });
    var rz = 0; addEventListener('resize', function () { clearTimeout(rz); rz = setTimeout(function () { if (phase === 'lobby') { $$('.lob-grid').forEach(function (x) { x.innerHTML = ''; }); lobbyUI(); } }, 150); });
}(window.AymanGamesPlatform = window.AymanGamesPlatform || {}));
