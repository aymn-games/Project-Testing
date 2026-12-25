/**
 * ألعاب أيمن — صفحة «العب ضد ستريمر» (challenge.html).
 *
 * الترتيب: الخصم أول، بعدين اللعبة.
 *  - فوق: تنبيه الدخول/الربط، المباراة الجارية، الدعوة الشغّالة، والدعوات اللي وصلتك (قبول/رفض هنا مباشرة).
 *  - «اختر خصمك»: بحث بيوزر تيك توك أو الـID، وتصنيفات (ينتظر خصم / فاضي / يلعب الحين)، وبطاقات
 *    الستريمرز بنفس بطاقة مكتبة الألعاب (AGPLiveCards من js/agp-live-streams.js). ورقمك مع زر نسخ.
 *  - «تحدّاه» يفتح نافذة «بأي لعبة؟»، واللعبة تفتح صفحة إعدادها والخصم مختار (?to=<customId>).
 *  - «ينتظر خصم» = دخول مباشر لمباراته (challengeJoin).
 *  - «أو ابدأ من اللعبة»: بطاقات الألعاب نفسها بالمكتبة.
 * challenge.html?to=<customId> (من «تحدّاه» بالمكتبة) يفتح نافذة اللعبة لهذا الستريمر على طول.
 */
(function () {
    'use strict';
    var A = window.AGPAuth;
    var POLL_MS = 5000, LIST_MS = 15000;
    var API = String((A && A.API_BASE) || 'https://project-testing-akds.onrender.com');

    // ألعاب البثين — كل لعبة: صفحة إعدادها (الدعوة والتجهيز) وشاشة مباراتها.
    var GAMES = [
        { id: 'penalty', name: 'بلنتي', cat: 'تحديات', isNew: true, page: 'games/penalty/index.html?mode=versus', match: 'games/penalty/game.html',
          desc: 'كل جمهور يسدد على مرماه بكتابة رقم الزاوية بشات بثه، والحارس يرتمي لزاوية عشوائية. 3 جولات والفائز بجولتين.',
          short: 'كل جمهور يسدد على مرماه · 3 جولات',
          facts: ['3 جولات', '25 لاعب لكل فريق', 'الجولة 3–5 دقائق'] },
        { id: 'fastest-answer', name: 'أسرع إجابة', cat: 'أسئلة وكلمات', page: 'games/fastest-answer/versus.html', match: 'games/fastest-answer/challenge.html',
          desc: 'كل جولة لاعب من كل بث وسؤال سريع، وأول إجابة صحيحة تكسب فريقها نقطتين. أول فريق يوصل نقاط الفوز يكسب.',
          short: 'أول إجابة صحيحة تكسب نقطتين · كل ستريمر يختار فئاته',
          facts: ['كل ستريمر يختار فئاته', '25 لاعب لكل فريق', 'نقاط الفوز تحددها'] },
        { id: 'xo', name: 'إكس أو', cat: 'تحديات', soon: true },
        { id: 'team-war', name: 'حرب الفريقين', cat: 'تحديات', soon: true }
    ];
    var ICON = { penalty: 'sports_soccer', 'fastest-answer': 'bolt', xo: 'grid_3x3', 'team-war': 'swords' };
    var HUE = { 'تحديات': 150, 'أسئلة وكلمات': 255 };
    var FACT_ICON = ['sports_score', 'groups', 'timer'];
    var CATS = [['all', 'الكل'], ['wait', 'ينتظر خصم'], ['idle', 'فاضي'], ['live', 'يلعب الحين']];
    var JOIN_ERRORS = { not_waiting: 'الستريمر طلع من شاشة الدعوة — جرّب غيره.', opponent_in_match: 'الستريمر بدأ مباراة مع غيرك.', you_in_match: 'عندك مباراة أو تجهيز جاري — خلّصه أول.' };

    function $(id) { return document.getElementById(id); }
    function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
    function gameById(id) { return GAMES.filter(function (g) { return g.id === id; })[0]; }
    function playable() { return GAMES.filter(function (g) { return !g.soon; }); }
    function withTo(page, customId) { return page + (page.indexOf('?') < 0 ? '?' : '&') + 'to=' + encodeURIComponent(customId); }
    function toast(msg) {
        var t = $('toast'); if (!t) { alert(msg); return; }
        t.textContent = msg; t.classList.add('show'); clearTimeout(toast.k); toast.k = setTimeout(function () { t.classList.remove('show'); }, 2600);
    }
    function section(num, title, body, opts) {
        opts = opts || {};
        return '<section class="vs-sec' + (opts.hot ? ' hot' : '') + '"><div class="vs-sec-h"><span class="num">' + num + '</span><span class="vs-sec-t">' + title + '</span></div>' + body + '</section>';
    }
    function row(label, control) {
        return '<div class="vs-row"><span class="vs-row-l">' + label + '</span>' + control + '</div>';
    }
    function avatar(tiktok, name) {
        var ch = esc((Array.from(String(name || tiktok || '؟').replace(/[\s_.@\d]/g, ''))[0] || '؟').toUpperCase());
        return '<span class="vs-av"><img src="' + esc(API + '/api/public/streamer-avatar?u=' + encodeURIComponent(tiktok || '')) + '" alt="" onerror="this.remove()"><b>' + ch + '</b></span>';
    }

    /* ---- بطاقات الألعاب (نفس بطاقات المكتبة) ---- */
    function renderGames() {
        var n = playable().length;
        if ($('vs-n')) $('vs-n').textContent = n;
        $('vs-grid').innerHTML = GAMES.map(function (g, i) {
            var ic = ICON[g.id] || 'sports_esports';
            return '<article class="gl-card' + (g.soon ? ' soon' : '') + '" style="--i:' + i + ';--cat-hue:' + (HUE[g.cat] || 150) + '">' +
                '<span class="gl-glow"></span><span class="gl-bgicon gl-ms" aria-hidden="true">' + ic + '</span>' +
                '<div class="gl-top"><span class="gl-tile"><span class="gl-ms" aria-hidden="true">' + ic + '</span></span><span class="gl-num" dir="ltr">0' + (i + 1) + '</span></div>' +
                '<div class="gl-meta"><span class="gl-cat">' + esc(g.cat) + '</span>' + (g.soon ? '<span class="gl-badge">قريبا</span>' : g.isNew ? '<span class="gl-badge">جديد</span>' : '') + '</div>' +
                '<h3 class="gl-title">' + esc(g.name) + '</h3><p class="gl-desc">' + esc(g.desc || 'قريبا بين البثين') + '</p>' +
                (g.facts ? '<div class="gl-info">' + g.facts.map(function (f, k) { return '<span><span class="gl-ms" aria-hidden="true">' + FACT_ICON[k % 3] + '</span>' + esc(f) + '</span>'; }).join('') + '</div>' : '') +
                (g.soon ? '<span class="gl-play" aria-disabled="true">قريبا<span class="gl-ms" aria-hidden="true">schedule</span></span>'
                        : '<a class="gl-play" href="' + g.page + '">جهّز المباراة<span class="gl-ms" aria-hidden="true">arrow_back</span></a>') +
                '</article>';
        }).join('');
        $('vs-grid').addEventListener('pointermove', function (e) {
            var c = e.target.closest('.gl-card'); if (!c) return;
            var r = c.getBoundingClientRect();
            c.style.setProperty('--x', (e.clientX - r.left) + 'px'); c.style.setProperty('--y', (e.clientY - r.top) + 'px');
        });
    }

    /* ---- فوق: منع الدخول / مباراة جارية / دعوة شغّالة / دعوات وصلتك ---- */
    var gate = null, lastTop = null, inbox = null, busyInv = {};
    function settingsLine(inv) {
        var s = inv.settings || {};
        if (inv.game === 'penalty') return 'الجولة ' + (s.roundMinutes || 4) + ' دقائق · ' + (s.rounds || 3) + ' جولات';
        if (inv.game === 'fastest-answer') return (s.target || 15) + ' نقطة للفوز';
        return '';
    }
    function renderTop() {
        var r = inbox, html = '';
        if (gate) html += section('!', 'تنبيه', row(gate.text, '<a class="btn btn-primary btn-sm" href="' + gate.href + '">' + gate.btn + '</a>'), { hot: true });
        if (r && r.activeMatch) {
            var g = gameById(r.activeMatch.game);
            html += section('●', 'مباراة جارية', row('عندك مباراة ' + esc(g ? g.name : '') + ' شغّالة الحين', '<a class="btn btn-primary btn-sm vs-ok" href="' + (g ? g.match : 'games.html') + '?match=' + encodeURIComponent(r.activeMatch.id) + '">ارجع للمباراة</a>'), { hot: true });
        } else if (r) {
            var open = function (inv) { return inv && (inv.status === 'pending' || inv.status === 'setup' || inv.status === 'ready'); };
            var o = open(r.outgoing) ? r.outgoing : open(r.joined) && r.joined.status !== 'pending' ? r.joined : null;
            if (o) {
                var og = gameById(o.game), mine = o === r.outgoing;
                var text = mine ? (o.status === 'ready' ? o.other.name + ' جاهز ✓ — ادخل اللوبي' : o.status === 'setup' ? o.other.name + ' قبل ويجهّز فريقه' : 'بانتظار رد ' + o.other.name)
                    : (o.status === 'ready' ? 'أنت جاهز — بانتظار ' + o.other.name + ' يدخل اللوبي' : 'قبلت تحدي ' + o.other.name + ' — جهّز فريقك');
                html += section('↗', 'تحدي ' + esc(og ? og.name : ''), row(esc(text), '<a class="btn btn-primary btn-sm" href="' + (og ? og.page : '#') + '">افتح</a>'), { hot: true });
            }
            var inc = (r.incoming || []).filter(function (inv) { return inv.status === 'pending'; });
            if (inc.length) {
                html += section('✉', 'دعوات وصلتك', inc.map(function (inv) {
                    var ig = gameById(inv.game), s = inv.settings || {}, b = busyInv[inv.id] ? ' disabled' : '';
                    return '<div class="vs-inv">' + avatar(inv.other.tiktok, inv.other.name) +
                        '<div class="vs-inv-t"><b>' + esc(inv.other.name) + ' يتحداك بـ' + esc(ig ? ig.name : inv.gameName || '') + '</b>' +
                        '<span><bdi>@' + esc(inv.other.tiktok) + '</bdi>' + (s.team1 ? ' · فريقه «' + esc(s.team1) + '»' : '') + (settingsLine(inv) ? ' · ' + esc(settingsLine(inv)) : '') + '</span></div>' +
                        '<div class="vs-inv-b"><button type="button" class="btn btn-primary btn-sm vs-ok" data-acc="' + esc(inv.id) + '"' + b + '>قبول</button>' +
                        '<button type="button" class="btn btn-secondary btn-sm" data-dec="' + esc(inv.id) + '"' + b + '>رفض</button></div></div>';
                }).join(''), { hot: true });
            }
        }
        if (html !== lastTop) { lastTop = html; $('top-grid').innerHTML = html; }
    }
    $('top-grid').addEventListener('click', function (e) {
        var ok = e.target.closest('[data-acc]'), no = e.target.closest('[data-dec]');
        var id = ok ? ok.getAttribute('data-acc') : no ? no.getAttribute('data-dec') : null;
        if (!id || busyInv[id]) return;
        var inv = ((inbox && inbox.incoming) || []).filter(function (x) { return x.id === id; })[0];
        if (!inv) return;
        busyInv[id] = true; lastTop = null; renderTop();
        A.challengeRespond(id, Boolean(ok)).then(function (r) {
            delete busyInv[id];
            var g = gameById(inv.game);
            if (ok && r && r.success) { location.href = g ? g.page : 'challenge.html'; return; }
            if (!(r && r.success)) toast('تعذّر الرد على الدعوة — يمكن انتهت مدتها.');
            poll();
        }).catch(function () { delete busyInv[id]; lastTop = null; renderTop(); });
    });

    var polling = false;
    function poll() {
        if (polling || gate) return;
        polling = true;
        A.challengeInbox().then(function (r) {
            polling = false;
            if (!r || !r.success) { if (r && r.__httpStatus === 401) setGate('login'); return; }
            if (!r.eligible) { setGate('link'); return; }
            inbox = r; renderTop();
        }).catch(function () { polling = false; });
    }
    function setGate(kind) {
        gate = kind === 'login'
            ? { text: 'سجّل دخول بحساب ستريمر مربوط بتيك توك عشان تلعب ضد ستريمر', href: 'login.html?next=challenge.html', btn: 'تسجيل الدخول' }
            : { text: 'اللعب ضد ستريمر لحسابات الستريمر المربوطة بتيك توك. اربط حسابك من صفحة حسابي.', href: 'profile.html', btn: 'ربط حساب تيك توك' };
        lastTop = null; renderTop(); renderList();
    }

    /* ---- اختر خصمك: البحث والتصنيفات والبطاقات ---- */
    var state = { cat: 'all', q: '', list: [], loaded: false, results: null, searching: false };
    function me() { var u = A && A.getCachedUser ? A.getCachedUser() : null; return u || {}; }
    function myTikTok() { return String(me().tiktok_username || '').replace(/^@+/, '').toLowerCase(); }

    function loadList() {
        if (document.hidden) return;
        var lobby = window.AGPChallengeLobby ? window.AGPChallengeLobby.load() : Promise.resolve({ waiting: [], idle: [] });
        var live = fetch(API + '/api/public/live-streams').then(function (res) { return res.json(); }).catch(function () { return null; });
        Promise.all([live, lobby]).then(function (all) {
            var d = all[0], L = all[1] || {}, seen = {}, list = [], mine = myTikTok();
            if (mine) seen[mine] = true;
            function add(arr, kind) { (arr || []).forEach(function (x) { var k = String(x.tiktok || '').toLowerCase(); if (!k || seen[k]) return; seen[k] = true; list.push(Object.assign({}, x, { kind: kind })); }); }
            add(L.waiting, 'wait'); add(L.idle, 'idle'); add(d && d.streams, 'live');
            state.list = list; state.loaded = true; renderCats(); renderList();
        });
    }
    function counts() {
        var c = { all: state.list.length, wait: 0, idle: 0, live: 0 };
        state.list.forEach(function (s) { c[s.kind]++; });
        return c;
    }
    function renderCats() {
        var c = counts();
        $('vs-cats').innerHTML = CATS.map(function (k) {
            var dot = k[0] === 'all' ? '' : '<i class="vs-dot ' + k[0] + '"></i>';
            return '<button type="button" class="lib-cat" role="tab" data-cat="' + k[0] + '" aria-selected="' + (state.cat === k[0]) + '">' + dot + k[1] + '<small>' + c[k[0]] + '</small></button>';
        }).join('');
    }
    function cardFor(s) {
        var kind = s.kind;
        if (kind === 'wait') return window.AGPLiveCards.build(s, { pick: joinDirect });
        var busy = s.busy;
        return window.AGPLiveCards.build(s, { cls: 'vs', tag: s.found ? (busy ? 'مشغول' : 'متاح') : null, label: busy ? 'في مباراة' : 'تحدّاه', pick: busy ? function () { toast(s.name + ' في مباراة الحين — جرّب بعدين.'); } : openPick, off: busy });
    }
    function renderList() {
        var box = $('vs-cards'), empty = $('vs-empty');
        if (!window.AGPLiveCards) return;
        box.innerHTML = '';
        var searching = state.q.trim().length >= 2, list;
        if (searching) {
            list = (state.results || []).map(function (u) { return Object.assign({}, u, { kind: 'idle', found: true, line: u.busy ? 'في مباراة الحين' : 'ستريمر مربوط بتيك توك' }); });
        } else {
            list = state.list.filter(function (s) { return state.cat === 'all' || s.kind === state.cat; });
        }
        list.forEach(function (s) { box.appendChild(cardFor(s)); });
        var msg = null;
        if (gate) msg = ['سجّل دخولك أول', 'اللعب ضد ستريمر يحتاج حساب ستريمر مربوط بتيك توك'];
        else if (searching && state.searching && !state.results) msg = ['جاري البحث...', ''];
        else if (searching && !list.length) msg = ['ما لقينا ستريمر بهذا اليوزر أو الرقم', 'تأكد من اليوزر، أو اطلب من خصمك رقمه من صفحة حسابه'];
        else if (!searching && !state.loaded) msg = ['جاري تحميل الستريمرز...', ''];
        else if (!searching && !list.length) msg = state.cat === 'all'
            ? ['ما فيه ستريمرز متاحين الحين', 'ابحث عن خصمك بيوزره أو رقمه، أو أعطه رقمك يتحداك']
            : ['ما فيه أحد بهذا التصنيف الحين', 'جرّب «الكل»'];
        empty.hidden = !msg;
        if (msg) { empty.firstChild.textContent = msg[0]; empty.lastChild.textContent = msg[1]; }
    }
    $('vs-cats').addEventListener('click', function (e) {
        var b = e.target.closest('[data-cat]'); if (!b) return;
        state.cat = b.getAttribute('data-cat');
        if (state.q) { state.q = ''; $('vs-q').value = ''; }
        renderCats(); renderList();
    });
    var qTimer = null, qSeq = 0;
    $('vs-q').addEventListener('input', function () {
        state.q = this.value; state.results = null;
        clearTimeout(qTimer);
        if (state.q.trim().length < 2 || gate) { renderList(); return; }
        state.searching = true; renderList();
        var seq = ++qSeq, q = state.q.trim().replace(/^@+/, '');
        qTimer = setTimeout(function () {
            A.challengeSearch(q).then(function (r) {
                if (seq !== qSeq) return;
                state.searching = false;
                state.results = ((r && r.results) || []).filter(function (u) { return String(u.tiktok || '').toLowerCase() !== myTikTok(); });
                renderList();
            }).catch(function () { if (seq === qSeq) { state.searching = false; state.results = []; renderList(); } });
        }, 350);
    });

    function joinDirect(s) {
        if (gate) { toast(gate.text); return; }
        A.challengeJoin(s.customId, s.game).then(function (r) {
            var g = gameById(s.game);
            if (r && r.success) { location.href = g ? g.page : 'challenge.html'; return; }
            toast(JOIN_ERRORS[r && r.error] || 'تعذّر الدخول، حاول مرة ثانية.');
            loadList();
        }).catch(function () { toast('تعذّر الاتصال، حاول مرة ثانية.'); });
    }

    /* ---- نافذة «بأي لعبة؟» ---- */
    function openPick(s) {
        if (gate) { toast(gate.text); return; }
        $('vs-pick-who').innerHTML = avatar(s.tiktok, s.name) + '<span><b>' + esc(s.name || s.tiktok || ('#' + s.customId)) + '</b>' +
            (s.tiktok ? '<small><bdi>@' + esc(s.tiktok) + '</bdi> · ID <bdi>' + esc(s.customId) + '</bdi></small>' : '<small>ID <bdi>' + esc(s.customId) + '</bdi></small>') + '</span>';
        $('vs-pick-list').innerHTML = playable().map(function (g) {
            return '<a class="vs-pick-g" style="--cat-hue:' + (HUE[g.cat] || 150) + '" href="' + esc(withTo(g.page, s.customId)) + '">' +
                '<span class="gl-tile"><span class="gl-ms" aria-hidden="true">' + (ICON[g.id] || 'sports_esports') + '</span></span>' +
                '<span class="vs-pick-t"><b>' + esc(g.name) + '</b><small>' + esc(g.short) + '</small></span>' +
                '<span class="gl-ms vs-pick-go" aria-hidden="true">arrow_back</span></a>';
        }).join('');
        $('vs-pick').hidden = false; $('vs-pick-scrim').hidden = false;
        var first = $('vs-pick-list').querySelector('a'); if (first) first.focus();
    }
    function closePick() { $('vs-pick').hidden = true; $('vs-pick-scrim').hidden = true; }
    $('vs-pick-x').addEventListener('click', closePick);
    $('vs-pick-scrim').addEventListener('click', closePick);
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !$('vs-pick').hidden) closePick(); });

    /* ---- رقمك ---- */
    function renderMyId() {
        var id = me().custom_id;
        if (!id) return;
        $('vs-myid-n').textContent = id; $('vs-myid').hidden = false;
        $('vs-myid-c').addEventListener('click', function () {
            var done = function () { toast('انسخ رقمك ' + id + ' — أعطه خصمك يبحث عنك فيه'); };
            if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(String(id)).then(done, done); else done();
        });
    }

    renderGames();
    renderCats();
    if (!A || !A.getToken || !A.getToken()) { setGate('login'); return; }
    if (window.AGPChallengeInbox) window.AGPChallengeInbox.mount($('lib-acts'), { root: '' });
    // وأنت بهذي الصفحة تطلع للباقين «فاضي» (نفس مكتبة الألعاب).
    if (window.AGPChallengeLobby) window.AGPChallengeLobby.startPresence(function () { return 'library'; });
    renderMyId();
    renderList();
    poll(); loadList();
    setInterval(function () { if (!document.hidden) poll(); }, POLL_MS);
    setInterval(loadList, LIST_MS);
    document.addEventListener('visibilitychange', function () { if (!document.hidden) { poll(); loadList(); } });

    // جاي من «تحدّاه» بالمكتبة: نافذة اللعبة لهذا الستريمر على طول.
    var to = new URLSearchParams(location.search).get('to');
    if (to) {
        A.challengeSearch(to).then(function (r) {
            var u = ((r && r.results) || []).filter(function (x) { return String(x.customId) === String(to); })[0];
            openPick(u || { customId: to, name: '#' + to });
        }).catch(function () { openPick({ customId: to, name: '#' + to }); });
        try { history.replaceState(null, '', 'challenge.html'); } catch (e) { }
    }
})();
