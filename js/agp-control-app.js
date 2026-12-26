/**
 * «لوحة التحكم» (control.html) — شاشة المتحكم بجواله/آيباده.
 *
 * تتصل بـ '/ws/remote' كـ ctl برقم الستريمر (?s=)، وتعرض:
 *  - شبكة الألعاب (لعبتين بكل صف) — الضغط يفتح اللعبة عند الستريمر.
 *  - اللعبة المفتوحة الحين: حالتها، أزرارها، إعداداتها بقيمها، وأوامر الشات.
 *  - وقت المباراة (لو اللعبة ترسل board): مرآة شاشة الستريمر — matchView تحت.
 * كل ضغطة ترسل نفس أمر الشات (cmd + arg) وصفحة الستريمر تنفّذه
 * (js/agp-remote-control.js) وترد بالنتيجة.
 *
 * الصلاحية بالخادم: لو الستريمر أوقفها (عن الكل أو عن هالشخص) يوصل
 * err revoked وتتقفل الشاشة على طول.
 */
(function () {
    'use strict';

    var A = window.AGPAuth;
    var GAMES = (window.AymanGamesPlatform && window.AymanGamesPlatform.remoteGames) || [];
    var app = document.getElementById('app');
    var toastsEl = document.getElementById('toasts');

    var S = {
        streamerId: null, streamer: null, me: null,
        online: false, connected: false, state: null,
        view: 'auto',        // auto | games
        fatal: null,         // {title, text, html}
        pending: {}          // cmd → قيمة مؤقتة لين يوصل وصف جديد
    };
    var ws = null, tries = 0, retryT = 0, pingT = 0, seq = 0, stopped = false;

    function esc(s) {
        return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; });
    }
    function qs(k) { try { return new URLSearchParams(location.search).get(k); } catch (e) { return null; } }
    function toast(msg, ok) {
        var el = document.createElement('div');
        el.className = 'toast' + (ok === false ? ' err' : '');
        el.textContent = (ok === false ? '⚠️ ' : '✅ ') + msg;
        toastsEl.appendChild(el);
        while (toastsEl.children.length > 3) toastsEl.removeChild(toastsEl.firstChild);
        setTimeout(function () { if (el.parentNode) el.parentNode.removeChild(el); }, 3200);
    }
    function wsUrl() {
        var q = qs('rcws');
        if (q) return q;
        var h = location.hostname;
        if (h === 'localhost' || h === '127.0.0.1') return 'ws://' + h + ':8787/ws/remote';
        return (A && A.API_BASE ? A.API_BASE : 'https://project-testing-akds.onrender.com').replace(/^http/, 'ws') + '/ws/remote';
    }
    function fatal(title, text, html, icon) {
        S.fatal = { title: title, text: text, html: html || '', icon: icon || '🔒' };
        stopped = true;
        if (ws) { try { ws.close(); } catch (e) {} }
        render();
    }

    // ---------- البداية: مين الستريمر؟ ----------

    // ---------- «تجربة حية» (rc-sim.html?…): الجوال داخل إطار بنفس الموقع ----------
    // control.html?sim=1 داخل iframe: بدل الخادم، الأوامر تروح للصفحة الأم (rc-sim.html)
    // وهي توصلها لشاشة اللعبة اللي جنبها وترجّع وصف الشاشة والنتيجة بنفس شكل رسائل الخادم.
    var SIM = qs('sim') === '1' && window.parent !== window;
    function simBoot() {
        stopped = true; // ما نفتح اتصال خادم أبداً
        S.streamerId = 'sim'; S.connected = true; S.online = false;
        S.streamer = { name: 'تجربة حية' };
        window.addEventListener('message', function (e) {
            if (e.source !== window.parent || e.origin !== location.origin) return;
            var m = e.data;
            if (!m || m.rcsim !== 1) return;
            if (m.t === 'state') { setState(m.s); render(); }
            else if (m.t === 'online') { S.online = !!m.on; render(); }
            else if (m.t === 'res') { if (m.msg) toast(m.msg, m.ok !== false); }
        });
        render();
        window.parent.postMessage({ rcsim: 1, t: 'hello' }, location.origin);
    }

    function boot() {
        if (SIM) { simBoot(); return; }
        if (!A || !A.getToken || !A.getToken()) {
            fatal('سجّل دخولك أولاً', 'لوحة التحكم تفتح من حسابك بالموقع (الموثّق بيوزر تيك توك اللي أعطاه الستريمر الصلاحية).',
                '<a class="btn" href="login.html?next=' + encodeURIComponent('control.html' + location.search) + '">تسجيل الدخول</a>');
            return;
        }
        var sid = parseInt(qs('s'), 10);
        if (sid) { S.streamerId = sid; connect(); return; }
        // بدون رقم: من أعطاني صلاحية؟
        A.request('/api/remote-control/access').then(function (r) {
            var list = (r && r.streamers) || [];
            if (r && r.tiktokLinked === false) {
                fatal('اربط حساب تيك توك', 'التحكم يعتمد على يوزر تيك توك اللي أضافه الستريمر. اربط حسابك من «حسابي» أولاً.',
                    '<a class="btn" href="profile.html">حسابي</a>', '🔗');
                return;
            }
            if (!list.length) { fatal('ما عندك صلاحية تحكم', 'لما يضيفك ستريمر من بروفايله بيطلع لك هنا وبزر «لوحة التحكم» ببروفايلك.', '', '🎮'); return; }
            if (list.length === 1) { S.streamerId = list[0].id; history.replaceState(null, '', '?s=' + list[0].id); connect(); return; }
            app.innerHTML = '<div class="center"><h2>اختر الستريمر</h2><div class="pick-streamer">' + list.map(function (x) {
                return '<a href="?s=' + x.id + '"><span class="ava">' + (x.avatar ? '<img src="' + esc(x.avatar) + '" alt="">' : esc((x.name || '؟').charAt(0))) + '</span><b>' + esc(x.name) + '</b></a>';
            }).join('') + '</div></div>';
        }).catch(function () { fatal('تعذّر الاتصال', 'تأكد من الإنترنت وحاول مرة ثانية.', '', '📡'); });
    }

    // ---------- الاتصال ----------

    function connect() {
        if (stopped || ws) return;
        try { ws = new WebSocket(wsUrl()); } catch (e) { retry(); return; }
        var me = ws;
        ws.onopen = function () { me.send(JSON.stringify({ t: 'ctl', auth: A.getToken(), s: S.streamerId })); };
        ws.onmessage = function (ev) {
            var m; try { m = JSON.parse(ev.data); } catch (e) { return; }
            if (!m) return;
            if (m.t === 'welcome') {
                tries = 0; S.connected = true; S.streamer = m.streamer; S.me = m.me; S.online = !!m.online;
                if (m.state) setState(m.state);
                clearInterval(pingT);
                pingT = setInterval(function () { send({ t: 'ping' }); }, 20000);
                render();
            } else if (m.t === 'state') {
                setState(m.s); render();
            } else if (m.t === 'online') {
                S.online = !!m.on; render();
            } else if (m.t === 'res') {
                if (m.msg) toast(m.msg, m.ok !== false);
            } else if (m.t === 'err') {
                if (m.err === 'login') fatal('انتهت جلستك', 'سجّل دخولك مرة ثانية.', '<a class="btn" href="login.html?next=' + encodeURIComponent('control.html' + location.search) + '">تسجيل الدخول</a>');
                else if (m.err === 'revoked') fatal('تم إيقاف التحكم', 'الستريمر أوقف صلاحية التحكم عنك. لو رجّعها تقدر تفتح لوحة التحكم من بروفايلك.', '<a class="btn ghost" href="profile.html">بروفايلي</a>', '⛔');
                else if (m.err === 'locked') fatal('التحكم مقفل', 'التحكم عن بعد للستريمر المشترك بباقة شهرية، واشتراك هذا الستريمر منتهي. يرجع لك أول ما يجدّد.', '<a class="btn ghost" href="profile.html">بروفايلي</a>', '🔒');
                else fatal('ما عندك صلاحية', 'هذا الستريمر ما أعطاك صلاحية التحكم، أو أوقفها.', '<a class="btn ghost" href="profile.html">بروفايلي</a>');
            }
        };
        ws.onclose = function () {
            if (ws === me) ws = null;
            clearInterval(pingT);
            S.connected = false;
            if (!stopped) { render(); retry(); }
        };
        ws.onerror = function () { try { me.close(); } catch (e) {} };
    }
    function retry() {
        if (stopped || retryT) return;
        var d = Math.min(1000 * Math.pow(2, tries), 15000);
        tries++;
        retryT = setTimeout(function () { retryT = 0; connect(); }, d);
    }
    function send(obj) {
        if (SIM) { window.parent.postMessage(Object.assign({ rcsim: 1 }, obj), location.origin); return true; }
        if (ws && ws.readyState === 1) { try { ws.send(JSON.stringify(obj)); return true; } catch (e) {} }
        return false;
    }
    function sendCmd(cmd, arg) {
        if (!send({ t: 'cmd', id: ++seq, cmd: cmd, arg: arg == null ? '' : String(arg) })) { toast('غير متصل — جارٍ إعادة الاتصال', false); return false; }
        return true;
    }
    function openGame(id) {
        if (!send({ t: 'open', id: ++seq, game: id })) { toast('غير متصل — جارٍ إعادة الاتصال', false); return; }
        S.view = 'auto';
        render();
    }
    function setState(s) {
        var prevGame = S.state && S.state.game;
        S.state = s;
        S.pending = {};
        if (s && s.game !== prevGame) S.view = 'auto';
    }

    // ---------- العرض ----------

    function gameById(id) { for (var i = 0; i < GAMES.length; i++) if (GAMES[i].id === id) return GAMES[i]; return null; }
    /** لون خاص لكل لعبة (درجة لون من ترتيبها) — للبطاقة والأيقونة. */
    function hueOf(id) { var i = GAMES.indexOf(gameById(id)); return i < 0 ? 265 : (255 + i * 47) % 360; }
    function itemId(it) { return it.id || it.cmd; }

    function header() {
        var st = S.streamer || {};
        var pill = !S.connected ? '<span class="pill"><i></i>جارٍ الاتصال…</span>'
            : S.online ? '<span class="pill on"><i></i>متصل بشاشة اللعبة</span>'
            : '<span class="pill off"><i></i>الشاشة مقفلة</span>';
        return '<div class="top"><div class="top-in"><div class="who"><span class="ava">' +
            (st.avatar ? '<img src="' + esc(st.avatar) + '" alt="">' : esc((st.name || '🎮').charAt(0))) +
            '</span><span class="who-t"><small>لوحة التحكم · ألعاب</small><b>' + esc(st.name || '…') + '</b></span></div>' + pill + '</div></div>';
    }

    function tabbar(view) {
        var hasGame = !!(S.state && S.state.game);
        return '<nav class="tabbar"><div class="tabbar-in">' +
            '<button type="button" class="tab' + (view === 'games' ? ' on' : '') + '" data-view="games"><i>🎮</i>الألعاب</button>' +
            '<button type="button" class="tab' + (view === 'game' ? ' on' : '') + '" data-view="auto"' + (hasGame ? '' : ' disabled') + '><i>🕹️</i>التحكم</button>' +
            '<button type="button" class="tab" data-game="library"><i>📚</i>المكتبة</button>' +
            '</div></nav>';
    }

    function gamesGrid() {
        var cur = S.state && S.state.game;
        return '<div class="grid games">' + GAMES.map(function (g, i) {
            var c = g.id === cur ? ' cur' : g.ready ? '' : ' soon';
            var badge = g.id === cur ? '<em>مفتوحة</em>' : g.ready ? '' : '<em>قريباً</em>';
            return '<button type="button" class="game fade' + c + '" style="--h:' + hueOf(g.id) + ';animation-delay:' + Math.min(i * 25, 500) + 'ms" data-game="' + esc(g.id) + '"' + (g.ready ? '' : ' aria-disabled="true"') + '>' + badge +
                '<span class="tile">' + esc(g.icon || '🎮') + '</span><b>' + esc(g.name) + '</b></button>';
        }).join('') + '</div>';
    }

    /** صورة الهدية من اسمها (عربي أو إنجليزي)، من قائمة هدايا تيك توك المشتركة. ترجع '' لو الاسم مو هدية. */
    function giftImg(label) {
        var G = window.AymanGamesPlatform && window.AymanGamesPlatform.tiktokGifts;
        if (!G || !G.list) return '';
        var k = String(label == null ? '' : label).trim().toLowerCase();
        if (!k) return '';
        for (var i = 0; i < G.list.length; i++) {
            var g = G.list[i];
            if (String(g.label).toLowerCase() === k || g.id === k.replace(/[^a-z0-9]+/g, '-')) return '<img src="' + esc(G.iconUrl(g)) + '" alt="" loading="lazy">';
        }
        return '';
    }

    // القائمة الكاملة للهدايا توصل من الخادم بعد فتح الصفحة: نعيد الرسم عشان تطلع صورها
    window.addEventListener('agp:tiktok-gifts-updated', function () { try { render(); } catch (e) {} });

    function settingRow(it) {
        var id = itemId(it);
        var v = Object.prototype.hasOwnProperty.call(S.pending, id) ? S.pending[id] : it.value;
        var ctl = '';
        if (it.type === 'choice' && (it.options || []).length > 6) {
            // خيارات كثيرة (مثل قائمة الهدايا): زر بالقيمة الحالية يفتح قائمة من تحت، بدل صف كبسولات طويل
            ctl = '<button type="button" class="pickv" data-choose="' + esc(id) + '">' + giftImg(v) + '<span>' + esc(v == null || v === '' ? 'اختيار' : v) + '</span><i aria-hidden="true">▾</i></button>';
        } else if (it.type === 'choice' || it.type === 'multi') {
            var multi = it.type === 'multi', sel = multi ? (Array.isArray(v) ? v.map(String) : []) : null;
            // خيارات قليلة وقصيرة (2/4/6/8، الجميع/المتابعون فقط) تبقى بسطر واحد، والعنوان وشرحه هم اللي يلتفّون
            var opts = it.options || [], chars = opts.reduce(function (n, o) { return n + String(o).length; }, 0);
            var few = opts.length <= 2 || (opts.length <= 4 && chars <= 16);
            ctl = '<span class="seg' + (few ? ' few' : '') + '">' + opts.map(function (o) {
                var on = multi ? sel.indexOf(String(o)) >= 0 : String(o) === String(v);
                return '<button type="button" class="opt' + (multi ? ' multi' : '') + (on ? ' on' : '') + '" data-set="' + esc(id) + '" data-val="' + esc(o) + '">' + esc(o) + '</button>';
            }).join('') + '</span>';
        } else if (it.type === 'toggle') {
            ctl = '<button type="button" class="tg' + (v ? ' on' : '') + '" data-tg="' + esc(id) + '" data-on="' + (v ? '1' : '0') + '" aria-label="' + esc(it.label) + '"></button>';
        } else if (it.type === 'number') {
            ctl = '<span class="num"><button type="button" data-num="' + esc(id) + '" data-d="-1" aria-label="أقل">−</button><output>' + esc(v == null ? '—' : v) +
                '</output><button type="button" data-num="' + esc(id) + '" data-d="1" aria-label="أكثر">+</button></span>';
        } else {
            ctl = '<span class="txt"><input type="text" data-txt="' + esc(id) + '" value="' + esc(v) + '" placeholder="' + esc(it.placeholder || '') + '" maxlength="40" enterkeyhint="done">' +
                '<button type="button" class="btn" data-save="' + esc(id) + '">حفظ</button></span>';
        }
        return '<div class="row"><span class="lbl"><span>' + esc(it.label) + '</span>' + (it.desc ? '<small>' + esc(it.desc) + '</small>' : '') + '</span>' + ctl + '</div>';
    }

    function actBtn(a, i, wide) {
        return '<button type="button" class="act' + (a.tone ? ' ' + a.tone : '') + (a.screen ? ' screen' : '') + (wide ? ' wide' : '') + '" data-act="' + i + '">' +
            (a.icon ? '<span class="ai">' + esc(a.icon) + '</span>' : '') + '<span>' + esc(a.label) + (a.desc ? '<small style="display:block">' + esc(a.desc) + '</small>' : '') + '</span></button>';
    }

    /** أزرار بشبكة عمودين: الأساسي بعرض كامل، ولو بقي زر وحيد بآخر صف ياخذ العرض كامل بدل ما يطلع نص صف. */
    function gridBtns(list) {
        var n = list.filter(function (x) { return x.a.tone !== 'primary'; }).length;
        return list.map(function (x, k) { return actBtn(x.a, x.i, n % 2 === 1 && k === list.length - 1 && x.a.tone !== 'primary'); }).join('');
    }

    // ---------- شاشة المباراة: مرآة شاشة الستريمر ----------
    /*
     * اللعبة ترسل board مع وصف الشاشة (attach({board: fn}) بـ js/agp-remote-control.js):
     *   kind      مفتاح رسم اللوحة الخاصة باللعبة (BOARDS تحت) — اختياري
     *   phaseName نص المرحلة، chip: لون الشريحة (attack | recover | live | over)
     *   timer     {left, total} بالملي ثانية، أو cd: رقم العد التنازلي
     *   teams     [{name, color:'blue'|'red'|'#hex', score, sub, players:[{n, img, badge, busy, note, out}]}]
     *   players   نفس شكل لاعبي الفريق — للألعاب الفردية (strip:false يخفي شريطهم فوق لو اللوحة فيها اللاعبين)
     *   events    [{k:'ok'|'fail'|'info', t, at}]
     *   cover     {icon, title, sub} — غطاء فوق اللوحة (شاشة الشرح، العد، الفائز)
     *   main      {cmd, label, icon:'play'|'stop'|'again', tone:'go'|'stop', disabled} — الزر الكبير الثابت تحت
     *   exit      اسم أمر الخروج (زر «خروج» فوق)
     *   data      بيانات الرسم الخاصة باللعبة (تقراها BOARDS[kind])
     * عنصر باللوحة يقدر يكون زر أمر: <button data-cmdx="اسم الأمر" data-arg="القيمة" [data-confirm="سؤال"]>
     * الإعدادات = أقسام الوصف نفسها (sections)، وتنفتح بنافذة «الإعدادات».
     */
    var IC = {
        set: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>',
        ppl: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>',
        ev: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="8" y1="6" x2="21" y2="6"/><line x1="8" y1="12" x2="21" y2="12"/><line x1="8" y1="18" x2="21" y2="18"/><circle cx="4" cy="6" r="1"/><circle cx="4" cy="12" r="1"/><circle cx="4" cy="18" r="1"/></svg>',
        exit: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" y1="12" x2="9" y2="12"/></svg>',
        play: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M7 4.5v15a1 1 0 0 0 1.5.86l12.5-7.5a1 1 0 0 0 0-1.72L8.5 3.64A1 1 0 0 0 7 4.5z"/></svg>',
        stop: '<svg viewBox="0 0 24 24" fill="currentColor"><rect x="6" y="6" width="12" height="12" rx="2"/></svg>',
        again: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12a9 9 0 1 1-3-6.7L21 8"/><path d="M21 3v5h-5"/></svg>',
        x: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M18 6 6 18M6 6l12 12"/></svg>'
    };
    function actIdx(s, cmd) { var a = s.actions || []; for (var i = 0; i < a.length; i++) if (a[i].cmd === cmd) return i; return -1; }
    function mmssMs(ms) { var x = Math.max(0, Math.ceil(ms / 1000)); return ('0' + Math.floor(x / 60)).slice(-2) + ':' + ('0' + x % 60).slice(-2); }
    function tcol(c) { return c === 'blue' ? '#38bdf8' : c === 'red' ? '#fb7185' : (c || '#a78bfa'); }
    function colorAttr(c) { return c === 'blue' || c === 'red' ? ' ' + c : '" style="--tc:' + esc(c || '#a78bfa'); }
    function memHtml(p, color) {
        var ini = esc(Array.from(String(p.n || '؟'))[0] || '؟');
        return '<span class="mv-mem' + (p.busy ? ' busy' : '') + (p.out ? ' out' : '') + (color === 'blue' || color === 'red' ? ' ' + color : '') + '" title="' + esc(p.n) + '">' +
            (p.img ? '<img alt="" src="' + esc(p.img) + '" referrerpolicy="no-referrer" onerror="this.remove()">' : '') + '<b>' + ini + '</b></span>';
    }
    function teamCard(t) {
        var max = 8, ps = (t.players || []).slice(0, max);
        return '<div class="mv-team' + colorAttr(t.color) + '"><div class="mv-team-top"><span class="mv-tname">' + esc(t.name) + '</span>' +
            (t.score != null ? '<b class="mv-score">' + esc(t.score) + '</b>' : '') + '</div>' + (t.sub ? '<small class="mv-sub">' + esc(t.sub) + '</small>' : '') +
            '<div class="mv-roster">' + ps.map(function (p) { return memHtml(p, t.color); }).join('') +
            ((t.players || []).length > max ? '<span class="mv-mem more"><b>+' + (t.players.length - max) + '</b></span>' : '') + '</div></div>';
    }
    /** رسم اللوحة الخاصة بكل لعبة (نسخة مصغّرة من شاشة الستريمر). */
    var BOARDS = {
        // حرب الفريقين: صاحب الدور، آخر بطاقة، والمربعات (الضغط يفتح المربع باسم صاحب الدور)
        'team-war': function (b) {
            var d = b.data || {}, h = '';
            if (d.turn) h += '<div class="mv-turn" style="--tc:' + esc(d.turn.color) + '"><span class="mv-mem"><b>' + esc(Array.from(d.turn.name)[0] || '؟') + '</b></span><span><small>الدور على · ' + esc(d.turn.team) + '</small><b>' + esc(d.turn.name) + '</b></span></div>';
            if (d.card) h += '<div class="mv-card' + (d.card.now ? ' now' : '') + '" style="--cc:' + esc(d.card.c) + '"><span class="mv-card-l">' + esc(d.card.label) + (d.card.val ? ' <b>' + esc(d.card.val) + '</b>' : '') + '</span><span class="mv-card-t">' + esc(d.card.text) + '</span><small>' + esc(d.card.cap) + '</small></div>';
            h += '<div class="mv-tiles" style="grid-template-columns:repeat(' + (d.cols || 10) + ',minmax(0,1fr))">' + (d.tiles || []).map(function (c, i) {
                var n = i + 1;
                if (!c) return '<span class="mv-tile done"></span>';
                return d.canPick ? '<button type="button" class="mv-tile" data-cmdx="مربع" data-arg="' + n + '">' + n + '</button>' : '<span class="mv-tile">' + n + '</span>';
            }).join('') + '</div>';
            return h;
        },
        // كود نيمز: 25 كلمة (لون المفتوحة بس)، التلميح، والضغط يختار الصندوق وقت دور الفريق
        'codenames': function (b) {
            var d = b.data || {}, h = '';
            if (d.hint) h += '<div class="mv-hint" style="--tc:' + esc(d.turnC) + '"><small>التلميح</small><b>' + esc(d.hint.w) + '</b><em>' + esc(d.hint.n) + '</em>' + (d.hint.old ? '<small>+ ' + esc(d.hint.old) + ' قديم</small>' : '') + '</div>';
            else if (d.wait) h += '<div class="mv-hint wait" style="--tc:' + esc(d.turnC) + '"><span>' + esc(d.wait) + '</span></div>';
            h += '<div class="mv-words">' + (d.tiles || []).map(function (x, i) {
                var cls = 'mv-word' + (x.t === 1 ? ' t1' : x.t === 2 ? ' t2' : x.t === 0 ? ' t0' : x.t === -1 ? ' tx' : '') + (x.auto ? ' auto' : '') + (x.pick ? ' picked' : '');
                var inner = '<i>' + (i + 1) + '</i><span>' + esc(x.w) + '</span>' + (x.pick ? '<em>' + x.pick + '</em>' : x.votes ? '<em class="v">' + x.votes + '</em>' : '');
                return d.canPick && x.t == null ? '<button type="button" class="' + cls + '" data-cmdx="اختيار" data-arg="' + (i + 1) + '">' + inner + '</button>' : '<span class="' + cls + '">' + inner + '</span>';
            }).join('') + '</div>';
            return h;
        },
        // إكس أو: اللاعبين بالجولة وعلامة كل واحد، ولوحة 3×3 (المربع الفاضي برقمه، وخط الفوز يضيء)
        'xo': function (b) {
            var d = b.data || {}, h = '', col = d.colors || ['#a78bfa', '#38bdf8'], line = d.line || [];
            if (d.vs) h += '<div class="mv-vs">' + [0, 1].map(function (i) {
                return '<span class="' + (d.turn === i ? 'on' : '') + '" style="--tc:' + esc(col[i]) + '"><b>' + esc(d.syms && d.syms[i] || '؟') + '</b>' + esc(d.vs[i] || '') + '</span>';
            }).join('<i>ضد</i>') + '</div>';
            h += '<div class="mv-xo">' + (d.board || []).map(function (v, k) {
                var on = line.indexOf(k) >= 0, sym = v == null ? '' : (d.syms && d.syms[v]) || (v ? 'O' : 'X');
                return '<span class="mv-xc' + (on ? ' win' : '') + (d.last === k ? ' last' : '') + '"' + (v != null ? ' style="--tc:' + esc(col[v]) + '"' : '') + '>' + (v == null ? '<small>' + (k + 1) + '</small>' : '<b>' + esc(sym) + '</b>') + '</span>';
            }).join('') + '</div>';
            return h;
        },
        // توصيل النقاط: النقاط بأرقامها، الخطوط بلون الفريق اللي رسمها، والمربعات المكتملة
        'dots': function (b) {
            var d = b.data || {}, R = d.rows || 0, C = d.cols || 0, G = 40, P = 18, W = C * G + P * 2, H = R * G + P * 2, out = [];
            var x = function (c) { return P + c * G; }, y = function (r) { return P + r * G; };
            for (var r = 0; r < R; r++) for (var c = 0; c < C; c++) { var bx = d.boxes[r * C + c]; if (bx) out.push('<rect x="' + (x(c) + 3) + '" y="' + (y(r) + 3) + '" width="' + (G - 6) + '" height="' + (G - 6) + '" rx="5" fill="' + esc(d.box[bx]) + '" opacity=".55"/>'); }
            for (r = 0; r <= R; r++) for (c = 0; c < C; c++) { var t = d.h[r * C + c]; out.push('<line x1="' + x(c) + '" y1="' + y(r) + '" x2="' + x(c + 1) + '" y2="' + y(r) + '" stroke="' + (t ? esc(d.col[t]) : 'rgba(255,255,255,.08)') + '" stroke-width="' + (t ? 4 : 2) + '" stroke-linecap="round"' + (t ? '' : ' stroke-dasharray="2 5"') + '/>'); }
            for (r = 0; r < R; r++) for (c = 0; c <= C; c++) { var t2 = d.v[r * (C + 1) + c]; out.push('<line x1="' + x(c) + '" y1="' + y(r) + '" x2="' + x(c) + '" y2="' + y(r + 1) + '" stroke="' + (t2 ? esc(d.col[t2]) : 'rgba(255,255,255,.08)') + '" stroke-width="' + (t2 ? 4 : 2) + '" stroke-linecap="round"' + (t2 ? '' : ' stroke-dasharray="2 5"') + '/>'); }
            for (r = 0; r <= R; r++) for (c = 0; c <= C; c++) {
                out.push('<circle cx="' + x(c) + '" cy="' + y(r) + '" r="4" fill="#e9e3ff"/>');
                if (d.nums) out.push('<text x="' + (x(c) + 6) + '" y="' + (y(r) - 5) + '" font-size="9" font-weight="700" fill="rgba(233,227,255,.65)">' + (r * (C + 1) + c + 1) + '</text>');
            }
            return '<svg class="mv-dots" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="لوحة النقاط">' + out.join('') + '</svg>';
        },
        // أسرع إجابة: مين يجاوب الحين، بطاقة السؤال (الجواب يطلع بنتيجة الجولة بس)، وترتيب الإجابات الصحيحة
        'fastest-answer': function (b) {
            var d = b.data || {}, h = '';
            if (d.vs) h += '<div class="mv-vs">' + d.vs.map(function (x) { return '<span style="--tc:' + esc(x.c) + '"><b>●</b>' + esc(x.n || '') + '</span>'; }).join('<i>ضد</i>') + '</div>';
            if (d.q) {
                var q = d.q;
                h += '<div class="mv-q"><small>' + esc(q.cat || '') + (q.sub ? ' · ' + esc(q.sub) : '') + '</small>' +
                    (q.img ? '<img alt="" src="' + esc(q.img) + '" referrerpolicy="no-referrer">' : '') +
                    (q.emoji ? '<span class="mv-q-emo">' + esc(q.emoji) + '</span>' : '') +
                    (q.prompt ? '<b dir="auto">' + esc(q.prompt) + '</b>' : '') +
                    (q.words ? '<b>' + q.words.map(esc).join(' · ') + '</b>' : '') +
                    (q.answer ? '<em>الجواب: ' + esc(q.answer) + '</em>' : '') + '</div>';
            }
            if (d.answers && d.answers.length) h += '<div class="mv-ans">' + d.answers.map(function (a) {
                return '<span style="--tc:' + esc(a.c) + '"><i>' + a.rank + '</i>' + esc(a.n) + (a.pts ? '<b>+' + a.pts + '</b>' : '') + '</span>';
            }).join('') + '</div>';
            return h || '<div class="mv-note" style="text-align:center">بانتظار السؤال</div>';
        },
        // تحدي المفردات: الكلمة الحالية (الحرف المتغيّر يضيء)، الإجابة اللي تنتظر القبول، وحروف كل فريق
        'vocab': function (b) {
            var d = b.data || {}, h = '';
            var word = function (w, pos, cls) { return '<div class="mv-vw ' + (cls || '') + '">' + Array.from(String(w || '')).map(function (ch, i) { return '<span' + (i === pos ? ' class="on"' : '') + '>' + esc(ch) + '</span>'; }).join('') + '</div>'; };
            if (d.turnName) h += '<div class="mv-turn" style="--tc:' + esc(d.turnC) + '"><span class="mv-mem"><b>' + esc(Array.from(d.turnName)[0] || '؟') + '</b></span><span><small>الدور على</small><b>' + esc(d.turnName) + '</b></span></div>';
            h += '<div class="mv-vlbl">الكلمة الحالية</div>' + word(d.word, d.changed);
            if (d.pending) h += '<div class="mv-vlbl">إجابة ' + esc(d.pending.by || '') + (d.pending.dup ? ' · ⚠️ مكررة' : '') + '</div>' + word(d.pending.word, d.pending.pos, 'pend' + (d.pending.dup ? ' dup' : ''));
            h += '<div class="mv-vteams">' + (d.letters || []).map(function (t) {
                return '<div style="--tc:' + esc(t.c) + '"><small>حروف ' + esc(t.name) + ' (' + t.l.length + ')</small><div>' + t.l.map(function (x) { return '<i>' + esc(x) + '</i>'; }).join('') + '</div></div>';
            }).join('') + '</div>';
            return h;
        },
        // شد الحبل: الحبل وعقدة النص (تتحرك لجهة الفريق اللي يسحب أقوى)، وكلمة التحدي لو فيه
        'tug-of-war': function (b) {
            var d = b.data || {}, c = d.colors || ['#38bdf8', '#fb7185'], x = Math.max(4, Math.min(96, 50 + (+d.pos || 0) / 2));
            return '<div class="mv-tow" style="--l:' + esc(c[0]) + ';--r:' + esc(c[1]) + '">' +
                '<div class="mv-tow-names"><span style="color:' + esc(c[0]) + '">← ' + esc(d.names && d.names[0] || '') + '</span><span style="color:' + esc(c[1]) + '">' + esc(d.names && d.names[1] || '') + ' →</span></div>' +
                '<div class="mv-tow-rope"><i class="mid"></i><b style="left:' + x + '%"></b></div>' +
                (d.ch ? '<div class="mv-hint"><small>أول من يكتب</small><b>' + esc(d.ch) + '</b></div>' : '') +
                '<small class="mv-tow-auto">الدخول التلقائي: ' + (d.autoJoin ? 'مفعّل' : 'مقفول') + '</small></div>';
        },
        // القنبلة: اللاعبين بأرقامهم، واللي معه القنبلة يضيء (المُقصى باهت)
        'bomb': function (b) {
            var d = b.data || {};
            return (d.hidden ? '<div class="mv-note" style="text-align:center;margin:0 0 8px">⏱ الوقت مخفي (نفس شاشة الستريمر)</div>' : '') +
                '<div class="mv-nums">' + (d.players || []).map(function (p) {
                    return '<span class="mv-numc' + (p.out ? ' out' : '') + (d.holder === p.id ? ' hot' : '') + '"><b>' + p.id + '</b><small>' + esc(p.n) + '</small>' + (d.holder === p.id ? '<i>💣</i>' : '') + '</span>';
                }).join('') + '</div>';
        },
        // الطمع: أصحاب الدور (نقاط الدور والمهلة وآخر رقم)، وترتيب الرصيد
        'greed': function (b) {
            var d = b.data || {};
            var h = (d.slots || []).map(function (s) {
                return '<div class="mv-gslot"><span class="mv-mem"><b>' + esc(Array.from(s.n)[0] || '؟') + '</b></span><span class="mv-grow"><b>' + esc(s.n) + '</b><small>رصيده ' + s.total + ' · الدور +' + s.turn + '</small></span>' +
                    (s.res ? '<em class="' + (s.res === 1 ? 'bad' : '') + '">' + s.res + '</em>' : '') + '<i>' + (s.busy ? '…' : s.left + ' ث') + '</i></div>';
            }).join('');
            h += '<div class="mv-vlbl">الترتيب · الهدف ' + esc(d.target) + '</div><div class="mv-rank">' + (d.top || []).map(function (p, i) {
                var w = Math.max(3, Math.min(100, p.t / Math.max(1, d.target) * 100));
                return '<div><span>' + (i + 1) + '. ' + esc(p.n) + '</span><i style="width:' + w + '%"></i><b>' + p.t + '</b></div>';
            }).join('') + '</div>';
            return h;
        },
        // الروليتات: اللاعبين الباقين بأرقامهم، اللي وقفت عليه العجلة يضيء، والمقصيين تحت
        'roulette': function (b) {
            var d = b.data || {};
            var card = function (p, cls) {
                var inner = '<b>' + esc(p.num) + '</b><small>' + esc(p.n) + '</small>' + (p.h != null ? '<small class="mv-hearts">' + '❤'.repeat(Math.max(0, p.h)) + '</small>' : '') + (cls.indexOf('hot') >= 0 ? '<i>🎯</i>' : '');
                // وقت الاختيار: الضغط على رقم = استهداف (بدل صاحب الدور)
                return d.pick && cls.indexOf('out') < 0 && p.id !== d.chooser
                    ? '<button type="button" class="mv-numc' + cls + '" data-cmdx="' + esc(d.pick) + '" data-arg="' + esc(p.num) + '" data-confirm="تستهدف ' + esc(p.n) + '؟">' + inner + '</button>'
                    : '<span class="mv-numc' + cls + '">' + inner + '</span>';
            };
            return (d.auto ? '<div class="mv-note" style="text-align:center;margin:0 0 8px">🔁 اللف التلقائي مفعّل</div>' : '') +
                (d.extra ? '<div class="mv-hint"><span>' + esc(d.extra) + '</span></div>' : '') +
                // روليت الفواكه: صناديق صاحب الدور (الضغط يفتح الصندوق، والمفتوح يبين محتواه)
                ((d.crates || []).length ? '<div class="mv-cards c4">' + d.crates.map(function (c) {
                    var inner = '<i>' + c.num + '</i>' + (c.icon ? '<em>' + esc(c.icon) + '</em>' : '') + '<span>' + esc(c.name || 'صندوق') + '</span>';
                    return c.can ? '<button type="button" class="mv-card2" data-cmdx="' + esc(d.crateCmd) + '" data-arg="' + c.num + '" data-confirm="تفتح الصندوق ' + c.num + ' لـ' + esc(d.landed || '') + '؟">' + inner + '</button>'
                        : '<span class="mv-card2' + (c.dim ? ' dim' : '') + (c.bad ? ' bad' : '') + '">' + inner + '</span>';
                }).join('') + '</div>' : '') +
                '<div class="mv-nums">' + (d.live || []).map(function (p) { return card(p, p.n === d.landed ? ' hot' : ''); }).join('') + '</div>' +
                ((d.out || []).length ? '<div class="mv-vlbl">المقصيين (' + d.out.length + ')</div><div class="mv-nums">' + d.out.map(function (p) { return card(p, ' out'); }).join('') + '</div>' : '');
        },
        // روليت مخفي: صاحب الدور، والبطاقات المقلوبة (اللاعبين مخفيين وراها) — الضغط يختار البطاقة
        'tribe-roulette': function (b) {
            var d = b.data || {}, h = '';
            if (d.chooser) h += '<div class="mv-hint"><span>' + (d.revive ? '💚 ' + esc(d.chooser) + ' يختار بطاقة يرجّع اللي وراها' : '🎯 ' + esc(d.chooser) + ' يختار ' + esc(d.deck || 'بطاقة') + ' يقصي اللي وراها') + '</span></div>';
            if ((d.cards || []).length) h += '<div class="mv-cards">' + d.cards.map(function (c) {
                return '<button type="button" class="mv-card2" data-cmdx="بطاقة" data-arg="' + c.num + '" data-confirm="تفتح البطاقة ' + c.num + '؟"><i>' + c.num + '</i>' + (c.icon ? '<em>' + esc(c.icon) + '</em>' : '') + '<span>' + esc(c.name) + '</span></button>';
            }).join('') + '</div>';
            else h += '<div class="mv-note" style="text-align:center">' + (d.landed ? 'وقفت على ' + esc(d.landed) : 'لف العجلة عشان يطلع صاحب الدور') + '</div>';
            return h;
        },
        // سفينة النجاة: صاحب الدور (أو المواجهة)، الحرف والنوع، والإجابة اللي تنتظر الحكم
        'survival-ship': function (b) {
            var d = b.data || {}, h = '';
            if (d.ev) h += '<div class="mv-note" style="text-align:center;margin:0 0 8px">' + esc(d.ev) + '</div>';
            if (d.cur || d.duel) h += '<div class="mv-turn" style="--tc:#38bdf8"><span class="mv-mem"><b>' + esc(Array.from(d.cur || (d.duel || [])[0] || '؟')[0]) + '</b></span><span><small>' + (d.duel ? '⚔️ مواجهة' : 'الدور على') + '</small><b>' + esc(d.duel ? d.duel.join(' ضد ') : d.cur) + '</b></span></div>';
            if (d.q) h += '<div class="mv-q"><small>' + esc(d.q.type) + '</small><b>حرف «' + esc(d.q.letter) + '»</b></div>';
            if (d.ans) h += '<div class="mv-vlbl">إجابة ' + esc(d.ans.n) + (d.ans.dup ? ' · ⚠️ مكررة' : '') + '</div><div class="mv-hint"><b>' + esc(d.ans.t) + '</b></div>';
            return h || '<div class="mv-note" style="text-align:center">بانتظار الدور</div>';
        },
        // محِك العقول: اللاعبين بالجولة وسؤال كل واحد ونقاطه، وكم باقي ما لعب
        'lamha': function (b) {
            var d = b.data || {};
            return (d.slots || []).map(function (x) {
                return '<div class="mv-gslot"><span class="mv-mem"><b>' + esc(Array.from(x.n)[0] || '؟') + '</b></span><span class="mv-grow"><b>' + esc(x.n) + '</b><small>' + (x.q ? esc(x.cat ? x.cat + ' · ' : '') + esc(x.q) : 'بانتظار السؤال') + '</small></span><i>' + esc(x.score) + '</i></div>';
            }).join('') + '<div class="mv-note" style="text-align:center">باقي ' + esc(d.left) + ' لاعب ما لعبوا بهالمرحلة</div>';
        },
        // خمّن العشرة: السؤال والصناديق العشرة (المقفولة بدون جواب — نفس شاشة الستريمر)
        'top-ten': function (b) {
            var d = b.data || {};
            return '<div class="mv-q" style="margin-bottom:8px"><b style="font-size:18px">' + esc(d.q || '') + '</b></div><div class="mv-tt">' + (d.boxes || []).map(function (x) {
                return '<div class="' + (x.answer ? (x.missed ? 'miss' : 'open') : '') + (x.rank <= 3 ? ' top' : '') + '"><i>' + x.rank + '</i><span>' + (x.answer ? esc(x.answer) : '🔒') + '</span>' + (x.by ? '<small>' + esc(x.by) + '</small>' : '') + '<b>' + x.pts + '</b></div>';
            }).join('') + '</div>';
        },
        // شخبليطة: الرسمة نفسها (صورة مصغّرة من شاشة الستريمر)، والكلمة، وخانة الكلمة السرية
        'draw': function (b) {
            var d = b.data || {}, h = '';
            if (d.ask) h += '<div class="mv-q"><small>اكتب الكلمة السرية — الجولة تبدأ والستريمر يرسم</small><div class="mv-ask"><input type="text" data-txt="__askword" maxlength="30" placeholder="مثال: قطة" enterkeyhint="go">' +
                '<button type="button" class="btn" data-askword data-save="__askword">ابدأ</button></div></div>'; // data-txt: الكتابة تبقى مع تحديث الشاشة
            if (d.img) h += '<img class="mv-draw" alt="الرسمة" src="' + esc(d.img) + '">';
            if (d.word && d.phase !== 'word') h += '<div class="mv-note" style="text-align:center">الكلمة: <b>' + esc(d.word) + '</b>' + (d.phase === 'reveal' ? (d.winner ? ' · خمّنها ' + esc(d.winner) : ' · ما أحد عرفها') : '') + '</div>';
            return h;
        },
        // سلسلة الكلمات: الحرف المطلوب، والفئة، وآخر كلمات بالسلسلة
        'word-chain': function (b) {
            var d = b.data || {};
            return (d.letter ? '<div class="mv-hint"><small>' + esc(d.cat) + ' · الكلمة الجاية تبدأ بـ</small><b>«' + esc(d.letter) + '»</b></div>' : '') +
                (d.hint ? '<div class="mv-note" style="text-align:center;margin:0 0 8px">💡 ' + esc(d.hint) + '</div>' : '') +
                '<div class="mv-chain">' + (d.chain || []).map(function (c) { return '<span><b>' + esc(c.w) + '</b>' + (c.by ? '<small>' + esc(c.by) + '</small>' : '<small>البداية</small>') + '</span>'; }).join('<i>←</i>') + '</div>';
        },
        // اسم وحيوان: الحرف والفئات، ووقت المراجعة: إجابات كل لاعب (الضغط على الخانة يقبلها أو يرفضها)
        'word-categories': function (b) {
            var d = b.data || {}, h = '';
            if (d.letter) h += '<div class="mv-hint"><small>الحرف</small><b>«' + esc(d.letter) + '»</b><small>' + (d.cats || []).map(esc).join(' · ') + '</small></div>';
            if ((d.review || []).length) h += d.review.map(function (r) {
                return '<div class="mv-rev"><div class="mv-rev-h"><b>' + esc(r.n) + '</b><span>' + r.total + ' نقطة</span></div><div class="mv-rev-c">' + r.cells.map(function (c, k) {
                    var lbl = esc((d.cats || [])[k] || '');
                    return c.has ? '<button type="button" class="' + (c.on ? 'on' : '') + (c.dup ? ' dup' : '') + '" data-cmdx="خانة" data-arg="' + esc(r.n) + '|' + k + '"><small>' + lbl + '</small>' + esc(c.w) + '</button>'
                        : '<span><small>' + lbl + '</small>—</span>';
                }).join('') + '</div></div>';
            }).join('');
            else if (d.letter) h += '<div class="mv-note" style="text-align:center">أرسلوا ' + esc(d.sent) + ' لاعب</div>';
            return h;
        },
        // الكراسي الموسيقية: الكراسي بأرقامها ومين جلس عليها (اللاعبين بالشريط فوق: 🪑 جلس، الأحمر بدون كرسي)
        // نزالات (الحلبة، المبارزة…): كل نزال بسطر — اللاعبين بصحّتهم، والفائز يضيء؛ تحته الدور
        'duels': function (b) {
            var d = b.data || {}, h = '';
            var side = function (x, win) {
                if (!x) return '<span class="mv-dside empty">بانتظار خصم</span>';
                var hp = x.hp == null ? null : Math.max(0, Math.min(100, x.hp));
                return '<span class="mv-dside' + (win ? ' win' : '') + (x.out ? ' out' : '') + '" style="--tc:' + esc(x.c || '#a78bfa') + '"><b>' + esc(x.n) + '</b>' +
                    (hp != null ? '<i class="mv-hp"><i style="width:' + hp + '%"></i></i>' : '') + (x.sub ? '<small>' + esc(x.sub) + '</small>' : '') + '</span>';
            };
            h += (d.duels || []).map(function (m) {
                var sides = m.sides || [m.a, m.b];   // مواجهة ثلاثية: sides فيها ثلاثة
                return '<div class="mv-duel' + (m.done ? ' done' : '') + (sides.length > 2 ? ' tri' : '') + '">' + sides.map(function (x, i) { return side(x, m.w === i); }).join('<em>' + esc(m.mid || 'ضد') + '</em>') + '</div>';
            }).join('');
            if (!(d.duels || []).length && d.note) h += '<div class="mv-hint"><span>' + esc(d.note) + '</span></div>';
            if (d.queue && d.queue.length) h += '<div class="mv-note" style="margin-top:10px">بالدور (' + d.queue.length + '): ' + d.queue.slice(0, 12).map(esc).join('، ') + (d.queue.length > 12 ? '…' : '') + '</div>';
            return h;
        },
        // ترتيب (السباقات): كل لاعب بمركزه وتقدّمه؛ d.cmd = الضغط على لاعب ينفّذ أمر (مثل «تابع» للكاميرا)
        'rank': function (b) {
            var d = b.data || {};
            var rows = (d.rows || []).map(function (r) {
                var inner = '<i class="mv-rpos">' + esc(r.pos) + '</i><span class="mv-rn"><b>' + esc(r.n) + '</b>' + (r.sub ? '<small>' + esc(r.sub) + '</small>' : '') +
                    (r.pct != null ? '<i class="mv-hp"><i style="width:' + Math.max(0, Math.min(100, r.pct)) + '%"></i></i>' : '') + '</span>' + (r.tag ? '<em>' + esc(r.tag) + '</em>' : '');
                var cls = 'mv-rrow' + (r.on ? ' on' : '') + (r.done ? ' done' : '') + (r.out ? ' out' : '');
                var st = ' style="--tc:' + esc(r.c || '#a78bfa') + '"';
                return d.cmd && r.arg != null ? '<button type="button" class="' + cls + '"' + st + ' data-cmdx="' + esc(d.cmd) + '" data-arg="' + esc(r.arg) + '">' + inner + '</button>' : '<div class="' + cls + '"' + st + '>' + inner + '</div>';
            }).join('');
            return (d.note ? '<div class="mv-note" style="text-align:center;margin:0 0 8px">' + esc(d.note) + '</div>' : '') + '<div class="mv-ranks">' + (rows || '<div class="mv-note">ما فيه لاعبين</div>') + '</div>';
        },
        // أرقام يختارها اللاعبين (الهرم…): كل رقم واسم اللي حجزه
        'picks': function (b) {
            var d = b.data || {};
            return (d.note ? '<div class="mv-note" style="text-align:center;margin:0 0 8px">' + esc(d.note) + '</div>' : '') +
                '<div class="mv-nums">' + (d.cells || []).map(function (c) {
                    return '<span class="mv-numc' + (c.n ? ' hot' : '') + (c.bad ? ' bad' : '') + '"><b>' + esc(c.num) + '</b><small>' + esc(c.n || 'فاضي') + '</small></span>';
                }).join('') + '</div>';
        },
        // لوحة فئات ونقاط (حصيلة): عمود لكل فئة، والخانة المفتوحة بلون الفريق اللي أخذها؛ الضغط يفتح السؤال
        'jeopardy': function (b) {
            var d = b.data || {}, cols = d.cols || [];
            if (d.q) {
                var q = d.q;
                return '<div class="mv-q"><small>' + esc(q.cat) + ' · ' + esc(q.p) + ' نقطة</small>' + (q.img ? '<img alt="" src="' + esc(q.img) + '" referrerpolicy="no-referrer">' : '') +
                    (q.text ? '<b dir="auto">' + esc(q.text) + '</b>' : '') + (q.answer ? '<em>الجواب: ' + esc(q.answer) + '</em>' : '') + '</div>' +
                    (q.who ? '<div class="mv-hint" style="--tc:' + esc(q.whoC || '#a78bfa') + '"><span>' + esc(q.who) + '</span></div>' : '');
            }
            return '<div class="mv-jp" style="grid-template-columns:repeat(' + Math.max(1, cols.length) + ',minmax(0,1fr))">' + cols.map(function (c, ci) {
                return '<div class="mv-jcol"><span class="mv-jh">' + esc(c.t) + '</span>' + c.tiles.map(function (t, ri) {
                    var cls = 'mv-jt' + (t.by === 0 ? ' w0' : t.by === 1 ? ' w1' : t.used ? ' used' : '');
                    return !t.used && d.canPick ? '<button type="button" class="' + cls + '" data-cmdx="' + esc(d.cmd) + '" data-arg="' + (ci + 1) + ' ' + (ri + 1) + '">' + t.p + '</button>' : '<span class="' + cls + '">' + (t.used ? '' : t.p) + '</span>';
                }).join('') + '</div>';
            }).join('') + '</div>' + (d.note ? '<div class="mv-note" style="text-align:center">' + esc(d.note) + '</div>' : '');
        },
        // سؤال باختيارات (الهاوية…): السؤال، وكل خيار بعدد اللي اختاروه، والصح يضيء بعد الكشف
        'quiz': function (b) {
            var d = b.data || {}, q = d.q;
            if (!q) return d.note ? '<div class="mv-hint"><span>' + esc(d.note) + '</span></div>' : '';
            return '<div class="mv-q"><small>' + esc(q.cat || '') + '</small><b dir="auto">' + esc(q.text) + '</b></div><div class="mv-opts">' + (q.opts || []).map(function (o, i) {
                return '<span class="mv-opt' + (o.ok ? ' ok' : o.bad ? ' bad' : '') + '"><i>' + esc(o.key || (i + 1)) + '</i><b>' + esc(o.t) + '</b>' + (o.n != null ? '<em>' + o.n + '</em>' : '') + '</span>';
            }).join('') + '</div>' + (d.note ? '<div class="mv-note" style="text-align:center">' + esc(d.note) + '</div>' : '');
        },
        'chairs': function (b) {
            var d = b.data || {};
            return '<div class="mv-note" style="text-align:center;margin:0 0 8px">🪑 ' + (d.chairs || []).length + ' كرسي · ' + d.alive + ' لاعب' + (d.out ? ' · خرج ' + d.out : '') + '</div>' +
                (d.phase === 'playing' ? '<div class="mv-hint"><span>🎵 اللاعبين يدورون — أوقف الموسيقى عشان تظهر أرقام الكراسي</span></div>' : '') +
                (d.phase === 'claiming' ? '<div class="mv-hint"><span>اللاعبين يكتبون رقم الكرسي بالشات — أول رقم صحيح ياخذ الكرسي</span></div>' : '') +
                '<div class="mv-nums">' + (d.chairs || []).map(function (c) {
                    return '<span class="mv-numc' + (c.n ? ' hot' : '') + '"><b>' + (d.phase === 'playing' ? '🪑' : c.num) + '</b><small>' + esc(c.n || 'فاضي') + '</small></span>';
                }).join('') + '</div>';
        },
        // السلم والثعبان: لوحة 10×10 (1 تحت يمين — نفس اتجاه شاشة الستريمر)، السلالم والثعابين، وكرات اللاعبين
        'snakes': function (b) {
            var d = b.data || {}, at = {}, rows = '';
            (d.tokens || []).forEach(function (t) { (at[t.pos] = at[t.pos] || []).push(t); });
            for (var r = 9; r >= 0; r--) {
                var cells = '';
                for (var c = 0; c < 10; c++) {
                    var n = r * 10 + (r % 2 ? c : 9 - c) + 1, L = d.ladders && d.ladders[n], Sn = d.snakes && d.snakes[n];
                    cells += '<span class="' + (L ? 'lad' : Sn ? 'snk' : '') + (n === 100 ? ' cup' : '') + '"><small>' + (n === 100 ? '🏆' : n) + '</small>' +
                        (L ? '<em>🪜' + L + '</em>' : Sn ? '<em>🐍' + Sn + '</em>' : '') +
                        (at[n] ? '<i>' + at[n].slice(0, 4).map(function (t) {
                            return '<b class="' + (t.cur ? 'cur' : '') + '" style="background:hsl(' + (+t.hue || 0) + ',75%,55%)" title="' + esc(t.n) + '">' + esc(Array.from(t.n)[0] || '؟') + '</b>';
                        }).join('') + '</i>' : '') + '</span>';
                }
                rows += cells;
            }
            return '<div class="mv-hint"><span>🎲 ' + esc(d.dice) + (d.rolling ? ' · يرمي…' : '') + (d.status ? ' — ' + esc(d.status) : '') + '</span></div>' +
                '<div class="mv-sl">' + rows + '</div>';
        },
        // تحدي الذاكرة: المربعات بأرقامها (الإيموجي يبان وقت الحفظ والنتيجة بس — نفس شاشة الستريمر)، والجواب الصحيح يضيء
        'memory': function (b) {
            var d = b.data || {};
            return (d.head ? '<div class="mv-hint"><span>' + esc(d.head) + '</span></div>' : '') +
                ((d.cells || []).length ? '<div class="mv-mem-grid" style="grid-template-columns:repeat(' + Math.max(1, Math.min(8, d.cols || 3)) + ',1fr)">' + d.cells.map(function (c) {
                    var cnt = d.counts && d.counts[c.n];
                    return '<span class="' + (d.target === c.n ? 'ok' : '') + '"><small>' + c.n + '</small>' + (c.e ? '<em>' + esc(c.e) + '</em>' : '<b>' + c.n + '</b>') + (cnt ? '<i>' + cnt + '</i>' : '') + '</span>';
                }).join('') + '</div>' : '');
        },
        // خلية الحروف: الرقعة 5×5 بنمط الطوب (الصفوف 2 و4 مزاحة نص خلية)، الخلايا الحرة تنضغط تفتح سؤالها
        'letters': function (b) {
            var d = b.data || {}, cells = d.cells || [], rows = '';
            for (var r = 0; r < 5; r++) {
                var row = '';
                for (var c = 0; c < 5; c++) {
                    var i = r * 5 + c, x = cells[i]; if (!x) continue;
                    var st = x.s ? ' style="background:' + esc(x.s === 1 ? d.c1 : d.c2) + '"' : '', cls = 'mv-hex' + (x.s ? ' own' : '') + (d.active === i ? ' act' : '');
                    row += !x.s && d.pick ? '<button type="button" class="' + cls + '" data-cmdx="' + esc(d.pick) + '" data-arg="' + (i + 1) + '" data-confirm="تفتح سؤال حرف ' + esc(x.l) + '؟">' + esc(x.l) + '</button>'
                        : '<span class="' + cls + '"' + st + '>' + esc(x.l) + '</span>';
                }
                rows += '<div class="mv-hexrow' + (r % 2 ? ' off' : '') + '">' + row + '</div>';
            }
            return (d.hint ? '<div class="mv-hint"><span>' + esc(d.hint) + '</span></div>' : '') + '<div class="mv-hexes">' + rows + '</div>';
        },
        // تحدي الصور: نفس صورة التحدي اللي عند الستريمر (الجواب يطلع بالنتيجة بس)
        'photo': function (b) {
            var d = b.data || {};
            return (d.hint ? '<div class="mv-hint"><span>' + esc(d.hint) + '</span></div>' : '') +
                (d.img ? '<div class="mv-photo"><img alt="" src="' + esc(d.img) + '" onerror="this.parentNode.classList.add(\'err\');this.remove()"></div>'
                    : d.empty ? '<div class="mv-note" style="text-align:center">⚠️ ما فيه صور ببنك التحدي</div>' : '<div class="mv-photo blank"><span>🖼️ الصورة تطلع هنا</span></div>');
        },
        'box-war': function (b) {
            var boxes = (b.data && b.data.boxes) || [];
            return '<div class="mv-boxes">' + boxes.map(function (x) {
                var c = 'mv-box o-' + x.owner + (x.open ? ' open by-' + x.open.team : '') + (x.cool ? ' cool' : '') + (x.target && !x.open ? ' target' : '');
                var inner = x.open
                    ? '<span class="mv-who">' + esc(x.open.by) + '</span>' + (x.open.left != null ? '<span class="mv-qt">⏱ ' + x.open.left + '</span>' : '')
                    : '<span class="mv-num">' + esc(x.num) + '</span>' + (x.cool ? '<span class="mv-lock">🔒</span>' : '');
                return '<div class="' + c + '">' + inner + '</div>';
            }).join('') + '</div>';
        }
    };
    function playerRows(list, color) {
        return list.length ? list.map(function (pl) {
            return '<div class="row"><span class="lbl"><span>' + esc(pl.n) + '</span>' + (pl.note ? '<small>' + esc(pl.note) + '</small>' : '') + '</span>' +
                (pl.badge != null && pl.badge !== '' ? '<span class="mv-badge">' + esc(pl.badge) + '</span>' : '') + memHtml(pl, color) + '</div>';
        }).join('') : '<div class="row"><span class="lbl"><small>ما فيه لاعبين</small></span></div>';
    }
    function matchPanel(s, b) {
        var p = S.panel, title = '', body = '';
        if (p === 'set' && (s.sections || []).length) {
            title = 'الإعدادات';
            body = '<p class="mv-note">نفس إعدادات شاشة الستريمر. التغيير يوصل اللعبة على طول.</p>' + s.sections.map(function (sec) {
                return '<div class="h">' + esc(sec.title) + '</div><div class="card">' + sec.items.map(settingRow).join('') + '</div>';
            }).join('');
        } else if (p === 'ppl' && (b.teams || b.players)) {
            title = 'اللاعبين';
            body = b.teams ? b.teams.map(function (t) {
                return '<div class="h"><span class="mv-dot' + colorAttr(t.color) + '"></span><span class="mv-grow">' + esc(t.name) + '</span><small>' + (t.players || []).length + ' لاعب' + (t.score != null ? ' · ' + esc(t.score) : '') + '</small></div>' +
                    '<div class="card">' + playerRows(t.players || [], t.color) + '</div>';
            }).join('') : '<div class="h"><span>كل اللاعبين</span><small>' + b.players.length + ' لاعب</small></div><div class="card">' + playerRows(b.players, '') + '</div>';
        } else if (p === 'ev' && b.events) {
            title = 'الأحداث';
            body = b.events.length ? '<div class="card">' + b.events.map(function (e) {
                return '<div class="row mv-ev ' + esc(e.k || 'info') + '"><span class="lbl"><span>' + esc(e.t) + '</span></span><small class="mv-evt">' + esc(e.at || '') + '</small></div>';
            }).join('') + '</div>' : '<p class="mv-note">ما صار شي للحين. الأحداث تطلع هنا أول ما تبدأ المباراة.</p>';
        } else { S.panel = null; return ''; }
        return '<div class="mv-panel" role="dialog" aria-label="' + esc(title) + '"><div class="mv-panel-head"><b>' + esc(title) + '</b>' +
            '<button type="button" class="mv-x" data-panel="" aria-label="إغلاق">' + IC.x + '</button></div><div class="mv-panel-body">' + body + '</div></div>';
    }
    function matchView(s) {
        var b = s.board, btns = [], g = gameById(s.game);
        if (b.exit && actIdx(s, b.exit) >= 0) btns.push('<button type="button" class="mv-btn exit" data-act="' + actIdx(s, b.exit) + '">' + IC.exit + '<span>خروج</span></button>');
        if (b.events) btns.push('<button type="button" class="mv-btn" data-panel="ev">' + IC.ev + '<span>الأحداث</span></button>');
        if (b.teams || b.players) btns.push('<button type="button" class="mv-btn" data-panel="ppl">' + IC.ppl + '<span>اللاعبين</span></button>');
        if ((s.sections || []).length) btns.push('<button type="button" class="mv-btn set" data-panel="set">' + IC.set + '<span>الإعدادات</span></button>');
        var t = b.timer, pct = t && t.total ? Math.max(0, Math.min(100, t.left / t.total * 100)) : 100;
        var html = '<div class="mv" style="--h:' + hueOf(s.game) + '">' +
            '<div class="mv-title"><span class="tile">' + esc(g ? g.icon : '🎮') + '</span><b>' + esc(s.gameName || (g && g.name) || '') + '</b></div>' +
            (btns.length ? '<div class="mv-bar" style="grid-template-columns:repeat(' + btns.length + ',1fr)">' + btns.join('') + '</div>' : '') +
            '<div class="mv-clock">' + (b.phaseName ? '<span class="mv-chip ' + esc(b.chip || '') + '">' + esc(b.phaseName) + '</span>' : '') +
                (t || b.cd ? '<b class="mv-time' + (t && t.left < 15000 ? ' warn' : '') + '">' + (t ? mmssMs(t.left) : esc(b.cd)) + '</b>' : '') + // بدون مؤقت: ما نعرض «--:--»
                (t ? '<span class="mv-tbar"><i style="width:' + pct + '%"></i></span>' : '') + '</div>';
        if (b.teams && b.teams.length) {
            html += '<div class="mv-hud" style="grid-template-columns:repeat(' + Math.min(b.teams.length, 2) + ',1fr)">' + b.teams.map(teamCard).join('') + '</div>';
            if (b.teams.length === 2 && b.teams[0].score != null && b.teams[1].score != null) {
                var a0 = +b.teams[0].score || 0, a1 = +b.teams[1].score || 0, tot = Math.max(1, a0 + a1);
                html += '<div class="mv-tug"><i style="width:' + (a0 / tot * 100) + '%;background:' + esc(tcol(b.teams[0].color)) + '"></i><i style="width:' + (a1 / tot * 100) + '%;background:' + esc(tcol(b.teams[1].color)) + '"></i></div>';
            }
        } else if (b.players && b.players.length && b.strip !== false) { // strip:false = اللوحة نفسها فيها اللاعبين
            html += '<div class="mv-strip">' + b.players.slice(0, 24).map(function (p) { return '<span class="mv-pl">' + memHtml(p, '') + '<small>' + esc(p.n) + '</small>' + (p.badge != null && p.badge !== '' ? '<em>' + esc(p.badge) + '</em>' : '') + '</span>'; }).join('') + '</div>';
        }
        var area = BOARDS[b.kind] ? BOARDS[b.kind](b) : '';
        var cover = b.cover ? '<div class="mv-cover' + (b.cover.big ? ' big' : '') + '">' + (b.cover.icon ? '<span class="mv-cicon">' + esc(b.cover.icon) + '</span>' : '') +
            '<b>' + esc(b.cover.title || '') + '</b>' + (b.cover.sub ? '<span>' + esc(b.cover.sub) + '</span>' : '') + '</div>' : '';
        if (area || cover) html += '<div class="mv-area' + (area ? '' : ' solo') + '">' + area + cover + '</div>';
        if (s.status && !area) html += '<div class="status mv-status">' + esc(s.status) + '</div>'; // اللوحة نفسها فيها الوقت والنتيجة
        // باقي أزرار اللعبة (غير الزر الرئيسي والخروج)
        var rest = (s.actions || []).map(function (a, i) { return { a: a, i: i }; }).filter(function (x) { return !(b.main && x.a.cmd === b.main.cmd) && x.a.cmd !== b.exit && !x.a.screen; });
        if (rest.length) html += '<div class="h">إجراءات</div><div class="grid">' + gridBtns(rest.map(function (x) { var a = Object.assign({}, x.a); if (a.tone === 'primary') a.tone = ''; return { a: a, i: x.i }; })) + '</div>';
        html += '</div>';
        if (b.main && actIdx(s, b.main.cmd) >= 0) {
            var m = b.main;
            html += '<div class="mv-dock"><button type="button" class="mv-main ' + (m.tone === 'stop' ? 'stop' : 'go') + '" data-act="' + actIdx(s, m.cmd) + '"' + (m.disabled ? ' disabled' : '') + '>' +
                (IC[m.icon] || '') + esc(m.label || (s.actions[actIdx(s, m.cmd)] || {}).label || '') + '</button></div>';
        }
        return html + matchPanel(s, b);
    }

    function gameView() {
        var s = S.state;
        if (s.board) return matchView(s);
        var g = gameById(s.game);
        var html = '<div class="hero fade" style="--h:' + hueOf(s.game) + '"><div class="hero-head"><span class="tile">' + esc(g ? g.icon : '🎮') + '</span>' +
            '<span class="hero-t"><b>' + esc(s.gameName || (g && g.name) || '') + '</b>' + (s.page ? '<span class="chip">' + esc(s.page) + '</span>' : '') + '</span></div>' +
            (s.status ? '<div class="status">' + esc(s.status) + '</div>' : '') + '</div>';
        var acts = (s.actions || []).map(function (a, i) { return { a: a, i: i }; });
        var main = acts.filter(function (x) { return !x.a.screen; });
        var scr = acts.filter(function (x) { return x.a.screen; });
        // الأساسي أول، بعده العادي، والخطر آخر
        var rank = function (x) { return x.a.tone === 'primary' ? 0 : x.a.tone === 'danger' ? 2 : 1; };
        main.sort(function (x, y) { return rank(x) - rank(y) || x.i - y.i; });
        if (main.length) html += '<div class="h">الإجراءات</div><div class="grid">' + gridBtns(main) + '</div>';
        (s.sections || []).forEach(function (sec) {
            if (!sec.items || !sec.items.length) return;
            html += '<div class="h">' + esc(sec.title) + '</div><div class="card">' + sec.items.map(settingRow).join('') + '</div>';
        });
        if (scr.length) {
            // أزرار نفس الإعداد («وقت الإجابة: 15 ث»، «وقت الإجابة: 30 ث») → صف واحد بكبسولات
            var groups = {}, order = [], singles = [];
            scr.forEach(function (x) {
                var m = /^(.{2,40}?): (.+)$/.exec(x.a.label);
                if (m) { if (!groups[m[1]]) { groups[m[1]] = []; order.push(m[1]); } groups[m[1]].push({ x: x, opt: m[2] }); }
                else singles.push(x);
            });
            var rows = '';
            order.forEach(function (k) {
                if (groups[k].length < 2) { singles.push(groups[k][0].x); return; }
                rows += '<div class="row"><span class="lbl"><span>' + esc(k) + '</span></span><span class="seg">' + groups[k].map(function (g) {
                    return '<button type="button" class="opt' + (g.x.a.on ? ' on' : '') + '" data-act="' + g.x.i + '">' + esc(g.opt) + '</button>';
                }).join('') + '</span></div>';
            });
            singles.sort(function (x, y) { return rank(x) - rank(y) || x.i - y.i; });
            html += '<div class="h"><span>أزرار الشاشة</span><small>نفس أزرار شاشة الستريمر</small></div>';
            if (rows) html += '<div class="card" style="margin-bottom:11px">' + rows + '</div>';
            if (singles.length) html += '<div class="grid">' + gridBtns(singles.map(function (x) { var a = Object.assign({}, x.a); if (a.tone === 'primary') a.tone = ''; return { a: a, i: x.i }; })) + '</div>';
        }
        if (s.help && s.help.length) {
            html += '<details class="cmds"><summary>⌨️ أوامر الشات لهذي الشاشة (' + s.help.length + ')</summary>' + s.help.map(function (l) {
                return '<div class="cmd"><b><bdi dir="rtl">' + esc(l[0]) + '</bdi></b><span>' + esc(l[1]) + '</span></div>';
            }).join('') + '</details>';
        }
        return html;
    }

    function render() {
        if (S.fatal) {
            app.innerHTML = (S.streamer ? header() : '') + '<div class="center fade"><div class="big">' + (S.fatal.icon || '🔒') + '</div><h2>' + esc(S.fatal.title) + '</h2><p>' + esc(S.fatal.text) + '</p>' + S.fatal.html + '</div>';
            return;
        }
        if (!S.streamerId) return;

        // نحافظ على الكتابة بخانة نص مفتوحة
        var ae = document.activeElement, keep = null;
        if (ae && ae.getAttribute && ae.getAttribute('data-txt')) keep = { id: ae.getAttribute('data-txt'), val: ae.value, a: ae.selectionStart, b: ae.selectionEnd };
        var y = window.scrollY;

        var s = S.state;
        var body = '';
        if (S.connected && !S.online) {
            body += '<div class="banner">شاشة اللعبة عند الستريمر مقفلة الحين. أول ما يفتح مكتبة الألعاب أو لعبة بالموقع تقدر تتحكم، والأمر اللي ترسله ينتظر لحظات بس.</div>';
        }
        var view = s && s.game && S.view !== 'games' ? 'game' : 'games';
        if (view === 'game') body += gameView();
        else body += '<div class="h"><span>اختر لعبة</span><small>تنفتح إعداداتها عند الستريمر</small></div>' + gamesGrid();
        var animate = S._lastView !== view;
        S._lastView = view;
        // نافذة مفتوحة (إعدادات/لاعبين/أحداث): نحافظ على مكان التمرير، وما نعيد حركة الفتح مع كل تحديث
        var pb = app.querySelector('.mv-panel-body'), pst = pb ? pb.scrollTop : 0;
        if (!(s && s.board) || view !== 'game') S.panel = null;
        app.innerHTML = header() + '<div class="wrap">' + body + '</div>' + tabbar(view);
        var pb2 = app.querySelector('.mv-panel-body'); if (pb2) pb2.scrollTop = pst;
        var pn = app.querySelector('.mv-panel'); if (pn && S._lp === S.panel) pn.style.animation = 'none'; S._lp = S.panel;
        document.body.classList.toggle('mv-on', !!app.querySelector('.mv-dock'));
        if (!animate) {
            Array.prototype.forEach.call(app.querySelectorAll('.fade'), function (e) { e.classList.remove('fade'); });
            window.scrollTo(0, y);
        }

        if (keep) {
            var inp = app.querySelector('[data-txt="' + cssEsc(keep.id) + '"]');
            if (inp) { inp.value = keep.val; inp.focus(); try { inp.setSelectionRange(keep.a, keep.b); } catch (e) {} }
        }
    }
    function cssEsc(v) { return window.CSS && CSS.escape ? CSS.escape(v) : String(v).replace(/["\\]/g, '\\$&'); }

    // ---------- النافذة السفلية ----------

    var sheetEl = null;
    function closeSheet() { if (sheetEl && sheetEl.parentNode) sheetEl.parentNode.removeChild(sheetEl); sheetEl = null; }
    function openSheet(html, wire) {
        closeSheet();
        sheetEl = document.createElement('div');
        sheetEl.className = 'sheet-bg';
        sheetEl.innerHTML = '<div class="sheet" role="dialog"><div class="grab"></div>' + html + '</div>';
        sheetEl.addEventListener('click', function (e) { if (e.target === sheetEl) closeSheet(); });
        document.body.appendChild(sheetEl);
        wire(sheetEl);
    }
    function confirmThen(text, fn) {
        openSheet('<h3>' + esc(text) + '</h3><p>تأكد قبل التنفيذ — يتنفذ على شاشة الستريمر مباشرة.</p><div class="row2"><button type="button" class="btn red" style="flex:1" data-yes>نعم، نفّذ</button>' +
            '<button type="button" class="btn ghost" style="flex:1" data-no>إلغاء</button></div>', function (el) {
            el.querySelector('[data-yes]').onclick = function () { closeSheet(); fn(); };
            el.querySelector('[data-no]').onclick = closeSheet;
        });
    }
    /** زر إجراء: زر شاشة يُضغط مباشرة؛ أمر يحتاج قيمة → قائمة اختيار أو خانة كتابة. */
    function runAction(a) {
        if (a.screen) {
            var press = function () { sendCmd('__press', a.key); };
            if (a.confirm) confirmThen(a.confirm, press); else press();
            return;
        }
        var needs = a.args && a.args.charAt(0) === '<';
        var go = function (arg) {
            var f = function () { sendCmd(a.cmd, arg); };
            if (a.confirm) confirmThen(a.confirm, f); else f();
        };
        if (!needs && !(a.pick && a.pick.length)) { go(''); return; }
        var list = a.pick || [];
        openSheet('<h3>' + esc(a.label) + '</h3><p>' + esc(a.desc || (list.length ? 'اختر من القائمة أو اكتب' : 'اكتب القيمة')) + '</p>' +
            (list.length ? '<div class="list">' + list.map(function (x, i) { return '<button type="button" data-i="' + i + '">' + esc(x) + '</button>'; }).join('') + '</div>' : '') +
            '<div class="row2"><input class="field" type="text" placeholder="' + esc(a.args.replace(/[<>\[\]]/g, '')) + '" maxlength="60" enterkeyhint="send"><button type="button" class="btn" data-ok>تنفيذ</button></div>' +
            (!needs ? '<button type="button" class="btn ghost" style="width:100%" data-plain>تنفيذ بدون اختيار</button>' : ''),
        function (el) {
            Array.prototype.forEach.call(el.querySelectorAll('[data-i]'), function (b) {
                b.onclick = function () { closeSheet(); go(list[+b.getAttribute('data-i')]); };
            });
            var inp = el.querySelector('input');
            var ok = function () { var v = inp.value.trim(); if (!v && needs) { inp.focus(); return; } closeSheet(); go(v); };
            el.querySelector('[data-ok]').onclick = ok;
            inp.onkeydown = function (e) { if (e.key === 'Enter') ok(); };
            var plain = el.querySelector('[data-plain]');
            if (plain) plain.onclick = function () { closeSheet(); go(''); };
        });
    }

    function findItem(id) {
        var s = S.state; if (!s) return null;
        for (var i = 0; i < (s.sections || []).length; i++) {
            var it = (s.sections[i].items || []).filter(function (x) { return itemId(x) === id; })[0];
            if (it) return it;
        }
        return null;
    }
    /** يرسل قيمة إعداد: إعداد مربوط باسمه، أو خانة شاشة بمفتاحها. */
    function sendSetting(it, val) {
        return sendCmd(it.cmd, it.key ? it.key + '|' + val : val);
    }

    // ---------- الضغطات ----------

    var numT = {};
    app.addEventListener('click', function (e) {
        var t = e.target.closest ? e.target.closest('button') : null;
        if (!t || t.disabled) return;
        var v, it;
        if ((v = t.getAttribute('data-panel')) != null) { S.panel = v || null; render(); return; }
        if (t.hasAttribute('data-askword')) { var wi = app.querySelector('[data-txt="__askword"]'), wv = wi ? wi.value.trim() : ''; if (!wv) { toast('اكتب الكلمة أولاً', false); return; } sendCmd('الكلمة', wv); wi.value = ''; return; }
        // ضغطة على عنصر باللوحة (مربع، صندوق، خلية…): أمر مباشر بقيمته
        if ((v = t.getAttribute('data-cmdx'))) {
            var arg = t.getAttribute('data-arg') || '', cf = t.getAttribute('data-confirm');
            if (cf) confirmThen(cf, function () { sendCmd(v, arg); }); else sendCmd(v, arg);
            return;
        }
        if ((v = t.getAttribute('data-game'))) {
            var g = gameById(v);
            if (v !== 'library' && (!g || !g.ready)) { toast((g ? g.name : 'اللعبة') + ': التحكم فيها قريباً', false); return; }
            if (S.state && S.state.game === v) { S.view = 'auto'; render(); window.scrollTo(0, 0); return; }
            openGame(v);
        } else if ((v = t.getAttribute('data-view'))) {
            S.view = v; render(); window.scrollTo(0, 0);
        } else if ((v = t.getAttribute('data-act')) != null) {
            var a = S.state && S.state.actions && S.state.actions[+v];
            if (a) runAction(a);
        } else if ((v = t.getAttribute('data-set'))) {
            it = findItem(v); if (!it) return;
            var val = t.getAttribute('data-val');
            if (!sendSetting(it, val)) return;
            if (it.type === 'multi') {
                var cur = (Object.prototype.hasOwnProperty.call(S.pending, v) ? S.pending[v] : it.value || []).map(String);
                S.pending[v] = cur.indexOf(val) >= 0 ? cur.filter(function (x) { return x !== val; }) : cur.concat([val]);
            } else S.pending[v] = val;
            render();
        } else if ((v = t.getAttribute('data-choose'))) {
            it = findItem(v); if (!it) return;
            var curC = Object.prototype.hasOwnProperty.call(S.pending, v) ? S.pending[v] : it.value, idC = v;
            openSheet('<h3>' + esc(it.label) + '</h3>' + (it.desc ? '<p>' + esc(it.desc) + '</p>' : '') + '<div class="list">' + (it.options || []).map(function (o, i) {
                var img = giftImg(o), cls = (String(o) === String(curC) ? 'on' : '') + (img ? ' gi' : '');
                return '<button type="button" data-i="' + i + '"' + (cls.trim() ? ' class="' + cls.trim() + '"' : '') + '>' + img + '<span>' + esc(o) + '</span></button>';
            }).join('') + '</div>', function (el) {
                Array.prototype.forEach.call(el.querySelectorAll('[data-i]'), function (b) {
                    b.onclick = function () {
                        var o = String(it.options[+b.getAttribute('data-i')]);
                        closeSheet();
                        if (sendSetting(it, o)) { S.pending[idC] = o; render(); }
                    };
                });
            });
        } else if ((v = t.getAttribute('data-tg'))) {
            it = findItem(v); if (!it) return;
            var on = t.getAttribute('data-on') !== '1';
            if (sendSetting(it, on ? 'تشغيل' : 'ايقاف')) { S.pending[v] = on; render(); }
        } else if ((v = t.getAttribute('data-num'))) {
            it = findItem(v); if (!it) return;
            var curN = Object.prototype.hasOwnProperty.call(S.pending, v) ? S.pending[v] : it.value;
            var step = it.step || 1, mn = it.min != null ? it.min : 0, mx = it.max != null ? it.max : 999;
            var n = Math.max(mn, Math.min(mx, (Number(curN) || mn) + step * (+t.getAttribute('data-d'))));
            S.pending[v] = n; render();
            clearTimeout(numT[v]);
            var item = it;
            numT[v] = setTimeout(function () { sendSetting(item, n); }, 450); // ضغطات متتالية = أمر واحد
        } else if ((v = t.getAttribute('data-save'))) {
            it = findItem(v); if (!it) return;
            var inp = app.querySelector('[data-txt="' + cssEsc(v) + '"]');
            var txt = inp ? inp.value.trim() : '';
            if (!txt && !it.key) { toast('اكتب القيمة أولاً', false); return; }
            if (inp) inp.blur();
            if (sendSetting(it, txt)) { S.pending[v] = txt; render(); }
        }
    });
    app.addEventListener('keydown', function (e) {
        var c = e.target && e.target.getAttribute && e.target.getAttribute('data-txt');
        if (c && e.key === 'Enter') {
            var b = app.querySelector('[data-save="' + cssEsc(c) + '"]');
            if (b) b.click();
        }
    });
    // رجوع التطبيق للواجهة (الجوال قفل الشاشة) → اتصال جديد على طول لو انقطع
    document.addEventListener('visibilitychange', function () {
        if (!document.hidden && !ws && !stopped && S.streamerId) { clearTimeout(retryT); retryT = 0; tries = 0; connect(); }
    });

    boot();
}());
