/**
 * شخبليطة — ربط شاشات اللعبة (.dc.html) بالمنصة.
 *
 * الشاشات الثلاث (index.html الإعدادات، lobby.html اللوبي، game.html
 * المباراة) تشتغل عبر support.js. هذا الملف هو طبقة الربط الوحيدة بينها
 * وبين المنصة (نفس نمط games/russian-roulette/rr-platform.js):
 *  - حالة الاتصال بالبث: من الاتصال الموثّق المحفوظ بمكتبة الألعاب
 *    (games.html → localStorage 'agp:agp-stream-connection').
 *  - الشات: AGP.streamConnector + adapters/agp-tiktok-adapter.js
 *    (الحدث 'stream:commentReceived').
 *  - بيانات اللاعبين (id/صورة/إطار) تُحفظ بـ 'draw-players' بجانب
 *    'draw-roster' (أسماء فقط)، والإعدادات بـ 'draw-settings'.
 *  - بطاقة اللاعب صاحب الإطار: DR.frameCard() عبر AGP.playerCard المشترك.
 *  - مطابقة التخمين بالشات مع تسامح بالأخطاء الإملائية: DR.matchGuess().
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

    // تطبيع النص قبل المقارنة — كلمة الدخول والتخمين بالشات.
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

    /*
     * مطابقة تخمين الشات مع الكلمة — تقبل الكلمة حتى لو كُتبت بخطأ بسيط،
     * بدون ما تقبل كلمة ثانية قريبة منها بالشكل (سيارة ≠ طيارة):
     *  1) بعد norm(): الهمزات · ة=ه · ى=ي · "ال" · تكرار الحروف · المسافات · التشكيل.
     *  2) الحروف اللي تنخلط بالكتابة تعتبر نفس الحرف: ظ=ض · ذ=ز · ث=س=ص · ط=ت.
     *  3) كلمة 5 حروف وأكثر: يُقبل حرف ناقص أو زايد أو حرفين متبدلين مكان بعض.
     *     كلمة 8 حروف وأكثر: تُقبل أي غلطة وحدة، و11 وأكثر: غلطتين.
     * الكلمة تُقبل لو جت لحالها أو داخل جملة (مثلاً: "اظنها سياره").
     * ترجع 'correct' أو 'close' (قريبة بس مو مقبولة) أو null.
     */
    function loose(s) {
        return s.replace(/ظ/g, 'ض').replace(/ذ/g, 'ز').replace(/[ثص]/g, 'س').replace(/ط/g, 'ت');
    }
    // مسافة التحرير مع تبديل حرفين متجاورين (Damerau/OSA) — a/b مصفوفات حروف
    function editDistance(a, b) {
        var n = a.length, m = b.length, d = [], i, j;
        for (i = 0; i <= n; i++) d[i] = [i];
        for (j = 0; j <= m; j++) d[0][j] = j;
        for (i = 1; i <= n; i++) {
            for (j = 1; j <= m; j++) {
                var c = a[i - 1] === b[j - 1] ? 0 : 1;
                d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + c);
                if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
            }
        }
        return d[n][m];
    }
    // غلطة وحدة من نوع حرف ناقص/زايد أو حرفين متجاورين متبدلين — بدون استبدال حرف بحرف ثاني
    function oneSafeEdit(a, b) {
        if (a.length === b.length) {
            for (var i = 0; i < a.length; i++) if (a[i] !== b[i]) {
                return i + 1 < a.length && a[i] === b[i + 1] && a[i + 1] === b[i] && a.slice(i + 2).join('') === b.slice(i + 2).join('');
            }
            return true;
        }
        if (Math.abs(a.length - b.length) !== 1) return false;
        var L = a.length > b.length ? a : b, S = (a.length > b.length ? b : a).join('');
        for (var k = 0; k < L.length; k++) if (L.slice(0, k).concat(L.slice(k + 1)).join('') === S) return true;
        return false;
    }
    function scoreCandidate(c, ans) {
        if (!c || !ans) return null;
        if (c === ans) return 'correct';
        var lc = [...loose(c)], la = [...loose(ans)];
        if (lc.join('') === la.join('')) return 'correct';
        var len = la.length, dist = editDistance(lc, la);
        if (len >= 11 && dist <= 2) return 'correct';
        if (len >= 8 && dist <= 1) return 'correct';
        if (len >= 5 && dist <= 1 && oneSafeEdit(lc, la)) return 'correct';
        if (len >= 3 && dist <= (len >= 6 ? 2 : 1)) return 'close';
        return null;
    }
    /** text: رسالة الشات · answers: الكلمة وأشكالها المقبولة. */
    function matchGuess(text, answers) {
        var raw = String(text == null ? '' : text);
        var tokens = raw.split(/\s+/).filter(Boolean).slice(0, 12);
        if (!tokens.length) return null;
        var best = null;
        for (var a = 0; a < (answers || []).length; a++) {
            var ans = norm(answers[a]);
            if (!ans) continue;
            var size = Math.max(1, String(answers[a]).trim().split(/\s+/).length);
            var cands = [norm(raw)];
            for (var w = 1; w <= Math.min(tokens.length, size + 1); w++) {
                for (var st = 0; st + w <= tokens.length; st++) cands.push(norm(tokens.slice(st, st + w).join(' ')));
            }
            for (var c = 0; c < cands.length; c++) {
                var r = scoreCandidate(cands[c], ans);
                if (r === 'correct') return 'correct';
                if (r === 'close') best = 'close';
            }
        }
        return best;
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

    window.DR = {
        libraryUrl: new URL('../../games.html', location.href).href, // نفس الدومين (مكتبة الألعاب)
        keys: { setup: 'draw-settings', roster: 'draw-roster', players: 'draw-players' },
        readJSON: readJSON,
        writeJSON: writeJSON,
        getSavedConnection: getSavedConnection,
        norm: norm,
        matchGuess: matchGuess,
        frameCard: frameCard,
        winCard: winCard,
        hasWinCard: hasWinCard,
        connect: connect,
        onComment: onComment,
        streamerAvatar: streamerAvatar,
        createRegistry: createRegistry
    };
}());
