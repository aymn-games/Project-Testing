/**
 * «قلّدها» — قطع الواجهة المشتركة بين شاشة الإعدادات (index.html) وشاشة البث (game.html):
 * الخلفية، صفوف الإعدادات، حالة البث، وبطاقات اللوبي.
 *
 * كلها منقولة من المرجع المعتمد (docs/SETTINGS_LOBBY_STYLE.md) بدون React:
 *   fx          ← buildFx بـ games/elimination-roulette/index.html
 *   Settings    ← buildRow بنفس الملف (كلاسات .agps-* من css/agp-settings-screen.css)
 *   frameCard   ← ER.frameCard(…, { autoHeight: true }) بـ games/elimination-roulette/er-platform.js
 *   alignRows   ← alignLobbyRows بنفس الملف
 */
(function () {
    'use strict';
    var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]; }); };
    var AGPx = function () { return window.AymanGamesPlatform || {}; };

    // ---------------------------------------------------------------- الخلفية: توهجات ونجوم ومربعات
    function fx(el) {
        var rnd = function (a, b) { return a + Math.random() * (b - a); };
        var glow = function (css) { return '<div style="position:absolute;border-radius:50%;filter:blur(40px);' + css + '"></div>'; };
        var h = glow('top:-20%;right:-10%;width:900px;height:900px;background:radial-gradient(circle, rgba(124,58,237,.22), transparent 65%)') +
            glow('top:30%;left:-15%;width:800px;height:800px;background:radial-gradient(circle, rgba(139,92,246,.12), transparent 65%)') +
            glow('bottom:-30%;left:35%;width:1000px;height:700px;background:radial-gradient(circle, rgba(168,85,247,.1), transparent 65%)');
        for (var i = 0; i < 90; i++) { var s = i % 9 ? 1.5 : 3; h += '<span style="position:absolute;left:' + rnd(0, 100).toFixed(2) + '%;top:' + rnd(0, 100).toFixed(2) + '%;width:' + s + 'px;height:' + s + 'px;border-radius:50%;background:rgba(255,255,255,' + rnd(0.12, 0.35).toFixed(2) + ')"></span>'; }
        [[88, 14, 14, 1], [73, 82, 18, 0], [16, 66, 10, 1], [42, 8, 12, 0]].forEach(function (q) { h += '<span style="position:absolute;left:' + q[0] + '%;top:' + q[1] + '%;width:' + q[2] + 'px;height:' + q[2] + 'px;' + (q[3] ? 'background:rgba(139,92,246,.45)' : 'border:1.5px solid rgba(139,92,246,.35)') + '"></span>'; });
        el.style.cssText = 'position:absolute;inset:0;pointer-events:none;overflow:hidden'; el.innerHTML = h;
    }

    // ---------------------------------------------------------------- حالة البث: الاتصال المحفوظ بمكتبة الألعاب (نفس ER.getSavedConnection)
    function isLive() { try { var d = JSON.parse(localStorage.getItem('agp:agp-stream-connection')); return !!(d && typeof d.username === 'string' && d.username); } catch (e) { return false; } }
    function liveBadge(badge, golive) {
        function paint() {
            var on = isLive(), c = on ? '#34d399' : '#f87171', t = on ? 'متصل بالبث' : 'غير متصل بالبث';
            badge.style.cssText = 'background:' + (on ? 'rgba(52,211,153,.08)' : 'rgba(248,113,113,.06)') + ';border-color:' + (on ? 'rgba(52,211,153,.3)' : 'rgba(248,113,113,.28)') + ';color:' + c;
            badge.title = t; badge.innerHTML = '<span class="agps-live-dot" style="background:' + c + '"></span><span class="agps-live-txt">' + t + '</span>';
            if (golive) golive.style.display = on ? 'none' : '';
        }
        paint(); addEventListener('focus', paint); addEventListener('storage', paint);
    }

    // ---------------------------------------------------------------- صفوف الإعدادات من مخطط الخادم (sm-settings.js)
    var ICON = { match: 'المباراة', sound: 'الصوت' };   // data-t: أيقونة القسم بـ agp-settings-screen.css
    function seg(on) { return on ? 'background:linear-gradient(90deg, #7c3aed, #a855f7);color:#fff;box-shadow:0 6px 20px rgba(139,92,246,.4)' : 'background:transparent;color:#a8a3b5'; }
    /** يبني كروت الإعدادات داخل box ويحفظ كل تغيير بـ SMNet.setup. onChange() بعد كل تغيير */
    function Settings(box, schema, onChange) {
        var NET = window.SMNet, cur = NET.setup() || {}, first = true;
        schema.forEach(function (g) { g.f.forEach(function (f) { if (cur[f.k] === undefined) cur[f.k] = f.d; }); });
        function field(k) { var r = null; schema.forEach(function (g) { g.f.forEach(function (f) { if (f.k === k) r = f; }); }); return r; }
        function clamp(f, v) { v = Number(v); if (!isFinite(v)) v = f.d; return Math.max(f.min, Math.min(f.max, Math.round(v / f.step) * f.step)); }
        function control(f) {
            if (f.t === 'pick') return '<div class="agps-seg" role="radiogroup" aria-label="' + esc(f.n) + '">' + f.o.map(function (o) { var on = cur[f.k] === o.v; return '<button type="button" class="agps-seg-btn" role="radio" aria-checked="' + on + '" data-k="' + f.k + '" data-v="' + esc(o.v) + '" style="' + seg(on) + '">' + esc(o.n) + '</button>'; }).join('') + '</div>';
            return '<div class="agps-stepper"><button type="button" class="agps-step" data-k="' + f.k + '" data-d="-1" aria-label="إنقاص">−</button><input class="agps-num" type="text" inputmode="numeric" value="' + cur[f.k] + '" data-nk="' + f.k + '" aria-label="' + esc(f.n) + '"><button type="button" class="agps-step" data-k="' + f.k + '" data-d="1" aria-label="زيادة">+</button></div>';
        }
        function hint(f) { var o = f.t === 'pick' && f.o.filter(function (x) { return x.v === cur[f.k]; })[0]; return (o && o.d) || f.desc || ''; }
        function render() {
            box.innerHTML = schema.map(function (g, i) {
                return '<section class="agps-card" style="animation-delay:' + (i * 0.07).toFixed(2) + 's' + (first ? '' : ';animation:none') + '"><div class="agps-card-head"><span class="agps-card-ico" data-t="' + (ICON[g.id] || g.n) + '" aria-hidden="true"></span><span class="agps-card-title">' + esc(g.n) + '</span></div>' +
                    g.f.map(function (f) { var h = hint(f); return '<div class="agps-row"><div class="agps-label"><div class="agps-label-text"><span class="agps-name">' + esc(f.n) + (f.u ? ' (' + esc(f.u) + ')' : '') + '</span>' + (h ? '<span class="agps-hint">' + esc(h) + '</span>' : '') + '</div></div>' + control(f) + '</div>'; }).join('') + '</section>';
            }).join('');
            first = false;
        }
        function set(k, v) { cur[k] = v; NET.setup(cur); render(); if (onChange) onChange(cur); }
        box.onclick = function (e) {
            var b = e.target.closest('button[data-k]'); if (!b) return; var k = b.dataset.k, f = field(k);
            set(k, f.t === 'pick' ? b.dataset.v : clamp(f, Number(cur[k]) + f.step * Number(b.dataset.d)));
            var again = box.querySelector('[data-k="' + k + '"]' + (b.dataset.v ? '[data-v="' + b.dataset.v + '"]' : '[data-d="' + b.dataset.d + '"]')); if (again) again.focus({ preventScroll: true });
        };
        box.oninput = function (e) { var t = e.target; if (t.dataset.nk) t.value = t.value.replace(/[٠-٩]/g, function (d) { return d.charCodeAt(0) - 1632; }).replace(/\D/g, '').slice(0, 3); };
        box.onchange = function (e) { var t = e.target, k = t.dataset.nk; if (k) set(k, clamp(field(k), t.value === '' ? cur[k] : t.value)); };
        box.onkeydown = function (e) { if (e.key === 'Enter' && e.target.matches('input')) e.target.blur(); };
        NET.setup(cur); render();
        return { values: function () { return cur; } };
    }

    // ---------------------------------------------------------------- بطاقات اللوبي
    var TAB_W = 26, TAB_H = 46, RATIO = 4.96, CARD_W = 359;
    var OUT = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="9" cy="8" r="3.6"></circle><path d="M2.5 20c.6-3.6 3.3-5.6 6.5-5.6s5.9 2 6.5 5.6"></path><line x1="16.5" y1="11" x2="22" y2="11"></line></svg>';
    function rowH(w) { return Math.max(64, Math.round(w * 0.29)); }
    function perRow() { var w = innerWidth, touch = matchMedia('(pointer: coarse)').matches; return touch ? (w >= 1000 ? 3 : w >= 600 ? 2 : 1) : (w >= 1280 ? 4 : w >= 900 ? 3 : w >= 600 ? 2 : 1); }
    function hasFrame(p) { return !!(AGPx().playerCard && p.frame && p.frame.imageFilename); }
    function initial(n) { return Array.from(String(n || '')).filter(function (c) { return /[^\s_\d]/.test(c); })[0] || '؟'; }
    function kickTab(p) { return '<button type="button" class="lob-kick" data-kick="' + esc(p.id) + '" aria-label="إقصاء ' + esc(p.name) + '" title="إقصاء">' + OUT + '</button>'; }
    /** اللاعب بدون إطار: كبسولة */
    function plainCard(p) {
        return '<div dir="ltr" class="lob-plain" data-er-a="35" data-er-b="35"><div class="lob-cap"><span class="lob-av">' + esc(initial(p.name)) + (p.av ? '<img src="' + esc(p.av) + '" alt="" referrerpolicy="no-referrer" onerror="this.remove()">' : '') + '</span><span dir="rtl" class="lob-name">' + esc(p.name) + '</span></div>' + kickTab(p) + '</div>';
    }
    /** اللاعب بإطاره: لوح الاسم على خط الصف بالضبط، والزخارف تطلع برا الحدود */
    function frameCard(cell, p) {
        var w = Math.floor(cell.clientWidth); if (!w) return;
        cell.innerHTML = '<div class="lob-fr"><div class="lob-box">' + '<div>' + AGPx().playerCard.renderHtml({ id: p.id, name: p.name, avatarUrl: p.av || null, frame: p.frame }, { showFrame: true, fullFrame: true, basePath: '../../', size: Math.max(20, Math.floor((w - TAB_W) / RATIO)) }) + '</div>' + kickTab(p) + '</div></div>';
        var fr = cell.firstChild, box = fr.firstChild, card = box.firstChild, tab = box.lastChild, plates = cell.querySelectorAll('[data-agp-pcard-name="1"]');
        plates.forEach(function (el) { var ph = el.clientHeight; if (ph) { el.style.fontSize = Math.max(9, Math.min(22, Math.round(ph * 0.65))) + 'px'; el.style.lineHeight = '1.2'; } });
        AGPx().playerCard.fitAllNames(cell);
        // z: التكبير الفعلي (حركة الدخول أو تكبير الشاشات العريضة)، عشان القياس يطلع ببكسل التصميم
        var b = box.getBoundingClientRect(), z = b.width / box.offsetWidth || 1, c = card.getBoundingClientRect(), r = (plates[0] || card).getBoundingClientRect(), cy = Math.round((r.top - b.top + r.height / 2) / z), half = rowH(w) / 2;
        fr.dataset.erA = Math.round(Math.max(half, cy - (c.top - b.top) / z)); fr.dataset.erB = Math.round(Math.max(half, (c.bottom - b.top) / z - cy));
        box.style.marginTop = 'calc(var(--ra, ' + half + 'px) - ' + cy + 'px)';
        tab.style.cssText = 'position:absolute;z-index:10;left:' + Math.round((c.right - b.left) / z) + 'px;top:' + (cy - TAB_H / 2) + 'px';
    }
    /** كل صف ياخذ ارتفاعه من أطول بطاقة فيه، وخط الأسماء واحد بالصف */
    function alignRows(grid) {
        var cells = Array.prototype.filter.call(grid.children, function (c) { return c.querySelector('[data-er-a]'); });
        var n = Math.max(1, getComputedStyle(grid).gridTemplateColumns.split(' ').filter(Boolean).length);
        for (var i = 0; i < cells.length; i += n) {
            var row = cells.slice(i, i + n), A = 0, B = 0;
            row.forEach(function (c) { var m = c.querySelector('[data-er-a]'); A = Math.max(A, +m.dataset.erA || 0); B = Math.max(B, +m.dataset.erB || 0); });
            row.forEach(function (c) { c.style.setProperty('--ra', A + 'px'); c.style.setProperty('--rowh', (A + B) + 'px'); });
        }
    }
    /** شبكة اللاعبين: يرسم المتغيّر بس. onNew(p) لكل لاعب يظهر أول مرة */
    function Roster(grid, onNew) {
        var cells = {}, lastW = 0;
        return function (list) {
            grid.style.gridTemplateColumns = 'repeat(' + perRow() + ', minmax(0, ' + CARD_W + 'px))';
            var seen = {}, resized = lastW !== grid.clientWidth; lastW = grid.clientWidth;
            list.forEach(function (p) {
                seen[p.id] = 1; var c = cells[p.id], fr = hasFrame(p), key = p.name + '|' + (p.av ? p.av.length + p.av.slice(-24) : '') + '|' + (fr ? JSON.stringify(p.frame) : '');
                if (!c) { c = cells[p.id] = document.createElement('div'); c.className = 'lob-cell'; grid.appendChild(c); if (onNew) onNew(p); }
                if (c.dataset.key !== key || (fr && resized)) { c.dataset.key = key; if (fr) frameCard(c, p); else c.innerHTML = plainCard(p); }
                c.classList.toggle('off', !p.online);
            });
            Object.keys(cells).forEach(function (id) { if (!seen[id]) { cells[id].remove(); delete cells[id]; } });
            alignRows(grid);
        };
    }

    window.SMUI = { esc: esc, fx: fx, liveBadge: liveBadge, Settings: Settings, Roster: Roster, hasFrame: hasFrame, initial: initial };
})();
