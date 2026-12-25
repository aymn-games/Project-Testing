/**
 * الشاشات الموحّدة للألعاب المبنية بكود خاص — window.AGPScreens
 * (التنسيق المعتمد: docs/SETTINGS_LOBBY_STYLE.md — المرجع games/elimination-roulette)
 *
 * نفس شاشات روليت الإقصاء، لأي لعبة ما تستخدم قالب الإعدادات (x-dc):
 *   - settingsGrid(grid, S, values, opt)  صفوف الإعدادات (كروت .agps) من تعريف الحقول S = {FIELDS, SECTIONS, sanitize}
 *   - mountLobby(opt)                     لوبي الدخول: كلمة الدخول، أو الباركود ورقم الغرفة (opt.join)
 *   - mountWin(opt)                       شاشة الفوز بألوان المنصة: MVP + حلقة الفائز أو بطاقة فوزه + 3 أزرار
 *   - reportPoints(...)                   نقاط المنصة بنهاية المباراة (AGPAuth.reportMatchPoints)
 *   - fx() / askExit() / lobbyCard() ...  الأجزاء الصغيرة لو اللعبة تبني شاشتها بنفسها
 *
 * يحتاج: css/agp-settings-screen.css + css/agp-screens.css، و(لبطاقات الإطارات وبطاقة الفوز)
 * js/agp-player-card.js وjs/agp-win-card.js. ألوان المنصة ثابتة، مو ألوان اللعبة.
 */
