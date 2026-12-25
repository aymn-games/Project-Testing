/**
 * حقيقية ولا ذكاء؟ — منطق اللعبة.
 *
 * كل سؤال: صورتين (A يمين، B يسار). الجمهور يصوّت بالشات بكتابة A أو B
 * (يُقبل أيضاً: أ/ا/1 للأولى و ب/2 للثانية). أول صوت لكل لاعب بالسؤال هو
 * المحسوب. عند انتهاء الوقت (أو زر «كشف الإجابة») تنكشف الصورة الصح،
 * وكل من صوّت صح ياخذ نقاط السؤال. بعد آخر سؤال: شاشة الفوز + نظام نقاط المنصة.
 *
 * game.html?demo=1 — أصوات تجريبية بدون بث (لمعاينة الشكل).
 */
(function () {
    'use strict';

    var AGP = window.AymanGamesPlatform || {};
    var DEMO = /[?&]demo=1/.test(location.search);
    var $ = function (s, r) { return (r || document).querySelector(s); };
    var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };

    // ---------- الإعدادات ----------
    var SETTINGS_KEY = 'roa-setup';
    var cfg = Object.assign({ count: 10, dur: 20, pts: 1, sound: true, keyword: 'دخول', autoJoin: true }, readJSON(SETTINGS_KEY, {}));

    function readJSON(k, f) { try { var r = localStorage.getItem(k); return r ? JSON.parse(r) : f; } catch (e) { return f; } }
    function writeJSON(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }

    // ---------- الحالة ----------
    var S = {
        phase: 'setup',      // setup | lobby | loading | intro | vote | suspense | reveal | end
        lobby: [],           // أسماء اللي دخلوا اللوبي بالترتيب
        lobbyData: {},       // name -> {id, name, avatarUrl, frame, entrance}
        kicked: {},          // اللي طردهم المذيع من لوحة اللاعبين — أصواتهم ودخولهم ما ينحسب
        qDur: 20,            // وقت تصويت السؤال الحالي (تغيير الإعدادات يتطبّق من السؤال الجاي)
        qs: [], idx: -1,
        votes: {},           // name -> 'A' | 'B'  (السؤال الحالي)
        order: [],           // ترتيب المصوّتين بالسؤال الحالي
        players: {},         // name -> {id, avatar, score}
        timeLeft: 0, endsAt: 0,
        startedAt: 0, reported: false
    };
    var timers = [];
    function later(fn, ms) { var t = setTimeout(fn, ms); timers.push(t); return t; }
    function clearTimers() { timers.forEach(clearTimeout); timers = []; clearInterval(S.tick); }

    // ---------- الخلفية (نفس نجوم وتوهجات أسرع إجابة) ----------
    (function buildFx() {
        var fx = $('#fx'), rnd = function (a, b) { return a + Math.random() * (b - a); }, html = '';
        html += '<div class="g" style="top:-20%;right:-10%;width:900px;height:900px;background:radial-gradient(circle,rgba(124,58,237,.22),transparent 65%)"></div>';
        html += '<div class="g" style="top:30%;left:-15%;width:800px;height:800px;background:radial-gradient(circle,rgba(139,92,246,.12),transparent 65%)"></div>';
        html += '<div class="g" style="bottom:-30%;left:35%;width:1000px;height:700px;background:radial-gradient(circle,rgba(168,85,247,.1),transparent 65%)"></div>';
        html += '<div class="ln"></div>';
        for (var i = 0; i < 90; i++) {
            var sz = i % 9 ? 1.5 : 3;
            html += '<span class="s" style="left:' + rnd(0, 100) + '%;top:' + rnd(0, 100) + '%;width:' + sz + 'px;height:' + sz + 'px;--o:' + rnd(.12, .35).toFixed(2) + ';animation-delay:' + rnd(0, 4).toFixed(1) + 's"></span>';
        }
        [[88, 14, 14, 1], [73, 82, 18, 0], [16, 66, 10, 1], [42, 8, 12, 0]].forEach(function (q) {
            html += '<span class="q" style="left:' + q[0] + '%;top:' + q[1] + '%;width:' + q[2] + 'px;height:' + q[2] + 'px;' +
                (q[3] ? 'background:rgba(139,92,246,.45)' : 'border:1.5px solid rgba(139,92,246,.35)') + '"></span>';
        });
        fx.innerHTML = html;
    })();

    // ---------- تحجيم المسرح ----------
    // تخطيط مرن يملأ الشاشة: المسرح يأخذ نفس نسبة النافذة بالضبط (بدون فراغ)، والتخطيط
    // يتغيّر حسب العرض (wide/row/col/stack — roa.css)، وحجم الصورة (--card) يُحسب من المساحة
    // الفعلية الباقية بعد السؤال والترتيب، فتكبر الصورتين لين تعبّي الشاشة.
    var LAYOUTS = ['wide', 'row', 'col', 'stack'];
    function fit() {
        var st = $('#stage'), w = innerWidth, h = innerHeight, ar = w / h, W, H;
        if (ar >= 1) { H = 1080; W = Math.round(1080 * ar); } else { W = 860; H = Math.round(860 / ar); }
        var sc = w / W;
        var mode = W >= 2150 ? 'wide' : W >= 1250 ? 'row' : H / W > 1.45 ? 'stack' : 'col';
        st.style.width = W + 'px'; st.style.height = H + 'px';
        st.style.setProperty('--sc', sc);
        st.style.paddingTop = Math.round(80 / sc + 26) + 'px'; // تحت الهيدر الثابت (80px حقيقية)
        LAYOUTS.forEach(function (m) { st.classList.toggle(m, m === mode); });
        st.style.setProperty('--gap', (mode === 'wide' || mode === 'row' ? 44 : 32) + 'px');
        sizeCards();
    }
    function sizeCards() {
        var st = $('#stage'), ar = $('#arena'), mode = LAYOUTS.filter(function (m) { return st.classList.contains(m); })[0];
        var cs = getComputedStyle(ar), gap = parseFloat(st.style.getPropertyValue('--gap')) || 44, PANEL = 74, ROWGAP = 26;
        var aw = ar.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight), ah = ar.clientHeight;
        var midH = $('.mid').offsetHeight, card;
        if (mode === 'wide' || mode === 'row') card = Math.min((aw - 190 - 2 * gap) / 2, ah - PANEL);
        else if (mode === 'col') card = Math.min((aw - gap) / 2, ah - midH - ROWGAP - PANEL);
        else card = Math.min(aw, (ah - midH - 2 * ROWGAP - 2 * PANEL) / 2);
        card = Math.floor(Math.max(200, Math.min(660, card)));
        st.style.setProperty('--card', card + 'px');
    }
    if (window.ResizeObserver) new ResizeObserver(sizeCards).observe($('#arena'));
    addEventListener('resize', fit); fit();

    // ---------- أصوات بسيطة (WebAudio — نفس أسلوب أسرع إجابة) ----------
    var ac;
    function tone(f, d, type, v, f2, delay) {
        if (cfg.sound === false) return; // مفتاح «الأصوات» بالإعدادات
        try {
            ac = ac || new (window.AudioContext || window.webkitAudioContext)();
            if (ac.state === 'suspended') ac.resume();
            var t = ac.currentTime + (delay || 0), o = ac.createOscillator(), g = ac.createGain();
            o.type = type || 'sine'; o.frequency.setValueAtTime(f, t);
            if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + d);
            g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v || .12, t + .008); g.gain.exponentialRampToValueAtTime(.0001, t + d);
            o.connect(g).connect(ac.destination); o.start(t); o.stop(t + d + .02);
        } catch (e) {}
    }
    var SND = {
        whoosh: function () { tone(220, .45, 'sawtooth', .05, 880); },
        vote: function () { tone(700, .08, 'sine', .07, 1000); },
        beep: function () { tone(1000, .12, 'sine', .14); },
        drum: function () { for (var i = 0; i < 10; i++) tone(120 + i * 8, .07, 'triangle', .12, null, i * .09); },
        right: function () { [523, 659, 784, 1047].forEach(function (f, i) { tone(f, .3, 'triangle', .14, null, i * .08); }); },
        wrong: function () { tone(160, .35, 'sawtooth', .06, 90, .25); },
        win: function () { [523, 659, 784, 1047, 784, 1047, 1319].forEach(function (f, i) { tone(f, .4, 'triangle', .16, null, i * .13); }); }
    };

    // ---------- أدوات العرض ----------
    function esc(s) { return String(s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
    var AV_COLORS = ['#7c3aed', '#db2777', '#0891b2', '#059669', '#d97706', '#4f46e5', '#dc2626', '#0d9488'];
    function avHtml(name) {
        var p = S.players[name] || {}, h = 0;
        for (var i = 0; i < name.length; i++) h = (h * 31 + name.charCodeAt(i)) >>> 0;
        var c = AV_COLORS[h % AV_COLORS.length];
        var initial = (Array.from(name).find(function (ch) { return /[^\s_\d]/.test(ch); }) || '?');
        return '<span class="vp-av" style="--avbg:linear-gradient(135deg,' + c + ',' + c + '88)">' + esc(initial) +
            (p.avatar ? '<img src="' + esc(p.avatar) + '" alt="" onerror="this.remove()">' : '') + '</span>';
    }
    function toast(msg) {
        var t = $('#toast'); t.textContent = msg; t.hidden = false;
        t.style.animation = 'none'; void t.offsetWidth; t.style.animation = '';
        clearTimeout(toast._t); toast._t = setTimeout(function () { t.hidden = true; }, 2600);
    }
    function restart(el, cls) { el.classList.remove(cls); void el.offsetWidth; el.classList.add(cls); }
    function side(k) { return $('.side[data-k="' + k + '"]'); }

    // ---------- شاشة الإعدادات ----------
    // حجم البنك يظهر تحت «عدد الأسئلة»
    var bankSize = (window.ROA_QUESTIONS || []).length;
    if (bankSize) {
        $('#suBank').textContent = 'من ' + bankSize + ' سؤال بالبنك، تنختار عشوائي';
    }
    // أزرار الكبسولات تنبني من data-opts، والقيمة المحفوظة تنقرّب لأقرب خيار
    $$('.su-seg, .sp-seg').forEach(function (s) {
        var opts = s.dataset.opts.split(',').map(Number);
        var k = s.dataset.key;
        if (opts.indexOf(cfg[k]) < 0) cfg[k] = opts.reduce(function (a, b) { return Math.abs(b - cfg[k]) < Math.abs(a - cfg[k]) ? b : a; });
        s.innerHTML = opts.map(function (v) { return '<button data-v="' + v + '">' + v + '</button>'; }).join('');
    });

    function renderSetup() {
        $$('.su-counter').forEach(function (c) { $('b', c).textContent = cfg[c.dataset.key]; });
        $$('.su-seg button, .sp-seg button').forEach(function (b) { b.classList.toggle('on', +b.dataset.v === cfg[b.parentNode.dataset.key]); });
        $$('.su-toggle').forEach(function (t) { var on = !!cfg[t.dataset.key]; t.classList.toggle('on', on); t.setAttribute('aria-checked', on); });
        // حالة البث: الاتصال المحفوظ من مكتبة الألعاب (اللعبة تتصل فيه أول ما تبدأ المباراة)
        var saved = readJSON('agp:agp-stream-connection', null), has = !!(saved && saved.username);
        $('#suLive').classList.toggle('on', has || DEMO);
        $('#suLiveT').textContent = DEMO ? 'وضع المعاينة' : has ? (saved.platform === 'phone' ? 'غرفة الجوالات ' : 'البث: @') + saved.username : 'غير متصل بالبث';
        $('#suLink').hidden = has || DEMO;
        // زر «الدخول التلقائي» بالهيدر + شرحه باللوحة
        var aj = $('#btnAutoJoin');
        aj.classList.toggle('on', !!cfg.autoJoin); aj.setAttribute('aria-checked', !!cfg.autoJoin);
        $('#ajKw').textContent = cfg.keyword || '';
        aj.title = 'أي لاعب جديد يكتب «' + (cfg.keyword || '') + '» يدخل المباراة مباشرة';
        $('#spAjTip').textContent = aj.title;
    }
    var kwInput = $('#suKeyword');
    kwInput.value = cfg.keyword || '';
    kwInput.addEventListener('input', function () { cfg.keyword = kwInput.value.trim(); writeJSON(SETTINGS_KEY, cfg); });
    function saveSetup() { writeJSON(SETTINGS_KEY, cfg); renderSetup(); tone(800, .05, 'sine', .05); }
    $$('.su-counter').forEach(function (c) {
        c.addEventListener('click', function (e) {
            var b = e.target.closest('button'); if (!b) return;
            var step = +(c.dataset.step || 1), k = c.dataset.key;
            cfg[k] = Math.max(+c.dataset.min, Math.min(+c.dataset.max, cfg[k] + step * +b.dataset.d));
            saveSetup();
        });
    });
    $$('.su-seg, .sp-seg').forEach(function (s) {
        s.addEventListener('click', function (e) {
            var b = e.target.closest('button'); if (!b) return;
            cfg[s.dataset.key] = +b.dataset.v; saveSetup();
        });
    });
    $$('.su-toggle').forEach(function (t) {
        t.addEventListener('click', function () { cfg[t.dataset.key] = !cfg[t.dataset.key]; saveSetup(); });
    });
    renderSetup();
    $('#btnSettings').onclick = function () {
        if (S.phase === 'setup' || S.phase === 'end' || S.phase === 'lobby') { $('#lobby').hidden = true; $('#final').hidden = true; S.phase = 'setup'; renderSetup(); $('#setup').hidden = false; }
        else openPanel();
    };
    $('#btnStart').onclick = openLobby;
    $('#btnLobbyStart').onclick = startMatch;
    $('#btnExit').onclick = function () { if (confirm('الخروج من المباراة؟')) location.href = '../../games.html'; };
    $('#btnLib').onclick = function () { location.href = '../../games.html'; };
    // إعادة بنفس اللاعبين: كل اللي شاركوا (حتى اللي صوّتوا بدون دخول) يبدأون مباراة جديدة على طول
    $('#btnSame').onclick = function () {
        Object.keys(S.players).forEach(function (n) {
            if (!S.lobbyData[n]) S.lobbyData[n] = { id: S.players[n].id, name: n, avatarUrl: S.players[n].avatar, frame: null, entrance: null, winCard: S.players[n].winCard || null, winVideo: S.players[n].winVideo || null };
            if (S.lobby.indexOf(n) < 0) S.lobby.push(n);
        });
        closeWin(); startMatch();
    };
    // مباراة جديدة: نرجع للوبي بنفس اللاعبين (المذيع يقدر يطرد أي أحد بـ×)
    // مباراة جديدة: لوبي فاضي (زي الروليت)
    $('#btnAgain').onclick = function () { closeWin(); S.lobby = []; openLobby(); };
    $('#btnAutoJoin').onclick = function () {
        cfg.autoJoin = !cfg.autoJoin; writeJSON(SETTINGS_KEY, cfg); renderSetup();
        tone(cfg.autoJoin ? 880 : 440, .12, 'triangle', .08);
        toast(cfg.autoJoin ? 'الدخول التلقائي مفعّل — كلمة الدخول: ' + cfg.keyword : 'الدخول التلقائي متوقف');
    };

    // ---------- لوحة الإعدادات أثناء المباراة (نفس الروليت) ----------
    var spTab = 0;
    function openPanel() { renderSetup(); renderPanelPlayers(); $('#setPanel').classList.remove('out'); $('#setPanel').hidden = false; }
    function closePanel() { var o = $('#setPanel'); if (o.hidden) return; o.classList.add('out'); setTimeout(function () { o.hidden = true; o.classList.remove('out'); }, 260); }
    $('#spClose').onclick = closePanel;
    $('#setPanel').addEventListener('click', function (e) { if (e.target === this) closePanel(); });
    $$('.sp-tabs button').forEach(function (b) {
        b.onclick = function () {
            spTab = +b.dataset.tab;
            $$('.sp-tabs button').forEach(function (x) { x.classList.toggle('on', x === b); });
            $$('.sp-page').forEach(function (pg) { pg.hidden = +pg.dataset.page !== spTab; });
            if (spTab === 1) renderPanelPlayers();
        };
    });
    var KICK_SVG = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" aria-hidden="true"><line x1="6" y1="6" x2="18" y2="18"></line><line x1="18" y1="6" x2="6" y2="18"></line></svg>';
    var BACK_SVG = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 12a9 9 0 1 0 3-6.7"></path><polyline points="3 3 3 9 9 9"></polyline></svg>';
    // اللاعبين بترتيب ثابت (أول ما ظهروا)، فالمطرود يبقى بمكانه وعليه «مطرود» زي الروليت
    var panelOrder = [];
    function panelNames() {
        S.lobby.concat(Object.keys(S.players), Object.keys(S.kicked)).forEach(function (n) { if (panelOrder.indexOf(n) < 0) panelOrder.push(n); });
        return panelOrder.filter(function (n) { return S.players[n] || S.kicked[n]; });
    }
    function renderPanelPlayers() {
        var names = panelNames(), box = $('#spPlayers');
        $('#spCount').textContent = names.filter(function (n) { return !S.kicked[n]; }).length + ' لاعب';
        if (!names.length) { box.innerHTML = '<div class="sp-empty">لا يوجد لاعبين</div>'; return; }
        box.innerHTML = names.map(function (n, i) {
            var k = !!S.kicked[n], sc = S.players[n] ? S.players[n].score : 0;
            return '<div class="sp-p' + (k ? ' kicked' : '') + '" data-name="' + esc(n) + '"><span class="sp-num">' + (i + 1) + '</span><span class="sp-nm">' + esc(n) + '</span>' +
                (k ? '<span class="sp-tag">مطرود</span><button class="sp-btn back" aria-label="إرجاع ' + esc(n) + '" title="إرجاع">' + BACK_SVG + '</button>'
                   : '<span class="sp-sc">' + sc + '</span><button class="sp-btn" aria-label="طرد ' + esc(n) + '" title="طرد">' + KICK_SVG + '</button>') + '</div>';
        }).join('');
        $$('.sp-p', box).forEach(function (row) {
            var n = row.dataset.name;
            $('.sp-btn', row).onclick = function () { if (S.kicked[n]) unkickPlayer(n); else kickPlayer(n); };
        });
    }
    // الطرد وسط المباراة: يطلع من الترتيب والمشاركين، وصوته بالسؤال الحالي ينشال
    function kickPlayer(n) {
        S.kicked[n] = S.players[n] || { id: (S.lobbyData[n] || {}).id || null, avatar: null, score: 0 };
        delete S.players[n];
        S.lobby = S.lobby.filter(function (x) { return x !== n; });
        if (S.votes[n]) { delete S.votes[n]; S.order = S.order.filter(function (x) { return x !== n; }); renderVotes(); }
        renderBoard(); renderPanelPlayers(); tone(300, .12, 'triangle', .07);
    }
    function unkickPlayer(n) {
        S.players[n] = S.kicked[n]; delete S.kicked[n];
        if (S.lobbyData[n] && S.lobby.indexOf(n) < 0) S.lobby.push(n);
        renderBoard(); renderPanelPlayers(); tone(880, .1, 'sine', .06);
    }

    // ---------- الدخول وسط المباراة (نفس الدخول التلقائي بالروليت) ----------
    function lateJoin(p) {
        var name = String(p.name || p.id || '').trim();
        if (!name || S.kicked[name] || S.players[name]) return; // اللي دخل أو صوّت قبل ما يتكرر
        S.lobbyData[name] = playerInfo(p, name);
        if (S.lobby.indexOf(name) < 0) S.lobby.push(name);
        S.players[name] = { id: p.id || null, avatar: p.avatarUrl || null, winCard: p.winCard || null, winVideo: winVideoOf(p), score: 0 };
        showJoinPop(name);
        if (!$('#setPanel').hidden) renderPanelPlayers();
    }
    var popQ = [], popBusy = false;
    function showJoinPop(n) { popQ.push(n); if (!popBusy) nextJoinPop(); }
    function nextJoinPop() {
        var n = popQ.shift(), el = $('#joinPop');
        if (!n) { popBusy = false; return; }
        popBusy = true; tone(660, .1, 'triangle', .08);
        var d = S.lobbyData[n] || {}, initial = Array.from(n).find(function (ch) { return /[^\s_\d]/.test(ch); }) || '?';
        $('#jpAv').innerHTML = esc(initial) + (d.avatarUrl ? '<img src="' + esc(d.avatarUrl) + '" alt="" referrerpolicy="no-referrer" onerror="this.remove()">' : '');
        $('#jpName').textContent = n;
        el.classList.remove('out'); el.hidden = false; void el.offsetWidth;
        setTimeout(function () { el.classList.add('out'); setTimeout(function () { el.hidden = true; el.classList.remove('out'); nextJoinPop(); }, 300); }, 3000);
    }

    $('#btnEvents').onclick = function () { toast(Object.keys(S.players).length + ' لاعب شارك بالتصويت'); };
    $('#btnNext').onclick = function () {
        if (S.phase === 'vote') reveal();
        else if (S.phase === 'reveal') nextQuestion();
    };


    // ---------- لوبي الدخول ----------
    // المشاهد يكتب كلمة الدخول بالشات فيدخل اللوبي ببطاقته: بإطاره لو عنده إطار
    // مفعّل (AGP.playerCard)، وتطلع دخوليته (AGP.entrance) أول ما يدخل.
    // كل اللي نحتاجه من بيانات اللاعب بالشات: الإطار والدخولية للوبي، وبطاقة/فيديو الفوز لشاشة الفوز
    function winVideoOf(p) { var v = p && (p.winVideo || p.winVideoUrl); return typeof v === 'string' && v ? v : null; }
    function playerInfo(p, name) {
        return { id: p.id || null, name: name, avatarUrl: p.avatarUrl || null, frame: p.frame || null, entrance: p.entrance || null, winCard: p.winCard || null, winVideo: winVideoOf(p) };
    }
    function kwNorm(t) {
        return String(t || '').normalize('NFKC').trim().toLowerCase()
            .replace(/[ً-ٰٟـ]/g, '').replace(/[أإآٱ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي')
            .replace(/[^\p{L}\p{N}]/gu, '');
    }
    function openLobby() {
        if (!kwNorm(cfg.keyword)) { toast('اكتب كلمة الدخول أول'); kwInput.focus(); return; }
        clearTimers();
        S.phase = 'lobby';
        $('#setup').hidden = true; $('#final').hidden = true; $('#lobby').hidden = false;
        $('#lbKeyword').textContent = cfg.keyword;
        renderLobby();
        connect();
        if (DEMO) demoLobby();
    }
    function frameSize(grid) {
        var cols = innerWidth <= 760 ? 2 : 5, w = grid.clientWidth || 900;
        return Math.max(20, Math.floor((w - 10 * (cols - 1)) / cols / 4.96)); // نفس نسبة بطاقة الروليت
    }
    function lobbyCard(name, isNew) {
        var d = S.lobbyData[name], el = document.createElement('div');
        el.className = 'lb-p'; el.dataset.name = name;
        if (!isNew) el.style.animation = 'none';
        var x = '<button class="lb-x" aria-label="طرد ' + esc(name) + '"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" aria-hidden="true"><line x1="6" y1="6" x2="18" y2="18"></line><line x1="18" y1="6" x2="6" y2="18"></line></svg></button>';
        if (d.frame && d.frame.imageFilename && AGP.playerCard) {
            var html = AGP.playerCard.renderHtml({ id: d.id, name: d.name, avatarUrl: d.avatarUrl, frame: d.frame }, { showFrame: true, basePath: '../../', size: frameSize($('#lbGrid')) });
            el.innerHTML = '<div class="lb-frame"><div class="lb-frame-box">' + html + x + '</div></div>';
        } else {
            var initial = Array.from(name).find(function (ch) { return /[^\s_\d]/.test(ch); }) || '?';
            el.innerHTML = '<div class="lb-plain"><span class="lb-av">' + esc(initial) +
                (d.avatarUrl ? '<img src="' + esc(d.avatarUrl) + '" alt="" referrerpolicy="no-referrer" onerror="this.remove()">' : '') +
                '</span><span class="lb-nm">' + esc(name) + '</span>' + x + '</div>';
        }
        $('.lb-x', el).onclick = function () { kickLobby(name); };
        return el;
    }
    function renderLobby(newName) {
        var grid = $('#lbGrid');
        grid.classList.toggle('framed', S.lobby.some(function (n) { var f = S.lobbyData[n].frame; return f && f.imageFilename; }));
        grid.innerHTML = '';
        S.lobby.forEach(function (n) { grid.appendChild(lobbyCard(n, n === newName)); });
        if (AGP.playerCard) AGP.playerCard.fitAllNames(grid);
        $('#lbEmpty').hidden = S.lobby.length > 0;
        $('#lbCount').textContent = S.lobby.length;
        if (newName) restart($('.lb-count'), 'bump');
    }
    function joinLobby(p) {
        var name = String(p.name || p.id || '').trim();
        if (!name || S.lobby.indexOf(name) >= 0) return;
        S.lobbyData[name] = playerInfo(p, name);
        S.lobby.push(name);
        renderLobby(name);
        tone(660, .08, 'sine', .06); tone(990, .12, 'sine', .05, null, .07);
        // الدخولية (لو عنده وحدة مفعّلة) — agp-entrance يمنع تكرارها لنفس اللاعب
        if (p.entrance && AGP.entrance) {
            var pl = S.lobbyData[name];
            if (DEMO) AGP.entrance.preview(pl); else AGP.entrance.play(pl, { rejoin: true });
        }
    }
    function kickLobby(name) {
        var el = $('.lb-p[data-name="' + (window.CSS && CSS.escape ? CSS.escape(name) : name) + '"]');
        S.lobby = S.lobby.filter(function (n) { return n !== name; });
        var done = function () { renderLobby(); };
        if (el) { el.classList.add('out'); setTimeout(done, 240); } else done();
    }
    var lbResize;
    addEventListener('resize', function () { clearTimeout(lbResize); lbResize = setTimeout(function () { if (S.phase === 'lobby') renderLobby(); }, 200); });

    // ---------- المباراة ----------
    function shuffle(a) { a = a.slice(); for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)); var t = a[i]; a[i] = a[j]; a[j] = t; } return a; }

    // ---------- تحميل الصور مسبقاً ----------
    // كل صورة تنحمّل وتنفك (decode) قبل ما يبدأ سؤالها، فتظهر الصورتين مع
    // حركة الدخول على طول بدل ما تطلع فاضية أو وحدة قبل الثانية.
    var imgCache = {}, imgKeep = [];
    function loadImg(url) {
        if (!imgCache[url]) {
            imgCache[url] = new Promise(function (done) {
                var im = new Image();
                im.decoding = 'async';
                im.onload = function () { (im.decode ? im.decode() : Promise.resolve()).then(done, done); };
                im.onerror = function () { done(); };
                im.src = url;
                imgKeep.push(im); // يبقى بالذاكرة عشان المتصفح ما يرميه
            });
        }
        return imgCache[url];
    }
    // ينتظر صور الأسئلة، وبحد أقصى ms عشان صورة معلّقة ما توقف اللعبة
    function preload(qs, ms) {
        var all = Promise.all(qs.reduce(function (l, q) { return l.concat([loadImg(q.a), loadImg(q.b)]); }, []));
        return Promise.race([all, new Promise(function (r) { setTimeout(r, ms); })]);
    }

    var starting = false;
    function startMatch() {
        var bank = window.ROA_QUESTIONS || [];
        if (!bank.length) { toast('ما فيه أسئلة'); return; }
        if (starting) return;
        clearTimers();
        S.qs = shuffle(bank).slice(0, Math.min(cfg.count, bank.length));
        var btn = $('#btnLobbyStart'), lbl = btn.innerHTML;
        starting = true; btn.disabled = true; btn.textContent = 'جاري تحميل الصور…';
        // أول سؤالين لازم يجهزون، والباقي يكمّل تحميله بالخلفية وقت اللعب
        preload(S.qs.slice(0, 2), 10000).then(function () {
            preload(S.qs, 60000);
            starting = false; btn.disabled = false; btn.innerHTML = lbl;
            S.idx = -1; S.players = {}; S.kicked = {}; panelOrder = []; S.reported = false; S.startedAt = Date.now();
            // لاعبين اللوبي مشاركين بالمباراة (لنقاط المنصة) حتى لو ما صوّتوا
            S.lobby.forEach(function (n) { var d = S.lobbyData[n]; S.players[n] = { id: d.id, avatar: d.avatarUrl, winCard: d.winCard, winVideo: d.winVideo, score: 0 }; });
            $('#setup').hidden = true; $('#lobby').hidden = true; $('#final').hidden = true;
            $('#qTotal').textContent = S.qs.length;
            renderBoard();
            connect();
            nextQuestion();
            if (DEMO) [['متأخر', 3500], ['آخر واحد', 9000]].forEach(function (b, i) {
                setTimeout(function () { if (cfg.autoJoin && S.phase !== 'end') lateJoin({ id: 'demo:late' + i, name: b[0] }); }, b[1]);
            });
        });
    }

    function nextQuestion() {
        clearTimers();
        S.idx++;
        if (S.idx >= S.qs.length) { endMatch(); return; }
        var q = S.qs[S.idx], idx = S.idx;
        // لو صور هالسؤال ما جهزت للحين (نت بطيء) ننتظرها شوي قبل الحركة
        S.phase = 'loading';
        preload([q], 4000).then(function () { if (S.idx === idx && S.phase === 'loading') showQuestion(q); });
    }

    function showQuestion(q) {
        S.phase = 'intro'; S.votes = {}; S.order = [];
        $('#strip').className = 'winners-strip';
        $('#arena').classList.remove('suspense');
        $('#qNum').textContent = S.idx + 1;
        restart($('.chip-main'), 'bump');
        var qt = $('#qText'); qt.textContent = q.text; restart(qt, 'in');

        ['A', 'B'].forEach(function (k) {
            var el = side(k);
            el.classList.remove('right', 'wrong', 'live', 'enter');
            $('.pic', el).src = k === 'A' ? q.a : q.b;
            $('.stamp-t', el).textContent = '';
            $('.confetti', el).innerHTML = '';
            $('.bubbles', el).innerHTML = '';
            void el.offsetWidth; el.classList.add('enter');
        });
        restart($('.mid'), 'enter');
        renderVotes();
        S.qDur = cfg.dur;
        S.timeLeft = S.qDur; renderTimer(S.qDur, S.qDur);
        $('#hint').style.opacity = 1;
        setNext('كشف الإجابة', false);
        SND.whoosh();

        // بعد ما تخلص حركة الدخول يبدأ التصويت
        later(startVoting, 1500);
    }

    function startVoting() {
        S.phase = 'vote';
        ['A', 'B'].forEach(function (k) { var el = side(k); el.classList.remove('enter'); el.classList.add('live'); });
        S.endsAt = Date.now() + S.qDur * 1000;
        S.tick = setInterval(function () {
            var ms = Math.max(0, S.endsAt - Date.now()), t = Math.ceil(ms / 1000);
            if (t !== S.timeLeft && t > 0 && t <= 5) SND.beep();
            S.timeLeft = t; renderTimer(ms / 1000, S.qDur);
            if (ms <= 0) { clearInterval(S.tick); reveal(); }
        }, 100);
        if (DEMO) demoVotes();
    }

    function renderTimer(left, total) {
        var el = $('#timer'), t = Math.ceil(left);
        var color = t <= 5 ? '#f87171' : t <= 10 ? '#fbbf24' : '#a78bfa';
        el.style.setProperty('--deg', (360 * left / total) + 'deg');
        el.style.setProperty('--tc', color);
        el.classList.toggle('urgent', S.phase === 'vote' && t <= 5 && t > 0);
        $('#timeLeft').textContent = t;
    }

    function setNext(label, glow) {
        $('#nextLbl').textContent = label;
        $('#btnNext').classList.toggle('glow', !!glow);
    }

    // ---------- استقبال الأصوات ----------
    function parseVote(text) {
        var t = String(text || '').normalize('NFKC').trim().replace(/[\s.!؟?،,]+/g, '').toUpperCase();
        // بس هالحروف: A أو a أو أ للصورة الأولى، وB أو b أو ب للثانية
        if (/^(A|أ)$/.test(t)) return 'A';
        if (/^(B|ب)$/.test(t)) return 'B';
        return null;
    }

    function addVote(name, choice, meta) {
        if (S.phase !== 'vote' || !name || !choice || S.votes[name] || S.kicked[name]) return;
        var p = S.players[name] || (S.players[name] = { id: null, avatar: null, score: 0 });
        if (meta) { if (meta.id) p.id = meta.id; if (meta.avatar) p.avatar = meta.avatar; if (meta.winCard) p.winCard = meta.winCard; if (meta.winVideo) p.winVideo = meta.winVideo; }
        S.votes[name] = choice; S.order.push(name);
        SND.vote();
        bubble(name, choice);
        renderVotes();
    }

    function bubble(name, k) {
        var box = $('.bubbles', side(k)), b = document.createElement('div');
        b.className = 'bub';
        b.style.left = (24 + Math.random() * 240) + 'px';
        b.innerHTML = avHtml(name) + '<span>' + esc(name) + '</span><b>' + k + '</b>';
        box.appendChild(b);
        setTimeout(function () { b.remove(); }, 2700);
        if (box.children.length > 7) box.firstChild.remove();
    }

    function renderVotes() {
        var total = S.order.length, n = { A: [], B: [] };
        S.order.forEach(function (name) { n[S.votes[name]].push(name); });
        ['A', 'B'].forEach(function (k) {
            var el = side(k), list = n[k], pct = total ? Math.round(list.length * 100 / total) : 0;
            $('.vp-pct b', el).textContent = pct;
            $('.vp-count b', el).textContent = list.length;
            $('.vp-bar span', el).style.width = pct + '%';
            var avs = $('.vp-avs', el), shown = list.slice(-7).reverse();
            // نعيد الرسم فقط لو تغيّر العدد — حتى تشتغل حركة ظهور الصورة الجديدة فقط
            if (avs.dataset.n !== String(list.length)) {
                avs.innerHTML = shown.map(avHtml).join('') + (list.length > 7 ? '<span class="vp-more">+' + (list.length - 7) + '</span>' : '');
                $$('.vp-av', avs).forEach(function (a, i) { if (i > 0) a.style.animation = 'none'; });
                avs.dataset.n = list.length;
            }
        });
        $('#votersCount').textContent = total;
        if (total) restart($('#votersChip'), 'bump');
    }

    // ---------- كشف الإجابة ----------
    function reveal() {
        if (S.phase !== 'vote') return;
        clearTimers();
        S.phase = 'suspense';
        renderTimer(0, S.qDur);
        $('#hint').style.opacity = .3;
        setNext('...', false);
        $('#arena').classList.add('suspense');
        ['A', 'B'].forEach(function (k) { side(k).classList.remove('live'); });
        SND.drum();
        later(showAnswer, 1200);
    }

    function showAnswer() {
        var q = S.qs[S.idx], ans = q.answer, labels = q.labels || {};
        S.phase = 'reveal';
        $('#arena').classList.remove('suspense');
        ['A', 'B'].forEach(function (k) {
            var el = side(k), real = (labels[k] || (k === ans ? 'real' : 'ai')) === 'real';
            $('.stamp-ico', el).textContent = k === ans ? '✓' : '✕';
            $('.stamp-t', el).textContent = real ? 'صورة حقيقية' : 'ذكاء اصطناعي';
            el.classList.add(k === ans ? 'right' : 'wrong');
        });
        confetti(side(ans));
        SND.right(); SND.wrong();

        // النقاط لمن صوّت صح
        var winners = S.order.filter(function (n) { return S.votes[n] === ans; });
        var prevRank = rankNames();
        winners.forEach(function (n) { S.players[n].score += cfg.pts; });
        later(function () { renderBoard(winners, prevRank); }, 500);

        var strip = $('#strip');
        if (winners.length) {
            strip.innerHTML = '<span class="ws-t">صوّتوا صح</span><span class="ws-avs">' + winners.slice(0, 10).map(avHtml).join('') + '</span>' +
                (winners.length > 10 ? '<span>+' + (winners.length - 10) + '</span>' : '') +
                '<span>' + winners.length + ' لاعب</span><span class="ws-pts">+' + cfg.pts + '</span>';
            strip.className = 'winners-strip';
        } else {
            strip.innerHTML = '<span class="ws-t">' + (S.order.length ? 'محد صوّت صح هالمرة 😅' : 'ما وصل أي صوت') + '</span>';
            strip.className = 'winners-strip none';
        }
        later(function () { strip.classList.add('show'); }, 700);
        setNext(S.idx + 1 >= S.qs.length ? 'النتيجة النهائية' : 'السؤال التالي', true);
    }

    function confetti(el) {
        var box = $('.confetti', el), cols = ['#34d399', '#a78bfa', '#fbbf24', '#38bdf8', '#f472b6'], h = '';
        for (var i = 0; i < 28; i++) {
            var a = Math.random() * Math.PI * 2, d = 160 + Math.random() * 140;
            h += '<span class="cf" style="background:' + cols[i % cols.length] + ';--x:' + Math.cos(a) * d + 'px;--y:' + Math.sin(a) * d + 'px;--r:' + (Math.random() * 720 - 360) + 'deg;animation-delay:' + (Math.random() * .15).toFixed(2) + 's"></span>';
        }
        box.innerHTML = h;
    }

    // ---------- الترتيب ----------
    function ranking() {
        return Object.keys(S.players).map(function (n) { return { name: n, score: S.players[n].score }; })
            .filter(function (r) { return r.score > 0; })
            .sort(function (a, b) { return b.score - a.score; });
    }
    function rankNames() { return ranking().map(function (r) { return r.name; }); }
    function renderBoard(upNames) {
        var list = $('#boardList'), r = ranking().slice(0, 8);
        if (!r.length) { list.innerHTML = '<div class="board-empty">' + (S.idx < 0 ? 'بانتظار أول صوت' : 'محد سجّل نقاط بعد') + '</div>'; return; }
        list.innerHTML = r.map(function (x, i) {
            var up = upNames && upNames.indexOf(x.name) >= 0;
            return '<div class="brow' + (up ? ' up' : '') + '" style="animation-delay:' + (i * .05) + 's"><span class="rk">' + (i + 1) + '</span>' + avHtml(x.name) +
                '<span class="nm">' + esc(x.name) + '</span><span class="sc">' + x.score + '</span></div>';
        }).join('');
    }

    // ---------- نهاية المباراة ----------
    // ---------- شاشة الفوز (نفس روليت الإقصاء) ----------
    var CROWN = '<svg width="60" height="40" viewBox="0 0 60 40"><polygon points="6,36 4,15 15,25 30,5 45,25 56,15 54,36" stroke-width="1.5"></polygon><circle cx="6" cy="13" r="4" stroke-width="1.5"></circle><circle cx="30" cy="4" r="4.5" stroke-width="1.5"></circle><circle cx="54" cy="13" r="4" stroke-width="1.5"></circle><rect x="6" y="32" width="48" height="6" rx="1.5" stroke-width="1.5"></rect></svg>';
    var winPts = {}; // name -> 'pending' | رقم | null (نقاط المنصة اللي انضافت للفائز)
    function ptsLine(n) { var v = winPts[n]; return v === 'pending' ? 'جارٍ احتساب النقاط' : typeof v === 'number' ? '+' + v + ' نقطة' : 'النقاط للحسابات الموثّقة في الموقع'; }
    function winCardFor(w, n, total) {
        var p = S.players[w.name] || {}, pl = { id: p.id, name: w.name, avatarUrl: p.avatar, winCard: p.winCard };
        // بطاقة الفوز المملوكة (js/agp-win-card.js) تحل محل بطاقة الفائز العادية
        if (AGP.winCard && AGP.winCard.canShow(pl)) {
            return '<div class="wcard-own" data-name="' + esc(w.name) + '">' + AGP.winCard.renderHtml(pl, [ptsLine(w.name), (n > 1 ? 'تعادل على المركز الأول' : 'المركز الأول') + ' من ' + total + ' لاعب', 'حقيقية ولا ذكاء؟'], { pop: false }) + '</div>';
        }
        var v = winPts[w.name], ini = Array.from(w.name).filter(function (c) { return /[^\s_\d]/.test(c); }).slice(0, 2).join('');
        var main = v === 'pending' ? '…' : typeof v === 'number' ? '+' + v + ' نقطة' : '—';
        var sub = v === 'pending' ? 'جارٍ احتساب النقاط' : typeof v === 'number' ? 'تظهر في بروفايلك' : 'النقاط للحسابات الموثّقة في الموقع';
        return '<div class="wcard" data-name="' + esc(w.name) + '"><div class="wcard-crown">' + CROWN + '</div><div class="wcard-box"><div class="wcard-shine"></div><div class="wcard-in">' +
            '<span class="wcard-lbl">WINNER</span><span class="wcard-av">' + esc(ini) + (p.avatar ? '<img src="' + esc(p.avatar) + '" alt="" referrerpolicy="no-referrer" onerror="this.remove()">' : '') + '</span>' +
            '<span class="wcard-nm">' + esc(w.name) + '</span><span class="wcard-sc">' + w.score + ' نقطة بالمباراة</span>' +
            '<div class="wcard-pts' + (typeof v === 'number' ? ' num' : '') + '"><span>' + main + '<small>' + sub + '</small></span></div></div></div></div>';
    }
    function renderWinCards(winners) {
        var total = Object.keys(S.players).length;
        $('#winCards').innerHTML = winners.length ? winners.map(function (w) { return winCardFor(w, winners.length, total); }).join('')
            : '<div class="win-none">ما أحد جاوب صح بهالمباراة</div>';
    }
    function closeWin() { $('#final').hidden = true; var v = $('#winVid video'); if (v) { v.pause(); v.remove(); } }
    function endMatch() {
        clearTimers();
        S.phase = 'end';
        closePanel();
        var r = ranking(), top = r.length ? r[0].score : 0;
        var winners = r.filter(function (x) { return x.score === top && top > 0; });
        winPts = {}; winners.forEach(function (w) { winPts[w.name] = DEMO ? null : 'pending'; });
        $('#winTitle').textContent = winners.length > 1 ? '🏆 الفائزين في لعبة "حقيقية ولا ذكاء؟"' : winners.length ? '🏆 الفائز في لعبة "حقيقية ولا ذكاء؟"' : 'انتهت لعبة "حقيقية ولا ذكاء؟"';
        // فيديو الفوز (160×160) — لو الفائز الأول عنده فيديو فوز
        var vid = winners.length && S.players[winners[0].name] && S.players[winners[0].name].winVideo, box = $('#winVid');
        var old = $('video', box); if (old) old.remove();
        box.hidden = !vid;
        if (vid) {
            var v = document.createElement('video');
            v.src = vid; v.autoplay = true; v.loop = true; v.playsInline = true; v.muted = false;
            v.onerror = function () { box.hidden = true; };
            box.appendChild(v);
            var pr = v.play(); if (pr && pr.catch) pr.catch(function () { v.muted = true; v.play().catch(function () {}); }); // لو المتصفح منع الصوت يكمل بدونه
        }
        renderWinCards(winners);
        $('#final').hidden = false;
        SND.win();
        reportPoints(winners);
    }

    // نظام نقاط المنصة — مرة واحدة لكل مباراة
    function reportPoints(winners) {
        if (S.reported || DEMO) return; S.reported = true;
        var players = Object.keys(S.players).map(function (n) { return { id: S.players[n].id, name: n }; }).filter(function (p) { return p.id; });
        var winnerIds = winners.map(function (w) { return S.players[w.name].id; }).filter(Boolean);
        if (window.AGPAuth && typeof window.AGPAuth.reportMatchPoints === 'function') {
            var res = window.AGPAuth.reportMatchPoints({ players: players, winnerIds: winnerIds, teamGame: false, game: 'real-or-ai', durationMs: Date.now() - S.startedAt });
            Promise.resolve(res).then(function (out) {
                var aw = out && out.success && Array.isArray(out.awarded) ? out.awarded : [];
                winners.forEach(function (w) {
                    var id = String(S.players[w.name] && S.players[w.name].id || ''), u = id.indexOf('tiktok:') === 0 ? id.slice(7) : w.name;
                    var hit = aw.find(function (a) { return a.tiktokUsername === u; });
                    winPts[w.name] = hit ? hit.added : null;
                });
                if (S.phase === 'end') renderWinCards(winners);
            }, function () { winners.forEach(function (w) { winPts[w.name] = null; }); if (S.phase === 'end') renderWinCards(winners); });
        } else { winners.forEach(function (w) { winPts[w.name] = null; }); if (S.phase === 'end') renderWinCards(winners); }
    }

    // ---------- ربط البث ----------
    var connected = false;
    function connect() {
        if (connected || DEMO) return; connected = true;
        var saved = readJSON('agp:agp-stream-connection', null);
        if (saved && saved.username && AGP.streamConnector) {
            try { AGP.streamConnector.connect(saved.platform === 'phone' ? 'phone' : 'tiktok', { username: saved.username }); } catch (e) {}
        } else {
            toast('ما فيه بث متصل — اربط البث من مكتبة الألعاب');
        }
        if (AGP.events && typeof AGP.events.on === 'function') {
            AGP.events.on('stream:commentReceived', function (p) {
                if (!p || typeof p.text !== 'string') return;
                var isKw = kwNorm(p.text) === kwNorm(cfg.keyword);
                if (S.phase === 'lobby') { if (isKw) joinLobby(p); return; }
                if (isKw) { if (cfg.autoJoin && S.phase !== 'setup' && S.phase !== 'end') lateJoin(p); return; }
                var choice = parseVote(p.text); if (!choice) return;
                addVote(String(p.name || p.id), choice, { id: p.id, avatar: p.avatarUrl, winCard: p.winCard || null, winVideo: winVideoOf(p) });
            });
        }
    }

    // ---------- وضع المعاينة ----------
    var BOTS = ['أبو فهد', 'نورة', 'سلطان', 'ريما', 'خالد', 'جود', 'مشاري', 'لمى', 'عبدالله', 'هيا', 'فيصل', 'سارة', 'تركي', 'دانة', 'ناصر', 'غلا', 'بندر', 'شهد', 'راكان', 'وعد'];
    function demoVotes() {
        var q = S.qs[S.idx], bots = shuffle(BOTS).slice(0, 12 + Math.floor(Math.random() * 8));
        bots.forEach(function (n, i) {
            later(function () {
                var right = Math.random() < .62;
                addVote(n, right ? q.answer : (q.answer === 'A' ? 'B' : 'A'));
            }, 400 + i * (cfg.dur * 700 / bots.length));
        });
    }
    // بوتات تدخل اللوبي: وحدة بدخولية، وثنتين بإطار، والباقي بدون
    function demoLobby() {
        var looks = [
            { entrance: { templateKey: 'royal', entranceText: 'وصل الملك 👑', color: 'gold' }, frame: { imageFilename: 'frame-azooz.png' } },
            { frame: { imageFilename: 'frame-al-ahli.png' } },
            {}, {}, { frame: { imageFilename: 'frame-blue-kitty.png' } }, {}, {}, {}, {}, {}
        ];
        shuffle(BOTS).slice(0, looks.length).forEach(function (n, i) {
            later(function () { if (S.phase === 'lobby') joinLobby(Object.assign({ id: 'demo:' + i, name: n }, looks[i])); }, i === 0 ? 700 : 4900 + i * 650);
        });
    }
    if (DEMO) toast('وضع المعاينة — أصوات تجريبية');

    // ---------- اللوبي وشاشة الفوز الموحّدين (js/agp-screens.js) ----------
    // #lobby و#final القديمة باقية (مخفية بصرياً) والمنطق كله عليها؛ هنا بس نعكس حالتها على الشاشات الموحّدة.
    var SC = window.AGPScreens, LOB = null, WIN1 = null, WINT = null, WPTS = null, lobKey = '';
    if (SC) {
        SC.watchPoints(function (v) { WPTS = v; if (WIN1 && WIN1.isOpen()) WIN1.setPoints(v); if (WINT && WINT.isOpen()) WINT.setPoints(v); });
        var syncLob = function () {
            var on = !$('#lobby').hidden;
            if (!LOB) { if (!on) return; LOB = SC.mountLobby({ title: 'حقيقية ولا ذكاء؟', keyword: cfg.keyword, max: '∞', startLabel: 'ابدأ المباراة',
                onStart: function () { $('#btnLobbyStart').click(); }, onKick: function (id) { kickLobby(id); },
                onExit: function () { SC.askExit('ترجع للإعدادات؟', function () { $('#btnSettings').click(); }); } }); }
            LOB.show(on); if (!on) return;
            var key = cfg.keyword + '|' + S.lobby.join('|'); if (key === lobKey) return; lobKey = key;
            if (LOB.setKeyword) LOB.setKeyword(cfg.keyword);
            LOB.render(S.lobby.map(function (n) { var d = S.lobbyData[n] || {}; return { id: n, name: n, avatar: d.avatarUrl || null, frame: d.frame && d.frame.imageFilename ? d.frame : null }; }));
            LOB.setStart(S.lobby.length > 0);
        };
        var hideWin = function () { if (WIN1) WIN1.hide(); if (WINT) WINT.hide(); $('#final').style.display = ''; };
        var syncWin = function () {
            if ($('#final').hidden || S.phase !== 'end') return hideWin();
            if ((WIN1 && WIN1.isOpen()) || (WINT && WINT.isOpen())) return;
            var r = ranking(), top = r.length ? r[0].score : 0, ws = r.filter(function (x) { return x.score === top && top > 0; });
            if (!ws.length) return; // ما أحد جاوب صح: تبقى الشاشة القديمة
            $('#final').style.display = 'none'; var v = $('#winVid video'); if (v) v.pause();
            var h = { game: 'حقيقية ولا ذكاء؟', onAgain: function () { hideWin(); $('#btnSame').click(); }, onNew: function () { hideWin(); $('#btnAgain').click(); }, onExit: function () { $('#btnLib').click(); } };
            var P = function (w) { var p = S.players[w.name] || {}; return { id: p.id || w.name, name: w.name, avatar: p.avatar || null, winCard: p.winCard || null, winVideo: p.winVideo || null }; };
            var total = Object.keys(S.players).length;
            if (ws.length === 1) { if (!WIN1) WIN1 = SC.mountWin(h); WIN1.show({ player: P(ws[0]), total: total, points: DEMO ? null : WPTS, line2: top + ' إجابة صح' }); }
            else { if (!WINT) WINT = SC.mountTeamWin(h); WINT.show({ team: { name: 'الفائزون', color: '#a78bfa' }, players: ws.map(P), mvpId: null, points: DEMO ? null : WPTS, sub: 'تعادل · ' + top + ' إجابة صح' }); }
        };
        var mo = new MutationObserver(function () { syncLob(); syncWin(); });
        mo.observe($('#lobby'), { attributes: true, attributeFilter: ['hidden'] }); mo.observe($('#final'), { attributes: true, attributeFilter: ['hidden'] });
        mo.observe($('#lbGrid'), { childList: true });
        syncLob(); syncWin();
    }
})();
