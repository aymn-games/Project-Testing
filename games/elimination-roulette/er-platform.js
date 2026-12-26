/**
 * روليت الإقصاء — ربط شاشات اللعبة (.dc.html) بالمنصة.
 *
 * الشاشات الثلاث (index.html الإعدادات، lobby.html اللوبي، game.html
 * اللعبة) منقولة من ملفات التصميم المعتمدة وتشتغل عبر support.js.
 * هذا الملف هو طبقة الربط الوحيدة بينها وبين المنصة:
 *  - حالة الاتصال بالبث: من الاتصال الموثّق المحفوظ بمكتبة الألعاب
 *    (games.html → localStorage 'agp:agp-stream-connection').
 *  - الشات: AGP.streamConnector + adapters/agp-tiktok-adapter.js
 *    (الحدث 'stream:commentReceived').
 *  - الهدايا (الرجوع عن طريق الدعم): الحدث 'stream:giftReceived' +
 *    أيقونات الهدايا الحقيقية المشتركة (assets/tiktok-gifts).
 *  - بيانات اللاعبين (id/صورة/إطار/بطاقة إقصاء/فيديو فوز) تُحفظ بـ
 *    'er2-players' بجانب 'er2-roster' (أسماء فقط، كما في عقد البيانات).
 *  - بطاقة اللاعب صاحب الإطار: ER.frameCard() عبر AGP.playerCard المشترك.
 *  - بطاقة الإقصاء المملوكة: ER.elimCard() عبر AGP.elimCard المشترك.
 * يحتاج تحميل ملفات js/agp-*.js + الأدابتر + auth/auth-client.js +
 * js/agp-player-card.js قبله.
 */