(function () {
    'use strict';

    var AGP = window.AymanGamesPlatform || {};
    var ROOT = (function () {   // مسار جذر الموقع من مكان هذا الملف (js/agp-screens.js)
        var s = document.currentScript; return s && s.src ? s.src.replace(/js\/agp-screens\.js(\?.*)?$/, '') : '../../';
    }());

    function esc(x) { return String(x == null ? '' : x).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
    function el(html) { var t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstChild; }
    function initials(name, n) { return Array.from(String(name || '')).filter(function (c) { return /[^\s_\d]/.test(c); }).slice(0, n || 1).join(''); }

    /** خلفية المؤثرات: توهّج بنفسجي ونجوم ومربعات (أول عنصر داخل ‎.agps). */
    function fx() {
        function r(a, b) { return a + Math.random() * (b - a); }
        var h = '<i class="g" style="top:-20%;right:-10%;width:900px;height:900px;background:radial-gradient(circle,rgba(124,58,237,.22),transparent 65%)"></i><i class="g" style="top:30%;left:-15%;width:800px;height:800px;background:radial-gradient(circle,rgba(139,92,246,.12),transparent 65%)"></i><i class="g" style="bottom:-30%;left:35%;width:1000px;height:700px;background:radial-gradient(circle,rgba(168,85,247,.1),transparent 65%)"></i>';
        for (var i = 0; i < 90; i++) { var z = i % 9 ? 1.5 : 3; h += '<i style="left:' + r(0, 100).toFixed(1) + '%;top:' + r(0, 100).toFixed(1) + '%;width:' + z + 'px;height:' + z + 'px;border-radius:50%;background:rgba(255,255,255,' + r(.12, .35).toFixed(2) + ')"></i>'; }
        [[88, 14, 14, 1], [73, 82, 18, 0], [16, 66, 10, 1], [42, 8, 12, 0]].forEach(function (q) { h += '<i style="left:' + q[0] + '%;top:' + q[1] + '%;width:' + q[2] + 'px;height:' + q[2] + 'px;' + (q[3] ? 'background:rgba(139,92,246,.45)' : 'border:1.5px solid rgba(139,92,246,.35)') + '"></i>'; });
        return el('<div class="sfx" aria-hidden="true">' + h + '</div>');
    }

    var ICON = {
        out: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"></path><polyline points="16 17 21 12 16 7"></polyline><line x1="21" y1="12" x2="9" y2="12"></line></svg>',
        next: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="15 18 9 12 15 6"></polyline></svg>',
        again: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 12a9 9 0 1 0 3-6.7"/><polyline points="3 3 3 9 9 9"/></svg>',
        kick: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="9" cy="8" r="3.6"></circle><path d="M2.5 20c.6-3.6 3.3-5.6 6.5-5.6s5.9 2 6.5 5.6"></path><line x1="16.5" y1="11" x2="22" y2="11"></line></svg>',
        moon: '<svg class="agps-moon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"></path></svg><svg class="agps-sun" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="4"></circle><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41"></path></svg>'
    };

    /** نافذة «الخروج؟» */
    function askExit(sub, go) {
        if (document.querySelector('.sexit')) return;
        var back = document.activeElement, d = el('<div class="sexit" role="dialog" aria-modal="true" aria-label="الخروج؟"><div><span class="ic">' + ICON.out.replace('<svg ', '<svg width="28" height="28" ') + '</span><b>الخروج؟</b><p>' + esc(sub) + '</p><div class="bs"><button type="button" class="n">إلغاء</button><button type="button" class="y">خروج</button></div></div></div>');
        function shut() { d.classList.add('out'); removeEventListener('keydown', key); setTimeout(function () { d.remove(); }, 260); if (back && back.focus) back.focus({ preventScroll: true }); }
        function key(e) { if (e.key === 'Escape') shut(); }
        d.onclick = function (e) { if (e.target === d || e.target.closest('.n')) shut(); else if (e.target.closest('.y')) go(); };
        d.style.zIndex = '2147482000';   // فوق أي لوبي/فوز مرفوع فوق هيدر لعبته (9000–100000)
        addEventListener('keydown', key); document.body.appendChild(d); d.querySelector('.n').focus({ preventScroll: true });
    }

    /** رسالة سريعة أعلى الشاشة (عنصر .stoast داخل الحاوية). */
    function toaster(host) {
        var t = el('<div class="stoast" role="status"></div>'), tm = 0; host.appendChild(t);
        return function (msg) { t.textContent = msg; t.classList.add('in'); clearTimeout(tm); tm = setTimeout(function () { t.classList.remove('in'); }, 2400); };
    }

    // ---------- بطاقات اللوبي (نفس منطق ER.frameCard بروليت الإقصاء)
    var RATIO = 4.96, TAB_W = 26, TAB_H = 46;   // عرض بطاقة الإطار ÷ حجم صورتها، ومقاس لسان الإقصاء
    function rowH(w) { return Math.max(64, Math.round(w * 0.29)); }
    /** عدد البطاقات بالصف: كمبيوتر 4، آيباد (لمس) 3، والأصغر 2 ثم 1. w = عرض الصندوق (افتراضياً عرض الشاشة). */
    function perRow(w) { w = w || innerWidth; return matchMedia('(hover: none) and (pointer: coarse)').matches ? (w >= 1000 ? 3 : w >= 600 ? 2 : 1) : (w >= 1100 ? 4 : w >= 860 ? 3 : w >= 600 ? 2 : 1); }
    // p.noKick: لاعب ما ينطرد (مثل المضيف بالأمبوستر) — بدون زر إقصاء
    function kickBtn(p) { if (p.noKick) return ''; return '<button type="button" class="lob-kick" data-kick="' + esc(p.id) + '" aria-label="إقصاء ' + esc(p.name) + '" title="إقصاء">' + ICON.kick + '</button>'; }
    function framed(p) { return !!(AGP.playerCard && p.frame && p.frame.imageFilename); }
    /** بطاقة لاعب باللوبي: إطاره من المنصة لو عنده، وإلا الكبسولة. alt: صورة بديلة (شخصيته) لو ما عنده صورة حساب. */
    function lobbyCard(p, alt) {
        var cell = document.createElement('div'); cell.className = 'lob-cell';
        if (!framed(p)) {
            var src = p.avatar || alt || '';
            cell.innerHTML = '<div class="lob-p" data-er-a="35" data-er-b="35"><div class="lob-pill"><span class="lob-av">' + esc(initials(p.name)) + (src ? '<img src="' + esc(src) + '" alt="" referrerpolicy="no-referrer">' : '') + '</span><span class="lob-name">' + esc(p.name) + '</span></div>' + kickBtn(p) + '</div>';
            var im = cell.querySelector('img'); if (im) im.onerror = function () { if (alt && im.src !== alt) im.src = alt; else im.remove(); };
            return cell;
        }
        var root = el('<div class="lob-f"><div><div class="c"></div>' + kickBtn(p) + '</div></div>'), box = root.firstChild, card = box.firstChild, tab = box.lastChild, last = 0;
        function fit() {
            var w = Math.floor(root.clientWidth); if (!w || w === last) return; last = w;
            card.innerHTML = AGP.playerCard.renderHtml({ id: p.id, name: p.name, avatarUrl: p.avatar || alt || null, frame: p.frame }, { showFrame: true, fullFrame: true, basePath: ROOT, size: Math.max(20, Math.floor((w - TAB_W) / RATIO)) });
            var plates = card.querySelectorAll('[data-agp-pcard-name="1"]'), H = rowH(w);
            plates.forEach(function (x) { var h = x.clientHeight; if (h) { x.style.fontSize = Math.max(9, Math.min(22, Math.round(h * .65))) + 'px'; x.style.lineHeight = '1.2'; } });
            AGP.playerCard.fitAllNames(root);
            var z = root.getBoundingClientRect().width / root.offsetWidth || 1, b = box.getBoundingClientRect(), c = card.getBoundingClientRect(), r = plates[0] ? plates[0].getBoundingClientRect() : c;   // z: تكبير الشاشات العريضة
            // خط الاسم = مركز لوح الاسم. كم تطلع البطاقة فوقه وتحته يحدد ارتفاع صفها، فما يركب إطار على إطار
            var cy = Math.round((r.top - b.top + r.height / 2) / z);
            root.dataset.erA = Math.round(Math.max(H / 2, cy - (c.top - b.top) / z)); root.dataset.erB = Math.round(Math.max(H / 2, (c.bottom - b.top) / z - cy));
            root.style.height = 'var(--rowh,' + H + 'px)'; box.style.marginTop = 'calc(var(--ra,' + H / 2 + 'px) - ' + cy + 'px)'; box.style.visibility = 'visible';
            tab.style.left = Math.round((c.right - b.left) / z) + 'px'; tab.style.top = cy - TAB_H / 2 + 'px';
            align(cell.parentNode);
        }
        cell.appendChild(root); if (window.ResizeObserver) new ResizeObserver(fit).observe(root); cell.fit = fit;
        return cell;
    }
    /** كل بطاقات الصف على خط واحد، وارتفاع الصف من أطول إطار فيه. */
    function align(grid) {
        if (!grid || !grid.children.length) return;
        var cells = Array.from(grid.children), n = Math.max(1, getComputedStyle(grid).gridTemplateColumns.split(' ').filter(Boolean).length);
        for (var i = 0; i < cells.length; i += n) {
            var row = cells.slice(i, i + n), A = 0, B = 0;
            row.forEach(function (c) { var m = c.querySelector('[data-er-a]'); if (m) { A = Math.max(A, +m.dataset.erA); B = Math.max(B, +m.dataset.erB); } });
            if (A) row.forEach(function (c) { c.style.setProperty('--ra', A + 'px'); c.style.setProperty('--rowh', A + B + 'px'); });
        }
    }

    // ---------- صفوف الإعدادات
    /**
     * S = { FIELDS:[{key,type:'text'|'number'|'toggle'|'choice'|'info'(شرح + badge/color اختياري),section,label,desc?,options?:[[v,'نص']],min?,max?,showIf?:[key,value]}], SECTIONS:[{n,title,full?}], sanitize(v) }
     * opt.change(key): بعد كل تعديل مكتمل. opt.hint[key](value): شرح متغيّر للصف. opt.fix(values, key): تصحيح قيم مرتبطة ببعض.
     */
    function settingsGrid(grid, S, start, opt) {
        opt = opt || {}; var ui = { values: Object.assign({}, start) };
        function field(k) { return S.FIELDS.find(function (x) { return x.key === k; }); }
        function control(f) {
            var v = ui.values[f.key], L = ' aria-label="' + esc(f.label) + '"';
            if (f.type === 'info') return f.badge ? '<span class="agps-badge"' + (f.color ? ' style="background:' + esc(f.color) + '"' : '') + '>' + esc(f.badge) + '</span>' : '';   // صف شرح بدون تحكم (بشارة اختيارية)
            if (f.type === 'text') return '<input class="agps-input" data-k="' + f.key + '" value="' + esc(v) + '" placeholder="' + esc(f.placeholder || '') + '" maxlength="40"' + L + '>';
            if (f.type === 'number') return '<div class="agps-stepper"><button type="button" class="agps-step" data-dec="' + f.key + '" aria-label="إنقاص">−</button><input class="agps-num" type="text" inputmode="numeric" data-n="' + f.key + '" value="' + v + '"' + L + '><button type="button" class="agps-step" data-inc="' + f.key + '" aria-label="زيادة">+</button></div>';
            if (f.type === 'gift') {   // هدية تيك توك: مربع يفتح نافذة الاختيار (js/agp-gift-picker.js)، f.gifts() = [{id, name, coins, img}]
                var g = (f.gifts ? f.gifts() : []).find(function (x) { return x.id === v; }) || {};
                return '<button type="button" class="agps-gift" data-g="' + f.key + '" aria-label="اختيار هدية ' + esc(f.label) + '"><span class="agps-gift-txt"><b>' + esc(g.name || 'اختيار') + '</b>' +
                    (g.coins ? '<small>' + Number(g.coins).toLocaleString('en') + ' عملة</small>' : '') + '</span><span class="agps-gift-img">' + (g.img ? '<img src="' + esc(g.img) + '" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.remove()">' : '+') + '</span></button>';
            }
            if (f.type === 'toggle') return '<button type="button" class="agps-switch' + (v ? ' on' : '') + '" role="switch" aria-checked="' + !!v + '" data-t="' + f.key + '"' + L + '><span class="agps-knob"></span></button>';
            return '<div class="agps-seg" role="group"' + L + '>' + f.options.map(function (o, i) { return '<button type="button" data-k="' + f.key + '" data-i="' + i + '" aria-pressed="' + (v === o[0]) + '" class="agps-seg-btn' + (v === o[0] ? ' on' : '') + '">' + esc(o[1]) + '</button>'; }).join('') + '</div>';
        }
        // الكروت تنبني مرة وحدة، والصفوف تتحدّث لحالها، فما تعيد حركة الدخول مع كل ضغطة
        var bodies = S.SECTIONS.map(function (sec, i) {
            var c = document.createElement('section'); c.className = 'agps-card'; c.style.cssText = 'grid-column:' + (sec.full ? '1 / -1' : 'auto') + ';animation-delay:' + (i * .07) + 's';
            c.innerHTML = '<div class="agps-card-head"><span class="agps-card-ico" data-t="' + esc(sec.title) + '" aria-hidden="true"></span><span class="agps-card-title">' + esc(sec.title) + '</span></div><div></div>'; grid.appendChild(c); return c.lastChild;
        });
        // الصفوف نفسها لو ما تغيّرت: نحدّث حالة الأزرار بمكانها (بدون إعادة رسم)، فالدائرة تنزلق وما يرمش شي
        function sync(body) {
            body.querySelectorAll('.agps-seg-btn').forEach(function (b) { var on = field(b.dataset.k).options[+b.dataset.i][0] === ui.values[b.dataset.k]; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); });
            body.querySelectorAll('.agps-switch').forEach(function (b) { var on = !!ui.values[b.dataset.t]; b.classList.toggle('on', on); b.setAttribute('aria-checked', on); });
            body.querySelectorAll('.agps-num').forEach(function (i) { if (document.activeElement !== i) i.value = ui.values[i.dataset.n]; });
            body.querySelectorAll('.agps-input').forEach(function (i) { if (document.activeElement !== i) i.value = ui.values[i.dataset.k]; });
        }
        function shown(f) { var c = f.showIf; return !c || (typeof c === 'function' ? c(ui.values) : ui.values[c[0]] === c[1]); }
        ui.render = function () {
            S.SECTIONS.forEach(function (sec, si) {
                var html = S.FIELDS.filter(function (f) { return f.section === sec.n && shown(f); })
                    .map(function (f) { var h = opt.hint && opt.hint[f.key], d = h ? h(ui.values[f.key]) : f.descs ? f.descs[ui.values[f.key]] : f.desc; return '<div class="agps-row"><div class="agps-label">' + (f.dot ? '<span class="agps-dot" style="background:' + esc(f.dot) + ';box-shadow:0 0 10px ' + esc(f.dot) + '"></span>' : '') + '<div class="agps-label-text"><span class="agps-name">' + esc(f.label) + '</span>' + (d ? '<span class="agps-hint">' + esc(d) + '</span>' : '') + '</div></div>' + control(f) + '</div>'; }).join('');
                bodies[si].parentNode.style.display = html ? '' : 'none';   // قسم كل صفوفه مخفية (showIf) ما يطلع كرت فاضي
                var shape = html.replace(/ (?:class|aria-pressed|aria-checked|value)="[^"]*"/g, '');
                if (bodies[si].__shape === shape) return sync(bodies[si]);
                bodies[si].__shape = shape; bodies[si].innerHTML = html;
            });
        };
        ui.reset = function (v) { ui.values = Object.assign({}, v); ui.render(); };
        function set(k, v) { ui.values[k] = v; if (opt.fix) opt.fix(ui.values, k); if (opt.change) opt.change(k); ui.render(); }
        grid.addEventListener('click', function (e) {
            var b = e.target.closest('button'); if (!b) return; var f, k, at = b.dataset, q = at.i != null ? '[data-k="' + at.k + '"][data-i="' + at.i + '"]' : at.t ? 'button[data-t="' + at.t + '"]' : at.inc ? '[data-inc="' + at.inc + '"]' : '[data-dec="' + at.dec + '"]';
            if (at.g) { f = field(at.g); if (window.AGPGiftPicker) AGPGiftPicker.open({ gifts: f.gifts ? f.gifts() : [], selected: ui.values[at.g], title: 'هدية ' + f.label, onPick: function (x) { set(at.g, x.id); } }); return; }
            if (at.i != null) set(at.k, field(at.k).options[+at.i][0]);
            else if (at.t) set(at.t, !ui.values[at.t]);
            else if ((k = at.inc || at.dec)) { f = field(k); set(k, Math.max(f.min, Math.min(f.max, (+ui.values[k] || f.min) + (at.inc ? (f.step || 1) : -(f.step || 1))))); }
            else return;
            b = grid.querySelector(q); if (b) b.focus({ preventScroll: true });
        });
        grid.addEventListener('input', function (e) { var t = e.target; if (t.dataset.k) ui.values[t.dataset.k] = t.value; if (t.dataset.n) { t.value = t.value.replace(/[٠-٩]/g, function (c) { return '٠١٢٣٤٥٦٧٨٩'.indexOf(c); }).replace(/\D/g, ''); ui.values[t.dataset.n] = t.value; } });
        grid.addEventListener('change', function (e) { var t = e.target, k = t.dataset.n; if (k) { ui.values[k] = S.sanitize(ui.values)[k]; t.value = ui.values[k]; } k = k || t.dataset.k; if (k && opt.change) opt.change(k); });
        ui.render(); return ui;
    }

    // ---------- شاشة الإعدادات الكاملة (هيدر + كروت + زر الدخول للوبي)
    /**
     * opt: { host, title, S, values, hint, fix, change, startLabel, onStart(values), onExit, live:()=>bool }
     * ترجع { ui, toast, setLive(on) }.
     */
    function mountSettings(opt) {
        var host = opt.host || document.body;
        var root = el('<div dir="rtl" class="agps agps-std">' +
            '<header class="agps-head"><div class="agps-head-start"><button type="button" class="agps-hbtn agps-exit" aria-label="خروج">' + ICON.out + '<span class="agps-exit-txt">خروج</span></button><h1 class="agps-title">' + esc(opt.title) + '</h1></div>' +
            '<div class="agps-logo"><img src="' + ROOT + 'assets/site/logo-t.png" alt="ألعاب أيمن"></div>' +
            '<div class="agps-head-end"><span class="agps-live"><span class="agps-live-dot"></span><span class="agps-live-txt">غير متصل بالبث</span></span>' +
            '<a class="agps-golive" href="' + ROOT + 'games.html"><span class="agps-long">ابدأ البث ونتصل تلقائياً</span><span class="agps-short">ابدأ البث</span></a>' +
            '<button type="button" class="agps-hbtn agps-theme" data-agps-theme-toggle="" aria-label="الوضع الفاتح والغامق" title="الوضع الفاتح والغامق">' + ICON.moon + '</button></div></header>' +
            '<main class="agps-main"><div class="agps-page"><div class="agps-body"><div class="agps-grid"></div></div>' +
            '<div class="agps-actions"><button type="button" class="agps-start">' + esc(opt.startLabel || 'الدخول للوبي') + ICON.next + '</button></div></div></main></div>');
        root.prepend(fx()); host.appendChild(root);
        var toast = toaster(root), q = function (s) { return root.querySelector(s); };
        var ui = settingsGrid(q('.agps-grid'), opt.S, opt.values, { hint: opt.hint, fix: opt.fix, change: opt.change });
        function setLive(on) { q('.agps-live').classList.toggle('on', on); q('.agps-live-txt').textContent = on ? 'متصل بالبث' : 'غير متصل بالبث'; q('.agps-golive').hidden = on; q('.agps-start').style.opacity = on || opt.demo ? '' : .4; }
        q('.agps-start').onclick = function () { if (opt.onStart) opt.onStart(ui.values); };
        q('.agps-exit').onclick = function () { if (opt.onExit) opt.onExit(); };
        if (opt.live) { var upd = function () { setLive(!!opt.live()); }; upd(); ['storage', 'focus', 'agp:stream-connected', 'agp:stream-ended'].forEach(function (ev) { addEventListener(ev, upd); }); }
        return { root: root, ui: ui, toast: toast, setLive: setLive };
    }

    // ---------- اللوبي
    /**
     * opt: { host, title, keyword, max, startLabel, join:{code, url}, onStart, onExit, onKick(id), alt(p) }
     *   join: لوبي الدخول بالباركود (رقم الغرفة + رابط الدخول) بدل كلمة الدخول.
     * ترجع { root, render(players), setKeyword, setMax, setCount, setJoin, setStart(enabled), show(on), toast }.
     */
    function mountLobby(opt) {
        var host = opt.host || document.body;
        var joinHtml = '<div class="qj"><div class="qj-info"><span class="agps-name">ادخل من جوالك</span><ol class="qj-steps"><li><b>1</b>امسح الباركود بكاميرا الجوال</li><li><b>2</b>أو افتح&nbsp;<span class="url"></span>&nbsp;واكتب رقم الغرفة</li><li><b>3</b>اكتب اسمك وادخل اللوبي</li></ol></div>' +
            '<div class="qj-qr"><img class="qj-img" alt="باركود الدخول"></div><div class="qj-code"><small>رقم الغرفة</small><span class="qj-num">----</span></div></div>';
        var kwHtml = '<div class="agps-row"><div class="agps-label"><span class="agps-dot lob-dot"></span><div class="agps-label-text"><span class="agps-name">كلمة الدخول</span><span class="agps-hint">يكتبها المشاهد بالشات عشان يدخل</span></div></div><span class="lob-kw"></span></div>';
        var root = el('<div class="agps lob' + (opt.fit === false ? '' : ' lob-fit') + '" dir="rtl">' +
            '<header class="agps-head"><div class="agps-head-start"><button type="button" class="agps-hbtn agps-exit" aria-label="خروج">' + ICON.out + '<span class="agps-exit-txt">خروج</span></button></div><div class="agps-logo"><img src="' + ROOT + 'assets/site/logo-t.png" alt="ألعاب أيمن"></div><div class="agps-head-end"></div></header>' +
            '<main class="agps-main"><div class="agps-page"><div class="agps-body"><div class="agps-grid"><section class="agps-card lob-card"><span class="lob-glow"></span>' +
            '<div class="agps-card-head"><span class="agps-card-ico" data-t="الدخول" aria-hidden="true"></span><h1 class="agps-card-title"></h1><span class="lob-n"><b class="lob-count">0</b><span>/ <span class="lob-max">100</span> لاعب</span></span></div>' +
            (opt.join ? joinHtml : kwHtml) +
            '<div class="lob-area' + (opt.join ? ' qj-area' : '') + '"><div class="lob-empty">بانتظار انضمام اللاعبين…</div><div class="lob-grid" hidden></div></div></section></div></div>' +
            '<div class="agps-actions"><button type="button" class="agps-start" disabled>' + esc(opt.startLabel || 'ابدأ المباراة') + ICON.next + '</button></div></div></main></div>');
        root.prepend(fx()); host.appendChild(root);
        var q = function (s) { return root.querySelector(s); }, grid = q('.lob-grid'), cells = new Map(), toast = toaster(root);
        q('.agps-card-title').textContent = opt.title || '';
        q('.agps-start').onclick = function () { if (opt.onStart) opt.onStart(); };
        q('.agps-exit').onclick = function () { if (opt.onExit) opt.onExit(); };
        grid.onclick = function (e) { var b = e.target.closest('[data-kick]'); if (b && opt.onKick) opt.onKick(b.dataset.kick); };
        function render(players) {
            var ids = new Set(players.map(function (p) { return String(p.id); }));
            cells.forEach(function (e, id) { if (!ids.has(id)) { e.remove(); cells.delete(id); } });
            players.forEach(function (p) { var id = String(p.id); if (!cells.has(id)) { var e = lobbyCard(p, opt.alt ? opt.alt(p) : null); cells.set(id, e); grid.appendChild(e); if (e.fit) e.fit(); } });
            grid.style.setProperty('--n', perRow()); align(grid);
            q('.lob-empty').hidden = players.length > 0; grid.hidden = !players.length; q('.lob-count').textContent = players.length;
        }
        function setJoin(code, url) {
            if (!opt.join) return; q('.qj-num').textContent = code || '----';
            var full = url + (code ? (url.indexOf('?') < 0 ? '?' : '&') + 'code=' + code : ''), host = String(url).replace(/^https?:\/\//, '').split('/')[0];
            q('.qj-steps .url').textContent = host;
            var img = q('.qj-img');
            (function make() { if (!window.qrcode) return setTimeout(make, 200); var qr = window.qrcode(0, 'M'); qr.addData(opt.join.link ? opt.join.link(code) : full); qr.make(); img.src = qr.createDataURL(8, 0); }());
        }
        if (opt.join) setJoin(opt.join.code, opt.join.url);
        else q('.lob-kw').textContent = opt.keyword || '';
        q('.lob-max').textContent = opt.max || 100;
        addEventListener('resize', function () { if (!root.hidden) { grid.style.setProperty('--n', perRow()); align(grid); } });
        return {
            root: root, render: render, toast: toast, setJoin: setJoin,
            setKeyword: function (k) { var x = q('.lob-kw'); if (x) x.textContent = k; },
            setMax: function (m) { q('.lob-max').textContent = m; },
            setStart: function (on) { q('.agps-start').disabled = !on; },
            show: function (on) { root.hidden = !on; if (on) { grid.style.setProperty('--n', perRow()); align(grid); } }
        };
    }

    // ---------- لوبي الفرق (فريقين أو أكثر): كرت لكل فريق بلونه وكلمة دخوله، جنب بعض
    /**
     * opt: { host, teams:[{name, keyword, color, max}], startLabel, onStart, onExit, onKick(id, teamIndex), alt(p), ltr }
     *   ltr: الفريق الأول على اليسار (مثل شد الحبل: الأيسر والأيمن)؛ بدونه الأول على اليمين.
     *   اللوبي ثابت بقد الشاشة مهما كثر اللاعبين، وكل فريق يتمرّر داخل كرته (fit:false يرجعه يكبر مع العدد).
     * ترجع { root, render([[players], ...]), setStart(enabled), setTeam(i, {name, keyword, max}), show(on), toast }.
     */
    function mountTeamLobby(opt) {
        var host = opt.host || document.body, teams = opt.teams || [];
        var card = function (t, i) {
            return '<section class="agps-card lob-card lob-team" data-team="' + i + '" style="--t:' + esc(t.color || '#a78bfa') + '"><span class="lob-glow"></span>' +
                '<div class="agps-card-head"><span class="agps-card-ico" data-t="الدخول" aria-hidden="true"></span><h1 class="agps-card-title"></h1><span class="lob-n"><b class="lob-count">0</b><span>/ <span class="lob-max"></span> لاعب</span></span></div>' +
                '<div class="agps-row"><div class="agps-label"><span class="agps-dot lob-dot"></span><div class="agps-label-text"><span class="agps-name">كلمة الدخول</span><span class="agps-hint">يكتبها المشاهد بالشات عشان يدخل</span></div></div><span class="lob-kw"></span></div>' +
                '<div class="lob-area"><div class="lob-empty">بانتظار انضمام اللاعبين…</div><div class="lob-grid" hidden></div></div></section>';
        };
        var root = el('<div class="agps lob lob-teams' + (opt.ltr ? ' lob-ltr' : '') + (opt.fit === false ? '' : ' lob-fit') + '" dir="rtl" style="--teams:' + teams.length + '">' +
            '<header class="agps-head"><div class="agps-head-start"><button type="button" class="agps-hbtn agps-exit" aria-label="خروج">' + ICON.out + '<span class="agps-exit-txt">خروج</span></button></div><div class="agps-logo"><img src="' + ROOT + 'assets/site/logo-t.png" alt="ألعاب أيمن"></div><div class="agps-head-end"></div></header>' +
            '<main class="agps-main"><div class="agps-page"><div class="agps-body"><div class="agps-grid">' + teams.map(card).join('') + '</div></div>' +
            '<div class="agps-actions"><button type="button" class="agps-start" disabled>' + esc(opt.startLabel || 'ابدأ المباراة') + ICON.next + '</button></div></div></main></div>');
        root.prepend(fx()); host.appendChild(root);
        var q = function (s) { return root.querySelector(s); }, toast = toaster(root), boxes = Array.from(root.querySelectorAll('.lob-team')), cells = boxes.map(function () { return new Map(); });
        function setTeam(i, t) { var b = boxes[i]; if (!b) return; t = Object.assign(teams[i], t || {});
            b.querySelector('.agps-card-title').textContent = t.name || ''; b.querySelector('.lob-kw').textContent = t.keyword || ''; b.querySelector('.lob-max').textContent = t.max || 100; }
        teams.forEach(function (t, i) { setTeam(i, t); });
        // عدد البطاقات بالصف من عرض كرت الفريق نفسه (نص الشاشة تقريباً)
        function perTeam(b) { var w = b.clientWidth || innerWidth / Math.max(1, teams.length); return w >= 1100 ? 3 : w >= 560 ? 2 : 1; }
        function layout() { boxes.forEach(function (b) { var g = b.querySelector('.lob-grid'); g.style.setProperty('--n', perTeam(b)); align(g); }); }
        function render(rosters) {
            boxes.forEach(function (b, i) {
                var list = (rosters && rosters[i]) || [], m = cells[i], grid = b.querySelector('.lob-grid'), ids = new Set(list.map(function (p) { return String(p.id); }));
                m.forEach(function (e, id) { if (!ids.has(id)) { e.remove(); m.delete(id); } });
                list.forEach(function (p) { var id = String(p.id), e = m.get(id); if (!e) { e = lobbyCard(p, opt.alt ? opt.alt(p) : null); m.set(id, e); } grid.appendChild(e); if (e.fit) e.fit(); });
                b.querySelector('.lob-empty').hidden = list.length > 0; grid.hidden = !list.length; b.querySelector('.lob-count').textContent = list.length;
            });
            layout();
        }
        q('.agps-start').onclick = function () { if (opt.onStart) opt.onStart(); };
        q('.agps-exit').onclick = function () { if (opt.onExit) opt.onExit(); };
        boxes.forEach(function (b, i) { b.querySelector('.lob-grid').onclick = function (e) { var k = e.target.closest('[data-kick]'); if (k && opt.onKick) opt.onKick(k.dataset.kick, i); }; });
        addEventListener('resize', function () { if (!root.hidden) layout(); });
        return {
            root: root, render: render, toast: toast, setTeam: setTeam,
            setStart: function (on) { q('.agps-start').disabled = !on; },
            show: function (on) { root.hidden = !on; if (on) layout(); }
        };
    }

    // ---------- شاشة الفوز
    /**
     * opt: { host, game, onAgain, onNew, onExit, againLabel, newLabel }
     * ترجع { show({player, alt, total, line3}), setPoints(v), hide(), root }.
     *   player: { id, name, avatar, winCard, winVideo }   v: 'pending' | رقم | {qualified:false, minPlayers, minMinutes} | null
     */
    function mountWin(opt) {
        var host = opt.host || document.body;
        var bg = el('<div class="ws-bg" hidden></div>'), root = el('<div class="ws-ov" role="dialog" aria-modal="true" hidden><div class="ws-in">' +
            '<div class="ws-vid" hidden></div><h2 class="ws-title"><span class="ws-mvp" dir="ltr">MVP</span><span class="ws-game"></span></h2><div class="ws-who"></div>' +
            '<div class="wb-bar"><button class="wb-again" type="button">' + ICON.again + esc(opt.againLabel || 'إعادة بنفس اللاعبين') + '</button>' +
            '<button class="wb-new" type="button">' + esc(opt.newLabel || 'مباراة جديدة') + ICON.next + '</button>' +
            '<button class="wb-exit" type="button">' + ICON.out.replace('<svg ', '<svg width="18" height="18" ') + 'خروج</button></div></div></div>');
        bg.appendChild(fx()); host.appendChild(bg); host.appendChild(root);
        var q = function (s) { return root.querySelector(s); }, cur = null, pts = null;
        q('.ws-game').textContent = opt.game || '';
        q('.wb-again').onclick = function () { if (opt.onAgain) opt.onAgain(); };
        q('.wb-new').onclick = function () { if (opt.onNew) opt.onNew(); };
        q('.wb-exit').onclick = function () { if (opt.onExit) opt.onExit(); };
        if (!opt.onAgain) { q('.wb-again').hidden = true; q('.wb-bar').classList.add('two'); }
        function render(fresh) {
            if (!cur) return; var p = cur.player, W = AGP.winCard, own = { name: p.name, avatarUrl: p.avatar || cur.alt || null, winCard: p.winCard }, w = pts === 'pending', n = typeof pts === 'number', box = q('.ws-who');
            var line = w ? 'جارٍ احتساب النقاط' : n ? '+' + pts + ' نقطة' : pts ? 'النقاط للمباراة اللي فيها ' + pts.minPlayers + ' لاعبين وتطول ' + pts.minMinutes + ' دقائق على الأقل' : 'النقاط للحسابات الموثّقة في الموقع';
            var card = W && p.winCard && W.canShow(own), html = card ? W.renderHtml(own, [line, cur.line2 || ('المركز الأول من ' + (cur.total || 1) + ' لاعب'), opt.game || ''], { pop: false })
                : '<b' + (n ? ' class="num"' : '') + '>' + (w ? '…' : n ? esc(line) : '—') + '</b><span class="ws-dot">·</span>' + esc(w || !n ? line : 'تظهر في بروفايلك');
            if (!fresh) { var t = box.querySelector(card ? '.ws-own' : '.ws-pts'); if (t) { t.innerHTML = html; return; } }
            var src = p.avatar || cur.alt || '';
            box.innerHTML = card ? '<div class="ws-own">' + html + '</div>' : '<div class="ws-ring pop"><div class="ws-seal"><span class="ws-av"><span class="ws-av-in">' + esc(initials(p.name, 2)) + (src ? '<img src="' + esc(src) + '" alt="" referrerpolicy="no-referrer">' : '') + '</span></span><span class="ws-rank" dir="ltr">#1</span></div><b class="ws-name">' + esc(p.name) + '</b><div class="ws-pts">' + html + '</div></div>';
            var im = box.querySelector('.ws-av img'); if (im) im.onerror = function () { if (p.avatar && cur.alt && im.src !== cur.alt) im.src = cur.alt; else im.remove(); };
        }
        /** الشاشة القصيرة: بطاقة الفوز أو الحلقة تصغر بقد الزايد، فالأزرار تبقى باينة بدون سكرول. */
        function fit() {
            if (root.hidden) return; var c = q('.ws-own'), r = q('.ws-ring'); if (c) c.style.width = ''; if (r) r.style.removeProperty('--seal');
            var x = root.scrollHeight - root.clientHeight; if (x <= 0) return;
            if (c) c.style.width = Math.max(96, Math.floor(c.offsetWidth * (1 - (x + 2) / c.offsetHeight))) + 'px'; else if (r) r.style.setProperty('--seal', Math.max(110, r.firstChild.offsetWidth - x - 2) + 'px');
        }
        function video(url) {   // يحاول بالصوت، ولو منعه المتصفح يكمل بدون صوت
            var b = q('.ws-vid'); b.textContent = ''; b.hidden = !url; if (!url) return;
            var v = document.createElement('video'); v.loop = v.playsInline = true; v.src = url; v.onerror = function () { b.hidden = true; fit(); }; b.append(v);
            var r = v.play(); if (r && r.catch) r.catch(function () { v.muted = true; v.play().catch(function () { }); });
        }
        addEventListener('resize', fit);
        return {
            root: root,
            show: function (o) { cur = o; pts = o.points === undefined ? null : o.points; root.hidden = bg.hidden = false; root.scrollTop = 0; render(true); video(o.player.winVideo || null); fit(); },
            setPoints: function (v) { pts = v; render(false); fit(); },
            hide: function () { root.hidden = bg.hidden = true; video(null); cur = null; },
            isOpen: function () { return !root.hidden; }
        };
    }

    /**
     * نقاط المنصة بنهاية المباراة (قاعدة CLAUDE.md). players: كل المشاركين [{id,name}]، winnerIds: الفائزين.
     * cb(v) بقيمة نقاط الفائز الأول: 'pending' أول، ثم رقم، أو {qualified:false,...}، أو null.
     */
    // ---------- شاشة فوز الفريق (ألعاب الفرق): اسم الفريق الفايز كبير بلونه، بطاقات الفوز للي يملكونها، ودوائر لباقي اللاعبين
    /**
     * opt: { host, game, onAgain, onNew, onExit, againLabel, newLabel }
     * show({ team:{name, color} | null (تعادل), players:[{id, name, avatar, winCard}], mvpId, points, line, sub (سطر قبل العدد، مثل سبب الفوز) })
     *   مباريات البثين (js/agp-challenge-win.js): streamer:{name, tiktok, avatar} يطلع فوق بصورته الكبيرة، scoreHtml بدل سطر النقاط،
     *   p.value + unit(n) رقم كل لاعب (أهداف/نقاط) تحت اسمه، reward:{href} كود جائزة الفوز المغبّش.
     *   opt: exitLabel لنص زر الخروج، وبدون onNew يطلع زر الخروج لحاله.
     * ترجع { root, show, setPoints(v), hide(), isOpen() }.
     */
    function mountTeamWin(opt) {
        var host = opt.host || document.body;
        var bg = el('<div class="ws-bg" hidden></div>'), root = el('<div class="ws-ov tw-ov" role="dialog" aria-modal="true" hidden><div class="ws-in tw-in">' +
            '<div class="tw-hero" hidden></div><div class="tw-game"></div><div class="tw-team"></div><div class="tw-meta"></div><div class="tw-cards"></div><div class="tw-grid"></div><div class="tw-rw" hidden></div>' +
            '<div class="wb-bar"><button class="wb-again" type="button">' + ICON.again + esc(opt.againLabel || 'إعادة بنفس اللاعبين') + '</button>' +
            '<button class="wb-new" type="button">' + esc(opt.newLabel || 'مباراة جديدة') + ICON.next + '</button>' +
            '<button class="wb-exit" type="button">' + ICON.out.replace('<svg ', '<svg width="18" height="18" ') + esc(opt.exitLabel || 'خروج') + '</button></div></div></div>');
        bg.appendChild(fx()); host.appendChild(bg); host.appendChild(root);
        var q = function (s) { return root.querySelector(s); }, cur = null, pts = null;
        q('.tw-game').textContent = opt.game || '';
        q('.wb-again').onclick = function () { if (opt.onAgain) opt.onAgain(); };
        q('.wb-new').onclick = function () { if (opt.onNew) opt.onNew(); };
        q('.wb-exit').onclick = function () { if (opt.onExit) opt.onExit(); };
        if (!opt.onAgain) { q('.wb-again').hidden = true; q('.wb-bar').classList.add('two'); }
        if (!opt.onNew) { q('.wb-new').hidden = true; q('.wb-bar').classList.add('one'); }
        function ptsText() {
            return pts === 'pending' ? 'جارٍ احتساب النقاط' : typeof pts === 'number' ? '<b>+' + pts + '</b> نقاط لكل لاعب'
                : pts ? 'النقاط للمباراة اللي فيها ' + pts.minPlayers + ' لاعبين وتطول ' + pts.minMinutes + ' دقائق على الأقل' : 'النقاط للحسابات الموثّقة في الموقع';
        }
        function meta() { if (!cur) return; var n = cur.players.length;
            if (cur.scoreHtml != null) { q('.tw-meta').innerHTML = '<span class="tw-score">' + cur.scoreHtml + '</span><span class="tw-sep">·</span><b>' + n + '</b> لاعب بالفريق'; return; }
            q('.tw-meta').innerHTML = (cur.sub ? esc(cur.sub) + ' · ' : '') + (cur.team ? '<b>' + n + '</b> لاعب فازوا · ' + ptsText() : esc(cur.line || 'ما فيه فريق فاز')); }
        // كل بطاقة تاخذ مساحة زخارفها الطالعة برا حدودها، وتصغر لين يوسع الصف، فما تتراكب
        function fitCards() {
            var cs = Array.from(root.querySelectorAll('.tw-cw'));
            cs.forEach(function (cw) { cw.style.padding = '0'; var r = cw.getBoundingClientRect(), L = r.left, R = r.right, T = r.top, B = r.bottom;
                cw.querySelectorAll('*').forEach(function (e) { var b = e.getBoundingClientRect(); if (!b.width || !b.height) return; L = Math.min(L, b.left); R = Math.max(R, b.right); T = Math.min(T, b.top); B = Math.max(B, b.bottom); });
                cw.style.padding = Math.ceil(r.top - T) + 'px ' + Math.ceil(R - r.right) + 'px ' + Math.ceil(B - r.bottom) + 'px ' + Math.ceil(r.left - L) + 'px'; });
            return cs;
        }
        function fit() {
            if (root.hidden || !cur) return; var w = innerWidth, cs = fitCards(), k = 0, min = w < 560 ? 62 : 84;
            while (cs.length && k++ < 14 && cs.some(function (c) { return c.offsetTop !== cs[0].offsetTop; })) {
                var v = parseFloat(root.style.getPropertyValue('--wc')) * .9; if (v < min) break; root.style.setProperty('--wc', Math.round(v) + 'px'); cs = fitCards(); }
        }
        function render() {
            if (!cur) return; var W = AGP.winCard, w = innerWidth, h = innerHeight, t = cur.team, col = (t && t.color) || '#a78bfa';
            root.style.setProperty('--tc', col);
            q('.tw-team').textContent = t ? t.name : 'تعادل!';
            var S = cur.streamer, hero = q('.tw-hero');
            hero.hidden = !S; root.classList.toggle('tw-has-hero', !!S);
            hero.innerHTML = S ? '<div class="tw-hero-pic"><span class="tw-crown" aria-hidden="true">👑</span><span class="tw-hero-ring"><i>' + esc(initials(S.name, 2)) +
                (S.avatar ? '<img src="' + esc(S.avatar) + '" alt="" referrerpolicy="no-referrer" onerror="this.remove()">' : '') + '</i></span></div>' +
                '<div class="tw-hero-txt"><span class="tw-hero-tag">الستريمر الفائز</span><b class="tw-hero-name">' + esc(S.name) + '</b>' + (S.tiktok ? '<bdi class="tw-hero-at">@' + esc(S.tiktok) + '</bdi>' : '') + '</div>' : '';
            var rw = q('.tw-rw'); rw.hidden = !cur.reward;
            rw.innerHTML = cur.reward ? '<div class="t"><b>🎁 جائزة الفوز: كود إطار لفريقك</b><small>الكود مخفي عن البث. افتحه من بروفايلك وانسخه للاعبين — لازم يكون عندهم حساب بالموقع مربوط بتيك توك، ويستردونه من بروفايلهم ← «استرداد كود».</small>' +
                '<span class="code" aria-hidden="true">AGP-XXXX-XXXX</span></div><a href="' + esc(cur.reward.href) + '" target="_blank" rel="noopener">اذهب لكشف كود الاسترداد</a>' : '';
            var owners = [], rest = [];
            cur.players.forEach(function (p) { var own = { id: p.id, name: p.name, avatarUrl: p.avatar || null, winCard: p.winCard || null };
                (W && p.winCard && W.canShow(own) ? owners : rest).push(p); });
            // نجم المباراة أول واحد
            var mv = function (a, b) { return (b.id === cur.mvpId) - (a.id === cur.mvpId); }; owners.sort(mv); rest.sort(mv);
            var cols = w < 560 ? 4 : w < 900 ? 5 : rest.length > 12 ? 9 : 6, rows = Math.max(1, Math.ceil(rest.length / cols));
            var wc = Math.round(Math.max(w < 560 ? 66 : 84, Math.min(w < 560 ? (w - 40) / Math.max(1, owners.length) / 1.4 : 120, h * (w < 560 ? .1 : .12))));
            var av = Math.round(Math.max(48, Math.min(84, w < 560 ? (w - 40) / cols - 38 : 84, (h * .25) / rows - 34)));
            root.style.setProperty('--cols', cols); root.style.setProperty('--av', av + 'px'); root.style.setProperty('--cw', (av + (w < 560 ? 26 : 40)) + 'px'); root.style.setProperty('--wc', wc + 'px');
            var line = typeof pts === 'number' ? '+' + pts + ' نقاط' : 'فوز ' + (t ? t.name : '');
            q('.tw-cards').innerHTML = owners.map(function (p) {
                return '<div class="tw-cw' + (p.id === cur.mvpId ? ' mvp' : '') + '">' + W.renderHtml({ id: p.id, name: p.name, avatarUrl: p.avatar || null, winCard: p.winCard }, [line, opt.game || ''], { silent: true, basePath: ROOT }) + '</div>';
            }).join('');
            q('.tw-cards').hidden = !owners.length;
            q('.tw-grid').innerHTML = rest.map(function (p) {
                return '<div class="tw-p' + (p.id === cur.mvpId ? ' mvp' : '') + '"><span class="tw-ring"><i>' + esc(initials(p.name, 2)) + (p.avatar ? '<img src="' + esc(p.avatar) + '" alt="" referrerpolicy="no-referrer" onerror="this.remove()">' : '') + '</i>' +
                    (p.id === cur.mvpId ? '<span class="tw-badge">MVP</span>' : '') + '</span><span class="tw-nm">' + esc(p.name) + '</span>' +
                    (p.value != null ? '<span class="tw-v' + (p.value ? '' : ' zero') + '"><b>' + p.value + '</b> ' + esc(cur.unit ? cur.unit(p.value) : '') + '</span>' : '') + '</div>';
            }).join('');
            meta(); fit(); setTimeout(fit, 600);
        }
        addEventListener('resize', function () { if (!root.hidden) render(); });
        return {
            root: root,
            show: function (o) { cur = o; pts = o.points === undefined ? null : o.points; root.hidden = bg.hidden = false; root.scrollTop = 0; render(); },
            setPoints: function (v) { var was = typeof pts === 'number'; pts = v; if (typeof v === 'number' && !was) render(); else meta(); },
            hide: function () { root.hidden = bg.hidden = true; cur = null; },
            isOpen: function () { return !root.hidden; }
        };
    }

    // نقاط الفايز من رد الخادم: رقم (النقاط المضافة) · {minPlayers,minMinutes} (المباراة ما تنحسب) · null
    function awarded(r, winnerIds) {
        var us = (winnerIds || []).map(function (id) { return String(id || '').slice(7); }), w = r && r.success && Array.isArray(r.awarded) ? r.awarded.find(function (a) { return us.indexOf(a.tiktokUsername) >= 0; }) : null;
        return w ? w.added : r && r.qualified === false ? r : null;
    }
    /**
     * للعبة اللي ترسل نقاطها بنفسها (AGPAuth.reportMatchPoints): نراقب الإرسال ونعطي شاشة الفوز النتيجة،
     * بدون ما نلمس كود النقاط باللعبة. cb('pending') ثم cb(نقاط الفايز | null).
     */
    function watchPoints(cb) {
        var A = window.AGPAuth; if (!A || typeof A.reportMatchPoints !== 'function' || A.__agpsWatched) return;
        var f = A.reportMatchPoints; A.__agpsWatched = true;
        A.reportMatchPoints = function (o) {
            var r = f.apply(A, arguments), real = o && Array.isArray(o.players) && o.players.some(function (p) { return String(p && p.id).indexOf('tiktok:') === 0; });
            cb(real ? 'pending' : null);
            Promise.resolve(r).then(function (res) { cb(real ? awarded(res, o.winnerIds) : null); }, function () { cb(null); });
            return r;
        };
    }

    function reportPoints(players, winnerIds, startedAt, teamGame, cb) {
        var real = players.filter(function (x) { return String(x.id).indexOf('tiktok:') === 0; }), A = window.AGPAuth;
        if (!real.length || !A || typeof A.reportMatchPoints !== 'function') { cb && cb(null); return; }
        cb && cb('pending');
        try {
            A.reportMatchPoints({ players: real.map(function (x) { return { id: x.id, name: x.name }; }), winnerIds: winnerIds, teamGame: !!teamGame, durationMs: Math.round(Date.now() - startedAt) })
                .then(function (r) { cb && cb(awarded(r, winnerIds)); }, function () { cb && cb(null); });
        } catch (e) { cb && cb(null); }
    }

    /* شاشة الفوز الموحّدة فوق شاشة فوز قديمة تبقى شغّالة (للألعاب المبنية على agp-game-shell.js وأمثالها):
     * القديمة تنرسم كاملة بأزرارها (التحكم عن بعد يعتمد عليها) لكن تنخفي بصرياً، وأزرار الموحّدة تضغط أزرارها.
     * mirrorWin({ overlay, game, again, neu, exit (id زر أو عنصر — again اختياري), team:{name,color}|null,
     *             player:{id,name,avatar,winCard,winVideo} | players:[...] , total, points, line2, sub, mvpId })
     * لو انقفلت القديمة (display:none، مثلاً من التحكم عن بعد) تنقفل الموحّدة معها. */
    function mirrorWin(o) {
        var ov = o.overlay; if (!ov) return null;
        var M = ov.__agpsMirror;
        if (!M) {
            var host = document.body.appendChild(el('<div class="agps-mirror" style="position:relative;z-index:100000"></div>'));
            M = ov.__agpsMirror = { host: host, one: null, team: null, o: null };
            var press = function (k) { var b = M.o && M.o[k]; b = typeof b === 'string' ? document.getElementById(b) : b; if (b) b.click(); };
            M.close = function () { if (M.one) M.one.hide(); if (M.team) M.team.hide(); ov.style.visibility = ''; };
            M.h = function () { return { host: host, game: M.o.game, onAgain: function () { M.close(); press('again'); }, onNew: function () { M.close(); press('neu'); }, onExit: function () { press('exit'); } }; };
            new MutationObserver(function () { if (getComputedStyle(ov).display === 'none') M.close(); }).observe(ov, { attributes: true, attributeFilter: ['style', 'class', 'hidden'] });
        }
        M.o = o;
        var h = M.h(); if (!o.again) h.onAgain = null;
        ov.style.visibility = 'hidden';
        Array.prototype.forEach.call(ov.querySelectorAll('video,audio'), function (v) { try { v.pause(); v.muted = true; } catch (e) { } });
        if (o.players && o.players.length > 1) {
            if (M.one) M.one.hide(); if (!M.team) M.team = mountTeamWin(h);
            M.team.show({ team: o.team || { name: 'الفائزون', color: '#a78bfa' }, players: o.players, mvpId: o.mvpId || null, points: o.points, sub: o.sub || null });
            return M.team;
        }
        if (M.team) M.team.hide(); if (!M.one) M.one = mountWin(h);
        M.one.show({ player: o.player || o.players[0], total: o.total, points: o.points, line2: o.line2 });
        return M.one;
    }

    window.AGPScreens = {
        mirrorWin: mirrorWin, awarded: awarded,
        esc: esc, el: el, fx: fx, askExit: askExit, toaster: toaster, perRow: perRow, lobbyCard: lobbyCard, alignLobby: align,
        settingsGrid: settingsGrid, mountSettings: mountSettings, mountLobby: mountLobby, mountTeamLobby: mountTeamLobby, mountWin: mountWin, mountTeamWin: mountTeamWin, reportPoints: reportPoints, watchPoints: watchPoints, ROOT: ROOT
    };
}());
