/**
 * الروليت الروسي — ربط شاشات اللعبة (.dc.html) بالمنصة.
 *
 * الشاشات الثلاث (index.html الإعدادات، lobby.html اللوبي، game.html
 * المباراة) منقولة من ملفات التصميم المعتمدة وتشتغل عبر support.js.
 * هذا الملف هو طبقة الربط الوحيدة بينها وبين المنصة (نفس نمط
 * games/elimination-roulette/er-platform.js):
 *  - حالة الاتصال بالبث: من الاتصال الموثّق المحفوظ بمكتبة الألعاب
 *    (games.html → localStorage 'agp:agp-stream-connection').
 *  - الشات: AGP.streamConnector + adapters/agp-tiktok-adapter.js
 *    (الحدث 'stream:commentReceived').
 *  - بيانات اللاعبين (id/صورة/إطار/فيديو فوز) تُحفظ بـ 'rr-players'
 *    بجانب 'rr-roster' (أسماء فقط، كما في عقد البيانات).
 *  - بطاقة اللاعب صاحب الإطار: RR.frameCard() عبر AGP.playerCard المشترك.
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
    // زر × (طرد اللاعب) بالبطاقات المؤطّرة: مكان ثابت لكل الإطارات — نهاية الإطار (طرفه اليمين)
    // بنص ارتفاعه، داخل دائرة غامقة عشان يبان فوق أي رسمة. لو لون الإطار هناك أحمر،
    // الـ× يصير أبيض بدل الأحمر (kickTone).
    var X_SIZE = 22;
    var _toneCache = {};
    // يقرأ لون صورة الإطار عند مكان × (آخر 18% من العرض، نص الارتفاع) — cb('red') لو أحمر/برتقالي/وردي غالب.
    // صورة من دومين ثاني بدون CORS ما تنقرا → نرجع للون الافتراضي.
    function kickTone(url, cb) {
        if (!url) return cb('');
        if (_toneCache[url] !== undefined) {
            if (typeof _toneCache[url] === 'string') return cb(_toneCache[url]);
            return _toneCache[url].push(cb);
        }
        var waiting = _toneCache[url] = [cb];
        var done = function (t) { _toneCache[url] = t; waiting.forEach(function (f) { f(t); }); };
        var img = new Image();
        if (/^https?:/i.test(url) && url.indexOf(location.origin) !== 0) img.crossOrigin = 'anonymous';
        img.onload = function () {
            try {
                var W = 40, H = 20, c = document.createElement('canvas');
                c.width = W; c.height = H;
                var g = c.getContext('2d');
                g.drawImage(img, 0, 0, W, H);
                var d = g.getImageData(Math.floor(W * 0.82), Math.floor(H * 0.3), Math.ceil(W * 0.18), Math.ceil(H * 0.4)).data;
                var red = 0, seen = 0;
                for (var i = 0; i < d.length; i += 4) {
                    if (d[i + 3] < 80) continue;
                    seen++;
                    var r = d[i], gg = d[i + 1], b = d[i + 2], mx = Math.max(r, gg, b), mn = Math.min(r, gg, b);
                    if (r === mx && mx > 90 && (mx - mn) / mx > 0.35 && r - Math.max(gg, b) > 40) red++;
                }
                done(seen && red / seen > 0.3 ? 'red' : '');
            } catch (e) { done(''); }
        };
        img.onerror = function () { done(''); };
        img.src = url;
    }
    var _FrameCard = null;
    // scale (اختياري، 1 افتراضياً): تكبير البطاقة كاملة (الإطار والاسم و×) بنفس نسبها —
    // البطاقة تنرسم بعرض الخانة ÷ scale ثم تتكبّر، فالقص الثابت حق اللوبي (100px) يبقى نفسه.
    function frameCard(player, onKick, scale) {
        var React = window.React;
        if (!React || !AGP.playerCard) return null;
        if (!_FrameCard) {
            _FrameCard = function (props) {
                var ref = React.useRef(null), boxRef = React.useRef(null);
                var st = React.useState(0), w = st[0], setW = st[1];
                var xs = React.useState(null), xPos = xs[0], setXPos = xs[1];
                var ts = React.useState(''), tone = ts[0], setTone = ts[1];
                var ds = React.useState(0), dy = ds[0], setDy = ds[1];
                React.useLayoutEffect(function () {
                    var node = ref.current;
                    if (!node) return;
                    var measure = function () { setW(Math.floor(node.clientWidth / S)); };
                    measure();
                    if (!window.ResizeObserver) return;
                    var ro = new ResizeObserver(measure);
                    ro.observe(node);
                    return function () { ro.disconnect(); };
                }, []);
                // خط الاسم يتبع ارتفاع لوح الاسم بكل إطار، ثم الأسماء الطويلة تتحرك داخل اللوح (fitAllNames).
                React.useEffect(function () {
                    if (!w || !ref.current || !boxRef.current) return;
                    var plates = ref.current.querySelectorAll('[data-agp-pcard-name="1"]');
                    // مكان × ثابت: طرف البطاقة اليمين، بنص الارتفاع (إحداثيات الصندوق نفسه قبل التكبير)
                    var bw = boxRef.current.offsetWidth, bh = boxRef.current.offsetHeight;
                    var next = { left: bw - X_SIZE - 2, top: Math.round((bh - X_SIZE) / 2) };
                    for (var i = 0; i < plates.length; i++) {
                        var ph = plates[i].clientHeight;
                        if (ph) { plates[i].style.fontSize = Math.max(9, Math.min(14, Math.round(ph * 0.65))) + 'px'; plates[i].style.lineHeight = '1.2'; }
                        // لوح اسم يوصل لين مكان × → ينقص من آخره عشان الاسم ما يدخل تحت الدائرة
                        var pl = plates[i];
                        if (!pl.dataset.w) pl.dataset.w = pl.style.width;
                        pl.style.width = pl.dataset.w;
                        var over = props.onKick ? pl.offsetLeft + pl.offsetWidth - (next.left - 4) : 0;
                        if (over > 0) pl.style.width = 'calc(' + pl.dataset.w + ' - ' + over + 'px)';
                    }
                    AGP.playerCard.fitAllNames(ref.current);
                    // صورة اللاعب تختلف من إطار لإطار (بعضها أنزل من نص القص بسبب زخرفة فوق):
                    // نحرّك البطاقة لين تصير الصورة بنص الخانة بالضبط، فتنصف على نفس الخط مع
                    // الإطارات الثانية والبطاقات اللي بدون إطار بنفس الصف.
                    var av = boxRef.current.querySelector('.agp-pcard-tpl-avatar');
                    if (av) {
                        var br = boxRef.current.getBoundingClientRect(), ar = av.getBoundingClientRect();
                        var off = Math.round(((ar.top + ar.height / 2) - (br.top + br.height / 2)) / S);
                        if (off !== dy) setDy(off);
                    }
                    if (props.onKick && (!xPos || xPos.left !== next.left || xPos.top !== next.top)) setXPos(next);
                });
                // لون × حسب لون الإطار عند مكانه
                React.useEffect(function () {
                    if (!props.onKick || !ref.current) return;
                    var fi = ref.current.querySelector('.agp-pcard-tpl-frame-img');
                    var m = fi && /url\(["']?([^"')]+)["']?\)/.exec(fi.style.backgroundImage || '');
                    var url = m ? new URL(m[1], location.href).href : null;
                    kickTone(url, function (t) { setTone(t); });
                }, [w, props.player.frame && props.player.frame.imageFilename]);
                var p = props.player;
                var S = props.scale > 0 ? props.scale : 1;
                var H = Math.round(FRAME_CARD_HEIGHT * S);
                var html = w ? AGP.playerCard.renderHtml(
                    { id: p.id, name: p.name, avatarUrl: p.avatar || null, frame: p.frame },
                    { showFrame: true, basePath: '../../', size: Math.max(20, Math.floor(w / FRAME_CARD_WIDTH_RATIO)) }
                ) : '';
                var h = React.createElement;
                var hov = React.useState(false), hover = hov[0], setHover = hov[1];
                var kick = props.onKick && xPos ? h('button', {
                    key: 'x', type: 'button', 'aria-label': 'إقصاء ' + p.name, onClick: props.onKick,
                    onMouseEnter: function () { setHover(true); }, onMouseLeave: function () { setHover(false); },
                    style: { position: 'absolute', top: xPos.top, left: xPos.left, zIndex: 10, width: X_SIZE, height: X_SIZE, boxSizing: 'border-box', borderRadius: '50%', padding: 0,
                        border: '1.5px solid ' + (tone === 'red' ? 'rgba(255,255,255,.7)' : 'rgba(248,113,113,.55)'), background: hover ? 'rgba(127,29,29,.92)' : 'rgba(10,8,16,.82)',
                        color: tone === 'red' ? '#ffffff' : '#f87171', cursor: 'pointer', display: 'grid', placeItems: 'center',
                        transform: hover ? 'scale(1.15)' : 'none', transition: 'background .2s, transform .2s', boxShadow: '0 1px 4px rgba(0,0,0,.6)' }
                }, h('svg', { width: 11, height: 11, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 3, strokeLinecap: 'round', 'aria-hidden': true },
                    h('line', { x1: 6, y1: 6, x2: 18, y2: 18 }), h('line', { x1: 18, y1: 6, x2: 6, y2: 18 }))) : null;
                return h('div', {
                    ref: ref,
                    style: { width: '100%', minWidth: 0, height: H, display: 'flex', justifyContent: 'center', alignItems: 'center', direction: 'ltr', overflow: 'visible' }
                }, h('div', { ref: boxRef, style: { position: 'relative', lineHeight: 0, flexShrink: 0, transform: ((dy ? 'translateY(' + (-dy * S) + 'px) ' : '') + (S !== 1 ? 'scale(' + S + ')' : '')) || undefined } }, [
                    h('div', { key: 'card', dangerouslySetInnerHTML: { __html: html } }),
                    kick
                ]));
            };
        }
        return React.createElement(_FrameCard, { key: 'fc-' + player.name, player: player, onKick: onKick, scale: scale });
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

    /** cb(payload) لكل هدية من البث ({id, name, giftName, ...}). ترجع دالة لإلغاء الاستماع. */
    function onGift(cb) {
        if (!AGP.events || typeof AGP.events.on !== 'function') return function () {};
        return AGP.events.on('stream:giftReceived', function (payload) {
            if (!payload || !payload.id) return;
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
    // نفس قائمة هدايا روليت الإقصاء بالحرف (er-platform.js): الهدايا الإضافية
    // غير الموجودة بالقائمة المشتركة صورها بمجلد gift_icons حق روليت الإقصاء
    // (ما ننسخها هنا عشان تبقى نسخة وحدة).
    var GAME_DIR = (function () {
        var sc = document.currentScript;
        return sc && sc.src ? sc.src.replace(/rr-platform\.js(\?.*)?$/, '../elimination-roulette/') : '../elimination-roulette/';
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
     * اسم بـ id ثابت من المنصة (tiktok:<username>) وصورته وإطاره وفيديو
     * فوزه. لو تكرر اسم العرض لحسابين مختلفين يُضاف رقم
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
            // اللاعب بصيغة AGP ({id, name, avatarUrl}) — لنقاط المنصة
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

    // أيقونات «شكل المواجهة» بالإعدادات (index.html ونافذة إعدادات المباراة بـgame.html)
    // gun: نسخة من RR_GUN_SVG بـgame.html بمعرّفات مختلفة (ri*) عشان ما تتعارض مع المسدس الكبير
    var LOOK_ICONS = {
        classic: '<svg viewBox="0 0 100 100" width="100%" height="100%" style="display:block"><defs><radialGradient id="riCyl" cx=".35" cy=".3" r=".8"><stop offset="0" stop-color="#e5e9ee"/><stop offset=".45" stop-color="#7d858e"/><stop offset="1" stop-color="#22262b"/></radialGradient><radialGradient id="riBul" cx=".35" cy=".3" r=".8"><stop offset="0" stop-color="#fde68a"/><stop offset=".6" stop-color="#d97706"/><stop offset="1" stop-color="#78350f"/></radialGradient></defs><circle cx="50" cy="50" r="44" fill="url(#riCyl)" stroke="rgba(0,0,0,.5)" stroke-width="1.5"/><circle cx="50.0" cy="24.0" r="10.5" fill="url(#riBul)" stroke="rgba(0,0,0,.55)" stroke-width="1.5"/><circle cx="72.5" cy="37.0" r="10.5" fill="#0b0d10" stroke="rgba(0,0,0,.55)" stroke-width="1.5"/><circle cx="72.5" cy="63.0" r="10.5" fill="#0b0d10" stroke="rgba(0,0,0,.55)" stroke-width="1.5"/><circle cx="50.0" cy="76.0" r="10.5" fill="#0b0d10" stroke="rgba(0,0,0,.55)" stroke-width="1.5"/><circle cx="27.5" cy="63.0" r="10.5" fill="#0b0d10" stroke="rgba(0,0,0,.55)" stroke-width="1.5"/><circle cx="27.5" cy="37.0" r="10.5" fill="#0b0d10" stroke="rgba(0,0,0,.55)" stroke-width="1.5"/><circle cx="50" cy="50" r="7" fill="#c9d0d6" stroke="rgba(0,0,0,.5)"/></svg>',
        gun: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 440 240" width="100%" height="100%" style="display:block;transform:scaleX(-1);overflow:visible"> <defs> <linearGradient id="riSteel" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#4b525b"/><stop offset=".16" stop-color="#c3cad2"/><stop offset=".3" stop-color="#5d656e"/><stop offset=".65" stop-color="#1b1f24"/><stop offset="1" stop-color="#2c3238"/></linearGradient> <linearGradient id="riSteelD" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#3a4048"/><stop offset=".25" stop-color="#8a939c"/><stop offset=".55" stop-color="#1f2328"/><stop offset="1" stop-color="#0d0f12"/></linearGradient> <linearGradient id="riCyl" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#23282e"/><stop offset=".22" stop-color="#a9b1b9"/><stop offset=".42" stop-color="#4f575f"/><stop offset=".78" stop-color="#15181c"/><stop offset="1" stop-color="#262b31"/></linearGradient> <linearGradient id="riWood" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#4a2210"/><stop offset=".35" stop-color="#6e3519"/><stop offset=".65" stop-color="#3a1909"/><stop offset="1" stop-color="#1f0c04"/></linearGradient> <pattern id="riCheck" width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(35)"><path d="M0 0H7M0 0V7" stroke="rgba(0,0,0,.35)" stroke-width="1.2"/></pattern> <radialGradient id="riFlash" cx=".2" cy=".5" r=".8"><stop offset="0" stop-color="#fff"/><stop offset=".25" stop-color="#fff3b0"/><stop offset=".55" stop-color="#ffb02e"/><stop offset="1" stop-color="rgba(255,80,0,0)"/></radialGradient> </defs> <path d="M118 112 C104 140 92 178 86 214 C85 224 92 230 102 230 L138 230 C146 230 151 225 152 217 C156 186 166 152 182 126 Z" fill="url(#riWood)" stroke="rgba(0,0,0,.6)" stroke-width="1"/> <path d="M120 124 C108 150 100 182 96 212 L140 214 C144 186 152 156 166 132 Z" fill="url(#riCheck)" opacity=".9"/> <path d="M126 118 C114 146 104 178 99 206" stroke="rgba(255,200,150,.14)" stroke-width="2" fill="none"/> <circle cx="134" cy="170" r="5" fill="url(#riSteel)" stroke="rgba(0,0,0,.6)"/> <path d="M100 74 L262 74 L270 82 L270 124 L190 124 C176 124 166 128 160 136 L150 150 L118 112 L104 92 Z" fill="url(#riSteelD)" stroke="rgba(0,0,0,.6)" stroke-width="1"/> <path d="M104 80 L96 58 C93 50 82 44 72 46 L74 54 C82 54 88 58 90 64 L98 88 Z" fill="url(#riSteel)" stroke="rgba(0,0,0,.6)" stroke-width="1"/> <path d="M76 48 l4 7 M81 47 l4 7 M86 49 l3 7" stroke="rgba(0,0,0,.5)" stroke-width="1.5"/> <path d="M184 124 C176 160 192 178 218 178 C240 178 250 160 250 124" fill="none" stroke="url(#riSteelD)" stroke-width="8" stroke-linecap="round"/> <path d="M184 124 C176 160 192 178 218 178 C240 178 250 160 250 124" fill="none" stroke="rgba(0,0,0,.6)" stroke-width="1" opacity=".7"/> <path d="M210 124 C206 142 208 156 218 164 C214 150 216 136 224 124 Z" fill="url(#riSteel)" stroke="rgba(0,0,0,.6)" stroke-width="1"/> <rect x="170" y="62" width="92" height="66" rx="12" fill="url(#riCyl)" stroke="rgba(0,0,0,.6)" stroke-width="1"/> <clipPath id="riCylClip"><rect x="172" y="64" width="88" height="62" rx="10"/></clipPath><g clip-path="url(#riCylClip)"><g ><rect x="182" y="28" width="68" height="9" rx="4.5" fill="#0b0d10" opacity=".8"/><rect x="182" y="49" width="68" height="9" rx="4.5" fill="#0b0d10" opacity=".8"/><rect x="182" y="70" width="68" height="9" rx="4.5" fill="#0b0d10" opacity=".8"/><rect x="182" y="91" width="68" height="9" rx="4.5" fill="#0b0d10" opacity=".8"/><rect x="182" y="112" width="68" height="9" rx="4.5" fill="#0b0d10" opacity=".8"/></g></g> <path d="M176 66 H256" stroke="rgba(255,255,255,.3)" stroke-width="1.2"/> <path d="M150 62 L262 62 L270 70 L150 70 Z" fill="url(#riSteel)" stroke="rgba(0,0,0,.6)" stroke-width="1"/> <rect x="262" y="66" width="158" height="30" rx="4" fill="url(#riSteel)" stroke="rgba(0,0,0,.6)" stroke-width="1"/> <rect x="262" y="58" width="158" height="10" rx="3" fill="url(#riSteelD)" stroke="rgba(0,0,0,.6)" stroke-width="1"/> <path d="M266 72 H416" stroke="rgba(255,255,255,.35)" stroke-width="1.5"/> <path d="M262 96 L392 96 C400 96 404 101 404 106 C404 111 400 116 392 116 L262 116 Z" fill="url(#riSteelD)" stroke="rgba(0,0,0,.6)" stroke-width="1"/> <path d="M266 100 H392" stroke="rgba(255,255,255,.35)" stroke-width="1.5"/> <path d="M396 58 L404 44 L414 44 L416 58 Z" fill="url(#riSteelD)" stroke="rgba(0,0,0,.6)" stroke-width="1"/> <rect x="150" y="56" width="16" height="7" rx="2" fill="#15181c"/> <circle cx="120" cy="88" r="3.5" fill="#6b737c" stroke="rgba(0,0,0,.6)"/><circle cx="256" cy="118" r="3.5" fill="#6b737c" stroke="rgba(0,0,0,.6)"/> <rect x="418" y="64" width="8" height="34" rx="2" fill="url(#riSteelD)" stroke="rgba(0,0,0,.6)" stroke-width="1"/> <ellipse cx="426" cy="81" rx="2.5" ry="7" fill="#050607"/> <path d="M280 86 H380" stroke="rgba(0,0,0,.25)" stroke-width="1"/> </svg>'
    };
    function lookIcon(id) { return LOOK_ICONS[id] || ''; }

    window.RR = {
        libraryUrl: new URL('../../games.html', location.href).href, // نفس الدومين (مكتبة الألعاب)
        keys: { setup: 'rr-settings', roster: 'rr-roster', players: 'rr-players' },
        readJSON: readJSON,
        writeJSON: writeJSON,
        getSavedConnection: getSavedConnection,
        norm: norm,
        chatNumber: chatNumber,
        frameCard: frameCard,
        elimCard: elimCard,
        hasElimCard: hasElimCard,
        winCard: winCard,
        hasWinCard: hasWinCard,
        connect: connect,
        onComment: onComment,
        onGift: onGift,
        onGiftStart: onGiftStart,
        gifts: gifts,
        giftMatches: giftMatches,
        streamerAvatar: streamerAvatar,
        createRegistry: createRegistry,
        lookIcon: lookIcon
    };
}());