(function () {
    'use strict';

    var AGP = window.AymanGamesPlatform || {};
    var STREAM_CONNECTION_STORAGE_KEY = 'agp:agp-stream-connection';

    function readJSON(key, fallback) {
        try {
            var raw = localStorage.getItem(key);
            return raw ? JSON.parse(raw) : fallback;
        } catch (e) { return fallback; }
    }
    function writeJSON(key, value) {
        try { localStorage.setItem(key, JSON.stringify(value)); } catch (e) {}
    }

    function getSavedConnection() {
        var data = readJSON(STREAM_CONNECTION_STORAGE_KEY, null);
        return data && typeof data.username === 'string' && data.username ? data : null;
    }

    // تطبيع النص قبل المقارنة — كلمة الدخول ورقم اللاعب بالشات.
    // التشكيل والتطويل والرموز غير المرئية والترقيم · أ إ آ ٱ ← ا · ة ← ه · ى ← ي · ؤ ← و · ئ ← ي · حذف ء
    // الحروف الفارسية (ی ک ہ) · الأرقام العربية والفارسية · "ال" أول كل كلمة · المسافات · تكرار الحرف.
    function norm(s) {
        // الأرقام العربية/الفارسية تتحول قبل حذف التشكيل (مداها داخل مدى التشكيل ً-ٰ فكانت تنحذف)
        return String(s == null ? '' : s).normalize('NFKC').trim()
            .replace(/[٠-٩]/g, function (d) { return String(d.charCodeAt(0) - 0x0660); })
            .replace(/[۰-۹]/g, function (d) { return String(d.charCodeAt(0) - 0x06F0); })
            .replace(/[ً-ٰٟۖ-ۭـ]/g, '').replace(/[​-‏‪-‮⁦-⁩﻿]/g, '')
            .replace(/[أإآٱٲٳ]/g, 'ا').replace(/[ةۃہە]/g, 'ه')
            .replace(/[ىیېۍ]/g, 'ي').replace(/ؤ/g, 'و').replace(/ئ/g, 'ي').replace(/ء/g, '').replace(/ک/g, 'ك')
            .toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, '')
            .split(/\s+/).map(function (w) { return w.replace(/^ال/, ''); }).join('')
            .replace(/(\p{L})\1+/gu, '$1');
    }

    /** رقم لاعب مكتوب بالشات (أرقام عربية/فارسية/إنجليزية، مع مسافات أو رموز حوله) أو null. */
    function chatNumber(text) {
        var t = String(text == null ? '' : text).normalize('NFKC').trim()
            .replace(/[٠-٩]/g, function (d) { return String(d.charCodeAt(0) - 0x0660); })
            .replace(/[۰-۹]/g, function (d) { return String(d.charCodeAt(0) - 0x06F0); })
            .replace(/[^\d]/g, '');
        if (!t || t.length > 4 || String(text).replace(/[\s\d٠-٩۰-۹#.\-]/g, '').length) return null;
        var n = parseInt(t, 10);
        return n > 0 ? n : null;
    }

    /**
     * بطاقة لاعب بإطاره من المنصة (عنصر React يُمرَّر للقالب) — تُرسم عبر
     * AGP.playerCard.renderHtml(showFrame) المشترك مع باقي الألعاب، ويُحسب
     * حجمها من عرض الخانة الفعلي حتى تتوافق مع شبكة بطاقات اللوبي.
     * onKick (اختياري): زر الإقصاء × داخل حدود الإطار نفسه على الطرف
     * الداخلي للوح الاسم (يُقاس موضع اللوح بعد الرسم بكل إطار).
     * ارتفاع البطاقة المؤطّرة ثابت 100px (LOBBY_CARD_HEIGHT_PX في
     * js/agp-player-card.js) والإطار يتوسّط داخله.
     */
    var FRAME_CARD_HEIGHT = 100; // نفس LOBBY_CARD_HEIGHT_PX في js/agp-player-card.js
    var FRAME_CARD_WIDTH_RATIO = 4.96; // عرض البطاقة ≈ 4.95 × حجم الصورة (basicCardTotalWidth)
    var X_SIZE = 24; // مساحة زر × داخل لوح الاسم
    var X_GAP = 0; // زر الحذف برا الإطار ملتصق بنهايته
    var TAB_W = 26, TAB_H = 46; // لسان الحذف (برا الإطار): عرضه وطوله
    // ارتفاع صف البطاقة باللوبي الكبير (يتبع العرض) — لوح الاسم بنصه دائماً
    function rowH(w) { return Math.max(64, Math.round(w * 0.29)); }
    /**
     * صفوف اللوبي الكبير: كل بطاقة تعلن كم تطلع فوق خط الاسم (data-er-a) وتحته (data-er-b)،
     * وهنا ياخذ كل صف ارتفاعه من أطول بطاقة فيه — فالإطار الطويل (لهب، تاج...) ما يركب على
     * الصف اللي فوقه أو تحته، وخط الأسماء يبقى واحد بالصف. القيم تنحط كمتغيرات CSS على
     * الخانة (--ra فوق الخط، --rowh ارتفاع الصف) والبطاقات تقراها.
     */
    function alignLobbyRows(grid) {
        if (!grid) return;
        var cells = Array.prototype.filter.call(grid.children, function (c) { return c.querySelector('[data-er-a]'); });
        var n = Math.max(1, getComputedStyle(grid).gridTemplateColumns.split(' ').filter(Boolean).length);
        for (var i = 0; i < cells.length; i += n) {
            var row = cells.slice(i, i + n), A = 0, B = 0;
            row.forEach(function (c) { var m = c.querySelector('[data-er-a]'); A = Math.max(A, +m.dataset.erA || 0); B = Math.max(B, +m.dataset.erB || 0); });
            row.forEach(function (c) {
                if (c.style.getPropertyValue('--ra') !== A + 'px') c.style.setProperty('--ra', A + 'px');
                if (c.style.getPropertyValue('--rowh') !== (A + B) + 'px') c.style.setProperty('--rowh', (A + B) + 'px');
            });
        }
    }
    // يراقب شبكات اللوبي ([data-er-lobby-grid]) ويعيد ترتيب صفوفها مع أي إضافة/حذف/قياس/تغيير مقاس
    var _alignQueued = false;
    function queueAlign() {
        if (_alignQueued) return; _alignQueued = true;
        requestAnimationFrame(function () { _alignQueued = false; document.querySelectorAll('[data-er-lobby-grid]').forEach(alignLobbyRows); });
    }
    function watchLobbyRows() {
        if (watchLobbyRows.on || !window.MutationObserver) return; watchLobbyRows.on = true;
        new MutationObserver(queueAlign).observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['data-er-a', 'data-er-b'] });
        addEventListener('resize', queueAlign); queueAlign();
    }
    var _FrameCard = null;
    // opts.autoHeight: ارتفاع البطاقة يتبع عرضها (اللوبي الكبير) بدل الارتفاع الثابت.
    function frameCard(player, onKick, opts) {
        var React = window.React;
        if (!React || !AGP.playerCard) return null;
        if (!_FrameCard) {
            _FrameCard = function (props) {
                var ref = React.useRef(null), boxRef = React.useRef(null);
                var st = React.useState(0), w = st[0], setW = st[1];
                var xs = React.useState(null), xPos = xs[0], setXPos = xs[1];
                // اللوبي الكبير: كل البطاقات بنفس الارتفاع، ولوح الاسم بكل إطار ينحط بنص هالارتفاع بالضبط —
                // فما فيه إطار ينزل تحت أو يرتفع فوق؛ الزخارف بس تطلع برا الحدود.
                var ms = React.useState(null), mTop = ms[0], setMTop = ms[1]; // mTop هنا: بُعد خط الاسم عن أعلى البطاقة
                var es = React.useState(null), ext = es[0], setExt = es[1]; // كم تطلع البطاقة فوق خط الاسم وتحته
                React.useLayoutEffect(function () {
                    var node = ref.current;
                    if (!node) return;
                    var measure = function () { setW(Math.floor(node.clientWidth)); };
                    measure();
                    if (!window.ResizeObserver) return;
                    var ro = new ResizeObserver(measure);
                    ro.observe(node);
                    return function () { ro.disconnect(); };
                }, []);
                // خط الاسم يتبع ارتفاع لوح الاسم بكل إطار، ثم الأسماء الطويلة تتحرك داخل اللوح (fitAllNames).
                React.useEffect(function () {
                    if (!w || !ref.current) return;
                    var plates = ref.current.querySelectorAll('[data-agp-pcard-name="1"]');
                    // إطار يحدد مكان × بنفسه (kickPos بقالب الإطار): اللوح ياخذ عرضه كامل.
                    var mark = ref.current.querySelector('[data-agp-pcard-kick="1"]');
                    // outside: زر الحذف برا الإطار ملاصق لنهايته (اللوبي الكبير)، فاللوح ياخذ عرضه كامل.
                    var outside = !!props.autoHeight;
                    for (var i = 0; i < plates.length; i++) {
                        var ph = plates[i].clientHeight;
                        if (ph) { plates[i].style.fontSize = Math.max(9, Math.min(22, Math.round(ph * 0.65))) + 'px'; plates[i].style.lineHeight = '1.2'; }
                        // مساحة × تُقتطع من عرض اللوح نفسه حتى الاسم وحركته ما يدخلون تحت ×
                        if (props.onKick && !mark && !outside) { var pl = plates[i]; if (!pl.dataset.w) pl.dataset.w = pl.style.width; pl.style.width = 'calc(' + pl.dataset.w + ' - ' + X_SIZE + 'px)'; }
                    }
                    AGP.playerCard.fitAllNames(ref.current);
                    if (outside && plates[0] && boxRef.current) {
                        var bb = boxRef.current.getBoundingClientRect(), rr = plates[0].getBoundingClientRect();
                        var cy = Math.round(rr.top - bb.top + rr.height / 2), cr = boxRef.current.firstChild.getBoundingClientRect();
                        if (cy !== mTop) setMTop(cy);
                        var half = rowH(w) / 2, ea = Math.round(Math.max(half, cy - (cr.top - bb.top))), eb = Math.round(Math.max(half, cr.bottom - bb.top - cy));
                        if (!ext || ext.a !== ea || ext.b !== eb) setExt({ a: ea, b: eb });
                    }
                    if (props.onKick && plates[0] && boxRef.current) {
                        var b = boxRef.current.getBoundingClientRect(), r = plates[0].getBoundingClientRect();
                        var next = { left: Math.round(r.right - b.left), top: Math.round(r.top - b.top + r.height / 2 - X_SIZE / 2) };
                        if (outside) { var c = boxRef.current.firstChild.getBoundingClientRect(); next = { left: Math.round(c.right - b.left + X_GAP), top: Math.round(r.top - b.top + r.height / 2 - TAB_H / 2) }; }
                        else if (mark) { var m = mark.getBoundingClientRect(); next = { left: Math.round(m.left - b.left - X_SIZE / 2), top: Math.round(m.top - b.top - X_SIZE / 2) }; }
                        if (!xPos || xPos.left !== next.left || xPos.top !== next.top) setXPos(next);
                    }
                });
                var p = props.player;
                var H = props.autoHeight ? rowH(w) : FRAME_CARD_HEIGHT;
                var html = w ? AGP.playerCard.renderHtml(
                    { id: p.id, name: p.name, avatarUrl: p.avatar || null, frame: p.frame },
                    { showFrame: true, fullFrame: !!props.autoHeight, basePath: '../../', size: Math.max(20, Math.floor((props.autoHeight && props.onKick ? w - TAB_W - X_GAP : w) / FRAME_CARD_WIDTH_RATIO)) }
                ) : '';
                var h = React.createElement;
                var hov = React.useState(false), hover = hov[0], setHover = hov[1];
                var tab = !!props.autoHeight;
                var svgX = h('svg', { width: 12, height: 12, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 2.6, strokeLinecap: 'round', 'aria-hidden': true },
                    h('line', { x1: 6, y1: 6, x2: 18, y2: 18 }), h('line', { x1: 18, y1: 6, x2: 6, y2: 18 }));
                // لسان الإقصاء: قطعة ملتصقة بنهاية الإطار من برا، فيها أيقونة «شخص −»، تتلوّن أحمر وتطلع لبرا شوي عند التمرير
                var svgOut = h('svg', { width: 16, height: 16, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 2.2, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true },
                    h('circle', { cx: 9, cy: 8, r: 3.6 }), h('path', { d: 'M2.5 20c.6-3.6 3.3-5.6 6.5-5.6s5.9 2 6.5 5.6' }), h('line', { x1: 16.5, y1: 11, x2: 22, y2: 11 }));
                var kick = props.onKick && xPos ? h('button', {
                    key: 'x', type: 'button', 'aria-label': 'إقصاء ' + p.name, title: 'إقصاء', onClick: props.onKick,
                    onMouseEnter: function () { setHover(true); }, onMouseLeave: function () { setHover(false); },
                    style: tab ? { position: 'absolute', top: xPos.top, left: xPos.left, zIndex: 10, width: TAB_W, height: TAB_H, boxSizing: 'border-box', padding: '0 2px 0 0',
                        borderRadius: '4px 14px 14px 4px', border: '1px solid rgba(248,113,113,' + (hover ? '.7' : '.32') + ')', borderLeft: 'none',
                        background: hover ? 'linear-gradient(90deg, #991b1b, #ef4444)' : 'linear-gradient(90deg, rgba(10,9,15,.92), rgba(40,16,24,.9))',
                        boxShadow: 'inset -1px 0 0 rgba(255,255,255,.08), 4px 6px 14px rgba(0,0,0,.5)' + (hover ? ', 6px 0 18px rgba(239,68,68,.45)' : ''),
                        color: hover ? '#fff' : '#fca5a5', cursor: 'pointer', display: 'grid', placeItems: 'center',
                        transform: hover ? 'translateX(3px)' : 'none', transition: 'background .2s, box-shadow .2s, color .2s, transform .2s, border-color .2s' }
                    : { position: 'absolute', top: xPos.top, left: xPos.left, zIndex: 10, width: X_SIZE, height: X_SIZE, boxSizing: 'border-box', padding: 0,
                        borderRadius: 8, border: '1px solid rgba(248,113,113,' + (hover ? '.6' : '.35') + ')',
                        background: hover ? 'rgba(127,29,29,.82)' : 'rgba(12,10,18,.78)',
                        boxShadow: 'inset 0 1px 0 rgba(255,255,255,.12), 0 4px 12px rgba(0,0,0,.45)',
                        color: hover ? '#fff' : '#fca5a5', cursor: 'pointer', display: 'grid', placeItems: 'center',
                        transition: 'background .2s, border-color .2s, color .2s' }
                }, tab ? svgOut : svgX) : null;
                return h('div', {
                    ref: ref, 'data-er-a': props.autoHeight && ext ? ext.a : undefined, 'data-er-b': props.autoHeight && ext ? ext.b : undefined,
                    style: { width: '100%', minWidth: 0, height: props.autoHeight ? 'var(--rowh, ' + H + 'px)' : H, display: 'flex', justifyContent: 'center', alignItems: props.autoHeight ? 'flex-start' : 'center', direction: 'ltr', overflow: 'visible' }
                }, h('div', { ref: boxRef, style: { position: 'relative', lineHeight: 0, marginTop: props.autoHeight ? (mTop == null ? 0 : 'calc(var(--ra, ' + (H / 2) + 'px) - ' + mTop + 'px)') : 0, visibility: props.autoHeight && mTop == null ? 'hidden' : 'visible', paddingRight: props.autoHeight && props.onKick ? TAB_W + X_GAP : 0 } }, [
                    h('div', { key: 'card', dangerouslySetInnerHTML: { __html: html } }),
                    kick
                ]));
            };
        }
        return React.createElement(_FrameCard, { key: 'fc-' + player.name, player: player, onKick: onKick, autoHeight: !!(opts && opts.autoHeight) });
    }

    /**
     * بطاقة الإقصاء المملوكة (js/agp-elim-card.js) كعنصر React — تظهر بدل
     * تبويب الإقصاء العادي فقط لو المُقصي يملك بطاقة مفعّلة.
     * actor/target: {name, avatarUrl, elimCard}. ترجع null لو ما يملك بطاقة.
     */
    // reason (اختياري): 'self' أقصى نفسه · 'timeout' طلع بانتهاء الوقت — شوف js/agp-elim-card.js.
    function elimCard(actor, target, key, reason) {
        var React = window.React;
        if (!React || !AGP.elimCard || !actor || !AGP.elimCard.canShow(actor)) return null;
        return React.createElement('div', { key: key || 'ec', style: { width: '100%', lineHeight: 0 }, dangerouslySetInnerHTML: { __html: AGP.elimCard.renderHtml(actor, target, reason ? { reason: reason } : null) } });
    }
    function hasElimCard(actor) {
        return !!(actor && AGP.elimCard && AGP.elimCard.canShow(actor));
    }

    /**
     * بطاقة الفوز المملوكة (js/agp-win-card.js) كعنصر React بعرض 240px —
     * تحل محل بطاقة الفائز العادية بنفس مكانها بشاشة الفوز، فقط لو الفائز
     * يملك بطاقة مفعّلة. player: {name, avatarUrl, winCard}. lines: أسطر
     * الكرت السفلي (الترتيب/النقاط). ترجع null لو ما يملك بطاقة.
     */
    function winCard(player, lines, key, width) {
        var React = window.React;
        if (!React || !AGP.winCard || !player || !AGP.winCard.canShow(player)) return null;
        // الحركة على الغلاف (مرة وحدة عند الظهور) — المحتوى يتحدّث بدونها لما توصل النقاط.
        return React.createElement('div', { key: key || 'wc', style: { width: width || 240, maxWidth: '100%', lineHeight: 0, animation: 'agpWinCardPop .55s cubic-bezier(.2,1.3,.4,1) both' }, dangerouslySetInnerHTML: { __html: AGP.winCard.renderHtml(player, lines, { pop: false }) } });
    }
    function hasWinCard(player) {
        return !!(player && AGP.winCard && AGP.winCard.canShow(player));
    }

    var _connected = false;
    function connect() {
        var saved = getSavedConnection();
        if (_connected || !saved || !AGP.streamConnector) return false;
        _connected = true;
        AGP.streamConnector.connect('tiktok', { username: saved.username });
        return true;
    }

    /** cb(payload) لكل تعليق من شات البث. ترجع دالة لإلغاء الاستماع. */
    function onComment(cb) {
        if (!AGP.events || typeof AGP.events.on !== 'function') return function () {};
        return AGP.events.on('stream:commentReceived', function (payload) {
            if (!payload || typeof payload.text !== 'string' || !payload.id) return;
            cb(payload);
        });
    }

    /** أول ضغطة من هدية متسلسلة (قبل ما يخلص التسلسل) — نفس شكل onGift، للرد الفوري. */
    function onGiftStart(cb) {
        if (!AGP.events || typeof AGP.events.on !== 'function') return function () {};
        return AGP.events.on('stream:giftStart', function (payload) {
            if (!payload || !payload.id) return;
            cb(payload);
        });
    }

    /** cb(payload) لكل هدية من البث ({id, name, giftName, ...}). ترجع دالة لإلغاء الاستماع. */
    function onGift(cb) {
        if (!AGP.events || typeof AGP.events.on !== 'function') return function () {};
        return AGP.events.on('stream:giftReceived', function (payload) {
            if (!payload || !payload.id) return;
            cb(payload);
        });
    }

    // أنواع الدعم = هدايا تيك توك الحقيقية المشتركة (assets/tiktok-gifts) بصورها.
    // GIFT_NAMES: أسماء الهدية كما يرسلها تيك توك (giftName) لو تختلف عن المعرّف.
    var GIFT_NAMES = {
        'ice-cream': ['Ice Cream Cone', 'Ice Cream'],
        'donut': ['Doughnut', 'Donut'],
        'finger-heart': ['Finger Heart'],
        'heart-in-your-hands-a': ['Heart In Your Hands', 'Heart in Your Hands'],
        'heart-in-your-hands-b': ['Heart In Your Hands', 'Heart in Your Hands'],
        'hand-hearts': ['Hand Hearts'],
        'drama-queen': ['Drama Queen'],
        'little-crown': ['Little Crown'],
        'music-note': ['Music Note'],
        'money-gun': ['Money Gun'],
        'sports-car': ['Sports Car'],
        'tiktok-universe': ['TikTok Universe', 'Universe'],
        'kings-scepter': ["King's Scepter", 'Kings Scepter', 'Scepter'],
        'hat-and-mustache': ['Hat and Mustache', 'Hat & Mustache'],
        'love-saudi': ['Love Saudi', 'I Love KSA', 'Love KSA'],
        'saudi-in-heart': ['Saudi in Heart', 'KSA in my heart'],
        'diving-with-whales': ['Diving with Whales', 'Whale diving']
    };
    function giftKey(s) { return String(s == null ? '' : s).toLowerCase().replace(/[^a-z0-9]/g, ''); }
    /**
     * هل الهدية القادمة من البث تطابق نوع الدعم (id)؟ بالاسم، أو بقيمة العملات
     * (giftValue = عملات الوحدة من تيك توك) لأن أسماء تيك توك الإنجليزية
     * ما تطابق دائماً الأسماء المحفوظة هنا.
     */
    function giftMatches(giftId, giftName, giftValue) {
        if (!giftId) return false;
        var got = giftKey(giftName);
        if (got && got === giftKey(giftId)) return true;
        if (got && (GIFT_NAMES[giftId] || []).some(function (n) { return giftKey(n) === got; })) return true;
        var g = giftById(giftId), v = Number(giftValue);
        return !!(g && g.coins > 0 && v > 0 && g.coins === v);
    }
    // هدايا معتمدة سابقاً بالمستودع وغير موجودة بالقائمة المشتركة (assets/tiktok-gifts):
    // العطر وقلوب اليد بصورها الحقيقية (من gift_icons بروليت الإقصاء القديمة)،
    // والباقي بنفس أيقونات الإيموجي اللي كانت تستخدمها الألعاب السابقة (Twemoji، محفوظة محلياً).
    var GAME_DIR = (function () {
        var sc = document.currentScript;
        return sc && sc.src ? sc.src.replace(/er-platform\.js(\?.*)?$/, '') : '';
    }());
    var EXTRA_GIFTS = [
        { id: 'gg', name: 'جي جي', coins: 1, file: 'gift_icons/gg.svg' },
        { id: 'drama-queen', name: 'ملكة الدراما', coins: 5, file: 'gift_icons/drama-queen.svg' },
        { id: 'perfume', name: 'عطر', coins: 20, file: 'gift_icons/perfume.webp' },
        { id: 'little-crown', name: 'تاج صغير', coins: 99, file: 'gift_icons/little-crown.svg' },
        { id: 'hand-hearts', name: 'قلوب اليد', coins: 100, file: 'gift_icons/hand_hearts.webp' },
        { id: 'music-note', name: 'نغمة موسيقية', coins: 169, file: 'gift_icons/music-note.svg' },
        { id: 'sunglasses', name: 'نظارة شمسية', coins: 199, file: 'gift_icons/sunglasses.svg' },
        { id: 'money-gun', name: 'مسدس نقود', coins: 500, file: 'gift_icons/money-gun.svg' },
        { id: 'sports-car', name: 'سيارة رياضية', coins: 7000, file: 'gift_icons/sports-car.svg' },
        { id: 'tiktok-universe', name: 'كون تيك توك', coins: 44999, file: 'gift_icons/tiktok-universe.svg' }
    ];
    /** قائمة أنواع الدعم: [{id, name, coins, img}] — كل الهدايا المعتمدة، مرتبة تصاعدياً بالكوينز. */
    var _gifts = null;
    function gifts() {
        if (_gifts) return _gifts;
        var G = AGP.tiktokGifts, out = [];
        if (G && G.list) G.list.forEach(function (g) { out.push({ id: g.id, name: g.label, coins: g.coins, img: G.iconUrl(g) }); });
        EXTRA_GIFTS.forEach(function (g) {
            if (!out.some(function (x) { return x.id === g.id; })) out.push({ id: g.id, name: g.name, coins: g.coins, img: GAME_DIR + g.file });
        });
        out.sort(function (a, b) { return a.coins - b.coins; });
        return (_gifts = out);
    }
    // قائمة هدايا السيرفر الكاملة وصلت (assets/tiktok-gifts): نحدّث نفس المصفوفة بمكانها، فأي شاشة ماسكتها تشوف الجديد
    window.addEventListener('agp:tiktok-gifts-updated', function () {
        if (!_gifts) return;
        var keep = _gifts; _gifts = null; var fresh = gifts();
        keep.length = 0; Array.prototype.push.apply(keep, fresh); _gifts = keep;
    });
    function giftById(id) {
        var all = gifts();
        for (var i = 0; i < all.length; i++) if (all[i].id === id) return all[i];
        return null;
    }

    /** صورة حساب تيك توك الموثّق للاستريمر (من حسابه بالمنصة) أو null. */
    function streamerAvatar() {
        try {
            var u = window.AGPAuth && typeof window.AGPAuth.getCachedUser === 'function' ? window.AGPAuth.getCachedUser() : null;
            return (u && u.tiktok_avatar_url) || null;
        } catch (e) { return null; }
    }

    /**
     * سجل اللاعبين: الشاشات تتعامل بالأسماء (كما في التصميم)، وهنا نربط كل
     * اسم بـ id ثابت من المنصة (tiktok:<username>) وصورته وإطاره وبطاقة
     * إقصائه وفيديو فوزه. لو تكرر اسم العرض لحسابين مختلفين يُضاف رقم
     * للاسم الثاني حتى يبقى كل اسم فريداً.
     */
    function createRegistry(initial) {
        var byName = Object.assign({}, initial || {});
        var byId = {};
        Object.keys(byName).forEach(function (n) { if (byName[n] && byName[n].id) byId[byName[n].id] = n; });
        function winVideoOf(payload) {
            var v = payload.winVideo || payload.winVideoUrl || null;
            if (v && typeof v === 'object') v = v.url || v.src || null;
            return typeof v === 'string' && v ? v : null;
        }
        return {
            nameFor: function (payload) {
                if (byId[payload.id]) {
                    var known = byName[byId[payload.id]];
                    if (payload.avatarUrl) known.avatar = payload.avatarUrl;
                    if (payload.frame !== undefined) known.frame = payload.frame || null;
                    if (payload.elimCard !== undefined) known.elimCard = payload.elimCard || null;
                    if (payload.winCard !== undefined) known.winCard = payload.winCard || null;
                    var wv = winVideoOf(payload); if (wv) known.winVideo = wv;
                    return byId[payload.id];
                }
                var base = String(payload.name || payload.id).trim() || String(payload.id);
                var name = base, k = 2;
                while (byName[name]) name = base + ' ' + (k++);
                byName[name] = { id: payload.id, avatar: payload.avatarUrl || null, frame: payload.frame || null, elimCard: payload.elimCard || null, winCard: payload.winCard || null, winVideo: winVideoOf(payload) };
                byId[payload.id] = name;
                return name;
            },
            has: function (name) { return !!byName[name]; },
            avatar: function (name) { return (byName[name] && byName[name].avatar) || null; },
            id: function (name) { return (byName[name] && byName[name].id) || null; },
            winVideo: function (name) { return (byName[name] && byName[name].winVideo) || null; },
            // اللاعب بصيغة AGP ({id, name, avatarUrl, elimCard}) — لبطاقة الإقصاء ونقاط المنصة
            player: function (name) {
                var p = byName[name] || {};
                return { id: p.id || name, name: name, avatarUrl: p.avatar || null, elimCard: p.elimCard || null, winCard: p.winCard || null };
            },
            // لاعب عنده إطار مفعّل من المنصة → بيانات بطاقته، وإلا null
            framed: function (name) {
                var p = byName[name];
                return p && p.frame && p.frame.imageFilename ? { name: name, id: p.id, avatar: p.avatar, frame: p.frame } : null;
            },
            all: function () { return byName; }
        };
    }

    window.ER = {
        libraryUrl: new URL('../../games.html', location.href).href, // نفس الدومين (مكتبة الألعاب)
        keys: { setup: 'er2-settings', roster: 'er2-roster', players: 'er2-players' },
        readJSON: readJSON,
        writeJSON: writeJSON,
        getSavedConnection: getSavedConnection,
        norm: norm,
        chatNumber: chatNumber,
        frameCard: frameCard,
        watchLobbyRows: watchLobbyRows,
        elimCard: elimCard,
        hasElimCard: hasElimCard,
        winCard: winCard,
        hasWinCard: hasWinCard,
        connect: connect,
        onComment: onComment,
        onGift: onGift,
        onGiftStart: onGiftStart,
        gifts: gifts,
        giftById: giftById,
        giftMatches: giftMatches,
        streamerAvatar: streamerAvatar,
        createRegistry: createRegistry
    };
}());
